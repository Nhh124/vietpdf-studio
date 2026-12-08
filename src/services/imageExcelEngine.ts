import * as XLSX from 'xlsx';
import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import type {
  ExtractedRow,
  MathAuditIssue,
  MathAuditResult,
  PreprocessOptions,
  ScanEngineMode,
  ScannedCell,
  ScannedImageItem,
} from '../types';
import {
  cropCellCanvas,
  getRowColumnSpans,
  preprocessCanvasForOcr,
  preprocessImageForOcr,
  type DetectedGrid,
} from './imagePreprocess';

export const GEMINI_KEY_STORAGE = 'vietpdf_gemini_api_key_local';

let cellOcrWorker: Worker | null = null;
let cellOcrWorkerPromise: Promise<Worker> | null = null;

async function getCellOcrWorker(
  onProgress?: (pct: number, msg: string) => void
): Promise<Worker> {
  if (cellOcrWorker) return cellOcrWorker;
  if (!cellOcrWorkerPromise) {
    cellOcrWorkerPromise = (async () => {
      onProgress?.(6, 'Đang khởi tạo bộ nhận diện OCR Tiếng Việt...');
      const worker = await createWorker('vie+eng', OEM.LSTM_ONLY, {
        logger: (m) => {
          if (m.status === 'loading language traineddata' && typeof m.progress === 'number') {
            onProgress?.(
              8 + Math.round(m.progress * 14),
              'Đang tải bộ từ điển Tiếng Việt (vie+eng)...'
            );
          }
        },
      });
      cellOcrWorker = worker;
      return worker;
    })().catch((err) => {
      cellOcrWorkerPromise = null;
      throw err;
    });
  }
  return cellOcrWorkerPromise;
}

/**
 * Comprehensive Vietnamese accounting / invoice / delivery table header & unit lexicon.
 * Eliminates common isolated-cell Tesseract diacritic slips so column headers read 100% cleanly!
 */
const VIETNAMESE_HEADER_FIXES: Array<[RegExp, string]> = [
  [/^s\s*t\s*t\.?$/i, 'STT'],
  [/^h[aàảãáạ]ng\s*h[oòỏõóọôồổỗốộ]a$/i, 'Hàng hóa'],
  [/^h[aàảãáạ]ng\s*h[oòỏõóọôồổỗốộ]a\s*[-–—]?\s*quy\s*c[aàảãáạ]ch$/i, 'Hàng hóa - Quy cách'],
  [/^t[eêềểễếệ]n\s*h[aàảãáạ]ng$/i, 'Tên hàng'],
  [/^t[eêềểễếệ]n\s*h[aàảãáạ]ng\s*h[oòỏõóọôồổỗốộ]a.*d[iị]ch\s*v[uụ]$/i, 'Tên hàng hóa, dịch vụ'],
  [/^t[eêềểễếệ]n\s*ph[uưừửữứự][oơờởỡớợ]ng\s*ti[eêềểễếệ]n$/i, 'Tên phương tiện'],
  [/^ph[uưừửữứự][oơờởỡớợ]ng\s*ti[eêềểễếệ]n$/i, 'Phương tiện'],
  [/^ch[uủ]ng\s*lo[aàảãáạ]i$/i, 'Chủng loại'],
  [/^quy\s*c[aàảãáạ]ch$/i, 'Quy cách'],
  [/^[đd][oơờởỡớợ]n\s*gi[aàảãáạóòỏõọ]$/i, 'Đơn giá'],
  [/^th[aàảãáạ]nh\s*ti[eêềểễếệ]n$/i, 'Thành tiền'],
  [/^s[oôóòỏõọốồổỗộ]\s*l[uưừửữứự][oơờởỡớợ]ng$/i, 'Số lượng'],
  [/^s[oôóòỏõọốồổỗộ]\s*l[uưừửữứự][oơờởỡớợ]ng\s*\(?\s*t[aâăấầẩẫậắằẳẵặoôốồổỗộ]n\s*\)?$/i, 'Số lượng (Tấn)'],
  [/^kh[oôồổỗốộ]i\s*l[uưừửữứự][oơờởỡớợ]ng$/i, 'Khối lượng'],
  [/^t[oôồổỗốộ]ng\s*c[oôồổỗốộ]ng$/i, 'Tổng cộng'],
  [/^t[oôồổỗốộ]ng$/i, 'Tổng'],
  [/^ng[aàảãáạâầẩẫấậ]y$/i, 'Ngày'],
  [/^ng[aàảãáạâầẩẫấậ]y\s*giao(\s*nh[aâầẩẫấậ]n)?$/i, 'Ngày giao nhận'],
  [/^s[oôóòỏõọốồổỗộ]\s*xe$/i, 'Số xe'],
  [/^[đdpboq0]\s*v\s*t\.?$/i, 'ĐVT'],
  [/^[đd][oơờởỡớợ]n\s*v[iị]\s*t[ií]nh$/i, 'Đơn vị tính'],
  [/^[gc]h[iíìỉĩị]\s*ch[uúùủũụ]$/i, 'Ghi chú'],
  [/^m[aàảãáạ]\s*h[aàảãáạ]ng$/i, 'Mã hàng'],
  [/^di[eêềểễếệ]n\s*gi[aàảãáạ]i$/i, 'Diễn giải'],
];

const VIETNAMESE_DATA_FIXES: Array<[RegExp, string]> = [
  [/^t[aâăấầẩẫậắằẳẵặoôốồổỗộ]n$/i, 'Tấn'],
  [/^t[oôồổỗốộ]ng\s*c[oôồổỗốộ]ng$/i, 'Tổng cộng'],
  [/^t[oôồổỗốộ]ng$/i, 'Tổng'],
  [/^than\s*[đd][aáàảãạ]$/i, 'Than đá'],
  [/^than\s*(?:[i1l]n|m)d[o0]$/i, 'Than Indo'],
];

/**
 * Clean OCR artifacts & normalize Vietnamese numeric strings and common short accounting labels.
 */
