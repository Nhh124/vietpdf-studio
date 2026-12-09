import { useState } from 'react';
import {
  Check,
  Coffee,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Heart,
  Lock,
  PenTool,
  ScanLine,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  type AppRoute,
  type ConvertTarget,
  DONATE_INFO,
  type PolicyTab,
} from '../types';

export interface FooterProps {
  onNavigate: (route: AppRoute) => void;
  onStartConvert: (target: ConvertTarget) => void;
  onOpenPolicy: (tab: PolicyTab) => void;
  onOpenDonate: () => void;
}

export function Footer({
  onNavigate,
  onStartConvert,
  onOpenPolicy,
  onOpenDonate,
}: FooterProps) {
  const [copiedAccount, setCopiedAccount] = useState(false);

  const handleCopyAccount = async () => {
    try {
      await navigator.clipboard.writeText(DONATE_INFO.accountNumber);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      // Fallback: open donate modal so user can view/copy bank info
      onOpenDonate();
    }
  };

  return (
    <footer className="bg-white border-t border-slate-200 text-slate-600">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-20 sm:pb-12 lg:pr-64">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-7">
          {/* Column 1: Brand & Summary */}
          <div className="space-y-3.5">
            <a
              href="#/"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('home');
              }}
              className="inline-flex items-center gap-2.5 group"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-sm">
                <FileText className="w-4 h-4" />
              </div>
              <span className="text-base font-extrabold tracking-tight text-slate-900">
                VietPDF <span className="text-blue-600">Studio</span>
              </span>
            </a>

            <p className="text-sm text-slate-600 leading-relaxed">
              VietPDF Studio — Dự án mã nguồn mở miễn phí, xử lý PDF 100% cục bộ trên trình
              duyệt. Chuyển đổi PDF sang Excel, Word và chỉnh sửa PDF an toàn, không tải file
              lên máy chủ.
            </p>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-semibold">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Zero-Upload • NĐ 13/2023/NĐ-CP</span>
            </div>
          </div>

          {/* Column 2: Quick Tools */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3.5">
              Công cụ nhanh
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a
                  href="#/convert-excel"
                  onClick={(e) => {
                    e.preventDefault();
                    onStartConvert('excel');
                  }}
                  className="inline-flex items-center gap-2 text-slate-600 hover:text-emerald-700 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>PDF sang Excel (.xlsx)</span>
                </a>
              </li>
              <li>
                <a
                  href="#/convert-docx"
                  onClick={(e) => {
                    e.preventDefault();
                    onStartConvert('docx');
                  }}
                  className="inline-flex items-center gap-2 text-slate-600 hover:text-blue-700 transition-colors"
                >
                  <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>PDF sang Word (.docx)</span>
                </a>
              </li>
              <li>
                <a
                  href="#/image-excel"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('image-excel');
                  }}
                  className="inline-flex items-center gap-2 text-slate-600 hover:text-teal-700 transition-colors"
                >
                  <ScanLine className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Scan Ảnh sang Excel (.xlsx)</span>
                </a>
              </li>
              <li>
                <a
                  href="#/editor"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('editor');
                  }}
                  className="inline-flex items-center gap-2 text-slate-600 hover:text-indigo-700 transition-colors"
                >
                  <PenTool className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Trình sửa PDF Pro</span>
                </a>
              </li>
              <li>
                <a
                  href="#/tools"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('tools');
                  }}
                  className="inline-flex items-center gap-2 text-slate-600 hover:text-rose-700 transition-colors"
                >
                  <Wrench className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Hộp Công Cụ PDF Pro (10)</span>
                </a>
              </li>
            </ul>
          </div>

          {/* Column 3: Legal & Policy */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3.5">
              Pháp lý &amp; Chính sách
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a
                  href="#/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenPolicy('privacy');
                  }}
                  className="inline-flex items-center gap-1.5 text-slate-600 hover:text-blue-700 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Chính sách Bảo mật (NĐ 13/2023)</span>
                </a>
              </li>
              <li>
                <a
                  href="#/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenPolicy('terms');
                  }}
                  className="text-slate-600 hover:text-blue-700 transition-colors"
                >
                  Điều khoản Sử dụng
                </a>
              </li>
              <li>
                <a
                  href="#/copyright"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenPolicy('copyright');
                  }}
                  className="text-slate-600 hover:text-blue-700 transition-colors"
                >
                  Bản quyền &amp; Miễn trừ
                </a>
              </li>
              <li>
                <a
                  href="#/donate-policy"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenPolicy('donate-policy');
                  }}
                  className="text-slate-600 hover:text-blue-700 transition-colors"
                >
                  Chính sách Donate
                </a>
              </li>
            </ul>
          </div>

          {/* Column 4: Author & Donate */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3.5">
              Tác giả &amp; Ủng hộ
            </h3>
            <div className="space-y-2.5 text-sm">
              <p className="text-slate-700 font-semibold">{DONATE_INFO.authorName}</p>

              <div className="flex items-center gap-1.5 flex-wrap text-xs bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
                <span className="font-semibold text-blue-700">MB Bank</span>
                <span className="text-slate-400">•</span>
                <span className="font-mono font-bold text-slate-900">
                  {DONATE_INFO.accountNumber}
                </span>
                <button
                  type="button"
                  onClick={handleCopyAccount}
                  title="Sao chép số tài khoản"
                  className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 hover:text-blue-700 hover:border-blue-300 transition-colors cursor-pointer"
                >
                  {copiedAccount ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      <span className="text-emerald-700 font-medium">Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Chép</span>
                    </>
                  )}
                </button>
              </div>

              <a
                href={DONATE_INFO.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-950 transition-colors"
              >
                <span>GitHub: {DONATE_INFO.authorGithub}/vietpdf-studio</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={onOpenDonate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 shadow-xs transition-all cursor-pointer"
                >
                  <Coffee className="w-3.5 h-3.5" />
                  <span>Ủng hộ dự án (VietQR)</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar — extra right padding on desktop avoids FloatingQrWidget */}
        <div className="mt-10 pt-6 border-t border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
          <p className="font-medium text-slate-600">
            © 2026 VietPDF Studio. Phát triển bởi{' '}
            <span className="font-semibold text-slate-800">{DONATE_INFO.authorName}</span>.
          </p>
          <p className="inline-flex items-center gap-1 text-slate-500">
            <span>Xây dựng với</span>
            <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
            <span>cho cộng đồng Việt Nam • Miễn phí &amp; Mã nguồn mở</span>
          </p>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
