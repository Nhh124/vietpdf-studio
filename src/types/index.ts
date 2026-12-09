export type AppRoute = 'home' | 'convert' | 'image-excel' | 'editor' | 'tools' | 'policy';
export type PolicyTab = 'privacy' | 'terms' | 'copyright' | 'donate-policy';

export type PdfProToolId =
  | 'merge'
  | 'split'
  | 'compress'
  | 'img-to-pdf'
  | 'pdf-to-img'
  | 'protect'
  | 'searchable-ocr'
  | 'compare'
  | 'bates-header'
  | 'crop-meta';

export type ScanEngineMode = 'local-pro' | 'gemini-vision';

export interface PreprocessOptions {
  upscale: number; // 1 | 2 | 3
  removeRedStamp: boolean;
  adaptiveThreshold: boolean;
  sharpen: boolean;
  autoDeskew: boolean;
  rotateDeg: number; // -15..15 or 90-degree multiples
  detectTableGrid: boolean;
  twoPassLowConf: boolean;
  cleanUnreadableHandwriting: boolean;
  crop?: { x: number; y: number; w: number; h: number } | null; // normalized 0..1
}

export interface ScannedCell {
  value: string;
  confidence: number; // 0..100
  edited?: boolean;
  mathFlag?: 'ok' | 'mismatch';
  isHeader?: boolean;
  isHandwritten?: boolean;
  unreadableHandwriting?: boolean;
  cellCropDataUrl?: string;
}

export interface MathAuditIssue {
  rowIndex: number;
  message: string;
  expected?: number;
  actual?: number;
}

export interface MathAuditResult {
  checkedRows: number;
  passedRows: number;
  sumChecked: boolean;
  sumPassed: boolean;
  issues: MathAuditIssue[];
  detectedColumns: {
    qtyCol?: number;
    priceCol?: number;
    amountCol?: number;
  };
}

export interface ScannedImageItem {
  id: string;
  fileName: string;
  sheetName: string;
  originalDataUrl: string;
  processedDataUrl?: string;
  width: number;
  height: number;
  gridDetected?: { rows: number; cols: number } | null;
  deskewAngle?: number;
  engineUsed?: ScanEngineMode;
  avgConfidence?: number;
  handwrittenCount?: number;
  rows: ScannedCell[][];
  audit?: MathAuditResult;
  status: 'idle' | 'processing' | 'done' | 'error';
  errorMessage?: string;
}

export type ConvertTarget = 'excel' | 'docx';
export type ExcelSheetMode = 'per-page' | 'merged';
export type DocxConvertMode = 'editable' | 'layout-image';

export interface ExtractedRow {
  cells: string[];
  y: number;
  isHeading?: boolean;
  fontSize?: number;
}

export interface ExtractedPage {
  pageNumber: number;
  width: number;
  height: number;
  rows: ExtractedRow[];
  rawText: string;
  isLikelyScanned: boolean;
  ocrUsed?: boolean;
}

export type EditorTool =
  | 'select'
  | 'text'
  | 'whiteout'
  | 'redact'
  | 'highlight'
  | 'underline'
  | 'strikeout'
  | 'draw'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'note'
  | 'image'
  | 'signature'
  | 'stamp';

export interface BaseAnnotation {
  id: string;
  pageIndex: number; // 0-based index in current page list
  type: Exclude<EditorTool, 'select'>;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  x: number; // PDF coordinate (0..pageWidth), top-left origin in UI normalized
  y: number; // Top-left Y in PDF points (0..pageHeight)
  text: string;
  fontSize: number;
  color: string;
  bold?: boolean;
}

export interface BoxAnnotation extends BaseAnnotation {
  type: 'whiteout' | 'redact' | 'highlight' | 'rect' | 'ellipse' | 'underline' | 'strikeout';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  strokeWidth?: number;
  opacity?: number;
}

export interface LineAnnotation extends BaseAnnotation {
  type: 'line' | 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  strokeWidth: number;
}

export interface DrawAnnotation extends BaseAnnotation {
  type: 'draw';
  points: Array<{ x: number; y: number }>;
  color: string;
  strokeWidth: number;
}

export interface NoteAnnotation extends BaseAnnotation {
  type: 'note';
  x: number;
  y: number;
  author: string;
  text: string;
  color: string;
}

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image' | 'signature' | 'stamp';
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
}

export type PdfAnnotation =
  | TextAnnotation
  | BoxAnnotation
  | LineAnnotation
  | DrawAnnotation
  | NoteAnnotation
  | ImageAnnotation;

export interface EditorPageMeta {
  id: string;
  sourceDocIndex: number; // index into loaded PDF buffers (-1 for generated blank page)
  sourcePageIndex: number; // 0-based page index in that source PDF
  rotation: number; // 0, 90, 180, 270
  width: number;
  height: number;
  thumbnailUrl?: string;
  isBlank?: boolean;
}

export interface WatermarkOptions {
  enabled: boolean;
  text: string;
  fontSize: number;
  opacity: number;
  color: string;
  angle?: number; // default 45 deg
  tiled?: boolean; // repeat across entire page like Foxit PhantomPDF!
}

export interface PageNumberOptions {
  enabled: boolean;
  position: 'bottom-center' | 'bottom-right' | 'top-right';
  format: string; // e.g. "Trang {page} / {total}"
}

export interface PdfFormFieldInfo {
  name: string;
  type: 'text' | 'checkbox' | 'dropdown' | 'radio';
  value: string | boolean;
  options?: string[];
}

export interface EditorExportSecurityOptions {
  trueRedaction?: boolean; // Rasterize pages with redact boxes so hidden text is permanently destroyed!
  flattenForm?: boolean; // Flatten AcroForm fields so values cannot be edited
  formValues?: Record<string, string | boolean>;
}

export interface ProtectPdfOptions {
  userPassword: string;
  ownerPassword: string;
  allowPrinting: boolean;
  allowCopying: boolean;
  allowModifying: boolean;
  allowFillingForms: boolean;
}

export interface HeaderFooterBatesOptions {
  topLeft: string;
  topCenter: string;
  topRight: string;
  bottomLeft: string;
  bottomCenter: string;
  bottomRight: string;
  batesPrefix: string;
  batesStart: number;
  batesDigits: number;
  fontSize: number;
  color: string;
  marginMm: number;
  pageRange?: string;
}

export interface CropMarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
  pageRange?: string;
}

export interface PdfMetadataFields {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export interface PdfComparePageResult {
  pageNumber: number;
  leftDataUrl: string | null;
  rightDataUrl: string | null;
  diffDataUrl: string | null;
  diffPercent: number;
  addedLines: string[];
  removedLines: string[];
}

export const DONATE_INFO = {
  bankCode: 'MB',
  bankName: 'Ngân hàng TMCP Quân Đội (MB Bank)',
  accountNumber: '0966251332',
  accountName: 'NGUYEN HOANG HAI',
  defaultMessage: 'Ung ho VietPDF Studio',
  githubUrl: 'https://github.com/Nhh124/vietpdf-studio',
  authorName: 'Nguyễn Hoàng Hải',
  authorGithub: 'Nhh124',
  qrCardPath: './assets/qr-donate-card.png',
  qrFullPath: './assets/qr-donate-full.jpg',
} as const;
