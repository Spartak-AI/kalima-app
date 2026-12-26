// Kalima - страница «Карточки»: коллекции, корни, повторение (Карточки / Тест / Написать).
const C = KalimaCards;
const LOGIN_CODES = ['signed_out', 'device_removed', 'no_access', 'expired'];
const KEYBOARD = 'ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي ة ى ء أ إ آ ؤ ئ'.split(' ');
// Огласовки — для режима «Строго, с огласовками». На кнопке — с татвилем, чтобы знак был виден.
const HARAKAT_KEYS = ['َ', 'ُ', 'ِ', 'ْ', 'ّ', 'ً', 'ٌ', 'ٍ'];

const state = {
  collections: [], cards: [],
  view: 'all', // 'all' | 'none' | id коллекции
  byRoot: false, query: '', selected: new Set(),
  mergeOpen: false,
  loading: true, error: null,
  review: null, open: null, // { setup } или { queue, pos, done, mode, ... }
  strict: false,
  level: 'all', // фильтр внутри книги на сайте: 'all' | 'new' | 'learning' | 'known'
};

// ---------- Общее ----------

const $ = (id) => document.getElementById(id);

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(3)) if (kid != null && kid !== '' && kid !== false) el.append(kid);
  return el;
}
const ar = (t, cls = '') => h('span', { class: `ar ${cls}`, dir: 'rtl' }, t);

async function send(msg) {
  let res;
  try { res = await KalimaTransport.send(msg); } catch { res = null; }
  if (!res) throw Object.assign(new Error('Расширение обновилось. Обновите страницу (F5).'), { code: '' });
  if (!res.ok) throw Object.assign(new Error(res.error || 'Ошибка.'), { code: res.code || '' });
  return res.data;
}

let toastTimer = 0;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}

function fail(e) {
  if (LOGIN_CODES.includes(e?.code)) { state.error = e; render(); return; }
  toast(e?.message || 'Ошибка.');
}

function speak(text) {
  if (!window.speechSynthesis || !text) return;
  const u = new SpeechSynthesisUtterance(KalimaCards.speechForm(text));
  u.lang = 'ar-SA';
  const v = speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith('ar'));
  if (v) u.voice = v;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
const sayBtn = (text) => {
  const b = h('button', { class: 'say', title: 'Озвучить', onclick: (e) => { e.stopPropagation(); speak(text); } });
  if (self.KalimaIcons) b.innerHTML = KalimaIcons.svg('sound'); else b.textContent = '🔊';
  return b;
};

const translationOf = (c) => C.cardText(c, 'ar').answer || '';
const isDue = (c, now) => Date.parse(c.due_ar) <= now || Date.parse(c.due_ru) <= now;
const sourceLabel = (c) => {
  const col = state.collections.find((x) => x.id === c.collection_id);
  return col?.name || c.source_title || '';
};

// Сколько карточек ждут повторения (хотя бы в одном направлении).
function dueCount(pred = () => true, now = Date.now()) {
  let n = 0;
  for (const c of state.cards) if (pred(c) && isDue(c, now)) n++;
  return n;
}

// ---------- Загрузка ----------

// На сайте последний список слов хранится на телефоне (только для этой почты): «Слова» открываются сразу,
// а свежий список с сервера приходит следом. «Загрузка…» - только когда показать нечего.
const CACHE_KEY = 'kalimaCardsCache';
const cacheOwner = () => { try { return (SITE && KalimaTransport.session?.()?.email) || ''; } catch { return ''; } };
function readCache() {
  const who = cacheOwner();
  if (!who) return null;
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); return c && c.email === who ? c.data : null; } catch { return null; }
}
function writeCache(data) {
  const who = cacheOwner();
  if (!who) return;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ email: who, data })); } catch { /* места нет - просто без кэша */ }
}
function applyData(data) {
  state.collections = data.collections || [];
  state.cards = data.cards || [];
  if (state.view !== 'all' && state.view !== 'none' && state.view !== 'shelf' && !state.collections.some((c) => c.id === state.view)) state.view = SITE ? 'shelf' : 'all';
}

async function load() {
  let shown = state.cards.length > 0 || state.collections.length > 0;
  if (!shown) {
    const cached = readCache();
    if (cached) { applyData(cached); state.error = null; state.loading = false; render(); shown = true; }
    else { state.loading = true; render(); }
  }
  try {
    const data = await send({ type: 'cardsAll' });
    applyData(data);
    writeCache(data);
    state.error = null;
  } catch (e) {
    // Нет связи, но список уже на экране - оставляем его; вход нужен - показываем вход.
    if (!shown || LOGIN_CODES.includes(e.code)) state.error = e;
  }
  state.loading = false;
  if (!state.review) render();
}

// ---------- Отрисовка ----------

function render() {
  const app = $('app');
  document.body.classList.toggle('reviewing', !!state.review);
  if (state.loading) return app.replaceChildren(h('div', { class: 'empty' }, 'Загрузка…'));
  if (state.error) return app.replaceChildren(loginView(state.error));
  app.replaceChildren(...[state.review ? reviewView() : libraryView()].flat(3).filter(Boolean));
}

function loginView(e) {
  const login = LOGIN_CODES.includes(e.code);
  return h('div', { class: 'review' }, h('div', { class: 'panel', style: 'text-align:center' },
    h('p', {}, e.message || 'Ошибка.'),
    login
      ? h('button', { class: 'primary', onclick: () => send({ type: 'openOptions' }).catch(() => {}) }, 'Войти в Kalima')
      : h('button', { onclick: load }, 'Попробовать ещё раз'),
    login ? h('p', { class: 'hint' }, 'После входа обновите эту страницу.') : null));
}

