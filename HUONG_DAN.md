# Hướng dẫn hệ thống Hồ sơ tàu Biển Ngọc

## Hệ thống gồm hai phần

| Phần | Nằm ở đâu | Làm gì |
| --- | --- | --- |
| **Giao diện** | GitHub Pages: <https://hosobienngoc.github.io/ho_so_tau/> | Trang mọi người mở để làm việc, có logo Biển Ngọc khi thêm vào màn hình chính điện thoại |
| **Máy chủ dữ liệu** | Google Apps Script (tài khoản hosobienngoc@gmail.com) | Đăng nhập, phân quyền, đọc/ghi dữ liệu, gửi email nhắc hạn, sao lưu |
| **Dữ liệu** | Google Sheet `HoSoTau_DB` và thư mục Drive `HoSoTau - Bien Ngoc` | Giữ nguyên như trước, không di chuyển |

Mã nguồn nằm trong kho GitHub này. Khi code mới được đưa vào nhánh `main`, GitHub tự kiểm thử, tự đưa code lên Apps Script (giữ nguyên link) và tự cập nhật trang GitHub Pages. Không cần dán code tay nữa.

Link Apps Script cũ (`script.google.com/macros/s/…/exec`) và **mã QR đã in vẫn mở được** như trước.

## Việc cần làm một lần để chuyển sang cách mới

1. **Bật Apps Script API**: đăng nhập hosobienngoc@gmail.com, mở <https://script.google.com/home/usersettings>, bật **Google Apps Script API**.
2. **Lấy 2 thông tin** trong dự án Apps Script đang chạy:
   - **Mã tập lệnh (Script ID)**: bánh răng **Cài đặt dự án** → mục **Mã nhận dạng** → **Mã tập lệnh**.
   - **Link ứng dụng web**: **Triển khai** → **Quản lý các bản triển khai** → sao chép **URL ứng dụng web** (dạng `https://script.google.com/macros/s/…/exec`).
3. **Cấp quyền cho GitHub đưa code lên** (một lần): mở link cấp quyền (Claude gửi, hoặc chạy `node scripts/authorize.js`), chọn hosobienngoc@gmail.com → **Cho phép**. Trình duyệt chuyển sang một trang báo lỗi `localhost`, đó là bình thường: sao chép **toàn bộ địa chỉ** trên thanh địa chỉ và gửi lại. Quyền này chỉ cho phép sửa code và bản triển khai Apps Script, không đọc được Drive, Sheet hay Gmail.
4. Bấm **Merge** pull request trên GitHub. Vài phút sau trang <https://hosobienngoc.github.io/ho_so_tau/> chạy.

Ba thông tin ở bước 2 và 3 được cất trong **GitHub → Settings → Secrets and variables → Actions** với tên `GAS_CREDENTIALS` (và `GAS_DEPLOYMENT_ID` nếu có nhiều bản triển khai). ID dự án nằm trong `apps-script/deploy.json`. Link ứng dụng web được ghi vào file `web/config.js`.

> Không muốn cấp quyền? Vẫn chạy được: dán nội dung `Code.gs` và `Index.html` mới (tải ở mục **Actions → lần chạy mới nhất → build**, thư mục `apps-script`) vào Apps Script như trước, rồi **Triển khai → Quản lý các bản triển khai → bút chì → Phiên bản mới → Triển khai**.

## Thêm vào màn hình chính điện thoại (có logo)

Mở <https://hosobienngoc.github.io/ho_so_tau/> trên điện thoại:

- **iPhone (Safari):** Chia sẻ → **Thêm vào MH chính**.
- **Android (Chrome):** ⋮ → **Thêm vào màn hình chính** / **Cài đặt ứng dụng**.

Xóa lối tắt cũ (chữ "H" hoặc trang Netlify) nếu có. Trang Netlify cũ không cần nữa.

## Tự đọc ngày hết hạn từ file tải lên

Khi thêm giấy tờ hoặc bấm "Gia hạn" / "+ Bản mới", chỉ cần chụp ảnh hoặc chọn file PDF: hệ thống tự đọc **ngày hết hạn**, **ngày cấp** và **số hiệu** rồi điền sẵn (ô được điền sẽ tô vàng). Luôn kiểm tra lại trước khi bấm Lưu.

