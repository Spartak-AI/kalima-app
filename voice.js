// Запись голоса и прослушивание: общее для ученика (сдать урок) и учителя (ответить голосом).
// Готовая запись сразу ложится в память телефона, поэтому обрыв связи или закрытая страница её не теряют.
(function () {
  const C = window.KalimaSchoolCore;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ---------- Неотправленные записи на устройстве ----------
  // parts - кусочки идущей записи (пишутся каждые 3 секунды), drafts - готовые записи.
  // Страница закрылась посреди записи: собираем её из кусочков при следующем открытии.
  const DB = 'kalima-voice';
  const mem = new Map();    // на телефоне нет места: держим запись хотя бы в памяти страницы
  const saving = new Map(); // запись как раз сохраняется: кто читает, пусть подождёт
  let live = null;          // ключ идущей записи, она на странице одна
  function store(mode, fn) {
    return new Promise((res, rej) => {
      const o = indexedDB.open(DB, 2);
      o.onupgradeneeded = () => { for (const n of ['drafts', 'parts']) if (!o.result.objectStoreNames.contains(n)) o.result.createObjectStore(n); };
      o.onerror = () => rej(o.error);
      o.onsuccess = () => {
        const db = o.result;
        db.onversionchange = () => db.close();
        const tx = db.transaction(['drafts', 'parts'], mode), r = fn(tx.objectStore('drafts'), tx.objectStore('parts'));
        tx.oncomplete = () => { db.close(); res(r?.result); };
        tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
      };
    });
  }
  const partsOf = (k) => IDBKeyRange.bound([k, 0], [k, Infinity]);
  const count = async () => { // сколько записей ждёт отправки: спросим перед выходом из аккаунта
    const n = (await drafts.keys()).length;
    try { if (n) localStorage.setItem('kalimaUnsent', n); else localStorage.removeItem('kalimaUnsent'); } catch { /* нет места */ }
  };
  const drafts = {
    async get(k) {
      await saving.get(k);
      if (mem.has(k)) return mem.get(k);
      if (live !== k) {
        const parts = await store('readonly', (d, p) => p.getAll(partsOf(k))).catch(() => []);
        if (parts.length) {
          const last = parts[parts.length - 1];
          await drafts.put(k, { blob: new Blob(parts.map((x) => x.chunk), { type: last.mime }), mime: last.mime, seconds: last.seconds, at: Date.now(), restored: true });
          return mem.get(k) || store('readonly', (d) => d.get(k)).catch(() => null);
        }
      }
      return store('readonly', (d) => d.get(k)).catch(() => null);
    },
    // Возвращает false, если на телефон не поместилось (тогда запись живёт в памяти страницы).
    async put(k, v) {
      const ok = await store('readwrite', (d, p) => { p.delete(partsOf(k)); return d.put(v, k); }).then(() => true, () => false);
      if (ok) mem.delete(k); else mem.set(k, v);
      await count();
      return ok;
    },
    async del(k) {
      mem.delete(k);
      await store('readwrite', (d, p) => { p.delete(partsOf(k)); return d.delete(k); }).catch(() => {});
      await count();
    },
    async keys() {
      const out = new Set(mem.keys());
      await Promise.all([store('readonly', (d) => d.getAllKeys()), store('readonly', (d, p) => p.getAllKeys())])
        .then(([a, b]) => { a.forEach((k) => out.add(k)); b.forEach(([k]) => out.add(k)); }).catch(() => {});
      return [...out];
    },
  };
  const part = (k, n, v) => store('readwrite', (d, p) => p.put(v, [k, n])).catch(() => {});

  // Загружает запись один раз: при повторе берём уже загруженную, поэтому сервер узнаёт повтор.
  // send(адрес) - сам запрос. Загруженное устарело (прошли сутки) - загружаем ещё раз.
  async function deliver(key, d, upload, send) {
    const fresh = !d.path;
    if (fresh) { d.path = await upload(d.blob, d.mime); await drafts.put(key, d); }
    try { return await send(d.path); }
    catch (e) {
      if (e.code !== 'no_audio' || fresh) throw e;
      d.path = await upload(d.blob, d.mime); await drafts.put(key, d);
      return send(d.path);
    }
  }

  // ---------- Прослушивание ----------
  function player(url, label) {
    const a = document.createElement('audio');
    a.controls = true; a.preload = 'metadata'; a.src = url; a.className = 'vPlay';
    a.setAttribute('aria-label', label || 'Запись');
    // У записи из браузера длина неизвестна: перематываем в конец, и плеер её узнаёт.
    a.addEventListener('loadedmetadata', () => {
      if (a.duration !== Infinity) return;
      const playing = !a.paused; // iPhone читает длину только после нажатия: продолжаем играть с начала
      a.addEventListener('timeupdate', () => { a.currentTime = 0; if (playing) a.play().catch(() => {}); }, { once: true });
      a.currentTime = 1e7;
    }, { once: true });
    // Играет только одна запись.
    a.addEventListener('play', () => { for (const x of document.querySelectorAll('audio.vPlay')) if (x !== a) x.pause(); });
    return a;
  }

  const MIC = {
    NotAllowedError: 'Нет доступа к микрофону. Разрешите его для Kalima в настройках браузера и нажмите ещё раз.',
    NotFoundError: 'Микрофон не найден.',
    NotReadableError: 'Микрофон занят другим приложением. Закройте его и попробуйте ещё раз.',
  };

  // Блок записи. onSend(запись) бросает ошибку с понятным текстом, тогда запись остаётся и можно повторить.
  function recorder({ key, sendLabel, startLabel = 'Записать', hintMinutes, maxSeconds, onSend, onSent, onChange }) {
    const box = el('div', 'vBox');
    let rec = null, dead = false, starting = false, draft = null, url = null, sending = false, ready = false;

    const release = () => { if (url) { URL.revokeObjectURL(url); url = null; } };
    const button = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };

    function idle(err) {
      release();
      box.replaceChildren();
      if (!ready) return;
      if (err) { const p = el('p', 'vErr', err); p.setAttribute('role', 'alert'); box.append(p); }
      if (draft?.restored) box.append(el('p', 'vHint', 'Страница закрылась во время записи. Вот что успело сохраниться.'));
      if (draft) {
        url = URL.createObjectURL(draft.blob);
        const row = el('div', 'vRow');
        const send = button(sendLabel, 'pill', submit);
        send.disabled = sending;
        const again = button('Записать заново', 'pill light', start);
        again.disabled = sending;
        row.append(send, again);
        box.append(player(url, 'Ваша запись'), row);
        if (sending) { send.textContent = 'Отправляю…'; box.setAttribute('aria-busy', 'true'); } else box.removeAttribute('aria-busy');
      } else {
        const go = button(startLabel, 'pill vStart', start);
        go.insertAdjacentHTML('afterbegin', KalimaIcons.svg('mic'));
        box.append(go);
        if (hintMinutes) box.append(el('p', 'vHint', `Постарайтесь уложиться в ${hintMinutes} ${C.plural(hintMinutes, 'минуту', 'минуты', 'минут')}. На ${Math.round(maxSeconds / 60)}-й минуте запись остановится сама, записанное сохранится.`));
      }
      onChange?.();
    }

    async function start() {
      if (rec || starting || sending) return;
      if (live) return idle('Сначала закончите другую запись.');
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return idle('Этот браузер не умеет записывать голос. Откройте Kalima в Safari или Chrome.');
      starting = true; live = key;
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
      catch (e) { starting = false; live = null; if (!dead) idle(MIC[e.name] || 'Не получилось включить микрофон. Попробуйте ещё раз.'); return; }
      starting = false;
      const off = () => stream.getTracks().forEach((t) => t.stop());
      if (dead) { live = null; return off(); } // ушли с урока, пока телефон спрашивал разрешение
      const mime = C.pickMime((m) => MediaRecorder.isTypeSupported(m));
      const chunks = [];
      let mr;
      try { mr = new MediaRecorder(stream, { ...(mime && { mimeType: mime }), audioBitsPerSecond: 48000 }); }
      catch { off(); live = null; return idle('Не получилось начать запись. Попробуйте ещё раз.'); }
      const t0 = performance.now(), sec = () => (performance.now() - t0) / 1000;
      let lock = null, tick = 0, n = 0, quiet = 0, why = '';
      // Экран не гаснет. Телефон снимает это, когда уходят в другое приложение: просим снова.
      const awake = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then((l) => { if (rec) lock = l; else l.release(); }, () => {}); };
      const guard = (e) => { e.preventDefault(); e.returnValue = ''; };

      const time = el('b', 'vTime', '0:00'), note = el('span', 'vNote', 'Идёт запись');
      const stop = () => { if (mr.state !== 'inactive') mr.stop(); };
      // Новая запись началась: кусочки прошлой, если остались, уже собраны в готовую.
      const type = (mr.mimeType || mime || 'audio/webm').split(';')[0];
      mr.ondataavailable = (e) => {
        if (!e.data.size) return;
        chunks.push(e.data);
        part(key, n++, { chunk: e.data, mime: type, seconds: Math.min(maxSeconds, Math.max(1, Math.round(sec()))) });
      };
      mr.onstop = () => {
        const seconds = Math.min(maxSeconds, Math.max(1, Math.round(sec())));
        clearInterval(tick); clearTimeout(quiet); lock?.release().catch(() => {}); off(); rec = null; live = null;
        document.removeEventListener('visibilitychange', awake); removeEventListener('beforeunload', guard);
        const blob = new Blob(chunks, { type });
        if (!blob.size) { if (!dead) idle('Запись получилась пустой. Попробуйте ещё раз.'); return; }
        draft = { blob, mime: type, seconds, at: Date.now() };
        const job = drafts.put(key, draft);
        saving.set(key, job);
        job.then((saved) => {
          if (saving.get(key) === job) saving.delete(key);
          if (!dead) idle(saved ? why : 'На телефоне мало места: отправьте запись, не закрывая страницу.');
        });
      };
      mr.onerror = stop;
      stream.getAudioTracks()[0].onended = stop; // звонок или отключённый микрофон: сохраняем, что успели
      // Звонок на iPhone не обрывает дорожку, а глушит её: иначе дальше писалась бы тишина.
      stream.getAudioTracks()[0].onmute = () => { quiet = setTimeout(() => { why = 'Микрофон забрало другое приложение, поэтому запись остановилась. Всё, что вы успели, сохранено.'; stop(); }, 1500); };
      stream.getAudioTracks()[0].onunmute = () => clearTimeout(quiet);
      for (const a of document.querySelectorAll('audio')) a.pause();
      rec = { stop };
      awake(); document.addEventListener('visibilitychange', awake); addEventListener('beforeunload', guard);
      mr.start(3000);
      release();
      const panel = el('div', 'vLive');
      panel.append(el('i', 'vDot'), time, note);
      const end = button('Закончить', 'pill vStop', stop);
      end.insertAdjacentHTML('afterbegin', KalimaIcons.svg('stop'));
      box.replaceChildren(panel, end);
      box.querySelector('.vStop').focus({ preventScroll: true });
      tick = setInterval(() => {
        const s = sec();
        time.textContent = C.clock(s);
        if (s >= maxSeconds) stop();
        else if (s >= maxSeconds - 60) note.textContent = 'Осталась минута';
        else if (hintMinutes && s >= hintMinutes * 60) note.textContent = 'Можно закончить или договорить';
      }, 250);
      onChange?.();
    }

    async function submit() {
      if (sending || !draft) return;
      sending = true; idle();
      try { await onSend(draft); await drafts.del(key); draft = null; sending = false; if (onSent) onSent(); else if (!dead) idle(); }
      catch (e) { sending = false; if (!dead) idle(e.message || 'Не отправилось. Запись сохранена, попробуйте ещё раз.'); }
    }

    drafts.get(key).then((d) => { ready = true; if (d?.blob) draft = d; if (!dead) idle(); });
    return {
      box,
      busy: () => !!rec || starting || sending,
      working: () => !!rec || starting,
      draft: () => draft,
      clear: async () => { await drafts.del(key); draft = null; if (!dead) idle(); },
      close: () => { dead = true; rec?.stop(); release(); },
    };
  }
  count();
  window.KalimaVoice = { recorder, player, drafts, deliver };
})();
