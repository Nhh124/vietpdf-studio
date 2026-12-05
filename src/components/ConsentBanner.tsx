import { useEffect, useState } from 'react';
import { ShieldCheck, CheckCircle2, FileText, Lock } from 'lucide-react';
import type { PolicyTab } from '../types';

export const CONSENT_STORAGE_KEY = 'vietpdf_consent_v1';

export interface ConsentBannerProps {
  onOpenPolicy: (tab: PolicyTab) => void;
}

export function ConsentBanner({ onOpenPolicy }: ConsentBannerProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONSENT_STORAGE_KEY);
      if (!saved) {
        setVisible(true);
      }
    } catch {
      setVisible(true);
    }
  }, []);

  const handleAccept = () => {
    try {
      window.localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify({
          accepted: true,
          version: '1.0',
          acceptedAt: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage quota or private browsing restrictions
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <aside
      role="region"
      aria-label="Thông báo quyền riêng tư và điều khoản sử dụng"
      className="fixed left-4 bottom-20 sm:bottom-4 z-40 w-[calc(100vw-2rem)] sm:w-[410px] max-w-[calc(100vw-2rem)] print:hidden transition-all duration-300"
    >
      <div className="rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-md shadow-2xl shadow-slate-900/12 p-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-bold text-slate-900">
                Xử lý 100% cục bộ &amp; Bảo mật
              </h2>
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/60">
                <Lock className="h-2.5 w-2.5" />
                NĐ 13/2023
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Tệp PDF của bạn được xử lý hoàn toàn trong RAM trình duyệt —{' '}
              <strong className="font-semibold text-slate-800">
                không tải lên máy chủ
              </strong>
              . Chúng tôi chỉ lưu trạng thái hiển thị tối thiểu bằng{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] text-slate-700">
                localStorage
              </code>
              , không dùng cookie quảng cáo.
            </p>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <button
                type="button"
                onClick={() => onOpenPolicy('privacy')}
                className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Chính sách Bảo mật
              </button>
              <span className="text-slate-300" aria-hidden="true">
                •
              </span>
              <button
                type="button"
                onClick={() => onOpenPolicy('terms')}
                className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                Điều khoản Sử dụng
              </button>
            </div>

            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleAccept}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 active:scale-[0.99] transition-all cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Tôi đã hiểu &amp; Đồng ý
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default ConsentBanner;
