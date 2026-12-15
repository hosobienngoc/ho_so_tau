// Kiểm thử giao diện đầu-cuối bằng Chrome thật (Playwright) trên máy chủ giả lập.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { start } = require('./devserver');

const SHOTS = path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const FX = path.join(__dirname, 'fixtures');

let srv, browser, page, errors = [];

test.before(async () => {
  srv = await start(8765);
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
});
test.after(async () => { await browser.close(); srv.server.close(); });

const shot = (name, p = page) => p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });
const toastText = async (p = page) => { const t = p.locator('.toast').last(); await t.waitFor(); return t.textContent(); };

test('luồng quản trị đầy đủ', async () => {
  await page.goto(srv.url);
  await page.waitForSelector('#loginF');
  const logoBox = await page.locator('.logo-big svg').boundingBox();
  assert.ok(logoBox && logoBox.width > 150 && logoBox.height > 90, 'logo hiển thị dù trang chặn mọi ảnh');
  await shot('01-dang-nhap');
  // sai mật khẩu
  await page.fill('#lu', 'admin'); await page.fill('#lp', 'sai');
  await page.click('#lb');
  await page.waitForSelector('.err');
  assert.match(await page.textContent('.err'), /Sai tên đăng nhập/);
  // đăng nhập đúng -> buộc đổi mật khẩu
  await page.fill('#lu', 'admin'); await page.fill('#lp', 'admin');
  await page.click('#lb');
  await page.waitForSelector('#pwF');
  await page.fill('#po', 'admin'); await page.fill('#pn', '12'); await page.fill('#pn2', '12');
  await page.click('#pwB');
  await page.waitForSelector('#pwErr .err');
  assert.match(await page.textContent('#pwErr'), /ít nhất 4/);
  await page.fill('#pn', '2468'); await page.fill('#pn2', '2468');
  await page.click('#pwB');
  await page.waitForSelector('.stats');
  await shot('02-tong-quan-trong');

  // thêm tàu
  await page.click('.nav button[data-v=ships]');
  await page.waitForSelector('#addShip');
  await page.click('#addShip');
  await page.waitForSelector('#sMa');
  await page.fill('#sMa', 'BN-01'); await page.fill('#sTen', 'Biển Ngọc 01'); await page.fill('#sDk', 'QN-6789'); await page.fill('#sLoai', 'Du lịch lưu trú');
  await page.check('#sPub');
  await page.click('#sS');
  await page.waitForSelector('.ship-head');
  assert.match(await page.textContent('.ship-head h1'), /Biển Ngọc 01/);
  assert.ok((await page.locator('.brand svg').boundingBox()).width >= 36, 'biểu tượng cánh buồm ở đầu trang');
  const dl = page.waitForEvent('download');
  await page.click('#qrDl');
  assert.match((await dl).suggestedFilename(), /^QR_BN-01\.png$/);
  assert.equal(await page.locator('.qr svg').count(), 1);

  // nhập Excel
  await page.click('#back');
  await page.click('#impBtn');
  await page.fill('#imT', 'Mã tàu\tTên tàu\tSố đăng ký\tLoại tàu\tNgười phụ trách\nBN-02\tBiển Ngọc 02\tQN-1002\tDu lịch\t\nBN-03\tBiển Ngọc 03\tQN-1003\tDu lịch\t\nBN-02\tlặp\t\t\t');
  await page.waitForSelector('#imP table');
  assert.equal(await page.locator('#imP tbody tr').count(), 3);
  await page.click('#imS');
  await page.waitForSelector('#imR .card');
  assert.match(await page.textContent('#imR'), /Đã thêm 2 tàu/);
  assert.match(await page.textContent('#imR'), /bị lặp/);
  await shot('03-nhap-excel');
  await page.click('#imC');
  await page.waitForSelector('.ship[data-ship="BN-03"]');
  assert.equal(await page.locator('.ship').count(), 3);
  await shot('04-danh-sach-tau');

  // tạo tài khoản biên tập chỉ được giao BN-01
  await page.click('.nav button[data-v=admin]');
  await page.waitForSelector('#uAdd');
  await page.click('#uAdd');
  await page.fill('#uN', 'thuyentruong1'); await page.fill('#uH', 'Nguyễn Văn Thuyền'); await page.fill('#uE', 'tt1@example.com');
  await page.selectOption('#uR', 'editor');
  await page.uncheck('#uAll');
  await page.check('#uList input[value="BN-01"]');
  await page.fill('#uPw', '1357');
  await page.uncheck('#uMc');
  await page.click('#uSv');
  await page.waitForSelector('tr[data-i] >> text=thuyentruong1');
  await shot('05-nguoi-dung');

  // thêm hồ sơ đăng kiểm cho BN-01 với ảnh lớn (nén trong trình duyệt) + PDF
  await page.click('.nav button[data-v=ships]');
  await page.click('.ship[data-ship="BN-01"]');
  await page.waitForSelector('[data-add=DANG_KIEM]');
  await page.click('[data-add=DANG_KIEM]');
  await page.waitForSelector('#dSo');
  await page.fill('#dSo', 'ĐK-2026/118'); await page.fill('#dCq', 'Cục Đăng kiểm Việt Nam');
  await page.fill('#dCap', '2026-01-10'); await page.dispatchEvent('#dCap', 'change');
  assert.equal(await page.inputValue('#dHet'), '2027-01-10', 'gợi ý hạn 12 tháng');
  await page.click('#dSave');
  await page.waitForSelector('#dfErr .err');
  assert.match(await page.textContent('#dfErr'), /ít nhất một ảnh/);
  await page.setInputFiles('#dFiles', [path.join(FX, 'dangkiem_lon.jpg'), path.join(FX, 'baohiem.pdf')]);
  await page.waitForFunction(() => document.querySelectorAll('#flist .fitem').length === 2);
  const sizeText = await page.textContent('#flist');
  assert.ok(!/4\.\d MB/.test(sizeText), 'ảnh 4.8 MB phải được nén: ' + sizeText);
  await page.check('#dPub');
  await shot('06-form-ho-so', page);
  await page.click('#dSave');
  assert.match(await toastText(), /Đã lưu hồ sơ/);
  await page.waitForSelector('.doc');
  // hồ sơ còn 29 ngày -> sắp hết hạn
  assert.match(await page.textContent('.doc'), /Còn 29 ngày/);

  // thêm giấy đăng ký (vô thời hạn)
  await page.click('[data-add=DANG_KY]');
  await page.waitForSelector('#dSo');
  assert.equal(await page.locator('#dHet').count(), 0);
  await page.fill('#dSo', 'ĐK-001');
  await page.setInputFiles('#dFiles', [path.join(FX, 'dangkiem.jpg')]);
  await page.waitForSelector('#flist .fitem');
  await page.check('#dPub');
  await page.click('#dSave');
  await toastText();
  await page.waitForFunction(() => document.querySelectorAll('.doc').length === 2);
  await shot('07-chi-tiet-tau');

  // xem file ảnh
  await page.locator('.doc:has(.fbtn:nth-child(2)) .fbtn').first().click();
  await page.waitForSelector('.viewer-b canvas.pic');
  const nat = await page.$eval('.viewer-b canvas.pic', (c) => c.width);
  assert.ok(nat > 0, 'ảnh hiển thị');
  const stored = Object.values(srv.env.files).filter((f) => /DANG_KIEM/.test(f.name) && /jpg$/.test(f.name));
  assert.ok(stored.length && stored.every((f) => f.bytes.length < 2 * 1024 * 1024), 'ảnh 4.8 MB được nén trước khi tải lên');
  await shot('08-xem-file');
  await page.click('[data-a=next]');
  // PDF được vẽ ngay trong trang bằng pdf.js (không dùng iframe/blob để tránh bị Chrome chặn)
  await page.waitForSelector('.viewer-b canvas.pdfpage', { timeout: 30000 });
  assert.equal(await page.locator('.viewer-b iframe').count(), 0);
  const pdfOk = await page.$eval('.viewer-b canvas.pdfpage', (c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i] < 128) dark++; return c.width > 100 && dark > 50;
  });
  assert.ok(pdfOk, 'trang PDF có nội dung');
  await shot('08b-xem-pdf');
  await page.click('[data-a=close]');

  // gia hạn
  await page.click('.doc [data-renew]');
  await page.waitForSelector('#dSo');
  await page.fill('#dSo', 'ĐK-2027/005'); await page.fill('#dCap', '2026-12-10'); await page.dispatchEvent('#dCap', 'change');
  assert.equal(await page.inputValue('#dHet'), '2027-12-10');
  await page.setInputFiles('#dFiles', [path.join(FX, 'dangkiem.jpg')]);
  await page.waitForSelector('#flist .fitem');
  await page.click('#dSave');
  assert.match(await toastText(), /gia hạn/);
  await page.waitForSelector('details.hist');
  assert.match(await page.textContent('details.hist summary'), /Bản cũ đã thay thế \(1\)/);

  // trang công khai
  const pubUrl = await page.inputValue('#pubUrl');
  // mã QR trỏ tới giao diện GitHub Pages; link Apps Script cũ (?p=) vẫn mở được trang công khai
  assert.ok(pubUrl.startsWith('https://hosobienngoc.github.io/ho_so_tau/?p='), pubUrl);
  const pub = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  pub.on('pageerror', (e) => errors.push('public pageerror: ' + e.message));
  await pub.goto(srv.url + '?p=' + new URL(pubUrl).searchParams.get('p'));
  await pub.waitForSelector('.pub-list .card');
  assert.equal(await pub.locator('.pub-list .card').count(), 2);
  assert.match(await pub.textContent('.pub-ship h1'), /Biển Ngọc 01/);
  await shot('09-cong-khai-dien-thoai', pub);
  await pub.locator('.pub-list .fbtn').first().click();
  await pub.waitForSelector('.viewer-b canvas.pic, .viewer-b canvas.pdfpage');
  await pub.close();
  // link sai
  const bad = await browser.newPage();
  await bad.goto(srv.url + '?p=khongtontaikhongtontai');
  await bad.waitForSelector('.pub-ship h1');
  assert.match(await bad.textContent('.pub-ship'), /không tồn tại/);
  await bad.close();

  // nhắc hạn: thêm email admin rồi gửi ngay
  await page.click('.nav button[data-v=admin]');
  await page.click('.tabs button[data-t=remind]');
  await page.waitForSelector('#rRun');
  await shot('10-nhac-han');
  await page.click('#rRun');
  await page.locator('.toast', { hasText: /Đã gửi \d+ email/ }).waitFor();
  await page.click('.tabs button[data-t=types]');
  await page.click('#tAdd');
  await page.fill('#tN', 'Giấy phép kinh doanh lữ hành'); await page.fill('#tM', '60');
  await page.click('#tSv');
  await page.waitForSelector('text=Giấy phép kinh doanh lữ hành');
  await shot('11-loai-giay');
  await page.click('.tabs button[data-t=config]');
  await page.waitForSelector('#cfS');
  await shot('12-cau-hinh');
  await page.click('.tabs button[data-t=log]');
  await page.waitForSelector('.tbl tbody tr');
  await shot('13-nhat-ky');

  await page.click('.nav button[data-v=dash]');
  await page.waitForSelector('.stats');
  await page.waitForSelector('#calCard .cal');
  assert.match(await page.textContent('#calCard .cal-title'), /2026/);
  await shot('14-tong-quan');
  for (let i = 0; i < 12; i++) await page.click('#calCard [data-cal="1"]');
  await page.waitForSelector('[data-day="2027-12-10"] .cal-cnt');
  await page.click('[data-day="2027-12-10"]');
  await page.waitForSelector('#calCard [data-clear]');
  assert.match(await page.textContent('#calCard .cal-list'), /Biển Ngọc 01/);
  await shot('14b-lich-het-han');
  assert.deepEqual(errors, []);
});

