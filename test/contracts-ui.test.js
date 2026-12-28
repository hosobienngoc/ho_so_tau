// Kiểm thử đầu-cuối danh mục hợp đồng trên giao diện web (GitHub Pages + API giả lập).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { start } = require('./webserver');

const SHOTS = path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
let srv, browser, p, errors = [];

const contractHtml = `<meta charset="utf-8"><style>body{font:14px/1.7 serif;padding:30px}h1{font-size:18px;text-align:center}</style>
<h1>HỢP ĐỒNG CUNG CẤP THỰC PHẨM</h1><p>Số: 25/2026/HĐCC</p>
<p>Hôm nay, ngày 02 tháng 01 năm 2026, tại Hạ Long, chúng tôi gồm:</p>
<p>BÊN A (Bên mua): CÔNG TY TNHH DU THUYỀN BIỂN NGỌC</p><p>Mã số thuế: 5700999888</p>
<p>BÊN B (Bên bán): CÔNG TY CỔ PHẦN THỰC PHẨM MẪU HẠ LONG</p><p>Mã số thuế: 5700123456</p>
<p>Điều 1. Thời hạn hợp đồng: từ ngày 02/01/2026 đến hết ngày 01/01/2027.</p>
<p>Điều 2. Tổng giá trị hợp đồng: 480.000.000 đồng.</p>
<p>Tiền đặt cọc: 50.000.000 đồng.</p>
<p>Phương thức thanh toán: chuyển khoản trước ngày 05 hằng tháng.</p>
<div style="page-break-before:always"><p>Điều 9. Bên bán giao hải sản tươi sống trước 5 giờ sáng tại bến tàu.</p></div>`;

test.before(async () => {
  srv = await start(8780, 8781);
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
});
test.after(async () => { await browser.close(); srv.close(); });
const shot = (name, full = true) => p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full, style: '.toasts{display:none}' });

test('hợp đồng: tự đọc file, tìm trong nội dung, thêm mục cần đọc, gia hạn, thanh lý', async () => {
  const g = await browser.newPage(); await g.setContent(contractHtml);
  const pdf = await g.pdf({ format: 'A4' }); await g.close();

  await p.goto(srv.webUrl);
  await p.fill('#lu', 'admin'); await p.fill('#lp', 'admin'); await p.click('#lb');
  await p.fill('#po', 'admin'); await p.fill('#pn', '2468'); await p.fill('#pn2', '2468'); await p.click('#pwB');
  await p.click('.nav button[data-v=contracts]');
  await p.waitForSelector('#hAdd');
  await p.click('#hAdd');
  await p.setInputFiles('#dFiles', { name: 'HD thuc pham.pdf', mimeType: 'application/pdf', buffer: pdf });
  await p.waitForSelector('.ocr.ok');
  assert.equal(await p.inputValue('#hSo'), '25/2026/HĐCC');
  assert.equal(await p.inputValue('#hTen'), 'Hợp đồng cung cấp thực phẩm');
  assert.equal(await p.inputValue('#hDtac'), 'CÔNG TY CỔ PHẦN THỰC PHẨM MẪU HẠ LONG');
  assert.equal(await p.inputValue('#hMst'), '5700123456');
  assert.equal(await p.inputValue('#hGt'), '480.000.000');
  assert.equal(await p.inputValue('#hHet'), '2027-01-01');
  await p.click('#hSave');
  assert.match(await p.textContent('#hfErr'), /Chọn loại hợp đồng/);
  await p.selectOption('#hT', 'MUA_BAN');
  await shot('hd-form', false);
  await p.click('#hSave');
  await p.waitForSelector('#hRenew');
  assert.match(await p.textContent('.doc-top'), /Còn 20 ngày/);
  await p.waitForSelector('.pv canvas');

  // thêm mục cần đọc: hợp đồng đã lưu được điền ngay
  await p.click('.nav button[data-v=admin]'); await p.click('.tabs [data-t=ctypes]');
  await p.click('tr[data-i] >> text=Hợp đồng mua bán');
  const row = (i) => p.locator('.ctrow').nth(i);
  await row(0).locator('[data-c=ten]').fill('Đặt cọc'); await row(0).locator('[data-c=tu_khoa]').fill('tiền đặt cọc'); await row(0).locator('[data-c=kieu]').selectOption('tien');
  await p.click('#ctPlus');
  await row(1).locator('[data-c=ten]').fill('Thanh toán'); await row(1).locator('[data-c=tu_khoa]').fill('phương thức thanh toán');
  await shot('hd-loai-hop-dong', false);
  await p.click('#ctSv');
  await p.locator('.toast', { hasText: /Đã điền thêm mục cho 1 hợp đồng/ }).waitFor();

  // tìm không dấu trong nội dung trang 2 của file
  await p.click('.nav button[data-v=contracts]');
  await p.waitForSelector('tr[data-hd]');
  await p.fill('#hq', 'hai san tuoi song');
  await p.waitForSelector('mark');
  assert.equal(await p.textContent('mark'), 'hải sản tươi sống');
  await shot('hd-tim-kiem', false);
  await p.fill('#hq', 'khong co cum nay'); await p.waitForSelector('text=Không có hợp đồng phù hợp');
  await p.fill('#hq', 'dat coc'); await p.waitForSelector('.hd-hit');
  assert.match(await p.textContent('.hd-hit'), /Đặt cọc: 50\.000\.000 đ/);
  await p.fill('#hq', '');
  await p.click('tr[data-hd]');
  await p.waitForSelector('#hRenew');
  assert.match(await p.textContent('#main'), /chuyển khoản trước ngày 05 hằng tháng/);
  await p.waitForSelector('.pv canvas');
  await shot('hd-chi-tiet', false);

  // tổng quan
  await p.click('.nav button[data-v=dash]');
  await p.waitForSelector('tr[data-hd]');
  await shot('hd-tong-quan');

  // sửa rồi lưu: hết dấu tự đọc
  await p.locator('tr[data-hd]').last().click();
  await p.click('#hEdit');
  assert.equal(await p.inputValue('#hx_dat_coc'), '50.000.000');
  await p.fill('#hNote', 'Giao hàng tại bến'); await p.click('#hSave');
  await p.waitForSelector('text=Giao hàng tại bến');
  assert.equal(await p.locator('.kv >> text=🔍').count(), 0);

  // gia hạn
  await p.click('#hRenew');
  assert.equal(await p.inputValue('#hHet'), ''); assert.match(await p.inputValue('#hDtac'), /MẪU HẠ LONG/);
  await p.setInputFiles('#dFiles', { name: 'HD.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') });
  await p.waitForSelector('.ocr.warn');
  await p.fill('#hKy', '2026-12-01'); await p.fill('#hHet', '2027-12-31');
  await p.click('#hSave');
  await p.waitForSelector('text=Các bản trước khi gia hạn (1)');
  await p.click('[data-old]');
  await p.waitForFunction(() => /Đã thay thế/.test((document.querySelector('.doc-top') || {}).textContent || ''));
  assert.equal(await p.locator('#hEdit').count(), 0);
  await p.click('.nav button[data-v=contracts]');
  await p.waitForSelector('tr[data-hd]');
  assert.equal(await p.locator('tr[data-hd]').count(), 1);
  // thanh lý
  await p.click('tr[data-hd]'); await p.click('#hEnd'); await p.click('.modal [data-r="1"]');
  await p.waitForSelector('#hEnd >> text=Mở lại');
  assert.deepEqual(errors, []);
});

