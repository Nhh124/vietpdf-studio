import JSZip from 'jszip';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt-lite';
import { createWorker, OEM, PSM } from 'tesseract.js';
import type {
  CropMarginsMm,
  HeaderFooterBatesOptions,
  PdfComparePageResult,
  PdfMetadataFields,
  ProtectPdfOptions,
} from '../types';
import { parsePageRange } from './pdfConverter';
import { loadVietnameseFontBytes, pdfjsLib } from './pdfSetup';

function sanitizeWinAnsi(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function hexToRgbColor(hex: string) {
  let clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) clean = clean.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return rgb(0.15, 0.2, 0.28);
  return rgb(
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255
  );
}

async function embedVietnameseOrFallbackFont(doc: PDFDocument): Promise<{ font: PDFFont; isUnicode: boolean }> {
  doc.registerFontkit(fontkit);
  const fontBytes = await loadVietnameseFontBytes();
  if (fontBytes && fontBytes.byteLength > 0) {
    try {
      const font = await doc.embedFont(fontBytes);
      return { font, isUnicode: true };
    } catch {
      // Fallback below
    }
  }
  const font = await doc.embedFont(StandardFonts.Helvetica);
  return { font, isUnicode: false };
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const match = /^data:[^;,]+;base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) throw new Error('Dữ liệu hình ảnh không hợp lệ.');
  const bin = atob(match[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * 1. MERGE PDF PRO: Combine multiple PDFs with optional custom page range per file.
 */
export interface MergePdfInputItem {
  file: File;
  pageRange?: string; // e.g. "1-3, 5" or empty for all
}

export async function mergePdfFiles(
  items: MergePdfInputItem[],
  onProgress?: (pct: number, msg: string) => void
): Promise<{ blob: Blob; totalPages: number }> {
  if (items.length === 0) throw new Error('Vui lòng chọn ít nhất 1 file PDF để gộp.');
  const outDoc = await PDFDocument.create();
  let totalPages = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    onProgress?.(
      Math.round((i / items.length) * 90),
      `Đang gộp tệp ${i + 1}/${items.length}: ${item.file.name}...`
    );
    const bytes = new Uint8Array(await item.file.arrayBuffer());
    const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const srcCount = srcDoc.getPageCount();
    const target1Based = parsePageRange(item.pageRange, srcCount);
    const indices = target1Based.map((p) => p - 1);
    const copied = await outDoc.copyPages(srcDoc, indices);
    copied.forEach((p) => outDoc.addPage(p));
    totalPages += copied.length;
  }

  onProgress?.(96, 'Đang đóng gói tệp PDF gộp...');
  const saved = await outDoc.save();
  onProgress?.(100, `Đã gộp hoàn tất ${totalPages} trang từ ${items.length} file PDF!`);
  return {
    blob: new Blob([new Uint8Array(saved)], { type: 'application/pdf' }),
    totalPages,
  };
}

/**
 * 2. SPLIT PDF PRO:
 * - 'ranges': split by semicolon-separated ranges like "1-3; 4-6; 7-10"
 * - 'fixed': split every N pages per output PDF
 * - 'single': extract every single page into its own PDF
 * Returns single PDF blob if only 1 output, or a .zip Blob containing all split PDFs.
 */
export type SplitPdfMode = 'ranges' | 'fixed' | 'single';

export interface SplitPdfResult {
  blob: Blob;
  isZip: boolean;
  fileName: string;
  parts: Array<{ name: string; pageCount: number; pagesLabel: string }>;
}

export async function splitPdfFile(
  file: File,
  mode: SplitPdfMode,
  options: { rangesSpec?: string; pagesPerPart?: number },
  onProgress?: (pct: number, msg: string) => void
): Promise<SplitPdfResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();
  const baseName = file.name.replace(/\.pdf$/i, '');

  const groups: Array<{ pages: number[]; label: string }> = [];

  if (mode === 'single') {
    for (let p = 1; p <= totalPages; p++) {
      groups.push({ pages: [p], label: `trang_${String(p).padStart(3, '0')}` });
    }
  } else if (mode === 'fixed') {
    const step = Math.max(1, Math.min(totalPages, Math.round(options.pagesPerPart || 1)));
    for (let start = 1; start <= totalPages; start += step) {
      const end = Math.min(totalPages, start + step - 1);
      const list: number[] = [];
      for (let p = start; p <= end; p++) list.push(p);
      groups.push({ pages: list, label: `trang_${start}-${end}` });
    }
  } else {
    const rawParts = (options.rangesSpec || '')
      .split(/[;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawParts.length === 0) {
      throw new Error('Vui lòng nhập các khoảng trang cần tách, ngăn cách bằng dấu chấm phẩy (VD: 1-3; 4-6; 7-10).');
    }
    rawParts.forEach((spec, idx) => {
      const parsed = parsePageRange(spec, totalPages);
      groups.push({
        pages: parsed,
        label: `phan_${idx + 1}_trang_${spec.replace(/[^0-9a-zA-Z\-_]/g, '_')}`,
      });
    });
  }

  const partsMeta: Array<{ name: string; pageCount: number; pagesLabel: string }> = [];

  if (groups.length === 1) {
    const g = groups[0];
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(srcDoc, g.pages.map((p) => p - 1));
    copied.forEach((p) => outDoc.addPage(p));
    const saved = await outDoc.save();
    const outName = `${baseName}_${g.label}.pdf`;
    partsMeta.push({ name: outName, pageCount: g.pages.length, pagesLabel: g.pages.join(', ') });
    onProgress?.(100, 'Đã tách xong file PDF!');
    return {
      blob: new Blob([new Uint8Array(saved)], { type: 'application/pdf' }),
      isZip: false,
      fileName: outName,
      parts: partsMeta,
    };
  }

  const zip = new JSZip();
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    onProgress?.(
      Math.round(((i + 1) / groups.length) * 90),
      `Đang tách phần ${i + 1}/${groups.length} (${g.pages.length} trang)...`
    );
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(srcDoc, g.pages.map((p) => p - 1));
    copied.forEach((p) => outDoc.addPage(p));
    const saved = await outDoc.save();
    const partName = `${baseName}_${g.label}.pdf`;
    zip.file(partName, saved);
    partsMeta.push({
      name: partName,
      pageCount: g.pages.length,
      pagesLabel: g.pages.length > 6 ? `${g.pages[0]}–${g.pages[g.pages.length - 1]}` : g.pages.join(', '),
    });
  }

  onProgress?.(95, 'Đang nén tất cả phần tách vào file .zip...');
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(100, `Đã tách thành công ${groups.length} tệp PDF!`);
  return {
    blob: zipBlob,
    isZip: true,
    fileName: `${baseName}_tach_${groups.length}_file.zip`,
    parts: partsMeta,
  };
}

