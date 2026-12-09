import { useMemo, useState } from 'react';
import { Calendar, Check, Stamp, X } from 'lucide-react';
import { generateStampDataUrl } from '../services/pdfEditorEngine';

export interface StampPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectStamp: (dataUrl: string, aspectRatio: number) => void;
}

const PRESET_STAMPS = [
  { label: 'ĐÃ DUYỆT', subtitle: 'APPROVED', color: '#15803d', style: 'rect' as const },
  { label: 'ĐÃ THANH TOÁN', subtitle: 'PAID', color: '#dc2626', style: 'rect' as const },
  { label: 'ĐÃ NHẬN', subtitle: 'RECEIVED', color: '#1d4ed8', style: 'rect' as const },
  { label: 'BẢN SAO Y BẢN CHÍNH', subtitle: 'CERTIFIED COPY', color: '#dc2626', style: 'rect' as const },
  { label: 'MẬT / CONFIDENTIAL', subtitle: 'LƯU HÀNH NỘI BỘ', color: '#b91c1c', style: 'rect' as const },
  { label: 'KHẨN', subtitle: 'URGENT', color: '#ea580c', style: 'rect' as const },
  { label: 'ĐÃ KIỂM TRA', subtitle: 'VERIFIED', color: '#0f766e', style: 'circle' as const },
  { label: 'BẢN NHÁP', subtitle: 'DRAFT', color: '#475569', style: 'rect' as const },
];

const STAMP_COLORS = [
  { name: 'Đỏ dấu', value: '#dc2626' },
  { name: 'Xanh dương', value: '#1d4ed8' },
  { name: 'Xanh duyệt', value: '#15803d' },
  { name: 'Cam khẩn', value: '#ea580c' },
  { name: 'Tím', value: '#7c3aed' },
  { name: 'Xám đen', value: '#334155' },
];

export function StampPickerModal({ isOpen, onClose, onSelectStamp }: StampPickerModalProps) {
  const [label, setLabel] = useState('ĐÃ DUYỆT');
  const [subtitle, setSubtitle] = useState('KẾ TOÁN TRƯỞNG');
  const [color, setColor] = useState('#dc2626');
  const [style, setStyle] = useState<'rect' | 'circle'>('rect');
  const [includeDate, setIncludeDate] = useState(true);

  const preview = useMemo(() => {
    if (!isOpen) return null;
    return generateStampDataUrl({ label, subtitle, color, style, includeDate });
  }, [isOpen, label, subtitle, color, style, includeDate]);

  if (!isOpen) return null;

  const handlePickPreset = (preset: (typeof PRESET_STAMPS)[number]) => {
    const generated = generateStampDataUrl({
      label: preset.label,
      subtitle: preset.subtitle,
      color: preset.color,
      style: preset.style,
      includeDate,
    });
    onSelectStamp(generated.dataUrl, generated.aspectRatio);
    onClose();
  };

  const handleInsertCustom = () => {
    if (!preview) return;
    onSelectStamp(preview.dataUrl, preview.aspectRatio);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Chọn hoặc tạo con dấu PDF"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Stamp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Con dấu hành chính &amp; Tạo dấu tùy chỉnh
              </h3>
              <p className="text-xs text-slate-500">
                Chuẩn Foxit PhantomPDF Dynamic Stamps — tự động chèn ngày hiện tại
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Date toggle */}
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeDate}
              onChange={(e) => setIncludeDate(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <Calendar className="w-4 h-4 text-slate-500" />
            <span>Tự động in ngày hiện tại (Dynamic Date Stamp)</span>
          </label>

          {/* Preset Stamps Grid */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Con dấu mẫu bấm chèn ngay (8 mẫu phổ biến)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {PRESET_STAMPS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handlePickPreset(preset)}
                  className="group p-3 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50/40 transition-all text-center cursor-pointer flex flex-col items-center justify-center gap-1"
                >
                  <span
                    className={`inline-block px-2 py-1 text-[11px] font-black tracking-wide border-2 ${
                      preset.style === 'circle' ? 'rounded-full px-3' : 'rounded-sm'
                    }`}
                    style={{ color: preset.color, borderColor: preset.color }}
                  >
                    {preset.label}
                  </span>
                  <span className="text-[10px] text-slate-400 font-medium group-hover:text-slate-600">
                    {preset.subtitle}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Custom Stamp Builder */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Tự thiết kế con dấu công ty / phòng ban
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nội dung chính trên dấu
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="VD: ĐÃ ĐỐI CHIẾU"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Dòng phụ (tùy chọn)
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="VD: PHÒNG KẾ TOÁN"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">Kiểu dấu:</span>
                <button
                  type="button"
                  onClick={() => setStyle('rect')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    style === 'rect'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  Chữ nhật (Khung đôi)
                </button>
                <button
                  type="button"
                  onClick={() => setStyle('circle')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    style === 'circle'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  Dấu tròn
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {STAMP_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    title={c.name}
                    onClick={() => setColor(c.value)}
                    className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                      color === c.value ? 'scale-115 border-slate-900' : 'border-white shadow-xs'
                    }`}
                    style={{ backgroundColor: c.value }}
                  />
                ))}
              </div>
            </div>

            {/* Live PNG Preview */}
            {preview && (
              <div className="rounded-xl bg-white border border-dashed border-slate-300 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex-1 flex items-center justify-center min-h-[96px]">
                  <img
                    src={preview.dataUrl}
                    alt="Xem trước con dấu"
                    className="max-h-28 max-w-full object-contain"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleInsertCustom}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-sm cursor-pointer shrink-0"
                >
                  <Check className="w-4 h-4" />
                  <span>Đóng dấu lên trang</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default StampPickerModal;
