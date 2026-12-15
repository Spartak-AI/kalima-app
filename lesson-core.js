// Уроки Kalima: тест «услышь и выбери» к уроку, повторение ошибок, прогресс.
// Без DOM: подключается страницей Муаллима и тестами (node --test tests/lesson-core.test.js).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KalimaLesson = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_Q = 8;        // вопросов по самому уроку
  const MAX_REVIEW = 2;   // плюс вопросы по прошлым ошибкам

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

    const past = shuffle(Object.entries(review).filter(([, r]) => r.lesson !== lesson.id), rand);
    let added = 0;
    for (const [a, r] of past) {
      if (added >= MAX_REVIEW) break;
      const from = lessons.find((l) => l.id === r.lesson);
      if (!from) continue;
      const fp = poolOf(from);
      const it = fp.find((x) => x.a === a);
      if (!it || qs.some((q) => q.item.a === a)) continue;
      qs.push(question(it, fp, before.concat(pool), rand, true));
      added++;
    }
    return qs.filter((q) => q.options.length >= 3);
  }

  // Ответ: ошибка уходит в повторение, верный ответ убирает слог оттуда.
  function answer(review, item, lessonId, ok) {
    const r = { ...review };
    if (ok) delete r[item.a];
    else r[item.a] = { lesson: lessonId, t: item.t };
    return r;
  }

  function progress(done, lessons) {
    return { count: lessons.filter((l) => done[l.id]).length, total: lessons.length };
  }

  return { poolOf, makeQuiz, similar, answer, progress };
});
