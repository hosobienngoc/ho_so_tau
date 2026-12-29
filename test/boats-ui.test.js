// Kiểm thử đầu-cuối giấy tờ xuồng trên giao diện web.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { start } = require('./webserver');

const SHOTS = path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const JPG = path.join(__dirname, 'fixtures', 'dangkiem.jpg');
let srv, browser;
test.before(async () => { srv = await start(8790, 8791); browser = await chromium.launch(); });
test.after(async () => { await browser.close(); srv.close(); });

test('xuồng trong trang tàu: sửa thông tin, thêm giấy, lọc, báo hạn ở Tổng quan, tắt xuồng, điện thoại', async () => {
  const env = srv.env, errors = [];
  let tok = env.ok(null, 'login', { username: 'admin', password: 'admin' }).token;
  env.ok(tok, 'changePassword', { oldPassword: 'admin', newPassword: '2468' });
  env.ok(tok, 'saveShip', { isNew: true, ma_tau: 'BN-01', ten_tau: 'Biển Ngọc 01' });
  const up = [{ name: 'a.jpg', mime: 'image/jpeg', data: fs.readFileSync(JPG).toString('base64') }];
  const day = (n) => new Date(env.ctx.Date.now() + n * 864e5).toISOString().slice(0, 10);
  env.ok(tok, 'saveDoc', { ma_tau: 'BN-01', ma_loai: 'DANG_KIEM', so_hieu: 'ĐK-01', ngay_het_han: day(200), uploads: up });
  env.ok(tok, 'saveDoc', { ma_tau: 'BN-01', ma_loai: 'XUONG_DANG_KY', so_hieu: 'ĐKX-01', uploads: up });

  const open = async (opts) => {
    const p = await (await browser.newContext(opts)).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await p.goto(srv.webUrl + '?tau=BN-01');
    await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb'); await p.waitForSelector('#boatGroups .card');
    return p;
  };
  const shot = (p, name, fullPage = true) => p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage, style: '.toasts{display:none}' });
  const names = (p, box) => p.$$eval(box + ' .group-h h3', (h) => h.map((x) => x.textContent));

  const p = await open({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  assert.equal((await names(p, '#groups')).length, 4);
  assert.deepEqual((await names(p, '#boatGroups')).sort(), ['Bảo hiểm xuồng', 'Đăng kiểm xuồng', 'Đăng ký xuồng'].sort());

  await p.click('#editBoat');
  assert.equal(await p.textContent('.modal h2, .modal h3'), 'Sửa thông tin xuồng');
  assert.equal(await p.locator('#sTen').count(), 0, 'không lẫn thông tin tàu');
  await p.fill('#sXten', 'Xuồng Biển Ngọc 01'); await p.fill('#sXdk', 'QN-X001'); await p.fill('#sXnote', 'Sức chở 12 khách');
  await shot(p, 'xuong-sua-thong-tin', false);
  await p.click('#xS');
  await p.waitForFunction(() => /QN-X001/.test((document.querySelector('#boatBar') || {}).textContent || ''));

  await p.click('#boatGroups [data-add=XUONG_BAO_HIEM]');
  assert.match(await p.textContent('.modal'), /Xuồng của tàu Biển Ngọc 01/);
  await p.setInputFiles('#dFiles', JPG);
  await p.waitForFunction(() => !document.querySelector('#uplSt')?.dataset.busy && !document.querySelector('#ocrBox .spin'));
  await p.fill('#dSo', 'BHX-01'); await p.fill('#dCap', day(-355)); await p.fill('#dHet', day(10));
  await p.click('#dSave');
  await p.waitForFunction(() => /BHX-01/.test((document.querySelector('#boatGroups') || {}).textContent || ''));
  assert.ok(!/BHX-01/.test(await p.textContent('#groups')));
  await shot(p, 'xuong-trang-tau');
  await p.click('.sstat[data-sf=soon]');
  assert.deepEqual(await names(p, '#boatGroups'), ['Bảo hiểm xuồng']);
  assert.match(await p.textContent('#groups'), /Không có giấy tờ sắp hết hạn/);

  await p.click('.nav button[data-v=dash]');
  await p.click('tr[data-loai=XUONG_BAO_HIEM] >> nth=0');
  await p.waitForSelector('.docview h1 >> text=Bảo hiểm xuồng');
  await p.click('.nav button[data-v=admin]'); await p.click('.tabs [data-t=types]');
  await p.waitForSelector('tr[data-i]');
  assert.equal(await p.locator('tr[data-i]').count(), 7);
  await shot(p, 'xuong-loai-giay');

  const m = await open(devices['iPhone 13']);
  assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'không tràn ngang');
  await shot(m, 'xuong-dien-thoai');
  await m.click('#editShip'); await m.uncheck('#sX');
  await m.click('#sS'); await m.waitForFunction(() => !document.querySelector('.modal') && document.querySelector('#groups'));
  await m.waitForFunction(() => !document.querySelector('#boatGroups'));
  await m.click('#editBoat'); await m.click('#xS'); await m.waitForSelector('#boatGroups .card'); // thêm lại xuồng, giấy cũ vẫn còn
  assert.match(await m.textContent('#boatBar'), /QN-X001/);
  assert.match(await m.textContent('#boatGroups'), /BHX-01/);

  // chuyển sang tàu chưa có xuồng, rồi đổi chỗ với tàu đang có xuồng
  tok = env.ok(null, 'login', { username: 'admin', password: '2468' }).token;
  env.ok(tok, 'saveShip', { isNew: true, ma_tau: 'BN-02', ten_tau: 'Biển Ngọc 02' });
  env.ok(tok, 'saveShip', { isNew: true, ma_tau: 'BN-03', ten_tau: 'Biển Ngọc 03', co_xuong: true, xuong_ten: 'Xuồng 03' });
  await p.click('.nav button[data-v=ships]'); await p.click('[data-ship=BN-01]');
  await p.click('#moveBoat'); await p.selectOption('#mbTo', { label: 'Biển Ngọc 02' });
  assert.match(await p.textContent('#mbInfo'), /Xuồng Biển Ngọc 01 \(2 giấy\).*Biển Ngọc 02/);
  await p.click('#mbS');
  await p.waitForFunction(() => /Biển Ngọc 02/.test((document.querySelector('.ship-head h1') || {}).textContent || ''));
  assert.match(await p.textContent('#boatBar'), /QN-X001/); assert.match(await p.textContent('#boatGroups'), /BHX-01/);
  await shot(p, 'xuong-sau-khi-chuyen');
  await p.click('#moveBoat'); await p.selectOption('#mbTo', { label: 'Biển Ngọc 03 · đang có Xuồng 03' });
  assert.equal(await p.textContent('#mbS'), 'Đổi chỗ hai xuồng');
  await shot(p, 'xuong-chuyen-tau', false);
  await p.click('#mbS');
  await p.waitForFunction(() => /Biển Ngọc 03/.test((document.querySelector('.ship-head h1') || {}).textContent || ''));
  assert.match(await p.textContent('#boatGroups'), /BHX-01/);
  assert.equal(env.ok(tok, 'getShip', { ma_tau: 'BN-02' }).ship.xuong_ten, 'Xuồng 03');
  assert.deepEqual(errors, []);
});
