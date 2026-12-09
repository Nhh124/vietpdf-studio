import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFFont,
  PDFImage,
  PDFPage,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
  LineCapStyle,
  degrees,
  rgb,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { pdfjsLib, loadVietnameseFontBytes } from './pdfSetup';
import type {
  EditorExportSecurityOptions,
  EditorPageMeta,
  PageNumberOptions,
  PdfAnnotation,
  PdfFormFieldInfo,
  WatermarkOptions,
} from '../types';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizeRotation(deg: number): 0 | 90 | 180 | 270 {
  const n = ((Math.round(deg) % 360) + 360) % 360;
  if (n === 90 || n === 180 || n === 270) return n;
  return 0;
}

/**
 * Convert #RRGGBB or #RGB hex string into pdf-lib rgb(r, g, b)
 */
export function hexToRgb(hex: string) {
  let clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return rgb(0.08, 0.12, 0.2);
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

/**
 * Fallback ASCII sanitizer used ONLY if bundled UTF-8 Vietnamese font failed to load
 * and pdf-lib fell back to WinAnsi StandardFonts.Helvetica.
 */
function sanitizeForWinAnsi(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E]/g, ' ');
}

/**
 * Map top-left visual coordinates (vx, vy) inside the rotated page viewport
 * into pdf-lib's unrotated page coordinate system (bottom-left origin).
 *
 * When a PDF page has /Rotate = rot (clockwise degrees: 0, 90, 180, 270),
 * pdf-lib still draws into the unrotated CropBox/MediaBox space (rawW x rawH),
 * and the PDF viewer rotates the entire page clockwise by `rot`.
 * Therefore, objects drawn at visualToPdf(vx, vy) with `rotate: degrees(rot)` (CCW)
 * appear upright at the exact visual position (vx, vy)!
 */
function visualToPdf(
  vx: number,
  vy: number,
  rawW: number,
  rawH: number,
  rot: 0 | 90 | 180 | 270,
  ox = 0,
  oy = 0
): { x: number; y: number } {
  switch (rot) {
    case 90:
      return { x: ox + vy, y: oy + vx };
    case 180:
      return { x: ox + rawW - vx, y: oy + vy };
    case 270:
      return { x: ox + rawW - vy, y: oy + rawH - vx };
    case 0:
    default:
      return { x: ox + vx, y: oy + rawH - vy };
  }
}

/**
 * Render a crisp thumbnail (~140px CSS width, rendered at ~220px for retina clarity)
 * for a single page of an already-opened pdfjs document.
 */
async function renderThumbnailFromPdfPage(
  page: Awaited<ReturnType<Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>['getPage']>>,
  rotation: number
): Promise<string> {
  const rot = normalizeRotation(rotation);
  const baseViewport = page.getViewport({ scale: 1, rotation: rot });
  const targetWidthPx = 220;
  const thumbScale = Math.max(0.15, Math.min(2, targetWidthPx / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale: thumbScale, rotation: rot });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

/**
 * Re-render a page thumbnail from raw PDF bytes (e.g., after rotating a page in the sidebar).
 */
export async function renderPageThumbnail(
  pdfBytes: Uint8Array,
  pageIndex: number,
  rotation: number
): Promise<string> {
  const loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice() });
  const pdf = await loadingTask.promise;
  try {
    const page = await pdf.getPage(pageIndex + 1);
    const url = await renderThumbnailFromPdfPage(page, rotation);
    page.cleanup();
    return url;
  } finally {
    await pdf.destroy();
  }
}

/**
 * Load one or more PDF File objects, keep untouched Uint8Array copies (always passing `.slice()`
 * to pdfjsLib so worker transfer never detaches the original buffer), extract dimensions & metadata,
 * and render crisp thumbnails (~140px CSS display width).
 */
export async function loadPdfPages(
  files: File[],
  startDocIndex: number
): Promise<{ bytes: Uint8Array; pages: EditorPageMeta[] }[]> {
  const results: { bytes: Uint8Array; pages: EditorPageMeta[] }[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const docIndex = startDocIndex + i;
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
    const pdf = await loadingTask.promise;
    const pages: EditorPageMeta[] = [];

    try {
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const inherentRot = normalizeRotation(page.rotate || 0);
        const baseViewport = page.getViewport({ scale: 1, rotation: inherentRot });
        const thumbnailUrl = await renderThumbnailFromPdfPage(page, inherentRot);
        page.cleanup();

        pages.push({
          id: makeId('page'),
          sourceDocIndex: docIndex,
          sourcePageIndex: p - 1,
          rotation: inherentRot,
          width: baseViewport.width,
          height: baseViewport.height,
          thumbnailUrl,
        });
      }
    } finally {
      await pdf.destroy();
    }

    results.push({ bytes, pages });
  }

  return results;
}

/**
 * Create metadata for a fresh blank A4 page (with clean white thumbnail).
 */
