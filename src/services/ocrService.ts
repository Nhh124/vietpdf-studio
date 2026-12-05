import { createWorker, OEM, type LoggerMessage, type Word, type Worker } from 'tesseract.js';
import type { ExtractedRow } from '../types';

export type OcrProgressCallback = (progress: number, statusText: string) => void;

export interface OcrPageResult {
  rows: ExtractedRow[];
  rawText: string;
  confidence: number;
}

interface NormalizedOcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  yCenter: number;
  height: number;
}

interface RawOcrSegment {
  text: string;
  x0: number;
  x1: number;
}

interface RawOcrRow {
  y: number;
  fontSize: number;
  segments: RawOcrSegment[];
}

let workerPromise: Promise<Worker> | null = null;
let activeProgressCallback: OcrProgressCallback | null = null;

function translateTesseractStatus(status: string): string {
  const normalized = status.toLowerCase();
  if (normalized.includes('loading tesseract core')) {
    return 'Đang tải nhân OCR (WebAssembly)...';
  }
  if (normalized.includes('initializing tesseract')) {
    return 'Đang khởi tạo bộ máy OCR...';
  }
  if (normalized.includes('loading language')) {
    return 'Đang tải dữ liệu Tiếng Việt + Anh (lần đầu ~15MB)...';
  }
  if (normalized.includes('initializing api')) {
    return 'Đang cấu hình nhận dạng Tiếng Việt...';
  }
  if (normalized.includes('recognizing text')) {
    return 'Đang nhận dạng chữ Tiếng Việt (OCR)...';
  }
  return 'Đang xử lý OCR cục bộ...';
}

async function getOcrWorker(onProgress?: OcrProgressCallback): Promise<Worker> {
  activeProgressCallback = onProgress ?? null;

  if (!workerPromise) {
    workerPromise = createWorker('vie+eng', OEM.LSTM_ONLY, {
      logger: (msg: LoggerMessage) => {
        if (!activeProgressCallback) return;
        const pct = Math.max(0, Math.min(100, Math.round((msg.progress ?? 0) * 100)));
        activeProgressCallback(pct, translateTesseractStatus(msg.status || ''));
      },
    }).catch((err: unknown) => {
      workerPromise = null;
      throw err;
    });
  }

  return workerPromise;
}

/**
 * Terminate the cached OCR worker to free browser memory if needed.
 */
export async function terminateOcrWorker(): Promise<void> {
  if (!workerPromise) return;
  const current = workerPromise;
  workerPromise = null;
  activeProgressCallback = null;
  try {
    const worker = await current;
    await worker.terminate();
  } catch {
    // Ignore cleanup errors
  }
}

