// Máy chủ thử cho chế độ GitHub Pages:
//  - cổng web: phục vụ dist/web như GitHub Pages (config.js trỏ apiUrl sang cổng API)
//  - cổng API: mô phỏng ứng dụng web Apps Script: POST /macros/s/TEST/exec -> doPost() trong giả lập,
//    trả 302 sang /macros/echo (như script.googleusercontent.com), cả hai có Access-Control-Allow-Origin: *
const http = require('http');
const path = require('path');
const fs = require('fs');
const { createEnv } = require('./gas-mock');

const TYPES = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', png: 'image/png', webmanifest: 'application/manifest+json' };

function start(webPort = 8770, apiPort = 8771, opts = {}) {
  const web = path.join(__dirname, '..', 'dist', 'web');
  const env = createEnv({ appUrl: 'http://localhost:' + apiPort + '/macros/s/TEST/exec' });
  env.ctx.setup();
  const webUrl = 'http://localhost:' + webPort + '/ho_so_tau/';
  const apiUrl = 'http://localhost:' + apiPort + '/macros/s/TEST/exec';
  const methods = [];
  const echo = {}; let n = 0;
  const api = http.createServer((req, res) => {
    methods.push(req.method + ' ' + req.url.split('?')[0]);
    const cors = { 'access-control-allow-origin': '*' };
    if (req.method === 'POST' && req.url === '/macros/s/TEST/exec') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const out = env.ctx.doPost({ postData: { contents: body, type: req.headers['content-type'] } });
        const id = String(++n); echo[id] = out.getContent();
        res.writeHead(302, { ...cors, location: '/macros/echo?user_content_key=' + id }); res.end();
      });
      return;
    }
    if (req.method === 'GET' && req.url.startsWith('/macros/echo')) {
      const id = new URL(req.url, 'http://x').searchParams.get('user_content_key');
      res.writeHead(200, { ...cors, 'content-type': 'application/json; charset=utf-8' }); res.end(echo[id] || '{}'); delete echo[id];
      return;
    }
    res.writeHead(405); res.end(); // Apps Script không trả lời OPTIONS: nếu trình duyệt gửi preflight thì sẽ hỏng
  });
  const site = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p.startsWith('/ho_so_tau/')) { res.writeHead(404); return res.end(); }
    p = p.slice('/ho_so_tau/'.length) || 'index.html';
    if (p === 'config.js') {
      res.writeHead(200, { 'content-type': TYPES.js });
      return res.end('window.HST_CONFIG = ' + JSON.stringify({ apiUrl: opts.noApi ? '' : apiUrl, name: 'Hồ sơ tàu Biển Ngọc' }) + ';');
    }
    const f = path.join(web, p);
    if (!f.startsWith(web) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' });
    res.end(fs.readFileSync(f));
  });
  return Promise.all([new Promise((r) => api.listen(apiPort, r)), new Promise((r) => site.listen(webPort, r))])
    .then(() => ({ env, webUrl, apiUrl, methods, close() { api.close(); site.close(); } }));
}

module.exports = { start };
if (require.main === module) start().then((s) => console.log('Web', s.webUrl, 'API', s.apiUrl));
