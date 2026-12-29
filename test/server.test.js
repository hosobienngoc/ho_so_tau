const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gas-mock');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
const DAY = 86400000;

function bootstrap() {
  const env = createEnv();
  env.ctx.setup();
  const login = env.ok(null, 'login', { username: 'admin', password: 'admin' });
  env.ok(login.token, 'changePassword', { oldPassword: 'admin', newPassword: '1234' });
  return { env, admin: login.token };
}
function addDays(n) { const d = new Date(Date.parse('2026-12-12T00:00:00Z') + n * DAY); return d.toISOString().slice(0, 10); }

test('setup tạo đủ bảng, loại giấy mặc định, admin, trigger và chạy lại không nhân đôi', () => {
  const env = createEnv();
  const out = env.ctx.setup();
  assert.match(out, /Cài đặt xong/);
  for (const n of ['Tau', 'LoaiGiayTo', 'HoSo', 'NguoiDung', 'Phien', 'NhatKyNhac', 'NhatKy', 'CauHinh']) assert.ok(env.sheet(n), n);
  assert.equal(env.sheet('Sheet1'), null);
  assert.equal(env.sheet('LoaiGiayTo').getLastRow(), 5);
  assert.equal(env.sheet('NguoiDung').getLastRow(), 2);
  assert.equal(env.state.triggers.length, 2);
  env.ctx.setup();
  assert.equal(env.sheet('LoaiGiayTo').getLastRow(), 5);
  assert.equal(env.sheet('NguoiDung').getLastRow(), 2);
  assert.equal(env.state.triggers.length, 2);
  const types = env.sheet('LoaiGiayTo').getDataRange().getValues().slice(1).map((r) => r[1]);
  assert.deepEqual(types, ['Đăng ký', 'Đăng kiểm', 'Vệ sinh an toàn thực phẩm', 'Bảo hiểm']);
});

test('đăng nhập lần đầu buộc đổi mật khẩu; kiểm tra độ dài tối thiểu 4', () => {
  const env = createEnv(); env.ctx.setup();
  const r = env.ok(null, 'login', { username: 'ADMIN', password: 'admin' });
  assert.equal(r.user.doi_mk, true);
  assert.equal(env.api(r.token, 'dashboard').code, 'MUST_CHANGE');
  assert.match(env.api(r.token, 'changePassword', { oldPassword: 'admin', newPassword: '123' }).error, /ít nhất 4/);
  assert.match(env.api(r.token, 'changePassword', { oldPassword: 'sai', newPassword: '1234' }).error, /không đúng/);
  env.ok(r.token, 'changePassword', { oldPassword: 'admin', newPassword: '1234' });
  assert.ok(env.ok(r.token, 'dashboard'));
  assert.equal(env.api(null, 'login', { username: 'admin', password: 'admin' }).ok, false);
  assert.ok(env.ok(null, 'login', { username: 'admin', password: '1234' }).token);
  // mật khẩu không lưu dạng gốc
  const row = env.sheet('NguoiDung').getDataRange().getValues()[1].join('|');
  assert.ok(!row.includes('1234'));
});

test('sai mật khẩu 5 lần thì khóa 15 phút', () => {
  const { env } = bootstrap();
  for (let i = 0; i < 5; i++) assert.equal(env.api(null, 'login', { username: 'admin', password: 'x' }).code, 'BAD_LOGIN');
  assert.equal(env.api(null, 'login', { username: 'admin', password: '1234' }).code, 'TEMP_LOCKED');
  env.advance(16 * 60000);
  assert.ok(env.ok(null, 'login', { username: 'admin', password: '1234' }).token);
  assert.equal(env.api(null, 'login', { username: 'khongco', password: 'x' }).error, 'Sai tên đăng nhập hoặc mật khẩu.');
});

test('phiên hết hạn sau 8 giờ, ghi nhớ giữ 7 ngày, đăng xuất hủy phiên', () => {
  const { env } = bootstrap();
  const short = env.ok(null, 'login', { username: 'admin', password: '1234' }).token;
  const long = env.ok(null, 'login', { username: 'admin', password: '1234', remember: true }).token;
  env.advance(9 * 3600000);
  assert.equal(env.api(short, 'me').code, 'AUTH');
  assert.ok(env.ok(long, 'me'));
  env.advance(7 * DAY);
  assert.equal(env.api(long, 'me').code, 'AUTH');
  const t = env.ok(null, 'login', { username: 'admin', password: '1234' }).token;
  env.ok(t, 'logout');
  assert.equal(env.api(t, 'me').code, 'AUTH');
  assert.equal(env.api('bogus', 'me').code, 'AUTH');
  assert.equal(env.api(null, 'me').code, 'AUTH');
});

test('quản lý tàu: thêm, trùng mã, nhập Excel, thư mục Drive', () => {
  const { env, admin } = bootstrap();
  const s = env.ok(admin, 'saveShip', { isNew: true, ma_tau: 'bn 01', ten_tau: 'Biển Ngọc 01', so_dang_ky: 'QN-1' });
  assert.equal(s.ma_tau, 'BN-01');
  assert.ok(s.folder_url);
  assert.match(env.api(admin, 'saveShip', { isNew: true, ma_tau: 'BN-01', ten_tau: 'X' }).error, /đã tồn tại/);
  assert.match(env.api(admin, 'saveShip', { isNew: true, ma_tau: '', ten_tau: 'X' }).error, /mã tàu/);
  const r = env.ok(admin, 'importShips', { rows: [
    { ma_tau: 'BN-02', ten_tau: 'Biển Ngọc 02' }, { ma_tau: 'BN-01', ten_tau: 'Biển Ngọc 01 (mới)' },
    { ma_tau: 'BN-02', ten_tau: 'lặp' }, { ma_tau: '', ten_tau: 'thiếu mã' }, { ma_tau: 'BN-03', ten_tau: 'Ba', nguoi_phu_trach: 'khongco' }
  ] });
  assert.deepEqual([r.created, r.updated, r.errors.length], [2, 1, 3]);
  const list = env.ok(admin, 'listShips');
  assert.equal(list.length, 3);
  assert.equal(list.find((x) => x.ma_tau === 'BN-01').ten_tau, 'Biển Ngọc 01 (mới)');
  const shipFolders = Object.values(env.folders).filter((f) => /^BN-0/.test(f.name));
  assert.equal(shipFolders.length, 3);
  env.ok(admin, 'saveShip', { ma_tau: 'BN-03', ten_tau: 'Ba', trang_thai: 'Ngừng' });
  assert.equal(env.ok(admin, 'listShips').length, 2);
  assert.equal(env.ok(admin, 'listShips', { includeStopped: true }).length, 3);
});

function withFleet() {
  const ctx = bootstrap();
  const { env, admin } = ctx;
  env.ok(admin, 'saveShip', { isNew: true, ma_tau: 'A', ten_tau: 'Tàu A' });
  env.ok(admin, 'saveShip', { isNew: true, ma_tau: 'B', ten_tau: 'Tàu B' });
  env.ok(admin, 'saveUser', { isNew: true, username: 'bientap', ho_ten: 'Biên Tập', email: 'bt@example.com', vai_tro: 'editor', tau: 'A', password: '1111', mustChange: false });
  env.ok(admin, 'saveUser', { isNew: true, username: 'xem', ho_ten: 'Người Xem', vai_tro: 'viewer', tau: 'B', password: '2222', mustChange: false });
  ctx.editor = env.ok(null, 'login', { username: 'bientap', password: '1111' }).token;
  ctx.viewer = env.ok(null, 'login', { username: 'xem', password: '2222' }).token;
  return ctx;
}

