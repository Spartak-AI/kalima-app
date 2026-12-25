// Калима — общая логика «что делает фон»: разбор слова, перевод фразы, распознавание страницы, звёздочка карточки.
// Расширение (background.js) и сайт (web-api.js) создают её со своими адаптерами: api — запрос к серверу,
// store — хранилище (chrome.storage.local или localStorage). Так телефон и компьютер ведут себя одинаково.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KalimaOps = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MODEL = 'gpt-5.6-luna'; // только для ключей кэша — модель выбирает сервер
  const CACHE_PREFIX = 'cache:';
  const KEYS_TTL = 10 * 60 * 1000;

  const markWord = (sentence, start, end) => sentence.slice(0, start) + '⟦' + sentence.slice(start, end) + '⟧' + sentence.slice(end);
  const cardSlot = (kind, key) => `${kind}:${key}`;

  return function createOps({ api, store, lang, cards, signedIn, now = () => Date.now() }) {
    async function cached(key, fn) {
      const k = CACHE_PREFIX + key;
      const hit = await store.get(k);
      if (hit) return { ...hit, cached: true };
      const value = await fn();
      await store.set({ [k]: value });
      return value;
    }

    async function lookup({ word, sentence, start, end }) {
      const l = await lang();
      const result = await cached(`w:${MODEL}:${l}:${markWord(sentence, start, end)}`,
        () => api({ type: 'lookup', lang: l, word, sentence, start, end }));
      return { source: 'ai', ...result, word };
    }

    // Быстрый перевод (около секунды): только чтение, перевод и начальная форма — пока грузится полный разбор.
    async function lookupQuick({ word, sentence, start, end }) {
      const l = await lang();
      const marked = markWord(sentence, start, end);
      const full = await store.get(`${CACHE_PREFIX}w:${MODEL}:${l}:${marked}`);
      if (full) return { source: 'ai', ...full, word, full: true };
      const result = await cached(`q:${MODEL}:${l}:${marked}`,
        () => api({ type: 'lookupQuick', lang: l, word, sentence, start, end }));
      return { source: 'ai', ...result, word };
    }

    // Иъраб слова в этом предложении — отдельный режим карточки, без перевода.
    async function irab({ word, sentence, start, end }) {
      const l = await lang();
      const result = await cached(`i:${MODEL}:${l}:${markWord(sentence, start, end)}`,
        () => api({ type: 'irab', lang: l, word, sentence, start, end }));
      return { source: 'ai', ...result, word };
    }

    async function phrase({ text }) {
      const l = await lang();
      const withWords = text.trim().split(/\s+/).length <= 40;
      const result = await cached(`p3:${MODEL}:${l}:${withWords ? 'w' : ''}:${text}`, () => api({ type: 'phrase', lang: l, text }));
      return { source: 'ai', ...result, text };
    }

    // Распознавание: одна и та же страница, запрошенная дважды подряд, уходит на сервер один раз.
    const ocrInFlight = new Map();
    // fresh — кнопка ↻: мимо сохранённого и здесь, и на сервере.
    async function ocrPage({ key, image, fresh }) {
      const k = `ocr:${key}`;
      const hit = !fresh && await store.get(k);
      if (hit) return hit;
      if (ocrInFlight.has(k)) return ocrInFlight.get(k);
      const job = (async () => {
        const value = await api({ type: 'ocrPage', key, image, ...(fresh && { fresh: true }) });
        await store.set({ [k]: value });
        return value;
      })();
      ocrInFlight.set(k, job);
      try { return await job; } finally { ocrInFlight.delete(k); }
    }

    // ---- Карточки: сами карточки на сервере, здесь — «что уже сохранено», чтобы звёздочка загоралась сразу.
    // Все изменения списка идут по очереди. Пока список грузится с сервера, свои изменения
    // запоминаем и накладываем поверх загруженного — иначе снимок затёр бы только что нажатую звёздочку.
    let keysRefresh = null, keysQueue = Promise.resolve();
    const loading = new Set();
    function editKeys(edit) {
      const job = keysQueue.then(async () => {
        const keys = (await store.get('cardKeys')) || {};
        edit(keys);
        for (const edits of loading) edits.push(edit);
        await store.set({ cardKeys: keys });
      });
      keysQueue = job.catch(() => {});
      return job;
    }
    async function cardsAll() {
      const edits = [];
      loading.add(edits);
      try {
        const data = await api({ type: 'cardsAll' });
        await (keysQueue = keysQueue.then(async () => {
          const cardKeys = Object.fromEntries((data.cards || []).map((c) => [cardSlot(c.kind, c.key), c.id]));
          for (const edit of edits) edit(cardKeys);
          await store.set({ cardKeys, cardKeysAt: now() });
        }).catch(() => {}));
        return data;
      } finally { loading.delete(edits); }
    }
    function refreshCardKeys() {
      keysRefresh ??= cardsAll().finally(() => { keysRefresh = null; });
      return keysRefresh;
    }
    async function getCardKeys() {
      const keys = await store.get('cardKeys');
      if (!keys) {
        await refreshCardKeys().catch(() => {});
        return (await store.get('cardKeys')) || {};
      }
      if (now() - ((await store.get('cardKeysAt')) || 0) > KEYS_TTL) refreshCardKeys().catch(() => {}); // мог сохранить на другом устройстве
      return keys;
    }
    function setCardKey(slot, id) {
      return editKeys((keys) => { if (id) keys[slot] = id; else delete keys[slot]; });
    }

    // Лицо карточки: слово — в словарной форме (решение пользователя), фраза — как выделена.
    function cardFace(kind, data) {
      if (kind === 'word') return cards.wordFace(data);
      const text = data?.text || '';
      return { key: cards.normalizeKey(text, 'phrase'), front: data?.arabic || text };
    }

    async function cardState({ kind, data }) {
      if (!(await signedIn())) return { saved: false, id: null };
      const id = (await getCardKeys())[cardSlot(kind, cardFace(kind, data).key)] || null;
      return { saved: !!id, id };
    }

    async function cardToggle({ kind, data, sentence, url, title }) {
      if (kind !== 'word' && kind !== 'phrase') throw Object.assign(new Error('Неверный вид карточки.'), { user: true });
      const { key, front } = cardFace(kind, data);
      if (!key) throw Object.assign(new Error('Нечего сохранять.'), { user: true });
      const slot = cardSlot(kind, key);
      const id = (await getCardKeys())[slot];
      if (id) {
        await api({ type: 'cardRemove', id });
        await setCardKey(slot, null);
        return { saved: false, id: null };
      }
      const src = cards.sourceOf(url || '', title || '');
      const { cached: _c, source: _s, ...clean } = data; // служебные поля ответа не храним
      const card = await api({
        type: 'cardSave', kind, key, front,
        data: clean, sentence: sentence || '', root: data.root || null,
        source_url: url || '', source_title: title || '', source_key: src.key, source_name: src.name,
      });
      await setCardKey(slot, card.id);
      return { saved: true, id: card.id };
    }

    async function cardRemove({ id }) {
      const r = await api({ type: 'cardRemove', id });
      await editKeys((keys) => { for (const k of Object.keys(keys)) if (keys[k] === id) delete keys[k]; });
      return r;
    }

    return { lookup, lookupQuick, irab, phrase, ocrPage, cardsAll, refreshCardKeys, cardState, cardToggle, cardRemove, markWord };
  };
});
