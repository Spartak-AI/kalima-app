// Калима на сайте: нижняя панель разделов: Главная (home.html) · Слова · Читать · Коран.
(function () {
  const items = [
    ['home', 'Главная', 'home.html'],
    ['words', 'Слова', 'index.html#words'],
    ['read', 'Читать', 'read.html'],
    ['quran', 'Коран', 'quran.html'],
  ];
  const page = /(home|home-glass|namaz|azkar|salat|teacher|crm)\.html/.test(location.pathname) ? 'home' : /quran\.html/.test(location.pathname) ? 'quran' : /(read|muallim)\.html/.test(location.pathname) ? 'read' : 'cards';
  // Закрытый раздел: сначала объясняем, почему нужен вход, и только потом просим почту.
  const guest = () => { try { return !JSON.parse(localStorage.getItem('kalimaSession')); } catch { return true; } };
  const WHY = {
    words: ['Слова', 'Здесь собираются слова, которые вы сохранили из книг и Корана, и карточки для повторения. Чтобы они не потерялись и были на всех ваших устройствах, нужен аккаунт.'],
    read: ['Читать', 'Здесь ваши книги с переводом слов по нажатию. Чтобы слова из книг сохранялись, нужен аккаунт.'],
  };
  function why(id) {
    const d = document.createElement('dialog'); d.className = 'whyBox'; d.setAttribute('aria-labelledby', 'whyT');
    d.innerHTML = `<div class="whyI">${KalimaIcons.svg('lock')}</div><h2 id="whyT">Раздел «${WHY[id][0]}» открывается после входа</h2><p>${WHY[id][1]}</p>
      <p>Вход бесплатный: введите почту, и мы пришлём код. Пароль не нужен.</p><a class="go" href="index.html#words">Войти по почте</a><button type="button">Не сейчас</button>
      <small>Без входа открыты Коран, время намаза, азкары и весь алфавит в «Муаллиме».</small>`;
    d.querySelector('button').onclick = () => d.close();
    d.onclick = (e) => { if (e.target === d) d.close(); };
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }
  window.KalimaWhy = why;
  const nav = document.createElement('nav');
  nav.className = 'tabbar pill';
  for (const [id, label, href] of items) {
    const a = document.createElement('a');
    a.href = href; a.dataset.tab = id;
    a.innerHTML = `${KalimaIcons.svg(id)}<span>${label}</span>`;
    a.setAttribute('aria-label', label);
    if (WHY[id] && page !== 'cards') a.addEventListener('click', (e) => { if (guest()) { e.preventDefault(); why(id); } });
    // Главная ↔ Слова на одной странице — без перезагрузки, только меняем #.
    if (page === 'cards' && id === 'words') {
      a.addEventListener('click', (e) => { e.preventDefault(); location.hash = '#words'; scrollTo(0, 0); });
    }
    nav.append(a);
  }
  function mark() {
    const cur = page === 'cards' ? 'words' : page;
    for (const a of nav.children) a.classList.toggle('on', a.dataset.tab === cur);
  }
  // Сколько нового от учителя или учеников (считает notify.js).
  function news() {
    let n = 0;
    try { n = JSON.parse(localStorage.getItem('kalimaNews'))?.n || 0; } catch { /* нет */ }
    const a = nav.firstElementChild;
    a.querySelector('.dot')?.remove();
    a.setAttribute('aria-label', n ? `Главная, нового: ${n}` : 'Главная');
    if (n) { const d = document.createElement('i'); d.className = 'dot'; d.textContent = n > 9 ? '9+' : n; d.setAttribute('aria-hidden', 'true'); a.append(d); }
  }
  mark(); news();
  addEventListener('hashchange', mark);
  addEventListener('kalima-news', news);
  addEventListener('storage', news);
  document.body.append(nav);
  document.body.classList.add('has-tabbar');
})();
