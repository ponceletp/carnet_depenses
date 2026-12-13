/*
 * MODÈLE · cloud.js  (le client du service en ligne : Supabase, par son interface web ouverte)
 *
 * Il ne sait faire que quatre choses : se connecter (ou créer un compte), renouveler la connexion, LIRE l'unique ligne
 * de l'utilisateur et l'ÉCRIRE. Cette ligne contient un seul texte, déjà chiffré par vault.js : le service ne voit rien.
 *
 * Table attendue côté service (voir docs/synchronisation.md) : carnet_sync(user_id, revision, blob, updated_at),
 * une ligne par utilisateur, protégée pour que chacun ne voie que la sienne.
 *
 * `revision` est le numéro de version des données en ligne : il augmente de 1 à chaque écriture. On n'écrit que si la
 * révision en ligne est bien celle qu'on a lue (« écriture conditionnelle ») : si un autre appareil est passé entre-temps,
 * l'écriture est refusée (error 'conflict') au lieu d'écraser ses données.
 *
 * Toutes les fonctions renvoient une promesse et ne plantent pas : { ok: true, ... } ou { ok: false, error: 'code' }.
 * fetchFn et nowMs sont injectables pour les tests (faux serveur).
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  var TABLE = 'carnet_sync';

  /* settings : { url, anonKey } ; sessionStore : { get(), set(session|null) } où session = { access, refresh, expiresAt, userId }. */
  function Cloud(settings, sessionStore, fetchFn, nowMs) {
    var doFetch = fetchFn || function () { return root.fetch.apply(root, arguments); };
    var clock = nowMs || function () { return Date.now(); };

    function base() { return String(settings.url || '').replace(/\/+$/, ''); }

    /* Une requête. Renvoie { status, data } ou { network: true }. */
    function request(method, path, body, token, extra) {
      var headers = { apikey: settings.anonKey, Authorization: 'Bearer ' + (token || settings.anonKey), 'Content-Type': 'application/json' };
      Object.keys(extra || {}).forEach(function (k) { headers[k] = extra[k]; });
      return doFetch(base() + path, { method: method, headers: headers, body: body === undefined ? undefined : JSON.stringify(body) })
        .then(function (res) {
          return res.text().then(function (t) {
            var data = null;
            try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
            return { status: res.status, data: data, detail: method + ' ' + path.split('?')[0] + ' → HTTP ' + res.status + (t ? ' : ' + t.slice(0, 160) : '') };
          });
        }, function (e) { return { network: true, detail: method + ' ' + path.split('?')[0] + ' : ' + String(e && e.message || e) }; });
    }

    function msgOf(d) { return String((d && (d.error_code || d.msg || d.message || d.error_description || d.error)) || '').toLowerCase(); }

    function toSession(d) {
      return { access: d.access_token, refresh: d.refresh_token, expiresAt: clock() + (Number(d.expires_in) || 3600) * 1000, userId: d.user && d.user.id };
    }

    function authError(r) {
      var x = authCode(r);
      x.detail = r.detail;
      return x;
    }
    function authCode(r) {
      if (r.network) return { ok: false, error: 'network' };
      var m = msgOf(r.data);
      if (m.indexOf('not_confirmed') >= 0 || m.indexOf('not confirmed') >= 0) return { ok: false, error: 'email-not-confirmed' };
      if (m.indexOf('invalid') >= 0 || r.status === 400) return { ok: false, error: 'invalid-credentials' };
      if (m.indexOf('already') >= 0 || r.status === 422) return { ok: false, error: m.indexOf('password') >= 0 ? 'weak-password' : 'exists' };
      if (r.status === 429) return { ok: false, error: 'rate-limit' };
      return { ok: false, error: 'server' };
    }

    function signIn(email, password) {
      return request('POST', '/auth/v1/token?grant_type=password', { email: email, password: password }).then(function (r) {
        if (r.network || r.status !== 200 || !r.data || !r.data.access_token) return authError(r);
        var s = toSession(r.data);
        sessionStore.set(s);
        return { ok: true, session: s };
      });
    }

    function signUp(email, password) {
      return request('POST', '/auth/v1/signup', { email: email, password: password }).then(function (r) {
        if (r.network || r.status >= 300) return authError(r);
        if (r.data && r.data.access_token) { var s = toSession(r.data); sessionStore.set(s); return { ok: true, session: s }; }
        return { ok: true, needsConfirmation: true };       // le service demande de confirmer l'adresse e-mail
      });
    }

    function refresh() {
      var s = sessionStore.get();
      if (!s || !s.refresh) return Promise.resolve({ ok: false, error: 'auth' });
      return request('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh }).then(function (r) {
        if (r.network) return { ok: false, error: 'network' };
        if (r.status !== 200 || !r.data || !r.data.access_token) { sessionStore.set(null); return { ok: false, error: 'auth' }; }
        var n = toSession(r.data);
        sessionStore.set(n);
        return { ok: true, session: n };
      });
    }

    /* Un jeton valable, renouvelé s'il expire dans moins d'une minute. */
    function token() {
      var s = sessionStore.get();
      if (!s) return Promise.resolve({ ok: false, error: 'auth' });
      if (s.expiresAt - 60000 > clock()) return Promise.resolve({ ok: true, token: s.access });
      return refresh().then(function (r) { return r.ok ? { ok: true, token: r.session.access } : r; });
    }

    function dataError(r) {
      var x;
      if (r.network) x = { ok: false, error: 'network' };
      else if (r.status === 401 || r.status === 403) x = { ok: false, error: 'auth' };
      else if (r.status === 404) x = { ok: false, error: 'no-table' };
      else x = { ok: false, error: 'server' };
      x.detail = r.detail;
      return x;
    }

    /* Lit la ligne de l'utilisateur : { ok, row: null | { revision, blob, updated_at } }. */
    function pull() {
      return token().then(function (t) {
        if (!t.ok) return t;
        return request('GET', '/rest/v1/' + TABLE + '?select=revision,blob,updated_at', undefined, t.token).then(function (r) {
          if (r.network || r.status !== 200 || !Array.isArray(r.data)) return dataError(r);
          return { ok: true, row: r.data[0] || null };
        });
      });
    }

    /* Écrit le texte chiffré. expected = révision lue (null : première écriture). Renvoie { ok, revision } ou error 'conflict'. */
    function push(blob, expected) {
      return token().then(function (t) {
        if (!t.ok) return t;
        var ret = { Prefer: 'return=representation' };
        if (expected === null || expected === undefined) {
          return request('POST', '/rest/v1/' + TABLE, { blob: blob, revision: 1 }, t.token, ret).then(function (r) {
            if (r.status === 409) return { ok: false, error: 'conflict' };
            if (r.network || r.status >= 300) return dataError(r);
            return { ok: true, revision: 1 };
          });
        }
        return request('PATCH', '/rest/v1/' + TABLE + '?revision=eq.' + expected, { blob: blob, revision: expected + 1, updated_at: new Date(clock()).toISOString() }, t.token, ret).then(function (r) {
          if (r.network || r.status >= 300) return dataError(r);
          if (!Array.isArray(r.data) || r.data.length === 0) return { ok: false, error: 'conflict' };    // la révision a changé entre-temps
          return { ok: true, revision: expected + 1 };
        });
      });
    }

    /* ---------------- Décompte partagé (voir docs/partage.md) ---------------- */
    var GROUP_ENTRIES = 'carnet_group_entries';
    var SAFE_ID = /^[A-Za-z0-9_-]+$/;

    /* Appelle une fonction du service (création / adhésion à un partage). Renvoie { ok, data } ou { ok: false, error }. */
    function rpc(name, args) {
      return token().then(function (t) {
        if (!t.ok) return t;
        return request('POST', '/rest/v1/rpc/' + name, args, t.token).then(function (r) {
          if (r.network) return dataError(r);
          if (r.status >= 200 && r.status < 300) return { ok: true, data: r.data };
          var m = msgOf(r.data);
          if (m.indexOf('carnet:invalid_code') >= 0) return { ok: false, error: 'invalid-code', detail: r.detail };
          if (m.indexOf('carnet:full') >= 0) return { ok: false, error: 'group-full', detail: r.detail };
          if (r.status === 404) return { ok: false, error: 'no-table', detail: r.detail };
          return dataError(r);
        });
      });
    }

    /* Toutes les lignes d'un partage : { ok, rows: [{ entry_id, blob, deleted }] } (lues par pages de 1000). */
    function groupPull(groupId) {
      if (!SAFE_ID.test(groupId)) return Promise.resolve({ ok: false, error: 'server' });
      var all = [];
      function page(offset) {
        return token().then(function (t) {
          if (!t.ok) return t;
          var path = '/rest/v1/' + GROUP_ENTRIES + '?group_id=eq.' + groupId + '&select=entry_id,blob,deleted&order=entry_id&limit=1000&offset=' + offset;
          return request('GET', path, undefined, t.token).then(function (r) {
            if (r.network || r.status !== 200 || !Array.isArray(r.data)) return dataError(r);
            all = all.concat(r.data);
            return r.data.length === 1000 ? page(offset + 1000) : { ok: true, rows: all };
          });
        });
      }
      return page(0);
    }

    /* Ajoute des lignes (déjà chiffrées) : rows = [{ entry_id, blob }]. Une ligne déjà présente est ignorée, jamais écrasée. */
    function groupPush(groupId, rows) {
      if (!rows.length) return Promise.resolve({ ok: true });
      if (!SAFE_ID.test(groupId)) return Promise.resolve({ ok: false, error: 'server' });
      var chunks = [];
      for (var i = 0; i < rows.length; i += 200) chunks.push(rows.slice(i, i + 200));
      function next(k) {
        if (k >= chunks.length) return Promise.resolve({ ok: true });
        return token().then(function (t) {
          if (!t.ok) return t;
          var body = chunks[k].map(function (r) { return { group_id: groupId, entry_id: r.entry_id, blob: r.blob }; });
          return request('POST', '/rest/v1/' + GROUP_ENTRIES + '?on_conflict=group_id,entry_id', body, t.token, { Prefer: 'resolution=ignore-duplicates,return=minimal' }).then(function (r) {
            if (r.network || r.status >= 300) return dataError(r);
            return next(k + 1);
          });
        });
      }
      return next(0);
    }

    /* Supprime des lignes (elles restent en ligne marquées « supprimées », vidées de leur contenu, pour que l'autre personne les retire aussi). */
    function groupDelete(groupId, ids) {
      if (!ids.length) return Promise.resolve({ ok: true });
      if (!SAFE_ID.test(groupId) || !ids.every(function (x) { return SAFE_ID.test(x); })) return Promise.resolve({ ok: false, error: 'server' });
      return token().then(function (t) {
        if (!t.ok) return t;
        var path = '/rest/v1/' + GROUP_ENTRIES + '?group_id=eq.' + groupId + '&entry_id=in.(' + ids.join(',') + ')';
        return request('PATCH', path, { deleted: true, blob: '', updated_at: new Date(clock()).toISOString() }, t.token, { Prefer: 'return=minimal' }).then(function (r) {
          return r.network || r.status >= 300 ? dataError(r) : { ok: true };
        });
      });
    }

    return { signIn: signIn, signUp: signUp, refresh: refresh, pull: pull, push: push,
      rpc: rpc, groupPull: groupPull, groupPush: groupPush, groupDelete: groupDelete };
  }

  Cloud.TABLE = TABLE;
  C.Cloud = Cloud;
})(typeof window !== 'undefined' ? window : globalThis);
