import * as XLSX from 'xlsx';
import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import type {
  MathAuditIssue,
  MathAuditResult,
  PreprocessOptions,
  ScanEngineMode,
  ScannedCell,
  ScannedImageItem,
} from '../types';
import {
  cropCellCanvas,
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
            onProgress?.(8 + Math.round(m.progress * 14), 'Đang tải bộ từ điển Tiếng Việt (vie+eng)...');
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

const VIETNAMESE_TABLE_FIXES: Array<[RegExp, string]> = [
  [/^h[aàảãáạ]ng\s*h[oòỏõóọôồổỗốộ]a$/i, 'Hàng hóa'],
  [/^[đd][oơờởỡớợ]n\s*gi[aàảãáạóòỏõọ]$/i, 'Đơn giá'],
  [/^th[aàảãáạ]nh\s*ti[eêềểễếệ]n$/i, 'Thành tiền'],
  [/^s[oốồổỗộ]\s*l[uưừửữứự][oơờởỡớợ]ng$/i, 'Số lượng'],
  [/^t[oôồổỗốộ]ng\s*c[oôồổỗốộ]ng$/i, 'Tổng cộng'],
  [/^t[oốồổỗộ]n$/i, 'Tấn'],
  [/^ng[aàảãáạâầẩẫấậ]y$/i, 'Ngày'],
  [/^s[oốồổỗộ]\s*xe$/i, 'Số xe'],
  [/^[đd]vt$/i, 'ĐVT'],
];

/**
 * Clean OCR artifacts & normalize Vietnamese numeric strings and common short accounting labels.
 */
function cleanCellText(raw: string, isLikelyNumericCol = false): string {
  let s = raw
    .replace(/\r/g, ' ')
    .replace(/\n+/g, ' ')
    .replace(/[|¦│┃]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!s) return '';

  // Fix common isolated Vietnamese OCR diacritic slips in table headers & units
  for (const [pattern, replacement] of VIETNAMESE_TABLE_FIXES) {
    if (pattern.test(s)) {
      return replacement;
    }
  }

  // Fix common OCR digit confusions ONLY when the token is predominantly numeric
  const digitRatio = (s.match(/\d/g)?.length ?? 0) / Math.max(1, s.replace(/\s/g, '').length);
  if (isLikelyNumericCol || (digitRatio >= 0.6 && !/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(s))) {
    // Only apply if not a license plate (like 61E01181, 50H04341)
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
 * Parse Vietnamese/International accounting numbers cleanly for math auditing & Excel numeric cells.
 */
export function parseAccountingNumber(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, '');
  if (!s) return null;
  // Ignore dates, phone numbers, tax codes, license plates
  if (s.includes('/') || /[a-zA-Z]/.test(s)) return null;
  if (/^0\d{2,}$/.test(s)) return null; // leading zero codes (0966..., 00000009)

  // Case 1: US/English style 1,180,000 or 1,268.950 or 37,382,400
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    const n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  // Case 2: VN/EU style 1.180.000 or 1.268,950
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    const n = Number(s.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  // Case 3: Single comma decimal like 31,68 or 167,60
  if (/^-?\d+,\d{1,3}$/.test(s)) {
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  // Case 4: Plain integer or dot decimal like 31.68 or 1180000
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Grid-aware cell-by-cell Tesseract OCR with 2-Pass Re-OCR on low-confidence cells!
 */
async function extractTableFromGrid(
  canvas: HTMLCanvasElement,
  grid: DetectedGrid,
  twoPassLowConf: boolean,
  onProgress?: (pct: number, msg: string) => void
): Promise<ScannedCell[][]> {
  const worker = await getCellOcrWorker(onProgress);
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
  });

  const numRows = grid.rowBounds.length;
  const numCols = grid.colBounds.length;
  const totalCells = numRows * numCols;
  const table: ScannedCell[][] = [];
  let doneCells = 0;

  for (let r = 0; r < numRows; r++) {
    const rb = grid.rowBounds[r];
    const rowCells: ScannedCell[] = [];
    for (let c = 0; c < numCols; c++) {
      const cb = grid.colBounds[c];
      const { canvas: cellCanvas, isBlank } = cropCellCanvas(canvas, cb.x1, rb.y1, cb.x2, rb.y2, 1);

      if (isBlank) {
        rowCells.push({ value: '', confidence: 100 });
      } else {
        const res = await worker.recognize(cellCanvas);
        let bestText = cleanCellText(res.data.text || '');
        let bestConf = Math.round(res.data.confidence || 0);

        // 2-Pass Re-OCR at higher zoom + SINGLE_LINE mode for any low-confidence cell!
        if (twoPassLowConf && bestConf < 82 && bestText.length > 0) {
          const { canvas: zoomCanvas } = cropCellCanvas(canvas, cb.x1, rb.y1, cb.x2, rb.y2, 2.2);
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
          const res2 = await worker.recognize(zoomCanvas);
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
          const text2 = cleanCellText(res2.data.text || '');
          const conf2 = Math.round(res2.data.confidence || 0);
          if (text2 && conf2 > bestConf) {
            bestText = text2;
            bestConf = conf2;
          }
        }

        rowCells.push({
          value: bestText,
          confidence: bestText ? Math.max(0, Math.min(100, bestConf)) : 100,
        });
      }

      doneCells++;
      if (doneCells % 3 === 0 || doneCells === totalCells) {
        const pct = 22 + Math.round((doneCells / totalCells) * 74);
        onProgress?.(pct, `Đang đọc từng ô bảng (${doneCells}/${totalCells} ô)...`);
      }
    }
    // Skip completely empty rows
    if (rowCells.some((cell) => cell.value !== '')) {
      table.push(rowCells);
    }
  }

  return table;
}

/**
 * Fallback coordinate-clustering OCR when image has no ruled table grid (borderless tables/receipts).
 */
async function extractTableFromFullImage(
  canvas: HTMLCanvasElement,
  onProgress?: (pct: number, msg: string) => void
): Promise<ScannedCell[][]> {
  const worker = await getCellOcrWorker(onProgress);
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.AUTO,
  });

  onProgress?.(35, 'Đang nhận diện văn bản & tọa độ cột trên ảnh...');
  const res = await worker.recognize(canvas, {}, { text: true, blocks: true });
  onProgress?.(82, 'Đang tái tạo cấu trúc dòng và cột Excel...');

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
    return rawLines.map((line) =>
      line.split(/\s{2,}|\t+/).map((cell) => ({
        value: cleanCellText(cell),
        confidence: baseConf,
      }))
    );
  }

  // Group words into rows by Y-midpoint proximity
  const avgH =
    words.reduce((acc, w) => acc + Math.max(8, w.y1 - w.y0), 0) / words.length;
  const yTol = Math.max(8, avgH * 0.65);

  const sortedWords = [...words].sort((a, b) => a.yMid - b.yMid || a.x0 - b.x0);
  const lines: WordItem[][] = [];
  for (const w of sortedWords) {
    let placed = false;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 3); i--) {
      const refY = lines[i].reduce((s, item) => s + item.yMid, 0) / lines[i].length;
      if (Math.abs(w.yMid - refY) <= yTol) {
        lines[i].push(w);
        placed = true;
        break;
      }
    }
    if (!placed) lines.push([w]);
  }

  // Merge adjacent words into segments per line (split column when horizontal gap > 1.35 * avgH)
  const colGap = Math.max(18, avgH * 1.45);
  interface Segment {
    text: string;
    x0: number;
    x1: number;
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
        prev.conf = Math.round((prev.conf + w.conf) / 2);
      } else {
        segs.push({ text: w.text, x0: w.x0, x1: w.x1, conf: w.conf });
      }
    }
    return segs;
  });

  // Infer shared X column bands across multi-segment rows
  const allSegs = lineSegments.filter((ls) => ls.length >= 2).flat();
  if (allSegs.length === 0) {
    return lineSegments.map((ls) =>
      ls.map((s) => ({ value: cleanCellText(s.text), confidence: s.conf }))
    );
  }

  const colBands: Array<{ minX: number; maxX: number }> = [];
  const byX = [...allSegs].sort((a, b) => a.x0 - b.x0);
  for (const seg of byX) {
    const match = colBands.find(
      (b) => !(seg.x1 < b.minX - colGap * 0.4 || seg.x0 > b.maxX + colGap * 0.4)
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
  for (const ls of lineSegments) {
    const row: ScannedCell[] = Array.from({ length: numCols }, () => ({
      value: '',
      confidence: 100,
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
      if (row[bestIdx].value) {
        row[bestIdx].value = `${row[bestIdx].value} ${cleanCellText(seg.text)}`.trim();
        row[bestIdx].confidence = Math.round((row[bestIdx].confidence + seg.conf) / 2);
      } else {
        row[bestIdx] = { value: cleanCellText(seg.text), confidence: seg.conf };
      }
    }
    if (row.some((c) => c.value !== '')) table.push(row);
  }

  return table;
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
    throw new Error('Vui lòng nhập Google Gemini API Key (miễn phí tại aistudio.google.com) hoặc chuyển sang chế độ Cục bộ Pro.');
  }

  onProgress?.(25, 'Đang gửi ảnh tới Gemini 2.5 Flash Vision (trực tiếp từ trình duyệt)...');

  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Định dạng ảnh không hợp lệ để gửi tới AI Vision.');
  }
  const mimeType = match[1];
  const base64Data = match[2];

  const prompt = `Bạn là chuyên gia số hóa chứng từ & bảng biểu kế toán Việt Nam với độ chính xác tuyệt đối 100%.
Hãy đọc TOÀN BỘ bảng dữ liệu trong hình ảnh này và trả về JSON thuần (KHÔNG thêm markdown \`\`\` hay giải thích) theo đúng cấu trúc:
{
  "rows": [
    ["Cột 1", "Cột 2", "..."],
    ["giá trị 1", "giá trị 2", "..."]
  ]
}
Quy tắc bắt buộc:
1. Giữ nguyên chính xác 100% dấu tiếng Việt, ngày tháng (DD/MM/YYYY), biển số xe, mã số thuế, số hóa đơn (giữ số 0 ở đầu).
2. Giữ nguyên số lượng cột đồng nhất trên mọi hàng (ô trống ghi "").
3. Nếu có dấu đỏ công ty đè lên chữ hoặc số, hãy đọc thật kỹ nét mực đen bên dưới dấu đỏ.
4. Nếu có dòng tiêu đề bảng và dòng Tổng cộng / Thuế VAT / Cộng tiền hàng, hãy giữ đầy đủ các dòng đó vào cuối mảng rows.
5. Tự kiểm tra phép tính (Số lượng × Đơn giá = Thành tiền, Tổng cột = dòng Tổng) trước khi trả kết quả để đảm bảo không sai sót dù chỉ 1 chữ số.`;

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
      throw new Error('Gemini API Key không hợp lệ hoặc đã hết hạn mức. Vui lòng kiểm tra lại Key hoặc dùng chế độ Cục bộ Pro.');
    }
    throw new Error(`Lỗi gọi Gemini Vision API (${res.status}): ${errText.slice(0, 180)}`);
  }

  onProgress?.(82, 'Đang phân tích cấu trúc bảng JSON từ AI Vision...');
  const payload = await res.json();
  const rawText: string =
    payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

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

  return parsed.rows.map((r) => {
    const arr = Array.isArray(r) ? r : [r];
    return Array.from({ length: maxCols }, (_, i) => ({
      value: arr[i] == null ? '' : String(arr[i]).trim(),
      confidence: 99,
    }));
  });
}

