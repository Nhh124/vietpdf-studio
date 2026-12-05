# Chính sách Bảo mật & Bảo vệ Dữ liệu Cá nhân — VietPDF Studio

**Ngày hiệu lực / Cập nhật lần cuối:** 05/12/2026  
**Phiên bản:** 1.0  
**Đơn vị phát triển / Tác giả:** Nguyễn Hoàng Hải ([github.com/Nhh124/vietpdf-studio](https://github.com/Nhh124/vietpdf-studio))

---

## 1. Giới thiệu & Căn cứ pháp lý

**VietPDF Studio** là công cụ chuyển đổi PDF sang Excel (`.xlsx`), Word (`.docx`) và chỉnh sửa PDF trực tuyến mã nguồn mở, được xây dựng theo nguyên tắc **Bảo vệ quyền riêng tư ngay từ khâu thiết kế (Privacy by Design)** và **Tối thiểu hóa dữ liệu (Data Minimization)**.

Chính sách này được ban hành dựa trên và tuân thủ nghiêm ngặt các văn bản quy phạm pháp luật hiện hành của nước Cộng hòa Xã hội Chủ nghĩa Việt Nam, đồng thời tham chiếu các chuẩn mực bảo vệ dữ liệu quốc tế:

- **Nghị định số 13/2023/NĐ-CP** ngày 17/04/2023 của Chính phủ về bảo vệ dữ liệu cá nhân;
- **Luật An toàn thông tin mạng số 86/2015/QH13**;
- **Luật An ninh mạng số 24/2018/QH14**;
- Tham chiếu **Quy định chung về bảo vệ dữ liệu của Liên minh Châu Âu (GDPR — EU 2016/679)**.

---

## 2. Cam kết Kiến trúc Zero-Server Upload (Xử lý 100% cục bộ trên trình duyệt)

VietPDF Studio cam kết vận hành hoàn toàn ở phía trình duyệt người dùng (**100% Client-Side Processing**):

1. **Không truyền tệp lên máy chủ:** Toàn bộ tệp PDF, hình ảnh, chữ ký, bảng tính Excel (`.xlsx`) và tài liệu Word (`.docx`) do bạn chọn hoặc xuất ra **chỉ tồn tại trong bộ nhớ tạm (RAM) của trình duyệt** trên chính thiết bị của bạn.
2. **Không lưu trữ đám mây:** VietPDF Studio không có máy chủ lưu trữ tệp người dùng, không tạo bản sao tài liệu, không chia sẻ dữ liệu cho bên thứ ba và không sử dụng tài liệu của bạn cho bất kỳ mục đích phân tích hay huấn luyện AI nào.
3. **Tự động giải phóng bộ nhớ:** Ngay khi bạn đóng tab, tải lại trang (`F5`) hoặc thoát trình duyệt, toàn bộ dữ liệu tài liệu trong bộ nhớ tạm sẽ tự động bị xóa sạch.
4. **Khả năng tự kiểm chứng:** Người dùng có thể mở công cụ dành cho nhà phát triển (DevTools `F12` → tab **Network**) trong quá trình chuyển đổi hoặc chỉnh sửa PDF để kiểm chứng rằng không có bất kỳ dữ liệu tệp nào được gửi ra ngoài thiết bị.

---

## 3. Dữ liệu lưu trữ cục bộ (`localStorage`) & Cookie

- VietPDF Studio **không yêu cầu đăng ký tài khoản** và không thu thập họ tên, địa chỉ email, số điện thoại hay thông tin định danh cá nhân của người dùng.
- VietPDF Studio **không sử dụng Cookie quảng cáo** và **không nhúng công cụ theo dõi hành vi bên thứ ba** (như Google Analytics, Facebook Pixel, hay trình ghi phiên màn hình).
- Ứng dụng chỉ lưu tối đa **03 khóa tùy chọn cục bộ** trong bộ nhớ `localStorage` ngay trên trình duyệt của người dùng:

| Tên khóa (`localStorage`) | Mục đích sử dụng | Gửi lên máy chủ? |
| :--- | :--- | :---: |
| `vietpdf_consent_v1` | Ghi nhận người dùng đã đọc và đồng ý thông báo bảo mật & điều khoản sử dụng để không hiển thị lại thanh thông báo. | **Không** |
| `vietpdf_qr_widget_collapsed` | Lưu tùy chọn mở rộng hoặc thu gọn khung mã QR ủng hộ ở góc dưới bên phải màn hình. | **Không** |
| `vietpdf_gemini_api_key_local` | (Tùy chọn) Lưu Google Gemini API Key cá nhân nếu người dùng chủ động bật chế độ **AI Vision BYOK** tại trang **Scan Ảnh → Excel**. | **Không gửi về tác giả** |

Người dùng có thể xóa 02 khóa này bất kỳ lúc nào trực tiếp tại mục **Chính sách Bảo mật** ngay trong ứng dụng hoặc thông qua phần cài đặt xóa dữ liệu trang web của trình duyệt.

---

## 4. Minh bạch dịch vụ bên thứ ba khi tải tài nguyên tĩnh

Là một ứng dụng web tĩnh (Static Web App), trình duyệt của người dùng chỉ thực hiện các kết nối cần thiết tới hạ tầng phân phối tài nguyên sau:

| Dịch vụ / Hạ tầng | Thời điểm kích hoạt | Phạm vi dữ liệu & Mục đích |
| :--- | :--- | :--- |
| **GitHub Pages** | Khi truy cập ứng dụng | Lưu trữ và phân phối mã nguồn tĩnh (HTML, CSS, JavaScript, phông chữ PDF). GitHub có thể ghi nhận nhật ký HTTP tiêu chuẩn (địa chỉ IP, User-Agent) phục vụ an toàn hạ tầng theo [Chính sách Quyền riêng tư của GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). |
| **Google Fonts** | Khi tải giao diện | Tải phông chữ tiếng Việt (`Be Vietnam Pro`) để hiển thị giao diện sắc nét. |
| **jsDelivr / Tesseract CDN** | **Chỉ khi người dùng chủ động bật OCR Tiếng Việt** | Tải tệp mô hình ngôn ngữ (`vie`, `eng`) và nhân WebAssembly của `Tesseract.js` về trình duyệt. Nội dung tệp scan của bạn vẫn chỉ xử lý cục bộ trên thiết bị, không gửi lên CDN. |
| **VietQR API (`img.vietqr.io`)** | **Chỉ khi người dùng mở hộp thoại Ủng hộ (Donate)** ở chế độ QR tự điền số tiền | Chỉ gửi tham số số tiền ủng hộ và lời nhắn chuyển khoản để tạo ảnh mã VietQR. Người dùng hoàn toàn có thể chọn tab **QR gốc MB** để xem ảnh tĩnh có sẵn trong ứng dụng mà không gọi VietQR API. |
| **Google Gemini API (Tùy chọn BYOK)** | **Chỉ khi người dùng chủ động chọn chế độ AI Vision** & nhập API Key cá nhân tại trang **Scan Ảnh → Excel** | Ảnh bảng đã cắt được trình duyệt gửi trực tiếp tới Google Generative Language API theo chính sách quyền riêng tư của Google; không đi qua bất kỳ máy chủ nào của VietPDF Studio. Chế độ mặc định **Cục bộ Pro** vẫn giữ nguyên 100% Zero-Server Upload. |

---

## 5. Quyền của chủ thể dữ liệu theo Điều 9 Nghị định 13/2023/NĐ-CP

Phù hợp với **Điều 9 Nghị định 13/2023/NĐ-CP**, người dùng được bảo đảm đầy đủ các quyền của chủ thể dữ liệu, bao gồm:

- **Quyền được biết** về hoạt động xử lý dữ liệu;
- **Quyền đồng ý** và **quyền rút lại sự đồng ý**;
- **Quyền truy cập, chỉnh sửa** và **quyền xóa dữ liệu**;
- **Quyền hạn chế xử lý** và **quyền phản đối xử lý dữ liệu**;
- **Quyền khiếu nại, tố cáo, khởi kiện** và **quyền yêu cầu bồi thường thiệt hại** theo quy định pháp luật.

Do VietPDF Studio không thu thập và không lưu giữ dữ liệu cá nhân hay nội dung tệp của bạn trên bất kỳ máy chủ nào, bạn luôn giữ toàn quyền kiểm soát trực tiếp trên chính thiết bị của mình.

---

## 6. Bảo vệ dữ liệu trẻ em

VietPDF Studio không chủ đích thu thập dữ liệu cá nhân của trẻ em dưới 16 tuổi. Vì mọi xử lý tệp đều diễn ra hoàn toàn cục bộ trên thiết bị người dùng, không có thông tin cá nhân nào của trẻ em được truyền tải hoặc lưu giữ trên hệ thống của dự án.

---

## 7. Cập nhật chính sách & Đầu mối liên hệ

Chính sách Bảo mật này có thể được cập nhật để phản ánh các thay đổi về quy định pháp luật hoặc tính năng mới của ứng dụng. Ngày cập nhật mới nhất luôn được ghi rõ ở đầu văn bản.

Mọi thắc mắc, phản ánh lỗ hổng bảo mật hoặc yêu cầu liên quan đến bảo vệ dữ liệu cá nhân, vui lòng liên hệ:

- **Tác giả / Phụ trách bảo vệ dữ liệu:** Nguyễn Hoàng Hải
- **Kho mã nguồn & Kênh tiếp nhận chính thức:** [https://github.com/Nhh124/vietpdf-studio](https://github.com/Nhh124/vietpdf-studio) (qua mục **GitHub Issues**)
- **Thời gian phản hồi dự kiến:** 03 – 05 ngày làm việc.
