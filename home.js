// Калима: Главная - страница дня. Открывается без входа: намаз, Коран, плитки разделов,
// «Продолжить», слова на сегодня (если вошли) и аят дня.
(function () {
  const P = window.KalimaPrayer, T = window.KalimaTransport;
  const $ = (id) => document.getElementById(id);
  const LS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const signedIn = !!(T && T.session && T.session());
  function el(tag, cls, ...kids) {
    const e = document.createElement(tag); if (cls) e.className = cls;
    for (const k of kids) if (k != null) e.append(k);
    return e;
  }
  // Стеклянный вариант (home-glass.html) рисует иконки из набора Phosphor (icons.js), обычный - свои.
  const GLASS = document.body.classList.contains('glass') && window.KalimaIcons;
  const PH = { quran: 'moon-stars', muallim: 'chalkboard-teacher', words: 'cards', read: 'book-open-text', lock: 'lock-simple' };
  const svg = (paths, id, fill) => {
    const s = document.createElement('span'); s.className = 'ico';
    s.innerHTML = GLASS && id ? KalimaIcons.svg(PH[id] || id, fill) : `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
    return s;
  };
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };

  // ---------- Дата ----------
  function dateLine() {
    const now = new Date();
    let hijri = '';
    try {
      const p = {};
      for (const x of new Intl.DateTimeFormat('ru-RU-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(now)) p[x.type] = x.value;
      hijri = `${p.day} ${p.month} ${String(p.year).replace(/\D/g, '')}`;
    } catch { /* старый браузер */ }
    const greg = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    $('date').textContent = hijri ? `${hijri} · ${greg}` : greg;
  }

  // ---------- Иконки ----------
  const ICON = {
    quran: '<path d="M14.5 4.5a7.5 7.5 0 1 0 5 13 6 6 0 1 1-5-13z"/><path d="m17 7 .6 1.4 1.4.6-1.4.6L17 11l-.6-1.4L15 9l1.4-.6z"/>',
    muallim: '<path d="M4 5.5h6a2 2 0 0 1 2 2V19a1.6 1.6 0 0 0-1.6-1.6H4z"/><path d="M20 5.5h-6a2 2 0 0 0-2 2V19a1.6 1.6 0 0 1 1.6-1.6H20z"/>',
    words: '<rect x="3.5" y="6" width="13" height="13" rx="2.5"/><path d="M8 3.5h10a2.5 2.5 0 0 1 2.5 2.5v10"/><path d="M7.5 11h5M7.5 14.5h3"/>',
    read: '<path d="M4 6.5C6.5 5 9.5 5 12 6.5 14.5 5 17.5 5 20 6.5V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0z"/><path d="M12 6.5V19"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  };

  // ---------- Намаз ----------
  // Цвет карточки по времени суток: ночь, рассвет, день, после асра, после магриба.
  function phase(t, now) {
    if (now < t.fajr || now >= t.isha) return 'night';
    if (now < t.sunrise + 40) return 'dawn';
    if (now >= t.maghrib) return 'dusk';
    if (now >= t.asr) return 'eve';
    return 'day';
  }
  // Полумесяц в углу карточки намаза.
  function scene() {
    const s = document.createElement('span'); s.className = 'scene'; s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<svg viewBox="0 0 24 24"><path class="moon" d="M14.5 3.5a8.5 8.5 0 1 0 6 14.5 7 7 0 1 1-6-14.5z"/></svg>';
    return s;
  }
  function prayer() {
    const box = $('pray'); box.innerHTML = '';
    const s = LS('kalima-prayer', null);
    if (!s || !s.tz) {
      box.className = 'pray day empty';
      box.append(scene(), el('div', 'cap', 'Время намаза'), el('div', 'row', el('div', 'name', 'Выберите город')),
        el('div', 'left', 'Покажем время всех намазов и напомним о каждом'));
      return;
    }
    const { date, times } = P.forDay(s);
    const now = date.min, order = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    let next = order.find((k) => times[k] > now), at;
    if (next) at = times[next]; else { next = 'fajr'; at = P.forDay(s, new Date(), 1).times.fajr + 1440; }
    const m = at - now, left = m >= 60 ? `через ${Math.floor(m / 60)} ч ${m % 60} мин` : `через ${m} ${plural(m, 'минуту', 'минуты', 'минут')}`;
    box.className = `pray ${phase(times, now)}`;
    const strip = el('div', 'strip');
    for (const k of order) strip.append(el('div', 'chip' + (k === next ? ' on' : ''), el('span', 'n', P.NAMES[k]), el('span', 't', P.hhmm(times[k]))));
    box.append(scene(),
      el('div', 'cap', `Следующий намаз · ${s.city}`),
      el('div', 'row', el('div', 'name', P.NAMES[next]), el('div', 'time', P.hhmm(at))),
      el('div', 'left', left), strip);
  }

  // ---------- Плитки ----------
  function tiles() {
    const box = $('tiles'); box.innerHTML = '';
    const list = [
      ['quran', 'Коран', 'quran.html', false],
      ['muallim', 'Муаллим', 'muallim.html', true],
      ['words', 'Слова', 'index.html#words', true],
      ['read', 'Читать', 'read.html', true],
    ];
    for (const [id, label, href, paid] of list) {
      const locked = paid && !signedIn;
      const a = el('a', 'tile' + (locked ? ' locked' : ''), svg(ICON[id], id, !locked), el('span', 'lbl', label));
      a.href = locked ? 'index.html#words' : href;
      if (locked) { const l = svg(ICON.lock, 'lock', true); l.className = 'lock'; a.append(l); a.title = 'По подписке'; }
      box.append(a);
    }
  }

  // ---------- Продолжить ----------
  function cont() {
    const box = $('continue'); box.innerHTML = '';
    const rows = [];
    const seen = LS('muallimSeen', []).length, last = LS('muallimLast', '');
    if (signedIn && (seen || last)) {
      const pct = Math.min(100, Math.round((seen / 34) * 100));
      const bar = el('div', 'prog', el('i')); bar.firstChild.style.width = `${pct}%`;
      const r = el('a', 'cRow', svg(ICON.muallim, 'muallim', true), el('div', 'txt', el('b', '', 'Муаллим сани'), el('span', '', `Пройдено уроков: ${seen} из 34`), bar), el('span', 'pct', `${pct}%`));
      r.href = 'muallim.html'; rows.push(r);
    }
    const page = LS('quran:page', 0);
    if (page > 1) {
      const r = el('a', 'cRow', svg(ICON.quran, 'quran', true), el('div', 'txt', el('b', '', 'Коран'), el('span', '', `Страница ${page} из 604`)), GLASS ? svg('', 'caret-right') : el('span', 'go', '›'));
      r.href = 'quran.html'; rows.push(r);
    }
    if (!rows.length) return;
    box.append(el('h2', 'sec', 'Продолжить'), el('div', 'card list', ...rows));
  }

  // ---------- Азкары: утренние или вечерние по времени, с прогрессом за сегодня ----------
  let azkarData = null;
  async function azkar() {
    const box = $('azkar');
    try { azkarData = azkarData || await (await fetch('azkar/azkar.json')).json(); } catch { box.innerHTML = ''; return; }
    let p; try { p = P.azkarPart(LS('kalima-prayer', null)); } catch { p = P.azkarPart(null); }
    const list = azkarData.items.filter((it) => it.when === 'both' || it.when === p.t);
    const counts = LS(`azkar:${p.ymd}:${p.t}`, {});
    const done = list.filter((it) => (counts[it.id] || 0) >= it.n).length;
    const pct = Math.round((done / list.length) * 100);
    const bar = el('div', 'prog', el('i')); bar.firstChild.style.width = `${pct}%`;
    const name = p.t === 'm' ? 'Утренние азкары' : 'Вечерние азкары';
    const sub = done === list.length ? 'Прочитаны. Да примет Аллах!' : done ? `Прочитано ${done} из ${list.length}` : `${list.length} ${plural(list.length, 'зикр', 'зикра', 'зикров')} · арабский, перевод и звук`;
    const r = el('a', 'cRow', svg(ICON.quran, p.t === 'm' ? 'sun-horizon' : 'moon-stars', true),
      el('div', 'txt', el('b', '', name), el('span', '', sub), done ? bar : null), GLASS ? svg('', 'caret-right') : el('span', 'go', '›'));
    r.href = `azkar.html?t=${p.t}`;
    const sr = el('a', 'cRow', svg('', 'salat', true), el('div', 'txt', el('b', '', 'Как совершать намаз'), el('span', '', 'По шагам: омовение, намаз, кибла')), GLASS ? svg('', 'caret-right') : el('span', 'go', '›'));
    sr.href = 'salat.html';
    box.innerHTML = ''; box.append(el('div', 'card list', r, sr));
  }

  // ---------- Слова на сегодня ----------
  function words() {
    const box = $('words'); box.innerHTML = '';
    if (!signedIn) return;
    const d = LS('kalimaDue', null);
    const n = d && d.n;
    const a = el('a', 'wCard', el('div', 'txt',
      el('b', '', n ? `${n} ${plural(n, 'слово', 'слова', 'слов')} на сегодня` : 'Повторение слов'),
      el('span', '', n ? 'Новые и те, у которых подошёл срок' : 'Откройте «Слова», чтобы повторить')),
      el('span', 'btn', n ? 'Начать' : 'Открыть'));
    a.href = 'index.html#words';
    box.append(a);
  }

  // ---------- Аят дня ----------
  async function ayah() {
    const box = $('ayah');
    try {
      const list = await (await fetch('quran/ayat.json')).json();
      const now = new Date();
      const day = Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(now.getFullYear(), 0, 0)) / 86400000);
      const x = list[day % list.length];
      const ar = el('p', 'ar', x.t); ar.dir = 'rtl'; ar.lang = 'ar';
      const a = el('a', 'ayah', GLASS ? svg('', 'quotes', true) : el('span', 'q', '❝'), el('div', 'cap', 'Аят дня'), ar, el('div', 'ref', `${x.name}, ${x.a}`));
      a.href = 'quran.html';
      a.onclick = () => { try { localStorage.setItem('quran:page', JSON.stringify(x.page)); } catch { /* приватный режим */ } };
      box.innerHTML = ''; box.append(a);
    } catch { box.innerHTML = ''; }
  }

  // ---------- Низ ----------
  function foot() {
    const box = $('foot'); box.innerHTML = '';
    if (signedIn) {
      const b = el('button', 'link', 'Выйти из аккаунта');
      b.onclick = async () => { try { await T.signOut(); } catch { /* всё равно выходим */ } location.reload(); };
      box.append(b);
    } else {
      const a = el('a', 'link', 'Войти по почте'); a.href = 'index.html#words'; box.append(a);
    }
  }

  // Иконки в разметке стеклянной страницы: <span data-ic="bell">.
  if (GLASS) for (const e of document.querySelectorAll('[data-ic]')) e.innerHTML = KalimaIcons.svg(e.dataset.ic, e.hasAttribute('data-fill'));
  if (GLASS && $('me')) { $('me').title = signedIn ? 'Аккаунт' : 'Войти по почте'; $('me').firstElementChild.innerHTML = KalimaIcons.svg(signedIn ? 'user-circle' : 'sign-in'); }

  function render() { dateLine(); prayer(); azkar(); tiles(); cont(); words(); foot(); }
  render(); ayah();
  setInterval(prayer, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
