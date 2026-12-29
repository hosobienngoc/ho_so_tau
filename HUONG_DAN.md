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

## Giấy có nhiều hạn (đăng kiểm)

Giấy đăng kiểm của tàu và xuồng theo dõi riêng bốn hạn kiểm tra: **Định kỳ, Hàng năm, Trên đà, Trung gian**.

- Khi tải ảnh lên, hệ thống tự đọc các hạn này; hạn nào không có trên giấy thì để trống. Ảnh chụp xoay ngang được tự xoay để đọc lại. Luôn đối chiếu với giấy trước khi lưu.
- **Hạn gần nhất** tự tính từ các hạn đã nhập và quyết định giấy còn hạn hay sắp hết hạn.
- Lịch, email và Zalo báo từng hạn riêng, ghi rõ tên hạn. Các hạn trùng ngày được gộp một dòng.
- Kiểm tra xong một hạn (VD hàng năm): bấm **Sửa** để nhập ngày mới, hoặc **Gia hạn** nếu được cấp giấy mới.
- Đổi danh sách hạn hoặc thêm cho loại giấy khác: **Quản trị → Loại giấy tờ → Các hạn ghi trên giấy**.

Giấy đăng kiểm đã lưu trước đây vẫn dùng một ngày hết hạn cho tới khi được bổ sung các hạn.

## Xuồng đi kèm tàu

Mỗi tàu có một xuồng nhỏ chở khách. Trong trang của từng tàu, mục **Xuồng đi kèm** nằm dưới giấy tờ của tàu, có sẵn ba loại: **Đăng ký xuồng** (vô thời hạn), **Đăng kiểm xuồng** và **Bảo hiểm xuồng** (có thời hạn).

- Thêm, gia hạn, xem file, giữ bản cũ và bật công khai giống hệt giấy tờ của tàu. Quyền xem, sửa theo quyền của tàu đó.
- **Báo hạn** cùng cách với giấy tờ tàu: Tổng quan, lịch hết hạn, email và Zalo. Giấy bắt buộc chưa có thì báo thiếu.
- **Sửa thông tin xuồng** (quản trị viên): tên hoặc số hiệu, số đăng ký, ghi chú.
- **Chuyển sang tàu khác** (quản trị viên): xuồng đi cùng toàn bộ giấy tờ, kể cả bản cũ và file trên Drive. Tàu nhận đang có xuồng thì hai xuồng đổi chỗ cho nhau. Tàu không còn xuồng thì không bị báo thiếu giấy xuồng; bấm **+ Thêm xuồng** khi có xuồng mới.
- Tàu không có xuồng: trong **Sửa thông tin tàu**, bỏ chọn "Tàu có xuồng chở khách đi kèm"; giấy tờ xuồng đã lưu vẫn được giữ nhưng không hiện, không báo thiếu và không nhắc hạn.
- Thêm loại giấy khác cho xuồng, đổi mốc nhắc: **Quản trị → Loại giấy tờ**, ô **Giấy của** chọn "Xuồng đi kèm".

File nằm trong thư mục Drive của tàu, thư mục con `Xuong`.

## Hợp đồng công ty

Mục **Hợp đồng** trên thanh menu quản lý hợp đồng với các đối tác, tách khỏi hồ sơ tàu.