test('biên tập viên chỉ thấy tàu được giao, giao diện điện thoại', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push('editor pageerror: ' + e.message));
  await p.goto(srv.url);
  await p.fill('#lu', 'thuyentruong1'); await p.fill('#lp', '1357');
  await p.click('#lb');
  await p.waitForSelector('.stats');
  assert.equal(await p.locator('.nav button[data-v=admin]').count(), 0);
  await shot('15-dien-thoai-tong-quan', p);
  await p.click('.nav button[data-v=ships]');
  await p.waitForSelector('.ship');
  assert.equal(await p.locator('.ship').count(), 1);
  await p.click('.ship');
  await p.waitForSelector('.doc');
  assert.equal(await p.locator('[data-del]').count(), 0, 'biên tập không có nút xóa');
  assert.ok(await p.locator('[data-renew]').count() >= 1);
  await shot('16-dien-thoai-chi-tiet', p);
  // tải lại trang vẫn giữ đăng nhập (ghi nhớ)
  await p.reload();
  await p.waitForSelector('.stats');
  // đăng xuất
  await p.click('#meBtn');
  await p.click('#mePop [data-act=logout]');
  await p.waitForSelector('#loginF');
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('mở thẳng tàu từ link trong email (?tau=)', async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(srv.url + '?tau=BN-01');
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468');
  await p.click('#lb');
  await p.waitForSelector('.ship-head');
  assert.match(await p.textContent('.ship-head h1'), /Biển Ngọc 01/);
  await ctx.close();
});

