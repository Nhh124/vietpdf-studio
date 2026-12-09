import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ArrowUpRight,
  Bold,
  Check,
  Circle,
  ClipboardList,
  Coffee,
  Copy,
  Download,
  Droplets,
  Eraser,
  EyeOff,
  FilePlus,
  FilePlus2,
  FileText,
  FileUp,
  Hash,
  Highlighter,
  ImagePlus,
  Loader2,
  Lock,
  MessageSquarePlus,
  Minus,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Stamp,
  Strikethrough,
  Trash2,
  Type,
  Underline,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BoxAnnotation,
  DrawAnnotation,
  EditorPageMeta,
  EditorTool,
  ImageAnnotation,
  LineAnnotation,
  NoteAnnotation,
  PageNumberOptions,
  PdfAnnotation,
  PdfFormFieldInfo,
  TextAnnotation,
  WatermarkOptions,
} from '../types';
import { downloadBlob } from '../services/pdfSetup';
import {
  createBlankPageMeta,
  createQuickSampleEditorPdf,
  exportEditedPdf,
  exportSinglePagePdf,
  inspectPdfFormFields,
  loadPdfPages,
  normalizeRotation,
  renderBlankPageToCanvas,
  renderPageThumbnail,
  renderPdfPageToCanvas,
} from '../services/pdfEditorEngine';
import { SignatureModal } from './SignatureModal';
import { StampPickerModal } from './StampPickerModal';

export interface PdfEditorPageProps {
  initialFile?: File | null;
  onClearInitialFile?: () => void;
  onOpenDonate?: () => void;
}

interface HistorySnapshot {
  pages: EditorPageMeta[];
  annotations: PdfAnnotation[];
}

interface InlineTextDraft {
  editingId: string | null; // null = creating new text annotation
  x: number;
  y: number;
  text: string;
  fontSize: number;
  color: string;
  bold: boolean;
}

type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se' | 'start' | 'end';

interface DragSession {
  mode: 'move' | 'resize' | 'draw-box' | 'draw-line' | 'draw-freehand';
  pointerId: number;
  startPdfX: number;
  startPdfY: number;
  annId?: string;
  handle?: ResizeHandle;
  initialAnn?: PdfAnnotation;
  hasMoved?: boolean;
}

const COLOR_SWATCHES = [
  { label: 'Đen', value: '#0f172a' },
  { label: 'Xanh dương', value: '#1d4ed8' },
  { label: 'Đỏ', value: '#dc2626' },
  { label: 'Xanh lá', value: '#15803d' },
  { label: 'Cam', value: '#ea580c' },
  { label: 'Vàng tô sáng', value: '#facc15' },
] as const;

const HIGHLIGHT_SWATCHES = [
  { label: 'Vàng', value: '#facc15' },
  { label: 'Xanh lá nhạt', value: '#4ade80' },
  { label: 'Xanh dương nhạt', value: '#38bdf8' },
  { label: 'Hồng', value: '#f472b6' },
  { label: 'Cam nhạt', value: '#fb923c' },
] as const;

const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 42, 48] as const;
const STROKE_WIDTHS = [1, 2, 3, 4, 6, 8] as const;
const MAX_HISTORY = 40;

function makeUid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getAnnotationBounds(ann: PdfAnnotation): { x: number; y: number; width: number; height: number } {
  switch (ann.type) {
    case 'whiteout':
    case 'redact':
    case 'highlight':
    case 'underline':
    case 'strikeout':
    case 'rect':
    case 'ellipse':
    case 'image':
    case 'signature':
    case 'stamp':
      return { x: ann.x, y: ann.y, width: ann.width, height: ann.height };
    case 'line':
    case 'arrow': {
      const minX = Math.min(ann.x1, ann.x2);
      const minY = Math.min(ann.y1, ann.y2);
      return {
        x: minX,
        y: minY,
        width: Math.max(8, Math.abs(ann.x2 - ann.x1)),
        height: Math.max(8, Math.abs(ann.y2 - ann.y1)),
      };
    }
    case 'draw': {
      if (ann.points.length === 0) return { x: 0, y: 0, width: 10, height: 10 };
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of ann.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return {
        x: minX,
        y: minY,
        width: Math.max(10, maxX - minX),
        height: Math.max(10, maxY - minY),
      };
    }
    case 'note':
      return { x: ann.x, y: ann.y, width: 170, height: 64 };
    case 'text': {
      const lines = (ann.text || ' ').split(/\r?\n/);
      const maxChars = Math.max(...lines.map((l) => l.length), 1);
      const estW = Math.max(36, maxChars * ann.fontSize * 0.58);
      const estH = Math.max(ann.fontSize * 1.25, lines.length * ann.fontSize * 1.25);
      return { x: ann.x, y: ann.y, width: estW, height: estH };
    }
  }
}

function translateAnnotation(ann: PdfAnnotation, dx: number, dy: number): PdfAnnotation {
  switch (ann.type) {
    case 'text':
    case 'note':
      return { ...ann, x: ann.x + dx, y: ann.y + dy };
    case 'whiteout':
    case 'redact':
    case 'highlight':
    case 'underline':
    case 'strikeout':
    case 'rect':
    case 'ellipse':
    case 'image':
    case 'signature':
    case 'stamp':
      return { ...ann, x: ann.x + dx, y: ann.y + dy };
    case 'line':
    case 'arrow':
      return {
        ...ann,
        x1: ann.x1 + dx,
        y1: ann.y1 + dy,
        x2: ann.x2 + dx,
        y2: ann.y2 + dy,
      };
    case 'draw':
      return {
        ...ann,
        points: ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
  }
}

function rotateAnnotationForPage(
  ann: PdfAnnotation,
  oldW: number,
  oldH: number,
  deltaDeg: 90 | -90
): PdfAnnotation {
  const newW = oldH;
  const newH = oldW;
  const rotPt = (x: number, y: number) =>
    deltaDeg === 90 ? { x: oldH - y, y: x } : { x: y, y: oldW - x };

  switch (ann.type) {
    case 'whiteout':
    case 'redact':
    case 'highlight':
    case 'underline':
    case 'strikeout':
    case 'rect':
    case 'ellipse': {
      if (deltaDeg === 90) {
        return { ...ann, x: oldH - ann.y - ann.height, y: ann.x, width: ann.height, height: ann.width };
      }
      return { ...ann, x: ann.y, y: oldW - ann.x - ann.width, width: ann.height, height: ann.width };
    }
    case 'line':
    case 'arrow': {
      const p1 = rotPt(ann.x1, ann.y1);
      const p2 = rotPt(ann.x2, ann.y2);
      return { ...ann, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'draw':
      return { ...ann, points: ann.points.map((p) => rotPt(p.x, p.y)) };
    case 'text':
    case 'note': {
      const p = rotPt(ann.x, ann.y);
      return {
        ...ann,
        x: clamp(p.x, 8, Math.max(8, newW - 60)),
        y: clamp(p.y, 8, Math.max(8, newH - 24)),
      };
    }
    case 'image':
    case 'signature':
    case 'stamp': {
      const center = rotPt(ann.x + ann.width / 2, ann.y + ann.height / 2);
      return {
        ...ann,
        x: clamp(center.x - ann.width / 2, 4, Math.max(4, newW - ann.width)),
        y: clamp(center.y - ann.height / 2, 4, Math.max(4, newH - ann.height)),
      };
    }
  }
}

function readImageFileWithSize(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Không thể đọc dữ liệu ảnh.'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        resolve({
          dataUrl,
          width: img.naturalWidth || img.width || 200,
          height: img.naturalHeight || img.height || 120,
        });
      };
      img.onerror = () => reject(new Error('Định dạng ảnh không hợp lệ.'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('Lỗi đọc file hình ảnh.'));
    reader.readAsDataURL(file);
  });
}

function getDataUrlDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || img.width || 220,
        height: img.naturalHeight || img.height || 90,
      });
    img.onerror = () => resolve({ width: 200, height: 80 });
    img.src = dataUrl;
  });
}

