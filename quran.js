// Калима — раздел «Коран»: лента страниц мусхафа с цветным таджвидом.
// Страницы подгружаются по джузам (quran/jNN.json) по мере прокрутки; в ленте держим только страницы рядом с экраном.
(function () {
  // Цвет правила: в тёмной теме theme.css подменяет его более светлым.
  const tj = (c) => `var(--tj-${c.slice(1)}, ${c})`;
  const Q = window.KalimaQuran;
  const $ = (id) => document.getElementById(id);

  const scroller = $('scroller'), pagesEl = $('pages');
  const KEEP = 9;                       // сколько страниц держать в ленте
  let meta = null, size = 28, curPage = 1, busy = false, pinching = false;
  const juzFiles = new Map();

  // ---------- Настройки ----------
  const saved = (k, d) => { try { const v = localStorage.getItem(`quran:${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(`quran:${k}`, JSON.stringify(v)); } catch { /* приватный режим */ } };
  function applySize(px) {
    size = Q.clampSize(px);
    document.documentElement.style.setProperty('--qs', `${size}px`);
    document.body.classList.toggle('big', size > 28); // крупно — по центру, без растянутых пробелов
  }
  function applyTajweed(on) { document.body.classList.toggle('plain', !on); $('tjBtn').classList.toggle('on', on); }

  function toast(text) {
    const m = $('qmsg'); m.textContent = text; m.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { m.hidden = true; }, 4000);
  }

  // ---------- Данные ----------
  function loadJuz(j) {
    if (!juzFiles.has(j)) {
      const p = fetch(`quran/j${String(j).padStart(2, '0')}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
      p.catch(() => juzFiles.delete(j));
      juzFiles.set(j, p);
    }
    return juzFiles.get(j);
  }
  async function pageAyahs(p) { return (await loadJuz(Q.juzOf(meta, p))).pages[p]; }

  // ---------- Отрисовка ----------
  function ayahNodes(text, anns, key) {
    // Простой текст и цветные куски подряд, без обёрток: в обёртках Safari рвёт соединение арабских букв.
    const out = [];
    for (const seg of Q.joinFix(Q.forFont(Q.segments(text, anns)))) {
      if (!seg.rules.length) { out.push(document.createTextNode(Q.display(seg.t))); continue; }
      // Пробел внутри цветного куска Safari не растягивает при выравнивании по ширине - слова слипаются
      // («صُمٌّۢ بُكْمٌ»). Поэтому пробелы всегда идут обычным текстом, а цветные куски - между ними.
      for (const part of Q.display(seg.t).split(/( +)/)) {
        if (!part) continue;
        if (part[0] === ' ') { out.push(document.createTextNode(part)); continue; }
        const s = document.createElement('span');
        s.className = 'tj'; s.textContent = part;
        s.style.color = tj(Q.RULES[Q.primary(seg.rules)].color);
        s.dataset.r = seg.rules.join(',');
        if (key) s.dataset.k = key;
        out.push(s);
      }
    }
    return out;
  }
  function suraHead(s, bas) {
    const head = document.createElement('span');
    head.className = 'sura-head'; head.dataset.sura = s;
    const [name, ayas] = meta.suras[s];
    head.innerHTML = '<span class="ar"></span><span class="ru"></span>';
    head.querySelector('.ar').textContent = `سُورَةُ ${name}`;
    head.querySelector('.ru').textContent = `${s}. ${Q.SURA_RU[s]} · ${ayas} аятов`;
    const out = [head];
    if (bas) {
      const b = document.createElement('span');
      b.className = 'basmala';
      if (bas === 1) b.append(...ayahNodes(meta.basmala[0], meta.basmala[1], '1:1'));
      else b.textContent = Q.display(bas); // 95:1, 97:1 — басмала с шаддой, как в тексте Tanzil
      out.push(b);
    }
    return out;
  }
  async function renderPage(p) {
    const list = await pageAyahs(p);
    const wrap = document.createElement('section');
    wrap.className = 'pgwrap'; wrap.dataset.p = p;
    const pg = document.createElement('div'); pg.className = 'pg';
    const ay = document.createElement('div'); ay.className = 'ayahs';
    for (const [s, a, text, anns, bas] of list) {
      if (a === 1) ay.append(...suraHead(s, bas));
      const nodes = ayahNodes(text, anns, `${s}:${a}`);
      // Номер аята (шрифт Комплекса сам рисует его в кружке) приклеен к последнему слову — не уходит один на новую строку.
      const end = document.createElement('span');
      end.className = 'end'; end.dataset.k = `${s}:${a}`; end.textContent = ` ${Q.arabicNum(a)}`;
      ay.append(...nodes, end, ' '); // неразрывный пробел перед номером, обычный — после, вне рамки номера
    }
    pg.append(ay);
    const no = document.createElement('div'); no.className = 'pgno'; no.textContent = p;
    wrap.append(pg, no);
    return wrap;
  }

  const wraps = () => pagesEl.children;
  const firstP = () => +wraps()[0]?.dataset.p;
  const lastP = () => +wraps()[wraps().length - 1]?.dataset.p;

  // Дорисовать страницы сверху/снизу, пока лента не закрывает экран с запасом; лишние — убрать.
  async function fill() {
    if (busy || !wraps().length) return;
    busy = true;
    try {
      const h = scroller.clientHeight;
      while (lastP() < 604 && scroller.scrollHeight - scroller.scrollTop - h < 1.5 * h) pagesEl.append(await renderPage(lastP() + 1));
      while (firstP() > 1 && scroller.scrollTop < h) {
        const el = await renderPage(firstP() - 1), before = scroller.scrollHeight;
        pagesEl.prepend(el);
        scroller.scrollTop += scroller.scrollHeight - before;
      }
      while (wraps().length > KEEP) {
        const top = wraps()[0], bottom = wraps()[wraps().length - 1];
        if (scroller.scrollTop - top.offsetHeight > 2 * h) {
          const hgt = top.offsetHeight; top.remove(); scroller.scrollTop -= hgt;
        } else if (bottom.offsetTop - (scroller.scrollTop + h) > 2 * h) bottom.remove();
        else break;
      }
    } catch { toast('Нет сети: эта часть Корана ещё не сохранена на телефоне.'); }
    finally { busy = false; }
  }

  // Страница вверху экрана → заголовок (джуз, номер, сура), запоминаем.
  function track() {
    const top = scroller.scrollTop + 8;
    let p = curPage;
    for (const w of pagesEl.querySelectorAll(".pgwrap")) { if (w.offsetTop + w.offsetHeight > top) { p = +w.dataset.p; break; } }
    if (!(p >= 1)) return; // лента ещё грузится
    if (p === curPage && $('pageBtn').textContent === String(p)) return;
    curPage = p;
    $('pageBtn').textContent = p;
    $('juzBtn').textContent = `Джуз ${Q.juzOf(meta, p)}`;
    $('suraBtn').textContent = Q.SURA_RU[Q.suraOfPage(meta, p)];
    save('page', p);
  }
  let ticking = false;
  scroller.addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { ticking = false; track(); fill(); });
  }, { passive: true });

  async function jump(p, sura) {
    p = Math.max(1, Math.min(604, p | 0));
    pagesEl.replaceChildren(Object.assign(document.createElement('div'), { className: 'loading', textContent: 'Загрузка…' }));
    try { pagesEl.replaceChildren(await renderPage(p)); }
    catch { pagesEl.replaceChildren(); toast('Нет сети: эта часть Корана ещё не сохранена на телефоне.'); return; }
    const head = sura && pagesEl.querySelector(`.sura-head[data-sura="${sura}"]`);
    scroller.scrollTop = head ? Math.max(0, head.offsetTop - 10) : 0;
    curPage = 0; track();
    await fill();
    if (head) scroller.scrollTop = Math.max(0, head.offsetTop - 10); // сверху могли дорисоваться страницы
    track();
  }

  // ---------- Размер шрифта: щипок двумя пальцами, на компьютере A−/A+ ----------
  function resize(px) {
    const anchor = [...wraps()].find((w) => w.offsetTop + w.offsetHeight > scroller.scrollTop) || wraps()[0];
    const rel = anchor ? (scroller.scrollTop - anchor.offsetTop) / anchor.offsetHeight : 0;
    applySize(px);
    if (anchor) scroller.scrollTop = anchor.offsetTop + rel * anchor.offsetHeight;
  }
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  // iPhone/iPad (Safari) присылает свои события щипка с готовым масштабом — берём их,
  // а браузерное увеличение всей страницы запрещаем (иначе страница «плывёт» вбок).
  const iosGestures = 'ongesturechange' in window;
  let pinch = null, rafSize = 0;
  const pinchTo = (px) => {
    const next = Q.clampSize(px);
    if (next === size || rafSize) return;
    rafSize = requestAnimationFrame(() => { rafSize = 0; resize(next); });
  };
  const pinchEnd = () => { pinch = null; save('size', size); setTimeout(() => { pinching = false; }, 300); fill(); };
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) { pinch = { d: dist(e.touches), s: size }; pinching = true; }
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length < 2) return;
    e.preventDefault();                                  // два пальца — никогда не увеличиваем страницу целиком
    if (!iosGestures && pinch) pinchTo(pinch.s * dist(e.touches) / pinch.d);
  }, { passive: false });
  document.addEventListener('touchend', (e) => {
    if (pinch && e.touches.length < 2 && !iosGestures) pinchEnd();
  });
  if (iosGestures) {
    let base = size;
    document.addEventListener('gesturestart', (e) => { e.preventDefault(); base = size; pinching = true; pinch = pinch || { d: 1, s: size }; }, { passive: false });
    document.addEventListener('gesturechange', (e) => { e.preventDefault(); pinchTo(base * e.scale); }, { passive: false });
    document.addEventListener('gestureend', (e) => { e.preventDefault(); pinchEnd(); }, { passive: false });
  }
  $('smaller').onclick = () => { resize(size - 2); save('size', size); fill(); };
  $('bigger').onclick = () => { resize(size + 2); save('size', size); };

  // ---------- Карточка слова: нажатие в любое место слова ----------
  // Обёрток вокруг слов нет (в них Safari рвёт связь букв), поэтому слово ищем по точке нажатия:
  // узел текста под пальцем, от него — влево и вправо до пробела по соседним узлам.
  const isStop = (n) => n.nodeType === 1 && !n.classList.contains('tj');      // номер аята, шапка суры и т. п.
  function caretAt(x, y) {
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); return p && [p.offsetNode, p.offset]; }
    const r = document.caretRangeFromPoint && document.caretRangeFromPoint(x, y);
    return r && [r.startContainer, r.startOffset];
  }
  function wordAt(x, y) {
    const c = caretAt(x, y);
    if (!c || c[0].nodeType !== 3) return null;
    let [tn, off] = c;
    const unit = tn.parentNode.classList?.contains('tj') ? tn.parentNode : tn;
    const box = unit.parentNode;
    if (!box || !(box.classList.contains('ayahs') || box.classList.contains('basmala'))) return null;
    const t = tn.data;
    if (off >= t.length || t[off] === ' ') off -= 1;
    if (off < 0 || t[off] === ' ') return null;
    const a = t.lastIndexOf(' ', off) + 1, bi = t.indexOf(' ', off), b = bi < 0 ? t.length : bi;
    const parts = [{ unit, tn, from: a, to: b }];
    const textOf = (n) => (n.nodeType === 3 ? n : n.firstChild);
    if (a === 0) for (let n = unit.previousSibling; n && !isStop(n); n = n.previousSibling) {
      const s = textOf(n); if (!s) break;
      const i = s.data.lastIndexOf(' ');
      parts.unshift({ unit: n, tn: s, from: i + 1, to: s.data.length });
      if (i >= 0) break;
    }
    if (b === t.length) for (let n = unit.nextSibling; n && !isStop(n); n = n.nextSibling) {
      const s = textOf(n); if (!s) break;
      const i = s.data.indexOf(' ');
      parts.push({ unit: n, tn: s, from: 0, to: i < 0 ? s.data.length : i });
      if (i >= 0) break;
    }
    const range = document.createRange();
    range.setStart(parts[0].tn, parts[0].from);
    const last = parts[parts.length - 1]; range.setEnd(last.tn, last.to);
    // Палец действительно на слове (а не на поле рядом)?
    const hit = [...range.getClientRects()].some((r) => x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 10 && y <= r.bottom + 10);
    if (!hit) return null;
    return { parts, range };
  }
  const harakat = (len) => `${len} ${len === '2' ? 'хараката' : 'харакатов'}`;
  // Подсветка слова — одна на всю страницу; при закрытии очищаем её и заставляем Safari перерисовать текст
  // (иначе на iPhone подсветка оставалась после закрытия карточки).
  const hl = window.CSS && CSS.highlights && window.Highlight ? new Highlight() : null;
  if (hl) CSS.highlights.set('qword', hl);
  let markedBox = null;
  function repaint(el) { if (!el) return; el.style.opacity = '0.999'; requestAnimationFrame(() => { el.style.opacity = ''; }); }
  function mark(range) {
    unmark();
    if (!hl) return;
    hl.add(range);
    markedBox = range.startContainer.parentNode.closest('.ayahs, .basmala');
  }
  function unmark() { if (hl && hl.size) { hl.clear(); repaint(markedBox); } markedBox = null; }
  function ruleCard(id) {
    const r = Q.RULES[id];
    const card = document.createElement('div'); card.className = 'rcard';
    const name = document.createElement('div'); name.className = 'name';
    name.innerHTML = '<span class="dot"></span><b></b><span class="ar"></span>';
    name.querySelector('.dot').style.background = tj(r.color);
    name.querySelector('b').textContent = r.ru;
    name.querySelector('.ar').textContent = r.ar;
    card.append(name);
    if (r.len) {
      const len = document.createElement('div'); len.className = 'len';
      len.textContent = id.startsWith('madd') ? `Тянуть: ${harakat(r.len)}` : `Звук в нос: ${harakat(r.len)}`;
      card.append(len);
    }
    const how = document.createElement('p'); how.textContent = r.how;
    card.append(how);
    return card;
  }
  function showWord(w) {
    mark(w.range);
    const body = $('ruleBody');
    body.replaceChildren();
    const word = document.createElement('div'); word.className = 'word';
    const ids = [];
    const chars = [];
    let ayah = '';
    for (const p of w.parts) {
      const text = p.tn.data.slice(p.from, p.to);
      const own = p.unit.nodeType === 1 ? p.unit.dataset.r.split(',') : [];
      const color = p.unit.nodeType === 1 ? p.unit.style.color : '';
      for (const c of text) if (c !== '‍') chars.push({ c, rules: own, color });
      if (p.unit.nodeType === 1) {
        for (const id of p.unit.dataset.r.split(',')) if (!ids.includes(id)) ids.push(id);
        ayah = ayah || p.unit.dataset.k || '';
      }
    }
    if (!ayah) for (let n = w.parts[w.parts.length - 1].unit; n; n = n.nextSibling) if (n.classList?.contains('end')) { ayah = n.dataset.k; break; }
    // Слово в карточке: буква естественного мадда — своим цветом (на странице она без цвета).
    const madd = ids.includes('madd_2') ? [] : Q.naturalMadd(chars);
    if (madd.length) ids.push('madd_tabii');
    for (const i of madd) {
      chars[i].color = tj(Q.RULES.madd_tabii.color);
      // лам перед алифом — тем же цветом, иначе Safari не соберёт лигатуру «لا»
      let p = i - 1; while (p >= 0 && /\p{M}/u.test(chars[p].c)) p--;
      if (chars[i].c === 'ا' && p >= 0 && chars[p].c === 'ل') for (let n = p; n < i; n++) chars[n].color = chars[i].color;
    }
    const segs = [];
    for (const ch of chars) {
      const last = segs[segs.length - 1];
      if (last && last.color === ch.color) last.t += ch.c; else segs.push({ t: ch.c, color: ch.color, rules: [ch.color] });
    }
    for (const g of Q.joinFix(segs)) {
      const s = document.createElement('span'); s.textContent = g.t;
      if (g.color) s.style.color = g.color;
      word.append(s);
    }
    body.append(word);
    ids.sort((a, b) => Q.PRIORITY.indexOf(a) - Q.PRIORITY.indexOf(b));
    if (!ids.length) {
      const none = document.createElement('p'); none.className = 'rnone';
      none.textContent = 'В этом слове нет цветных правил таджвида — читается как обычно.';
      body.append(none);
    }
    for (const id of ids) body.append(ruleCard(id));
    const note = document.createElement('div'); note.className = 'rnote';
    note.textContent = (ayah ? `Аят ${ayah}. ` : '') + (ids.length ? 'Раскраска сделана программой по правилам таджвида (риваят Хафс) и сверяется.' : '');
    if (note.textContent) body.append(note);
    $('rule').hidden = false;
  }
  function hideRule() { $('rule').hidden = true; unmark(); }
  pagesEl.addEventListener('click', (e) => {
    if (pinching) return;
    const w = wordAt(e.clientX, e.clientY);
    if (w) showWord(w); else hideRule();
  });
  $('ruleClose').onclick = hideRule;
  // Смахнуть карточку вниз: тянем, пока она прокручена до верха; отпустили ниже порога — закрыть.
  (function swipeToClose(sheet) {
    let y0 = null, dy = 0, t0 = 0;
    sheet.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || sheet.scrollTop > 0) { y0 = null; return; }
      y0 = e.touches[0].clientY; dy = 0; t0 = Date.now(); sheet.style.transition = 'none';
    }, { passive: true });
    sheet.addEventListener('touchmove', (e) => {
      if (y0 === null || e.touches.length !== 1) return;
      dy = e.touches[0].clientY - y0;
      if (dy > 0) { e.preventDefault(); sheet.style.transform = `translateY(${dy}px)`; }
    }, { passive: false });
    sheet.addEventListener('touchend', () => {
      if (y0 === null) return;
      const fast = dy > 40 && Date.now() - t0 < 250;
      sheet.style.transition = 'transform .2s ease';
      if (dy > 90 || fast) {
        sheet.style.transform = 'translateY(100%)';
        setTimeout(() => { hideRule(); sheet.style.transition = ''; sheet.style.transform = ''; }, 200);
      } else sheet.style.transform = '';
      y0 = null;
    });
  })($('rule'));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { hideRule(); $('picker').hidden = true; } });

  $('tjBtn').onclick = () => {
    const on = document.body.classList.contains('plain');
    applyTajweed(on); save('tajweed', on); if (!on) hideRule();
  };

  // ---------- Выбор суры / джуза / страницы ----------
  function row(n, title, sub, ar, cur, onPick) {
    const b = document.createElement('button');
    b.className = 'prow' + (cur ? ' cur' : '');
    b.innerHTML = '<span class="n"></span><span class="t"><span class="ti"></span><small></small></span><span class="ar"></span>';
    b.querySelector('.n').textContent = n;
    b.querySelector('.ti').textContent = title;
    b.querySelector('small').textContent = sub;
    b.querySelector('.ar').textContent = ar || '';
    b.onclick = onPick;
    return b;
  }
  function credits() {
    const c = document.createElement('div'); c.className = 'credits';
    c.innerHTML = 'Текст Корана: <a href="https://tanzil.net" target="_blank" rel="noopener">Tanzil Project</a> (CC BY 3.0). Перевод в «Аяте дня»: центр «Руввад», <a href="https://quranenc.com/en/browse/russian_rwwad" target="_blank" rel="noopener">QuranEnc.com</a>, версия 1.0.1. '
      + 'Разметка таджвида: <a href="https://github.com/cpfair/quran-tajweed" target="_blank" rel="noopener">cpfair/quran-tajweed</a> (CC BY 4.0) с исправлениями Калимы; '
      + 'раскраска сделана программой и сверяется. Страницы - по мединскому мусхафу (раскладка Tanzil). Шрифт KFGQPC HAFS Uthmanic Script © Комплекс короля Фахда по печати Корана (по его лицензии).';
    return c;
  }
  function openPicker(tab) {
    document.querySelectorAll('.ptabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const list = $('plist'), form = $('pform');
    list.replaceChildren(); form.hidden = tab !== 'page'; list.hidden = false;
    const close = () => { $('picker').hidden = true; };
    if (tab === 'sura') {
      const cur = Q.suraOfPage(meta, curPage);
      for (let s = 1; s <= 114; s++) {
        const [name, ayas, page] = meta.suras[s];
        list.append(row(s, Q.SURA_RU[s], `${ayas} аятов · стр. ${page}`, name, s === cur, () => { close(); jump(page, s); }));
      }
      list.append(credits());
    } else if (tab === 'juz') {
      const cur = Q.juzOf(meta, curPage);
      for (let j = 1; j <= 30; j++) {
        const page = meta.juz[j], [s, a] = meta.pages[page];
        list.append(row(j, `Джуз ${j}`, `стр. ${page} · ${Q.SURA_RU[s]}, аят ${a}`, '', j === cur, () => { close(); jump(page); }));
      }
    } else {
      list.hidden = true;
      $('pageInput').value = curPage;
      setTimeout(() => $('pageInput').select(), 50);
    }
    $('picker').hidden = false;
    list.querySelector('.cur')?.scrollIntoView({ block: 'center' });
  }
  $('pform').onsubmit = (e) => {
    e.preventDefault();
    const p = parseInt($('pageInput').value, 10);
    if (!(p >= 1 && p <= 604)) return toast('Страницы в мусхафе с 1 по 604.');
    $('picker').hidden = true; jump(p);
  };
  document.querySelectorAll('.ptabs button').forEach((b) => { b.onclick = () => openPicker(b.dataset.tab); });
  $('pickClose').onclick = () => { $('picker').hidden = true; };
  $('picker').addEventListener('click', (e) => { if (e.target === $('picker')) $('picker').hidden = true; });
  $('suraBtn').onclick = () => openPicker('sura');
  $('juzBtn').onclick = () => openPicker('juz');
  $('pageBtn').onclick = () => openPicker('page');

  // ---------- Старт ----------
  applySize(saved('size', innerWidth < 600 ? 26 : 30));
  applyTajweed(saved('tajweed', true));
  // Шрифт Корана должен быть загружен ДО показа текста: запасной шрифт телефона ломает буквы и номера аятов.
  async function fontReady() {
    const probe = `${size}px "KFGQPC Hafs"`;
    const has = () => document.fonts.check(probe, 'بِسْمِ');
    try { await Promise.race([document.fonts.load(probe, 'بِسْمِ'), new Promise((r) => setTimeout(r, 6000))]); } catch { /* ниже — вторая попытка */ }
    if (has() && [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'KFGQPC Hafs' && f.status === 'loaded')) return;
    // Вторая попытка — свежая загрузка файла, мимо кэша.
    try {
      const f = new FontFace('KFGQPC Hafs', `url(fonts/kfgqpc-hafs.ttf?r=${Date.now()}) format('truetype')`);
      document.fonts.add(await f.load());
    } catch { toast('Шрифт Корана не загрузился — проверьте интернет и откройте раздел ещё раз.'); }
  }
  Promise.all([fetch('quran/meta.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }), fontReady()])
    .then(([m]) => { meta = m; return jump(saved('page', 1)); })
    .catch(() => { pagesEl.replaceChildren(); toast('Не получилось загрузить Коран. Проверьте интернет и откройте раздел ещё раз.'); });
})();