test('phân quyền theo vai trò và theo tàu', () => {
  const { env, admin, editor, viewer } = withFleet();
  assert.deepEqual(env.ok(editor, 'listShips').map((s) => s.ma_tau), ['A']);
  assert.deepEqual(env.ok(viewer, 'listShips').map((s) => s.ma_tau), ['B']);
  assert.equal(env.api(editor, 'getShip', { ma_tau: 'B' }).code, 'FORBIDDEN');
  assert.equal(env.api(editor, 'listUsers').code, 'FORBIDDEN');
  assert.equal(env.api(viewer, 'saveShip', { isNew: true, ma_tau: 'C', ten_tau: 'C' }).code, 'FORBIDDEN');
  const doc = { ma_tau: 'A', ma_loai: 'DANG_KY', so_hieu: '1', ngay_cap: '2025-01-01', uploads: [{ name: 'a.png', mime: 'image/png', data: PNG }] };
  assert.ok(env.ok(editor, 'saveDoc', doc).id);
  assert.equal(env.api(editor, 'saveDoc', { ...doc, ma_tau: 'B' }).code, 'FORBIDDEN');
  assert.equal(env.api(viewer, 'saveDoc', { ...doc, ma_tau: 'B' }).code, 'FORBIDDEN');
  // viewer không thấy public token, editor không xóa được
  const id = env.ok(admin, 'getShip', { ma_tau: 'A' }).groups[0].current[0].id;
  assert.equal(env.api(editor, 'deleteDoc', { id }).code, 'FORBIDDEN');
  // khóa tài khoản => phiên bị hủy
  env.ok(admin, 'saveUser', { username: 'bientap', vai_tro: 'editor', tau: 'A', trang_thai: 'Khóa' });
  assert.equal(env.api(editor, 'me').code, 'AUTH');
  assert.equal(env.api(null, 'login', { username: 'bientap', password: '1111' }).code, 'LOCKED');
  // luôn còn ít nhất một admin
  assert.match(env.api(admin, 'saveUser', { username: 'admin', vai_tro: 'viewer', tau: '*' }).error, /ít nhất một quản trị/);
  assert.match(env.api(admin, 'saveUser', { isNew: true, username: 'ab', vai_tro: 'viewer', password: '1234' }).error, /3–30/);
  assert.match(env.api(admin, 'saveUser', { isNew: true, username: 'abc', vai_tro: 'viewer', password: '12' }).error, /ít nhất 4/);
});

test('hồ sơ: kiểm tra dữ liệu, lưu file lên Drive, xem file', () => {
  const { env, admin, viewer } = withFleet();
  const base = { ma_tau: 'B', ma_loai: 'DANG_KIEM', so_hieu: 'DK-1', ngay_cap: '2026-01-10', uploads: [{ name: 'trang1.png', mime: 'image/png', data: PNG }, { name: 'scan.pdf', mime: 'application/pdf', data: PDF }] };
  assert.match(env.api(admin, 'saveDoc', base).error, /cần có ngày hết hạn/);
  assert.match(env.api(admin, 'saveDoc', { ...base, ngay_het_han: '2025-01-01' }).error, /sau ngày cấp/);
  assert.match(env.api(admin, 'saveDoc', { ...base, ngay_het_han: '2027-02-30' }).error, /không hợp lệ/);
  assert.match(env.api(admin, 'saveDoc', { ...base, ngay_het_han: '2027-06-10', uploads: [] }).error, /ít nhất một/);
  assert.match(env.api(admin, 'saveDoc', { ...base, ngay_het_han: '2027-06-10', uploads: [{ name: 'x.exe', mime: 'application/x-msdownload', data: PNG }] }).error, /Chỉ nhận/);
  assert.match(env.api(admin, 'saveDoc', { ...base, ngay_cap: '2027-01-01', ngay_het_han: '2028-01-10' }).error, /tương lai/);
  const d = env.ok(admin, 'saveDoc', { ...base, ngay_het_han: '2027-06-10' });
  assert.equal(d.files.length, 2);
  assert.equal(d.status, 'ok');
  const f = env.files[d.files[0].id];
  assert.equal(env.folders[f.parent].name, 'DANG_KIEM_Đăng kiểm');
  assert.match(f.name, /^B_DANG_KIEM_2026-01-10_p1\.png$/);
  const got = env.ok(viewer, 'getFile', { fileId: d.files[1].id });
  assert.equal(got.mime, 'application/pdf');
  assert.equal(got.data, PDF);
  assert.equal(env.api(viewer, 'getFile', { fileId: 'khongco' }).code, 'NOT_FOUND');
  // giấy vô thời hạn: ngày hết hạn bị bỏ qua
  const reg = env.ok(admin, 'saveDoc', { ma_tau: 'B', ma_loai: 'DANG_KY', ngay_het_han: '2027-01-01', uploads: [{ name: 'a.png', mime: 'image/png', data: PNG }] });
  assert.equal(reg.ngay_het_han, '');
  assert.equal(reg.status_label, 'Vô thời hạn');
  // sửa: bỏ một file, thêm một file
  const e = env.ok(admin, 'saveDoc', { id: d.id, so_hieu: 'DK-1b', ngay_cap: '2026-01-10', ngay_het_han: '2027-06-10', removeFileIds: [d.files[0].id], uploads: [{ name: 'p3.png', mime: 'image/png', data: PNG }] });
  assert.equal(e.so_hieu, 'DK-1b');
  assert.equal(e.files.length, 2);
  assert.equal(env.folders[env.files[d.files[0].id].parent].name, '_LuuTru');
  assert.match(env.api(admin, 'saveDoc', { id: d.id, ngay_het_han: '2027-06-10', removeFileIds: e.files.map((x) => x.id) }).error, /ít nhất một file/);
});

test('gia hạn gửi lại (mạng chập chờn, trang cũ) không báo lỗi và không tạo bản trùng', () => {
  const { env, admin } = withFleet();
  const up = [{ name: 'a.png', mime: 'image/png', data: PNG }];
  const old = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'BAO_HIEM', so_hieu: 'BH-25', ngay_cap: '2025-12-20', ngay_het_han: addDays(5), uploads: up });
  const p = { ma_tau: 'A', ma_loai: 'BAO_HIEM', thay_the_id: old.id, so_hieu: 'BH-26', ngay_cap: '2026-12-10', ngay_het_han: '2027-12-20', uploads: up };
  const first = env.ok(admin, 'saveDoc', p);
  const again = env.ok(admin, 'saveDoc', p);
  assert.equal(again.id, first.id);
  let g = env.ok(admin, 'getShip', { ma_tau: 'A' }).groups.find((x) => x.ma_loai === 'BAO_HIEM');
  assert.deepEqual(g.current.map((x) => x.id), [first.id]);
  assert.deepEqual(g.history.map((x) => x.id), [old.id]);
  // Trang cũ, nội dung khác: vẫn lưu được, bản cấp mới nhất là hiện hành
  const older = env.ok(admin, 'saveDoc', { ...p, so_hieu: 'BH-26b', ngay_cap: '2026-11-01', ngay_het_han: '2027-11-01' });
  g = env.ok(admin, 'getShip', { ma_tau: 'A' }).groups.find((x) => x.ma_loai === 'BAO_HIEM');
  assert.deepEqual(g.current.map((x) => x.id), [first.id]);
  assert.ok(g.history.some((x) => x.id === older.id));
  // Hồ sơ đã xóa thì vẫn báo không hợp lệ
  env.ok(admin, 'deleteDoc', { id: old.id });
  assert.match(env.api(admin, 'saveDoc', p).error, /không hợp lệ/);
});