export function PdfEditorPage({
  initialFile,
  onClearInitialFile,
  onOpenDonate,
}: PdfEditorPageProps) {
  // Core document buffers & pages
  const [sourceBuffers, setSourceBuffers] = useState<Uint8Array[]>([]);
  const [pages, setPages] = useState<EditorPageMeta[]>([]);
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [documentName, setDocumentName] = useState<string>('Tai-lieu-da-sua.pdf');

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);

  // Active tool & style settings
  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [inkColor, setInkColor] = useState<string>('#0f172a');
  const [highlightColor, setHighlightColor] = useState<string>('#facc15');
  const [fontSize, setFontSize] = useState<number>(16);
  const [isBold, setIsBold] = useState<boolean>(false);
  const [strokeWidth, setStrokeWidth] = useState<number>(2);
  const [zoom, setZoom] = useState<number>(1.0);

  // Extras: Watermark Pro, Page numbers & PhantomPDF Security/Forms
  const [watermark, setWatermark] = useState<WatermarkOptions>({
    enabled: false,
    text: 'BẢN NHÁP — NỘI BỘ',
    fontSize: 44,
    opacity: 0.2,
    color: '#64748b',
    angle: 45,
    tiled: false,
  });
  const [pageNumbers, setPageNumbers] = useState<PageNumberOptions>({
    enabled: false,
    position: 'bottom-center',
    format: 'Trang {page} / {total}',
  });
  const [trueRedaction, setTrueRedaction] = useState<boolean>(true);
  const [flattenForm, setFlattenForm] = useState<boolean>(false);
  const [formFields, setFormFields] = useState<PdfFormFieldInfo[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string | boolean>>({});
  const [isFormPanelOpen, setIsFormPanelOpen] = useState<boolean>(false);
  const [isExtrasOpen, setIsExtrasOpen] = useState<boolean>(false);

  // Interactive UI states
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [isSignatureModalOpen, setIsSignatureModalOpen] = useState<boolean>(false);
  const [isStampModalOpen, setIsStampModalOpen] = useState<boolean>(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [inlineText, setInlineText] = useState<InlineTextDraft | null>(null);
  const [draftAnn, setDraftAnn] = useState<PdfAnnotation | null>(null);
  const [isDraggingEmptyDrop, setIsDraggingEmptyDrop] = useState<boolean>(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isRenderingPage, setIsRenderingPage] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'info' | 'success' | 'error';
    text: string;
    showDonate?: boolean;
  } | null>(null);

  // Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const inlineTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const openFileInputRef = useRef<HTMLInputElement | null>(null);
  const mergeFileInputRef = useRef<HTMLInputElement | null>(null);
  const insertImageInputRef = useRef<HTMLInputElement | null>(null);
  const extrasPopoverRef = useRef<HTMLDivElement | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);
  const renderSeqRef = useRef<number>(0);

  // Keep fresh refs for history snapshots & event handlers
  const pagesRef = useRef<EditorPageMeta[]>(pages);
  const annotationsRef = useRef<PdfAnnotation[]>(annotations);
  pagesRef.current = pages;
  annotationsRef.current = annotations;

  const activePage = pages[activePageIndex] ?? null;

  const pageAnnotations = useMemo(
    () => annotations.filter((a) => a.pageIndex === activePageIndex),
    [annotations, activePageIndex]
  );

  const selectedAnnotation = useMemo(
    () => annotations.find((a) => a.id === selectedAnnId) ?? null,
    [annotations, selectedAnnId]
  );

  const showToast = useCallback(
    (type: 'info' | 'success' | 'error', text: string, showDonate = false) => {
      setStatusMessage({ type, text, showDonate });
    },
    []
  );

  // Push snapshot before mutating pages/annotations
  const pushUndoSnapshot = useCallback((snapPages?: EditorPageMeta[], snapAnns?: PdfAnnotation[]) => {
    const snapshot: HistorySnapshot = {
      pages: (snapPages ?? pagesRef.current).map((p) => ({ ...p })),
      annotations: (snapAnns ?? annotationsRef.current).map((a) =>
        a.type === 'draw' ? { ...a, points: a.points.map((pt) => ({ ...pt })) } : { ...a }
      ),
    };
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snapshot]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const currentSnapshot: HistorySnapshot = {
        pages: pagesRef.current.map((p) => ({ ...p })),
        annotations: annotationsRef.current.map((a) =>
          a.type === 'draw' ? { ...a, points: a.points.map((pt) => ({ ...pt })) } : { ...a }
        ),
      };
      setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), currentSnapshot]);
      setPages(last.pages);
      setAnnotations(last.annotations);
      setActivePageIndex((idx) => clamp(idx, 0, Math.max(0, last.pages.length - 1)));
      setSelectedAnnId(null);
      setInlineText(null);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      const currentSnapshot: HistorySnapshot = {
        pages: pagesRef.current.map((p) => ({ ...p })),
        annotations: annotationsRef.current.map((a) =>
          a.type === 'draw' ? { ...a, points: a.points.map((pt) => ({ ...pt })) } : { ...a }
        ),
      };
      setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), currentSnapshot]);
      setPages(next.pages);
      setAnnotations(next.annotations);
      setActivePageIndex((idx) => clamp(idx, 0, Math.max(0, next.pages.length - 1)));
      setSelectedAnnId(null);
      setInlineText(null);
      return prev.slice(0, -1);
    });
  }, []);

  // Load new PDF(s) replacing workspace OR merging into existing workspace
  const loadFilesIntoEditor = useCallback(
    async (fileList: File[], mode: 'replace' | 'merge') => {
      const pdfFiles = fileList.filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (pdfFiles.length === 0) {
        showToast('error', 'Vui lòng chọn tệp định dạng PDF (.pdf).');
        return;
      }

      setIsLoadingFiles(true);
      setStatusMessage(null);
      try {
        const startDocIdx = mode === 'merge' ? sourceBuffers.length : 0;
        const loaded = await loadPdfPages(pdfFiles, startDocIdx);
        const newBuffers = loaded.map((item) => item.bytes);
        const newPages = loaded.flatMap((item) => item.pages);

        if (newPages.length === 0) {
          throw new Error('Không đọc được trang nào từ tệp PDF đã chọn.');
        }

        if (mode === 'replace') {
          setSourceBuffers(newBuffers);
          setPages(newPages);
          setAnnotations([]);
          setUndoStack([]);
          setRedoStack([]);
          setActivePageIndex(0);
          setSelectedAnnId(null);
          setInlineText(null);
          setActiveTool('select');
          setDocumentName(pdfFiles[0].name);
          // Detect AcroForm fields automatically (PhantomPDF Form Filler!)
          const detectedFields = await inspectPdfFormFields(newBuffers[0]);
          setFormFields(detectedFields);
          const initVals: Record<string, string | boolean> = {};
          detectedFields.forEach((f) => {
            initVals[f.name] = f.value;
          });
          setFormValues(initVals);
          setIsFormPanelOpen(false);
          // Auto-pick comfortable zoom based on viewport width
          const firstW = newPages[0].width || 595;
          const availW = Math.max(320, window.innerWidth - (window.innerWidth >= 1024 ? 320 : 48));
          const fitScale = clamp(Math.round(((availW * 0.88) / firstW) * 20) / 20, 0.5, 1.25);
          setZoom(fitScale);
          showToast(
            'success',
            `Đã mở "${pdfFiles[0].name}" (${newPages.length} trang) — sẵn sàng chỉnh sửa cục bộ.`
          );
        } else {
          pushUndoSnapshot();
          const prevCount = pagesRef.current.length;
          setSourceBuffers((prev) => [...prev, ...newBuffers]);
          setPages((prev) => [...prev, ...newPages]);
          setActivePageIndex(prevCount);
          setSelectedAnnId(null);
          showToast(
            'success',
            `Đã gộp thêm ${newPages.length} trang từ ${pdfFiles.length} tệp PDF (tổng ${
              prevCount + newPages.length
            } trang).`
          );
        }
      } catch (err) {
        showToast(
          'error',
          err instanceof Error
            ? `Không thể mở tệp PDF: ${err.message}`
            : 'Không thể đọc tệp PDF. Vui lòng kiểm tra tệp có bị lỗi hoặc đặt mật khẩu mở hay không.'
        );
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [sourceBuffers.length, pushUndoSnapshot, showToast]
  );

  // Consume initialFile passed from ConvertPage
  useEffect(() => {
    if (!initialFile) return;
    loadFilesIntoEditor([initialFile], 'replace').finally(() => {
      onClearInitialFile?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  // Generate sample Vietnamese PDF (dynamically imports pdfConverter with resilient local fallback)
  const handleCreateSamplePdf = async () => {
    setIsLoadingFiles(true);
    try {
      let sampleFile: File | null = null;
      try {
        const converterMod = await import('../services/pdfConverter');
        if (typeof converterMod.generateSampleVietnamesePdf === 'function') {
          sampleFile = await converterMod.generateSampleVietnamesePdf();
        }
      } catch {
        sampleFile = null;
      }
      if (!sampleFile) {
        sampleFile = await createQuickSampleEditorPdf();
      }
      await loadFilesIntoEditor([sampleFile], 'replace');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Không thể tạo tệp PDF mẫu.'
      );
      setIsLoadingFiles(false);
    }
  };

  // Render active page to canvas whenever activePage, sourceBuffers, or zoom changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activePage) return;

    if (activePage.isBlank || activePage.sourceDocIndex < 0) {
      renderBlankPageToCanvas(activePage.width, activePage.height, activePage.rotation, zoom, canvas);
      setIsRenderingPage(false);
      return;
    }

    const buffer = sourceBuffers[activePage.sourceDocIndex];
    if (!buffer) return;

    const seq = ++renderSeqRef.current;
    setIsRenderingPage(true);

    renderPdfPageToCanvas(
      buffer,
      activePage.sourcePageIndex,
      activePage.rotation,
      zoom,
      canvas
    )
      .catch((err) => {
        if (seq === renderSeqRef.current) {
          showToast(
            'error',
            err instanceof Error ? `Lỗi hiển thị trang PDF: ${err.message}` : 'Lỗi hiển thị trang PDF.'
          );
        }
      })
      .finally(() => {
        if (seq === renderSeqRef.current) {
          setIsRenderingPage(false);
        }
      });
  }, [
    activePage?.id,
    activePage?.sourceDocIndex,
    activePage?.sourcePageIndex,
    activePage?.rotation,
    sourceBuffers,
    zoom,
    showToast,
  ]);

  // Close extras popover on outside click
  useEffect(() => {
    if (!isExtrasOpen) return;
    const onDown = (e: MouseEvent) => {
      if (extrasPopoverRef.current && !extrasPopoverRef.current.contains(e.target as Node)) {
        setIsExtrasOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [isExtrasOpen]);

  // Auto-focus inline Vietnamese textarea when opened
  useEffect(() => {
    if (inlineText && inlineTextareaRef.current) {
      inlineTextareaRef.current.focus();
      const len = inlineTextareaRef.current.value.length;
      inlineTextareaRef.current.setSelectionRange(len, len);
    }
  }, [inlineText?.editingId, inlineText?.x, inlineText?.y]);

  // Delete selected annotation
  const deleteAnnotationById = useCallback(
    (id: string) => {
      pushUndoSnapshot();
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
      setSelectedAnnId((curr) => (curr === id ? null : curr));
    },
    [pushUndoSnapshot]
  );

  // Duplicate selected annotation
  const duplicateSelectedAnnotation = useCallback(() => {
    if (!selectedAnnotation) return;
    pushUndoSnapshot();
    const cloned = translateAnnotation(
      selectedAnnotation.type === 'draw'
        ? {
            ...selectedAnnotation,
            id: makeUid('ann'),
            points: selectedAnnotation.points.map((p) => ({ ...p })),
          }
        : { ...selectedAnnotation, id: makeUid('ann') },
      16,
      16
    );
    setAnnotations((prev) => [...prev, cloned]);
    setSelectedAnnId(cloned.id);
  }, [selectedAnnotation, pushUndoSnapshot]);

  // Commit inline text draft and synchronously return the up-to-date annotation list
  const commitInlineText = useCallback((): PdfAnnotation[] => {
    const current = annotationsRef.current;
    if (!inlineText) return current;
    const trimmed = inlineText.text.trim();
    let nextAnns = current;

    if (inlineText.editingId) {
      if (!trimmed) {
        pushUndoSnapshot();
        nextAnns = current.filter((a) => a.id !== inlineText.editingId);
        annotationsRef.current = nextAnns;
        setAnnotations(nextAnns);
        setSelectedAnnId((curr) => (curr === inlineText.editingId ? null : curr));
      } else {
        pushUndoSnapshot();
        nextAnns = current.map((a) =>
          a.id === inlineText.editingId && a.type === 'text'
            ? {
                ...a,
                text: inlineText.text,
                fontSize: inlineText.fontSize,
                color: inlineText.color,
                bold: inlineText.bold,
              }
            : a
        );
        annotationsRef.current = nextAnns;
        setAnnotations(nextAnns);
        setSelectedAnnId(inlineText.editingId);
      }
    } else if (trimmed) {
      pushUndoSnapshot();
      const newText: TextAnnotation = {
        id: makeUid('txt'),
        pageIndex: activePageIndex,
        type: 'text',
        x: inlineText.x,
        y: inlineText.y,
        text: inlineText.text,
        fontSize: inlineText.fontSize,
        color: inlineText.color,
        bold: inlineText.bold,
      };
      nextAnns = [...current, newText];
      annotationsRef.current = nextAnns;
      setAnnotations(nextAnns);
      setSelectedAnnId(newText.id);
    }

    setInlineText(null);
    return nextAnns;
  }, [inlineText, activePageIndex, pushUndoSnapshot]);

  // Global keyboard shortcuts (Delete, Undo/Redo, Escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && !isInputFocused) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (e.key === 'Escape') {
        if (inlineText) {
          setInlineText(null);
        } else if (selectedAnnId) {
          setSelectedAnnId(null);
        } else if (activeTool !== 'select') {
          setActiveTool('select');
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && !isInputFocused && selectedAnnId) {
        e.preventDefault();
        deleteAnnotationById(selectedAnnId);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, inlineText, selectedAnnId, activeTool, deleteAnnotationById]);

  // Page organizer operations
  const handleRotatePage = (index: number, delta: 90 | -90) => {
    const target = pages[index];
    if (!target) return;
    pushUndoSnapshot();

    const oldW = target.width;
    const oldH = target.height;
    const nextRot = normalizeRotation(target.rotation + delta);
    const updatedPage: EditorPageMeta = {
      ...target,
      rotation: nextRot,
      width: oldH,
      height: oldW,
    };

    setPages((prev) => prev.map((p, i) => (i === index ? updatedPage : p)));
    setAnnotations((prev) =>
      prev.map((a) =>
        a.pageIndex === index ? rotateAnnotationForPage(a, oldW, oldH, delta) : a
      )
    );

    const buf = sourceBuffers[target.sourceDocIndex];
    if (buf) {
      renderPageThumbnail(buf, target.sourcePageIndex, nextRot)
        .then((thumbUrl) => {
          setPages((prev) =>
            prev.map((p) => (p.id === target.id ? { ...p, thumbnailUrl: thumbUrl } : p))
          );
        })
        .catch(() => {
          // Keep existing thumbnail if re-render fails
        });
    }
  };

  const handleMovePage = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= pages.length) return;
    pushUndoSnapshot();

    setPages((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIdx];
      next[targetIdx] = temp;
      return next;
    });

    setAnnotations((prev) =>
      prev.map((a) => {
        if (a.pageIndex === index) return { ...a, pageIndex: targetIdx };
        if (a.pageIndex === targetIdx) return { ...a, pageIndex: index };
        return a;
      })
    );

    if (activePageIndex === index) {
      setActivePageIndex(targetIdx);
    } else if (activePageIndex === targetIdx) {
      setActivePageIndex(index);
    }
  };

  const handleDuplicatePage = (index: number) => {
    const target = pages[index];
    if (!target) return;
    pushUndoSnapshot();

    const copyPage: EditorPageMeta = {
      ...target,
      id: makeUid('page'),
    };
    const insertAt = index + 1;

    setPages((prev) => [
      ...prev.slice(0, insertAt),
      copyPage,
      ...prev.slice(insertAt),
    ]);

    setAnnotations((prev) => {
      const shifted = prev.map((a) =>
        a.pageIndex > index ? { ...a, pageIndex: a.pageIndex + 1 } : a
      );
      const duplicatedAnns = prev
        .filter((a) => a.pageIndex === index)
        .map((a) =>
          a.type === 'draw'
            ? {
                ...a,
                id: makeUid('ann'),
                pageIndex: insertAt,
                points: a.points.map((pt) => ({ ...pt })),
              }
            : { ...a, id: makeUid('ann'), pageIndex: insertAt }
        );
      return [...shifted, ...duplicatedAnns];
    });

    setActivePageIndex(insertAt);
    setSelectedAnnId(null);
  };

  const handleDeletePage = (index: number) => {
    if (pages.length <= 1) return;
    pushUndoSnapshot();

    setPages((prev) => prev.filter((_, i) => i !== index));
    setAnnotations((prev) =>
      prev
        .filter((a) => a.pageIndex !== index)
        .map((a) => (a.pageIndex > index ? { ...a, pageIndex: a.pageIndex - 1 } : a))
    );
    setActivePageIndex((curr) => {
      if (curr > index) return curr - 1;
      if (curr >= pages.length - 1) return Math.max(0, pages.length - 2);
      return curr;
    });
    setSelectedAnnId(null);
    setInlineText(null);
  };

  // Insert blank A4 page right after current page
  const handleInsertBlankPage = () => {
    pushUndoSnapshot();
    const blank = createBlankPageMeta();
    const insertAt = pages.length > 0 ? activePageIndex + 1 : 0;
    setPages((prev) => {
      const next = [...prev];
      next.splice(insertAt, 0, blank);
      return next;
    });
    setAnnotations((prev) =>
      prev.map((a) => (a.pageIndex >= insertAt ? { ...a, pageIndex: a.pageIndex + 1 } : a))
    );
    setActivePageIndex(insertAt);
    showToast('info', `Đã chèn thêm 1 trang trắng A4 ở vị trí trang ${insertAt + 1}.`);
  };

  // Reverse order of all pages (keep annotations mapped to their pages)
  const handleReversePages = () => {
    if (pages.length < 2) return;
    pushUndoSnapshot();
    const total = pages.length;
    setPages((prev) => [...prev].reverse());
    setAnnotations((prev) =>
      prev.map((a) => ({ ...a, pageIndex: total - 1 - a.pageIndex }))
    );
    setActivePageIndex((curr) => total - 1 - curr);
    showToast('info', `Đã đảo ngược thứ tự toàn bộ ${total} trang PDF.`);
  };

  // Insert signature, stamp or image onto active page
  const placeImageOnActivePage = useCallback(
    async (dataUrl: string, kind: 'signature' | 'image' | 'stamp') => {
      if (!activePage) return;
      const dims = await getDataUrlDimensions(dataUrl);
      const maxW =
        kind === 'signature'
          ? Math.min(180, activePage.width * 0.35)
          : kind === 'stamp'
          ? Math.min(185, activePage.width * 0.36)
          : Math.min(240, activePage.width * 0.45);
      const maxH = kind === 'signature' ? 110 : kind === 'stamp' ? 130 : 220;
      const ratio = Math.min(maxW / Math.max(1, dims.width), maxH / Math.max(1, dims.height), 1);
      const w = Math.max(40, Math.round(dims.width * ratio));
      const h = Math.max(24, Math.round(dims.height * ratio));

      pushUndoSnapshot();
      const newImg: ImageAnnotation = {
        id: makeUid(kind === 'signature' ? 'sig' : kind === 'stamp' ? 'stamp' : 'img'),
        pageIndex: activePageIndex,
        type: kind,
        x: Math.max(16, Math.round((activePage.width - w) / 2)),
        y: Math.max(16, Math.round((activePage.height - h) / 2)),
        width: w,
        height: h,
        dataUrl,
      };
      setAnnotations((prev) => [...prev, newImg]);
      setSelectedAnnId(newImg.id);
      setActiveTool('select');
      showToast(
        'info',
        kind === 'signature'
          ? 'Đã chèn chữ ký — kéo để di chuyển hoặc kéo góc để thay đổi kích thước.'
          : kind === 'stamp'
          ? 'Đã đóng con dấu — kéo để đặt đúng vị trí hoặc kéo góc đổi kích thước.'
          : 'Đã chèn hình ảnh — kéo để di chuyển hoặc kéo góc để thay đổi kích thước.'
      );
    },
    [activePage, activePageIndex, pushUndoSnapshot, showToast]
  );

  const handleInsertImageFile = async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('error', 'Vui lòng chọn tệp ảnh PNG, JPG hoặc WebP.');
      return;
    }
    try {
      const { dataUrl } = await readImageFileWithSize(file);
      await placeImageOnActivePage(dataUrl, 'image');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể chèn ảnh.');
    }
  };

  // Export full edited PDF
  const handleExportPdf = async () => {
    if (pages.length === 0) return;
    const latestAnns = inlineText ? commitInlineText() : annotationsRef.current;

    setIsExporting(true);
    try {
      const blob = await exportEditedPdf(
        sourceBuffers,
        pages,
        latestAnns,
        watermark,
        pageNumbers,
        {
          trueRedaction,
          flattenForm,
          formValues: formFields.length > 0 ? formValues : undefined,
        }
      );
      const base = documentName.replace(/\.pdf$/i, '');
      downloadBlob(blob, `${base}-da-sua.pdf`);
      showToast(
        'success',
        `Đã xuất thành công "${base}-da-sua.pdf" (${pages.length} trang)!`,
        true
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? `Lỗi xuất PDF: ${err.message}` : 'Không thể xuất tệp PDF.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  // Extract / split current single page
  const handleExtractCurrentPage = async () => {
    if (!activePage) return;
    const latestAnns = inlineText ? commitInlineText() : annotationsRef.current;

    setIsExporting(true);
    try {
      const currentAnns = latestAnns.filter((a) => a.pageIndex === activePageIndex);
      const blob = await exportSinglePagePdf(sourceBuffers, activePage, currentAnns);
      const base = documentName.replace(/\.pdf$/i, '');
      downloadBlob(blob, `${base}-trang-${activePageIndex + 1}.pdf`);
      showToast(
        'success',
        `Đã tách và tải xuống trang ${activePageIndex + 1} thành tệp PDF riêng!`,
        true
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? `Lỗi tách trang PDF: ${err.message}` : 'Không thể tách trang PDF.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  // Contextual style mutation helpers (apply to tool defaults AND selected annotation)
  const activeColorForTool = activeTool === 'highlight' ? highlightColor : inkColor;
  const displayedColor =
    selectedAnnotation && 'color' in selectedAnnotation
      ? selectedAnnotation.color
      : activeColorForTool;

  const displayedFontSize =
    selectedAnnotation && selectedAnnotation.type === 'text'
      ? selectedAnnotation.fontSize
      : inlineText
      ? inlineText.fontSize
      : fontSize;

  const displayedBold =
    selectedAnnotation && selectedAnnotation.type === 'text'
      ? Boolean(selectedAnnotation.bold)
      : inlineText
      ? inlineText.bold
      : isBold;

  const displayedStrokeWidth =
    selectedAnnotation &&
    (selectedAnnotation.type === 'rect' ||
      selectedAnnotation.type === 'ellipse' ||
      selectedAnnotation.type === 'underline' ||
      selectedAnnotation.type === 'strikeout' ||
      selectedAnnotation.type === 'line' ||
      selectedAnnotation.type === 'arrow' ||
      selectedAnnotation.type === 'draw')
      ? selectedAnnotation.strokeWidth ?? 2
      : strokeWidth;

  const handleStyleColorChange = (nextColor: string) => {
    if (activeTool === 'highlight' || selectedAnnotation?.type === 'highlight') {
      setHighlightColor(nextColor);
    } else {
      setInkColor(nextColor);
    }
    if (inlineText) {
      setInlineText({ ...inlineText, color: nextColor });
    }
    if (selectedAnnotation && 'color' in selectedAnnotation && selectedAnnotation.type !== 'whiteout' && selectedAnnotation.type !== 'redact') {
      pushUndoSnapshot();
      setAnnotations((prev) =>
        prev.map((a) => (a.id === selectedAnnotation.id ? { ...a, color: nextColor } : a))
      );
    }
  };

  const handleStyleFontSizeChange = (nextSize: number) => {
    const safe = clamp(nextSize, 10, 48);
    setFontSize(safe);
    if (inlineText) {
      setInlineText({ ...inlineText, fontSize: safe });
    }
    if (selectedAnnotation && selectedAnnotation.type === 'text') {
      pushUndoSnapshot();
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === selectedAnnotation.id && a.type === 'text' ? { ...a, fontSize: safe } : a
        )
      );
    }
  };

  const handleStyleBoldToggle = () => {
    const nextBold = !displayedBold;
    setIsBold(nextBold);
    if (inlineText) {
      setInlineText({ ...inlineText, bold: nextBold });
    }
    if (selectedAnnotation && selectedAnnotation.type === 'text') {
      pushUndoSnapshot();
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === selectedAnnotation.id && a.type === 'text' ? { ...a, bold: nextBold } : a
        )
      );
    }
  };

  const handleStyleStrokeWidthChange = (nextW: number) => {
    const safe = clamp(nextW, 1, 8);
    setStrokeWidth(safe);
    if (
      selectedAnnotation &&
      (selectedAnnotation.type === 'rect' ||
        selectedAnnotation.type === 'ellipse' ||
        selectedAnnotation.type === 'underline' ||
        selectedAnnotation.type === 'strikeout' ||
        selectedAnnotation.type === 'line' ||
        selectedAnnotation.type === 'arrow' ||
        selectedAnnotation.type === 'draw')
    ) {
      pushUndoSnapshot();
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === selectedAnnotation.id &&
          (a.type === 'rect' ||
            a.type === 'ellipse' ||
            a.type === 'underline' ||
            a.type === 'strikeout' ||
            a.type === 'line' ||
            a.type === 'arrow' ||
            a.type === 'draw')
            ? { ...a, strokeWidth: safe }
            : a
        )
      );
    }
  };

  // Convert client pointer event into PDF point coords (top-left origin) on current page
  const getPdfCoordsFromPointer = (e: React.PointerEvent): { x: number; y: number } => {
    const el = overlayRef.current;
    if (!el || !activePage) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = clamp((e.clientX - rect.left) / zoom, 0, activePage.width);
    const y = clamp((e.clientY - rect.top) / zoom, 0, activePage.height);
    return { x, y };
  };

  // Begin drawing or deselecting on overlay background
  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !activePage) return;

    // If user clicks outside an active inline text editor, commit it first
    if (inlineText) {
      commitInlineText();
      return;
    }

    const pt = getPdfCoordsFromPointer(e);

    if (activeTool === 'select') {
      setSelectedAnnId(null);
      return;
    }

    if (activeTool === 'text') {
      e.preventDefault();
      setSelectedAnnId(null);
      setInlineText({
        editingId: null,
        x: clamp(pt.x, 4, Math.max(4, activePage.width - 120)),
        y: clamp(pt.y - fontSize * 0.5, 4, Math.max(4, activePage.height - fontSize * 1.5)),
        text: '',
        fontSize,
        color: inkColor,
        bold: isBold,
      });
      return;
    }

    if (activeTool === 'signature') {
      setIsSignatureModalOpen(true);
      return;
    }

    if (activeTool === 'stamp') {
      setIsStampModalOpen(true);
      return;
    }

    if (activeTool === 'note') {
      e.preventDefault();
      pushUndoSnapshot();
      const newNote: NoteAnnotation = {
        id: makeUid('note'),
        pageIndex: activePageIndex,
        type: 'note',
        x: clamp(pt.x, 8, Math.max(8, activePage.width - 175)),
        y: clamp(pt.y, 8, Math.max(8, activePage.height - 70)),
        author: 'Ghi chú',
        text: 'Nhập nội dung ghi chú...',
        color: '#d97706',
      };
      setAnnotations((prev) => [...prev, newNote]);
      setSelectedAnnId(newNote.id);
      setEditingNoteId(newNote.id);
      setActiveTool('select');
      return;
    }

    if (activeTool === 'image') {
      insertImageInputRef.current?.click();
      return;
    }

    // Drawing tools: whiteout, redact, highlight, underline, strikeout, rect, ellipse, line, arrow, draw
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedAnnId(null);

    if (
      activeTool === 'whiteout' ||
      activeTool === 'redact' ||
      activeTool === 'highlight' ||
      activeTool === 'underline' ||
      activeTool === 'strikeout' ||
      activeTool === 'rect' ||
      activeTool === 'ellipse'
    ) {
      const boxColor =
        activeTool === 'whiteout'
          ? '#ffffff'
          : activeTool === 'redact'
          ? '#000000'
          : activeTool === 'highlight'
          ? highlightColor
          : activeTool === 'strikeout'
          ? '#dc2626'
          : activeTool === 'underline'
          ? '#15803d'
          : inkColor;

      const box: BoxAnnotation = {
        id: makeUid(activeTool),
        pageIndex: activePageIndex,
        type: activeTool,
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
        color: boxColor,
        strokeWidth:
          activeTool === 'rect' ||
          activeTool === 'ellipse' ||
          activeTool === 'underline' ||
          activeTool === 'strikeout'
            ? strokeWidth
            : undefined,
        opacity: activeTool === 'highlight' ? 0.35 : 1,
      };
      setDraftAnn(box);
      dragSessionRef.current = {
        mode: 'draw-box',
        pointerId: e.pointerId,
        startPdfX: pt.x,
        startPdfY: pt.y,
      };
      return;
    }

    if (activeTool === 'line' || activeTool === 'arrow') {
      const line: LineAnnotation = {
        id: makeUid(activeTool),
        pageIndex: activePageIndex,
        type: activeTool,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        color: inkColor,
        strokeWidth,
      };
      setDraftAnn(line);
      dragSessionRef.current = {
        mode: 'draw-line',
        pointerId: e.pointerId,
        startPdfX: pt.x,
        startPdfY: pt.y,
      };
      return;
    }

    if (activeTool === 'draw') {
      const freehand: DrawAnnotation = {
        id: makeUid('draw'),
        pageIndex: activePageIndex,
        type: 'draw',
        points: [pt],
        color: inkColor,
        strokeWidth,
      };
      setDraftAnn(freehand);
      dragSessionRef.current = {
        mode: 'draw-freehand',
        pointerId: e.pointerId,
        startPdfX: pt.x,
        startPdfY: pt.y,
      };
    }
  };

  // Start dragging an existing annotation
  const startMoveAnnotation = (e: React.PointerEvent, ann: PdfAnnotation) => {
    if (activeTool !== 'select' || e.button !== 0 || !activePage) return;
    e.stopPropagation();
    e.preventDefault();
    if (inlineText) commitInlineText();

    setSelectedAnnId(ann.id);
    const pt = getPdfCoordsFromPointer(e);
    overlayRef.current?.setPointerCapture(e.pointerId);

    dragSessionRef.current = {
      mode: 'move',
      pointerId: e.pointerId,
      startPdfX: pt.x,
      startPdfY: pt.y,
      annId: ann.id,
      initialAnn:
        ann.type === 'draw'
          ? { ...ann, points: ann.points.map((p) => ({ ...p })) }
          : { ...ann },
      hasMoved: false,
    };
  };

  // Start resizing a box/image/signature or moving a line endpoint
  const startResizeAnnotation = (
    e: React.PointerEvent,
    ann: PdfAnnotation,
    handle: ResizeHandle
  ) => {
    if (e.button !== 0 || !activePage) return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedAnnId(ann.id);
    const pt = getPdfCoordsFromPointer(e);
    overlayRef.current?.setPointerCapture(e.pointerId);

    dragSessionRef.current = {
      mode: 'resize',
      pointerId: e.pointerId,
      startPdfX: pt.x,
      startPdfY: pt.y,
      annId: ann.id,
      handle,
      initialAnn: { ...ann },
      hasMoved: false,
    };
  };

  // Unified pointer move on overlay
  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId || !activePage) return;
    e.preventDefault();

    const pt = getPdfCoordsFromPointer(e);
    const dx = pt.x - session.startPdfX;
    const dy = pt.y - session.startPdfY;

    if (session.mode === 'draw-box') {
      const x = Math.min(session.startPdfX, pt.x);
      const y = Math.min(session.startPdfY, pt.y);
      const width = Math.abs(pt.x - session.startPdfX);
      const height = Math.abs(pt.y - session.startPdfY);
      setDraftAnn((prev) =>
        prev &&
        (prev.type === 'whiteout' ||
          prev.type === 'redact' ||
          prev.type === 'highlight' ||
          prev.type === 'underline' ||
          prev.type === 'strikeout' ||
          prev.type === 'rect' ||
          prev.type === 'ellipse')
          ? { ...prev, x, y, width, height }
          : prev
      );
      return;
    }

    if (session.mode === 'draw-line') {
      let x2 = pt.x;
      let y2 = pt.y;
      // Hold Shift to snap line to 45° increments
      if (e.shiftKey) {
        const angle = Math.atan2(dy, dx);
        const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        x2 = clamp(session.startPdfX + Math.cos(snapped) * len, 0, activePage.width);
        y2 = clamp(session.startPdfY + Math.sin(snapped) * len, 0, activePage.height);
      }
      setDraftAnn((prev) =>
        prev && (prev.type === 'line' || prev.type === 'arrow') ? { ...prev, x2, y2 } : prev
      );
      return;
    }

    if (session.mode === 'draw-freehand') {
      setDraftAnn((prev) => {
        if (!prev || prev.type !== 'draw') return prev;
        const last = prev.points[prev.points.length - 1];
        if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1.5) return prev;
        return { ...prev, points: [...prev.points, pt] };
      });
      return;
    }

    if (session.mode === 'move' && session.initialAnn && session.annId) {
      if (!session.hasMoved && Math.hypot(dx, dy) > 1.5) {
        pushUndoSnapshot();
        session.hasMoved = true;
      }
      if (!session.hasMoved) return;

      const moved = translateAnnotation(session.initialAnn, dx, dy);
      setAnnotations((prev) => prev.map((a) => (a.id === session.annId ? moved : a)));
      return;
    }

    if (session.mode === 'resize' && session.initialAnn && session.annId && session.handle) {
      if (!session.hasMoved && Math.hypot(dx, dy) > 1) {
        pushUndoSnapshot();
        session.hasMoved = true;
      }
      if (!session.hasMoved) return;

      const init = session.initialAnn;
      if (init.type === 'line' || init.type === 'arrow') {
        const updated: LineAnnotation =
          session.handle === 'start'
            ? { ...init, x1: pt.x, y1: pt.y }
            : { ...init, x2: pt.x, y2: pt.y };
        setAnnotations((prev) => prev.map((a) => (a.id === session.annId ? updated : a)));
        return;
      }

      if (
        init.type === 'whiteout' ||
        init.type === 'redact' ||
        init.type === 'highlight' ||
        init.type === 'underline' ||
        init.type === 'strikeout' ||
        init.type === 'rect' ||
        init.type === 'ellipse' ||
        init.type === 'image' ||
        init.type === 'signature' ||
        init.type === 'stamp'
      ) {
        const minSize = 12;
        const keepAspect =
          (init.type === 'image' || init.type === 'signature' || init.type === 'stamp') &&
          !e.shiftKey;
        const aspect = init.width / Math.max(1, init.height);

        let x = init.x;
        let y = init.y;
        let w = init.width;
        let h = init.height;

        if (session.handle === 'se') {
          w = Math.max(minSize, init.width + dx);
          h = keepAspect ? Math.max(minSize, w / aspect) : Math.max(minSize, init.height + dy);
        } else if (session.handle === 'sw') {
          w = Math.max(minSize, init.width - dx);
          h = keepAspect ? Math.max(minSize, w / aspect) : Math.max(minSize, init.height + dy);
          x = init.x + (init.width - w);
        } else if (session.handle === 'ne') {
          w = Math.max(minSize, init.width + dx);
          h = keepAspect ? Math.max(minSize, w / aspect) : Math.max(minSize, init.height - dy);
          y = init.y + (init.height - h);
        } else if (session.handle === 'nw') {
          w = Math.max(minSize, init.width - dx);
          h = keepAspect ? Math.max(minSize, w / aspect) : Math.max(minSize, init.height - dy);
          x = init.x + (init.width - w);
          y = init.y + (init.height - h);
        }

        const resized = {
          ...init,
          x: clamp(x, 0, Math.max(0, activePage.width - minSize)),
          y: clamp(y, 0, Math.max(0, activePage.height - minSize)),
          width: w,
          height: h,
        };
        setAnnotations((prev) => prev.map((a) => (a.id === session.annId ? resized : a)));
      }
    }
  };

  // Finish pointer session
  const handleOverlayPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    try {
      overlayRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
    dragSessionRef.current = null;

    if (
      session.mode === 'draw-box' ||
      session.mode === 'draw-line' ||
      session.mode === 'draw-freehand'
    ) {
      if (draftAnn) {
        let shouldCommit = false;
        if (
          draftAnn.type === 'whiteout' ||
          draftAnn.type === 'redact' ||
          draftAnn.type === 'highlight' ||
          draftAnn.type === 'underline' ||
          draftAnn.type === 'strikeout' ||
          draftAnn.type === 'rect' ||
          draftAnn.type === 'ellipse'
        ) {
          shouldCommit = draftAnn.width >= 4 && draftAnn.height >= 4;
        } else if (draftAnn.type === 'line' || draftAnn.type === 'arrow') {
          shouldCommit = Math.hypot(draftAnn.x2 - draftAnn.x1, draftAnn.y2 - draftAnn.y1) >= 4;
        } else if (draftAnn.type === 'draw') {
          shouldCommit = draftAnn.points.length >= 2;
        }

        if (shouldCommit) {
          pushUndoSnapshot();
          setAnnotations((prev) => [...prev, draftAnn]);
          setSelectedAnnId(draftAnn.id);
        }
      }
      setDraftAnn(null);
    }
  };

  // Double-click text annotation to re-edit inline
  const openTextForEditing = (ann: TextAnnotation) => {
    setInlineText({
      editingId: ann.id,
      x: ann.x,
      y: ann.y,
      text: ann.text,
      fontSize: ann.fontSize,
      color: ann.color,
      bold: Boolean(ann.bold),
    });
    setSelectedAnnId(null);
  };

  const toolItems: Array<{
    id: EditorTool;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    hint: string;
  }> = [
    { id: 'select', label: 'Chọn / Di chuyển', shortLabel: 'Chọn', icon: MousePointer2, hint: 'Chọn, di chuyển hoặc đổi kích thước đối tượng' },
    { id: 'text', label: 'Thêm chữ', shortLabel: 'Chữ', icon: Type, hint: 'Nhấp vào trang để gõ văn bản tiếng Việt có dấu' },
    { id: 'whiteout', label: 'Xóa trắng', shortLabel: 'Xóa trắng', icon: Eraser, hint: 'Kéo phủ nền trắng lên nội dung cũ' },
    { id: 'redact', label: 'Che đen bảo mật', shortLabel: 'Che đen', icon: EyeOff, hint: 'Bôi đen bảo mật (bật True Redact để hủy sạch lớp chữ gốc)' },
    { id: 'highlight', label: 'Tô sáng', shortLabel: 'Tô sáng', icon: Highlighter, hint: 'Kéo đánh dấu nổi bật đoạn văn bản quan trọng' },
    { id: 'underline', label: 'Gạch chân', shortLabel: 'Gạch chân', icon: Underline, hint: 'Kéo gạch chân đoạn văn bản' },
    { id: 'strikeout', label: 'Gạch ngang', shortLabel: 'Gạch bỏ', icon: Strikethrough, hint: 'Kéo gạch ngang bỏ đoạn văn bản' },
    { id: 'draw', label: 'Vẽ tay', shortLabel: 'Vẽ tay', icon: Pencil, hint: 'Vẽ nét tự do bằng chuột hoặc cảm ứng' },
    { id: 'rect', label: 'Khung', shortLabel: 'Khung', icon: Square, hint: 'Kéo vẽ khung viền hình chữ nhật' },
    { id: 'ellipse', label: 'Hình tròn', shortLabel: 'Oval', icon: Circle, hint: 'Kéo vẽ hình tròn / hình elip khoanh vùng' },
    { id: 'line', label: 'Đường thẳng', shortLabel: 'Đường', icon: Minus, hint: 'Kéo vẽ đường thẳng (giữ Shift để thẳng góc)' },
    { id: 'arrow', label: 'Mũi tên', shortLabel: 'Mũi tên', icon: ArrowUpRight, hint: 'Kéo vẽ mũi tên chỉ dẫn (chuẩn PhantomPDF)' },
    { id: 'note', label: 'Ghi chú dán', shortLabel: 'Ghi chú', icon: MessageSquarePlus, hint: 'Nhấp lên trang để gắn thẻ ghi chú nhận xét (Sticky Note)' },
    { id: 'stamp', label: 'Con dấu', shortLabel: 'Con dấu', icon: Stamp, hint: 'Đóng dấu ĐÃ DUYỆT, ĐÃ THANH TOÁN, BẢN SAO hoặc tạo dấu tùy chỉnh' },
    { id: 'signature', label: 'Ký tên', shortLabel: 'Ký tên', icon: PenTool, hint: 'Vẽ chữ ký tay hoặc tải ảnh chữ ký' },
    { id: 'image', label: 'Chèn ảnh', shortLabel: 'Ảnh', icon: ImagePlus, hint: 'Chèn hình ảnh PNG/JPG vào trang PDF' },
  ];

  const showColorControl =
    activeTool === 'text' ||
    activeTool === 'highlight' ||
    activeTool === 'underline' ||
    activeTool === 'strikeout' ||
    activeTool === 'draw' ||
    activeTool === 'rect' ||
    activeTool === 'ellipse' ||
    activeTool === 'line' ||
    activeTool === 'arrow' ||
    (selectedAnnotation !== null &&
      selectedAnnotation.type !== 'whiteout' &&
      selectedAnnotation.type !== 'redact' &&
      selectedAnnotation.type !== 'image' &&
      selectedAnnotation.type !== 'signature' &&
      selectedAnnotation.type !== 'stamp');

  const showFontControl =
    activeTool === 'text' ||
    inlineText !== null ||
    selectedAnnotation?.type === 'text';

  const showStrokeControl =
    activeTool === 'draw' ||
    activeTool === 'rect' ||
    activeTool === 'ellipse' ||
    activeTool === 'underline' ||
    activeTool === 'strikeout' ||
    activeTool === 'line' ||
    activeTool === 'arrow' ||
    selectedAnnotation?.type === 'draw' ||
    selectedAnnotation?.type === 'rect' ||
    selectedAnnotation?.type === 'ellipse' ||
    selectedAnnotation?.type === 'underline' ||
    selectedAnnotation?.type === 'strikeout' ||
    selectedAnnotation?.type === 'line' ||
    selectedAnnotation?.type === 'arrow';

  const activeSwatches =
    activeTool === 'highlight' || selectedAnnotation?.type === 'highlight'
      ? HIGHLIGHT_SWATCHES
      : COLOR_SWATCHES;

  const cursorClass =
    activeTool === 'select'
      ? 'cursor-default'
      : activeTool === 'text'
      ? 'cursor-text'
      : 'cursor-crosshair';

  const extrasActiveCount = (watermark.enabled ? 1 : 0) + (pageNumbers.enabled ? 1 : 0);

  // Hidden file inputs shared across empty state & editor state
  const hiddenInputs = (
    <>
      <input
        ref={openFileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) loadFilesIntoEditor(files, 'replace');
          e.target.value = '';
        }}
      />
      <input
        ref={mergeFileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) loadFilesIntoEditor(files, 'merge');
          e.target.value = '';
        }}
      />
      <input
        ref={insertImageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          handleInsertImageFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </>
  );

  // ==================== EMPTY STATE ====================
  if (pages.length === 0) {
    return (
      <div className="mx-auto max-w-5xl px-4 pt-8 pb-28 sm:px-6 lg:px-8">
        {hiddenInputs}

        {/* Header */}
        <div className="mb-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-700">
            <Lock className="h-3.5 w-3.5" />
            100% xử lý cục bộ trên trình duyệt — Tệp PDF không bao giờ tải lên máy chủ
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Trình Sửa PDF Trực Tuyến — Hỗ Trợ Tiếng Việt Có Dấu
          </h1>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600">
            Thêm văn bản tiếng Việt UTF-8, ký tên, chèn con dấu, xóa trắng / che đen bảo mật, tô sáng,
            gộp / tách / xoay trang, chèn Watermark &amp; đánh số trang ngay trong trình duyệt.
          </p>
        </div>

        {/* Drag & Drop Upload Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingEmptyDrop(true);
          }}
          onDragLeave={() => setIsDraggingEmptyDrop(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingEmptyDrop(false);
            const dropped = Array.from(e.dataTransfer.files);
            if (dropped.length > 0) loadFilesIntoEditor(dropped, 'replace');
          }}
          className={`relative rounded-3xl border-2 border-dashed p-8 text-center transition sm:p-12 ${
            isDraggingEmptyDrop
              ? 'border-blue-500 bg-blue-50/80 shadow-lg'
              : 'border-slate-300 bg-white shadow-sm hover:border-blue-400 hover:bg-blue-50/20'
          }`}
        >
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600">
            {isLoadingFiles ? (
              <Loader2 className="h-8 w-8 animate-spin" />
            ) : (
              <Upload className="h-8 w-8" />
            )}
          </div>

          <h2 className="text-lg font-bold text-slate-900">
            {isLoadingFiles ? 'Đang nạp trang PDF...' : 'Kéo thả tệp PDF vào đây để bắt đầu sửa'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Có thể chọn cùng lúc nhiều tệp PDF để tự động gộp và chỉnh sửa chung
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={isLoadingFiles}
              onClick={() => openFileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
            >
              <FileUp className="h-4 w-4" />
              Chọn tệp PDF từ máy tính
            </button>

            <button
              type="button"
              disabled={isLoadingFiles}
              onClick={handleCreateSamplePdf}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              Tạo PDF mẫu để thử sửa ngay
            </button>
          </div>

          {statusMessage && (
            <div
              className={`mx-auto mt-5 max-w-lg rounded-xl border px-4 py-2.5 text-xs font-medium ${
                statusMessage.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-blue-200 bg-blue-50 text-blue-700'
              }`}
            >
              {statusMessage.text}
            </div>
          )}
        </div>

        {/* Capability Grid */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Type,
              title: 'Gõ Tiếng Việt Chuẩn UTF-8',
              desc: 'Nhúng sẵn font Noto Sans — hiển thị đủ dấu tiếng Việt không bao giờ lỗi font khi xuất PDF.',
            },
            {
              icon: PenTool,
              title: 'Ký Tên & Chèn Con Dấu',
              desc: 'Vẽ chữ ký tay mượt mà hoặc tải ảnh con dấu PNG/JPG, hỗ trợ tách nền trắng tự động.',
            },
            {
              icon: EyeOff,
              title: 'Xóa Trắng & Che Đen',
              desc: 'Phủ trắng nội dung cũ hoặc che đen vĩnh viễn số CCCD, số tài khoản, thông tin mật.',
            },
            {
              icon: Scissors,
              title: 'Gộp, Tách & Xoay Trang',
              desc: 'Gộp nhiều file PDF, xoay 90°, sắp xếp lại thứ tự, nhân bản, tách trang, thêm Watermark & số trang.',
            },
          ].map((feat) => (
            <div
              key={feat.title}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
            >
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-blue-600">
                <feat.icon className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">{feat.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{feat.desc}</p>
            </div>
          ))}
        </div>

        {/* Legal Notice */}
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs leading-relaxed text-amber-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold text-amber-950">Lưu ý pháp lý khi chỉnh sửa tài liệu PDF</p>
            <p className="mt-0.5 text-amber-800">
              Vui lòng chỉ sử dụng công cụ để điền biểu mẫu, chú thích, ký xác nhận hoặc biên tập tài
              liệu thuộc quyền sử dụng hợp pháp của bạn. Nghiêm cấm hành vi giả mạo hóa đơn, chứng từ,
              văn bằng, giấy tờ cơ quan nhà nước hoặc chữ ký của người khác. Xem chi tiết tại{' '}
              <a
                href="#/terms"
                className="font-semibold text-amber-950 underline decoration-amber-500 underline-offset-2 hover:text-blue-700"
              >
                Điều khoản Sử dụng
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ==================== ACTIVE EDITOR WORKSPACE ====================
  const pageDisplayW = activePage ? activePage.width * zoom : 0;
  const pageDisplayH = activePage ? activePage.height * zoom : 0;

  // Annotations to render on canvas (committed + live draft)
  const visibleAnnotations = draftAnn
    ? [...pageAnnotations, draftAnn]
    : pageAnnotations;

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col bg-slate-100">
      {hiddenInputs}

      {/* ==================== STICKY TOP TOOLBAR ==================== */}
      <div className="sticky top-16 z-20 border-b border-slate-200 bg-white/95 shadow-xs backdrop-blur">
        {/* Row 1: File, Merge, Split, History, Zoom, Extras, Export */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 sm:px-4">
          {/* Left group: Sidebar toggle + File controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsSidebarOpen((v) => !v)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100"
              title={isSidebarOpen ? 'Ẩn danh sách trang' : 'Hiện danh sách trang'}
            >
              {isSidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>

            <div className="hidden items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 md:flex">
              <FileText className="h-3.5 w-3.5 text-blue-600" />
              <span className="max-w-[160px] truncate" title={documentName}>
                {documentName}
              </span>
              <span className="rounded bg-white px-1.5 py-0.5 text-[11px] text-slate-500">
                {pages.length} trang
              </span>
            </div>

            <button
              type="button"
              onClick={() => openFileInputRef.current?.click()}
              disabled={isLoadingFiles}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              title="Mở tệp PDF mới thay thế tài liệu hiện tại"
            >
              <FileUp className="h-3.5 w-3.5 text-slate-500" />
              <span>Mở mới</span>
            </button>

            <button
              type="button"
              onClick={() => mergeFileInputRef.current?.click()}
              disabled={isLoadingFiles}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
              title="Gộp thêm một hoặc nhiều tệp PDF vào cuối tài liệu hiện tại"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>Gộp PDF</span>
            </button>

            <button
              type="button"
              onClick={handleExtractCurrentPage}
              disabled={isExporting || !activePage}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              title={`Tách riêng trang ${activePageIndex + 1} thành một tệp PDF độc lập`}
            >
              <Scissors className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Tách trang {activePageIndex + 1}</span>
            </button>
          </div>

          {/* Right group: Undo/Redo, Zoom, Extras popover, Primary Export */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Undo / Redo */}
            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                className="rounded-md p-1.5 text-slate-700 transition hover:bg-slate-100 disabled:opacity-35"
                title="Hoàn tác (Ctrl+Z)"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                className="rounded-md p-1.5 text-slate-700 transition hover:bg-slate-100 disabled:opacity-35"
                title="Làm lại (Ctrl+Y)"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Zoom */}
            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => clamp(Math.round((z - 0.15) * 100) / 100, 0.5, 2.0))}
                disabled={zoom <= 0.5}
                className="rounded-md p-1.5 text-slate-700 transition hover:bg-slate-100 disabled:opacity-35"
                title="Thu nhỏ"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1.0)}
                className="min-w-[46px] px-1 text-center text-xs font-semibold text-slate-700 hover:text-blue-600"
                title="Đặt lại 100%"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => clamp(Math.round((z + 0.15) * 100) / 100, 0.5, 2.0))}
                disabled={zoom >= 2.0}
                className="rounded-md p-1.5 text-slate-700 transition hover:bg-slate-100 disabled:opacity-35"
                title="Phóng to"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Extras Popover (Watermark & Page Numbers) */}
            <div className="relative" ref={extrasPopoverRef}>
              <button
                type="button"
                onClick={() => setIsExtrasOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  isExtrasOpen || extrasActiveCount > 0
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Watermark &amp; Số trang</span>
                {extrasActiveCount > 0 && (
                  <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                    {extrasActiveCount}
                  </span>
                )}
              </button>

              {isExtrasOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-40">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">
                      Tùy chọn toàn tài liệu
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsExtrasOpen(false)}
                      className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Watermark Section */}
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <label className="flex cursor-pointer items-center justify-between">
                      <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                        <Droplets className="h-4 w-4 text-blue-600" />
                        Chèn Watermark (Chữ chìm chéo)
                      </span>
                      <input
                        type="checkbox"
                        checked={watermark.enabled}
                        onChange={(e) =>
                          setWatermark((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </label>

                    {watermark.enabled && (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={watermark.text}
                          onChange={(e) =>
                            setWatermark((prev) => ({ ...prev, text: e.target.value }))
                          }
                          placeholder="VD: BẢN SAO — TÀI LIỆU NỘI BỘ"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-0.5 block text-[11px] font-medium text-slate-500">
                              Cỡ chữ: {watermark.fontSize}px
                            </label>
                            <input
                              type="range"
                              min={20}
                              max={80}
                              value={watermark.fontSize}
                              onChange={(e) =>
                                setWatermark((prev) => ({
                                  ...prev,
                                  fontSize: Number(e.target.value),
                                }))
                              }
                              className="w-full accent-blue-600"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[11px] font-medium text-slate-500">
                              Độ đậm: {Math.round(watermark.opacity * 100)}%
                            </label>
                            <input
                              type="range"
                              min={8}
                              max={60}
                              value={Math.round(watermark.opacity * 100)}
                              onChange={(e) =>
                                setWatermark((prev) => ({
                                  ...prev,
                                  opacity: Number(e.target.value) / 100,
                                }))
                              }
                              className="w-full accent-blue-600"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-medium text-slate-500">
                            Góc xoay: {watermark.angle ?? 45}°
                          </label>
                          <input
                            type="range"
                            min={-75}
                            max={75}
                            step={5}
                            value={watermark.angle ?? 45}
                            onChange={(e) =>
                              setWatermark((prev) => ({ ...prev, angle: Number(e.target.value) }))
                            }
                            className="w-28 accent-blue-600"
                          />
                        </div>
                        <label className="flex items-center justify-between text-[11px] font-medium text-slate-700 cursor-pointer">
                          <span>Lặp lưới toàn trang (Tiled Grid)</span>
                          <input
                            type="checkbox"
                            checked={Boolean(watermark.tiled)}
                            onChange={(e) =>
                              setWatermark((prev) => ({ ...prev, tiled: e.target.checked }))
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                          />
                        </label>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-slate-500">Màu chữ chìm:</span>
                          <input
                            type="color"
                            value={watermark.color}
                            onChange={(e) =>
                              setWatermark((prev) => ({ ...prev, color: e.target.value }))
                            }
                            className="h-6 w-10 cursor-pointer rounded border border-slate-300 bg-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Page Numbers Section */}
                  <div className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <label className="flex cursor-pointer items-center justify-between">
                      <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                        <Hash className="h-4 w-4 text-blue-600" />
                        Đánh số trang tự động
                      </span>
                      <input
                        type="checkbox"
                        checked={pageNumbers.enabled}
                        onChange={(e) =>
                          setPageNumbers((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </label>

                    {pageNumbers.enabled && (
                      <div className="space-y-2 pt-1">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-500">
                            Vị trí hiển thị:
                          </label>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                { id: 'bottom-center', label: 'Giữa dưới' },
                                { id: 'bottom-right', label: 'Phải dưới' },
                                { id: 'top-right', label: 'Phải trên' },
                              ] as const
                            ).map((pos) => (
                              <button
                                key={pos.id}
                                type="button"
                                onClick={() =>
                                  setPageNumbers((prev) => ({ ...prev, position: pos.id }))
                                }
                                className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                                  pageNumbers.position === pos.id
                                    ? 'border-blue-500 bg-blue-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {pos.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="mb-0.5 block text-[11px] font-medium text-slate-500">
                            Định dạng (dùng {'{page}'} và {'{total}'}):
                          </label>
                          <input
                            type="text"
                            value={pageNumbers.format}
                            onChange={(e) =>
                              setPageNumbers((prev) => ({ ...prev, format: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* PhantomPDF Security & Flatten Section */}
                  <div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      Bảo mật khi xuất (PhantomPDF Pro)
                    </div>
                    <label className="flex items-start justify-between gap-2 text-[11px] text-slate-700 cursor-pointer">
                      <span>
                        <strong>Bôi đen vĩnh viễn (True Redact):</strong> hủy hoàn toàn lớp chữ ẩn dưới vùng che đen
                      </span>
                      <input
                        type="checkbox"
                        checked={trueRedaction}
                        onChange={(e) => setTrueRedaction(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                      />
                    </label>
                    <label className="flex items-start justify-between gap-2 text-[11px] text-slate-700 cursor-pointer">
                      <span>
                        <strong>Làm phẳng biểu mẫu (Flatten):</strong> khóa cố định ô nhập AcroForm
                      </span>
                      <input
                        type="checkbox"
                        checked={flattenForm}
                        onChange={(e) => setFlattenForm(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive AcroForm Filler Button (appears automatically when PDF has form fields!) */}
            {formFields.length > 0 && (
              <button
                type="button"
                onClick={() => setIsFormPanelOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  isFormPanelOpen
                    ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                    : 'border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50'
                }`}
                title="Điền trực tiếp các trường biểu mẫu PDF (AcroForm)"
              >
                <ClipboardList className="h-3.5 w-3.5" />
                <span>Biểu mẫu ({formFields.length})</span>
              </button>
            )}

            {/* Primary Export CTA */}
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExporting || pages.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60 sm:px-4"
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Xuất &amp; Tải PDF đã sửa</span>
            </button>
          </div>
        </div>

        {/* Row 2: Tools Palette & Contextual Style Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
          {/* Tools */}
          <div className="flex flex-wrap items-center gap-1">
            {toolItems.map((tool) => {
              const Icon = tool.icon;
              const isActive = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  title={tool.hint}
                  onClick={() => {
                    if (inlineText) commitInlineText();
                    if (tool.id === 'signature') {
                      setActiveTool('signature');
                      setIsSignatureModalOpen(true);
                      return;
                    }
                    if (tool.id === 'stamp') {
                      setActiveTool('stamp');
                      setIsStampModalOpen(true);
                      return;
                    }
                    if (tool.id === 'image') {
                      insertImageInputRef.current?.click();
                      return;
                    }
                    setActiveTool(tool.id);
                    if (tool.id !== 'select') {
                      setSelectedAnnId(null);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100/80 text-slate-700 hover:bg-slate-200/80'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">{tool.label}</span>
                  <span className="xl:hidden">{tool.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Contextual Style Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {showColorControl && (
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                {activeSwatches.map((sw) => {
                  const selected = displayedColor.toLowerCase() === sw.value.toLowerCase();
                  return (
                    <button
                      key={sw.value}
                      type="button"
                      title={sw.label}
                      onClick={() => handleStyleColorChange(sw.value)}
                      className={`h-5 w-5 rounded-full border transition ${
                        selected
                          ? 'scale-110 border-blue-600 ring-2 ring-blue-300'
                          : 'border-black/20 hover:scale-105'
                      }`}
                      style={{ backgroundColor: sw.value }}
                    />
                  );
                })}
                <label
                  className="ml-0.5 flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-slate-300 bg-white"
                  title="Chọn màu tùy chỉnh"
                >
                  <input
                    type="color"
                    value={displayedColor}
                    onChange={(e) => handleStyleColorChange(e.target.value)}
                    className="h-7 w-7 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            )}

            {showFontControl && (
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                <span className="text-[11px] font-medium text-slate-500">Cỡ chữ</span>
                <select
                  value={displayedFontSize}
                  onChange={(e) => handleStyleFontSizeChange(Number(e.target.value))}
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}pt
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleStyleBoldToggle}
                  title="Chữ đậm"
                  className={`rounded p-1 transition ${
                    displayedBold
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {showStrokeControl && (
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                <span className="text-[11px] font-medium text-slate-500">Nét</span>
                <select
                  value={displayedStrokeWidth}
                  onChange={(e) => handleStyleStrokeWidthChange(Number(e.target.value))}
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  {STROKE_WIDTHS.map((w) => (
                    <option key={w} value={w}>
                      {w}px
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Selected annotation quick actions */}
            {selectedAnnotation && (
              <div className="flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1">
                {selectedAnnotation.type === 'text' && (
                  <button
                    type="button"
                    onClick={() => openTextForEditing(selectedAnnotation)}
                    className="rounded px-2 py-0.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    Sửa chữ
                  </button>
                )}
                <button
                  type="button"
                  onClick={duplicateSelectedAnnotation}
                  title="Nhân bản đối tượng đang chọn"
                  className="rounded p-1 text-blue-700 hover:bg-blue-100"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteAnnotationById(selectedAnnotation.id)}
                  title="Xóa đối tượng (Delete)"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold text-red-600 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Status Toast Strip */}
        {statusMessage && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs font-medium ${
              statusMessage.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : statusMessage.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-blue-200 bg-blue-50 text-blue-800'
            }`}
          >
            <span>{statusMessage.text}</span>
            <div className="flex items-center gap-2">
              {statusMessage.showDonate && onOpenDonate && (
                <button
                  type="button"
                  onClick={onOpenDonate}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-bold text-white shadow-2xs transition hover:bg-amber-600"
                >
                  <Coffee className="h-3.5 w-3.5" />
                  Ủng hộ VietPDF ☕
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="rounded p-0.5 opacity-70 hover:opacity-100"
                aria-label="Đóng thông báo"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ==================== MAIN BODY: SIDEBAR + CANVAS ==================== */}
      <div className="flex flex-1 overflow-hidden">
        {/* LEFT PAGE ORGANIZER SIDEBAR */}
        {isSidebarOpen && (
          <aside className="flex w-52 shrink-0 flex-col border-r border-slate-200 bg-white sm:w-56">
            <div className="border-b border-slate-100 px-3 py-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  Trang ({pages.length})
                </span>
                <button
                  type="button"
                  onClick={() => mergeFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                  title="Gộp thêm tệp PDF"
                >
                  <Plus className="h-3 w-3" />
                  Gộp PDF
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleInsertBlankPage}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-700 cursor-pointer"
                  title="Chèn thêm 1 trang trắng A4"
                >
                  <FilePlus className="h-3 w-3" />
                  Trang trắng
                </button>
                <button
                  type="button"
                  onClick={handleReversePages}
                  disabled={pages.length < 2}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-40 cursor-pointer"
                  title="Đảo ngược thứ tự tất cả các trang"
                >
                  <ArrowDownUp className="h-3 w-3" />
                  Đảo ngược
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-3 pb-24">
              {pages.map((p, idx) => {
                const isSelected = idx === activePageIndex;
                const annCount = annotations.filter((a) => a.pageIndex === idx).length;

                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      if (inlineText) commitInlineText();
                      setActivePageIndex(idx);
                      setSelectedAnnId(null);
                    }}
                    className={`group cursor-pointer rounded-xl border p-2 transition ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-100'
                        : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    {/* Thumbnail */}
                    <div className="relative mb-2 flex items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5">
                      {p.thumbnailUrl ? (
                        <img
                          src={p.thumbnailUrl}
                          alt={`Trang ${idx + 1}`}
                          className="max-h-36 w-auto max-w-[140px] object-contain"
                          draggable={false}
                        />
                      ) : (
                        <div className="flex h-28 w-20 items-center justify-center text-xs text-slate-400">
                          Trang {idx + 1}
                        </div>
                      )}

                      {/* Page number badge */}
                      <span
                        className={`absolute top-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold shadow-2xs ${
                          isSelected
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-800/80 text-white'
                        }`}
                      >
                        {idx + 1}
                      </span>

                      {annCount > 0 && (
                        <span
                          className="absolute top-1.5 right-1.5 rounded-md bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-2xs"
                          title={`${annCount} đối tượng chỉnh sửa trên trang này`}
                        >
                          {annCount} sửa
                        </span>
                      )}
                    </div>

                    {/* Page Action Mini Toolbar */}
                    <div
                      className="flex items-center justify-between gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleRotatePage(idx, -90)}
                        className="rounded p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
                        title="Xoay trái 90°"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRotatePage(idx, 90)}
                        className="rounded p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
                        title="Xoay phải 90°"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMovePage(idx, -1)}
                        disabled={idx === 0}
                        className="rounded p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900 disabled:opacity-30"
                        title="Di chuyển lên"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMovePage(idx, 1)}
                        disabled={idx === pages.length - 1}
                        className="rounded p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900 disabled:opacity-30"
                        title="Di chuyển xuống"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicatePage(idx)}
                        className="rounded p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
                        title="Nhân bản trang"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePage(idx)}
                        disabled={pages.length <= 1}
                        className="rounded p-1 text-slate-500 transition hover:bg-red-100 hover:text-red-600 disabled:opacity-30"
                        title="Xóa trang"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* CENTER INTERACTIVE CANVAS WORKSPACE */}
        <section
          aria-label="Khung chỉnh sửa trang PDF"
          className="relative flex-1 overflow-auto bg-slate-200/70 p-4 pb-44 sm:p-8 sm:pb-48"
        >
          {/* Active Tool Tip Pill */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-300/80 bg-white/90 px-3 py-1 shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-blue-600" />
              <span className="font-semibold text-slate-800">
                Trang {activePageIndex + 1} / {pages.length}
              </span>
              <span className="text-slate-400">•</span>
              <span>
                {toolItems.find((t) => t.id === activeTool)?.hint}
              </span>
            </div>

            <div className="hidden items-center gap-1.5 text-[11px] text-slate-500 md:flex">
              <Lock className="h-3.5 w-3.5 text-emerald-600" />
              Xử lý 100% trên trình duyệt • Nhấn <kbd className="rounded border border-slate-300 bg-white px-1 font-mono">Del</kbd> để xóa đối tượng đã chọn
            </div>
          </div>

          {/* PDF Page Sheet + Overlay */}
          {activePage && (
            <div className="flex justify-center">
              <div
                className="relative select-none bg-white shadow-xl ring-1 ring-slate-300/80"
                style={{
                  width: `${pageDisplayW}px`,
                  height: `${pageDisplayH}px`,
                }}
              >
                {/* Underlying PDF Page Canvas */}
                <canvas
                  ref={canvasRef}
                  className="pointer-events-none block"
                />

                {isRenderingPage && (
                  <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-1.5 rounded-full bg-slate-900/75 px-2.5 py-1 text-[11px] font-medium text-white">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Đang hiển thị...
                  </div>
                )}

                {/* Watermark Live Preview (non-interactive, supports Angle + Tiled Grid!) */}
                {watermark.enabled && watermark.text.trim() && (
                  watermark.tiled ? (
                    <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-4 place-items-center overflow-hidden p-4">
                      {Array.from({ length: 12 }).map((_, i) => (
                        <span
                          key={i}
                          className="whitespace-nowrap font-normal select-none"
                          style={{
                            color: watermark.color,
                            opacity: watermark.opacity,
                            fontSize: `${Math.max(12, Math.min(34, watermark.fontSize * 0.62)) * zoom}px`,
                            transform: `rotate(${-(watermark.angle ?? 45)}deg)`,
                          }}
                        >
                          {watermark.text}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                      <span
                        className="whitespace-nowrap font-normal select-none"
                        style={{
                          color: watermark.color,
                          opacity: watermark.opacity,
                          fontSize: `${watermark.fontSize * zoom}px`,
                          transform: `rotate(${-(watermark.angle ?? 45)}deg)`,
                        }}
                      >
                        {watermark.text}
                      </span>
                    </div>
                  )
                )}

                {/* Page Number Live Preview (non-interactive) */}
                {pageNumbers.enabled && (
                  <div
                    className={`pointer-events-none absolute text-slate-600 ${
                      pageNumbers.position === 'bottom-center'
                        ? 'right-0 bottom-0 left-0 text-center'
                        : pageNumbers.position === 'bottom-right'
                        ? 'right-0 bottom-0 text-right'
                        : 'top-0 right-0 text-right'
                    }`}
                    style={{
                      fontSize: `${10 * zoom}px`,
                      padding:
                        pageNumbers.position === 'top-right'
                          ? `${16 * zoom}px ${28 * zoom}px`
                          : `${12 * zoom}px ${28 * zoom}px`,
                    }}
                  >
                    {(pageNumbers.format?.trim() || 'Trang {page} / {total}')
                      .replace(/\{page\}/g, String(activePageIndex + 1))
                      .replace(/\{total\}/g, String(pages.length))}
                  </div>
                )}

                {/* Interactive Annotation Layer */}
                <div
                  ref={overlayRef}
                  onPointerDown={handleOverlayPointerDown}
                  onPointerMove={handleOverlayPointerMove}
                  onPointerUp={handleOverlayPointerUp}
                  onPointerCancel={handleOverlayPointerUp}
                  className={`absolute inset-0 touch-none ${cursorClass}`}
                >
                  {/* SVG Layer for Boxes, Highlights, Lines, Freehand Drawings */}
                  <svg
                    className="absolute inset-0 h-full w-full overflow-visible"
                    viewBox={`0 0 ${activePage.width} ${activePage.height}`}
                  >
                    {visibleAnnotations.map((ann) => {
                      const isSel = ann.id === selectedAnnId;
                      const interactiveClass =
                        activeTool === 'select' ? 'cursor-move pointer-events-auto' : 'pointer-events-none';

                      if (
                        ann.type === 'whiteout' ||
                        ann.type === 'redact' ||
                        ann.type === 'highlight' ||
                        ann.type === 'rect'
                      ) {
                        return (
                          <g
                            key={ann.id}
                            className={interactiveClass}
                            onPointerDown={(e) => startMoveAnnotation(e, ann)}
                          >
                            <rect
                              x={ann.x}
                              y={ann.y}
                              width={Math.max(0.5, ann.width)}
                              height={Math.max(0.5, ann.height)}
                              fill={
                                ann.type === 'whiteout'
                                  ? '#ffffff'
                                  : ann.type === 'redact'
                                  ? '#000000'
                                  : ann.type === 'highlight'
                                  ? ann.color
                                  : 'transparent'
                              }
                              fillOpacity={ann.type === 'highlight' ? ann.opacity ?? 0.35 : 1}
                              stroke={
                                ann.type === 'rect'
                                  ? ann.color
                                  : ann.type === 'whiteout' && isSel
                                  ? '#3b82f6'
                                  : ann.type === 'whiteout'
                                  ? '#cbd5e1'
                                  : 'none'
                              }
                              strokeWidth={
                                ann.type === 'rect'
                                  ? ann.strokeWidth ?? 2
                                  : ann.type === 'whiteout'
                                  ? 0.75
                                  : 0
                              }
                              strokeDasharray={ann.type === 'whiteout' && !isSel ? '3 2' : undefined}
                            />
                            {/* Invisible wider hit-stroke for hollow rectangles */}
                            {ann.type === 'rect' && (
                              <rect
                                x={ann.x}
                                y={ann.y}
                                width={Math.max(1, ann.width)}
                                height={Math.max(1, ann.height)}
                                fill="transparent"
                                stroke="transparent"
                                strokeWidth={10}
                              />
                            )}
                          </g>
                        );
                      }

                      if (ann.type === 'ellipse') {
                        return (
                          <g
                            key={ann.id}
                            className={interactiveClass}
                            onPointerDown={(e) => startMoveAnnotation(e, ann)}
                          >
                            <ellipse
                              cx={ann.x + ann.width / 2}
                              cy={ann.y + ann.height / 2}
                              rx={Math.max(1, ann.width / 2)}
                              ry={Math.max(1, ann.height / 2)}
                              fill="transparent"
                              stroke={ann.color}
                              strokeWidth={ann.strokeWidth ?? 2}
                            />
                            <ellipse
                              cx={ann.x + ann.width / 2}
                              cy={ann.y + ann.height / 2}
                              rx={Math.max(1, ann.width / 2)}
                              ry={Math.max(1, ann.height / 2)}
                              fill="transparent"
                              stroke="transparent"
                              strokeWidth={10}
                            />
                          </g>
                        );
                      }

                      if (ann.type === 'underline' || ann.type === 'strikeout') {
                        const yPos =
                          ann.type === 'underline' ? ann.y + ann.height : ann.y + ann.height / 2;
                        return (
                          <g
                            key={ann.id}
                            className={interactiveClass}
                            onPointerDown={(e) => startMoveAnnotation(e, ann)}
                          >
                            <rect
                              x={ann.x}
                              y={ann.y}
                              width={Math.max(2, ann.width)}
                              height={Math.max(4, ann.height)}
                              fill="transparent"
                            />
                            <line
                              x1={ann.x}
                              y1={yPos}
                              x2={ann.x + ann.width}
                              y2={yPos}
                              stroke={ann.color}
                              strokeWidth={Math.max(1.5, ann.strokeWidth ?? 2)}
                              strokeLinecap="round"
                            />
                          </g>
                        );
                      }

                      if (ann.type === 'line' || ann.type === 'arrow') {
                        let arrowHeadPts = '';
                        if (ann.type === 'arrow') {
                          const dx = ann.x2 - ann.x1;
                          const dy = ann.y2 - ann.y1;
                          const len = Math.hypot(dx, dy);
                          if (len > 4) {
                            const headLen = Math.max(9, Math.min(22, (ann.strokeWidth || 2) * 4.5));
                            const angle = Math.atan2(dy, dx);
                            const spread = Math.PI / 6;
                            const lx = ann.x2 - headLen * Math.cos(angle - spread);
                            const ly = ann.y2 - headLen * Math.sin(angle - spread);
                            const rx = ann.x2 - headLen * Math.cos(angle + spread);
                            const ry = ann.y2 - headLen * Math.sin(angle + spread);
                            arrowHeadPts = `${lx},${ly} ${ann.x2},${ann.y2} ${rx},${ry}`;
                          }
                        }
                        return (
                          <g
                            key={ann.id}
                            className={interactiveClass}
                            onPointerDown={(e) => startMoveAnnotation(e, ann)}
                          >
                            <line
                              x1={ann.x1}
                              y1={ann.y1}
                              x2={ann.x2}
                              y2={ann.y2}
                              stroke="transparent"
                              strokeWidth={Math.max(12, ann.strokeWidth + 8)}
                            />
                            <line
                              x1={ann.x1}
                              y1={ann.y1}
                              x2={ann.x2}
                              y2={ann.y2}
                              stroke={ann.color}
                              strokeWidth={ann.strokeWidth}
                              strokeLinecap="round"
                            />
                            {arrowHeadPts && (
                              <polyline
                                points={arrowHeadPts}
                                fill="none"
                                stroke={ann.color}
                                strokeWidth={ann.strokeWidth}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            )}
                          </g>
                        );
                      }

                      if (ann.type === 'draw' && ann.points.length > 0) {
                        const ptsAttr = ann.points.map((p) => `${p.x},${p.y}`).join(' ');
                        return (
                          <g
                            key={ann.id}
                            className={interactiveClass}
                            onPointerDown={(e) => startMoveAnnotation(e, ann)}
                          >
                            <polyline
                              points={ptsAttr}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={Math.max(12, ann.strokeWidth + 8)}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <polyline
                              points={ptsAttr}
                              fill="none"
                              stroke={ann.color}
                              strokeWidth={ann.strokeWidth}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </g>
                        );
                      }

                      return null;
                    })}
                  </svg>

                  {/* HTML Layer for Images, Signatures & Text Annotations */}
                  {visibleAnnotations.map((ann) => {
                    const isSel = ann.id === selectedAnnId;
                    const isEditingThisText = inlineText?.editingId === ann.id;

                    if (ann.type === 'image' || ann.type === 'signature' || ann.type === 'stamp') {
                      return (
                        <div
                          key={ann.id}
                          onPointerDown={(e) => startMoveAnnotation(e, ann)}
                          style={{
                            left: `${ann.x * zoom}px`,
                            top: `${ann.y * zoom}px`,
                            width: `${ann.width * zoom}px`,
                            height: `${ann.height * zoom}px`,
                          }}
                          className={`absolute ${
                            activeTool === 'select'
                              ? 'cursor-move pointer-events-auto'
                              : 'pointer-events-none'
                          } ${isSel ? 'ring-2 ring-blue-500' : 'hover:ring-1 hover:ring-blue-400/60'}`}
                        >
                          <img
                            src={ann.dataUrl}
                            alt={
                              ann.type === 'signature'
                                ? 'Chữ ký'
                                : ann.type === 'stamp'
                                ? 'Con dấu'
                                : 'Hình ảnh'
                            }
                            className="h-full w-full object-fill select-none"
                            draggable={false}
                          />
                        </div>
                      );
                    }

                    if (ann.type === 'note') {
                      const isEditingNote = editingNoteId === ann.id;
                      return (
                        <div
                          key={ann.id}
                          onPointerDown={(e) => {
                            if (isEditingNote) {
                              e.stopPropagation();
                              return;
                            }
                            startMoveAnnotation(e, ann);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingNoteId(ann.id);
                          }}
                          style={{
                            left: `${ann.x * zoom}px`,
                            top: `${ann.y * zoom}px`,
                            width: `${Math.max(150, 175 * zoom)}px`,
                          }}
                          className={`absolute rounded-lg border-2 border-amber-400 bg-amber-50/95 shadow-md ${
                            activeTool === 'select' || isEditingNote
                              ? 'pointer-events-auto'
                              : 'pointer-events-none'
                          } ${isSel ? 'ring-2 ring-blue-500' : ''}`}
                        >
                          <div className="flex items-center justify-between bg-amber-200/80 px-2 py-0.5 text-[10px] font-bold text-amber-900 cursor-move rounded-t-md">
                            <span>📌 {ann.author}</span>
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => setEditingNoteId(isEditingNote ? null : ann.id)}
                              className="text-[10px] underline hover:text-amber-950 cursor-pointer"
                            >
                              {isEditingNote ? 'Xong' : 'Sửa'}
                            </button>
                          </div>
                          {isEditingNote ? (
                            <textarea
                              autoFocus
                              rows={3}
                              value={ann.text}
                              onPointerDown={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                const nextTxt = e.target.value;
                                setAnnotations((prev) =>
                                  prev.map((item) =>
                                    item.id === ann.id && item.type === 'note'
                                      ? { ...item, text: nextTxt }
                                      : item
                                  )
                                );
                              }}
                              className="w-full resize-none bg-transparent p-2 text-xs text-slate-800 focus:outline-none"
                            />
                          ) : (
                            <div className="p-2 text-xs text-slate-800 whitespace-pre-wrap break-words leading-snug">
                              {ann.text}
                            </div>
                          )}
                        </div>
                      );
                    }

                    if (ann.type === 'text' && !isEditingThisText) {
                      return (
                        <div
                          key={ann.id}
                          onPointerDown={(e) => startMoveAnnotation(e, ann)}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            openTextForEditing(ann);
                          }}
                          style={{
                            left: `${ann.x * zoom}px`,
                            top: `${ann.y * zoom}px`,
                            fontSize: `${ann.fontSize * zoom}px`,
                            lineHeight: 1.25,
                            color: ann.color,
                            fontWeight: ann.bold ? 700 : 400,
                          }}
                          className={`absolute whitespace-pre-wrap rounded px-0.5 ${
                            activeTool === 'select'
                              ? 'cursor-move pointer-events-auto hover:ring-1 hover:ring-blue-400/70'
                              : 'pointer-events-none'
                          } ${isSel ? 'bg-blue-500/5 ring-2 ring-blue-500' : ''}`}
                          title="Kéo để di chuyển • Nhấp đúp để sửa chữ"
                        >
                          {ann.text}
                        </div>
                      );
                    }

                    return null;
                  })}

                  {/* Selection Box, Resize Handles & Quick Delete Button */}
                  {selectedAnnotation &&
                    selectedAnnotation.pageIndex === activePageIndex &&
                    activeTool === 'select' && (() => {
                      const ann = selectedAnnotation;
                      const bounds = getAnnotationBounds(ann);
                      const isResizableBox =
                        ann.type === 'whiteout' ||
                        ann.type === 'redact' ||
                        ann.type === 'highlight' ||
                        ann.type === 'underline' ||
                        ann.type === 'strikeout' ||
                        ann.type === 'rect' ||
                        ann.type === 'ellipse' ||
                        ann.type === 'image' ||
                        ann.type === 'signature' ||
                        ann.type === 'stamp';

                      return (
                        <>
                          {/* Bounding selection frame for SVG items */}
                          {ann.type !== 'image' &&
                            ann.type !== 'signature' &&
                            ann.type !== 'stamp' &&
                            ann.type !== 'note' &&
                            ann.type !== 'text' && (
                            <div
                              style={{
                                left: `${bounds.x * zoom - 2}px`,
                                top: `${bounds.y * zoom - 2}px`,
                                width: `${bounds.width * zoom + 4}px`,
                                height: `${bounds.height * zoom + 4}px`,
                              }}
                              className="pointer-events-none absolute border-2 border-dashed border-blue-500"
                            />
                          )}

                          {/* 4 Corner Resize Handles for boxes / images / signatures */}
                          {isResizableBox &&
                            (
                              [
                                { id: 'nw' as const, left: ann.x * zoom, top: ann.y * zoom, cursor: 'nwse-resize' },
                                { id: 'ne' as const, left: (ann.x + ann.width) * zoom, top: ann.y * zoom, cursor: 'nesw-resize' },
                                { id: 'sw' as const, left: ann.x * zoom, top: (ann.y + ann.height) * zoom, cursor: 'nesw-resize' },
                                { id: 'se' as const, left: (ann.x + ann.width) * zoom, top: (ann.y + ann.height) * zoom, cursor: 'nwse-resize' },
                              ]
                            ).map((h) => (
                              <div
                                key={h.id}
                                onPointerDown={(e) => startResizeAnnotation(e, ann, h.id)}
                                style={{
                                  left: `${h.left - 5}px`,
                                  top: `${h.top - 5}px`,
                                  cursor: h.cursor,
                                }}
                                className="absolute z-20 h-2.5 w-2.5 rounded-full border-2 border-blue-600 bg-white shadow-sm"
                              />
                            ))}

                          {/* Endpoint Handles for lines & arrows */}
                          {(ann.type === 'line' || ann.type === 'arrow') && (
                            <>
                              <div
                                onPointerDown={(e) => startResizeAnnotation(e, ann, 'start')}
                                style={{
                                  left: `${ann.x1 * zoom - 5}px`,
                                  top: `${ann.y1 * zoom - 5}px`,
                                }}
                                className="absolute z-20 h-3 w-3 cursor-grab rounded-full border-2 border-blue-600 bg-white shadow-sm"
                              />
                              <div
                                onPointerDown={(e) => startResizeAnnotation(e, ann, 'end')}
                                style={{
                                  left: `${ann.x2 * zoom - 5}px`,
                                  top: `${ann.y2 * zoom - 5}px`,
                                }}
                                className="absolute z-20 h-3 w-3 cursor-grab rounded-full border-2 border-blue-600 bg-white shadow-sm"
                              />
                            </>
                          )}

                          {/* Floating Mini Action Pill above selected item */}
                          <div
                            style={{
                              left: `${clamp(bounds.x * zoom, 0, Math.max(0, pageDisplayW - 110))}px`,
                              top: `${Math.max(4, bounds.y * zoom - 34)}px`,
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                            className="absolute z-20 flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1 shadow-md"
                          >
                            {ann.type === 'text' && (
                              <button
                                type="button"
                                onClick={() => openTextForEditing(ann)}
                                className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-50"
                              >
                                Sửa
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={duplicateSelectedAnnotation}
                              className="rounded p-1 text-slate-600 hover:bg-slate-100"
                              title="Nhân bản"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteAnnotationById(ann.id)}
                              className="rounded p-1 text-red-600 hover:bg-red-50"
                              title="Xóa đối tượng"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </>
                      );
                    })()}

                  {/* Instant Inline Vietnamese Text Input Overlay */}
                  {inlineText && (
                    <div
                      style={{
                        left: `${inlineText.x * zoom}px`,
                        top: `${inlineText.y * zoom}px`,
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="absolute z-30 min-w-[190px] max-w-[360px]"
                    >
                      <textarea
                        ref={inlineTextareaRef}
                        rows={Math.max(1, inlineText.text.split('\n').length)}
                        value={inlineText.text}
                        placeholder="Nhập nội dung tiếng Việt..."
                        onChange={(e) =>
                          setInlineText({ ...inlineText, text: e.target.value })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setInlineText(null);
                          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault();
                            commitInlineText();
                          }
                        }}
                        style={{
                          fontSize: `${inlineText.fontSize * zoom}px`,
                          lineHeight: 1.25,
                          color: inlineText.color,
                          fontWeight: inlineText.bold ? 700 : 400,
                        }}
                        className="w-full resize rounded-lg border-2 border-blue-500 bg-white/95 px-2 py-1 shadow-lg focus:outline-none"
                      />
                      <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] shadow-md">
                        <span className="text-slate-400">Ctrl+Enter để lưu</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setInlineText(null)}
                            className="rounded px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={commitInlineText}
                            className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-0.5 font-semibold text-white hover:bg-blue-700"
                          >
                            <Check className="h-3 w-3" />
                            Xong
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Subtle Legal Reminder Strip at bottom of workspace (padded away from bottom-right QR widget) */}
          <div className="mx-auto mt-8 max-w-3xl rounded-xl border border-slate-300/70 bg-white/75 px-4 py-2.5 text-center text-[11px] text-slate-500">
            🔒 Mọi thao tác sửa PDF, chèn chữ ký và xuất tệp đều diễn ra cục bộ trên thiết bị của bạn.
            Không sử dụng công cụ để giả mạo giấy tờ hợp pháp (
            <a href="#/terms" className="font-semibold text-blue-700 hover:underline">
              Điều khoản Sử dụng
            </a>
            ).
          </div>
        </section>

        {/* RIGHT ACROFORM FILLER SIDEBAR (Auto-detected fillable PDF forms!) */}
        {isFormPanelOpen && formFields.length > 0 && (
          <aside className="flex w-72 shrink-0 flex-col border-l border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-indigo-600" />
                <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Điền Biểu Mẫu ({formFields.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsFormPanelOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4 pb-24">
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Giá trị điền ở đây sẽ được lưu thẳng vào các trường AcroForm của file PDF khi bạn bấm{' '}
                <strong>Xuất &amp; Tải PDF</strong>.
              </p>
              {formFields.map((field) => (
                <div key={field.name} className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 break-all">
                    {field.name}
                  </label>
                  {field.type === 'checkbox' ? (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(formValues[field.name])}
                        onChange={(e) =>
                          setFormValues((prev) => ({ ...prev, [field.name]: e.target.checked }))
                        }
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <span>Đánh dấu chọn</span>
                    </label>
                  ) : field.type === 'dropdown' || field.type === 'radio' ? (
                    <select
                      value={String(formValues[field.name] ?? '')}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">-- Chọn giá trị --</option>
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={String(formValues[field.name] ?? '')}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                  )}
                </div>
              ))}
              <label className="mt-4 flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-2.5 text-[11px] text-indigo-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={flattenForm}
                  onChange={(e) => setFlattenForm(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-indigo-300 text-indigo-600"
                />
                <span>Làm phẳng biểu mẫu (Flatten) để khóa không cho sửa sau khi xuất</span>
              </label>
            </div>
          </aside>
        )}
      </div>

      {/* Signature Modal */}
      <SignatureModal
        isOpen={isSignatureModalOpen}
        onClose={() => {
          setIsSignatureModalOpen(false);
          if (activeTool === 'signature') {
            setActiveTool('select');
          }
        }}
        onConfirm={(dataUrl) => {
          placeImageOnActivePage(dataUrl, 'signature');
        }}
      />

      {/* Dynamic Vietnamese Stamp Picker Modal */}
      <StampPickerModal
        isOpen={isStampModalOpen}
        onClose={() => {
          setIsStampModalOpen(false);
          if (activeTool === 'stamp') {
            setActiveTool('select');
          }
        }}
        onSelectStamp={(dataUrl) => {
          placeImageOnActivePage(dataUrl, 'stamp');
        }}
      />
    </div>
  );
}

export default PdfEditorPage;