export function createBlankPageMeta(width = 595.28, height = 841.89): EditorPageMeta {
  let thumb = '';
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = Math.round((160 * height) / width);
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, c.width - 2, c.height - 2);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TRANG TRẮNG A4', c.width / 2, c.height / 2);
      thumb = c.toDataURL('image/png');
      c.width = 0;
      c.height = 0;
    }
  }
  return {
    id: makeId('blank'),
    sourceDocIndex: -1,
    sourcePageIndex: -1,
    rotation: 0,
    width,
    height,
    thumbnailUrl: thumb,
    isBlank: true,
  };
}

/**
 * Render a blank page onto an HTMLCanvasElement at the given CSS scale.
 */
export function renderBlankPageToCanvas(
  widthPt: number,
  heightPt: number,
  rotation: number,
  scale: number,
  canvas: HTMLCanvasElement
): { width: number; height: number } {
  const rot = normalizeRotation(rotation);
  const wPt = rot === 90 || rot === 270 ? heightPt : widthPt;
  const hPt = rot === 90 || rot === 270 ? widthPt : heightPt;
  const safeScale = Math.max(0.25, Math.min(4, scale));
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
  const cssW = wPt * safeScale;
  const cssH = hPt * safeScale;
  canvas.width = Math.max(1, Math.floor(cssW * dpr));
  canvas.height = Math.max(1, Math.floor(cssH * dpr));
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return { width: cssW, height: cssH };
}

/**
 * Inspect interactive AcroForm fields from a PDF buffer (Foxit PhantomPDF Form Filler!).
 */
export async function inspectPdfFormFields(pdfBytes: Uint8Array): Promise<PdfFormFieldInfo[]> {
  try {
    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const form = doc.getForm();
    const fields = form.getFields();
    const out: PdfFormFieldInfo[] = [];

    for (const field of fields) {
      const name = field.getName();
      if (field instanceof PDFTextField) {
        out.push({ name, type: 'text', value: field.getText() || '' });
      } else if (field instanceof PDFCheckBox) {
        out.push({ name, type: 'checkbox', value: field.isChecked() });
      } else if (field instanceof PDFDropdown) {
        const selected = field.getSelected();
        out.push({
          name,
          type: 'dropdown',
          value: selected[0] || '',
          options: field.getOptions(),
        });
      } else if (field instanceof PDFRadioGroup) {
        out.push({
          name,
          type: 'radio',
          value: field.getSelected() || '',
          options: field.getOptions(),
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export interface StampGeneratorOptions {
  label: string;
  subtitle?: string;
  color: string;
  style: 'rect' | 'circle';
  includeDate: boolean;
}

/**
 * Generates a high-DPI transparent PNG stamp (Vietnamese administrative rectangular or circular seal).
 */
export function generateStampDataUrl(opts: StampGeneratorOptions): {
  dataUrl: string;
  aspectRatio: number;
} {
  const now = new Date();
  const dateStr = `Ngày ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  const sub = [opts.subtitle?.trim(), opts.includeDate ? dateStr : ''].filter(Boolean).join(' • ');
  const text = (opts.label || 'ĐÃ DUYỆT').trim().toUpperCase();

  const canvas = document.createElement('canvas');
  if (opts.style === 'circle') {
    canvas.width = 440;
    canvas.height = 440;
    const ctx = canvas.getContext('2d')!;
    const cx = 220;
    const cy = 220;
    ctx.strokeStyle = opts.color;
    ctx.fillStyle = opts.color;

    // Outer & inner concentric rings
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 198, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 182, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 126, 0, Math.PI * 2);
    ctx.stroke();

    // Decorative stars
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', cx, 64);
    ctx.fillText('★', cx, 378);

    // Center bold stamp title
    const mainFont = text.length > 14 ? 30 : text.length > 10 ? 36 : 44;
    ctx.font = `900 ${mainFont}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText(text, cx, sub ? cy - 12 : cy, 232);

    if (sub) {
      ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
      ctx.fillText(sub, cx, cy + 32, 224);
    }

    const dataUrl = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;
    return { dataUrl, aspectRatio: 1 };
  }

  // Rectangular double-border official Vietnamese office stamp
  canvas.width = 620;
  canvas.height = 230;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = opts.color;
  ctx.fillStyle = opts.color;

  // Soft translucent tint behind stamp text
  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.fillRect(16, 16, 588, 198);
  ctx.restore();

  // Outer thick border + inner thin border
  ctx.lineWidth = 9;
  ctx.strokeRect(14, 14, 592, 202);
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, 564, 174);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = text.length > 18 ? 42 : text.length > 12 ? 52 : 62;
  ctx.font = `900 ${fontSize}px "Segoe UI", Arial, sans-serif`;
  ctx.fillText(text, 310, sub ? 96 : 116, 530);

  if (sub) {
    ctx.font = '700 26px "Segoe UI", Arial, sans-serif';
    ctx.fillText(sub, 310, 158, 530);
  }

  const dataUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return { dataUrl, aspectRatio: 620 / 230 };
}

/**
 * Render a specific PDF page onto an HTMLCanvasElement at the given rotation and CSS scale.
 * Renders onto an offscreen canvas first and blits atomically to avoid concurrent pdfjs render
 * collisions and flicker during zoom/page switches.
 */
export async function renderPdfPageToCanvas(
  pdfBytes: Uint8Array,
  pageIndex: number,
  rotation: number,
  scale: number,
  canvas: HTMLCanvasElement
): Promise<{ width: number; height: number }> {
  const rot = normalizeRotation(rotation);
  const safeScale = Math.max(0.25, Math.min(4, scale));
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);

  const loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice() });
  const pdf = await loadingTask.promise;

  try {
    const page = await pdf.getPage(pageIndex + 1);
    const cssViewport = page.getViewport({ scale: safeScale, rotation: rot });
    const renderViewport = page.getViewport({ scale: safeScale * dpr, rotation: rot });

    const offscreen = document.createElement('canvas');
    offscreen.width = Math.max(1, Math.floor(renderViewport.width));
    offscreen.height = Math.max(1, Math.floor(renderViewport.height));
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) {
      throw new Error('Không thể khởi tạo 2D canvas context để hiển thị trang PDF.');
    }

    offCtx.fillStyle = '#ffffff';
    offCtx.fillRect(0, 0, offscreen.width, offscreen.height);

    await page.render({ canvasContext: offCtx, viewport: renderViewport }).promise;
    page.cleanup();

    canvas.width = offscreen.width;
    canvas.height = offscreen.height;
    canvas.style.width = `${cssViewport.width}px`;
    canvas.style.height = `${cssViewport.height}px`;

    const targetCtx = canvas.getContext('2d');
    if (targetCtx) {
      targetCtx.clearRect(0, 0, canvas.width, canvas.height);
      targetCtx.drawImage(offscreen, 0, 0);
    }

    offscreen.width = 0;
    offscreen.height = 0;

    return {
      width: cssViewport.width,
      height: cssViewport.height,
    };
  } finally {
    await pdf.destroy();
  }
}

