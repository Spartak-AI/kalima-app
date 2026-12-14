// Калима: утренние и вечерние азкары. Арабский, транскрипция, перевод, звук и счётчик повторов.
// Утро или вечер выбирается само по времени намаза (утро - с фаджра до асра), можно переключить.
// Прогресс за день хранится на телефоне: localStorage 'azkar:<дата>:<m|e>' = { id: сколько раз }.
(function () {
  const $ = (id) => document.getElementById(id);
  const LS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* память полна */ } };
  function el(tag, cls, ...kids) {
    const e = document.createElement(tag); if (cls) e.className = cls;
    for (const k of kids) if (k != null) e.append(k);
    return e;
  }
  const ICON = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
  const times = (n) => `${n} ${plural(n, 'раз', 'раза', 'раз')}`;

  // ---------- Утро или вечер (KalimaPrayer.azkarPart в prayer-core.js) ----------
  let start;
  try { start = KalimaPrayer.azkarPart(LS('kalima-prayer', null)); } catch { start = KalimaPrayer.azkarPart(null); }
  let part = /[?&]t=([me])/.exec(location.search)?.[1] || start.t;
  const storeKey = () => `azkar:${start.ymd}:${part}`;
  let counts = LS(storeKey(), {});
  const show = Object.assign({ tr: true, ru: true }, LS('azkar:show', {}));

  // ---------- Звук ----------
  let data = null, audio = null, playingBtn = null;
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* старый Safari */ }
  function stop() {
    if (audio) { audio.pause(); audio = null; }
    if (playingBtn) { playingBtn.innerHTML = ICON.play; playingBtn.classList.remove('on'); playingBtn = null; }
  }
  function play(btn, keys) {
    if (playingBtn === btn) { stop(); return; }
    stop();
    playingBtn = btn; btn.innerHTML = ICON.pause; btn.classList.add('on');
    let i = 0;
    const next = () => {
      if (playingBtn !== btn) return;
      if (i >= keys.length) { stop(); return; }
      audio = new Audio(keys[i++]);
      audio.onended = next;
      audio.onerror = () => { toast('Звук не загрузился. Проверьте интернет.'); stop(); };
      audio.play().catch(() => { toast('Звук не загрузился. Проверьте интернет.'); stop(); });
    };
    next();
  }
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- Список ----------
  const listFor = () => data.items.filter((it) => it.when === 'both' || it.when === part);
  const textsOf = (it) => (part === 'e' && it.e ? it.e : it.m);

  function progress() {
    const list = listFor(), done = list.filter((it) => (counts[it.id] || 0) >= it.n).length;
    const bar = el('div', 'bar', el('i')); bar.firstChild.style.width = `${Math.round((done / list.length) * 100)}%`;
    $('prog').replaceChildren(
      el('div', 'line', done === list.length ? 'Все азкары прочитаны. Да примет Аллах!' : `Прочитано ${done} из ${list.length}`),
      bar);
  }

  function counter(it, card) {
    const b = el('button', 'cnt');
    const draw = () => {
      const c = counts[it.id] || 0, full = c >= it.n;
      card.classList.toggle('done', full);
      if (full) { b.innerHTML = `${ICON.check}<span>Готово</span>`; b.setAttribute('aria-label', 'Прочитано. Нажмите, чтобы начать заново'); }
      else { b.textContent = it.n === 1 ? 'Прочитал' : `${c} / ${it.n}`; b.setAttribute('aria-label', `Прочитано ${c} из ${it.n}`); }
    };
    b.addEventListener('click', () => {
      const c = counts[it.id] || 0;
      counts[it.id] = c >= it.n ? 0 : c + 1;
      save(storeKey(), counts); draw(); progress();
      if (navigator.vibrate) navigator.vibrate(12);
      if (counts[it.id] >= it.n) {
        const next = card.nextElementSibling;
        if (next) setTimeout(() => next.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
      }
    });
    draw();
    return b;
  }

  function card(it) {
    const c = el('article', 'zkCard');
    const head = el('div', 'cHead', el('span', 'times', times(it.n)));
    if (it.title) head.prepend(el('b', 'cTitle', it.title));
    c.append(head);
    // Наша озвучка (a) или аяты чтеца с серверов Quran Foundation (qa).
    const QF = 'https://verses.quran.com/Shatri/mp3/';
    const urls = (p) => (p.a ? [`azkar/audio/${p.a}.mp3?v=${data.av}`] : (p.qa || []).map((k) => `${QF}${k}.mp3`));
    const playBtn = (keys) => {
      const pb = el('button', 'play'); pb.innerHTML = ICON.play; pb.setAttribute('aria-label', 'Слушать');
      pb.addEventListener('click', () => play(pb, keys));
      return pb;
    };
    // Несколько сур в одной карточке: у каждой своя кнопка.
    const perPart = textsOf(it).length > 1 && textsOf(it).every((p) => p.qa);
    for (const p of textsOf(it)) {
      if (p.title) c.append(perPart ? el('div', 'pTitle pRow', p.title, playBtn(urls(p))) : el('div', 'pTitle', p.title));
      // Шрифт мусхафа рисует «،» как знак конца аята, поэтому знаки препинания - обычным шрифтом.
      const ar = el('p', 'ar', ...p.ar.split(/([،؛.:*])/).map((s, i) => (i % 2 ? el('span', 'pn', s) : s)));
      ar.lang = 'ar'; ar.dir = 'rtl';
      c.append(ar);
      if (show.tr) c.append(el('p', 'tr', p.tr));
      if (show.ru) c.append(el('p', 'ru', p.ru));
    }
    const keys = textsOf(it).flatMap(urls);
    const foot = el('div', 'cFoot');
    if (keys.length && !perPart) foot.append(playBtn(keys));
    foot.append(el('span', 'src', it.src), counter(it, c));
    c.append(foot);
    return c;
  }

  function render() {
    stop();
    counts = LS(storeKey(), {});
    $('title').textContent = part === 'm' ? 'Утренние азкары' : 'Вечерние азкары';
    for (const b of $('seg').children) b.classList.toggle('on', b.dataset.t === part);
    for (const b of $('show').children) b.classList.toggle('on', !!show[b.dataset.k]);
    $('list').replaceChildren(...listFor().map(card));
    progress();
  }

  $('seg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.dataset.t === part) return;
    part = b.dataset.t; render(); scrollTo(0, 0);
  });
  $('show').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    show[b.dataset.k] = !show[b.dataset.k]; save('azkar:show', show); render();
  });

  fetch('azkar/azkar.json').then((r) => r.json()).then((d) => { data = d; render(); })
    .catch(() => { $('list').replaceChildren(el('p', 'zkNote', 'Не удалось загрузить азкары. Проверьте интернет и откройте страницу ещё раз.')); });
})();
