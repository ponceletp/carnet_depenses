/*
 * CONTRÔLEUR · shared-controller.js  (onglet « Entre nous »)
 *
 * Il relie la vue (shared-view.js) à DEUX modèles :
 *   - shared : les personnes et leurs lignes (dépenses, remboursements), avec le calcul « qui doit combien » ;
 *   - ledger : vos comptes. Ce qui vous concerne y est enregistré aussi :
 *       dépense payée par vous  -> dépense du montant TOTAL payé ;
 *       remboursement fait par vous -> dépense (catégorie « Autre ») ;
 *       remboursement reçu          -> revenu (catégorie « Remboursement »).
 *     Une dépense payée par l'autre ne touche pas vos comptes (vous n'avez rien payé).
 * Comme pour les placements : on vérifie d'abord, on crée l'opération du compte, puis la ligne avec son identifiant.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, S = C.Settlement, F = C.Format;

  var MESSAGES = {
    'no-person': 'Choisissez d\'abord une personne.',
    'invalid-type': 'Choisissez le type de ligne.',
    'invalid-payer': 'Choisissez qui a payé.',
    'invalid-date': 'Choisissez une date.',
    'future-date': 'La date ne peut pas être dans le futur.',
    'invalid-amount': 'Entrez un montant valide, par exemple 60,00.',
    'invalid-personal': 'Une part « pour une seule personne » doit être un montant positif, par exemple 10,00, ou être laissée vide.',
    'personal-too-high': 'Les parts « pour une seule personne » dépassent le montant total.',
    'invalid-pct': 'Le pourcentage doit être un nombre entier de 0 à 100.',
    'no-account': 'Ce compte n\'existe plus. Choisissez-en un autre.',
    'name-empty': 'Donnez un nom à la personne.',
    'name-duplicate': 'Cette personne existe déjà.',
    'short-passphrase': 'La phrase secrète commune doit avoir 8 caractères au moins.',
    'mismatch': 'Les deux phrases secrètes sont différentes.',
    'invalid-code': 'Code d\'invitation inconnu ou mal recopié.',
    'group-full': 'Ce décompte a déjà deux personnes : il ne peut plus accueillir personne.',
    'bad-passphrase': 'Phrase secrète commune incorrecte pour ce décompte.',
    'already-linked': 'Cette personne est déjà liée à un décompte partagé.',
    'no-person': 'Cette personne n\'existe plus.',
    'network': 'Pas de connexion au service. Vérifiez votre connexion internet.',
    'auth': 'Connexion expirée : reconnectez-vous dans l\'onglet « Synchro ».',
    'no-table': 'Le service est joignable mais le partage n\'est pas installé : exécutez le script SQL de docs/partage.md.',
    'server': 'Le service a répondu par une erreur. Réessayez dans un moment.',
    'unavailable': 'Le chiffrement n\'est pas disponible ici : ouvrez l\'application en https.',
    'format': 'Les informations du partage sont illisibles.',
    'unexpected': 'Erreur inattendue. Réessayez.',
    'max': 'Vous avez atteint le nombre maximum de personnes (' + C.Shared.MAX_PEOPLE + ').'
  };

  function SharedController(shared, ledger, view, group, sync) {
    var ui = {
      personId: null, type: 'expense', payer: 'me', accountId: null, category: 'Autre',
      date: shared.today(), confirm: false, lastUndo: null,
      shareForm: false, shareError: '', shareMessage: '', shareBusy: false, joinError: '', joinDone: false, timer: null
    };

    function current() {
      var list = shared.people();
      if (!list.some(function (p) { return p.id === ui.personId; })) { ui.personId = list.length ? list[0].id : null; ui.confirm = false; }
      return ui.personId ? shared.person(ui.personId) : null;
    }
    function linked(personId) {
      return shared.entries(personId).filter(function (e) { return e.ledgerItemId && ledger.item(e.ledgerItemId); });
    }

    /* Le formulaire est rempli ligne vide = 0. « 10,5 » -> 1050 ; vide -> 0 ; illisible -> NaN. */
    function cents(text) {
      var t = String(text || '').trim();
      if (t === '') return 0;
      var v = U.parseCents(t, { allowZero: true });
      return v === null ? NaN : v;
    }
    function readFields(raw) {
      var isExp = raw.type === 'expense';
      var f = { personId: ui.personId, type: raw.type, date: raw.date, payer: raw.payer, amount: U.parseCents(raw.amount), label: raw.label };
      if (isExp) {
        f.personalMe = cents(raw.personalMe); f.personalOther = cents(raw.personalOther);
        var p = String(raw.pct).trim() === '' ? S.DEFAULT_PCT : U.parseNumber(raw.pct);
        f.myPct = p;
        if (Number.isNaN(f.personalMe)) f.personalMe = -1;       // refusé par le modèle (invalid-personal)
        if (Number.isNaN(f.personalOther)) f.personalOther = -1;
        if (!Number.isInteger(p)) f.myPct = -1;
      }
      if (f.amount === null) f.amount = 0;
      return f;
    }

    function involvesLedger(type, payer) { return type === 'payment' || payer === 'me'; }

    function renderForm() {
      var p = current();
      var accounts = ledger.accounts();
      var accountId = ui.accountId === '' ? '' : ledger.account(ui.accountId) ? ui.accountId : (accounts[0] ? accounts[0].id : '');
      var showAccount = involvesLedger(ui.type, ui.payer);
      var cats = ledger.categories('expense');
      view.renderForm({
        type: ui.type, payer: ui.payer, otherName: p ? p.name : 'l\'autre',
        accounts: accounts.map(function (a) { return { id: a.id, name: a.name }; }), accountId: accountId,
        categories: cats, category: cats.indexOf(ui.category) >= 0 ? ui.category : 'Autre',
        showAccount: showAccount, showCategory: ui.type === 'expense' && ui.payer === 'me'
      });
    }

    function previewText(raw) {
      var p = current();
      if (!p) return '';
      var f = readFields(raw);
      if (!(f.amount > 0)) return '';
      var name = p.name;
      if (raw.type === 'payment') {
        return (f.payer === 'me' ? 'Vous remboursez ' : name + ' vous rembourse ') + F.cents(f.amount) + '.';
      }
      if (f.personalMe < 0 || f.personalOther < 0 || f.myPct < 0 || f.personalMe + f.personalOther > f.amount) return '';
      var s = S.split(f), e = S.effect(f);
      var txt = 'Partie commune : ' + F.cents(s.shared) + ' (vous ' + F.cents(s.sharedMe) + ', ' + name + ' ' + F.cents(s.sharedOther) + '). ' +
        'Votre part totale : ' + F.cents(s.consumedMe) + ' ; celle de ' + name + ' : ' + F.cents(s.consumedOther) + '. ';
      txt += e > 0 ? name + ' vous devra ' + F.cents(e) + ' de plus.' : e < 0 ? 'Vous devrez ' + F.cents(-e) + ' de plus à ' + name + '.' : 'Aucun effet sur le solde.';
      return txt;
    }

    function rowModel(e, p) {
      var item = e.ledgerItemId ? ledger.item(e.ledgerItemId) : null;
      var acc = item ? ledger.account(item.accountId) : null;
      var eff = S.effect(e), name = p.name;
      var title, detail = F.date(e.date);
      if (e.type === 'payment') {
        title = e.payer === 'me' ? 'Vous remboursez ' + name : name + ' vous rembourse';
      } else {
        title = (e.label || 'Dépense') + ' · payé par ' + (e.payer === 'me' ? 'vous' : name);
        var sp = S.split(e);
        var bits = [];
        if (e.personalMe) bits.push(F.cents(e.personalMe) + ' pour vous seul');
        if (e.personalOther) bits.push(F.cents(e.personalOther) + ' pour ' + name + ' seul');
        if (sp.shared) bits.push(F.cents(sp.shared) + ' partagés (vous ' + e.myPct + ' %)');
        detail += ' · ' + bits.join(', ');
      }
      if (e.type === 'payment' && e.label) detail += ' · ' + e.label;
      if (acc) detail += ' · ' + (item.type === 'income' ? 'crédité sur ' : 'débité de ') + acc.name;
      else if (e.ledgerItemId) detail += ' · mouvement retiré de vos comptes';
      return {
        id: e.id, date: e.date, title: title, detail: detail, amount: e.amount, effect: eff,
        effectText: eff > 0 ? name + ' vous doit ' + F.cents(eff) + ' de plus' : eff < 0 ? 'vous devez ' + F.cents(-eff) + ' de plus' : 'sans effet'
      };
    }

    function timeText(iso) {
      if (!iso) return 'jamais';
      var d = new Date(iso);
      return F.date(iso.slice(0, 10)) + ' à ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }

    function shareModel(p) {
      var l = p.link, signedIn = !!(sync && sync.info().signedIn);
      var m = {
        linked: !!l, canShare: !!group && signedIn, formOpen: ui.shareForm, busy: ui.shareBusy,
        status: l ? (ui.shareBusy ? 'Synchronisation…' : 'Partagé') : 'Non partagé', error: ui.shareError, message: ui.shareMessage, rows: []
      };
      if (l) {
        if (l.code) m.rows.push(['Code d\'invitation', l.code, true]);
        m.rows.push(['Votre côté', l.side === 'a' ? 'A (a créé le partage)' : 'B (a rejoint le partage)']);
        m.rows.push(['Dernière mise à jour', timeText(l.lastSyncAt)]);
        m.rows.push(['Phrase secrète commune', 'enregistrée sur cet appareil et dans vos données']);
      }
      return m;
    }

    function buildViewModel() {
      var p = current();
      var vm = {
        people: shared.people().map(function (x) { return { id: x.id, name: x.name, selected: x.id === ui.personId, shared: !!x.link }; }),
        joinTargets: shared.people().filter(function (x) { return !x.link; }).map(function (x) { return { id: x.id, name: x.name }; }),
        joinError: ui.joinError, joinDone: ui.joinDone, current: null
      };
      ui.joinDone = false;
      if (!p) return vm;
      var rows = shared.entries(p.id);
      vm.current = {
        name: p.name, totals: shared.summary(p.id), count: rows.length,
        confirm: ui.confirm, linked: ui.confirm ? linked(p.id).length : 0,
        rows: rows.map(function (e) { return rowModel(e, p); }),
        share: shareModel(p)
      };
      return vm;
    }

    function render() { renderForm(); view.render(buildViewModel()); }

    function removeLinked(entries) {
      var receipts = [];
      entries.forEach(function (e) {
        if (e.ledgerItemId && ledger.item(e.ledgerItemId)) { var r = ledger.removeItem(e.ledgerItemId); if (r) receipts.push(r); }
      });
      return receipts;
    }

    function remember(raw) {
      ui.type = raw.type; ui.payer = raw.payer; ui.accountId = raw.accountId; ui.category = raw.category || ui.category;
      if (raw.date) ui.date = raw.date;
    }

    var handlers = {
      onFormChange: function (raw) { remember(raw); view.setError(''); renderForm(); view.setPreview(previewText(raw)); },
      onFormInput: function (raw) { view.setPreview(previewText(raw)); },

      onSubmit: function (raw) {
        remember(raw);
        var p = current();
        if (!p) { view.setError(MESSAGES['no-person']); return; }
        var f = readFields(raw);
        var err = shared.checkEntry(f);
        if (err) { view.setError(MESSAGES[err]); return; }
        if (involvesLedger(f.type, f.payer) && raw.accountId) {
          var item;
          if (f.type === 'expense') item = { type: 'expense', category: raw.category, label: (f.label || 'Dépense') + ' · avec ' + p.name };
          else if (f.payer === 'me') item = { type: 'expense', category: 'Autre', label: 'Remboursement à ' + p.name };
          else item = { type: 'income', category: 'Remboursement', label: 'Remboursement de ' + p.name };
          item.date = f.date; item.amount = f.amount; item.accountId = raw.accountId;
          var res = ledger.addItem(item);
          if (!res.ok) { view.setError(MESSAGES[res.error] || MESSAGES['invalid-amount']); return; }
          f.ledgerItemId = res.item.id;
        }
        shared.addEntry(f);
        view.setError(''); view.setPreview('');
        view.afterAdded();
      },

      onSelectPerson: function (id) { ui.personId = id; ui.confirm = false; render(); },

      onAddPerson: function (name) {
        var res = shared.addPerson(name);
        if (!res.ok) { view.setPersonError(MESSAGES[res.error]); return; }
        view.setPersonError(''); view.afterPersonAdded();
        ui.personId = res.person.id; ui.confirm = false;
        render();
      },

      onRemovePerson: function () { ui.confirm = true; render(); },
      onRemovePersonCancel: function () { ui.confirm = false; render(); },
      onRemovePersonConfirm: function () {
        var p = current();
        ui.confirm = false;
        if (!p) return;
        var ledgerReceipts = removeLinked(shared.entries(p.id));
        var receipt = shared.removePerson(p.id);
        if (!receipt) return;
        ui.lastUndo = { shared: receipt, ledger: ledgerReceipts };
        view.showToast(p.name + ' supprimé(e)' + (ledgerReceipts.length ? ', avec ' + ledgerReceipts.length + ' mouvement(s) de compte' : ''));
      },

      onDeleteEntry: function (id) {
        var e = shared.entry(id);
        if (!e) return;
        var ledgerReceipts = removeLinked([e]);
        var receipt = shared.removeEntry(id);
        ui.lastUndo = { shared: receipt, ledger: ledgerReceipts };
        view.showToast('Ligne supprimée' + (ledgerReceipts.length ? ' (et retirée de vos comptes)' : ''));
      },

      onUndo: function () {
        var u = ui.lastUndo;
        if (!u) return;
        ui.lastUndo = null;
        u.ledger.slice().reverse().forEach(function (r) { ledger.undo(r); });
        shared.undo(u.shared);
        view.hideToast();
      },

      /* ---- Partage à deux ---- */
      onShareOpen: function () { ui.shareForm = true; ui.shareError = ''; ui.shareMessage = ''; render(); },
      onShareCreate: function (a, b) {
        var p = current();
        if (!p || !group) return;
        if (a !== b) { ui.shareError = MESSAGES.mismatch; render(); return; }
        ui.shareBusy = true; ui.shareError = ''; ui.shareMessage = ''; render();
        group.create(p.id, a).then(function (r) {
          ui.shareBusy = false;
          if (r.status === 'created') {
            ui.shareForm = false; view.clearShareSecrets();
            ui.shareMessage = 'Partage créé. Donnez à ' + p.name + ' le code d\'invitation ci-dessus ET la phrase secrète commune (par deux moyens différents si possible).';
          } else ui.shareError = failText(r);
          render();
        });
      },
      onShareRefresh: function () { runGroupSync(true); },
      onShareStop: function () {
        var p = current();
        if (!p) return;
        group.unlink(p.id);
        ui.shareMessage = 'Partage arrêté sur cet appareil : les lignes sont conservées, rien n\'est supprimé en ligne.'; ui.shareError = ''; ui.shareForm = false;
        render();
      },
      onJoin: function (f) {
        if (!group) return;
        ui.joinError = ''; render();
        group.join(f.code, f.pass, f.personId ? { personId: f.personId } : { name: f.name }).then(function (r) {
          if (r.status === 'joined') { ui.personId = r.personId; ui.joinDone = true; ui.shareMessage = 'Décompte partagé rejoint.'; ui.shareError = ''; }
          else ui.joinError = failText(r);
          render();
        });
      },
      onVisible: function () { runGroupSync(false); },
      onTick: function () { runGroupSync(false); },

      /* Prépare un remboursement du solde actuel : le formulaire est rempli, il reste à valider. */
      onSettleUp: function () {
        var p = current();
        if (!p) return;
        var b = shared.summary(p.id).balance;
        if (!b) return;
        ui.type = 'payment'; ui.payer = b > 0 ? 'other' : 'me';
        renderForm();
        view.fillAmount((Math.abs(b) / 100).toFixed(2).replace('.', ','));
      }
    };

    function failText(r) {
      if (r.status === 'not-signed-in') return 'Connectez-vous d\'abord dans l\'onglet « Synchro ».';
      return (MESSAGES[r.error] || MESSAGES.unexpected) + (r.detail ? ' [Détail : ' + r.detail + ']' : '');
    }

    /* Synchronise les décomptes partagés. manual : demandé par le bouton (on affiche le résultat). */
    function runGroupSync(manual) {
      if (!group || !shared.people().some(function (p) { return p.link; })) return Promise.resolve();
      clearTimeout(ui.timer); ui.timer = null;
      ui.shareBusy = true; if (manual) { ui.shareError = ''; ui.shareMessage = ''; } render();
      return group.syncAll().then(function (r) {
        ui.shareBusy = false;
        if (r.status === 'error') ui.shareError = failText(r);
        else if (r.status === 'not-signed-in') { if (manual) ui.shareError = failText(r); }
        else { ui.shareError = ''; if (manual) ui.shareMessage = r.status === 'synced' ? 'Décompte mis à jour.' : 'Tout est à jour.'; }
        render();
      });
    }
    /* Un changement local est envoyé quelques secondes plus tard. */
    function scheduleGroupSync() {
      if (!group) return;
      clearTimeout(ui.timer);
      ui.timer = setTimeout(function () { ui.timer = null; runGroupSync(false); }, 3000);
    }

    function start() {
      view.bind(handlers);
      view.setDates(ui.date, shared.today());
      shared.onChange(function () { render(); scheduleGroupSync(); });
      ledger.onChange(render);
      render();
      if (sync) sync.onChange(render);          // connexion / déconnexion dans l'onglet « Synchro »
      runGroupSync(false);
    }

    return { start: start };
  }

  C.SharedController = SharedController;
})(typeof window !== 'undefined' ? window : globalThis);