test('thiếu file PdfLib/PdfWorker thì tự tải pdf.js dự phòng qua CDN (có kiểm tra SRI)', async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const pdfDir = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'legacy', 'build') + '/';
  const cdnHits = [];
  await p.route('**/rpc', async (route) => {
    const body = route.request().postData() || '';
    if (body.includes('getAsset')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: JSON.stringify({ ok: false, error: 'Không tìm thấy tệp', code: 'NO_ASSET' }) }) });
    return route.continue();
  });
  await p.route('https://cdn.jsdelivr.net/**', (route) => {
    const f = route.request().url().split('/').pop();
    cdnHits.push(f);
    route.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(pdfDir + f) });
  });
  await p.goto(srv.url + '?tau=BN-01');
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468');
  await p.click('#lb');
  await p.waitForSelector('[data-add=BAO_HIEM]');
  await p.click('[data-add=BAO_HIEM]');
  await p.waitForSelector('#dSo');
  await p.fill('#dSo', 'BH-77'); await p.fill('#dCap', '2026-12-01'); await p.dispatchEvent('#dCap', 'change');
  await p.setInputFiles('#dFiles', [path.join(FX, 'baohiem.pdf')]);
  await p.waitForSelector('#flist .fitem');
  await p.click('#dSave');
  await p.locator('.toast', { hasText: /Đã lưu hồ sơ/ }).waitFor();
  await p.locator('.doc', { hasText: 'BH-77' }).locator('.fbtn').first().click();
  await p.waitForSelector('.viewer-b canvas.pdfpage', { timeout: 30000 });
  assert.deepEqual(cdnHits.sort(), ['pdf.min.js', 'pdf.worker.min.js']);
  await ctx.close();
});