- PDF có sẵn chữ (bản xuất từ máy tính) được đọc ngay trên điện thoại.
- Ảnh chụp và PDF scan được gửi cho Google Drive nhận dạng chữ (miễn phí), bản tạm bị xóa ngay sau khi đọc.
- Ô bạn đã tự gõ sẽ không bị ghi đè. Nếu không đọc được, bấm "🔍 Thử lại" hoặc nhập tay.
- Để dùng được, Apps Script phải có tệp `appsscript.json` mới (bật dịch vụ Drive API). Nếu báo "Chưa bật dịch vụ Drive API", hãy cập nhật cả `Code.gs` và `appsscript.json` theo phần dưới.

## Vai trò

| Vai trò | Được làm |
| --- | --- |
| Quản trị | Mọi việc: tài khoản, tàu, loại giấy, cấu hình, xóa hồ sơ, đổi link công khai |
| Biên tập | Thêm, sửa, gia hạn hồ sơ và bật công khai giấy tờ, trên các tàu được giao |
| Người xem | Xem và tải file của các tàu được giao |
| Khách (không đăng nhập) | Chỉ xem các giấy được đánh dấu công khai, qua link hoặc mã QR của tàu |

## Khi gặp sự cố

| Tình huống | Cách xử lý |
| --- | --- |
| Trang báo "Không kết nối được máy chủ" | Kiểm tra mạng. Nếu báo "thiếu doPost": Apps Script chưa có bản mới, xem mục Actions trên GitHub. |
| Trang báo "Chưa nối với máy chủ" | File `web/config.js` chưa có link ứng dụng web. |
| Mục **Actions** trên GitHub báo đỏ ở bước Apps Script | Bấm vào để xem lý do. Thường gặp: chưa bật Apps Script API (bước 1), hoặc quyền đã hết hạn (làm lại bước 3). |
| Quên mật khẩu admin | Trong trình soạn thảo Apps Script chọn hàm `resetAdminPassword` → Chạy. Mật khẩu trở về `admin`. |
| Người dùng quên mật khẩu | Quản trị → Người dùng → chọn người đó → nhập mật khẩu mới. |
| Tài khoản bị khóa 15 phút vì nhập sai 5 lần | Chờ 15 phút, hoặc admin tích "Mở khóa tạm" trong tài khoản đó. |
| Không nhận email nhắc | Kiểm tra email trong tài khoản người dùng; xem Quản trị → Nhật ký dòng "nhac han". |
| Đổi giờ gửi nhắc | Quản trị → Cấu hình → "Giờ gửi nhắc". |
| Đổi địa chỉ giao diện trong email/QR | Quản trị → Cấu hình → "Địa chỉ giao diện web". |

Không sửa tay tên cột trong file `HoSoTau_DB`. Nên sửa dữ liệu qua giao diện để giữ nhật ký.

## Cài mới từ đầu (khi chưa có Apps Script)

1. Đăng nhập Google, mở <https://script.google.com> → **Dự án mới**.
2. Dán 5 file trong thư mục `apps-script` của bản build (`Code.gs`, `Index.html`, `PdfLib.html`, `PdfWorker.html`, `appsscript.json`).
3. Chọn hàm **setup** → **Chạy** → cấp quyền. Hệ thống tự tạo CSDL, thư mục Drive, tài khoản `admin`/`admin` và lịch nhắc hạn.
4. **Triển khai → Tùy chọn triển khai mới → Ứng dụng web**: Thực thi dưới dạng **Tôi**, Người có quyền truy cập **Bất kỳ ai**.
5. Làm tiếp các bước ở mục "Việc cần làm một lần" phía trên.

## Bật nhắc qua Zalo (tùy chọn)

Cần Zalo Official Account đã xác thực, ứng dụng Zalo for Developers liên kết OA, và một mẫu ZNS đã duyệt có 4 tham số `ten_tau`, `loai_giay`, `ngay_het_han`, `tinh_trang`. Vào **Quản trị → Cấu hình**: bật Zalo, nhập mã mẫu ZNS, App ID, `ZALO_SECRET_KEY` và `ZALO_REFRESH_TOKEN`.