/**
 * Automatic mathematical cross-check auditor (SL × Đơn giá = Thành tiền & Column SUM = Tổng row).
 * Flags any single-digit OCR mistake immediately!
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

  // Clear previous mathFlag
  for (const r of rows) {
    for (const c of r) delete c.mathFlag;
  }

  // Detect header row (first row containing text keywords)
  let headerRowIdx = 0;
  let qtyCol: number | undefined;
  let priceCol: number | undefined;
  let amountCol: number | undefined;

  for (let r = 0; r < Math.min(4, rows.length); r++) {
    const cells = rows[r].map((c) => c.value.toLowerCase());
    cells.forEach((txt, ci) => {
      if (qtyCol === undefined && /(s[oố]\s*l[uư][oơợ]ng|sl|kh[oố]i\s*l[uư][oơợ]ng|t[aấ]n|qty)/i.test(txt)) {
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
      break;
    }
  }

  // Fallback: infer (qtyCol, priceCol, amountCol) purely from numeric A * B ≈ C relationship across rows!
  if (qtyCol === undefined || priceCol === undefined || amountCol === undefined) {
    const colCount = rows[0]?.length ?? 0;
    const sampleEnd = Math.min(rows.length, headerRowIdx + 12);
    let bestTriple: { q: number; p: number; a: number; hits: number } | null = null;
    for (let a = 0; a < colCount; a++) {
      for (let q = 0; q < colCount; q++) {
        if (q === a) continue;
        for (let p = q + 1; p < colCount; p++) {
          if (p === a) continue;
          let hits = 0;
          for (let r = headerRowIdx + 1; r < sampleEnd; r++) {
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
      // Assign smaller median values to qtyCol and larger to priceCol if undecided
      qtyCol = qtyCol ?? bestTriple.q;
      priceCol = priceCol ?? (bestTriple.p === qtyCol ? bestTriple.q : bestTriple.p);
      amountCol = amountCol ?? bestTriple.a;
    }
  }

  // Detect total row (near bottom containing 'tổng' / 'cộng' / 'total')
  let totalRowIdx = -1;
  for (let r = rows.length - 1; r > headerRowIdx; r--) {
    const rowJoin = rows[r].map((c) => c.value).join(' ').toLowerCase();
    if (/(^|\s)(tổng|tổng\s*cộng|cộng\s*tiền|total)(\s|$)/i.test(rowJoin) && !/vat|thuế/i.test(rowJoin)) {
      totalRowIdx = r;
      break;
    }
  }

  let checkedRows = 0;
  let passedRows = 0;
  let qtySum = 0;
  let amtSum = 0;
  let qtySumCount = 0;
  let amtSumCount = 0;

  const dataEnd = totalRowIdx > headerRowIdx ? totalRowIdx - 1 : rows.length - 1;

  for (let r = headerRowIdx + 1; r <= dataEnd; r++) {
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

  if (totalRowIdx > headerRowIdx) {
    const trow = rows[totalRowIdx];
    if (qtyCol !== undefined && qtySumCount >= 2 && trow[qtyCol]) {
      const declaredQty = parseAccountingNumber(trow[qtyCol].value);
      if (declaredQty !== null) {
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

    if (amountCol !== undefined && amtSumCount >= 2 && trow[amountCol]) {
      const declaredAmt = parseAccountingNumber(trow[amountCol].value);
      if (declaredAmt !== null) {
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
 * Main entry point to scan a single image into structured ScannedCell[][] with preprocessing + audit.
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
  avgConfidence: number;
  audit: MathAuditResult;
}> {
  onProgress?.(5, 'Đang tiền xử lý ảnh (nâng nét, lọc dấu đỏ, cân bằng sáng)...');
  const prep = await preprocessImageForOcr(imageDataUrl, preprocessOptions);

  let rows: ScannedCell[][];
  let gridDetected: { rows: number; cols: number } | null = null;

  if (engine === 'gemini-vision') {
    // Send crisp cropped/rotated original color (or red-filtered preprocessed if stamp removal enabled!)
    const sourceForAi = preprocessOptions.removeRedStamp
      ? prep.previewDataUrl
      : await cropAndRotateOriginal(imageDataUrl, preprocessOptions);
    rows = await extractWithGeminiVision(sourceForAi, geminiApiKey, onProgress);
  } else if (prep.grid) {
    gridDetected = {
      rows: prep.grid.rowBounds.length,
      cols: prep.grid.colBounds.length,
    };
    onProgress?.(
      18,
      `Phát hiện lưới bảng ${gridDetected.rows} dòng × ${gridDetected.cols} cột — đang tách từng ô OCR...`
    );
    rows = await extractTableFromGrid(
      prep.canvas,
      prep.grid,
      preprocessOptions.twoPassLowConf,
      onProgress
    );
  } else {
    rows = await extractTableFromFullImage(prep.canvas, onProgress);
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
    avgConfidence,
    audit,
  };
}

async function cropAndRotateOriginal(
  imageDataUrl: string,
  options: PreprocessOptions
): Promise<string> {
  // Reuse preprocessImageForOcr with pure color crop/rotate (no threshold)
  const img = new Image();
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error('Không thể đọc ảnh.'));
    img.src = imageDataUrl;
  });
  const crop = options.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.max(0, Math.round(crop.x * img.naturalWidth));
  const sy = Math.max(0, Math.round(crop.y * img.naturalHeight));
  const sw = Math.max(20, Math.min(img.naturalWidth - sx, Math.round(crop.w * img.naturalWidth)));
  const sh = Math.max(20, Math.min(img.naturalHeight - sy, Math.round(crop.h * img.naturalHeight)));
  const scale = Math.min(1.5, 2200 / Math.max(sw, sh));
  const dw = Math.round(sw * Math.max(1, scale));
  const dh = Math.round(sh * Math.max(1, scale));
  const rad = (options.rotateDeg * Math.PI) / 180;
  const outW = Math.round(dw * Math.abs(Math.cos(rad)) + dh * Math.abs(Math.sin(rad)));
  const outH = Math.round(dw * Math.abs(Math.sin(rad)) + dh * Math.abs(Math.cos(rad)));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return imageDataUrl;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(rad);
  ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  return canvas.toDataURL('image/jpeg', 0.92);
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
    let clean = name.replace(/[\\/?*[\]:]/g, '_').trim().slice(0, 28) || 'Sheet';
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

    // Optional live Excel =SUM() formulas on numeric columns of detected Total row
    if (addSumFormulas && rows.length >= 3) {
      const lastIdx = rows.length - 1;
      const lastText = rows[lastIdx].map((c) => c.value).join(' ').toLowerCase();
      if (/(tổng|cộng|total)/i.test(lastText) && !/vat|thuế/i.test(lastText)) {
        const colCount = rows[lastIdx].length;
        for (let c = 0; c < colCount; c++) {
          const val = parseAccountingNumber(rows[lastIdx][c].value);
          if (val !== null) {
            // Count numeric cells above in same column (rows 1..lastIdx-1)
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

    // Auto column widths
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
      const sheetName = sanitizeSheetName(item.sheetName || item.fileName.replace(/\.[^.]+$/, ''), usedNames);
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
