// Тема приложения: светлая, тёмная или как в телефоне. Подключается первой в <head>, чтобы страница не мигала.
(function () {
  const KEY = 'kalimaTheme', dark = matchMedia('(prefers-color-scheme: dark)');
  const get = () => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; } };
  function apply() {
    const p = get(), t = p === 'auto' ? (dark.matches ? 'dark' : 'light') : p;
    document.documentElement.dataset.theme = t;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#1a2735' : '#f4efec');
  }
  function set(v) { try { if (v === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* приватный режим */ } apply(); }
  apply();
  dark.addEventListener?.('change', apply);
  addEventListener('storage', apply);
  window.KalimaTheme = { get, set };
})();