- **Thêm hợp đồng**: chọn file PDF, Word hoặc ảnh. Hệ thống tự đọc số hợp đồng, tên, đối tác, mã số thuế, giá trị, ngày ký, ngày hiệu lực, ngày hết hạn và tô vàng các ô đã điền. Luôn đối chiếu với hợp đồng trước khi lưu. Bản scan dài hoặc mờ có thể đọc thiếu.
- **Tìm nhanh**: gõ tên đối tác, số hợp đồng, số tiền hoặc một cụm từ nằm trong file. Không cần gõ dấu. Kết quả hiện đoạn chữ có cụm từ đó.
- **Nội dung cần đọc theo từng loại**: vào **Quản trị → Loại hợp đồng**, chọn loại, thêm mục (VD "Đặt cọc") và từ khóa đứng trước thông tin đó trong hợp đồng (VD "tiền đặt cọc, tiền ký quỹ"). Khi lưu, các hợp đồng cũ cùng loại được đọc lại để điền ô còn trống; ô đã có thì giữ nguyên. Mục tự đọc chưa ai kiểm tra có dấu 🔍.
- **Gia hạn** tạo bản mới và giữ bản cũ. **Thanh lý** ngừng nhắc hạn nhưng vẫn giữ hồ sơ để tra cứu.
- **Nhắc hạn** qua email và Zalo Bot cùng lịch với giấy tờ tàu, gửi cho quản trị viên và người phụ trách hợp đồng.
- **Ai xem được**: chỉ quản trị viên. Muốn cho người khác xem hoặc sửa, mở tài khoản của họ trong **Quản trị → Người dùng** và chọn quyền ở ô **Hợp đồng công ty**.
- Nếu tự nhận nhầm công ty mình là đối tác, sửa ô "Tên công ty mình" trong **Quản trị → Cấu hình**.

File nằm trong thư mục Drive `HoSoTau - Bien Ngoc/_HopDong`, chia theo loại.

## Vai trò

| Vai trò | Được làm |
| --- | --- |
| Quản trị | Mọi việc: tài khoản, tàu, loại giấy, cấu hình, xóa hồ sơ, đổi link công khai |
| Biên tập | Thêm, sửa, gia hạn hồ sơ và bật công khai giấy tờ, trên các tàu được giao |
| Người xem | Xem và tải file của các tàu được giao |
| Khách (không đăng nhập) | Chỉ xem các giấy được đánh dấu công khai, qua link hoặc mã QR của tàu |

## Kiểm tra đang chạy bản nào

Bấm vào **chữ cái tròn** (avatar) góc trên bên phải: dòng **Phiên bản** cho biết số phiên bản của giao diện (GitHub Pages) và của máy chủ (Apps Script). Hai số phải **giống nhau**. Nếu khác, hoặc máy chủ hiện "cũ (chưa có số)", nghĩa là Apps Script chưa chạy bản mới: dán `Code.gs` mới, rồi **Triển khai → Quản lý các bản triển khai → bút chì → Phiên bản: Phiên bản mới → Triển khai**. Mục **Quản trị → Cấu hình** cũng ghi cả hai số.

Mỗi lần cập nhật, số phiên bản được tăng (ghi trong `package.json` và `APP.VERSION` ở đầu `Code.gs`, hai chỗ phải giống nhau, nếu không bước kiểm thử sẽ báo lỗi).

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

## Gửi nhắc hạn qua Zalo

Có hai cách. Nên dùng **Zalo Bot**: miễn phí, chỉ cần một tài khoản Zalo cá nhân.

| | Zalo Bot (khuyên dùng) | Zalo ZNS |
| --- | --- | --- |
| Chi phí | Miễn phí | Khoảng 250 đ/tin, cộng phí gói Zalo OA |
| Điều kiện | Tài khoản Zalo bình thường | Zalo OA doanh nghiệp đã xác thực (giấy phép kinh doanh), mẫu tin phải được Zalo duyệt |
| Nhân viên cần làm | Nhắn cho bot một tin, một lần | Không cần |
| Ghi chú | Bot chỉ nhắn được cho người đã từng nhắn bot | Zalo dành ZNS cho tin chăm sóc khách hàng |

### Bước 1: Tạo bot (khoảng 5 phút, trên điện thoại)

1. Mở Zalo, tìm **Zalo Bot Manager** (tài khoản chính thức của Zalo) và bấm vào.
2. Trong khung chat, bấm menu **Tạo bot**. Ứng dụng **Zalo Bot Creator** mở ra.
3. Đặt tên bắt đầu bằng chữ "Bot", ví dụ **Bot Biển Ngọc**, điền mô tả rồi bấm **Tạo Bot**.
4. Zalo nhắn cho bạn một tin có **Bot Token** (dạng `1234567890:AbCdEf…`). Token này như mật khẩu của bot: không gửi lên nhóm, không đưa người khác.

