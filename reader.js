// Читалка PDF Калимы: pdf.js с текстовым слоем, поверх работает content.js.
import * as pdfjsLib from './pdfjs/pdf.min.mjs';

globalThis.pdfjsLib = pdfjsLib;
const { EventBus, PDFLinkService, PDFViewer } = await import('./pdfjs/pdf_viewer.mjs');

pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs/pdf.worker.min.mjs';

const $ = (id) => document.getElementById(id);
const container = $('viewerContainer');
const eventBus = new EventBus();
const linkService = new PDFLinkService({ eventBus });
const viewer = new PDFViewer({ container, viewer: $('viewer'), eventBus, linkService });
linkService.setViewer(viewer);

const T = window.KalimaTransport; // расширение или сайт — один интерфейс (transport-ext.js / web-api.js)
let currentDoc = null;
let currentUrl = null; // адрес PDF из интернета (для «Обычный просмотр»)
let posKey = null; // где помнить страницу: адрес PDF или книга на телефоне

function showError(text) {
  const m = $('msg');
  m.textContent = text;
  m.hidden = !text;
}

function readLocalFile(url) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('GET', url);
    x.responseType = 'arraybuffer';
    x.onload = () => (x.response && x.response.byteLength ? resolve(new Uint8Array(x.response)) : reject(new Error('empty')));
    x.onerror = () => reject(new Error('no access'));
    x.send();
  });
}

function fileFromLocation() {
  const q = location.search;
  if (!q.startsWith('?file=')) return null;
  let f = q.slice(6);
  if (/^[a-z]+%3A/i.test(f)) f = decodeURIComponent(f); // передан закодированным
  return f || null;
}

async function open(source, name, url = null, memory = url ? `pdfpos:${url}` : null) {
  posKey = memory;
  showError('');
  $('empty').classList.add('hidden');
  $('name').textContent = name || '';
  document.title = `${name || 'PDF'} — Калима`;
  currentUrl = url;
  $('native').hidden = !url || !/^(https?|file):/i.test(url);

  if (currentDoc) { await currentDoc.destroy().catch(() => {}); currentDoc = null; }

  if (source.url && /^file:/i.test(source.url)) {
    // Файл с компьютера читаем сами: fetch не умеет file://, а XHR из расширения умеет (если разрешён доступ к файлам).
    try {
      source = { data: await readLocalFile(source.url) };
    } catch {
      $('empty').classList.remove('hidden');
      showError('Нет доступа к файлам на компьютере. Откройте страницу расширений, в «Калима» нажмите «Подробнее» и включите «Разрешить открывать локальные файлы по ссылкам». Или перетащите файл сюда.');
      return;
    }
  }

  const task = pdfjsLib.getDocument({
    ...source,
    cMapUrl: 'pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: 'pdfjs/standard_fonts/',
    wasmUrl: 'pdfjs/wasm/',
    isEvalSupported: false,
    withCredentials: true,
  });
  try {
    currentDoc = await task.promise;
  } catch (e) {
    $('empty').classList.remove('hidden');
    const why = e?.name === 'PasswordException' ? 'PDF защищён паролем.'
      : e?.name === 'InvalidPDFException' ? 'Файл повреждён или это не PDF.'
      : `Не получилось открыть PDF: ${e?.message || e}`;
    showError(why);
    return;
  }
  setOcr(false);
  $('ocrToggle').hidden = false;
  viewer.setDocument(currentDoc);
  linkService.setDocument(currentDoc, null);
  $('total').textContent = currentDoc.numPages;
  $('page').max = currentDoc.numPages;

  const doc = currentDoc;
  textProblem(doc).then((problem) => {
    if (doc !== currentDoc || !problem) return;
    setOcr(true, problem === 'junk'
      ? 'В этом PDF текст нельзя выделить, поэтому Калима распознаёт страницу сама. Нажимайте на слова здесь.'
      : 'Это скан, поэтому Калима распознаёт страницу сама. Нажимайте на слова здесь.');
  });

  // Книга с телефона уже названа в списке книг — не подменяем внутренним названием файла.
  if (posKey?.startsWith('book:')) return;
  const meta = await currentDoc.getMetadata().catch(() => null);
  const title = meta?.info?.Title?.trim();
  if (title) document.title = `${title} — Калима`;
}

