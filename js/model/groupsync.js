/*
 * MODÈLE · groupsync.js  (« Entre nous » à deux : un décompte partagé entre deux comptes)
 *
 * Une personne de « Entre nous » peut être LIÉE à un décompte partagé : les deux utilisateurs (chacun avec son compte)
 * voient et complètent les mêmes lignes. Le reste de leurs données reste privé.
 *
 *   - Le service en ligne garde un « groupe » (2 membres au plus) et UNE LIGNE EN LIGNE PAR LIGNE DU DÉCOMPTE,
 *     chiffrée avec une phrase secrète commune aux deux (différente de la phrase de chacun pour son propre compte).
 *   - Les lignes ne sont jamais modifiées, seulement ajoutées ou supprimées : il n'y a donc pas de conflit à résoudre,
 *     les ajouts des deux personnes se cumulent.
 *   - En ligne, une ligne s'exprime de façon neutre : « payé par A / par B », A étant la personne qui a créé le partage.
 *     Ici, chacun la lit de son point de vue (« moi » / « l'autre ») : toRemote() et fromRemote() font la traduction.
 *
 * `link.known` = les lignes que cet appareil sait être en ligne. Elle permet de distinguer :
 *   une ligne locale absente de `known`      -> nouvelle, on l'envoie ;
 *   une ligne de `known` absente en local    -> supprimée ici, on la supprime en ligne ;
 *   une ligne en ligne absente de `known`    -> nouvelle chez l'autre, on la reprend ;
 *   une ligne de `known` supprimée en ligne  -> supprimée chez l'autre, on la retire ici.
 *
 * Il utilise la connexion (le compte) de la synchronisation personnelle (sync.js) mais pas sa phrase secrète.
 * Toutes les fonctions renvoient des promesses de { status: ..., } ou { status: 'error', error: 'code' }.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  var MIN_PASS = 8;

  function other(side) { return side === 'a' ? 'b' : 'a'; }

  /* Ligne locale (moi / l'autre) -> ligne neutre (A / B). */
  function toRemote(e, side) {
    var r = { id: e.id, type: e.type, date: e.date, amount: e.amount, label: e.label || '', payer: e.payer === 'me' ? side : other(side) };
    if (e.type === 'expense') {
      var pm = e.personalMe || 0, po = e.personalOther || 0, pct = typeof e.myPct === 'number' ? e.myPct : C.Settlement.DEFAULT_PCT;
      r.personalA = side === 'a' ? pm : po;
      r.personalB = side === 'a' ? po : pm;
      r.pctA = side === 'a' ? pct : 100 - pct;
    }
    return r;
  }

  /* Ligne neutre -> ligne locale. */
  function fromRemote(r, side) {
    var e = { id: r.id, type: r.type, date: r.date, amount: r.amount, label: r.label, payer: r.payer === side ? 'me' : 'other' };
    if (r.type === 'expense') {
      e.personalMe = side === 'a' ? r.personalA : r.personalB;
      e.personalOther = side === 'a' ? r.personalB : r.personalA;
      e.myPct = side === 'a' ? r.pctA : 100 - r.pctA;
    }
    return e;
  }

  /* shared : le modèle « Entre nous » ; sync : la synchronisation personnelle (pour le compte connecté) ; vault : le coffre. */
  function GroupSync(shared, sync, vault, nowMs) {
    var clock = nowMs || function () { return Date.now(); };
    var keys = {};          // clés déjà dérivées, par groupe et phrase (en mémoire seulement)
    var busy = false;

    function ready() { return sync.info().signedIn; }

    function keyFor(link) {
      var id = link.groupId + '|' + link.pass + '|' + link.check;
      if (keys[id]) return Promise.resolve({ ok: true, key: keys[id] });
      return vault.openGroup(link.pass, link.check).then(function (r) {
        if (r.ok) keys[id] = r.key;
        return r;
      });
    }
    function fail(r) { return { status: 'error', error: r.error, detail: r.detail }; }

    /* ---------------- Créer, rejoindre, arrêter ---------------- */
    /* Partager une personne existante. Renvoie { status: 'created', code } : le code d'invitation à donner à l'autre
     * personne, avec la phrase secrète (par un autre canal). */
    function create(personId, pass) {
      var p = shared.person(personId);
      if (!p) return Promise.resolve({ status: 'error', error: 'no-person' });
      if (p.link) return Promise.resolve({ status: 'error', error: 'already-linked' });
      if (!ready()) return Promise.resolve({ status: 'not-signed-in' });
      if (String(pass || '').length < MIN_PASS) return Promise.resolve({ status: 'error', error: 'short-passphrase' });
      return vault.openGroup(pass, null).then(function (g) {
        if (!g.ok) return fail(g);
        return sync.cloud.rpc('carnet_create_group', { p_check: g.check }).then(function (r) {
          if (!r.ok) return fail(r);
          var d = r.data || {};
          if (typeof d.group_id !== 'string' || typeof d.invite_code !== 'string') return { status: 'error', error: 'server' };
          shared.setLink(personId, { groupId: d.group_id, side: 'a', pass: pass, check: g.check, code: d.invite_code, known: [] });
          return syncPerson(personId).then(function (s) { return s.status === 'error' ? s : { status: 'created', code: d.invite_code }; });
        });
      });
    }

    /* Rejoindre avec le code reçu et la phrase commune. target : { personId } (une personne existante non liée)
     * ou { name } (une nouvelle personne). Si la phrase est mauvaise, rien ne change ici. */
    function join(code, pass, target) {
      if (!ready()) return Promise.resolve({ status: 'not-signed-in' });
      code = String(code || '').trim();
      if (!/^[A-Za-z0-9]{16,64}$/.test(code)) return Promise.resolve({ status: 'error', error: 'invalid-code' });
      if (String(pass || '').length < MIN_PASS) return Promise.resolve({ status: 'error', error: 'short-passphrase' });
      var existing = target && target.personId ? shared.person(target.personId) : null;
      if (target && target.personId && !existing) return Promise.resolve({ status: 'error', error: 'no-person' });
      if (existing && existing.link) return Promise.resolve({ status: 'error', error: 'already-linked' });
      if (!existing && !String((target && target.name) || '').trim()) return Promise.resolve({ status: 'error', error: 'name-empty' });
      if (!existing && shared.people().some(function (x) { return x.name.toLowerCase() === String(target.name).trim().toLowerCase(); })) {
        return Promise.resolve({ status: 'error', error: 'name-duplicate' });
      }
      return sync.cloud.rpc('carnet_join_group', { p_code: code }).then(function (r) {
        if (!r.ok) return fail(r);
        var d = r.data || {};
        if (typeof d.group_id !== 'string' || (d.side !== 'a' && d.side !== 'b') || typeof d.check !== 'string') return { status: 'error', error: 'server' };
        return vault.openGroup(pass, d.check).then(function (g) {
          if (!g.ok) return fail(g);
          var pid = existing ? existing.id : null;
          if (!pid) {
            var added = shared.addPerson(target.name);
            if (!added.ok) return { status: 'error', error: added.error };
            pid = added.person.id;
          }
          shared.setLink(pid, { groupId: d.group_id, side: d.side, pass: pass, check: d.check, known: [] });
          return syncPerson(pid).then(function (s) { return s.status === 'error' ? s : { status: 'joined', personId: pid }; });
        });
      });
    }

    /* Arrête le partage de CET côté : les lignes restent ici, rien n'est supprimé en ligne ni chez l'autre personne. */
    function unlink(personId) { return shared.setLink(personId, null); }

    /* ---------------- Synchronisation d'une personne ---------------- */
    function syncPerson(personId) {
      var link = shared.link(personId);
      if (!link) return Promise.resolve({ status: 'not-linked' });
      if (!ready()) return Promise.resolve({ status: 'not-signed-in' });
      var cloud = sync.cloud;
      return keyFor(link).then(function (k) {
        if (!k.ok) return fail(k);
        return cloud.groupPull(link.groupId).then(function (pulled) {
          if (!pulled.ok) return fail(pulled);
          var known = {}; link.known.forEach(function (i) { known[i] = true; });
          var remote = {}, tomb = {};
          pulled.rows.forEach(function (r) { if (r.deleted) tomb[r.entry_id] = true; else remote[r.entry_id] = r.blob; });
          var local = shared.entries(personId), localIds = {};
          local.forEach(function (e) { localIds[e.id] = e; });

          var toPush = local.filter(function (e) { return !known[e.id] && !remote[e.id] && !tomb[e.id]; });
          var toDelete = link.known.filter(function (i) { return !localIds[i] && remote[i] !== undefined; });
          var toDrop = local.filter(function (e) { return known[e.id] && tomb[e.id]; }).map(function (e) { return e.id; });
          var toTake = Object.keys(remote).filter(function (i) { return !known[i] && !localIds[i]; });

          return Promise.all(toPush.map(function (e) {
            return vault.seal(k.key, JSON.stringify(toRemote(e, link.side))).then(function (b) { return { entry_id: e.id, blob: b }; });
          })).then(function (rows) {
            return Promise.all(toTake.map(function (i) {
              return vault.unseal(k.key, remote[i]).then(function (u) {
                if (!u.ok) return null;
                try { var r = JSON.parse(u.text); r.id = i; return fromRemote(r, link.side); } catch (e) { return null; }
              });
            })).then(function (taken) {
              return cloud.groupPush(link.groupId, rows).then(function (pr) {
                if (!pr.ok) return fail(pr);
                return cloud.groupDelete(link.groupId, toDelete).then(function (dr) {
                  if (!dr.ok) return fail(dr);
                  shared.dropEntries(toDrop);
                  var valid = taken.filter(Boolean);
                  shared.importEntries(personId, valid);
                  /* Lignes que cet appareil sait désormais être en ligne : tout ce qui est ici et en ligne (actif). */
                  var nowKnown = {};
                  shared.entries(personId).forEach(function (e) { if (remote[e.id] !== undefined || rows.some(function (r) { return r.entry_id === e.id; })) nowKnown[e.id] = true; });
                  var current = shared.link(personId);
                  if (current && current.groupId === link.groupId) {
                    current.known = Object.keys(nowKnown).sort();
                    var changed = toPush.length + toDelete.length + toDrop.length + valid.length;
                    if (changed || !current.lastSyncAt) current.lastSyncAt = new Date(clock()).toISOString();
                    shared.setLink(personId, current);
                  }
                  return { status: toPush.length + toDelete.length + toDrop.length + valid.length ? 'synced' : 'uptodate',
                    sent: toPush.length, removedOnline: toDelete.length, received: valid.length, removedHere: toDrop.length };
                });
              });
            });
          });
        });
      });
    }

    /* Synchronise toutes les personnes partagées, l'une après l'autre. Renvoie { status, results: [{ personId, ... }] }. */
    function syncAll() {
      if (busy) return Promise.resolve({ status: 'busy', results: [] });
      var linked = shared.people().filter(function (p) { return p.link; });
      if (!linked.length) return Promise.resolve({ status: 'nothing', results: [] });
      if (!ready()) return Promise.resolve({ status: 'not-signed-in', results: [] });
      busy = true;
      var results = [];
      return linked.reduce(function (chain, p) {
        return chain.then(function () {
          return syncPerson(p.id).then(function (r) { r.personId = p.id; results.push(r); });
        });
      }, Promise.resolve()).then(function () {
        busy = false;
        var err = results.filter(function (r) { return r.status === 'error'; })[0];
        return { status: err ? 'error' : results.some(function (r) { return r.status === 'synced'; }) ? 'synced' : 'uptodate', error: err && err.error, detail: err && err.detail, results: results };
      }, function () { busy = false; return { status: 'error', error: 'unexpected', results: results }; });
    }

    return { create: create, join: join, unlink: unlink, syncPerson: syncPerson, syncAll: syncAll, toRemote: toRemote, fromRemote: fromRemote };
  }

  GroupSync.MIN_PASS = MIN_PASS;
  C.GroupSync = GroupSync;
})(typeof window !== 'undefined' ? window : globalThis);