function visibleCards() {
  let list = state.cards;
  if (state.view === 'none') list = list.filter((c) => !c.collection_id);
  else if (state.view !== 'all') list = list.filter((c) => c.collection_id === state.view);
  if (SITE && state.level !== 'all') list = list.filter((c) => cardLevel(c) === state.level);
  const q = state.query.trim();
  if (q) {
    const qa = C.normalizeKey(q), ql = q.toLowerCase(), qr = C.rootKey(q);
    list = list.filter((c) => (qa && C.normalizeKey(c.front).includes(qa))
      || translationOf(c).toLowerCase().includes(ql)
      || (qr && c.root && C.rootKey(c.root).includes(qr))
      || (qa && c.data?.lemma && C.normalizeKey(c.data.lemma).includes(qa))
      || (qa && c.data?.plural && C.normalizeKey(c.data.plural).includes(qa)));
  }
  return list.slice().reverse(); // новые сверху
}

function libraryView() {
  // Для новой Главной (home.html): сколько слов ждёт повторения - она сама карточки не загружает.
  if (SITE) try { localStorage.setItem('kalimaDue', JSON.stringify({ n: dueCount(), total: state.cards.length, at: Date.now() })); } catch { /* приватный режим */ }
  if (SITE) return siteTab() === 'words' ? wordsView() : homeView();
  return [todayBanner(), h('div', { class: 'layout' }, sideView(), h('section', { class: 'panel' }, listView()))];
}

// ---------- Сайт (телефон): вкладки «Главная» и «Слова» внизу экрана ----------
const SITE = !!document.querySelector('meta[name="kalima-site"]');
const siteTab = () => (location.hash === '#words' ? 'words' : 'home');
if (SITE) state.view = 'shelf';
// Общий уровень слова по двум направлениям: оба «выучено» - выучено, оба новые - новое, иначе - учу.
function cardLevel(c) {
  const a = C.level(c.sched?.ar), b = C.level(c.sched?.ru);
  return a === b ? a : (a === 'new' && b === 'new' ? 'new' : 'learning');
}
if (SITE) addEventListener('hashchange', () => { if (!state.review) render(); });

function greeting() {
  const hr = new Date().getHours();
  return hr < 5 ? 'Доброй ночи' : hr < 12 ? 'Доброе утро' : hr < 18 ? 'Добрый день' : 'Добрый вечер';
}
const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};
function openWords(view) {
  state.view = view; state.selected.clear(); state.mergeOpen = false; state.query = ''; state.level = 'all'; state.open = null;
  if (location.hash !== '#words') location.hash = '#words'; else render();
}

// Время намаза на Главной: следующий намаз, нажатие открывает страницу намаза (namaz.html).
function prayerCard() {
  const P = window.KalimaPrayer;
  if (!P) return null;
  let s = null;
  try { s = JSON.parse(localStorage.getItem('kalima-prayer')); } catch { /* нет настроек */ }
  const go = () => { location.href = 'namaz.html'; };
  if (!s || !s.tz) {
    return h('button', { class: 'hPray', onclick: go },
      h('span', { class: 'pName' }, 'Время намаза'), h('span', { class: 'pSub' }, 'Выбрать город ›'));
  }
  const { date, times } = P.forDay(s);
  const order = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  let next = order.find((k) => times[k] > date.min), at = next ? times[next] : P.forDay(s, new Date(), 1).times.fajr + 1440;
  if (!next) next = 'fajr';
  const m = at - date.min, left = m >= 60 ? `через ${Math.floor(m / 60)} ч ${m % 60} мин` : `через ${m} мин`;
  return h('button', { class: 'hPray', onclick: go },
    h('span', { class: 'pName' }, `${P.NAMES[next]} · ${P.hhmm(at)}`),
    h('span', { class: 'pSub' }, `${left} · ${s.city} ›`));
}

function homeView() {
  const n = dueCount();
  const today = !state.cards.length
    ? h('div', { class: 'hToday' }, h('div', { class: 'cap' }, 'Начало'),
      h('p', { class: 'note' }, 'Карточек пока нет. Сохраняйте слова в расширении Kalima или в разделе «Читать» — они появятся здесь.'))
    : n
      ? h('div', { class: 'hToday' }, h('div', { class: 'cap' }, 'На сегодня'),
        h('div', { class: 'big' }, h('span', { class: 'num' }, String(n)), h('span', { class: 'lbl' }, `${plural(n, 'слово', 'слова', 'слов')} для повторения`)),
        h('button', { class: 'go', onclick: () => openSetup({ scope: 'all' }) }, 'Начать повторение'))
      : h('div', { class: 'hToday done' }, h('div', { class: 'cap' }, 'На сегодня'),
        h('div', { class: 'big' }, h('span', { class: 'num' }, '✓'), h('span', { class: 'lbl' }, 'всё повторено')),
        h('p', { class: 'note' }, 'Следующие карточки придут по расписанию.'),
        h('button', { class: 'go ghost', onclick: () => openSetup({ scope: 'all' }) }, 'Повторить ещё'));
  const count = (pred) => state.cards.filter(pred).length;
  const row = (view, name, cnt, due) => h('button', { class: 'hColl', onclick: () => openWords(view) },
    h('span', { class: 'ico' }),
    h('span', { class: 'name', dir: 'auto' }, name),
    due ? h('span', { class: 'due', title: 'К повторению' }, String(due)) : null,
    h('span', { class: 'n' }, String(cnt)));
  const noneN = count((c) => !c.collection_id);
  return h('div', { class: 'home' },
    h('header', { class: 'hHead' },
      h('div', {}, h('div', { class: 'hi' }, greeting()), h('h1', {}, 'Kalima')),
      h('span', { class: 'ar logo' }, 'كَلِمَة')),
    prayerCard(),
    today,
    h('h2', { class: 'hSec' }, 'Мои коллекции'),
    h('div', { class: 'hList' },
      row('all', 'Все карточки', state.cards.length, 0),
      state.collections.map((c) => row(c.id, c.name, count((x) => x.collection_id === c.id), dueCount((x) => x.collection_id === c.id))),
      noneN ? row('none', 'Без коллекции', noneN, dueCount((x) => !x.collection_id)) : null),
    h('button', { class: 'hNew', onclick: createCollection }, '+ Новая коллекция'),
    h('div', { class: 'hFoot' }, h('button', { class: 'link', onclick: () => document.getElementById('signOut')?.click() }, 'Выйти из аккаунта')));
}

