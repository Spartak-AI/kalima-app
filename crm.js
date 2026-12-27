// CRM руководителя: разделы с этапами, карточка человека, цифры, учителя. Пускает только роль owner (решает сервер).
(function () {
  const C = window.KalimaCrmCore, S = window.KalimaSchoolCore, T = window.KalimaTransport;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k != null && k !== '')); return e; };
  const button = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const api = (msg) => T.school.call(msg);

  const TARIFF = { self: 'Самостоятельно', teacher: 'С учителем' }, PRICE = { self: 1990, teacher: 2990 };
  const TOUCH = { magnet: 'Взял материал', video: 'Получил видео', app: 'Зашёл в приложение', pay_open: 'Открыл оплату', paid: 'Оплатил' };
  const WORK = { wait: 'ждёт проверки', ok: 'принято', fix: 'на исправлении', redone: 'пересдал' };
  const TABS = [['new', 'Новые клиенты'], ['m', 'Ученики: мужчины'], ['f', 'Ученики: женщины'], ['works', 'Сдача уроков'], ['stats', 'Цифры'], ['staff', 'Учителя']];
  let data = null, titles = {}, tab = 'new', find = '', filter = { gender: '', tariff: '', source: '' }, dirty = false, seq = 0;

  const date = (iso) => (iso ? new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Europe/Moscow' }) : '-');
  const rub = (n) => (n == null ? '-' : `${Math.round(n).toLocaleString('ru-RU')} ₽`);
  const num = (n) => (n == null ? '-' : (Math.round(n * 10) / 10).toLocaleString('ru-RU'));
  const pct = (n) => (n == null ? '-' : `${Math.round(n * 100)}%`);
  const days = (n) => `${n} ${S.plural(n, 'день', 'дня', 'дней')}`;
  const reel = (s) => (!s || s === '?' ? 'источник неизвестен' : s);
  const lesson = (id) => { const b = document.createElement('bdi'); b.textContent = titles[id] || id || 'ещё не начал'; return b; };
  const say = (text) => { const p = el('p', 'wEmpty', text); p.setAttribute('role', 'status'); $('view').replaceChildren(p); };
  const opts = () => ({ idleDays: data.idleDays, graceDays: data.graceDays });

  // ---------- Разделы ----------
  function tabs() {
    const n = { new: 0, m: 0, f: 0 };
    for (const p of data.people) { const s = C.stage(p, opts()); if (s.stage !== 'left') n[s.board]++; }
    n.works = data.works.filter((w) => w.status === 'wait').length;
    $('tabs').hidden = $('tools').hidden = false;
    $('tabs').replaceChildren(...TABS.map(([id, name]) => {
      const b = button(n[id] ? `${name} · ${n[id]}` : name, '', () => { tab = id; draw(); });
      b.setAttribute('aria-pressed', String(tab === id));
      return b;
    }));
  }
  function draw() {
    tabs();
    $('view').replaceChildren(...({ works, stats, staff }[tab] || board)());
  }
  const match = (name) => !find || String(name || '').toLowerCase().includes(find.toLowerCase());
  function columns(stages, items, stageOf, item) {
    return el('div', 'cCols', ...stages.map(([id, name]) => {
      const list = items.filter((x) => stageOf(x) === id);
      return el('section', 'cCol', el('h2', '', name, el('span', '', String(list.length))), ...(list.length ? list.map(item) : [el('p', 'cNone', 'Пусто')]));
    }));
  }
  function item(name, lines, open) {
    const b = button('', 'cItem', open);
    b.append(el('b', '', name || 'Без имени'), ...lines.filter(Boolean).map((l) => (l instanceof Node ? l : el('span', '', l))));
    return b;
  }

  function board() {
    const list = data.people.map((p) => ({ p, s: C.stage(p, opts()) })).filter((x) => x.s.board === tab && match(x.p.name));
    if (tab !== 'new') list.sort((a, b) => b.s.signal - a.s.signal || (b.s.days || 0) - (a.s.days || 0)); // сначала кому пора написать
    const isNew = tab === 'new';
    return [columns(isNew ? C.BOARDS.new : C.BOARDS.student, list, (x) => x.s.stage, ({ p, s }) => item(p.name, isNew ? [
      p.magnets ? `${reel(p.first_source)} · касаний: ${p.magnets}` : 'добавлен вручную',
      C.isStudent(p) ? el('span', 'late', 'Оплатил, укажите мужчина или женщина') : `с ${date(p.first_touch || p.created_at)}`,
    ] : [
      TARIFF[p.tariff], el('span', '', 'Урок: ', lesson(p.lesson || data.works.find((w) => w.person_id === p.id)?.lesson)),
      s.days != null && s.days > 0 ? el('span', s.signal ? 'late' : '', p.tariff === 'teacher' ? `Без сдачи ${days(s.days)}` : `Не занимался ${days(s.days)}`) : null,
      `${s.stage === 'left' || s.stage === 'unpaid' ? 'Срок вышел' : 'Оплачено до'} ${date(p.paid_until)}`,
    ], () => openPerson(p.id)))];
  }

  function works() {
    const a = el('a', 'pill', 'Слушать и отвечать'); a.href = 'teacher.html'; a.style.textDecoration = 'none'; a.style.display = 'inline-block'; a.style.marginBottom = '14px';
    return [a, columns(C.BOARDS.works, data.works.filter((w) => match(w.student)), (w) => C.workStage(w), (w) => {
      const st = C.workStage(w);
      return item(w.student, [el('span', '', lesson(w.lesson), w.attempt > 1 ? ` · попытка ${w.attempt}` : ''), w.teacher || 'без учителя',
        st === 'late' ? el('span', 'late', `Срок был ${S.when(w.due_at)}`) : st === 'wait' ? `до ${S.when(w.due_at)}` : `ответ ${date(w.replied_at)}`], () => openPerson(w.person_id));
    })];
  }

  // ---------- Цифры ----------
  function table(title, head, rows, none) {
    const box = el('section', 'cBox', el('h2', '', title));
    if (!rows.length) { box.append(el('p', 'cNone', none)); return box; }
    box.append(el('table', '', el('thead', '', el('tr', '', ...head.map((h) => el('th', '', h)))), el('tbody', '', ...rows.map((r) => el('tr', '', ...r.map((c) => el('td', '', c)))))));
    return box;
  }
  function stats() {
    const m = C.metrics(data.people, { ...filter, ...opts() });
    const sources = [...new Set(data.people.filter((p) => p.magnets > 0).map((p) => p.first_source || '?'))].sort();
    const sel = (key, label, list) => {
      const s = el('select', '', ...list.map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; }));
      s.value = filter[key]; s.onchange = () => { filter = { ...filter, [key]: s.value }; draw(); };
      return el('label', '', label, s);
    };
    const stat = (name, value, note) => el('div', 'cStat', el('span', '', name), el('b', '', value), note ? el('span', '', note) : null);
    return [
      el('div', 'cFilters', sel('gender', 'Кто', [['', 'Все'], ['m', 'Мужчины'], ['f', 'Женщины']]), sel('tariff', 'Тариф', [['', 'Все'], ...Object.entries(TARIFF)]), sel('source', 'Рилс', [['', 'Все'], ...sources.map((s) => [s, reel(s)])])),
      el('div', 'cStats',
        stat('Касаний до покупки', num(m.touchesAvg), m.touchesMedian == null ? '' : `у половины не больше ${num(m.touchesMedian)}`),
        stat('Дней до покупки', num(m.daysAvg), m.daysMedian == null ? '' : `у половины не больше ${num(m.daysMedian)}`),
        stat('Купили из пришедших', pct(m.share), filter.gender || filter.tariff ? 'доля известна только по всем вместе' : `пришло ${m.came}, купили ${m.bought}`),
        stat('LTV: ученик заплатил', rub(m.ltv), 'в среднем, минус возвраты. Пока занижено: ученики ещё платят'),
        stat('Всего оплат', rub(m.paid), `учеников с оплатой: ${m.bought}`),
        stat('Учатся сейчас', String(m.studying), `зависли ${m.idle}, ждём оплату ${m.unpaid}, ушли ${m.left}`)),
      table('Рилсы', ['Рилс', 'Пришли', 'Купили', 'Доля', 'Последний перед покупкой'], m.reels.map((r) => [reel(r.source), r.came, r.bought, r.came && !filter.gender && !filter.tariff ? pct(r.bought / r.came) : '-', r.last].map((x) => (typeof x === 'number' ? String(x) : x))), 'Появится, когда заработает бот: он запомнит, из какого рилса пришёл человек.'),
      table('Сколько учеников остаётся', ['Прошло', 'Остались', 'Из скольких'], m.keep.map((k) => [`${k.month} ${S.plural(k.month, 'месяц', 'месяца', 'месяцев')}`, pct(k.share), String(k.of)]), ''),
      table('Где останавливаются', ['Урок', 'Зависли или ушли'], m.stops.slice(0, 10).map(([id, n]) => [lesson(id), String(n)]), 'Пока никто не завис.'),
    ];
  }

  // ---------- Учителя ----------
  function staff() {
    const rows = data.staff.map((s) => [
      s.role === 'owner' ? `${s.name} (руководитель)` : button(s.name, 'link', () => openStaff(s)),
      s.active ? `${s.students} из ${s.role === 'owner' && !s.max_students ? '-' : s.max_students}` : 'отключён',
      s.hours == null ? '-' : `${num(s.hours)} ч`, String(s.late), s.role === 'owner' ? '-' : rub(s.students * data.teacherPay)]);
    return [table('Учителя', ['Имя', 'Учеников', 'Отвечает за', 'Просрочено', 'К выплате за месяц'], rows, 'Пока никого нет.'),
      el('p', 'cNone', `К выплате: ${rub(data.teacherPay)} за каждого ученика, у которого сейчас оплачен тариф «С учителем». В среднее время ответа входят и выходные.`),
      button('Добавить учителя', 'pill', () => openStaff(null))];
  }

  // ---------- Окно карточки ----------
  const field = (label, input) => el('label', '', label, input);
  const input = (type, value, extra = {}) => { const i = el('input'); i.type = type; i.value = value ?? ''; return Object.assign(i, extra); };
  const select = (list, value) => { const s = el('select', '', ...list.map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; })); s.value = value ?? ''; return s; };
  function form(fields, label, send) {
    const err = el('p', 'vErr wide'), b = el('button', 'pill', label), f = el('form', 'cForm', ...fields, err, b);
    err.hidden = true; err.setAttribute('role', 'alert'); f.noValidate = true;
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (b.disabled) return;
      b.disabled = true; err.hidden = true;
      try { await send(); } catch (x) { err.textContent = x.message; err.hidden = false; } finally { b.disabled = false; }
    };
    return f;
  }
  function show(title, ...body) {
    dirty = false;
    const d = $('card'), top = d.scrollTop, was = d.open;
    d.replaceChildren(el('div', 'cTop', el('h2', '', title), button('Закрыть', 'pill light', close)), ...body);
    if (!was) d.showModal();
    d.scrollTop = was ? top : 0;
  }
  function close() {
    if (dirty && !confirm('Изменения не сохранены. Закрыть?')) return;
    dirty = false; $('card').close();
  }
  $('card').addEventListener('cancel', (e) => { e.preventDefault(); close(); });

  async function openPerson(id) {
    let p = null;
    try { p = id ? await api({ type: 'crm_person', id }) : {}; } catch (e) { return show('Карточка', el('p', 'vErr', e.message)); }
    const name = input('text', p.name, { maxLength: 60 }), email = input('email', p.email, { autocomplete: 'off' });
    const gender = select([['', 'Не указан'], ['m', 'Мужчина'], ['f', 'Женщина']], p.gender);
    const tariff = select([['', 'Нет'], ...Object.entries(TARIFF)], p.tariff);
    const price = input('number', p.price, { min: 0, inputMode: 'numeric' }), until = input('date', C.mskDate(p.paid_until));
    const teacher = select([], ''), teacherBox = field('Учитель', teacher);
    const teachers = () => {
      const keep = teacher.value || p.teacher_id || '';
      const list = data.staff.filter((s) => s.id === p.teacher_id || (s.active && (s.role === 'owner' || s.gender === gender.value)));
      teacher.replaceChildren(...[['', 'Подберётся сам'], ...list.map((s) => [s.id, s.name])].map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; }));
      teacher.value = list.some((s) => s.id === keep) ? keep : '';
      teacherBox.hidden = tariff.value !== 'teacher';
    };
    teachers(); gender.onchange = teachers;
    tariff.onchange = () => { if (tariff.value && (!price.value || Object.values(PRICE).includes(+price.value))) price.value = PRICE[tariff.value]; teachers(); };
    const main = form([field('Имя', name), field('Почта для входа', email), field('Пол', gender), field('Тариф', tariff), field('Цена в месяц, ₽', price), teacherBox, field('Доступ открыт до', until)], id ? 'Сохранить' : 'Добавить', async () => {
      const r = await api({ type: 'crm_save', id: id || undefined, name: name.value, email: email.value, gender: gender.value, tariff: tariff.value, price: price.value, paid_until: until.value, ...(tariff.value === 'teacher' ? { teacher_id: teacher.value } : {}) });
      dirty = false; await openPerson(r.id); load(true);
    });
    main.oninput = () => { dirty = true; };
    if (!id) return show('Новый человек', main);

    // Оплата
    const kind = select([['pay', 'Оплата'], ['refund', 'Возврат']], 'pay'), amount = input('number', p.price || PRICE[p.tariff], { min: 1, inputMode: 'numeric' });
    const to = input('date', C.nextUntil(p.paid_until)), toBox = field('Продлить доступ до', to);
    kind.onchange = () => { toBox.hidden = kind.value === 'refund'; };
    let key = crypto.randomUUID(); // повтор той же оплаты не создаст вторую
    const pay = form([field('Что', kind), field('Сумма, ₽', amount), toBox], 'Записать', async () => {
      if (dirty) throw new Error('Сначала сохраните изменения в карточке.');
      if (kind.value === 'pay' && (!p.email || !p.tariff)) throw new Error('Сначала укажите и сохраните почту и тариф: по ним откроется доступ.');
      await api({ type: 'crm_pay', id, key, kind: kind.value, amount: amount.value, until: kind.value === 'pay' ? to.value : '' });
      await openPerson(id); load(true);
    });
    pay.oninput = () => { key = crypto.randomUUID(); };
    // Заметка
    const note = el('textarea'); note.rows = 2; note.maxLength = 2000; note.setAttribute('aria-label', 'Заметка');
    let noteKey = crypto.randomUUID(); note.oninput = () => { noteKey = crypto.randomUUID(); };
    const wide = el('div', 'wide', note);
    const notes = form([wide], 'Добавить заметку', async () => {
      if (dirty) throw new Error('Сначала сохраните изменения в карточке.');
      await api({ type: 'crm_note', id, key: noteKey, text: note.value }); await openPerson(id);
    });
    // История: всё вместе, новое сверху
    const log = [
      { at: p.created_at, text: ['Карточка создана'] },
      ...p.touches.map((x) => ({ at: x.at, text: [`${TOUCH[x.kind] || x.kind}${x.kind === 'magnet' ? `: ${reel(x.source)}` : ''}`] })),
      ...p.payments.map((x) => ({ at: x.at, text: [`${x.kind === 'pay' ? 'Оплата' : 'Возврат'} ${rub(x.amount)}${x.source === 'manual' ? ', записано вручную' : ''}`] })),
      ...p.notes.map((x) => ({ at: x.at, text: [`Заметка: ${x.text}`] })),
      ...p.works.map((x) => ({ at: x.created_at, text: ['Сдал урок ', lesson(x.lesson), `: ${WORK[x.status]}`] })),
    ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const list = el('ul', 'cLog', ...log.map((x) => el('li', '', el('time', '', date(x.at)), el('p', '', ...x.text))));
    show(p.name || 'Без имени', main, el('h3', '', 'Оплата'), pay, el('h3', '', 'Заметка'), notes, el('h3', '', 'История'), list);
  }

  function openStaff(s) {
    const name = input('text', s?.name, { maxLength: 60 }), email = input('email', s?.email, { autocomplete: 'off', disabled: !!s });
    const gender = select([['', 'Выберите'], ['m', 'Учитель, ведёт мужчин'], ['f', 'Учительница, ведёт женщин']], s?.gender);
    const max = input('number', s?.max_students ?? 25, { min: 0, inputMode: 'numeric' }), on = input('checkbox', ''); on.checked = s?.active !== false;
    const check = el('label', 'check', on, 'Работает'); check.hidden = !s;
    const f = form([field('Имя', name), field('Почта для входа', email), field('Кого ведёт', gender), field('Учеников не больше', max), check], s ? 'Сохранить' : 'Добавить', async () => {
      await api({ type: 'crm_staff_save', id: s?.id, name: name.value, email: email.value, gender: gender.value, max_students: max.value, active: on.checked });
      dirty = false; $('card').close(); load(true);
    });
    f.oninput = () => { dirty = true; };
    show(s ? s.name : 'Новый учитель', f, el('p', 'cNone', s ? 'Если отключить учителя, вход ему закроется, а ученики перейдут к другому при следующей сдаче.' : 'Учитель войдёт в Kalima по этой почте. Почту, Telegram и оплату учеников он не видит.'));
  }

  // ---------- Загрузка ----------
  async function load(quiet) {
    const my = ++seq;
    if (!quiet) say('Загружаю…');
    try {
      const d = await api({ type: 'crm' });
      if (my !== seq) return;
      data = d; draw();
    } catch (e) {
      if (my !== seq || (quiet && data)) return;
      say(e.message);
      $('view').append(e.code === 'not_staff' ? '' : button('Попробовать ещё раз', 'pill', () => load()));
    }
  }
  async function start() {
    if (!T.session()) {
      say('CRM открыта только руководителю. Войдите по своей почте.');
      const a = el('a', 'pill', 'Войти'); a.href = 'index.html#words'; a.style.textDecoration = 'none';
      return $('view').append(a);
    }
    const q = input('search', '', { placeholder: 'Найти по имени' }); q.setAttribute('aria-label', 'Найти по имени');
    q.oninput = () => { find = q.value.trim(); if (data) draw(); };
    $('tools').append(q, button('Добавить человека', 'pill', () => openPerson(null)));
    try { titles = Object.fromEntries((await (await fetch('muallim/book.json')).json()).lessons.map((l) => [l.id, l.title])); } catch { /* покажем код урока */ }
    load();
  }
  start();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && data && !$('card').open) load(true); });
})();