test('gia hạn: bản cũ thành lịch sử, file cũ vào _LuuTru; xóa mềm', () => {
  const { env, admin } = withFleet();
  const old = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'BAO_HIEM', so_hieu: 'BH-25', ngay_cap: '2025-12-20', ngay_het_han: addDays(5), uploads: [{ name: 'a.png', mime: 'image/png', data: PNG }] });
  assert.equal(old.status, 'soon');
  const renew = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'BAO_HIEM', thay_the_id: old.id, so_hieu: 'BH-26', ngay_cap: '2026-12-10', ngay_het_han: '2027-12-20', uploads: [{ name: 'b.png', mime: 'image/png', data: PNG }] });
  const g = env.ok(admin, 'getShip', { ma_tau: 'A' }).groups.find((x) => x.ma_loai === 'BAO_HIEM');
  assert.deepEqual(g.current.map((x) => x.id), [renew.id]);
  assert.deepEqual(g.history.map((x) => x.id), [old.id]);
  assert.equal(g.status, 'ok');
  assert.equal(env.folders[env.files[old.files[0].id].parent].name, '_LuuTru');
  env.ok(admin, 'deleteDoc', { id: renew.id });
  const g2 = env.ok(admin, 'getShip', { ma_tau: 'A' }).groups.find((x) => x.ma_loai === 'BAO_HIEM');
  // xóa bản mới nhất -> bản trước đó trở lại hiện hành; xóa tiếp thì mới thành thiếu giấy
  assert.deepEqual(g2.current.map((x) => x.id), [old.id]);
  env.ok(admin, 'deleteDoc', { id: old.id });
  const g3 = env.ok(admin, 'getShip', { ma_tau: 'A' }).groups.find((x) => x.ma_loai === 'BAO_HIEM');
  assert.equal(g3.current.length, 0);
  assert.equal(g3.status, 'missing');
});

test('tổng quan: đếm hết hạn, sắp hết hạn, thiếu giấy bắt buộc', () => {
  const { env, admin, editor } = withFleet();
  const up = [{ name: 'a.png', mime: 'image/png', data: PNG }];
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'DANG_KY', uploads: up });
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'DANG_KIEM', ngay_het_han: addDays(-3), uploads: up });
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'VSATTP', ngay_het_han: addDays(20), uploads: up });
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'BAO_HIEM', ngay_het_han: addDays(200), uploads: up });
  const d = env.ok(admin, 'dashboard');
  assert.equal(d.today, '2026-12-12');
  assert.deepEqual([d.counts.expired, d.counts.soon, d.counts.missing, d.counts.ships, d.counts.ok_ships], [1, 1, 10, 2, 0]); // tàu B thiếu 4 giấy, mỗi xuồng thiếu 3
  assert.equal(d.items[0].status_label, 'Hết hạn 3 ngày');
  assert.equal(d.items[1].status_label, 'Còn 20 ngày');
  // lịch hết hạn: mọi giấy có hạn còn hiện hành, kể cả còn xa; giấy vô thời hạn không có
  assert.deepEqual(d.calendar.map((c) => c.d).sort(), [addDays(-3), addDays(20), addDays(200)].sort());
  const c20 = d.calendar.find((c) => c.d === addDays(20));
  assert.equal(c20.ma_tau, 'A'); assert.equal(c20.ten_loai, 'Vệ sinh an toàn thực phẩm'); assert.equal(c20.status, 'soon');
  assert.equal(d.calendar.find((c) => c.d === addDays(-3)).status, 'expired');
  const e = env.ok(editor, 'dashboard');
  assert.equal(e.counts.ships, 1);
  assert.equal(e.counts.missing, 3, 'tàu A chỉ còn thiếu giấy của xuồng');
  const ships = env.ok(admin, 'listShips');
  assert.equal(ships.find((s) => s.ma_tau === 'A').overall, 'expired');
  assert.equal(ships.find((s) => s.ma_tau === 'B').overall, 'missing');
  // loại giấy ngừng dùng thì không còn báo thiếu
  env.ok(admin, 'saveType', { ma_loai: 'VSATTP', ten_loai: 'Vệ sinh an toàn thực phẩm', co_thoi_han: true, bat_buoc: true, trang_thai: 'Ngừng', thu_tu: 3 });
  assert.equal(env.ok(admin, 'dashboard').counts.missing, 9);
});

test('trang công khai: chỉ hiện giấy được công khai, đổi link vô hiệu link cũ', () => {
  const { env, admin } = withFleet();
  const up = [{ name: 'a.png', mime: 'image/png', data: PNG }];
  const pubDoc = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'DANG_KY', cong_khai: true, uploads: up });
  const privDoc = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'BAO_HIEM', ngay_het_han: addDays(100), cong_khai: false, uploads: up });
  let ship = env.ok(admin, 'getShip', { ma_tau: 'A' }).ship;
  assert.equal(env.api(null, 'publicShip', { token: ship.public_token }).code, 'NOT_FOUND');
  env.ok(admin, 'saveShip', { ma_tau: 'A', ten_tau: 'Tàu A', cong_khai: true });
  ship = env.ok(admin, 'getShip', { ma_tau: 'A' }).ship;
  const p = env.ok(null, 'publicShip', { token: ship.public_token });
  assert.deepEqual(p.docs.map((x) => x.id), [pubDoc.id]);
  assert.equal(p.ship.ten_tau, 'Tàu A');
  assert.equal(p.ship.nguoi_phu_trach, undefined);
  assert.ok(env.ok(null, 'publicFile', { token: ship.public_token, fileId: pubDoc.files[0].id }).data);
  assert.equal(env.api(null, 'publicFile', { token: ship.public_token, fileId: privDoc.files[0].id }).code, 'NOT_FOUND');
  assert.equal(env.api(null, 'publicShip', { token: 'short' }).code, 'NOT_FOUND');
  assert.equal(env.api(null, 'getShip', { ma_tau: 'A' }).code, 'AUTH');
  env.ok(admin, 'regenPublicToken', { ma_tau: 'A' });
  assert.equal(env.api(null, 'publicShip', { token: ship.public_token }).code, 'NOT_FOUND');
});

test('nhắc hạn: theo mốc, không gửi trùng, nhắc lại sau khi hết hạn, dừng khi gia hạn', () => {
  let { env, admin } = withFleet();
  env.ok(admin, 'saveUser', { username: 'admin', ho_ten: 'Quản trị viên', email: 'admin@example.com', vai_tro: 'admin', tau: '*' });
  env.ok(admin, 'saveShip', { ma_tau: 'A', ten_tau: 'Tàu A', nguoi_phu_trach: 'bientap' });
  env.ok(admin, 'saveConfig', { values: { email_nhan_them: 'ketoan@example.com' } });
  const up = [{ name: 'a.png', mime: 'image/png', data: PNG }];
  const doc = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'DANG_KIEM', so_hieu: 'DK9', ngay_het_han: addDays(30), uploads: up });
  env.ok(admin, 'saveDoc', { ma_tau: 'B', ma_loai: 'BAO_HIEM', ngay_het_han: addDays(400), uploads: up }); // chưa tới mốc
  let r = env.ctx.dailyReminders();
  assert.equal(r.items, 1);
  assert.deepEqual(env.state.sent.map((m) => m.to).sort(), ['admin@example.com', 'bt@example.com', 'ketoan@example.com']);
  assert.match(env.state.sent[0].subject, /1 giấy tờ sắp hết hạn/);
  assert.match(env.state.sent[0].htmlBody, /Tàu A/);
  assert.match(env.state.sent[0].htmlBody, /\?tau=A/);
  r = env.ctx.dailyReminders();
  assert.equal(env.state.sent.length, 3, 'không gửi lại cùng mốc');
  env.advance(10 * DAY); env.ctx.dailyReminders();
  assert.equal(env.state.sent.length, 3, 'còn 20 ngày vẫn trong mốc 30');
  env.advance(5 * DAY); env.ctx.dailyReminders();
  assert.equal(env.state.sent.length, 6, 'mốc 15 ngày');
  env.advance(15 * DAY); env.ctx.dailyReminders();
  assert.equal(env.state.sent.length, 9, 'ngày hết hạn');
  assert.match(env.state.sent[8].subject, /1 giấy tờ đã hết hạn/);
  env.advance(3 * DAY); env.ctx.dailyReminders();
  assert.equal(env.state.sent.length, 9);
  env.advance(4 * DAY); env.ctx.dailyReminders();
  assert.equal(env.state.sent.length, 12, 'nhắc lại sau 7 ngày quá hạn');
  admin = env.ok(null, 'login', { username: 'admin', password: '1234' }).token;
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'DANG_KIEM', thay_the_id: doc.id, ngay_cap: '2027-01-15', ngay_het_han: '2028-01-15', uploads: up });
  env.advance(7 * DAY); env.ctx.dailyReminders();
  assert.equal(env.state.sent.length, 12, 'đã gia hạn thì dừng nhắc');
  admin = env.ok(null, 'login', { username: 'admin', password: '1234' }).token;
  const preview = env.ok(admin, 'previewReminders');
  assert.ok(Array.isArray(preview.items));
});