/**
 * 3. COMPRESS / OPTIMIZE PDF PRO:
 * Real client-side PDF optimization by re-rasterizing pages at calibrated DPI + JPEG compression
 * (with optional grayscale) while keeping original physical PDF page sizes in points!
 */
export type CompressLevel = 'high-quality' | 'balanced' | 'maximum';

export interface CompressPdfResult {
  blob: Blob;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
  pageCount: number;
}

const COMPRESS_PRESETS: Record<CompressLevel, { scale: number; jpegQuality: number }> = {
  'high-quality': { scale: 2.0, jpegQuality: 0.84 }, // ~144-180 DPI crisp print
  balanced: { scale: 1.5, jpegQuality: 0.7 }, // ~110-140 DPI office balanced
  maximum: { scale: 1.15, jpegQuality: 0.5 }, // ~85-96 DPI lightweight email/Zalo
};

export async function compressPdfFile(
  file: File,
  level: CompressLevel,
  grayscale: boolean,
  onProgress?: (pct: number, msg: string) => void
): Promise<CompressPdfResult> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const originalBytes = rawBytes.byteLength;
  const preset = COMPRESS_PRESETS[level];

  const pdfDoc = await pdfjsLib.getDocument({ data: rawBytes.slice() }).promise;
  const outDoc = await PDFDocument.create();

  try {
    const numPages = pdfDoc.numPages;
    for (let p = 1; p <= numPages; p++) {
      onProgress?.(
        Math.round(((p - 1) / numPages) * 92),
        `Đang tối ưu trang ${p}/${numPages}...`
      );
      const page = await pdfDoc.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale: preset.scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(renderVp.width));
      canvas.height = Math.max(1, Math.round(renderVp.height));
      const ctx = canvas.getContext('2d', { willReadFrequently: grayscale });
      if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;

      if (grayscale) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
          d[i] = g;
          d[i + 1] = g;
          d[i + 2] = g;
        }
        ctx.putImageData(imgData, 0, 0);
      }

      const jpgDataUrl = canvas.toDataURL('image/jpeg', preset.jpegQuality);
      const jpgBytes = dataUrlToUint8Array(jpgDataUrl);
      const embedded = await outDoc.embedJpg(jpgBytes);

      const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
      newPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseVp.width,
        height: baseVp.height,
      });

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }

    onProgress?.(96, 'Đang xuất tệp PDF đã nén...');
    const saved = await outDoc.save({ useObjectStreams: true });
    const compressedBytes = saved.byteLength;
    const savedPercent =
      originalBytes > 0 ? Math.round(((originalBytes - compressedBytes) / originalBytes) * 100) : 0;

    onProgress?.(100, 'Đã nén & tối ưu PDF thành công!');
    return {
      blob: new Blob([new Uint8Array(saved)], { type: 'application/pdf' }),
      originalBytes,
      compressedBytes,
      savedPercent,
      pageCount: numPages,
    };
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * 4. IMAGES → PDF PRO: Convert multiple PNG/JPG/WebP images into a clean multi-page PDF.
 */