// «Слова» на сайте: сначала полка книг (коллекций), внутри книги - её слова с фильтром «Новые · Учу · Выучено».
function wordsView() {
  if (state.view === 'shelf') return shelfView();
  const current = state.collections.find((c) => c.id === state.view);
  const title = current ? current.name : state.view === 'none' ? 'Прочее' : 'Все слова';
  const inView = (c) => state.view === 'all' || (state.view === 'none' ? !c.collection_id : c.collection_id === state.view);
  const mine = state.cards.filter(inView);
  const due = dueCount(inView);
  const actions = current ? h('div', { class: 'collActions' },
    h('button', { class: 'link', onclick: () => renameCollection(current) }, 'Переименовать'),
    state.collections.length > 1 ? h('button', { class: 'link', onclick: () => { state.mergeOpen = !state.mergeOpen; render(); } }, 'Объединить с…') : null,
    h('button', { class: 'link', onclick: () => deleteCollection(current) }, 'Удалить')) : null;
  const lv = (k, label) => {
    const n = k === 'all' ? mine.length : mine.filter((c) => cardLevel(c) === k).length;
    return h('button', { class: `lvl${state.level === k ? ' on' : ''}`, disabled: !n && k !== 'all',
      onclick: () => { state.level = k; state.selected.clear(); render(); } }, `${label} ${n}`);
  };
  return h('div', { class: 'words inBook' },
    h('button', { class: 'wBack', onclick: () => openWords('shelf') }, '‹ Все книги'),
    h('header', { class: 'wHead' }, h('h1', { dir: 'auto' }, title),
      mine.length ? h('button', { class: 'wPlay', onclick: () => openSetup({ scope: state.view === 'all' ? 'all' : 'current' }) },
        due ? `Повторить · ${due}` : 'Повторить') : null),
    actions, state.mergeOpen && current ? mergeBox(current) : null,
    h('div', { class: 'lvls' }, lv('all', 'Все'), lv('new', 'Новые'), lv('learning', 'Учу'), lv('known', 'Выучено')),
    h('label', { class: 'check wRoot' },
      h('input', { type: 'checkbox', checked: state.byRoot, onchange: (e) => { state.byRoot = e.target.checked; render(); } }), 'По корням'),
    h('section', { class: 'panel' }, listView()));
}

function shelfView() {
  const due = dueCount();
  const book = (view, name, pred) => {
    const list = state.cards.filter(pred);
    if (!list.length && view === 'none') return null;
    const d = dueCount(pred), known = list.filter((c) => cardLevel(c) === 'known').length;
    const pct = list.length ? Math.round((known / list.length) * 100) : 0;
    return h('button', { class: 'book', onclick: () => openWords(view) },
      h('span', { class: 'bName', dir: 'auto' }, name),
      h('span', { class: 'bSub' }, `${list.length} ${plural(list.length, 'слово', 'слова', 'слов')}`,
        list.length ? (d ? h('b', {}, ` · ${d} ${plural(d, 'ждёт', 'ждут', 'ждут')} повторения`) : ' · всё повторено ✓') : ''),
      list.length ? h('span', { class: 'bBar', title: `Выучено: ${known} из ${list.length}` }, h('i', { style: `width:${pct}%` })) : null,
      h('span', { class: 'bGo' }, '›'));
  };
  // Книги, где есть что повторить, - выше; дальше - по числу слов.
  const cols = state.collections.slice().sort((x, y) =>
    dueCount((c) => c.collection_id === y.id) - dueCount((c) => c.collection_id === x.id)
    || state.cards.filter((c) => c.collection_id === y.id).length - state.cards.filter((c) => c.collection_id === x.id).length);
  return h('div', { class: 'words shelf' },
    h('header', { class: 'wHead' }, h('h1', {}, 'Слова'),
      state.cards.length ? h('button', { class: 'wPlay', onclick: () => openSetup({ scope: 'all' }) }, due ? `Повторить · ${due}` : 'Повторить') : null),
    !state.cards.length ? h('div', { class: 'empty' }, 'Слов пока нет. Сохраняйте слова в разделе «Читать» или в расширении Kalima - они появятся здесь по книгам.') : [
      h('div', { class: 'books' },
        cols.map((c) => book(c.id, c.name, (x) => x.collection_id === c.id)),
        book('none', 'Прочее', (x) => !x.collection_id)),
      h('button', { class: 'allWords', onclick: () => openWords('all') }, `Все слова · ${state.cards.length}`, h('span', {}, '›')),
      h('button', { class: 'hNew', onclick: createCollection }, '+ Новая книга или подборка'),
    ]);
}

function todayBanner() {
  if (!state.cards.length) return null;
  const n = dueCount();
  if (!n) {
    return h('div', { class: 'today done' }, h('div', { class: 'inner' },
      h('div', { class: 'num' }, '✓'),
      h('div', { class: 'txt' }, h('b', {}, 'На сегодня всё повторено'), 'Следующие карточки придут по расписанию. Можно повторить выбранные или целую коллекцию — кнопка ▶.')));
  }
  return h('div', { class: 'today' }, h('div', { class: 'inner' },
    h('div', { class: 'num' }, String(n)),
    h('div', { class: 'txt' }, h('b', {}, 'Сегодня к повторению'), 'Новые и те, у которых подошёл срок'),
    h('button', { onclick: () => openSetup({ scope: 'all' }) }, 'Повторить')));
}

