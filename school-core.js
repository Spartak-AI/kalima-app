// Сдача уроков: что показать ученику и учителю. Без страницы и сети: тесты в tests/school-core.test.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KalimaSchoolCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY = 86400_000;
  const plural = (n, one, few, many) => {
    const a = n % 100, b = n % 10;
    return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
  };
  const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

  // Живая работа по уроку: прошлые попытки (redone) не считаются.
  const liveWork = (works, course, lesson) =>
    (works || []).find((w) => w.course === course && w.lesson === lesson && w.status !== 'redone') || null;

  // Что показать под уроком. hidden - раздела нет совсем (тариф без учителя).
  function view(me, works, course, lesson) {
    const work = liveWork(works, course, lesson), can = !!me?.canSubmit;
    if (!can && !work) return { mode: 'hidden', work: null, record: false };
    if (!work) return me.weekLeft > 0 ? { mode: 'new', work, record: true } : { mode: 'limit', work, record: false };
    return { mode: work.status, work, record: can && work.status === 'fix' };
  }

  // AAC в mp4 играет на любом телефоне, поэтому он первый; остальное - запасное.
  const MIMES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
  const pickMime = (supported) => MIMES.find((m) => supported(m)) || '';

  const when = (iso) => new Date(iso).toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const isLate = (iso, now = Date.now()) => Date.parse(iso) < now;

  // «сдавал сегодня», «не сдаёт 4 дня»
  function idle(last, now = Date.now()) {
    if (!last) return 'ещё не сдавал уроки';
    const n = Math.floor((now - Date.parse(last)) / DAY);
    return n < 1 ? 'сдача меньше суток назад' : `без сдачи ${n} ${plural(n, 'день', 'дня', 'дней')}`;
  }
  return { view, liveWork, pickMime, clock, when, isLate, idle, plural };
});
