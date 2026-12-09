import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  Crop,
  FileImage,
  FileKey2,
  FileSearch,
  FileSpreadsheet,
  FileStack,
  FileText,
  GitCompareArrows,
  Globe,
  Hash,
  ImagePlus,
  Layers,
  Lock,
  Minimize2,
  PenTool,
  Scale,
  ScanLine,
  ScanText,
  Scissors,
  ServerOff,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { type ConvertTarget, type PdfProToolId, type PolicyTab } from '../types';

export interface HomeHeroProps {
  onStartConvert: (target: ConvertTarget) => void;
  onOpenImageExcel: () => void;
  onOpenEditor: () => void;
  onOpenProTool: (tool: PdfProToolId) => void;
  onOpenPolicy: (tab: PolicyTab) => void;
  onOpenDonate: () => void;
}

const PHANTOM_PRO_SHORTCUTS: Array<{
  id: PdfProToolId;
  label: string;
  desc: string;
  icon: typeof FileStack;
  color: string;
}> = [
  { id: 'merge', label: 'Gộp PDF', desc: 'Ghép nhiều file, chọn khoảng trang', icon: FileStack, color: 'text-blue-600 bg-blue-50' },
  { id: 'split', label: 'Tách PDF (ZIP)', desc: 'Tách khoảng trang / mỗi N trang / lẻ', icon: Scissors, color: 'text-indigo-600 bg-indigo-50' },
  { id: 'compress', label: 'Nén giảm dung lượng', desc: 'Giảm 50–85% gửi Email / Zalo', icon: Minimize2, color: 'text-emerald-600 bg-emerald-50' },
  { id: 'img-to-pdf', label: 'Ảnh → PDF', desc: 'Ghép PNG/JPG thành PDF chuẩn A4', icon: ImagePlus, color: 'text-teal-600 bg-teal-50' },
  { id: 'pdf-to-img', label: 'PDF → Hình ảnh', desc: 'Xuất PNG/JPG 150–300 DPI (.zip)', icon: FileImage, color: 'text-cyan-600 bg-cyan-50' },
  { id: 'protect', label: 'Khóa / Gỡ Mật khẩu', desc: 'Mã hóa RC4 128-bit & phân quyền', icon: FileKey2, color: 'text-rose-600 bg-rose-50' },
  { id: 'searchable-ocr', label: 'OCR PDF tìm kiếm', desc: 'Nhúng lớp chữ Ctrl+F cho bản scan', icon: FileSearch, color: 'text-violet-600 bg-violet-50' },
  { id: 'compare', label: 'So sánh 2 file PDF', desc: 'Tô đỏ/xanh chênh lệch & diff chữ', icon: GitCompareArrows, color: 'text-amber-600 bg-amber-50' },
  { id: 'bates-header', label: 'Header & Số Bates', desc: 'Đầu/Chân trang & mã HS-000001', icon: Hash, color: 'text-sky-600 bg-sky-50' },
  { id: 'crop-meta', label: 'Cắt lề & Xóa Metadata', desc: 'Cắt gọn lề mm & xóa dữ liệu ẩn', icon: Crop, color: 'text-slate-700 bg-slate-100' },
];