function sideView() {
  const count = (pred) => state.cards.filter(pred).length;
  const inView = (view) => (c) => view === 'all' || (view === 'none' ? !c.collection_id : c.collection_id === view);
  const item = (view, name, n) => {
    const due = view === 'all' ? 0 : dueCount(inView(view));
    return h('div', {
      class: `coll${state.view === view ? ' active' : ''}`,
      onclick: () => { state.view = view; state.selected.clear(); state.mergeOpen = false; render(); },
    }, h('span', { class: 'name', title: name }, name),
    due ? h('span', { class: 'due', title: 'К повторению' }, String(due)) : null,
    h('span', { class: 'n' }, String(n)),
    n ? h('button', {
      class: 'play', title: 'Повторить эту коллекцию',
      onclick: (e) => { e.stopPropagation(); state.view = view; state.selected.clear(); openSetup({ scope: view === 'all' ? 'all' : 'current' }); },
    }, '▶') : null);
  };

  const current = state.collections.find((c) => c.id === state.view);
  const actions = current ? [
    h('div', { class: 'collActions' },
      h('button', { class: 'link', onclick: () => renameCollection(current) }, 'Переименовать'),
      state.collections.length > 1 ? h('button', { class: 'link', onclick: () => { state.mergeOpen = !state.mergeOpen; render(); } }, 'Объединить с…') : null,
      h('button', { class: 'link', onclick: () => deleteCollection(current) }, 'Удалить')),
    state.mergeOpen ? mergeBox(current) : null,
  ] : [];

  return h('aside', { class: 'side' },
    h('h3', {}, 'Коллекции'),
    item('all', 'Все карточки', state.cards.length),
    state.collections.map((c) => [item(c.id, c.name, count((x) => x.collection_id === c.id)), state.view === c.id ? actions : null]),
    count((x) => !x.collection_id) ? item('none', 'Без коллекции', count((x) => !x.collection_id)) : null,
    h('div', { class: 'sideFoot' },
      h('button', { onclick: createCollection }, '+ Новая коллекция'),
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: state.byRoot, onchange: (e) => { state.byRoot = e.target.checked; render(); } }),
        'По корням')));
}

function mergeBox(current) {
  const select = h('select', {}, state.collections.filter((c) => c.id !== current.id)
    .map((c) => h('option', { value: c.id }, c.name)));
  return h('div', { class: 'merge' }, select,
    h('button', { onclick: () => mergeCollection(current, select.value) }, 'OK'));
}

function listView() {
  const cards = visibleCards();
  const search = h('input', {
    type: 'search', placeholder: 'Поиск: арабское слово, перевод или корень', value: state.query,
    oninput: (e) => { state.query = e.target.value; state.selected.clear(); rerenderList(); },
  });
  const tools = h('div', { class: 'tools' }, search);
  const box = h('div', { id: 'list' }, listBody(cards));
  return [tools, box];
}

function rerenderList() {
  const box = $('list');
  if (box) box.replaceChildren(...[].concat(listBody(visibleCards())).flat(3).filter(Boolean));
}

