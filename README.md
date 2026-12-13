# Hồ sơ tàu Biển Ngọc

Hệ thống quản lý giấy tờ tàu: giao diện tĩnh trên **GitHub Pages**, máy chủ là **Google Apps Script** (API JSON qua `doPost`), dữ liệu trong **Google Sheet**, file/ảnh trong **Google Drive**.

Người dùng: xem [HUONG_DAN.md](HUONG_DAN.md).

## Cấu trúc

| Đường dẫn | Nội dung |
| --- | --- |
| `apps-script/Code.gs` | Toàn bộ máy chủ: `doPost` (API cho GitHub Pages), `doGet` (giao diện cũ cho link/QR đã in), đăng nhập, phân quyền, hồ sơ, Drive, nhắc hạn, sao lưu |
| `src/Index.html` | Giao diện, dùng chung cho GitHub Pages và Apps Script |
| `web/` | `config.js` (link API Apps Script), `manifest.webmanifest` |
| `assets/` | Logo, biểu tượng màn hình chính |
| `build.js` | Đóng gói ra `dist/apps-script/` và `dist/web/` |
| `scripts/deploy-apps-script.js` | Đưa code lên Apps Script qua Apps Script API, cập nhật bản triển khai giữ nguyên URL |
| `scripts/authorize.js` | Cấp quyền một lần (chỉ `script.projects`, `script.deployments`) để tạo `GAS_CREDENTIALS` |
| `test/` | Giả lập Apps Script trong Node, kiểm thử máy chủ và giao diện (Playwright) |

## Lệnh

```bash
npm ci
npm test          # build + kiểm thử máy chủ và gói web
npm run test:ui   # kiểm thử giao diện bằng Chromium (cần Playwright)
```

Push lên `main`: GitHub Actions chạy kiểm thử → đưa code lên Apps Script (nếu có secrets `GAS_CREDENTIALS`, `GAS_SCRIPT_ID`) → triển khai GitHub Pages.
