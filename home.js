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
  const icon = (id) => { const s = document.createElement('span'); s.className = 'ico'; s.innerHTML = KalimaIcons.svg(id); return s; };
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

  // ---------- Намаз ----------
  // Полумесяц в углу карточки намаза.
  function scene() {
    const s = document.createElement('span'); s.className = 'scene'; s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M14.5 3.5a8.5 8.5 0 1 0 6 14.5 7 7 0 1 1-6-14.5z"/></svg>';
    return s;
  }
  function prayer() {
    const box = $('pray'); box.innerHTML = '';
    const s = LS('kalima-prayer', null);
    if (!s || !s.tz) {
      box.className = 'pray empty';
      box.append(el('span', 'photo'), scene(), el('div', 'cap', 'Время намаза'), el('div', 'name', 'Выберите город'),
        el('div', 'left', 'Покажем время всех намазов и напомним о каждом'));
      return;
    }
    const { date, times } = P.forDay(s);
    const now = date.min, order = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    let next = order.find((k) => times[k] > now), at;
    if (next) at = times[next]; else { next = 'fajr'; at = P.forDay(s, new Date(), 1).times.fajr + 1440; }
    const m = at - now, left = m >= 60 ? `через ${Math.floor(m / 60)} ч ${m % 60} мин` : `через ${m} ${plural(m, 'минуту', 'минуты', 'минут')}`;
    box.className = 'pray';
    const strip = el('div', 'strip');
    for (const k of order) strip.append(el('div', 'chip' + (k === next ? ' on' : ''), el('span', 'n', P.NAMES[k]), el('span', 't', P.hhmm(times[k]))));
    box.append(el('span', 'photo'), scene(),
      el('div', 'cap', `Следующий намаз · ${s.city}`),
      el('div', 'name', P.NAMES[next]), el('div', 'left', left), el('div', 'time', P.hhmm(at)), strip);
  }

  // ---------- Плитки ----------
  function tiles() {
    const box = $('tiles'); box.innerHTML = '';
    const list = [
      ['quran', 'Коран', 'quran.html', false],
      ['muallim', 'Муаллим', 'muallim.html', false], // алфавит бесплатный и без входа, платные уроки закрыты внутри
      ['words', 'Слова', 'index.html#words', true],
      ['read', 'Читать', 'read.html', true],
    ];
    for (const [id, label, href, needsLogin] of list) {
      const locked = needsLogin && !signedIn;
      const a = el('a', 'tile' + (locked ? ' locked' : ''), icon(id), el('span', 'lbl', label));
      a.href = locked ? 'index.html#words' : href;
      if (locked) { const l = icon('lock'); l.className = 'lock'; a.append(l); a.title = 'Нужен вход'; a.onclick = (e) => { e.preventDefault(); KalimaWhy(id); }; }
      box.append(a);
    }
  }

  // ---------- Продолжить ----------
  function cont() {
    const box = $('continue'); box.innerHTML = '';
    const rows = [];
    const LESSONS = 48; // сколько уроков в muallim/book.json (сверяет тест)
    const count = Object.keys(LS('muallimDone', {})).filter((k) => !k.startsWith('test-')).length;
    const last = LS('muallimLast', '');
    if (signedIn && (count || last)) {
      const pct = Math.min(100, Math.round((count / LESSONS) * 100));
      const bar = el('div', 'prog', el('i')); bar.firstChild.style.width = `${pct}%`;
      const r = el('a', 'cRow', icon('muallim'), el('div', 'txt', el('b', '', 'Муаллим сани'), el('span', '', count >= LESSONS ? 'Курс завершён' : `Пройдено уроков: ${count} из ${LESSONS}`), bar), el('span', 'pct', `${pct}%`));
      r.href = 'muallim.html'; rows.push(r);
    }
    const page = LS('quran:page', 0);
    if (page > 1) {
      const r = el('a', 'cRow', icon('quran'), el('div', 'txt', el('b', '', 'Коран'), el('span', '', `Страница ${page} из 604`)), icon('chevron-right'));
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
    const sub = done === list.length ? 'Прочитаны. Да примет Аллах!' : done ? `Прочитано ${done} из ${list.length}` : `${list.length} ${plural(list.length, 'зикр', 'зикра', 'зикров')} со звуком`;
    const r = el('a', 'cRow', icon(p.t === 'm' ? 'azkar' : 'moon'),
      el('div', 'txt', el('b', '', name), el('span', '', sub), done ? bar : null), icon('chevron-right'));
    r.href = `azkar.html?t=${p.t}`;
    const sr = el('a', 'cRow', icon('prayer'), el('div', 'txt', el('b', '', 'Как совершать намаз'), el('span', '', 'Омовение и намаз')), icon('chevron-right'));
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
      const a = el('a', 'ayah', icon('quotes'), el('div', 'cap', 'Аят дня'), ar, x.r ? el('p', 'ru', x.r) : null, el('div', 'ref', `${x.name}, ${x.a}`), x.r ? el('div', 'src', 'Перевод: Руввад, QuranEnc.com, версия 1.0.1') : null);
      a.href = 'quran.html';
      a.onclick = () => { try { localStorage.setItem('quran:page', JSON.stringify(x.page)); } catch { /* приватный режим */ } };
      box.innerHTML = ''; box.append(a);
    } catch { box.innerHTML = ''; }
  }

  // ---------- Настройки: кнопка с человечком вверху ----------
  function account() {
    const box = $('acc');
    if (signedIn) {
      const mail = T.session?.()?.email;
      const b = el('button', 'pill light', 'Выйти из аккаунта');
      b.onclick = async () => { const ask = T.signOutAsk?.(); if (ask && !confirm(ask)) return; try { await T.signOut(); } catch { /* всё равно выходим */ } location.reload(); };
      box.replaceChildren(el('p', '', mail ? `Аккаунт: ${mail}` : 'Аккаунт'), b);
    } else {
      const a = el('a', 'pill', 'Войти по почте'); a.href = 'index.html#words';
      box.replaceChildren(el('p', '', 'Аккаунт'), a);
    }
  }

  const settings = $('settings');
  $('me').onclick = () => settings.showModal();
  $('setX').onclick = () => settings.close();
  settings.onclick = (e) => { if (e.target === settings) settings.close(); }; // нажали мимо окна

  // Тема: светлая, тёмная или как в телефоне.
  function theme() {
    const seg = el('div', 'themeSeg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Тема');
    for (const [v, label, ic] of [['light', 'Светлая', 'sun'], ['dark', 'Тёмная', 'moon'], ['auto', 'Авто', 'settings']]) {
      const b = el('button', '', label); b.insertAdjacentHTML('afterbegin', KalimaIcons.svg(ic));
      b.setAttribute('aria-pressed', KalimaTheme.get() === v);
      b.onclick = () => { KalimaTheme.set(v); theme(); };
      seg.append(b);
    }
    $('theme').replaceChildren(el('p', '', 'Оформление'), seg);
  }

  // ---------- Новое: ответы и сообщения учителя, у учителя - работы, у руководителя - CRM ----------
  const N = window.KalimaNotify;
  let titles = null, newsSeq = 0;
  const link = (ic, title, text, href) => {
    const r = el('a', 'cRow', icon(ic), el('div', 'txt', el('b', '', title), text ? el('span', '', text) : null), icon('chevron-right'));
    r.href = href; return r;
  };
  async function drawNews(me) {
    const my = ++newsSeq, rows = [], n = me?.news || {};
    if (N.isStaff(me)) {
      const text = [n.waiting && `Ждут проверки: ${n.waiting}`, n.asks && `написали: ${n.asks}`].filter(Boolean).join(' · ') || 'Всё проверено';
      rows.push(link('muallim', 'Уроки учеников', text, !n.waiting && n.asks ? 'teacher.html#people' : 'teacher.html'));
      if (me.role === 'owner') rows.push(link('people', 'CRM', 'Клиенты, ученики, цифры', 'crm.html'));
    } else if (me) {
      if (n.messages) rows.push(link('bell', 'Сообщение от учителя', `Новых: ${n.messages}. Нажмите, чтобы прочитать`, 'muallim.html#teacher'));
      if (n.replies?.length && !titles) {
        try { titles = Object.fromEntries((await (await fetch('muallim/book.json')).json()).lessons.map((l) => [l.id, l.title])); } catch { titles = null; }
        if (my !== newsSeq) return;
      }
      for (const r of (n.replies || []).slice(0, 4)) {
        rows.push(link('muallim', r.status === 'ok' ? 'Учитель принял урок' : 'Учитель просит исправить', `\u2068${titles?.[r.lesson] || r.lesson}\u2069`, `${r.course}.html#${encodeURIComponent(r.lesson)}`));
      }
    }
    const offer = N.offer(me), box = $('news');
    box.replaceChildren(...(rows.length ? [el('div', 'card list', ...rows)] : []), ...(offer ? [offer] : []));
  }
  function news() {
    if (!signedIn || !N || !$('news')) return;
    if (!$('news').children.length) drawNews(N.cached());
    N.check().then(drawNews);
  }

  function render() { news(); dateLine(); prayer(); azkar(); tiles(); cont(); words(); account(); }
  render(); theme(); ayah();
  setInterval(prayer, 30000);
  setInterval(() => { if (!document.hidden) news(); }, 120000);
  addEventListener('kalima-push', news);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