function listBody(cards) {
  if (!state.cards.length) {
    return h('div', { class: 'empty' }, 'Карточек пока нет. Нажмите ☆ в окошке перевода на любом сайте или в PDF — слово появится здесь.');
  }
  if (!cards.length) return h('div', { class: 'empty' }, 'Ничего не найдено.');
  const sel = selectionBar(cards);
  if (!state.byRoot) return [sel, cards.map(cardRow)];
  const groups = new Map();
  for (const c of cards) {
    const k = C.rootKey(c.root); // «ك ت ب» и «ك-ت-ب» — одна группа
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  const sorted = [...groups.entries()].sort((a, b) => (!a[0]) - (!b[0]) || b[1].length - a[1].length);
  return [sel, sorted.map(([k, list]) => [
    h('div', { class: 'group' }, k ? ar([...k].join(' ')) : h('b', {}, 'Без корня'), h('span', { class: 'n' }, `${list.length}`)),
    list.map(cardRow),
  ])];
}

function selectionBar(cards) {
  // Только видимые сейчас: скрытые поиском карточки не должны удаляться «вслепую».
  const visible = new Set(cards.map((c) => c.id));
  const ids = [...state.selected].filter((id) => visible.has(id));
  const allOn = cards.length && cards.every((c) => state.selected.has(c.id));
  const toggleAll = h('label', { class: 'check' }, h('input', {
    type: 'checkbox', checked: allOn,
    onchange: (e) => { for (const c of cards) e.target.checked ? state.selected.add(c.id) : state.selected.delete(c.id); rerenderList(); },
  }), ids.length ? `Выбрано: ${ids.length}` : 'Выбрать все');
  if (!ids.length) return h('div', { class: 'tools' }, toggleAll);
  const target = h('select', {},
    h('option', { value: '' }, 'Перенести в…'),
    state.collections.map((c) => h('option', { value: c.id }, c.name)),
    h('option', { value: '__none' }, 'Без коллекции'));
  target.addEventListener('change', () => {
    if (!target.value) return;
    moveCards(ids, target.value === '__none' ? null : target.value);
  });
  return h('div', { class: 'selbar' }, toggleAll, target,
    h('button', { onclick: () => removeCards(ids) }, 'Удалить'),
    h('button', { class: 'primary', onclick: () => openSetup({ scope: 'selected', ids }) }, `▶ Повторить выбранные (${ids.length})`));
}

function cardRow(c) {
  const tr = translationOf(c);
  const open = state.open === c.id;
  return h('div', {
    class: `card${open ? ' opened' : ''}`, title: open ? '' : 'Нажмите, чтобы открыть',
    onclick: (e) => {
      if (e.target.closest('input, button, select, a')) return;
      state.open = open ? null : c.id; libEx.full = false; rerenderList();
    },
  },
    h('input', {
      type: 'checkbox', checked: state.selected.has(c.id),
      onchange: (e) => { e.target.checked ? state.selected.add(c.id) : state.selected.delete(c.id); rerenderList(); },
    }),
    h('div', {},
      h('div', { class: 'tr' }, tr || '—', c.kind === 'phrase' ? h('span', { class: 'meta' }, ' · фраза') : null),
      SITE
        ? h('div', { class: 'meta' }, [c.root ? `корень ${c.root}` : '', state.view === 'all' ? sourceLabel(c) : ''].filter(Boolean).join(' · '),
          h('span', { class: `pill ${cardLevel(c)}`, title: `Узнаю: ${LEVEL_TEXT[C.level(c.sched?.ar)]}, вспоминаю: ${LEVEL_TEXT[C.level(c.sched?.ru)]}` }, LEVEL_TEXT[cardLevel(c)]))
        : h('div', { class: 'meta' }, [c.root ? `корень ${c.root}` : '', sourceLabel(c)].filter(Boolean).join(' · ')),
      SITE ? null : h('div', { class: 'pills' }, pill('узнаю', c.sched?.ar, 'Арабский → русский'), pill('вспоминаю', c.sched?.ru, 'Русский → арабский'))),
    h('div', { class: 'frontBox' }, ar(c.front, 'front'), c.data?.plural ? h('div', { class: 'pl' }, 'мн. ', ar(c.data.plural)) : null),
    sayBtn(c.front),
    open ? openedBlock(c) : null);
}

// Раскрытая карточка в списке: всё, что видно на обороте при повторении.
const libEx = { full: false };
function openedBlock(c) {
  const d = c.data || {};
  return h('div', { class: 'open' },
    d.context_meaning ? h('div', { class: 'sub' }, d.context_meaning) : null,
    c.kind === 'phrase' && d.literal ? h('div', { class: 'sub' }, `Дословно: ${d.literal}`) : null,
    detailsBlock(c), exampleBlock(c, libEx, rerenderList),
    c.kind === 'phrase' && c.sentence && c.sentence !== c.front ? h('div', { class: 'example', dir: 'rtl' }, c.sentence) : null,
    h('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:12px' },
      h('button', { class: 'primary', onclick: () => openSetup({ scope: 'selected', ids: [c.id] }) }, '▶ Повторить это слово'),
      c.source_url ? h('a', { href: c.source_url, target: '_blank', rel: 'noopener', style: 'align-self:center' }, 'Открыть источник') : null,
      h('button', { onclick: () => removeCards([c.id]) }, 'Удалить')));
}

const LEVEL_TEXT = { new: 'новое', learning: 'учу', known: 'выучено' };
function pill(label, sched, dirName) {
  const lv = C.level(sched);
  return h('span', { class: `pill ${lv}`, title: `${dirName}: ${LEVEL_TEXT[lv]}` }, `${label} · ${LEVEL_TEXT[lv]}`);
}

// ---------- Действия с карточками и коллекциями ----------

async function act(fn, okText) {
  try {
    await fn();
    if (okText) toast(okText);
  } catch (e) { fail(e); }
  await load();
}

function createCollection() {
  const name = prompt('Название новой коллекции:');
  if (!name?.trim()) return;
  act(async () => {
    const col = await send({ type: 'collectionCreate', name: name.trim() });
    state.view = col.id;
  });
}

function renameCollection(col) {
  const name = prompt('Новое название коллекции:', col.name);
  if (!name?.trim() || name.trim() === col.name) return;
  act(() => send({ type: 'collectionRename', id: col.id, name: name.trim() }));
}

function deleteCollection(col) {
  if (!confirm(`Удалить коллекцию «${col.name}»? Карточки не удалятся — они перейдут в «Без коллекции».`)) return;
  state.view = SITE ? 'shelf' : 'all';
  act(() => send({ type: 'collectionDelete', id: col.id }), 'Коллекция удалена.');
}

function mergeCollection(from, toId) {
  const to = state.collections.find((c) => c.id === toId);
  if (!to || !confirm(`Перенести все карточки из «${from.name}» в «${to.name}» и удалить «${from.name}»?`)) return;
  state.mergeOpen = false;
  state.view = to.id;
  act(() => send({ type: 'collectionMerge', from: from.id, to: to.id }), 'Коллекции объединены.');
}

function moveCards(ids, collectionId) {
  state.selected.clear();
  act(() => send({ type: 'cardsMove', ids, collection_id: collectionId }), `Перенесено: ${ids.length}`);
}

function removeCards(ids) {
  if (!confirm(`Удалить карточки (${ids.length})? Их прогресс тоже удалится.`)) return;
  state.selected.clear();
  // По 6 одновременно: сотня карточек — секунды, а не минуты.
  act(() => C.runLimited(ids, 6, (id) => send({ type: 'cardRemove', id })), `Удалено: ${ids.length}`);
}

// ---------- Повторение ----------

const MODES = [['flip', 'Карточки'], ['test', 'Тест'], ['write', 'Написать']];
const DIRS = [['ar', 'Арабский → русский'], ['ru', 'Русский → арабский'], ['mix', 'Вперемешку']];

function savedChoice() {
  try { return { mode: 'flip', dir: 'ar', ...JSON.parse(localStorage.kalimaReview || '{}') }; }
  catch { return { mode: 'flip', dir: 'ar' }; }
}

