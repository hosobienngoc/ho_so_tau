/* Lưu sẵn mã ứng dụng để mở được khi mất mạng. Dữ liệu nhân sự KHÔNG nằm trong bộ đệm này. */
const VERSION = 'bn-1.33.1';
const FILES = ['./', 'index.html', 'app.css', 'config.js', 'jszip.min.js', 'core.js', 'contract.js', 'excel.js', 'import.js', 'hrimport.js', 'store.js', 'ui.js', 'app.js',
  'dashboard.js', 'roster.js', 'today.js', 'leave.js', 'certs.js', 'plan.js', 'attendance.js', 'paperentry.js', 'review.js', 'crew.js', 'exportcols.js', 'hr.js', 'admin.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'logo.png', 'mark.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Có mạng thì lấy bản mới (tối đa 4 giây), không thì dùng bản đã lưu. */
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 4000);
      const res = await fetch(e.request, { signal: ctl.signal, cache: 'no-cache' });
      clearTimeout(timer);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      return (await cache.match(e.request, { ignoreSearch: true })) || (await cache.match('index.html'));
    }
  })());
});
