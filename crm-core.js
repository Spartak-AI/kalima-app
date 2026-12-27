// CRM: на каком этапе человек и как считаются цифры. Без страницы и сети: тесты в tests/crm-core.test.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KalimaCrmCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY = 86400_000;
  const t = (iso) => (iso ? Date.parse(iso) : null);
  const BOARDS = {
    new: [['took', 'Взял материал'], ['more', 'Взял ещё'], ['app', 'Зашёл в приложение'], ['pay', 'Дошёл до оплаты']],
    student: [['fresh', 'Новый'], ['study', 'Учится'], ['idle', 'Завис'], ['unpaid', 'Оплата не прошла'], ['left', 'Ушёл']],
    works: [['wait', 'Ждёт проверки'], ['late', 'Срок прошёл'], ['fix', 'Исправить'], ['ok', 'Принято за 30 дней']],
  };

  // Ученик - кто заплатил или кому открыли доступ вручную.
  const isStudent = (p) => !!p.first_pay || !!(p.tariff && p.paid_until);
  const lastSeen = (p) => (p.tariff === 'teacher' ? p.last_work : p.last_lesson) || null;
  // Сколько полных дней не занимался. Кто ещё не начинал, считается со дня оплаты.
  const quietDays = (p, now = Date.now()) => Math.max(0, Math.floor((now - (t(lastSeen(p)) ?? t(p.first_pay) ?? t(p.created_at))) / DAY));

  function stage(p, { now = Date.now(), idleDays = [3, 5, 7], graceDays = 3 } = {}) {
    if (!isStudent(p)) {
      return { board: 'new', stage: p.pay_open ? 'pay' : p.in_app ? 'app' : p.magnets > 1 ? 'more' : 'took', days: null, signal: 0 };
    }
    // Без пола мужской и женский раздел не определить: карточка ждёт в «Новых».
    const board = p.gender || 'new', until = t(p.paid_until);
    if (board === 'new') return { board, stage: 'pay', days: null, signal: 1 };
    if (!until || until < now) return { board, stage: until && now - until < graceDays * DAY ? 'unpaid' : 'left', days: null, signal: 0 };
    const days = quietDays(p, now), signal = idleDays.filter((d) => days >= d).length;
    return { board, stage: signal >= 2 ? 'idle' : lastSeen(p) ? 'study' : 'fresh', days, signal };
  }
  const workStage = (w, now = Date.now()) => (w.status === 'wait' && t(w.due_at) < now ? 'late' : w.status);

  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const median = (a) => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const tally = (list) => [...list.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);

  // Все цифры. null - данных ещё нет, на экране прочерк.
  function metrics(people, { gender = '', source = '', tariff = '', ...opt } = {}) {
    const now = opt.now ?? Date.now(), grace = (opt.graceDays ?? 3) * DAY;
    const list = people.filter((p) => (!gender || p.gender === gender) && (!tariff || p.tariff === tariff)
      && (!source || (p.magnets > 0 && (p.first_source || '?') === source)));
    const came = list.filter((p) => p.magnets > 0), buyers = list.filter((p) => p.first_pay);
    const known = buyers.filter((p) => p.magnets_before > 0); // путь известен, только если были касания до оплаты
    const touches = known.map((p) => p.magnets_before), days = known.map((p) => Math.max(0, (t(p.first_pay) - t(p.first_touch)) / DAY));
    const stages = list.filter(isStudent).map((p) => ({ p, s: stage(p, { ...opt, now }) }));
    const n = (...k) => stages.filter((x) => k.includes(x.s.stage)).length;
    const reels = new Map();
    const reel = (k) => reels.get(k) || reels.set(k, { source: k, came: 0, bought: 0, last: 0 }).get(k);
    for (const p of came) { const r = reel(p.first_source || '?'); r.came++; if (p.first_pay) r.bought++; }
    for (const p of known) reel(p.last_source || '?').last++;
    return {
      came: came.length, bought: buyers.length,
      // Пол и тариф известны только у дошедших до оплаты: доля по ним была бы неправдой.
      share: !gender && !tariff && came.length ? came.filter((p) => p.first_pay).length / came.length : null,
      touchesAvg: avg(touches), touchesMedian: median(touches), daysAvg: avg(days), daysMedian: median(days),
      reels: [...reels.values()].sort((a, b) => b.came - a.came),
      studying: n('fresh', 'study'), idle: n('idle'), unpaid: n('unpaid'), left: n('left'),
      stops: tally(stages.filter((x) => ['idle', 'left'].includes(x.s.stage)).map((x) => x.p.lesson || '')),
      paid: buyers.length ? buyers.reduce((a, p) => a + Number(p.paid), 0) : null,
      ltv: avg(buyers.map((p) => Number(p.paid))),
      // Остались после N-го месяца: только те, у кого этот срок уже прошёл.
      keep: [1, 2, 3].map((m) => {
        const old = buyers.filter((p) => now - t(p.first_pay) >= m * 30 * DAY + grace);
        return { month: m, of: old.length, share: old.length ? old.filter((p) => t(p.paid_until) > t(p.first_pay) + m * 30 * DAY + grace).length / old.length : null };
      }),
    };
  }
  // Дата по Москве для поля «оплачено до» и следующий срок: месяц от конца оплаченного.
  const mskDate = (iso) => (iso ? new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 10) : '');
  function nextUntil(paidUntil, now = Date.now()) {
    const d = new Date(Math.max(now, t(paidUntil) || 0) + 3 * 3600_000), day = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
    d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
    return d.toISOString().slice(0, 10);
  }
  return { BOARDS, stage, workStage, isStudent, quietDays, metrics, median, mskDate, nextUntil };
});
