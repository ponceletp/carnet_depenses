/*
 * VUE · gate-view.js  (écran de connexion au démarrage)
 *
 * Quand l'application est verrouillée, la page ne montre que ce formulaire (classe « locked » sur <body>).
 * Elle signale la tentative de connexion au contrôleur ; elle ne parle jamais au service en ligne.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, $ = D.$;

  function GateView() {
    var h = {};
    function bind(handlers) {
      h = handlers;
      $('g-login').addEventListener('submit', function (ev) { ev.preventDefault(); h.onSignIn($('g-email').value, $('g-password').value); });
    }
    /* vm : { locked, email, busy, error } */
    function render(vm) {
      var wasLocked = root.document.body.classList.contains('locked');
      root.document.body.classList.toggle('locked', vm.locked);
      $('gate').hidden = !vm.locked;
      if (vm.locked && !$('g-email').value) $('g-email').value = vm.email || '';
      $('g-submit').disabled = vm.busy;
      $('g-error').textContent = vm.error || '';
      if (vm.locked && !wasLocked) ($('g-email').value ? $('g-password') : $('g-email')).focus();
      if (!vm.locked) $('g-password').value = '';
    }
    return { bind: bind, render: render };
  }
  C.GateView = GateView;
})(typeof window !== 'undefined' ? window : globalThis);