test('nhắc hạn bỏ qua tàu ngừng và người không có email; xem trước đánh dấu đã gửi', () => {
  const { env, admin } = withFleet();
  const up = [{ name: 'a.png', mime: 'image/png', data: PNG }];
  env.ok(admin, 'saveDoc', { ma_tau: 'B', ma_loai: 'DANG_KIEM', ngay_het_han: addDays(7), uploads: up });
  let p = env.ok(admin, 'previewReminders');
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].da_gui, false);
  assert.deepEqual(p.items[0].nguoi_nhan, ['owner@example.com']);
  env.ok(admin, 'runReminders');
  p = env.ok(admin, 'previewReminders');
  assert.equal(p.items[0].da_gui, true);
  env.ok(admin, 'saveShip', { ma_tau: 'B', ten_tau: 'Tàu B', trang_thai: 'Ngừng' });
  assert.equal(env.ok(admin, 'previewReminders').items.length, 0);
});

test('Zalo ZNS: gửi khi bật, làm mới token, ghi nhật ký riêng kênh', () => {
  const { env, admin } = withFleet();
  env.ok(admin, 'saveUser', { username: 'admin', ho_ten: 'QTV', email: 'admin@example.com', sdt: '0912 345 678', vai_tro: 'admin', tau: '*' });
  env.ok(admin, 'saveConfig', { values: { zalo_bat: 'TRUE', zalo_template_id: 'TPL1', zalo_app_id: 'APP1' }, secrets: { ZALO_REFRESH_TOKEN: 'rt', ZALO_SECRET_KEY: 'sk' } });
  env.state.fetchResponder = (url) => (/oauth/.test(url) ? { code: 200, body: JSON.stringify({ access_token: 'at1', refresh_token: 'rt2', expires_in: '90000' }) } : { code: 200, body: JSON.stringify({ error: 0, message: 'Success' }) });
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'DANG_KIEM', ngay_het_han: addDays(7), uploads: [{ name: 'a.png', mime: 'image/png', data: PNG }] });
  const r = env.ctx.dailyReminders();
  assert.equal(r.zalo, 1);
  const send = env.state.fetches.find((f) => /message\/template/.test(f.url));
  const body = JSON.parse(send.o.payload);
  assert.equal(body.phone, '84912345678');
  assert.equal(body.template_id, 'TPL1');
  assert.equal(body.template_data.ten_tau, 'Tàu A');
  assert.equal(send.o.headers.access_token, 'at1');
  assert.equal(env.state.props.ZALO_REFRESH_TOKEN, 'rt2');
  env.ctx.dailyReminders();
  assert.equal(env.state.fetches.filter((f) => /message\/template/.test(f.url)).length, 1);
  const cfg = env.ok(admin, 'getConfig');
  assert.equal(cfg.secrets.ZALO_REFRESH_TOKEN, true);
  assert.ok(!JSON.stringify(cfg).includes('rt2'));
});

test('Zalo Bot: nhân viên nhắn bot, quản trị viên liên kết, gửi nhắc gom theo người, không gửi trùng', () => {
  const { env, admin } = withFleet();
  const sends = [];
  let updates = [];
  env.state.fetchResponder = (url, o) => {
    if (!/bot-api\.zaloplatforms\.com\/botTOK123\//.test(url)) return { code: 404, body: '{}' };
    const method = url.split('/').pop();
    const body = JSON.parse(o.payload || '{}');
    if (method === 'getUpdates') return { code: 200, body: JSON.stringify({ ok: true, result: updates }) };
    if (method === 'getMe') return { code: 200, body: JSON.stringify({ ok: true, result: { id: 'b1', account_name: 'bot.bienngoc', display_name: 'Bot Biển Ngọc' } }) };
    if (method === 'sendMessage') { sends.push(body); return { code: 200, body: JSON.stringify({ ok: true, result: { message_id: 'm' + sends.length } }) }; }
    return { code: 200, body: JSON.stringify({ ok: false, error_code: 400, description: 'bad' }) };
  };
  // chưa có token: báo lỗi dễ hiểu, không có trigger
  assert.match(env.ok(admin, 'zaloPending').loi, /ZALO_BOT_TOKEN/);
  env.ok(admin, 'saveConfig', { values: { zalo_bot_bat: 'TRUE' }, secrets: { ZALO_BOT_TOKEN: 'TOK123' } });
  assert.ok(env.state.triggers.some((t) => t.getHandlerFunction() === 'zaloBotSync' && t.spec.everyHours === 1), 'cài trigger đọc tin mỗi giờ');
  assert.ok(!JSON.stringify(env.ok(admin, 'getConfig')).includes('TOK123'), 'không lộ token');
  assert.equal(env.ok(admin, 'getConfig').secrets.ZALO_BOT_TOKEN, true);

  // nhân viên nhắn cho bot
  updates = [{ event_name: 'message.text.received', message: { message_id: 'u1', date: 1, text: 'Xin chào', from: { id: 'Z-BT', display_name: 'Anh Biên Tập', is_bot: false }, chat: { id: 'Z-BT', chat_type: 'PRIVATE' } } }];
  let p = env.ok(admin, 'zaloPending');
  assert.equal(p.loi, '');
  assert.deepEqual(p.cho.map((c) => [c.id, c.ten]), [['Z-BT', 'Anh Biên Tập']]);
  assert.equal(sends.length, 1, 'bot trả lời đã nhận');
  assert.equal(sends[0].chat_id, 'Z-BT');
  p = env.ok(admin, 'zaloPending'); // getUpdates trả lại tin cũ: không trả lời lần nữa
  assert.equal(sends.length, 1);
  assert.equal(p.cho.length, 1);

  // chọn sai người: từ chối
  assert.match(env.api(admin, 'saveUser', { username: 'bientap', ho_ten: 'Biên Tập', email: 'bt@example.com', vai_tro: 'editor', tau: 'A', zalo_id: 'KHONG-CO' }).error, /danh sách đã nhắn/);
  const u = env.ok(admin, 'saveUser', { username: 'bientap', ho_ten: 'Biên Tập', email: 'bt@example.com', vai_tro: 'editor', tau: 'A', zalo_id: 'Z-BT' });
  assert.equal(u.zalo, true);
  assert.equal(u.zalo_ten, 'Anh Biên Tập');
  assert.ok(!('zalo_id' in u));
  assert.match(sends[1].text, /Đã liên kết/);
  assert.equal(env.ok(admin, 'zaloPending').cho.length, 0, 'đã liên kết thì rời danh sách chờ');

  env.ok(admin, 'saveShip', { ma_tau: 'A', ten_tau: 'Tàu A', nguoi_phu_trach: 'bientap' });
  const up = [{ name: 'a.png', mime: 'image/png', data: PNG }];
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'DANG_KIEM', so_hieu: 'DK9', ngay_het_han: addDays(7), uploads: up });
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'BAO_HIEM', ngay_het_han: addDays(-1), uploads: up });
  const preview = env.ok(admin, 'previewReminders');
  assert.deepEqual(preview.items[0].nguoi_nhan_zalo, ['Biên Tập']);
  const before = sends.length;
  const r = env.ctx.dailyReminders();
  assert.equal(r.zalo, 1, 'một tin cho một người, gom 2 giấy');
  const msg = sends.slice(before).find((m) => /nhắc hạn/.test(m.text));
  assert.equal(msg.chat_id, 'Z-BT');
  assert.match(msg.text, /Tàu A – Đăng kiểm \(số DK9\)/);
  assert.match(msg.text, /Bảo hiểm/);
  assert.match(msg.text, /1 giấy đã hết hạn, 1 giấy sắp hết hạn/);
  assert.match(msg.text, /hosobienngoc\.github\.io/);
  assert.equal(env.ok(admin, 'previewReminders').items[0].da_gui_zalo, true);
  const n = sends.length;
  env.ctx.dailyReminders();
  assert.equal(sends.length, n, 'không gửi trùng mốc');

  // tin thử cho admin chưa liên kết: chỉ kiểm tra bot
  assert.deepEqual(env.ok(admin, 'testZalo'), { bot: 'Bot Biển Ngọc', sent: false });
  // bỏ liên kết
  assert.equal(env.ok(admin, 'saveUser', { username: 'bientap', ho_ten: 'Biên Tập', email: 'bt@example.com', vai_tro: 'editor', tau: 'A', zalo_id: '' }).zalo, false);
  // tắt Zalo Bot: gỡ trigger
  env.ok(admin, 'saveConfig', { values: { zalo_bot_bat: 'FALSE' } });
  assert.ok(!env.state.triggers.some((t) => t.getHandlerFunction() === 'zaloBotSync'));
});

