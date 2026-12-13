// Kiểm tra gói GitHub Pages (không cần trình duyệt).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const web = path.join(__dirname, '..', 'dist', 'web');
const html = fs.readFileSync(path.join(web, 'index.html'), 'utf8');

test('gói web có đủ tệp, biểu tượng và manifest hợp lệ', () => {
  for (const f of ['index.html', 'config.js', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'pdf/pdf.min.js', 'pdf/pdf.worker.min.js', '.nojekyll']) {
    assert.ok(fs.existsSync(path.join(web, f)), f);
  }
  const m = JSON.parse(fs.readFileSync(path.join(web, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.deepEqual(m.icons.map((i) => i.sizes), ['192x192', '512x512']);
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png">/);
  assert.match(html, /<link rel="manifest" href="manifest.webmanifest">/);
  assert.match(html, /<script src="config.js"><\/script>/);
  assert.ok(!/<\?|\?>/.test(html), 'không còn thẻ mẫu Apps Script');
  assert.ok(!/<base target/.test(html));
});

test('config.js trong kho là JS hợp lệ', () => {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(web, 'config.js'), 'utf8'), ctx);
  assert.equal(typeof ctx.window.HST_CONFIG, 'object');
  assert.equal(typeof ctx.window.HST_CONFIG.apiUrl, 'string');
});

test('BOOT trên web: tự tính chế độ, lọc tham số, chỉ nhận apiUrl của Apps Script', () => {
  const expr = /var BOOT = (\(function \(\) \{[\s\S]*?\}\)\(\));/.exec(html)[1];
  const run = (href, apiUrl) => {
    const u = new URL(href);
    return vm.runInNewContext(expr, { window: { HST_CONFIG: { apiUrl } }, location: { search: u.search, origin: u.origin, pathname: u.pathname }, URLSearchParams });
  };
  let b = run('https://hosobienngoc.github.io/ho_so_tau/?p=abc</script>x', 'https://script.google.com/macros/s/AKfy_cb-12/exec');
  assert.equal(b.mode, 'public');
  assert.equal(b.publicToken, 'abcscriptx');
  assert.equal(b.frontUrl, 'https://hosobienngoc.github.io/ho_so_tau/');
  assert.equal(b.apiUrl, 'https://script.google.com/macros/s/AKfy_cb-12/exec');
  assert.equal(b.web, true);
  b = run('https://hosobienngoc.github.io/ho_so_tau/index.html?tau=BN-01', 'https://evil.example.com/exec');
  assert.equal(b.mode, 'app');
  assert.equal(b.openShip, 'BN-01');
  assert.equal(b.apiUrl, '', 'từ chối địa chỉ API lạ');
  assert.equal(b.frontUrl, 'https://hosobienngoc.github.io/ho_so_tau/');
});
