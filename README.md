# VietPDF Studio

> **Chuyển đổi PDF sang Excel (.xlsx), Word (.docx) & Trình sửa PDF trực tuyến — 100% xử lý cục bộ trên trình duyệt, miễn phí và mã nguồn mở.**
>
> *A privacy-first, 100% client-side Vietnamese PDF to Excel (`.xlsx`), PDF to Word (`.docx`), and full PDF Editor studio designed for static GitHub Pages hosting.*

[![100% Client-Side](https://img.shields.io/badge/Privacy-100%25%20Client--Side%20(Zero--Upload)-10b981?style=flat-square)](#bảo-mật--tuân-thủ-pháp-lý--privacy--legal-compliance)
[![Deploy GitHub Pages](https://img.shields.io/badge/Hosting-GitHub%20Pages-2563eb?style=flat-square)](#triển-khai-tự-động-lên-github-pages--github-pages-deployment)
[![React 19 + TypeScript](https://img.shields.io/badge/Stack-React%2019%20%2B%20TypeScript%20%2B%20Tailwind%20v4-4f46e5?style=flat-square)](#công-nghệ-sử-dụng--tech-stack)
[![NĐ 13/2023/NĐ-CP](https://img.shields.io/badge/Compliance-N%C4%90%2013%2F2023%2FN%C4%90--CP-0f766e?style=flat-square)](./PRIVACY_POLICY.md)

---

## Tổng quan / Overview

**VietPDF Studio** giúp cá nhân, kế toán, nhân sự, sinh viên và doanh nghiệp tại Việt Nam chuyển đổi và chỉnh sửa tài liệu PDF nhanh chóng ngay trên trình duyệt mà **không bao giờ tải tài liệu lên máy chủ trung gian**.

- **Zero-Server Upload:** Toàn bộ quá trình đọc PDF, nhận dạng chữ (OCR), xuất `.xlsx`/`.docx` và chỉnh sửa PDF chạy trực tiếp trong RAM trình duyệt.
- **Tối ưu cho Tiếng Việt:** Hỗ trợ đầy đủ dấu tiếng Việt UTF-8 (nhúng font `Noto Sans` khi chỉnh sửa PDF) và OCR Tiếng Việt (`vie+eng`) qua `tesseract.js`.
- **Triển khai tĩnh siêu nhẹ:** Định tuyến bằng URL Hash (`#/`, `#/convert-excel`, `#/convert-docx`, `#/editor`, `#/privacy`...) đảm bảo không bao giờ gặp lỗi 404 khi host trên GitHub Pages subpath.

---

## Tính năng chính / Key Features

### 1. Chuyển đổi PDF → Excel (`.xlsx`)
- Thuật toán gom dòng & căn cột thông minh theo tọa độ `(x, y)` để trích xuất bảng kê, hóa đơn, báo cáo PDF thành cột Excel gọn gàng.
- Chọn linh hoạt phạm vi trang (ví dụ `1-3, 5`) và chế độ xuất: **Mỗi trang 1 sheet** (`Trang_1`, `Trang_2`...) hoặc **Gộp chung 1 sheet** (`Tong_Hop`).
- **Xem trước & chỉnh sửa trực tiếp từng ô (Interactive Table Preview)** trước khi tải file `.xlsx`.
- Tự động phát hiện PDF dạng ảnh (scan) và cho phép bật **OCR Tiếng Việt (`vie+eng`)** trong 1 cú nhấp chuột.

### 2. Chuyển đổi PDF → Word (`.docx`)
- **Chế độ văn bản & bảng chỉnh sửa được (`editable`):** Tự động tái tạo tiêu đề, đoạn văn và bảng Word có viền (`Table`) để tiếp tục soạn thảo dễ dàng.
- **Chế độ giữ nguyên bố cục 1:1 (`layout-image`):** Kết xuất trang PDF sắc nét vào tài liệu `.docx` khi cần giữ đúng giao diện gốc.
- Hỗ trợ nhận dạng chữ OCR Tiếng Việt cho tài liệu scan.

### 3. Trình sửa PDF trực tuyến (Full PDF Editor)
- **Chỉnh sửa nội dung tiếng Việt có dấu:** Thêm chữ UTF-8 sắc nét (nhúng font Noto Sans), chọn cỡ chữ, màu sắc, in đậm.
- **Công cụ chú thích & bảo mật:** Xóa trắng (`whiteout`), che đen thông tin nhạy cảm (`redact`), tô sáng (`highlight`), vẽ tay tự do (`draw`), vẽ khung (`rect`), đường thẳng (`line`).
- **Ký tên & chèn hình ảnh:** Vẽ chữ ký tay trực tiếp trên canvas hoặc tải ảnh chữ ký/con dấu (PNG/JPG) rồi kéo thả & thay đổi kích thước.
- **Quản lý trang nâng cao:** Gộp nhiều file PDF (`Merge`), tách trang hiện tại (`Split`), xoay 90°, di chuyển thứ tự, nhân bản, xóa trang, đóng **Watermark** và **Đánh số trang tự động** (`Trang X / Y`), hỗ trợ **Undo / Redo** & Zoom.
- **File PDF Tiếng Việt mẫu 1-click:** Tạo nhanh tài liệu PDF tiếng Việt 2 trang có bảng biểu để thử nghiệm ngay cả Chuyển đổi và Sửa PDF.

---

## Bảo mật & Tuân thủ Pháp lý / Privacy & Legal Compliance

VietPDF Studio được thiết kế theo nguyên tắc **Minh bạch và Bảo vệ dữ liệu ngay từ kiến trúc (Privacy by Design)**:

- **Chính sách Bảo mật ([PRIVACY_POLICY.md](./PRIVACY_POLICY.md)):**
  - Tuân thủ **Nghị định 13/2023/NĐ-CP** về bảo vệ dữ liệu cá nhân, **Luật An toàn thông tin mạng số 86/2015/QH13**, **Luật An ninh mạng số 24/2018/QH14**, tham chiếu tiêu chuẩn **GDPR**.
  - Tài liệu người dùng **không rời khỏi trình duyệt**, không có backend lưu trữ, không sử dụng cookie quảng cáo hay theo dõi hành vi.
- **Điều khoản Sử dụng ([TERMS_OF_SERVICE.md](./TERMS_OF_SERVICE.md)):**
  - Căn cứ **Luật Giao dịch điện tử số 20/2023/QH15**, **Luật Sở hữu trí tuệ** (sửa đổi 2022), **Luật Bảo vệ quyền lợi người tiêu dùng số 19/2023/QH15**, và **Điều 341 Bộ luật Hình sự 2015 (sửa đổi 2017)**.
  - **Nghiêm cấm** sử dụng công cụ để làm giả, tẩy xóa hoặc sửa đổi trái phép hóa đơn GTGT, chứng từ kế toán, hợp đồng, văn bằng, giấy tờ tùy thân hoặc tài liệu cơ quan/tổ chức.

---

## Công nghệ sử dụng / Tech Stack

| Thành phần | Thư viện / Công cụ |
| :--- | :--- |
| Giao diện & Build | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Lucide Icons |
| Đọc & Render PDF | `pdfjs-dist` |
| Tạo & Chỉnh sửa PDF | `pdf-lib`, `@pdf-lib/fontkit`, Noto Sans Vietnamese UTF-8 |
| Xuất Excel & Word | `xlsx` (SheetJS), `docx` |
| OCR Tiếng Việt cục bộ | `tesseract.js` (`vie+eng`) |
| Định tuyến SPA tĩnh | Hash-based routing (`#/`, `#/convert-excel`, `#/convert-docx`, `#/editor`, `#/privacy`, `#/terms`, `#/copyright`, `#/donate-policy`) |

---

## Phát triển cục bộ / Local Development

Yêu cầu môi trường: **Node.js >= 20** (khuyến nghị Node.js 22 LTS).

```bash
# 1. Clone repository
git clone https://github.com/Nhh124/vietpdf-studio.git
cd vietpdf-studio

# 2. Cài đặt dependencies
npm install

# 3. Chạy môi trường phát triển (Hot Reload)
npm run dev
```

Các lệnh hữu ích khác:

```bash
# Kiểm tra kiểu TypeScript
npm run typecheck

# Build bản production tĩnh vào thư mục dist/
npm run build

# Xem trước bản build production tại máy
npm run preview
```

---

## Triển khai tự động lên GitHub Pages / GitHub Pages Deployment

Dự án đã tích hợp sẵn workflow CI/CD tại [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) và cấu hình `base: './'` trong `vite.config.ts`.

### Cách kích hoạt trong 2 bước:
1. Đẩy mã nguồn lên nhánh `main` trên repository GitHub của bạn (`Nhh124/vietpdf-studio`).
2. Vào **Settings → Pages → Build and deployment → Source**, chọn **GitHub Actions**.

Mỗi khi có commit mới lên nhánh `main` (hoặc chạy tay qua tab **Actions → Deploy VietPDF Studio to GitHub Pages → Run workflow**), GitHub Actions sẽ tự động:
- Cài đặt gói bằng `npm ci` trên Node 22,
- Build ứng dụng tĩnh bằng `npm run build`,
- Tải lên artifact `./dist` và triển khai trực tiếp lên **GitHub Pages**.

---

## Ủng hộ dự án / Support the Author ☕

**VietPDF Studio** hoàn toàn **miễn phí 100%, không quảng cáo, không giới hạn tính năng**. Nếu công cụ giúp công việc của bạn nhanh hơn và an toàn hơn, bạn có thể mời tác giả một ly cà phê (hoàn toàn tự nguyện):

| Thông tin | Chi tiết |
| :--- | :--- |
| **Tác giả** | Nguyễn Hoàng Hải ([`@Nhh124`](https://github.com/Nhh124/vietpdf-studio)) |
| **Ngân hàng** | Ngân hàng TMCP Quân Đội (**MB Bank**) |
| **Số tài khoản** | `0966251332` |
| **Chủ tài khoản** | `NGUYEN HOANG HAI` |
| **Nội dung gợi ý** | `Ung ho VietPDF Studio` |

<p align="left">
  <img src="./public/assets/qr-donate-card.png" alt="Mã QR MB Bank ủng hộ VietPDF Studio" width="220" />
</p>

> Mọi khoản ủng hộ đều mang tính tự nguyện khích lệ tác giả duy trì dự án mã nguồn mở, không phải giao dịch mua bán dịch vụ và không ảnh hưởng tới quyền sử dụng miễn phí mọi tính năng. Xem chi tiết tại mục **Chính sách Ủng hộ (Donate)** trong ứng dụng (`#/donate-policy`).

---

© 2026 **VietPDF Studio** — Phát triển bởi **Nguyễn Hoàng Hải**.