/**
 * Decode a base64 dataUrl (PNG, JPEG, or WebP/other converted to PNG) and embed into pdf-lib.
 */
async function embedImageFromDataUrl(
  doc: PDFDocument,
  dataUrl: string,
  cache: Map<string, PDFImage>
): Promise<PDFImage> {
  const cached = cache.get(dataUrl);
  if (cached) return cached;

  const match = /^data:([^;,]+);base64,(.+)$/i.exec(dataUrl.trim());
  let mime = match ? match[1].toLowerCase() : '';
  let bytes: Uint8Array;

  if (match && (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/jpg')) {
    const bin = atob(match[2]);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
  } else {
    // Convert WebP / GIF / SVG / blob URL into PNG via offscreen canvas
    const pngDataUrl = await convertImageUrlToPngDataUrl(dataUrl);
    const pngMatch = /^data:image\/png;base64,(.+)$/i.exec(pngDataUrl);
    if (!pngMatch) {
      throw new Error('Không thể chuyển đổi định dạng hình ảnh để nhúng vào PDF.');
    }
    const bin = atob(pngMatch[1]);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    mime = 'image/png';
  }

  let embedded: PDFImage;
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    embedded = await doc.embedJpg(bytes);
  } else {
    embedded = await doc.embedPng(bytes);
  }

  cache.set(dataUrl, embedded);
  return embedded;
}

function convertImageUrlToPngDataUrl(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width || 200;
      c.height = img.naturalHeight || img.height || 100;
      const ctx = c.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      const out = c.toDataURL('image/png');
      c.width = 0;
      c.height = 0;
      resolve(out);
    };
    img.onerror = () => reject(new Error('Không thể tải hình ảnh để nhúng vào PDF.'));
    img.src = src;
  });
}

