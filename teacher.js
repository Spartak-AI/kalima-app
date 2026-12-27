// Кабинет учителя: послушать урок, ответить «Правильно» или «Исправить», написать ученику.
// Владелец видит всех учеников и учителей, учитель - только своих (это решает сервер).
(function () {
  const C = window.KalimaSchoolCore, V = window.KalimaVoice, T = window.KalimaTransport;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  let me = null, tab = location.hash === '#people' ? 'people' : 'wait', titles = {}, seq = 0, asks = 0;
  const recs = new Set();  // открытые записи ответа
  let chat = null;         // открытая переписка
  const N = window.KalimaNotify;

  const say = (text) => { const p = el('p', 'wEmpty', text); p.setAttribute('role', 'status'); $('list').replaceChildren(p); };
  const title = (w) => titles[w.lesson] || w.lesson;

  function tabs() {
    $('tabs').hidden = false;
    $('tabs').replaceChildren(...[['wait', 'На проверке'], ['done', 'Проверено'], ['people', asks ? `Ученики · ${asks}` : 'Ученики']].map(([id, name]) => {
      const b = button(name, '', () => { if (!leave()) return; tab = id; load(); });
      b.setAttribute('aria-pressed', String(tab === id));
      return b;
    }));
  }
  // Идёт запись или отправка: сначала закончить.
  const busy = () => [...recs].some((r) => r.busy());
  function leave() {
    if (busy()) { alert('Сначала закончите запись.'); return false; }
    for (const r of recs) r.close();
    recs.clear(); chat = null;
    return true;
  }

  async function load() {
    const my = ++seq;
    tabs(); say('Загружаю…');
    try {
      const people = T.school.call({ type: 'students' });
      people.then((p) => { if (my === seq) { asks = p.filter((x) => x.asks).length; tabs(); } }, () => {});
      const data = await (tab === 'people' ? people : T.school.call({ type: 'queue', done: tab === 'done' }));
      if (my !== seq) return;
      // Ответы, записанные к работам, на которые уже ответил другой, больше не нужны.
      if (tab === 'wait') for (const k of await V.drafts.keys()) if (k.startsWith('reply:') && !data.some((w) => k === `reply:${w.id}`)) await V.drafts.del(k);
      if (!data.length) return say({ wait: 'Все работы проверены. Да вознаградит вас Аллах!', done: 'Здесь появятся проверенные работы.', people: 'Пока нет учеников на тарифе «С учителем».' }[tab]);
      if (tab === 'people') data.sort((a, b) => b.asks - a.asks || String(a.last || '').localeCompare(String(b.last || ''))); // сначала кто написал, потом кто давно не сдавал
      $('list').replaceChildren(...data.map(tab === 'people' ? person : work));
    } catch (e) {
      if (my !== seq) return;
      say(e.message);
      $('list').append(button('Попробовать ещё раз', 'pill', load));
    }
  }

  // ---------- Работа ученика ----------
  function work(w) {
    const card = el('article', 'wCard'), top = el('div', 'wTop');
    const waiting = w.status === 'wait', late = waiting && C.isLate(w.due_at);
    top.append(el('b', '', w.student), el('span', late ? 'late' : '', waiting ? (late ? 'Срок прошёл' : `до ${C.when(w.due_at)}`) : w.status === 'ok' ? 'Правильно' : 'Исправить'));
    const sub = el('p', 'wSub'), a = el('a', '', title(w));
    a.href = `${w.course}.html#${encodeURIComponent(w.lesson)}`; a.target = '_blank'; a.rel = 'noopener';
    sub.append(a, ` · ${C.clock(w.seconds)}${w.attempt > 1 ? ` · попытка ${w.attempt}` : ''}${w.teacher !== undefined ? ` · ${w.teacher || 'без учителя'}` : ''}`);
    card.append(top, sub, w.audio ? V.player(T.school.url(w.audio), `Запись: ${w.student}`) : el('p', 'vHint', 'Запись удалена: прошло 60 дней.'));
    if (waiting) card.append(answer(w, card));
    else {
      if (w.reply_text) card.append(el('p', '', w.reply_text));
      if (w.reply_audio) card.append(V.player(T.school.url(w.reply_audio), 'Ответ учителя'));
    }
    return card;
  }

  function answer(w, card) {
    const box = el('div', 'wFix'), row = el('div', 'vRow'), err = el('p', 'vErr');
    err.hidden = true; err.setAttribute('role', 'alert');
    const fail = (t) => { err.textContent = t || ''; err.hidden = !t; };
    let sure = false, sent = false, rec = null;
    async function send(body) {
      if (sent) return;
      sent = true; fail();
      try { await T.school.call({ type: 'reply', id: w.id, ...body }); }
      catch (e) { sent = false; throw e; } // на работу успел ответить другой: сервер скажет, запись остаётся
      if (rec) { await rec.clear(); rec.close(); recs.delete(rec); }
      card.remove(); N?.check();
      if (!$('list').children.length) load();
    }
    const good = button('Правильно', 'pill', async () => {
      // Второе нажатие подтверждает: отменить ответ нельзя.
      if (!sure) { sure = true; good.textContent = 'Точно правильно?'; setTimeout(() => { sure = false; if (!good.disabled) good.textContent = 'Правильно'; }, 4000); return; }
      good.disabled = true;
      try { await send({ verdict: 'ok' }); } catch (e) { good.disabled = false; good.textContent = 'Правильно'; fail(e.message); }
    });
    const fix = button('Исправить', 'pill light', () => {
      row.remove();
      const t = el('textarea'); t.rows = 3; t.maxLength = 1000; t.placeholder = 'Что исправить (или запишите голосом)'; t.setAttribute('aria-label', 'Что исправить');
      const text = () => t.value.trim() || null;
      const only = button('Отправить текстом', 'pill', async () => {
        if (!text()) return fail('Напишите или запишите, что исправить.');
        only.disabled = true;
        try { await send({ verdict: 'fix', text: text() }); } catch (e) { only.disabled = false; fail(e.message); }
      });
      rec = V.recorder({
        key: `reply:${w.id}`, startLabel: 'Ответить голосом', sendLabel: 'Отправить с голосом', maxSeconds: me.limits.maxSeconds,
        onSend: (d) => V.deliver(`reply:${w.id}`, d, T.school.upload, (path) => send({ verdict: 'fix', text: text(), path, seconds: d.seconds })),
        // Есть запись - текст уйдёт вместе с ней, отдельная кнопка не нужна.
        onChange: () => { only.hidden = !!rec?.draft() || !!rec?.busy(); },
      });
      recs.add(rec);
      const back = button('Отмена', 'link', () => {
        if (rec.busy()) return fail('Сначала закончите запись.');
        rec.close(); recs.delete(rec); rec = null; fail(); box.replaceChildren(row, err);
      });
      const foot = el('div', 'vRow'); foot.append(only, back);
      box.replaceChildren(t, rec.box, foot, err);
      t.focus();
    });
    row.append(good, fix);
    box.append(row, err);
    return box;
  }

  // ---------- Ученик и переписка ----------
  function person(p) {
    const card = el('article', 'wCard'), top = el('div', 'wTop');
    const days = p.last ? (Date.now() - Date.parse(p.last)) / 86400_000 : Infinity;
    top.append(el('b', '', p.name), el('span', days >= 3 ? 'late' : '', C.idle(p.last)));
    card.append(top, el('p', 'wSub', `Принято уроков: ${p.accepted}${p.waiting ? ` · ждут проверки: ${p.waiting}` : ''}${p.teacher !== undefined ? ` · ${p.teacher || 'без учителя'}` : ''}`));
    const box = el('div', 'wFix');
    const open = button(p.asks ? 'Прочитать сообщение' : 'Написать ученику', p.asks ? 'pill' : 'pill light', async () => {
      open.disabled = true;
      try { chat = p.id; talk(box, p, await T.school.call({ type: 'messages', person: p.id })); open.remove(); if (p.asks && (!p.teacher || p.teacher === me.name)) { p.asks = false; asks--; tabs(); N?.check(); } }
      catch (e) { open.disabled = false; box.replaceChildren(el('p', 'vErr', e.message)); }
    });
    card.append(open, box);
    return card;
  }
  function talk(box, p, messages) {
    const list = el('div', 'mList');
    for (const m of messages) {
      const d = el('div', `mMsg ${m.author === 'staff' ? 'me' : ''}`);
      d.append(el('small', '', m.author === 'staff' ? m.name || 'Учитель' : p.name), el('p', '', m.text));
      list.append(d);
    }
    const f = el('form', 'mForm'), i = el('textarea'), b = el('button', 'pill', 'Отправить'), err = el('p', 'vErr');
    err.hidden = true; err.setAttribute('role', 'alert'); i.rows = 2; i.maxLength = 1000; i.setAttribute('aria-label', 'Сообщение ученику');
    if (!messages.length) i.value = 'Ас-саляму алейкум! Как у вас дела? Давно не было ваших уроков, нужна ли помощь?';
    let key = null, last = '';
    f.append(i, b, err);
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!i.value.trim() || b.disabled) return;
      b.disabled = true; err.hidden = true;
      if (i.value.trim() !== last) { last = i.value.trim(); key = crypto.randomUUID(); } // повтор не создаст второе сообщение
      try { talk(box, p, await T.school.call({ type: 'send', person: p.id, text: last, key })); }
      catch (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; }
    };
    box.replaceChildren(...(messages.length ? [list] : []), f);
    list.scrollTop = list.scrollHeight;
  }

  async function start() {
    if (!T.session()) {
      say('Войдите по почте, которую дал вам руководитель курса.');
      const a = el('a', 'pill', 'Войти'); a.href = 'index.html#words'; a.style.textDecoration = 'none'; a.style.justifySelf = 'center';
      return $('list').append(a);
    }
    try {
      me = await T.school.call({ type: 'me' });
      if (me.role !== 'teacher' && me.role !== 'owner') return say('Этот раздел только для учителей.');
      N?.put(me);
      const offer = N?.offer(me); if (offer) $('offer').replaceChildren(offer);
      if (me.role === 'owner') { const a = el('a', '', 'Открыть CRM ›'); a.href = 'crm.html'; $('offer').prepend(a); }
      $('who').textContent = me.role === 'owner' ? 'Вы видите всех учеников и учителей.' : `${me.name}, на ответ есть 24 часа. Суббота и воскресенье не считаются.`;
    } catch (e) { say(e.message); return $('list').append(button('Попробовать ещё раз', 'pill', start)); }
    try { titles = Object.fromEntries((await (await fetch('muallim/book.json')).json()).lessons.map((l) => [l.id, l.title])); } catch { /* покажем код урока */ }
    load();
  }
  start();
  // Вернулись в приложение: свежий список, если учитель ничего не слушает, не пишет и не записывает.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !me || recs.size || chat || [...document.querySelectorAll('audio.vPlay')].some((a) => !a.paused || a.currentTime > 0)) return;
    load(); N?.check();
  });
  addEventListener('kalima-push', () => { if (me && !recs.size && !chat && ![...document.querySelectorAll('audio.vPlay')].some((a) => !a.paused || a.currentTime > 0)) load(); });
})();
