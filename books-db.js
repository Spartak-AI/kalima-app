// Калима на сайте: книги хранятся только на этом устройстве (IndexedDB). Общий код для страницы и service worker.
(function (root) {
  const DB = 'kalima-books', STORE = 'books';
  let opening = null;

  function db() {
    return opening || (opening = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => { opening = null; reject(r.error); };
    }));
  }
  async function run(mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Не хватило места на устройстве.'));
    });
  }
  const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  root.KalimaBooks = {
    // kind: 'pdf' (data — Blob) или 'text' (data — строка)
    async add({ name, kind, data }) {
      const size = kind === 'pdf' ? data.size : data.length;
      const book = { id: newId(), name: name || 'Без названия', kind, size, addedAt: Date.now(), openedAt: Date.now(), data };
      await run('readwrite', (s) => s.put(book));
      return book;
    },
    get: (id) => run('readonly', (s) => s.get(id)),
    async list() {
      const all = (await run('readonly', (s) => s.getAll())) || [];
      return all.map(({ data, ...meta }) => meta).sort((a, b) => b.openedAt - a.openedAt);
    },
    async touch(id) {
      const book = await run('readonly', (s) => s.get(id));
      if (book) await run('readwrite', (s) => s.put({ ...book, openedAt: Date.now() }));
    },
    remove: (id) => run('readwrite', (s) => s.delete(id)),
  };
})(typeof self !== 'undefined' ? self : this);
