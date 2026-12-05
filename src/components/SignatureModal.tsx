import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  ImagePlus,
  PenTool,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

export interface SignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (dataUrl: string) => void;
}

type ModalTab = 'draw' | 'upload';

interface DrawStroke {
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

const INK_COLORS = [
  { id: 'black', label: 'Đen', value: '#0f172a', ring: 'ring-slate-900' },
  { id: 'blue', label: 'Xanh bút bi', value: '#1d4ed8', ring: 'ring-blue-700' },
  { id: 'red', label: 'Đỏ con dấu', value: '#dc2626', ring: 'ring-red-600' },
] as const;

const STROKE_WIDTHS = [
  { id: 'thin', label: 'Nét mảnh', value: 2 },
  { id: 'medium', label: 'Nét vừa', value: 3.5 },
  { id: 'thick', label: 'Nét đậm', value: 5.5 },
] as const;

const CANVAS_CSS_WIDTH = 560;
const CANVAS_CSS_HEIGHT = 220;

function drawSmoothStroke(ctx: CanvasRenderingContext2D, stroke: DrawStroke, scale = 1) {
  const { points, color, width } = stroke;
  if (points.length === 0) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width * scale;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x * scale, points[0].y * scale, (width * scale) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x * scale, points[0].y * scale);
  for (let i = 1; i < points.length - 1; i++) {
    const midX = ((points[i].x + points[i + 1].x) / 2) * scale;
    const midY = ((points[i].y + points[i + 1].y) / 2) * scale;
    ctx.quadraticCurveTo(points[i].x * scale, points[i].y * scale, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x * scale, last.y * scale);
  ctx.stroke();
  ctx.restore();
}

/**
 * Render all strokes into a tightly cropped transparent PNG dataUrl so the inserted
 * signature has minimal empty margin and sharp 2x resolution.
 */
function exportCroppedSignaturePng(strokes: DrawStroke[]): string | null {
  if (strokes.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxStroke = 2;

  for (const s of strokes) {
    maxStroke = Math.max(maxStroke, s.width);
    for (const p of s.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }

  if (!Number.isFinite(minX)) return null;

  const pad = Math.ceil(maxStroke * 2 + 12);
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.max(40, maxX - minX + pad * 2);
  const cropH = Math.max(24, maxY - minY + pad * 2);

  const exportScale = 2;
  const out = document.createElement('canvas');
  out.width = Math.ceil(cropW * exportScale);
  out.height = Math.ceil(cropH * exportScale);
  const ctx = out.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, out.width, out.height);
  for (const stroke of strokes) {
    const shifted: DrawStroke = {
      ...stroke,
      points: stroke.points.map((p) => ({ x: p.x - cropX, y: p.y - cropY })),
    };
    drawSmoothStroke(ctx, shifted, exportScale);
  }

  const dataUrl = out.toDataURL('image/png');
  out.width = 0;
  out.height = 0;
  return dataUrl;
}

/**
 * Convert an uploaded signature/stamp image into a clean PNG dataUrl,
 * optionally knocking out near-white paper backgrounds into transparency.
 */
function processUploadedSignatureImage(
  rawDataUrl: string,
  removeWhiteBg: boolean
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 900;
      const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || img.width) * ratio));
      const h = Math.max(1, Math.round((img.naturalHeight || img.height) * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Không thể khởi tạo canvas xử lý ảnh.'));
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);

      if (removeWhiteBg) {
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a === 0) continue;

          const minChannel = Math.min(r, g, b);
          const maxChannel = Math.max(r, g, b);
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const sat = maxChannel - minChannel;

          // Pure/near-white low-saturation paper pixels -> transparent
          if (luma > 235 && sat < 26) {
            data[i + 3] = 0;
          } else if (luma > 205 && sat < 30) {
            // Feather anti-aliased edges around ink strokes
            const factor = Math.max(0, Math.min(1, (235 - luma) / 30));
            data[i + 3] = Math.round(a * factor);
          }
        }
        ctx.putImageData(imageData, 0, 0);
      }

      const outUrl = canvas.toDataURL('image/png');
      canvas.width = 0;
      canvas.height = 0;
      resolve(outUrl);
    };
    img.onerror = () => reject(new Error('Không thể đọc file ảnh đã chọn.'));
    img.src = rawDataUrl;
  });
}