test('Zalo Bot: token sai báo lỗi rõ ràng, không lộ token; bật Zalo khi email đã gửi vẫn gửi Zalo', () => {
  const { env, admin } = withFleet();
  env.state.fetchResponder = () => ({ code: 401, body: JSON.stringify({ ok: false, error_code: 401, description: 'Unauthorized' }) });
  env.ok(admin, 'saveConfig', { values: { zalo_bot_bat: 'TRUE' }, secrets: { ZALO_BOT_TOKEN: 'SAI' } });
  const e = env.api(admin, 'testZalo');
  assert.match(e.error, /Bot Token không đúng/);
  assert.ok(!e.error.includes('SAI'));
  assert.match(env.ok(admin, 'zaloPending').loi, /Token không đúng/);
  // email đã gửi trước khi bật Zalo
  env.ok(admin, 'saveConfig', { values: { zalo_bot_bat: 'FALSE' } });
  env.ok(admin, 'saveDoc', { ma_tau: 'B', ma_loai: 'DANG_KIEM', ngay_het_han: addDays(7), uploads: [{ name: 'a.png', mime: 'image/png', data: PNG }] });
  env.ctx.dailyReminders();
  const mails = env.state.sent.length;
  assert.ok(mails >= 1);
  env.ok(admin, 'saveConfig', { values: { zalo_bot_bat: 'TRUE', email_nhan_them: 'ketoan@example.com' } });
  const r = env.ctx.dailyReminders();
  assert.equal(r.items, 1, 'còn kênh Zalo chưa gửi');
  assert.equal(env.state.sent.length, mails, 'không gửi email trùng, kể cả email nhận thêm');
});

test('Zalo Bot getUpdates: mỗi lần một tin, 408 nghĩa là hết tin mới (không báo lỗi)', () => {
  const { env, admin } = withFleet();
  const queue = [
    { message: { message_id: 'a', text: 'hi', from: { display_name: 'Người A' }, chat: { id: 'Z-A', chat_type: 'PRIVATE' } } },
    { message: { message_id: 'b', text: 'hi', from: { display_name: 'Người B' }, chat: { id: 'Z-B', chat_type: 'PRIVATE' } } }
  ];
  let polls = 0;
  env.state.fetchResponder = (url) => {
    if (/setWebhook/.test(url)) return { code: 200, body: JSON.stringify({ ok: false, error_code: 400, description: 'webhook không dùng được' }) };
    if (/getUpdates/.test(url)) { polls++; const u = queue.shift(); return u ? { code: 200, body: JSON.stringify({ ok: true, result: u }) } : { code: 200, body: JSON.stringify({ ok: false, error_code: '408', description: 'Request timeout' }) }; }
    return { code: 200, body: '{"ok":true,"result":{}}' };
  };
  env.ok(admin, 'saveConfig', { values: { zalo_bot_bat: 'TRUE' }, secrets: { ZALO_BOT_TOKEN: 'T' } });
  let p = env.ok(admin, 'zaloPending');
  assert.equal(p.loi, '');
  assert.deepEqual(p.cho.map((c) => c.ten).sort(), ['Người A', 'Người B']);
  assert.equal(polls, 3);
  p = env.ok(admin, 'zaloPending'); // không có tin mới: vẫn không lỗi, giữ danh sách chờ
  assert.equal(p.loi, '');
  assert.equal(p.cho.length, 2);
});

test('Zalo Bot webhook: đặt link webhook có mã bí mật, nhận tin qua doPost, bot trả lời ngay, chống giả mạo và gửi lặp', () => {
  const { env, admin } = withFleet();
  const calls = [];
  env.state.fetchResponder = (url, o) => { calls.push({ m: url.split('/').pop(), body: JSON.parse(o.payload || '{}') }); return { code: 200, body: '{"ok":true,"result":{}}' }; };
  env.ok(admin, 'saveConfig', { values: { zalo_bot_bat: 'TRUE' }, secrets: { ZALO_BOT_TOKEN: 'T' } });
  let p = env.ok(admin, 'zaloPending');
  assert.equal(p.loi, '');
  const hook = calls.find((c) => c.m === 'setWebhook');
  const key = env.state.props.ZALO_BOT_HOOK;
  assert.ok(key && key.length >= 32);
  assert.equal(hook.body.url, 'https://script.google.com/macros/s/TESTDEPLOY/exec?zalo_hook=' + key);
  assert.ok(!calls.some((c) => c.m === 'getUpdates'), 'có webhook thì không gọi getUpdates');
  const msg = (id, name, chat) => ({ event_name: 'message.text.received', message: { message_id: id, text: 'Xin chào', from: { id: chat, display_name: name, is_bot: false }, chat: { id: chat, chat_type: 'PRIVATE' } } });
  // sai mã: bỏ qua
  env.ctx.doPost({ parameter: { zalo_hook: 'sai' }, postData: { contents: JSON.stringify(msg('g1', 'Kẻ giả', 'Z-FAKE')) } });
  const out = env.ctx.doPost({ parameter: { zalo_hook: key }, postData: { contents: JSON.stringify(msg('m1', 'Anh Ba', 'Z-3')) } });
  assert.equal(JSON.parse(out.getContent()).ok, true);
  env.ctx.doPost({ parameter: { zalo_hook: key }, postData: { contents: JSON.stringify(msg('m1', 'Anh Ba', 'Z-3')) } }); // Zalo gửi lặp
  assert.equal(calls.filter((c) => c.m === 'sendMessage' && c.body.chat_id === 'Z-3').length, 1, 'trả lời một lần');
  p = env.ok(admin, 'zaloPending');
  assert.deepEqual(p.cho.map((c) => c.ten), ['Anh Ba']);
  assert.equal(calls.filter((c) => c.m === 'setWebhook').length, 1, 'không đặt lại webhook mỗi lần');
  // đổi token: đặt lại webhook
  env.ok(admin, 'saveConfig', { values: {}, secrets: { ZALO_BOT_TOKEN: 'T2' } });
  env.ok(admin, 'zaloPending');
  assert.equal(calls.filter((c) => c.m === 'setWebhook').length, 2);
  // API thường của doPost vẫn chạy
  assert.equal(JSON.parse(env.ctx.doPost({}).getContent()).code, 'BAD_REQUEST');
});

test('bảng cũ thiếu cột mới (zalo_id): tự thêm cột khi dùng, không cần chạy lại setup', () => {
  const { env, admin } = withFleet();
  const sh = env.sheet('NguoiDung');
  const n = sh.data[0].indexOf('zalo_id');
  sh.data.forEach((row) => row.splice(n));
  assert.ok(!sh.data[0].includes('zalo_id'));
  env.state.fetchResponder = () => ({ code: 200, body: '{"ok":true,"result":{}}' });
  env.ok(admin, 'saveConfig', { values: { zalo_bot_bat: 'TRUE' }, secrets: { ZALO_BOT_TOKEN: 'T' } });
  env.ok(admin, 'zaloPending'); // đặt webhook
  env.ctx.doPost({ parameter: { zalo_hook: env.state.props.ZALO_BOT_HOOK }, postData: { contents: JSON.stringify({ event_name: 'message.text.received', message: { message_id: 'x', text: 'hi', from: { display_name: 'Chị Xem' }, chat: { id: 'Z-X', chat_type: 'PRIVATE' } } }) } });
  assert.equal(env.ok(admin, 'saveUser', { username: 'xem', ho_ten: 'Người Xem', vai_tro: 'viewer', tau: 'B', zalo_id: 'Z-X' }).zalo, true);
  assert.deepEqual(sh.data[0].slice(-3), ['zalo_id', 'zalo_ten', 'hop_dong']);
  assert.ok(env.ok(admin, 'listUsers').find((u) => u.username === 'xem').zalo);
});

