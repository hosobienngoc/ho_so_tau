// Kiểm thử máy chủ: danh mục hợp đồng công ty.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gas-mock');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
const up = (text, name = 'hd.pdf', mime = 'application/pdf') => ({ name, mime, data: PDF, text });

const HD_THUE = `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
Độc lập - Tự do - Hạnh phúc
HỢP ĐỒNG THUÊ BẾN NEO ĐẬU
Số: 12/2026/HĐTB-BN
Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24 tháng 11 năm 2015;
Hôm nay, ngày 05 tháng 01 năm 2026, tại Hạ Long, chúng tôi gồm:
BÊN A (Bên cho thuê): CÔNG TY CỔ PHẦN CẢNG TUẦN CHÂU
Địa chỉ: Phường Tuần Châu, Quảng Ninh
Mã số thuế: 5700123456
Đại diện: Ông Trần Văn A
BÊN B (Bên thuê): CÔNG TY TNHH DU THUYỀN BIỂN NGỌC
Mã số thuế: 5700999888
Điều 1. Thời hạn hợp đồng: từ ngày 10/01/2026 đến hết ngày 09/01/2027.
Điều 2. Giá trị hợp đồng: 1.250.000.000 đồng (Một tỷ hai trăm năm mươi triệu đồng).
Tiền đặt cọc: 200.000.000 đồng
Phương thức thanh toán: chuyển khoản theo quý, trong vòng 10 ngày
kể từ ngày nhận hóa đơn.
Hạn nghiệm thu: ngày 15 tháng 3 năm 2026
Phạt vi phạm: 8% giá trị phần nghĩa vụ bị vi phạm`;

function bootstrap() {
  const env = createEnv(); env.ctx.setup();
  const a = env.ok(null, 'login', { username: 'admin', password: 'admin' }).token;
  env.ok(a, 'changePassword', { oldPassword: 'admin', newPassword: '1234' });
  const user = (username, extra) => {
    env.ok(a, 'saveUser', { isNew: true, username, email: username + '@example.com', vai_tro: 'viewer', tau: '*', password: '1234', mustChange: false, ...extra });
    return env.ok(null, 'login', { username, password: '1234' }).token;
  };
  return { env, admin: a, user };
}
const base = { ma_loai: 'THUE', so_hop_dong: '12/2026', ten: 'Thuê bến', doi_tac: 'Cảng Tuần Châu', ngay_ky: '2026-01-05', ngay_het_han: '2027-01-09' };

test('hệ thống đang chạy bản cũ: bảng hợp đồng tự tạo khi dùng, không cần chạy lại setup', () => {
  const { env, admin } = bootstrap();
  const ss = env.spreadsheets[env.state.props.DB_ID];
  ss.sheets = ss.sheets.filter((s) => !/HopDong/.test(s.name));
  const r = env.ok(admin, 'listContracts');
  assert.equal(r.types.length, 5); assert.deepEqual(r.items, []);
  env.ok(admin, 'saveContract', { ...base, uploads: [up('abc')] });
  assert.equal(env.ok(admin, 'listContracts').items.length, 1);
});

test('đọc hợp đồng: số, tên, đối tác (không lấy công ty mình), mã số thuế, giá trị, các ngày', () => {
  const { env, admin } = bootstrap();
  const f = env.ok(admin, 'readContract', { text: HD_THUE }).found;
  assert.equal(f.so_hop_dong, '12/2026/HĐTB-BN');
  assert.equal(f.ten, 'Hợp đồng thuê bến neo đậu');
  assert.equal(f.doi_tac, 'CÔNG TY CỔ PHẦN CẢNG TUẦN CHÂU');
  assert.equal(f.mst, '5700123456');
  assert.equal(f.gia_tri, '1250000000');
  assert.deepEqual([f.ngay_ky, f.ngay_hieu_luc, f.ngay_het_han], ['2026-01-05', '2026-01-10', '2027-01-09']);

  // công ty mình đứng trước, thời hạn ghi bằng số tháng
  const g = env.ok(admin, 'readContract', { text: 'HỢP ĐỒNG DỊCH VỤ\nSố: 07/HĐDV\nHôm nay, ngày 31/08/2026\nBÊN A: CÔNG TY TNHH DU THUYỀN BIỂN NGỌC\nMST: 5700999888\nBÊN B: CÔNG TY TNHH GIẶT LÀ SẠCH (sau đây gọi là Bên B)\nMST: 0101234567-001\nThời hạn hợp đồng là 06 (sáu) tháng kể từ ngày ký.\nTổng giá trị hợp đồng là 1,5 tỷ đồng' }).found;
  assert.equal(g.doi_tac, 'CÔNG TY TNHH GIẶT LÀ SẠCH'); assert.equal(g.mst, '0101234567-001');
  assert.equal(g.ngay_het_han, '2027-02-28'); assert.match(g.cach_tinh_han, /6 tháng kể từ 31\/08\/2026/);
  assert.equal(g.gia_tri, '1500000000');

  // không có thông tin thì để trống, không đoán bừa
  const h = env.ok(admin, 'readContract', { text: 'Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015.\nHai bên thống nhất.' }).found;
  assert.deepEqual([h.ngay_ky, h.ngay_het_han, h.doi_tac, h.gia_tri], ['', '', '', '']);
});

