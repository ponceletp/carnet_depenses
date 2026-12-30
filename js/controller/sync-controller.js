/*
 * CONTRÔLEUR · sync-controller.js  (onglet « Synchro »)
 *
 * Il relie la vue au modèle de synchronisation et décide QUAND synchroniser :
 *   - au démarrage, puis chaque fois que la page redevient visible (retour sur l'application, sur téléphone surtout) ;
 *   - 4 secondes après un changement de données (de n'importe quelle partie : comptes, placements…) ;
 *   - à la demande, avec le bouton.
 * Après avoir repris des données en ligne, il recharge la page pour que chaque partie les relise.
 * La liste `watched` contient les modèles dont un changement doit être envoyé.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var F = C.Format;

  var DELAY = 4000;

  var MESSAGES = {
    'invalid-url': 'Adresse invalide : elle doit commencer par https:// (par exemple https://xxxx.supabase.co).',
    'invalid-key': 'La clé publique semble incomplète. Copiez-la en entier depuis votre projet.',
    'invalid-email': 'Adresse e-mail invalide.',
    'short-password': 'Le mot de passe du compte doit avoir 8 caractères au moins.',
    'short-passphrase': 'La phrase secrète doit avoir 8 caractères au moins.',
    'network': 'Pas de connexion au service. Vérifiez votre connexion internet et l\'adresse du projet.',
    'invalid-credentials': 'E-mail ou mot de passe incorrect.',
    'email-not-confirmed': 'Adresse e-mail pas encore confirmée : cliquez sur le lien reçu par e-mail.',
    'weak-password': 'Mot de passe refusé par le service : choisissez-en un plus long.',
    'exists': 'Ce compte existe déjà : utilisez « Se connecter ».',
    'rate-limit': 'Trop d\'essais. Attendez un moment puis réessayez.',
    'auth': 'Connexion expirée : reconnectez-vous.',
    'no-table': 'Le service est joignable mais la table « carnet_sync » est introuvable : exécutez le script SQL du guide (docs/synchronisation.md).',
    'server': 'Le service a répondu par une erreur. Réessayez dans un moment.',
    'unavailable': 'Le chiffrement n\'est pas disponible ici : ouvrez l\'application en https (ou sur localhost).',
    'bad-passphrase': 'Phrase secrète incorrecte pour les données en ligne.',
    'format': 'Les données en ligne sont illisibles.',
    'bad-data': 'Les données en ligne sont abîmées : rien n\'a été changé.',
    'too-new': 'Les données en ligne viennent d\'une version plus récente de l\'application : mettez-la à jour.',
    'nothing-online': 'Il n\'y a encore rien en ligne.',
    'unexpected': 'Erreur inattendue. Réessayez.'
  };

  function SyncController(sync, view, watched) {
    var ui = { editConfig: false, error: '', message: '', conflict: null, timer: null };

    function stepOf(i) {
      if (!i.configured || ui.editConfig) return 'config';
      if (!i.signedIn) return 'login';
      if (!i.hasPassphrase) return 'pass';
      return 'ready';
    }

    function timeText(iso) {
      if (!iso) return 'jamais';
      var d = new Date(iso);
      return F.date(iso.slice(0, 10)) + ' à ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }

    function statusText(i, step) {
      if (step !== 'ready') return 'Non connecté';
      if (ui.conflict) return 'Conflit à résoudre';
      if (i.busy) return 'Synchronisation…';
      return i.dirty ? 'Modifications à envoyer' : 'À jour';
    }

    function render() {
      var i = sync.info(), step = stepOf(i);
      view.render({
        step: step, status: statusText(i, step), busy: i.busy,
        form: { url: i.url, email: i.email }, lock: i.lock, signedIn: i.signedIn,
        rows: step === 'ready' ? [['Compte', i.email], ['Dernière synchronisation', timeText(i.lastSyncAt)],
          ['Modifications en attente', i.dirty ? 'oui' : 'non'], ['Phrase secrète', i.remember ? 'retenue sur cet appareil' : 'en mémoire jusqu\'à la fermeture de la page']] : [],
        conflict: ui.conflict, error: ui.error, message: ui.message
      });
    }

    /* detail : texte technique renvoyé par le service (adresse appelée, code, message), ajouté pour comprendre une erreur. */
    function fail(code, detail) { ui.error = (MESSAGES[code] || MESSAGES.unexpected) + (detail ? ' [Détail : ' + detail + ']' : ''); ui.message = ''; render(); }

    /* Résultat d'une synchronisation : message pour l'écran, rechargement si des données ont été reprises. */
    function handle(r) {
      ui.error = ''; ui.message = ''; ui.conflict = null;
      switch (r.status) {
        case 'pulled': ui.message = 'Données mises à jour depuis le service en ligne : rechargement…'; render(); view.reload(); return;
        case 'pushed': ui.message = 'Données envoyées.'; break;
        case 'uptodate': ui.message = 'Tout est à jour.'; break;
        case 'conflict':
          ui.conflict = { note: 'Version en ligne : révision ' + r.remoteRevision + (r.remoteAt && r.remoteAt !== 'x' ? ', enregistrée le ' + timeText(r.remoteAt) : '') + '. Cet appareil a des modifications non envoyées.' };
          break;
        case 'error': ui.error = (MESSAGES[r.error] || MESSAGES.unexpected) + (r.detail ? ' [Détail : ' + r.detail + ']' : ''); if (r.error === 'auth') sync.signOut(); break;
        case 'busy': case 'need-passphrase': case 'not-signed-in': case 'not-connected': break;
      }
      render();
    }

    function run() { clearTimeout(ui.timer); ui.timer = null; return sync.sync().then(handle); }
    function schedule() {
      if (!sync.ready()) return;
      clearTimeout(ui.timer);
      ui.timer = setTimeout(function () { ui.timer = null; run(); }, DELAY);
    }

    var handlers = {
      onConfigure: function (url, key) {
        var r = sync.configure(url, key);
        if (!r.ok) return fail(r.error);
        ui.editConfig = false; ui.error = ''; ui.message = ''; render();
      },
      onReconfigure: function () { ui.editConfig = true; render(); },
      onSignIn: function (email, password) {
        sync.signIn(email, password).then(function (r) {
          if (!r.ok) return fail(r.error, r.detail);
          view.clearSecrets(); ui.error = ''; ui.message = ''; render();
          if (sync.ready()) run();
        });
      },
      onSignUp: function (email, password) {
        sync.signUp(email, password).then(function (r) {
          if (!r.ok) return fail(r.error, r.detail);
          ui.error = '';
          if (r.needsConfirmation) ui.message = 'Compte créé. Si le service le demande, confirmez votre adresse e-mail (lien reçu par e-mail), puis cliquez sur « Se connecter ».';
          else { view.clearSecrets(); ui.message = ''; }
          render();
        });
      },
      onPassphrase: function (a, b, remember) {
        if (a !== b) return fail('mismatch');
        var r = sync.setPassphrase(a, remember);
        if (!r.ok) return fail(r.error);
        view.clearSecrets(); ui.error = ''; ui.message = ''; render();
        run();
      },
      onSyncNow: function () { run(); },
      onLock: function (on) { sync.setLock(on); },
      onResolve: function (choice) { ui.conflict = null; sync.resolve(choice).then(handle); },
      onSignOut: function () { sync.signOut(); ui.conflict = null; ui.message = 'Déconnecté. Vos données restent sur cet appareil' + (sync.locked() ? ' ; l\'application demande maintenant de se reconnecter.' : '.'); ui.error = ''; render(); },
      onVisible: function () { if (sync.ready() && !ui.conflict) run(); }
    };
    MESSAGES.mismatch = 'Les deux phrases secrètes sont différentes.';

    function start() {
      view.bind(handlers);
      sync.onChange(render);
      watched.forEach(function (m) { m.onChange(function () { sync.markDirty(); schedule(); }); });
      render();
      if (sync.ready()) run();
    }

    return { start: start, syncNow: function () { if (sync.ready()) return run(); } };
  }

  C.SyncController = SyncController;
})(typeof window !== 'undefined' ? window : globalThis);
