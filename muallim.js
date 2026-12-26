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
  const done = LS.get('muallimDone', {});     // id урока → { score, total, at }: тест пройден
  let review = LS.get('muallimReview', {});   // ключ звука → { lesson, t }: ошибки для повторения
  let videos = {};                             // id урока → { src, min }: видеоурок (muallim/videos.json)
  let curIdx = -1;
  let curBlock = null;
  const K = window.KalimaLesson;
  const COURSE_ID = 'muallim';
  const T = window.KalimaTransport;            // вход и сервер Kalima (web-api.js); без входа прогресс только в браузере
  let until = LS.get('kalimaAccessUntil', null); // подписка: до какого времени открыты платные уроки (мс)
  const isOpen = (key) => K.isOpen(key, until);
  const signedIn = () => !!(T?.session && T.session());

  // Замок на платном уроке: без цены и без ссылки на оплату, только вход для участников.
  function renderLock() {
    const box = $('lockBox');
    box.innerHTML = `<div class="lockI">${KalimaIcons.svg('lock')}</div><b>Урок для участников Kalima</b><p></p><div class="qRow"></div>`;
    box.querySelector('p').textContent = signedIn()
      ? 'Для вашей почты этот урок пока не открыт. Весь алфавит доступен бесплатно.'
      : 'Весь алфавит доступен бесплатно. Уже участник? Войдите по почте, и уроки откроются.';
    if (!signedIn()) {
      const a = document.createElement('a'); a.className = 'pill'; a.href = 'index.html#words'; a.textContent = 'Войти';
      box.querySelector('.qRow').append(a);
    }
  }
  // Урок открыт подпиской, но ещё не скачан на устройство (первый раз без интернета).
  function renderWait() {
    $('lockBox').innerHTML = `<div class="lockI">${KalimaIcons.svg('wait')}</div><b>Урок ещё не загружен</b><p>Подключитесь к интернету один раз: уроки сохранятся на устройстве и дальше будут работать без сети.</p>`;
  }
  // mode: false — урок открыт, 'paid' — нужна подписка, 'wait' — открыт, но ещё не скачан.
  function setLocked(mode) {
    document.body.classList.toggle('lockedMode', !!mode);
    $('lockBox').hidden = !mode;
    if (mode === 'wait') renderWait(); else if (mode) renderLock();
  }
  const lockMode = (key, ls) => (!isOpen(key) ? 'paid' : ls.some((l) => !l || l.locked) ? 'wait' : false);

  // ---------- Платные уроки на устройстве ----------
  // Содержимое и звуки платных уроков приходят с сервера только с подпиской и хранятся в отдельном
  // кэше устройства, чтобы работать без интернета. Подписка кончилась — кэш стирается.
  const PAID = 'kalima-paid';
  const hasCaches = 'caches' in window;
  let pubLessons = [];       // уроки из открытого файла (платные — заглушки)
  let publicKeys = new Set(); // звуки, которые лежат на открытом сайте
  const paidReq = (name) => new Request(`paid/${COURSE_ID}/${name}`);
  async function paidGet(name) {
    if (!hasCaches) return null;
    try { const r = await (await caches.open(PAID)).match(paidReq(name)); return r || null; } catch { return null; }
  }
  async function paidPut(name, body, type) {
    if (!hasCaches) return;
    try { await (await caches.open(PAID)).put(paidReq(name), new Response(body, { headers: { 'content-type': type } })); } catch { /* место кончилось */ }
  }
  function applyContent(rows) { lessons = K.withPaid(pubLessons, rows || []); }
  async function loadSavedContent() {
    if (!isOpenPaid()) return;
    const r = await paidGet('content.json');
    if (r) applyContent(await r.json().catch(() => []));
  }
  const isOpenPaid = () => !!until && until > Date.now();
  // Звук платного урока: с устройства, иначе с сервера (и сразу сохраняем).
  async function paidAudio(key) {
    const hit = await paidGet(`${key}.mp3`);
    if (hit) return hit.arrayBuffer();
    if (!isOpenPaid() || !T?.lessons) return null;
    const ab = await T.lessons.audio(COURSE_ID, key);
    if (ab) await paidPut(`${key}.mp3`, ab.slice(0), 'audio/mpeg');
    return ab;
  }
  // Подписка подтверждена: тихо сохраняем все платные уроки на устройство.
  let saving = false;
  async function saveAllPaid() {
    if (saving || !isOpenPaid() || !hasCaches) return;
    saving = true;
    const keys = [...new Set(lessons.filter((l) => !K.isFree(l.id)).flatMap((l) => [...K.keysOf(l)]))].filter((k) => !publicKeys.has(k));
    const c = await caches.open(PAID);
    const need = [];
    for (const k of keys) if (!(await c.match(paidReq(`${k}.mp3`)))) need.push(k);
    const note = $('offNote');
    let done = keys.length - need.length;
    const show = () => { note.hidden = false; note.textContent = `Сохраняем уроки для работы без интернета: ${done} из ${keys.length}`; };
    if (need.length) show();
    let i = 0, fails = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (i < need.length && isOpenPaid()) {
        const k = need[i++];
        const ab = await T.lessons.audio(COURSE_ID, k).catch(() => null);
        if (ab) { await paidPut(`${k}.mp3`, ab, 'audio/mpeg'); done++; } else fails++;
        if (done % 20 === 0) show();
      }
    }));
    if (need.length) {
      note.textContent = fails ? 'Часть уроков не сохранилась, докачаем при следующем открытии.' : 'Все уроки сохранены на устройстве и работают без интернета.';
      setTimeout(() => { note.hidden = true; }, 5000);
    }
    saving = false;
  }
  async function dropPaid() {
    if (hasCaches) await caches.delete(PAID).catch(() => {});
    lessons = pubLessons;
  }

  // ---------- Прогресс в аккаунте: один и тот же на телефоне и компьютере ----------
  const COURSE = COURSE_ID;
  const snapshot = () => ({ done, review, seen: [...seen], last: LS.get('muallimLast', ''), lastAt: LS.get('muallimLastAt', 0) });
  function applySnap(m) {
    for (const k of Object.keys(done)) delete done[k];
    Object.assign(done, m.done);
    review = m.review; seen.clear(); m.seen.forEach((x) => seen.add(x));
    LS.set('muallimDone', done); LS.set('muallimReview', review); LS.set('muallimSeen', [...seen]);
    if (m.last) { LS.set('muallimLast', m.last); LS.set('muallimLastAt', m.lastAt || 0); }
  }
  let pushT = 0;
  function pushSoon() {
    if (!T?.progress || !T.session()) return;
    clearTimeout(pushT);
    pushT = setTimeout(() => T.progress.put(COURSE, snapshot()), 1500);
  }
  async function pullProgress() {
    if (!T?.progress || !T.session()) return false;
    const remote = await T.progress.get(COURSE);
    if (remote === null) return false;
    const m = K.merge(snapshot(), remote);
    applySnap(m);
    if (!K.same(m, remote)) T.progress.put(COURSE, m);
    return true;
  }
  addEventListener('pagehide', () => { if (pushT) { clearTimeout(pushT); T?.progress?.put(COURSE, snapshot()); } });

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
  // Звук: бесплатный с открытого сайта, платный — с устройства или закрытого сервера.
  const bytes = (key) => (publicKeys.has(key) ? fetch(url(key)).then((r) => (r.ok ? r.arrayBuffer() : null)) : paidAudio(key));
  function load(key) {
    if (!buffers.has(key)) {
      buffers.set(key, bytes(key)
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
    let src = url(key);
    if (!buf && !publicKeys.has(key)) {
      const ab = await paidAudio(key);
      src = ab ? URL.createObjectURL(new Blob([ab], { type: 'audio/mpeg' })) : null;
    }
    return new Promise((done) => {
      if (buf) {
        const src = c.createBufferSource(); src.buffer = buf; src.connect(c.destination);
        src.onended = () => done(); src.start(); playing = src;
      } else {
        if (!src) { toast('Звук не загрузился — проверьте интернет.'); done(); return; }
        const a = new Audio(src); a.onended = a.onerror = () => done();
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

  // ---------- Видео урока ----------
  // Ссылка из videos.json: YouTube, Kinescope, Bunny или прямой mp4. Видео лежит на хостинге, не у нас.
  function embedSrc(src) {
    const yt = src.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
    if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0&playsinline=1`;
    const kn = src.match(/kinescope\.io\/(?:embed\/)?([\w-]+)/);
    if (kn) return `https://kinescope.io/embed/${kn[1]}`;
    return src;
  }
  function renderVideo(l) {
    const box = $('video');
    const v = videos[l.id];
    if (v && v.src) {
      if (/\.(mp4|webm|m3u8)(\?|$)/i.test(v.src)) {
        const el = document.createElement('video');
        el.src = v.src; if (v.poster) el.poster = v.poster; el.controls = true; el.playsInline = true; el.preload = 'metadata';
        box.replaceChildren(el);
      } else {
        const f = document.createElement('iframe');
        f.src = embedSrc(v.src); f.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
        f.allowFullscreen = true; f.title = `Видеоурок: ${l.title}`;
        box.replaceChildren(f);
      }
      box.classList.remove('soon');
    } else {
      const head = l.blocks.find((x) => x.type === 'head') || l.blocks.find((x) => x.items);
      box.innerHTML = '<span class="big ar" dir="rtl" lang="ar"></span><span class="soonT">Видеоурок скоро появится</span>';
      box.querySelector('.big').textContent = head ? head.items.slice(0, 2).map((x) => x.t).join(' ') : '';
      box.classList.add('soon');
    }
  }
  document.querySelectorAll('.steps [data-go]').forEach((b) => {
    b.onclick = () => $(b.dataset.go).scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // ---------- Тесты: короткий к уроку и большой к блоку, «услышь и выбери» ----------
  // Цель теста: { key — под этим ключом запоминаем результат, make() — вопросы, lessonId — куда относить ошибки, next }.
  // Ошибки для повторения берём только из уроков, которые сейчас открыты и есть на устройстве.
  function openReview() {
    const ok = new Set(lessons.filter((l) => !l.locked && isOpen(l.id)).map((l) => l.id));
    return Object.fromEntries(Object.entries(review).filter(([, r]) => ok.has(r.lesson)));
  }
  function lessonTarget(i) {
    const l = lessons[i];
    const b = K.blockAfter(l.id);
    return {
      key: l.id, lessonId: l.id, intro: 'Послушайте слог и выберите, как он пишется. Около двух минут.',
      make: () => K.makeQuiz(l, lessons, openReview()),
      next: b ? { label: 'Большой тест блока ›', hash: `test-${b.id}` }
        : i < lessons.length - 1 ? { label: 'Следующий урок ›', hash: lessons[i + 1].id } : null,
    };
  }
  function blockTarget(b) {
    const bi = K.BLOCKS.indexOf(b);
    const nb = K.BLOCKS[bi + 1];
    return {
      key: `test-${b.id}`, lessonId: null, intro: `15 вопросов вперемешку по всем урокам блока. Около пяти минут.`,
      make: () => K.makeBlockQuiz(b, lessons, openReview()),
      next: nb ? { label: 'Следующий урок ›', hash: afterBlock(b) } : null,
    };
  }
  // Урок сразу после блока по порядку книги (между блоками бывают уроки вне блоков, например «Огласовки»).
  function afterBlock(b) {
    const i = lessons.findIndex((l) => l.id === b.lessons[b.lessons.length - 1]);
    return lessons[i + 1] ? lessons[i + 1].id : '';
  }
  function renderQuizIntro(tg) {
    const box = $('quizBox'), d = done[tg.key];
    box.innerHTML = '<h3 class="secT">Тест</h3><p class="secS"></p><div class="qRow"></div>';
    box.querySelector('.secS').textContent = d
      ? `Пройден: ${d.score} из ${d.total}. Можно пройти ещё раз, вопросы будут другие.`
      : tg.intro;
    const go = document.createElement('button'); go.className = 'pill';
    go.textContent = d ? 'Пройти ещё раз' : 'Начать тест';
    go.onclick = () => startQuiz(tg);
    box.querySelector('.qRow').append(go);
  }
  function startQuiz(tg) {
    const qs = tg.make();
    if (!qs.length) { toast('Для этого урока теста нет.'); return; }
    seq++; stop(); $('now').hidden = true;
    showQ({ tg, qs, n: 0, score: 0, wrong: [] });
    $('quizBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // Урок, к которому относится слог: для ошибок в большом тесте.
  const lessonOf = (a) => (lessons.find((l) => K.poolOf(l).some((it) => it.a === a)) || {}).id;
  function showQ(st) {
    const q = st.qs[st.n], box = $('quizBox');
    box.innerHTML = `<div class="qTop"><b>Вопрос ${st.n + 1} из ${st.qs.length}</b><span class="qTag"></span></div>
      <div class="bar"><i style="width:${Math.round((st.n / st.qs.length) * 100)}%"></i></div>
      <button class="qPlay" title="Послушать ещё раз">${KalimaIcons.svg('solid')} Послушать</button>
      <p class="secS">Какой слог прозвучал?</p><div class="qOpts"></div>`;
    if (q.review) box.querySelector('.qTag').textContent = 'повторение';
    const dotsQ = q.kind === 'dots';
    const playIt = () => { if (!dotsQ) { audioCtx(); play(q.item.a); } };
    if (dotsQ) {
      const big = document.createElement('div'); big.className = 'qBig ar'; big.dir = 'rtl'; big.lang = 'ar'; big.textContent = q.item.t;
      box.querySelector('.qPlay').replaceWith(big);
      box.querySelector('.secS').textContent = 'Сколько точек у этой буквы?';
      box.querySelector('.qOpts').classList.add('qText');
    } else box.querySelector('.qPlay').onclick = playIt;
    let answered = false;
    box.querySelector('.qOpts').append(...q.options.map((o, k) => {
      const b = document.createElement('button');
      if (dotsQ) { b.className = 'qOpt'; b.textContent = o.t; } else { b.className = 'qOpt ar'; b.dir = 'rtl'; b.lang = 'ar'; b.textContent = o.t; }
      b.onclick = async () => {
        if (answered) return;
        answered = true;
        const ok = k === q.answer;
        b.classList.add(ok ? 'ok' : 'bad');
        box.querySelectorAll('.qOpt')[q.answer].classList.add('ok');
        const from = (q.review && review[q.item.a]?.lesson) || st.tg.lessonId || lessonOf(q.item.a);
        review = K.answer(review, q.item, from, ok);
        LS.set('muallimReview', review);
        if (ok) st.score++; else st.wrong.push(q.item);
        if (!ok || dotsQ) await play(q.item.a);
        setTimeout(() => { st.n++; if (st.n < st.qs.length) showQ(st); else finishQuiz(st); }, ok ? 650 : 900);
      };
      return b;
    }));
    playIt();
  }
  function finishQuiz(st) {
    const box = $('quizBox');
    done[st.tg.key] = { score: st.score, total: st.qs.length, at: Date.now() };
    LS.set('muallimDone', done);
    pushSoon();
    const good = st.score / st.qs.length >= 0.8;
    box.innerHTML = `<div class="qRes ${good ? 'good' : ''}"><b>${st.score} из ${st.qs.length}</b><span></span></div><div class="qWrong"></div><div class="qRow"></div>`;
    box.querySelector('.qRes span').textContent = good ? 'Отлично! Пройдено.' : 'Отмечено. Слоги с ошибками повторим в следующих тестах.';
    if (st.wrong.length) {
      const w = box.querySelector('.qWrong');
      const p = document.createElement('p'); p.className = 'secS'; p.textContent = 'Повторите эти слоги, нажмите, чтобы послушать:';
      const g = document.createElement('div'); g.className = 'qOpts';
      g.append(...st.wrong.map((it) => { const b = document.createElement('button'); b.className = 'qOpt ar'; b.dir = 'rtl'; b.lang = 'ar'; b.textContent = it.t; b.onclick = () => { audioCtx(); play(it.a); }; return b; }));
      w.append(p, g);
    }
    const row = box.querySelector('.qRow');
    const again = document.createElement('button'); again.className = 'pill light'; again.textContent = 'Ещё раз';
    again.onclick = () => startQuiz(st.tg);
    row.append(again);
    if (st.tg.next) {
      const nx = document.createElement('button'); nx.className = 'pill'; nx.textContent = st.tg.next.label;
      nx.onclick = () => { location.hash = st.tg.next.hash; };
      row.append(nx);
    }
    renderList();
  }

  // Страница большого теста блока: без видео и практики, только тест.
  function renderBlock(b) {
    seq++; stop();
    document.body.classList.add('blockMode');
    setLocked(lockMode(`test-${b.id}`, b.lessons.map((id) => lessons.find((l) => l.id === id))));
    const bi = K.BLOCKS.indexOf(b);
    $('lnum').textContent = `Большой тест ${bi + 1} из ${K.BLOCKS.length}`;
    $('ltitle').textContent = `Проверка: ${b.title}`;
    const names = b.lessons.map((id) => lessons.find((l) => l.id === id)).filter(Boolean).map((l) => l.title.replace(/^Букв[аы] /, ''));
    $('lnote').textContent = `Повторяем уроки: ${names.map((n) => `\u2068${n}\u2069`).join(', ')}.`;
    $('quizBox').hidden = false; document.querySelector('.steps [data-go="quizBox"]').hidden = false;
    renderQuizIntro(blockTarget(b));
    const last = b.lessons[b.lessons.length - 1];
    const nb = K.BLOCKS[bi + 1];
    $('prev').disabled = false;
    $('prev').onclick = () => { location.hash = last; };
    $('next').textContent = nb ? 'Дальше ›' : 'К урокам';
    $('next').onclick = () => { location.hash = nb ? afterBlock(b) : ''; };
  }

  // ---------- Список уроков ----------
  // Разделы сложены, открыт только нужный. Что ученик открыл или закрыл сам, помним до ухода со страницы.
  const openSec = new Set();
  let openedFor = null;
  function row(cls, num, title, extra, go) {
    const li = document.createElement('li'), b = document.createElement('button');
    b.className = cls;
    b.innerHTML = '<span class="n"></span><span class="t"></span>';
    b.querySelector('.n').innerHTML = num;
    b.querySelector('.t').textContent = title;
    if (extra) b.append(extra);
    b.onclick = go;
    li.append(b);
    return li;
  }
  const span = (cls, text) => { const e = document.createElement('span'); e.className = cls; e.textContent = text; return e; };
  function lessonRow(id) {
    const i = lessons.findIndex((l) => l.id === id), l = lessons[i], open = isOpen(id);
    const head = l.blocks.find((x) => x.type === 'head') || l.blocks.find((x) => x.items);
    const g = span('g ar', head && !/[\u0600-\u06FF]/.test(l.title) ? head.items[0].t : ''); // буквы уже в названии - не повторяем g.dir = 'rtl'; g.lang = 'ar';
    const cls = [done[id] ? 'done' : seen.has(id) ? 'seen' : '', i === curIdx ? 'cur' : '', open ? '' : 'locked'].filter(Boolean).join(' ');
    return row(cls, done[id] ? KalimaIcons.svg('check') : open ? i + 1 : KalimaIcons.svg('lock'), l.title, g, () => { location.hash = id; });
  }
  function testRow(blk) {
    const key = `test-${blk.id}`, bd = done[key], open = isOpen(key);
    return row(`blk${bd ? ' done' : ''}${curBlock === blk.id ? ' cur' : ''}${open ? '' : ' locked'}`, KalimaIcons.svg(bd ? 'check' : open ? 'star' : 'lock'),
      'Большой тест раздела', span('sc', bd ? `${bd.score}/${bd.total}` : ''), () => { location.hash = key; });
  }
  function sectionRow(s) {
    if (!s.block) return lessonRow(s.lessons[0]);
    const n = s.lessons.filter((id) => done[id]).length, read = n === s.lessons.length, all = read && !!done[`test-${s.id}`], open = openSec.has(s.id);
    const li = document.createElement('li'); li.className = 'sect';
    const h = document.createElement('button');
    h.className = 'sectH'; h.setAttribute('aria-expanded', open);
    h.append(span('t', s.title), span('c', all ? '' : read ? 'остался тест' : isOpen(s.lessons[0]) ? `${n} из ${s.lessons.length}` : ''), span('chev', ''));
    if (all) h.querySelector('.c').innerHTML = KalimaIcons.svg('check');
    else if (!isOpen(s.lessons[0])) h.querySelector('.c').innerHTML = KalimaIcons.svg('lock');
    h.querySelector('.chev').innerHTML = KalimaIcons.svg('chevron-right');
    const ol = document.createElement('ol'); ol.hidden = !open;
    ol.append(...s.lessons.map(lessonRow), testRow(s.block));
    h.onclick = () => {
      ol.hidden = !ol.hidden;
      openSec[ol.hidden ? 'delete' : 'add'](s.id);
      h.setAttribute('aria-expanded', !ol.hidden);
    };
    li.append(h, ol);
    return li;
  }
  function renderList() {
    const secs = K.sections(lessons), last = LS.get('muallimLast', '');
    const next = K.nextStep(done, lessons, last);
    // Открываем раздел текущего урока, а на странице курса - раздел следующего шага.
    const here = curBlock ? `test-${curBlock}` : curIdx >= 0 ? lessons[curIdx].id : next;
    const mine = secs.find((s) => s.lessons.includes(here) || (s.block && `test-${s.id}` === here));
    if (mine && openedFor !== here) { openedFor = here; openSec.clear(); openSec.add(mine.id); }
    $('lessons').replaceChildren(...secs.map(sectionRow));
    const c = $('continue');
    c.hidden = !next;
    if (next) {
      const i = lessons.findIndex((l) => l.id === next);
      c.innerHTML = `<span><small></small><b></b></span>${KalimaIcons.svg('chevron-right')}`;
      c.querySelector('small').textContent = i < 0 ? 'Дальше: большой тест' : !last && !Object.keys(done).length ? 'Начать' : next === last ? 'Продолжить' : 'Дальше';
      c.querySelector('b').textContent = i >= 0 ? `Урок ${i + 1}. ${lessons[i].title}` : K.BLOCKS.find((b) => `test-${b.id}` === next).title;
      c.onclick = () => { location.hash = next; };
    }
    $('about').hidden = !!last || !!Object.keys(done).length; // объяснение нужно только новичку
    $('syncNote').hidden = !!(T?.session && T.session());
    const pr = K.progress(done, lessons);
    $('prog').hidden = false;
    $('progN').textContent = `${pr.count} из ${pr.total}`;
    $('progBar').style.width = `${Math.round((pr.count / pr.total) * 100)}%`;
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
    document.body.classList.remove('blockMode');
    setLocked(lockMode(l.id, [l]));
    renderVideo(l);
    // Урок-знакомство без теста: прячем тест, а сам урок считаем пройденным, как только его открыли.
    $('quizBox').hidden = !!l.noTest;
    document.querySelector('.steps [data-go="quizBox"]').hidden = !!l.noTest;
    if (l.noTest) {
      if (isOpen(l.id) && !done[l.id]) { done[l.id] = { score: 0, total: 0, at: Date.now() }; LS.set('muallimDone', done); }
    } else renderQuizIntro(lessonTarget(i));
    $('lbody').replaceChildren(...l.blocks.map((blk) => {
      if (blk.type === 'card') {
        // Карточка знака: сам знак на пустом кружке, название, и примеры «мягкая / твёрдая» с подписью под плиткой.
        const c = document.createElement('div'); c.className = 'hcard';
        const top = document.createElement('div'); top.className = 'htop';
        // Знак рисуем сами (пунктирный кружок + чёрточка): шрифты по-разному ставят огласовку на «◌», а здесь видно одинаково везде.
        const sg = document.createElement('span'); sg.className = 'hsign'; sg.setAttribute('aria-label', blk.sign);
        const mark = { 'َ': '<path d="M50 12 L30 26"/>', 'ِ': '<path d="M50 92 L30 106"/>', 'ُ': '<circle cx="45" cy="15" r="6"/><path d="M50 19 Q49 30 31 33"/>' }[[...blk.sign].pop()] || '';
        sg.innerHTML = `<svg viewBox="0 0 80 116" width="56" height="81" aria-hidden="true"><circle cx="40" cy="60" r="20" class="dot"/><g class="mk">${mark}</g></svg>`;
        const tx = document.createElement('span'); tx.className = 'htext'; tx.textContent = blk.text;
        top.append(sg, tx);
        const ex = document.createElement('div'); ex.className = 'hex';
        for (const it of blk.items) {
          const f = document.createElement('figure');
          const cap = document.createElement('figcaption'); cap.textContent = it.label;
          f.append(tileFor(it, l), cap); ex.append(f);
        }
        c.append(top, ex);
        return c;
      }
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
        p.className = 'playrow'; p.title = 'Прослушать ряд'; p.setAttribute('aria-label', 'Прослушать ряд'); p.innerHTML = KalimaIcons.svg('solid');
        p.onclick = () => { audioCtx(); playLine(blk.items, l, els); };
        div.append(p);
      }
      const g = document.createElement('div'); g.className = 'tiles' + kind; g._tiles = els; div.append(g);
      return div;
    }));
    layoutRows();
    // Заранее подгружаем звуки урока, чтобы нажатие звучало сразу (и они легли в кэш для офлайна).
    if (isOpen(l.id)) for (const blk of l.blocks) for (const it of blk.items || []) load(it.a);
    const ab = K.blockAfter(l.id), bb = i > 0 ? K.BLOCKS.find((b) => b.lessons[b.lessons.length - 1] === lessons[i - 1].id) : null;
    const nextHash = ab ? `test-${ab.id}` : i === lessons.length - 1 ? '' : lessons[i + 1].id;
    const prevHash = bb ? `test-${bb.id}` : i > 0 ? lessons[i - 1].id : '';
    $('next').textContent = nextHash ? 'Дальше ›' : 'К урокам';
    $('prev').disabled = i === 0;
    $('prev').onclick = () => { location.hash = prevHash; };
    $('next').onclick = () => { location.hash = nextHash; };
    seen.add(l.id); LS.set('muallimSeen', [...seen]); LS.set('muallimLast', l.id); LS.set('muallimLastAt', Date.now());
    pushSoon();
  }

  function route() {
    const id = decodeURIComponent(location.hash.slice(1));
    const i = lessons.findIndex((l) => l.id === id);
    $('now').hidden = true; current = null;
    curIdx = i;
    const blk = id.startsWith('test-') ? K.BLOCKS.find((b) => `test-${b.id}` === id) : null;
    curBlock = blk ? blk.id : null;
    document.body.classList.toggle('inLesson', i >= 0 || !!blk);
    window.KalimaSchool?.show(i >= 0 ? { course: COURSE_ID, id } : null);
    if (blk) {
      $('list').hidden = true; $('lesson').hidden = false;
      renderBlock(blk); renderList(); scrollTo(0, 0);
    } else if (i >= 0) {
      $('list').hidden = true; $('lesson').hidden = false;
      renderLesson(i); renderList(); scrollTo(0, 0);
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

  const vids = fetch('muallim/videos.json').then((r) => (r.ok ? r.json() : {})).then((d) => { videos = d.videos || {}; }).catch(() => {});
  // С сервера: подписка и видео (платные ссылки сервер отдаёт только с доступом).
  async function refreshServer() {
    if (!T?.videos) return false;
    let changed = false;
    if (T.access) {
      const u = await T.access.until();
      if (u !== undefined && u !== until) { until = u; LS.set('kalimaAccessUntil', u); changed = true; }
      if (u !== undefined && !isOpenPaid()) {
        // Подписки нет или кончилась — стираем платные уроки с устройства.
        if (lessons !== pubLessons) changed = true;
        await dropPaid();
      } else if (isOpenPaid() && T.lessons) {
        const rows = await T.lessons.content(COURSE_ID);
        if (rows && rows.length) {
          const before = JSON.stringify(lessons);
          applyContent(rows);
          await paidPut('content.json', JSON.stringify(rows), 'application/json');
          if (JSON.stringify(lessons) !== before) changed = true;
        }
      }
    }
    const sv = await T.videos(COURSE);
    if (sv && Object.keys(sv).length) {
      const before = JSON.stringify(videos);
      videos = { ...videos, ...sv };
      if (JSON.stringify(videos) !== before) changed = true;
    }
    return changed;
  }
  fetch('muallim/book.json').then((r) => r.json()).then(async (data) => {
    pubLessons = lessons = data.lessons || [];
    publicKeys = new Set(pubLessons.filter((l) => !l.locked).flatMap((l) => [...K.keysOf(l)]));
    av = data.av || 1;
    window.KalimaSchool?.titles(pubLessons);
    await Promise.all([vids, loadSavedContent()]);
    route();
    // Подтягиваем подписку, видео и прогресс из аккаунта; перерисовываем, если что-то изменилось
    // (но не посреди теста, чтобы не сбросить ответы).
    const [a, b] = await Promise.all([refreshServer(), pullProgress()]);
    if ((a || b) && !document.querySelector('#quizBox .qOpts')) route();
    saveAllPaid();
  }).catch(() => toast('Не удалось загрузить уроки — проверьте интернет.'));
})();