test('mục cần đọc theo loại: thêm mục mới thì hợp đồng cũ được điền, không ghi đè ô đã có', () => {
  const { env, admin } = bootstrap();
  const c = env.ok(admin, 'saveContract', { ...base, uploads: [up(HD_THUE)] });
  const r = env.ok(admin, 'saveContractType', { ma_loai: 'THUE', ten_loai: 'Hợp đồng thuê, cho thuê', truong: [
    { ten: 'Đặt cọc', tu_khoa: 'tiền đặt cọc, đặt cọc', kieu: 'tien' }, { ten: 'Thanh toán', tu_khoa: 'phương thức thanh toán', kieu: 'chu' },
    { ten: 'Hạn nghiệm thu', tu_khoa: '', kieu: 'ngay' }, { ten: 'Bảo hành', tu_khoa: 'bảo hành', kieu: 'chu' }] });
  assert.equal(r.filled, 1);
  const val = () => Object.fromEntries(env.ok(admin, 'getContract', { id: c.id }).contract.truong.map((f) => [f.ten, f.gia_tri]));
  assert.deepEqual(val(), { 'Đặt cọc': '200000000', 'Thanh toán': 'chuyển khoản theo quý, trong vòng 10 ngày kể từ ngày nhận hóa đơn.', 'Hạn nghiệm thu': '2026-03-15', 'Bảo hành': '' });
  const d = env.ok(admin, 'getContract', { id: c.id }).contract;
  assert.deepEqual(d.truong.map((f) => f.tu_doc), [true, true, true, false]);

  // người dùng sửa và lưu: hết dấu "tự đọc"; thêm mục nữa không ghi đè
  const T = r.types.find((t) => t.ma_loai === 'THUE');
  const keys = Object.fromEntries(T.truong.map((f) => [f.ten, f.key]));
  env.ok(admin, 'saveContract', { ...base, id: c.id, truong: { [keys['Đặt cọc']]: '250.000.000', [keys['Thanh toán']]: 'theo quý' } });
  env.ok(admin, 'saveContractType', { ...T, truong: T.truong.concat([{ ten: 'Phạt', tu_khoa: 'phạt vi phạm', kieu: 'chu' }]) });
  const v = val();
  assert.equal(v['Đặt cọc'], '250000000'); assert.equal(v['Thanh toán'], 'theo quý'); assert.match(v['Phạt'], /^8% giá trị/);
  assert.match(env.api(admin, 'saveContractType', { ten_loai: 'X', truong: [{ ten: 'A' }, { ten: 'a' }] }).error, /bị lặp/);
});

