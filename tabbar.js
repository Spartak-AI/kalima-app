// Калима на сайте: нижняя панель разделов — Главная · Слова · Читать · Коран.
(function () {
  const icon = {
    home: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
    words: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 10h8M8 14h5"/>',
    read: '<path d="M4 6.5C6.5 5 9.5 5 12 6.5 14.5 5 17.5 5 20 6.5V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0z"/><path d="M12 6.5V19"/>',
    quran: '<path d="M14.5 4.5a7.5 7.5 0 1 0 5 13 6 6 0 1 1-5-13z"/><path d="m17 7 .6 1.4 1.4.6-1.4.6L17 11l-.6-1.4L15 9l1.4-.6z"/>',
  };
  const items = [
    ['home', 'Главная', './'],
    ['words', 'Слова', './#words'],
    ['read', 'Читать', 'read.html'],
    ['quran', 'Коран', 'quran.html'],
  ];
  const page = /namaz\.html/.test(location.pathname) ? 'namaz' : /quran\.html/.test(location.pathname) ? 'quran' : /(read|muallim)\.html/.test(location.pathname) ? 'read' : 'cards';
  const nav = document.createElement('nav');
  nav.className = 'tabbar';
  for (const [id, label, href] of items) {
    const a = document.createElement('a');
    a.href = href; a.dataset.tab = id;
    a.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon[id]}</svg><span>${label}</span>`;
    // Главная ↔ Слова на одной странице — без перезагрузки, только меняем #.
    if (page === 'cards' && (id === 'home' || id === 'words')) {
      a.addEventListener('click', (e) => { e.preventDefault(); location.hash = id === 'words' ? '#words' : '#home'; scrollTo(0, 0); });
    }
    nav.append(a);
  }
  function mark() {
    const cur = page === 'cards' ? (location.hash === '#words' ? 'words' : 'home') : page === 'namaz' ? 'home' : page;
    for (const a of nav.children) a.classList.toggle('on', a.dataset.tab === cur);
  }
  mark();
  addEventListener('hashchange', mark);
  document.body.append(nav);
  document.body.classList.add('has-tabbar');
})();
