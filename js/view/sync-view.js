/*
 * VUE · sync-view.js  (onglet « Synchro »)
 *
 * Elle montre l'étape en cours (service -> compte -> phrase secrète -> prêt) et signale les actions.
 * Elle ne parle jamais au service en ligne : tout passe par le contrôleur.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format;
  var $ = D.$, el = D.el;

  function SyncView() {
    var h = {};

    function bind(handlers) {
      h = handlers;
      $('y-config').addEventListener('submit', function (ev) { ev.preventDefault(); h.onConfigure($('y-url').value, $('y-key').value); });
      $('y-login').addEventListener('submit', function (ev) { ev.preventDefault(); h.onSignIn($('y-email').value, $('y-password').value); });
      $('y-signup').addEventListener('click', function () { h.onSignUp($('y-email').value, $('y-password').value); });
      $('y-reconfig').addEventListener('click', function () { h.onReconfigure(); });
      $('y-pass').addEventListener('submit', function (ev) {
        ev.preventDefault(); h.onPassphrase($('y-pass1').value, $('y-pass2').value, $('y-remember').checked);
      });
      $('y-lock').addEventListener('change', function () { h.onLock(this.checked); });
      $('y-now').addEventListener('click', function () { h.onSyncNow(); });
      $('y-signout').addEventListener('click', function () { h.onSignOut(); });
      $('y-keep-cloud').addEventListener('click', function () { h.onResolve('cloud'); });
      $('y-keep-local').addEventListener('click', function () { h.onResolve('local'); });
      document.addEventListener('visibilitychange', function () { if (!document.hidden) h.onVisible(); });
    }

    /* vm : { step: 'config' | 'login' | 'pass' | 'ready' | 'off', status, email, url, rows: [[label, value]], conflict: null | { note },
     *        busy, error, message, form: { url, email } } */
    function render(vm) {
      $('y-config').hidden = vm.step !== 'config';
      $('y-login').hidden = vm.step !== 'login';
      $('y-pass').hidden = vm.step !== 'pass';
      $('y-ready').hidden = vm.step !== 'ready';
      $('y-status').textContent = vm.status;
      $('y-lock-box').hidden = !vm.signedIn;
      $('y-lock').checked = !!vm.lock;
      if (vm.step === 'config' && !$('y-url').value) $('y-url').value = vm.form.url;
      if (vm.step === 'login' && !$('y-email').value) $('y-email').value = vm.form.email;
      var dl = $('y-kv'); dl.textContent = '';
      vm.rows.forEach(function (r) { dl.appendChild(el('dt', '', r[0])); dl.appendChild(el('dd', '', r[1])); });
      $('y-conflict').hidden = !vm.conflict;
      if (vm.conflict) $('y-conflict-note').textContent = vm.conflict.note;
      ['y-now', 'y-keep-cloud', 'y-keep-local', 'y-signin', 'y-signup'].forEach(function (id) { $(id).disabled = vm.busy; });
      $('y-err').textContent = vm.error;
      $('y-msg').textContent = vm.message;
    }

    function clearSecrets() { ['y-password', 'y-pass1', 'y-pass2'].forEach(function (id) { $(id).value = ''; }); }
    function reload() { root.location.reload(); }

    return { bind: bind, render: render, clearSecrets: clearSecrets, reload: reload };
  }

  C.SyncView = SyncView;
})(typeof window !== 'undefined' ? window : globalThis);