test('tìm trong nội dung file, không cần dấu; bỏ bản đã xóa hoặc đã được thay', () => {
  const { env, admin } = bootstrap();
  const c = env.ok(admin, 'saveContract', { ...base, uploads: [up(HD_THUE)] });
  const s = (q) => env.ok(admin, 'searchContracts', { q });
  assert.equal(s('phuong thuc thanh toan')[0].khop, 'Phương thức thanh toán');
  assert.equal(s('Phường Tuần Châu').length, 1);
  assert.equal(s('dat coc 200.000.000').length, 1, 'các từ nằm gần nhau');
  assert.equal(s('dat coc tran van a').length, 0, 'các từ ở xa nhau');
  assert.equal(s('khongcogi').length, 0);
  const long = 'x '.repeat(40000) + 'điều khoản bí mật cuối cùng';
  const c2 = env.ok(admin, 'saveContract', { ...base, ten: 'Dài', uploads: [up(long)] });
  assert.equal(s('bi mat cuoi')[0].id, c2.id, 'văn bản dài hơn một ô bảng tính');
  const n = env.ok(admin, 'saveContract', { ...base, thay_the_id: c.id, ngay_het_han: '2028-01-09', uploads: [up('phụ lục gia hạn')] });
  assert.equal(s('phuong thuc thanh toan').length, 0);
  env.ok(admin, 'deleteContract', { id: n.id });
  assert.equal(s('phuong thuc thanh toan')[0].id, c.id, 'xóa bản gia hạn thì bản trước trở lại');
});

test('quyền: chưa cấp thì không thấy gì; chỉ xem không sửa được; file chỉ mở qua hợp đồng', () => {
  const { env, admin, user } = bootstrap();
  const c = env.ok(admin, 'saveContract', { ...base, uploads: [up('bí mật')] });
  const fid = c.files[0].id;
  const none = user('nhanvien'), see = user('ketoan', { hop_dong: 'xem' }), edit = user('phaply', { hop_dong: 'sua' }), ed = user('bientap', { vai_tro: 'editor' });
  for (const t of [none, ed]) {
    for (const [a, p] of [['listContracts'], ['getContract', { id: c.id }], ['getContractFile', { fileId: fid }], ['searchContracts', { q: 'bi mat' }], ['readContract', { text: 'a' }], ['saveContract', base], ['endContract', { id: c.id }], ['rereadContract', { id: c.id }], ['listContractTypes'], ['saveContractType', {}]])
      assert.equal(env.api(t, a, p).code, 'FORBIDDEN', a);
    assert.equal(env.ok(t, 'dashboard').contracts, null);
    assert.equal(env.ok(t, 'me').hop_dong, '');
    assert.equal(env.api(t, 'getFile', { fileId: fid }).ok, false);
  }
  assert.equal(env.ok(see, 'getContractFile', { fileId: fid }).data, PDF);
  assert.equal(env.api(see, 'saveContract', { ...base, uploads: [up('x')] }).code, 'FORBIDDEN');
  assert.ok(env.ok(edit, 'saveContract', { ...base, uploads: [up('x')] }).id);
  assert.equal(env.api(edit, 'deleteContract', { id: c.id }).code, 'FORBIDDEN');
  // sửa tài khoản từ giao diện cũ (không gửi hop_dong) thì giữ nguyên quyền
  env.ok(admin, 'saveUser', { username: 'ketoan', vai_tro: 'viewer', tau: '*', email: 'ketoan@example.com' });
  assert.equal(env.ok(see, 'me').hop_dong, 'xem');
});