const FEATURES = [
  {
    icon: FileSpreadsheet,
    title: 'Trích xuất bảng Excel thông minh',
    description:
      'Tự động gom dòng & căn chỉnh cột theo tọa độ chuẩn xác cho hóa đơn, bảng kê, báo cáo. Hỗ trợ tách từng sheet hoặc gộp 1 sheet và chỉnh sửa ô trực tiếp trước khi tải.',
    badge: 'Excel .xlsx',
    iconBg: 'bg-emerald-50 text-emerald-600 ring-emerald-200/70',
    badgeClass: 'bg-emerald-50 text-emerald-700',
  },
  {
    icon: ScanText,
    title: 'Giữ cấu trúc Word + OCR Tiếng Việt',
    description:
      'Chuyển PDF sang Word (.docx) giữ nguyên đề mục, đoạn văn & bảng biểu chỉnh sửa được, hoặc xuất ảnh giữ nguyên bố cục 1:1. Tích hợp nhận dạng chữ OCR Tiếng Việt cho tài liệu scan.',
    badge: 'Word .docx + OCR',
    iconBg: 'bg-blue-50 text-blue-600 ring-blue-200/70',
    badgeClass: 'bg-blue-50 text-blue-700',
  },
  {
    icon: PenTool,
    title: 'Chỉnh sửa PDF tiếng Việt có dấu + Ký tên',
    description:
      'Nhúng font Noto Sans UTF-8 hiển thị tiếng Việt sắc nét không lỗi font. Thêm chữ, xóa trắng (whiteout), che đen thông tin nhạy cảm (redact), tô sáng, vẽ tay, chèn ảnh và ký tên điện tử.',
    badge: 'UTF-8 & Chữ ký',
    iconBg: 'bg-indigo-50 text-indigo-600 ring-indigo-200/70',
    badgeClass: 'bg-indigo-50 text-indigo-700',
  },
  {
    icon: Layers,
    title: 'Gộp / Tách / Xoay trang dễ dàng',
    description:
      'Quản lý trực quan toàn bộ trang PDF: gộp nhiều file vào một tài liệu, tách xuất trang đơn lẻ, xoay 90°, đổi thứ tự, nhân bản, xóa trang thừa, thêm Watermark và đánh số trang tự động.',
    badge: 'Quản lý trang',
    iconBg: 'bg-violet-50 text-violet-600 ring-violet-200/70',
    badgeClass: 'bg-violet-50 text-violet-700',
  },
  {
    icon: ServerOff,
    title: 'Zero-Upload Bảo mật tuyệt đối',
    description:
      'Toàn bộ file PDF, Excel và Word chỉ được xử lý trong bộ nhớ RAM trình duyệt trên máy của bạn. Không gửi file lên bất kỳ máy chủ nào, không lưu trữ đám mây, đóng tab là xóa sạch.',
    badge: 'NĐ 13/2023/NĐ-CP',
    iconBg: 'bg-teal-50 text-teal-600 ring-teal-200/70',
    badgeClass: 'bg-teal-50 text-teal-700',
  },
  {
    icon: Globe,
    title: 'Hosting tĩnh GitHub Pages siêu nhanh',
    description:
      'Ứng dụng web tĩnh (SPA) mã nguồn mở triển khai trực tiếp trên GitHub Pages. Truy cập ngay không cần đăng ký tài khoản, không cài đặt phần mềm, không quảng cáo làm phiền.',
    badge: 'Mã nguồn mở',
    iconBg: 'bg-amber-50 text-amber-600 ring-amber-200/70',
    badgeClass: 'bg-amber-50 text-amber-700',
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Chọn file PDF từ thiết bị',
    detail: 'Kéo thả tài liệu từ máy tính hoặc bấm thử ngay với file PDF Tiếng Việt mẫu tích hợp sẵn.',
  },
  {
    step: '02',
    title: 'Xử lý 100% ngay trên trình duyệt',
    detail: 'Trích xuất bảng Excel, xuất Word, chạy OCR Tiếng Việt hoặc chỉnh sửa, ký tên tức thì trong RAM.',
  },
  {
    step: '03',
    title: 'Kiểm tra & tải kết quả về máy',
    detail: 'Xem trước trực tiếp, chỉnh sửa nhanh nếu cần và tải file .xlsx, .docx hoặc .pdf an toàn tuyệt đối.',
  },
] as const;