function alignSegmentsAcrossRows(rawRows: RawOcrRow[]): ExtractedRow[] {
  if (rawRows.length === 0) return [];

  const fontSizes = rawRows.map((r) => r.fontSize).filter((s) => s > 0).sort((a, b) => a - b);
  const medianFontSize = fontSizes.length > 0 ? fontSizes[Math.floor(fontSizes.length / 2)] : 11;

  // Identify column X-bands across multi-column rows to align table columns consistently
  const multiColRows = rawRows.filter((r) => r.segments.length >= 2);
  let bands: Array<{ start: number; end: number }> = [];

  if (multiColRows.length >= 2) {
    const intervals: Array<{ start: number; end: number }> = [];
    for (const row of multiColRows) {
      for (const seg of row.segments) {
        const shrink = Math.min(2, (seg.x1 - seg.x0) * 0.1);
        intervals.push({ start: seg.x0 + shrink, end: Math.max(seg.x0 + shrink + 1, seg.x1 - shrink) });
      }
    }
    intervals.sort((a, b) => a.start - b.start);

    for (const iv of intervals) {
      const last = bands[bands.length - 1];
      if (!last || iv.start > last.end + 4) {
        bands.push({ start: iv.start, end: iv.end });
      } else {
        last.end = Math.max(last.end, iv.end);
      }
    }
  }

  return rawRows.map((row) => {
    let cells: string[];

    if (row.segments.length >= 2 && bands.length >= 2 && bands.length <= 20) {
      const rowCells = new Array<string>(bands.length).fill('');
      let conflict = false;

      for (const seg of row.segments) {
        let bestIdx = 0;
        let bestOverlap = -1;
        const segCenter = (seg.x0 + seg.x1) / 2;

        for (let i = 0; i < bands.length; i++) {
          const b = bands[i];
          const overlap = Math.min(seg.x1, b.end) - Math.max(seg.x0, b.start);
          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            bestIdx = i;
          }
        }

        if (bestOverlap <= 0) {
          let bestDist = Infinity;
          for (let i = 0; i < bands.length; i++) {
            const bCenter = (bands[i].start + bands[i].end) / 2;
            const dist = Math.abs(segCenter - bCenter);
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = i;
            }
          }
        }

        if (rowCells[bestIdx]) {
          conflict = true;
          rowCells[bestIdx] = `${rowCells[bestIdx]} ${seg.text}`.trim();
        } else {
          rowCells[bestIdx] = seg.text;
        }
      }

      // If aligning collapsed distinct cells of a row into one band, fall back to raw segments
      if (conflict && rowCells.filter(Boolean).length < row.segments.length) {
        cells = row.segments.map((s) => s.text);
      } else {
        // Trim trailing empty cells while preserving inner empties
        let lastNonEmpty = rowCells.length - 1;
        while (lastNonEmpty > 0 && !rowCells[lastNonEmpty]) {
          lastNonEmpty--;
        }
        cells = rowCells.slice(0, lastNonEmpty + 1);
      }
    } else {
      cells = row.segments.map((s) => s.text);
    }

    const joined = cells.join(' ').trim();
    const isHeading =
      cells.length === 1 &&
      joined.length > 0 &&
      joined.length <= 130 &&
      row.fontSize >= medianFontSize * 1.25;

    return {
      cells,
      y: Math.round(row.y * 10) / 10,
      isHeading,
      fontSize: Math.round(row.fontSize * 10) / 10,
    };
  });
}

/**
 * Convert Tesseract word bounding boxes into structured ExtractedRow[]
 * by clustering words into horizontal lines and splitting columns on large X-gaps.
 */
