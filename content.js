// Калима — скрипт страницы: ловит нажатие на арабское слово или выделение и показывает окошко.
(() => {
  if (window.__kalimaLoaded) return;
  window.__kalimaLoaded = true;

  // ---------- Арабские символы ----------
  // Буквы (без знаков препинания и цифр).
  const LETTER = /[ء-غف-يٮٯٱ-ۓەۮۯۺ-ۼۿݐ-ݿࢠ-ࣉﭐ-ﴽﵐ-ﷻﹰ-ﻼ]/;
  // Огласовки, коранические значки, татвиль, невидимые соединители.
  const MARK = /[ؐ-ؚـً-ٰٟۖ-ۜ۟-۪ۨ-ۭ࣊-ࣿ‌‍]/;
  const MARK_G = /[ؐ-ؚـً-ٰٟۖ-ۜ۟-۪ۤۧۨ-ۭ࣊-ࣿﹰ-ﹿ]/g;
  const isMarkOnlyText = (t) => /^[\s\0]*$/.test(t.replace(MARK_G, '')) && /[^\s\0]/.test(t);
  const isWordChar = (c) => !!c && (c === '\0' || LETTER.test(c) || MARK.test(c));
  const HAS_ARABIC = /[ء-يٱ-ۓݐ-ݿࢠ-ࣉﭐ-ﴽﵐ-ﷻﹰ-ﻼ]/;
  // Знаки остановки чтения в Коране и татвиль — убираем перед запросом.
  const STRIP = /[ۖ-ۜ۞۩ـ\0]/g;
  // Границы предложения: точки, вопросы, переносы строк, знаки и номера аятов.
  const SENTENCE_END = /[.!?؟۔\n۝۞﴾﴿٠-٩۰-۹]/;

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'RT', 'RP', 'svg']);

  // Расширение и сайт Калимы дают одинаковый «транспорт»; на самом сайте Калимы окошко ведёт сайт, не расширение.
  const T = window.KalimaTransport;
  if (!T || (T.kind === 'ext' && document.querySelector('meta[name="kalima-site"]'))) return;

  let settings = { enabled: true, trigger: 'click' };
  T.settings.get(settings).then((s) => { settings = s; });
  T.settings.onChange((changes) => {
    for (const [k, v] of Object.entries(changes)) if (k in settings) settings[k] = v;
    if (!settings.enabled) closePopup();
  });

  // ---------- Сборка текста вокруг точки нажатия ----------

  function blockOf(node) {
    let el = node.nodeType === 1 ? node : node.parentElement;
    while (el && el !== document.body) {
      // Текстовый слой PDF: куски текста — абсолютные span'ы, блоком считаем сам слой.
      if (el.classList?.contains('textLayer')) return el;
      if (el.parentElement?.closest('.textLayer')) { el = el.parentElement; continue; }
      const d = getComputedStyle(el).display;
      if (!d.startsWith('inline') && d !== 'contents') return el;
      el = el.parentElement;
    }
    return document.body;
  }

  // Контейнер для контекста: поднимаемся, пока текста не станет достаточно.
  function contextRoot(node) {
    let el = blockOf(node);
    for (let i = 0; i < 6 && el.parentElement && el !== document.body; i++) {
      if ((el.textContent || '').trim().length >= 80) break;
      el = el.parentElement;
    }
    return el;
  }

  function charRect(node, i) {
    const r = document.createRange();
    r.setStart(node, i);
    r.setEnd(node, i + 1);
    return r.getBoundingClientRect();
  }

  // PDF часто хранит буквы в «формах представления» (ﻳ, ﱯ…) — приводим к обычным буквам.
  const PRES = /[ﭐ-﷿ﹰ-﻿]/;
  function normalizeAr(str) {
    if (!PRES.test(str)) return str;
    return str.normalize('NFKC').replace(/ (?=[ً-ْ])/g, '');
  }

  // ---------- Текстовый слой PDF (читалка) ----------
  // Куски текста там лежат в порядке рисования, иногда по одной букве слева направо.
  // Восстанавливаем порядок чтения: строки сверху вниз, в арабской строке — справа налево.
  const pdfLayerOf = (el) => el?.closest?.('.textLayer')
    || (el?.closest?.('.pdfViewer') ? el.querySelector('.textLayer') : null) || null;

  // Формы представления (FE80–FEFC): у «двусторонних» букв 4 формы подряд —
  // отдельная, конечная, начальная, средняя; у «правосторонних» (ا د ر و…) — 2.
  const nk = (c) => String.fromCharCode(c).normalize('NFKC');
  const formGroup = (c) => {
    if (c < 0xFE80 || c > 0xFEFC) return null;
    let start = c;
    while (start > 0xFE80 && nk(start - 1) === nk(c)) start--;
    let end = c;
    while (end < 0xFEFC && nk(end + 1) === nk(c)) end++;
    return { pos: c - start, size: end - start + 1 };
  };
  // Отдельная/конечная форма двусторонней буквы, или ة/ى — слово кончилось.
  const endsWord = (ch) => {
    const c = ch.charCodeAt(0);
    if (c === 0xFE93 || c === 0xFE94 || c === 0xFEEF || c === 0xFEF0) return true;
    const g = formGroup(c);
    return !!g && g.size === 4 && g.pos <= 1;
  };
  // Конечная или средняя форма — буква соединена с предыдущей, значит это то же слово.
  const joinsPrev = (ch) => {
    const g = formGroup(ch.charCodeAt(0));
    return !!g && (g.pos === 1 || g.pos === 3);
  };
  const bases = (t) => [...t.replace(MARK_G, '').replace(/[\s\0]/g, '')];
  const lastBase = (t) => bases(t).pop() || '';
  const firstBase = (t) => bases(t)[0] || '';

  function orderPdfNodes(nodes) {
    const items = [], spaces = [];
    for (const n of nodes) {
      if (!/[^\s\0]/.test(n.data)) { spaces.push(n.parentElement.getBoundingClientRect()); continue; } // пустые куски и «пробелы» — границы слов ищем по расстоянию
      items.push({ n, r: n.parentElement.getBoundingClientRect(), mark: isMarkOnlyText(n.data) });
    }
    items.sort((a, b) => a.r.top - b.r.top);
    const lines = [];
    for (const it of items) {
      const line = lines[lines.length - 1];
      if (line && Math.abs(it.r.top - line.top) <= Math.max(line.h, 4) * 0.5) line.items.push(it);
      else lines.push({ top: it.r.top, h: it.r.height, items: [it] });
    }
    const out = [];
    for (const line of lines) {
      const bases = line.items.filter((it) => !it.mark);
      const marks = line.items.filter((it) => it.mark);
      let ar = 0, other = 0;
      for (const it of bases) (HAS_ARABIC.test(it.n.data) ? ar++ : other++);
      const rtl = ar >= other;
      bases.sort((a, b) => (rtl ? b.r.right - a.r.right : a.r.left - b.r.left));
      // Огласовка — отдельным куском поверх буквы: ставим сразу после этой буквы.
      const after = new Map();
      for (const m of marks) {
        const cx = (m.r.left + m.r.right) / 2;
        let best = null, bd = Infinity;
        for (const bs of bases) {
          const d = cx < bs.r.left ? bs.r.left - cx : cx > bs.r.right ? cx - bs.r.right : 0;
          if (d < bd) { bd = d; best = bs; }
        }
        if (best) (after.get(best) || after.set(best, []).get(best)).push(m);
      }
      let prev = null;
      bases.forEach((it) => {
        const gapPx = prev ? (rtl ? prev.r.left - it.r.right : it.r.left - prev.r.right) : 0;
        let gap = !prev;
        if (prev && !joinsPrev(firstBase(it.n.data))) {
          const lo = rtl ? it.r.right : prev.r.right, hi = rtl ? prev.r.left : it.r.left;
          const spaceBetween = spaces.some((r) => {
            const cx = (r.left + r.right) / 2;
            return cx > lo - 1 && cx < hi + 1 && Math.abs(r.top - it.r.top) < it.r.height * 0.5;
          });
          gap = gapPx > Math.max(2, it.r.height * 0.15) || (spaceBetween && gapPx > 1)
            || endsWord(lastBase(prev.n.data));
        }
        out.push({ node: it.n, newLine: !prev, gap });
        for (const m of after.get(it) || []) out.push({ node: m.n, newLine: false, gap: false });
        prev = it;
      });
    }
    return out;
  }


  // Нужен ли пробел между соседними кусками текста. Сайты часто
  // разбивают слово на цветные куски (таджвид) — их надо склеить,
  // а отдельные слова-блоки (как на quran.com) — разделить.
  function needsGap(prev, next) {
    const a = prev.data, b = next.data;
    const lastI = a.length - 1;
    if (!isWordChar(a[lastI]) || !isWordChar(b[0])) return false;
    if (blockOf(prev) !== blockOf(next)) return true;
    const ra = charRect(prev, lastI), rb = charRect(next, 0);
    if (!ra.width || !rb.width) return true;
    if (Math.abs(ra.top - rb.top) > ra.height * 0.5) return true;
    const gap = Math.min(Math.abs(ra.left - rb.right), Math.abs(rb.left - ra.right));
    return gap > 3;
  }

  function buildModel(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        for (let p = n.parentElement; p && p !== root.parentElement; p = p.parentElement) {
          if (SKIP_TAGS.has(p.tagName) || p.id === 'kalima-host') return NodeFilter.FILTER_REJECT;
        }
        return n.data.length ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
    const pdf = !!pdfLayerOf(root);
    const order = pdf ? orderPdfNodes(nodes) : nodes.map((node) => ({ node }));
    let text = '';
    const segs = [];
    let prev = null;
    for (const { node: n, gap } of order) {
      const sep = prev && (pdf ? gap : needsGap(prev, n));
      if (prev && sep && !/\s$/.test(text)) text += ' ';
      segs.push({ node: n, start: text.length });
      // В PDF пробел внутри куска-огласовки заменяем меткой \0 (длина та же, потом метка вырезается).
      text += pdf && isMarkOnlyText(n.data) ? n.data.replace(/\s/g, '\0') : n.data;
      prev = n;
    }
    return { text, segs, pdf };
  }

  function globalIndex(model, node, offset) {
    const seg = model.segs.find((s) => s.node === node);
    return seg ? seg.start + offset : -1;
  }

  function localPos(model, idx, preferEnd) {
    for (let i = model.segs.length - 1; i >= 0; i--) {
      const s = model.segs[i];
      const end = s.start + s.node.data.length;
      if (idx >= s.start && (idx < end || (preferEnd && idx === end))) {
        return { node: s.node, offset: idx - s.start };
      }
    }
    return null;
  }

  function rangeFor(model, start, end) {
    if (model.pdf) {
      // Порядок кусков не совпадает с порядком в DOM — делаем по диапазону на каждый кусок.
      const ranges = [];
      for (const sg of model.segs) {
        const a = Math.max(start, sg.start) - sg.start;
        const b = Math.min(end, sg.start + sg.node.data.length) - sg.start;
        if (a >= b) continue;
        const r = document.createRange();
        r.setStart(sg.node, a);
        r.setEnd(sg.node, b);
        ranges.push(r);
      }
      if (!ranges.length) return null;
      return {
        ranges,
        getBoundingClientRect() {
          const rs = ranges.map((r) => r.getBoundingClientRect());
          const left = Math.min(...rs.map((r) => r.left)), right = Math.max(...rs.map((r) => r.right));
          const top = Math.min(...rs.map((r) => r.top)), bottom = Math.max(...rs.map((r) => r.bottom));
          return { left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top };
        },
      };
    }
    const a = localPos(model, start, false), b = localPos(model, end, true);
    if (!a || !b) return null;
    const r = document.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
    return r;
  }

  function caretAt(x, y) {
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      return p && { node: p.offsetNode, offset: p.offset };
    }
    const r = document.caretRangeFromPoint?.(x, y);
    return r && { node: r.startContainer, offset: r.startOffset };
  }

  function hit(rect, x, y) {
    const pad = 2;
    return x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
  }

  function sentenceAround(text, start, end) {
    let s = start, e = end;
    while (s > 0 && !SENTENCE_END.test(text[s - 1]) && start - s < 300) s--;
    while (e < text.length && !SENTENCE_END.test(text[e]) && e - end < 300) e++;
    return { s, e };
  }

  // Слово под курсором: { word, sentence, start, end, range } или null.
  function wordAtPoint(x, y) {
    const caret = caretAt(x, y);
    if (!caret || !caret.node || caret.node.nodeType !== 3) {
      const alt = pdfCharAt(x, y);
      return alt ? wordFromNode(alt.node, alt.i) : null;
    }
    const node = caret.node;
    // Курсор стоит между буквами — проверяем символ справа и слева, что точка реально на нём.
    let i = -1;
    for (const c of [caret.offset, caret.offset - 1]) {
      if (c >= 0 && c < node.data.length && isWordChar(node.data[c]) && hit(charRect(node, c), x, y)) { i = c; break; }
    }
    if (i < 0) {
      // В PDF поверх букв часто лежат невидимые «пробелы» — ищем букву в других слоях под курсором.
      const alt = pdfCharAt(x, y);
      if (!alt) return null;
      return wordFromNode(alt.node, alt.i);
    }
    return wordFromNode(node, i);
  }

  function pdfCharAt(x, y) {
    let best = null, bestD = Infinity;
    for (const el of document.elementsFromPoint(x, y)) {
      if (!el.closest?.('.textLayer') || el.classList.contains('textLayer')) continue;
      for (const n of el.childNodes) {
        if (n.nodeType !== 3) continue;
        for (let k = 0; k < n.data.length; k++) {
          if (!isWordChar(n.data[k]) || n.data[k] === '\0') continue;
          const r = charRect(n, k);
          if (!r.width) continue;
          if (hit(r, x, y)) return { node: n, i: k };
          const d = Math.abs((r.left + r.right) / 2 - x);
          if (y >= r.top && y <= r.bottom && d < bestD && d < r.height) { bestD = d; best = { node: n, i: k }; }
        }
      }
    }
    return best;
  }

  function wordFromNode(node, i) {
    const model = buildModel(contextRoot(node));
    const gi = globalIndex(model, node, i);
    if (gi < 0) return null;
    const t = model.text;
    let ws = gi, we = gi + 1;
    while (ws > 0 && isWordChar(t[ws - 1])) ws--;
    while (we < t.length && isWordChar(t[we])) we++;
    if (!HAS_ARABIC.test(t.slice(ws, we))) return null;

    const { s, e } = sentenceAround(t, ws, we);
    return finish(t, s, e, ws, we, rangeFor(model, ws, we));
  }

  // Убираем лишние значки и пробелы, пересчитывая позицию слова.
  function finish(t, s, e, ws, we, range) {
    const clean = (str) => normalizeAr(str).replace(STRIP, '');
    const before = clean(t.slice(s, ws)).replace(/\s+/g, ' ').replace(/^\s+/, '');
    const word = clean(t.slice(ws, we));
    const after = clean(t.slice(we, e)).replace(/\s+/g, ' ').replace(/\s+$/, '');
    return { word, sentence: before + word + after, start: before.length, end: before.length + word.length, range };
  }

  // ---------- Подсветка слова ----------

  const HL = 'kalima-word';
  const hlStyle = document.createElement('style');
  hlStyle.textContent = `::highlight(${HL}) { background-color: rgba(255, 196, 0, .45); }`;
  (document.head || document.documentElement).appendChild(hlStyle);

  function highlight(range) {
    if (!window.CSS?.highlights || !window.Highlight) return;
    if (range) CSS.highlights.set(HL, new Highlight(...(range.ranges || [range])));
    else CSS.highlights.delete(HL);
  }

  // ---------- Окошко ----------

  let host = null, box = null, anchor = null, reqId = 0;

  const CSS_TEXT = `
    :host { all: initial; direction: ltr; }
    .box { direction: ltr; text-align: left; position: fixed; z-index: 2147483647; width: 340px; max-width: calc(100vw - 16px);
      max-height: min(60vh, 520px); overflow: auto; box-sizing: border-box;
      background: #fffdf8; color: #1f2328; border: 1px solid #e6dcc8; border-radius: 12px;
      box-shadow: 0 10px 30px rgba(40, 30, 10, .18), 0 2px 6px rgba(40, 30, 10, .08);
      font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; padding: 12px 14px; }
    .top { display: flex; align-items: center; gap: 8px; }
    .ar { font-family: "Amiri", "Scheherazade New", "Noto Naskh Arabic", "Traditional Arabic", "Segoe UI", serif;
      direction: rtl; unicode-bidi: isolate; }
    .word { font-size: 34px; line-height: 1.6; flex: 1; text-align: right; }
    .btn { all: unset; cursor: pointer; width: 28px; height: 28px; border-radius: 8px; display: grid;
      place-items: center; color: #6b5d45; font-size: 15px; flex: none; }
    .btn:hover { background: #eaf1ec; }
    .tr { font-size: 18px; font-weight: 600; margin: 2px 0 6px; }
    .muted { color: #6b6255; }
    .small { font-size: 12.5px; }
    .grid { display: grid; grid-template-columns: auto 1fr; gap: 3px 10px; margin: 8px 0; }
    .k { color: #8a7d66; font-size: 12.5px; white-space: nowrap; padding-top: 2px; }
    .v .ar { font-size: 23px; }
    .k .ar { font-size: 23px; color: #1f2328; }
    .parts { display: flex; flex-wrap: wrap; gap: 6px; direction: rtl; margin: 6px 0 2px; }
    .part { background: #f4eddd; border-radius: 8px; padding: 3px 8px; direction: ltr; text-align: center; }
    .part .ar { display: block; font-size: 24px; }
    .part .role { font-size: 11.5px; color: #6b6255; }
    .sec { border-top: 1px solid #eee4d1; margin-top: 8px; padding-top: 8px; }
    .err { color: #a33a1f; }
    .login { margin-top: 10px; font: 600 14px system-ui, sans-serif; padding: 7px 14px; border-radius: 8px;
      border: 1px solid #1f4a38; background: #1f4a38; color: #fff; cursor: pointer; }
    .loading { display: flex; gap: 6px; padding: 8px 0; }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: #c8b48a; animation: b 1s infinite ease-in-out; }
    .dot:nth-child(2) { animation-delay: .15s; } .dot:nth-child(3) { animation-delay: .3s; }
    @keyframes b { 0%, 80%, 100% { opacity: .25; transform: scale(.8); } 40% { opacity: 1; transform: scale(1); } }
    .words { margin: 6px 0 2px; }
    .wrow { display: flex; direction: rtl; align-items: center; gap: 10px; padding: 1px 8px; margin: 0 0 4px;
      border: 1px solid #eee4d1; border-radius: 8px; background: #fbf7ee; cursor: pointer; transition: background .12s, border-color .12s; }
    .wrow:hover { background: #eaf1ec; border-color: #b9cfc1; }
    .wrow .chev { flex: none; color: #b8a27a; font-size: 18px; line-height: 1; }
    .wrow:hover .chev { color: #1f4a38; }
    .wrow .ar { font-size: 25px; line-height: 1.5; flex: none; min-width: 34%; text-align: right; color: #1f2328; }
    .wrow .wt { direction: ltr; text-align: left; flex: 1; font-size: 13.5px; color: #3d362b; }
    .hint2 { font-size: 12.5px; color: #6b5d45; margin: 0 0 6px; font-weight: 600; }
    .back { cursor: pointer; color: #1f4a38; }
    .back:hover { text-decoration: underline; }
    .tag { display: inline-block; font-size: 11px; color: #8a7d66; background: #f4eddd; border-radius: 6px; padding: 1px 6px; }
    .star { font-size: 18px; color: #9b8d74; }
    .star.on { color: #d49a00; }
    .starmsg { margin: 6px 0 0; font-size: 13px; color: #a33; }
    .starmsg.ok { color: #1f7a3a; }
    .mycards { margin-top: 8px; font-size: 12.5px; }
    .modes { display: flex; gap: 3px; width: max-content; background: #f4eddd; border-radius: 9px; padding: 3px; margin: 0 0 6px; }
    .modes button { all: unset; cursor: pointer; padding: 3px 12px; border-radius: 7px; font-size: 13px; color: #6b5d45; }
    .modes button.on { background: #fffdf8; color: #1f2328; font-weight: 600; box-shadow: 0 1px 2px rgba(40, 30, 10, .12); }
    .irab { margin: 6px 0 8px; }
    .irab + .irab { border-top: 1px dashed #eee4d1; padding-top: 6px; }
    .irab .piece { text-align: right; direction: rtl; }
    .irab .piece .ar { font-size: 22px; color: #1f4a38; font-weight: 600; }
    .irab .f { display: block; font-size: 21px; line-height: 1.85; text-align: right; color: #1f2328; }
    .irab .x { font-size: 13.5px; color: #3d362b; margin-top: 2px; }
    /* Телефон: окошко — нижняя панель на всю ширину, под палец. */
    @media (max-width: 600px) {
      .box { left: 0 !important; right: 0; top: auto !important; bottom: 0; width: auto; max-width: none;
        max-height: 62vh !important; border-radius: 16px 16px 0 0; padding: 14px 16px calc(14px + env(safe-area-inset-bottom));
        font-size: 15px; }
      .box::before { content: ''; display: block; width: 40px; height: 4px; border-radius: 2px; background: #d0d7de; margin: -4px auto 10px; }
      .btn { width: 36px; height: 36px; }
      .star { font-size: 22px; }
      .modes button { padding: 6px 16px; font-size: 14px; }
    }
  `;

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat(2)) if (kid != null && kid !== '' && kid !== false) el.append(kid);
    return el;
  }

  function ensureHost() {
    if (host?.isConnected) return;
    host = document.createElement('div');
    host.id = 'kalima-host';
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.append(h('style', {}, CSS_TEXT));
    box = h('div', { class: 'box', role: 'dialog', 'aria-label': 'Перевод' });
    shadow.append(box);
    document.documentElement.appendChild(host);
    sheetDrag();
  }

  // Телефон: окошко снизу экрана тянется пальцем вниз и закрывается.
  function sheetDrag() {
    const mobile = () => matchMedia('(max-width: 600px)').matches;
    let x0 = null, y0 = 0, dy = 0, dragging = false;
    box.addEventListener('touchstart', (e) => {
      if (!mobile() || e.touches.length !== 1) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dy = 0; dragging = false;
    }, { passive: true });
    box.addEventListener('touchmove', (e) => {
      if (x0 == null) return;
      const dx = e.touches[0].clientX - x0;
      dy = e.touches[0].clientY - y0;
      if (!dragging) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        // Тянем вниз, когда окошко прокручено к началу; иначе это обычная прокрутка.
        if (dy > 0 && dy > Math.abs(dx) && box.scrollTop <= 0) dragging = true;
        else { x0 = null; return; }
      }
      e.preventDefault();
      box.style.transition = 'none';
      box.style.transform = `translateY(${Math.max(0, dy)}px)`;
    }, { passive: false });
    const end = () => {
      if (x0 == null) return;
      x0 = null;
      if (!dragging) return;
      dragging = false;
      box.style.transition = 'transform .18s ease-out';
      if (dy > 80) {
        box.style.transform = 'translateY(110%)';
        setTimeout(() => { closePopup(); box.style.transition = ''; box.style.transform = ''; }, 180);
      } else box.style.transform = '';
    };
    box.addEventListener('touchend', end);
    box.addEventListener('touchcancel', end);
  }

  function place() {
    if (!box || !anchor) return;
    const r = anchor.getBoundingClientRect();
    if (!r.width && !r.height) return closePopup();
    box.style.maxHeight = '';
    const bw = box.offsetWidth, vw = innerWidth, vh = innerHeight;
    // Открываем там, где больше места, и ужимаем окошко по высоте под это место.
    const below = vh - r.bottom - 16, above = r.top - 16;
    const useBelow = box.offsetHeight <= below || below >= above;
    const room = Math.max(140, useBelow ? below : above);
    box.style.maxHeight = `${Math.min(room, 520)}px`;
    const bh = box.offsetHeight;
    let top = useBelow ? r.bottom + 8 : r.top - bh - 8;
    let left = r.left + r.width / 2 - bw / 2;
    left = Math.max(8, Math.min(left, vw - bw - 8));
    box.style.top = `${Math.max(8, top)}px`;
    box.style.left = `${left}px`;
  }

  function show(content) {
    ensureHost();
    box.replaceChildren(...[].concat(content).flat(2).filter(Boolean));
    box.style.display = 'block';
    place();
  }

  function closePopup() {
    reqId++;
    anchor = null;
    highlight(null);
    if (box) box.style.display = 'none';
  }

  function speak(text) {
    if (!window.speechSynthesis) return;
    // Голос глотает конечную огласовку («с остановкой») — для звука дописываем букву долготы (как KalimaCards.speechForm).
    const L = { 'َ': 'ا', 'ُ': 'و', 'ِ': 'ي' };
    const said = String(text || '').replace(/([َُِ])(ّ?)([\s.,!?،؟]*)$/u, (m, v, sh, tail) => v + sh + L[v] + tail);
    const u = new SpeechSynthesisUtterance(said);
    u.lang = 'ar-SA';
    const v = speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith('ar'));
    if (v) u.voice = v;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  const closeBtn = () => h('button', { class: 'btn', title: 'Закрыть (Esc)', onclick: closePopup }, '✕');
  const speakBtn = (t) => h('button', { class: 'btn', title: 'Озвучить', onclick: () => speak(t) }, '🔊');
  const loading = () => h('div', { class: 'loading' }, h('span', { class: 'dot' }), h('span', { class: 'dot' }), h('span', { class: 'dot' }));
  const row = (k, v) => (v && (!Array.isArray(v) || v[0]) ? [h('div', { class: 'k' }, k), h('div', { class: 'v' }, v)] : []);
  const ar = (t) => h('span', { class: 'ar', dir: 'rtl' }, t);

  function header(arabic, star = null) {
    return h('div', { class: 'top' }, closeBtn(), speakBtn(arabic), star, h('div', { class: 'ar word', dir: 'rtl' }, arabic));
  }

  // ☆/★ — сохранить в карточки. Вид меняется сразу; если сервер отказал — откатываем и объясняем.
  function starBtn(kind, data, sentence) {
    const btn = h('button', { class: 'btn star', title: 'В карточки' }, '☆');
    let saved = false, busy = false;
    const paint = () => {
      btn.textContent = saved ? '★' : '☆';
      btn.classList.toggle('on', saved);
      btn.title = saved ? 'Убрать из карточек' : 'В карточки';
    };
    ask({ type: 'cardState', kind, data }).then((r) => { if (r?.ok && !busy) { saved = r.data.saved; paint(); } });
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      const before = saved;
      saved = !saved;
      paint();
      const top = btn.closest('.top');
      top?.parentNode?.querySelector('.starmsg')?.remove();
      const res = await ask({ type: 'cardToggle', kind, data, sentence, url: location.href, title: document.title });
      busy = false;
      if (res?.ok) {
        saved = res.data.saved;
        paint();
        const asLemma = kind === 'word' && data.lemma; // карточка — в словарной форме
        top?.after(h('div', { class: 'starmsg ok' },
          saved ? ['★ Добавлено в карточки', asLemma ? [': ', ar(data.lemma), data.lemma_translation ? ` — ${data.lemma_translation}` : ''] : '', '. ']
            : 'Убрано из карточек. ',
          saved ? h('span', { class: 'back', onclick: () => ask({ type: 'openCards' }) }, 'Открыть карточки →') : null));
        place();
        return;
      }
      saved = before;
      paint();
      const login = LOGIN_CODES.includes(res?.code);
      top?.after(h('div', { class: 'starmsg' }, res?.error || 'Не удалось сохранить карточку.',
        login ? h('button', { class: 'login', onclick: () => ask({ type: 'openOptions' }) }, 'Войти в Калиму') : null));
      place();
    });
    return btn;
  }

  const myCards = () => h('div', { class: 'mycards' },
    h('span', { class: 'back', onclick: () => ask({ type: 'openCards' }) }, 'Мои карточки →'));

  const LOGIN_CODES = ['signed_out', 'device_removed', 'no_access', 'expired'];
  function errorView(arabic, message, code = '') {
    const login = LOGIN_CODES.includes(code);
    return [header(arabic), h('div', { class: 'err' }, message),
      login
        ? h('button', { class: 'login', onclick: () => ask({ type: 'openOptions' }) }, 'Войти в Калиму')
        : h('div', { class: 'small muted', style: 'margin-top:6px' }, 'Настройки: значок Калимы на панели браузера → «Настройки» (справа вверху).')];
  }

  function wordView(d, sentence = '') {
    if (d.source === 'google') {
      return [
        header(d.word),
        h('div', { class: 'tr' }, d.translation),
        d.dict?.length ? h('div', { class: 'grid' }, d.dict.map((x) => row(x.pos, x.terms.join(', ')))) : null,
        d.sentence_translation ? h('div', { class: 'sec small muted' }, 'Предложение: ', d.sentence_translation) : null,
        h('div', { class: 'sec small muted' }, h('span', { class: 'tag' }, 'Google'),
          ' Корень и разбор появятся, когда добавите ключ ИИ в настройках.'),
      ];
    }
    return [
      header(d.vocalized || d.word, starBtn('word', d, sentence)),
      h('div', { class: 'tr' }, d.translation),
      d.context_meaning ? h('div', { class: 'muted' }, d.context_meaning) : null,
      d.parts?.length > 1
        ? h('div', { class: 'parts' }, d.parts.map((p) => h('div', { class: 'part' }, ar(p.text), h('span', { class: 'role' }, p.role))))
        : null,
      h('div', { class: 'grid' },
        row('Часть речи', d.part_of_speech),
        row(d.plural ? 'Ед. ч.' : 'Начальная форма', d.lemma ? [ar(d.lemma), d.lemma_translation ? ` — ${d.lemma_translation}` : ''] : ''),
        row('Мн. ч.', d.plural ? ar(d.plural) : ''),
        row('Корень', d.root ? [ar(d.root), d.root_meaning ? ` — ${d.root_meaning}` : ''] : ''),
        row('Модель', d.pattern),
        row('Грамматика', d.grammar)),
      d.sentence_translation ? h('div', { class: 'sec small muted' }, 'Предложение: ', d.sentence_translation) : null,
      myCards(),
    ];
  }

  // Быстрый перевод: слово, значение и начальная форма; ниже точки — догружается разбор.
  function quickView(d, waiting = true) {
    return [
      header(d.vocalized || d.word),
      h('div', { class: 'tr' }, d.translation),
      h('div', { class: 'grid' },
        row('Начальная форма', d.lemma ? [ar(d.lemma), d.lemma_translation ? ` — ${d.lemma_translation}` : ''] : '')),
      waiting ? loading() : null,
    ];
  }

  function phraseView(d) {
    const shown = d.text.length > 220 ? d.text.slice(0, 220) + '…' : d.text;
    return [
      h('div', { class: 'top' }, closeBtn(), speakBtn(d.arabic || d.text),
        d.source === 'google' ? null : starBtn('phrase', d, d.arabic || d.text), h('div', { style: 'flex:1' })),
      // ИИ возвращает фразу исправленной и с полными харакатами; без ИИ показываем как есть.
      d.arabic
        ? h('div', { class: 'ar', dir: 'rtl', style: 'font-size:29px;line-height:1.9;margin:4px 0;color:#1f2328' }, d.arabic)
        : h('div', { class: 'ar muted', dir: 'rtl', style: 'font-size:26px;line-height:1.7;margin:4px 0' }, shown),
      h('div', { class: 'tr', style: 'font-weight:500;font-size:16px' }, d.translation),
      d.literal ? h('div', { class: 'small muted' }, 'Дословно: ', d.literal) : null,
      d.words?.length
        ? h('div', { class: 'sec' },
          h('div', { class: 'hint2' }, '👆 Нажмите на слово — покажу корень, модель и грамматику'),
          h('div', { class: 'words' }, d.words.map((w, i) => h('div', { class: 'wrow', title: 'Полный разбор слова', onclick: () => openWordFromPhrase(d, i) },
            ar(w.arabic), h('span', { class: 'wt' }, w.translation), h('span', { class: 'chev' }, '›')))))
        : null,
      d.notes?.length ? h('div', { class: 'sec grid' }, d.notes.map((n) => row(ar(n.arabic), n.note))) : null,
      d.source === 'google' ? h('div', { class: 'sec small muted' }, h('span', { class: 'tag' }, 'Google'), ' Перевод без ИИ.') : myCards(),
    ];
  }

  async function ask(msg) {
    const res = await T.send(msg).catch(() => null);
    return res || { ok: false, error: 'Расширение обновилось. Обновите страницу (F5).' };
  }

  // Режим карточки слова: «Смысл» (перевод и разбор) или «Иъраб». Выбор запоминается.
  let wordMode = 'meaning';
  T.store?.get('wordMode').then((m) => { if (m === 'irab' || m === 'meaning') wordMode = m; }).catch(() => {});
  function modeBar(info, onBack) {
    const pick = (m) => {
      if (m === wordMode) return;
      wordMode = m;
      T.store?.set({ wordMode: m })?.catch?.(() => {});
      openWord(info, onBack);
    };
    const b = (m, label) => h('button', { class: m === wordMode ? 'on' : '', onclick: () => pick(m) }, label);
    return h('div', { class: 'modes' }, b('meaning', 'Смысл'), b('irab', 'Иъраб'));
  }

  function irabView(d) {
    const many = d.items?.length > 1;
    return [
      header(d.vocalized || d.word),
      (d.items || []).map((it) => h('div', { class: 'irab' },
        many ? h('div', { class: 'piece' }, ar(it.text)) : null,
        h('span', { class: 'ar f', dir: 'rtl' }, it.irab),
        h('div', { class: 'x' }, it.explanation))),
      d.governor ? h('div', { class: 'grid' }, row('Управляет', [ar(d.governor), d.governor_role ? ` — ${d.governor_role}` : ''])) : null,
      d.note ? h('div', { class: 'sec small muted' }, 'Другой вариант: ', d.note) : null,
    ];
  }

  async function openIrab(info, back, bar, id) {
    show([bar, header(info.word), loading(), h('div', { class: 'small muted' }, 'Разбираю предложение…'), back]);
    const res = await ask({ type: 'irab', word: info.word, sentence: info.sentence, start: info.start, end: info.end });
    if (id !== reqId) return;
    show([bar, ...(res?.ok ? irabView(res.data) : errorView(info.word, res?.error || 'Неизвестная ошибка', res?.code)), back]);
  }

  async function openWord(info, onBack) {
    anchor = info.range;
    if (!onBack) highlight(info.range);
    const id = ++reqId;
    const back = onBack ? h('div', { class: 'sec small' }, h('span', { class: 'back', onclick: onBack }, '← Назад к фразе')) : null;
    const bar = modeBar(info, onBack);
    if (wordMode === 'irab') return openIrab(info, back, bar, id);
    show([bar, header(info.word), loading(), back]);
    const q = { word: info.word, sentence: info.sentence, start: info.start, end: info.end };
    // Оба запроса сразу: быстрый перевод (~1 с) показываем, пока догружается полный разбор.
    let fullDone = false, quick = null;
    ask({ type: 'lookupQuick', ...q }).then((r) => {
      if (fullDone || id !== reqId || !r?.ok || r.data?.full) return;
      quick = r.data;
      show([bar, ...quickView(r.data), back]);
    });
    const res = await ask({ type: 'lookup', ...q });
    fullDone = true;
    if (id !== reqId) return;
    if (!res?.ok && quick) {
      // Перевод уже есть — не прячем его, только говорим, что подробности не загрузились.
      return show([bar, ...quickView(quick, false), h('div', { class: 'sec small muted' }, res?.error || 'Подробный разбор не загрузился.'), back]);
    }
    show([bar, ...(res?.ok ? wordView(res.data, info.sentence) : errorView(info.word, res?.error || 'Неизвестная ошибка', res?.code)), back]);
  }

  // Слово из списка под фразой → полный разбор с этой фразой как контекстом.
  function openWordFromPhrase(d, index) {
    const sentence = d.arabic || d.text;
    let pos = 0, start = -1;
    d.words.forEach((w, i) => {
      const at = sentence.indexOf(w.arabic, pos);
      if (at >= 0) { if (i === index) start = at; pos = at + w.arabic.length; }
    });
    const w = d.words[index].arabic;
    const info = start >= 0
      ? { word: w, sentence, start, end: start + w.length, range: anchor }
      : { word: w, sentence: w, start: 0, end: w.length, range: anchor };
    const range = anchor;
    reqId++;
    openWord(info, () => { reqId++; anchor = range; show(phraseView(d)); });
  }

  async function openPhrase(text, range) {
    anchor = range;
    highlight(null);
    const id = ++reqId;
    const shown = text.length > 120 ? text.slice(0, 120) + '…' : text;
    show([h('div', { class: 'top' }, closeBtn(), h('div', { class: 'ar word', dir: 'rtl', style: 'font-size:24px' }, shown)), loading()]);
    const res = await ask({ type: 'phrase', text });
    if (id !== reqId) return;
    show(res?.ok ? phraseView(res.data) : errorView(text.slice(0, 40), res?.error || 'Неизвестная ошибка', res?.code));
  }

  // ---------- События ----------

  const inPopup = (e) => host && e.composedPath().includes(host);
  const editable = (el) => el?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  let suppressClick = 0;

  // Выделенный текст в PDF — в порядке чтения, а не в порядке кусков в DOM.
  function pdfSelectionText(range) {
    const parts = [];
    for (const layer of document.querySelectorAll('.textLayer')) {
      if (!range.intersectsNode(layer)) continue;
      const m = buildModel(layer);
      let lo = Infinity, hi = -1;
      for (const sg of m.segs) {
        if (!range.intersectsNode(sg.node)) continue;
        const a = sg.node === range.startContainer ? range.startOffset : 0;
        const b = sg.node === range.endContainer ? range.endOffset : sg.node.data.length;
        if (a >= b) continue;
        lo = Math.min(lo, sg.start + a);
        hi = Math.max(hi, sg.start + b);
      }
      if (hi > lo) parts.push(m.text.slice(lo, hi));
    }
    return parts.join(' ');
  }

  document.addEventListener('mouseup', (e) => {
    if (!settings.enabled || e.button !== 0 || inPopup(e) || editable(e.target)) return;
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const range = sel.getRangeAt(0).cloneRange();
    const raw = pdfLayerOf(range.commonAncestorContainer.nodeType === 1
      ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)
      ? pdfSelectionText(range) : sel.toString();
    const text = normalizeAr(raw).replace(STRIP, '').replace(/\s+/g, ' ').trim();
    if (!text || !HAS_ARABIC.test(text) || text.length > 2000) return;
    suppressClick = Date.now() + 400;
    if (!/\s/.test(text)) {
      // Выделено одно слово — делаем разбор слова с контекстом.
      const r = range.getBoundingClientRect();
      const info = wordAtPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (info) return void openWord(info);
    }
    openPhrase(text, range);
  }, true);

  // Палец попадает неточно: если ровно под ним буквы нет, берём ближайшее слово в радиусе ~12 px.
  const NEAR = [[0, 0], [0, -6], [0, 6], [-6, 0], [6, 0], [0, -12], [0, 12], [-12, 0], [12, 0], [-8, -8], [8, -8], [-8, 8], [8, 8]];
  function wordNear(x, y) {
    for (const [dx, dy] of NEAR) {
      const info = wordAtPoint(x + dx, y + dy);
      if (info) return info;
    }
    return null;
  }
  const isFinger = (e) => e.pointerType === 'touch' || (!e.pointerType && matchMedia('(pointer: coarse)').matches);
  function insideSelection(sel, x, y) {
    for (let i = 0; i < sel.rangeCount; i++) {
      for (const r of sel.getRangeAt(i).getClientRects()) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
    }
    return false;
  }

  document.addEventListener('click', (e) => {
    if (!settings.enabled || settings.trigger === 'off' || e.button !== 0) return;
    if (inPopup(e)) return;
    if (Date.now() < suppressClick) return;
    const finger = isFinger(e);
    const sel = getSelection();
    if (sel && !sel.isCollapsed) {
      // Палец нажал мимо старого выделения — убираем его, а не теряем нажатие.
      if (!finger || insideSelection(sel, e.clientX, e.clientY)) return;
      sel.removeAllRanges();
    }
    if (editable(e.target)) return;
    const needAlt = settings.trigger === 'alt' || !!e.target.closest?.('a[href], button');
    if (needAlt && !e.altKey) { if (anchor) closePopup(); return; }
    const info = finger ? wordNear(e.clientX, e.clientY) : wordAtPoint(e.clientX, e.clientY);
    if (info) {
      if (e.altKey) e.preventDefault();
      openWord(info);
    } else if (anchor) {
      closePopup();
    }
  }, true);

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && anchor) closePopup(); });
  addEventListener('scroll', () => requestAnimationFrame(place), { passive: true, capture: true });
  addEventListener('resize', () => requestAnimationFrame(place), { passive: true });
})();