export function HomeHero({
  onStartConvert,
  onOpenImageExcel,
  onOpenEditor,
  onOpenProTool,
  onOpenPolicy,
  onOpenDonate,
}: HomeHeroProps) {
  return (
    <div className="relative overflow-hidden">
      {/* Decorative soft mesh backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(59,130,246,0.14),rgba(99,102,241,0.06)_45%,transparent_75%)]"
      />

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-12 sm:pb-16">
        <div className="text-center max-w-4xl mx-auto">
          {/* Compliance Pill */}
          <button
            type="button"
            onClick={() => onOpenPolicy('privacy')}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-50/90 hover:bg-emerald-100/80 border border-emerald-200/80 text-emerald-800 text-xs sm:text-sm font-semibold shadow-2xs transition-colors cursor-pointer mb-6"
          >
            <span>🔒 Xử lý 100% trên trình duyệt • Tuân thủ NĐ 13/2023/NĐ-CP</span>
          </button>

          {/* Headline */}
          <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight text-slate-900 leading-[1.16]">
            Chuyển đổi PDF sang{' '}
            <span className="bg-gradient-to-r from-emerald-600 via-blue-600 to-indigo-600 bg-clip-text text-transparent">
              Excel, Word &amp; Sửa PDF
            </span>{' '}
            trực tuyến — An toàn tuyệt đối
          </h1>

          {/* Subtitle */}
          <p className="mt-5 text-base sm:text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Bộ công cụ xử lý tài liệu PDF miễn phí, mã nguồn mở dành cho người Việt.
            Trích xuất bảng kê sang <strong>Excel (.xlsx)</strong>, chuyển đổi{' '}
            <strong>Word (.docx)</strong> có OCR Tiếng Việt và chỉnh sửa, ký tên PDF ngay
            trên máy — <strong>không bao giờ tải tài liệu lên máy chủ</strong>.
          </p>

          {/* Quick Trust Highlights */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs sm:text-sm text-slate-600 font-medium">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Miễn phí 100%, không cần đăng nhập
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              Hỗ trợ Tiếng Việt có dấu &amp; OCR scan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-indigo-600" />
              0 byte tài liệu rời khỏi thiết bị
            </span>
          </div>
        </div>

        {/* 4 Primary Action Cards */}
        <div className="mt-10 sm:mt-12 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {/* Card 1: PDF -> Excel */}
          <button
            type="button"
            onClick={() => onStartConvert('excel')}
            className="group relative text-left rounded-2xl bg-white p-6 sm:p-7 border border-slate-200/90 shadow-sm hover:shadow-xl hover:shadow-emerald-600/10 hover:border-emerald-300 transition-all duration-200 flex flex-col justify-between cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/25 group-hover:scale-105 transition-transform">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                  <Sparkles className="w-3 h-3" />
                  Phổ biến nhất
                </span>
              </div>

              <h2 className="mt-5 text-xl font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                PDF → Excel (.xlsx)
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Tự động nhận diện bảng biểu, căn cột thông minh theo tọa độ. Xem trước và
                chỉnh sửa từng ô trực tiếp trước khi tải file Excel.
              </p>

              <ul className="mt-4 space-y-1.5 text-xs text-slate-500 font-medium">
                <li className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Mỗi trang 1 sheet hoặc gộp chung 1 sheet
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Tích hợp OCR Tiếng Việt cho bảng scan
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-emerald-700">
              <span>Chuyển sang Excel ngay</span>
              <span className="w-8 h-8 rounded-full bg-emerald-50 group-hover:bg-emerald-600 group-hover:text-white flex items-center justify-center transition-colors">
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>
          </button>

          {/* Card 2: PDF -> Word */}
          <button
            type="button"
            onClick={() => onStartConvert('docx')}
            className="group relative text-left rounded-2xl bg-white p-6 sm:p-7 border border-slate-200/90 shadow-sm hover:shadow-xl hover:shadow-blue-600/10 hover:border-blue-300 transition-all duration-200 flex flex-col justify-between cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-600/25 group-hover:scale-105 transition-transform">
                  <FileText className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200/70">
                  2 chế độ xuất
                </span>
              </div>

              <h2 className="mt-5 text-xl font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                PDF → Word (.docx)
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Tái tạo đề mục, đoạn văn và bảng Word chuẩn chỉnh để tiếp tục biên tập, hoặc
                giữ nguyên bố cục trang ảnh sắc nét 1:1.
              </p>

              <ul className="mt-4 space-y-1.5 text-xs text-slate-500 font-medium">
                <li className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  Nhận diện tiêu đề, bảng có viền tự động
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  Tự phát hiện file scan &amp; gợi ý chạy OCR
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-blue-700">
              <span>Chuyển sang Word ngay</span>
              <span className="w-8 h-8 rounded-full bg-blue-50 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center transition-colors">
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>
          </button>

          {/* Card 3: Scan Image -> Excel (NEW!) */}
          <button
            type="button"
            onClick={onOpenImageExcel}
            className="group relative text-left rounded-2xl bg-white p-6 sm:p-7 border border-teal-200/90 shadow-sm hover:shadow-xl hover:shadow-teal-600/10 hover:border-teal-400 transition-all duration-200 flex flex-col justify-between cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-md shadow-teal-600/25 group-hover:scale-105 transition-transform">
                  <ScanLine className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200/80">
                  Mới • 101% Đối soát
                </span>
              </div>

              <h2 className="mt-5 text-xl font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
                Scan Ảnh → Excel (.xlsx)
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Quét ảnh bảng biểu, hóa đơn, dán Ctrl+V từ Zalo. Tự lọc xóa dấu đỏ, dò lưới từng ô, đối soát SL × Đơn giá = Thành tiền &amp; tùy chọn AI Vision.
              </p>

              <ul className="mt-4 space-y-1.5 text-xs text-slate-500 font-medium">
                <li className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                  Lọc dấu đỏ công ty + OCR 2 vòng từng ô
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                  Chia đôi ảnh/bảng &amp; đối soát phép tính tự động
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-teal-700">
              <span>Quét ảnh sang Excel</span>
              <span className="w-8 h-8 rounded-full bg-teal-50 group-hover:bg-teal-600 group-hover:text-white flex items-center justify-center transition-colors">
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>
          </button>

          {/* Card 3: PDF Editor */}
          <button
            type="button"
            onClick={onOpenEditor}
            className="group relative text-left rounded-2xl bg-white p-6 sm:p-7 border border-slate-200/90 shadow-sm hover:shadow-xl hover:shadow-indigo-600/10 hover:border-indigo-300 transition-all duration-200 flex flex-col justify-between cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 group-hover:scale-105 transition-transform">
                  <PenTool className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                  Full Studio
                </span>
              </div>

              <h2 className="mt-5 text-xl font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                Sửa PDF Pro (Phantom)
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Đầy đủ 16 công cụ: Con dấu Việt Nam, Bôi đen bảo mật vĩnh viễn (True Redact),
                điền &amp; làm phẳng biểu mẫu AcroForm, Mũi tên, Oval, Ghi chú dán &amp; Watermark lặp lưới.
              </p>

              <ul className="mt-4 space-y-1.5 text-xs text-slate-500 font-medium">
                <li className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                  Đóng dấu ĐÃ DUYỆT / ĐÃ THANH TOÁN &amp; Ký tên
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                  True Redact hủy sạch chữ gốc &amp; Điền biểu mẫu
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-indigo-700">
              <span>Mở trình sửa PDF Pro</span>
              <span className="w-8 h-8 rounded-full bg-indigo-50 group-hover:bg-indigo-600 group-hover:text-white flex items-center justify-center transition-colors">
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>
          </button>
        </div>

        {/* 10-Tool Foxit PhantomPDF Premium Toolbox Quick-Launch Grid */}
        <div className="mt-10 rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                Đủ tính năng chuẩn Foxit PhantomPDF Premium • Miễn phí 100%
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Hộp Công Cụ PDF Pro (10 chức năng chuyên sâu)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onOpenProTool('merge')}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-indigo-600 hover:text-indigo-700 cursor-pointer shrink-0"
            >
              <span>Mở toàn bộ Hộp công cụ</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {PHANTOM_PRO_SHORTCUTS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenProTool(item.id)}
                  className="group text-left rounded-2xl border border-slate-200/80 bg-slate-50/60 hover:bg-white hover:border-blue-300 hover:shadow-md p-4 transition-all cursor-pointer"
                >
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-3 ${item.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="text-sm font-bold text-slate-900 group-hover:text-blue-700">
                    {item.label}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 leading-snug">{item.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Feature Showcase Grid (6 Cards) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 border-t border-slate-200/70">
        <div className="text-center max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold mb-3">
            <Zap className="w-3.5 h-3.5" />
            Thiết kế riêng cho tài liệu Việt Nam
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Mọi công cụ PDF bạn cần — gọn nhẹ, chính xác và riêng tư
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600">
            Từ kế toán, hành chính nhân sự đến sinh viên và kỹ sư: xử lý báo cáo, hợp đồng
            hay tài liệu scan nhanh chóng mà không lo rò rỉ dữ liệu nhạy cảm.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="rounded-2xl bg-white p-6 border border-slate-200/80 shadow-2xs hover:shadow-md hover:border-slate-300/90 transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center ring-1 ${feature.iconBg}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${feature.badgeClass}`}
                  >
                    {feature.badge}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Lightweight 3-step Flow */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12 sm:pb-16">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                Quy trình 3 bước — không rườm rà
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Chạy trực tiếp trên Chrome, Edge, Firefox hoặc Safari mà không cần cài thêm phần mềm.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onStartConvert('excel')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700 cursor-pointer shrink-0"
            >
              <span>Bắt đầu ngay với file mẫu</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-xl bg-slate-50/90 border border-slate-200/70 p-5"
              >
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-blue-600 text-white text-xs font-extrabold tracking-wide">
                  {item.step}
                </span>
                <h3 className="mt-3 text-base font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Trust & Legal Compliance Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-14 sm:pb-20">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white p-7 sm:p-10 shadow-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-blue-500/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-emerald-500/15 blur-3xl"
          />

          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-emerald-300 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4" />
                Minh bạch Pháp lý &amp; Bảo vệ Dữ liệu Cá nhân
              </div>
              <h2 className="mt-4 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Tài liệu của bạn luôn thuộc về bạn — tuân thủ pháp luật Việt Nam
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
                VietPDF Studio được xây dựng theo kiến trúc{' '}
                <strong className="text-white">Zero-Server Upload</strong>, phù hợp tinh thần{' '}
                <strong className="text-white">Nghị định 13/2023/NĐ-CP</strong> về bảo vệ dữ
                liệu cá nhân, <strong className="text-white">Luật An toàn thông tin mạng</strong>{' '}
                và <strong className="text-white">Luật Giao dịch điện tử 2023</strong>. Mọi tính
                năng đều miễn phí 100% và minh bạch mã nguồn.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenPolicy('privacy')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors cursor-pointer"
                >
                  <Lock className="w-4 h-4 text-emerald-300" />
                  Chính sách Bảo mật
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPolicy('terms')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors cursor-pointer"
                >
                  <Scale className="w-4 h-4 text-blue-300" />
                  Điều khoản Sử dụng
                </button>
                <button
                  type="button"
                  onClick={onOpenDonate}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-white shadow-md shadow-rose-500/25 transition-all cursor-pointer"
                >
                  <Coffee className="w-4 h-4" />
                  <span>Ủng hộ tác giả</span>
                </button>
              </div>
            </div>

            {/* Compact Compliance Checklist Card */}
            <div className="lg:w-80 shrink-0 rounded-2xl bg-white/8 backdrop-blur-xs border border-white/15 p-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Cam kết minh bạch
              </div>
              <div className="flex items-start gap-2.5 text-sm text-slate-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Không máy chủ lưu file, không đọc trộm nội dung tài liệu</span>
              </div>
              <div className="flex items-start gap-2.5 text-sm text-slate-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Không cookie quảng cáo, không theo dõi người dùng</span>
              </div>
              <div className="flex items-start gap-2.5 text-sm text-slate-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Ủng hộ (Donate) hoàn toàn tự nguyện, không khóa tính năng</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default HomeHero;
