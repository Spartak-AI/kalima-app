// Kalima на сайте (телефон): вход по коду из письма и запросы к серверу.
// Тот же интерфейс, что у transport-ext.js в расширении: страница карточек не знает, где она работает.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else {
    const createWebApi = factory();
    root.KalimaTransport = createWebApi({
      fetch: root.fetch.bind(root), storage: root.localStorage, now: () => Date.now(),
      onLogin: (note) => root.KalimaLogin?.show(note),
      onOpenCards: () => { root.location.href = 'index.html'; },
      ops: root.KalimaOps, cards: root.KalimaCards,
    });
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Адрес проекта и публичный (publishable) ключ — не секрет, как и в расширении.
  const SUPABASE_URL = 'https://api.kalima-arabic.com';
  const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk3Nzc0MzQwLCJleHAiOjE5NTU0NTQzNDB9.6u8wpIwWPjgl0Q0RU-EWES-j3wRJTuKzwJg0KFwXOKU';
  const API = `${SUPABASE_URL}/functions/v1/kalima`;
  const SESSION = 'kalimaSession';
  const LOGIN_CODES = ['signed_out', 'device_removed', 'no_access', 'expired'];
  const NO_NET = 'Нет связи с сервером Kalima. Проверьте интернет.';

  class UserError extends Error {
    constructor(message, code = '') { super(message); this.code = code; }
  }

  function authError(status, data) {
    const msg = data?.msg || data?.message || data?.error_description || '';
    const code = data?.error_code || data?.code || '';
    if (/доступ не открыт/i.test(msg) || /hook/i.test(code) || /hook/i.test(msg)) {
      return 'Для этой почты доступ не открыт. Напишите владельцу Kalima.';
    }
    if (code === 'otp_expired' || /expired|invalid/i.test(msg)) return 'Код неверный или устарел. Запросите новый.';
    if (status === 429 || /rate_limit/.test(code)) return 'Слишком часто. Подождите минуту и попробуйте снова.';
    return msg || `Ошибка входа (${status}).`;
  }

  // Разбор, фразы, распознавание и звёздочка — общая с расширением логика (ops-core.js).
  const OPS = ['lookup', 'lookupQuick', 'irab', 'phrase', 'ocrPage', 'cardState', 'cardToggle', 'cardRemove', 'cardsAll'];

  return function createWebApi({ fetch, storage, now, onLogin, onOpenCards, label, ops, cards }) {
    const readSession = () => { try { return JSON.parse(storage.getItem(SESSION) || 'null'); } catch { return null; } };
    const clearSession = () => storage.removeItem(SESSION);

    function saveSession(d) {
      const s = {
        access_token: d.access_token,
        refresh_token: d.refresh_token,
        expires_at: d.expires_at ? d.expires_at * 1000 : now() + (d.expires_in || 3600) * 1000,
        email: d.user?.email || readSession()?.email || '',
      };
      storage.setItem(SESSION, JSON.stringify(s));
      return s;
    }

    async function authFetch(path, body) {
      let res;
      try {
        res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
          method: 'POST', headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY }, body: JSON.stringify(body),
        });
      } catch { throw new UserError(NO_NET); }
      return { status: res.status, ok: res.ok, data: await res.json().catch(() => ({})) };
    }

    // Токен живёт час; обновляем заранее и только одним запросом (старый refresh-токен сразу гаснет).
    let refreshing = null;
    async function accessToken() {
      const s = readSession();
      if (!s) throw new UserError('Чтобы сохранять слова и книги, войдите по почте. Пришлём код, пароль не нужен.', 'signed_out');
      if (s.expires_at - now() > 60_000) return s.access_token;
      refreshing ??= (async () => {
        const r = await authFetch('token?grant_type=refresh_token', { refresh_token: s.refresh_token });
        if (!r.ok || !r.data.access_token) {
          if (r.status >= 400 && r.status < 500) clearSession();
          throw new UserError('Сеанс истёк. Войдите снова.', 'signed_out');
        }
        return saveSession(r.data).access_token;
      })().finally(() => { refreshing = null; });
      return refreshing;
    }

    async function call(msg, api = API) {
      const token = await accessToken();
      let res;
      try {
        res = await fetch(api, {
          method: 'POST',
          headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY, authorization: `Bearer ${token}` },
          body: JSON.stringify(msg),
        });
      } catch { throw new UserError(NO_NET); }
      const data = await res.json().catch(() => null);
      if (data?.ok) return data.data;
      const code = data?.code || '';
      if (LOGIN_CODES.includes(code)) clearSession();
      throw new UserError(data?.error || `Сервер Kalima не ответил (${res.status}). Попробуйте ещё раз.`, code);
    }

    // Хранилище для кэша и «что уже сохранено» — localStorage (на телефоне его хватает: там только текст).
    const STORE = 'kalimaStore:';
    const store = {
      get: async (k) => { try { return JSON.parse(storage.getItem(STORE + k) || 'null') ?? undefined; } catch { return undefined; } },
      set: async (obj) => {
        for (const [k, v] of Object.entries(obj)) {
          try { storage.setItem(STORE + k, JSON.stringify(v)); } catch { /* место кончилось — кэш не обязателен */ }
        }
      },
      remove: async (keys) => { for (const k of [].concat(keys)) storage.removeItem(STORE + k); },
    };
    const kalimaOps = ops && cards ? ops({
      api: call, store, cards, lang: async () => 'ru', signedIn: async () => !!readSession(),
    }) : null;

    // Как ответ фона расширения: никогда не бросает, а возвращает { ok, data } или { ok: false, error, code }.
    async function send(msg) {
      if (msg?.type === 'openOptions') { onLogin?.(); return { ok: true, data: true }; }
      if (msg?.type === 'openCards') { onOpenCards?.(); return { ok: true, data: true }; }
      try {
        if (kalimaOps && OPS.includes(msg?.type)) return { ok: true, data: await kalimaOps[msg.type](msg) };
        return { ok: true, data: await call(msg) };
      }
      catch (e) {
        if (LOGIN_CODES.includes(e.code)) onLogin?.(e.message); // на сайте сразу экран входа с причиной
        return { ok: false, error: e.message || 'Ошибка.', code: e.code || '' };
      }
    }

    async function sendCode(email) {
      email = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError('Проверьте адрес почты.');
      const r = await authFetch('otp', { email, create_user: true });
      if (!r.ok) throw new UserError(authError(r.status, r.data));
      return { email };
    }

    async function verifyCode(email, code) {
      email = String(email || '').trim().toLowerCase();
      code = String(code || '').replace(/\D/g, '');
      if (code.length < 6) throw new UserError('Введите код из письма.');
      const r = await authFetch('verify', { type: 'email', email, token: code });
      if (!r.ok || !r.data.access_token) throw new UserError(authError(r.status, r.data));
      saveSession(r.data);
      storage.removeItem(STORE + 'cardKeys'); storage.removeItem(STORE + 'cardKeysAt'); // карточки другого аккаунта
      try {
        // Привязываем это устройство; телефон это или компьютер, решает сервер.
        return await call({ type: 'register', label: (label || 'Телефон · браузер').slice(0, 80) });
      } catch (e) { clearSession(); throw e; }
    }

    // Вопрос перед выходом: неотправленные записи уроков удалятся вместе со входом.
    const signOutAsk = () => (Number(storage.getItem('kalimaUnsent')) ? 'На телефоне есть запись урока, которую вы ещё не отправили. Если выйти, она удалится. Всё равно выйти?' : '');

    function signOut() {
      const s = readSession();
      clearSession();
      storage.removeItem(STORE + 'cardKeys'); storage.removeItem(STORE + 'cardKeysAt'); // карточки — этого аккаунта
      storage.removeItem('kalimaCardsCache'); // список слов на телефоне - тоже
      storage.removeItem('kalimaSchool'); storage.removeItem('kalimaRole'); storage.removeItem('kalimaUnsent'); storage.removeItem('kalimaNews'); // сдача уроков и роль
      // Уведомления этого аккаунта на телефон больше не нужны.
      let push = null; try { push = JSON.parse(storage.getItem('kalimaPush')); } catch { /* нет */ }
      storage.removeItem('kalimaPush');
      if (push && s?.access_token) {
        fetch(`${SUPABASE_URL}/functions/v1/school`, {
          method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY, authorization: `Bearer ${s.access_token}` },
          body: JSON.stringify({ type: 'pushOff', endpoint: push.endpoint }),
        }).catch(() => {});
      }
      try { globalThis.indexedDB?.deleteDatabase('kalima-voice'); } catch { /* неотправленных записей нет */ }
      if (s?.access_token) {
        fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
          method: 'POST', headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${s.access_token}` },
        }).catch(() => {});
      }
    }

    const prefs = {
      get: async (key, fallback) => { const v = storage.getItem(`kalimaPref:${key}`); return v == null ? fallback : JSON.parse(v); },
      set: async (key, value) => storage.setItem(`kalimaPref:${key}`, JSON.stringify(value)),
    };

    // Окошко разбора: на сайте всегда включено и открывается нажатием (настроек, как в расширении, нет).
    const settings = { get: async (defaults) => ({ ...defaults, enabled: true, trigger: 'click' }), onChange() {} };

    // Прогресс уроков в аккаунте (таблица lesson_progress, ученик видит только свою строку).
    // Не бросает: без входа или без сети возвращает null / false, урок работает дальше по памяти браузера.
    const REST = `${SUPABASE_URL}/rest/v1/lesson_progress`;
    const progress = {
      async get(course) {
        if (!readSession()) return null;
        try {
          const token = await accessToken();
          const r = await fetch(`${REST}?course=eq.${encodeURIComponent(course)}&select=data`, {
            headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}` },
          });
          if (!r.ok) return null;
          const rows = await r.json();
          return rows[0]?.data || {};
        } catch { return null; }
      },
      async put(course, data) {
        if (!readSession()) return false;
        try {
          const token = await accessToken();
          const r = await fetch(`${REST}?on_conflict=user_id,course`, {
            method: 'POST',
            headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json',
              prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify([{ course, data, updated_at: new Date(now()).toISOString() }]),
          });
          return r.ok;
        } catch { return false; }
      },
    };

    // Подписка: до какого времени (мс) открыты платные уроки. null — доступа нет или не вошёл,
    // undefined — не удалось спросить сервер (нет сети), тогда страница берёт сохранённое значение.
    const access = {
      async until() {
        if (!readSession()) return null;
        try {
          const token = await accessToken();
          const r = await fetch(`${SUPABASE_URL}/rest/v1/access?select=until`, {
            headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}` },
          });
          if (!r.ok) return undefined;
          const rows = await r.json();
          return rows[0]?.until ? Date.parse(rows[0].until) : null;
        } catch { return undefined; }
      },
    };

    // Видео уроков курса. Сервер сам решает, какие ссылки отдать: бесплатные всем, платные — с доступом.
    async function videos(course) {
      try {
        const headers = { apikey: SUPABASE_KEY };
        if (readSession()) headers.authorization = `Bearer ${await accessToken()}`;
        const r = await fetch(`${SUPABASE_URL}/rest/v1/lesson_videos?course=eq.${encodeURIComponent(course)}&select=lesson,src,minutes`, { headers });
        if (!r.ok) return null;
        const out = {};
        for (const v of await r.json()) out[v.lesson] = { src: v.src, min: v.minutes || undefined };
        return out;
      } catch { return null; }
    }

    // Платные уроки: содержимое из закрытой таблицы, звуки из закрытого хранилища.
    // Сервер отдаёт их только ученику с подпиской. Не бросает: нет входа, сети или доступа — null.
    const lessons = {
      async content(course) {
        if (!readSession()) return null;
        try {
          const token = await accessToken();
          const r = await fetch(`${SUPABASE_URL}/rest/v1/lesson_content?course=eq.${encodeURIComponent(course)}&select=lesson,data&order=pos`, {
            headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}` },
          });
          return r.ok ? await r.json() : null;
        } catch { return null; }
      },
      async audio(course, key) {
        if (!readSession() || !/^[0-9a-f]{8}$/.test(key) || !/^[a-z0-9-]+$/.test(course)) return null;
        try {
          const token = await accessToken();
          const r = await fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/lessons/${course}/${key}.mp3`, {
            headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}` },
          });
          return r.ok ? await r.arrayBuffer() : null;
        } catch { return null; }
      },
    };

    // Сдача уроков учителю (функция school). Бросает UserError с понятным текстом.
    const school = {
      call: (msg) => call(msg, `${SUPABASE_URL}/functions/v1/school`),
      url: (path) => SUPABASE_URL + path,
      userId() {
        try { return JSON.parse(atob(readSession().access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || ''; } catch { return ''; }
      },
      // Загружает запись по временной ссылке, возвращает её адрес на сервере.
      async upload(blob, mime) {
        const { path, url } = await school.call({ type: 'uploadUrl', mime });
        let r;
        try { r = await fetch(SUPABASE_URL + url, { method: 'PUT', headers: { apikey: SUPABASE_KEY, 'content-type': mime }, body: blob }); }
        catch { throw new UserError('Нет связи. Запись сохранена на телефоне, отправьте её позже.'); }
        if (!r.ok) throw new UserError('Запись не загрузилась. Она сохранена, попробуйте ещё раз.');
        return path;
      },
    };

    return { kind: 'web', school, send, sendCode, verifyCode, signOut, signOutAsk, session: readSession, prefs, settings, store, progress, access, videos, lessons };
  };
});