export type ImagesToPdfPageSize = 'a4' | 'letter' | 'fit';
export type ImagesToPdfOrientation = 'auto' | 'portrait' | 'landscape';

function loadFileToCanvasPngOrJpg(file: File): Promise<{ bytes: Uint8Array; isJpg: boolean; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Không thể khởi tạo Canvas 2D.'));
        return;
      }
      const isJpg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
      if (isJpg) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0);
      const dataUrl = isJpg ? canvas.toDataURL('image/jpeg', 0.92) : canvas.toDataURL('image/png');
      canvas.width = 0;
      canvas.height = 0;
      resolve({ bytes: dataUrlToUint8Array(dataUrl), isJpg, width: w, height: h });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Không thể đọc ảnh "${file.name}".`));
    };
    img.src = url;
  });
}

export async function imagesToPdf(
  files: File[],
  options: {
    pageSize: ImagesToPdfPageSize;
    orientation: ImagesToPdfOrientation;
    marginMm: number;
  },
  onProgress?: (pct: number, msg: string) => void
): Promise<Blob> {
  if (files.length === 0) throw new Error('Vui lòng chọn ít nhất 1 hình ảnh.');
  const doc = await PDFDocument.create();
  const marginPt = Math.max(0, options.marginMm) * 2.83465;

  for (let i = 0; i < files.length; i++) {
    onProgress?.(
      Math.round((i / files.length) * 92),
      `Đang ghép ảnh ${i + 1}/${files.length}: ${files[i].name}...`
    );
    const imgInfo = await loadFileToCanvasPngOrJpg(files[i]);
    const embedded = imgInfo.isJpg
      ? await doc.embedJpg(imgInfo.bytes)
      : await doc.embedPng(imgInfo.bytes);

    let pageW: number;
    let pageH: number;

    if (options.pageSize === 'fit') {
      // Map pixels at 96 DPI -> 72 PDF pt
      pageW = imgInfo.width * 0.75 + marginPt * 2;
      pageH = imgInfo.height * 0.75 + marginPt * 2;
    } else {
      const baseW = options.pageSize === 'letter' ? 612 : 595.28;
      const baseH = options.pageSize === 'letter' ? 792 : 841.89;
      const isLandscape =
        options.orientation === 'landscape' ||
        (options.orientation === 'auto' && imgInfo.width > imgInfo.height * 1.08);
      pageW = isLandscape ? baseH : baseW;
      pageH = isLandscape ? baseW : baseH;
    }

    const page = doc.addPage([pageW, pageH]);
    const availW = Math.max(20, pageW - marginPt * 2);
    const availH = Math.max(20, pageH - marginPt * 2);
    const scale = Math.min(availW / imgInfo.width, availH / imgInfo.height);
    const drawW = imgInfo.width * scale;
    const drawH = imgInfo.height * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
  }

  onProgress?.(96, 'Đang xuất tệp PDF từ hình ảnh...');
  const saved = await doc.save();
  onProgress?.(100, `Đã tạo PDF hoàn tất từ ${files.length} hình ảnh!`);
  return new Blob([new Uint8Array(saved)], { type: 'application/pdf' });
}

/**
 * 5. PDF → IMAGES (PNG / JPG + ZIP): Export PDF pages as high-DPI images.
 */
export interface RenderedPdfImagePage {
  pageNumber: number;
  fileName: string;
  dataUrl: string;
  width: number;
  height: number;
}

export async function exportPdfToImages(
  file: File,
  options: {
    format: 'png' | 'jpeg';
    dpi: 150 | 200 | 300;
    pageRange?: string;
  },
  onProgress?: (pct: number, msg: string) => void
): Promise<{ pages: RenderedPdfImagePage[]; zipBlob: Blob; zipFileName: string }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const baseName = file.name.replace(/\.pdf$/i, '');
  const scale = options.dpi / 72;
  const pages: RenderedPdfImagePage[] = [];
  const zip = new JSZip();

  try {
    const targetPages = parsePageRange(options.pageRange, pdfDoc.numPages);
    for (let i = 0; i < targetPages.length; i++) {
      const pNum = targetPages[i];
      onProgress?.(
        Math.round((i / targetPages.length) * 90),
        `Đang xuất ảnh trang ${pNum}/${pdfDoc.numPages} (${options.dpi} DPI)...`
      );
      const page = await pdfDoc.getPage(pNum);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Không thể khởi tạo Canvas 2D.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      const mime = options.format === 'jpeg' ? 'image/jpeg' : 'image/png';
      const ext = options.format === 'jpeg' ? 'jpg' : 'png';
      const dataUrl = canvas.toDataURL(mime, options.format === 'jpeg' ? 0.92 : undefined);
      const fileName = `${baseName}_trang_${String(pNum).padStart(3, '0')}.${ext}`;
      zip.file(fileName, dataUrlToUint8Array(dataUrl));

      pages.push({
        pageNumber: pNum,
        fileName,
        dataUrl,
        width: canvas.width,
        height: canvas.height,
      });

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }

    onProgress?.(95, 'Đang đóng gói bộ ảnh thành file .zip...');
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    onProgress?.(100, `Đã xuất hoàn tất ${pages.length} trang ảnh sắc nét!`);
    return {
      pages,
      zipBlob,
      zipFileName: `${baseName}_anh_${options.dpi}dpi.zip`,
    };
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * 6A. PROTECT / ENCRYPT PDF (REAL RC4 128-bit encryption via @pdfsmaller/pdf-encrypt-lite!)
 * Opens with native password prompt in Chrome, Edge, Adobe Acrobat & Foxit PhantomPDF.
 */
export async function protectPdfWithPassword(
  file: File,
  options: ProtectPdfOptions
): Promise<Blob> {
  if (!options.userPassword.trim() && !options.ownerPassword.trim()) {
    throw new Error('Vui lòng nhập ít nhất Mật khẩu mở file hoặc Mật khẩu chủ sở hữu.');
  }
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  // Re-save cleanly via pdf-lib first to guarantee standard xref structure compatible with RC4-128
  const doc = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
  const cleanBytes = await doc.save({ useObjectStreams: false });

  const encryptedBytes = await encryptPDF(cleanBytes, options.userPassword, {
    ownerPassword: options.ownerPassword || options.userPassword,
    allowPrinting: options.allowPrinting,
    allowCopying: options.allowCopying,
    allowModifying: options.allowModifying,
    allowFillingForms: options.allowFillingForms,
  });

  return new Blob([new Uint8Array(encryptedBytes)], { type: 'application/pdf' });
}

/**
 * 6B. UNLOCK PASSWORD-PROTECTED PDF:
 * Uses PDF.js native RC4/AES-128/AES-256 decryption with the user-supplied password,
 * re-exports an unlocked PDF preserving crisp visual layout + invisible UTF-8 Vietnamese searchable text!
 */
export async function unlockPasswordPdf(
  file: File,
  password: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<{ blob: Blob; pageCount: number }> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  let pdfDoc;
  try {
    pdfDoc = await pdfjsLib.getDocument({ data: rawBytes.slice(), password }).promise;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/password/i.test(msg)) {
      throw new Error('Mật khẩu mở file PDF không đúng hoặc tệp cần nhập mật khẩu hợp lệ.');
    }
    throw new Error(`Không thể mở khóa PDF: ${msg}`);
  }

  try {
    const outDoc = await PDFDocument.create();
    const { font, isUnicode } = await embedVietnameseOrFallbackFont(outDoc);
    const numPages = pdfDoc.numPages;

    for (let p = 1; p <= numPages; p++) {
      onProgress?.(
        Math.round(((p - 1) / numPages) * 92),
        `Đang giải mã và tái tạo trang ${p}/${numPages}...`
      );
      const page = await pdfDoc.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale: 2.2 });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(renderVp.width));
      canvas.height = Math.max(1, Math.round(renderVp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Không thể khởi tạo Canvas 2D.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;

      const jpgBytes = dataUrlToUint8Array(canvas.toDataURL('image/jpeg', 0.92));
      const embedded = await outDoc.embedJpg(jpgBytes);
      const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });

      // Preserve invisible searchable text layer!
      const textContent = await page.getTextContent();
      for (const item of textContent.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const tx = pdfjsLib.Util.transform(baseVp.transform, item.transform);
        const fontSize = Math.max(6, Math.min(48, Math.hypot(tx[2], tx[3]) || item.height || 10));
        const x = tx[4];
        const y = baseVp.height - tx[5];
        const txt = isUnicode ? item.str : sanitizeWinAnsi(item.str);
        try {
          newPage.drawText(txt, {
            x: Math.max(0, Math.min(baseVp.width - 2, x)),
            y: Math.max(0, Math.min(baseVp.height - 2, y)),
            size: fontSize,
            font,
            color: rgb(0, 0, 0),
            opacity: 0,
          });
        } catch {
          // Skip unencodable control glyphs
        }
      }

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }

    onProgress?.(96, 'Đang lưu tệp PDF đã gỡ mật khẩu...');
    const saved = await outDoc.save();
    onProgress?.(100, `Đã gỡ mật khẩu thành công (${numPages} trang)!`);
    return {
      blob: new Blob([new Uint8Array(saved)], { type: 'application/pdf' }),
      pageCount: numPages,
    };
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * 7. OCR → MAKE SEARCHABLE PDF (Foxit PhantomPDF OCR Pro!):
 * Renders scanned PDF pages, runs Vietnamese+English OCR with word bounding boxes,
 * and embeds an aligned invisible UTF-8 text layer so Ctrl+F search & copy works seamlessly!
 */
export async function makeSearchableOcrPdf(
  file: File,
  pageRange?: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<{ blob: Blob; totalWords: number; processedPages: number }> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const pdfDoc = await pdfjsLib.getDocument({ data: rawBytes.slice() }).promise;
  const outDoc = await PDFDocument.create();
  const { font, isUnicode } = await embedVietnameseOrFallbackFont(outDoc);

  onProgress?.(5, 'Đang khởi tạo bộ OCR Tiếng Việt (vie+eng)...');
  const worker = await createWorker('vie+eng', OEM.LSTM_ONLY);
  await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });

  let totalWords = 0;

  try {
    const targetPages = parsePageRange(pageRange, pdfDoc.numPages);
    for (let i = 0; i < targetPages.length; i++) {
      const pNum = targetPages[i];
      onProgress?.(
        Math.round(10 + (i / targetPages.length) * 82),
        `Đang chạy OCR nhúng lớp chữ trang ${pNum}/${pdfDoc.numPages}...`
      );
      const page = await pdfDoc.getPage(pNum);
      const baseVp = page.getViewport({ scale: 1 });
      const ocrScale = 2.0;
      const renderVp = page.getViewport({ scale: ocrScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(renderVp.width));
      canvas.height = Math.max(1, Math.round(renderVp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Không thể khởi tạo Canvas 2D.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;

      const jpgBytes = dataUrlToUint8Array(canvas.toDataURL('image/jpeg', 0.9));
      const embedded = await outDoc.embedJpg(jpgBytes);
      const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });

      const res = await worker.recognize(canvas, {}, { text: true, blocks: true });
      const blocks = res.data.blocks ?? [];
      for (const block of blocks) {
        for (const para of block.paragraphs ?? []) {
          for (const line of para.lines ?? []) {
            for (const word of line.words ?? []) {
              const txt = (word.text || '').trim();
              if (!txt) continue;
              const safeTxt = isUnicode ? txt : sanitizeWinAnsi(txt);
              if (!safeTxt.trim()) continue;
              const xPt = word.bbox.x0 / ocrScale;
              const hPt = Math.max(6, (word.bbox.y1 - word.bbox.y0) / ocrScale);
              const yPt = baseVp.height - word.bbox.y1 / ocrScale;
              try {
                newPage.drawText(safeTxt, {
                  x: Math.max(0, Math.min(baseVp.width - 2, xPt)),
                  y: Math.max(0, Math.min(baseVp.height - 2, yPt)),
                  size: Math.min(36, hPt * 0.9),
                  font,
                  color: rgb(0, 0, 0),
                  opacity: 0, // Invisible searchable text layer!
                });
                totalWords++;
              } catch {
                // Skip invalid glyph
              }
            }
          }
        }
      }

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }

    onProgress?.(96, 'Đang lưu PDF có lớp chữ tìm kiếm (Ctrl+F)...');
    const saved = await outDoc.save();
    onProgress?.(100, `Hoàn tất! Đã nhúng ${totalWords.toLocaleString('vi-VN')} từ tìm kiếm được.`);
    return {
      blob: new Blob([new Uint8Array(saved)], { type: 'application/pdf' }),
      totalWords,
      processedPages: targetPages.length,
    };
  } finally {
    await worker.terminate();
    await pdfDoc.destroy();
  }
}

/**
 * 8. COMPARE 2 PDFs PRO (Foxit PhantomPDF Business Compare Files!):
 * Renders corresponding pages from Document A (Old) and Document B (New),
 * builds a visual red/green pixel difference overlay AND line-level text diff!
 */
async function renderPageForCompare(
  pdfDoc: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>,
  pageNum: number
): Promise<{ canvas: HTMLCanvasElement; dataUrl: string; lines: string[] }> {
  const page = await pdfDoc.getPage(pageNum);
  const vp = page.getViewport({ scale: 1.35 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D không khả dụng.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;

  // Group text items into rough lines for readable text diff
  const tc = await page.getTextContent();
  const rowMap = new Map<number, string[]>();
  for (const item of tc.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const yKey = Math.round(item.transform[5] / 6) * 6;
    const arr = rowMap.get(yKey);
    if (arr) arr.push(item.str.trim());
    else rowMap.set(yKey, [item.str.trim()]);
  }
  const lines = Array.from(rowMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([, tokens]) => tokens.join(' ').replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean);

  const dataUrl = canvas.toDataURL('image/png');
  page.cleanup();
  return { canvas, dataUrl, lines };
}

export async function compareTwoPdfFiles(
  fileA: File,
  fileB: File,
  maxPages = 20,
  onProgress?: (pct: number, msg: string) => void
): Promise<{ pages: PdfComparePageResult[]; totalA: number; totalB: number }> {
  const bytesA = new Uint8Array(await fileA.arrayBuffer());
  const bytesB = new Uint8Array(await fileB.arrayBuffer());
  const docA = await pdfjsLib.getDocument({ data: bytesA.slice() }).promise;
  const docB = await pdfjsLib.getDocument({ data: bytesB.slice() }).promise;

  try {
    const totalA = docA.numPages;
    const totalB = docB.numPages;
    const pageCount = Math.min(maxPages, Math.max(totalA, totalB));
    const results: PdfComparePageResult[] = [];

    for (let p = 1; p <= pageCount; p++) {
      onProgress?.(
        Math.round(((p - 1) / pageCount) * 95),
        `Đang so sánh trang ${p}/${pageCount}...`
      );
      const hasA = p <= totalA;
      const hasB = p <= totalB;

      const resA = hasA ? await renderPageForCompare(docA, p) : null;
      const resB = hasB ? await renderPageForCompare(docB, p) : null;

      let diffDataUrl: string | null = null;
      let diffPercent = 0;

      if (resA && resB) {
        const w = Math.max(resA.canvas.width, resB.canvas.width);
        const h = Math.max(resA.canvas.height, resB.canvas.height);

        const normA = document.createElement('canvas');
        normA.width = w;
        normA.height = h;
        const ctxA = normA.getContext('2d', { willReadFrequently: true })!;
        ctxA.fillStyle = '#ffffff';
        ctxA.fillRect(0, 0, w, h);
        ctxA.drawImage(resA.canvas, 0, 0);

        const normB = document.createElement('canvas');
        normB.width = w;
        normB.height = h;
        const ctxB = normB.getContext('2d', { willReadFrequently: true })!;
        ctxB.fillStyle = '#ffffff';
        ctxB.fillRect(0, 0, w, h);
        ctxB.drawImage(resB.canvas, 0, 0);

        const dA = ctxA.getImageData(0, 0, w, h).data;
        const dB = ctxB.getImageData(0, 0, w, h).data;
        const outCanvas = document.createElement('canvas');
        outCanvas.width = w;
        outCanvas.height = h;
        const ctxOut = outCanvas.getContext('2d')!;
        const outImg = ctxOut.createImageData(w, h);
        const dO = outImg.data;

        let changedPx = 0;
        const totalPx = w * h;

        for (let i = 0; i < dA.length; i += 4) {
          const lumA = 0.299 * dA[i] + 0.587 * dA[i + 1] + 0.114 * dA[i + 2];
          const lumB = 0.299 * dB[i] + 0.587 * dB[i + 1] + 0.114 * dB[i + 2];
          const diff = Math.abs(lumA - lumB);

          if (diff > 28) {
            changedPx++;
            if (lumA < lumB) {
              // Present in Old (A), removed in New (B) -> RED highlight
              dO[i] = 220;
              dO[i + 1] = 38;
              dO[i + 2] = 38;
              dO[i + 3] = 255;
            } else {
              // Added in New (B) -> EMERALD GREEN highlight
              dO[i] = 5;
              dO[i + 1] = 150;
              dO[i + 2] = 105;
              dO[i + 3] = 255;
            }
          } else {
            // Unchanged content rendered as soft muted grayscale so differences pop out!
            const muted = Math.round(255 - (255 - lumB) * 0.32);
            dO[i] = muted;
            dO[i + 1] = muted;
            dO[i + 2] = muted;
            dO[i + 3] = 255;
          }
        }

        ctxOut.putImageData(outImg, 0, 0);
        diffDataUrl = outCanvas.toDataURL('image/png');
        diffPercent = Math.round((changedPx / Math.max(1, totalPx)) * 10000) / 100;

        normA.width = 0;
        normB.width = 0;
        outCanvas.width = 0;
      } else {
        diffPercent = 100;
      }

      const setA = new Set(resA?.lines ?? []);
      const setB = new Set(resB?.lines ?? []);
      const removedLines = (resA?.lines ?? []).filter((l) => !setB.has(l)).slice(0, 40);
      const addedLines = (resB?.lines ?? []).filter((l) => !setA.has(l)).slice(0, 40);

      if (resA) {
        resA.canvas.width = 0;
        resA.canvas.height = 0;
      }
      if (resB) {
        resB.canvas.width = 0;
        resB.canvas.height = 0;
      }

      results.push({
        pageNumber: p,
        leftDataUrl: resA?.dataUrl ?? null,
        rightDataUrl: resB?.dataUrl ?? null,
        diffDataUrl,
        diffPercent,
        addedLines,
        removedLines,
      });
    }

    onProgress?.(100, `Đã so sánh xong ${pageCount} trang giữa 2 tài liệu!`);
    return { pages: results, totalA, totalB };
  } finally {
    await docA.destroy();
    await docB.destroy();
  }
}

/**
 * 9. HEADER, FOOTER & BATES NUMBERING PRO (Foxit PhantomPDF Business!):
 * Supports 6 positions + {page}, {total}, {date}, {bates} tokens with Vietnamese UTF-8 font!
 */
export async function applyHeaderFooterBates(
  file: File,
  options: HeaderFooterBatesOptions
): Promise<Blob> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const { font, isUnicode } = await embedVietnameseOrFallbackFont(doc);
  const totalPages = doc.getPageCount();
  const targetPages = new Set(parsePageRange(options.pageRange, totalPages));
  const color = hexToRgbColor(options.color);
  const fontSize = Math.max(7, Math.min(28, options.fontSize || 10));
  const marginPt = Math.max(8, (options.marginMm || 10) * 2.83465);

  const now = new Date();
  const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

  let batesSeq = Math.max(0, Math.round(options.batesStart || 1));
  const digits = Math.max(1, Math.min(10, Math.round(options.batesDigits || 6)));

  for (let i = 0; i < totalPages; i++) {
    const pageNum = i + 1;
    if (!targetPages.has(pageNum)) continue;

    const batesToken = `${options.batesPrefix || ''}${String(batesSeq).padStart(digits, '0')}`;
    batesSeq++;

    const resolveText = (tmpl: string) => {
      const raw = (tmpl || '')
        .replace(/\{page\}/gi, String(pageNum))
        .replace(/\{total\}/gi, String(totalPages))
        .replace(/\{date\}/gi, dateStr)
        .replace(/\{bates\}/gi, batesToken)
        .trim();
      return isUnicode ? raw : sanitizeWinAnsi(raw);
    };

    const page = doc.getPage(i);
    const { width, height } = page.getSize();
    const topY = height - marginPt - fontSize;
    const botY = marginPt;

    const drawSlot = (text: string, align: 'left' | 'center' | 'right', y: number) => {
      if (!text) return;
      const tw = font.widthOfTextAtSize(text, fontSize);
      let x = marginPt;
      if (align === 'center') x = Math.max(marginPt, (width - tw) / 2);
      else if (align === 'right') x = Math.max(marginPt, width - marginPt - tw);
      page.drawText(text, { x, y, size: fontSize, font, color });
    };

    drawSlot(resolveText(options.topLeft), 'left', topY);
    drawSlot(resolveText(options.topCenter), 'center', topY);
    drawSlot(resolveText(options.topRight), 'right', topY);
    drawSlot(resolveText(options.bottomLeft), 'left', botY);
    drawSlot(resolveText(options.bottomCenter), 'center', botY);
    drawSlot(resolveText(options.bottomRight), 'right', botY);
  }

  const saved = await doc.save();
  return new Blob([new Uint8Array(saved)], { type: 'application/pdf' });
}

/**
 * 10A. CROP PDF PAGES PRO: Adjust CropBox margins (top/right/bottom/left in mm).
 */
export async function cropPdfPages(file: File, margins: CropMarginsMm): Promise<Blob> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const totalPages = doc.getPageCount();
  const targetPages = new Set(parsePageRange(margins.pageRange, totalPages));

  const mmToPt = 2.83465;
  const topPt = Math.max(0, margins.top) * mmToPt;
  const rightPt = Math.max(0, margins.right) * mmToPt;
  const bottomPt = Math.max(0, margins.bottom) * mmToPt;
  const leftPt = Math.max(0, margins.left) * mmToPt;

  for (let i = 0; i < totalPages; i++) {
    if (!targetPages.has(i + 1)) continue;
    const page = doc.getPage(i);
    const box = page.getCropBox();
    const newW = box.width - leftPt - rightPt;
    const newH = box.height - topPt - bottomPt;
    if (newW < 36 || newH < 36) {
      throw new Error(`Lề cắt quá lớn trên trang ${i + 1} (vùng còn lại nhỏ hơn 12mm).`);
    }
    page.setCropBox(box.x + leftPt, box.y + bottomPt, newW, newH);
  }

  const saved = await doc.save();
  return new Blob([new Uint8Array(saved)], { type: 'application/pdf' });
}

/**
 * 10B. METADATA INSPECTOR, EDITOR & SANITIZER (Remove hidden document properties!)
 */
export async function readPdfMetadata(file: File): Promise<{
  metadata: PdfMetadataFields;
  pageCount: number;
  fileSizeBytes: number;
}> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return {
    metadata: {
      title: doc.getTitle() || '',
      author: doc.getAuthor() || '',
      subject: doc.getSubject() || '',
      keywords: doc.getKeywords() || '',
      creator: doc.getCreator() || '',
      producer: doc.getProducer() || '',
    },
    pageCount: doc.getPageCount(),
    fileSizeBytes: bytes.byteLength,
  };
}

export async function updateOrSanitizePdfMetadata(
  file: File,
  metadata: PdfMetadataFields,
  sanitizeAll = false
): Promise<Blob> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });

  if (sanitizeAll) {
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setCreator('');
    doc.setProducer('');
  } else {
    doc.setTitle(metadata.title);
    doc.setAuthor(metadata.author);
    doc.setSubject(metadata.subject);
    doc.setKeywords(
      metadata.keywords
        .split(/[,;]+/)
        .map((k) => k.trim())
        .filter(Boolean)
    );
    doc.setCreator(metadata.creator);
    doc.setProducer(metadata.producer);
  }

  const saved = await doc.save();
  return new Blob([new Uint8Array(saved)], { type: 'application/pdf' });
}
