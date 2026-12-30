// Kiểm thử đầu-cuối: nhập giấy đăng kiểm có bốn hạn, ảnh chụp xoay ngang.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { start } = require('./webserver');

const SHOTS = path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
let srv, browser;
test.before(async () => { srv = await start(8800, 8801); browser = await chromium.launch(); });
test.after(async () => { await browser.close(); srv.close(); });

test('giấy đăng kiểm: ảnh xoay ngang được xoay để đọc, điền bốn hạn, hiện từng hạn', async () => {
  const env = srv.env, errors = [];
  const tok = env.ok(null, 'login', { username: 'admin', password: 'admin' }).token;
  env.ok(tok, 'changePassword', { oldPassword: 'admin', newPassword: '2468' });
  env.ok(tok, 'saveShip', { isNew: true, ma_tau: 'BN-01', ten_tau: 'Biển Ngọc 01' });
  // Google chỉ đọc được từ lần gửi thứ hai (ảnh đã xoay)
  let uploads = 0;
  env.state.fetchResponder = (url) => {
    if (/upload\/drive/.test(url)) { uploads++; return { code: 200, body: '{"id":"O1"}' }; }
    if (/export/.test(url)) return { code: 200, body: uploads < 2 ? 'ưẽ ~ ||' : 'Thời hạn kiểm tra\nĐịnh kỳ: 11/09/2031 ; Trên đà: 11/09/2029\nHàng năm: 02/01/2027 ; Trung gian: 11/09/2029\nSố: 00999/26X99\nCấp tại Quảng Ninh, ngày 17 tháng 9 năm 2026' };
    return { code: 204, body: '' };
  };
  const p = await (await browser.newContext(devices['iPhone 13'])).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = (n, fullPage = true) => p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage, style: '.toasts{display:none}' });
  await p.goto(srv.webUrl + '?tau=BN-01');
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.click('#boatGroups [data-add=XUONG_DANG_KIEM]');
  await p.setInputFiles('#dFiles', path.join(__dirname, 'fixtures', 'dangkiem.jpg'));
  await p.waitForSelector('#ocrBox.ok');
  assert.equal(uploads, 2);
  const vals = () => p.$$eval('[data-han]', (x) => x.map((i) => i.dataset.han + '=' + i.value));
  assert.deepEqual(await vals(), ['Định kỳ=2031-09-11', 'Hàng năm=2027-01-02', 'Trên đà=2029-09-11', 'Trung gian=2029-09-11']);
  assert.deepEqual([await p.inputValue('#dHet'), await p.isDisabled('#dHet'), await p.inputValue('#dCap'), await p.inputValue('#dSo')], ['2027-01-02', true, '2026-09-17', '00999/26X99']);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.locator('.hanbox').scrollIntoViewIfNeeded(); await shot('han-form', false);
  await p.click('#dSave');
  await p.waitForSelector('#boatGroups .hans');
  assert.match(await p.textContent('#boatGroups .hans .soon'), /Hàng năm02\/01\/2027Còn 21 ngày/);
  await p.locator('#boatGroups .hans').scrollIntoViewIfNeeded(); await shot('han-trang-tau', false);
  // sửa: giữ các hạn đã lưu
  await p.click('#boatGroups .hans >> xpath=ancestor::div[contains(@class,"doc")][1]//button[@data-edit]');
  await p.waitForSelector('#dSave');
  assert.equal((await vals())[2], 'Trên đà=2029-09-11');
  await p.click('#dCancel');
  await p.click('.nav button[data-v=dash]');
  await p.waitForSelector('tr[data-loai=XUONG_DANG_KIEM]');
  assert.match(await p.textContent('#main'), /Hàng năm: 02\/01\/2027/);
  await p.click('.nav button[data-v=admin]'); await p.click('.tabs [data-t=types]');
  await p.click('tr[data-i] >> text=Đăng kiểm xuồng');
  assert.equal(await p.inputValue('#tCh'), 'Định kỳ, Hàng năm, Trên đà, Trung gian');
  assert.deepEqual(errors, []);
});

test('ô ngày không đè nhau, không tràn khung, kể cả khi máy bỏ qua box-sizing như iPhone', async () => {
  const p = await (await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 430, height: 800 } })).newPage();
  await p.goto(srv.webUrl + '?tau=BN-01');
  await p.fill('#lu', 'admin'); await p.fill('#lp', '2468'); await p.click('#lb');
  await p.click('#groups [data-add=DANG_KIEM]'); await p.waitForSelector('#dH3');
  await p.addStyleTag({ content: 'input[type=date]{box-sizing:content-box!important}' });
  await p.fill('#dCap', '2026-11-26');
  for (const [i, v] of ['2028-07-21', '2027-06-21', '2027-06-21'].entries()) await p.fill('#dH' + i, v);
  for (const width of [320, 375, 390, 430, 700, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    const bad = await p.evaluate(() => {
      const box = (e) => e.getBoundingClientRect(), form = box(document.querySelector('#dfF')), han = box(document.querySelector('.hanbox')), out = [];
      const ins = [...document.querySelectorAll('#dfF input[type=date]')];
      ins.forEach((a, i) => {
        const r = box(a), lim = a.dataset.han ? han : form;
        if (r.right > lim.right + 0.5 || r.left < lim.left - 0.5 || r.width < 150) out.push(a.id + ' ' + r.left + '-' + r.right);
        ins.slice(i + 1).forEach((b) => { const q = box(b); if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) out.push(a.id + ' đè ' + b.id); });
      });
      return out;
    });
    assert.deepEqual(bad, [], 'bề rộng ' + width);
    if (width === 430 || width === 1280) { await p.locator('.hanbox').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'han-can-doi-' + width + '.png') }); }
  }
});