test('Cấu hình hiện link GitHub Pages và hướng dẫn thêm vào màn hình chính', async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(srv.url);
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468');
  await p.click('#lb');
  await p.waitForSelector('.stats');
  await p.click('.nav button[data-v=admin]');
  await p.click('.tabs button[data-t=config]');
  await p.waitForSelector('#ikCard');
  assert.match(await p.textContent('#ikCard'), /hosobienngoc\.github\.io\/ho_so_tau/);
  assert.match(await p.textContent('#ikCard'), /Thêm vào MH chính/);
  await shot('17-cau-hinh', p);
  await ctx.close();
});

test('Zalo Bot: nhập token, liên kết Zalo cho nhân viên, gửi thử', async () => {
  const sends = [];
  srv.env.state.fetchResponder = (url, o) => {
    const m = url.split('/').pop();
    if (m === 'getUpdates') return { code: 200, body: JSON.stringify({ ok: true, result: [{ message: { message_id: 'w1', text: 'chào', from: { display_name: 'Thuyền Trưởng 1' }, chat: { id: 'Z-TT1', chat_type: 'PRIVATE' } } }] }) };
    if (m === 'getMe') return { code: 200, body: JSON.stringify({ ok: true, result: { display_name: 'Bot Biển Ngọc' } }) };
    sends.push(JSON.parse(o.payload)); return { code: 200, body: '{"ok":true,"result":{}}' };
  };
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(srv.url);
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468');
  await p.click('#lb');
  await p.waitForSelector('.stats');
  await p.click('.nav button[data-v=admin]');
  const ver = require('../package.json').version;
  await p.click('#meBtn');
  assert.equal(await p.textContent('#verInfo'), 'Phiên bản: giao diện ' + ver + ' · máy chủ ' + ver);
  await p.click('.tabs button[data-t=config]');
  await p.waitForSelector('[data-s=ZALO_BOT_TOKEN]');
  assert.match(await p.textContent('#adm'), new RegExp('Phiên bản máy chủ \\(Apps Script\\)' + ver.replace(/\./g, '\\.') + ' Khớp'));
  await p.check('[data-k=zalo_bot_bat]');
  await p.fill('[data-s=ZALO_BOT_TOKEN]', '123:abc');
  await p.click('#cfS');
  await p.waitForSelector('label:has-text("ZALO_BOT_TOKEN") .chip.ok');
  await shot('19-cau-hinh-zalo-bot', p);
  await p.click('.tabs button[data-t=users]');
  await p.click('tr[data-i] >> text=thuyentruong1');
  await p.waitForSelector('#uZL');
  await p.click('#uZL');
  await p.waitForSelector('#uZ option[data-z]', { state: 'attached' });
  assert.match(await p.textContent('#uZ'), /Thuyền Trưởng 1/);
  await shot('20-lien-ket-zalo', p);
  await p.click('#uSv');
  await p.waitForSelector('tr[data-i]:has-text("thuyentruong1") .chip:has-text("Zalo")');
  assert.ok(sends.some((s) => s.chat_id === 'Z-TT1' && /Đã liên kết/.test(s.text)));
  await p.click('.tabs button[data-t=remind]');
  await p.click('#rZalo');
  await p.locator('.toast', { hasText: 'Bot Biển Ngọc' }).waitFor();
  assert.match(await p.locator('.toast', { hasText: 'Bot Biển Ngọc' }).last().textContent(), /Bot "Bot Biển Ngọc" hoạt động/);
  assert.deepEqual(errs, []);
  await ctx.close();
});