eventBus.on('pagesinit', async () => {
  viewer.currentScaleValue = 'page-width';
  if (!posKey) return;
  const page = await T.store.get(posKey);
  if (page > 1 && page <= viewer.pagesCount) viewer.currentPageNumber = page;
});

let saveTimer = 0;
eventBus.on('pagechanging', ({ pageNumber }) => {
  $('page').value = pageNumber;
  if (!posKey) return;
  clearTimeout(saveTimer);
  const key = posKey;
  saveTimer = setTimeout(() => T.store.set({ [key]: pageNumber }), 800);
});

// --- Распознавание страниц, где нет настоящего текста ---
const LETTERS = /[\u0621-\u064A\u0671-\u06D3\uFB50-\uFDFF\uFE70-\uFEFCA-Za-z\u0400-\u04FF]/g;
const JUNK = /[\u0001-\u0008\u000B\u000C\u000E-\u001F\u05D0-\u05EA\uE000-\uF8FF\uFFFD]/g;

// 'junk' — вместо букв служебные коды, 'scan' — текста почти нет, null — всё в порядке.
async function textProblem(doc) {
  const n = doc.numPages;
  const pages = [...new Set([1, 2, 3, Math.ceil(n / 3), Math.ceil(n / 2)])].filter((p) => p >= 1 && p <= n);
  let letters = 0, junk = 0, chars = 0;
  for (const p of pages) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const s = tc.items.map((i) => i.str).join('');
    letters += (s.match(LETTERS) || []).length;
    junk += (s.match(JUNK) || []).length;
    chars += s.replace(/\s/g, '').length;
  }
  if (junk > 20 && junk > letters * 0.3) return 'junk';
  if (chars < pages.length * 15) return 'scan';
  return null;
}

let ocrOn = false, ocrShown = 0, ocrDefaultNote = '';

function setOcr(on, note) {
  ocrOn = on;
  if (note) ocrDefaultNote = note;
  document.body.classList.toggle('ocr', on);
  $('ocrPanel').hidden = !on;
  $('ocrToggle').classList.toggle('on', on);
  if (viewer.pagesCount) requestAnimationFrame(() => { viewer.currentScaleValue = 'page-width'; }); // ширина окна поменялась
  if (on) showOcr(viewer.currentPageNumber || 1);
}

const ocrKey = (doc, page) => `${doc.fingerprints?.[0] || $('name').textContent}:${page}`;