test('loại giấy và cấu hình: thêm loại mới, kiểm tra giá trị, đổi giờ nhắc cài lại trigger', () => {
  const { env, admin, editor } = withFleet();
  const types = env.ok(admin, 'saveType', { ten_loai: 'Giấy phép kinh doanh', co_thoi_han: true, thoi_han_thang: 60, bat_buoc: false, moc_nhac: '90, 30;x' });
  const t = types.find((x) => x.ten_loai === 'Giấy phép kinh doanh');
  assert.equal(t.ma_loai, 'GIAY_PHEP_KINH_DOANH');
  assert.equal(t.moc_nhac, '90,30');
  assert.equal(env.ok(editor, 'listTypes').length, 8, '4 loại của tàu, 1 loại mới, 3 loại của xuồng');
  assert.match(env.api(admin, 'saveConfig', { values: { mk_toi_thieu: '2' } }).error, /từ 4/);
  assert.match(env.api(admin, 'saveConfig', { values: { gio_nhac: '25' } }).error, /0 đến 23/);
  env.ok(admin, 'saveConfig', { values: { gio_nhac: '8', mk_toi_thieu: '6' } });
  assert.equal(env.state.triggers.find((x) => x.getHandlerFunction() === 'dailyReminders').spec.hour, 8);
  assert.equal(env.state.triggers.length, 2);
  assert.match(env.api(admin, 'saveUser', { isNew: true, username: 'moi', vai_tro: 'viewer', password: '12345' }).error, /ít nhất 6/);
  assert.equal(env.api(editor, 'saveType', { ten_loai: 'X' }).code, 'FORBIDDEN');
});

test('doGet: chèn boot an toàn, chế độ công khai, lọc tham số độc', () => {
  const { env } = bootstrap();
  const out = env.ctx.doGet({ parameter: { p: 'abc</script><script>alert(1)</script>', tau: 'A' } });
  const html = out.getContent();
  const m = /var BOOT = \/\*BOOT\*\/(\{.*?\})\/\*END_BOOT\*\/;/.exec(html);
  const boot = JSON.parse(m[1]);
  assert.equal(boot.mode, 'public');
  assert.equal(boot.publicToken, 'abcscriptscriptalert1script');
  assert.equal(boot.openShip, 'A');
  assert.equal(boot.appUrl, 'https://script.google.com/macros/s/TESTDEPLOY/exec');
  assert.ok(!/alert\(1\)/.test(m[1]));
  assert.equal(out.title, 'Hồ sơ tàu Biển Ngọc');
  const fresh = createEnv();
  const b2 = JSON.parse(/var BOOT = \/\*BOOT\*\/(\{.*?\})\/\*END_BOOT\*\/;/.exec(fresh.ctx.doGet({ parameter: {} }).getContent())[1]);
  assert.equal(b2.ready, false);
  assert.equal(fresh.api(null, 'login', { username: 'a', password: 'b' }).code, 'NOT_SETUP');
});

test('sao lưu hằng tuần giữ 12 bản, nhật ký ghi thao tác', () => {
  const { env, admin } = bootstrap();
  for (let i = 0; i < 14; i++) { env.ctx.weeklyBackup(); env.advance(7 * DAY); }
  const backups = Object.values(env.files).filter((f) => /_saoluu_/.test(f.name) && !f.trashed);
  assert.equal(backups.length, 12);
  const log = env.ok(env.ok(null, 'login', { username: 'admin', password: '1234' }).token, 'getLog');
  assert.ok(log.some((l) => l.hanh_dong === 'sao_luu'));
  assert.ok(log.some((l) => l.hanh_dong === 'doi_mat_khau'));
});

test('mã xử lý từ chối thao tác không tồn tại và lỗi hệ thống không lộ ngăn xếp', () => {
  const { env, admin } = bootstrap();
  assert.match(env.api(admin, 'xoaHet').error, /không hợp lệ/);
  const r = JSON.parse(env.ctx.api(admin, 'getShip', '{bad json'));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'INTERNAL');
});

test('resetAdminPassword khôi phục quyền vào hệ thống', () => {
  const { env } = bootstrap();
  env.ctx.resetAdminPassword();
  const r = env.ok(null, 'login', { username: 'admin', password: 'admin' });
  assert.equal(r.user.doi_mk, true);
});

test('getAsset chỉ trả tệp thư viện PDF trong danh sách cho phép', () => {
  const path = require('path');
  const env = createEnv({ assetDir: path.join(__dirname, '..', 'dist', 'apps-script') });
  env.ctx.setup();
  const lib = env.ok(null, 'getAsset', { name: 'PdfLib' });
  assert.match(lib, /pdfjsLib/);
  assert.match(env.ok(null, 'getAsset', { name: 'PdfWorker' }), /WorkerMessageHandler/);
  assert.equal(env.api(null, 'getAsset', { name: 'Code' }).ok, false);
  assert.equal(env.api(null, 'getAsset', { name: '../appsscript' }).ok, false);
  assert.ok(!/^<script>/.test(lib) && !/<\/script>\s*$/.test(lib), 'trả JS thuần, đã bỏ thẻ bọc');
  // file dán kiểu cũ (JS thô, không bọc <script>) phải báo lỗi rõ ràng
  const fs = require('fs'), os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-'));
  fs.writeFileSync(path.join(dir, 'PdfLib.html'), 'var a="</svg>";');
  const env2 = createEnv({ assetDir: dir }); env2.ctx.setup();
  const r = env2.api(null, 'getAsset', { name: 'PdfLib' });
  assert.equal(r.code, 'BAD_ASSET');
  assert.equal(env2.api(null, 'getAsset', { name: 'PdfWorker' }).code, 'NO_ASSET');
});

test('biểu tượng màn hình chính: tạo 1 lần, chia sẻ công khai, gắn vào trang', () => {
  const env = createEnv(); env.ctx.setup();
  const icons = Object.values(env.files).filter((f) => f.name === 'bieu-tuong-ung-dung.png');
  assert.equal(icons.length, 1);
  assert.equal(icons[0].sharing, 'ANYONE_WITH_LINK:VIEW');
  assert.equal(icons[0].bytes[1], 0x50, 'là file PNG');
  const out = env.ctx.doGet({ parameter: {} });
  assert.equal(out.favicon, 'https://drive.google.com/uc?export=download&id=' + icons[0].id + '&name=icon.png');
  assert.match(out.favicon, /\.png$/);
  env.ctx.doGet({ parameter: { p: 'abc' } }); env.ctx.setup();
  assert.equal(Object.values(env.files).filter((f) => f.name === 'bieu-tuong-ung-dung.png').length, 1, 'không tạo trùng');
});