async function drawAnnotationOnPage(
  outDoc: PDFDocument,
  page: PDFPage,
  ann: PdfAnnotation,
  font: PDFFont,
  isUnicodeFont: boolean,
  imageCache: Map<string, PDFImage>,
  geom: {
    ox: number;
    oy: number;
    rawW: number;
    rawH: number;
    rot: 0 | 90 | 180 | 270;
    sx: number;
    sy: number;
  }
): Promise<void> {
  const { ox, oy, rawW, rawH, rot, sx, sy } = geom;
  const pt = (vx: number, vy: number) => visualToPdf(vx, vy, rawW, rawH, rot, ox, oy);
  const objRot = degrees(rot);

  switch (ann.type) {
    case 'text': {
      const rawText = ann.text || '';
      if (!rawText.trim()) return;
      const safeText = isUnicodeFont ? rawText : sanitizeForWinAnsi(rawText);
      const lines = safeText.split(/\r?\n/);
      const fs = Math.max(6, ann.fontSize * sy);
      const lineStep = fs * 1.25;
      const color = hexToRgb(ann.color);

      lines.forEach((line, idx) => {
        if (!line) return;
        const baselineVy = ann.y * sy + fs * 0.88 + idx * lineStep;
        const pos = pt(ann.x * sx, baselineVy);
        page.drawText(line, {
          x: pos.x,
          y: pos.y,
          size: fs,
          font,
          color,
          rotate: objRot,
        });
        // Subtle faux-bold pass when bold is toggled (only regular NotoSans TTF is bundled)
        if (ann.bold) {
          const offsetPos = pt(ann.x * sx + Math.max(0.35, fs * 0.024), baselineVy);
          page.drawText(line, {
            x: offsetPos.x,
            y: offsetPos.y,
            size: fs,
            font,
            color,
            rotate: objRot,
          });
        }
      });
      break;
    }

    case 'whiteout': {
      const w = Math.max(1, ann.width * sx);
      const h = Math.max(1, ann.height * sy);
      const bl = pt(ann.x * sx, (ann.y + ann.height) * sy);
      page.drawRectangle({
        x: bl.x,
        y: bl.y,
        width: w,
        height: h,
        color: rgb(1, 1, 1),
        opacity: 1,
        borderWidth: 0,
        rotate: objRot,
      });
      break;
    }

    case 'redact': {
      const w = Math.max(1, ann.width * sx);
      const h = Math.max(1, ann.height * sy);
      const bl = pt(ann.x * sx, (ann.y + ann.height) * sy);
      page.drawRectangle({
        x: bl.x,
        y: bl.y,
        width: w,
        height: h,
        color: rgb(0, 0, 0),
        opacity: 1,
        borderWidth: 0,
        rotate: objRot,
      });
      break;
    }

    case 'highlight': {
      const w = Math.max(1, ann.width * sx);
      const h = Math.max(1, ann.height * sy);
      const bl = pt(ann.x * sx, (ann.y + ann.height) * sy);
      page.drawRectangle({
        x: bl.x,
        y: bl.y,
        width: w,
        height: h,
        color: hexToRgb(ann.color),
        opacity: ann.opacity ?? 0.35,
        borderWidth: 0,
        rotate: objRot,
      });
      break;
    }

    case 'rect': {
      const w = Math.max(1, ann.width * sx);
      const h = Math.max(1, ann.height * sy);
      const bl = pt(ann.x * sx, (ann.y + ann.height) * sy);
      page.drawRectangle({
        x: bl.x,
        y: bl.y,
        width: w,
        height: h,
        borderColor: hexToRgb(ann.color),
        borderWidth: Math.max(0.5, (ann.strokeWidth ?? 2) * ((sx + sy) / 2)),
        borderOpacity: ann.opacity ?? 1,
        rotate: objRot,
      });
      break;
    }

    case 'ellipse': {
      const rx = Math.max(2, (ann.width * sx) / 2);
      const ry = Math.max(2, (ann.height * sy) / 2);
      const center = pt((ann.x + ann.width / 2) * sx, (ann.y + ann.height / 2) * sy);
      const isRotated90 = rot === 90 || rot === 270;
      page.drawEllipse({
        x: center.x,
        y: center.y,
        xScale: isRotated90 ? ry : rx,
        yScale: isRotated90 ? rx : ry,
        borderColor: hexToRgb(ann.color),
        borderWidth: Math.max(0.5, (ann.strokeWidth ?? 2) * ((sx + sy) / 2)),
        borderOpacity: ann.opacity ?? 1,
      });
      break;
    }

    case 'underline': {
      const thickness = Math.max(1.2, (ann.strokeWidth ?? 2) * ((sx + sy) / 2));
      const yLine = (ann.y + ann.height) * sy;
      page.drawLine({
        start: pt(ann.x * sx, yLine),
        end: pt((ann.x + ann.width) * sx, yLine),
        thickness,
        color: hexToRgb(ann.color),
        lineCap: LineCapStyle.Round,
      });
      break;
    }

    case 'strikeout': {
      const thickness = Math.max(1.2, (ann.strokeWidth ?? 2) * ((sx + sy) / 2));
      const yMid = (ann.y + ann.height / 2) * sy;
      page.drawLine({
        start: pt(ann.x * sx, yMid),
        end: pt((ann.x + ann.width) * sx, yMid),
        thickness,
        color: hexToRgb(ann.color),
        lineCap: LineCapStyle.Round,
      });
      break;
    }

    case 'line':
    case 'arrow': {
      const start = pt(ann.x1 * sx, ann.y1 * sy);
      const end = pt(ann.x2 * sx, ann.y2 * sy);
      const thickness = Math.max(0.5, (ann.strokeWidth || 2) * ((sx + sy) / 2));
      const color = hexToRgb(ann.color);
      page.drawLine({
        start,
        end,
        thickness,
        color,
        lineCap: LineCapStyle.Round,
      });

      if (ann.type === 'arrow') {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const len = Math.hypot(dx, dy);
        if (len > 4) {
          const headLen = Math.max(8, Math.min(22, thickness * 4.5));
          const angle = Math.atan2(dy, dx);
          const spread = Math.PI / 6;
          const leftPt = {
            x: end.x - headLen * Math.cos(angle - spread),
            y: end.y - headLen * Math.sin(angle - spread),
          };
          const rightPt = {
            x: end.x - headLen * Math.cos(angle + spread),
            y: end.y - headLen * Math.sin(angle + spread),
          };
          page.drawLine({ start: end, end: leftPt, thickness, color, lineCap: LineCapStyle.Round });
          page.drawLine({ start: end, end: rightPt, thickness, color, lineCap: LineCapStyle.Round });
        }
      }
      break;
    }

    case 'note': {
      const noteText = (ann.text || '').trim();
      const safeBody = isUnicodeFont ? noteText : sanitizeForWinAnsi(noteText);
      const safeAuthor = isUnicodeFont ? (ann.author || 'Ghi chú') : sanitizeForWinAnsi(ann.author || 'Ghi chu');
      const cardW = Math.min(220, Math.max(125, safeBody.length * 4.8 + 26));
      const wrappedLines: string[] = [];
      const words = safeBody.split(/\s+/).filter(Boolean);
      let line = '';
      for (const w of words) {
        const cand = line ? `${line} ${w}` : w;
        if (cand.length > 30 && line) {
          wrappedLines.push(line);
          line = w;
        } else {
          line = cand;
        }
      }
      if (line) wrappedLines.push(line);
      if (wrappedLines.length === 0) wrappedLines.push('(Ghi chú)');

      const cardH = 26 + wrappedLines.length * 12;
      const bl = pt(ann.x * sx, (ann.y + cardH) * sy);
      page.drawRectangle({
        x: bl.x,
        y: bl.y,
        width: cardW * sx,
        height: cardH * sy,
        color: rgb(1, 0.98, 0.8),
        borderColor: hexToRgb(ann.color || '#d97706'),
        borderWidth: 1.2,
        opacity: 0.96,
        rotate: objRot,
      });

      const hdrPos = pt((ann.x + 6) * sx, (ann.y + 13) * sy);
      page.drawText(`${safeAuthor}:`, {
        x: hdrPos.x,
        y: hdrPos.y,
        size: 8.5 * sy,
        font,
        color: hexToRgb(ann.color || '#b45309'),
        rotate: objRot,
      });

      wrappedLines.slice(0, 6).forEach((ln, idx) => {
        const lPos = pt((ann.x + 6) * sx, (ann.y + 25 + idx * 11.5) * sy);
        page.drawText(ln, {
          x: lPos.x,
          y: lPos.y,
          size: 8.5 * sy,
          font,
          color: rgb(0.15, 0.2, 0.28),
          rotate: objRot,
        });
      });
      break;
    }

    case 'draw': {
      if (!ann.points || ann.points.length === 0) return;
      const color = hexToRgb(ann.color);
      const thickness = Math.max(0.5, (ann.strokeWidth || 2) * ((sx + sy) / 2));

      if (ann.points.length === 1) {
        const p0 = pt(ann.points[0].x * sx, ann.points[0].y * sy);
        page.drawCircle({
          x: p0.x,
          y: p0.y,
          size: thickness / 2,
          color,
        });
        return;
      }

      for (let i = 0; i < ann.points.length - 1; i++) {
        const a = ann.points[i];
        const b = ann.points[i + 1];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) continue;
        page.drawLine({
          start: pt(a.x * sx, a.y * sy),
          end: pt(b.x * sx, b.y * sy),
          thickness,
          color,
          lineCap: LineCapStyle.Round,
        });
      }
      break;
    }

    case 'image':
    case 'signature':
    case 'stamp': {
      if (!ann.dataUrl) return;
      const embedded = await embedImageFromDataUrl(outDoc, ann.dataUrl, imageCache);
      const w = Math.max(2, ann.width * sx);
      const h = Math.max(2, ann.height * sy);
      const bl = pt(ann.x * sx, (ann.y + ann.height) * sy);
      page.drawImage(embedded, {
        x: bl.x,
        y: bl.y,
        width: w,
        height: h,
        rotate: objRot,
      });
      break;
    }
  }
}

