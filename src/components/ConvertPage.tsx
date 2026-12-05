import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coffee,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanText,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ConvertTarget,
  DocxConvertMode,
  ExcelSheetMode,
  ExtractedPage,
  ExtractedRow,
} from '../types';
import {
  exportToDocx,
  exportToExcel,
  extractPdfData,
  generateSampleVietnamesePdf,
  getPdfPageCount,
  renderPdfPagePreview,
} from '../services/pdfConverter';
import { downloadBlob, formatFileSize } from '../services/pdfSetup';

export interface ConvertPageProps {
  initialTarget?: ConvertTarget;
  onOpenInEditor?: (file: File) => void;
  onOpenDonate?: () => void;
}

function getExcelColumnLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

function getBaseFilename(filename: string): string {
  return filename.replace(/\.pdf$/i, '').trim() || 'tai-lieu-chuyen-doi';
}

function clonePages(pages: ExtractedPage[]): ExtractedPage[] {
  return pages.map((page) => ({
    ...page,
    rows: page.rows.map((row) => ({
      ...row,
      cells: [...row.cells],
    })),
  }));
}

type WordPreviewBlock =
  | { type: 'heading'; text: string; large: boolean }
  | { type: 'paragraph'; text: string }
  | { type: 'table'; rows: ExtractedRow[] };

function groupRowsForWordPreview(rows: ExtractedRow[]): WordPreviewBlock[] {
  const blocks: WordPreviewBlock[] = [];
  let i = 0;

  while (i < rows.length) {
    if (rows[i].cells.length >= 2) {
      const start = i;
      while (i < rows.length && rows[i].cells.length >= 2) {
        i++;
      }
      blocks.push({ type: 'table', rows: rows.slice(start, i) });
    } else {
      const text = (rows[i].cells[0] ?? '').trim();
      if (text) {
        if (rows[i].isHeading) {
          blocks.push({
            type: 'heading',
            text,
            large: (rows[i].fontSize ?? 12) >= 15,
          });
        } else {
          blocks.push({ type: 'paragraph', text });
        }
      }
      i++;
    }
  }

  return blocks;
}