test('gói trang biểu tượng cho iPhone: zip có index.html trỏ đúng ứng dụng, icon và manifest', () => {
  const env = createEnv({ appUrl: 'https://script.google.com/macros/s/ABC123/exec' }); env.ctx.setup();
  const login = env.ok(null, 'login', { username: 'admin', password: 'admin' });
  env.ok(login.token, 'changePassword', { oldPassword: 'admin', newPassword: '1234' });
  const r = env.ok(login.token, 'iconKit', {});
  assert.equal(r.name, 'trang-bieu-tuong.zip');
  const buf = Buffer.from(r.data, 'base64');
  const names = []; let i = 0; const files = {};
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const size = buf.readUInt32LE(i + 18), nl = buf.readUInt16LE(i + 26);
    const n = buf.slice(i + 30, i + 30 + nl).toString(); names.push(n);
    files[n] = buf.slice(i + 30 + nl, i + 30 + nl + size); i += 30 + nl + size;
  }
  assert.deepEqual(names.sort(), ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'index.html', 'manifest.webmanifest']);
  const html = files['index.html'].toString();
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png">/);
  assert.match(html, /var APP_URL = "https:\/\/script.google.com\/macros\/s\/ABC123\/exec";/);
  assert.match(html, /<title>Hồ sơ tàu Biển Ngọc<\/title>/);
  const mf = JSON.parse(files['manifest.webmanifest'].toString());
  assert.equal(mf.display, 'standalone'); assert.equal(mf.icons.length, 2);
  for (const n of ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png']) assert.equal(files[n].slice(1, 4).toString(), 'PNG', n);
  // người không phải admin không được tải
  env.ok(login.token, 'saveUser', { isNew: true, username: 'xem1', ho_ten: 'X', vai_tro: 'viewer', tau: '*', password: '1111', mustChange: false });
  const v = env.ok(null, 'login', { username: 'xem1', password: '1111' });
  assert.equal(env.api(v.token, 'iconKit', {}).ok, false);
});

test('doPost: API JSON cho giao diện GitHub Pages, cùng quyền như google.script.run', () => {
  const { env } = bootstrap();
  // đăng nhập qua doPost
  let r = env.post({ action: 'login', payload: { username: 'admin', password: '1234' } });
  assert.equal(r.mime, 'application/json');
  assert.equal(r.json.ok, true);
  const tok = r.json.data.token;
  // gọi có token
  r = env.post({ token: tok, action: 'dashboard', payload: {} });
  assert.equal(r.json.ok, true);
  // thiếu token -> AUTH, không lộ dữ liệu
  r = env.post({ action: 'dashboard' });
  assert.equal(r.json.ok, false);
  assert.equal(r.json.code, 'AUTH');
  // thao tác quản trị cần quyền admin
  env.ok(tok, 'saveUser', { isNew: true, username: 'xem1', ho_ten: 'Người xem', vai_tro: 'viewer', tau: '*', password: 'abcd', mustChange: false });
  const v = env.post({ action: 'login', payload: { username: 'xem1', password: 'abcd' } }).json.data.token;
  r = env.post({ token: v, action: 'listUsers' });
  assert.equal(r.json.code, 'FORBIDDEN');
  // thân yêu cầu hỏng
  r = env.post('{khong phai json');
  assert.equal(r.json.ok, false);
  assert.equal(r.json.code, 'BAD_REQUEST');
  r = env.post({ token: tok });
  assert.equal(r.json.code, 'BAD_REQUEST');
  r = env.post({ action: 'khongco' });
  assert.match(r.json.error, /không hợp lệ/);
  // doPost không có postData
  assert.equal(JSON.parse(env.ctx.doPost({}).getContent()).code, 'BAD_REQUEST');
});