/**
 * Export the edited PDF document preserving page ordering, merges, rotations,
 * all vector/text/image/signature annotations, optional diagonal watermark, and page numbers.
 */
export async function exportEditedPdf(
  sourceBuffers: Uint8Array[],
  pages: EditorPageMeta[],
  annotations: PdfAnnotation[],
  watermark: WatermarkOptions,
  pageNumbers: PageNumberOptions,
  securityOptions?: EditorExportSecurityOptions
): Promise<Blob> {
  if (pages.length === 0) {
    throw new Error('Không có trang PDF nào để xuất.');
  }

  const outDoc = await PDFDocument.create();
  outDoc.registerFontkit(fontkit);

  const fontBytes = await loadVietnameseFontBytes();
  let font: PDFFont;
  let isUnicodeFont = false;

  if (fontBytes && fontBytes.byteLength > 0) {
    try {
      font = await outDoc.embedFont(fontBytes);
      isUnicodeFont = true;
    } catch {
      font = await outDoc.embedFont(StandardFonts.Helvetica);
    }
  } else {
    font = await outDoc.embedFont(StandardFonts.Helvetica);
  }

  // Cache parsed source PDFDocuments by sourceDocIndex (apply AcroForm edits + optional flatten on primary doc!)
  const sourceDocsCache = new Map<number, PDFDocument>();
  const getSourceDoc = async (docIdx: number): Promise<PDFDocument> => {
    const existing = sourceDocsCache.get(docIdx);
    if (existing) return existing;
    const raw = sourceBuffers[docIdx];
    if (!raw) {
      throw new Error(`Thiếu dữ liệu PDF nguồn #${docIdx + 1}.`);
    }
    const loaded = await PDFDocument.load(raw, { ignoreEncryption: true });

    // Apply filled AcroForm values & optional flatten on doc 0
    if (docIdx === 0 && (securityOptions?.formValues || securityOptions?.flattenForm)) {
      try {
        const form = loaded.getForm();
        if (securityOptions.formValues) {
          for (const [fName, fVal] of Object.entries(securityOptions.formValues)) {
            try {
              const field = form.getField(fName);
              if (field instanceof PDFTextField && typeof fVal === 'string') {
                field.setText(fVal);
              } else if (field instanceof PDFCheckBox && typeof fVal === 'boolean') {
                if (fVal) field.check();
                else field.uncheck();
              } else if (field instanceof PDFDropdown && typeof fVal === 'string' && fVal) {
                field.select(fVal);
              } else if (field instanceof PDFRadioGroup && typeof fVal === 'string' && fVal) {
                field.select(fVal);
              }
            } catch {
              // Skip individual read-only field
            }
          }
        }
        if (securityOptions.flattenForm) {
          form.flatten();
        }
      } catch {
        // Document has no AcroForm
      }
    }

    sourceDocsCache.set(docIdx, loaded);
    return loaded;
  };

  // Group annotations by 0-based pageIndex in current page list
  const annotationsByPage = new Map<number, PdfAnnotation[]>();
  const redactedPageIndices = new Set<number>();
  for (const ann of annotations) {
    const list = annotationsByPage.get(ann.pageIndex);
    if (list) list.push(ann);
    else annotationsByPage.set(ann.pageIndex, [ann]);
    if (ann.type === 'redact') {
      redactedPageIndices.add(ann.pageIndex);
    }
  }

  const imageCache = new Map<string, PDFImage>();
  const totalPages = pages.length;

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const meta = pages[pageIdx];
    let copiedPage: PDFPage;

    if (meta.isBlank || meta.sourceDocIndex < 0) {
      copiedPage = outDoc.addPage([meta.width || 595.28, meta.height || 841.89]);
    } else {
      const srcDoc = await getSourceDoc(meta.sourceDocIndex);
      const [p] = await outDoc.copyPages(srcDoc, [meta.sourcePageIndex]);
      outDoc.addPage(p);
      copiedPage = p;
    }

    const rot = normalizeRotation(meta.rotation);
    copiedPage.setRotation(degrees(rot));

    const box = copiedPage.getCropBox();
    const ox = box.x || 0;
    const oy = box.y || 0;
    const rawW = box.width;
    const rawH = box.height;

    const viewW = rot === 90 || rot === 270 ? rawH : rawW;
    const viewH = rot === 90 || rot === 270 ? rawW : rawH;
    const sx = meta.width > 0 ? viewW / meta.width : 1;
    const sy = meta.height > 0 ? viewH / meta.height : 1;

    // 1. Draw all user annotations for this page
    const pageAnns = annotationsByPage.get(pageIdx) || [];
    for (const ann of pageAnns) {
      await drawAnnotationOnPage(outDoc, copiedPage, ann, font, isUnicodeFont, imageCache, {
        ox,
        oy,
        rawW,
        rawH,
        rot,
        sx,
        sy,
      });
    }

    // 2. Draw optional Watermark Pro (custom angle + optional tiled grid!)
    if (watermark.enabled && watermark.text.trim()) {
      const wmText = isUnicodeFont ? watermark.text.trim() : sanitizeForWinAnsi(watermark.text.trim());
      const wmSize = Math.max(12, Math.min(120, watermark.fontSize || 42));
      const wmOpacity = Math.max(0.05, Math.min(0.85, watermark.opacity ?? 0.2));
      const wmColor = hexToRgb(watermark.color || '#64748b');
      const wmAngle = watermark.angle ?? 45;
      const radWm = (wmAngle * Math.PI) / 180;
      const cosWm = Math.cos(radWm);
      const sinWm = Math.sin(radWm);
      const textWidth = font.widthOfTextAtSize(wmText, wmSize);

      const drawSingleWmAt = (cx: number, cy: number, size: number) => {
        const tw = (textWidth * size) / wmSize;
        const startVx = cx - (tw / 2) * cosWm + size * 0.35 * sinWm;
        const startVy = cy + (tw / 2) * sinWm + size * 0.35 * cosWm;
        const pos = visualToPdf(startVx, startVy, rawW, rawH, rot, ox, oy);
        copiedPage.drawText(wmText, {
          x: pos.x,
          y: pos.y,
          size,
          font,
          color: wmColor,
          opacity: wmOpacity,
          rotate: degrees((rot + wmAngle + 360) % 360),
        });
      };

      if (watermark.tiled) {
        const tiledSize = Math.max(12, Math.min(34, wmSize * 0.62));
        const cols = 3;
        const rows = 4;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const cx = ((c + 0.5) / cols) * viewW;
            const cy = ((r + 0.5) / rows) * viewH;
            drawSingleWmAt(cx, cy, tiledSize);
          }
        }
      } else {
        drawSingleWmAt(viewW / 2, viewH / 2, wmSize);
      }
    }

    // 3. Draw optional page numbers ("Trang X / Y")
    if (pageNumbers.enabled) {
      const rawFormat = pageNumbers.format?.trim() || 'Trang {page} / {total}';
      const formatted = rawFormat
        .replace(/\{page\}/g, String(pageIdx + 1))
        .replace(/\{total\}/g, String(totalPages));
      const label = isUnicodeFont ? formatted : sanitizeForWinAnsi(formatted);
      const pnSize = 10;
      const textWidth = font.widthOfTextAtSize(label, pnSize);

      let vx = (viewW - textWidth) / 2;
      let vy = viewH - 22;

      if (pageNumbers.position === 'bottom-right') {
        vx = Math.max(16, viewW - textWidth - 28);
        vy = viewH - 22;
      } else if (pageNumbers.position === 'top-right') {
        vx = Math.max(16, viewW - textWidth - 28);
        vy = 26;
      }

      const pos = visualToPdf(vx, vy, rawW, rawH, rot, ox, oy);
      copiedPage.drawText(label, {
        x: pos.x,
        y: pos.y,
        size: pnSize,
        font,
        color: rgb(0.28, 0.33, 0.41),
        rotate: degrees(rot),
      });
    }
  }

  let savedBytes = await outDoc.save();

  // 4. TRUE IRREVERSIBLE REDACTION (Foxit PhantomPDF Security Pro!):
  // Rasterizes ONLY pages containing redaction boxes at crisp 2.6x (~190 DPI) so underlying sensitive text is 100% destroyed!
  if (securityOptions?.trueRedaction && redactedPageIndices.size > 0 && typeof document !== 'undefined') {
    const jsDoc = await pdfjsLib.getDocument({ data: savedBytes.slice() }).promise;
    const finalDoc = await PDFDocument.create();
    const intermediateDoc = await PDFDocument.load(savedBytes);

    try {
      for (let i = 0; i < totalPages; i++) {
        if (!redactedPageIndices.has(i)) {
          const [p] = await finalDoc.copyPages(intermediateDoc, [i]);
          finalDoc.addPage(p);
          continue;
        }
        const jsPage = await jsDoc.getPage(i + 1);
        const baseVp = jsPage.getViewport({ scale: 1 });
        const renderVp = jsPage.getViewport({ scale: 2.6 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(renderVp.width));
        canvas.height = Math.max(1, Math.round(renderVp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D không khả dụng khi bôi đen vĩnh viễn.');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await jsPage.render({ canvasContext: ctx, viewport: renderVp }).promise;

        const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
        const m = /^data:image\/jpeg;base64,(.+)$/i.exec(dataUrl);
        if (m) {
          const bin = atob(m[1]);
          const jpgBytes = new Uint8Array(bin.length);
          for (let b = 0; b < bin.length; b++) jpgBytes[b] = bin.charCodeAt(b);
          const embedded = await finalDoc.embedJpg(jpgBytes);
          const flatPage = finalDoc.addPage([baseVp.width, baseVp.height]);
          flatPage.drawImage(embedded, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
        }
        canvas.width = 0;
        canvas.height = 0;
        jsPage.cleanup();
      }
      savedBytes = await finalDoc.save();
    } finally {
      await jsDoc.destroy();
    }
  }

  return new Blob([new Uint8Array(savedBytes)], { type: 'application/pdf' });
}

/**
 * Extract / split a single page (with its annotations & current rotation) into its own standalone PDF Blob.
 */
export async function exportSinglePagePdf(
  sourceBuffers: Uint8Array[],
  page: EditorPageMeta,
  annotations: PdfAnnotation[]
): Promise<Blob> {
  const remapped: PdfAnnotation[] = annotations.map((ann) => ({
    ...ann,
    pageIndex: 0,
  }));

  return exportEditedPdf(
    sourceBuffers,
    [page],
    remapped,
    { enabled: false, text: '', fontSize: 42, opacity: 0.2, color: '#64748b' },
    { enabled: false, position: 'bottom-center', format: 'Trang {page} / {total}' }
  );
}

/**
 * Built-in quick Vietnamese sample PDF generator used as a resilient fallback
 * if `pdfConverter.generateSampleVietnamesePdf` is unavailable.
 */
export async function createQuickSampleEditorPdf(): Promise<File> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  const fontBytes = await loadVietnameseFontBytes();
  const isUnicode = Boolean(fontBytes && fontBytes.byteLength > 0);
  const font = isUnicode && fontBytes
    ? await doc.embedFont(fontBytes)
    : await doc.embedFont(StandardFonts.Helvetica);

  const safe = (t: string) => (isUnicode ? t : sanitizeForWinAnsi(t));

  // Page 1: Mẫu Biên bản bàn giao / Đề nghị xác nhận
  const p1 = doc.addPage([595.28, 841.89]); // A4
  p1.drawRectangle({ x: 40, y: 745, width: 515, height: 60, color: rgb(0.94, 0.96, 1) });
  p1.drawText(safe('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'), {
    x: 145,
    y: 785,
    size: 13,
    font,
    color: rgb(0.08, 0.2, 0.45),
  });
  p1.drawText(safe('Độc lập - Tự do - Hạnh phúc'), {
    x: 205,
    y: 762,
    size: 11,
    font,
    color: rgb(0.25, 0.35, 0.55),
  });

  p1.drawText(safe('BIÊN BẢN XÁC NHẬN & ĐỐI CHIẾU TÀI LIỆU MẪU'), {
    x: 115,
    y: 705,
    size: 15,
    font,
    color: rgb(0.07, 0.1, 0.18),
  });

  const bodyLines = [
    'Đơn vị phát hành: VietPDF Studio — Công cụ xử lý PDF cục bộ trên trình duyệt',
    'Ngày lập biên bản: 05/12/2026   •   Mã hồ sơ: VP-2026-001',
    'Người phụ trách: Nguyễn Văn An   •   Bộ phận: Kế toán & Hành chính',
    '',
    'Hướng dẫn thử nghiệm Trình sửa PDF:',
    '1. Chọn công cụ "Thêm chữ" để điền thêm thông tin tiếng Việt có dấu.',
    '2. Chọn "Xóa trắng" hoặc "Che đen" để che thông tin mẫu: Số CCCD 079099001234.',
    '3. Chọn "Tô sáng" để đánh dấu các dòng quan trọng trên tài liệu.',
    '4. Chọn "Ký tên" để vẽ chữ ký tay hoặc tải con dấu PNG vào khung bên dưới.',
  ];

  bodyLines.forEach((line, idx) => {
    p1.drawText(safe(line), {
      x: 52,
      y: 660 - idx * 24,
      size: 11,
      font,
      color: rgb(0.15, 0.2, 0.28),
    });
  });

  // Simple sample table
  const tableTop = 415;
  const colX = [52, 95, 295, 385, 470, 545];
  const headers = ['STT', 'Hạng mục công việc', 'ĐVT', 'Số lượng', 'Ghi chú'];
  const rows = [
    ['01', 'Kiểm tra hồ sơ giao nhận đợt 1', 'Bộ', '12', 'Đã đối chiếu'],
    ['02', 'Xác nhận bảng kê chi tiết hàng hóa', 'Trang', '08', 'Cần ký duyệt'],
    ['03', 'Lưu trữ bản sao điện tử nội bộ', 'Tệp', '04', 'Hoàn tất'],
  ];

  p1.drawRectangle({ x: 52, y: tableTop - 26, width: 493, height: 26, color: rgb(0.14, 0.39, 0.92) });
  headers.forEach((h, i) => {
    p1.drawText(safe(h), {
      x: colX[i] + 6,
      y: tableTop - 18,
      size: 10,
      font,
      color: rgb(1, 1, 1),
    });
  });

  rows.forEach((row, rIdx) => {
    const y = tableTop - 26 - (rIdx + 1) * 28;
    p1.drawRectangle({
      x: 52,
      y,
      width: 493,
      height: 28,
      color: rIdx % 2 === 0 ? rgb(0.98, 0.99, 1) : rgb(1, 1, 1),
      borderColor: rgb(0.8, 0.85, 0.92),
      borderWidth: 0.75,
    });
    row.forEach((cell, cIdx) => {
      p1.drawText(safe(cell), {
        x: colX[cIdx] + 6,
        y: y + 9,
        size: 10,
        font,
        color: rgb(0.15, 0.2, 0.28),
      });
    });
  });

  // Signature box
  p1.drawRectangle({
    x: 330,
    y: 120,
    width: 215,
    height: 115,
    borderColor: rgb(0.7, 0.76, 0.85),
    borderWidth: 1,
  });
  p1.drawText(safe('ĐẠI DIỆN XÁC NHẬN'), {
    x: 382,
    y: 215,
    size: 10.5,
    font,
    color: rgb(0.15, 0.2, 0.28),
  });
  p1.drawText(safe('(Ký tên và đóng dấu tại đây)'), {
    x: 373,
    y: 198,
    size: 9,
    font,
    color: rgb(0.45, 0.5, 0.6),
  });

  // Page 2
  const p2 = doc.addPage([595.28, 841.89]);
  p2.drawText(safe('TRANG 2 — PHỤ LỤC GHI CHÚ & KIỂM THỬ SẮP XẾP TRANG'), {
    x: 85,
    y: 770,
    size: 13.5,
    font,
    color: rgb(0.08, 0.2, 0.45),
  });
  p2.drawText(
    safe('Bạn có thể xoay trang, di chuyển thứ tự, nhân bản, tách riêng trang hoặc thêm Watermark ở thanh công cụ.'),
    {
      x: 52,
      y: 730,
      size: 10.5,
      font,
      color: rgb(0.2, 0.26, 0.35),
    }
  );
  p2.drawRectangle({
    x: 52,
    y: 520,
    width: 491,
    height: 170,
    borderColor: rgb(0.8, 0.85, 0.92),
    borderWidth: 1,
    color: rgb(0.99, 0.99, 1),
  });
  p2.drawText(safe('Khu vực ghi chú bổ sung:'), {
    x: 68,
    y: 665,
    size: 11,
    font,
    color: rgb(0.3, 0.36, 0.46),
  });

  const saved = await doc.save();
  return new File([new Uint8Array(saved)], 'Mau-Tai-Lieu-VietPDF.pdf', {
    type: 'application/pdf',
  });
}