### Bước 2: Nhập token vào hệ thống

**Quản trị → Cấu hình**: tích ô **"TRUE để gửi nhắc qua Zalo Bot"**, dán token vào ô **ZALO_BOT_TOKEN**, bấm **Lưu cấu hình**. Ô token hiện chữ **Đã có** là xong.

### Bước 3: Mỗi người nhắn cho bot một lần

Gửi tên bot (hoặc link bot trong Zalo Bot Creator → chọn bot → thông tin bot) cho nhân viên cần nhận nhắc. Mỗi người mở bot và nhắn một tin bất kỳ, ví dụ "Xin chào". Bạn (quản trị viên) cũng làm như vậy. Lần đầu bấm **Tải người đã nhắn bot**, hệ thống đăng ký với Zalo để từ đó mọi tin nhắn tới bot được chuyển về ngay; nếu ai đó nhắn trước lúc này thì nhờ họ nhắn lại một tin.

### Bước 4: Liên kết Zalo với tài khoản

**Quản trị → Người dùng** → bấm vào người đó → mục **Zalo nhận nhắc hạn** → **Tải người đã nhắn bot** → chọn đúng tên Zalo của họ → **Lưu**. Bot nhắn xác nhận cho người đó, và trong danh sách người dùng có nhãn **Zalo**. Nên làm trong ngày nhân viên nhắn bot.

### Bước 5: Thử

**Quản trị → Nhắc hạn → Gửi Zalo thử cho tôi**. Zalo của bạn nhận một tin thử.

### Ai nhận, nhận khi nào

- Giống email: **quản trị viên** và **người phụ trách tàu** (đặt trong thông tin tàu). Muốn một nhân viên nhận nhắc cho tàu nào thì đặt họ làm người phụ trách tàu đó.
- Mỗi sáng vào giờ nhắc, mỗi người nhận **một tin** liệt kê các giấy tới mốc nhắc, có link mở hệ thống. Mỗi giấy chỉ nhắc một lần ở mỗi mốc.
- Gửi vào nhóm Zalo: Zalo đang thử nghiệm cho bot vào nhóm, khi mở rộng sẽ bổ sung.
- Đổi số Zalo: mở tài khoản → chọn **Bỏ liên kết Zalo** → Lưu, rồi làm lại bước 3 và 4.

| Tình huống | Cách xử lý |
| --- | --- |
| Báo "Bot Token không đúng" | Dán lại token, đủ cả phần trước và sau dấu hai chấm. |
| Bấm "Tải người đã nhắn bot" không thấy ai | Nhờ người đó nhắn lại cho bot rồi bấm **Tải lại**. |
| Báo "Zalo Bot báo lỗi 408" | Apps Script còn chạy bản cũ. Dán `Code.gs` mới rồi **Triển khai → Quản lý các bản triển khai → bút chì → Phiên bản: Phiên bản mới → Triển khai**. |
| Nhân viên không nhận được tin | Kiểm tra họ có nhãn **Zalo** và là người phụ trách tàu; xem **Quản trị → Nhật ký** dòng "nhac han". |

### Zalo ZNS (trả phí, không bắt buộc)

Cần Zalo Official Account đã xác thực, ứng dụng Zalo for Developers liên kết OA, và một mẫu ZNS đã duyệt có 4 tham số `ten_tau`, `loai_giay`, `ngay_het_han`, `tinh_trang`. Vào **Quản trị → Cấu hình**: bật Zalo ZNS, nhập mã mẫu ZNS, App ID, `ZALO_SECRET_KEY` và `ZALO_REFRESH_TOKEN`. ZNS gửi theo số điện thoại trong tài khoản người dùng.