test('lưu: kiểm tra dữ liệu, gửi lại không trùng, gia hạn, thanh lý, bỏ file', () => {
  const { env, admin } = bootstrap();
  const bad = (p, re) => assert.match(env.api(admin, 'saveContract', { ...base, uploads: [up('a')], ...p }).error, re);
  bad({ doi_tac: '' }, /đối tác/); bad({ ngay_het_han: '' }, /Không thời hạn/); bad({ ngay_het_han: '2025-01-01' }, /sau ngày/); bad({ uploads: [] }, /ít nhất một file/);
  bad({ uploads: [up('', 'a.exe', 'application/x-msdownload')] }, /Chỉ nhận PDF/); bad({ nguoi_phu_trach: 'ai' }, /phụ trách/); bad({ gia_tri: 'abc' }, /phải là số/);
  const c = env.ok(admin, 'saveContract', { ...base, gia_tri: '1.200.000', ma_gui: 'g1', uploads: [up('a')] });
  assert.equal(c.gia_tri, '1200000');
  assert.equal(env.ok(admin, 'saveContract', { ...base, ma_gui: 'g1', uploads: [up('a')] }).id, c.id);
  assert.equal(env.ok(admin, 'listContracts').items.length, 1);
  const n = env.ok(admin, 'saveContract', { ...base, ma_gui: 'g2', thay_the_id: c.id, ngay_het_han: '', khong_thoi_han: true, uploads: [up('b', 'b.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')] });
  assert.equal(n.status_label, 'Không thời hạn');
  assert.deepEqual(env.ok(admin, 'getContract', { id: n.id }).history.map((h) => h.id), [c.id]);
  assert.match(env.api(admin, 'saveContract', { ...base, thay_the_id: c.id, uploads: [up('b')] }).error, /đã được gia hạn/);
  env.ok(admin, 'endContract', { id: n.id });
  assert.equal(env.ok(admin, 'listContracts').items[0].status, 'ended');
  env.ok(admin, 'endContract', { id: n.id, mo_lai: true });
  const e = env.ok(admin, 'saveContract', { ...base, id: n.id, removeFileIds: [n.files[0].id], uploads: [up('nội dung thay')] });
  assert.equal(e.files.length, 1);
  assert.equal(env.folders[env.files[n.files[0].id].parent].name, '_LuuTru');
  assert.equal(env.ok(admin, 'searchContracts', { q: 'noi dung thay' }).length, 1);
});

test('nhắc hạn: gửi quản trị viên và người phụ trách, không gửi email nhận thêm; dừng khi thanh lý', () => {
  const { env, admin, user } = bootstrap();
  user('phaply', { hop_dong: 'xem' }); user('khac', { hop_dong: 'xem' });
  env.ok(admin, 'saveConfig', { values: { email_nhan_them: 'ngoai@example.com' } });
  const c = env.ok(admin, 'saveContract', { ...base, ngay_het_han: '2027-01-05', nguoi_phu_trach: 'phaply', uploads: [up('a')] }); // còn 24 ngày
  const dash = env.ok(admin, 'dashboard');
  assert.equal(dash.contracts[0].status, 'soon');
  const r = env.ok(admin, 'runReminders');
  assert.deepEqual(env.state.sent.map((m) => m.to).sort(), ['owner@example.com', 'phaply@example.com']);
  assert.match(env.state.sent[0].htmlBody, /Thuê bến/); assert.match(env.state.sent[0].htmlBody, new RegExp('\\?hd=' + c.id));
  assert.equal(r.errors.length, 0);
  env.ok(admin, 'runReminders'); assert.equal(env.state.sent.length, 2, 'không gửi trùng');
  env.ok(admin, 'endContract', { id: c.id });
  env.setNow('2027-01-10T02:00:00Z');
  const t = env.ok(null, 'login', { username: 'admin', password: '1234' }).token;
  env.ok(t, 'runReminders'); assert.equal(env.state.sent.length, 2);
});

test('đọc lại chữ từ file đã lưu: thay chữ cũ, báo file không đọc được', () => {
  const { env, admin } = bootstrap();
  env.state.fetchResponder = (url, o) => /upload\/drive/.test(url) ? { code: 200, body: '{"id":"O1"}' } : /export/.test(url) ? { code: 200, body: 'Tiền đặt cọc: 5.000.000 đồng' } : { code: 204, body: '' };
  env.ok(admin, 'saveContractType', { ma_loai: 'THUE', ten_loai: 'Thuê', truong: [{ ten: 'Đặt cọc', kieu: 'tien', tu_khoa: 'đặt cọc' }] });
  const c = env.ok(admin, 'saveContract', { ...base, uploads: [up(''), up('', 'a.heic', 'image/heic')] });
  assert.equal(env.ok(admin, 'getContract', { id: c.id }).contract.co_chu, false);
  const r = env.ok(admin, 'rereadContract', { id: c.id });
  assert.equal(r.read, 1); assert.equal(r.filled, true); assert.equal(r.errors.length, 1);
  const d = env.ok(admin, 'getContract', { id: c.id }).contract;
  assert.equal(d.co_chu, true); assert.equal(d.truong[0].gia_tri, '5000000');
  env.ok(admin, 'rereadContract', { id: c.id });
  assert.equal(env.sheet('HopDongChu').getLastRow(), 2, 'không nhân đôi chữ');
});
