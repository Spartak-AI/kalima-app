// Калима, раздел «Коран»: правила таджвида, страницы мусхафа, разбиение аята на цветные куски.
// Работает и в браузере (window.KalimaQuran), и в Node (тесты, сборка данных).
(function (root) {
  // Порядок важен: в файлах данных правило записано номером в этом списке.
  const RULE_IDS = ['hamzat_wasl', 'lam_shamsiyyah', 'silent', 'madd_2', 'madd_246', 'madd_munfasil', 'madd_muttasil', 'madd_6',
    'ghunnah', 'ikhfa', 'ikhfa_shafawi', 'iqlab', 'idghaam_ghunnah', 'idghaam_no_ghunnah', 'idghaam_shafawi',
    'idghaam_mutajanisayn', 'idghaam_mutaqaribayn', 'qalqalah', 'saktah'];

  const RULES = {
    hamzat_wasl: { color: '#9a9a9a', ar: 'هَمْزَةُ الوَصْل', ru: 'Хамзат-уль-васль', how: 'Соединительная хамза. Посреди чтения не произносится: слово читается слитно с предыдущим. Произносится только если с этого слова начинают чтение.' },
    lam_shamsiyyah: { color: '#9a9a9a', ar: 'اللَّامُ الشَّمْسِيَّة', ru: 'Лям шамсия (солнечная)', how: 'Лям артикля «аль» не читается: он сливается со следующей буквой, которая произносится удвоенной (с шаддой).' },
    silent: { color: '#9a9a9a', ar: 'حَرْفٌ لَا يُنْطَق', ru: 'Не читается', how: 'Буква написана, но не произносится (например, алиф после «ўа» множественного числа).' },
    madd_2: { color: '#b8860b', len: '2', ar: 'مَدٌّ طَبِيعِيّ', ru: 'Мадд табиъи (естественный)', how: 'Тянуть 2 хараката (как два удара пальцем). Малый знак показывает, что гласная долгая, хотя буквы удлинения не написано.' },
    madd_tabii: { color: '#b8860b', len: '2', ar: 'مَدٌّ طَبِيعِيّ', ru: 'Мадд табиъи (естественный)', how: 'Буква удлинения: ا после фатхи, و после даммы, ي после касры (или малый алиф ٰ), и после неё нет хамзы и сукуна. Тянуть 2 хараката. На странице не раскрашивается (так в печатных мусхафах с таджвидом) — здесь буква мадда показана цветом.' },
    madd_246: { color: '#e07b00', len: '2, 4 или 6', ar: 'مَدٌّ عَارِضٌ لِلسُّكُون', ru: 'Мадд при остановке (‘арид)', how: 'Если на этом слове остановиться, тянуть 2, 4 или 6 харакатов — как выбрали, так и держать одинаково по всему чтению. Если читать дальше без остановки — 2 хараката.' },
    madd_munfasil: { color: '#e05a00', len: '4–5', ar: 'مَدٌّ مُنْفَصِل', ru: 'Мадд мунфасиль (раздельный)', how: 'Буква удлинения в конце слова, а хамза — в начале следующего. Тянуть 4–5 харакатов (по Хафсу от Шатыби; одинаково по всему чтению).' },
    madd_muttasil: { color: '#c62828', len: '4–5', ar: 'مَدٌّ مُتَّصِل', ru: 'Мадд муттасиль (слитный, обязательный)', how: 'Буква удлинения и после неё хамза в одном слове. Тянуть обязательно 4–5 харакатов (при остановке на хамзе — можно 6).' },
    madd_6: { color: '#8b0000', len: '6', ar: 'مَدٌّ لَازِم', ru: 'Мадд лязим (необходимый)', how: 'После буквы удлинения — постоянный сукун или шадда (или буква в начале суры вроде «الٓمٓ»). Тянуть всегда 6 харакатов.' },
    ghunnah: { color: '#2e7d32', len: '2', ar: 'غُنَّة', ru: 'Гунна', how: 'Нун или мим с шаддой: звук уходит в нос и держится 2 хараката.' },
    ikhfa: { color: '#43a047', len: '2', ar: 'إِخْفَاء', ru: 'Ихфа (скрытие)', how: 'Нун с сукуном или танвин перед одной из 15 букв: нун не произносится чётко, а «прячется» — звучит в нос (гунна) 2 хараката, язык готовится к следующей букве.' },
    ikhfa_shafawi: { color: '#7cb342', len: '2', ar: 'إِخْفَاءٌ شَفَوِيّ', ru: 'Ихфа шафави (губное скрытие)', how: 'Мим с сукуном перед «ب»: губы смыкаются мягко, звук в нос 2 хараката.' },
    iqlab: { color: '#00897b', len: '2', ar: 'إِقْلَاب', ru: 'Икляб (замена)', how: 'Нун с сукуном или танвин перед «ب» читается как «м» (малый мим над буквой), с гунной 2 хараката.' },
    idghaam_ghunnah: { color: '#1b5e20', len: '2', ar: 'إِدْغَامٌ بِغُنَّة', ru: 'Идгам с гунной', how: 'Нун с сукуном или танвин перед буквами «ي ن م و»: нун вливается в следующую букву, звук в нос 2 хараката.' },
    idghaam_no_ghunnah: { color: '#757575', ar: 'إِدْغَامٌ بِلَا غُنَّة', ru: 'Идгам без гунны', how: 'Нун с сукуном или танвин перед «ل» или «ر»: нун полностью вливается в следующую букву, без звука в нос.' },
    idghaam_shafawi: { color: '#558b2f', len: '2', ar: 'إِدْغَامٌ شَفَوِيّ', ru: 'Идгам шафави (губной)', how: 'Мим с сукуном перед мимом: читается один удвоенный мим с гунной 2 хараката.' },
    idghaam_mutajanisayn: { color: '#8d8d8d', ar: 'إِدْغَامُ المُتَجَانِسَيْن', ru: 'Идгам двух родственных букв', how: 'Две буквы с одним местом произношения (например, «ت» и «ط»): первая с сукуном вливается во вторую.' },
    idghaam_mutaqaribayn: { color: '#8d8d8d', ar: 'إِدْغَامُ المُتَقَارِبَيْن', ru: 'Идгам двух близких букв', how: 'Две буквы с близким местом произношения (например, «ق» и «ك»): первая с сукуном вливается во вторую.' },
    qalqalah: { color: '#1565c0', ar: 'قَلْقَلَة', ru: 'Калькаля', how: 'Буквы «ق ط ب ج د» с сукуном (или при остановке на них) произносятся с лёгким «отскоком», коротким эхом.' },
    saktah: { color: '#6a1b9a', ar: 'سَكْتَة', ru: 'Сакта', how: 'По риваяту Хафс здесь короткая пауза без вдоха (около 2 харакатов), затем чтение продолжается.' },
  };
  // Если в одном месте несколько правил, цвет берём у самого «сильного».
  const PRIORITY = ['madd_6', 'madd_muttasil', 'madd_munfasil', 'madd_246', 'madd_2', 'madd_tabii', 'saktah', 'iqlab', 'idghaam_ghunnah', 'idghaam_shafawi',
    'ikhfa', 'ikhfa_shafawi', 'ghunnah', 'qalqalah', 'idghaam_no_ghunnah', 'idghaam_mutajanisayn', 'idghaam_mutaqaribayn',
    'lam_shamsiyyah', 'hamzat_wasl', 'silent'];
  const primary = (rules) => PRIORITY.find((r) => rules.includes(r)) || rules[0];

  const isMark = (ch) => /\p{M}/u.test(ch);

  // Естественный мадд в слове: в тексте не раскрашивается (как в печатных мусхафах), но в карточке слова показывается.
  // chars — [{c, rules}] слова. Буква удлинения без своей огласовки после нужной гласной:
  // ا после фатхи, و после даммы, ي/ى после касры, а также малый алиф ٰ. Если на букве уже есть правило мадда — пропускаем.
  const LONG = { 'ا': 'َ', 'و': 'ُ', 'ي': 'ِ', 'ى': 'ِ' };
  const OWN = /[ً-ْٓ۟۠]/u;           // своя огласовка, сукун, мадда или знак «не читается»
  // Возвращает номера букв мадда (пустой список — мадда нет).
  function naturalMadd(chars) {
    const found = [];
    const marksAfter = (i) => { let m = ''; for (let j = i + 1; j < chars.length && isMark(chars[j].c); j++) m += chars[j].c; return m; };
    for (let i = 0; i < chars.length; i++) {
      const { c, rules } = chars[i];
      if (rules.some((r) => r.startsWith('madd'))) continue;
      if (c === 'ٰ') { if (!marksAfter(i).includes('ٓ')) found.push(i); continue; }
      const need = LONG[c];
      if (!need || isMark(c)) continue;
      if (OWN.test(marksAfter(i))) continue;
      let p = i - 1, before = '';
      while (p >= 0 && isMark(chars[p].c)) before = chars[p--].c + before;
      if (p >= 0 && before.includes(need)) found.push(i);
    }
    return found;
  }

  // text — аят; anns — [[номер правила, начало, конец]] в кодовых точках. Возвращает [{t, rules}].
  function segments(text, anns) {
    const c = [...text];
    const at = c.map(() => []);
    for (const [r, s0, e0] of anns) {
      const id = RULE_IDS[r];
      if (!id) continue;
      let s = Math.max(0, s0), e = Math.min(c.length, e0);
      while (s > 0 && isMark(c[s])) s--;           // знак над буквой — вместе с буквой
      while (e < c.length && isMark(c[e])) e++;    // огласовки после буквы — тоже
      for (let i = s; i < e; i++) if (!at[i].includes(id)) at[i].push(id);
    }
    const out = [];
    for (let i = 0; i < c.length; i++) {
      const key = at[i].join(',');
      const last = out[out.length - 1];
      if (last && last.key === key) last.t += c[i];
      else out.push({ t: c[i], key, rules: at[i] });
    }
    return out.map(({ t, rules }) => ({ t, rules }));
  }

  // Safari рисует каждый цветной кусок отдельно и рвёт связь букв на стыке. Невидимый соединитель (U+200D)
  // с обеих сторон стыка заставляет нарисовать соединённые формы. Только если буква слева соединяется влево.
  // Под шрифт Комплекса, по буквам (цвет каждой буквы сохраняется):
  // 1) «لْءَا» → «لْـَٔا» (ٱلْءَاخِرِ → ٱلْـَٔاخِرِ, как у quran.com и в Quran Majeed): хамза посередине на соединении;
  // 2) лам и следующий за ним алиф — одна лигатура «لا»: Safari не соберёт её из двух цветов,
  //    поэтому оба получают один цвет (цвет того, у кого есть правило).
  const ALIF = /[آأإاٱ]/u;
  const SMALL = /[ۥۦ]/u;
  const DUAL = /[ئبت-خس-غـ-هىيکگی]/u;
  function forFont(segs) {
    const ch = [];
    for (const { t, rules } of segs) for (const c of t) ch.push({ c, rules });
    // 1) Хамза ء между соединяющейся буквой и следующей буквой того же слова - на зубчике «ـٔ», как в мусхафе:
    //    لِءَادَمَ → لِـَٔادَمَ, لَءَايَٰتٍ → لَـَٔايَٰتٍ, ٱلْءَاخِرِ → ٱلْـَٔاخِرِ. После ا و د ر и в конце слова - как есть.
    for (let i = 1; i < ch.length; i++) {
      if (ch[i].c !== 'ء') continue;
      let p = i - 1; while (p >= 0 && isMark(ch[p].c)) p--;
      let n = i + 1; while (n < ch.length && isMark(ch[n].c)) n++;
      if (p < 0 || !DUAL.test(ch[p].c) || n >= ch.length || !/\p{L}/u.test(ch[n].c) || SMALL.test(ch[n].c)) continue;
      const h = ch[i].rules;
      ch.splice(i, n - i, { c: 'ـ', rules: h }, ...ch.slice(i + 1, n), { c: 'ٔ', rules: h });
      i = n;
    }
    // 2) Малые ۦ и ۥ для Unicode - буквы, а не огласовки, поэтому цвет отрезал их от своей буквы, и телефон
    //    рисовал их отдельно с «хвостом». Буква с огласовками и малым знаком получают один цвет (цвет правила).
    for (let i = 1; i < ch.length; i++) {
      if (!SMALL.test(ch[i].c)) continue;
      let b = i - 1; while (b > 0 && isMark(ch[b].c)) b--;
      const rules = ch[i].rules.length ? ch[i].rules : ch[b].rules;
      let e = i + 1; while (e < ch.length && isMark(ch[e].c)) e++;
      for (let n = b; n < e; n++) ch[n] = { c: ch[n].c, rules };
    }
    // 3) Икляб: «танвин + малый мим» (صُمٌّۢ, شِقَاقٍۭ) - в мусхафе одна огласовка и мим; два знака на iPhone налезали.
    const SINGLE = { '\u064B': '\u064E', '\u064C': '\u064F', '\u064D': '\u0650' };
    for (let i = 0; i < ch.length; i++) {
      if (!SINGLE[ch[i].c]) continue;
      let n = i + 1; while (n < ch.length && ch[n].c === '\u0651') n++;
      if (n >= ch.length || !/[\u06E2\u06ED]/u.test(ch[n].c)) continue;
      // iPhone ставит шадду первой, и тогда мим садился прямо на огласовку. Порядок «шадда, мим, огласовка»
      // iPhone не переставляет, и мим встаёт над шаддой, как на компьютере.
      const h = { c: SINGLE[ch[i].c], rules: ch[i].rules };
      if (n === i + 1) ch[i] = h;                           // без шадды порядок не трогаем
      else ch.splice(i, n - i + 1, ...ch.slice(i + 1, n), ch[n], h);
    }
    // 4) Малое «ۦ» внутри слова (ٱلنَّبِيِّۦنَ, إِبْرَٰهِۦمَ) - на соединительной черте: «ـۧ», как у quran.com.
    //    Как букву его iPhone рисовал отдельно, с разрывом.
    for (let i = 1; i < ch.length; i++) {
      if (ch[i].c !== 'ۦ') continue;
      let b = i - 1; while (b > 0 && isMark(ch[b].c)) b--;
      let n = i + 1; while (n < ch.length && isMark(ch[n].c)) n++;
      if (!DUAL.test(ch[b].c) || n >= ch.length || !/[\u0621-\u064A\u0671-\u06D3]/u.test(ch[n].c)) continue;
      ch.splice(i, 1, { c: 'ـ', rules: ch[i].rules }, { c: '\u06E7', rules: ch[i].rules });
    }
    for (let i = 0; i < ch.length; i++) {
      if (ch[i].c !== 'ل') continue;
      let j = i + 1;
      while (j < ch.length && isMark(ch[j].c)) j++;
      if (j >= ch.length || !ALIF.test(ch[j].c)) continue;
      let k = j + 1;
      while (k < ch.length && isMark(ch[k].c)) k++;
      const same = (a, b) => a.join(',') === b.join(',');
      if (same(ch[i].rules, ch[j].rules)) continue;
      const rules = ch[j].rules.length ? ch[j].rules : ch[i].rules;
      for (let n = i; n < k; n++) ch[n] = { c: ch[n].c, rules };
    }
    const out = [];
    for (const { c, rules } of ch) {
      const last = out[out.length - 1];
      if (last && last.rules.join(',') === rules.join(',')) last.t += c;
      else out.push({ t: c, rules });
    }
    return out;
  }

  const ZWJ = '‍';
  function joinFix(segs) {
    const out = segs.map((s) => ({ ...s }));
    for (let i = 0; i + 1 < out.length; i++) {
      const base = [...out[i].t].reverse().find((c) => /\p{L}/u.test(c) && c !== 'ۥ' && c !== 'ۦ');
      const ends = /[\p{L}\p{M}]$/u.test(out[i].t);
      // Справа должна быть буква, которая соединяется: перед «ء» соединитель ломал «ى» в зубчик (شَىْءٌ на iPhone).
      if (ends && base && DUAL.test(base) && /^[\u0622-\u064A\u0671-\u06D3]/u.test(out[i + 1].t)) {
        out[i].t += ZWJ; out[i + 1].t = ZWJ + out[i + 1].t;
      }
    }
    return out;
  }

  const before = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);
  // Страница, на которой стоит аят (meta.pages[n] = [сура, аят] начала страницы n).
  function pageOf(meta, sura, aya) {
    let lo = 1, hi = meta.pages.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (before(meta.pages[mid], [sura, aya])) lo = mid; else hi = mid - 1;
    }
    return lo;
  }
  function juzOf(meta, page) {
    let j = 1;
    while (j + 1 < meta.juz.length && meta.juz[j + 1] <= page) j++;
    return j;
  }
  const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

  const SURA_RU = [null, 'Аль-Фатиха', 'Аль-Бакара', 'Аль Имран', 'Ан-Ниса', 'Аль-Маида', 'Аль-Анам', 'Аль-Араф', 'Аль-Анфаль', 'Ат-Тауба', 'Юнус',
    'Худ', 'Юсуф', 'Ар-Рад', 'Ибрахим', 'Аль-Хиджр', 'Ан-Нахль', 'Аль-Исра', 'Аль-Кахф', 'Марьям', 'Та Ха',
    'Аль-Анбия', 'Аль-Хадж', 'Аль-Муминун', 'Ан-Нур', 'Аль-Фуркан', 'Аш-Шуара', 'Ан-Намль', 'Аль-Касас', 'Аль-Анкабут', 'Ар-Рум',
    'Лукман', 'Ас-Саджда', 'Аль-Ахзаб', 'Саба', 'Фатыр', 'Йа Син', 'Ас-Саффат', 'Сад', 'Аз-Зумар', 'Гафир',
    'Фуссылат', 'Аш-Шура', 'Аз-Зухруф', 'Ад-Духан', 'Аль-Джасия', 'Аль-Ахкаф', 'Мухаммад', 'Аль-Фатх', 'Аль-Худжурат', 'Каф',
    'Аз-Зарийат', 'Ат-Тур', 'Ан-Наджм', 'Аль-Камар', 'Ар-Рахман', 'Аль-Вакиа', 'Аль-Хадид', 'Аль-Муджадала', 'Аль-Хашр', 'Аль-Мумтахана',
    'Ас-Сафф', 'Аль-Джумуа', 'Аль-Мунафикун', 'Ат-Тагабун', 'Ат-Талак', 'Ат-Тахрим', 'Аль-Мульк', 'Аль-Калам', 'Аль-Хакка', 'Аль-Мааридж',
    'Нух', 'Аль-Джинн', 'Аль-Муззаммиль', 'Аль-Муддассир', 'Аль-Кияма', 'Аль-Инсан', 'Аль-Мурсалят', 'Ан-Наба', 'Ан-Назиат', 'Абаса',
    'Ат-Таквир', 'Аль-Инфитар', 'Аль-Мутаффифин', 'Аль-Иншикак', 'Аль-Бурудж', 'Ат-Тарик', 'Аль-Аля', 'Аль-Гашия', 'Аль-Фаджр', 'Аль-Балад',
    'Аш-Шамс', 'Аль-Лайл', 'Ад-Духа', 'Аш-Шарх', 'Ат-Тин', 'Аль-Алак', 'Аль-Кадр', 'Аль-Баййина', 'Аз-Зальзаля', 'Аль-Адият',
    'Аль-Кариа', 'Ат-Такасур', 'Аль-Аср', 'Аль-Хумаза', 'Аль-Филь', 'Курайш', 'Аль-Маун', 'Аль-Каусар', 'Аль-Кафирун', 'Ан-Наср',
    'Аль-Масад', 'Аль-Ихлас', 'Аль-Фаляк', 'Ан-Нас'];
  // Сура, с которой «идёт» страница: та, в которой стоит её первый аят.
  const suraOfPage = (meta, page) => meta.pages[page][0];
  const clampSize = (px) => Math.max(18, Math.min(64, Math.round(px)));

  // Шрифт Комплекса короля Фахда рисует кружок над нечитаемой буквой под кодом U+06E0, а в тексте Tanzil он U+06DF.
  // Подставляем только при показе — сам текст Корана не меняется.
  // Знак остановки (после невидимого разделителя U+200C) - в промежуток между словами, как в мусхафе:
  // неразрывный пробел вместо разделителя, иначе знак висел над последней буквой и наезжал на огласовки.
  const display = (t) => t.replace(/۟/g, '۠').replace(/\u200C(?=[\u06D6-\u06DB\u06E9])/g, '\u00A0');

  const api = { naturalMadd, forFont, joinFix, display, RULE_IDS, RULES, PRIORITY, primary, segments, pageOf, juzOf, arabicNum, SURA_RU, suraOfPage, clampSize };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KalimaQuran = api;
})(globalThis);