test('hợp đồng: phân quyền trên giao diện, điện thoại, link trong email', async () => {
  const a = srv.env.ok(null, 'login', { username: 'admin', password: '2468' }).token;
  const mk = (username, hop_dong) => srv.env.ok(a, 'saveUser', { isNew: true, username, vai_tro: 'viewer', tau: '*', hop_dong, password: '1234', mustChange: false });
  mk('nhanvien', ''); mk('ketoan', 'xem');
  const pdf = Buffer.from('%PDF-1.4').toString('base64');
  const add = (ten, doi_tac, het, ma_loai, gia_tri) => srv.env.ok(a, 'saveContract', { ten, doi_tac, ma_loai, gia_tri, so_hop_dong: '', ngay_ky: '2026-01-01', ngay_het_han: het, khong_thoi_han: !het, uploads: [{ name: 'a.pdf', mime: 'application/pdf', data: pdf }] });
  add('Hợp đồng thuê bến', 'Cảng Mẫu', '2026-12-01', 'THUE', '1200000000'); add('Hợp đồng giặt là', 'Công ty Giặt là Mẫu', '2027-08-01', 'DICH_VU', '96000000');
  const id = add('Hợp đồng đại lý bán tour', 'Công ty Lữ hành Mẫu', '', 'DAI_LY', '').id;
  const login = async (page, u) => { await page.fill('#lu', u); await page.fill('#lp', '1234'); await page.click('#lb'); };

  const c1 = await browser.newContext(); const q = await c1.newPage();
  await q.goto(srv.webUrl); await login(q, 'nhanvien'); await q.waitForSelector('.stats');
  assert.equal(await q.locator('.nav button[data-v=contracts]').count(), 0);
  assert.ok(!/Hợp đồng/.test(await q.textContent('#main')));
  await c1.close();

  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); p = await c2.newPage();
  await p.goto(srv.webUrl + '?hd=' + id); await login(p, 'ketoan');
  await p.waitForSelector('h1 >> text=Hợp đồng đại lý bán tour');
  assert.equal(await p.locator('#hEdit').count(), 0);
  await p.click('#back'); await p.waitForSelector('tr[data-hd]');
  assert.equal(await p.locator('#hAdd').count(), 0);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'không tràn ngang');
  await shot('hd-dien-thoai', false);
  await c2.close();
});
