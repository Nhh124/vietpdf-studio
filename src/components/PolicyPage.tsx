import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Coffee,
  Cpu,
  ExternalLink,
  FileCode2,
  HeartHandshake,
  Info,
  Landmark,
  Lock,
  Printer,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DONATE_INFO, type PolicyTab } from '../types';
import { CONSENT_STORAGE_KEY } from './ConsentBanner';
import { QR_WIDGET_STORAGE_KEY } from './FloatingQrWidget';
import { GEMINI_KEY_STORAGE } from '../services/imageExcelEngine';

export interface PolicyPageProps {
  initialTab?: PolicyTab;
  onOpenDonate?: () => void;
}

const UPDATED_DATE = '05/12/2026';

interface TabConfig {
  id: PolicyTab;
  label: string;
  shortLabel: string;
  icon: typeof ShieldCheck;
}

const POLICY_TABS: TabConfig[] = [
  {
    id: 'privacy',
    label: 'Chính sách Bảo mật',
    shortLabel: 'Bảo mật',
    icon: ShieldCheck,
  },
  {
    id: 'terms',
    label: 'Điều khoản Sử dụng',
    shortLabel: 'Điều khoản',
    icon: Scale,
  },
  {
    id: 'copyright',
    label: 'Bản quyền & Miễn trừ',
    shortLabel: 'Bản quyền',
    icon: FileCode2,
  },
  {
    id: 'donate-policy',
    label: 'Chính sách Ủng hộ (Donate)',
    shortLabel: 'Ủng hộ',
    icon: HeartHandshake,
  },
];

const OPEN_SOURCE_LIBRARIES = [
  {
    name: 'PDF.js (pdfjs-dist)',
    license: 'Apache License 2.0',
    author: 'Mozilla Foundation',
    purpose: 'Đọc cấu trúc, trích xuất văn bản/tọa độ và kết xuất trang PDF cục bộ.',
  },
  {
    name: 'pdf-lib & @pdf-lib/fontkit',
    license: 'MIT License',
    author: 'Andrew Dillon & Contributors',
    purpose: 'Tạo, chỉnh sửa, gộp/tách/xoay trang và nhúng phông chữ tiếng Việt UTF-8 vào PDF.',
  },
  {
    name: 'SheetJS (xlsx)',
    license: 'Apache License 2.0',
    author: 'SheetJS LLC',
    purpose: 'Xuất bảng dữ liệu đã trích xuất sang định dạng Microsoft Excel (.xlsx).',
  },
  {
    name: 'docx',
    license: 'MIT License',
    author: 'Dolan Miu & Contributors',
    purpose: 'Tái tạo đoạn văn bản, tiêu đề, bảng biểu và hình ảnh sang định dạng Word (.docx).',
  },
  {
    name: 'Tesseract.js',
    license: 'Apache License 2.0',
    author: 'Tesseract.js Contributors',
    purpose: 'Nhận dạng ký tự quang học (OCR) tiếng Việt & tiếng Anh ngay trên trình duyệt.',
  },
  {
    name: 'Noto Sans & Be Vietnam Pro',
    license: 'SIL Open Font License 1.1',
    author: 'Google Fonts / BetterGUI',
    purpose: 'Phông chữ tiếng Việt đầy đủ dấu cho giao diện người dùng và văn bản PDF xuất ra.',
  },
  {
    name: 'React, Tailwind CSS, Lucide Icons, Vite',
    license: 'MIT / ISC License',
    author: 'Cộng đồng Mã nguồn mở',
    purpose: 'Khung giao diện, hệ thống biểu tượng và công cụ đóng gói ứng dụng tĩnh.',
  },
];

