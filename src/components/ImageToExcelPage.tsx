import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Coffee,
  Columns3,
  Cpu,
  Crop,
  Download,
  Eye,
  FileSpreadsheet,
  Grid3X3,
  ImagePlus,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  RotateCw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  PreprocessOptions,
  ScanEngineMode,
  ScannedCell,
  ScannedImageItem,
} from '../types';
import { downloadBlob } from '../services/pdfSetup';
import {
  fileToDataUrl,
  generateSampleTableImageFile,
  loadImageElement,
  preprocessImageForOcr,
} from '../services/imagePreprocess';
import {
  GEMINI_KEY_STORAGE,
  auditTableMath,
  exportScannedImagesToExcel,
  scanImageToTable,
} from '../services/imageExcelEngine';

export interface ImageToExcelPageProps {
  onOpenDonate?: () => void;
  onOpenPrivacy?: () => void;
}

const DEFAULT_PREPROCESS: PreprocessOptions = {
  upscale: 2,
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

function uid(): string {
  return `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function ImageToExcelPage({ onOpenDonate, onOpenPrivacy }: ImageToExcelPageProps) {
  const [items, setItems] = useState<ScannedImageItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [engine, setEngine] = useState<ScanEngineMode>('local-pro');
  const [geminiKey, setGeminiKey] = useState<string>(() => {
    try {
      return window.localStorage.getItem(GEMINI_KEY_STORAGE) ?? '';
    } catch {
      return '';
    }
  });
  const [showKeyInput, setShowKeyInput] = useState(false);

  const [preprocessOpts, setPreprocessOpts] = useState<PreprocessOptions>(DEFAULT_PREPROCESS);
  const [viewMode, setViewMode] = useState<'original' | 'processed'>('original');
  const [previewProcessedUrl, setPreviewProcessedUrl] = useState<string | null>(null);
  const [previewGridInfo, setPreviewGridInfo] = useState<{ rows: number; cols: number } | null>(null);
  const [imageZoom, setImageZoom] = useState(100);

  // Interactive crop state on original image
  const [isCropMode, setIsCropMode] = useState(false);
  const [cropDraft, setCropDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const cropStartRef = useRef<{ x: number; y: number } | null>(null);
  const imgContainerRef = useRef<HTMLDivElement | null>(null);

  // Scanning progress
  const [isScanning, setIsScanning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [pasteNotice, setPasteNotice] = useState(false);

  // Export options
  const [exportMode, setExportMode] = useState<'per-image' | 'merged'>('per-image');
  const [addSumFormulas, setAddSumFormulas] = useState(true);
  const [downloadedBanner, setDownloadedBanner] = useState(false);

  // Highlight active cell for quick-audit navigation
  const [focusedCell, setFocusedCell] = useState<{ r: number; c: number } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const activeItem = useMemo(
    () => items.find((it) => it.id === activeId) ?? items[0] ?? null,
    [items, activeId]
  );

  // Persist Gemini key locally only
  const handleSaveGeminiKey = (val: string) => {
    setGeminiKey(val);
    try {
      if (val.trim()) {
        window.localStorage.setItem(GEMINI_KEY_STORAGE, val.trim());
      } else {
        window.localStorage.removeItem(GEMINI_KEY_STORAGE);
      }
    } catch {
      // Ignore storage error
    }
  };

  // Add image files helper
  const addImageFiles = useCallback(async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (arr.length === 0) {
      setErrorBanner('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP, BMP).');
      return;
    }
    setErrorBanner(null);
    const created: ScannedImageItem[] = [];
    for (const file of arr) {
      try {
        const dataUrl = await fileToDataUrl(file);
        const img = await loadImageElement(dataUrl);
        const baseName = file.name.replace(/\.[^.]+$/, '') || `Anh_${items.length + created.length + 1}`;
        created.push({
          id: uid(),
          fileName: file.name,
          sheetName: baseName.slice(0, 28),
          originalDataUrl: dataUrl,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          rows: [],
          status: 'idle',
        });
      } catch (e) {
        setErrorBanner(e instanceof Error ? e.message : 'Không thể tải ảnh.');
      }
    }
    if (created.length > 0) {
      setItems((prev) => [...prev, ...created]);
      setActiveId(created[0].id);
      setPreprocessOpts((prev) => ({ ...prev, crop: null }));
      setCropDraft(null);
      setPreviewProcessedUrl(null);
      setViewMode('original');
    }
  }, [items.length]);

  // Global Ctrl+V clipboard image paste support!
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < clipItems.length; i++) {
        if (clipItems[i].type.startsWith('image/')) {
          const file = clipItems[i].getAsFile();
          if (file) {
            const named = new File(
              [file],
              `Anh_Dan_Clipboard_${new Date().toTimeString().slice(0, 8).replace(/:/g, '-')}.png`,
              { type: file.type || 'image/png' }
            );
            pastedFiles.push(named);
          }
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        void addImageFiles(pastedFiles);
        setPasteNotice(true);
        window.setTimeout(() => setPasteNotice(false), 2600);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addImageFiles]);

  // Live preview of processed image when user switches to 'processed' view or tweaks filters
  useEffect(() => {
    if (!activeItem || viewMode !== 'processed') return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await preprocessImageForOcr(activeItem.originalDataUrl, preprocessOpts);
        if (!cancelled) {
          setPreviewProcessedUrl(res.previewDataUrl);
          setPreviewGridInfo(
            res.grid
              ? { rows: res.grid.rowBounds.length, cols: res.grid.colBounds.length }
              : null
          );
        }
      } catch {
        // Ignore preview error
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeItem, viewMode, preprocessOpts]);

  const handleLoadSampleImage = async () => {
    setErrorBanner(null);
    try {
      const sampleFile = await generateSampleTableImageFile();
      await addImageFiles([sampleFile]);
    } catch (e) {
      setErrorBanner(e instanceof Error ? e.message : 'Không thể tạo ảnh mẫu.');
    }
  };

  const handleScanOne = async (targetItem: ScannedImageItem) => {
    if (isScanning) return;
    if (engine === 'gemini-vision' && !geminiKey.trim()) {
      setShowKeyInput(true);
      setErrorBanner('Vui lòng nhập Google Gemini API Key (miễn phí) hoặc chuyển sang chế độ Cục bộ Pro.');
      return;
    }

    setErrorBanner(null);
    setIsScanning(true);
    setProgressPct(4);
    setProgressMsg(`Đang xử lý ảnh ${targetItem.fileName}...`);
    setItems((prev) =>
      prev.map((it) =>
        it.id === targetItem.id ? { ...it, status: 'processing', errorMessage: undefined } : it
      )
    );

    try {
      const result = await scanImageToTable(
        targetItem.originalDataUrl,
        engine,
        preprocessOpts,
        geminiKey,
        (pct, msg) => {
          setProgressPct(pct);
          setProgressMsg(msg);
        }
      );

      setItems((prev) =>
        prev.map((it) =>
          it.id === targetItem.id
            ? {
                ...it,
                status: 'done',
                rows: result.rows,
                processedDataUrl: result.processedDataUrl,
                gridDetected: result.gridDetected,
                deskewAngle: result.deskewAngle,
                engineUsed: engine,
                avgConfidence: result.avgConfidence,
                handwrittenCount: result.handwrittenCount,
                audit: result.audit,
              }
            : it
        )
      );
      setPreviewProcessedUrl(result.processedDataUrl);
      setPreviewGridInfo(result.gridDetected);
      setFocusedCell(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi quét ảnh.';
      setErrorBanner(msg);
      setItems((prev) =>
        prev.map((it) =>
          it.id === targetItem.id ? { ...it, status: 'error', errorMessage: msg } : it
        )
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleScanAll = async () => {
    if (isScanning || items.length === 0) return;
    for (let i = 0; i < items.length; i++) {
      setActiveId(items[i].id);
      await handleScanOne(items[i]);
    }
  };

  // Interactive cell editing + live math re-auditing!
  const handleCellChange = (rIdx: number, cIdx: number, newVal: string) => {
    if (!activeItem) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== activeItem.id) return it;
        const nextRows: ScannedCell[][] = it.rows.map((row, ri) =>
          ri === rIdx
            ? row.map((cell, ci) =>
                ci === cIdx
                  ? { ...cell, value: newVal, confidence: 100, edited: true }
                  : cell
              )
            : row.map((cell) => ({ ...cell }))
        );
        const nextAudit = auditTableMath(nextRows);
        const nonEmpty = nextRows.flat().filter((c) => c.value.trim() !== '');
        const nextAvg =
          nonEmpty.length > 0
            ? Math.round(nonEmpty.reduce((s, c) => s + c.confidence, 0) / nonEmpty.length)
            : 100;
        return { ...it, rows: nextRows, audit: nextAudit, avgConfidence: nextAvg };
      })
    );
  };

  const handleAddRow = () => {
    if (!activeItem) return;
    const cols = Math.max(1, activeItem.rows[0]?.length ?? 5);
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== activeItem.id) return it;
        const nextRows = [
          ...it.rows,
          Array.from({ length: cols }, () => ({ value: '', confidence: 100, edited: true })),
        ];
        return { ...it, rows: nextRows, audit: auditTableMath(nextRows) };
      })
    );
  };

  const handleDeleteRow = (rIdx: number) => {
    if (!activeItem) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== activeItem.id) return it;
        const nextRows = it.rows.filter((_, idx) => idx !== rIdx);
        return { ...it, rows: nextRows, audit: auditTableMath(nextRows) };
      })
    );
  };

  const handleAddCol = () => {
    if (!activeItem) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== activeItem.id) return it;
        const nextRows = it.rows.map((r) => [
          ...r,
          { value: '', confidence: 100, edited: true },
        ]);
        return { ...it, rows: nextRows, audit: auditTableMath(nextRows) };
      })
    );
  };

  const handleUpdateSheetName = (name: string) => {
    if (!activeItem) return;
    setItems((prev) =>
      prev.map((it) => (it.id === activeItem.id ? { ...it, sheetName: name } : it))
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== id);
      if (activeId === id) {
        setActiveId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  // Cells needing review (math mismatch, handwritten, or confidence < 82%)
  const reviewQueue = useMemo(() => {
    if (!activeItem) return [];
    const list: Array<{ r: number; c: number; reason: 'math' | 'handwritten' | 'low-conf' }> = [];
    activeItem.rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (cell.mathFlag === 'mismatch') {
          list.push({ r, c, reason: 'math' });
        } else if (cell.isHandwritten && !cell.edited) {
          list.push({ r, c, reason: 'handwritten' });
        } else if (cell.value.trim() !== '' && cell.confidence < 82 && !cell.edited) {
          list.push({ r, c, reason: 'low-conf' });
        }
      });
    });
    return list;
  }, [activeItem]);

  const activeCellObj = useMemo(() => {
    if (!activeItem || !focusedCell) return null;
    return activeItem.rows[focusedCell.r]?.[focusedCell.c] ?? null;
  }, [activeItem, focusedCell]);

  const handleJumpNextReview = () => {
    if (reviewQueue.length === 0) return;
    if (!focusedCell) {
      setFocusedCell({ r: reviewQueue[0].r, c: reviewQueue[0].c });
      return;
    }
    const idx = reviewQueue.findIndex(
      (x) => x.r === focusedCell.r && x.c === focusedCell.c
    );
    const next = reviewQueue[(idx + 1) % reviewQueue.length];
    setFocusedCell({ r: next.r, c: next.c });
  };

  // Crop mouse handlers on image
  const getNormalizedPoint = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = imgContainerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handleCropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isCropMode || viewMode !== 'original') return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    cropStartRef.current = pt;
    setCropDraft({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handleCropMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isCropMode || !cropStartRef.current) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    const s = cropStartRef.current;
    setCropDraft({
      x: Math.min(s.x, pt.x),
      y: Math.min(s.y, pt.y),
      w: Math.abs(pt.x - s.x),
      h: Math.abs(pt.y - s.y),
    });
  };

  const handleCropMouseUp = () => {
    if (!isCropMode || !cropStartRef.current) return;
    cropStartRef.current = null;
    if (cropDraft && cropDraft.w > 0.04 && cropDraft.h > 0.04) {
      setPreprocessOpts((prev) => ({ ...prev, crop: cropDraft }));
    }
    setIsCropMode(false);
  };

  const handleExportExcel = () => {
    try {
      const blob = exportScannedImagesToExcel(items, exportMode, addSumFormulas);
      const base =
        items.length === 1
          ? items[0].fileName.replace(/\.[^.]+$/, '')
          : `VietPDF_Scan_Anh_Excel_${items.length}_Trang`;
      downloadBlob(blob, `${base}.xlsx`);
      setDownloadedBanner(true);
    } catch (e) {
      setErrorBanner(e instanceof Error ? e.message : 'Lỗi xuất file Excel.');
    }
  };

  const readyItemsCount = items.filter((it) => it.rows.length > 0).length;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 pb-36">
      {/* Header Banner */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <ScanLine className="h-3.5 w-3.5" />
            <span>Công nghệ Lọc dấu đỏ + Dò lưới từng ô + Đối soát phép tính 101%</span>
          </div>
          <h1 className="mt-2.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Scan Hình Ảnh thành File Excel (.xlsx)
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Tải ảnh chụp bảng biểu, hóa đơn, phiếu cân hoặc nhấn{' '}
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-800 shadow-2xs">
              Ctrl+V
            </kbd>{' '}
            dán trực tiếp từ Zalo / ảnh chụp màn hình. Tự khử dấu đỏ, nhận diện từng ô và kiểm tra chéo{' '}
            <strong className="text-slate-800">SL × Đơn giá = Thành tiền</strong>.
          </p>
        </div>

        {/* Engine Mode Switcher */}
        <div className="flex flex-col items-stretch sm:items-end gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setEngine('local-pro')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                engine === 'local-pro'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>Cục bộ Pro (Miễn phí • 0 Upload)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEngine('gemini-vision');
                if (!geminiKey.trim()) setShowKeyInput(true);
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                engine === 'gemini-vision'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Vision 99.9%+ (Gemini BYOK)</span>
            </button>
          </div>
          {engine === 'gemini-vision' && (
            <button
              type="button"
              onClick={() => setShowKeyInput((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>
                {geminiKey.trim()
                  ? 'Đã lưu Gemini API Key (cục bộ) — Nhấn để đổi'
                  : 'Cấu hình Gemini API Key (miễn phí từ Google AI Studio)'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Gemini BYOK Key Panel */}
      {engine === 'gemini-vision' && showKeyInput && (
        <div className="mb-5 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-indigo-950">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <span>Chế độ AI Vision Siêu Chuẩn (Gemini 2.5 Flash — Bring Your Own Key)</span>
              </div>
              <p className="text-xs text-indigo-900/80">
                Đọc chuẩn xác cả bảng phức tạp, chữ viết tay, dấu đỏ đè chữ và ảnh chụp điện thoại nghiêng. API Key chỉ lưu trong{' '}
                <code>localStorage</code> trình duyệt của bạn, gọi thẳng tới Google API (không qua máy chủ trung gian).{' '}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline hover:text-indigo-700"
                >
                  Lấy Key miễn phí tại Google AI Studio ↗
                </a>
                {onOpenPrivacy && (
                  <>
                    {' • '}
                    <button
                      type="button"
                      onClick={onOpenPrivacy}
                      className="font-semibold underline hover:text-indigo-700 cursor-pointer"
                    >
                      Xem Chính sách Bảo mật
                    </button>
                  </>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 sm:w-96 shrink-0">
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => handleSaveGeminiKey(e.target.value)}
                placeholder="Dán AIza... API Key của bạn"
                className="w-full rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="button"
                onClick={() => setShowKeyInput(false)}
                className="shrink-0 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                Lưu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Paste notification */}
      {pasteNotice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <ClipboardPaste className="h-4 w-4 text-emerald-600" />
          <span>Đã dán ảnh từ Clipboard thành công! Nhấn &ldquo;Quét &amp; Trích xuất Excel&rdquo; để đọc bảng.</span>
        </div>
      )}

      {/* Error banner */}
      {errorBanner && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div className="flex-1">{errorBanner}</div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-500 hover:text-rose-700 font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void addImageFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void addImageFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Empty Upload Zone */}
      {items.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            if (e.dataTransfer.files.length > 0) {
              void addImageFiles(e.dataTransfer.files);
            }
          }}
          className={`rounded-3xl border-2 border-dashed p-10 sm:p-14 text-center transition-all ${
            isDraggingFile
              ? 'border-blue-500 bg-blue-50/70 scale-[1.01]'
              : 'border-slate-300 bg-white hover:border-blue-400'
          }`}
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-600/25">
            <ImagePlus className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-lg sm:text-xl font-bold text-slate-900">
            Kéo thả hình ảnh bảng biểu vào đây, hoặc nhấn Ctrl+V để dán ảnh
          </h2>
          <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-500">
            Hỗ trợ PNG, JPG, WebP (chọn nhiều ảnh cùng lúc để xuất nhiều sheet Excel). Phù hợp bảng đối chiếu, hóa đơn, phiếu cân xe, bảng lương, chứng từ kế toán.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-md shadow-blue-600/20 hover:brightness-110 transition-all cursor-pointer"
            >
              <ImagePlus className="h-4 w-4" />
              Chọn ảnh từ máy tính
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-all cursor-pointer"
            >
              <Camera className="h-4 w-4 text-slate-600" />
              Chụp ảnh bảng
            </button>
            <button
              type="button"
              onClick={() => void handleLoadSampleImage()}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 transition-all cursor-pointer"
            >
              <Wand2 className="h-4 w-4 text-emerald-600" />
              Dùng ảnh bảng mẫu (có dấu đỏ) để thử ngay
            </button>
          </div>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-3xl mx-auto text-left">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              <div className="text-xs font-bold text-slate-800">1. Lọc xóa dấu đỏ &amp; khử bóng</div>
              <p className="mt-1 text-xs text-slate-500">
                Tự tách kênh màu đỏ để làm mờ dấu giáp lai/con dấu công ty đè lên số liệu mà vẫn giữ nét chữ đen rõ nét.
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              <div className="text-xs font-bold text-slate-800">2. Dò lưới bảng &amp; OCR 2 vòng</div>
              <p className="mt-1 text-xs text-slate-500">
                Phát hiện đường kẻ bảng, cắt rời từng ô để đọc độc lập không lẫn cột, và tự phóng to đọc lại các ô nghi ngờ.
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              <div className="text-xs font-bold text-slate-800">3. Đối soát phép tính 101%</div>
              <p className="mt-1 text-xs text-slate-500">
                Tự động kiểm tra chéo SL × Đơn giá = Thành tiền &amp; tổng từng cột, báo đỏ ngay dòng lệch để sửa tức thì.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Multi-Image Filmstrip + Actions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {items.map((it, idx) => {
                  const isAct = activeItem?.id === it.id;
                  return (
                    <div
                      key={it.id}
                      onClick={() => {
                        setActiveId(it.id);
                        setFocusedCell(null);
                      }}
                      className={`group flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                        isAct
                          ? 'border-blue-500 bg-blue-50 text-blue-800 ring-2 ring-blue-500/15'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <img
                        src={it.originalDataUrl}
                        alt={it.fileName}
                        className="h-8 w-8 rounded object-cover border border-slate-200 bg-white"
                      />
                      <div className="max-w-[140px]">
                        <div className="truncate">
                          {idx + 1}. {it.fileName}
                        </div>
                        <div className="text-[10px] font-medium text-slate-500">
                          {it.status === 'done'
                            ? `✓ ${it.rows.length} dòng (${it.avgConfidence ?? 0}%)`
                            : it.status === 'processing'
                              ? 'Đang quét...'
                              : it.status === 'error'
                                ? 'Lỗi quét'
                                : 'Chưa quét'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveItem(it.id);
                        }}
                        title="Xóa ảnh này"
                        className="ml-1 rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-600 hover:border-blue-400 hover:text-blue-700 shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm ảnh
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeItem && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => void handleScanOne(activeItem)}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-blue-600/20 hover:brightness-110 disabled:opacity-60 transition-all cursor-pointer"
                  >
                    {isScanning ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ScanLine className="h-4 w-4" />
                    )}
                    {activeItem.status === 'done' ? 'Quét lại ảnh này' : 'Quét & Trích xuất Excel'}
                  </button>
                )}
                {items.length > 1 && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => void handleScanAll()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Quét tất cả ({items.length})
                  </button>
                )}
              </div>
            </div>

            {/* Preprocessing Controls Bar */}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs">
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preprocessOpts.removeRedStamp}
                  onChange={(e) =>
                    setPreprocessOpts((p) => ({ ...p, removeRedStamp: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Lọc xóa dấu đỏ</span>
              </label>

              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preprocessOpts.adaptiveThreshold}
                  onChange={(e) =>
                    setPreprocessOpts((p) => ({ ...p, adaptiveThreshold: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Khử bóng &amp; làm nét</span>
              </label>

              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preprocessOpts.detectTableGrid}
                  onChange={(e) =>
                    setPreprocessOpts((p) => ({ ...p, detectTableGrid: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Dò lưới cắt từng ô</span>
              </label>

              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preprocessOpts.twoPassLowConf}
                  onChange={(e) =>
                    setPreprocessOpts((p) => ({ ...p, twoPassLowConf: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>OCR 2 vòng</span>
              </label>

              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preprocessOpts.autoDeskew}
                  onChange={(e) =>
                    setPreprocessOpts((p) => ({ ...p, autoDeskew: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Tự cân thẳng nghiêng</span>
              </label>

              <label
                className="inline-flex items-center gap-1.5 font-semibold text-purple-800 cursor-pointer"
                title="Khi gặp chữ viết tay khó đọc, không đổ ký tự rác — giữ nguyên 100% tiêu đề cột và hiện ảnh phóng to ô viết tay để điền nhanh"
              >
                <input
                  type="checkbox"
                  checked={preprocessOpts.cleanUnreadableHandwriting}
                  onChange={(e) =>
                    setPreprocessOpts((p) => ({
                      ...p,
                      cleanUnreadableHandwriting: e.target.checked,
                    }))
                  }
                  className="rounded border-purple-300 text-purple-600 focus:ring-purple-500"
                />
                <span>Lọc rác viết tay (giữ 100% tiêu đề)</span>
              </label>

              <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
                <span className="font-semibold text-slate-500">Phóng đại:</span>
                {[1, 2, 3].map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setPreprocessOpts((p) => ({ ...p, upscale: u }))}
                    className={`rounded-md px-2 py-0.5 font-bold cursor-pointer ${
                      preprocessOpts.upscale === u
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {u}x
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
                <span className="font-semibold text-slate-500">Xoay:</span>
                <button
                  type="button"
                  onClick={() =>
                    setPreprocessOpts((p) => ({ ...p, rotateDeg: (p.rotateDeg - 90) % 360 }))
                  }
                  title="Xoay trái 90°"
                  className="rounded-md bg-slate-100 p-1 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPreprocessOpts((p) => ({ ...p, rotateDeg: (p.rotateDeg + 90) % 360 }))
                  }
                  title="Xoay phải 90°"
                  className="rounded-md bg-slate-100 p-1 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono text-[11px] text-slate-600 min-w-[34px] text-center">
                  {preprocessOpts.rotateDeg}°
                </span>
              </div>
            </div>

            {/* Live Progress Bar */}
            {isScanning && (
              <div className="mt-3 rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-800">
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                    {progressMsg}
                  </span>
                  <span>{progressPct}%</span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-blue-200/70">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 transition-all duration-200"
                    style={{ width: `${Math.max(4, progressPct)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Split-Screen Side-by-Side Workspace */}
          {activeItem && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT PANE: Zoomable Image + Filter Toggle + Interactive Crop */}
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setViewMode('original')}
                      className={`flex items-center gap-1 rounded-md px-2.5 py-1 cursor-pointer ${
                        viewMode === 'original'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Ảnh gốc
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('processed')}
                      className={`flex items-center gap-1 rounded-md px-2.5 py-1 cursor-pointer ${
                        viewMode === 'processed'
                          ? 'bg-white text-blue-700 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      Sau lọc dấu đỏ
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('original');
                        setIsCropMode((v) => !v);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer ${
                        isCropMode
                          ? 'bg-amber-500 text-white'
                          : preprocessOpts.crop
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                      title="Kéo chọn riêng vùng chứa bảng trên ảnh gốc"
                    >
                      <Crop className="h-3.5 w-3.5" />
                      {isCropMode ? 'Đang cắt...' : preprocessOpts.crop ? 'Đã cắt' : 'Cắt bảng'}
                    </button>
                    {preprocessOpts.crop && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreprocessOpts((p) => ({ ...p, crop: null }));
                          setCropDraft(null);
                        }}
                        className="rounded-lg bg-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-300 cursor-pointer"
                      >
                        Bỏ cắt
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setImageZoom((z) => Math.max(50, z - 25))}
                      className="rounded-lg bg-white border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      title="Thu nhỏ"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="text-[11px] font-mono text-slate-600 w-10 text-center">
                      {imageZoom}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setImageZoom((z) => Math.min(250, z + 25))}
                      className="rounded-lg bg-white border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      title="Phóng to"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isCropMode && (
                  <div className="bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800 border-b border-amber-200">
                    Kéo chuột trực tiếp lên ảnh gốc bên dưới để khoanh đúng vùng bảng cần quét.
                  </div>
                )}

                <div className="max-h-[580px] overflow-auto bg-slate-100/80 p-3">
                  <div
                    ref={imgContainerRef}
                    onMouseDown={handleCropMouseDown}
                    onMouseMove={handleCropMouseMove}
                    onMouseUp={handleCropMouseUp}
                    className={`relative mx-auto inline-block select-none ${
                      isCropMode ? 'cursor-crosshair' : ''
                    }`}
                    style={{ width: `${imageZoom}%` }}
                  >
                    <img
                      src={
                        viewMode === 'processed'
                          ? previewProcessedUrl || activeItem.processedDataUrl || activeItem.originalDataUrl
                          : activeItem.originalDataUrl
                      }
                      alt={activeItem.fileName}
                      draggable={false}
                      className="block w-full h-auto rounded-lg border border-slate-200 bg-white shadow-xs"
                    />
                    {viewMode === 'original' && (cropDraft || preprocessOpts.crop) && (() => {
                      const box = cropDraft || preprocessOpts.crop!;
                      return (
                        <div
                          className="pointer-events-none absolute border-2 border-blue-600 bg-blue-500/15"
                          style={{
                            left: `${box.x * 100}%`,
                            top: `${box.y * 100}%`,
                            width: `${box.w * 100}%`,
                            height: `${box.h * 100}%`,
                          }}
                        />
                      );
                    })()}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                  <span>
                    Kích thước gốc: {activeItem.width} × {activeItem.height}px
                  </span>
                  {previewGridInfo ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <Grid3X3 className="h-3.5 w-3.5" />
                      Lưới bảng: {previewGridInfo.rows} dòng × {previewGridInfo.cols} cột
                    </span>
                  ) : (
                    <span>Chế độ dò bảng tự động</span>
                  )}
                </div>
              </div>

              {/* RIGHT PANE: Editable Excel Grid + Confidence Heatmap + Math Cross-Check */}
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                {/* Table Header Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                    <span className="text-xs font-bold text-slate-700">Tên Sheet:</span>
                    <input
                      type="text"
                      value={activeItem.sheetName}
                      onChange={(e) => handleUpdateSheetName(e.target.value)}
                      className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {activeItem.rows.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          (activeItem.avgConfidence ?? 0) >= 90
                            ? 'bg-emerald-100 text-emerald-800'
                            : (activeItem.avgConfidence ?? 0) >= 75
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        Độ tin cậy: {activeItem.avgConfidence ?? 0}%
                      </span>
                      {reviewQueue.length > 0 && (
                        <button
                          type="button"
                          onClick={handleJumpNextReview}
                          className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-amber-600 cursor-pointer"
                        >
                          Soát nhanh ({reviewQueue.length} ô)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleAddRow}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Dòng
                      </button>
                      <button
                        type="button"
                        onClick={handleAddCol}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Columns3 className="h-3 w-3" />
                        Cột
                      </button>
                    </div>
                  )}
                </div>

                {/* Math Cross-Check Auditor Banner */}
                {activeItem.audit && (activeItem.audit.checkedRows > 0 || activeItem.audit.sumChecked) && (
                  <div
                    className={`border-b px-4 py-2.5 text-xs ${
                      activeItem.audit.issues.length === 0
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-200 bg-amber-50 text-amber-950'
                    }`}
                  >
                    {activeItem.audit.issues.length === 0 ? (
                      <div className="flex items-center gap-2 font-bold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>
                          Đối soát phép tính kế toán: KHỚP 100% (
                          {activeItem.audit.checkedRows > 0
                            ? `${activeItem.audit.passedRows}/${activeItem.audit.checkedRows} dòng SL × Đơn giá = Thành tiền`
                            : ''}
                          {activeItem.audit.checkedRows > 0 && activeItem.audit.sumChecked
                            ? ' & '
                            : ''}
                          {activeItem.audit.sumChecked ? 'khớp dòng Tổng cộng' : ''})
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 font-bold text-amber-900">
                          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                          <span>
                            Phát hiện {activeItem.audit.issues.length} điểm lệch số liệu — hãy đối chiếu ảnh bên trái và sửa trực tiếp ô viền đỏ:
                          </span>
                        </div>
                        <ul className="list-disc pl-6 space-y-0.5 text-[11px]">
                          {activeItem.audit.issues.slice(0, 5).map((iss, i) => (
                            <li key={i}>{iss.message}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Handwriting Detection Banner + Magnified Cell Crop Callout */}
                {(activeItem.handwrittenCount ?? 0) > 0 && (
                  <div className="border-b border-purple-200 bg-purple-50/90 px-4 py-2.5 text-xs text-purple-950">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold">
                        ✍️ Phát hiện <strong>{activeItem.handwrittenCount} ô có chữ viết tay</strong> — Đã ưu tiên giữ chuẩn xác <strong>100% các cột tiêu đề &amp; chữ in</strong>. Nhấn vào ô viền tím để xem ảnh phóng to nhập nhanh hoặc dùng AI Vision.
                      </div>
                      {engine === 'local-pro' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEngine('gemini-vision');
                            setShowKeyInput(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 cursor-pointer shrink-0"
                        >
                          <Sparkles className="h-3 w-3" />
                          Đọc viết tay bằng AI Vision
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {activeCellObj?.cellCropDataUrl && focusedCell && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 bg-blue-50/80 px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <img
                        src={activeCellObj.cellCropDataUrl}
                        alt="Ảnh phóng to ô đang chọn"
                        className="h-12 max-w-[220px] rounded-lg border border-blue-300 bg-white object-contain p-0.5 shadow-2xs"
                      />
                      <div className="text-xs">
                        <div className="font-bold text-blue-950">
                          Ô đang chọn: Dòng {focusedCell.r + 1}, Cột {focusedCell.c + 1}
                          {activeItem.rows[0]?.[focusedCell.c]?.value
                            ? ` (${activeItem.rows[0][focusedCell.c].value})`
                            : ''}
                        </div>
                        <div className="text-[11px] text-blue-800">
                          {activeCellObj.isHandwritten
                            ? '✍️ Chữ viết tay — đối chiếu ảnh phóng to bên cạnh và nhập/sửa trực tiếp.'
                            : `Độ tin cậy OCR: ${activeCellObj.confidence}% — đối chiếu ảnh phóng to để xác nhận.`}
                        </div>
                      </div>
                    </div>
                    {reviewQueue.length > 0 && (
                      <button
                        type="button"
                        onClick={handleJumpNextReview}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-700 cursor-pointer"
                      >
                        Ô cần soát tiếp theo →
                      </button>
                    )}
                  </div>
                )}

                {/* Spreadsheet Grid or Prompt to Scan */}
                {activeItem.rows.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                      <ScanLine className="h-7 w-7" />
                    </div>
                    <h3 className="mt-3 text-base font-bold text-slate-900">
                      Ảnh đã sẵn sàng để trích xuất bảng Excel
                    </h3>
                    <p className="mt-1 max-w-md text-xs text-slate-500">
                      Bạn có thể chuyển sang tab <strong>&ldquo;Sau lọc dấu đỏ&rdquo;</strong> bên trái để kiểm tra chất lượng ảnh trước, hoặc nhấn nút bên dưới để đọc bảng ngay.
                    </p>
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => void handleScanOne(activeItem)}
                      className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-blue-600/20 hover:brightness-110 disabled:opacity-60 cursor-pointer"
                    >
                      {isScanning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ScanLine className="h-4 w-4" />
                      )}
                      Bắt đầu Quét ảnh sang Excel
                    </button>
                  </div>
                ) : (
                  <div className="max-h-[520px] overflow-auto">
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        {activeItem.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={
                              rIdx === 0
                                ? 'bg-slate-100/90 font-bold'
                                : rIdx % 2 === 0
                                  ? 'bg-slate-50/40'
                                  : 'bg-white'
                            }
                          >
                            <td className="w-9 border border-slate-200 bg-slate-100/70 px-1.5 py-1 text-center font-mono text-[10px] text-slate-500 select-none">
                              {rIdx + 1}
                            </td>
                            {row.map((cell, cIdx) => {
                              const isFocused =
                                focusedCell?.r === rIdx && focusedCell?.c === cIdx;
                              const isMathErr = cell.mathFlag === 'mismatch';
                              const isMathOk = cell.mathFlag === 'ok';
                              const isHw = Boolean(cell.isHandwritten && !cell.edited);
                              const isLowConf =
                                !cell.edited &&
                                !isHw &&
                                cell.value.trim() !== '' &&
                                cell.confidence < 82;

                              return (
                                <td
                                  key={cIdx}
                                  className={`relative border p-0 min-w-[96px] ${
                                    isFocused
                                      ? 'border-blue-600 ring-2 ring-blue-500/40 z-10'
                                      : isMathErr
                                        ? 'border-rose-400 bg-rose-50/80'
                                        : isHw
                                          ? 'border-purple-400 bg-purple-50/75'
                                          : isLowConf
                                            ? 'border-amber-300 bg-amber-50/60'
                                            : 'border-slate-200'
                                  }`}
                                >
                                  <input
                                    type="text"
                                    value={cell.value}
                                    placeholder={
                                      cell.unreadableHandwriting && !cell.edited
                                        ? '✍️ Viết tay...'
                                        : undefined
                                    }
                                    onFocus={() => setFocusedCell({ r: rIdx, c: cIdx })}
                                    onChange={(e) =>
                                      handleCellChange(rIdx, cIdx, e.target.value)
                                    }
                                    title={
                                      isMathErr
                                        ? 'Lệch phép tính — cần đối chiếu lại với ảnh!'
                                        : isHw
                                          ? 'Ô chứa chữ viết tay — nhấn vào để xem ảnh phóng to & nhập/kiểm tra'
                                          : isLowConf
                                            ? `Độ tin cậy OCR: ${cell.confidence}% — nên liếc kiểm tra`
                                            : `Độ tin cậy: ${cell.confidence}%`
                                    }
                                    className={`w-full bg-transparent px-2 py-1.5 text-xs placeholder:text-purple-500/80 placeholder:italic focus:bg-white focus:outline-none ${
                                      rIdx === 0 || cell.isHeader ? 'font-bold text-slate-900' : 'text-slate-800'
                                    }`}
                                  />
                                  {isMathOk && (
                                    <span
                                      title="Khớp phép tính"
                                      className="pointer-events-none absolute right-1 top-1 text-[9px] font-bold text-emerald-600"
                                    >
                                      ✓
                                    </span>
                                  )}
                                  {isHw && !isMathErr && (
                                    <span
                                      title="Chữ viết tay"
                                      className="pointer-events-none absolute right-1 top-0.5 text-[9px] font-bold text-purple-600"
                                    >
                                      ✍️
                                    </span>
                                  )}
                                  {isLowConf && !isMathErr && (
                                    <span className="pointer-events-none absolute right-1 top-0.5 text-[9px] font-semibold text-amber-600">
                                      {cell.confidence}%
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="w-8 border border-slate-200 bg-slate-50/60 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(rIdx)}
                                title="Xóa dòng này"
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Legend */}
                {activeItem.rows.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs border border-purple-400 bg-purple-100" />
                        Chữ viết tay (bấm để phóng to)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs border border-amber-400 bg-amber-100" />
                        Ô cần soát (&lt;82%)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs border border-rose-400 bg-rose-100" />
                        Ô lệch phép tính
                      </span>
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        ✓ Khớp SL × Đơn giá
                      </span>
                    </div>
                    <span>Nhấn vào bất kỳ ô nào để sửa trực tiếp</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Export Action Footer Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                {items.length > 1 && (
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-700">Chế độ nhiều ảnh:</span>
                    <select
                      value={exportMode}
                      onChange={(e) => setExportMode(e.target.value as 'per-image' | 'merged')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      <option value="per-image">Mỗi ảnh 1 sheet riêng</option>
                      <option value="merged">Gộp tất cả vào 1 sheet</option>
                    </select>
                  </div>
                )}

                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addSumFormulas}
                    onChange={(e) => setAddSumFormulas(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Chèn công thức Excel sống =SUM() ở dòng Tổng</span>
                </label>

                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                  <ShieldCheck className="h-4 w-4" />
                  {engine === 'local-pro'
                    ? '100% xử lý cục bộ — Zero Server Upload'
                    : 'Gọi trực tiếp Google Gemini bằng Key cá nhân'}
                </span>
              </div>

              <button
                type="button"
                disabled={readyItemsCount === 0}
                onClick={handleExportExcel}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-3 text-sm font-bold text-white shadow-md shadow-emerald-600/25 hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Tải xuống Excel (.xlsx) {readyItemsCount > 1 ? `(${readyItemsCount} sheet)` : ''}
              </button>
            </div>

            {downloadedBanner && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                <span className="font-semibold">
                  🎉 Đã tải xuống file Excel thành công! Nếu công cụ giúp bạn tiết kiệm thời gian nhập liệu, hãy mời tác giả ly cà phê nhé.
                </span>
                {onOpenDonate && (
                  <button
                    type="button"
                    onClick={onOpenDonate}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-rose-500 px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
                  >
                    <Coffee className="h-3.5 w-3.5" />
                    Ủng hộ dự án
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default ImageToExcelPage;
