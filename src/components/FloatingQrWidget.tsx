import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Heart,
  QrCode,
  Sparkles,
  ZoomIn,
} from 'lucide-react';
import { DONATE_INFO } from '../types';

export const QR_WIDGET_STORAGE_KEY = 'vietpdf_qr_widget_collapsed';

export interface FloatingQrWidgetProps {
  onOpenDonate: () => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function FloatingQrWidget({ onOpenDonate }: FloatingQrWidgetProps) {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage.getItem(QR_WIDGET_STORAGE_KEY);
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    } catch {
      // Ignore storage access errors
    }
    return window.innerWidth < 1024;
  });

  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(QR_WIDGET_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleCopyAccount = async () => {
    const ok = await copyTextSafe(DONATE_INFO.accountNumber);
    if (ok) {
      setCopied(true);
    }
  };

  if (isCollapsed) {
    return (
      <div className="fixed right-4 bottom-4 z-40 print:hidden">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label="Mở rộng khung mã QR ủng hộ tác giả"
          className="group flex items-center gap-2 rounded-full border border-blue-200/90 bg-white/95 backdrop-blur-md px-3.5 py-2.5 shadow-xl shadow-blue-950/15 hover:border-blue-400 hover:shadow-2xl hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#141ed2] to-rose-600 text-white shadow-sm">
            <QrCode className="h-4 w-4" />
          </span>
          <span className="text-xs font-bold text-slate-800 group-hover:text-blue-700 transition-colors">
            QR Ủng hộ
          </span>
          <ChevronUp className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-600 transition-colors" />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Khung mã QR ủng hộ tác giả VietPDF Studio"
      className="fixed right-4 bottom-4 z-40 w-48 print:hidden"
    >
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-md shadow-2xl shadow-blue-950/15 ring-1 ring-white/60">
        {/* Header with MB Bank Blue / VietQR Red accent */}
        <div className="flex items-center justify-between bg-gradient-to-r from-[#141ed2] via-blue-700 to-rose-600 px-3 py-2 text-white">
          <div className="flex items-center gap-1.5 min-w-0">
            <Heart className="h-3.5 w-3.5 shrink-0 fill-rose-300 text-rose-200" />
            <span className="truncate text-xs font-bold tracking-tight">
              Ủng hộ tác giả ❤️
            </span>
          </div>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Thu gọn khung QR ủng hộ"
            title="Thu gọn"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-2.5">
          {/* Clickable QR Frame */}
          <button
            type="button"
            onClick={onOpenDonate}
            aria-label="Nhấn để phóng to mã QR hoặc nhập số tiền ủng hộ"
            className="group relative block w-full overflow-hidden rounded-xl border border-slate-200/80 bg-white p-1.5 shadow-inner hover:border-blue-300 transition-all cursor-pointer"
          >
            <img
              src={DONATE_INFO.qrCardPath}
              alt={`Mã VietQR MB Bank ${DONATE_INFO.accountName} - ${DONATE_INFO.accountNumber}`}
              loading="lazy"
              className="mx-auto max-h-40 w-full object-contain rounded-lg transition-transform duration-200 group-hover:scale-[1.02]"
            />
            <span className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-center justify-center gap-1 rounded-lg bg-slate-900/75 px-2 py-1 text-[10px] font-medium text-white opacity-0 backdrop-blur-xs transition-opacity group-hover:opacity-100">
              <ZoomIn className="h-3 w-3" />
              Phóng to / Nhập số tiền
            </span>
          </button>

          {/* Account details + 1-click copy */}
          <div className="mt-2 rounded-xl bg-slate-50 px-2.5 py-2 border border-slate-100">
            <div className="truncate text-[11px] font-bold text-slate-800">
              {DONATE_INFO.accountName}
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-1">
              <span className="font-mono text-xs font-bold text-[#141ed2]">
                {DONATE_INFO.bankCode} • {DONATE_INFO.accountNumber}
              </span>
              <button
                type="button"
                onClick={handleCopyAccount}
                title="Sao chép số tài khoản"
                className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                  copied
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="h-2.5 w-2.5" />
                    Đã sao chép!
                  </>
                ) : (
                  <>
                    <Copy className="h-2.5 w-2.5" />
                    Chép STK
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Primary Donate CTA */}
          <button
            type="button"
            onClick={onOpenDonate}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#141ed2] via-blue-600 to-rose-600 px-3 py-2 text-xs font-semibold text-white shadow-md shadow-blue-700/20 hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Donate / Chọn mức ủng hộ
          </button>
        </div>
      </div>
    </aside>
  );
}

export default FloatingQrWidget;