// scope: 'all' — всё на сегодня; 'current' — открытая коллекция; 'selected' — отмеченные карточки (без учёта срока).
function openSetup(opts = {}) {
  const scope = opts.scope || (state.view !== 'all' && state.view !== 'shelf' ? 'current' : 'all');
  state.review = { setup: true, ...savedChoice(), scope, ids: opts.ids || null };
  render();
  scrollTo(0, 0);
}

function chips(list, value, onPick) {
  return h('div', { class: 'group2' }, list.map(([v, label]) =>
    h('button', { class: `chip${v === value ? ' on' : ''}`, onclick: () => onPick(v) }, label)));
}

function scopeId(scope) {
  if (scope !== 'current') return undefined;
  return state.view === 'none' ? null : state.view;
}

function reviewView() {
  const r = state.review;
  if (r.setup) return setupView(r);
  if (r.pos >= r.queue.length) return finishView(r);
  const item = r.queue[r.pos];
  const pct = Math.round((r.pos / r.queue.length) * 100);
  const top = h('div', { class: 'topline' },
    h('span', {}, `${r.pos + 1} из ${r.queue.length}`),
    h('div', { class: 'track' }, h('i', { style: `width:${pct}%` })),
    h('button', { class: 'link', onclick: endReview }, 'Закончить'));
  const body = r.mode === 'test' ? testView(r, item) : r.mode === 'write' ? writeView(r, item) : flipView(r, item);
  const dirName = item.dir === 'ar' ? 'Арабский → русский' : 'Русский → арабский';
  const flash = h('div', { class: 'flash' }, h('div', { class: 'dirtag' }, dirName), body);
  if (r.mode !== 'flip') return h('div', { class: 'review' }, top, flash);
  swipeable(flash, {
    left: () => grade(0),
    right: () => grade(2),
    tap: () => { if (!r.shown) { r.shown = true; render(); } },
  });
  return h('div', { class: 'review' }, top, flash,
    h('div', { class: 'swipeHint' }, '← не помню', h('span', {}, r.shown ? '' : 'нажмите — ответ'), 'помню →'));
}

// Свайп карточки (пальцем или мышью): вправо — «Помню», влево — «Не помню», нажатие — перевернуть.
function swipeable(el, { left, right, tap }) {
  let x0 = null, y0 = 0, dx = 0, id = null, horiz = null;
  el.style.touchAction = 'pan-y'; // вертикально страница прокручивается как обычно
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.target.closest('button, a, input, textarea, select')) return;
    x0 = e.clientX; y0 = e.clientY; dx = 0; horiz = null; id = e.pointerId;
  });
  el.addEventListener('pointermove', (e) => {
    if (x0 == null || e.pointerId !== id) return;
    dx = e.clientX - x0;
    const dy = e.clientY - y0;
    if (horiz == null) {
      if (Math.abs(dx) + Math.abs(dy) < 8) return;
      horiz = Math.abs(dx) > Math.abs(dy);
      if (!horiz) { x0 = null; return; }
      el.setPointerCapture?.(id);
      getSelection()?.removeAllRanges();
    }
    el.style.transition = 'none';
    el.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
    el.dataset.swipe = dx > 50 ? 'right' : dx < -50 ? 'left' : '';
  });
  const end = (e) => {
    if (x0 == null || e.pointerId !== id) return;
    x0 = null;
    if (!horiz) {
      if (e.type === 'pointerup' && !getSelection()?.toString()) tap?.();
      return;
    }
    // Прерванный жест (браузер забрал палец себе) карточку не оценивает — только возвращает на место.
    const far = e.type === 'pointerup' && Math.abs(dx) > Math.min(110, el.offsetWidth * 0.28);
    if (far) {
      const dir = Math.sign(dx);
      el.style.transition = 'transform .2s ease-out, opacity .2s ease-out';
      el.style.transform = `translateX(${dir * el.offsetWidth * 1.2}px) rotate(${dir * 14}deg)`;
      el.style.opacity = '0';
      setTimeout(() => (dir > 0 ? right : left)(), 190);
    } else {
      el.style.transition = 'transform .2s ease-out';
      el.style.transform = '';
      el.dataset.swipe = '';
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

function setupView(r) {
  const current = state.view === 'none' ? 'Без коллекции' : state.collections.find((c) => c.id === state.view)?.name;
  const set = (k) => (v) => { r[k] = v; render(); };
  const scopes = [['all', 'Всё на сегодня']];
  if (current) scopes.push(['current', `Коллекция «${current}»`]);
  if (r.ids?.length) scopes.push(['selected', `Выбранные (${r.ids.length})`]);
  return h('div', { class: 'review' }, h('div', { class: 'panel opts' },
    h('h2', { style: 'margin:0' }, 'Повторение'),
    scopes.length > 1 ? [h('div', { class: 'label' }, 'Что повторять'), chips(scopes, r.scope, set('scope')),
      r.scope === 'selected' ? h('div', { class: 'hint', style: 'text-align:left;margin:0' }, 'Выбранные карточки идут все, даже если их срок ещё не подошёл.') : null] : null,
    h('div', { class: 'label' }, 'Режим'),
    chips(MODES, r.mode, set('mode')),
    r.mode === 'write'
      ? h('div', { class: 'hint', style: 'text-align:left;margin:0' }, 'Видите перевод — набираете слово по-арабски. Фразы в этом режиме не участвуют.')
      : [h('div', { class: 'label' }, 'Направление'), chips(DIRS, r.dir, set('dir'))],
    h('div', { class: 'actions', style: 'justify-content:flex-start' },
      h('button', { class: 'primary', onclick: startReview }, 'Начать'),
      h('button', { onclick: endReview }, 'Назад'))));
}

function startReview() {
  const r = state.review;
  localStorage.kalimaReview = JSON.stringify({ mode: r.mode, dir: r.dir });
  const onlyIds = r.scope === 'selected' && r.ids?.length ? r.ids : undefined;
  const queue = C.pickQueue(state.cards, { dir: r.dir, mode: r.mode, collectionId: scopeId(r.scope), now: Date.now(), onlyIds });
  state.review = { mode: r.mode, dir: r.dir, scope: r.scope, ids: r.ids, queue, pos: 0, done: 0, shown: false, answer: null, typed: '', full: false };
  render();
  focusWrite();
}

function endReview() {
  state.review = null;
  render();
}

function finishView(r) {
  const nothing = !r.queue.length;
  return h('div', { class: 'review' }, h('div', { class: 'panel', style: 'text-align:center' },
    h('h2', {}, nothing ? 'Сейчас нечего повторять' : `Готово: ${r.done}`),
    h('p', { class: 'hint' }, nothing
      ? (r.mode === 'write' ? 'Для «Написать» нужны сохранённые слова, у которых подошёл срок.' : 'Все карточки повторены — следующие придут по расписанию.')
      : 'Отличная работа. Следующие повторения придут по расписанию.'),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: endReview }, 'К карточкам'),
      h('button', { onclick: () => openSetup({ scope: r.scope, ids: r.ids }) }, 'Другой режим'))));
}

