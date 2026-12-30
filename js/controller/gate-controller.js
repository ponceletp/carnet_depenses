/*
 * CONTRÔLEUR · gate-controller.js  (écran de connexion au démarrage)
 *
 * L'application est verrouillée tant qu'un service en ligne est configuré, que l'écran de connexion est activé et que personne
 * n'est connecté (voir Sync.locked). La connexion utilise le même compte (e-mail + mot de passe) que la synchronisation ;
 * la session est gardée sur l'appareil : l'application s'ouvre ensuite sans réseau jusqu'à la déconnexion.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  var MESSAGES = {
    'invalid-email': 'Adresse e-mail invalide.',
    'short-password': 'Le mot de passe a 8 caractères au moins.',
    'network': 'Pas de connexion au service : la première connexion sur cet appareil demande du réseau.',
    'invalid-credentials': 'E-mail ou mot de passe incorrect.',
    'email-not-confirmed': 'Adresse e-mail pas encore confirmée : cliquez sur le lien reçu par e-mail.',
    'rate-limit': 'Trop d\'essais. Attendez un moment puis réessayez.',
    'server': 'Le service a répondu par une erreur. Réessayez dans un moment.',
    'unexpected': 'Erreur inattendue. Réessayez.'
  };

  function GateController(sync, view, afterSignIn) {
    var error = '', busy = false;
    function render() { view.render({ locked: sync.locked(), email: sync.info().email, busy: busy, error: error }); }
    function start() {
      view.bind({
        onSignIn: function (email, password) {
          busy = true; error = ''; render();
          sync.signIn(email, password).then(function (r) {
            busy = false;
            if (!r.ok) { error = MESSAGES[r.error] || MESSAGES.unexpected; render(); return; }
            error = ''; render();        // (la connexion a déjà débloqué l'écran via sync.onChange)
            if (afterSignIn) afterSignIn();
          });
        }
      });
      sync.onChange(render);
      render();
    }
    return { start: start };
  }
  C.GateController = GateController;
})(typeof window !== 'undefined' ? window : globalThis);
