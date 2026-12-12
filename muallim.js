// «Муаллим сани»: список уроков, урок с плитками слогов/слов, озвучка по нажатию, отметка ошибок.
// Данные: muallim/book.json (собирает muallim-build.mjs), звуки: muallim/audio/<ключ>.mp3.
(function () {
  const $ = (id) => document.getElementById(id);
  const LS = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } },
  };
  let lessons = [];
  let flags = LS.get('muallimFlags', {});
  const seen = new Set(LS.get('muallimSeen', []));

  function toast(text) {
    const t = $('toast'); t.textContent = text; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- Звук: Web Audio (без задержки на iPhone), запасной путь — <audio> ----------
  let ctx = null;
  const buffers = new Map(); // ключ → Promise<AudioBuffer|null>
  let playing = null;
  let av = 1; // версия озвучки из book.json
  const url = (key) => `muallim/audio/${key}.mp3?v=${av}`;
  // iPhone в беззвучном режиме глушит Web Audio; «playback» говорит Safari, что это звук по нажатию, как в плеере.
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* старый Safari */ }
  function audioCtx() {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) ctx = new C(); }
    // После ухода приложения в фон iPhone оставляет его «interrupted» или «suspended» — будим.
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
    return ctx;
  }
  // Ждём, пока Web Audio проснётся; не проснулся за 400 мс — играем через <audio>.
  async function awake(c) {
    if (c.state === 'running') return true;
    await Promise.race([c.resume().catch(() => {}), new Promise((ok) => setTimeout(ok, 400))]);
    return c.state === 'running';
  }
  function load(key) {
    if (!buffers.has(key)) {
      buffers.set(key, fetch(url(key)).then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => (ab && audioCtx() ? new Promise((ok) => ctx.decodeAudioData(ab, ok, () => ok(null))) : null))
        .catch(() => null));
    }
    return buffers.get(key);
  }
  function stop() {
    if (playing) { try { playing.stop ? playing.stop() : playing.pause(); } catch { /* уже */ } playing = null; }
  }
  // Возвращает Promise, который выполнится, когда звук закончится.
  async function play(key) {
    stop();
    let c = audioCtx();
    if (c && !(await awake(c))) c = null;
    const buf = c ? await load(key) : null;
    return new Promise((done) => {
      if (buf) {
        const src = c.createBufferSource(); src.buffer = buf; src.connect(c.destination);
        src.onended = () => done(); src.start(); playing = src;
      } else {
        const a = new Audio(url(key)); a.onended = a.onerror = () => done();
        a.play().catch(() => { toast('Звук не загрузился — проверьте интернет.'); done(); }); playing = a;
      }
    });
  }

  // ---------- Текущий звук и отметка ошибки ----------
  let current = null; // { it, lesson, el }
  let seq = 0; // номер «проигрывания ряда», чтобы прервать его новым нажатием
  function showNow(it, lesson, el) {
    current = { it, lesson, el };
    $('nowText').textContent = it.t;
    $('flag').classList.toggle('on', !!flags[it.a]);
    $('now').hidden = false;
  }
  async function tap(it, lesson, el) {
    seq++;
    document.querySelectorAll('.tile.on').forEach((x) => x.classList.remove('on'));
    el.classList.add('on');
    showNow(it, lesson, el);
    await play(it.a);
    el.classList.remove('on');
  }
  async function playLine(items, lesson, els) {
    const my = ++seq;
    for (let i = 0; i < items.length; i++) {
      if (my !== seq) return;
      document.querySelectorAll('.tile.on').forEach((x) => x.classList.remove('on'));
      els[i].classList.add('on'); showNow(items[i], lesson, els[i]);
      await play(items[i].a);
      els[i].classList.remove('on');
      await new Promise((ok) => setTimeout(ok, 280));
    }
  }
  $('again').onclick = () => { if (current) tap(current.it, current.lesson, current.el); };
  $('flag').onclick = () => {
    if (!current) return;
    const { it, lesson } = current;
    if (flags[it.a]) delete flags[it.a];
    else flags[it.a] = { t: it.t, s: it.s, lesson: lesson.title };
    LS.set('muallimFlags', flags);
    $('flag').classList.toggle('on', !!flags[it.a]);
    document.querySelectorAll(`.tile[data-a="${it.a}"]`).forEach((x) => x.classList.toggle('flagged', !!flags[it.a]));
    toast(flags[it.a] ? 'Отмечено. Список — на странице уроков.' : 'Отметка снята.');
  };

  // ---------- Список уроков ----------
  function renderList() {
    const ol = $('lessons');
    ol.replaceChildren(...lessons.map((l, i) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      if (seen.has(l.id)) b.className = 'seen';
      const head = l.blocks.find((x) => x.type === 'head') || l.blocks.find((x) => x.items);
      b.innerHTML = '<span class="n"></span><span class="t"></span><span class="g ar" dir="rtl" lang="ar"></span>';
      b.querySelector('.n').textContent = i + 1;
      b.querySelector('.t').textContent = l.title;
      b.querySelector('.g').textContent = head ? head.items[0].t : '';
      b.onclick = () => { location.hash = l.id; };
      li.append(b);
      return li;
    }));
    const last = lessons.findIndex((l) => l.id === LS.get('muallimLast', ''));
    const c = $('continue');
    if (last >= 0) {
      c.hidden = false;
      c.innerHTML = '<span>Продолжить<small></small></span><span>›</span>';
      c.querySelector('small').textContent = `Урок ${last + 1}: ${lessons[last].title}`;
      c.onclick = () => { location.hash = lessons[last].id; };
    } else c.hidden = true;
    const n = Object.keys(flags).length;
    $('flags').hidden = !n;
    $('flagCount').textContent = n;
  }
  $('copyFlags').onclick = async () => {
    const lines = Object.entries(flags).map(([k, f]) => `${f.t}${f.s !== f.t ? ` (${f.s})` : ''} — ${f.lesson} [${k}]`);
    const text = `Муаллим сани — ошибки (${lines.length}):\n${lines.join('\n')}`;
    try { await navigator.clipboard.writeText(text); toast('Скопировано. Вставьте в чат.'); }
    catch { prompt('Скопируйте список:', text); }
  };
  $('clearFlags').onclick = () => {
    if (!confirm('Очистить все отметки ошибок?')) return;
    flags = {}; LS.set('muallimFlags', flags); renderList();
  };

  // ---------- Урок ----------
  function tileFor(it, lesson) {
    const b = document.createElement('button');
    b.className = 'tile'; b.dir = 'rtl'; b.lang = 'ar'; b.dataset.a = it.a;
    if (flags[it.a]) b.classList.add('flagged');
    b.textContent = it.t;
    b.onclick = () => tap(it, lesson, b);
    return b;
  }
  // Раскладка плиток: наименьшее число строк, в которые ряд влезает по ширине; строки поровну (7 → 4+3), каждая по центру.
  const GAP = 8;
  function layoutRows() {
    for (const g of document.querySelectorAll('#lbody .tiles')) {
      const t = g._tiles; if (!t || !t.length) continue;
      const one = document.createElement('div'); one.className = 'ln'; one.append(...t); g.replaceChildren(one);
      const W = g.clientWidth, w = t.map((e) => e.offsetWidth), n = t.length;
      let sizes = [n];
      for (let L = 1; L <= n; L++) {
        const base = Math.floor(n / L), extra = n % L;
        sizes = Array.from({ length: L }, (_, k) => base + (k < extra ? 1 : 0));
        let s = 0, ok = true;
        for (const c of sizes) { const sum = w.slice(s, s + c).reduce((a, b) => a + b, 0) + GAP * (c - 1); s += c; if (sum > W) { ok = false; break; } }
        if (ok) break;
      }
      if (sizes.length === 1) continue;
      let s = 0;
      g.replaceChildren(...sizes.map((c) => { const d = document.createElement('div'); d.className = 'ln'; d.append(...t.slice(s, s + c)); s += c; return d; }));
    }
  }
  let rzf = 0;
  addEventListener('resize', () => { cancelAnimationFrame(rzf); rzf = requestAnimationFrame(layoutRows); });
  if (document.fonts) document.fonts.ready.then(layoutRows);

  function renderLesson(i) {
    const l = lessons[i];
    seq++; stop();
    $('lnum').textContent = `Урок ${i + 1} из ${lessons.length}`;
    $('ltitle').textContent = l.title;
    $('lnote').textContent = l.note;
    $('lbody').replaceChildren(...l.blocks.map((blk) => {
      if (blk.type === 'note') { const p = document.createElement('p'); p.className = 'mnote'; p.textContent = blk.text; return p; }
      const div = document.createElement('div');
      div.className = blk.type === 'head' ? 'head' : 'line row';
      // Плитки ряда идут по центру; если ряд не влезает в строку — делится на строки поровну (см. layoutRows).
      // Одиночные буквы и короткие слоги — плитки одной ширины. ▶ стоит на линии-разделителе над рядом.
      const blen = (it) => [...it.t.replace(/[ً-ْٰـ]/g, '')].length;
      const kind = blk.type !== 'row' ? '' : blk.items.every((it) => blen(it) === 1) ? ' abc' : blk.items.every((it) => blen(it) <= 2) ? ' abc abc2' : '';
      const els = blk.items.map((it) => tileFor(it, l));
      if (blk.type === 'row' && blk.items.length > 1) {
        const p = document.createElement('button');
        p.className = 'playrow'; p.title = 'Прослушать ряд'; p.setAttribute('aria-label', 'Прослушать ряд'); p.textContent = '▶';
        p.onclick = () => { audioCtx(); playLine(blk.items, l, els); };
        div.append(p);
      }
      const g = document.createElement('div'); g.className = 'tiles' + kind; g._tiles = els; div.append(g);
      return div;
    }));
    layoutRows();
    // Заранее подгружаем звуки урока, чтобы нажатие звучало сразу (и они легли в кэш для офлайна).
    for (const blk of l.blocks) for (const it of blk.items || []) load(it.a);
    $('prev').disabled = i === 0;
    $('next').textContent = i === lessons.length - 1 ? 'К урокам' : 'Дальше ›';
    $('prev').onclick = () => { location.hash = lessons[i - 1].id; };
    $('next').onclick = () => { location.hash = i === lessons.length - 1 ? '' : lessons[i + 1].id; };
    seen.add(l.id); LS.set('muallimSeen', [...seen]); LS.set('muallimLast', l.id);
  }

  function route() {
    const id = decodeURIComponent(location.hash.slice(1));
    const i = lessons.findIndex((l) => l.id === id);
    $('now').hidden = true; current = null;
    if (i >= 0) {
      $('list').hidden = true; $('lesson').hidden = false;
      renderLesson(i); scrollTo(0, 0);
    } else {
      seq++; stop();
      $('lesson').hidden = true; $('list').hidden = false;
      renderList();
    }
  }
  $('toList').onclick = () => { location.hash = ''; };
  addEventListener('hashchange', route);
  // iPhone даёт включить звук только после касания — будим AudioContext на первое касание.
  addEventListener('pointerdown', () => audioCtx());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) audioCtx(); });

  fetch('muallim/book.json').then((r) => r.json()).then((data) => {
    lessons = data.lessons || [];
    av = data.av || 1;
    route();
  }).catch(() => toast('Не удалось загрузить уроки — проверьте интернет.'));
})();