test('địa chỉ giao diện GitHub Pages dùng cho mã QR, email nhắc; kiểm tra định dạng khi lưu', () => {
  const { env, admin } = bootstrap();
  let c = env.ok(admin, 'getConfig');
  assert.equal(c.frontUrl, 'https://hosobienngoc.github.io/ho_so_tau/');
  assert.equal(c.appUrl, 'https://script.google.com/macros/s/TESTDEPLOY/exec');
  assert.ok(c.items.some((i) => i.khoa === 'dia_chi_giao_dien'));
  const boot = JSON.parse(/\/\*BOOT\*\/(\{.*?\})\/\*END_BOOT\*\//.exec(env.ctx.doGet({ parameter: {} }).getContent())[1]);
  assert.equal(boot.frontUrl, 'https://hosobienngoc.github.io/ho_so_tau/');
  assert.match(env.api(admin, 'saveConfig', { values: { dia_chi_giao_dien: 'javascript:alert(1)' } }).error, /https/);
  c = env.ok(admin, 'saveConfig', { values: { dia_chi_giao_dien: 'https://vi-du.github.io/hs/' } });
  assert.equal(c.frontUrl, 'https://vi-du.github.io/hs/');
  // để trống -> quay về link Apps Script
  c = env.ok(admin, 'saveConfig', { values: { dia_chi_giao_dien: '' } });
  assert.equal(c.frontUrl, 'https://script.google.com/macros/s/TESTDEPLOY/exec');
  // email nhắc dùng link giao diện
  env.ok(admin, 'saveConfig', { values: { dia_chi_giao_dien: 'https://hosobienngoc.github.io/ho_so_tau/' } });
  env.ok(admin, 'saveUser', { username: 'admin', email: 'a@example.com', ho_ten: 'Quản trị viên', vai_tro: 'admin', tau: '*' });
  env.ok(admin, 'saveShip', { isNew: true, ma_tau: 'T1', ten_tau: 'Tàu 1' });
  env.ok(admin, 'saveDoc', { ma_tau: 'T1', ma_loai: 'DANG_KIEM', so_hieu: 'X', ngay_het_han: addDays(30), uploads: [{ name: 'a.png', mime: 'image/png', data: PNG }] });
  env.ctx.dailyReminders();
  const mail = env.state.sent.find((m) => /hosobienngoc\.github\.io/.test(m.htmlBody));
  assert.ok(mail, 'email có link GitHub Pages');
  assert.match(mail.htmlBody, /ho_so_tau\/\?tau=T1/);
});

test('mỗi loại giấy chỉ một bản hiện hành: bản mới thay bản cũ, bản cũ giữ file và hiện bên dưới; công khai chỉ bản mới', () => {
  const { env, admin } = bootstrap();
  env.ok(admin, 'saveShip', { isNew: true, ma_tau: 'V1', ten_tau: 'Tàu V1', cong_khai: true });
  const ship = () => env.ok(admin, 'getShip', { ma_tau: 'V1' });
  const grp = (code) => ship().groups.find((g) => g.ma_loai === code);
  const up = (n) => [{ name: n + '.png', mime: 'image/png', data: PNG }];
  // bản 2025 (công khai)
  const a = env.ok(admin, 'saveDoc', { ma_tau: 'V1', ma_loai: 'DANG_KIEM', so_hieu: 'DK-2025', ngay_cap: '2025-01-05', ngay_het_han: '2026-01-05', cong_khai: true, uploads: up('a') });
  // bấm "+ Thêm" lần nữa (không qua Gia hạn) với bản mới hơn: tự thay bản cũ
  const b = env.ok(admin, 'saveDoc', { ma_tau: 'V1', ma_loai: 'DANG_KIEM', so_hieu: 'DK-2026', ngay_cap: '2026-01-04', ngay_het_han: '2027-01-04', cong_khai: true, uploads: up('b') });
  let g = grp('DANG_KIEM');
  assert.deepEqual(g.current.map((x) => x.so_hieu), ['DK-2026']);
  assert.deepEqual(g.history.map((x) => x.so_hieu), ['DK-2025']);
  assert.equal(g.history[0].files.length, 1, 'file scan cũ vẫn còn');
  assert.ok(env.ok(admin, 'getFile', { fileId: g.history[0].files[0].id }).data, 'vẫn mở được file bản cũ');
  // tải lên một bản cũ hơn (scan lưu trữ): vào thẳng lịch sử, không đè bản mới
  env.ok(admin, 'saveDoc', { ma_tau: 'V1', ma_loai: 'DANG_KIEM', so_hieu: 'DK-2024', ngay_cap: '2024-01-03', ngay_het_han: '2025-01-03', cong_khai: true, uploads: up('c') });
  g = grp('DANG_KIEM');
  assert.deepEqual(g.current.map((x) => x.so_hieu), ['DK-2026']);
  assert.deepEqual(g.history.map((x) => x.so_hieu), ['DK-2025', 'DK-2024'], 'lịch sử mới trước, cũ sau');
  // trang công khai: chỉ bản mới nhất, file bản cũ không mở được qua link công khai
  const tok = ship().ship.public_token;
  const pub = env.ok(null, 'publicShip', { token: tok });
  assert.deepEqual(pub.docs.map((x) => x.so_hieu), ['DK-2026']);
  assert.equal(env.api(null, 'publicFile', { token: tok, fileId: g.history[0].files[0].id }).code, 'NOT_FOUND');
  // tổng quan / nhắc hạn chỉ tính bản mới nhất (bản 2025 đã hết hạn không làm tàu "hết hạn")
  const dash = env.ok(admin, 'dashboard');
  assert.equal(JSON.stringify(dash).includes('DK-2025'), false);
  // xóa nhầm bản mới nhất: bản trước trở lại hiện hành
  env.ok(admin, 'deleteDoc', { id: b.id });
  g = grp('DANG_KIEM');
  assert.deepEqual(g.current.map((x) => x.so_hieu), ['DK-2025']);
  assert.equal(a.id, g.current[0].id);
});

test('dữ liệu cũ có 2 bản hiện hành cùng loại: chỉ bản mới nhất được dùng, bản kia hiện trong lịch sử', () => {
  const { env, admin } = bootstrap();
  env.ok(admin, 'saveShip', { isNew: true, ma_tau: 'V2', ten_tau: 'Tàu V2', cong_khai: true });
  env.ok(admin, 'saveDoc', { ma_tau: 'V2', ma_loai: 'BAO_HIEM', so_hieu: 'BH1', ngay_cap: '2025-03-01', ngay_het_han: '2026-03-01', cong_khai: true, uploads: [{ name: 'a.png', mime: 'image/png', data: PNG }] });
  // giả lập dữ liệu nhập trước bản sửa: thêm thẳng một dòng hiện hành thứ hai vào Sheet
  const sh = env.sheet('HoSo');
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const row = head.map((h) => ({ id: 'HSOLD2', ma_tau: 'V2', ma_loai: 'BAO_HIEM', so_hieu: 'BH2', ngay_cap: '2026-02-20', ngay_het_han: '2027-02-20', files: '[]', cong_khai: 'TRUE', hieu_luc: 'Hiện hành', tao_luc: '2026-02-20T08:00:00' }[h] || ''));
  sh.getRange(sh.getLastRow() + 1, 1, 1, head.length).setValues([row]);
  const g = env.ok(admin, 'getShip', { ma_tau: 'V2' }).groups.find((x) => x.ma_loai === 'BAO_HIEM');
  assert.deepEqual(g.current.map((x) => x.so_hieu), ['BH2']);
  assert.deepEqual(g.history.map((x) => x.so_hieu), ['BH1']);
  const tok = env.ok(admin, 'getShip', { ma_tau: 'V2' }).ship.public_token;
  assert.deepEqual(env.ok(null, 'publicShip', { token: tok }).docs.map((x) => x.so_hieu), ['BH2']);
});

test('đọc ngày trên giấy tờ: tiếng Việt, tiếng Anh, khoảng thời hạn, lỗi nhận dạng O/0', () => {
  const env = createEnv();
  const P = (t) => env.ctx.parseDocDates_(t, '2026-12-14');
  let r = P('GIẤY CHỨNG NHẬN AN TOÀN KỸ THUẬT\nSố: 123/2026/ĐK\nGiấy chứng nhận này có hiệu lực đến ngày 15/03/2027\nCấp tại Quảng Ninh, ngày 15 tháng 3 năm 2026');
  assert.equal(r.ngay_het_han, '2027-03-15'); assert.equal(r.ngay_cap, '2026-03-15'); assert.equal(r.so_hieu, '123/2026/ĐK');
  r = P('HỢP ĐỒNG BẢO HIỂM số BH-2026-0099\nThời hạn bảo hiểm: từ ngày 01/01/2026 đến ngày 31/12/2026');
  assert.equal(r.ngay_cap, '2026-01-01'); assert.equal(r.ngay_het_han, '2026-12-31'); assert.equal(r.so_hieu, 'BH-2026-0099');
  r = P('Giấy chứng nhận có giá trị đến hết ngày 20 tháng 08 năm 2028\nHà Nội, ngày 20 tháng 08 năm 2025');
  assert.equal(r.ngay_het_han, '2028-08-20'); assert.equal(r.ngay_cap, '2025-08-20');
  r = P('CERTIFICATE OF REGISTRY\nCertificate No. VN-12345\nDate of issue: 05 Jan 2024\nDate of expiry: 04 Jan 2029');
  assert.equal(r.ngay_cap, '2024-01-05'); assert.equal(r.ngay_het_han, '2029-01-04'); assert.equal(r.so_hieu, 'VN-12345');
  r = P('Ngay cap: 1O/O2/2026   Ngay het han: 1O/O2/2027');
  assert.equal(r.ngay_cap, '2026-02-10'); assert.equal(r.ngay_het_han, '2027-02-10');
  r = P('Giấy đăng ký tàu cá\nQuảng Ninh, ngày 3 tháng 4 năm 2019');
  assert.equal(r.ngay_het_han, ''); assert.equal(r.ngay_cap, '2019-04-03');
  r = P('không có ngày nào');
  assert.equal(r.ngay_het_han, ''); assert.equal(r.ngay_cap, '');
});

test('readDates: đọc chữ có sẵn, nhờ Google Drive nhận dạng ảnh rồi xóa bản tạm; người xem không được dùng', () => {
  const { env, admin } = bootstrap();
  // chữ lấy sẵn từ PDF: không cần gọi Google
  let r = env.ok(admin, 'readDates', { text: 'Có hiệu lực đến ngày 30/06/2028. Ngày cấp 30/06/2026' });
  assert.equal(r.ngay_het_han, '2028-06-30'); assert.equal(r.source, 'text');
  assert.equal(env.state.fetches.length, 0);
  // ảnh: tải lên Drive dạng Google Docs → xuất chữ → xóa
  env.state.fetchResponder = (url, o) => {
    if (/upload\/drive\/v3\/files/.test(url)) return { code: 200, body: '{"id":"OCR1"}' };
    if (/files\/OCR1\/export/.test(url)) return { code: 200, body: 'GIẤY CHỨNG NHẬN\nSố: 77/ATTP\nCó giá trị đến ngày 01 tháng 09 năm 2029\nNgày 01 tháng 09 năm 2026' };
    if (/files\/OCR1$/.test(url) && o.method === 'delete') return { code: 204, body: '' };
    return { code: 404, body: 'x' };
  };
  r = env.ok(admin, 'readDates', { file: { name: 'a.png', mime: 'image/png', data: PNG } });
  assert.equal(r.ngay_het_han, '2029-09-01'); assert.equal(r.ngay_cap, '2026-09-01'); assert.equal(r.so_hieu, '77/ATTP'); assert.equal(r.source, 'ocr');
  const up = env.state.fetches.find((f) => /upload/.test(f.url));
  assert.equal(up.o.headers.Authorization, 'Bearer test-oauth-token');
  assert.match(up.url, /ocrLanguage=vi/);
  assert.ok(env.state.fetches.some((f) => /files\/OCR1$/.test(f.url) && f.o.method === 'delete'), 'phải xóa file tạm');
  // loại file không đọc được
  assert.match(env.api(admin, 'readDates', { file: { name: 'a.txt', mime: 'text/plain', data: PNG } }).error, /JPG\/PNG hoặc PDF/);
  // Drive API chưa bật
  env.state.fetchResponder = () => ({ code: 403, body: 'Drive API has not been used in project 1 before or it is disabled' });
  assert.equal(env.api(admin, 'readDates', { file: { name: 'b.pdf', mime: 'application/pdf', data: PDF } }).code, 'OCR_SETUP');
  // người chỉ xem không được dùng
  env.ok(admin, 'saveShip', { isNew: true, ma_tau: 'B', ten_tau: 'Tàu B' });
  env.ok(admin, 'saveUser', { isNew: true, username: 'xem', ho_ten: 'Người Xem', vai_tro: 'viewer', tau: 'B', password: '2222', mustChange: false });
  const v = env.ok(null, 'login', { username: 'xem', password: '2222' }).token;
  assert.equal(env.api(v, 'readDates', { text: '01/01/2027' }).code, 'FORBIDDEN');
});