const AROUND = 3; // слов с каждой стороны: всего ~6–7 слов вокруг нужного

// Короткий отрывок вокруг слова, как оно стояло в тексте; весь пример — по кнопке.
function exampleBlock(card, r = state.review, redraw = render) {
  const s = (card.sentence || '').trim();
  if (!s || card.kind !== 'word') return null;
  const w = card.data?.word || '';
  const words = s.split(/\s+/);
  const wk = C.normalizeKey(w);
  const at = wk ? words.findIndex((x) => C.normalizeKey(x).includes(wk)) : -1;
  const long = words.length > AROUND * 2 + 2;
  const full = r?.full || !long || at < 0;
  const from = full ? 0 : Math.max(0, at - AROUND), to = full ? words.length : Math.min(words.length, at + AROUND + 1);
  const parts = [];
  if (from > 0) parts.push('… ');
  words.slice(from, to).forEach((x, i) => {
    if (i) parts.push(' ');
    parts.push(from + i === at ? h('mark', {}, x) : x);
  });
  if (to < words.length) parts.push(' …');
  return h('div', { class: 'example', dir: 'rtl' }, h('div', {}, parts),
    card.data?.translation && card.data?.lemma && card.data.translation !== card.data.lemma_translation
      ? h('div', { class: 'ru' }, `в тексте: ${card.data.translation}`) : null,
    full && card.data?.sentence_translation ? h('div', { class: 'ru' }, card.data.sentence_translation) : null,
    long && at >= 0 ? h('div', { class: 'more' }, h('button', { class: 'link', onclick: () => { r.full = !r.full; r.calm = true; redraw(); } },
      r.full ? 'Свернуть пример' : 'Весь пример')) : null);
}

function detailsBlock(card) {
  const d = card.data || {};
  const rows = [
    ['Корень', d.root ? [ar(d.root), d.root_meaning ? ` — ${d.root_meaning}` : ''] : ''],
    ['Начальная форма', d.lemma && d.lemma !== card.front ? [ar(d.lemma), d.lemma_translation ? ` — ${d.lemma_translation}` : ''] : ''],
    ['Часть речи', d.part_of_speech],
    ['Модель', d.pattern],
    ['Дословно', d.literal],
  ].filter(([, v]) => v && (!Array.isArray(v) || v[0]));
  if (!rows.length) return null;
  return h('div', { class: 'details' }, rows.map(([k, v]) => [h('div', { class: 'k' }, k), h('div', {}, v)]));
}

// Мн. ч. — под словом, мелко: учим пару «ед. ч. + мн. ч.» вместе.
const pluralLine = (card) => card.kind === 'word' && card.data?.plural
  ? h('div', { class: 'pl' }, 'мн. ч.: ', ar(card.data.plural)) : null;

function questionBlock(card, dir) {
  const t = C.cardText(card, dir);
  return h('div', { class: 'q' }, dir === 'ar'
    ? [h('div', {}, ar(t.question, 'big-ar')), pluralLine(card), h('div', {}, sayBtn(card.front))]
    : h('div', { class: 'big-ru' }, t.question || '—'));
}

function answerBlock(card, dir) {
  const t = C.cardText(card, dir);
  // calm — ответ уже показан, раскрываем подробности: без повторной анимации появления.
  return h('div', { class: `ans${state.review?.calm ? ' calm' : ''}` },
    dir === 'ar' ? h('div', { class: 'big-ru' }, t.answer || '—') : [h('div', {}, ar(t.answer, 'big-ar')), pluralLine(card), h('div', {}, sayBtn(card.front))],
    moreBlock(card));
}

// Оборот — только ответ; пояснение, разбор и пример — по кнопке «Подробнее» (учить, а не читать справку).
function moreBlock(card) {
  const r = state.review;
  const extra = [
    card.data?.context_meaning ? h('div', { class: 'sub' }, card.data.context_meaning) : null,
    detailsBlock(card), exampleBlock(card),
  ].filter(Boolean);
  if (!extra.length) return null;
  return [
    h('div', { class: 'more' }, h('button', { class: 'link', onclick: () => { r.more = !r.more; r.calm = true; render(); } },
      r.more ? 'Скрыть ▴' : 'Подробнее ▾')),
    r.more ? h('div', { class: 'moreBody' }, extra) : null,
  ];
}

