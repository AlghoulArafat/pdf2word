// عامل خدمة نسخة الويب: يخزّن ملفات التطبيق محليًا ويعمل دون اتصال.
// الكاش مقتصر على بادئة هذا التطبيق فقط: Cache Storage مشترك على مستوى الأصل كله،
// فلا نلمس كاش أي تطبيق آخر مستضاف على نفس الدومين.
// ولا يُسجَّل داخل تطبيق أندرويد (الذي يخدم من 127.0.0.1) حتى لا يقدّم نسخة قديمة بعد التحديث.
const PREFIX = 'pdf2word-';
const CACHE = PREFIX + '1.1.3';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll([
    './', './index.html', './css/app.css', './js/main.js', './manifest.webmanifest',
    './icons/icon-192.png', './icons/icon-512.png',
  ])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      c.put(e.request, copy).catch(() => {});
      return res;
    }).catch(() => c.match('./index.html'))))
  );
});
