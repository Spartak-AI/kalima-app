// Kalima: страница «Время намаза». Работает без входа; уведомления - через сервер (функция namaz).
(function () {
  const P = window.KalimaPrayer;
  const SUPABASE_URL = 'https://api.kalima-arabic.com';
  const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk3Nzc0MzQwLCJleHAiOjE5NTU0NTQzNDB9.6u8wpIwWPjgl0Q0RU-EWES-j3wRJTuKzwJg0KFwXOKU';
  const API = `${SUPABASE_URL}/functions/v1/namaz`;
  const KEY = 'kalima-prayer';
  const $ = (id) => document.getElementById(id);

  // [город, широта, долгота, часовой пояс, способ]
  const CITIES = [
    ['Алматы', 43.2383, 76.9455, 'Asia/Almaty', 'kz'], ['Астана', 51.1282, 71.4304, 'Asia/Almaty', 'kz'],
    ['Шымкент', 42.3417, 69.5901, 'Asia/Almaty', 'kz'], ['Караганда', 49.8047, 73.1094, 'Asia/Almaty', 'kz'],
    ['Актобе', 50.2839, 57.167, 'Asia/Aqtobe', 'kz'], ['Тараз', 42.9, 71.3667, 'Asia/Almaty', 'kz'],
    ['Павлодар', 52.2873, 76.9674, 'Asia/Almaty', 'kz'], ['Усть-Каменогорск', 49.9481, 82.6279, 'Asia/Almaty', 'kz'],
    ['Семей', 50.4111, 80.2275, 'Asia/Almaty', 'kz'], ['Атырау', 47.0945, 51.9238, 'Asia/Atyrau', 'kz'],
    ['Костанай', 53.2144, 63.6246, 'Asia/Qostanay', 'kz'], ['Кызылорда', 44.8488, 65.4823, 'Asia/Qyzylorda', 'kz'],
    ['Уральск', 51.2333, 51.3667, 'Asia/Oral', 'kz'], ['Петропавловск', 54.8667, 69.15, 'Asia/Almaty', 'kz'],
    ['Актау', 43.65, 51.1975, 'Asia/Aqtau', 'kz'], ['Туркестан', 43.2973, 68.2517, 'Asia/Almaty', 'kz'],
    ['Талдыкорган', 45.0156, 78.3739, 'Asia/Almaty', 'kz'], ['Кокшетау', 53.2833, 69.3833, 'Asia/Almaty', 'kz'],
    ['Москва', 55.7558, 37.6173, 'Europe/Moscow', 'ru'], ['Санкт-Петербург', 59.9343, 30.3351, 'Europe/Moscow', 'ru'],
    ['Казань', 55.7961, 49.1064, 'Europe/Moscow', 'ru'], ['Уфа', 54.7388, 55.9721, 'Asia/Yekaterinburg', 'ru'],
    ['Махачкала', 42.9849, 47.5047, 'Europe/Moscow', 'ru'], ['Грозный', 43.3178, 45.6949, 'Europe/Moscow', 'ru'],
    ['Нальчик', 43.4853, 43.6071, 'Europe/Moscow', 'ru'], ['Нижний Новгород', 56.2965, 43.9361, 'Europe/Moscow', 'ru'],
    ['Екатеринбург', 56.8389, 60.6057, 'Asia/Yekaterinburg', 'ru'], ['Новосибирск', 55.0084, 82.9357, 'Asia/Novosibirsk', 'ru'],
    ['Самара', 53.1959, 50.1002, 'Europe/Samara', 'ru'], ['Челябинск', 55.1644, 61.4368, 'Asia/Yekaterinburg', 'ru'],
    ['Тюмень', 57.153, 65.5343, 'Asia/Yekaterinburg', 'ru'], ['Оренбург', 51.7682, 55.0969, 'Asia/Yekaterinburg', 'ru'],
    ['Астрахань', 46.3497, 48.0408, 'Europe/Astrakhan', 'ru'], ['Ростов-на-Дону', 47.2357, 39.7015, 'Europe/Moscow', 'ru'],
    ['Ташкент', 41.2995, 69.2401, 'Asia/Tashkent', 'mwl'], ['Бишкек', 42.8746, 74.5698, 'Asia/Bishkek', 'mwl'],
    ['Стамбул', 41.0082, 28.9784, 'Europe/Istanbul', 'tr'], ['Мекка', 21.4225, 39.8262, 'Asia/Riyadh', 'mecca'],
    ['Медина', 24.4672, 39.6111, 'Asia/Riyadh', 'mecca'],
  ];
  const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

  function methodForTz(tz) {
    if (/^Asia\/(Almaty|Aqtobe|Aqtau|Atyrau|Oral|Qostanay|Qyzylorda)$/.test(tz)) return 'kz';
    if (tz === 'Europe/Istanbul') return 'tr';
    if (tz === 'Asia/Riyadh') return 'mecca';
    if (/^(Europe\/(Moscow|Samara|Astrakhan|Volgograd|Saratov|Ulyanovsk|Kirov|Kaliningrad)|Asia\/(Yekaterinburg|Omsk|Novosibirsk|Barnaul|Tomsk|Novokuznetsk|Krasnoyarsk|Irkutsk))$/.test(tz)) return 'ru';
    return 'mwl';
  }
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.tz) return s; } catch { /* нет настроек */ }
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Almaty';
    const c = CITIES.find((x) => x[3] === tz) || CITIES[0];
    return { city: c[0], lat: c[1], lng: c[2], tz: c[3], method: c[4], asr: 'hanafi', notify: Object.fromEntries(PRAYERS.map((p) => [p, true])), pushOn: false };
  }
  let S = load();
  const save = () => { localStorage.setItem(KEY, JSON.stringify(S)); syncServer(); };

  function toast(t) {
    const e = $('toast'); e.textContent = t; e.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { e.hidden = true; }, 3500);
  }
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
  function left(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `через ${h} ч ${m} мин` : `через ${m} ${plural(m, 'минуту', 'минуты', 'минут')}`;
  }
  function el(tag, cls, ...kids) {
    const e = document.createElement(tag); if (cls) e.className = cls;
    for (const k of kids) e.append(k);
    return e;
  }

  // ---------- Сегодня ----------
  function render() {
    const { date, times } = P.forDay(S);
    const now = date.min;
    let next = PRAYERS.find((k) => times[k] > now), nextMin, tomorrow = false;
    if (next) nextMin = times[next];
    else { next = 'fajr'; nextMin = P.forDay(S, new Date(), 1).times.fajr + 1440; tomorrow = true; }
    // Текущий намаз - последний наступивший; между восходом и зухром намаза нет.
    const cur = [...PRAYERS].reverse().find((k) => times[k] <= now && !(times.sunrise <= now && now < times.dhuhr));

    $('cityBtn').textContent = `${S.city} ▾`;
    try {
      const p = {};
      for (const x of new Intl.DateTimeFormat('ru-RU-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(new Date())) p[x.type] = x.value;
      $('hijri').textContent = `${p.day} ${p.month} ${String(p.year).replace(/\D/g, '')} г.х.`;
    } catch { $('hijri').textContent = ''; }
    const nx = $('next'); nx.innerHTML = '';
    nx.append(
      el('div', 'cap', tomorrow ? 'Следующий намаз · завтра' : 'Следующий намаз'),
      el('div', 'big', el('span', 'name', P.NAMES[next]), el('span', 'time', P.hhmm(nextMin))),
      el('div', 'left', left(nextMin - now)));

    const list = $('list'); list.innerHTML = '';
    for (const k of P.ORDER) {
      const row = el('div', 'pr' + (k === cur ? ' cur' : '') + (k === next && !tomorrow ? ' nxt' : '') + (k === 'sunrise' ? ' sun' : ''),
        el('span', 'n', P.NAMES[k]), el('span', 't', P.hhmm(times[k])));
      if (k !== 'sunrise') {
        const on = S.notify[k] !== false;
        const bell = el('button', 'bell' + (on ? ' on' : ''));
        bell.innerHTML = KalimaIcons.svg(on ? 'bell' : 'bell-off');
        bell.title = on ? 'Уведомление включено' : 'Уведомление выключено';
        bell.onclick = () => { S.notify[k] = !on; save(); render(); };
        row.append(bell);
      } else row.append(el('span', 'bell'));
      list.append(row);
    }
    renderNotify();
  }

  // ---------- Настройки ----------
  const msel = $('method');
  for (const [id, m] of Object.entries(P.METHODS)) msel.append(new Option(m.name, id));
  msel.value = S.method;
  msel.onchange = () => { S.method = msel.value; save(); render(); };
  function markAsr() { for (const b of $('asr').children) b.classList.toggle('on', b.dataset.v === S.asr); }
  for (const b of $('asr').children) b.onclick = () => { S.asr = b.dataset.v; markAsr(); save(); render(); };
  markAsr();

  // ---------- Город ----------
  function setCity(c) {
    S = { ...S, city: c[0], lat: c[1], lng: c[2], tz: c[3], method: c[4] };
    msel.value = S.method; save(); render(); $('cityPick').hidden = true;
  }
  function listCities(q) {
    const box = $('cities'); box.innerHTML = '';
    q = q.trim().toLowerCase();
    for (const c of CITIES.filter((x) => !q || x[0].toLowerCase().includes(q))) {
      const b = el('button', c[0] === S.city ? 'on' : '', c[0]); b.onclick = () => setCity(c); box.append(b);
    }
  }
  $('cityBtn').onclick = () => { $('cityFind').value = ''; listCities(''); $('cityPick').hidden = false; };
  $('cityClose').onclick = () => { $('cityPick').hidden = true; };
  $('cityPick').onclick = (e) => { if (e.target.id === 'cityPick') $('cityPick').hidden = true; };
  $('cityFind').oninput = (e) => listCities(e.target.value);
  $('geoBtn').onclick = () => {
    if (!navigator.geolocation) return toast('Телефон не даёт определить место. Выберите город из списка.');
    navigator.geolocation.getCurrentPosition((pos) => {
      const lat = +pos.coords.latitude.toFixed(4), lng = +pos.coords.longitude.toFixed(4);
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || S.tz;
      // Ближайший город из списка - только для подписи, время считается по точному месту.
      const near = CITIES.map((c) => [c, (c[1] - lat) ** 2 + ((c[2] - lng) * Math.cos(lat * Math.PI / 180)) ** 2]).sort((a, b) => a[1] - b[1])[0];
      const name = near && near[1] < 0.5 ? near[0][0] : 'Моё место';
      setCity([name, lat, lng, tz, methodForTz(tz)]);
      toast('Время рассчитано по вашему месту');
    }, () => toast('Не удалось определить место. Разрешите доступ к геопозиции или выберите город.'), { timeout: 15000, maximumAge: 600000 });
  };

  // ---------- Уведомления ----------
  const isIos = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  function renderNotify() {
    const box = $('notify'); box.innerHTML = '';
    if (isIos && !standalone) {
      box.append(el('p', 'hint', 'На iPhone уведомления работают, когда Kalima добавлена на экран «Домой»: в Safari нажмите «Поделиться», затем «На экран „Домой“», откройте Kalima оттуда и включите уведомления здесь.'));
      return;
    }
    if (!pushSupported) { box.append(el('p', 'hint', 'Этот браузер не поддерживает уведомления.')); return; }
    if (Notification.permission === 'denied') {
      box.append(el('p', 'hint', 'Уведомления запрещены в настройках телефона для этого сайта. Разрешите их там, и кнопка снова заработает.'));
      return;
    }
    const on = S.pushOn && Notification.permission === 'granted';
    const btn = el('button', 'go' + (on ? ' ghost' : ''), on ? 'Выключить уведомления' : 'Включить уведомления');
    btn.onclick = () => (on ? pushOff() : pushOn());
    box.append(el('p', 'hint', on
      ? 'Уведомление придёт в начале времени каждого намаза, у которого включён колокольчик. Отдельный намаз выключается колокольчиком в списке.'
      : 'Телефон напомнит о каждом намазе, даже если Kalima закрыта.'), btn);
  }
  const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
  async function post(body) {
    const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`server ${r.status}`);
    return r.json();
  }
  const settingsForServer = () => ({ lat: S.lat, lng: S.lng, tz: S.tz, method: S.method, asr: S.asr, notify: PRAYERS.filter((k) => S.notify[k] !== false), city: S.city });
  async function pushOn() {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { renderNotify(); return toast('Без разрешения телефон не сможет напоминать о намазе'); }
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64((await post({ op: 'key' })).key) });
      await post({ op: 'save', sub: sub.toJSON(), settings: settingsForServer() });
      S.pushOn = true; localStorage.setItem(KEY, JSON.stringify(S)); render();
      toast('Уведомления включены');
    } catch (e) { console.warn(e); toast('Не получилось включить уведомления. Попробуйте ещё раз позже.'); }
  }
  async function pushOff() {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) { await post({ op: 'delete', endpoint: sub.endpoint }).catch(() => {}); if (!localStorage.getItem('kalimaPush')) await sub.unsubscribe(); } // адрес общий с уведомлениями об уроках
    } catch (e) { console.warn(e); }
    S.pushOn = false; localStorage.setItem(KEY, JSON.stringify(S)); render(); toast('Уведомления выключены');
  }
  // Город, способ, аср или колокольчики поменялись - сервер должен знать новые настройки.
  let syncT;
  function syncServer() {
    if (!S.pushOn || !pushSupported) return;
    clearTimeout(syncT);
    syncT = setTimeout(async () => {
      try {
        const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
        if (sub) await post({ op: 'save', sub: sub.toJSON(), settings: settingsForServer() });
      } catch (e) { console.warn(e); }
    }, 600);
  }

  render();
  setInterval(render, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
