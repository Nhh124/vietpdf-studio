import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coffee,
  Copy,
  Download,
  Heart,
  Image as ImageIcon,
  Landmark,
  Loader2,
  QrCode,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { DONATE_INFO } from '../types';

export interface DonateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenDonatePolicy?: () => void;
}

interface DonateTier {
  amount: number;
  label: string;
  caption: string;
  emoji: string;
}

const DONATE_TIERS: DonateTier[] = [
  { amount: 10000, label: '10.000đ', caption: 'Trà đá', emoji: '🧊' },
  { amount: 30000, label: '30.000đ', caption: 'Cà phê sữa', emoji: '☕' },
  { amount: 50000, label: '50.000đ', caption: 'Bữa trưa', emoji: '🍜' },
  { amount: 100000, label: '100.000đ', caption: 'Tiếp sức Dev', emoji: '🚀' },
  { amount: 200000, label: '200.000đ', caption: 'Siêu ủng hộ', emoji: '💎' },
];

type QrViewMode = 'dynamic' | 'original';

function formatVnd(amount: number): string {
  if (!amount || amount <= 0) return 'Tùy tâm';
  return `${amount.toLocaleString('vi-VN')} VNĐ`;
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

export function DonateModal({
  isOpen,
  onClose,
  onOpenDonatePolicy,
}: DonateModalProps) {
  const [amountInput, setAmountInput] = useState<string>('30000');
  const [note, setNote] = useState<string>(DONATE_INFO.defaultMessage);
  const [qrMode, setQrMode] = useState<QrViewMode>('dynamic');
  const [qrLoading, setQrLoading] = useState<boolean>(true);
  const [qrFallback, setQrFallback] = useState<boolean>(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<boolean>(false);
  const [showThanks, setShowThanks] = useState<boolean>(false);

  const numericAmount = useMemo(() => {
    const cleaned = amountInput.replace(/[^\d]/g, '');
    if (!cleaned) return 0;
    const parsed = Number.parseInt(cleaned, 10);
    return Number.isFinite(parsed) ? Math.min(parsed, 999_000_000) : 0;
  }, [amountInput]);

  const effectiveNote = useMemo(() => {
    const trimmed = note.trim();
    return trimmed || DONATE_INFO.defaultMessage;
  }, [note]);

  const vietQrUrl = useMemo(() => {
    const queryParts: string[] = [];
    if (numericAmount > 0) {
      queryParts.push(`amount=${numericAmount}`);
    }
    queryParts.push(`addInfo=${encodeURIComponent(effectiveNote)}`);
    queryParts.push(`accountName=${encodeURIComponent(DONATE_INFO.accountName)}`);
    return `https://img.vietqr.io/image/${DONATE_INFO.bankCode}-${DONATE_INFO.accountNumber}-compact2.png?${queryParts.join('&')}`;
  }, [numericAmount, effectiveNote]);

  // Reset fallback/loading state whenever VietQR URL changes
  useEffect(() => {
    if (qrMode === 'dynamic') {
      setQrFallback(false);
      setQrLoading(true);
    }
  }, [vietQrUrl, qrMode]);

  // Reset thank-you view when modal reopens + Escape key + body scroll lock
  useEffect(() => {
    if (!isOpen) {
      setShowThanks(false);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Auto-clear copy feedback
  useEffect(() => {
    if (!copiedField) return;
    const timer = window.setTimeout(() => setCopiedField(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedField]);

  if (!isOpen) return null;

  const handleCopyField = async (fieldKey: string, value: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedField(fieldKey);
    }
  };

  const handleSelectTier = (amount: number) => {
    setAmountInput(String(amount));
    if (qrMode !== 'dynamic') {
      setQrMode('dynamic');
    }
  };

  const handleAmountChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, '').slice(0, 9);
    setAmountInput(digitsOnly);
  };

  const handleDownloadQr = async () => {
    setDownloading(true);
    const activeSrc =
      qrMode === 'original'
        ? DONATE_INFO.qrFullPath
        : qrFallback
          ? DONATE_INFO.qrCardPath
          : vietQrUrl;
    const filename =
      qrMode === 'original'
        ? `MB-Bank-QR-${DONATE_INFO.accountNumber}.jpg`
        : `VietQR-VietPDF-Studio-${numericAmount > 0 ? numericAmount : 'tu-tam'}.png`;

    try {
      const response = await fetch(activeSrc, { mode: 'cors' });
      if (!response.ok) throw new Error('Fetch failed');
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch {
      // Fallback to local static QR asset download so the button always works
      const fallbackLink = document.createElement('a');
      fallbackLink.href =
        qrMode === 'original' ? DONATE_INFO.qrFullPath : DONATE_INFO.qrCardPath;
      fallbackLink.download =
        qrMode === 'original'
          ? `MB-Bank-QR-${DONATE_INFO.accountNumber}.jpg`
          : `VietQR-MB-${DONATE_INFO.accountNumber}.png`;
      document.body.appendChild(fallbackLink);
      fallbackLink.click();
      document.body.removeChild(fallbackLink);
    } finally {
      setDownloading(false);
    }
  };

  const handleOpenPolicy = () => {
    onClose();
    onOpenDonatePolicy?.();
  };

  const bankDetailRows = [
    {
      key: 'bank',
      label: 'Ngân hàng',
      value: DONATE_INFO.bankName,
      copyValue: 'MB Bank',
    },
    {
      key: 'account',
      label: 'Số tài khoản',
      value: DONATE_INFO.accountNumber,
      copyValue: DONATE_INFO.accountNumber,
      highlight: true,
    },
    {
      key: 'name',
      label: 'Chủ tài khoản',
      value: DONATE_INFO.accountName,
      copyValue: DONATE_INFO.accountName,
    },
    {
      key: 'amount',
      label: 'Số tiền',
      value: formatVnd(numericAmount),
      copyValue: numericAmount > 0 ? String(numericAmount) : '',
      disableCopy: numericAmount <= 0,
    },
    {
      key: 'note',
      label: 'Nội dung CK',
      value: effectiveNote,
      copyValue: effectiveNote,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="donate-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200">
        {/* Top Gradient Header */}
        <div className="flex items-center justify-between bg-gradient-to-r from-[#141ed2] via-blue-700 to-rose-600 px-5 py-4 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-xs ring-1 ring-white/25">
              <Coffee className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2
                id="donate-modal-title"
                className="truncate text-base sm:text-lg font-bold tracking-tight"
              >
                Ủng hộ tác giả VietPDF Studio ❤️
              </h2>
              <p className="truncate text-xs text-blue-100">
                100% tự nguyện • Tiếp động lực duy trì công cụ miễn phí &amp; không quảng cáo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại ủng hộ"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {showThanks ? (
            <div className="mx-auto max-w-lg py-6 text-center">
              <div className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-xl shadow-emerald-500/25">
                <Heart className="h-10 w-10 fill-white text-white animate-pulse" />
                <span className="absolute -top-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-amber-950 shadow-sm">
                  <Sparkles className="h-4 w-4" />
                </span>
              </div>

              <div className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Ghi nhận tấm lòng ủng hộ của bạn
              </div>

              <h3 className="mt-3 text-2xl font-extrabold text-slate-900">
                Cảm ơn bạn rất nhiều! 🎉
              </h3>

              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Sự ủng hộ của bạn là nguồn động viên to lớn giúp{' '}
                <strong className="font-semibold text-slate-800">
                  {DONATE_INFO.authorName}
                </strong>{' '}
                tiếp tục hoàn thiện thuật toán chuyển đổi PDF tiếng Việt, tối ưu OCR và giữ cho{' '}
                <strong className="font-semibold text-slate-800">VietPDF Studio</strong>{' '}
                luôn miễn phí, sạch sẽ và an toàn cho cộng đồng.
              </p>

              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-600 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span>Mức ủng hộ đã chọn:</span>
                  <strong className="font-bold text-slate-900">
                    {formatVnd(numericAmount)}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Lời nhắn:</span>
                  <strong className="font-semibold text-slate-800">
                    {effectiveNote}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Người nhận:</span>
                  <strong className="font-semibold text-[#141ed2]">
                    {DONATE_INFO.accountName} ({DONATE_INFO.bankCode})
                  </strong>
                </div>
              </div>

              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowThanks(false)}
                  className="w-full sm:w-auto rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Quay lại mã QR
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto rounded-xl bg-gradient-to-r from-[#141ed2] to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 hover:brightness-110 transition-all cursor-pointer"
                >
                  Tiếp tục sử dụng VietPDF Studio
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Column: QR Display & Mode Toggle */}
              <div className="lg:col-span-5 flex flex-col">
                {/* Mode Toggle */}
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setQrMode('dynamic')}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                      qrMode === 'dynamic'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">VietQR tự điền</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrMode('original')}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                      qrMode === 'original'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">QR gốc MB</span>
                  </button>
                </div>

                {/* QR Preview Card */}
                <div className="mt-3 flex flex-1 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white p-3.5 shadow-inner">
                  {qrMode === 'dynamic' ? (
                    <div className="relative flex w-full flex-col items-center">
                      {qrLoading && !qrFallback && (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-xl bg-white/85 backdrop-blur-xs">
                          <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                          <span className="mt-2 text-xs font-medium text-slate-600">
                            Đang tạo mã VietQR...
                          </span>
                        </div>
                      )}
                      <img
                        src={qrFallback ? DONATE_INFO.qrCardPath : vietQrUrl}
                        alt={`Mã VietQR chuyển khoản MB Bank ${DONATE_INFO.accountNumber}`}
                        onLoad={() => setQrLoading(false)}
                        onError={() => {
                          setQrFallback(true);
                          setQrLoading(false);
                        }}
                        className="max-h-[320px] w-full object-contain rounded-xl bg-white shadow-xs"
                      />
                      {qrFallback ? (
                        <div className="mt-2.5 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 border border-amber-200/70">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>
                            Đang hiển thị mã QR MB Bank dự phòng. Bạn có thể quét trực tiếp và nhập số tiền trên ứng dụng ngân hàng.
                          </span>
                        </div>
                      ) : (
                        <p className="mt-2.5 text-center text-[11px] text-slate-500">
                          Mở app ngân hàng / MoMo / ZaloPay bất kỳ để quét — tự động điền sẵn số tiền &amp; lời nhắn.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex w-full flex-col items-center">
                      <img
                        src={DONATE_INFO.qrFullPath}
                        alt={`Ảnh mã QR MB Bank gốc của ${DONATE_INFO.accountName}`}
                        className="max-h-[360px] w-full object-contain rounded-xl shadow-sm bg-white"
                      />
                      <p className="mt-2.5 text-center text-[11px] text-slate-500">
                        Ảnh mã QR MB Bank gốc — Quét bằng mọi ứng dụng hỗ trợ VietQR / Napas 247.
                      </p>
                    </div>
                  )}
                </div>

                {/* Download QR Button */}
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  disabled={downloading}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-60 transition-all cursor-pointer"
                >
                  {downloading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  ) : (
                    <Download className="h-4 w-4 text-blue-600" />
                  )}
                  Tải ảnh mã QR
                </button>
              </div>

              {/* Right Column: Tiers, Custom Amount, Note & Bank Info */}
              <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
                {/* Preset Tiers */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                    1. Chọn mức ủng hộ gợi ý
                  </label>
                  <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {DONATE_TIERS.map((tier) => {
                      const active = numericAmount === tier.amount;
                      return (
                        <button
                          key={tier.amount}
                          type="button"
                          onClick={() => handleSelectTier(tier.amount)}
                          className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-600/20'
                              : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'
                          }`}
                        >
                          <span className="text-sm font-bold text-slate-900">
                            {tier.emoji} {tier.label}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            {tier.caption}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Amount & Note Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="donate-custom-amount"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Hoặc nhập số tiền khác (VNĐ)
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="donate-custom-amount"
                        type="text"
                        inputMode="numeric"
                        value={amountInput}
                        onChange={(e) => handleAmountChange(e.target.value)}
                        placeholder="VD: 50000"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 pr-12 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                        VNĐ
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Hiển thị:{' '}
                      <span className="font-semibold text-blue-700">
                        {formatVnd(numericAmount)}
                      </span>
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="donate-transfer-note"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Lời nhắn / Nội dung chuyển khoản
                    </label>
                    <input
                      id="donate-transfer-note"
                      type="text"
                      maxLength={60}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={DONATE_INFO.defaultMessage}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Nên dùng tiếng Việt không dấu để hiển thị chuẩn trên sao kê.
                    </p>
                  </div>
                </div>

                {/* Bank Details Copy Box */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Landmark className="h-4 w-4 text-[#141ed2]" />
                    Thông tin chuyển khoản nhanh (Sao chép 1 chạm)
                  </div>
                  <div className="divide-y divide-slate-200/70">
                    {bankDetailRows.map((row) => {
                      const isCopied = copiedField === row.key;
                      return (
                        <div
                          key={row.key}
                          className="flex items-center justify-between gap-2 py-2 first:pt-0.5 last:pb-0.5"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500">
                              {row.label}
                            </div>
                            <div
                              className={`truncate text-xs sm:text-sm font-bold ${
                                row.highlight
                                  ? 'font-mono text-[#141ed2]'
                                  : 'text-slate-900'
                              }`}
                            >
                              {row.value}
                            </div>
                          </div>
                          {!row.disableCopy && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyField(row.key, row.copyValue)
                              }
                              className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                                isCopied
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-white text-slate-700 border border-slate-200 hover:border-blue-300 hover:text-blue-700'
                              }`}
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3 w-3" />
                                  Đã chép
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Sao chép
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Confirm Transferred Button */}
                <button
                  type="button"
                  onClick={() => setShowThanks(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#141ed2] via-blue-600 to-rose-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-blue-700/20 hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <Heart className="h-4 w-4 fill-white/80" />
                  Tôi đã chuyển khoản — Cảm ơn!
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Transparent Policy Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-[11px] text-slate-600">
          <div className="flex items-center gap-1.5 text-center sm:text-left">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Ủng hộ hoàn toàn tự nguyện — không ảnh hưởng quyền sử dụng miễn phí đầy đủ mọi tính năng.
            </span>
          </div>
          {onOpenDonatePolicy && (
            <button
              type="button"
              onClick={handleOpenPolicy}
              className="shrink-0 font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
            >
              Chính sách Ủng hộ →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default DonateModal;