function flipView(r, item) {
  const { card, dir } = item;
  if (!r.shown) {
    return [questionBlock(card, dir), h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: () => { r.shown = true; render(); } }, 'Показать ответ', h('small', {}, 'Пробел')))];
  }
  return [questionBlock(card, dir), answerBlock(card, dir), h('div', { class: 'grades' },
    h('button', { class: 'g0', onclick: () => grade(0) }, 'Не помню', h('small', {}, 'клавиша 1')),
    h('button', { class: 'g1', onclick: () => grade(1) }, 'С трудом', h('small', {}, 'клавиша 2')),
    h('button', { class: 'g2', onclick: () => grade(2) }, 'Помню', h('small', {}, 'клавиша 3')))];
}

function testView(r, item) {
  const { card, dir } = item;
  item.choices ??= C.makeChoices(card, state.cards, dir);
  if (!item.choices) {
    return [questionBlock(card, dir), h('div', { class: 'hint' }, 'Для теста нужно хотя бы 4 карточки с разными переводами.'),
      h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => { r.mode = 'flip'; r.shown = false; render(); } }, 'Перейти к режиму «Карточки»'))];
  }
  const right = C.cardText(card, dir).answer;
  const buttons = item.choices.map((ch) => h('button', {
    class: [dir === 'ru' ? 'ar' : '', r.answer != null && ch === right ? 'right' : '', r.answer === ch && ch !== right ? 'wrong' : ''].join(' '),
    dir: dir === 'ru' ? 'rtl' : null,
    disabled: r.answer != null,
    onclick: () => { r.answer = ch; render(); },
  }, ch));
  return [questionBlock(card, dir), h('div', { class: 'choices' }, buttons),
    r.answer != null ? [answerBlock(card, dir), h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: () => grade(r.answer === right ? 2 : 0) }, 'Дальше', h('small', {}, 'Enter')))] : null];
}

function writeView(r, item) {
  const { card } = item;
  const input = h('input', { type: 'text', id: 'writeInput', dir: 'rtl', lang: 'ar', autocomplete: 'off', spellcheck: 'false', value: r.typed || '', disabled: r.answer != null });
  input.addEventListener('input', () => { r.typed = input.value; });
  const type = (ch) => { input.value += ch; r.typed = input.value; input.focus(); };
  const keyboard = h('div', { class: 'kbd' },
    KEYBOARD.map((k) => h('button', { onclick: () => type(k) }, k)),
    state.strict ? HARAKAT_KEYS.map((k) => h('button', { onclick: () => type(k) }, `ـ${k}`)) : null,
    h('button', { class: 'wide', onclick: () => type(' ') }, 'пробел'),
    h('button', { class: 'wide', onclick: () => { input.value = input.value.slice(0, -1); r.typed = input.value; input.focus(); } }, '⌫ стереть'));
  const strict = h('label', { class: 'check', style: 'justify-content:center' },
    h('input', { type: 'checkbox', checked: state.strict, onchange: (e) => { state.strict = e.target.checked; KalimaTransport.prefs.set('writeStrict', state.strict); render(); focusWrite(); } }),
    'Строго, с огласовками');
  if (r.answer == null) {
    return [questionBlock(card, 'ru'), h('div', { class: 'write' }, input, keyboard, strict,
      h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: checkWrite }, 'Проверить', h('small', {}, 'Enter'))))];
  }
  return [questionBlock(card, 'ru'), h('div', { class: 'write' }, input),
    h('div', { class: `verdict ${r.answer ? 'ok' : 'bad'}` }, r.answer ? 'Верно!' : 'Неверно'),
    answerBlock(card, 'ru'),
    h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => grade(r.answer ? 2 : 0) }, 'Дальше', h('small', {}, 'Enter')))];
}

function checkWrite() {
  const r = state.review;
  const card = r.queue[r.pos].card;
  const typed = ($('writeInput')?.value || r.typed || '').trim();
  if (!typed) return toast('Наберите слово по-арабски.');
  r.answer = C.checkAnswer(typed, card.front, state.strict);
  render();
}

function focusWrite() {
  setTimeout(() => $('writeInput')?.focus(), 0);
}

let reviewChain = Promise.resolve();

function grade(g) {
  const r = state.review;
  const { card, dir } = r.queue[r.pos];
  const now = Date.now();
  const { sched, due } = C.nextSched(card.sched?.[dir], g, now);
  card.sched = { ...card.sched, [dir]: sched };
  card[`due_${dir}`] = new Date(due).toISOString();
  // По очереди: иначе быстрые «Не помню» → «Помню» по одной карточке могут прийти на сервер наоборот.
  reviewChain = reviewChain.then(() => send({ type: 'cardReview', id: card.id, dir, sched, due })).catch(fail);
  if (g === 0) r.queue.push({ card, dir }); // «Не помню» — ещё раз в этой же сессии
  else r.done++;
  r.pos++;
  r.shown = false; r.answer = null; r.typed = ''; r.full = false; r.more = false; r.calm = false;
  render();
  focusWrite();
}

// ---------- Клавиатура ----------

document.addEventListener('keydown', (e) => {
  const r = state.review;
  if (!r || r.setup || r.pos >= r.queue.length || e.ctrlKey || e.metaKey || e.altKey) return;
  const typing = e.target.closest?.('input, select, textarea') && e.target.type !== 'checkbox';
  if (r.mode === 'flip') {
    if (typing) return;
    if (!r.shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); r.shown = true; render(); }
    else if (r.shown && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); grade(Number(e.key) - 1); }
  } else if (e.key === 'Enter') {
    if (r.mode === 'write' && r.answer == null) { e.preventDefault(); checkWrite(); }
    else if (r.answer != null) {
      e.preventDefault();
      const item = r.queue[r.pos];
      const right = r.mode === 'test' ? r.answer === C.cardText(item.card, item.dir).answer : r.answer;
      grade(right ? 2 : 0);
    }
  }
});

// ---------- Старт ----------

KalimaTransport.prefs.get('writeStrict', false).then((v) => { state.strict = !!v; }).catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !state.review) load(); });
load();
