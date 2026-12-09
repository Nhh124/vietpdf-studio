import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Coffee,
  Crop,
  Download,
  FileArchive,
  FileImage,
  FileKey2,
  FilePlus2,
  FileSearch,
  FileStack,
  FileText,
  GitCompareArrows,
  Hash,
  ImagePlus,
  Loader2,
  Lock,
  Minimize2,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type {
  HeaderFooterBatesOptions,
  PdfComparePageResult,
  PdfMetadataFields,
  PdfProToolId,
} from '../types';
import { downloadBlob } from '../services/pdfSetup';
import { getPdfPageCount } from '../services/pdfConverter';
import {
  applyHeaderFooterBates,
  compareTwoPdfFiles,
  compressPdfFile,
  cropPdfPages,
  exportPdfToImages,
  imagesToPdf,
  makeSearchableOcrPdf,
  mergePdfFiles,
  protectPdfWithPassword,
  readPdfMetadata,
  splitPdfFile,
  unlockPasswordPdf,
  updateOrSanitizePdfMetadata,
  type CompressLevel,
  type CompressPdfResult,
  type ImagesToPdfOrientation,
  type ImagesToPdfPageSize,
  type RenderedPdfImagePage,
  type SplitPdfMode,
  type SplitPdfResult,
} from '../services/pdfProTools';

export interface PdfProToolsPageProps {
  initialTool?: PdfProToolId;
  onToolChange?: (tool: PdfProToolId) => void;
  onOpenDonate?: () => void;
}

interface ToolDef {
  id: PdfProToolId;
  label: string;
  shortLabel: string;
  group: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}

