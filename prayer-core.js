// Калима: время намаза. Считается прямо на телефоне (астрономия солнца), сервер не нужен.
// Один файл и для страницы, и для сервера уведомлений: KalimaPrayer.times(y, m, d, settings).
(function (root) {
  const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
  const sin = (d) => Math.sin(rad(d)), cos = (d) => Math.cos(rad(d)), tan = (d) => Math.tan(rad(d));
  const asin = (x) => deg(Math.asin(x)), acos = (x) => deg(Math.acos(Math.max(-1, Math.min(1, x))));
  const atan2 = (y, x) => deg(Math.atan2(y, x)), acot = (x) => deg(Math.atan(1 / x));
  const fix = (a, b) => { a -= b * Math.floor(a / b); return a < 0 ? a + b : a; };

  // Способы расчёта. fajr/isha - угол солнца под горизонтом (или иша в минутах после магриба).
  // adj - поправки в минутах, как в официальных расписаниях (ихтият).
  const METHODS = {
    // Сверено с api.muftyat.kz (Алматы, весь 2026 год): расхождение не больше 1 минуты.
    kz: { name: 'Казахстан (ДУМК)', fajr: 15, isha: 15, adj: { sunrise: -3, dhuhr: 3, asr: 3, maghrib: 3 } },
    ru: { name: 'Россия (ДУМ РФ)', fajr: 16, isha: 15, adj: {} },
    mwl: { name: 'Всемирная исламская лига', fajr: 18, isha: 17, adj: {} },
    tr: { name: 'Турция (Диянет)', fajr: 18, isha: 17, adj: { sunrise: -7, dhuhr: 5, asr: 4, maghrib: 7 } },
    mecca: { name: 'Умм аль-Кура (Мекка)', fajr: 18.5, ishaMin: 90, adj: {} },
  };

  function julian(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }
  function sunPos(jd) {
    const D = jd - 2451545.0;
    const g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
    const L = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360);
    const e = 23.439 - 0.00000036 * D;
    const RA = atan2(cos(e) * sin(L), cos(L)) / 15;
    return { decl: asin(sin(e) * sin(L)), eqt: q / 15 - fix(RA, 24) };
  }

  // y, mo, d - дата по календарю места; s = { lat, lng, tz (часы от UTC), method, asr: 'hanafi' | 'shafii' }.
  // Возвращает минуты от местной полуночи: fajr, sunrise, dhuhr, asr, maghrib, isha.
  function times(y, mo, d, s) {
    const m = METHODS[s.method] || METHODS.mwl;
    const lat = s.lat, lng = s.lng, tz = s.tz;
    const jd = julian(y, mo, d) - lng / (15 * 24);
    const at = (h) => sunPos(jd + h / 24);
    const noon = (h) => fix(12 - at(h).eqt, 24);
    const angleTime = (angle, h, ccw) => {
      const { decl } = at(h);
      const t = acos((-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat))) / 15;
      return noon(h) + (ccw ? -t : t);
    };
    const asrTime = (factor, h) => {
      const { decl } = at(h);
      return angleTime(-acot(factor + tan(Math.abs(lat - decl))), h);
    };
    let t = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
    for (let i = 0; i < 2; i++) {
      t = {
        fajr: angleTime(m.fajr, t.fajr, true),
        sunrise: angleTime(0.833, t.sunrise, true),
        dhuhr: noon(t.dhuhr),
        asr: asrTime(s.asr === 'hanafi' ? 2 : 1, t.asr),
        sunset: angleTime(0.833, t.sunset),
        isha: m.ishaMin ? t.sunset + m.ishaMin / 60 : angleTime(m.isha, t.isha),
      };
    }
    // Северные широты летом: ночь короткая, фаджр и иша по доле ночи.
    const night = 24 + t.sunrise - t.sunset;
    const fajrMax = (m.fajr / 60) * night;
    if (isNaN(t.fajr) || t.sunrise - t.fajr > fajrMax) t.fajr = t.sunrise - fajrMax;
    if (!m.ishaMin) {
      const ishaMax = (m.isha / 60) * night;
      if (isNaN(t.isha) || t.isha - t.sunset > ishaMax) t.isha = t.sunset + ishaMax;
    }
    const base = tz - lng / 15;
    const raw = { fajr: t.fajr, sunrise: t.sunrise, dhuhr: t.dhuhr, asr: t.asr, maghrib: t.sunset, isha: t.isha };
    const out = {};
    for (const k of ORDER) out[k] = Math.round((raw[k] + base) * 60 + ((m.adj || {})[k] || 0) + ((s.adj || {})[k] || 0));
    return out;
  }

  const NAMES = { fajr: 'Фаджр', sunrise: 'Восход', dhuhr: 'Зухр', asr: 'Аср', maghrib: 'Магриб', isha: 'Иша' };
  const ORDER = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const hhmm = (min) => { min = ((min % 1440) + 1440) % 1440; return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; };

  // Дата, минута и сдвиг от UTC в часовом поясе места (tz - имя вроде 'Asia/Almaty').
  function zoned(tz, date = new Date()) {
    const p = {};
    for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(date)) p[x.type] = +x.value;
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute);
    const offset = Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 900000) / 4;
    return { y: p.year, m: p.month, d: p.day, min: (p.hour % 24) * 60 + p.minute, offset };
  }
  // Времена на сегодня (или со сдвигом дней) для настроек места.
  function forDay(s, date = new Date(), addDays = 0) {
    const z = zoned(s.tz, new Date(date.getTime() + addDays * 86400000));
    return { date: z, times: times(z.y, z.m, z.d, { ...s, tz: z.offset }) };
  }

  // Азкары: утренние (t 'm') с фаджра до асра, вечерние ('e') с асра до фаджра.
  // ymd - день, к которому относится прогресс: после полуночи до фаджра это ещё вечер прошлого дня.
  // Без города - по часам телефона (утро 04:00-15:00).
  function azkarPart(s, date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    let evening, early, y, m, d;
    if (s && s.tz) {
      const { date: z, times: t } = forDay(s, date);
      evening = z.min >= t.asr || z.min < t.fajr; early = z.min < t.fajr;
      ({ y, m, d } = z);
    } else {
      const h = date.getHours();
      evening = h >= 15 || h < 4; early = h < 4;
      y = date.getFullYear(); m = date.getMonth() + 1; d = date.getDate();
    }
    if (evening && early) { const p = new Date(Date.UTC(y, m - 1, d - 1)); y = p.getUTCFullYear(); m = p.getUTCMonth() + 1; d = p.getUTCDate(); }
    return { t: evening ? 'e' : 'm', ymd: `${y}-${pad(m)}-${pad(d)}` };
  }

  root.KalimaPrayer = { METHODS, NAMES, ORDER, times, hhmm, zoned, forDay, azkarPart };
})(typeof self !== 'undefined' ? self : globalThis);
