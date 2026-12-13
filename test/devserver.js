// Máy chủ thử: phục vụ dist/Index.html như Apps Script, chuyển google.script.run về Code.gs chạy trong giả lập.
const http = require('http');
const path = require('path');
const fs = require('fs');
const { createEnv } = require('./gas-mock');

function start(port = 8765) {
  const dist = path.join(__dirname, '..', 'dist', 'apps-script');
  const env = createEnv({ appUrl: 'http://localhost:' + port + '/', htmlFile: path.join(dist, 'Index.html'), codeFile: path.join(dist, 'Code.gs'), assetDir: dist });
  env.ctx.setup();
  const shim = `<script>
  window.google = { script: { run: (function mk(ok, fail) {
    return new Proxy({}, { get: function (_, name) {
      if (name === 'withSuccessHandler') return function (f) { return mk(f, fail); };
      if (name === 'withFailureHandler') return function (f) { return mk(ok, f); };
      return function () { var args = Array.prototype.slice.call(arguments);
        fetch('/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fn: name, args: args }) })
          .then(function (r) { return r.json(); }).then(function (j) { if (j.error) { fail && fail(new Error(j.error)); } else ok && ok(j.result); })
          .catch(function (e) { fail && fail(e); }); };
    } });
  })() } };
  </script>`;
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/rpc') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const { fn, args } = JSON.parse(body);
        try {
          if (fn !== 'api') throw new Error('Only api() is exposed');
          const result = env.ctx.api.apply(null, args);
          res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ result }));
        } catch (e) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); }
      });
      return;
    }
    const u = new URL(req.url, 'http://x');
    const parameter = Object.fromEntries(u.searchParams.entries());
    const out = env.ctx.doGet({ parameter });
    const html = out.getContent().replace('<!--DEV_SHIM-->', shim);
    // Mô phỏng trường hợp xấu nhất: trình duyệt chặn MỌI ảnh (kể cả data: và blob:), như lỗi gặp trên Apps Script.
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "img-src 'none'; sandbox allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals" });
    res.end(html);
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ server, env, url: 'http://localhost:' + port + '/' })));
}

module.exports = { start };
if (require.main === module) start().then((s) => console.log('Dev server', s.url));
