// Kiểm thử máy chủ: giấy có nhiều hạn (đăng kiểm: định kỳ, hàng năm, trên đà, trung gian).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gas-mock');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const up = () => [{ name: 'a.png', mime: 'image/png', data: PNG }];
const DAY = 86400000;
const addDays = (n) => new Date(Date.parse('2026-12-12T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const HANS = ['Định kỳ', 'Hàng năm', 'Trên đà', 'Trung gian'];
const han = (...ngay) => HANS.map((ten, i) => ({ ten, ngay: ngay[i] || '' }));
const login = (env) => env.ok(null, 'login', { username: 'admin', password: '1234' }).token;
function boot() {
  const env = createEnv(); env.ctx.setup();
  const a = env.ok(null, 'login', { username: 'admin', password: 'admin' }).token;
  env.ok(a, 'changePassword', { oldPassword: 'admin', newPassword: '1234' });
  env.ok(a, 'saveUser', { username: 'admin', ho_ten: 'QT', email: 'admin@example.com', vai_tro: 'admin', tau: '*' });
  env.ok(a, 'saveShip', { isNew: true, ma_tau: 'A', ten_tau: 'Tàu A' });
  return { env, admin: a };
}
const save = (env, t, x) => env.ok(t, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_DANG_KIEM', uploads: up(), ...x });

const RIGHT = `BAN BẢO TRÌ, QHXD VÀ ĐĂNG KIỂM PHƯƠNG TIỆN THỦY
Số: 00999/26X99
GIẤY CHỨNG NHẬN AN TOÀN KỸ THUẬT VÀ BẢO VỆ MÔI TRƯỜNG PHƯƠNG TIỆN THỦY NỘI ĐỊA
Tên phương tiện: TENDER 02 Số đăng ký:
Số đăng kiểm: X99-00000
Năm và nơi đóng: 2026, Quảng Ninh
Cấp tại Quảng Ninh, ngày 17 tháng 9 năm 2026`;
const WANT = han('2031-09-11', '2027-09-11', '2029-09-11', '2029-09-11');

test('đọc các hạn trên giấy đăng kiểm: theo dòng, theo cột, hai nửa giấy đảo thứ tự', () => {
  const { env, admin } = boot();
  const byRow = 'Thời hạn kiểm tra\nĐịnh kỳ: 11/09/2031 ; Trên đà: 11/09/2029\nHàng năm: 11/09/2027 ; Trung gian: 11/09/2029\n';
  const byCol = 'Thời hạn kiểm tra\nĐịnh kỳ:\nHàng năm:\n11/09/2031\n11/09/2027\n; Trên đà:\n; Trung gian:\n11/09/2029\n11/09/2029\n';
  for (const text of [byRow + RIGHT, byCol + RIGHT, RIGHT + '\n' + byRow, (byCol + RIGHT).normalize('NFD')]) {
    const r = env.ok(admin, 'readDates', { text, cac_han: HANS });
    assert.deepEqual(r.cac_han, WANT);
    assert.deepEqual([r.ngay_het_han, r.ngay_cap, r.so_hieu], ['2027-09-11', '2026-09-17', '00999/26X99']);
  }
  // thiếu ngày thì không đoán
  const miss = env.ok(admin, 'readDates', { text: 'Thời hạn kiểm tra\nĐịnh kỳ:\nHàng năm:\n11/09/2031\n; Trên đà: 11/09/2029', cac_han: HANS });
  assert.deepEqual(miss.cac_han, [{ ten: 'Trên đà', ngay: '2029-09-11' }]);
  assert.deepEqual(env.ok(admin, 'readDates', { text: byRow }).cac_han, [], 'loại giấy một hạn thì không đọc');
});

test('lưu: hạn gần nhất tự tính, lịch hiện từng hạn, kiểm tra ngày sai, bản cũ một hạn vẫn dùng được', () => {
  const { env, admin } = boot();
  const d = save(env, admin, { ngay_cap: '2026-09-17', ngay_het_han: '2030-01-01', cac_han: WANT });
  assert.equal(d.ngay_het_han, '2027-09-11');
  assert.deepEqual(d.cac_han.map((h) => [h.ten, h.ngay, h.status]), WANT.map((h) => [h.ten, h.ngay, 'ok']));
  assert.deepEqual(env.ok(admin, 'dashboard').calendar.map((c) => [c.d, c.ten_loai]), [
    ['2027-09-11', 'Đăng kiểm xuồng · Hàng năm'], ['2029-09-11', 'Đăng kiểm xuồng · Trên đà, Trung gian'], ['2031-09-11', 'Đăng kiểm xuồng · Định kỳ']]);
  assert.match(env.api(admin, 'saveDoc', { id: d.id, ngay_cap: '2026-09-17', cac_han: han('2020-01-01') }).error, /Định kỳ.*sau ngày cấp/);
  assert.match(env.api(admin, 'saveDoc', { id: d.id, cac_han: han('31/12/2027') }).error, /không hợp lệ/);
  // giao diện cũ không gửi cac_han: không làm mất các hạn
  assert.equal(env.ok(admin, 'saveDoc', { id: d.id, ngay_het_han: '2027-09-11', ghi_chu: 'x' }).cac_han.length, 4);
  const one = save(env, admin, { ma_loai: 'DANG_KIEM', ngay_het_han: addDays(50), cac_han: han() });
  assert.deepEqual([one.ngay_het_han, one.cac_han], [addDays(50), []]);
  assert.match(env.api(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'DANG_KIEM', cac_han: han(), uploads: up() }).error, /cần có ngày hết hạn/);
});

test('nhắc từng hạn riêng; sửa ngày sau khi kiểm tra thì kỳ sau vẫn được nhắc', () => {
  const { env, admin } = boot();
  const d = save(env, admin, { cac_han: han(addDays(1000), addDays(15), addDays(28), addDays(28)) });
  const p = env.ok(admin, 'previewReminders').items;
  assert.deepEqual(p.map((x) => [x.ten_loai, x.days]), [['Đăng kiểm xuồng · Hàng năm', 15], ['Đăng kiểm xuồng · Trên đà, Trung gian', 28]]);
  assert.equal(env.ctx.dailyReminders().items, 2);
  assert.match(env.state.sent[0].htmlBody, /Hàng năm[\s\S]*Trên đà, Trung gian/);
  assert.equal(env.ctx.dailyReminders().items, 0);
  // đã kiểm tra hàng năm: sửa ngay trên hồ sơ
  env.ok(admin, 'saveDoc', { id: d.id, cac_han: han(addDays(1000), addDays(380), addDays(900), addDays(900)) });
  assert.equal(env.ctx.dailyReminders().items, 0);
  env.advance(365 * DAY);
  assert.deepEqual(env.ok(login(env), 'previewReminders').items.map((x) => [x.ten_loai, x.days, x.da_gui]), [['Đăng kiểm xuồng · Hàng năm', 15, false]]);
});

test('quản trị viên đổi hoặc bỏ danh sách hạn của loại giấy; bảng bản cũ tự có mặc định', () => {
  const { env, admin } = boot();
  const sh = env.sheet('LoaiGiayTo'); sh.data = sh.data.map((r) => r.slice(0, r.length - 1));
  const get = (ma) => env.ok(admin, 'listTypes').find((t) => t.ma_loai === ma);
  assert.deepEqual([get('DANG_KIEM').cac_han, get('XUONG_DANG_KIEM').cac_han, get('BAO_HIEM').cac_han], [HANS, HANS, []]);
  const set = (x) => env.ok(admin, 'saveType', { ma_loai: 'DANG_KIEM', ten_loai: 'Đăng kiểm', co_thoi_han: true, bat_buoc: true, thu_tu: 2, ...x });
  set({}); assert.deepEqual(get('DANG_KIEM').cac_han, HANS);
  set({ cac_han: 'Hàng năm; Trên đà, Hàng năm' }); assert.deepEqual(get('DANG_KIEM').cac_han, ['Hàng năm', 'Trên đà']);
  set({ cac_han: '' }); assert.deepEqual(get('DANG_KIEM').cac_han, []);
});
