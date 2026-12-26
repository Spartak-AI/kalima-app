// Kalima на сайте: «Читать» — книги на телефоне (PDF и вставленный текст). Разбор слов делает content.js.
(function () {
  const T = window.KalimaTransport, Books = window.KalimaBooks;
  const $ = (id) => document.getElementById(id);

  // Вход — на главной странице; сюда возвращаемся по ссылке «Читать».
  window.KalimaLogin = { show: () => location.replace('index.html#words') };
  if (!T.session()) return void location.replace('index.html#words');

  const readerReady = new Promise((resolve) => {
    if (window.KalimaReader) resolve();
    else addEventListener('kalima-reader-ready', resolve, { once: true });
  });

  function toast(text) {
    const m = $('msg');
    m.textContent = text; m.hidden = !text;
    clearTimeout(toast.t);
    if (text) toast.t = setTimeout(() => { m.hidden = true; }, 5000);
  }
  const sizeText = (b) => (b.kind === 'pdf'
    ? (b.size > 1048576 ? `${(b.size / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(b.size / 1024))} КБ`)
    : `${b.size} симв.`);

  async function renderList() {
    const ul = $('books');
    let books = [];
    try { books = await Books.list(); } catch { toast('Браузер не даёт хранить книги (приватный режим?).'); }
    if (!books.length) return;
    ul.replaceChildren(...await Promise.all(books.map(async (b) => {
      const li = document.createElement('li');
      const open = document.createElement('button');
      open.className = 'book';
      const page = b.kind === 'pdf' ? await T.store.get(`book:${b.id}`) : null;
      open.innerHTML = '<span class="ic"></span><span class="t"><b></b><small></small></span>';
      open.querySelector('.ic').innerHTML = KalimaIcons.svg(b.kind === 'pdf' ? 'read' : 'paste');
      open.querySelector('b').textContent = b.name;
      open.querySelector('small').textContent = [sizeText(b), page ? `стр. ${page}` : ''].filter(Boolean).join(' · ');
      open.onclick = () => go(b.id);
      const del = document.createElement('button');
      del.className = 'del'; del.title = 'Удалить с телефона'; del.textContent = '✕';
      del.onclick = async () => {
        if (!confirm(`Удалить «${b.name}» с этого телефона?`)) return;
        await Books.remove(b.id); await T.store.remove(`book:${b.id}`);
        li.remove();
        if (!ul.children.length) location.reload();
      };
      li.append(open, del);
      return li;
    })));
  }

  function showLibrary() {
    document.body.classList.remove('reading', 'text-mode');
    $('empty').classList.remove('hidden');
    $('textView').hidden = true;
    document.title = 'Kalima - читать';
    renderList();
  }

  async function openBook(id) {
    const book = await Books.get(id).catch(() => null);
    if (!book) { toast('Книга не найдена на этом телефоне.'); history.replaceState(null, '', location.pathname); return showLibrary(); }
    Books.touch(id).catch(() => {});
    document.body.classList.add('reading');
    if (book.kind === 'text') {
      document.body.classList.add('text-mode');
      $('empty').classList.add('hidden');
      $('ocrToggle').hidden = true;
      $('name').textContent = book.name;
      document.title = `${book.name} - Kalima`;
      const view = $('textView');
      view.replaceChildren(...book.data.split(/\n\s*\n|\r?\n/).filter((s) => s.trim()).map((s) => {
        const p = document.createElement('p'); p.textContent = s.trim(); return p;
      }));
      view.hidden = false; view.scrollTop = 0;
      return;
    }
    document.body.classList.remove('text-mode');
    $('textView').hidden = true;
    await readerReady;
    window.KalimaReader.open(new Uint8Array(await book.data.arrayBuffer()), book.name, `book:${id}`);
  }

  // Открытая книга — в адресе (?book=…), чтобы кнопка «Назад» на телефоне возвращала к списку.
  function go(id) { history.pushState(null, '', `?book=${id}`); openBook(id); }
  function route() {
    const id = new URLSearchParams(location.search).get('book');
    if (id) openBook(id); else showLibrary();
  }
  addEventListener('popstate', route);
  $('toLib').onclick = () => { if (new URLSearchParams(location.search).get('book')) history.back(); else showLibrary(); };

  async function addFile(file) {
    if (!file) return;
    try {
      const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
      const isText = /^text\//i.test(file.type) || /\.txt$/i.test(file.name);
      if (!isPdf && !isText) return toast('Kalima открывает PDF и текстовые файлы (.txt).');
      const book = await Books.add(isPdf
        ? { name: file.name.replace(/\.pdf$/i, ''), kind: 'pdf', data: file }
        : { name: file.name.replace(/\.txt$/i, ''), kind: 'text', data: await file.text() });
      go(book.id);
    } catch (e) { toast(e?.message || 'Не получилось сохранить книгу.'); }
  }
  $('pick').onchange = (e) => { addFile(e.target.files[0]); e.target.value = ''; };

  $('pasteBtn').onclick = async () => {
    $('pasteForm').hidden = false;
    const t = $('pasteText');
    if (!t.value) { try { t.value = await navigator.clipboard.readText(); } catch { /* браузер не дал — вставят сами */ } }
    t.focus();
  };
  $('pasteCancel').onclick = () => { $('pasteForm').hidden = true; };
  $('pasteForm').onsubmit = async (e) => {
    e.preventDefault();
    const text = $('pasteText').value.trim();
    if (!text) return toast('Вставьте текст.');
    const name = text.replace(/\s+/g, ' ').slice(0, 40) + (text.length > 40 ? '…' : '');
    const book = await Books.add({ name, kind: 'text', data: text });
    $('pasteText').value = ''; $('pasteForm').hidden = true;
    go(book.id);
  };

  // «Поделиться → Kalima»: service worker уже положил файл в книги — открываем самую свежую.
  if (new URLSearchParams(location.search).has('shared')) {
    Books.list().then(([last]) => {
      if (last) { history.replaceState(null, '', `?book=${last.id}`); openBook(last.id); }
      else { history.replaceState(null, '', location.pathname); toast('Не получилось принять файл. Откройте его через «Открыть книгу».'); showLibrary(); }
    });
  } else route();
})();