export function ocrWordsToRows(words: Word[], scaleFactor = 2): ExtractedRow[] {
  const normalized: NormalizedOcrWord[] = [];

  for (const w of words) {
    const text = (w.text || '').trim();
    if (!text) continue;
    const x0 = w.bbox.x0 / scaleFactor;
    const y0 = w.bbox.y0 / scaleFactor;
    const x1 = w.bbox.x1 / scaleFactor;
    const y1 = w.bbox.y1 / scaleFactor;
    const height = Math.max(6, y1 - y0);
    normalized.push({
      text,
      x0,
      y0,
      x1,
      y1,
      yCenter: (y0 + y1) / 2,
      height,
    });
  }

  if (normalized.length === 0) return [];

  // Sort top-to-bottom then left-to-right
  normalized.sort((a, b) => a.yCenter - b.yCenter || a.x0 - b.x0);

  interface LineCluster {
    words: NormalizedOcrWord[];
    avgY: number;
    avgHeight: number;
  }

  const lineClusters: LineCluster[] = [];

  for (const word of normalized) {
    let matched: LineCluster | null = null;
    let bestDiff = Infinity;

    for (const cluster of lineClusters) {
      const tolerance = Math.max(Math.min(cluster.avgHeight, word.height) * 0.6, 5);
      const diff = Math.abs(word.yCenter - cluster.avgY);
      if (diff <= tolerance && diff < bestDiff) {
        bestDiff = diff;
        matched = cluster;
      }
    }

    if (matched) {
      const count = matched.words.length;
      matched.avgY = (matched.avgY * count + word.yCenter) / (count + 1);
      matched.avgHeight = (matched.avgHeight * count + word.height) / (count + 1);
      matched.words.push(word);
    } else {
      lineClusters.push({
        words: [word],
        avgY: word.yCenter,
        avgHeight: word.height,
      });
    }
  }

  lineClusters.sort((a, b) => a.avgY - b.avgY);

  const rawRows: RawOcrRow[] = lineClusters.map((cluster) => {
    const sortedWords = [...cluster.words].sort((a, b) => a.x0 - b.x0);
    const segments: RawOcrSegment[] = [];
    // Split into a new table column when horizontal gap clearly exceeds normal inter-word spacing
    const colGapThreshold = Math.max(cluster.avgHeight * 1.75, 18);

    let currentText = sortedWords[0].text;
    let segStart = sortedWords[0].x0;
    let segEnd = sortedWords[0].x1;

    for (let i = 1; i < sortedWords.length; i++) {
      const prev = sortedWords[i - 1];
      const curr = sortedWords[i];
      const gap = curr.x0 - prev.x1;

      if (gap > colGapThreshold) {
        segments.push({ text: currentText.trim(), x0: segStart, x1: segEnd });
        currentText = curr.text;
        segStart = curr.x0;
        segEnd = curr.x1;
      } else {
        currentText = `${currentText} ${curr.text}`;
        segEnd = Math.max(segEnd, curr.x1);
      }
    }

    if (currentText.trim()) {
      segments.push({ text: currentText.trim(), x0: segStart, x1: segEnd });
    }

    return {
      y: cluster.avgY,
      fontSize: cluster.avgHeight,
      segments,
    };
  });

  return alignSegmentsAcrossRows(rawRows);
}

/**
 * Run Vietnamese + English OCR on a rendered PDF page canvas.
 * Lazily initializes Tesseract.js worker and converts bounding boxes into ExtractedRow[].
 */
export async function recognizeCanvasToRows(
  canvas: HTMLCanvasElement,
  onProgress?: OcrProgressCallback,
  scaleFactor = 2,
): Promise<OcrPageResult> {
  try {
    onProgress?.(5, 'Đang chuẩn bị bộ máy OCR Tiếng Việt...');
    const worker = await getOcrWorker(onProgress);
    activeProgressCallback = onProgress ?? null;

    // Tesseract.js v6 disables `blocks` by default; request `blocks: true` to obtain word bboxes
    const result = await worker.recognize(canvas, {}, { text: true, blocks: true });
    const pageData = result.data;

    const words: Word[] = [];
    if (pageData.blocks) {
      for (const block of pageData.blocks) {
        for (const para of block.paragraphs) {
          for (const line of para.lines) {
            for (const word of line.words) {
              if (word.text && word.text.trim()) {
                words.push(word);
              }
            }
          }
        }
      }
    }

    let rows = ocrWordsToRows(words, scaleFactor);

    // Fallback to plain text parsing if bounding boxes were unavailable
    const rawText = (pageData.text || '').trim();
    if (rows.length === 0 && rawText.length > 0) {
      rows = rawText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, index) => ({
          cells: line.split(/\t+|\s{3,}/).map((c) => c.trim()).filter(Boolean),
          y: (index + 1) * 18,
          isHeading: false,
          fontSize: 11,
        }));
    }

    onProgress?.(100, 'Hoàn tất nhận dạng OCR');
    return {
      rows,
      rawText: rawText || rows.map((r) => r.cells.join('  ')).join('\n'),
      confidence: pageData.confidence ?? 0,
    };
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Không thể chạy OCR Tiếng Việt. Vui lòng kiểm tra kết nối mạng (cần tải dữ liệu ngôn ngữ lần đầu) và thử lại. Chi tiết: ${detail}`,
    );
  } finally {
    activeProgressCallback = null;
  }
}
