export type AppRoute = 'home' | 'convert' | 'editor' | 'policy';
export type PolicyTab = 'privacy' | 'terms' | 'copyright' | 'donate-policy';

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
  | 'draw'
  | 'rect'
  | 'line'
  | 'image'
  | 'signature';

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
  type: 'whiteout' | 'redact' | 'highlight' | 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  strokeWidth?: number;
  opacity?: number;
}

export interface LineAnnotation extends BaseAnnotation {
  type: 'line';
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

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image' | 'signature';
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
  | ImageAnnotation;

export interface EditorPageMeta {
  id: string;
  sourceDocIndex: number; // index into loaded PDF buffers
  sourcePageIndex: number; // 0-based page index in that source PDF
  rotation: number; // 0, 90, 180, 270
  width: number;
  height: number;
  thumbnailUrl?: string;
}

export interface WatermarkOptions {
  enabled: boolean;
  text: string;
  fontSize: number;
  opacity: number;
  color: string;
}

export interface PageNumberOptions {
  enabled: boolean;
  position: 'bottom-center' | 'bottom-right' | 'top-right';
  format: string; // e.g. "Trang {page} / {total}"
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
