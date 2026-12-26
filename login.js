// Kalima на сайте: экран входа по коду из письма. После входа страница перезагружается и грузит карточки.
(function () {
  const api = window.KalimaTransport;
  const $ = (id) => document.getElementById(id);
  let email = '';

  function show(note) {
    document.body.classList.add('signin');
    $('login').hidden = false;
    $('signOut').hidden = true;
    if (note) $('loginNote').textContent = note;
    setTimeout(() => ($('codeForm').hidden ? $('email') : $('code')).focus(), 0);
  }
  function error(text) { $('loginErr').textContent = text || ''; $('loginErr').hidden = !text; }
  async function busy(form, fn) {
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; error('');
    try { await fn(); } catch (e) { error(e.message || 'Ошибка.'); } finally { btn.disabled = false; }
  }

  $('emailForm').addEventListener('submit', (e) => {
    e.preventDefault();
    busy(e.target, async () => {
      email = (await api.sendCode($('email').value)).email;
      $('emailForm').hidden = true; $('codeForm').hidden = false;
      $('loginNote').textContent = `Код отправлен на ${email}. Письмо может прийти через минуту; проверьте «Спам».`;
      $('code').focus();
    });
  });
  $('codeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    busy(e.target, async () => { await api.verifyCode(email, $('code').value); location.reload(); });
  });
  $('back').addEventListener('click', () => { $('codeForm').hidden = true; $('emailForm').hidden = false; $('code').value = ''; error(''); });
  $('signOut').addEventListener('click', () => {
    if (!confirm(api.signOutAsk?.() || 'Выйти из Kalima на этом устройстве?')) return;
    api.signOut(); location.reload();
  });

  window.KalimaLogin = { show };
  if (api.session()) $('signOut').hidden = false;
  else show();
})();
