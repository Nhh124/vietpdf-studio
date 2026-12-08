import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as XLSX from 'xlsx';
import type {
  DocxConvertMode,
  ExcelSheetMode,
  ExtractedPage,
  ExtractedRow,
} from '../types';
import { scanRenderedPdfCanvasToRows } from './imageExcelEngine';
import { loadVietnameseFontBytes, pdfjsLib } from './pdfSetup';

export interface ExtractPdfOptions {
  useOcr: boolean;
  forceOcr?: boolean;
  pageRange?: string;
  onProgress?: (pct: number, msg: string) => void;
}

export interface ExportDocxOptions {
  includeTextAppendix?: boolean;
}

interface PositionedTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

interface CellSegment {
  text: string;
  x0: number;
  x1: number;
}

interface IntermediateRow {
  y: number;
  fontSize: number;
  segments: CellSegment[];
}

interface ColumnBand {
  start: number;
  end: number;
}

/**
 * Parse a user-supplied page range string like "1-3, 5, 8-10" into sorted 1-based page numbers.
 * Empty input selects all pages [1..totalPages].
 */
export function parsePageRange(rangeStr: string | undefined, totalPages: number): number[] {
  if (totalPages <= 0) return [];
  const trimmed = (rangeStr ?? '').trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pageSet = new Set<number>();
  const tokens = trimmed.split(/[,;]+/).map((t) => t.trim()).filter(Boolean);

  for (const token of tokens) {
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      let start = Number.parseInt(rangeMatch[1], 10);
      let end = Number.parseInt(rangeMatch[2], 10);
      if (start > end) {
        [start, end] = [end, start];
      }
      const clampedStart = Math.max(1, start);
      const clampedEnd = Math.min(totalPages, end);
      for (let p = clampedStart; p <= clampedEnd; p++) {
        pageSet.add(p);
      }
      continue;
    }

    const singleMatch = token.match(/^(\d+)$/);
    if (singleMatch) {
      const p = Number.parseInt(singleMatch[1], 10);
      if (p >= 1 && p <= totalPages) {
        pageSet.add(p);
      }
      continue;
    }

    throw new Error(
      `Khoảng trang "${token}" không hợp lệ. Vui lòng nhập theo định dạng như "1-3, 5" (tổng số trang: ${totalPages}).`,
    );
  }

  const result = Array.from(pageSet).sort((a, b) => a - b);
  if (result.length === 0) {
    throw new Error(
      `Không có trang nào nằm trong phạm vi 1–${totalPages} từ khoảng trang "${trimmed}".`,
    );
  }
  return result;
}

/**
 * Quickly inspect total number of pages in a PDF File without full text extraction.
 */
export async function getPdfPageCount(file: File): Promise<number> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdfDoc = await loadingTask.promise;
  try {
    return pdfDoc.numPages;
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * Render a single 1-based PDF page into a PNG Data URL for previewing layout-image mode.
 */
export async function renderPdfPagePreview(
  file: File,
  pageNumber: number,
  scale = 1.4,
): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdfDoc = await pdfjsLib.getDocument({ data }).promise;
  try {
    const clampedPage = Math.max(1, Math.min(pdfDoc.numPages, pageNumber));
    const page = await pdfDoc.getPage(clampedPage);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL('image/png');
  } finally {
    await pdfDoc.destroy();
  }
}

function isMostlyUppercaseVietnamese(text: string): boolean {
  const letters = text.replace(/[^a-zA-ZÀ-ỹ]/g, '');
  if (letters.length < 4) return false;
  let upperCount = 0;
  for (const ch of letters) {
    if (ch === ch.toUpperCase() && ch !== ch.toLowerCase()) {
      upperCount++;
    }
  }
  return upperCount / letters.length >= 0.8;
}

function buildColumnBandsForBlock(blockRows: IntermediateRow[], pageWidth: number): ColumnBand[] {
  const intervals: ColumnBand[] = [];

  for (const row of blockRows) {
    for (const seg of row.segments) {
      const segWidth = Math.max(1, seg.x1 - seg.x0);
      // Skip ultra-wide spanning segments when inferring column boundaries
      if (row.segments.length === 1 && segWidth > pageWidth * 0.65) {
        continue;
      }
      const shrink = Math.min(1.5, segWidth * 0.08);
      intervals.push({
        start: seg.x0 + shrink,
        end: Math.max(seg.x0 + shrink + 0.5, seg.x1 - shrink),
      });
    }
  }

  if (intervals.length === 0) return [];
  intervals.sort((a, b) => a.start - b.start);

  let bands: ColumnBand[] = [];
  for (const iv of intervals) {
    const last = bands[bands.length - 1];
    if (!last || iv.start > last.end + 1.5) {
      bands.push({ start: iv.start, end: iv.end });
    } else {
      last.end = Math.max(last.end, iv.end);
    }
  }

  // Refine bands: if any row has two distinct segments mapped to the same band, split at their midpoint
  for (let pass = 0; pass < 4; pass++) {
    let splitHappened = false;

    for (const row of blockRows) {
      if (row.segments.length < 2) continue;

      for (let s = 0; s < row.segments.length - 1; s++) {
        const leftSeg = row.segments[s];
        const rightSeg = row.segments[s + 1];
        const leftIdx = findBestBandIndex(leftSeg, bands);
        const rightIdx = findBestBandIndex(rightSeg, bands);

        if (leftIdx === rightIdx && leftIdx >= 0 && bands.length < 24) {
          const band = bands[leftIdx];
          const splitX = (leftSeg.x1 + rightSeg.x0) / 2;
          if (splitX > band.start + 1 && splitX < band.end - 1) {
            bands = [
              ...bands.slice(0, leftIdx),
              { start: band.start, end: splitX - 0.5 },
              { start: splitX + 0.5, end: band.end },
              ...bands.slice(leftIdx + 1),
            ];
            splitHappened = true;
            break;
          }
        }
      }
      if (splitHappened) break;
    }

    if (!splitHappened) break;
  }

  return bands;
}

