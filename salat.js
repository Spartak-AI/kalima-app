// Kalima: «Как совершать намаз» - обучение по шагам. Данные в salat-data.js (window.SALAT).
// Настройки на телефоне: localStorage 'kalima-salat' = { mz: 'h'|'s'|'m'|'x', g: 'm'|'f' }, 'x' - «не знаю» (показываем ханбалитский). 'm' - ханбалитский («ар-Рауд»).
// Экраны по адресу: #p=<намаз>&i=<шаг>, #wudu, #break, #ghusl, #tay, #cond, #qibla, #sunnah, #witr, #diffs, #suras, #about.
(function () {
  const S = window.SALAT;
  const $ = (id) => document.getElementById(id);
  const LS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* память полна */ } };
  function el(tag, cls, ...kids) {
    const e = document.createElement(tag); if (cls) e.className = cls;
    for (const k of kids) if (k != null && k !== false) e.append(k);
    return e;
  }
  const put = (node, ...kids) => { for (const k of kids) if (k != null && k !== false) node.append(k); return node; };
  const html = (tag, cls, h) => { const e = el(tag, cls); e.innerHTML = h; return e; };
  const btn = (cls, label, fn) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const link = (cls, label, href) => { const a = el('a', cls, label); a.href = href; return a; };

  let cfg = Object.assign({ mz: null, g: 'm' }, LS('kalima-salat', {}));
  const z = () => (cfg.mz && cfg.mz !== 'x' ? cfg.mz : 'm');
  const fem = () => cfg.g === 'f';
  const setCfg = (p) => { cfg = { ...cfg, ...p }; save('kalima-salat', cfg); };
  const ORDER = ['h', 's', 'm'];

  // ---------- Звук ----------
  const ICON = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>',
  };
  let AU = {}, audio = null, playingBtn = null;
  fetch('salat/audio.json').then((r) => r.json()).then((m) => { AU = m; if (route().v !== 'home') render(); }).catch(() => {});
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* старый Safari */ }
  const QF = 'https://verses.quran.com/Shatri/mp3/';
  const urlsOf = (t, id) => (t.qa ? t.qa.map((k) => `${QF}${k}.mp3`) : AU[id] ? [`salat/audio/${id}.mp3?v=${AU[id]}`] : []);
  function stop() {
    if (audio) { audio.pause(); audio = null; }
    if (playingBtn) { playingBtn.innerHTML = ICON.play; playingBtn.classList.remove('on'); playingBtn = null; }
  }
  function play(b, urls) {
    if (playingBtn === b) { stop(); return; }
    stop(); playingBtn = b; b.innerHTML = ICON.pause; b.classList.add('on');
    let i = 0;
    const next = () => {
      if (playingBtn !== b) return;
      if (i >= urls.length) { stop(); return; }
      audio = new Audio(urls[i++]);
      audio.onended = next;
      audio.onerror = () => { toast('Звук не загрузился. Проверьте интернет.'); stop(); };
      audio.play().catch(() => { toast('Звук не загрузился. Проверьте интернет.'); stop(); });
    };
    next();
  }
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- Фото поз ----------
  // Сгенерированные фото, лицо размыто. Вид сбоку, лицом вправо (к кибле).
  // Где точного фото нет, берётся ближайшее, а разницу объясняет текст шага.
  const PH = {
    m: { stand: 'stand', takbir: 'takbir', takbirLow: 'takbirLow', fold_navel: 'fold_navel', fold_under: 'fold_under', fold_chest: 'fold_chest', qunut: 'qunut', ruku: 'ruku', sujud: 'sujud',
      sit: 'sit', sitTash: 'sitTash', taw: 'taw', tawTash: 'tawTash', sitf: 'sit', sitfTash: 'sitTash', salamR: 'salamR', salamL: 'salamL', tawSalamR: 'tawSalamR', tawSalamL: 'tawSalamL' },
    f: { stand: 'stand', takbir: 'takbir', takbirLow: 'takbirLow', fold_navel: 'fold_navel', fold_under: 'fold_chest', fold_chest: 'fold_chest', qunut: 'qunut', ruku: 'ruku', sujud: 'sujud',
      sit: 'sit', sitTash: 'sitTash', taw: 'taw', tawTash: 'tawTash', sitf: 'sitf', sitfTash: 'sitfTash', salamR: 'sit', salamL: 'sit', sitfSalamR: 'sitfSalamR', sitfSalamL: 'sitfSalamL', tawSalamR: 'tawSalamR', tawSalamL: 'tawSalamL' },
  };
  function photo(pose, o, f) {
    const g = f ? 'f' : 'm', key = pose === 'fold' ? 'fold_' + (o.hands || 'chest') : pose === 'takbir' && o.low ? 'takbirLow' : pose; // low: руки до плеч
    const img = el('img');
    img.src = `salat/img/${g}_${PH[g][key] || 'stand'}.jpg?v=5`; // v: менять при замене фото (кэш в sw.js)
    img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
    return img;
  }

  // ---------- Тексты и различия ----------
  const arDigits = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  function textCard(id, t) {
    t = t || S.T[id];
    const c = el('div', 'say' + (t.opt ? ' opt' : ''));
    const title = t.opt ? 'По желанию' : t.no ? `Сура ${t.name}` : t.name;
    if (title) c.append(el('div', 'sayHead', title));
    const ar = el('p', 'ar' + (t.quran ? ' q' : ''));
    ar.lang = 'ar'; ar.dir = 'rtl';
    if (t.quran) t.ar.forEach((a, i) => ar.append(a, el('span', 'end', ` ${arDigits((t.from || 1) + i)}`), ' '));
    else ar.textContent = t.ar;
    c.append(ar, el('p', 'tr', t.tr), el('p', 'ru', t.ru));
    if (t.src) c.append(el('p', 'src', `Хадис: ${t.src}`));
    if (t.note) c.append(el('p', 'note', t.note));
    const urls = urlsOf(t, id);
    if (urls.length) {
      const pb = el('button', 'play'); pb.type = 'button'; pb.innerHTML = ICON.play; pb.setAttribute('aria-label', 'Слушать');
      pb.addEventListener('click', () => play(pb, urls));
      c.append(el('div', 'sayFoot', pb, el('span', 'muted', t.quran ? 'Читает Абу Бакр аш-Шатри' : 'Слушать')));
    }
    return c;
  }
  // Пометка из «аль-Мугни»: свёрнута, раскрывается по нажатию.
  const mugni = (t) => { const d = el('details', 'mugni', el('summary', '', 'Другое мнение в мазхабе: «аль-Мугни»'), el('p', '', t)); d.open = true; return d; };
  // Значение различия: строка или { r, mg } (по «ар-Рауд» / пометка из «аль-Мугни»).
  function val(v) {
    if (v == null) return [el('p', '', 'Как у мужчин.')];
    if (typeof v === 'string') return [el('p', '', v)];
    return [el('p', '', v.r), mugni(v.mg)];
  }
  const pick = (d, k) => (fem() && d.f && d.f[k] !== undefined ? d.f[k] : d[k]);
  function wayBox(d, open, k = z()) {
    const box = el('div', 'way');
    box.append(el('div', 'wayHead', el('span', 'tag', S.MZ[k].name), el('b', '', d.t)));
    for (const n of val(pick(d, k))) box.append(n);
    if (open) box.append(btn('others', 'Как у других', open));
    return box;
  }
  function compare(d) {
    const sh = sheet(d.t);
    sh.body.append(el('p', 'muted', 'Здесь у учёных несколько способов, у каждого есть основа в Сунне. Молитесь так, как учил ваш имам.'));
    for (const k of ORDER) {
      const c = el('div', 'cmp' + (k === z() ? ' mine' : ''));
      c.append(el('div', 'cmpHead', el('b', '', S.MZ[k].name), el('span', 'muted', S.MZ[k].src)));
      for (const n of val(pick(d, k))) c.append(n);
      if (k === z() && cfg.mz && cfg.mz !== 'x') c.append(el('div', 'chosen', 'Ваш выбор'));
      else c.append(btn('go', 'Молиться так', () => { setCfg({ mz: k }); sh.close(); toast(`Выбрано: ${S.MZ[k].name}`); render(); }));
      sh.body.append(c);
    }
  }
  const womanDiff = (w) => ({ t: S.W[w].t, h: S.W[w].h || 'Как у мужчин.', s: S.W[w].s || 'Как у мужчин.', m: S.W[w].m || 'Как у мужчин.' });

  // ---------- Шаги намаза ----------
  function build(pid) {
    const P = S.PRAYERS[pid], k = z(), out = [];
    if (pid === 'witr' && k !== 'h') {
      seq(out, { n: 2, total: 3, off: 0, intent: 'первые два ракаата витра', suraAll: true, last: false });
      out.push({ pose: 'stand', title: 'Третий ракаат отдельно', x: 'После саляма встаньте и совершите витр одним ракаатом, с новым начальным такбиром.', rk: 3, of: 3 });
      seq(out, { n: 1, total: 3, off: 2, intent: 'один ракаат витра', suraAll: true, qunutAfter: true, last: true });
    } else {
      seq(out, { n: P.n, total: P.n, off: 0, intent: P.fard ? `обязательный ${P.full} (${P.name})` : P.full, loud: P.loud, suraAll: !P.fard,
        qunutBefore: pid === 'witr' && k === 'h', fajrQunut: pid === 'fajr' && k === 's', last: true });
    }
    return out;
  }
  function seq(out, o) {
    const k = z(), f = fem();
    const hands = k === 'h' ? (f ? 'chest' : 'navel') : k === 's' ? 'under' : 'navel';
    for (let r = 1; r <= o.n; r++) {
      const R = o.off + r;
      const add = (s) => out.push({ rk: R, of: o.total, ...s });
      const loud = (o.loud || []).includes(R);
      const fold = { pose: 'fold', po: { hands } };
      if (r === 1) {
        add({ pose: 'stand', title: 'Намерение', x: `Встаньте лицом к кибле, взгляд на место земного поклона. Намерение в сердце: совершаю ${o.intent}.`, w: ['stand'] });
        add({ pose: 'takbir', po: { low: k === 'm' || (f && k === 'h') }, title: 'Начальный такбир', x: 'Поднимите руки и скажите «Аллаху акбар». С этого момента вы в намазе.', say: ['takbir'], d: ['R1'] });
        add({ ...fold, title: 'Руки сложены', x: 'Опустите руки и положите правую руку на левую.', d: ['R2'] });
        add({ ...fold, title: 'Начальное дуа', x: 'Прочитайте начальное дуа про себя.', say: k === 's' ? ['wajjahtu'] : ['sana'], d: ['R3'] });
        add({ ...fold, title: 'А‘узу билляхи', x: 'Попросите защиты у Аллаха, про себя.', say: ['taawwuz'], d: ['R4'] });
      } else if (k === 's') add({ ...fold, title: 'А‘узу билляхи', x: 'Перед Фатихой снова попросите защиты у Аллаха, про себя.', say: ['taawwuz'], d: ['R4'] });
      const quiet = 'про себя';
      const soft = f ? (k === 'h' ? quiet : k === 's' ? 'негромко' : 'вслух (если вас слышит посторонний мужчина, про себя)') : 'вслух';
      const basm = k === 's' && loud ? soft : quiet;
      add({ ...fold, title: 'Басмала', x: `Скажите «Бисмилляхи-р-рахмани-р-рахим» ${basm}.`, say: ['basmala'], d: ['R5'] });
      const withSura = o.suraAll || r <= 2;
      const howLoud = loud ? soft : quiet;
      add({ ...fold, title: 'Сура аль-Фатиха', x: `Прочитайте Фатиху ${howLoud}.${withSura ? '' : ' В этом ракаате только Фатиха, без суры.'}`, say: ['fatiha'], d: ['R15'], w: loud ? ['loud'] : [], dLabel: { R15: 'Если молитесь за имамом' } });
      const aminLoud = k === 'h' ? quiet : loud ? soft : quiet;
      add({ ...fold, title: '«Амин»', x: `После Фатихи скажите «Амин» ${aminLoud}.`, say: ['amin'], d: ['R6'] });
      if (withSura) add({ ...fold, title: 'Сура после Фатихи', x: `Прочитайте короткую суру ${howLoud}. Выберите, какую:`, sura: R });
      if (o.qunutBefore && r === o.n) {
        add({ pose: 'takbir', po: { low: f }, title: 'Такбир перед кунутом', x: 'Не наклоняясь, скажите «Аллаху акбар», поднимая руки, как при начальном такбире, и снова сложите их.', say: ['takbir'] });
        add({ ...fold, title: 'Кунут', x: 'Прочитайте кунут про себя.', say: ['qunut_h'] });
      }
      const raise = k !== 'h' ? ' Перед поклоном поднимите руки, как при начальном такбире.' : '';
      add({ pose: 'ruku', title: 'Поясной поклон (руку‘)', x: `Со словами «Аллаху акбар» наклонитесь: спина ровная, ладони на коленях.${raise} В поклоне скажите 3 раза:`, say: [k === 's' ? 'ruku_s' : 'ruku'], d: ['R7', 'R14'], w: ['ruku'] });
      const follow = { h: 'Имам и молящийся один говорят обе фразы. Стоящий за имамом говорит только «Раббана лякаль-хамд», про себя.', s: 'Обе фразы говорит каждый: и имам, и стоящий за ним.', m: '«Сами‘а-Ллаху...» говорят имам и молящийся один; стоящий за имамом говорит «Раббана ва лякаль-хамд».' }[k];
      add({ pose: 'stand', title: 'Выпрямление', x: `Выпрямитесь${k !== 'h' ? ', поднимая руки,' : ''} и постойте спокойно.`, say: ['samia', 'rabbana', 'rabbana_mil'], note: follow, d: ['R7'] });
      if (o.fajrQunut && r === 2) add({ pose: 'stand', title: 'Кунут', x: 'Стоя после поясного поклона, прочитайте кунут.', say: ['qunut_s', 'qunut_add'], d: ['R9'] });
      if (o.qunutAfter && k === 's') add({ pose: 'stand', title: 'Кунут (во второй половине Рамадана)', x: 'Во второй половине Рамадана после поясного поклона читают кунут. В другое время этот шаг пропускают.', say: ['qunut_s', 'qunut_add'] });
      if (o.qunutAfter && k === 'm') add({ pose: 'qunut', title: 'Кунут', x: 'После поясного поклона поднимите руки до груди, ладонями к небу, и прочитайте кунут. Закончив, проведите ладонями по лицу.', mg: 'Проводить ладонями по лицу после кунута - мазхаб. В «аль-Мугни» (т. 2, с. 113-114) от имама Ахмада две передачи: это желательно; и не делать этого: Ахмад сказал, что не слышал об этом ничего.', say: ['qunut_s', 'qunut_rida', 'salla_short'] });
      const sj = k === 's' ? 'sujud_s' : 'sujud';
      add({ pose: 'sujud', po: { f }, title: 'Земной поклон (суджуд)', x: 'Со словами «Аллаху акбар» опуститесь: сначала колени, потом руки, потом лоб и нос. Пальцы ног обращены к кибле. Скажите 3 раза:', say: [sj], d: ['R14'], w: ['sujud'] });
      add({ pose: k !== 's' && f ? 'sitf' : 'sit', title: 'Сидение между поклонами', x: 'Со словами «Аллаху акбар» сядьте и посидите спокойно.', say: [k === 's' ? 'jalsa_s' : 'jalsa'], d: ['R14'] });
      add({ pose: 'sujud', po: { f }, title: 'Второй земной поклон', x: 'Со словами «Аллаху акбар» снова опуститесь в земной поклон и скажите 3 раза:', say: [sj] });
      const tash = k === 's' ? 'tash_ia' : 'tash_im';
      if (r === o.n) {
        // Последнее сидение: ханафиты - на левой стопе (женщина - на полу), шафииты - таваррук,
        // ханбалиты - таваррук только в намазе с двумя ташаххудами, женщина сидит с ногами вправо («ар-Рауд», с. 135).
        const pose = k === 's' ? 'taw' : f ? 'sitf' : k === 'h' ? 'sit' : (o.n > 2 ? 'taw' : 'sit');
        add({ pose: pose + 'Tash', title: 'Последнее сидение', x: 'Со словами «Аллаху акбар» сядьте, руки на бёдрах, и прочитайте ташаххуд.', say: [tash], d: ['R10', 'R11', 'R12'] });
        add({ pose, title: 'Салават', x: 'Благословите Пророка ﷺ.', say: ['salawat'] });
        add({ pose, title: 'Дуа', x: 'Попросите Аллаха, например одним из этих дуа.', say: ['dua_a', 'dua_b'] });
        const sp = pose === 'taw' ? 'tawSalam' : pose === 'sitf' ? 'sitfSalam' : 'salam'; // салям в той же посадке, что и последнее сидение
        add({ pose: sp + 'R', title: 'Салям направо', x: 'Поверните голову направо и скажите:', say: ['salam'], d: ['R16'] });
        add({ pose: sp + 'L', title: 'Салям налево', x: 'Поверните голову налево и скажите то же.', say: ['salam'] });
        if (o.last) add({ pose: f && k !== 's' ? 'sitf' : 'sit', title: 'После намаза', x: 'Намаз окончен. По желанию: «Астагфиру-Ллах» 3 раза, затем «Аллахумма анта-с-салям...», затем тасбих: «Субхана-Ллах» 33 раза, «аль-хамду ли-Ллях» 33 раза, «Аллаху акбар» 34 раза.', say: ['astaghfir', 'antassalam'], done: 1 });
      } else if (r === 2) {
        const pose = k !== 's' && f ? 'sitf' : 'sit';
        add({ pose: pose + 'Tash', title: 'Первое сидение', x: 'Со словами «Аллаху акбар» сядьте, руки на бёдрах, и прочитайте ташаххуд.', say: k === 's' ? [tash, 'salla_short'] : [tash], d: ['R10', 'R11', 'R12', 'R13'] });
        add({ pose: k === 's' ? 'takbir' : 'stand', title: 'Вставание на 3-й ракаат', x: `Со словами «Аллаху акбар» встаньте на 3-й ракаат${k === 's' ? ' и поднимите руки, как при начальном такбире' : ''}.`, d: ['R7'] });
      } else {
        const how = { h: ' Встаньте сразу, не садясь и не опираясь руками о пол.', s: ' Сначала ненадолго сядьте, затем встаньте, опираясь руками о пол.', m: ' Встаньте сразу на носки стоп, опираясь руками на колени.' }[k];
        add({ pose: 'stand', title: `Вставание на ${R + 1}-й ракаат`, x: `Со словами «Аллаху акбар» встаньте.${how}`, d: ['R8'] });
      }
    }
  }

  // ---------- Экраны ----------
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.startsWith('p=')) { const p = new URLSearchParams(h); return { v: 'pray', pid: p.get('p'), i: +(p.get('i') || 0) }; }
    return { v: h || 'home' };
  }
  const go = (hash) => { location.hash = hash; };
  function head(title) {
    const a = link('back', '‹', '#'); a.setAttribute('aria-label', 'Назад');
    return el('header', 'sHead', a, el('h1', '', title));
  }
  function banner() {
    if (cfg.mz && cfg.mz !== 'x') return null;
    return el('div', 'banner', el('span', '', 'Показан ханбалитский способ. Можно выбрать другой в настройках'), btn('mini', 'Настройки', settings));
  }

  function home() {
    const m = el('main', 'sl');
    const top = link('back', '‹', 'home.html'); top.setAttribute('aria-label', 'На главную');
    m.append(el('header', 'sHead', top, el('h1', '', 'Как совершать намаз')));
    const mzName = cfg.mz && cfg.mz !== 'x' ? S.MZ[cfg.mz].name : 'Не знаю (показываем ханбалитский)';
    const set = el('button', 'setCard', el('span', 'k', 'Способ'), el('b', '', mzName), el('span', 'k', 'Для кого'), el('b', '', fem() ? 'Женщина' : 'Мужчина'), el('span', 'chg', 'Изменить'));
    set.type = 'button'; set.addEventListener('click', settings);
    m.append(set);
    const row = (title, sub, href, badge) => { const a = link('row', '', href); put(a, badge ? el('span', 'badge', badge) : null, el('span', 'txt', el('b', '', title), sub ? el('span', '', sub) : null), el('span', 'go', '›')); return a; };
    m.append(el('h2', 'hSec', 'Намаз по шагам'));
    const list = el('div', 'card list');
    for (const pid of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) {
      const P = S.PRAYERS[pid];
      list.append(row(P.name, `Обязательный, ${P.n} ракаата`, `#p=${pid}`, String(P.n)));
    }
    list.append(row('Витр', z() === 'h' ? '3 ракаата одним салямом' : '2 ракаата и 1 отдельно', '#p=witr', '3'));
    list.append(row('Сунна-намаз', '2 ракаата', '#p=sunnah2', '2'));
    if (z() === 'h') list.append(row('Сунна 4 ракаата', 'Одним салямом (4 до Зухра)', '#p=sunnah4', '4'));
    m.append(list);
    m.append(el('h2', 'hSec', 'Подготовка'));
    m.append(el('div', 'card list',
      row('Условия намаза', 'Что нужно до начала', '#cond'),
      row('Омовение (вуду)', 'По шагам', '#wudu'),
      row('Что нарушает омовение', null, '#break'),
      row('Полное омовение (гусль)', null, '#ghusl'),
      row('Таяммум', 'Очищение землёй', '#tay'),
      row('Кибла', 'Направление на Каабу', '#qibla')));
    m.append(el('h2', 'hSec', 'Справка'));
    m.append(el('div', 'card list',
      row('Сунна-намазы', 'До и после обязательных', '#sunnah'),
      row('Витр', 'Время, ракааты, кунут', '#witr'),
      row('Все различия', 'Три способа рядом', '#diffs'),
      row('Суры для намаза', '8 коротких сур', '#suras'),
      row('Об источниках', null, '#about')));
    m.append(html('p', 'note', 'Суры читает Абу Бакр аш-Шатри. Quran data provided by <a href="https://quran.foundation/" target="_blank" rel="noopener">Quran Foundation</a>.'));
    return m;
  }

  function prayScreen(pid, i) {
    const P = S.PRAYERS[pid];
    if (!P) return home();
    const steps = build(pid);
    i = Math.max(0, Math.min(i, steps.length - 1));
    const s = steps[i], m = el('main', 'sl pray');
    const hd = head(P.name);
    const menu = btn('round', '☰', () => stepList(pid, steps, i)); menu.setAttribute('aria-label', 'Все шаги');
    hd.append(el('span', 'rk', `Ракаат ${s.rk} из ${s.of}`), menu);
    m.append(hd);
    const bar = el('div', 'sBar', el('i')); bar.firstChild.style.width = `${Math.round(((i + 1) / steps.length) * 100)}%`;
    put(m, bar, banner());
    const card = el('section', 'step');
    card.append(el('div', 'pic', photo(s.pose, s.po || {}, fem())));
    card.append(el('div', 'stepNo', `Шаг ${i + 1} из ${steps.length}`), el('h2', '', s.title), el('p', 'x', s.x));
    if (s.mg) card.append(mugni(s.mg));
    m.append(card);
    if (s.sura) m.append(suraPick(s.sura));
    for (const id of s.say || []) m.append(textCard(id));
    if (s.sura) { const sid = surasSel()[s.sura] || 'ikhlas'; m.append(textCard(sid, S.SURAS[sid])); }
    if (s.note) m.append(el('p', 'note box', s.note));
    if (fem()) for (const w of s.w || []) {
      if (!S.W[w][z()]) continue;
      const d = womanDiff(w);
      m.append(wayBox(d, () => compare(d)));
    }
    for (const d of s.d || []) {
      const box = wayBox(S.D[d], () => compare(S.D[d]));
      if (s.dLabel && s.dLabel[d]) box.prepend(el('div', 'muted', s.dLabel[d]));
      m.append(box);
    }
    if (s.done) m.append(link('row wide', 'Утренние и вечерние азкары ›', 'azkar.html'));
    const nav = el('nav', 'stepNav');
    const prev = btn('ghost', '‹ Назад', () => go(`p=${pid}&i=${i - 1}`)); prev.disabled = i === 0;
    const next = i < steps.length - 1 ? btn('go', 'Далее ›', () => go(`p=${pid}&i=${i + 1}`)) : btn('go', 'Готово', () => go(''));
    nav.append(prev, next);
    m.append(nav);
    swipe(m, () => i < steps.length - 1 && go(`p=${pid}&i=${i + 1}`), () => i > 0 && go(`p=${pid}&i=${i - 1}`));
    return m;
  }
  function stepList(pid, steps, cur) {
    const sh = sheet('Все шаги');
    let lastRk = 0;
    steps.forEach((s, j) => {
      if (s.rk !== lastRk) { lastRk = s.rk; sh.body.append(el('div', 'lHead', `Ракаат ${s.rk}`)); }
      sh.body.append(btn('lRow' + (j === cur ? ' on' : ''), `${j + 1}. ${s.title}`, () => { sh.close(); go(`p=${pid}&i=${j}`); }));
    });
    setTimeout(() => sh.body.querySelector('.on')?.scrollIntoView({ block: 'center' }), 50);
  }
  const surasSel = () => Object.assign({ 1: 'kawthar', 2: 'ikhlas', 3: 'falaq', 4: 'nas' }, LS('salat:suras', {}));
  function suraPick(r) {
    const sel = surasSel(), box = el('div', 'chips');
    for (const id of S.SURA_ORDER) box.append(btn('chip' + (sel[r] === id ? ' on' : ''), S.SURAS[id].name, () => { sel[r] = id; save('salat:suras', sel); render(); }));
    return box;
  }
  function swipe(node, left, right) {
    let x0 = null, y0 = null;
    node.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    node.addEventListener('touchend', (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) (dx < 0 ? left : right)();
      x0 = null;
    }, { passive: true });
  }

  // ---------- Справочные экраны ----------
  function page(title, ...kids) { return put(el('main', 'sl'), head(title), banner(), ...kids); }
  const diffList = (map, keys) => keys.map((k) => wayBox(map[k], () => compare(map[k])));
  function wudu() {
    const kids = [el('p', 'lead', 'Малое омовение перед намазом. Различия мазхабов отмечены на шагах.')];
    S.WUDU.forEach((w, n) => {
      kids.push(el('section', 'wStep', el('div', 'num', String(n + 1)), el('div', 'wTxt', el('b', '', w.t), el('p', '', w.x))));
      for (const id of w.say || []) kids.push(textCard(id));
      if (w.d) kids.push(wayBox(S.WD[w.d], () => compare(S.WD[w.d])));
    });
    kids.push(link('row wide', 'Что нарушает омовение ›', '#break'));
    return page('Омовение (вуду)', ...kids);
  }
  const breaks = () => page('Что нарушает омовение', el('div', 'card pad', el('b', '', 'У всех'), el('p', '', S.BREAK_COMMON)), el('h2', 'hSec', 'Различия'), ...diffList(S.WD, ['O3', 'O4', 'O5', 'O6', 'O7', 'O8']));
  function ghusl() {
    const ol = el('ol', 'steps'); for (const t of S.GHUSL.steps) ol.append(el('li', '', t));
    return page('Полное омовение (гусль)', el('div', 'card pad', el('b', '', 'Когда обязателен'), el('p', '', S.GHUSL.when)),
      wayBox(S.GHUSL.D.G0, () => compare(S.GHUSL.D.G0)),
      el('h2', 'hSec', 'Полный способ из Сунны'), el('div', 'card pad', ol),
      el('h2', 'hSec', 'Без чего гусль недействителен'), ...diffList(S.GHUSL.D, ['G1', 'G2', 'G3']));
  }
  function tay() {
    const ol = el('ol', 'steps'); for (const t of S.TAY.steps) ol.append(el('li', '', t));
    return page('Таяммум', el('div', 'card pad', el('b', '', 'Когда можно'), el('p', '', S.TAY.when)),
      el('h2', 'hSec', 'Шаги (общая основа)'), el('div', 'card pad', ol, S.TAY.note[z()] ? el('p', 'note', S.TAY.note[z()]) : null),
      el('h2', 'hSec', 'Различия'), ...diffList(S.TAY.D, ['T1', 'T2', 'T3', 'T4', 'T5']));
  }
  function cond() {
    const ol = el('ol', 'steps'); for (const t of S.COND) ol.append(el('li', '', t));
    return page('Условия намаза', el('div', 'card pad', ol), link('row wide', 'Кибла: направление ›', '#qibla'), link('row wide', 'Время намаза ›', 'namaz.html'));
  }
  // Таблица по трём способам: карточка на строку, свой способ первым.
  function table(rows) {
    return rows.map((r) => {
      const c = el('div', 'card pad tRow', el('b', 'tHead', r[0]));
      for (const k of [z(), ...ORDER.filter((x) => x !== z())]) c.append(el('div', 'tCell' + (k === z() ? ' mine' : ''), el('span', 'tag', S.MZ[k].name), ...val(r[1 + ORDER.indexOf(k)])));
      return c;
    });
  }
  const sunnah = () => page('Сунна-намазы', el('p', 'lead', 'Совершаются так же, как обязательный намаз из двух ракаатов, шаги те же.'), link('row wide', 'Сунна-намаз по шагам ›', '#p=sunnah2'),
    ...table(S.SUNNAH.rows), el('div', 'card pad', el('b', '', S.MZ[z()].name), el('p', '', S.SUNNAH.note[z()])));
  const witr = () => page('Витр', link('row wide', 'Витр по шагам ›', '#p=witr'), ...table(S.WITR.rows));
  function diffs() {
    const kids = [el('p', 'lead', 'Здесь у учёных несколько способов, у каждого есть основа в Сунне. Молитесь так, как учил ваш имам.')];
    const cardOf = (d, get) => { const c = el('div', 'card pad tRow', el('b', 'tHead', d.t)); for (const x of ORDER) c.append(el('div', 'tCell' + (x === z() ? ' mine' : ''), el('span', 'tag', S.MZ[x].name), ...val(get(x)))); return c; };
    for (const k of Object.keys(S.D)) kids.push(cardOf(S.D[k], (x) => S.D[k][x]));
    kids.push(el('h2', 'hSec', 'Отличия женщины'));
    for (const k of ['R1', 'R2', 'R12']) { const d = S.D[k]; kids.push(cardOf({ t: `${d.t} (женщина)` }, (x) => (d.f && d.f[x]) || 'Как у мужчин.')); }
    for (const w of Object.keys(S.W)) { const d = womanDiff(w); kids.push(cardOf(d, (x) => d[x])); }
    kids.push(el('h2', 'hSec', 'Омовение'), ...['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8'].map((k) => cardOf(S.WD[k], (x) => S.WD[k][x])));
    return page('Все различия', ...kids);
  }
  const suras = () => page('Суры для намаза', el('p', 'lead', 'Арабский текст из мусхафа раздела «Коран». Читает Абу Бакр аш-Шатри.'), textCard('basmala'), textCard('fatiha', { ...S.T.fatiha, name: 'Сура аль-Фатиха' }), ...S.SURA_ORDER.map((id) => textCard(id, S.SURAS[id])));
  const about = () => page('Об источниках',
    el('div', 'card pad', el('b', '', 'Ханафитский'), el('p', '', '«Нур аль-Идах» аш-Шурунбуляли.')),
    el('div', 'card pad', el('b', '', 'Шафиитский'), el('p', '', '«Аль-фикх аль-манхаджи» (аль-Хинн, аль-Буга, аш-Шарбаджи) и пособие ДУМ Дагестана «Намаз - опора религии» (2006).')),
    el('div', 'card pad', el('b', '', 'Ханбалитский'), el('p', '', S.BOOK.about), el('p', '', S.BOOK.mug)),
    el('p', 'note', 'Пояснения написаны своими словами, из книг взят порядок действий. Смысл арабских текстов передан своими словами. Суры читает Абу Бакр аш-Шатри, Quran data provided by Quran Foundation.'));

  // ---------- Кибла ----------
  const KAABA = [21.4225, 39.8262];
  function bearing(lat, lng) {
    const r = Math.PI / 180, f1 = lat * r, f2 = KAABA[0] * r, dl = (KAABA[1] - lng) * r;
    const t = Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl));
    return (t / r + 360) % 360;
  }
  const WINDS = ['север', 'север-северо-восток', 'северо-восток', 'восток-северо-восток', 'восток', 'восток-юго-восток', 'юго-восток', 'юг-юго-восток', 'юг', 'юг-юго-запад', 'юго-запад', 'запад-юго-запад', 'запад', 'запад-северо-запад', 'северо-запад', 'север-северо-запад'];
  let compassOff = null;
  function qibla() {
    const pr = LS('kalima-prayer', null), own = LS('salat:loc', null);
    const loc = pr && pr.lat != null ? { lat: pr.lat, lng: pr.lng, city: pr.city } : own;
    const m = page('Кибла');
    if (!loc) {
      m.append(el('p', 'lead', 'Чтобы показать направление, нужно знать, где вы.'),
        btn('go wide', 'Определить по месту', () => {
          if (!navigator.geolocation) { toast('Телефон не даёт место. Выберите город на странице времени намаза.'); return; }
          navigator.geolocation.getCurrentPosition((p) => { save('salat:loc', { lat: +p.coords.latitude.toFixed(4), lng: +p.coords.longitude.toFixed(4), city: 'По месту' }); render(); },
            () => toast('Не удалось определить место. Выберите город на странице времени намаза.'), { timeout: 15000 });
        }), link('row wide', 'Выбрать город на странице времени намаза ›', 'namaz.html'));
      return m;
    }
    const b = Math.round(bearing(loc.lat, loc.lng));
    const wind = WINDS[Math.round(b / 22.5) % 16];
    const dial = html('div', 'dial', `<svg viewBox="0 0 200 200" aria-hidden="true"><g class="rose"><circle cx="100" cy="100" r="90" class="ring"/>
      <text x="100" y="26" class="n">С</text><text x="180" y="106" class="c">В</text><text x="100" y="186" class="c">Ю</text><text x="20" y="106" class="c">З</text>
      <g transform="rotate(${b} 100 100)"><line x1="100" y1="100" x2="100" y2="36" class="qa"/><path d="M100 22 l-10 16 h20 z" class="qh"/><rect x="92" y="6" width="16" height="13" rx="2" class="kb"/></g></g>
      <circle cx="100" cy="100" r="5" class="dot"/></svg>`);
    const info = el('p', 'lead center', `${loc.city ? loc.city + ': ' : ''}кибла на ${b}° от севера (${wind}).`);
    const st = el('p', 'muted center', `Без компаса: найдите север и повернитесь по часовой стрелке на ${b}°.`);
    m.append(dial, info, st);
    const start = btn('go wide', 'Включить компас', async () => {
      try {
        if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function'
          && (await DeviceOrientationEvent.requestPermission()) !== 'granted') { st.textContent = `Компас не разрешён. Повернитесь по градусам: ${b}° от севера.`; return; }
      } catch { /* нет разрешения */ }
      let got = false;
      const rose = dial.querySelector('.rose');
      const on = (e) => {
        const hd = e.webkitCompassHeading != null ? e.webkitCompassHeading : e.absolute && e.alpha != null ? 360 - e.alpha : null;
        if (hd == null) return;
        got = true;
        rose.setAttribute('transform', `rotate(${-hd} 100 100)`);
        const ok = Math.abs(((b - hd + 540) % 360) - 180) < 5;
        dial.classList.toggle('ok', ok);
        st.textContent = ok ? 'Вы стоите лицом к кибле.' : 'Держите телефон ровно и поворачивайтесь, пока Кааба не окажется сверху.';
      };
      addEventListener('deviceorientationabsolute', on); addEventListener('deviceorientation', on);
      compassOff = () => { removeEventListener('deviceorientationabsolute', on); removeEventListener('deviceorientation', on); };
      start.hidden = true;
      setTimeout(() => { if (!got) st.textContent = `Компас на этом устройстве недоступен. Найдите север и повернитесь по часовой стрелке на ${b}°.`; }, 3000);
    });
    m.append(start);
    if (!pr) m.append(link('row wide', 'Выбрать город на странице времени намаза ›', 'namaz.html'));
    return m;
  }

  // ---------- Нижние листы ----------
  function sheet(title) {
    const wrap = el('div', 'sheetWrap'), box = el('div', 'sheet'), body = el('div', 'sheetBody');
    const close = () => { wrap.remove(); document.body.classList.remove('noScroll'); };
    const x = btn('x', '✕', close); x.setAttribute('aria-label', 'Закрыть');
    box.append(el('div', 'sheetHead', el('b', '', title), x), body);
    wrap.append(box);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    document.body.append(wrap); document.body.classList.add('noScroll');
    return { body, close };
  }
  function settings() {
    const sh = sheet('Настройки');
    const draw = () => {
      sh.body.replaceChildren(el('div', 'lHead', 'Способ'));
      const opts = [
        ['h', 'Ханафитский', 'По «Нур аль-Идах»'],
        ['s', 'Шафиитский', 'По «Аль-фикх аль-манхаджи» и пособию ДУМД'],
        ['m', 'Ханбалитский', S.BOOK.caption],
        ['x', 'Не знаю', 'Покажем ханбалитский способ. Выбрать другой можно в любой момент.'],
      ];
      for (const [k, name, sub] of opts) {
        const b = el('button', 'opt' + ((cfg.mz || 'x') === k ? ' on' : ''), el('b', '', name), el('span', '', sub));
        b.type = 'button'; b.addEventListener('click', () => { setCfg({ mz: k }); draw(); render(); });
        sh.body.append(b);
        if (k === 'm') sh.body.append(btn('linkBtn', 'Подробнее о книге', aboutBook));
      }
      sh.body.append(el('div', 'lHead', 'Для кого'));
      const seg = el('div', 'seg');
      for (const [g, name] of [['m', 'Мужчина'], ['f', 'Женщина']]) seg.append(btn(cfg.g === g ? 'on' : '', name, () => { setCfg({ g }); draw(); render(); }));
      sh.body.append(seg);
      if (cfg.g === 'f' && z() === 'm') sh.body.append(el('p', 'note', S.WOMAN_M));
      sh.body.append(btn('go wide', 'Готово', () => { if (!cfg.mz) setCfg({ mz: 'x' }); sh.close(); render(); }));
    };
    draw();
  }
  function aboutBook() {
    const sh = sheet('Книга «Ар-Рауд аль-мурби‘»');
    sh.body.append(el('p', '', S.BOOK.about), el('p', 'muted', S.BOOK.mug));
  }

  // ---------- Отрисовка ----------
  function render() {
    stop(); if (compassOff) { compassOff(); compassOff = null; }
    const r = route();
    const V = { home, wudu, break: breaks, ghusl, tay, cond, qibla, sunnah, witr, diffs, suras, about };
    $('app').replaceChildren(r.v === 'pray' ? prayScreen(r.pid, r.i) : (V[r.v] || home)());
  }
  addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
  addEventListener('keydown', (e) => {
    const r = route(); if (r.v !== 'pray' || document.querySelector('.sheetWrap')) return;
    if (e.key === 'ArrowRight') go(`p=${r.pid}&i=${r.i + 1}`);
    if (e.key === 'ArrowLeft' && r.i > 0) go(`p=${r.pid}&i=${r.i - 1}`);
  });
  render();
  if (!cfg.mz && route().v === 'home') setTimeout(settings, 300);
})();
