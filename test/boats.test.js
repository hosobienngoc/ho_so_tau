// Kiểm thử máy chủ: giấy tờ của xuồng chở khách đi kèm tàu.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gas-mock');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const up = () => [{ name: 'a.png', mime: 'image/png', data: PNG }];
const addDays = (n) => new Date(Date.parse('2026-12-12T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

function fleet() {
  const env = createEnv(); env.ctx.setup();
  const admin = env.ok(null, 'login', { username: 'admin', password: 'admin' }).token;
  env.ok(admin, 'changePassword', { oldPassword: 'admin', newPassword: '1234' });
  env.ok(admin, 'saveShip', { isNew: true, ma_tau: 'A', ten_tau: 'Tàu A' });
  env.ok(admin, 'saveShip', { isNew: true, ma_tau: 'B', ten_tau: 'Tàu B' });
  return { env, admin };
}
const boatGroups = (env, t, ma) => env.ok(t, 'getShip', { ma_tau: ma }).groups.filter((g) => g.xuong);
const rows = (env, name) => env.sheet(name).getDataRange().getValues();

test('hệ thống đang chạy bản cũ: có ngay xuồng và 3 loại giấy, không cần chạy lại setup, dữ liệu tàu giữ nguyên', () => {
  const { env, admin } = fleet();
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'BAO_HIEM', so_hieu: 'BH1', ngay_het_han: addDays(200), uploads: up() });
  // đưa bảng về dạng bản 2.4.0 (chưa có các cột xuồng)
  for (const [name, cols] of [['Tau', 4], ['LoaiGiayTo', 1]]) { const sh = env.sheet(name); sh.data = sh.data.map((r) => r.slice(0, r.length - cols)); }
  assert.ok(!rows(env, 'Tau')[0].includes('co_xuong') && !rows(env, 'LoaiGiayTo')[0].includes('doi_tuong'));
  const d = env.ok(admin, 'getShip', { ma_tau: 'A' });
  assert.equal(d.ship.co_xuong, true);
  assert.deepEqual(d.groups.map((g) => g.ten_loai), ['Đăng ký', 'Đăng kiểm', 'Vệ sinh an toàn thực phẩm', 'Bảo hiểm', 'Đăng ký xuồng', 'Đăng kiểm xuồng', 'Bảo hiểm xuồng']);
  assert.deepEqual(d.groups.filter((g) => g.xuong).map((g) => [g.co_thoi_han, g.status]), [[false, 'missing'], [true, 'missing'], [true, 'missing']]);
  assert.equal(d.groups.find((g) => g.ma_loai === 'BAO_HIEM').current[0].so_hieu, 'BH1');
  assert.equal(rows(env, 'LoaiGiayTo').length, 5, 'chỉ đọc thì không ghi thêm dòng');
});

test('giấy xuồng tách khỏi giấy tàu: thư mục riêng, gia hạn giữ lịch sử, không đụng giấy tàu cùng loại', () => {
  const { env, admin } = fleet();
  const ship = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'BAO_HIEM', so_hieu: 'BH-TAU', ngay_het_han: addDays(200), uploads: up() });
  const d1 = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_BAO_HIEM', so_hieu: 'BH-X1', ngay_cap: addDays(-300), ngay_het_han: addDays(5), uploads: up() });
  assert.ok(Object.values(env.folders).some((f) => f.name === 'Xuong'));
  assert.match(d1.files[0].name, /^A_XUONG_BAO_HIEM_/);
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_BAO_HIEM', so_hieu: 'BH-X2', ngay_cap: addDays(-1), ngay_het_han: addDays(364), thay_the_id: d1.id, uploads: up() });
  const g = boatGroups(env, admin, 'A').find((x) => x.ma_loai === 'XUONG_BAO_HIEM');
  assert.deepEqual([g.current.map((x) => x.so_hieu), g.history.map((x) => x.so_hieu)], [['BH-X2'], ['BH-X1']]);
  const s = env.ok(admin, 'getShip', { ma_tau: 'A' }).groups.find((x) => x.ma_loai === 'BAO_HIEM');
  assert.equal(s.current[0].id, ship.id);
  assert.match(env.api(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_DANG_KIEM', uploads: up() }).error, /ngày hết hạn/);
});

test('báo hạn như giấy tàu: tổng quan, lịch, email theo mốc; dừng khi gia hạn', () => {
  const { env, admin } = fleet();
  const d = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_DANG_KIEM', so_hieu: 'ĐKX', ngay_het_han: addDays(15), uploads: up() });
  const dash = env.ok(admin, 'dashboard');
  assert.deepEqual(dash.items.map((x) => [x.ten_tau, x.ten_loai, x.status]), [['Tàu A', 'Đăng kiểm xuồng', 'soon']]);
  assert.equal(dash.calendar[0].ten_loai, 'Đăng kiểm xuồng');
  assert.equal(env.ctx.dailyReminders().items, 1);
  assert.match(env.state.sent[0].htmlBody, /Tàu A[\s\S]*Đăng kiểm xuồng/);
  assert.equal(env.ctx.dailyReminders().items, 0, 'không gửi lại cùng mốc');
  env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_DANG_KIEM', thay_the_id: d.id, ngay_cap: addDays(0), ngay_het_han: addDays(365), uploads: up() });
  assert.equal(env.ok(admin, 'previewReminders').items.length, 0);
});

