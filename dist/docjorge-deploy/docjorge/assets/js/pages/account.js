/* My account: change your own password. Also where people with a temporary
   (or the starting "admin123") password are sent until they choose their own. */
Store.page(function () {
  'use strict';
  const me = App.requireLogin({ account: true });
  App.renderShell('account', { searchPlaceholder: 'Search' });

  const forced = !!me.mustChangePassword;
  App.$('#who').textContent = me.name + ' · ' + me.email;
  App.$('#firstNote').classList.toggle('d-none', !forced);
  if (forced) {
    App.$('#firstWhy').textContent = me.role === 'admin' && me.email === 'admin@docjorge.local'
      ? 'You logged in with the starting password, which anyone can look up. Also consider changing the email in Users and Access.'
      : 'An administrator set a temporary password for you.';
    // while a new password is required, the menu would only lead back here
    App.$$('#sidebar nav a, [data-search]').forEach(function (el) { el.classList.add('pe-none', 'opacity-50'); el.setAttribute('tabindex', '-1'); });
  }

  const form = App.$('#pwForm');
  const err = App.$('#pwError');
  App.$('#pwShow').addEventListener('change', function () {
    ['#pwCurrent', '#pwNew', '#pwAgain'].forEach(function (s) { App.$(s).type = this.checked ? 'text' : 'password'; }, this);
  });

  function problem(msg, field) {
    err.textContent = msg;
    err.classList.remove('d-none');
    if (field) { field.focus(); }
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    err.classList.add('d-none');
    const current = form.current.value;
    const pw = form.password.value;
    if (!current) { return problem('Enter your current password.', form.current); }
    if (pw.length < 8) { return problem('The new password needs at least 8 characters.', form.password); }
    if (pw !== form.again.value) { return problem('The two new passwords don\'t match.', form.again); }
    App.busy(form.querySelector('[type=submit]'), Store.changePassword(current, pw), 'Saving…').then(function () {
      App.toast('Password changed.');
      form.reset();
      if (forced) { location.replace(App.ROOT + 'pages/documents.html'); }
    }).catch(function (ex) {
      problem(ex.message || 'The password could not be changed.', /current/i.test(ex.message || '') ? form.current : form.password);
    });
  });

  App.hidePageLoader();
  form.current.focus();
});