function findBestBandIndex(seg: CellSegment, bands: ColumnBand[]): number {
  if (bands.length === 0) return -1;

  let bestIdx = 0;
  let bestOverlap = -1;

  for (let i = 0; i < bands.length; i++) {
    const b = bands[i];
    const overlap = Math.min(seg.x1, b.end) - Math.max(seg.x0, b.start);
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestIdx = i;
    }
  }

  if (bestOverlap > 0) return bestIdx;

  // Fallback to nearest band center
  const segCenter = (seg.x0 + seg.x1) / 2;
  let nearestIdx = 0;
  let nearestDist = Infinity;
  for (let i = 0; i < bands.length; i++) {
    const bCenter = (bands[i].start + bands[i].end) / 2;
    const dist = Math.abs(segCenter - bCenter);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestIdx = i;
    }
  }
  return nearestIdx;
}

function clusterItemsToRows(items: PositionedTextItem[], pageWidth: number): ExtractedRow[] {
  if (items.length === 0) return [];

  // Sort top-to-bottom, left-to-right
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);

  interface RawLineGroup {
    y: number;
    fontSize: number;
    items: PositionedTextItem[];
  }

  const lineGroups: RawLineGroup[] = [];

  for (const item of sorted) {
    let matched: RawLineGroup | null = null;
    let bestDiff = Infinity;

    for (let i = lineGroups.length - 1; i >= Math.max(0, lineGroups.length - 6); i--) {
      const group = lineGroups[i];
      const tolerance = Math.max(Math.min(group.fontSize, item.fontSize) * 0.55, 3.5);
      const diff = Math.abs(item.y - group.y);
      if (diff <= tolerance && diff < bestDiff) {
        bestDiff = diff;
        matched = group;
      }
    }

    if (matched) {
      const n = matched.items.length;
      matched.y = (matched.y * n + item.y) / (n + 1);
      matched.fontSize = Math.max(matched.fontSize, item.fontSize);
      matched.items.push(item);
    } else {
      lineGroups.push({
        y: item.y,
        fontSize: item.fontSize,
        items: [item],
      });
    }
  }

  lineGroups.sort((a, b) => a.y - b.y);

  // Merge adjacent fragments into visual cell segments per row
  const intermediateRows: IntermediateRow[] = [];

  for (const group of lineGroups) {
    const rowItems = [...group.items].sort((a, b) => a.x - b.x);

    // Deduplicate faux-bold overlapping identical glyphs
    const deduped: PositionedTextItem[] = [];
    for (const item of rowItems) {
      const prev = deduped[deduped.length - 1];
      if (
        prev &&
        prev.text === item.text &&
        Math.abs(prev.x - item.x) < 1.5 &&
        Math.abs(prev.y - item.y) < 1.5
      ) {
        continue;
      }
      deduped.push(item);
    }

    if (deduped.length === 0) continue;

    const avgFontSize =
      deduped.reduce((sum, it) => sum + it.fontSize, 0) / deduped.length;
    const cellSplitThreshold = Math.max(avgFontSize * 1.15, 10);
    const spaceThreshold = Math.max(avgFontSize * 0.16, 1.5);

    const segments: CellSegment[] = [];
    let curText = deduped[0].text;
    let curX0 = deduped[0].x;
    let curX1 = deduped[0].x + deduped[0].width;

    for (let i = 1; i < deduped.length; i++) {
      const curr = deduped[i];
      const gap = curr.x - curX1;

      if (gap > cellSplitThreshold) {
        const cleaned = curText.replace(/\s+/g, ' ').trim();
        if (cleaned) {
          segments.push({ text: cleaned, x0: curX0, x1: curX1 });
        }
        curText = curr.text;
        curX0 = curr.x;
        curX1 = curr.x + curr.width;
      } else {
        const needsSpace =
          gap > spaceThreshold &&
          !curText.endsWith(' ') &&
          !curr.text.startsWith(' ');
        curText += (needsSpace ? ' ' : '') + curr.text;
        curX1 = Math.max(curX1, curr.x + curr.width);
      }
    }

    const lastCleaned = curText.replace(/\s+/g, ' ').trim();
    if (lastCleaned) {
      segments.push({ text: lastCleaned, x0: curX0, x1: curX1 });
    }

    if (segments.length > 0) {
      intermediateRows.push({
        y: group.y,
        fontSize: group.fontSize,
        segments,
      });
    }
  }

  if (intermediateRows.length === 0) return [];

  const fontSizes = intermediateRows
    .map((r) => r.fontSize)
    .filter((s) => s > 0)
    .sort((a, b) => a - b);
  const medianFontSize =
    fontSizes.length > 0 ? fontSizes[Math.floor(fontSizes.length / 2)] : 10;

  // Align contiguous tabular blocks (runs of rows with >= 2 segments) into shared X-columns
  const finalRows: ExtractedRow[] = [];
  let idx = 0;

  while (idx < intermediateRows.length) {
    if (intermediateRows[idx].segments.length >= 2) {
      const blockStart = idx;
      while (idx < intermediateRows.length && intermediateRows[idx].segments.length >= 2) {
        idx++;
      }
      const block = intermediateRows.slice(blockStart, idx);

      if (block.length >= 2) {
        const bands = buildColumnBandsForBlock(block, pageWidth);

        if (bands.length >= 2) {
          const grid = block.map((row) => {
            const cols = new Array<string>(bands.length).fill('');
            for (const seg of row.segments) {
              const bandIdx = findBestBandIndex(seg, bands);
              if (bandIdx >= 0) {
                cols[bandIdx] = cols[bandIdx] ? `${cols[bandIdx]} ${seg.text}` : seg.text;
              }
            }
            return cols;
          });

          // Drop columns that are completely empty across the entire block
          const nonEmptyColIndices: number[] = [];
          for (let c = 0; c < bands.length; c++) {
            if (grid.some((r) => r[c].trim().length > 0)) {
              nonEmptyColIndices.push(c);
            }
          }

          for (let r = 0; r < block.length; r++) {
            const cells = nonEmptyColIndices.map((c) => grid[r][c]);
            finalRows.push({
              cells,
              y: Math.round(block[r].y * 10) / 10,
              isHeading: false,
              fontSize: Math.round(block[r].fontSize * 10) / 10,
            });
          }
          continue;
        }
      }

      // Single multi-column row or unable to build multi-band grid
      for (const row of block) {
        finalRows.push({
          cells: row.segments.map((s) => s.text),
          y: Math.round(row.y * 10) / 10,
          isHeading: false,
          fontSize: Math.round(row.fontSize * 10) / 10,
        });
      }
    } else {
      const row = intermediateRows[idx];
      const text = row.segments[0]?.text ?? '';
      const isHeading =
        text.length > 0 &&
        text.length <= 140 &&
        (row.fontSize >= medianFontSize * 1.2 ||
          (row.fontSize >= medianFontSize * 1.06 && isMostlyUppercaseVietnamese(text)));

      finalRows.push({
        cells: [text],
        y: Math.round(row.y * 10) / 10,
        isHeading,
        fontSize: Math.round(row.fontSize * 10) / 10,
      });
      idx++;
    }
  }

  return finalRows;
}

