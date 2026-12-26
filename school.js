// Ученик: сдать урок учителю и прочитать ответ. Раздел виден только на тарифе «С учителем».
(function () {
  const C = window.KalimaSchoolCore, V = window.KalimaVoice, T = window.KalimaTransport;
  const handBox = document.getElementById('hand'), chatBox = document.getElementById('teacher');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  if (!T?.school || !handBox) return;

  const CACHE = 'kalimaSchool';
  const uid = T.school.userId();
  let me = null, works = [], messages = [], titles = {}, now = null, rec = null, seq = 0;
  const N = window.KalimaNotify;
  let routed = false, fresh = new Set(); // что ученик ещё не видел: подсвечиваем и отмечаем прочитанным
  let unsent = new Set(); // уроки с записью, которая ещё не ушла учителю
  const keyOf = (course, lesson) => `${uid}:${course}:${lesson}`;
  // Прошлое состояние с этого телефона: раздел виден сразу и без интернета.
  try { const c = JSON.parse(localStorage.getItem(CACHE)); if (c && uid && c.uid === uid) ({ me, works } = c); } catch { /* нет */ }

  const remember = () => {
    try { localStorage.setItem(CACHE, JSON.stringify({ uid, me, works: works.map(({ audio, reply_audio, ...w }) => w) })); } catch { /* нет места */ }
  };
  async function findUnsent() {
    const mine = (await V.drafts.keys()).filter((k) => k.startsWith(`${uid}:`));
    // Запись дошла, а подтверждение потерялось: на телефоне она больше не нужна.
    for (const k of mine) {
      const d = rec?.busy() && now && k === keyOf(now.course, now.id) ? null : await V.drafts.get(k);
      if (d?.path && works.some((w) => w.audio?.includes(d.path))) await V.drafts.del(k);
    }
    unsent = new Set((await V.drafts.keys()).filter((k) => k.startsWith(`${uid}:`)));
  }

  async function refresh() {
    if (!uid) return;
    const my = ++seq;
    try {
      const m = await T.school.call({ type: 'me' });
      if (my !== seq) return; // пока ждали, пришло более свежее
      if (m.role !== 'student' && !m.canSubmit) { me = m; works = []; messages = []; }
      else {
        const [w, t] = await Promise.all([T.school.call({ type: 'mine' }), T.school.call({ type: 'messages' })]);
        if (my !== seq) return;
        me = m; works = w; messages = t;
      }
      remember(); N?.put(me);
    } catch { /* нет сети: остаёмся на том, что знаем */ }
    await findUnsent();
    if (my === seq) render();
  }

  // Ученик открыл ответ или переписку: снимаем отметку о новом.
  function saw(work) {
    const n = me?.news;
    if (!routed || document.hidden || !n) return;
    if (work ? work.reply_seen || !n.replies.some((r) => r.lesson === work.lesson) : !n.messages) return;
    if (work) { work.reply_seen = true; n.replies = n.replies.filter((r) => r.course !== work.course || r.lesson !== work.lesson); }
    else { const last = messages.filter((m) => m.author === 'staff').slice(-n.messages); fresh = new Set(last.map((m) => m.id)); n.messages = 0; }
    N?.put(me); remember();
    T.school.call({ type: 'seen', work: work?.id }).catch(() => { if (work) work.reply_seen = false; });
  }

  // ---------- Под уроком ----------
  function reply(w) {
    const box = el('div', 'hReply');
    box.append(el('b', '', w.status === 'ok' ? 'Учитель ответил: правильно' : 'Учитель просит исправить'));
    if (w.reply_text) box.append(el('p', '', w.reply_text));
    if (w.reply_audio) box.append(V.player(T.school.url(w.reply_audio), 'Ответ учителя'));
    return box;
  }
  function render() {
    renderChat();
    if (!now || rec?.busy()) return; // посреди записи ничего не перерисовываем
    const v = C.view(me, works, now.course, now.id);
    rec?.close(); rec = null;
    const key = keyOf(now.course, now.id), kept = !v.record && unsent.has(key);
    handBox.hidden = v.mode === 'hidden' && !kept;
    handBox.replaceChildren();
    if (handBox.hidden) return;
    handBox.append(el('h3', 'secT', 'Сдать учителю'));
    const w = v.work;
    if (w && w.status !== 'wait') { handBox.append(reply(w)); saw(w); }
    if (v.mode === 'wait') {
      handBox.append(el('p', 'secS', C.isLate(w.due_at) ? 'Урок у учителя. Ответ задерживается, мы это видим.' : `Урок у учителя. Ответ придёт до: ${C.when(w.due_at)}.`));
      if (w.audio) handBox.append(V.player(T.school.url(w.audio), 'Ваша запись'));
      handBox.append(el('p', 'vHint', 'Ждать не нужно: следующий урок уже открыт.'));
    }
    if (v.mode === 'limit') handBox.append(el('p', 'secS', 'На этой неделе вы сдали все 3 урока. Новые можно сдать с понедельника, а учиться дальше - уже сейчас.'));
    if (v.mode === 'new') handBox.append(el('p', 'secS', 'Прочитайте урок вслух и отправьте запись. Её услышат только учитель и руководитель курса.'));
    if (kept) keep(key, v.mode);
    if (!v.record) return;
    const { course, id } = now, lim = me.limits;
    rec = V.recorder({
      key, sendLabel: 'Отправить учителю', startLabel: v.mode === 'fix' ? 'Записать исправленное' : 'Записать урок',
      hintMinutes: lim.hintMinutes, maxSeconds: lim.maxSeconds,
      onSend: async (d) => {
        try {
          const w = await V.deliver(key, d, T.school.upload, (path) => T.school.call({ type: 'submit', course, lesson: id, path, seconds: d.seconds }));
          // Урок сдан: показываем сразу, не дожидаясь следующих запросов.
          seq++;
          works = [w, ...works.filter((x) => x.id !== w.id).map((x) => (x.course === course && x.lesson === id ? { ...x, status: 'redone' } : x))];
          if (w.attempt === 1) me = { ...me, weekLeft: Math.max(0, me.weekLeft - 1) };
          unsent.delete(key); remember();
        } catch (e) {
          if (['already_waiting', 'already_ok', 'week_limit', 'no_tariff'].includes(e.code)) setTimeout(refresh, 0);
          throw e;
        }
      },
      onSent: () => { render(); refresh(); },
    });
    handBox.append(rec.box);
  }

  // Запись есть, а отправить сейчас нельзя: не прячем её, объясняем почему.
  async function keep(key, mode) {
    const box = el('div', 'vBox');
    handBox.append(box);
    const d = await V.drafts.get(key);
    if (!d?.blob) return;
    box.append(el('p', 'vHint', `На телефоне осталась неотправленная запись. ${{
      wait: 'Учитель сейчас проверяет другую вашу запись этого урока.', ok: 'Урок уже принят, отправлять её не нужно.',
      limit: 'Её можно будет отправить с понедельника.', hidden: 'Отправлять уроки можно на тарифе «С учителем».',
    }[mode] || 'Отправлять уроки можно на тарифе «С учителем».'}`));
    const url = URL.createObjectURL(d.blob);
    let sure = false;
    const b = el('button', 'pill light', 'Удалить запись');
    b.type = 'button';
    b.onclick = async () => {
      if (!sure) { sure = true; b.textContent = 'Точно удалить?'; return; }
      await V.drafts.del(key); URL.revokeObjectURL(url); unsent.delete(key); render();
    };
    box.append(V.player(url, 'Неотправленная запись'), b);
  }

  // ---------- На странице списка уроков: ответы и переписка ----------
  // Одна строка «Учитель»; переписка открывается по нажатию. Что нужно сделать или прочитать, видно сразу.
  let typed = '', msgKey = null, msgText = '', opened = location.hash === '#teacher';
  function renderChat() {
    if (!chatBox || (chatBox.contains(document.activeElement) && document.activeElement.matches('textarea'))) return;
    const fix = works.filter((w) => w.status === 'fix');
    chatBox.hidden = !me?.canSubmit && !fix.length && !unsent.size;
    chatBox.replaceChildren();
    if (chatBox.hidden) return;
    const row = (label, lesson) => {
      const b = el('button', 'hFix', `${label}: \u2068${titles[lesson] || lesson}\u2069 ›`);
      b.type = 'button'; b.onclick = () => { location.hash = lesson; };
      chatBox.append(b);
    };
    for (const w of fix) row('Исправить', w.lesson);
    for (const r of me?.news?.replies || []) if (!fix.some((w) => w.lesson === r.lesson)) row('Учитель ответил', r.lesson);
    for (const k of unsent) row('Запись не отправлена', k.split(':')[2]);
    if (!me?.canSubmit && !messages.length) return;
    if (opened && !now && messages.length) saw(); // переписка раскрыта на экране: значит, прочитана
    const news = me?.news?.messages || 0;
    const head = el('button', `tHead${news ? ' new' : ''}`), text = el('span', 'tTxt'), chev = el('span', 'chev');
    head.type = 'button'; head.setAttribute('aria-expanded', opened);
    text.append(el('b', '', 'Учитель'), el('small', '', news ? `Новых сообщений: ${news}` : 'Сообщения и вопросы'));
    chev.innerHTML = KalimaIcons.svg('chevron-right');
    head.append(text, chev);
    head.onclick = () => { opened = !opened; renderChat(); chatBox.querySelector('.tHead')?.focus(); };
    chatBox.append(head);
    if (!opened) return;
    const box = el('div', 'tBody');
    chatBox.append(box);
    if (messages.length) {
      const list = el('div', 'mList');
      for (const m of messages.slice(-20)) {
        const d = el('div', `mMsg ${m.author === 'student' ? 'me' : ''}${fresh.has(m.id) ? ' new' : ''}`);
        d.append(el('small', '', m.author === 'student' ? 'Вы' : m.name || 'Учитель'), el('p', '', m.text));
        list.append(d);
      }
      box.append(list);
      list.scrollTop = list.scrollHeight;
    }
    if (!me?.canSubmit) return;
    box.append(messageForm({ value: typed, onInput: (v) => { typed = v; }, send: async (text) => {
      if (text !== msgText) { msgText = text; msgKey = crypto.randomUUID(); } // повтор того же сообщения не создаст второе
      messages = await T.school.call({ type: 'send', text, key: msgKey }); msgText = ''; typed = ''; document.activeElement?.blur(); renderChat();
    } }), el('p', 'vHint', `Сдать урок голосом можно внизу самого урока. На этой неделе осталось: ${me.weekLeft}.`));
    const offer = N?.offer(me); if (offer) { offer.style.margin = '14px 0 0'; box.append(offer); }
  }
  function messageForm({ value = '', onInput, send }) {
    const f = el('form', 'mForm'), i = el('textarea'), b = el('button', 'pill', 'Отправить'), err = el('p', 'vErr');
    i.rows = 2; i.maxLength = 1000; i.value = value; i.placeholder = 'Сообщение учителю'; i.setAttribute('aria-label', 'Сообщение');
    err.hidden = true; err.setAttribute('role', 'alert');
    i.oninput = () => onInput?.(i.value);
    f.append(i, b, err);
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!i.value.trim() || b.disabled) return;
      b.disabled = true; err.hidden = true;
      try { await send(i.value.trim()); } catch (x) { err.textContent = x.message; err.hidden = false; } finally { b.disabled = false; }
    };
    return f;
  }

  window.KalimaSchool = {
    // Открыли урок (или ушли с него: null). Идущая запись сохраняется на телефоне.
    show(lesson) {
      routed = true;
      // Страница перерисовала тот же урок (подгрузился доступ или прогресс): запись не трогаем.
      if (lesson && now && lesson.id === now.id && lesson.course === now.course && rec?.busy()) return;
      const left = rec?.working();
      rec?.close(); rec = null; now = lesson; handBox.hidden = true; handBox.replaceChildren(); render();
      if (left) setTimeout(() => findUnsent().then(renderChat), 500); // ушли посреди записи: она в списке неотправленных
    },
    titles(list) { titles = Object.fromEntries(list.map((l) => [l.id, l.title])); renderChat(); },
  };
  refresh();
  document.addEventListener('visibilitychange', () => {
    // Не мешаем слушать: обновляемся, только если ничего не играет.
    if (!document.hidden && ![...document.querySelectorAll('audio.vPlay')].some((a) => !a.paused)) refresh();
  });
  addEventListener('kalima-push', () => { if (![...document.querySelectorAll('audio.vPlay')].some((a) => !a.paused)) refresh(); });
})();