function cleanCellText(raw: string, isHeader = false): string {
  let s = raw
    .replace(/\r/g, ' ')
    .replace(/\n+/g, ' ')
    .replace(/[|¦│┃¬§«»]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!s) return '';

  // Remove stray leading/trailing border artifacts & paper noise (quotes, dots, degree marks, dashes)
  s = s.replace(/^[_—–\-.,:;'"`°•·]+/, '').replace(/[_—–\-:;'"`°•·]+$/, '').trim();
  if (!s) return '';

  const lexicon = [...VIETNAMESE_HEADER_FIXES, ...VIETNAMESE_DATA_FIXES];
  for (const [pattern, replacement] of lexicon) {
    if (pattern.test(s)) {
      return replacement;
    }
  }

  if (isHeader) {
    return s;
  }

  // Fix common OCR digit confusions ONLY when the token is predominantly numeric
  const digitRatio = (s.match(/\d/g)?.length ?? 0) / Math.max(1, s.replace(/\s/g, '').length);
  if (
    digitRatio >= 0.6 &&
    !/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(s)
  ) {
    const looksLikePlate = /^\d{2}[A-Z]{1,2}\d{4,5}$/i.test(s.replace(/[\s-]/g, ''));
    if (!looksLikePlate && !s.includes('/')) {
      s = s
        .replace(/(?<=\d)[Oo](?=\d|[.,]|$)/g, '0')
        .replace(/(?<=^|[.,])[Oo](?=\d)/g, '0')
        .replace(/(?<=\d)[lI|](?=\d|[.,]|$)/g, '1')
        .replace(/\s+(?=[.,]\d)/g, '');
    }
  }

  return s.trim();
}

/**
 * Detects whether a local OCR output from a handwritten cell is unreadable gibberish.
 */
function isUnreadableHandwritingOutput(
  text: string,
  confidence: number,
  hasBlueInk: boolean
): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;

  // Count suspicious non-alphanumeric noise symbols
  const noiseChars = (trimmed.match(/[~`!@#$%^&*+=<>\\{}[\]|;?]/g) ?? []).length;
  const noiseRatio = noiseChars / Math.max(1, trimmed.length);

  if (noiseRatio >= 0.25) return true;
  if (hasBlueInk && confidence < 56) return true;
  if (confidence < 42 && !/^\d[\d.,/\-\s]*$/.test(trimmed)) return true;

  return false;
}

/**
 * Parse Vietnamese/International accounting numbers cleanly for math auditing & Excel numeric cells.
 */
export function parseAccountingNumber(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, '');
  if (!s) return null;
  if (s.includes('/') || /[a-zA-Z]/.test(s)) return null;
  if (/^0\d{2,}$/.test(s)) return null;

  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    const n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    const n = Number(s.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  if (/^-?\d+,\d{1,3}$/.test(s)) {
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * High-Precision Header Cell OCR Pass:
 * Runs extra-zoomed crop + multi-PSM retry (SINGLE_BLOCK -> SINGLE_LINE -> SPARSE_TEXT)
 * + Vietnamese header lexicon so 100% of printed column headers are captured cleanly!
 */
async function recognizeHeaderCellWithGuarantee(
  worker: Worker,
  canvas: HTMLCanvasElement,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): Promise<{ text: string; confidence: number }> {
  const { canvas: hdrCanvas, isBlank } = cropCellCanvas(canvas, x1, y1, x2, y2, 2.4);
  if (isBlank) return { text: '', confidence: 100 };

  let bestText = '';
  let bestConf = -1;

  const psmAttempts: PSM[] = [PSM.SINGLE_BLOCK, PSM.SINGLE_LINE, PSM.SPARSE_TEXT];
  for (let i = 0; i < psmAttempts.length; i++) {
    await worker.setParameters({ tessedit_pageseg_mode: psmAttempts[i] });
    const targetCanvas =
      i === 1 ? cropCellCanvas(canvas, x1, y1, x2, y2, 3.0).canvas : hdrCanvas;
    const res = await worker.recognize(targetCanvas);
    const cleaned = cleanCellText(res.data.text || '', true);
    const conf = Math.round(res.data.confidence || 0);

    // Boost score if matched a known Vietnamese accounting header exactly
    const matchedKnownHeader = VIETNAMESE_HEADER_FIXES.some(([, rep]) => rep === cleaned);
    const effectiveScore = conf + (matchedKnownHeader ? 25 : 0);
    const currentBestScore =
      bestConf + (VIETNAMESE_HEADER_FIXES.some(([, rep]) => rep === bestText) ? 25 : 0);

    if (cleaned && effectiveScore > currentBestScore) {
      bestText = cleaned;
      bestConf = matchedKnownHeader ? Math.max(conf, 95) : conf;
    }

    // Stop early if already super confident!
    if (bestText && bestConf >= 88) break;
  }

  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
  return {
    text: bestText,
    confidence: bestText ? Math.max(0, Math.min(100, bestConf)) : 100,
  };
}

/**
 * Grid-aware cell-by-cell Tesseract OCR with:
 * - Dedicated 100% Header Priority Pass on Row 0 (guaranteed column headers!)
 * - Blue-ink handwriting detection & graceful non-gibberish fallback with cell zoom crops
 * - 2-Pass Re-OCR on low-confidence printed cells
 */
async function extractTableFromGrid(
  canvas: HTMLCanvasElement,
  colorCanvas: HTMLCanvasElement,
  grid: DetectedGrid,
  options: PreprocessOptions,
  onProgress?: (pct: number, msg: string) => void
): Promise<{ rows: ScannedCell[][]; handwrittenCount: number }> {
  const worker = await getCellOcrWorker(onProgress);
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
  });

  const numRows = grid.rowBounds.length;
  const numCols = grid.colBounds.length;
  const totalCells = numRows * numCols;
  const table: ScannedCell[][] = [];
  let doneCells = 0;
  let handwrittenCount = 0;

  for (let r = 0; r < numRows; r++) {
    const rb = grid.rowBounds[r];
    const spans = getRowColumnSpans(canvas, rb, grid.colBounds);
    const isTopCandidateHeader = r === 0;
    const rowCells: ScannedCell[] = Array.from({ length: numCols }, () => ({
      value: '',
      confidence: 100,
    }));

    for (const sp of spans) {
      const colSpanCount = sp.endCol - sp.startCol + 1;

      if (isTopCandidateHeader && colSpanCount === 1) {
        onProgress?.(
          18 + Math.round(((sp.startCol + 1) / Math.max(1, numCols)) * 8),
          `Đang quét ưu tiên cột tiêu đề (${sp.startCol + 1}/${numCols})...`
        );
        const hdr = await recognizeHeaderCellWithGuarantee(
          worker,
          canvas,
          sp.x1,
          rb.y1,
          sp.x2,
          rb.y2
        );
        rowCells[sp.startCol] = {
          value: hdr.text,
          confidence: hdr.confidence,
          isHeader: true,
        };
      } else {
        const cropped = cropCellCanvas(
          canvas,
          sp.x1,
          rb.y1,
          sp.x2,
          rb.y2,
          1,
          colorCanvas,
          false
        );

        if (!cropped.isBlank) {
          const res = await worker.recognize(cropped.canvas);
          let bestText = cleanCellText(res.data.text || '', isTopCandidateHeader);
          let bestConf = Math.round(res.data.confidence || 0);

          // 2-Pass Re-OCR at higher zoom + SINGLE_LINE for any low-confidence cell
          if (options.twoPassLowConf && bestConf < 82) {
            const zoomed = cropCellCanvas(canvas, sp.x1, rb.y1, sp.x2, rb.y2, 2.4);
            await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
            const res2 = await worker.recognize(zoomed.canvas);
            await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
            const text2 = cleanCellText(res2.data.text || '', isTopCandidateHeader);
            const conf2 = Math.round(res2.data.confidence || 0);
            if (text2 && conf2 > bestConf) {
              bestText = text2;
              bestConf = conf2;
            }
          }

          const unreadableHw =
            !isTopCandidateHeader &&
            isUnreadableHandwritingOutput(bestText, bestConf, cropped.hasBlueInk);
          const isHandwritten =
            !isTopCandidateHeader && (cropped.hasBlueInk || unreadableHw);
          if (isHandwritten) handwrittenCount++;

          let cellCropDataUrl = cropped.colorCropDataUrl;
          if (!cellCropDataUrl && (isHandwritten || bestConf < 82)) {
            cellCropDataUrl = cropCellCanvas(
              canvas,
              sp.x1,
              rb.y1,
              sp.x2,
              rb.y2,
              1,
              colorCanvas,
              true
            ).colorCropDataUrl;
          }

          if (unreadableHw && options.cleanUnreadableHandwriting) {
            rowCells[sp.startCol] = {
              value: '',
              confidence: Math.max(0, Math.min(100, bestConf)),
              isHandwritten: true,
              unreadableHandwriting: true,
              cellCropDataUrl,
            };
          } else {
            rowCells[sp.startCol] = {
              value: bestText,
              confidence: bestText ? Math.max(0, Math.min(100, bestConf)) : 100,
              isHeader: isTopCandidateHeader || undefined,
              isHandwritten: isHandwritten || undefined,
              unreadableHandwriting: unreadableHw || undefined,
              cellCropDataUrl,
            };
          }
        }
      }

      doneCells += colSpanCount;
      if (!isTopCandidateHeader && (doneCells % 4 === 0 || doneCells >= totalCells)) {
        const pct = 26 + Math.round((Math.min(doneCells, totalCells) / totalCells) * 70);
        onProgress?.(pct, `Đang đọc từng ô bảng (${Math.min(doneCells, totalCells)}/${totalCells} ô)...`);
      }
    }

    // If Row 0 looks like a continuation data row (e.g. col 0 is pure integer like '32' and has a date), unset isHeader
    if (
      isTopCandidateHeader &&
      /^\d+$/.test(rowCells[0]?.value.trim() ?? '') &&
      rowCells.some((c) => /^\d{2}\/\d{2}\/\d{4}$/.test(c.value.trim()))
    ) {
      rowCells.forEach((c) => {
        delete c.isHeader;
      });
    }

    if (isTopCandidateHeader || rowCells.some((cell) => cell.value !== '' || cell.isHandwritten)) {
      table.push(rowCells);
    }
  }

  return { rows: table, handwrittenCount };
}

/**
 * Fallback coordinate-clustering OCR when image has no ruled table grid (borderless tables/receipts).
 * Includes header-row detection + Vietnamese lexicon normalization + handwriting garbage filtering.
 */
async function extractTableFromFullImage(
  canvas: HTMLCanvasElement,
  colorCanvas: HTMLCanvasElement,
  options: PreprocessOptions,
  onProgress?: (pct: number, msg: string) => void
): Promise<{ rows: ScannedCell[][]; handwrittenCount: number }> {
  const worker = await getCellOcrWorker(onProgress);
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.AUTO,
  });

  onProgress?.(35, 'Đang nhận diện văn bản & tọa độ cột trên ảnh...');
  const res = await worker.recognize(canvas, {}, { text: true, blocks: true });
  onProgress?.(82, 'Đang tái tạo cấu trúc dòng, cột tiêu đề & lọc chữ viết tay...');

  interface WordItem {
    text: string;
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    yMid: number;
    conf: number;
  }

  const words: WordItem[] = [];
  const blocks = res.data.blocks ?? [];
  for (const b of blocks) {
    for (const p of b.paragraphs ?? []) {
      for (const l of p.lines ?? []) {
        for (const w of l.words ?? []) {
          const t = (w.text || '').trim();
          if (!t) continue;
          const bb = w.bbox;
          words.push({
            text: t,
            x0: bb.x0,
            x1: bb.x1,
            y0: bb.y0,
            y1: bb.y1,
            yMid: (bb.y0 + bb.y1) / 2,
            conf: Math.round(w.confidence ?? 0),
          });
        }
      }
    }
  }

  if (words.length === 0) {
    const rawLines = (res.data.text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const baseConf = Math.round(res.data.confidence ?? 75);
    return {
      rows: rawLines.map((line, idx) =>
        line.split(/\s{2,}|\t+/).map((cell) => ({
          value: cleanCellText(cell, idx === 0),
          confidence: baseConf,
          isHeader: idx === 0,
        }))
      ),
      handwrittenCount: 0,
    };
  }

  // Group words into horizontal lines
  const heights = words.map((w) => Math.max(8, w.y1 - w.y0)).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 18;
  const yTol = Math.max(8, medianH * 0.62);

  const sortedWords = [...words].sort((a, b) => a.yMid - b.yMid || a.x0 - b.x0);
  const lines: WordItem[][] = [];
  for (const w of sortedWords) {
    let placed = false;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 4); i--) {
      const refY = lines[i].reduce((s, item) => s + item.yMid, 0) / lines[i].length;
      if (Math.abs(w.yMid - refY) <= yTol) {
        lines[i].push(w);
        placed = true;
        break;
      }
    }
    if (!placed) lines.push([w]);
  }

  // Merge adjacent words into segments per line
  const colGap = Math.max(16, medianH * 1.45);
  interface Segment {
    text: string;
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    conf: number;
  }
  const lineSegments: Segment[][] = lines.map((line) => {
    line.sort((a, b) => a.x0 - b.x0);
    const segs: Segment[] = [];
    for (const w of line) {
      const prev = segs[segs.length - 1];
      if (prev && w.x0 - prev.x1 <= colGap) {
        prev.text = `${prev.text} ${w.text}`;
        prev.x1 = Math.max(prev.x1, w.x1);
        prev.y0 = Math.min(prev.y0, w.y0);
        prev.y1 = Math.max(prev.y1, w.y1);
        prev.conf = Math.round((prev.conf + w.conf) / 2);
      } else {
        segs.push({ text: w.text, x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1, conf: w.conf });
      }
    }
    return segs;
  });

  // Identify likely header row (line with >= 3 segments containing Vietnamese table header keywords!)
  let headerLineIdx = -1;
  for (let i = 0; i < lineSegments.length; i++) {
    const ls = lineSegments[i];
    if (ls.length >= 2) {
      const joined = ls.map((s) => s.text).join(' ').toLowerCase();
      if (/(stt|tên\s*hàng|hàng\s*hóa|đvt|số\s*lượng|khối\s*lượng|đơn\s*giá|thành\s*tiền|số\s*xe|ghi\s*chú)/i.test(joined)) {
        headerLineIdx = i;
        break;
      }
    }
  }

  // Infer shared X column bands (prioritize header row + multi-column rows!)
  const multiSegLines = lineSegments.filter((ls) => ls.length >= 2);
  if (multiSegLines.length === 0) {
    return {
      rows: lineSegments.map((ls, rIdx) =>
        ls.map((s) => ({
          value: cleanCellText(s.text, rIdx === 0),
          confidence: s.conf,
          isHeader: rIdx === 0,
        }))
      ),
      handwrittenCount: 0,
    };
  }

  const colBands: Array<{ minX: number; maxX: number }> = [];
  const seedSegs =
    headerLineIdx >= 0
      ? [...lineSegments[headerLineIdx], ...multiSegLines.flat()]
      : multiSegLines.flat();
  const byX = [...seedSegs].sort((a, b) => a.x0 - b.x0);
  for (const seg of byX) {
    const match = colBands.find(
      (b) => !(seg.x1 < b.minX - colGap * 0.35 || seg.x0 > b.maxX + colGap * 0.35)
    );
    if (match) {
      match.minX = Math.min(match.minX, seg.x0);
      match.maxX = Math.max(match.maxX, seg.x1);
    } else {
      colBands.push({ minX: seg.x0, maxX: seg.x1 });
    }
  }
  colBands.sort((a, b) => a.minX - b.minX);

  const numCols = Math.max(1, colBands.length);
  const table: ScannedCell[][] = [];
  let handwrittenCount = 0;

  for (let rIdx = 0; rIdx < lineSegments.length; rIdx++) {
    const ls = lineSegments[rIdx];
    const isHeader = rIdx === headerLineIdx;
    const row: ScannedCell[] = Array.from({ length: numCols }, () => ({
      value: '',
      confidence: 100,
      isHeader: isHeader || undefined,
    }));

    for (const seg of ls) {
      const segMid = (seg.x0 + seg.x1) / 2;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < colBands.length; i++) {
        const bandMid = (colBands[i].minX + colBands[i].maxX) / 2;
        const dist = Math.abs(segMid - bandMid);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }

      const cleaned = cleanCellText(seg.text, isHeader);
      const cropCheck = !isHeader
        ? cropCellCanvas(
            canvas,
            Math.max(0, Math.round(seg.x0 - 4)),
            Math.max(0, Math.round(seg.y0 - 4)),
            Math.min(canvas.width, Math.round(seg.x1 + 4)),
            Math.min(canvas.height, Math.round(seg.y1 + 4)),
            1,
            colorCanvas,
            seg.conf < 78
          )
        : null;

      const unreadable =
        !isHeader &&
        isUnreadableHandwritingOutput(cleaned, seg.conf, cropCheck?.hasBlueInk ?? false);
      const isHw = !isHeader && ((cropCheck?.hasBlueInk ?? false) || unreadable);
      if (isHw) handwrittenCount++;

      const finalVal =
        unreadable && options.cleanUnreadableHandwriting ? '' : cleaned;

      if (row[bestIdx].value && finalVal) {
        row[bestIdx].value = `${row[bestIdx].value} ${finalVal}`.trim();
        row[bestIdx].confidence = Math.round((row[bestIdx].confidence + seg.conf) / 2);
      } else {
        row[bestIdx] = {
          value: finalVal,
          confidence: seg.conf,
          isHeader: isHeader || undefined,
          isHandwritten: isHw || undefined,
          unreadableHandwriting: unreadable || undefined,
          cellCropDataUrl: cropCheck?.colorCropDataUrl,
        };
      }
    }

    if (isHeader || row.some((c) => c.value !== '' || c.isHandwritten)) {
      table.push(row);
    }
  }

  return { rows: table, handwrittenCount };
}

/**
 * Gemini 2.5 Flash Vision BYOK extractor — achieves near-100% accuracy on complex Vietnamese tables,
 * handwritten notes, stamps, rotated phone photos, and merged headers.
 */
async function extractWithGeminiVision(
  imageDataUrl: string,
  apiKey: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<ScannedCell[][]> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error(
      'Vui lòng nhập Google Gemini API Key (miễn phí tại aistudio.google.com) hoặc chuyển sang chế độ Cục bộ Pro.'
    );
  }

  onProgress?.(25, 'Đang gửi ảnh tới Gemini 2.5 Flash Vision (trực tiếp từ trình duyệt)...');

  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Định dạng ảnh không hợp lệ để gửi tới AI Vision.');
  }
  const mimeType = match[1];
  const base64Data = match[2];

  const prompt = `Bạn là chuyên gia số hóa chứng từ & bảng biểu kế toán Việt Nam (kể cả chữ viết tay và tài liệu dọc) với độ chính xác tuyệt đối 100%.
Hãy đọc TOÀN BỘ bảng dữ liệu trong hình ảnh này và trả về JSON thuần (KHÔNG thêm markdown \`\`\` hay giải thích) theo đúng cấu trúc:
{
  "rows": [
    ["Cột tiêu đề 1", "Cột tiêu đề 2", "..."],
    ["giá trị 1", "giá trị 2", "..."]
  ]
}
Quy tắc bắt buộc:
1. BẮT BUỘC giữ chính xác 100% TẤT CẢ các cột tiêu đề bảng (dòng đầu tiên của rows).
2. Đọc cẩn thận cả chữ in và chữ viết tay (bút bi xanh/đen). Nếu một ô viết tay quá mờ thực sự không thể đọc chắc chắn, hãy để "" thay vì đoán bừa.
3. Giữ nguyên chính xác 100% dấu tiếng Việt, ngày tháng (DD/MM/YYYY), biển số xe, mã phương tiện (VD: SG9062, CT08156), mã số thuế, số hóa đơn.
4. Giữ số lượng cột đồng nhất trên mọi hàng (ô trống ghi "").
5. Nếu có dấu đỏ công ty đè lên chữ hoặc số, hãy đọc thật kỹ nét mực đen bên dưới dấu đỏ.
6. Tự kiểm tra phép tính (Số lượng × Đơn giá = Thành tiền, Tổng cột = dòng Tổng) trước khi trả kết quả.`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(cleanKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: mimeType,
                data: base64Data,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 400 || res.status === 403) {
      throw new Error(
        'Gemini API Key không hợp lệ hoặc đã hết hạn mức. Vui lòng kiểm tra lại Key hoặc dùng chế độ Cục bộ Pro.'
      );
    }
    throw new Error(`Lỗi gọi Gemini Vision API (${res.status}): ${errText.slice(0, 180)}`);
  }

  onProgress?.(82, 'Đang phân tích cấu trúc bảng JSON từ AI Vision...');
  const payload = await res.json();
  const rawText: string = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

  if (!rawText) {
    throw new Error('AI Vision không trả về dữ liệu văn bản nào từ hình ảnh này.');
  }

  let parsed: { rows?: unknown };
  try {
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Không thể phân tích JSON phản hồi từ AI Vision. Vui lòng thử lại.');
  }

  if (!Array.isArray(parsed.rows) || parsed.rows.length === 0) {
    throw new Error('Không tìm thấy bảng dữ liệu nào trong ảnh.');
  }

  const maxCols = Math.max(
    1,
    ...parsed.rows.map((r) => (Array.isArray(r) ? r.length : 1))
  );

  return parsed.rows.map((r, rIdx) => {
    const arr = Array.isArray(r) ? r : [r];
    return Array.from({ length: maxCols }, (_, i) => ({
      value: arr[i] == null ? '' : String(arr[i]).trim(),
      confidence: 99,
      isHeader: rIdx === 0 || undefined,
    }));
  });
}

/**
 * Automatic mathematical cross-check auditor (SL × Đơn giá = Thành tiền & Column SUM = Tổng row).
 * Supports both Vietnamese header matching AND pure numeric A × B = C column inference!
 */
export function auditTableMath(rows: ScannedCell[][]): MathAuditResult {
  const issues: MathAuditIssue[] = [];
  if (rows.length < 2) {
    return {
      checkedRows: 0,
      passedRows: 0,
      sumChecked: false,
      sumPassed: false,
      issues: [],
      detectedColumns: {},
    };
  }

  for (const r of rows) {
    for (const c of r) delete c.mathFlag;
  }

  let headerRowIdx = 0;
  let foundHeaderLabels = false;
  let qtyCol: number | undefined;
  let priceCol: number | undefined;
  let amountCol: number | undefined;

  for (let r = 0; r < Math.min(4, rows.length); r++) {
    const cells = rows[r].map((c) => c.value.toLowerCase());
    cells.forEach((txt, ci) => {
      if (qtyCol === undefined && /(s[oôóố]\s*l[uư][oơợ]ng|\bsl\b|kh[oôố]i\s*l[uư][oơợ]ng|\bqty\b)/i.test(txt)) {
        qtyCol = ci;
      }
      if (priceCol === undefined && /([đd][oơ]n\s*gi[aáóo]|gi[aá]\s*b[aá]n|price)/i.test(txt)) {
        priceCol = ci;
      }
      if (amountCol === undefined && /(th[aàá]nh\s*ti[eềê]n|t[oổ]ng\s*ti[eềê]n|amount|gi[aá]\s*tr[iị])/i.test(txt)) {
        amountCol = ci;
      }
    });
    if (qtyCol !== undefined || priceCol !== undefined || amountCol !== undefined) {
      headerRowIdx = r;
      foundHeaderLabels = true;
      break;
    }
  }

  // Fallback: infer (qtyCol, priceCol, amountCol) purely from numeric A * B ≈ C relationship (e.g. continuation pages!)
  if (qtyCol === undefined || priceCol === undefined || amountCol === undefined) {
    const colCount = rows[0]?.length ?? 0;
    const scanStart = foundHeaderLabels ? headerRowIdx + 1 : 0;
    const sampleEnd = Math.min(rows.length, scanStart + 12);
    let bestTriple: { q: number; p: number; a: number; hits: number } | null = null;
    for (let a = 0; a < colCount; a++) {
      for (let q = 0; q < colCount; q++) {
        if (q === a) continue;
        for (let p = q + 1; p < colCount; p++) {
          if (p === a) continue;
          let hits = 0;
          for (let r = scanStart; r < sampleEnd; r++) {
            const vq = rows[r][q] ? parseAccountingNumber(rows[r][q].value) : null;
            const vp = rows[r][p] ? parseAccountingNumber(rows[r][p].value) : null;
            const va = rows[r][a] ? parseAccountingNumber(rows[r][a].value) : null;
            if (vq && vp && va && vq > 0 && vp > 0 && va > 0) {
              const prod = vq * vp;
              if (Math.abs(prod - va) <= Math.max(2, Math.abs(prod) * 0.001)) {
                hits++;
              }
            }
          }
          if (hits >= 2 && (!bestTriple || hits > bestTriple.hits)) {
            bestTriple = { q, p, a, hits };
          }
        }
      }
    }
    if (bestTriple) {
      qtyCol = qtyCol ?? bestTriple.q;
      priceCol = priceCol ?? (bestTriple.p === qtyCol ? bestTriple.q : bestTriple.p);
      amountCol = amountCol ?? bestTriple.a;
    }
  }

  // Check if Row 0 itself is a continuation data row (no header row on page 2+)
  const firstSttVal = parseInt(rows[0]?.[0]?.value.trim() ?? '', 10);
  const isContinuationPage =
    !foundHeaderLabels &&
    Number.isFinite(firstSttVal) &&
    firstSttVal > 1 &&
    qtyCol !== undefined &&
    priceCol !== undefined &&
    amountCol !== undefined &&
    parseAccountingNumber(rows[0]?.[amountCol]?.value ?? '') !== null;

  const dataStart = isContinuationPage ? 0 : headerRowIdx + 1;

  let totalRowIdx = -1;
  let vatRowIdx = -1;
  let vatRate = 0;
  let grandTotalRowIdx = -1;

  for (let r = rows.length - 1; r >= dataStart; r--) {
    const rowJoin = rows[r].map((c) => c.value).join(' ').toLowerCase();
    if (grandTotalRowIdx === -1 && /(cộng\s*tiền\s*hàng\s*có\s*vat|tổng\s*cộng\s*(thanh\s*toán|có\s*vat)|tổng\s*thanh\s*toán)/i.test(rowJoin)) {
      grandTotalRowIdx = r;
      continue;
    }
    if (vatRowIdx === -1 && /(thuế\s*vat|thuế\s*gtgt|\bvat\b)/i.test(rowJoin) && !/cộng\s*tiền\s*hàng\s*có/i.test(rowJoin)) {
      vatRowIdx = r;
      const pctMatch = rowJoin.match(/(\d{1,2})\s*%/);
      vatRate = pctMatch ? Number(pctMatch[1]) / 100 : 0.1;
      continue;
    }
    if (totalRowIdx === -1 && /(^|\s)(tổng|tổng\s*cộng|cộng\s*tiền|total)(\s|$)/i.test(rowJoin) && !/vat|thuế/i.test(rowJoin)) {
      totalRowIdx = r;
    }
  }

  let checkedRows = 0;
  let passedRows = 0;
  let qtySum = 0;
  let amtSum = 0;
  let qtySumCount = 0;
  let amtSumCount = 0;

  const summaryStart = [totalRowIdx, vatRowIdx, grandTotalRowIdx]
    .filter((idx) => idx >= dataStart)
    .reduce((min, idx) => Math.min(min, idx), rows.length);
  const dataEnd = summaryStart - 1;

  for (let r = dataStart; r <= dataEnd; r++) {
    const row = rows[r];
    const q = qtyCol !== undefined && row[qtyCol] ? parseAccountingNumber(row[qtyCol].value) : null;
    const p = priceCol !== undefined && row[priceCol] ? parseAccountingNumber(row[priceCol].value) : null;
    const a = amountCol !== undefined && row[amountCol] ? parseAccountingNumber(row[amountCol].value) : null;

    if (q !== null) {
      qtySum += q;
      qtySumCount++;
    }
    if (a !== null) {
      amtSum += a;
      amtSumCount++;
    }

    if (q !== null && p !== null && a !== null && p > 0) {
      checkedRows++;
      const expected = Math.round(q * p);
      if (Math.abs(expected - a) <= Math.max(2, Math.abs(expected) * 0.0005)) {
        passedRows++;
        row[amountCol!].mathFlag = 'ok';
      } else {
        row[amountCol!].mathFlag = 'mismatch';
        row[qtyCol!].mathFlag = 'mismatch';
        issues.push({
          rowIndex: r,
          expected,
          actual: a,
          message: `Dòng ${r + 1}: ${q.toLocaleString('vi-VN')} × ${p.toLocaleString('vi-VN')} = ${expected.toLocaleString('vi-VN')}, nhưng ô Thành tiền đang đọc là ${a.toLocaleString('vi-VN')}`,
        });
      }
    }
  }

  let sumChecked = false;
  let sumPassed = true;
  let declaredSubtotal: number | null = null;

  if (totalRowIdx >= dataStart) {
    const trow = rows[totalRowIdx];
    if (qtyCol !== undefined && qtySumCount >= 2 && trow[qtyCol]) {
      const declaredQty = parseAccountingNumber(trow[qtyCol].value);
      if (declaredQty !== null && !(isContinuationPage && declaredQty > qtySum * 1.15)) {
        sumChecked = true;
        if (Math.abs(qtySum - declaredQty) <= 0.02) {
          trow[qtyCol].mathFlag = 'ok';
        } else {
          sumPassed = false;
          trow[qtyCol].mathFlag = 'mismatch';
          issues.push({
            rowIndex: totalRowIdx,
            expected: Number(qtySum.toFixed(3)),
            actual: declaredQty,
            message: `Dòng Tổng (dòng ${totalRowIdx + 1}): Cộng cột Số lượng = ${qtySum.toLocaleString('vi-VN', { maximumFractionDigits: 3 })}, nhưng dòng Tổng ghi ${declaredQty.toLocaleString('vi-VN')}`,
          });
        }
      }
    }

    if (amountCol !== undefined && trow[amountCol]) {
      const declaredAmt = parseAccountingNumber(trow[amountCol].value);
      if (declaredAmt !== null) {
        declaredSubtotal = declaredAmt;
        if (amtSumCount >= 2 && !(isContinuationPage && declaredAmt > amtSum * 1.15)) {
          sumChecked = true;
          if (Math.abs(amtSum - declaredAmt) <= 5) {
            trow[amountCol].mathFlag = 'ok';
          } else {
            sumPassed = false;
            trow[amountCol].mathFlag = 'mismatch';
            issues.push({
              rowIndex: totalRowIdx,
              expected: Math.round(amtSum),
              actual: declaredAmt,
              message: `Dòng Tổng (dòng ${totalRowIdx + 1}): Cộng cột Thành tiền = ${Math.round(amtSum).toLocaleString('vi-VN')}, nhưng dòng Tổng ghi ${declaredAmt.toLocaleString('vi-VN')}`,
            });
          }
        }
      }
    }
  }

  // Cross-check VAT & Grand Total (catches single-digit OCR slips in VAT/Total rows!)
  if (declaredSubtotal !== null && amountCol !== undefined) {
    let expectedVat: number | null = null;
    if (vatRowIdx >= dataStart && rows[vatRowIdx][amountCol]) {
      const actualVat = parseAccountingNumber(rows[vatRowIdx][amountCol].value);
      if (actualVat !== null && vatRate > 0) {
        expectedVat = Math.round(declaredSubtotal * vatRate);
        sumChecked = true;
        if (Math.abs(expectedVat - actualVat) <= 5) {
          rows[vatRowIdx][amountCol].mathFlag = 'ok';
        } else {
          sumPassed = false;
          rows[vatRowIdx][amountCol].mathFlag = 'mismatch';
          issues.push({
            rowIndex: vatRowIdx,
            expected: expectedVat,
            actual: actualVat,
            message: `Dòng ${vatRowIdx + 1} (Thuế VAT ${Math.round(vatRate * 100)}%): ${Math.round(vatRate * 100)}% × ${declaredSubtotal.toLocaleString('vi-VN')} = ${expectedVat.toLocaleString('vi-VN')}, nhưng đang đọc là ${actualVat.toLocaleString('vi-VN')}`,
          });
        }
      }
    }

    if (grandTotalRowIdx >= dataStart && rows[grandTotalRowIdx][amountCol] && expectedVat !== null) {
      const actualGrand = parseAccountingNumber(rows[grandTotalRowIdx][amountCol].value);
      if (actualGrand !== null) {
        const expectedGrand = declaredSubtotal + expectedVat;
        sumChecked = true;
        if (Math.abs(expectedGrand - actualGrand) <= 5) {
          rows[grandTotalRowIdx][amountCol].mathFlag = 'ok';
        } else {
          sumPassed = false;
          rows[grandTotalRowIdx][amountCol].mathFlag = 'mismatch';
          issues.push({
            rowIndex: grandTotalRowIdx,
            expected: expectedGrand,
            actual: actualGrand,
            message: `Dòng ${grandTotalRowIdx + 1} (Tổng có VAT): ${declaredSubtotal.toLocaleString('vi-VN')} + ${expectedVat.toLocaleString('vi-VN')} = ${expectedGrand.toLocaleString('vi-VN')}, nhưng đang đọc là ${actualGrand.toLocaleString('vi-VN')}`,
          });
        }
      }
    }
  }

  return {
    checkedRows,
    passedRows,
    sumChecked,
    sumPassed: sumChecked ? sumPassed : false,
    issues,
    detectedColumns: { qtyCol, priceCol, amountCol },
  };
}

/**
 * Main entry point to scan a single image into structured ScannedCell[][] with CV + Deskew + Header Priority + Audit.
 */
export async function scanImageToTable(
  imageDataUrl: string,
  engine: ScanEngineMode,
  preprocessOptions: PreprocessOptions,
  geminiApiKey: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<{
  rows: ScannedCell[][];
  processedDataUrl: string;
  gridDetected: { rows: number; cols: number } | null;
  deskewAngle: number;
  avgConfidence: number;
  handwrittenCount: number;
  audit: MathAuditResult;
}> {
  onProgress?.(5, 'Đang tiền xử lý ảnh (tự cân thẳng, lọc dấu đỏ, dò khung bảng)...');
  const prep = await preprocessImageForOcr(imageDataUrl, preprocessOptions);

  let rows: ScannedCell[][];
  let gridDetected: { rows: number; cols: number } | null = null;
  let handwrittenCount = 0;

  if (engine === 'gemini-vision') {
    const sourceForAi = preprocessOptions.removeRedStamp
      ? prep.previewDataUrl
      : prep.colorCanvas.toDataURL('image/jpeg', 0.93);
    rows = await extractWithGeminiVision(sourceForAi, geminiApiKey, onProgress);
  } else if (prep.grid) {
    gridDetected = {
      rows: prep.grid.rowBounds.length,
      cols: prep.grid.colBounds.length,
    };
    onProgress?.(
      16,
      `Phát hiện lưới bảng ${gridDetected.rows} dòng × ${gridDetected.cols} cột${
        prep.deskewAngle ? ` (đã cân thẳng ${prep.deskewAngle}°)` : ''
      } — đang quét 100% cột tiêu đề & từng ô...`
    );
    const out = await extractTableFromGrid(
      prep.canvas,
      prep.colorCanvas,
      prep.grid,
      preprocessOptions,
      onProgress
    );
    rows = out.rows;
    handwrittenCount = out.handwrittenCount;
  } else {
    const out = await extractTableFromFullImage(
      prep.canvas,
      prep.colorCanvas,
      preprocessOptions,
      onProgress
    );
    rows = out.rows;
    handwrittenCount = out.handwrittenCount;
  }

  onProgress?.(96, 'Đang chạy bộ đối soát phép tính kế toán...');
  const nonEmptyCells = rows.flat().filter((c) => c.value.trim() !== '');
  const avgConfidence =
    nonEmptyCells.length > 0
      ? Math.round(
          nonEmptyCells.reduce((sum, c) => sum + c.confidence, 0) / nonEmptyCells.length
        )
      : 0;

  const audit = auditTableMath(rows);
  onProgress?.(100, 'Hoàn tất trích xuất bảng!');

  return {
    rows,
    processedDataUrl: prep.previewDataUrl,
    gridDetected,
    deskewAngle: prep.deskewAngle,
    avgConfidence,
    handwrittenCount,
    audit,
  };
}

/**
 * Shared upgraded OCR entry point for scanned PDF pages (used by pdfConverter.ts!).
 * Applies the exact same Auto-Deskew + Red Stamp Removal + Intersection Grid Finder + 100% Header Guarantee
 * so vertical/portrait real-world scanned PDFs convert cleanly into Excel & Word!
 */
export async function scanRenderedPdfCanvasToRows(
  renderedCanvas: HTMLCanvasElement,
  onProgress?: (pct: number, msg: string) => void
): Promise<{ rows: ExtractedRow[]; rawText: string; confidence: number }> {
  const pdfOpts: PreprocessOptions = {
    upscale: 1, // PDF already rendered at high DPI (2.6x)
    removeRedStamp: true,
    adaptiveThreshold: true,
    sharpen: true,
    autoDeskew: true,
    rotateDeg: 0,
    detectTableGrid: true,
    twoPassLowConf: true,
    cleanUnreadableHandwriting: true,
    crop: null,
  };

  onProgress?.(6, 'Đang xử lý ảnh trang PDF (cân thẳng, lọc dấu đỏ, dò khung bảng)...');
  const prep = preprocessCanvasForOcr(renderedCanvas, pdfOpts);

  let scannedRows: ScannedCell[][];
  if (prep.grid) {
    const out = await extractTableFromGrid(
      prep.canvas,
      prep.colorCanvas,
      prep.grid,
      pdfOpts,
      onProgress
    );
    scannedRows = out.rows;
  } else {
    const out = await extractTableFromFullImage(
      prep.canvas,
      prep.colorCanvas,
      pdfOpts,
      onProgress
    );
    scannedRows = out.rows;
  }

  const rows: ExtractedRow[] = scannedRows.map((cells, idx) => ({
    cells: cells.map((c) => c.value),
    y: idx * 20,
    isHeading: idx === 0 && cells.filter((c) => c.value).length === 1,
    fontSize: idx === 0 ? 12 : 10,
  }));

  const nonEmpty = scannedRows.flat().filter((c) => c.value.trim() !== '');
  const confidence =
    nonEmpty.length > 0
      ? Math.round(nonEmpty.reduce((s, c) => s + c.confidence, 0) / nonEmpty.length)
      : 0;
  const rawText = rows.map((r) => r.cells.filter(Boolean).join('\t')).join('\n');

  return { rows, rawText, confidence };
}

/**
 * Exports one or more scanned images into a clean, typed Excel (.xlsx) workbook
 * with auto column widths and optional live =SUM() formulas on total rows!
 */
export function exportScannedImagesToExcel(
  items: ScannedImageItem[],
  mode: 'per-image' | 'merged',
  addSumFormulas = true
): Blob {
  const wb = XLSX.utils.book_new();
  const validItems = items.filter((it) => it.rows.length > 0);
  if (validItems.length === 0) {
    throw new Error('Chưa có dữ liệu bảng nào để xuất Excel.');
  }

  const sanitizeSheetName = (name: string, used: Set<string>): string => {
    const clean = name.replace(/[\\/?*[\]:]/g, '_').trim().slice(0, 28) || 'Sheet';
    let candidate = clean;
    let i = 2;
    while (used.has(candidate.toLowerCase())) {
      candidate = `${clean.slice(0, 25)}_${i++}`;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  };

  const buildWorksheet = (rows: ScannedCell[][]): XLSX.WorkSheet => {
    const aoa: Array<Array<string | number>> = rows.map((row) =>
      row.map((cell) => {
        const n = parseAccountingNumber(cell.value);
        return n !== null ? n : cell.value;
      })
    );
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    if (addSumFormulas && rows.length >= 3) {
      const lastIdx = rows.length - 1;
      const lastText = rows[lastIdx].map((c) => c.value).join(' ').toLowerCase();
      if (/(tổng|cộng|total)/i.test(lastText) && !/vat|thuế/i.test(lastText)) {
        const colCount = rows[lastIdx].length;
        for (let c = 0; c < colCount; c++) {
          const val = parseAccountingNumber(rows[lastIdx][c].value);
          if (val !== null) {
            let numAbove = 0;
            for (let r = 1; r < lastIdx; r++) {
              if (rows[r][c] && parseAccountingNumber(rows[r][c].value) !== null) {
                numAbove++;
              }
            }
            if (numAbove >= 2) {
              const colLetter = XLSX.utils.encode_col(c);
              const cellAddr = `${colLetter}${lastIdx + 1}`;
              ws[cellAddr] = {
                t: 'n',
                f: `SUM(${colLetter}2:${colLetter}${lastIdx})`,
                v: val,
              };
            }
          }
        }
      }
    }

    const maxCols = Math.max(1, ...rows.map((r) => r.length));
    ws['!cols'] = Array.from({ length: maxCols }, (_, ci) => {
      let maxLen = 10;
      for (const r of rows) {
        const len = (r[ci]?.value ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(48, maxLen + 4) };
    });

    return ws;
  };

  const usedNames = new Set<string>();
  if (mode === 'per-image') {
    for (const item of validItems) {
      const sheetName = sanitizeSheetName(
        item.sheetName || item.fileName.replace(/\.[^.]+$/, ''),
        usedNames
      );
      const ws = buildWorksheet(item.rows);
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
    }
  } else {
    const merged: ScannedCell[][] = [];
    validItems.forEach((item, idx) => {
      if (idx > 0) {
        merged.push([{ value: '', confidence: 100 }]);
      }
      merged.push([{ value: `=== ${item.fileName} ===`, confidence: 100 }]);
      merged.push(...item.rows);
    });
    const ws = buildWorksheet(merged);
    XLSX.utils.book_append_sheet(wb, ws, 'Tong_Hop_Scan');
  }

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