/**
 * Extract structured rows, tables, and text from a PDF file locally in the browser.
 * Automatically detects scanned pages and runs client-side Vietnamese OCR when enabled.
 */
export async function extractPdfData(
  file: File,
  options: ExtractPdfOptions,
): Promise<ExtractedPage[]> {
  const { useOcr, forceOcr = false, pageRange, onProgress } = options;

  onProgress?.(3, 'Đang đọc tệp PDF trên trình duyệt...');
  const arrayBuffer = await file.arrayBuffer();
  let pdfDoc;
  try {
    pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('password')) {
      throw new Error('File PDF đang được bảo vệ bằng mật khẩu. Vui lòng gỡ mật khẩu trước khi chuyển đổi.');
    }
    throw new Error(`Không thể mở tệp PDF. Tệp có thể bị lỗi hoặc không đúng định dạng (${msg}).`);
  }

  try {
    const totalPages = pdfDoc.numPages;
    const targetPages = parsePageRange(pageRange, totalPages);
    const results: ExtractedPage[] = [];

    for (let i = 0; i < targetPages.length; i++) {
      const pageNum = targetPages[i];
      const basePct = Math.round(5 + (i / targetPages.length) * 90);
      const pageSpanPct = Math.max(1, Math.round(90 / targetPages.length));

      onProgress?.(
        basePct,
        `Đang phân tích trang ${pageNum}/${totalPages} (${i + 1}/${targetPages.length})...`,
      );

      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();

      const items: PositionedTextItem[] = [];
      const rawParts: string[] = [];

      for (const rawItem of textContent.items) {
        if (!('str' in rawItem)) continue;
        const str = rawItem.str;
        if (!str || !str.trim()) continue;

        rawParts.push(str);

        const tx = pdfjsLib.Util.transform(viewport.transform, rawItem.transform);
        const x = tx[4];
        const y = tx[5];
        const fontSize =
          Math.hypot(tx[2], tx[3]) ||
          Math.hypot(tx[0], tx[1]) ||
          rawItem.height ||
          10;
        const width =
          rawItem.width && rawItem.width > 0
            ? rawItem.width
            : Math.max(fontSize * 0.45 * str.length, 4);
        const height = rawItem.height && rawItem.height > 0 ? rawItem.height : fontSize;

        items.push({
          text: str,
          x,
          y,
          width,
          height,
          fontSize,
        });
      }

      let rawText = rawParts.join(' ').replace(/\s+/g, ' ').trim();
      const nonWhitespaceLength = rawText.replace(/\s+/g, '').length;
      const isLikelyScanned = nonWhitespaceLength < 20;

      let rows: ExtractedRow[];
      let ocrUsed = false;

      if ((useOcr && isLikelyScanned) || forceOcr) {
        onProgress?.(
          basePct,
          `Đang dựng ảnh nét cao, lọc dấu đỏ & dò khung bảng trang ${pageNum}...`,
        );

        const ocrScale = viewport.width < 700 ? 2.8 : 2.2;
        const renderViewport = page.getViewport({ scale: ocrScale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(renderViewport.width));
        canvas.height = Math.max(1, Math.round(renderViewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Trình duyệt không hỗ trợ Canvas 2D để chạy OCR.');
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

        const ocrRes = await scanRenderedPdfCanvasToRows(
          canvas,
          (ocrPct, ocrStatus) => {
            const combinedPct = Math.min(
              98,
              Math.round(basePct + (ocrPct / 100) * pageSpanPct),
            );
            onProgress?.(combinedPct, `Trang ${pageNum}: ${ocrStatus}`);
          },
        );

        rows = ocrRes.rows;
        rawText = ocrRes.rawText;
        ocrUsed = true;
      } else {
        rows = clusterItemsToRows(items, viewport.width);
        if (rows.length > 0) {
          rawText = rows.map((r) => r.cells.join('  ')).join('\n');
        }
      }

      results.push({
        pageNumber: pageNum,
        width: Math.round(viewport.width),
        height: Math.round(viewport.height),
        rows,
        rawText,
        isLikelyScanned,
        ocrUsed,
      });
    }

    onProgress?.(100, `Đã trích xuất hoàn tất ${results.length} trang PDF!`);
    return results;
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * Smartly convert clean numeric strings into real Excel numbers while preserving
 * leading-zero identifiers (phone numbers, tax codes, product codes) and dates.
 */
function parseSmartExcelCell(value: string): string | number {
  const trimmed = value.trim();
  if (!trimmed) return '';

  // Keep leading-zero strings (e.g. "0966251332", "01", "0045") as text
  if (/^0\d+$/.test(trimmed)) {
    return trimmed;
  }

  // Pure integer up to 15 digits (safe IEEE-754 integer precision)
  if (/^-?(?:0|[1-9]\d{0,14})$/.test(trimmed)) {
    return Number(trimmed);
  }

  // Vietnamese thousands separator with 2+ groups or with comma decimal: "18.500.000", "1.250,50"
  if (/^-?[1-9]\d{0,2}(\.\d{3}){2,}(,\d+)?$/.test(trimmed) || /^-?[1-9]\d{0,2}\.\d{3},\d+$/.test(trimmed)) {
    const num = Number(trimmed.replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(num)) return num;
  }

  // Vietnamese single thousands group (2-3 digits before dot + 3 digits after dot, e.g. "850.000", "12.500")
  if (/^-?[1-9]\d{1,2}\.\d{3}$/.test(trimmed)) {
    const num = Number(trimmed.replace(/\./g, ''));
    if (Number.isFinite(num)) return num;
  }

  // English thousands separator: "1,250,000" or "1,250.50"
  if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed.replace(/,/g, ''));
    if (Number.isFinite(num)) return num;
  }

  // Standard short decimal (e.g. "1.8", "0.45", "12.50")
  if (/^-?\d+\.\d{1,2}$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }

  // Vietnamese comma decimal (e.g. "0,45", "12,5")
  if (/^-?\d+,\d{1,2}$/.test(trimmed)) {
    const num = Number(trimmed.replace(',', '.'));
    if (Number.isFinite(num)) return num;
  }

  return trimmed;
}

function buildWorksheetWithAutoCols(aoa: Array<Array<string | number>>): XLSX.WorkSheet {
  const safeAoa =
    aoa.length > 0 ? aoa : [['(Không có dữ liệu văn bản trích xuất được)']];
  const ws = XLSX.utils.aoa_to_sheet(safeAoa);

  const maxCols = safeAoa.reduce((max, row) => Math.max(max, row.length), 0);
  const colWidths: Array<{ wch: number }> = [];

  for (let c = 0; c < maxCols; c++) {
    let maxLen = 8;
    for (const row of safeAoa) {
      const val = row[c];
      if (val === undefined || val === null) continue;
      const str = String(val);
      // Slight extra width for uppercase or Vietnamese wide glyphs
      const visualLen = Math.ceil(str.length * 1.08) + 2;
      if (visualLen > maxLen) {
        maxLen = visualLen;
      }
    }
    colWidths.push({ wch: Math.min(54, Math.max(8, maxLen)) });
  }

  ws['!cols'] = colWidths;
  return ws;
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  const cleaned = name.replace(/[:\\/?*[\]]/g, '_').trim().slice(0, 28) || 'Sheet';
  let candidate = cleaned;
  let counter = 2;
  while (usedNames.has(candidate)) {
    candidate = `${cleaned.slice(0, 25)}_${counter}`;
    counter++;
  }
  usedNames.add(candidate);
  return candidate;
}

/**
 * Export extracted PDF pages into an Excel (.xlsx) Blob using SheetJS.
 */
export function exportToExcel(
  pages: ExtractedPage[],
  baseFilename: string,
  mode: ExcelSheetMode,
): Blob {
  const wb = XLSX.utils.book_new();
  wb.Props = {
    Title: baseFilename,
    Author: 'VietPDF Studio',
    CreatedDate: new Date(),
  };

  const usedNames = new Set<string>();

  if (mode === 'per-page') {
    for (const page of pages) {
      const aoa: Array<Array<string | number>> = page.rows.map((row) =>
        row.cells.map((cell) => parseSmartExcelCell(cell)),
      );
      const ws = buildWorksheetWithAutoCols(aoa);
      const sheetName = sanitizeSheetName(`Trang_${page.pageNumber}`, usedNames);
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
    }
  } else {
    const mergedAoa: Array<Array<string | number>> = [];
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      if (pages.length > 1) {
        mergedAoa.push([`--- Trang ${page.pageNumber} ---`]);
      }
      if (page.rows.length === 0) {
        mergedAoa.push(['(Trang trống hoặc không trích xuất được văn bản)']);
      } else {
        for (const row of page.rows) {
          mergedAoa.push(row.cells.map((cell) => parseSmartExcelCell(cell)));
        }
      }
      if (i < pages.length - 1) {
        mergedAoa.push([]);
      }
    }
    const ws = buildWorksheetWithAutoCols(mergedAoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Tong_Hop');
  }

  const outArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([outArray], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function createStyledDocxTable(tableRows: ExtractedRow[]): Table {
  const maxCols = Math.max(
    1,
    ...tableRows.map((r) => r.cells.length),
  );

  const cellBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };

  const docxRows = tableRows.map((row, rowIdx) => {
    const isHeaderRow = rowIdx === 0 && tableRows.length >= 2;
    const isTotalRow =
      rowIdx === tableRows.length - 1 &&
      tableRows.length >= 3 &&
      row.cells.some((c) => /tổng|cộng|total/i.test(c));

    const cells: TableCell[] = [];
    for (let c = 0; c < maxCols; c++) {
      const cellText = (row.cells[c] ?? '').trim();
      const isRightAligned =
        !isHeaderRow &&
        /^[-+]?[\d.,]+(\s?(%|đ|VNĐ|VND))?$/i.test(cellText) &&
        cellText.length <= 24;

      cells.push(
        new TableCell({
          verticalAlign: VerticalAlign.CENTER,
          margins: {
            top: 80,
            bottom: 80,
            left: 110,
            right: 110,
          },
          shading: isHeaderRow
            ? {
                type: ShadingType.CLEAR,
                fill: 'E8F0FE',
                color: 'auto',
              }
            : isTotalRow
              ? {
                  type: ShadingType.CLEAR,
                  fill: 'F8FAFC',
                  color: 'auto',
                }
              : undefined,
          borders: {
            top: cellBorder,
            bottom: cellBorder,
            left: cellBorder,
            right: cellBorder,
          },
          children: [
            new Paragraph({
              alignment: isHeaderRow
                ? AlignmentType.CENTER
                : isRightAligned
                  ? AlignmentType.RIGHT
                  : AlignmentType.LEFT,
              spacing: { before: 20, after: 20 },
              children: [
                new TextRun({
                  text: cellText,
                  font: 'Arial',
                  size: isHeaderRow ? 20 : 19,
                  bold: isHeaderRow || isTotalRow,
                  color: isHeaderRow ? '1E3A8A' : '0F172A',
                }),
              ],
            }),
          ],
        }),
      );
    }

    return new TableRow({
      tableHeader: isHeaderRow,
      children: cells,
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: docxRows,
  });
}

async function canvasToPngUint8Array(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) {
    throw new Error('Không thể xuất ảnh PNG từ trang PDF.');
  }
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Export PDF pages into a Word (.docx) Blob in either:
 * - 'editable': Reconstructs Headings, Paragraphs, and native bordered Word Tables.
 * - 'layout-image': Renders each PDF page as a crisp full-width PNG image inside the document.
 */
export async function exportToDocx(
  file: File,
  pages: ExtractedPage[],
  baseFilename: string,
  mode: DocxConvertMode,
  onProgress?: (pct: number, msg: string) => void,
  options?: ExportDocxOptions,
): Promise<Blob> {
  const children: Array<Paragraph | Table> = [];

  if (mode === 'editable') {
    onProgress?.(15, 'Đang dựng cấu trúc tiêu đề, đoạn văn và bảng Word...');

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      const page = pages[pageIdx];
      if (pageIdx > 0) {
        children.push(new Paragraph({ children: [new PageBreak()] }));
      }

      if (page.rows.length === 0) {
        children.push(
          new Paragraph({
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: `(Trang ${page.pageNumber}: Không có nội dung văn bản trích xuất được)`,
                font: 'Arial',
                size: 20,
                italics: true,
                color: '64748B',
              }),
            ],
          }),
        );
        continue;
      }

      let r = 0;
      while (r < page.rows.length) {
        if (page.rows[r].cells.length >= 2) {
          const tableStart = r;
          while (r < page.rows.length && page.rows[r].cells.length >= 2) {
            r++;
          }
          const tableBlock = page.rows.slice(tableStart, r);
          children.push(createStyledDocxTable(tableBlock));
          children.push(new Paragraph({ spacing: { before: 80, after: 80 } }));
        } else {
          const row = page.rows[r];
          const text = (row.cells[0] ?? '').trim();
          if (text) {
            if (row.isHeading) {
              const isLargeHeading = (row.fontSize ?? 12) >= 15;
              children.push(
                new Paragraph({
                  heading: isLargeHeading ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
                  spacing: { before: 180, after: 100 },
                  children: [
                    new TextRun({
                      text,
                      font: 'Arial',
                      bold: true,
                      size: isLargeHeading ? 28 : 24,
                      color: '0F172A',
                    }),
                  ],
                }),
              );
            } else {
              children.push(
                new Paragraph({
                  spacing: { before: 40, after: 100 },
                  children: [
                    new TextRun({
                      text,
                      font: 'Arial',
                      size: 21,
                      color: '1E293B',
                    }),
                  ],
                }),
              );
            }
          }
          r++;
        }
      }

      const pct = Math.round(20 + ((pageIdx + 1) / Math.max(1, pages.length)) * 65);
      onProgress?.(pct, `Đã xử lý trang ${page.pageNumber} sang Word...`);
    }
  } else {
    // 'layout-image' mode: preserve exact visual layout as high-res embedded page images
    onProgress?.(5, 'Đang mở tệp PDF để dựng hình từng trang...');
    const data = new Uint8Array(await file.arrayBuffer());
    const pdfDoc = await pdfjsLib.getDocument({ data }).promise;

    try {
      for (let i = 0; i < pages.length; i++) {
        const pageMeta = pages[i];
        const pct = Math.round(10 + (i / Math.max(1, pages.length)) * 70);
        onProgress?.(
          pct,
          `Đang dựng ảnh độ nét cao trang ${pageMeta.pageNumber} (${i + 1}/${pages.length})...`,
        );

        const pdfPage = await pdfDoc.getPage(pageMeta.pageNumber);
        const renderScale = 2;
        const viewport = pdfPage.getViewport({ scale: renderScale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await pdfPage.render({ canvasContext: ctx, viewport }).promise;

        const pngBytes = await canvasToPngUint8Array(canvas);

        // Fit inside printable A4 content frame (approx 600px x 850px at 96 DPI)
        const maxWidth = 600;
        const maxHeight = 840;
        const aspect = viewport.width / Math.max(1, viewport.height);
        let targetW = maxWidth;
        let targetH = Math.round(targetW / aspect);
        if (targetH > maxHeight) {
          targetH = maxHeight;
          targetW = Math.round(targetH * aspect);
        }

        if (i > 0) {
          children.push(new Paragraph({ children: [new PageBreak()] }));
        }

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0 },
            children: [
              new ImageRun({
                type: 'png',
                data: pngBytes,
                transformation: {
                  width: targetW,
                  height: targetH,
                },
              }),
            ],
          }),
        );
      }

      if (options?.includeTextAppendix) {
        const hasAnyText = pages.some((p) => p.rawText.trim().length > 0);
        if (hasAnyText) {
          children.push(new Paragraph({ children: [new PageBreak()] }));
          children.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 120, after: 140 },
              children: [
                new TextRun({
                  text: 'PHỤ LỤC — VĂN BẢN TRÍCH XUẤT',
                  font: 'Arial',
                  bold: true,
                  size: 26,
                  color: '1E3A8A',
                }),
              ],
            }),
          );

          for (const page of pages) {
            children.push(
              new Paragraph({
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 160, after: 80 },
                children: [
                  new TextRun({
                    text: `Trang ${page.pageNumber}`,
                    font: 'Arial',
                    bold: true,
                    size: 22,
                    color: '334155',
                  }),
                ],
              }),
            );

            for (const row of page.rows) {
              const lineText = row.cells.filter(Boolean).join('   |   ');
              if (!lineText) continue;
              children.push(
                new Paragraph({
                  spacing: { before: 20, after: 60 },
                  children: [
                    new TextRun({
                      text: lineText,
                      font: 'Arial',
                      size: 19,
                      color: '1E293B',
                    }),
                  ],
                }),
              );
            }
          }
        }
      }
    } finally {
      await pdfDoc.destroy();
    }
  }

  onProgress?.(90, 'Đang đóng gói tệp Word (.docx)...');
  const doc = new Document({
    creator: 'VietPDF Studio',
    title: baseFilename,
    description: 'Được chuyển đổi cục bộ trên trình duyệt bằng VietPDF Studio',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 720,
              right: 720,
              bottom: 720,
              left: 720,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  onProgress?.(100, 'Hoàn tất tạo tệp Word (.docx)!');
  return blob;
}

/**
 * Generate a crisp 2-page Vietnamese sample PDF locally using pdf-lib + NotoSans-Regular.ttf
 * so users can test PDF -> Excel, PDF -> Word, and PDF Editor in 1 click.
 */
export async function generateSampleVietnamesePdf(): Promise<File> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  pdfDoc.setTitle('Bảng đối chiếu giao nhận hàng hóa — VietPDF Studio');
  pdfDoc.setAuthor('VietPDF Studio');

  const fontBytes = await loadVietnameseFontBytes();
  const font = fontBytes
    ? await pdfDoc.embedFont(fontBytes)
    : await pdfDoc.embedFont(StandardFonts.Helvetica);

  const hasUnicodeFont = Boolean(fontBytes);
  const safeText = (vi: string, asciiFallback: string) =>
    hasUnicodeFont ? vi : asciiFallback;

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 42;

  // ==================== PAGE 1: Bảng đối chiếu giao nhận hàng hóa (6 cols x 8 rows) ====================
  const page1 = pdfDoc.addPage([pageWidth, pageHeight]);

  // Top decorative accent bar
  page1.drawRectangle({
    x: 0,
    y: pageHeight - 10,
    width: pageWidth,
    height: 10,
    color: rgb(0.11, 0.31, 0.78),
  });

  page1.drawText(
    safeText(
      'CÔNG TY CỔ PHẦN THƯƠNG MẠI & VẬT TƯ VIỆT NAM',
      'CONG TY CO PHAN THUONG MAI & VAT TU VIET NAM',
    ),
    {
      x: marginX,
      y: pageHeight - 48,
      size: 11,
      font,
      color: rgb(0.11, 0.31, 0.78),
    },
  );

  page1.drawText(
    safeText(
      'Địa chỉ: 128 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh  •  MST: 0312456789',
      'Dia chi: 128 Nguyen Van Linh, Quan 7, TP. Ho Chi Minh  -  MST: 0312456789',
    ),
    {
      x: marginX,
      y: pageHeight - 64,
      size: 9,
      font,
      color: rgb(0.39, 0.45, 0.55),
    },
  );

  page1.drawText(
    safeText(
      'BẢNG ĐỐI CHIẾU GIAO NHẬN HÀNG HÓA',
      'BANG DOI CHIEU GIAO NHAN HANG HOA',
    ),
    {
      x: marginX,
      y: pageHeight - 104,
      size: 17,
      font,
      color: rgb(0.06, 0.09, 0.16),
    },
  );

  page1.drawText(
    safeText(
      'Số phiếu: 2026/BB-GNHH-048  |  Ngày lập: 15/05/2026  |  Đơn vị tiền tệ: VNĐ',
      'So phieu: 2026/BB-GNHH-048  |  Ngay lap: 15/05/2026  |  Don vi tien te: VND',
    ),
    {
      x: marginX,
      y: pageHeight - 124,
      size: 9.5,
      font,
      color: rgb(0.28, 0.33, 0.41),
    },
  );

  page1.drawText(
    safeText(
      'Khách hàng nhận: Công ty TNHH Xây dựng & Kết cấu Hòa Bình Thịnh (Dự án Nhà xưởng Khu CN Long Hậu)',
      'Khach hang nhan: Cong ty TNHH Xay dung & Ket cau Hoa Binh Thinh',
    ),
    {
      x: marginX,
      y: pageHeight - 144,
      size: 9.5,
      font,
      color: rgb(0.12, 0.16, 0.23),
    },
  );

  // 6 columns x 8 rows (1 header + 6 items + 1 total row)
  const colSpecs = [
    { x: marginX, width: 34, align: 'center' as const },
    { x: marginX + 34, width: 68, align: 'left' as const },
    { x: marginX + 102, width: 204, align: 'left' as const },
    { x: marginX + 306, width: 52, align: 'center' as const },
    { x: marginX + 358, width: 62, align: 'right' as const },
    { x: marginX + 420, width: 92, align: 'right' as const },
  ];
  const tableTotalWidth = colSpecs.reduce((sum, c) => sum + c.width, 0);

  const tableData: string[][] = [
    [
      'STT',
      safeText('Mã hàng', 'Ma hang'),
      safeText('Tên hàng hóa & Quy cách', 'Ten hang hoa & Quy cach'),
      safeText('ĐVT', 'DVT'),
      safeText('Số lượng', 'So luong'),
      safeText('Thành tiền', 'Thanh tien'),
    ],
    [
      '1',
      'TH-5050',
      safeText('Thép hộp mạ kẽm 50x50x1.8mm', 'Thep hop ma kem 50x50x1.8mm'),
      safeText('Cây', 'Cay'),
      '120',
      '28.800.000',
    ],
    [
      '2',
      'TL-045',
      safeText('Tôn lạnh màu xanh ngọc 0.45mm', 'Ton lanh mau xanh ngoc 0.45mm'),
      safeText('Mét', 'Met'),
      '450',
      '39.150.000',
    ],
    [
      '3',
      'TT-SS400',
      safeText('Thép tấm cán nóng SS400 dày 6mm', 'Thep tam can nong SS400 6mm'),
      safeText('Tấm', 'Tam'),
      '35',
      '45.500.000',
    ],
    [
      '4',
      'XG-C150',
      safeText('Xà gồ C150x50x20x2.0mm mạ kẽm', 'Xa go C150x50x20x2.0mm'),
      safeText('Cây', 'Cay'),
      '80',
      '19.200.000',
    ],
    [
      '5',
      'LT-D6150',
      safeText('Lưới thép hàn D6 ô 150x150mm', 'Luoi thep han D6 150x150mm'),
      safeText('Tấm', 'Tam'),
      '60',
      '6.900.000',
    ],
    [
      '6',
      'BL-M20',
      safeText('Bu lông neo móng M20x600 kèm tán', 'Bu long neo mong M20x600'),
      safeText('Bộ', 'Bo'),
      '140',
      '2.800.000',
    ],
    [
      '-',
      'TONG',
      safeText('Tổng cộng giá trị giao nhận (chưa VAT)', 'Tong cong gia tri giao nhan'),
      safeText('VNĐ', 'VND'),
      '885',
      '142.350.000',
    ],
  ];

  const tableTopY = pageHeight - 172;
  const rowHeight = 32;

  for (let r = 0; r < tableData.length; r++) {
    const rowTop = tableTopY - r * rowHeight;
    const rowBottom = rowTop - rowHeight;
    const isHeader = r === 0;
    const isTotal = r === tableData.length - 1;

    // Row fill
    if (isHeader) {
      page1.drawRectangle({
        x: marginX,
        y: rowBottom,
        width: tableTotalWidth,
        height: rowHeight,
        color: rgb(0.91, 0.94, 0.99),
      });
    } else if (isTotal) {
      page1.drawRectangle({
        x: marginX,
        y: rowBottom,
        width: tableTotalWidth,
        height: rowHeight,
        color: rgb(0.95, 0.97, 0.99),
      });
    } else if (r % 2 === 0) {
      page1.drawRectangle({
        x: marginX,
        y: rowBottom,
        width: tableTotalWidth,
        height: rowHeight,
        color: rgb(0.985, 0.99, 0.996),
      });
    }

    // Horizontal border
    page1.drawLine({
      start: { x: marginX, y: rowTop },
      end: { x: marginX + tableTotalWidth, y: rowTop },
      thickness: isHeader ? 1 : 0.6,
      color: rgb(0.75, 0.81, 0.88),
    });

    // Draw cell text
    const fontSize = isHeader ? 9.5 : 9;
    const textColor = isHeader
      ? rgb(0.1, 0.23, 0.54)
      : isTotal
        ? rgb(0.06, 0.09, 0.16)
        : rgb(0.15, 0.2, 0.28);

    for (let c = 0; c < colSpecs.length; c++) {
      const col = colSpecs[c];
      const cellStr = tableData[r][c];
      const textWidth = font.widthOfTextAtSize(cellStr, fontSize);
      const padding = 6;

      let textX = col.x + padding;
      if (col.align === 'center') {
        textX = col.x + (col.width - textWidth) / 2;
      } else if (col.align === 'right') {
        textX = col.x + col.width - padding - textWidth;
      }

      page1.drawText(cellStr, {
        x: textX,
        y: rowBottom + 11,
        size: fontSize,
        font,
        color: textColor,
      });
    }
  }

  // Bottom border + vertical gridlines
  const tableBottomY = tableTopY - tableData.length * rowHeight;
  page1.drawLine({
    start: { x: marginX, y: tableBottomY },
    end: { x: marginX + tableTotalWidth, y: tableBottomY },
    thickness: 1,
    color: rgb(0.75, 0.81, 0.88),
  });

  for (let c = 0; c <= colSpecs.length; c++) {
    const xLine =
      c < colSpecs.length ? colSpecs[c].x : marginX + tableTotalWidth;
    page1.drawLine({
      start: { x: xLine, y: tableTopY },
      end: { x: xLine, y: tableBottomY },
      thickness: 0.6,
      color: rgb(0.75, 0.81, 0.88),
    });
  }

  page1.drawText(
    safeText(
      'Ghi chú: Thuế GTGT 10% tương đương 14.235.000 VNĐ. Tổng thanh toán sau thuế: 156.585.000 VNĐ.',
      'Ghi chu: Thue GTGT 10% tuong duong 14.235.000 VND. Tong thanh toan sau thue: 156.585.000 VND.',
    ),
    {
      x: marginX,
      y: tableBottomY - 26,
      size: 9.5,
      font,
      color: rgb(0.2, 0.26, 0.35),
    },
  );

  page1.drawText(
    safeText(
      'Tài liệu mẫu Tiếng Việt tạo cục bộ bởi VietPDF Studio — Trang 1/2',
      'Tai lieu mau tao cuc bo boi VietPDF Studio - Trang 1/2',
    ),
    {
      x: marginX,
      y: 36,
      size: 8.5,
      font,
      color: rgb(0.55, 0.6, 0.68),
    },
  );

  // ==================== PAGE 2: Biên bản xác nhận & ghi chú tiếng Việt ====================
  const page2 = pdfDoc.addPage([pageWidth, pageHeight]);

  page2.drawRectangle({
    x: 0,
    y: pageHeight - 10,
    width: pageWidth,
    height: 10,
    color: rgb(0.11, 0.31, 0.78),
  });

  page2.drawText(
    safeText(
      'BIÊN BẢN XÁC NHẬN CHẤT LƯỢNG & GHI CHÚ GIAO NHẬN',
      'BIEN BAN XAC NHAN CHAT LUONG & GHI CHU GIAO NHAN',
    ),
    {
      x: marginX,
      y: pageHeight - 62,
      size: 16,
      font,
      color: rgb(0.06, 0.09, 0.16),
    },
  );

  const paragraphs: Array<{ heading?: boolean; text: string }> = [
    {
      heading: true,
      text: safeText(
        '1. Xác nhận kiểm tra quy cách & số lượng',
        '1. Xac nhan kiem tra quy cach & so luong',
      ),
    },
    {
      text: safeText(
        'Hai bên đã tiến hành kiểm đếm thực tế tại công trường Dự án Nhà xưởng Khu CN Long Hậu. Toàn bộ 06 danh mục vật tư thép hộp, tôn lạnh, thép tấm, xà gồ, lưới hàn và bu lông neo đều đúng chủng loại, độ dày và tiêu chuẩn chất lượng theo Hợp đồng kinh tế đã ký.',
        'Hai ben da tien hanh kiem dem thuc te tai cong truong. Toan bo 06 danh muc vat tu deu dung chung loai, do day va tieu chuan chat luong.',
      ),
    },
    {
      heading: true,
      text: safeText(
        '2. Chứng từ đi kèm & Điều khoản thanh toán',
        '2. Chung tu di kem & Dieu khoan thanh toan',
      ),
    },
    {
      text: safeText(
        '• Giấy chứng nhận xuất xưởng (CO/CQ) bản sao y của nhà máy sản xuất cho từng lô vật tư.',
        '- Giay chung nhan xuat xuong (CO/CQ) ban sao y cua nha may san xuat.',
      ),
    },
    {
      text: safeText(
        '• Hóa đơn điện tử GTGT 10% xuất trong vòng 03 ngày làm việc kể từ ngày ký biên bản đối chiếu.',
        '- Hoa don dien tu GTGT 10% xuat trong vong 03 ngay lam viec.',
      ),
    },
    {
      text: safeText(
        '• Thời hạn thanh toán chuyển khoản: 15 ngày kể từ khi Bên nhận tiếp nhận đủ bộ hồ sơ thanh toán hợp lệ.',
        '- Thoi han thanh toan chuyen khoan: 15 ngay ke tu khi nhan du ho so.',
      ),
    },
    {
      heading: true,
      text: safeText(
        '3. Ghi chú kiểm thử chuyển đổi & chỉnh sửa PDF',
        '3. Ghi chu kiem thu chuyen doi & chinh sua PDF',
      ),
    },
    {
      text: safeText(
        'Tệp PDF mẫu này hỗ trợ đầy đủ dấu Tiếng Việt Unicode. Bạn có thể chuyển đổi ngay sang Excel (.xlsx) để kiểm tra bảng 6 cột ở Trang 1, xuất sang Word (.docx), hoặc mở trong Trình sửa PDF để thêm chữ ký tay và đóng dấu xác nhận bên dưới.',
        'Tep PDF mau nay giup ban kiem thu chuyen doi sang Excel, Word va chinh sua PDF truc tuyen.',
      ),
    },
  ];

  // Helper to wrap long Vietnamese lines cleanly within page width
  const maxLineWidth = pageWidth - marginX * 2;
  let cursorY = pageHeight - 102;

  for (const para of paragraphs) {
    const size = para.heading ? 12 : 10.5;
    const lineHeight = para.heading ? 20 : 17;
    if (para.heading) {
      cursorY -= 8;
    }

    const words = para.text.split(' ');
    let line = '';

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) > maxLineWidth && line) {
        page2.drawText(line, {
          x: marginX,
          y: cursorY,
          size,
          font,
          color: para.heading ? rgb(0.11, 0.31, 0.78) : rgb(0.15, 0.2, 0.28),
        });
        cursorY -= lineHeight;
        line = word;
      } else {
        line = candidate;
      }
    }

    if (line) {
      page2.drawText(line, {
        x: marginX,
        y: cursorY,
        size,
        font,
        color: para.heading ? rgb(0.11, 0.31, 0.78) : rgb(0.15, 0.2, 0.28),
      });
      cursorY -= lineHeight + 6;
    }
  }

  // Two-column signature block at bottom of Page 2
  const sigY = Math.min(cursorY - 34, 240);
  page2.drawText(
    safeText('ĐẠI DIỆN BÊN GIAO', 'DAI DIEN BEN GIAO'),
    { x: marginX + 44, y: sigY, size: 11, font, color: rgb(0.06, 0.09, 0.16) },
  );
  page2.drawText(
    safeText('ĐẠI DIỆN BÊN NHẬN', 'DAI DIEN BEN NHAN'),
    { x: pageWidth - marginX - 180, y: sigY, size: 11, font, color: rgb(0.06, 0.09, 0.16) },
  );

  page2.drawText(
    safeText('(Ký, ghi rõ họ tên & đóng dấu)', '(Ky, ghi ro ho ten & dong dau)'),
    { x: marginX + 26, y: sigY - 18, size: 9, font, color: rgb(0.42, 0.48, 0.56) },
  );
  page2.drawText(
    safeText('(Ký, ghi rõ họ tên & đóng dấu)', '(Ky, ghi ro ho ten & dong dau)'),
    { x: pageWidth - marginX - 198, y: sigY - 18, size: 9, font, color: rgb(0.42, 0.48, 0.56) },
  );

  // Subtle signature boxes
  page2.drawRectangle({
    x: marginX + 16,
    y: sigY - 108,
    width: 190,
    height: 76,
    borderColor: rgb(0.8, 0.85, 0.91),
    borderWidth: 0.8,
  });
  page2.drawRectangle({
    x: pageWidth - marginX - 208,
    y: sigY - 108,
    width: 190,
    height: 76,
    borderColor: rgb(0.8, 0.85, 0.91),
    borderWidth: 0.8,
  });

  page2.drawText(
    safeText(
      'Tài liệu mẫu Tiếng Việt tạo cục bộ bởi VietPDF Studio — Trang 2/2',
      'Tai lieu mau tao cuc bo boi VietPDF Studio - Trang 2/2',
    ),
    {
      x: marginX,
      y: 36,
      size: 8.5,
      font,
      color: rgb(0.55, 0.6, 0.68),
    },
  );

  const pdfBytes = await pdfDoc.save();
  const safeBytes = new Uint8Array(pdfBytes);
  return new File([safeBytes], 'Mau_Bang_Doi_Chieu_Giao_Nhan_Tieng_Viet.pdf', {
    type: 'application/pdf',
  });
}
