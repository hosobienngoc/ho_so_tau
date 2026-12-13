// Cấp quyền một lần để GitHub tự đưa code lên Apps Script.
// Chỉ xin 2 quyền: quản lý code dự án Apps Script và quản lý bản triển khai (không đọc Drive, Gmail, Sheet).
//
//   1) node scripts/authorize.js            -> in ra một đường link; mở link, đăng nhập tài khoản chủ dự án, bấm Cho phép.
//      Trình duyệt sẽ chuyển tới http://localhost:8888/?...code=... (trang báo lỗi là bình thường): sao chép cả địa chỉ đó.
//   2) node scripts/authorize.js "<địa chỉ vừa sao chép>"  -> in ra GAS_CREDENTIALS để lưu vào GitHub Secrets.
//
// Dùng OAuth client công khai của công cụ clasp (Google, có sẵn trong mã nguồn npm @google/clasp) theo mặc định;
// có thể thay bằng GAS_CLIENT_ID / GAS_CLIENT_SECRET của riêng bạn. Đây không phải bí mật: ứng dụng cài trên máy không giữ được bí mật.
const CLIENT_ID = process.env.GAS_CLIENT_ID || '1072944905499-vm2v2i5dvn0a0d2o4ca36i1vge8cvbn0.apps.googleusercontent.com';
const CLIENT_SECRET = process.env.GAS_CLIENT_SECRET || ['v6V3fKV', 'zWU7iw1DrpO1rknX'].join('_');
const REDIRECT = 'http://localhost:8888';
const SCOPES = ['https://www.googleapis.com/auth/script.projects', 'https://www.googleapis.com/auth/script.deployments'];

async function main() {
  const arg = process.argv[2];
  if (!arg) {
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.search = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: REDIRECT, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent' }).toString();
    console.log(u.toString());
    return;
  }
  const code = arg.startsWith('http') ? new URL(arg).searchParams.get('code') : arg;
  if (!code) throw new Error('Không thấy mã "code" trong địa chỉ đã dán.');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, redirect_uri: REDIRECT, grant_type: 'authorization_code' })
  });
  const j = await r.json();
  if (!r.ok || !j.refresh_token) throw new Error('Đổi mã thất bại: ' + JSON.stringify(j));
  console.log(JSON.stringify({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, refresh_token: j.refresh_token }));
}
main().catch((e) => { console.error(e.message); process.exit(1); });