async function pageImage(doc, pageNumber) {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(2.5, 1600 / base.width) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function recognize(doc, pageNumber, fresh = false) {
  const key = ocrKey(doc, pageNumber);
  if (fresh) await T.store.remove(`ocr:${key}`);
  else {
    const hit = await T.store.get(`ocr:${key}`);
    if (hit) return hit;
  }
  const image = await pageImage(doc, pageNumber);
  const r = await T.send({ type: 'ocrPage', key, image });
  if (!r?.ok) throw new Error(r?.error || 'Не получилось распознать страницу.');
  return r.data;
}

async function showOcr(pageNumber, fresh = false) {
  const doc = currentDoc;
  if (!ocrOn || !doc) return;
  ocrShown = pageNumber;
  $('ocrPageNo').textContent = pageNumber;
  if ($('ocrPages')) $('ocrPages').textContent = `${pageNumber} из ${doc.numPages}`;
  if ($('ocrPrev')) { $('ocrPrev').disabled = pageNumber <= 1; $('ocrNext').disabled = pageNumber >= doc.numPages; }
  const note = $('ocrNote'), box = $('ocrText');
  note.className = 'ocr-note';
  note.textContent = ocrDefaultNote || 'Калима распознала текст страницы. Нажимайте на слова здесь.';
  box.replaceChildren(Object.assign(document.createElement('div'), { className: 'wait', textContent: 'Распознаю страницу… (5–20 секунд, потом запомнится)' }));
  try {
    const { paragraphs } = await recognize(doc, pageNumber, fresh);
    if (doc !== currentDoc || ocrShown !== pageNumber) return;
    box.replaceChildren(...(paragraphs.length ? paragraphs : ['— на странице нет текста —'])
      .map((t) => Object.assign(document.createElement('p'), { textContent: t })));
    box.scrollTop = 0;
    // Заранее распознаём следующую страницу, чтобы листать без ожидания.
    if (pageNumber < doc.numPages) recognize(doc, pageNumber + 1).catch(() => {});
  } catch (e) {
    if (doc !== currentDoc || ocrShown !== pageNumber) return;
    box.replaceChildren();
    note.className = 'ocr-note err';
    note.textContent = e.message;
  }
}

let ocrTimer = 0;
eventBus.on('pagechanging', ({ pageNumber }) => {
  if (!ocrOn || pageNumber === ocrShown) return;
  clearTimeout(ocrTimer);
  ocrTimer = setTimeout(() => showOcr(pageNumber), 400); // не распознаём страницы, которые просто пролистали
});
$('ocrToggle').onclick = () => setOcr(!ocrOn);
$('ocrRetry').onclick = () => showOcr(ocrShown || viewer.currentPageNumber, true);
// Листание прямо в панели текста (на телефоне она закрывает страницу целиком).
function ocrStep(d) {
  if (!currentDoc) return;
  const n = Math.min(Math.max((ocrShown || viewer.currentPageNumber) + d, 1), currentDoc.numPages);
  viewer.currentPageNumber = n;
  clearTimeout(ocrTimer);
  showOcr(n);
}
if ($('ocrPrev')) { $('ocrPrev').onclick = () => ocrStep(-1); $('ocrNext').onclick = () => ocrStep(1); }
// Пальцем: влево — следующая страница, вправо — предыдущая (как кнопки «‹ Назад» и «Дальше ›»).
{
  const t = $('ocrText');
  let x0 = null, y0 = 0;
  t.style.touchAction = 'pan-y';
  t.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { x0 = e.clientX; y0 = e.clientY; } });
  t.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) ocrStep(dx < 0 ? 1 : -1);
  });
  t.addEventListener('pointercancel', () => { x0 = null; });
}

// --- Панель ---
$('zoomIn').onclick = () => { viewer.currentScale = Math.min(viewer.currentScale * 1.15, 6); };
$('zoomOut').onclick = () => { viewer.currentScale = Math.max(viewer.currentScale / 1.15, 0.25); };
$('zoomFit').onclick = () => { viewer.currentScaleValue = 'page-width'; };
$('page').onchange = (e) => {
  const n = Number(e.target.value);
  if (currentDoc && n >= 1 && n <= currentDoc.numPages) viewer.currentPageNumber = n;
};
$('native').onclick = async () => {
  if (!currentUrl) return;
  const r = await T.send({ type: 'pdfNative', url: currentUrl });
  if (r?.ok && !r.data?.navigated) location.href = currentUrl;
  else showError(r?.error || 'Не получилось открыть обычный просмотр.');
};

async function openLocalFile(file) {
  if (!file) return;
  const data = new Uint8Array(await file.arrayBuffer());
  history.replaceState(null, '', location.pathname);
  open({ data }, file.name);
}
$('file').onchange = (e) => openLocalFile(e.target.files[0]);

// Перетаскивание файла в окно
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const f = [...(e.dataTransfer?.files || [])].find((x) => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name));
  if (f) openLocalFile(f);
  else showError('Это не PDF-файл.');
});

// Ctrl+колесо — масштаб страницы PDF, а не всей вкладки
container.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  viewer.currentScale = Math.min(Math.max(viewer.currentScale * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 0.25), 6);
}, { passive: false });

// --- Старт ---
const fileUrl = fileFromLocation();
if (fileUrl) {
  const raw = fileUrl.split(/[?#]/)[0].split('/').pop() || 'PDF';
  let name = raw;
  try { name = decodeURIComponent(raw); } catch { /* имя с неверной %-кодировкой — оставляем как есть */ }
  open({ url: fileUrl }, name, fileUrl);
}

// Для сайта (телефон): библиотека книг открывает файл сама и помнит страницу по своему ключу.
window.KalimaReader = { open: (data, name, memory) => open({ data }, name, null, memory) };
dispatchEvent(new Event('kalima-reader-ready'));