export function ConvertPage({
  initialTarget = 'excel',
  onOpenInEditor,
  onOpenDonate,
}: ConvertPageProps) {
  const [target, setTarget] = useState<ConvertTarget>(initialTarget);
  const [file, setFile] = useState<File | null>(null);
  const [totalPdfPages, setTotalPdfPages] = useState<number | null>(null);

  // Conversion options
  const [pageRange, setPageRange] = useState<string>('');
  const [useOcr, setUseOcr] = useState<boolean>(false);
  const [forceOcr, setForceOcr] = useState<boolean>(false);
  const [excelMode, setExcelMode] = useState<ExcelSheetMode>('per-page');
  const [docxMode, setDocxMode] = useState<DocxConvertMode>('editable');
  const [includeTextAppendix, setIncludeTextAppendix] = useState<boolean>(false);

  // Extracted data & editable state
  const [pages, setPages] = useState<ExtractedPage[]>([]);
  const [originalPages, setOriginalPages] = useState<ExtractedPage[]>([]);
  const [isEdited, setIsEdited] = useState<boolean>(false);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);

  // Layout-image preview cache
  const [pageImagePreviewUrl, setPageImagePreviewUrl] = useState<string | null>(null);
  const [isLoadingPageImage, setIsLoadingPageImage] = useState<boolean>(false);

  // Processing & UX states
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isCreatingSample, setIsCreatingSample] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [progressMsg, setProgressMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastDownloadedFile, setLastDownloadedFile] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extractRunIdRef = useRef<number>(0);

  useEffect(() => {
    setTarget(initialTarget);
  }, [initialTarget]);

  const runExtraction = useCallback(
    async (
      targetFile: File,
      opts: { useOcr: boolean; forceOcr: boolean; pageRange: string },
    ) => {
      const runId = ++extractRunIdRef.current;
      setIsProcessing(true);
      setErrorMsg(null);
      setProgressPct(4);
      setProgressMsg('Đang khởi động trình trích xuất PDF cục bộ...');

      try {
        const extracted = await extractPdfData(targetFile, {
          useOcr: opts.useOcr,
          forceOcr: opts.useOcr && opts.forceOcr,
          pageRange: opts.pageRange,
          onProgress: (pct, msg) => {
            if (extractRunIdRef.current !== runId) return;
            setProgressPct(pct);
            setProgressMsg(msg);
          },
        });

        if (extractRunIdRef.current !== runId) return;
        setPages(clonePages(extracted));
        setOriginalPages(clonePages(extracted));
        setIsEdited(false);
        setActivePageIndex(0);
      } catch (err: unknown) {
        if (extractRunIdRef.current !== runId) return;
        const message =
          err instanceof Error ? err.message : 'Đã xảy ra lỗi khi đọc tệp PDF.';
        setErrorMsg(message);
        setPages([]);
        setOriginalPages([]);
      } finally {
        if (extractRunIdRef.current === runId) {
          setIsProcessing(false);
        }
      }
    },
    [],
  );

  const handleLoadPdfFile = useCallback(
    async (selectedFile: File) => {
      if (
        selectedFile.type !== 'application/pdf' &&
        !selectedFile.name.toLowerCase().endsWith('.pdf')
      ) {
        setErrorMsg('Vui lòng chọn tệp có định dạng PDF (.pdf).');
        return;
      }

      setFile(selectedFile);
      setPageRange('');
      setLastDownloadedFile(null);
      setErrorMsg(null);
      setTotalPdfPages(null);
      setPageImagePreviewUrl(null);

      try {
        const count = await getPdfPageCount(selectedFile);
        setTotalPdfPages(count);
      } catch {
        // extractPdfData will report a friendly error
      }

      await runExtraction(selectedFile, {
        useOcr,
        forceOcr,
        pageRange: '',
      });
    },
    [forceOcr, runExtraction, useOcr],
  );

  const handleUseSamplePdf = useCallback(async () => {
    setIsCreatingSample(true);
    setErrorMsg(null);
    try {
      const sampleFile = await generateSampleVietnamesePdf();
      await handleLoadPdfFile(sampleFile);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Không thể tạo tệp PDF mẫu.';
      setErrorMsg(message);
    } finally {
      setIsCreatingSample(false);
    }
  }, [handleLoadPdfFile]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) {
      void handleLoadPdfFile(picked);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      void handleLoadPdfFile(dropped);
    }
  };

  const handleRerunExtraction = () => {
    if (!file || isProcessing) return;
    setLastDownloadedFile(null);
    void runExtraction(file, { useOcr, forceOcr, pageRange });
  };

  const handleQuickEnableOcr = () => {
    if (!file || isProcessing) return;
    setUseOcr(true);
    setLastDownloadedFile(null);
    void runExtraction(file, { useOcr: true, forceOcr: false, pageRange });
  };

  const handleClearFile = () => {
    extractRunIdRef.current++;
    setFile(null);
    setTotalPdfPages(null);
    setPages([]);
    setOriginalPages([]);
    setIsEdited(false);
    setActivePageIndex(0);
    setPageRange('');
    setProgressPct(0);
    setProgressMsg('');
    setErrorMsg(null);
    setLastDownloadedFile(null);
    setPageImagePreviewUrl(null);
    setIsProcessing(false);
  };

  const activePage = pages[activePageIndex] ?? null;

  // Render crisp image preview when Word "layout-image" mode is active
  useEffect(() => {
    if (target !== 'docx' || docxMode !== 'layout-image' || !file || !activePage) {
      setPageImagePreviewUrl(null);
      return;
    }

    let cancelled = false;
    setIsLoadingPageImage(true);
    renderPdfPagePreview(file, activePage.pageNumber, 1.35)
      .then((url) => {
        if (!cancelled) setPageImagePreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPageImagePreviewUrl(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPageImage(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activePage, docxMode, file, target]);

  // Scanned page detection summary
  const unocredScannedPages = useMemo(
    () => pages.filter((p) => p.isLikelyScanned && !p.ocrUsed).map((p) => p.pageNumber),
    [pages],
  );

  // Max column count for active page in Excel preview
  const activeMaxCols = useMemo(() => {
    if (!activePage || activePage.rows.length === 0) return 1;
    return Math.max(1, ...activePage.rows.map((r) => r.cells.length));
  }, [activePage]);

  const wordPreviewBlocks = useMemo(() => {
    if (!activePage) return [];
    return groupRowsForWordPreview(activePage.rows);
  }, [activePage]);

  // Spreadsheet cell editing handlers
  const handleCellChange = (rowIdx: number, colIdx: number, value: string) => {
    setPages((prev) =>
      prev.map((page, pIdx) => {
        if (pIdx !== activePageIndex) return page;
        const nextRows = page.rows.map((row, rIdx) => {
          if (rIdx !== rowIdx) return row;
          const nextCells = [...row.cells];
          while (nextCells.length <= colIdx) {
            nextCells.push('');
          }
          nextCells[colIdx] = value;
          return { ...row, cells: nextCells };
        });
        return {
          ...page,
          rows: nextRows,
          rawText: nextRows.map((r) => r.cells.join('  ')).join('\n'),
        };
      }),
    );
    setIsEdited(true);
  };

  const handleAddRow = () => {
    if (!activePage) return;
    setPages((prev) =>
      prev.map((page, pIdx) => {
        if (pIdx !== activePageIndex) return page;
        const lastY = page.rows.length > 0 ? page.rows[page.rows.length - 1].y : 0;
        const newRow: ExtractedRow = {
          cells: Array.from({ length: Math.max(1, activeMaxCols) }, () => ''),
          y: lastY + 18,
          isHeading: false,
          fontSize: 10,
        };
        return { ...page, rows: [...page.rows, newRow] };
      }),
    );
    setIsEdited(true);
  };

  const handleDeleteRow = (rowIdx: number) => {
    setPages((prev) =>
      prev.map((page, pIdx) => {
        if (pIdx !== activePageIndex) return page;
        const nextRows = page.rows.filter((_, idx) => idx !== rowIdx);
        return {
          ...page,
          rows: nextRows,
          rawText: nextRows.map((r) => r.cells.join('  ')).join('\n'),
        };
      }),
    );
    setIsEdited(true);
  };

  const handleResetEdits = () => {
    setPages(clonePages(originalPages));
    setIsEdited(false);
  };

  // Export actions
  const handleExport = async () => {
    if (!file || pages.length === 0 || isExporting || isProcessing) return;

    const baseName = getBaseFilename(file.name);
    setIsExporting(true);
    setErrorMsg(null);

    try {
      if (target === 'excel') {
        setProgressPct(50);
        setProgressMsg('Đang tạo bảng tính Excel (.xlsx)...');
        const blob = exportToExcel(pages, baseName, excelMode);
        const outputName = `${baseName}.xlsx`;
        downloadBlob(blob, outputName);
        setProgressPct(100);
        setProgressMsg(`Đã tải xuống ${outputName} thành công!`);
        setLastDownloadedFile(outputName);
      } else {
        setProgressPct(10);
        setProgressMsg('Đang khởi tạo tài liệu Word (.docx)...');
        const blob = await exportToDocx(
          file,
          pages,
          baseName,
          docxMode,
          (pct, msg) => {
            setProgressPct(pct);
            setProgressMsg(msg);
          },
          { includeTextAppendix },
        );
        const outputName = `${baseName}.docx`;
        downloadBlob(blob, outputName);
        setLastDownloadedFile(outputName);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Không thể xuất tệp. Vui lòng thử lại.';
      setErrorMsg(message);
    } finally {
      setIsExporting(false);
    }
  };

  const isExcel = target === 'excel';

  return (
    <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 pb-20">
      {/* Top Header + Privacy Badge */}
      <div className="mb-7 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 shadow-xs">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              🔒 100% xử lý cục bộ trên trình duyệt — File không bao giờ tải lên máy chủ
            </span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Chuyển đổi PDF sang{' '}
            <span className={isExcel ? 'text-emerald-600' : 'text-blue-600'}>
              {isExcel ? 'Excel (.xlsx)' : 'Word (.docx)'}
            </span>
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Trích xuất bảng tính theo tọa độ cột thông minh, hỗ trợ chỉnh sửa ô trực tiếp trước
            khi tải và tích hợp nhận dạng OCR Tiếng Việt cho tài liệu scan.
          </p>
        </div>

        {/* Target Switch Tabs */}
        <div
          role="tablist"
          aria-label="Định dạng đích"
          className="inline-flex rounded-xl border border-slate-200 bg-slate-100/90 p-1 shadow-xs self-start md:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isExcel}
            onClick={() => setTarget('excel')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all cursor-pointer ${
              isExcel
                ? 'bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>PDF → Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isExcel}
            onClick={() => setTarget('docx')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all cursor-pointer ${
              !isExcel
                ? 'bg-white text-blue-700 shadow-sm ring-1 ring-blue-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>PDF → Word (.docx)</span>
          </button>
        </div>
      </div>

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Upload Dropzone OR Loaded File Summary */}
      {!file ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
          }}
          onDrop={handleDrop}
          className={`relative rounded-2xl border-2 border-dashed p-8 text-center transition-all sm:p-12 ${
            isDragging
              ? isExcel
                ? 'border-emerald-500 bg-emerald-50/70 scale-[1.01]'
                : 'border-blue-500 bg-blue-50/70 scale-[1.01]'
              : 'border-slate-300 bg-white hover:border-slate-400 shadow-xs'
          }`}
        >
          <div
            className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${
              isExcel
                ? 'bg-emerald-100 text-emerald-600'
                : 'bg-blue-100 text-blue-600'
            }`}
          >
            <Upload className="h-8 w-8" />
          </div>

          <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
            Kéo thả tệp PDF vào đây để chuyển đổi sang {isExcel ? 'Excel' : 'Word'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-500">
            Hỗ trợ PDF văn bản, hóa đơn, báo cáo có bảng biểu và cả PDF scan (với OCR Tiếng
            Việt). Không giới hạn số lần chuyển đổi, không gắn watermark.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white shadow-sm transition-all cursor-pointer ${
                isExcel
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              <FileUp className="h-4 w-4" />
              <span>Chọn tệp PDF từ máy tính</span>
            </button>

            <button
              type="button"
              onClick={handleUseSamplePdf}
              disabled={isCreatingSample}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-700 transition-all hover:bg-slate-100 hover:border-slate-300 disabled:opacity-60 cursor-pointer"
            >
              {isCreatingSample ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              ) : (
                <Sparkles className="h-4 w-4 text-amber-500" />
              )}
              <span>Dùng file PDF mẫu (Tiếng Việt)</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Selected File Bar */}
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                  isExcel
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-blue-100 text-blue-700'
                }`}
              >
                {isExcel ? (
                  <FileSpreadsheet className="h-6 w-6" />
                ) : (
                  <FileText className="h-6 w-6" />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-slate-900" title={file.name}>
                  {file.name}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    {formatFileSize(file.size)}
                  </span>
                  {totalPdfPages !== null && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {totalPdfPages} trang gốc
                    </span>
                  )}
                  {pages.length > 0 && (
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                      Đã trích xuất {pages.length} trang
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenInEditor && (
                <button
                  type="button"
                  onClick={() => onOpenInEditor(file)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Chỉnh sửa file này trong Trình sửa PDF</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Đổi file khác</span>
              </button>
              <button
                type="button"
                onClick={handleClearFile}
                title="Đóng tệp hiện tại"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Options Panel */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <SlidersHorizontal className="h-4 w-4 text-slate-500" />
                <span>Tùy chọn chuyển đổi</span>
              </div>
              <button
                type="button"
                onClick={handleRerunExtraction}
                disabled={isProcessing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isProcessing ? 'animate-spin' : ''}`} />
                <span>Áp dụng &amp; Trích xuất lại</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {/* Option 1: Page Range */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                <label
                  htmlFor="vietpdf-page-range"
                  className="block text-xs font-bold uppercase tracking-wide text-slate-600"
                >
                  Khoảng trang cần chuyển
                </label>
                <input
                  id="vietpdf-page-range"
                  type="text"
                  value={pageRange}
                  onChange={(e) => setPageRange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleRerunExtraction();
                  }}
                  placeholder={
                    totalPdfPages
                      ? `VD: 1-${Math.min(3, totalPdfPages)} (trống = tất cả ${totalPdfPages} trang)`
                      : 'VD: 1-3, 5 (để trống = tất cả)'
                  }
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Nhập trang lẻ hoặc khoảng cách nhau bằng dấu phẩy, ví dụ:{' '}
                  <code className="rounded bg-slate-200/70 px-1 py-0.5 text-slate-700">
                    1-3, 5
                  </code>
                </p>
              </div>

              {/* Option 2: Vietnamese OCR */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                      <ScanText className="h-3.5 w-3.5 text-indigo-600" />
                      <span>OCR Tiếng Việt</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Tự động nhận dạng chữ khi phát hiện trang scan/ảnh (Tesseract.js cục bộ).
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={useOcr}
                    aria-label="Bật OCR cho file scan"
                    onClick={() => setUseOcr((prev) => !prev)}
                    className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      useOcr ? 'bg-indigo-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        useOcr ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    Bật OCR cho file scan: {useOcr ? 'Đang bật' : 'Tắt'}
                  </span>
                </div>

                {useOcr && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={forceOcr}
                      onChange={(e) => setForceOcr(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Ép chạy OCR mọi trang (khi PDF bị lỗi font VNI/TCVN3)</span>
                  </label>
                )}
              </div>

              {/* Option 3: Format-Specific Mode */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                  {isExcel ? (
                    <>
                      <Layers className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Chế độ Sheet Excel</span>
                    </>
                  ) : (
                    <>
                      <FileText className="h-3.5 w-3.5 text-blue-600" />
                      <span>Chế độ xuất Word</span>
                    </>
                  )}
                </div>

                {isExcel ? (
                  <div className="mt-2.5 space-y-2">
                    <label
                      className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        excelMode === 'per-page'
                          ? 'border-emerald-300 bg-emerald-50/80 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="excelMode"
                        checked={excelMode === 'per-page'}
                        onChange={() => setExcelMode('per-page')}
                        className="text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Mỗi trang 1 sheet (Trang_1, Trang_2...)</span>
                    </label>
                    <label
                      className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        excelMode === 'merged'
                          ? 'border-emerald-300 bg-emerald-50/80 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="excelMode"
                        checked={excelMode === 'merged'}
                        onChange={() => setExcelMode('merged')}
                        className="text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Gộp 1 sheet duy nhất (Tong_Hop)</span>
                    </label>
                  </div>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    <label
                      className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        docxMode === 'editable'
                          ? 'border-blue-300 bg-blue-50/80 text-blue-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="docxMode"
                        checked={docxMode === 'editable'}
                        onChange={() => setDocxMode('editable')}
                        className="text-blue-600 focus:ring-blue-500"
                      />
                      <span>Văn bản &amp; Bảng chỉnh sửa được</span>
                    </label>
                    <label
                      className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        docxMode === 'layout-image'
                          ? 'border-blue-300 bg-blue-50/80 text-blue-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="docxMode"
                        checked={docxMode === 'layout-image'}
                        onChange={() => setDocxMode('layout-image')}
                        className="text-blue-600 focus:ring-blue-500"
                      />
                      <span>Giữ nguyên bố cục trang ảnh</span>
                    </label>
                    {docxMode === 'layout-image' && (
                      <label className="mt-1 flex items-center gap-2 pl-1 text-xs text-slate-600 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includeTextAppendix}
                          onChange={(e) => setIncludeTextAppendix(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>Kèm phụ lục văn bản trích xuất ở cuối file</span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Live Progress Bar */}
          {(isProcessing || isExporting) && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 shadow-xs">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold text-blue-900">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  <span>{progressMsg || 'Đang xử lý...'}</span>
                </span>
                <span className="tabular-nums">{progressPct}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-blue-200/80">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isExcel ? 'bg-emerald-600' : 'bg-blue-600'
                  }`}
                  style={{ width: `${Math.max(4, Math.min(100, progressPct))}%` }}
                />
              </div>
            </div>
          )}

          {/* Error Alert */}
          {errorMsg && (
            <div className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div>
                  <p className="font-semibold">Không thể hoàn tất thao tác</p>
                  <p className="mt-0.5 text-xs text-rose-700">{errorMsg}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="rounded-lg p-1 text-rose-500 hover:bg-rose-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Scanned PDF Warning Banner */}
          {!isProcessing && unocredScannedPages.length > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="text-sm text-amber-950">
                  <p className="font-bold">
                    Phát hiện trang PDF dạng ảnh / scan (Trang{' '}
                    {unocredScannedPages.slice(0, 8).join(', ')}
                    {unocredScannedPages.length > 8 ? '...' : ''})
                  </p>
                  <p className="mt-0.5 text-xs text-amber-800">
                    Các trang này có rất ít lớp văn bản nhúng sẵn. Hãy bật OCR Tiếng Việt để
                    trình duyệt tự động nhận dạng chữ và bảng biểu cục bộ.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleQuickEnableOcr}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-amber-700 cursor-pointer"
              >
                <ScanText className="h-4 w-4" />
                <span>Chạy lại với OCR Tiếng Việt</span>
              </button>
            </div>
          )}

          {/* Interactive Preview Panel */}
          {!isProcessing && pages.length > 0 && activePage && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              {/* Preview Header + Page Tabs */}
              <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="flex items-center gap-2">
                  {isExcel ? (
                    <Table2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Eye className="h-4 w-4 text-blue-600" />
                  )}
                  <h2 className="text-sm font-bold text-slate-900">
                    {isExcel
                      ? 'Xem trước & Chỉnh sửa bảng tính Excel'
                      : docxMode === 'editable'
                        ? 'Xem trước cấu trúc tài liệu Word'
                        : 'Xem trước trang ảnh Word (Giữ nguyên bố cục)'}
                  </h2>
                  {activePage.ocrUsed && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      <ScanText className="h-3 w-3" />
                      OCR Tiếng Việt
                    </span>
                  )}
                </div>

                {/* Page Switcher Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {pages.map((p, idx) => {
                    const isActive = idx === activePageIndex;
                    const needsOcr = p.isLikelyScanned && !p.ocrUsed;
                    return (
                      <button
                        key={p.pageNumber}
                        type="button"
                        onClick={() => setActivePageIndex(idx)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                          isActive
                            ? isExcel
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'bg-blue-600 text-white shadow-xs'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span>Trang {p.pageNumber}</span>
                        {needsOcr && (
                          <span
                            title="Trang có thể là ảnh scan"
                            className={`h-1.5 w-1.5 rounded-full ${
                              isActive ? 'bg-amber-300' : 'bg-amber-500'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sub-toolbar for Excel editing */}
              {isExcel && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 text-xs sm:px-5">
                  <div className="flex flex-wrap items-center gap-2 text-slate-500">
                    <span>
                      <strong className="text-slate-700">{activePage.rows.length}</strong> dòng
                      × <strong className="text-slate-700">{activeMaxCols}</strong> cột
                    </span>
                    <span className="hidden sm:inline">•</span>
                    <span className="text-emerald-700 font-medium">
                      Nhấn vào bất kỳ ô nào để sửa trực tiếp trước khi tải .xlsx
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddRow}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Thêm dòng</span>
                    </button>
                    {isEdited && (
                      <button
                        type="button"
                        onClick={handleResetEdits}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Khôi phục gốc</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Preview Body */}
              <div className="max-h-[480px] overflow-auto bg-slate-50/40">
                {isExcel ? (
                  activePage.rows.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 text-center px-4">
                      <FileSpreadsheet className="h-10 w-10 text-slate-300" />
                      <p className="mt-2 text-sm font-semibold text-slate-700">
                        Không trích xuất được dòng văn bản nào ở Trang {activePage.pageNumber}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Nếu đây là trang scan/ảnh, hãy bấm &ldquo;Chạy lại với OCR Tiếng
                        Việt&rdquo; ở trên.
                      </p>
                    </div>
                  ) : (
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600 shadow-[inset_0_-1px_0_0_#cbd5e1]">
                        <tr>
                          <th className="w-11 border-r border-slate-200 px-2 py-2 text-center font-bold">
                            #
                          </th>
                          {Array.from({ length: activeMaxCols }, (_, colIdx) => (
                            <th
                              key={colIdx}
                              className="min-w-[110px] border-r border-slate-200 px-3 py-2 text-center font-bold"
                            >
                              {getExcelColumnLetter(colIdx)}
                            </th>
                          ))}
                          <th className="w-10 px-2 py-2 text-center font-bold" title="Xóa dòng">
                            &nbsp;
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {activePage.rows.map((row, rowIdx) => (
                          <tr
                            key={`${activePage.pageNumber}-${rowIdx}`}
                            className="group hover:bg-emerald-50/30"
                          >
                            <td className="border-r border-slate-200 bg-slate-50/90 px-2 py-1 text-center font-medium text-slate-400 tabular-nums select-none">
                              {rowIdx + 1}
                            </td>
                            {Array.from({ length: activeMaxCols }, (_, colIdx) => (
                              <td
                                key={colIdx}
                                className="border-r border-slate-200 p-0 align-middle"
                              >
                                <input
                                  type="text"
                                  value={row.cells[colIdx] ?? ''}
                                  onChange={(e) =>
                                    handleCellChange(rowIdx, colIdx, e.target.value)
                                  }
                                  aria-label={`Dòng ${rowIdx + 1} Cột ${getExcelColumnLetter(colIdx)}`}
                                  className={`w-full bg-transparent px-2.5 py-2 text-xs text-slate-800 focus:bg-emerald-50/70 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-500 ${
                                    row.isHeading ? 'font-bold text-slate-900' : ''
                                  }`}
                                />
                              </td>
                            ))}
                            <td className="px-1.5 py-1 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(rowIdx)}
                                title="Xóa dòng này"
                                className="rounded p-1 text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-600 group-hover:text-slate-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                ) : docxMode === 'layout-image' ? (
                  <div className="flex flex-col items-center justify-center p-6">
                    {isLoadingPageImage ? (
                      <div className="flex flex-col items-center py-12 text-slate-500">
                        <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
                        <p className="mt-2 text-xs font-medium">
                          Đang dựng bản xem trước trang ảnh {activePage.pageNumber}...
                        </p>
                      </div>
                    ) : pageImagePreviewUrl ? (
                      <div className="w-full max-w-2xl">
                        <div className="mb-3 flex items-center justify-center gap-2 text-xs text-slate-500">
                          <ImageIcon className="h-3.5 w-3.5 text-blue-600" />
                          <span>
                            Trang {activePage.pageNumber} sẽ được nhúng nguyên bố cục ảnh độ nét
                            cao (2x) vào tệp Word (.docx)
                          </span>
                        </div>
                        <img
                          src={pageImagePreviewUrl}
                          alt={`Xem trước Trang ${activePage.pageNumber}`}
                          className="mx-auto max-h-[410px] w-auto rounded-lg border border-slate-200 bg-white shadow-md"
                        />
                      </div>
                    ) : (
                      <p className="py-10 text-xs text-slate-500">
                        Không thể hiển thị ảnh xem trước cho trang này.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="p-5 sm:p-7">
                    <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
                      {wordPreviewBlocks.length === 0 ? (
                        <p className="py-8 text-center text-sm text-slate-500">
                          Không có nội dung văn bản trích xuất được ở Trang{' '}
                          {activePage.pageNumber}.
                        </p>
                      ) : (
                        <div className="space-y-3.5">
                          {wordPreviewBlocks.map((block, bIdx) => {
                            if (block.type === 'heading') {
                              return block.large ? (
                                <h3
                                  key={bIdx}
                                  className="text-lg font-extrabold text-slate-900 pt-1"
                                >
                                  {block.text}
                                </h3>
                              ) : (
                                <h4
                                  key={bIdx}
                                  className="text-base font-bold text-blue-900 pt-1"
                                >
                                  {block.text}
                                </h4>
                              );
                            }

                            if (block.type === 'paragraph') {
                              return (
                                <p
                                  key={bIdx}
                                  className="text-sm leading-relaxed text-slate-700"
                                >
                                  {block.text}
                                </p>
                              );
                            }

                            const cols = Math.max(
                              1,
                              ...block.rows.map((r) => r.cells.length),
                            );
                            return (
                              <div
                                key={bIdx}
                                className="overflow-x-auto rounded-lg border border-slate-200 my-3"
                              >
                                <table className="w-full border-collapse text-xs">
                                  <tbody>
                                    {block.rows.map((row, rIdx) => {
                                      const isHeader = rIdx === 0 && block.rows.length >= 2;
                                      return (
                                        <tr
                                          key={rIdx}
                                          className={
                                            isHeader
                                              ? 'bg-blue-50 font-bold text-blue-950'
                                              : 'odd:bg-white even:bg-slate-50/50 text-slate-800'
                                          }
                                        >
                                          {Array.from({ length: cols }, (_, cIdx) => (
                                            <td
                                              key={cIdx}
                                              className="border border-slate-200 px-3 py-2"
                                            >
                                              {row.cells[cIdx] ?? ''}
                                            </td>
                                          ))}
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Action Bar */}
          {pages.length > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="text-xs text-slate-600">
                <p className="font-semibold text-slate-900">
                  Sẵn sàng xuất tệp {isExcel ? 'Excel (.xlsx)' : 'Word (.docx)'}
                </p>
                <p className="mt-0.5">
                  {isExcel
                    ? excelMode === 'per-page'
                      ? `Tạo ${pages.length} sheet riêng biệt (Trang_1...Trang_${pages.length})${isEdited ? ' • Bao gồm nội dung bạn đã chỉnh sửa' : ''}.`
                      : `Gộp ${pages.length} trang vào 1 sheet Tong_Hop${isEdited ? ' • Bao gồm nội dung bạn đã chỉnh sửa' : ''}.`
                    : docxMode === 'editable'
                      ? `Tái tạo tiêu đề, đoạn văn và bảng Word chuẩn cho ${pages.length} trang.`
                      : `Nhúng ${pages.length} trang ảnh độ nét cao vào tài liệu Word${includeTextAppendix ? ' + phụ lục văn bản' : ''}.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {onOpenInEditor && (
                  <button
                    type="button"
                    onClick={() => onOpenInEditor(file)}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="h-4 w-4 text-blue-600" />
                    <span>Chỉnh sửa file này trong Trình sửa PDF</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExport}
                  disabled={isExporting || isProcessing}
                  className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-sm transition-all disabled:opacity-60 cursor-pointer ${
                    isExcel
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {isExporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span>
                    {isExcel ? 'Tải xuống Excel (.xlsx)' : 'Tải xuống Word (.docx)'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Post-download thank-you nudge */}
          {lastDownloadedFile && (
            <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-blue-50/70 p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div className="text-sm">
                  <p className="font-bold text-slate-900">
                    Đã tải xuống{' '}
                    <span className="text-emerald-700">{lastDownloadedFile}</span> thành công!
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    VietPDF Studio hoàn toàn miễn phí, không quảng cáo và xử lý 100% cục bộ. Nếu
                    công cụ giúp tiết kiệm thời gian của bạn, hãy ủng hộ tác giả một ly cà phê
                    nhé!
                  </p>
                </div>
              </div>
              {onOpenDonate && (
                <button
                  type="button"
                  onClick={onOpenDonate}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-amber-600 cursor-pointer"
                >
                  <Coffee className="h-4 w-4" />
                  <span>Ủng hộ dự án ☕</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default ConvertPage;
