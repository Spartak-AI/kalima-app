// Что нового у ученика и учителя: плашка на Главной, число на значке и уведомления на телефон.
(function () {
  const T = window.KalimaTransport;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* нет места */ } };
  const NEWS = 'kalimaNews', PUSH = 'kalimaPush', LATER = 'kalimaPushLater', DAY = 86400_000;
  const uid = T?.school?.userId() || '';

  const isStaff = (me) => me?.role === 'teacher' || me?.role === 'owner';
  const count = (me) => { const n = me?.news; return n ? (n.waiting || 0) + (n.asks || 0) + (n.messages || 0) + (n.replies?.length || 0) : 0; };
  const cached = () => { const c = read(NEWS); return c && uid && c.uid === uid ? c.me : null; };

  // Число на нижней панели (tabbar.js) и на значке приложения.
  function put(me) {
    write(NEWS, { uid, me, n: count(me), at: Date.now() });
    dispatchEvent(new Event('kalima-news'));
    try { (count(me) ? navigator.setAppBadge?.(count(me)) : navigator.clearAppBadge?.())?.catch(() => {}); } catch { /* не поддерживается */ }
  }
  let going = null;
  async function check() {
    if (!uid) return null;
    const c = read(NEWS);
    // Не ученик и не учитель: спрашиваем раз в час.
    if (c?.uid === uid && !c.me.role && Date.now() - c.at < 3600_000) return c.me;
    going = going || T.school.call({ type: 'me' }).then((me) => { put(me); return me; }).finally(() => { going = null; });
    try { return await going; } catch { return cached(); }
  }

  // ---------- Уведомления на телефон ----------
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isOn = () => supported && Notification.permission === 'granted' && read(PUSH)?.uid === uid;
  const bytes = (s) => Uint8Array.from(atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  async function register() {
    // Фоновая часть приложения иногда не запускается (частный режим, запрет в браузере): не ждём вечно.
    await navigator.serviceWorker.register('sw.js').catch(() => {});
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('Этот браузер не дал включить уведомления. Попробуйте ещё раз или откройте Kalima в другом браузере.')), 15000))]);
    let sub = await reg.pushManager.getSubscription(); // одна на приложение, общая с намазом
    if (!sub) {
      const { key } = await T.school.call({ type: 'pushKey' });
      if (!key) throw new Error('Уведомления пока не настроены.');
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
    }
    await T.school.call({ type: 'pushOn', sub: sub.toJSON() });
    write(PUSH, { uid, endpoint: sub.endpoint, at: Date.now() });
  }
  async function turnOn() {
    if (await Notification.requestPermission() !== 'granted') throw new Error('Телефон не разрешил уведомления. Их можно включить в настройках телефона.');
    try { await register(); } catch (e) { throw e.name === 'AbortError' || e.name === 'NotAllowedError' ? new Error('Телефон не дал включить уведомления. Попробуйте позже.') : e; }
  }
  // Раз в сутки подтверждаем адрес телефона: он может смениться.
  if (isOn() && Date.now() - read(PUSH).at > DAY) register().catch(() => {});

  // Предложение включить уведомления. null - предлагать нечего.
  let busyBox = null; // идёт включение: обновление страницы возвращает эту же плашку, а не новую
  function offer(me) {
    if (busyBox) return busyBox;
    if (!uid || !(isStaff(me) || me?.canSubmit) || isOn() || Date.now() < (read(LATER) || 0)) return null;
    const needHome = ios && !installed;
    if (!needHome && (!supported || Notification.permission === 'denied')) return null;
    const box = el('div', 'nOffer'), row = el('div', 'vRow');
    const text = el('p', '', needHome
      ? 'Чтобы телефон сообщал об ответах, добавьте Kalima на экран «Домой»: в Safari нажмите «Поделиться», затем «На экран „Домой“», и откройте Kalima оттуда.'
      : isStaff(me) ? 'Телефон сообщит, когда ученик сдаст урок или напишет.' : 'Телефон сообщит, когда учитель ответит или напишет.');
    text.setAttribute('role', 'status');
    const button = (t, cls, fn) => { const b = el('button', cls, t); b.type = 'button'; b.onclick = fn; return b; };
    if (!needHome) {
      const on = button('Включить уведомления', 'pill', async () => {
        on.disabled = true; on.textContent = 'Включаю…'; busyBox = box;
        try { await turnOn(); text.textContent = 'Уведомления включены.'; row.remove(); } catch (e) { text.textContent = e.message; on.disabled = false; on.textContent = 'Включить уведомления'; }
        setTimeout(() => { busyBox = null; }, 10000);
      });
      row.append(on);
    }
    row.append(button('Не сейчас', 'link', () => { write(LATER, Date.now() + 30 * DAY); box.remove(); }));
    box.append(text, row);
    return box;
  }

  window.KalimaNotify = { check, cached, put, count, isStaff, offer };
  // Пришло уведомление, пока приложение открыто: обновляемся сразу.
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.type === 'school') { check(); dispatchEvent(new Event('kalima-push')); } });
})();