export function SignatureModal({ isOpen, onClose, onConfirm }: SignatureModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('draw');
  const [inkColor, setInkColor] = useState<string>(INK_COLORS[1].value); // Xanh bút bi mặc định
  const [strokeWidth, setStrokeWidth] = useState<number>(STROKE_WIDTHS[1].value);
  const [strokes, setStrokes] = useState<DrawStroke[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);

  // Upload tab state
  const [rawUploadUrl, setRawUploadUrl] = useState<string | null>(null);
  const [processedUploadUrl, setProcessedUploadUrl] = useState<string | null>(null);
  const [uploadFilename, setUploadFilename] = useState<string>('');
  const [removeWhiteBg, setRemoveWhiteBg] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentStrokeRef = useRef<DrawStroke | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset modal state on close/open
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  // Redraw canvas whenever strokes change
  const redrawCanvas = useCallback((strokeList: DrawStroke[], activeStroke?: DrawStroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(CANVAS_CSS_WIDTH * dpr);
    const targetH = Math.floor(CANVAS_CSS_HEIGHT * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle baseline guide (visual only; NOT included in exported PNG)
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.setLineDash([5 * dpr, 5 * dpr]);
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(28 * dpr, (CANVAS_CSS_HEIGHT - 44) * dpr);
    ctx.lineTo((CANVAS_CSS_WIDTH - 28) * dpr, (CANVAS_CSS_HEIGHT - 44) * dpr);
    ctx.stroke();
    ctx.restore();

    for (const s of strokeList) {
      drawSmoothStroke(ctx, s, dpr);
    }
    if (activeStroke) {
      drawSmoothStroke(ctx, activeStroke, dpr);
    }
  }, []);

  useEffect(() => {
    if (isOpen && activeTab === 'draw') {
      redrawCanvas(strokes, currentStrokeRef.current);
    }
  }, [isOpen, activeTab, strokes, redrawCanvas]);

  // Re-process uploaded image when rawUploadUrl or removeWhiteBg toggles
  useEffect(() => {
    if (!rawUploadUrl) {
      setProcessedUploadUrl(null);
      return;
    }
    let cancelled = false;
    processUploadedSignatureImage(rawUploadUrl, removeWhiteBg)
      .then((url) => {
        if (!cancelled) {
          setProcessedUploadUrl(url);
          setUploadError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setUploadError(err instanceof Error ? err.message : 'Lỗi xử lý ảnh chữ ký.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rawUploadUrl, removeWhiteBg]);

  if (!isOpen) return null;

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_CSS_WIDTH / Math.max(1, rect.width);
    const scaleY = CANVAS_CSS_HEIGHT / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    const nextStroke: DrawStroke = {
      color: inkColor,
      width: strokeWidth,
      points: [pt],
    };
    currentStrokeRef.current = nextStroke;
    setIsDrawing(true);
    redrawCanvas(strokes, nextStroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !currentStrokeRef.current) return;
    e.preventDefault();
    const pt = getCanvasPoint(e);
    const pts = currentStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 1.2) {
      pts.push(pt);
      redrawCanvas(strokes, currentStrokeRef.current);
    }
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !currentStrokeRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released
    }
    const finished = currentStrokeRef.current;
    currentStrokeRef.current = null;
    setIsDrawing(false);
    setStrokes((prev) => [...prev, finished]);
  };

  const handleClearCanvas = () => {
    currentStrokeRef.current = null;
    setStrokes([]);
  };

  const handleUndoStroke = () => {
    setStrokes((prev) => prev.slice(0, -1));
  };

  const handleFileSelected = (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('Ảnh vượt quá 10 MB. Vui lòng chọn ảnh nhẹ hơn.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawUploadUrl(reader.result);
        setUploadFilename(file.name);
        setUploadError(null);
        // Auto-suggest white background removal for JPEG photos of paper signatures/stamps
        if (file.type === 'image/jpeg' || file.type === 'image/jpg') {
          setRemoveWhiteBg(true);
        } else {
          setRemoveWhiteBg(false);
        }
      }
    };
    reader.onerror = () => setUploadError('Không thể đọc tệp ảnh từ thiết bị.');
    reader.readAsDataURL(file);
  };

  const canConfirm =
    activeTab === 'draw' ? strokes.length > 0 : Boolean(processedUploadUrl);

  const handleConfirm = () => {
    if (activeTab === 'draw') {
      const pngUrl = exportCroppedSignaturePng(strokes);
      if (!pngUrl) return;
      onConfirm(pngUrl);
      onClose();
    } else if (processedUploadUrl) {
      onConfirm(processedUploadUrl);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="signature-modal-title"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <PenTool className="h-5 w-5" />
            </div>
            <div>
              <h2 id="signature-modal-title" className="text-base font-bold text-slate-900">
                Tạo chữ ký &amp; Con dấu
              </h2>
              <p className="text-xs text-slate-500">
                Xuất định dạng PNG nền trong suốt — xử lý 100% cục bộ trên trình duyệt
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Đóng hộp thoại"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="border-b border-slate-200 bg-slate-50/70 px-5 pt-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('draw')}
              className={`flex items-center gap-2 rounded-t-xl border-x border-t px-4 py-2.5 text-sm font-semibold transition ${
                activeTab === 'draw'
                  ? 'border-slate-200 bg-white text-blue-700 -mb-px'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <PenTool className="h-4 w-4" />
              Vẽ chữ ký tay
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className={`flex items-center gap-2 rounded-t-xl border-x border-t px-4 py-2.5 text-sm font-semibold transition ${
                activeTab === 'upload'
                  ? 'border-slate-200 bg-white text-blue-700 -mb-px'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImagePlus className="h-4 w-4" />
              Tải ảnh chữ ký / Con dấu
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5">
          {activeTab === 'draw' ? (
            <div className="space-y-4">
              {/* Controls row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Ink Colors */}
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-500">Màu mực:</span>
                  <div className="flex items-center gap-1.5">
                    {INK_COLORS.map((c) => {
                      const active = inkColor === c.value;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setInkColor(c.value)}
                          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'border-blue-500 bg-blue-50 text-blue-800 shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-black/15"
                            style={{ backgroundColor: c.value }}
                          />
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Stroke Width */}
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500">Độ dày:</span>
                  {STROKE_WIDTHS.map((w) => {
                    const active = strokeWidth === w.value;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setStrokeWidth(w.value)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'border-blue-500 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Drawing Canvas */}
              <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:16px_16px] bg-white">
                <canvas
                  ref={canvasRef}
                  style={{ width: '100%', height: `${CANVAS_CSS_HEIGHT}px` }}
                  className="block cursor-crosshair touch-none"
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishStroke}
                  onPointerCancel={finishStroke}
                />
                {strokes.length === 0 && !isDrawing && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400">
                    <PenTool className="mb-1.5 h-6 w-6 opacity-60" />
                    <span className="text-sm font-medium">
                      Kéo chuột hoặc dùng tay ký tên vào khung này
                    </span>
                  </div>
                )}
              </div>

              {/* Clear / Undo bar */}
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Chữ ký tự động cắt gọn viền thừa và giữ nền trong suốt.</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleUndoStroke}
                    disabled={strokes.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Hoàn tác nét
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCanvas}
                    disabled={strokes.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/50 px-2.5 py-1.5 font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    Xóa làm lại
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleFileSelected(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />

              {!rawUploadUrl ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    handleFileSelected(e.dataTransfer.files?.[0]);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex h-56 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                    isDraggingFile
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
                  }`}
                >
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-100 text-blue-600">
                    <Upload className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    Kéo thả ảnh chữ ký hoặc con dấu vào đây
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Hỗ trợ PNG (khuyên dùng nền trong suốt), JPG, WebP — tối đa 10 MB
                  </p>
                  <span className="mt-3 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 shadow-xs ring-1 ring-slate-200">
                    Chọn ảnh từ máy tính
                  </span>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Checkerboard transparency preview */}
                  <div
                    className="relative flex h-52 items-center justify-center overflow-hidden rounded-xl border border-slate-200 p-4"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                      backgroundColor: '#f8fafc',
                    }}
                  >
                    {processedUploadUrl && (
                      <img
                        src={processedUploadUrl}
                        alt="Xem trước chữ ký"
                        className="max-h-44 max-w-full object-contain drop-shadow-xs"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={removeWhiteBg}
                        onChange={(e) => setRemoveWhiteBg(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                      Tự động tách nền trắng (dành cho ảnh chụp chữ ký / con dấu trên giấy)
                    </label>

                    <div className="flex items-center gap-2">
                      <span className="max-w-[160px] truncate text-xs text-slate-500" title={uploadFilename}>
                        {uploadFilename}
                      </span>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Đổi ảnh khác
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {uploadError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {uploadError}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!canConfirm}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Check className="h-4 w-4" />
            Chèn chữ ký vào trang
          </button>
        </div>
      </div>
    </div>
  );
}

export default SignatureModal;
