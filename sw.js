// Калима: оболочка приложения работает из кэша (мгновенно), обновляется в фоне; данные - всегда с сервера.
const VERSION = 'kalima-1798384327955';
importScripts('books-db.js');
const SHELL = ['./', 'index.html', 'cards.css', 'login.css', 'web-api.js', 'login.js', 'cards-core.js', 'cards.js',
  'manifest.webmanifest', 'read.html', 'read.css', 'read.js', 'books-db.js', 'ops-core.js', 'content.js',
  'reader.js', 'reader.css', 'quran.html', 'quran.css', 'quran.js', 'quran-core.js', 'theme.css', 'theme.js', 'tabbar.js', 'muallim.html', 'muallim.css', 'muallim.js', 'lesson-core.js', 'school-core.js', 'voice.js', 'school.js', 'school.css', 'teacher.html', 'teacher.js', 'notify.js', 'muallim/book.json', 'muallim/videos.json', 'azkar/azkar.json', 'namaz.html', 'namaz.css', 'namaz.js', 'prayer-core.js', 'azkar.html', 'azkar.css', 'azkar.js', 'salat.html', 'salat.css', 'salat.js', 'salat-data.js', 'salat/audio.json', 'home.html', 'home.css', 'home.js', 'glass.css', 'icons.js', 'quran/ayat.json', 'fonts/playfair-display-bold.ttf', 'img/mosque-day.webp', 'img/mosque-night.webp',
  'quran/meta.json', 'fonts/kfgqpc-hafs.ttf', 'fonts/kfgqpc-hafs-book.ttf', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  // cache: 'reload' - мимо кэша браузера, иначе GitHub Pages до 10 минут отдаёт старые файлы.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== 'kalima-paid').map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Свои файлы: сначала сеть (чтобы обновления приходили сразу), без сети — кэш. Чужие запросы (сервер) не трогаем.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share')) {
    e.respondWith(acceptShare(e.request));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Видеоуроки идут напрямую из сети: плеер (особенно Safari) просит файл кусками, а кэш отдаёт его целиком.
  if (url.pathname.includes('/muallim/video/')) return;
  // Шрифт не меняется: отдаём из кэша сразу (быстро и без сбоев сети), сеть — только если его там нет.
  // Звуки — с учётом ?v= (новая озвучка = новая версия), шрифт — без.
  if (url.pathname.includes('/muallim/audio/') || url.pathname.includes('/azkar/audio/') || url.pathname.includes('/salat/audio/') || url.pathname.includes('/salat/img/')) {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  if (url.pathname.includes('/fonts/')) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  // Остальное своё (страницы, стили, скрипты, Коран): сразу из кэша телефона - переход между разделами мгновенный,
  // а свежая версия тихо скачивается в фоне и будет при следующем открытии. Нет в кэше - из сети.
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = (await c.match(e.request)) || (await c.match(e.request, { ignoreSearch: true }));
    const fresh = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) c.put(e.request, res.clone());
      return res;
    });
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh.catch(() => c.match('home.html'));
  }));
});

// «Поделиться → Калима» (Android): файл или текст кладём в книги на телефоне и открываем «Читать».
async function acceptShare(request) {
  try {
    const form = await request.formData();
    const file = form.getAll('file').find((f) => f && typeof f !== 'string' && f.size);
    if (file) {
      const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name || '');
      const name = (file.name || form.get('title') || 'Книга').replace(/\.(pdf|txt)$/i, '');
      await self.KalimaBooks.add(isPdf ? { name, kind: 'pdf', data: file } : { name, kind: 'text', data: await file.text() });
    } else {
      const text = [form.get('text'), form.get('url')].filter(Boolean).join(String.fromCharCode(10)).trim();
      if (text) {
        const name = String(form.get('title') || text.replace(/\s+/g, ' ').slice(0, 40));
        await self.KalimaBooks.add({ name, kind: 'text', data: text });
      }
    }
  } catch { /* не приняли — страница скажет об этом */ }
  return Response.redirect('read.html?shared=1', 303);
}

// Уведомление о намазе (присылает сервер, функция namaz).
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data && e.data.text() }; }
  // Приложение открыто: пусть сразу обновит число и список.
  if (/^school/.test(d.tag || '')) e.waitUntil(self.clients.matchAll({ type: 'window' }).then((l) => l.forEach((c) => c.postMessage({ type: 'school' }))));
  e.waitUntil(self.registration.showNotification(d.title || 'Время намаза', {
    body: d.body || '', tag: d.tag || 'namaz', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    data: { url: d.url || 'namaz.html' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || 'namaz.html', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const w = list.find((c) => c.url.startsWith(self.registration.scope));
    return w ? w.navigate(url).then((c) => (c || w).focus()) : self.clients.openWindow(url);
  }));
});