test('tàu không có xuồng: không báo thiếu, không nhắc, không công khai; bật lại thì hồ sơ vẫn còn', () => {
  const { env, admin } = fleet();
  const doc = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_BAO_HIEM', ngay_het_han: addDays(3), cong_khai: true, uploads: up() });
  const save = (x) => env.ok(admin, 'saveShip', { ma_tau: 'A', ten_tau: 'Tàu A', cong_khai: true, ...x });
  const token = save({ co_xuong: true, xuong_ten: 'Xuồng 01', xuong_so_dk: 'QN-X1', xuong_ghi_chu: '12 khách' }).public_token;
  assert.deepEqual(env.ok(null, 'publicShip', { token }).docs.map((x) => x.ten_loai), ['Bảo hiểm xuồng']);
  let s = save({}); // giao diện cũ không gửi mục xuồng
  assert.deepEqual([s.co_xuong, s.xuong_ten, s.xuong_so_dk, s.xuong_ghi_chu], [true, 'Xuồng 01', 'QN-X1', '12 khách']);

  save({ co_xuong: false, xuong_ten: 'Xuồng 01' });
  assert.equal(boatGroups(env, admin, 'A').length, 0);
  const sum = env.ok(admin, 'listShips').find((x) => x.ma_tau === 'A').summary;
  assert.deepEqual([sum.missing, sum.soon, sum.total], [4, 0, 0]);
  assert.equal(env.ok(admin, 'previewReminders').items.length, 0);
  assert.equal(env.ok(null, 'publicShip', { token }).docs.length, 0);
  assert.equal(env.api(null, 'publicFile', { token, fileId: doc.files[0].id }).code, 'NOT_FOUND');
  assert.match(env.api(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_DANG_KY', uploads: up() }).error, /không có xuồng/);

  save({ co_xuong: true });
  assert.equal(boatGroups(env, admin, 'A').find((g) => g.ma_loai === 'XUONG_BAO_HIEM').current[0].id, doc.id);
  assert.equal(env.ok(admin, 'previewReminders').items.length, 1);
});

test('loại giấy của xuồng: sửa loại có sẵn, thêm loại mới, tên trong thông báo luôn ghi rõ là xuồng', () => {
  const { env, admin } = fleet();
  const edit = { ma_loai: 'XUONG_BAO_HIEM', ten_loai: 'Bảo hiểm xuồng', co_thoi_han: true, thoi_han_thang: 6, bat_buoc: false, moc_nhac: '45', thu_tu: 3 };
  env.ok(admin, 'saveType', edit); const list = env.ok(admin, 'saveType', edit);
  assert.equal(list.filter((t) => t.ma_loai === 'XUONG_BAO_HIEM').length, 1);
  assert.equal(rows(env, 'LoaiGiayTo').filter((r) => r[0] === 'XUONG_BAO_HIEM').length, 1, 'ghi vào bảng đúng một dòng');
  const t = list.find((x) => x.ma_loai === 'XUONG_BAO_HIEM');
  assert.deepEqual([t.xuong, t.moc_nhac, t.thoi_han_thang, t.bat_buoc], [true, '45', '6', false]);
  const added = env.ok(admin, 'saveType', { ten_loai: 'Phao cứu sinh', xuong: true, co_thoi_han: true, bat_buoc: false }).find((x) => x.ten_loai === 'Phao cứu sinh');
  assert.equal(added.xuong, true);
  env.ok(admin, 'saveDoc', { ma_tau: 'B', ma_loai: added.ma_loai, ngay_het_han: addDays(2), uploads: up() });
  assert.equal(env.ok(admin, 'dashboard').items[0].ten_loai, 'Phao cứu sinh (xuồng)');
});

test('quyền: biên tập viên chỉ sửa xuồng của tàu được giao, người xem chỉ xem', () => {
  const { env, admin } = fleet();
  const mk = (username, vai_tro) => { env.ok(admin, 'saveUser', { isNew: true, username, vai_tro, tau: 'A', password: '1234', mustChange: false }); return env.ok(null, 'login', { username, password: '1234' }).token; };
  const ed = mk('bientap', 'editor'), vi = mk('xem', 'viewer');
  const doc = (ma_tau) => ({ ma_tau, ma_loai: 'XUONG_DANG_KY', uploads: up() });
  const saved = env.ok(ed, 'saveDoc', doc('A'));
  assert.equal(env.api(ed, 'saveDoc', doc('B')).code, 'FORBIDDEN');
  assert.equal(env.api(vi, 'saveDoc', doc('A')).code, 'FORBIDDEN');
  assert.ok(env.ok(vi, 'getFile', { fileId: saved.files[0].id }).data);
  assert.equal(env.api(ed, 'saveShip', { ma_tau: 'A', ten_tau: 'x', co_xuong: false }).code, 'FORBIDDEN');
});

test('chuyển xuồng: đi cùng mọi giấy tờ và file, tàu cũ hết xuồng, bấm lại không chuyển ngược', () => {
  const { env, admin } = fleet();
  const old = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_BAO_HIEM', so_hieu: 'X1', ngay_cap: addDays(-300), ngay_het_han: addDays(5), uploads: up() });
  const cur = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'XUONG_BAO_HIEM', so_hieu: 'X2', ngay_cap: addDays(-1), ngay_het_han: addDays(10), thay_the_id: old.id, uploads: up() });
  const tau = env.ok(admin, 'saveDoc', { ma_tau: 'A', ma_loai: 'BAO_HIEM', so_hieu: 'TAU', ngay_het_han: addDays(200), uploads: up() });
  env.ok(admin, 'saveShip', { ma_tau: 'A', ten_tau: 'Tàu A', co_xuong: true, xuong_ten: 'Xuồng 1', xuong_so_dk: 'QN1' });
  const t = env.ok(admin, 'boatTargets', { ma_tau: 'A' });
  assert.deepEqual([t.from.so_giay, t.from.so_ban_cu, t.ships.map((x) => [x.ma_tau, x.trong])], [1, 1, [['B', true]]]);
  const req = { tu_tau: 'A', den_tau: 'B', dau_vet_tu: t.from.dau_vet, dau_vet_den: t.ships[0].dau_vet };
  assert.deepEqual(env.ok(admin, 'moveBoat', req), { doi_cho: false, loi_drive: false });
  assert.equal(env.api(admin, 'moveBoat', req).code, 'CHANGED');

  const a = env.ok(admin, 'getShip', { ma_tau: 'A' }), b = env.ok(admin, 'getShip', { ma_tau: 'B' });
  assert.equal(a.ship.co_xuong, false);
  assert.equal(a.groups.find((g) => g.ma_loai === 'BAO_HIEM').current[0].id, tau.id, 'giấy của tàu ở lại');
  assert.deepEqual([b.ship.xuong_ten, b.ship.xuong_so_dk], ['Xuồng 1', 'QN1']);
  const g = b.groups.find((x) => x.ma_loai === 'XUONG_BAO_HIEM');
  assert.deepEqual([g.current[0].id, g.history[0].id], [cur.id, old.id]);
  assert.deepEqual(env.ok(admin, 'dashboard').items.map((x) => [x.ma_tau, x.ten_loai]), [['B', 'Bảo hiểm xuồng']]);
  // file trên Drive theo xuồng sang thư mục tàu B; bản cũ vào _LuuTru của tàu B
  const shipOf = (id) => { let f = env.files[id], path = []; while (f) { path.unshift(f.name); f = env.folders[f.parent]; } return path.join('/'); };
  assert.match(shipOf(cur.files[0].id), /\/B_Tàu B\/Xuong\//);
  assert.match(shipOf(old.files[0].id), /\/B_Tàu B\/_LuuTru\//);
  assert.ok(env.ok(admin, 'getFile', { fileId: old.files[0].id }).data);
  assert.ok(rows(env, 'NhatKy').some((r) => r[2] === 'chuyen_xuong'));
});

test('chuyển xuồng sang tàu đang có xuồng thì đổi chỗ, không mất giấy; chỉ quản trị viên; xuồng trống không chuyển', () => {
  const { env, admin } = fleet();
  const mk = (ma, so) => env.ok(admin, 'saveDoc', { ma_tau: ma, ma_loai: 'XUONG_DANG_KIEM', so_hieu: so, ngay_het_han: addDays(90), uploads: up() });
  const move = (tok, from) => { const t = env.ok(admin, 'boatTargets', { ma_tau: from }); return env.api(tok, 'moveBoat', { tu_tau: from, den_tau: t.ships[0].ma_tau, dau_vet_tu: t.from.dau_vet, dau_vet_den: t.ships[0].dau_vet }); };
  assert.match(move(admin, 'A').error, /chưa có thông tin/);
  mk('A', 'KA'); mk('B', 'KB');
  assert.equal(move(admin, 'A').data.doi_cho, true);
  const so = (ma) => boatGroups(env, admin, ma).find((g) => g.ma_loai === 'XUONG_DANG_KIEM').current.map((x) => x.so_hieu);
  assert.deepEqual([so('A'), so('B')], [['KB'], ['KA']]);
  env.ok(admin, 'saveUser', { isNew: true, username: 'bientap', vai_tro: 'editor', tau: '*', password: '1234', mustChange: false });
  const ed = env.ok(null, 'login', { username: 'bientap', password: '1234' }).token;
  assert.equal(move(ed, 'A').code, 'FORBIDDEN');
  assert.equal(env.api(ed, 'boatTargets', { ma_tau: 'A' }).code, 'FORBIDDEN');
});