const PRO_TOOLS: ToolDef[] = [
  {
    id: 'merge',
    label: 'Gộp nhiều PDF',
    shortLabel: 'Gộp PDF',
    group: 'Tổ chức trang',
    desc: 'Ghép nhiều file PDF thành 1 tài liệu duy nhất, tùy chọn khoảng trang cho từng file.',
    icon: FileStack,
    accent: 'text-blue-600 bg-blue-50',
  },
  {
    id: 'split',
    label: 'Tách PDF (ZIP)',
    shortLabel: 'Tách PDF',
    group: 'Tổ chức trang',
    desc: 'Tách theo khoảng trang tùy chỉnh, tách đều mỗi N trang hoặc tách lẻ từng trang ra file ZIP.',
    icon: Scissors,
    accent: 'text-indigo-600 bg-indigo-50',
  },
  {
    id: 'compress',
    label: 'Nén & Tối ưu PDF',
    shortLabel: 'Nén PDF',
    group: 'Chuyển đổi & Tối ưu',
    desc: 'Giảm 50–85% dung lượng PDF để gửi Email/Zalo nhanh, hỗ trợ chế độ đen trắng tiết kiệm tối đa.',
    icon: Minimize2,
    accent: 'text-emerald-600 bg-emerald-50',
  },
  {
    id: 'img-to-pdf',
    label: 'Ảnh → PDF',
    shortLabel: 'Ảnh → PDF',
    group: 'Chuyển đổi & Tối ưu',
    desc: 'Ghép nhiều ảnh PNG, JPG, WebP thành 1 file PDF chuẩn khổ A4, Letter hoặc khớp ảnh.',
    icon: ImagePlus,
    accent: 'text-teal-600 bg-teal-50',
  },
  {
    id: 'pdf-to-img',
    label: 'PDF → Hình ảnh',
    shortLabel: 'PDF → Ảnh',
    group: 'Chuyển đổi & Tối ưu',
    desc: 'Xuất các trang PDF sang ảnh PNG/JPG sắc nét 150–300 DPI và tải trọn bộ dưới dạng ZIP.',
    icon: FileImage,
    accent: 'text-cyan-600 bg-cyan-50',
  },
  {
    id: 'searchable-ocr',
    label: 'OCR PDF tìm kiếm',
    shortLabel: 'OCR Searchable',
    group: 'Chuyển đổi & Tối ưu',
    desc: 'Nhúng lớp văn bản Tiếng Việt ẩn lên PDF scan để tìm kiếm Ctrl+F và bôi đen copy chữ.',
    icon: FileSearch,
    accent: 'text-violet-600 bg-violet-50',
  },
  {
    id: 'protect',
    label: 'Khóa / Gỡ Mật khẩu',
    shortLabel: 'Mật khẩu PDF',
    group: 'Bảo mật & Đối chiếu',
    desc: 'Mã hóa RC4 128-bit thật (đặt mật khẩu mở file + phân quyền In/Copy/Sửa) hoặc gỡ mật khẩu PDF.',
    icon: FileKey2,
    accent: 'text-rose-600 bg-rose-50',
  },
  {
    id: 'compare',
    label: 'So sánh 2 file PDF',
    shortLabel: 'So sánh PDF',
    group: 'Bảo mật & Đối chiếu',
    desc: 'Đối chiếu trực quan Bản cũ vs Bản mới: tô đỏ điểm bị xóa, tô xanh điểm thêm mới + diff từng dòng.',
    icon: GitCompareArrows,
    accent: 'text-amber-600 bg-amber-50',
  },
  {
    id: 'bates-header',
    label: 'Đầu/Chân trang & Bates',
    shortLabel: 'Header & Bates',
    group: 'Xuất bản & Chuẩn hóa',
    desc: 'Chèn 6 vị trí Đầu/Chân trang, ngày lập, số trang và đánh số hồ sơ Bates (VD: HS-000001).',
    icon: Hash,
    accent: 'text-sky-600 bg-sky-50',
  },
  {
    id: 'crop-meta',
    label: 'Cắt lề & Xóa Metadata',
    shortLabel: 'Cắt lề & Meta',
    group: 'Xuất bản & Chuẩn hóa',
    desc: 'Cắt gọn lề trắng thừa (mm) và xem, chỉnh sửa hoặc xóa sạch siêu dữ liệu tác giả ẩn (Sanitize).',
    icon: Crop,
    accent: 'text-slate-700 bg-slate-100',
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PdfProToolsPage({
  initialTool = 'merge',
  onToolChange,
  onOpenDonate,
}: PdfProToolsPageProps) {
  const [activeTool, setActiveTool] = useState<PdfProToolId>(initialTool);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setActiveTool(initialTool);
    setBanner(null);
    setProgress(null);
  }, [initialTool]);

  const selectTool = (id: PdfProToolId) => {
    setActiveTool(id);
    setBanner(null);
    setProgress(null);
    onToolChange?.(id);
  };

  // ==================== 1. MERGE STATE ====================
  const [mergeItems, setMergeItems] = useState<
    Array<{ id: string; file: File; pageCount: number; pageRange: string }>
  >([]);

  const handleAddMergeFiles = async (files: FileList | null) => {
    if (!files) return;
    const pdfs = Array.from(files).filter((f) => f.name.toLowerCase().endsWith('.pdf'));
    const next: Array<{ id: string; file: File; pageCount: number; pageRange: string }> = [];
    for (const f of pdfs) {
      let count = 0;
      try {
        count = await getPdfPageCount(f);
      } catch {
        count = 0;
      }
      next.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        pageCount: count,
        pageRange: '',
      });
    }
    setMergeItems((prev) => [...prev, ...next]);
    setBanner(null);
  };

  const handleRunMerge = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await mergePdfFiles(
        mergeItems.map((it) => ({ file: it.file, pageRange: it.pageRange })),
        (pct, msg) => setProgress({ pct, msg })
      );
      downloadBlob(res.blob, `VietPDF-Gop-${mergeItems.length}-file.pdf`);
      setBanner({
        type: 'success',
        text: `Đã gộp thành công ${res.totalPages} trang từ ${mergeItems.length} file PDF!`,
      });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi gộp PDF.' });
    } finally {
      setBusy(false);
    }
  };

  // ==================== 2. SPLIT STATE ====================
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [splitPageCount, setSplitPageCount] = useState<number>(0);
  const [splitMode, setSplitMode] = useState<SplitPdfMode>('ranges');
  const [splitRangesSpec, setSplitRangesSpec] = useState('1-2; 3-5');
  const [splitPagesPerPart, setSplitPagesPerPart] = useState(2);
  const [splitResult, setSplitResult] = useState<SplitPdfResult | null>(null);

  const handlePickSplitFile = async (f: File | null) => {
    setSplitFile(f);
    setSplitResult(null);
    setBanner(null);
    if (!f) return setSplitPageCount(0);
    try {
      const c = await getPdfPageCount(f);
      setSplitPageCount(c);
      if (c >= 4) setSplitRangesSpec(`1-${Math.floor(c / 2)}; ${Math.floor(c / 2) + 1}-${c}`);
      else if (c >= 2) setSplitRangesSpec(`1; 2-${c}`);
      else setSplitRangesSpec('1');
    } catch {
      setSplitPageCount(0);
    }
  };

  const handleRunSplit = async () => {
    if (!splitFile) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await splitPdfFile(
        splitFile,
        splitMode,
        { rangesSpec: splitRangesSpec, pagesPerPart: splitPagesPerPart },
        (pct, msg) => setProgress({ pct, msg })
      );
      setSplitResult(res);
      downloadBlob(res.blob, res.fileName);
      setBanner({
        type: 'success',
        text: `Đã tách thành công ${res.parts.length} file PDF${res.isZip ? ' (đóng gói .zip)' : ''}!`,
      });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi tách PDF.' });
    } finally {
      setBusy(false);
    }
  };

  // ==================== 3. COMPRESS STATE ====================
  const [compressFile, setCompressFile] = useState<File | null>(null);
  const [compressLevel, setCompressLevel] = useState<CompressLevel>('balanced');
  const [compressGrayscale, setCompressGrayscale] = useState(false);
  const [compressResult, setCompressResult] = useState<CompressPdfResult | null>(null);

  const handleRunCompress = async () => {
    if (!compressFile) return;
    setBusy(true);
    setBanner(null);
    setCompressResult(null);
    try {
      const res = await compressPdfFile(
        compressFile,
        compressLevel,
        compressGrayscale,
        (pct, msg) => setProgress({ pct, msg })
      );
      setCompressResult(res);
      const outName = `${compressFile.name.replace(/\.pdf$/i, '')}-da-nen.pdf`;
      downloadBlob(res.blob, outName);
      setBanner({
        type: 'success',
        text: `Nén xong (${res.pageCount} trang): ${formatBytes(res.originalBytes)} → ${formatBytes(res.compressedBytes)} (${res.savedPercent >= 0 ? `giảm ${res.savedPercent}%` : 'đã tối ưu tối đa'})!`,
      });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi nén PDF.' });
    } finally {
      setBusy(false);
    }
  };

  // ==================== 4. IMAGES → PDF STATE ====================
  const [imgFiles, setImgFiles] = useState<Array<{ id: string; file: File; previewUrl: string }>>([]);
  const [imgPageSize, setImgPageSize] = useState<ImagesToPdfPageSize>('a4');
  const [imgOrientation, setImgOrientation] = useState<ImagesToPdfOrientation>('auto');
  const [imgMarginMm, setImgMarginMm] = useState(10);

  const handleAddImages = (files: FileList | null) => {
    if (!files) return;
    const valid = Array.from(files).filter((f) => f.type.startsWith('image/'));
    const mapped = valid.map((f) => ({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file: f,
      previewUrl: URL.createObjectURL(f),
    }));
    setImgFiles((prev) => [...prev, ...mapped]);
    setBanner(null);
  };

  const handleRunImagesToPdf = async () => {
    if (imgFiles.length === 0) return;
    setBusy(true);
    setBanner(null);
    try {
      const blob = await imagesToPdf(
        imgFiles.map((x) => x.file),
        { pageSize: imgPageSize, orientation: imgOrientation, marginMm: imgMarginMm },
        (pct, msg) => setProgress({ pct, msg })
      );
      downloadBlob(blob, `VietPDF-Ghep-${imgFiles.length}-anh.pdf`);
      setBanner({ type: 'success', text: `Đã tạo PDF hoàn chỉnh từ ${imgFiles.length} hình ảnh!` });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi chuyển ảnh sang PDF.' });
    } finally {
      setBusy(false);
    }
  };

  // ==================== 5. PDF → IMAGES STATE ====================
  const [p2iFile, setP2iFile] = useState<File | null>(null);
  const [p2iFormat, setP2iFormat] = useState<'png' | 'jpeg'>('png');
  const [p2iDpi, setP2iDpi] = useState<150 | 200 | 300>(200);
  const [p2iRange, setP2iRange] = useState('');
  const [p2iResult, setP2iResult] = useState<{
    pages: RenderedPdfImagePage[];
    zipBlob: Blob;
    zipFileName: string;
  } | null>(null);

  const handleRunPdfToImages = async () => {
    if (!p2iFile) return;
    setBusy(true);
    setBanner(null);
    setP2iResult(null);
    try {
      const res = await exportPdfToImages(
        p2iFile,
        { format: p2iFormat, dpi: p2iDpi, pageRange: p2iRange },
        (pct, msg) => setProgress({ pct, msg })
      );
      setP2iResult(res);
      setBanner({
        type: 'success',
        text: `Đã xuất ${res.pages.length} ảnh ${p2iFormat.toUpperCase()} (${p2iDpi} DPI). Bấm "Tải ZIP" hoặc tải từng ảnh bên dưới!`,
      });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi xuất PDF sang ảnh.' });
    } finally {
      setBusy(false);
    }
  };

  // ==================== 6. PROTECT / UNLOCK STATE ====================
  const [secTab, setSecTab] = useState<'lock' | 'unlock'>('lock');
  const [secFile, setSecFile] = useState<File | null>(null);
  const [userPw, setUserPw] = useState('');
  const [ownerPw, setOwnerPw] = useState('');
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(false);
  const [allowModifying, setAllowModifying] = useState(false);
  const [allowFillingForms, setAllowFillingForms] = useState(true);
  const [unlockPw, setUnlockPw] = useState('');

  const handleRunSecurity = async () => {
    if (!secFile) return;
    setBusy(true);
    setBanner(null);
    try {
      if (secTab === 'lock') {
        const blob = await protectPdfWithPassword(secFile, {
          userPassword: userPw,
          ownerPassword: ownerPw,
          allowPrinting,
          allowCopying,
          allowModifying,
          allowFillingForms,
        });
        const outName = `${secFile.name.replace(/\.pdf$/i, '')}-bao-mat.pdf`;
        downloadBlob(blob, outName);
        setBanner({
          type: 'success',
          text: `Đã mã hóa RC4 128-bit & khóa mật khẩu thành công "${outName}"!`,
        });
      } else {
        const res = await unlockPasswordPdf(secFile, unlockPw, (pct, msg) =>
          setProgress({ pct, msg })
        );
        const outName = `${secFile.name.replace(/\.pdf$/i, '')}-da-mo-khoa.pdf`;
        downloadBlob(res.blob, outName);
        setBanner({
          type: 'success',
          text: `Đã gỡ mật khẩu thành công "${outName}" (${res.pageCount} trang, giữ nguyên tìm kiếm chữ)!`,
        });
      }
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi bảo mật PDF.' });
    } finally {
      setBusy(false);
    }
  };

  // ==================== 7. SEARCHABLE OCR PDF STATE ====================
  const [ocrFile, setOcrFile] = useState<File | null>(null);
  const [ocrRange, setOcrRange] = useState('');

  const handleRunSearchableOcr = async () => {
    if (!ocrFile) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await makeSearchableOcrPdf(ocrFile, ocrRange, (pct, msg) =>
        setProgress({ pct, msg })
      );
      const outName = `${ocrFile.name.replace(/\.pdf$/i, '')}-searchable-OCR.pdf`;
      downloadBlob(res.blob, outName);
      setBanner({
        type: 'success',
        text: `Hoàn tất OCR (${res.processedPages} trang, nhúng ${res.totalWords.toLocaleString('vi-VN')} từ tìm kiếm Ctrl+F)!`,
      });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi OCR PDF.' });
    } finally {
      setBusy(false);
    }
  };

  // ==================== 8. COMPARE 2 PDFs STATE ====================
  const [cmpFileA, setCmpFileA] = useState<File | null>(null);
  const [cmpFileB, setCmpFileB] = useState<File | null>(null);
  const [cmpResults, setCmpResults] = useState<PdfComparePageResult[]>([]);
  const [cmpActivePage, setCmpActivePage] = useState(0);

  const handleRunCompare = async () => {
    if (!cmpFileA || !cmpFileB) return;
    setBusy(true);
    setBanner(null);
    setCmpResults([]);
    try {
      const res = await compareTwoPdfFiles(cmpFileA, cmpFileB, 20, (pct, msg) =>
        setProgress({ pct, msg })
      );
      setCmpResults(res.pages);
      setCmpActivePage(0);
      const changedPages = res.pages.filter((p) => p.diffPercent > 0.05).length;
      setBanner({
        type: 'success',
        text: `Đã so sánh ${res.pages.length} trang (Bản cũ ${res.totalA} tr. vs Bản mới ${res.totalB} tr.) — phát hiện khác biệt trên ${changedPages} trang!`,
      });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi so sánh 2 PDF.' });
    } finally {
      setBusy(false);
    }
  };

  // ==================== 9. HEADER/FOOTER & BATES STATE ====================
  const [batesFile, setBatesFile] = useState<File | null>(null);
  const [batesOpts, setBatesOpts] = useState<HeaderFooterBatesOptions>({
    topLeft: 'TÀI LIỆU LƯU HÀNH NỘI BỘ',
    topCenter: '',
    topRight: 'Ngày in: {date}',
    bottomLeft: 'Mã hồ sơ: {bates}',
    bottomCenter: '',
    bottomRight: 'Trang {page} / {total}',
    batesPrefix: 'HS-',
    batesStart: 1,
    batesDigits: 6,
    fontSize: 9.5,
    color: '#334155',
    marginMm: 10,
    pageRange: '',
  });

  const handleRunBates = async () => {
    if (!batesFile) return;
    setBusy(true);
    setBanner(null);
    try {
      const blob = await applyHeaderFooterBates(batesFile, batesOpts);
      const outName = `${batesFile.name.replace(/\.pdf$/i, '')}-bates-header.pdf`;
      downloadBlob(blob, outName);
      setBanner({
        type: 'success',
        text: `Đã chèn Đầu/Chân trang & Số Bates thành công vào "${outName}"!`,
      });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi đóng Header/Bates.' });
    } finally {
      setBusy(false);
    }
  };

  // ==================== 10. CROP & METADATA STATE ====================
  const [cmFile, setCmFile] = useState<File | null>(null);
  const [cmSubTab, setCmSubTab] = useState<'crop' | 'meta'>('crop');
  const [cropTop, setCropTop] = useState(10);
  const [cropRight, setCropRight] = useState(10);
  const [cropBottom, setCropBottom] = useState(10);
  const [cropLeft, setCropLeft] = useState(10);
  const [cropRange, setCropRange] = useState('');
  const [metaFields, setMetaFields] = useState<PdfMetadataFields>({
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: '',
  });
  const [metaInfo, setMetaInfo] = useState<{ pageCount: number; fileSizeBytes: number } | null>(
    null
  );

  const handlePickCropMetaFile = async (f: File | null) => {
    setCmFile(f);
    setBanner(null);
    if (!f) {
      setMetaInfo(null);
      return;
    }
    try {
      const info = await readPdfMetadata(f);
      setMetaFields(info.metadata);
      setMetaInfo({ pageCount: info.pageCount, fileSizeBytes: info.fileSizeBytes });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Không đọc được metadata PDF.' });
    }
  };

  const handleRunCrop = async () => {
    if (!cmFile) return;
    setBusy(true);
    setBanner(null);
    try {
      const blob = await cropPdfPages(cmFile, {
        top: cropTop,
        right: cropRight,
        bottom: cropBottom,
        left: cropLeft,
        pageRange: cropRange,
      });
      const outName = `${cmFile.name.replace(/\.pdf$/i, '')}-da-cat-le.pdf`;
      downloadBlob(blob, outName);
      setBanner({ type: 'success', text: `Đã cắt lề PDF thành công "${outName}"!` });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi cắt lề PDF.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRunMetadata = async (sanitizeAll: boolean) => {
    if (!cmFile) return;
    setBusy(true);
    setBanner(null);
    try {
      const blob = await updateOrSanitizePdfMetadata(cmFile, metaFields, sanitizeAll);
      const outName = sanitizeAll
        ? `${cmFile.name.replace(/\.pdf$/i, '')}-sach-metadata.pdf`
        : `${cmFile.name.replace(/\.pdf$/i, '')}-cap-nhat-meta.pdf`;
      downloadBlob(blob, outName);
      if (sanitizeAll) {
        setMetaFields({ title: '', author: '', subject: '', keywords: '', creator: '', producer: '' });
      }
      setBanner({
        type: 'success',
        text: sanitizeAll
          ? `Đã xóa sạch toàn bộ siêu dữ liệu ẩn (Sanitize) và tải về "${outName}"!`
          : `Đã cập nhật thuộc tính Metadata và tải về "${outName}"!`,
      });
    } catch (e) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Lỗi cập nhật Metadata.' });
    } finally {
      setBusy(false);
    }
  };

  const currentToolDef = PRO_TOOLS.find((t) => t.id === activeTool) ?? PRO_TOOLS[0];
  const groups = ['Tổ chức trang', 'Chuyển đổi & Tối ưu', 'Bảo mật & Đối chiếu', 'Xuất bản & Chuẩn hóa'];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 lg:pr-10">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200/80 text-indigo-700 text-xs font-bold mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            Bộ công cụ chuẩn Foxit PhantomPDF Premium • 100% Miễn phí &amp; Cục bộ
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Hộp Công Cụ PDF Pro (10 Chức Năng)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Gộp, tách, nén dung lượng, khóa mật khẩu RC4-128, OCR tìm kiếm, so sánh 2 bản PDF, đánh số Bates &amp; xóa siêu dữ liệu ẩn ngay trên trình duyệt.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs font-semibold shrink-0 self-start md:self-center">
          <Lock className="w-4 h-4 text-emerald-600" />
          <span>Zero-Upload • 0 byte gửi lên server</span>
        </div>
      </div>

      {/* Mobile horizontal tool picker */}
      <div className="lg:hidden mb-4 flex gap-2 overflow-x-auto pb-2">
        {PRO_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => selectTool(tool.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition cursor-pointer ${
                active
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tool.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Main Layout: Left Sidebar + Right Tool Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block lg:col-span-3 rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-2xs sticky top-20 space-y-4">
          {groups.map((grp) => (
            <div key={grp}>
              <div className="px-2.5 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {grp}
              </div>
              <div className="space-y-1">
                {PRO_TOOLS.filter((t) => t.group === grp).map((tool) => {
                  const Icon = tool.icon;
                  const active = activeTool === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => selectTool(tool.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-slate-100/90'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          active ? 'bg-white/20 text-white' : tool.accent
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="truncate">{tool.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        {/* Right Workspace Panel */}
        <section className="lg:col-span-9 rounded-2xl bg-white border border-slate-200/90 shadow-xs p-5 sm:p-7 space-y-6">
          {/* Active Tool Header */}
          <div className="flex items-start gap-3.5 pb-5 border-b border-slate-100">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${currentToolDef.accent}`}
            >
              <currentToolDef.icon className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">{currentToolDef.label}</h2>
              <p className="mt-1 text-sm text-slate-600">{currentToolDef.desc}</p>
            </div>
          </div>

          {/* Progress Bar */}
          {busy && progress && (
            <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-blue-800">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {progress.msg}
                </span>
                <span>{progress.pct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-blue-100 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${progress.pct}%` }}
                />
              </div>
            </div>
          )}

          {/* Status Banner */}
          {banner && (
            <div
              className={`rounded-xl border px-4 py-3 text-sm font-medium flex flex-wrap items-center justify-between gap-2 ${
                banner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {banner.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                {banner.text}
              </span>
              {banner.type === 'success' && onOpenDonate && (
                <button
                  type="button"
                  onClick={onOpenDonate}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                >
                  <Coffee className="w-3.5 h-3.5" />
                  Ủng hộ VietPDF ☕
                </button>
              )}
            </div>
          )}

          {/* ==================== TOOL 1: MERGE PDF ==================== */}
          {activeTool === 'merge' && (
            <div className="space-y-5">
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/30 p-8 cursor-pointer transition">
                <FilePlus2 className="w-9 h-9 text-blue-600 mb-2" />
                <span className="text-sm font-bold text-slate-800">
                  Chọn nhiều file PDF để gộp (hỗ trợ thêm nhiều lần)
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Tất cả tệp PDF được ghép nối cục bộ ngay trên trình duyệt
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  onChange={(e) => {
                    handleAddMergeFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              {mergeItems.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Thứ tự ghép nối ({mergeItems.length} file)
                  </div>
                  {mergeItems.map((it, idx) => (
                    <div
                      key={it.id}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <span className="w-6 h-6 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="flex-1 min-w-[160px]">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {it.file.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {it.pageCount > 0 ? `${it.pageCount} trang` : 'PDF'} • {formatBytes(it.file.size)}
                        </div>
                      </div>
                      <input
                        type="text"
                        value={it.pageRange}
                        onChange={(e) => {
                          const v = e.target.value;
                          setMergeItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, pageRange: v } : x))
                          );
                        }}
                        placeholder="Tất cả (VD: 1-3, 5)"
                        className="w-36 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        title="Để trống để lấy toàn bộ trang, hoặc nhập VD: 1-3, 5"
                      />
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setMergeItems((prev) => {
                              const arr = [...prev];
                              [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                              return arr;
                            })
                          }
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                          title="Đưa lên"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === mergeItems.length - 1}
                          onClick={() =>
                            setMergeItems((prev) => {
                              const arr = [...prev];
                              [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
                              return arr;
                            })
                          }
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                          title="Đưa xuống"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setMergeItems((prev) => prev.filter((x) => x.id !== it.id))}
                          className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Xóa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="pt-2 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setMergeItems([])}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Xóa danh sách
                    </button>
                    <button
                      type="button"
                      disabled={busy || mergeItems.length < 1}
                      onClick={handleRunMerge}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                      <span>Gộp &amp; Tải PDF ngay</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== TOOL 2: SPLIT PDF ==================== */}
          {activeTool === 'split' && (
            <div className="space-y-5">
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/30 p-7 cursor-pointer transition">
                <Upload className="w-8 h-8 text-indigo-600 mb-2" />
                <span className="text-sm font-bold text-slate-800">
                  {splitFile ? `${splitFile.name} (${splitPageCount} trang)` : 'Chọn file PDF cần tách'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => handlePickSplitFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>

              {splitFile && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: 'ranges', title: 'Theo khoảng trang', sub: 'VD: 1-3; 4-6; 7-10' },
                        { id: 'fixed', title: 'Tách đều mỗi N trang', sub: 'Tự chia thành nhiều phần' },
                        { id: 'single', title: 'Tách lẻ từng trang', sub: 'Mỗi trang 1 file (.zip)' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSplitMode(m.id)}
                        className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                          splitMode === m.id
                            ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-sm font-bold text-slate-900">{m.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{m.sub}</div>
                      </button>
                    ))}
                  </div>

                  {splitMode === 'ranges' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Các khoảng trang cần tách (ngăn cách mỗi file đầu ra bằng dấu chấm phẩy <code>;</code>):
                      </label>
                      <input
                        type="text"
                        value={splitRangesSpec}
                        onChange={(e) => setSplitRangesSpec(e.target.value)}
                        placeholder="VD: 1-3; 4-6; 7, 9-10"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  )}

                  {splitMode === 'fixed' && (
                    <div className="flex items-center gap-3">
                      <label className="text-sm font-semibold text-slate-700">Số trang mỗi tệp:</label>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, splitPageCount)}
                        value={splitPagesPerPart}
                        onChange={(e) => setSplitPagesPerPart(Number(e.target.value) || 1)}
                        className="w-24 px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                      />
                      <span className="text-xs text-slate-500">
                        (Dự kiến tách ra {Math.ceil(splitPageCount / Math.max(1, splitPagesPerPart))} file)
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRunSplit}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scissors className="w-4 h-4" />}
                    <span>Tách PDF &amp; Tải về</span>
                  </button>

                  {splitResult && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                      <div className="text-xs font-bold uppercase text-slate-500">
                        Các tệp đã tách ({splitResult.parts.length})
                      </div>
                      <ul className="space-y-1 text-xs text-slate-700">
                        {splitResult.parts.map((pt) => (
                          <li key={pt.name} className="flex justify-between gap-2">
                            <span className="font-mono font-semibold truncate">{pt.name}</span>
                            <span className="text-slate-500 shrink-0">
                              {pt.pageCount} trang ({pt.pagesLabel})
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ==================== TOOL 3: COMPRESS PDF ==================== */}
          {activeTool === 'compress' && (
            <div className="space-y-5">
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/30 p-7 cursor-pointer transition">
                <Upload className="w-8 h-8 text-emerald-600 mb-2" />
                <span className="text-sm font-bold text-slate-800">
                  {compressFile
                    ? `${compressFile.name} (${formatBytes(compressFile.size)})`
                    : 'Chọn file PDF cần nén giảm dung lượng'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    setCompressFile(e.target.files?.[0] ?? null);
                    setCompressResult(null);
                  }}
                  className="hidden"
                />
              </label>

              {compressFile && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: 'high-quality', title: 'Nén nhẹ (In ấn)', sub: 'Rất nét (~180 DPI), giảm vừa' },
                        { id: 'balanced', title: 'Cân bằng (Khuyên dùng)', sub: 'Đẹp & gọn (~130 DPI), giảm 40–70%' },
                        { id: 'maximum', title: 'Nén mạnh (Email / Zalo)', sub: 'Siêu nhẹ (~96 DPI), giảm tới 85%' },
                      ] as const
                    ).map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => setCompressLevel(lvl.id)}
                        className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                          compressLevel === lvl.id
                            ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-sm font-bold text-slate-900">{lvl.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{lvl.sub}</div>
                      </button>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={compressGrayscale}
                      onChange={(e) => setCompressGrayscale(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                    />
                    <span>Chuyển sang thang xám Đen-Trắng (Grayscale) để giảm thêm dung lượng</span>
                  </label>

                  <div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRunCompress}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Minimize2 className="w-4 h-4" />}
                      <span>Nén PDF &amp; Tải về</span>
                    </button>
                  </div>

                  {compressResult && (
                    <div className="grid grid-cols-3 gap-3 rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 text-center">
                      <div>
                        <div className="text-xs text-slate-500">Dung lượng gốc</div>
                        <div className="text-base font-extrabold text-slate-800">
                          {formatBytes(compressResult.originalBytes)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">Sau khi nén</div>
                        <div className="text-base font-extrabold text-emerald-700">
                          {formatBytes(compressResult.compressedBytes)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">Tiết kiệm</div>
                        <div className="text-base font-extrabold text-emerald-600">
                          {compressResult.savedPercent > 0 ? `-${compressResult.savedPercent}%` : 'Tối ưu'}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ==================== TOOL 4: IMAGES → PDF ==================== */}
          {activeTool === 'img-to-pdf' && (
            <div className="space-y-5">
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 hover:border-teal-400 hover:bg-teal-50/30 p-7 cursor-pointer transition">
                <ImagePlus className="w-8 h-8 text-teal-600 mb-2" />
                <span className="text-sm font-bold text-slate-800">
                  Chọn nhiều ảnh (PNG, JPG, WebP) để ghép thành PDF
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    handleAddImages(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              {imgFiles.length > 0 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Khổ giấy</label>
                      <select
                        value={imgPageSize}
                        onChange={(e) => setImgPageSize(e.target.value as ImagesToPdfPageSize)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <option value="a4">Chuẩn A4 (210 × 297mm)</option>
                        <option value="letter">Letter</option>
                        <option value="fit">Khớp đúng kích thước ảnh</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Chiều trang</label>
                      <select
                        value={imgOrientation}
                        onChange={(e) => setImgOrientation(e.target.value as ImagesToPdfOrientation)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <option value="auto">Tự động theo từng ảnh</option>
                        <option value="portrait">Luôn Dọc (Portrait)</option>
                        <option value="landscape">Luôn Ngang (Landscape)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Lề trang: {imgMarginMm}mm
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={25}
                        step={5}
                        value={imgMarginMm}
                        onChange={(e) => setImgMarginMm(Number(e.target.value))}
                        className="w-full accent-teal-600 mt-1"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {imgFiles.map((item, idx) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-white p-2 space-y-1.5"
                      >
                        <div className="relative h-28 bg-slate-100 rounded-lg overflow-hidden flex items-center justify-center">
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="max-h-full max-w-full object-contain"
                          />
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-bold">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => setImgFiles((prev) => prev.filter((x) => x.id !== item.id))}
                            className="absolute top-1 right-1 p-1 rounded bg-red-600/90 text-white cursor-pointer"
                            title="Xóa ảnh"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="text-[11px] font-medium text-slate-700 truncate">
                          {item.file.name}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setImgFiles([])}
                      className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Xóa hết
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRunImagesToPdf}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                      <span>Tạo &amp; Tải PDF ({imgFiles.length} ảnh)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== TOOL 5: PDF → IMAGES ==================== */}
          {activeTool === 'pdf-to-img' && (
            <div className="space-y-5">
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 hover:border-cyan-400 hover:bg-cyan-50/30 p-7 cursor-pointer transition">
                <FileImage className="w-8 h-8 text-cyan-600 mb-2" />
                <span className="text-sm font-bold text-slate-800">
                  {p2iFile ? p2iFile.name : 'Chọn file PDF để xuất thành ảnh PNG / JPG'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    setP2iFile(e.target.files?.[0] ?? null);
                    setP2iResult(null);
                  }}
                  className="hidden"
                />
              </label>

              {p2iFile && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Định dạng</label>
                      <select
                        value={p2iFormat}
                        onChange={(e) => setP2iFormat(e.target.value as 'png' | 'jpeg')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <option value="png">PNG (Không suy hao nét)</option>
                        <option value="jpeg">JPG (Nhẹ dung lượng)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Độ phân giải</label>
                      <select
                        value={p2iDpi}
                        onChange={(e) => setP2iDpi(Number(e.target.value) as 150 | 200 | 300)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <option value={150}>150 DPI (Xem màn hình nhanh)</option>
                        <option value={200}>200 DPI (Tiêu chuẩn văn phòng)</option>
                        <option value={300}>300 DPI (Siêu nét in ấn)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Khoảng trang (để trống = tất cả)
                      </label>
                      <input
                        type="text"
                        value={p2iRange}
                        onChange={(e) => setP2iRange(e.target.value)}
                        placeholder="VD: 1-3, 5"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRunPdfToImages}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileImage className="w-4 h-4" />}
                    <span>Xuất hình ảnh từ PDF</span>
                  </button>

                  {p2iResult && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase text-slate-500">
                          Đã xuất {p2iResult.pages.length} trang ảnh
                        </span>
                        <button
                          type="button"
                          onClick={() => downloadBlob(p2iResult.zipBlob, p2iResult.zipFileName)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                        >
                          <FileArchive className="w-3.5 h-3.5" />
                          <span>Tải tất cả (.zip)</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {p2iResult.pages.map((pg) => (
                          <div
                            key={pg.pageNumber}
                            className="rounded-xl border border-slate-200 p-2 bg-slate-50 space-y-2"
                          >
                            <img
                              src={pg.dataUrl}
                              alt={`Trang ${pg.pageNumber}`}
                              className="w-full h-36 object-contain bg-white rounded-lg border border-slate-200"
                            />
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-700">Trang {pg.pageNumber}</span>
                              <a
                                href={pg.dataUrl}
                                download={pg.fileName}
                                className="font-bold text-cyan-700 hover:underline"
                              >
                                Tải ảnh
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ==================== TOOL 6: PROTECT / UNLOCK PDF ==================== */}
          {activeTool === 'protect' && (
            <div className="space-y-5">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSecTab('lock')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                    secTab === 'lock' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Đặt mật khẩu &amp; Phân quyền
                </button>
                <button
                  type="button"
                  onClick={() => setSecTab('unlock')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                    secTab === 'unlock' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Gỡ mật khẩu PDF
                </button>
              </div>

              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 hover:border-rose-400 hover:bg-rose-50/30 p-7 cursor-pointer transition">
                <FileKey2 className="w-8 h-8 text-rose-600 mb-2" />
                <span className="text-sm font-bold text-slate-800">
                  {secFile
                    ? secFile.name
                    : secTab === 'lock'
                    ? 'Chọn file PDF cần đặt mật khẩu mã hóa RC4 128-bit'
                    : 'Chọn file PDF đang bị khóa mật khẩu'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setSecFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>

              {secFile && secTab === 'lock' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Mật khẩu mở file (User Password)
                      </label>
                      <input
                        type="password"
                        value={userPw}
                        onChange={(e) => setUserPw(e.target.value)}
                        placeholder="Yêu cầu nhập khi mở PDF (bỏ trống nếu chỉ khóa quyền)"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Mật khẩu chủ sở hữu (Owner Password)
                      </label>
                      <input
                        type="password"
                        value={ownerPw}
                        onChange={(e) => setOwnerPw(e.target.value)}
                        placeholder="Khóa thay đổi quyền (mặc định dùng mật khẩu mở)"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
                    <div className="text-xs font-bold uppercase text-slate-600">
                      Phân quyền sử dụng tài liệu (Permissions)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-medium text-slate-700">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowPrinting}
                          onChange={(e) => setAllowPrinting(e.target.checked)}
                          className="w-4 h-4 rounded text-rose-600"
                        />
                        Cho phép In ấn (Printing)
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowCopying}
                          onChange={(e) => setAllowCopying(e.target.checked)}
                          className="w-4 h-4 rounded text-rose-600"
                        />
                        Cho phép Sao chép văn bản (Copying)
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowModifying}
                          onChange={(e) => setAllowModifying(e.target.checked)}
                          className="w-4 h-4 rounded text-rose-600"
                        />
                        Cho phép Chỉnh sửa nội dung (Modifying)
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowFillingForms}
                          onChange={(e) => setAllowFillingForms(e.target.checked)}
                          className="w-4 h-4 rounded text-rose-600"
                        />
                        Cho phép Điền biểu mẫu &amp; Ký tên
                      </label>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busy || (!userPw.trim() && !ownerPw.trim())}
                    onClick={handleRunSecurity}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                    <span>Mã hóa RC4 128-bit &amp; Tải PDF bảo mật</span>
                  </button>
                </div>
              )}

              {secFile && secTab === 'unlock' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nhập mật khẩu hiện tại của file PDF (để trống nếu file chỉ bị khóa quyền in/copy):
                    </label>
                    <input
                      type="password"
                      value={unlockPw}
                      onChange={(e) => setUnlockPw(e.target.value)}
                      placeholder="Nhập mật khẩu mở file..."
                      className="w-full max-w-md px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRunSecurity}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
                    <span>Gỡ mật khẩu &amp; Tải PDF mới</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ==================== TOOL 7: SEARCHABLE OCR PDF ==================== */}
          {activeTool === 'searchable-ocr' && (
            <div className="space-y-5">
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 hover:border-violet-400 hover:bg-violet-50/30 p-7 cursor-pointer transition">
                <FileSearch className="w-8 h-8 text-violet-600 mb-2" />
                <span className="text-sm font-bold text-slate-800">
                  {ocrFile ? ocrFile.name : 'Chọn file PDF bản scan (ảnh) để tạo lớp chữ tìm kiếm Ctrl+F'}
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Tự động nhận diện chữ Tiếng Việt + Tiếng Anh và nhúng lớp text UTF-8 ẩn chính xác vị trí
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setOcrFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>

              {ocrFile && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Khoảng trang chạy OCR (để trống = toàn bộ trang, VD: 1-5):
                    </label>
                    <input
                      type="text"
                      value={ocrRange}
                      onChange={(e) => setOcrRange(e.target.value)}
                      placeholder="Tất cả các trang"
                      className="w-full max-w-sm px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRunSearchableOcr}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSearch className="w-4 h-4" />}
                    <span>Chạy OCR &amp; Tạo PDF tìm kiếm được</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ==================== TOOL 8: COMPARE 2 PDFs ==================== */}
          {activeTool === 'compare' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-rose-300 bg-rose-50/20 hover:bg-rose-50/50 p-6 cursor-pointer transition">
                  <FileText className="w-7 h-7 text-rose-600 mb-1.5" />
                  <span className="text-xs font-bold uppercase text-rose-700">Bản cũ (Tài liệu A)</span>
                  <span className="text-xs text-slate-600 mt-1 text-center truncate max-w-full">
                    {cmpFileA ? cmpFileA.name : 'Chọn file PDF bản gốc...'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => setCmpFileA(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>

                <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/20 hover:bg-emerald-50/50 p-6 cursor-pointer transition">
                  <FileText className="w-7 h-7 text-emerald-600 mb-1.5" />
                  <span className="text-xs font-bold uppercase text-emerald-700">Bản mới (Tài liệu B)</span>
                  <span className="text-xs text-slate-600 mt-1 text-center truncate max-w-full">
                    {cmpFileB ? cmpFileB.name : 'Chọn file PDF bản sửa đổi...'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => setCmpFileB(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>
              </div>

              <button
                type="button"
                disabled={busy || !cmpFileA || !cmpFileB}
                onClick={handleRunCompare}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitCompareArrows className="w-4 h-4" />}
                <span>So sánh 2 tài liệu ngay</span>
              </button>

              {cmpResults.length > 0 && (() => {
                const cur = cmpResults[cmpActivePage] ?? cmpResults[0];
                return (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {cmpResults.map((r, i) => (
                        <button
                          key={r.pageNumber}
                          type="button"
                          onClick={() => setCmpActivePage(i)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                            i === cmpActivePage
                              ? 'bg-slate-900 text-white border-slate-900'
                              : r.diffPercent > 0.05
                              ? 'bg-amber-50 text-amber-800 border-amber-300'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          Trang {r.pageNumber} ({r.diffPercent}%)
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-red-600 inline-block" />
                        Đỏ: Nội dung bị xóa / có ở bản cũ
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
                        Xanh: Nội dung thêm mới ở bản mới
                      </span>
                      <span className="ml-auto text-slate-800">
                        Khác biệt trang {cur.pageNumber}: <strong>{cur.diffPercent}%</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="rounded-xl border border-slate-200 p-2 bg-slate-50">
                        <div className="text-[11px] font-bold text-rose-700 mb-1.5 text-center">Bản cũ (A)</div>
                        {cur.leftDataUrl ? (
                          <img src={cur.leftDataUrl} alt="Bản cũ" className="w-full rounded border bg-white" />
                        ) : (
                          <div className="h-48 flex items-center justify-center text-xs text-slate-400">Không có trang này</div>
                        )}
                      </div>
                      <div className="rounded-xl border-2 border-amber-400 p-2 bg-amber-50/40">
                        <div className="text-[11px] font-bold text-amber-900 mb-1.5 text-center">
                          Bản chênh lệch (Diff Overlay)
                        </div>
                        {cur.diffDataUrl ? (
                          <img src={cur.diffDataUrl} alt="Diff" className="w-full rounded border bg-white" />
                        ) : (
                          <div className="h-48 flex items-center justify-center text-xs text-slate-500">Trang chỉ tồn tại ở 1 tài liệu</div>
                        )}
                      </div>
                      <div className="rounded-xl border border-slate-200 p-2 bg-slate-50">
                        <div className="text-[11px] font-bold text-emerald-700 mb-1.5 text-center">Bản mới (B)</div>
                        {cur.rightDataUrl ? (
                          <img src={cur.rightDataUrl} alt="Bản mới" className="w-full rounded border bg-white" />
                        ) : (
                          <div className="h-48 flex items-center justify-center text-xs text-slate-400">Không có trang này</div>
                        )}
                      </div>
                    </div>

                    {(cur.removedLines.length > 0 || cur.addedLines.length > 0) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 space-y-1">
                          <div className="font-bold text-rose-800 mb-1">
                            Dòng bị xóa / thay đổi từ bản cũ ({cur.removedLines.length})
                          </div>
                          {cur.removedLines.map((ln, idx) => (
                            <div key={idx} className="font-mono text-rose-900 bg-white/80 rounded px-2 py-1">
                              - {ln}
                            </div>
                          ))}
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-1">
                          <div className="font-bold text-emerald-800 mb-1">
                            Dòng mới thêm / sửa ở bản mới ({cur.addedLines.length})
                          </div>
                          {cur.addedLines.map((ln, idx) => (
                            <div key={idx} className="font-mono text-emerald-900 bg-white/80 rounded px-2 py-1">
                              + {ln}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* ==================== TOOL 9: HEADER/FOOTER & BATES ==================== */}
          {activeTool === 'bates-header' && (
            <div className="space-y-5">
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 hover:border-sky-400 hover:bg-sky-50/30 p-7 cursor-pointer transition">
                <Hash className="w-8 h-8 text-sky-600 mb-2" />
                <span className="text-sm font-bold text-slate-800">
                  {batesFile ? batesFile.name : 'Chọn file PDF để chèn Đầu/Chân trang & Số Bates'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setBatesFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>

              {batesFile && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs text-sky-900">
                    <strong>Mã tự động hỗ trợ:</strong> <code>{'{page}'}</code> (số trang),{' '}
                    <code>{'{total}'}</code> (tổng trang), <code>{'{date}'}</code> (ngày hiện tại),{' '}
                    <code>{'{bates}'}</code> (mã Bates tự tăng, VD:{' '}
                    <code>
                      {batesOpts.batesPrefix}
                      {String(batesOpts.batesStart).padStart(batesOpts.batesDigits, '0')}
                    </code>
                    )
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Đầu trang — Trái</label>
                      <input
                        type="text"
                        value={batesOpts.topLeft}
                        onChange={(e) => setBatesOpts({ ...batesOpts, topLeft: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Đầu trang — Giữa</label>
                      <input
                        type="text"
                        value={batesOpts.topCenter}
                        onChange={(e) => setBatesOpts({ ...batesOpts, topCenter: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Đầu trang — Phải</label>
                      <input
                        type="text"
                        value={batesOpts.topRight}
                        onChange={(e) => setBatesOpts({ ...batesOpts, topRight: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Chân trang — Trái</label>
                      <input
                        type="text"
                        value={batesOpts.bottomLeft}
                        onChange={(e) => setBatesOpts({ ...batesOpts, bottomLeft: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Chân trang — Giữa</label>
                      <input
                        type="text"
                        value={batesOpts.bottomCenter}
                        onChange={(e) => setBatesOpts({ ...batesOpts, bottomCenter: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Chân trang — Phải</label>
                      <input
                        type="text"
                        value={batesOpts.bottomRight}
                        onChange={(e) => setBatesOpts({ ...batesOpts, bottomRight: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tiền tố Bates</label>
                      <input
                        type="text"
                        value={batesOpts.batesPrefix}
                        onChange={(e) => setBatesOpts({ ...batesOpts, batesPrefix: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Số bắt đầu</label>
                      <input
                        type="number"
                        min={0}
                        value={batesOpts.batesStart}
                        onChange={(e) => setBatesOpts({ ...batesOpts, batesStart: Number(e.target.value) || 0 })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Số chữ số</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={batesOpts.batesDigits}
                        onChange={(e) => setBatesOpts({ ...batesOpts, batesDigits: Number(e.target.value) || 6 })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cỡ chữ (pt)</label>
                      <input
                        type="number"
                        min={7}
                        max={24}
                        value={batesOpts.fontSize}
                        onChange={(e) => setBatesOpts({ ...batesOpts, fontSize: Number(e.target.value) || 10 })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Lề (mm) &amp; Màu</label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={4}
                          max={35}
                          value={batesOpts.marginMm}
                          onChange={(e) => setBatesOpts({ ...batesOpts, marginMm: Number(e.target.value) || 10 })}
                          className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                        <input
                          type="color"
                          value={batesOpts.color}
                          onChange={(e) => setBatesOpts({ ...batesOpts, color: e.target.value })}
                          className="h-8 w-10 rounded border border-slate-300 bg-white cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRunBates}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    <span>Đóng Đầu/Chân trang &amp; Số Bates</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ==================== TOOL 10: CROP & METADATA ==================== */}
          {activeTool === 'crop-meta' && (
            <div className="space-y-5">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setCmSubTab('crop')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                    cmSubTab === 'crop' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Cắt lề trang (Crop Pages)
                </button>
                <button
                  type="button"
                  onClick={() => setCmSubTab('meta')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                    cmSubTab === 'meta' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Metadata &amp; Xóa dữ liệu ẩn (Sanitize)
                </button>
              </div>

              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 hover:border-slate-500 hover:bg-slate-50 p-7 cursor-pointer transition">
                <Crop className="w-8 h-8 text-slate-700 mb-2" />
                <span className="text-sm font-bold text-slate-800">
                  {cmFile
                    ? `${cmFile.name}${metaInfo ? ` (${metaInfo.pageCount} trang • ${formatBytes(metaInfo.fileSizeBytes)})` : ''}`
                    : 'Chọn file PDF để cắt lề hoặc kiểm tra / xóa siêu dữ liệu'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => handlePickCropMetaFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>

              {cmFile && cmSubTab === 'crop' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Cắt lề Trên (mm)</label>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        value={cropTop}
                        onChange={(e) => setCropTop(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Cắt lề Phải (mm)</label>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        value={cropRight}
                        onChange={(e) => setCropRight(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Cắt lề Dưới (mm)</label>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        value={cropBottom}
                        onChange={(e) => setCropBottom(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Cắt lề Trái (mm)</label>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        value={cropLeft}
                        onChange={(e) => setCropLeft(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Áp dụng cho khoảng trang (để trống = tất cả các trang):
                    </label>
                    <input
                      type="text"
                      value={cropRange}
                      onChange={(e) => setCropRange(e.target.value)}
                      placeholder="VD: 1-5"
                      className="w-full max-w-xs px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRunCrop}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crop className="w-4 h-4" />}
                    <span>Cắt lề &amp; Tải PDF</span>
                  </button>
                </div>
              )}

              {cmFile && cmSubTab === 'meta' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        { key: 'title', label: 'Tiêu đề tài liệu (Title)' },
                        { key: 'author', label: 'Tác giả (Author)' },
                        { key: 'subject', label: 'Chủ đề (Subject)' },
                        { key: 'keywords', label: 'Từ khóa (Keywords, ngăn bằng dấu phẩy)' },
                        { key: 'creator', label: 'Ứng dụng tạo (Creator)' },
                        { key: 'producer', label: 'Trình xuất PDF (Producer)' },
                      ] as const
                    ).map((f) => (
                      <div key={f.key}>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          {f.label}
                        </label>
                        <input
                          type="text"
                          value={metaFields[f.key]}
                          onChange={(e) => setMetaFields({ ...metaFields, [f.key]: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRunMetadata(false)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Lưu Metadata &amp; Tải PDF</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRunMetadata(true)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Xóa sạch siêu dữ liệu ẩn (Sanitize)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default PdfProToolsPage;
