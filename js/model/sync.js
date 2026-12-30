/*
 * MODÈLE · sync.js  (la synchronisation entre appareils : le chef d'orchestre)
 *
 * Il relie quatre choses, sans rien savoir de l'écran :
 *   - backup : le texte de sauvegarde COMPLÈTE de toutes vos données (et sa restauration) ;
 *   - vault  : le chiffrement avec votre phrase secrète ;
 *   - cloud  : le service en ligne (connexion, lecture, écriture conditionnelle) ;
 *   - son propre état, gardé SUR CET APPAREIL seulement (jamais envoyé, jamais dans la sauvegarde) :
 *       url et clé publique du service, adresse e-mail, connexion en cours, `lastRevision` (la révision en ligne avec
 *       laquelle cet appareil est d'accord), `dirty` (des changements locaux ne sont pas encore envoyés).
 *
 * Règle de décision de sync() après avoir lu la ligne en ligne :
 *   rien en ligne                                   -> on envoie nos données (révision 1) ;
 *   même révision que la nôtre, rien de changé      -> à jour ;
 *   même révision que la nôtre, changements locaux  -> on envoie (écriture conditionnelle) ;
 *   révision différente, rien de changé chez nous   -> on reprend les données en ligne ;
 *   révision différente ET changements locaux       -> CONFLIT : rien n'est écrasé, c'est vous qui choisissez
 *   (resolve('cloud') garde la version en ligne, resolve('local') garde celle de cet appareil).
 * Si deux appareils écrivent en même temps, l'écriture conditionnelle de cloud.js en laisse passer un seul : l'autre
 * reçoit un conflit au lieu d'écraser.
 *
 * Après un résultat 'pulled', les données ont été remplacées : la vue doit recharger la page.
 * La phrase secrète reste en mémoire (ou sur l'appareil si « retenir » est choisi) et n'est jamais envoyée.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;

  function Sync(stateStorage, backup, vault, fetchFn, nowMs, passStorage) {
    var bus = U.emitter();
    var clock = nowMs || function () { return Date.now(); };
    var saved = stateStorage.read() || {};
    var state = {
      url: typeof saved.url === 'string' ? saved.url : '',
      anonKey: typeof saved.anonKey === 'string' ? saved.anonKey : '',
      email: typeof saved.email === 'string' ? saved.email : '',
      session: saved.session && typeof saved.session.access === 'string' ? saved.session : null,
      lastRevision: Number.isInteger(saved.lastRevision) ? saved.lastRevision : null,
      dirty: !!saved.dirty,
      lastSyncAt: typeof saved.lastSyncAt === 'string' ? saved.lastSyncAt : '',
      remember: !!saved.remember,
      lock: saved.lock !== false,         // écran de connexion au démarrage (activé par défaut)
      pass: saved.remember && typeof saved.pass === 'string' ? saved.pass : ''
    };
    /* Phrase secrète : en mémoire, et dans passStorage (le temps de l'onglet) pour survivre à un rechargement de la page. */
    var passStore = passStorage || C.Storage.memory();
    var memoryPass = state.pass || (typeof passStore.read() === 'string' ? passStore.read() : '');
    var seq = 0;                      // augmente à chaque changement local (pour ne pas perdre un changement fait pendant un envoi)
    var busy = false;

    var settings = { get url() { return state.url; }, get anonKey() { return state.anonKey; } };
    var cloud = new C.Cloud(settings, { get: function () { return state.session; }, set: function (s) { state.session = s; save(); } }, fetchFn, nowMs);

    function save() {
      stateStorage.write({ url: state.url, anonKey: state.anonKey, email: state.email, session: state.session,
        lastRevision: state.lastRevision, dirty: state.dirty, lastSyncAt: state.lastSyncAt, remember: state.remember, lock: state.lock,
        pass: state.remember ? memoryPass : '' });
      bus.emit();
    }

    /* ---------------- Lecture ---------------- */
    function info() {
      return { configured: !!(state.url && state.anonKey), signedIn: !!state.session, email: state.email, url: state.url,
        hasPassphrase: !!memoryPass, remember: state.remember, dirty: state.dirty, lastSyncAt: state.lastSyncAt,
        linked: state.lastRevision !== null, busy: busy, lock: state.lock };
    }
    /* L'application est verrouillée : un service est configuré, l'écran de connexion est activé et personne n'est connecté.
       Sans service configuré, on ne peut pas se connecter : rien n'est verrouillé. Une session gardée sur l'appareil suffit (pas besoin de réseau). */
    function locked() { var i = info(); return i.configured && i.lock && !i.signedIn; }
    function setLock(on) { state.lock = !!on; save(); }
    function ready() { var i = info(); return i.configured && i.signedIn && i.hasPassphrase; }

    /* ---------------- Réglages ---------------- */
    /* url : adresse du projet (https://xxxx.supabase.co) ; anonKey : clé publique « anon » du projet. */
    function configure(url, anonKey) {
      url = String(url || '').trim().replace(/\/+$/, '');
      anonKey = String(anonKey || '').trim();
      if (!/^https:\/\/[^\s/]+\.[^\s/]+$/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) return { ok: false, error: 'invalid-url' };
      if (anonKey.length < 20 || /\s/.test(anonKey)) return { ok: false, error: 'invalid-key' };
      state.url = url; state.anonKey = anonKey; state.session = null;
      state.lastRevision = null; state.dirty = true;       // nouvelle liaison : on ne sait pas ce qu'il y a en ligne
      save();
      return { ok: true };
    }
    function checkCredentials(email, password) {
      email = String(email || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'invalid-email';
      if (String(password || '').length < 8) return 'short-password';
      return null;
    }
    function signIn(email, password) {
      var err = checkCredentials(email, password);
      if (err) return Promise.resolve({ ok: false, error: err });
      return cloud.signIn(String(email).trim(), password).then(function (r) { if (r.ok) { state.email = String(email).trim(); save(); } return r; });
    }
    function signUp(email, password) {
      var err = checkCredentials(email, password);
      if (err) return Promise.resolve({ ok: false, error: err });
      return cloud.signUp(String(email).trim(), password).then(function (r) { if (r.ok) { state.email = String(email).trim(); save(); } return r; });
    }
    function signOut() {
      state.session = null; memoryPass = ''; state.remember = false; state.lastRevision = null; state.dirty = true;
      passStore.write(null);
      save();
    }
    /* Désactive complètement la synchronisation sur cet appareil (les données locales restent). */
    function disconnect() {
      state.url = ''; state.anonKey = ''; state.session = null; state.email = ''; memoryPass = ''; state.remember = false;
      state.lastRevision = null; state.dirty = false; state.lastSyncAt = '';
      passStore.write(null);
      save();
    }
    function setPassphrase(pass, remember) {
      pass = String(pass || '');
      if (pass.length < 8) return { ok: false, error: 'short-passphrase' };
      memoryPass = pass; state.remember = !!remember;
      passStore.write(pass);
      save();
      return { ok: true };
    }
    function markDirty() { seq++; if (!state.dirty) { state.dirty = true; save(); } }

    /* ---------------- Synchronisation ---------------- */
    function failure(r) { return { status: 'error', error: r.error, detail: r.detail }; }

    function sendLocal(expected) {
      var mine = seq;
      return vault.encrypt(backup.exportText(), memoryPass).then(function (enc) {
        if (!enc.ok) return failure(enc);
        return cloud.push(enc.text, expected).then(function (r) {
          if (!r.ok) return r.error === 'conflict' ? { status: 'conflict' } : failure(r);
          state.lastRevision = r.revision;
          state.dirty = mine !== seq;                      // un changement fait pendant l'envoi reste à envoyer
          state.lastSyncAt = new Date(clock()).toISOString();
          save();
          return { status: 'pushed', revision: r.revision };
        });
      });
    }

    function takeRemote(row) {
      return vault.decrypt(row.blob, memoryPass).then(function (dec) {
        if (!dec.ok) return failure(dec);
        var res = backup.importText(dec.text);
        if (!res.ok) return { status: 'error', error: res.error === 'too-new' ? 'too-new' : 'bad-data' };
        state.lastRevision = row.revision; state.dirty = false; state.lastSyncAt = new Date(clock()).toISOString();
        save();
        return { status: 'pulled', revision: row.revision };
      });
    }

    function guard(fn) {
      if (!info().configured) return Promise.resolve({ status: 'not-connected' });
      if (!state.session) return Promise.resolve({ status: 'not-signed-in' });
      if (!memoryPass) return Promise.resolve({ status: 'need-passphrase' });
      if (busy) return Promise.resolve({ status: 'busy' });
      busy = true; bus.emit();
      return fn().then(function (r) { busy = false; bus.emit(); return r; }, function () { busy = false; bus.emit(); return { status: 'error', error: 'unexpected' }; });
    }

    function sync() {
      return guard(function () {
        return cloud.pull().then(function (r) {
          if (!r.ok) return failure(r);
          var row = r.row;
          if (!row) return sendLocal(null);
          if (row.revision === state.lastRevision) return state.dirty ? sendLocal(row.revision) : { status: 'uptodate' };
          if (state.lastRevision !== null && !state.dirty) return takeRemote(row);
          return { status: 'conflict', remoteRevision: row.revision, remoteAt: row.updated_at };
        });
      });
    }

    /* Après un conflit : choice = 'cloud' (garder la version en ligne) ou 'local' (garder celle de cet appareil). */
    function resolve(choice) {
      return guard(function () {
        return cloud.pull().then(function (r) {
          if (!r.ok) return failure(r);
          if (choice === 'cloud') return r.row ? takeRemote(r.row) : { status: 'error', error: 'nothing-online' };
          return sendLocal(r.row ? r.row.revision : null);
        });
      });
    }

    return { cloud: cloud, onChange: bus.on, info: info, ready: ready, locked: locked, setLock: setLock, configure: configure, signIn: signIn, signUp: signUp, signOut: signOut,
      disconnect: disconnect, setPassphrase: setPassphrase, markDirty: markDirty, sync: sync, resolve: resolve };
  }

  C.Sync = Sync;
})(typeof window !== 'undefined' ? window : globalThis);
