// Уроки Kalima: тест «услышь и выбери» к уроку, повторение ошибок, прогресс.
// Без DOM: подключается страницей Муаллима и тестами (node --test tests/lesson-core.test.js).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KalimaLesson = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_Q = 8;        // вопросов по самому уроку
  const MAX_REVIEW = 2;   // плюс вопросы по прошлым ошибкам
  const MIN_ALPHA_Q = 5;  // в уроке алфавита вопросов на звук не меньше (добираем прошлыми буквами)

  // Буквы, которые легко спутать: на них и строятся неверные варианты.
  const GROUPS = ['بتثنيى', 'جحخ', 'دذ', 'رز', 'سش', 'صض', 'طظ', 'عغ', 'فق', 'هة', 'اأإآٱء'];
  const GROUP = {};
  GROUPS.forEach((g, i) => { for (const ch of g) GROUP[ch] = i; });

  // Только буквы, без огласовок и знаков.
  const letters = (t) => [...String(t)].filter((c) => /[ء-يٱ]/.test(c));

  // Насколько слоги похожи на вид: сколько пар разных, но легко путаемых букв.
  function similar(a, b) {
    const A = letters(a), B = letters(b);
    let n = 0;
    for (const x of A) for (const y of B) if (x !== y && GROUP[x] !== undefined && GROUP[x] === GROUP[y]) n++;
    return n;
  }

  // Слоги и слова урока без повторов (по написанию и по звуку).
  function poolOf(lesson) {
    const seenT = new Set(), seenA = new Set(), out = [];
    for (const b of lesson.blocks || []) {
      if (b.type !== 'head' && b.type !== 'row') continue;
      for (const it of b.items) {
        if (seenT.has(it.t) || seenA.has(it.a)) continue;
        seenT.add(it.t); seenA.add(it.a); out.push(it);
      }
    }
    return out;
  }

  function shuffle(arr, rand) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // Неверные варианты: сначала похожие на вид, потом той же длины, остальное случайно.
  function distractors(target, candidates, k, rand) {
    const len = letters(target.t).length;
    const usedT = new Set([target.t]), usedA = new Set([target.a]);
    const ranked = shuffle(candidates, rand)
      .map((c) => ({ c, sim: similar(c.t, target.t), dl: Math.abs(letters(c.t).length - len) }))
      .sort((x, y) => (y.sim > 0) - (x.sim > 0) || x.dl - y.dl);
    const out = [];
    for (const { c } of ranked) {
      if (out.length >= k) break;
      if (usedT.has(c.t) || usedA.has(c.a)) continue;
      usedT.add(c.t); usedA.add(c.a); out.push(c);
    }
    return out;
  }

  function question(item, pool, extra, rand, review) {
    let wrong = distractors(item, pool, 3, rand);
    if (wrong.length < 3) {
      const taken = new Set(wrong.map((x) => x.t));
      wrong = wrong.concat(distractors(item, extra.filter((x) => !taken.has(x.t)), 3 - wrong.length, rand));
    }
    const options = shuffle([item, ...wrong], rand);
    return { item, options, answer: options.indexOf(item), review: !!review };
  }

  // Тест к уроку: до 8 вопросов по уроку и до 2 по прошлым ошибкам.
  function makeQuiz(lesson, lessons, review = {}, rand = Math.random) {
    const pool = poolOf(lesson);
    const idx = lessons.indexOf(lesson);
    // Запас вариантов для маленьких уроков: слоги из уже пройденных уроков.
    const before = lessons.slice(0, Math.max(idx, 0)).flatMap(poolOf);
    const qs = shuffle(pool, rand).slice(0, MAX_Q).map((it) => question(it, pool, before, rand, false));
    // В уроке алфавита 2-3 буквы, вопросов мало: добавляем буквы из прошлых уроков алфавита, ближние первыми.
    if (isAlpha(lesson)) {
      const prev = lessons.slice(0, Math.max(idx, 0)).filter(isAlpha).reverse().flatMap(poolOf);
      for (const it of prev) {
        if (qs.length >= MIN_ALPHA_Q) break;
        if (!qs.some((q) => q.item.a === it.a)) qs.push(question(it, before.concat(pool), [], rand, true));
      }
    }

    const past = shuffle(Object.entries(review).filter(([, r]) => r.lesson !== lesson.id), rand);
    let added = 0;
    for (const [a, r] of past) {
      if (added >= MAX_REVIEW) break;
      // Повторяем только уроки ниже текущего: ошибки из уроков дальше по книге (человек туда просто заглянул)
      // в тест не берём - этих букв он ещё не проходил.
      const from = lessons.find((l) => l.id === r.lesson);
      if (!from || lessons.indexOf(from) >= idx) continue;
      const fp = poolOf(from);
      const it = fp.find((x) => x.a === a);
      if (!it || qs.some((q) => q.item.a === a)) continue;
      qs.push(question(it, fp, before.concat(pool), rand, true));
      added++;
    }
    if (isAlpha(lesson)) qs.push(...dotQuestions(pool, 2, rand));
    // В первом уроке алфавита всего две буквы: там вопрос «какая прозвучала» с двумя вариантами.
    return qs.filter((q) => q.options.length >= (isAlpha(lesson) ? 2 : 3));
  }

  // ---------- Вопросы на точки (уроки алфавита) ----------
  const DOTS = { 'ب': 1, 'ت': 2, 'ث': 3, 'ج': 1, 'خ': 1, 'ذ': 1, 'ز': 1, 'ش': 3, 'ض': 1, 'ظ': 1, 'غ': 1, 'ف': 1, 'ق': 2, 'ن': 1, 'ي': 2 };
  const DOT_LABELS = ['без точек', 'одна точка', 'две точки', 'три точки'];
  const dots = (t) => DOTS[letters(t)[0]] || 0;
  const isAlpha = (l) => /^alpha\d/.test(l.id);
  // «Сколько точек у этой буквы?» Чаще спрашиваем про буквы с точками.
  function dotQuestions(pool, k, rand) {
    const withDots = shuffle(pool.filter((it) => letters(it.t).length === 1 && dots(it.t) > 0), rand);
    const plain = shuffle(pool.filter((it) => letters(it.t).length === 1 && dots(it.t) === 0), rand);
    return withDots.concat(plain).slice(0, k).map((it) => {
      const options = DOT_LABELS.map((t) => ({ t, a: `dots:${t}` }));
      return { kind: 'dots', item: it, options, answer: dots(it.t), review: false };
    });
  }

  // Ответ: ошибка уходит в повторение, верный ответ убирает слог оттуда.
  function answer(review, item, lessonId, ok) {
    const r = { ...review };
    if (ok) delete r[item.a];
    else r[item.a] = { lesson: lessonId, t: item.t };
    return r;
  }

  // Блоки книги для большого теста. Деление по темам: буквы группами по 5-6 уроков, потом мадд, потом ташдид и танвин.
  const BLOCKS = [
    { id: 'b1', title: 'Алфавит: часть 1', lessons: ['alpha01', 'alpha02', 'alpha03', 'alpha04', 'alpha05', 'alpha06', 'alpha07'] },
    { id: 'b1b', title: 'Алфавит: часть 2', lessons: ['alpha08', 'alpha09', 'alpha10', 'alpha11', 'alpha12', 'alpha13', 'alpha14'] },
    { id: 'b1r', title: 'Хамза и первые буквы', lessons: ['hamza', 'ra', 'za', 'mim', 'ta'] },
    { id: 'b2', title: 'Буквы ن ي ب ك ل و', lessons: ['nun', 'ya', 'ba', 'kaf', 'lam', 'waw'] },
    { id: 'b3', title: 'Буквы ه ف ق ش س ث', lessons: ['ha', 'fa', 'qaf', 'shin', 'sin', 'tha'] },
    { id: 'b4', title: 'Буквы ص ط ج خ ح غ', lessons: ['sad', 'tta', 'jim', 'kha', 'hha', 'ghayn'] },
    { id: 'b5', title: 'Буквы ع د ض ذ ظ', lessons: ['ayn', 'dal', 'dad', 'dhal', 'zha'] },
    { id: 'b6', title: 'Мадд: долгие гласные', lessons: ['madd', 'ex1'] },
    { id: 'b7', title: 'Ташдид и танвин', lessons: ['shadda', 'tanwin', 'shadda-tanwin'] },
  ];
  const BLOCK_Q = 15;

  // Блок, чей большой тест стоит сразу после этого урока (или null).
  function blockAfter(lessonId) {
    return BLOCKS.find((b) => b.lessons[b.lessons.length - 1] === lessonId) || null;
  }

  // Большой тест блока: вопросы поровну из всех уроков блока, варианты из всего блока,
  // поэтому рядом оказываются похожие буквы из разных уроков.
  function makeBlockQuiz(block, lessons, review = {}, rand = Math.random) {
    const bl = block.lessons.map((id) => lessons.find((l) => l.id === id)).filter(Boolean);
    const seenT = new Set(), seenA = new Set();
    const pools = bl.map((l) => shuffle(poolOf(l).filter((it) => {
      if (seenT.has(it.t) || seenA.has(it.a)) return false;
      seenT.add(it.t); seenA.add(it.a); return true;
    }), rand));
    const all = pools.flat();
    const targets = [];
    for (let round = 0; targets.length < BLOCK_Q && pools.some((p) => p.length > round); round++) {
      for (const p of shuffle(pools, rand)) if (p[round] && targets.length < BLOCK_Q) targets.push(p[round]);
    }
    const qs = targets.map((it) => question(it, all, [], rand, false));
    if (bl.length && bl.every(isAlpha)) qs.push(...dotQuestions(all, 3, rand));
    return qs.filter((q) => q.options.length >= 3);
  }

  // ---------- Прогресс с двух устройств: телефон и компьютер ----------
  // Вид: { done: {key: {score,total,at}}, review: {a: {lesson,t}}, seen: [id], last, lastAt }.
  function merge(x, y) {
    x = x || {}; y = y || {};
    const done = { ...(x.done || {}) };
    for (const [k, v] of Object.entries(y.done || {})) if (!done[k] || (v.at || 0) > (done[k].at || 0)) done[k] = v;
    const ly = (y.lastAt || 0) > (x.lastAt || 0);
    return {
      done,
      review: { ...(x.review || {}), ...(y.review || {}) },
      seen: [...new Set([...(x.seen || []), ...(y.seen || [])])],
      last: (ly ? y.last : x.last) || x.last || y.last || '',
      lastAt: Math.max(x.lastAt || 0, y.lastAt || 0),
    };
  }
  // Одинаковы ли два прогресса (чтобы не отправлять на сервер то, что там уже есть).
  function same(x, y) {
    const norm = (p) => JSON.stringify({ d: Object.keys(p.done).sort().map((k) => [k, p.done[k].score, p.done[k].at || 0]),
      r: Object.keys(p.review).sort(), s: [...p.seen].sort(), l: p.last });
    return norm(merge(x, {})) === norm(merge(y, {}));
  }

  // ---------- Что бесплатно ----------
  // Бесплатно весь алфавит (первый блок) и его большой тест; остальное открывает подписка.
  // Бесплатно весь алфавит (оба блока с большими тестами) и урок-знакомство «Огласовки».
  const FREE = new Set([...BLOCKS.slice(0, 2).flatMap((b) => [...b.lessons, `test-${b.id}`]), 'harakat']);
  const isFree = (key) => FREE.has(key);
  // until: до какого времени (мс) открыт доступ, или null.
  const isOpen = (key, until, now = Date.now()) => isFree(key) || (!!until && until > now);

  // ---------- Открытое и платное содержимое книги ----------
  // Открытый файл: бесплатные уроки целиком, платные только с названием (locked, без слогов и звуков).
  // Платные уроки уходят в закрытую базу, их звуки в закрытое хранилище.
  const keysOf = (l) => { const out = new Set(); JSON.stringify(l, (k, v) => { if (k === 'a' && typeof v === 'string') out.add(v); return v; }); return out; };
  function splitBook(book) {
    const freeKeys = new Set(), paidKeys = new Set(), paid = [];
    const lessons = book.lessons.map((l, pos) => {
      if (isFree(l.id)) { keysOf(l).forEach((k) => freeKeys.add(k)); return l; }
      keysOf(l).forEach((k) => paidKeys.add(k));
      paid.push({ lesson: l.id, pos, data: l });
      return { id: l.id, title: l.title, ...(l.note ? { note: l.note } : {}), locked: true, blocks: [] };
    });
    const paidOnly = new Set([...paidKeys].filter((k) => !freeKeys.has(k)));
    return { pub: { ...book, lessons }, paid, freeKeys, paidKeys, paidOnly };
  }
  // Подставляет полученные с сервера уроки ({lesson, data}) вместо заглушек.
  function withPaid(lessons, rows) {
    const by = new Map(rows.map((r) => [r.lesson, r.data]));
    return lessons.map((l) => (l.locked && by.has(l.id) ? by.get(l.id) : l));
  }

  function progress(done, lessons) {
    return { count: lessons.filter((l) => done[l.id]).length, total: lessons.length };
  }

  // Разделы страницы курса: блоки по порядку, уроки вне блоков стоят отдельной строкой (block: null).
  function sections(lessons) {
    const out = [];
    for (const l of lessons) {
      const block = BLOCKS.find((b) => b.lessons.includes(l.id)) || null;
      const last = out[out.length - 1];
      if (block && last?.block === block) last.lessons.push(l.id);
      else out.push({ id: block ? block.id : l.id, title: block ? block.title : l.title, block, lessons: [l.id] });
    }
    return out;
  }
  // Что делать сейчас: недоделанный последний урок, иначе ближайшее непройденное после него. null - пройдено всё.
  function nextStep(done, lessons, last) {
    const steps = lessons.flatMap((l) => { const b = blockAfter(l.id); return b ? [l.id, `test-${b.id}`] : [l.id]; });
    const at = steps.indexOf(last);
    return [...steps.slice(Math.max(at, 0)), ...steps.slice(0, Math.max(at, 0))].find((s) => !done[s]) || null;
  }

  return { sections, nextStep, poolOf, makeQuiz, similar, answer, progress, BLOCKS, blockAfter, makeBlockQuiz, dots, DOT_LABELS, merge, same, isFree, isOpen, splitBook, withPaid, keysOf };
});