export function PolicyPage({ initialTab = 'privacy', onOpenDonate }: PolicyPageProps) {
  const [activeTab, setActiveTab] = useState<PolicyTab>(initialTab);
  const [clearedLocal, setClearedLocal] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handlePrint = () => {
    window.print();
  };

  const handleClearLocalData = () => {
    try {
      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
      window.localStorage.removeItem(QR_WIDGET_STORAGE_KEY);
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
      setClearedLocal(true);
      window.setTimeout(() => setClearedLocal(false), 4000);
    } catch {
      // Ignore browser restrictions
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 sm:py-10 pb-24 lg:pr-12">
      {/* Header Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 ring-1 ring-blue-200/70">
              <BookOpen className="h-3.5 w-3.5" />
              Trung tâm Pháp lý &amp; Minh bạch • Cập nhật {UPDATED_DATE}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Chính sách Bảo mật &amp; Điều khoản Sử dụng
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
              Cam kết kiến trúc <strong>Zero-Server Upload</strong>, tuân thủ pháp luật Việt Nam về bảo vệ dữ liệu cá nhân, giao dịch điện tử, sở hữu trí tuệ và minh bạch 100% chính sách ủng hộ cộng đồng của{' '}
              <strong className="text-slate-800">VietPDF Studio</strong>.
            </p>
          </div>

          <button
            type="button"
            onClick={handlePrint}
            className="print:hidden inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:border-slate-300 transition-colors cursor-pointer"
          >
            <Printer className="h-4 w-4 text-slate-600" />
            In / Lưu bản PDF
          </button>
        </div>

        {/* Compliance Summary Badges */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <div>
              <div className="text-xs font-bold text-emerald-950">
                Zero-Server Upload
              </div>
              <div className="text-[11px] text-emerald-800">
                100% xử lý trong RAM trình duyệt
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-blue-200/80 bg-blue-50/70 p-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <div>
              <div className="text-xs font-bold text-blue-950">
                NĐ 13/2023/NĐ-CP
              </div>
              <div className="text-[11px] text-blue-800">
                Bảo vệ dữ liệu cá nhân &amp; GDPR
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3">
            <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <div className="text-xs font-bold text-amber-950">
                Tuân thủ Pháp luật VN
              </div>
              <div className="text-[11px] text-amber-800">
                Luật GDĐT 20/2023 &amp; Điều 341 BLHS
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200/80 bg-rose-50/70 p-3">
            <HeartHandshake className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <div>
              <div className="text-xs font-bold text-rose-950">
                Miễn phí &amp; Minh bạch
              </div>
              <div className="text-[11px] text-rose-800">
                Ủng hộ 100% tự nguyện, không ép phí
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Navigation Tabs */}
      <nav
        aria-label="Danh mục văn bản chính sách"
        className="print:hidden mt-6 flex gap-2 overflow-x-auto pb-1"
      >
        {POLICY_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition-all cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Document Content Area */}
      <article className="mt-5 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6 text-sm leading-relaxed text-slate-700">
        {/* ================= TAB 1: PRIVACY POLICY ================= */}
        {activeTab === 'privacy' && (
          <div className="space-y-6">
            <header className="border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  Chính sách Bảo mật &amp; Bảo vệ Dữ liệu Cá nhân
                </h2>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                  Hiệu lực từ: {UPDATED_DATE}
                </span>
              </div>
              <p className="mt-2 text-slate-600">
                Văn bản này mô tả minh bạch cách thức <strong className="text-slate-900">VietPDF Studio</strong> xử lý tệp tin và bảo vệ quyền riêng tư của người dùng khi truy cập và sử dụng công cụ.
              </p>
            </header>

            {/* Zero-Server Highlight Box */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/75 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <Cpu className="h-5 w-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-emerald-950">
                    Cam kết Kiến trúc Zero-Server Upload (Xử lý 100% cục bộ trên trình duyệt)
                  </h3>
                  <ul className="list-disc pl-5 space-y-1 text-emerald-900 text-xs sm:text-sm">
                    <li>
                      Mọi tệp PDF, ảnh chữ ký, bảng tính Excel (<code>.xlsx</code>) và tài liệu Word (<code>.docx</code>) của bạn <strong>chỉ nằm trong bộ nhớ tạm (RAM) của trình duyệt</strong> trên chính thiết bị của bạn.
                    </li>
                    <li>
                      <strong>KHÔNG</strong> tải tệp lên máy chủ, <strong>KHÔNG</strong> lưu trữ trên đám mây, <strong>KHÔNG</strong> chia sẻ cho bên thứ ba và <strong>KHÔNG</strong> dùng dữ liệu người dùng để huấn luyện AI.
                    </li>
                    <li>
                      Toàn bộ dữ liệu tài liệu trong bộ nhớ tạm được <strong>tự động giải phóng ngay lập tức</strong> khi bạn đóng tab, tải lại trang (<code>F5</code>) hoặc thoát trình duyệt.
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                1. Căn cứ pháp lý và tiêu chuẩn áp dụng
              </h3>
              <p>
                VietPDF Studio được thiết kế theo nguyên tắc <em>Bảo vệ quyền riêng tư ngay từ khâu thiết kế (Privacy by Design)</em> và <em>Tối thiểu hóa dữ liệu (Data Minimization)</em>, tuân thủ nghiêm ngặt các quy định pháp luật hiện hành:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Nghị định số 13/2023/NĐ-CP</strong> ngày 17/04/2023 của Chính phủ về bảo vệ dữ liệu cá nhân;
                </li>
                <li>
                  <strong>Luật An toàn thông tin mạng số 86/2015/QH13</strong>;
                </li>
                <li>
                  <strong>Luật An ninh mạng số 24/2018/QH14</strong>;
                </li>
                <li>
                  Tham chiếu các tiêu chuẩn quốc tế theo <strong>Quy định chung về bảo vệ dữ liệu của Liên minh Châu Âu (GDPR — EU 2016/679)</strong>.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                2. Phạm vi dữ liệu và Lưu trữ cục bộ (localStorage &amp; Cookie)
              </h3>
              <p>
                VietPDF Studio <strong>không yêu cầu đăng ký tài khoản</strong>, không thu thập họ tên, email, số điện thoại, nội dung tài liệu, và <strong>không sử dụng Cookie quảng cáo hay công cụ theo dõi hành vi bên thứ ba</strong> (như Google Analytics, Facebook Pixel).
              </p>
              <p>
                Ứng dụng chỉ sử dụng tối đa <strong>03 khóa lưu trữ cục bộ (<code>localStorage</code>)</strong> trên trình duyệt của người dùng:
              </p>
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-bold">Tên khóa (localStorage)</th>
                      <th className="px-4 py-2.5 font-bold">Mục đích sử dụng</th>
                      <th className="px-4 py-2.5 font-bold">Gửi lên máy chủ?</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="px-4 py-2.5 font-mono text-xs text-blue-700">
                        {CONSENT_STORAGE_KEY}
                      </td>
                      <td className="px-4 py-2.5">
                        Ghi nhận người dùng đã đọc và đồng ý thông báo bảo mật &amp; điều khoản sử dụng để không hiển thị lặp lại thanh thông báo.
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-emerald-700">Không</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-mono text-xs text-blue-700">
                        {QR_WIDGET_STORAGE_KEY}
                      </td>
                      <td className="px-4 py-2.5">
                        Lưu tùy chọn mở rộng hoặc thu gọn khung mã QR ủng hộ ở góc phải dưới màn hình.
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-emerald-700">Không</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-mono text-xs text-blue-700">
                        {GEMINI_KEY_STORAGE}
                      </td>
                      <td className="px-4 py-2.5">
                        (Tùy chọn) Lưu khóa Google Gemini API cá nhân nếu người dùng chủ động bật chế độ <em>AI Vision BYOK</em> ở trang Scan Ảnh → Excel.
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-emerald-700">Không gửi về tác giả</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="print:hidden flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleClearLocalData}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa ngay toàn bộ dữ liệu localStorage trên thiết bị này
                </button>
                {clearedLocal && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    Đã xóa sạch dữ liệu cục bộ của VietPDF Studio!
                  </span>
                )}
              </div>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                3. Minh bạch dịch vụ bên thứ ba khi tải tài nguyên tĩnh
              </h3>
              <p>
                Vì VietPDF Studio vận hành dưới dạng ứng dụng web tĩnh (Static Web App), trình duyệt của bạn chỉ kết nối đến các máy chủ bên thứ ba sau đây để tải mã nguồn hoặc tài nguyên hiển thị:
              </p>
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-bold">Dịch vụ / Hạ tầng</th>
                      <th className="px-4 py-2.5 font-bold">Thời điểm kích hoạt</th>
                      <th className="px-4 py-2.5 font-bold">Phạm vi kết nối</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        GitHub Pages
                      </td>
                      <td className="px-4 py-2.5">Khi truy cập trang web</td>
                      <td className="px-4 py-2.5">
                        Phân phối mã nguồn tĩnh (HTML, CSS, JS, phông chữ PDF). GitHub có thể ghi nhật ký HTTP tiêu chuẩn (IP, User-Agent) nhằm chống tấn công DDoS theo Chính sách của GitHub.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        Google Fonts
                      </td>
                      <td className="px-4 py-2.5">Khi tải giao diện</td>
                      <td className="px-4 py-2.5">
                        Tải phông chữ <code>Be Vietnam Pro</code> phục vụ hiển thị chữ tiếng Việt rõ nét.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        jsDelivr / Tesseract CDN
                      </td>
                      <td className="px-4 py-2.5">
                        Chỉ khi người dùng <strong>chủ động bật OCR</strong>
                      </td>
                      <td className="px-4 py-2.5">
                        Tải mô hình ngôn ngữ tiếng Việt/Anh (<code>vie</code>, <code>eng</code>) và nhân WebAssembly về trình duyệt. Nội dung tệp scan vẫn chỉ xử lý cục bộ trên máy người dùng.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        VietQR API (<code>img.vietqr.io</code>)
                      </td>
                      <td className="px-4 py-2.5">
                        Chỉ khi mở khung Ủng hộ (chế độ QR tự điền số tiền)
                      </td>
                      <td className="px-4 py-2.5">
                        Chỉ gửi tham số số tiền ủng hộ và lời nhắn chuyển khoản để sinh hình ảnh mã QR. Người dùng có thể chuyển sang tab <em>QR gốc MB</em> để dùng ảnh tĩnh nội bộ 100%.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        Google Gemini API (Tùy chọn BYOK)
                      </td>
                      <td className="px-4 py-2.5">
                        Chỉ khi người dùng <strong>chủ động chọn chế độ AI Vision</strong> &amp; nhập API Key cá nhân tại trang Scan Ảnh → Excel
                      </td>
                      <td className="px-4 py-2.5">
                        Ảnh bảng đã cắt được trình duyệt gửi trực tiếp tới Google Generative Language API theo chính sách quyền riêng tư của Google; không đi qua máy chủ của VietPDF Studio. Chế độ mặc định <em>Cục bộ Pro</em> vẫn giữ nguyên 100% Zero-Server Upload.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                4. Quyền của chủ thể dữ liệu theo Điều 9 Nghị định 13/2023/NĐ-CP
              </h3>
              <p>
                Theo Điều 9 Nghị định 13/2023/NĐ-CP, bạn luôn có đầy đủ 11 nhóm quyền của chủ thể dữ liệu, bao gồm: <em>Quyền được biết; Quyền đồng ý và rút lại sự đồng ý; Quyền truy cập, chỉnh sửa và yêu cầu xóa dữ liệu; Quyền hạn chế hoặc phản đối xử lý dữ liệu; Quyền khiếu nại, tố cáo, khởi kiện và yêu cầu bồi thường thiệt hại</em>.
              </p>
              <p>
                Do VietPDF Studio <strong>không thu thập và không lưu trữ dữ liệu cá nhân của bạn trên máy chủ</strong>, bạn trực tiếp nắm toàn quyền kiểm soát đối với dữ liệu trên chính thiết bị của mình thông qua việc đóng trình duyệt hoặc xóa bộ nhớ trang web bất kỳ lúc nào.
              </p>
            </section>

            <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-base font-bold text-slate-900">
                5. Đầu mối liên hệ về bảo vệ dữ liệu &amp; phản ánh bảo mật
              </h3>
              <p>
                Nếu bạn có câu hỏi, góp ý hoặc yêu cầu liên quan đến quyền riêng tư và bảo mật, vui lòng liên hệ trực tiếp với tác giả dự án:
              </p>
              <ul className="list-disc pl-5 space-y-1 text-slate-700">
                <li>
                  Phụ trách phát triển &amp; bảo vệ dữ liệu:{' '}
                  <strong>{DONATE_INFO.authorName}</strong>
                </li>
                <li>
                  Kho mã nguồn &amp; Kênh tiếp nhận chính thức (GitHub Issues):{' '}
                  <a
                    href={DONATE_INFO.githubUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                  >
                    github.com/{DONATE_INFO.authorGithub}/vietpdf-studio
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </li>
                <li>
                  Cam kết phản hồi: Trong vòng 03 – 05 ngày làm việc kể từ khi nhận được thông báo.
                </li>
              </ul>
            </section>
          </div>
        )}

        {/* ================= TAB 2: TERMS OF SERVICE ================= */}
        {activeTab === 'terms' && (
          <div className="space-y-6">
            <header className="border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  Điều khoản Sử dụng &amp; Chính sách Sử dụng Hợp pháp (AUP)
                </h2>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                  Hiệu lực từ: {UPDATED_DATE}
                </span>
              </div>
              <p className="mt-2 text-slate-600">
                Bằng việc truy cập và sử dụng VietPDF Studio, bạn đồng ý tuân thủ toàn bộ các điều khoản dưới đây theo quy định của pháp luật nước Cộng hòa Xã hội Chủ nghĩa Việt Nam.
              </p>
            </header>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                1. Căn cứ pháp lý điều chỉnh
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Luật Giao dịch điện tử số 20/2023/QH15</strong>;
                </li>
                <li>
                  <strong>Luật Sở hữu trí tuệ</strong> (hợp nhất sửa đổi, bổ sung năm 2022);
                </li>
                <li>
                  <strong>Luật Bảo vệ quyền lợi người tiêu dùng số 19/2023/QH15</strong>;
                </li>
                <li>
                  <strong>Điều 341 Bộ luật Hình sự số 100/2015/QH13</strong> (được sửa đổi, bổ sung năm 2017) về <em>Tội làm giả con dấu, tài liệu của cơ quan, tổ chức; tội sử dụng con dấu hoặc tài liệu giả của cơ quan, tổ chức</em>.
                </li>
              </ul>
            </section>

            {/* Strict Prohibition Callout */}
            <section className="rounded-2xl border-2 border-rose-200 bg-rose-50/80 p-4 sm:p-5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-rose-950">
                    2. CÁC HÀNH VI BỊ NGHIÊM CẤM TUYỆT ĐỐI
                  </h3>
                  <p className="mt-0.5 text-xs sm:text-sm text-rose-900">
                    Người dùng <strong>NGHIÊM CẤM</strong> sử dụng VietPDF Studio (đặc biệt là các tính năng Xóa trắng, Thêm chữ, Chèn ảnh/Chữ ký, Che đen, Gộp/Tách trang) cho bất kỳ mục đích bất hợp pháp nào sau đây:
                  </p>
                </div>
              </div>

              <ul className="list-disc pl-6 space-y-1.5 text-rose-950 text-xs sm:text-sm">
                <li>
                  <strong>Làm giả, tẩy xóa, cạo sửa hoặc làm sai lệch nội dung</strong> của hóa đơn GTGT, hóa đơn điện tử, chứng từ kế toán, phiếu thu/chi, sao kê ngân hàng, báo cáo tài chính.
                </li>
                <li>
                  <strong>Sửa đổi trái phép</strong> hợp đồng kinh tế, hợp đồng lao động, văn bản công chứng, giấy ủy quyền, văn bằng, chứng chỉ, bảng điểm, giấy khám sức khỏe.
                </li>
                <li>
                  <strong>Làm giả hoặc chỉnh sửa giấy tờ tùy thân và tài liệu cơ quan nhà nước/tổ chức</strong> như Căn cước công dân (CCCD), hộ chiếu, giấy phép lái xe, giấy chứng nhận đăng ký doanh nghiệp, quyết định hành chính, con dấu tổ chức.
                </li>
                <li>
                  <strong>Xâm phạm bản quyền và quyền sở hữu trí tuệ:</strong> chuyển đổi, cắt ghép, phân phối trái phép sách điện tử, tài liệu mật, bí mật kinh doanh hoặc tác phẩm được bảo hộ quyền tác giả khi chưa được phép.
                </li>
                <li>
                  <strong>Mạo danh hoặc trục lợi trái phép:</strong> sử dụng mã nguồn hoặc thương hiệu VietPDF Studio để lừa đảo, phát tán mã độc hoặc thu phí trái phép từ người dùng khác.
                </li>
              </ul>

              <div className="rounded-xl bg-white/80 border border-rose-200 p-3 text-xs text-rose-900 flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  <strong>Cảnh báo pháp lý (Điều 341 BLHS 2015, sửa đổi 2017):</strong> Hành vi làm giả con dấu, tài liệu hoặc giấy tờ khác của cơ quan, tổ chức hoặc sử dụng tài liệu giả để thực hiện hành vi trái pháp luật có thể bị truy cứu trách nhiệm hình sự với khung hình phạt tiền, cải tạo không giam giữ hoặc phạt tù lên đến <strong>07 năm</strong>.
                </span>
              </div>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                3. Lưu ý về tính pháp lý của Chữ ký trực quan trên PDF
              </h3>
              <p>
                Tính năng <em>Ký tên / Chèn ảnh chữ ký</em> trong Trình sửa PDF tạo ra lớp đồ họa trực quan phục vụ ký nháy nội bộ hoặc điền biểu mẫu tham khảo. Lớp đồ họa này <strong>KHÔNG phải là chữ ký số điện tử có chứng thư số công cộng (CA/PKI)</strong> và không thay thế giá trị pháp lý của chữ ký số chuyên dùng theo Luật Giao dịch điện tử số 20/2023/QH15.
              </p>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                4. Quyền và nghĩa vụ của người dùng
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Người dùng được sử dụng miễn phí toàn bộ chức năng hợp pháp của VietPDF Studio cho mục đích học tập, công việc cá nhân và doanh nghiệp.
                </li>
                <li>
                  Người dùng <strong>tự chịu hoàn toàn trách nhiệm pháp lý</strong> đối với nguồn gốc, tính hợp pháp và nội dung của mọi tệp đầu vào cũng như tệp đầu ra sau khi chuyển đổi hoặc chỉnh sửa.
                </li>
                <li>
                  <strong>Nghĩa vụ đối chiếu số liệu:</strong> Người dùng có trách nhiệm kiểm tra lại cẩn thận toàn bộ chữ số, dấu tiếng Việt, công thức và bố cục sau khi chuyển đổi PDF sang Excel (<code>.xlsx</code>) hoặc Word (<code>.docx</code>) — đặc biệt với tài liệu scan chạy OCR — trước khi sử dụng trong giao dịch kế toán, hợp đồng hoặc báo cáo chính thức.
                </li>
                <li>
                  Người dùng nên luôn lưu giữ bản sao gốc (backup) của tài liệu quan trọng trên thiết bị trước khi chỉnh sửa.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                5. Sửa đổi điều khoản &amp; Luật áp dụng
              </h3>
              <p>
                Tác giả có quyền điều chỉnh Điều khoản Sử dụng để cập nhật theo quy định pháp luật mới hoặc nâng cấp tính năng. Mọi bản cập nhật sẽ ghi rõ ngày hiệu lực ở đầu trang. Các vấn đề chưa được quy định trong văn bản này sẽ được điều chỉnh bởi pháp luật hiện hành của nước Cộng hòa Xã hội Chủ nghĩa Việt Nam.
              </p>
            </section>
          </div>
        )}

        {/* ================= TAB 3: COPYRIGHT & DISCLAIMER ================= */}
        {activeTab === 'copyright' && (
          <div className="space-y-6">
            <header className="border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  Bản quyền, Thư viện Mã nguồn mở &amp; Miễn trừ Trách nhiệm
                </h2>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                  Hiệu lực từ: {UPDATED_DATE}
                </span>
              </div>
              <p className="mt-2 text-slate-600">
                Ghi nhận đầy đủ giấy phép các thư viện mã nguồn mở được tích hợp và tuyên bố miễn trừ trách nhiệm minh bạch đối với công cụ miễn phí.
              </p>
            </header>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                1. Quyền sở hữu trí tuệ
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Mã nguồn giao diện, cấu trúc xử lý và tài liệu của <strong>VietPDF Studio</strong> thuộc quyền sở hữu của tác giả <strong>{DONATE_INFO.authorName}</strong> (© 2026) và được công khai trên{' '}
                  <a
                    href={DONATE_INFO.githubUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    GitHub
                  </a>
                  .
                </li>
                <li>
                  <strong>Quyền sở hữu tệp của người dùng:</strong> Mọi tài liệu PDF, Excel, Word và hình ảnh do người dùng mở hoặc tạo ra bằng VietPDF Studio hoàn toàn thuộc quyền sở hữu của người dùng (hoặc chủ sở hữu hợp pháp của tài liệu đó). VietPDF Studio không đòi hỏi bất kỳ quyền khai thác nào đối với tài liệu của bạn.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                2. Ghi nhận bản quyền thư viện mã nguồn mở (Open-Source Attribution)
              </h3>
              <p>
                VietPDF Studio trân trọng cảm ơn và tuân thủ đầy đủ các giấy phép của cộng đồng mã nguồn mở sau:
              </p>
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-bold">Thư viện / Phông chữ</th>
                      <th className="px-4 py-2.5 font-bold">Giấy phép</th>
                      <th className="px-4 py-2.5 font-bold">Vai trò trong ứng dụng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {OPEN_SOURCE_LIBRARIES.map((lib) => (
                      <tr key={lib.name}>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-900">
                            {lib.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {lib.author}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex rounded-lg bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200/70">
                            {lib.license}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {lib.purpose}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-amber-200 bg-amber-50/75 p-4 sm:p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-950">
                <Info className="h-5 w-5 text-amber-700" />
                <h3 className="text-base font-bold">
                  3. Điều khoản Miễn trừ Trách nhiệm (Disclaimer — “AS-IS”)
                </h3>
              </div>
              <ul className="list-disc pl-5 space-y-1.5 text-amber-950 text-xs sm:text-sm">
                <li>
                  <strong>Cung cấp theo nguyên trạng (“AS-IS” / “AS-AVAILABLE”):</strong> VietPDF Studio được cung cấp hoàn toàn miễn phí theo hiện trạng kỹ thuật sẵn có, không kèm bất kỳ cam kết hay bảo đảm ngầm định nào về tính hoàn hảo tuyệt đối cho mọi định dạng tệp PDF đặc thù.
                </li>
                <li>
                  <strong>Giới hạn kỹ thuật OCR &amp; Chuyển đổi định dạng:</strong> Các tệp PDF scan mờ, xoay nghiêng, bảng biểu ghép ô phức tạp, chữ viết tay hoặc phông chữ mã hóa cũ (TCVN3, VNI) có thể phát sinh sai lệch khi trích xuất sang Excel/Word. Tác giả không chịu trách nhiệm đối với thiệt hại trực tiếp hoặc gián tiếp do sai sót số liệu nếu người dùng không tự đối chiếu trước khi sử dụng.
                </li>
                <li>
                  <strong>Miễn trừ đối với hành vi vi phạm của người dùng:</strong> Tác giả hoàn toàn không chịu trách nhiệm dân sự, hành chính hay hình sự phát sinh từ việc người dùng lạm dụng công cụ để làm giả tài liệu, vi phạm bản quyền hoặc vi phạm pháp luật.
                </li>
                <li>
                  <strong>Hạ tầng bên ngoài:</strong> Tác giả không chịu trách nhiệm cho sự cố gián đoạn ngoài ý muốn xuất phát từ trình duyệt người dùng, kết nối Internet, GitHub Pages hoặc CDN bên thứ ba.
                </li>
              </ul>
            </section>
          </div>
        )}

        {/* ================= TAB 4: DONATE POLICY ================= */}
        {activeTab === 'donate-policy' && (
          <div className="space-y-6">
            <header className="border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  Chính sách Ủng hộ Tự nguyện (Donate Policy)
                </h2>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                  Hiệu lực từ: {UPDATED_DATE}
                </span>
              </div>
              <p className="mt-2 text-slate-600">
                Công khai, minh bạch 100% về bản chất tự nguyện, thông tin tài khoản tiếp nhận chính thức và cách xử lý sự cố chuyển nhầm của VietPDF Studio.
              </p>
            </header>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                1. Cam kết tự nguyện hoàn toàn &amp; Miễn phí mọi tính năng
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Toàn bộ các tính năng của VietPDF Studio (chuyển đổi PDF → Excel, PDF → Word, OCR tiếng Việt, chỉnh sửa PDF, ký tên, gộp/tách/xoay trang) đều được cung cấp <strong>miễn phí 100%</strong>, không giới hạn lượt dùng, không đóng dấu watermark quảng cáo và không khóa tính năng trả phí (paywall).
                </li>
                <li>
                  Mọi khoản ủng hộ qua mã VietQR / chuyển khoản ngân hàng là <strong>hoàn toàn tự nguyện</strong> nhằm động viên tinh thần tác giả, <strong>KHÔNG phải là giao dịch mua bán hàng hóa, cung cấp dịch vụ có thu phí hay nghĩa vụ tài chính bắt buộc</strong>.
                </li>
                <li>
                  Việc ủng hộ hay không ủng hộ hoàn toàn <strong>không làm thay đổi quyền truy cập hay chất lượng công cụ</strong> đối với người dùng.
                </li>
              </ul>
            </section>

            {/* Official Bank Account Box */}
            <section className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/80 to-indigo-50/50 p-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-700">
                    <Landmark className="h-4 w-4" />
                    Tài khoản tiếp nhận ủng hộ chính thức duy nhất
                  </div>
                  <div className="text-base font-extrabold text-slate-900">
                    {DONATE_INFO.accountName}
                  </div>
                  <div className="text-sm text-slate-700">
                    Ngân hàng: <strong>{DONATE_INFO.bankName}</strong>
                  </div>
                  <div className="text-sm text-slate-700">
                    Số tài khoản:{' '}
                    <code className="rounded-lg bg-white px-2 py-0.5 font-mono font-bold text-[#141ed2] ring-1 ring-blue-200">
                      {DONATE_INFO.accountNumber}
                    </code>
                  </div>
                  <div className="text-xs text-slate-600">
                    Nội dung gợi ý: <code>{DONATE_INFO.defaultMessage}</code>
                  </div>
                </div>

                {onOpenDonate && (
                  <button
                    type="button"
                    onClick={onOpenDonate}
                    className="print:hidden inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#141ed2] via-blue-600 to-rose-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-blue-700/20 hover:brightness-110 transition-all cursor-pointer"
                  >
                    <Coffee className="h-4 w-4" />
                    Mở khung QR Ủng hộ
                  </button>
                )}
              </div>

              <div className="mt-4 rounded-xl bg-white/85 border border-blue-200/70 p-3 text-xs text-slate-700">
                <strong>Lưu ý an toàn:</strong> VietPDF Studio không ủy quyền cho bất kỳ tổ chức/cá nhân trung gian nào thu phí người dùng. Vui lòng luôn đối chiếu chính xác tên người thụ hưởng{' '}
                <strong>{DONATE_INFO.accountName}</strong> và số tài khoản{' '}
                <strong>{DONATE_INFO.accountNumber}</strong> (MB Bank) trên ứng dụng ngân hàng trước khi xác nhận.
              </div>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                2. Mục đích sử dụng nguồn ủng hộ
              </h3>
              <p>
                Các khoản ủng hộ tự nguyện từ cộng đồng được sử dụng trực tiếp cho việc:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Duy trì, bảo trì mã nguồn mở và phát triển thêm các tính năng xử lý PDF/Office tối ưu cho tiếng Việt;
                </li>
                <li>
                  Chi trả chi phí tên miền, công cụ phát triển, môi trường kiểm thử đa thiết bị và tài nguyên nghiên cứu của tác giả.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">
                3. Quy định về hóa đơn &amp; Hỗ trợ xử lý khi chuyển nhầm số tiền
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Về chứng từ/hóa đơn:</strong> Vì đây là khoản ủng hộ cá nhân mang tính chất khích lệ tự nguyện (không phải hoạt động bán hàng hay cung cấp dịch vụ thương mại), tác giả không xuất hóa đơn giá trị gia tăng (GTGT).
                </li>
                <li>
                  <strong>Chính sách hỗ trợ chuyển nhầm:</strong> Về nguyên tắc, khoản ủng hộ tự nguyện không áp dụng hoàn tiền tự động. Tuy nhiên, nếu người dùng <strong>vô tình nhập nhầm số tiền</strong> (ví dụ: bấm dư chữ số 0), vui lòng liên hệ tác giả trong vòng <strong>07 ngày</strong> kể từ thời điểm giao dịch qua kho dự án chính thức{' '}
                  <a
                    href={DONATE_INFO.githubUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    github.com/{DONATE_INFO.authorGithub}/vietpdf-studio
                  </a>{' '}
                  kèm thông tin đối chiếu giao dịch (mã giao dịch, thời gian, số tiền, nội dung chuyển khoản — vui lòng che các thông tin cá nhân không cần thiết). Sau khi đối soát sao kê ngân hàng trùng khớp, tác giả cam kết hỗ trợ hoàn trả phần tiền chuyển nhầm một cách thiện chí và minh bạch.
                </li>
              </ul>
            </section>
          </div>
        )}
      </article>
    </div>
  );
}

export default PolicyPage;
