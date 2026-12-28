// Đóng gói:
//  dist/apps-script/  -> đưa lên Apps Script (Code.gs, Index.html, PdfLib.html, PdfWorker.html, appsscript.json)
//  dist/web/          -> đưa lên GitHub Pages (index.html, config.js, manifest, biểu tượng, pdf.js)
// Index.html dùng chung cho cả hai: trên Apps Script BOOT do doGet() điền, trên web BOOT tự tính từ địa chỉ trang.
const fs = require('fs');
const path = require('path');
const { minify } = require('terser');

const ROOT = __dirname;
const mod = (p) => require.resolve(p, { paths: [ROOT] });

(async () => {
  const gasOut = path.join(ROOT, 'dist', 'apps-script');
  const webOut = path.join(ROOT, 'dist', 'web');
  fs.rmSync(path.join(ROOT, 'dist'), { recursive: true, force: true });
  fs.mkdirSync(gasOut, { recursive: true });
  fs.mkdirSync(path.join(webOut, 'pdf'), { recursive: true });

  const logo = fs.readFileSync(path.join(ROOT, 'assets', 'logo.svg'), 'utf8').trim();
  const sail = fs.readFileSync(path.join(ROOT, 'assets', 'sail.svg'), 'utf8').trim();
  if (/['\n]/.test(logo + sail)) throw new Error('SVG must not contain quotes or newlines');
  const qrSrc = fs.readFileSync(mod('qrcode-generator/qrcode.js'), 'utf8');
  const qr = (await minify(qrSrc, { compress: true, mangle: true, format: { comments: false } })).code;
  if (/<\?|\?>|<\/script/i.test(qr)) throw new Error('QR lib contains template/script markers');
  let html = fs.readFileSync(path.join(ROOT, 'src', 'Index.html'), 'utf8');
  // Số phiên bản: một nguồn là package.json, phải trùng APP.VERSION trong Code.gs
  const version = require(path.join(ROOT, 'package.json')).version;
  const gsVersion = (fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8').match(/VERSION:\s*'([^']+)'/) || [])[1];
  if (gsVersion !== version) throw new Error('Phiên bản lệch: package.json ' + version + ' nhưng Code.gs APP.VERSION ' + gsVersion);
  if (!html.includes('{{APP_VERSION}}')) throw new Error('Index.html thiếu {{APP_VERSION}}');
  html = html.split('{{APP_VERSION}}').join(version);
  html = html.replace('{{QRLIB}}', () => qr).replace('{{LOGO_SVG}}', () => logo).replace('{{SAIL_SVG}}', () => sail);
  if (/src="data:|\{\{(LOGO|SAIL|QRLIB)/.test(html)) throw new Error('Leftover data: image or placeholder in Index.html');

  // ---------- Apps Script ----------
  const gasHtml = html.replace('<!--WEB_HEAD-->\n', '');
  fs.writeFileSync(path.join(gasOut, 'Index.html'), gasHtml);
  fs.copyFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), path.join(gasOut, 'Code.gs'));
  fs.copyFileSync(path.join(ROOT, 'apps-script', 'appsscript.json'), path.join(gasOut, 'appsscript.json'));
  const pdfDir = path.dirname(mod('pdfjs-dist/legacy/build/pdf.min.js'));
  // HtmlService kiểm tra cú pháp HTML: JS thô chứa chuỗi như "</svg>" bị báo "Malformed HTML content".
  // Bọc trong <script> và đổi "</" thành "<\/" (tương đương trong chuỗi JS) để file luôn là HTML hợp lệ.
  const wrap = (js) => {
    if (/<!--|<script/i.test(js)) throw new Error('pdf.js chứa chuỗi khó bọc an toàn');
    return '<script>\n' + js.replace(/<\//g, '<\\/') + '\n</script>\n';
  };
  for (const [name, file] of [['PdfLib', 'pdf.min.js'], ['PdfWorker', 'pdf.worker.min.js']]) {
    const js = fs.readFileSync(path.join(pdfDir, file), 'utf8');
    const out = wrap(js);
    if ((out.match(/<\//g) || []).length !== 1) throw new Error(name + ': còn "</" bên trong');
    fs.writeFileSync(path.join(gasOut, name + '.html'), out);
    fs.writeFileSync(path.join(webOut, 'pdf', file), js);
  }

  // ---------- GitHub Pages ----------
  const webBoot = '(function () {' +
    'var C = window.HST_CONFIG || {};' +
    'var q = new URLSearchParams(location.search);' +
    'var clean = function (v) { return String(v || "").replace(/[^A-Za-z0-9_\\-]/g, "").slice(0, 80); };' +
    'var base = location.origin + location.pathname.replace(/index\\.html$/, "");' +
    'var api = String(C.apiUrl || "").trim();' +
    'if (!/^https:\\/\\/script\\.google\\.com\\/(a\\/macros\\/[A-Za-z0-9.\\-]+|macros)\\/s\\/[A-Za-z0-9_\\-]+\\/exec$/.test(api) && !/^http:\\/\\/localhost(:\\d+)?\\//.test(api)) api = "";' +
    'return { mode: q.get("p") ? "public" : "app", publicToken: clean(q.get("p")), openShip: clean(q.get("tau")), openContract: clean(q.get("hd")), appUrl: base, frontUrl: base,' +
    ' name: C.name || "Hồ sơ tàu Biển Ngọc", ready: true, web: true, apiUrl: api, build: "__BUILD__" };' +
    '})()';
  const webHead = [
    '<title>Hồ sơ tàu Biển Ngọc</title>',
    '<meta name="theme-color" content="#8B1E2E">',
    '<link rel="icon" type="image/png" sizes="192x192" href="icon-192.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png">',
    '<link rel="manifest" href="manifest.webmanifest">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-title" content="Hồ sơ tàu">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
    '<script src="config.js"></script>'
  ].join('\n');
  let webHtml = html.replace('<!--WEB_HEAD-->', () => webHead)
    .replace('/*BOOT*/<?!= boot ?>/*END_BOOT*/', () => webBoot)
    .replace('<base target="_top">\n', '');
  if (/<\?|\?>/.test(webHtml)) throw new Error('web/index.html còn thẻ mẫu Apps Script');
  // Mã phiên bản: trang tự so với version.json để tải lại khi điện thoại còn giữ bản cũ
  const build = require('crypto').createHash('sha256').update(webHtml).digest('hex').slice(0, 12);
  webHtml = webHtml.replace('__BUILD__', build);
  fs.writeFileSync(path.join(webOut, 'version.json'), JSON.stringify({ build }) + '\n');
  fs.writeFileSync(path.join(webOut, 'index.html'), webHtml);
  for (const f of ['config.js', 'manifest.webmanifest']) fs.copyFileSync(path.join(ROOT, 'web', f), path.join(webOut, f));
  for (const f of ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(webOut, f));
  fs.writeFileSync(path.join(webOut, '.nojekyll'), '');
  console.log('dist/apps-script/Index.html', gasHtml.length, 'bytes; dist/web/index.html', webHtml.length, 'bytes');
})().catch((e) => { console.error(e); process.exit(1); });
