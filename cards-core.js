// Калима — логика карточек без зависимостей.
// Подключается в background.js (importScripts), cards.html (<script>) и тестах Node (require).
(function (root) {
  const DAY = 864e5;
  const MIN = 6e4;

  // Огласовки, в т.ч. коранические знаки U+08D3–08FF (открытый танвин и др.).
  const HARAKAT = /[ً-ٰٟۖ-ۭ࣓-ࣿ]/g;
  const TATWEEL = /ـ/g;
  // Невидимые: ZWSP/ZWNJ/ZWJ/LRM/RLM, ALM, изоляторы направления, BOM.
  const INVISIBLE = /[​-‏؜⁦-⁩﻿]/g;
  const ALEFS = /[أإآٱ]/g;
  const PUNCT = /[،؛؟.,!?«»"]/g;

  function normalizeKey(text, kind = 'word') {
    let s = String(text || '').normalize('NFC')
      .replace(INVISIBLE, '').replace(HARAKAT, '').replace(TATWEEL, '')
      .replace(ALEFS, 'ا').replace(/ک/g, 'ك').replace(/ی/g, 'ي');
    if (kind === 'phrase') s = s.replace(PUNCT, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  // Корень для поиска и группировки: «ك ت ب», «ك-ت-ب» и «كتب» — одно и то же.
  function rootKey(root) {
    return normalizeKey(root).replace(/[\s\-–—_.]/g, '');
  }

  function stripPdf(name) {
    return String(name || '').replace(/\.pdf$/i, '').trim();
  }

  function sourceOf(url, title) {
    let u;
    try { u = new URL(url); } catch { u = null; }
    if (u && u.protocol === 'chrome-extension:' && /\/reader\.html$/.test(u.pathname)) {
      const name = stripPdf(String(title || '').replace(/\s+[—-]\s+(?:Калима|Kalima)$/, '')) || 'PDF';
      return { key: `pdf:${name}`, name };
    }
    // Читалка на сайте (телефон): книга называется в заголовке страницы «<книга> — Калима».
    if (u && /^https?:$/.test(u.protocol) && /\/read\.html$/.test(u.pathname)) {
      const t = String(title || '');
      const name = /\s+[—-]\s+(?:Калима|Kalima)$/.test(t) ? stripPdf(t.replace(/\s+[—-]\s+(?:Калима|Kalima)$/, '')) : '';
      return { key: `pdf:${name || 'Читалка'}`, name: name || 'Читалка' };
    }
    if (u && /\.pdf$/i.test(u.pathname)) {
      let last = u.pathname.split('/').pop();
      try { last = decodeURIComponent(last); } catch { /* оставить как есть */ }
      const name = stripPdf(last) || 'PDF';
      return { key: `pdf:${name}`, name };
    }
    const host = u && u.hostname ? u.hostname.replace(/^www\./, '') : 'Без источника';
    return { key: `site:${host}`, name: host };
  }

  function newSched() {
    return { interval: 0, ease: 2.5, reps: 0, lapses: 0, last: null };
  }

  const round2 = (x) => Math.round(x * 100) / 100;

  // grade: 0 — не помню, 1 — с трудом, 2 — помню.
  function nextSched(s, grade, now) {
    const cur = { ...newSched(), ...(s || {}) };
    const next = { ...cur, last: now };
    if (grade === 0) {
      next.interval = 0;
      next.reps = 0;
      next.lapses = cur.lapses + 1;
      next.ease = round2(Math.max(1.3, cur.ease - 0.2));
      return { sched: next, due: now + 10 * MIN };
    }
    if (grade === 1) {
      next.interval = round2(Math.max(1, cur.interval * 1.2));
      next.ease = round2(Math.max(1.3, cur.ease - 0.15));
    } else {
      next.interval = cur.reps === 0 ? 1 : cur.reps === 1 ? 3 : round2(Math.max(1, cur.interval) * cur.ease);
    }
    next.reps = cur.reps + 1;
    return { sched: next, due: now + Math.round(next.interval * DAY) };
  }

  const isInt = (x, max) => Number.isInteger(x) && x >= 0 && x <= max;
  function validSched(s) {
    if (!s || typeof s !== 'object') return false;
    return typeof s.interval === 'number' && s.interval >= 0 && s.interval <= 36500
      && typeof s.ease === 'number' && s.ease >= 1.3 && s.ease <= 5
      && isInt(s.reps, 100000) && isInt(s.lapses, 100000)
      && (s.last === null || (typeof s.last === 'number' && Number.isFinite(s.last)));
  }

  const dueMs = (card, dir) => Date.parse(card[`due_${dir}`]) || 0;
  const isNew = (card, dir) => {
    const s = card.sched && card.sched[dir];
    return !s || (s.reps === 0 && s.lapses === 0 && s.last == null);
  };

  // onlyIds — повторить выбранные вручную: срок и лимит новых не важны.
  function pickQueue(cards, opts) {
    const { dir, mode, collectionId, now, newLimit = 20, rnd = Math.random, onlyIds } = opts;
    const only = onlyIds ? new Set(onlyIds) : null;
    const due = [], fresh = [];
    for (const card of cards) {
      if (only && !only.has(card.id)) continue;
      if (!only && collectionId !== undefined && (card.collection_id ?? null) !== collectionId) continue;
      if (mode === 'write' && card.kind !== 'word') continue;
      const d = mode === 'write' ? 'ru' : dir === 'mix' ? (rnd() < 0.5 ? 'ar' : 'ru') : dir;
      if (!only && dueMs(card, d) > now) continue;
      (isNew(card, d) ? fresh : due).push({ card, dir: d });
    }
    due.sort((a, b) => dueMs(a.card, a.dir) - dueMs(b.card, b.dir));
    return [...due, ...(only ? fresh : fresh.slice(0, newLimit))];
  }

  // Насколько выучено одно направление: серое — новое, жёлтое — учу, зелёное — интервал от недели.
  function level(s) {
    if (!s || (s.reps === 0 && s.lapses === 0 && s.last == null)) return 'new';
    return s.interval >= 7 ? 'known' : 'learning';
  }

  // Слово сохраняем в словарной форме: «وَالرَّقِيقَ» → «رَقِيق». Нет словарной формы (частица) — как в тексте.
  function wordFace(data) {
    const front = (data && (data.lemma || data.vocalized || data.word)) || '';
    return { key: normalizeKey(front), front };
  }

  function checkAnswer(input, target, strict) {
    if (strict) {
      const clean = (x) => String(x || '').normalize('NFC').replace(TATWEEL, '').trim();
      const a = clean(input);
      return a !== '' && a === clean(target);
    }
    const a = normalizeKey(input);
    return a !== '' && a === normalizeKey(target);
  }

  function cardText(card, dir) {
    const d = card.data || {};
    // У слова на карточке — словарная форма, значит и перевод — её; перевод «в тексте» уходит в пример.
    const translation = (card.kind === 'word' && d.lemma && d.lemma_translation) || d.translation || '';
    return dir === 'ru'
      ? { question: translation, answer: card.front }
      : { question: card.front, answer: translation };
  }

  function shuffle(list, rnd) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function makeChoices(card, pool, dir, rnd = Math.random) {
    const right = cardText(card, dir).answer;
    const seen = new Set([right]);
    const others = [];
    for (const c of shuffle(pool, rnd)) {
      if (c.id === card.id) continue;
      const a = cardText(c, dir).answer;
      if (!a || seen.has(a)) continue;
      seen.add(a);
      others.push(a);
      if (others.length === 3) break;
    }
    if (others.length < 3) return null;
    return shuffle([right, ...others], rnd);
  }

  // Выполнить fn для каждого элемента, не больше limit одновременно (массовое удаление карточек).
  // После первой ошибки новые не запускаются; ошибка уходит наружу, когда начатые закончатся.
  async function runLimited(items, limit, fn) {
    const out = new Array(items.length);
    let next = 0, failed = null;
    const worker = async () => {
      while (!failed && next < items.length) {
        const i = next++;
        try { out[i] = await fn(items[i], i); } catch (e) { failed ??= e; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    if (failed) throw failed;
    return out;
  }

  // Голос телефона читает последнее слово «с остановкой» и глотает конечную огласовку (فَضَّلَ → «фаддаль»).
  // Для озвучки дописываем букву долготы после конечной фатхи/даммы/кясры — гласный звучит. Танвин не трогаем.
  const LONG = { 'َ': 'ا', 'ُ': 'و', 'ِ': 'ي' };
  function speechForm(text) {
    return String(text || '').replace(/([َُِ])(ّ?)([\s.,!?،؟]*)$/u, (m, v, sh, tail) => v + sh + LONG[v] + tail);
  }

  const api = { speechForm, normalizeKey, rootKey, wordFace, level, sourceOf, newSched, nextSched, validSched, pickQueue, checkAnswer, makeChoices, cardText, runLimited };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KalimaCards = api;
})(globalThis);
