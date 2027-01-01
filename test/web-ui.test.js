// Kiểm thử đầu-cuối chế độ GitHub Pages: trang web tĩnh gọi API Apps Script (doPost) ở một địa chỉ khác.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { start } = require('./webserver');

const SHOTS = path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const FX = path.join(__dirname, 'fixtures');
let srv, browser, errors = [], external = [];

test.before(async () => {
  srv = await start(8770, 8771);
  browser = await chromium.launch();
});
test.after(async () => { await browser.close(); srv.close(); });

async function newPage(opts) {
  const ctx = await browser.newContext(opts);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  p.on('request', (r) => { if (!r.url().startsWith('http://localhost') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url()); });
  return { ctx, p };
}
const shot = (name, p) => p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });

test('GitHub Pages: đăng nhập, thêm tàu, hồ sơ, xem PDF, trang công khai', async () => {
  const { ctx, p } = await newPage({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  await p.goto(srv.webUrl);
  assert.equal(await p.title(), 'Hồ sơ tàu Biển Ngọc');
  // biểu tượng màn hình chính
  for (const sel of ['link[rel=apple-touch-icon]', 'link[rel=manifest]', 'link[rel=icon]']) {
    const href = await p.$eval(sel, (l) => l.href);
    const r = await p.request.get(href);
    assert.equal(r.status(), 200, sel);
  }
  await p.waitForSelector('#loginF');
  await shot('w01-dang-nhap', p);
  await p.fill('#lu', 'admin'); await p.fill('#lp', 'sai'); await p.click('#lb');
  await p.waitForSelector('.err');
  assert.match(await p.textContent('.err'), /Sai tên đăng nhập/);
  await p.fill('#lu', 'admin'); await p.fill('#lp', 'admin'); await p.click('#lb');
  await p.waitForSelector('#pwF');
  await p.fill('#po', 'admin'); await p.fill('#pn', '2468'); await p.fill('#pn2', '2468');
  await p.click('#pwB');
  await p.waitForSelector('.stats');

  // thêm tàu, bật công khai
  await p.click('.nav button[data-v=ships]');
  await p.click('#addShip');
  await p.fill('#sMa', 'BN-01'); await p.fill('#sTen', 'Biển Ngọc 01'); await p.fill('#sDk', 'QN-6789');
  await p.check('#sPub');
  await p.click('#sS');
  await p.waitForSelector('.ship-head');

  // hồ sơ có ảnh + PDF, công khai
  await p.click('[data-add=DANG_KIEM]');
  await p.fill('#dSo', 'ĐK-118'); await p.fill('#dCap', '2026-01-10'); await p.dispatchEvent('#dCap', 'change');
  await p.setInputFiles('#dFiles', [path.join(FX, 'dangkiem.jpg'), path.join(FX, 'baohiem.pdf')]);
  await p.waitForFunction(() => document.querySelectorAll('#flist .fitem').length === 2);
  await p.check('#dPub');
  await p.click('#dSave');
  await p.locator('.toast', { hasText: /Đã lưu hồ sơ/ }).waitFor();
  await p.waitForSelector('.doc');
  await shot('w02-chi-tiet-tau', p);
  const stored = Object.values(srv.env.files).filter((f) => /DANG_KIEM/.test(f.name));
  assert.equal(stored.length, 2, 'ảnh và PDF đã lưu vào Drive (giả lập)');

  // xem ảnh rồi PDF (pdf.js tải từ chính trang web, không qua CDN)
  await p.locator('.doc .fbtn').first().click();
  await p.waitForSelector('.viewer-b canvas.pic, .viewer-b img');
  await p.click('[data-a=next]');
  await p.waitForSelector('.viewer-b canvas.pdfpage', { timeout: 30000 });
  await shot('w03-xem-pdf', p);
  await p.click('[data-a=close]');

  // link công khai và QR trỏ về GitHub Pages
  const pubUrl = await p.inputValue('#pubUrl');
  assert.ok(pubUrl.startsWith(srv.webUrl + '?p='), pubUrl);
  const dl = p.waitForEvent('download');
  await p.click('#qrDl');
  assert.match((await dl).suggestedFilename(), /^QR_BN-01\.png$/);

  // Quản trị > Cấu hình
  await p.click('.nav button[data-v=admin]');
  await p.click('.tabs button[data-t=config]');
  await p.waitForSelector('#ikCard');
  assert.match(await p.textContent('.kv'), /TEST\/exec/);
  await ctx.close();

  // trang công khai trên điện thoại, không cần đăng nhập
  const m = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await m.p.goto(pubUrl);
  await m.p.waitForSelector('.pub-list .card');
  assert.match(await m.p.textContent('.pub-ship h1'), /Biển Ngọc 01/);
  await m.p.locator('.pub-list .fbtn').nth(1).click();
  await m.p.waitForSelector('.viewer-b canvas.pdfpage', { timeout: 30000 });
  await shot('w04-cong-khai-dien-thoai', m.p);
  await m.p.goto(srv.webUrl + '?p=khongtontaikhongtontai');
  await m.p.waitForSelector('.pub-ship h1');
  assert.match(await m.p.textContent('.pub-ship'), /không tồn tại/);
  await m.ctx.close();

  assert.deepEqual(errors, []);
  assert.deepEqual(external, [], 'không gọi dịch vụ ngoài (CDN…)');
  assert.ok(!srv.methods.some((x) => x.startsWith('OPTIONS')), 'không có CORS preflight: ' + srv.methods.join(','));
});

test('GitHub Pages: điện thoại, ghi nhớ đăng nhập, mở thẳng tàu từ email (?tau=)', async () => {
  const { ctx, p } = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await p.goto(srv.webUrl + '?tau=BN-01');
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.waitForSelector('.ship-head');
  assert.match(await p.textContent('.ship-head h1'), /Biển Ngọc 01/);
  await shot('w05-dien-thoai-chi-tiet', p);
  await p.goto(srv.webUrl);
  await p.waitForSelector('.stats');
  await shot('w06-dien-thoai-tong-quan', p);
  await p.click('#meBtn'); await p.click('#mePop [data-act=logout]');
  await p.waitForSelector('#loginF');
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('GitHub Pages: báo rõ khi mất kết nối máy chủ và khi chưa điền apiUrl', async () => {
  const { ctx, p } = await newPage();
  await p.route('**/macros/s/TEST/exec', (r) => r.abort('internetdisconnected'));
  await p.goto(srv.webUrl);
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.waitForSelector('.err');
  assert.match(await p.textContent('.err'), /Không kết nối được máy chủ/);
  await p.unroute('**/macros/s/TEST/exec');
  // Apps Script chưa cập nhật (chưa có doPost): Google trả trang HTML
  await p.route('**/macros/s/TEST/exec', (r) => r.fulfill({ status: 200, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<html><body>Script function not found: doPost</body></html>' }));
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.waitForFunction(() => /doPost/.test((document.querySelector('.err') || {}).textContent || ''));
  assert.match(await p.textContent('.err'), /thiếu doPost/);
  await ctx.close();
  errors = errors.filter((e) => !/Failed to load resource/.test(e));
  const s2 = await start(8772, 8773, { noApi: true });
  try {
    const q = await newPage();
    await q.p.goto(s2.webUrl);
    await q.p.waitForSelector('h1');
    assert.match(await q.p.textContent('h1'), /Chưa nối với máy chủ/);
    await q.ctx.close();
  } finally { s2.close(); }
  assert.deepEqual(errors, []);
});

test('GitHub Pages: thao tác chỉ đọc tự thử lại khi Google tạm lỗi mạng', async () => {
  const { ctx, p } = await newPage();
  await p.goto(srv.webUrl);
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.waitForSelector('.stats');
  let fails = 0;
  await p.route('**/macros/s/TEST/exec', (r) => {
    if ((r.request().postData() || '').includes('"listShips"') && fails < 2) { fails++; return r.abort('failed'); }
    return r.continue();
  });
  await p.click('.nav button[data-v=ships]');
  await p.waitForSelector('.ship[data-ship="BN-01"]', { timeout: 15000 });
  assert.equal(fails, 2);
  await ctx.close();
  errors = errors.filter((e) => !/Failed to load resource/.test(e));
  assert.deepEqual(errors, []);
});

test('GitHub Pages trên điện thoại: chụp ảnh bằng máy ảnh, chọn nhiều file, đổi thứ tự, biểu mẫu toàn màn hình', async () => {
  const { ctx, p } = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await p.goto(srv.webUrl + '?tau=BN-01');
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.waitForSelector('.ship-head');
  // khung trang công khai được thu gọn trên điện thoại
  assert.equal(await p.$eval('#pubWrap', (d) => d.open), false);
  await p.click('[data-add=BAO_HIEM]');
  await p.waitForSelector('#dCam');
  assert.ok(await p.isVisible('#dCam'), 'nút Chụp ảnh hiện trên điện thoại');
  assert.equal(await p.getAttribute('#dCamIn', 'capture'), 'environment');
  assert.equal(await p.getAttribute('#dFiles', 'multiple'), '');
  // ô nhập >= 16px để iPhone không phóng to
  assert.ok(parseFloat(await p.$eval('#dSo', (i) => getComputedStyle(i).fontSize)) >= 16);
  // biểu mẫu chiếm trọn chiều ngang, không tràn ngang
  const over = await p.$eval('.modal-bg', (b) => b.scrollWidth - b.clientWidth);
  assert.ok(over <= 1, 'không tràn ngang: ' + over);
  await p.setInputFiles('#dCamIn', [path.join(FX, 'dangkiem.jpg')]);
  await p.waitForFunction(() => document.querySelectorAll('#flist .fitem').length === 1);
  assert.match(await p.textContent('#dCamT'), /Chụp thêm trang/);
  await p.setInputFiles('#dFiles', [path.join(FX, 'baohiem.pdf')]);
  await p.waitForFunction(() => document.querySelectorAll('#flist .fitem').length === 2);
  assert.match(await p.textContent('#flist .fitem:nth-child(1)'), /Trang 1\s*dangkiem/);
  await p.click('[data-up="1"]');
  assert.match(await p.textContent('#flist .fitem:nth-child(1)'), /Trang 1\s*baohiem/);
  assert.match(await p.textContent('#uplSt'), /2 file mới/);
  await shot('w07-dien-thoai-tai-file', p);
  // nút Lưu luôn nhìn thấy ở cuối màn hình
  const box = await p.locator('#dSave').boundingBox();
  assert.ok(box && box.y + box.height <= 844 && box.height >= 44, 'nút Lưu to, nằm trong màn hình');
  await p.fill('#dHet', '2027-06-30');
  await p.click('#dSave');
  await p.locator('.toast', { hasText: /Đã lưu hồ sơ/ }).waitFor();
  const saved = Object.values(srv.env.files).filter((f) => /BAO_HIEM/.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(saved.map((f) => f.name.split('.').pop()), ['pdf', 'jpg'], 'thứ tự trang được giữ khi lưu');
  // bảng trên điện thoại thành thẻ dọc có nhãn
  await p.click('.nav button[data-v=dash]');
  await p.waitForSelector('table.tbl.stack td[data-label="Tàu"]');
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('GitHub Pages: "+ Bản mới" giữ bản cũ hiện bên dưới, trang công khai chỉ hiện bản mới nhất', async () => {
  const { ctx, p } = await newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto(srv.webUrl + '?tau=BN-01');
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.waitForSelector('.ship-head');
  const grp = p.locator('.card', { has: p.locator('.group-h h3', { hasText: /^Đăng kiểm$/ }) });
  await grp.locator('.group-h [data-renew]').click();
  await p.waitForSelector('#dSo');
  assert.match(await p.textContent('.modal-h h2'), /Gia hạn Đăng kiểm/);
  await p.fill('#dSo', 'ĐK-2027'); await p.fill('#dCap', '2026-12-10'); await p.dispatchEvent('#dCap', 'change');
  assert.ok(await p.isChecked('#dPub'), 'giữ lựa chọn công khai của bản cũ');
  await p.setInputFiles('#dFiles', [path.join(FX, 'dangkiem.jpg')]);
  await p.waitForSelector('#flist .fitem');
  await p.click('#dSave');
  await p.locator('.toast', { hasText: /Đã lưu bản gia hạn/ }).waitFor();
  await p.waitForSelector('details.hist[open]');
  assert.match(await grp.locator('.doc').first().textContent(), /ĐK-2027/);
  assert.match(await grp.locator('details.hist').textContent(), /ĐK-118/);
  // bản cũ vẫn xem được file
  await grp.locator('details.hist .fbtn').first().click();
  await p.waitForSelector('.viewer-b canvas');
  await p.click('[data-a=close]');
  await shot('w08-lich-su-phien-ban', p);
  const pubUrl = await p.inputValue('#pubUrl');
  await p.goto(pubUrl);
  await p.waitForSelector('.pub-list .card');
  const txt = await p.textContent('.pub-list');
  assert.match(txt, /ĐK-2027/);
  assert.ok(!/ĐK-118/.test(txt), 'trang công khai không hiện bản cũ');
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('GitHub Pages: tự đọc ngày hết hạn từ ảnh (Google nhận dạng) và từ PDF có chữ, không đè chữ người dùng gõ', async () => {
  const st = srv.env.state;
  st.fetchResponder = (url, o) => {
    if (/upload\/drive\/v3\/files/.test(url)) return { code: 200, body: '{"id":"OCRX"}' };
    if (/files\/OCRX\/export/.test(url)) return { code: 200, body: 'GIẤY CHỨNG NHẬN ĐĂNG KIỂM\nSố: 88/2026/ĐK\nCó hiệu lực đến ngày 01 tháng 09 năm 2029\nNgày 01 tháng 09 năm 2026' };
    return { code: 204, body: '' };
  };
  const { ctx, p } = await newPage({ ...require('playwright').devices['iPhone 13'] });
  await p.goto(srv.webUrl + '?tau=BN-01');
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.waitForSelector('.ship-head');
  const grp = p.locator('.card', { has: p.locator('.group-h h3', { hasText: /^Đăng kiểm$/ }) });
  // 1) ảnh chụp: gửi cho Google nhận dạng chữ
  await grp.locator('.group-h [data-renew]').click();
  await p.waitForSelector('#dSo');
  await p.setInputFiles('#dCamIn', [path.join(FX, 'dangkiem.jpg')]);
  await p.waitForSelector('#ocrBox.ok');
  assert.equal(await p.inputValue('#dHet'), '2029-09-01');
  assert.equal(await p.inputValue('#dCap'), '2026-09-01');
  assert.equal(await p.inputValue('#dSo'), '88/2026/ĐK');
  assert.match(await p.textContent('#ocrBox'), /Hãy kiểm tra lại/);
  assert.ok(st.fetches.some((f) => /files\/OCRX$/.test(f.url) && f.o.method === 'delete'), 'xóa file tạm trên Drive');
  await shot('w09-tu-doc-ngay', p);
  await p.click('#dCancel');
  // 2) PDF có sẵn chữ: đọc ngay trên máy, không gửi Google; số hiệu đã gõ tay được giữ nguyên
  const before = st.fetches.length;
  await grp.locator('.group-h [data-renew]').click();
  await p.waitForSelector('#dSo');
  await p.fill('#dSo', 'GO-TAY-1');
  await p.setInputFiles('#dFiles', [path.join(FX, 'chungnhan_chu.pdf')]);
  await p.waitForSelector('#ocrBox.ok');
  assert.equal(await p.inputValue('#dHet'), '2028-03-15');
  assert.equal(await p.inputValue('#dCap'), '2026-03-15');
  assert.equal(await p.inputValue('#dSo'), 'GO-TAY-1');
  assert.equal(st.fetches.length, before, 'PDF có chữ không cần nhận dạng qua Google');
  // 3) đọc không ra: báo nhẹ nhàng để nhập tay, nút thử lại
  st.fetchResponder = () => ({ code: 403, body: 'Drive API has not been used in project 1 before or it is disabled' });
  await p.click('#dCancel');
  await grp.locator('.group-h [data-renew]').click();
  await p.waitForSelector('#dSo');
  await p.setInputFiles('#dFiles', [path.join(FX, 'dangkiem.jpg')]);
  await p.waitForSelector('#ocrBox.warn');
  assert.match(await p.textContent('#ocrBox'), /Drive API/);
  assert.equal(await p.inputValue('#dHet'), '');
  await p.click('#dCancel');
  st.fetchResponder = null;
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('GitHub Pages: bấm giấy cần gia hạn ở Tổng quan mở thẳng chi tiết giấy tờ, xem file và cập nhật bản mới', async () => {
  const env = srv.env;
  const tok = env.ok(null, 'login', { username: 'admin', password: '2468' }).token;
  const jpg = fs.readFileSync(path.join(FX, 'dangkiem.jpg')).toString('base64');
  env.ok(tok, 'saveShip', { isNew: true, ma_tau: 'BN-77', ten_tau: 'Biển Ngọc 77', cong_khai: true });
  env.ok(tok, 'saveDoc', { ma_tau: 'BN-77', ma_loai: 'BAO_HIEM', so_hieu: 'BH-SAP-HET', ngay_cap: '2025-12-20', ngay_het_han: '2026-12-20', cong_khai: true, uploads: [{ name: 'bh.jpg', mime: 'image/jpeg', data: jpg }] });
  const { ctx, p } = await newPage({ ...require('playwright').devices['iPhone 13'] });
  await p.goto(srv.webUrl);
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.waitForSelector('.stats');
  await p.locator('tr[data-loai="BAO_HIEM"]', { hasText: 'BH-SAP-HET' }).first().click();
  await p.waitForSelector('.docview');
  assert.match(await p.textContent('.docview h1'), /Bảo hiểm/);
  assert.match(await p.textContent('#back'), /Tổng quan/);
  await p.waitForSelector('#docPrev .pv-b canvas');
  await shot('w10-chi-tiet-giay-to', p);
  // bấm trang để phóng to
  await p.click('#docPrev .pv');
  await p.waitForSelector('.viewer-b canvas');
  await p.click('[data-a=close]');
  // cập nhật bản mới ngay tại đây
  await p.click('#docNew');
  await p.waitForSelector('#dSo');
  assert.match(await p.textContent('.modal-h h2'), /Gia hạn Bảo hiểm/);
  await p.fill('#dSo', 'BH-MOI'); await p.fill('#dCap', '2026-12-10'); await p.fill('#dHet', '2027-12-20');
  await p.setInputFiles('#dFiles', [path.join(FX, 'baohiem.pdf')]);
  await p.waitForSelector('#flist .fitem');
  await p.click('#dSave');
  await p.locator('.toast', { hasText: /Đã lưu/ }).waitFor();
  await p.waitForFunction(() => /BH-MOI/.test((document.querySelector('.docview') || {}).textContent || ''));
  assert.match(await p.textContent('details.hist'), /BH-SAP-HET/);
  await p.waitForSelector('#docPrev .pv-b canvas.pdfpage');
  await p.click('#back');
  await p.waitForSelector('.stats');
  assert.equal(await p.locator('tr', { hasText: 'BH-SAP-HET' }).count(), 0, 'đã gia hạn thì không còn trong danh sách cần gia hạn');
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('GitHub Pages: đổi số ngày báo trước thành 60 trong Cấu hình thì mục Cần gia hạn và chú thích lịch đổi theo', async () => {
  const env = srv.env;
  const tok = env.ok(null, 'login', { username: 'admin', password: '2468' }).token;
  const today = env.ok(tok, 'dashboard').today;
  const file = { name: 'a.jpg', mime: 'image/jpeg', data: fs.readFileSync(path.join(FX, 'dangkiem.jpg')).toString('base64') };
  const inDays = (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  env.ok(tok, 'saveShip', { isNew: true, ma_tau: 'BN-60', ten_tau: 'Biển Ngọc 60' });
  env.ok(tok, 'saveDoc', { ma_tau: 'BN-60', ma_loai: 'BAO_HIEM', so_hieu: 'CON-60', ngay_cap: today, ngay_het_han: inDays(60), uploads: [file] });
  env.ok(tok, 'saveDoc', { ma_tau: 'BN-60', ma_loai: 'DANG_KIEM', so_hieu: 'CON-61', ngay_cap: today, ngay_het_han: inDays(61), uploads: [file] });
  const { ctx, p } = await newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto(srv.webUrl);
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.waitForSelector('.cal-legend');
  const due = p.locator('.card', { has: p.locator('h2', { hasText: /^Cần gia hạn$/ }) });
  assert.match(await p.textContent('.cal-legend'), /Hết hạn trong 30 ngày/);
  assert.equal(await due.locator('tr', { hasText: 'CON-60' }).count(), 0);
  await p.click('.nav button[data-v=admin]');
  await p.click('.tabs button[data-t=config]');
  await p.fill('[data-k=nguong_sap_het_han]', '60');
  await shot('w14-cau-hinh-60-ngay', p);
  await p.click('#cfS');
  await p.locator('.toast', { hasText: 'Đã lưu cấu hình' }).waitFor();
  await p.click('.nav button[data-v=dash]');
  await p.waitForSelector('.cal-legend');
  assert.match(await p.textContent('.cal-legend'), /Hết hạn trong 60 ngày/);
  assert.equal(await due.locator('tr', { hasText: 'CON-60' }).count(), 1, 'còn đúng 60 ngày thì hiện');
  assert.equal(await due.locator('tr', { hasText: 'CON-61' }).count(), 0, 'còn 61 ngày thì chưa hiện');
  await shot('w15-can-gia-han-60-ngay', p);
  env.ok(tok, 'saveConfig', { values: { nguong_sap_het_han: '30' } });
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('GitHub Pages: điện thoại còn giữ trang cũ thì tự tải bản mới một lần (không lặp)', async () => {
  const { ctx, p } = await newPage({ viewport: { width: 400, height: 800 } });
  const cur = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dist', 'web', 'version.json'), 'utf8')).build;
  await p.goto(srv.webUrl + '?tau=BN-01');
  await p.waitForSelector('#loginF');
  assert.equal(new URL(p.url()).searchParams.get('v'), null, 'cùng phiên bản thì không tải lại');
  let hits = 0;
  await p.route('**/version.json*', (r) => { hits++; r.fulfill({ contentType: 'application/json', body: JSON.stringify({ build: 'moi123' }) }); });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.waitForURL(/v=moi123/);
  const u = new URL(p.url());
  assert.equal(u.searchParams.get('tau'), 'BN-01', 'giữ tham số cũ');
  await p.waitForSelector('#loginF');
  await p.waitForTimeout(500);
  assert.ok(hits >= 2);
  assert.match(p.url(), /v=moi123/);
  assert.notEqual(cur, 'moi123');
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('GitHub Pages: trang tàu có thống kê dưới tên tàu, giấy sắp hết hạn lên đầu, nút đổi cách sắp xếp, lọc theo ô thống kê', async () => {
  const env = srv.env;
  const tok = env.ok(null, 'login', { username: 'admin', password: '2468' }).token;
  const jpg = fs.readFileSync(path.join(FX, 'dangkiem.jpg')).toString('base64');
  const up = [{ name: 'a.jpg', mime: 'image/jpeg', data: jpg }];
  env.ok(tok, 'saveShip', { isNew: true, ma_tau: 'BN-88', ten_tau: 'Biển Ngọc 88' });
  env.ok(tok, 'saveDoc', { ma_tau: 'BN-88', ma_loai: 'DANG_KY', so_hieu: 'DK-88', ngay_cap: '2020-01-01', uploads: up });
  env.ok(tok, 'saveDoc', { ma_tau: 'BN-88', ma_loai: 'DANG_KIEM', so_hieu: 'ĐK-88', ngay_cap: '2026-01-01', ngay_het_han: '2028-01-01', uploads: up });
  env.ok(tok, 'saveDoc', { ma_tau: 'BN-88', ma_loai: 'BAO_HIEM', so_hieu: 'BH-88', ngay_cap: '2025-12-25', ngay_het_han: '2026-12-25', uploads: up });
  const order = (p) => p.$$eval('#groups .group-h h3', (hs) => hs.map((h) => h.textContent));
  for (const [name, opts] of [['may-tinh', { viewport: { width: 1280, height: 900 } }], ['dien-thoai', { ...require('playwright').devices['iPhone 13'] }]]) {
    const { ctx, p } = await newPage(opts);
    await p.goto(srv.webUrl + '?tau=BN-88');
    await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
    await p.waitForSelector('.sstats');
    const st = await p.$$eval('.sstat', (b) => b.map((x) => x.dataset.sf + '=' + x.querySelector('b').textContent));
    assert.deepEqual(st, ['all=3', 'expired=0', 'soon=1', 'missing=4']);
    // mặc định: sắp hết hạn lên đầu, vô thời hạn xuống cuối
    assert.deepEqual(await order(p), ['Bảo hiểm', 'Đăng kiểm', 'Vệ sinh an toàn thực phẩm', 'Đăng ký']);
    await shot('w11-thong-ke-sap-xep-' + name, p);
    await p.click('[data-sort=macdinh]');
    assert.deepEqual(await order(p), ['Đăng ký', 'Đăng kiểm', 'Vệ sinh an toàn thực phẩm', 'Bảo hiểm']);
    await p.reload(); await p.waitForSelector('.sstats');
    assert.deepEqual(await order(p), ['Đăng ký', 'Đăng kiểm', 'Vệ sinh an toàn thực phẩm', 'Bảo hiểm'], 'nhớ lựa chọn sắp xếp');
    await p.click('[data-sort=han]');
    // bấm ô "Sắp hết hạn" để lọc, bấm lại để bỏ lọc
    await p.click('.sstat[data-sf=soon]');
    assert.deepEqual(await order(p), ['Bảo hiểm']);
    await p.click('.sstat[data-sf=soon]');
    assert.equal((await order(p)).length, 4);
    // nút trong nhóm vẫn hoạt động sau khi sắp xếp lại
    await p.click('#groups .group-h [data-renew]');
    await p.waitForSelector('#dSo');
    await p.click('#dCancel');
    await ctx.close();
  }
  assert.deepEqual(errors, []);
});
