/*
 * CONTRÔLEUR · tracking-controller.js  (onglet « Placements », partie « Mes placements réels »)
 *
 * Il relie la vue (tracking-view.js) à DEUX modèles :
 *   - holdings : vos placements et leur historique (versements, retraits, relevés) ;
 *   - ledger   : vos comptes. Un versement DÉBITE le compte choisi, un retrait le CRÉDITE.
 * C'est lui, et lui seul, qui fait le lien entre les deux : les modèles ne se connaissent pas.
 *
 * Pour qu'un versement ne soit jamais enregistré à moitié, il vérifie d'abord la ligne (holdings.checkEntry),
 * crée ensuite l'opération dans le compte, puis la ligne du placement avec l'identifiant de cette opération.
 *
 * État de l'écran gardé ici : date du résumé, type et placement choisis dans le formulaire, filtre de l'historique,
 * placement en attente de confirmation de suppression, dernière suppression annulable.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;

  var MESSAGES = {
    'no-holding': 'Ajoutez d\'abord un placement, puis choisissez-le.',
    'invalid-type': 'Choisissez le type d\'opération.',
    'invalid-date': 'Choisissez une date.',
    'future-date': 'La date ne peut pas être dans le futur.',
    'invalid-amount': 'Entrez un montant valide, par exemple 100,00.',
    'invalid-value': 'Entrez la valeur du placement, par exemple 5250,00 (0 est accepté).',
    'invalid-shares': 'Nombre de parts invalide : un nombre positif, par exemple 4,25, ou laissez vide.',
    'shares-not-allowed': 'Un relevé de valeur n\'a pas de nombre de parts.',
    'invalid-account-amount': 'Montant du compte invalide : un nombre positif, par exemple 1010,00, ou laissez vide.',
    'account-amount-not-allowed': 'Un relevé de valeur ne touche à aucun compte.',
    'no-item': 'L\'opération du compte n\'existe plus.',
    'no-entry': 'Cette opération n\'existe plus.',
    'no-account': 'Ce compte n\'existe plus. Choisissez-en un autre.',
    'invalid-kind': 'Type de placement inconnu.',
    'invalid-lock': 'Date de blocage invalide.',
    'name-empty': 'Donnez un nom au placement.',
    'name-duplicate': 'Un placement porte déjà ce nom.',
    'max': 'Vous avez atteint le nombre maximum de placements (' + C.Holdings.MAX_HOLDINGS + ').'
  };

  function TrackingController(holdings, ledger, view) {
    var ui = {
      date: holdings.today(),          // date du résumé
      formType: 'deposit',
      formHolding: '',
      formAccount: null,               // null = le premier compte
      filter: '',
      range: 'all',                    // période du graphique d'évolution : 'all', '3', '6', '12', '24' (mois) ou 'y2025' (année)
      confirmId: null,
      holdingEdit: null,               // { id, kind, lockedUntil, error } : placement dont on modifie le type
      sharesEdit: null,                // { id, raw, error } : ligne dont on modifie le nombre de parts
      amountEdit: null,                // { id, raw, error } : ligne dont on modifie le montant prélevé du compte
      lastUndo: null
    };

    /* « 4,25 » -> 4.25 ; vide -> null ; texte invalide -> NaN (refusé ensuite par le modèle). */
    function readShares(text) {
      var t = String(text || '').trim();
      return t === '' ? null : U.parseNumber(t);
    }

    /* ---------------- Préparer les données pour la vue ---------------- */
    function renderForm() {
      var list = holdings.holdings();
      if (!list.some(function (x) { return x.id === ui.formHolding; })) ui.formHolding = list.length ? list[0].id : '';
      var accounts = ledger.accounts();
      var accountId = ui.formAccount === '' ? '' : ledger.account(ui.formAccount) ? ui.formAccount : (accounts[0] ? accounts[0].id : '');
      view.renderForm({
        type: ui.formType,
        holdings: list.map(function (x) { return { id: x.id, name: x.name }; }), holdingId: ui.formHolding,
        accounts: accounts.map(function (a) { return { id: a.id, name: a.name }; }), accountId: accountId
      });
    }

    /* Combien de lignes d'un placement sont reliées à une opération encore présente dans les comptes. */
    function linkedItems(holdingId) {
      return holdings.entries(holdingId).filter(function (e) { return e.ledgerItemId && ledger.item(e.ledgerItemId); });
    }

    function buildViewModel() {
      var all = holdings.series(ui.date);
      var years = [];
      all.forEach(function (p) { var y = p.date.slice(0, 4); if (years.indexOf(y) < 0) years.push(y); });
      var options = [{ value: 'all', label: 'Tout' }, { value: '3', label: '3 derniers mois' }, { value: '6', label: '6 derniers mois' }, { value: '12', label: '12 derniers mois' }, { value: '24', label: '2 dernières années' }]
        .concat(years.slice().reverse().map(function (y) { return { value: 'y' + y, label: 'Année ' + y }; }));
      if (!options.some(function (o) { return o.value === ui.range; })) ui.range = 'all';
      var chartPoints = { points: C.Tracking.window(all, ui.range), range: ui.range, options: options };
      var s = holdings.summary(ui.date, true);   // seulement les placements affichés
      /* Le choix « Placements affichés » (menu de l'évolution) vaut aussi pour les cartes, la répartition et l'historique. */
      var visible = {};
      holdings.holdings().forEach(function (x) { if (!x.chartHidden) visible[x.id] = true; });
      if (ui.filter && (!holdings.holding(ui.filter) || !visible[ui.filter])) ui.filter = '';
      var rows = holdings.entries(ui.filter).filter(function (e) { return visible[e.holdingId]; });
      return {
        date: s.date,
        hasHoldings: holdings.holdings().length > 0,
        real: holdings.realGain(),
        kinds: C.Holdings.KINDS,
        pick: holdings.holdings().map(function (x) { return { id: x.id, name: x.name, kind: x.kind || '', shown: !x.chartHidden }; }),
        chartHiddenNames: holdings.holdings().filter(function (x) { return x.chartHidden; }).map(function (x) { return x.name; }),
        total: s.total,
        monthly: holdings.monthlyGain(ui.date, holdings.avgMonths(), true),
        annual: s.annual,
        hiddenCount: holdings.holdings().filter(function (x) { return x.chartHidden; }).length,
        cards: s.list.map(function (x) {
          var flows = holdings.entries(x.holding.id).filter(function (e) { return e.type !== 'value'; });
          return {
            id: x.holding.id, name: x.holding.name, position: x.position, annual: x.annual, share: x.share, count: x.count,
            usesShares: flows.some(function (e) { return e.shares; }),
            kind: x.holding.kind || '', lockedUntil: x.holding.lockedUntil || '',
            locked: !!x.holding.lockedUntil && x.holding.lockedUntil > holdings.today(),
            chartHidden: !!x.holding.chartHidden,
            edit: ui.holdingEdit && ui.holdingEdit.id === x.holding.id ? ui.holdingEdit : null,
            confirm: ui.confirmId === x.holding.id, linked: ui.confirmId === x.holding.id ? linkedItems(x.holding.id).length : 0
          };
        }),
        points: chartPoints.points, range: chartPoints.range, rangeOptions: chartPoints.options,
        filter: { holdings: holdings.holdings().filter(function (x) { return visible[x.id]; }), selected: ui.filter },
        rows: rows.map(function (e) {
          var item = e.ledgerItemId ? ledger.item(e.ledgerItemId) : null;
          var acc = item ? ledger.account(item.accountId) : null;
          var h = holdings.holding(e.holdingId);
          return {
            id: e.id, date: e.date, type: e.type, amount: e.amount, holdingName: h ? h.name : '?',
            accountName: acc ? acc.name : null, linkLost: !!e.ledgerItemId && !item,
            shares: e.shares || null, price: e.shares ? e.amount / e.shares : null,
            accountAmount: e.accountAmount || null,
            fees: e.accountAmount ? (e.type === 'deposit' ? e.accountAmount - e.amount : e.amount - e.accountAmount) : 0,
            check: !!e.check,
            canEditAccount: !!item && e.type !== 'value',
            amountEdit: ui.amountEdit && ui.amountEdit.id === e.id ? ui.amountEdit : null,
            sharesEdit: ui.sharesEdit && ui.sharesEdit.id === e.id ? ui.sharesEdit : null
          };
        }),
        checkCount: holdings.entries().filter(function (e) { return e.check; }).length,
        rowsEmpty: rows.length ? null : ui.filter ? 'filter' : 'none'
      };
    }

    function render() {
      renderForm();
      view.render(buildViewModel());
    }

    /* ---------------- Suppressions (avec « Annuler ») ----------------
     * Un reçu combiné : celui du modèle des placements, plus ceux des opérations retirées des comptes. */
    function removeLinked(entries) {
      var receipts = [];
      entries.forEach(function (e) {
        if (e.ledgerItemId && ledger.item(e.ledgerItemId)) {
          var r = ledger.removeItem(e.ledgerItemId);
          if (r) receipts.push(r);
        }
      });
      return receipts;
    }

    var handlers = {
      onTypeChange: function (type) {
        ui.formType = type;
        view.setEntryError('');
        renderForm();
      },

      onPickHolding: function (id) { ui.formHolding = id; renderForm(); },

      onSubmitEntry: function (raw) {
        ui.formType = raw.type; ui.formHolding = raw.holdingId; ui.formAccount = raw.accountId;
        var isValue = raw.type === 'value';
        var amount = U.parseCents(raw.amount, { allowZero: isValue });
        var fields = { holdingId: raw.holdingId, type: raw.type, date: raw.date, amount: amount, check: !!raw.check };
        if (!isValue) {
          fields.shares = readShares(raw.shares);
          var typed = String(raw.accountAmount || '').trim();
          fields.accountAmount = typed === '' ? null : U.parseCents(typed);
          if (typed !== '' && !(Number.isInteger(fields.accountAmount) && fields.accountAmount > 0)) {
            view.setEntryError(MESSAGES['invalid-account-amount']); return;       // texte illisible : on refuse au lieu de l'ignorer
          }
        }
        var err = holdings.checkEntry(fields);
        if (err) { view.setEntryError(MESSAGES[err === 'invalid-amount' && isValue ? 'invalid-value' : err]); return; }

        if (!isValue && raw.accountId) {
          var h = holdings.holding(raw.holdingId);
          var res = ledger.addItem({
            type: raw.type === 'deposit' ? 'invest' : 'divest', date: raw.date, amount: fields.accountAmount || amount, accountId: raw.accountId,
            label: (raw.type === 'deposit' ? 'Versement' : 'Retrait') + ' · ' + h.name
          });
          if (!res.ok) { view.setEntryError(MESSAGES[res.error] || MESSAGES['invalid-amount']); return; }
          fields.ledgerItemId = res.item.id;
        }
        holdings.addEntry(fields);
        view.setEntryError('');
        view.afterEntryAdded();
      },

      onAddHolding: function (raw) {
        var res = holdings.addHolding(raw.name, { kind: raw.kind, lockedUntil: raw.lockedUntil });
        if (!res.ok) { view.setHoldingError(MESSAGES[res.error]); return; }
        view.setHoldingError('');
        ui.formHolding = res.holding.id;     // le nouveau placement est prêt dans le formulaire
        view.afterHoldingAdded();
        render();
      },

      onToggleReal: function (on) { holdings.setRealGain(on); },
      onAvgMonths: function (n) { holdings.setAvgMonths(n); },

      onChartPick: function (ids) { holdings.setChartVisible(ids); },

      onHoldingEdit: function (id) {
        var x = holdings.holding(id);
        if (!x) return;
        ui.holdingEdit = { id: id, kind: x.kind || '', lockedUntil: x.lockedUntil || '', error: '' };
        render();
      },
      onHoldingSave: function (id, raw) {
        var res = holdings.updateHolding(id, raw);
        if (!res.ok) { ui.holdingEdit = { id: id, kind: raw.kind, lockedUntil: raw.lockedUntil, error: MESSAGES[res.error] || '' }; render(); return; }
        ui.holdingEdit = null;
        render();
      },
      onHoldingEditCancel: function () { ui.holdingEdit = null; render(); },

      onRemoveHolding: function (id) {
        if (holdings.entries(id).length) { ui.confirmId = id; render(); return; }
        handlers.onRemoveHoldingConfirm(id);
      },
      onRemoveHoldingCancel: function () { ui.confirmId = null; render(); },
      onRemoveHoldingConfirm: function (id) {
        ui.confirmId = null;
        var entries = holdings.entries(id);
        var ledgerReceipts = removeLinked(entries);
        var receipt = holdings.removeHolding(id);
        if (!receipt) return;
        ui.lastUndo = { holdings: receipt, ledger: ledgerReceipts };
        view.showToast('Placement supprimé' + (ledgerReceipts.length ? ', avec ' + ledgerReceipts.length + ' mouvement(s) de compte' : ''));
      },

      onToggleCheck: function (id, on) { holdings.setEntryCheck(id, on); },

      onDeleteEntry: function (id) {
        var e = holdings.entry(id);
        if (!e) return;
        var ledgerReceipts = removeLinked([e]);
        var receipt = holdings.removeEntry(id);
        ui.lastUndo = { holdings: receipt, ledger: ledgerReceipts };
        view.showToast(e.type === 'value' ? 'Relevé supprimé' : (e.type === 'deposit' ? 'Versement supprimé' : 'Retrait supprimé') +
          (ledgerReceipts.length ? ' (et retiré de vos comptes)' : ''));
      },

      onUndo: function () {
        var u = ui.lastUndo;
        if (!u) return;
        ui.lastUndo = null;
        u.ledger.slice().reverse().forEach(function (r) { ledger.undo(r); });
        holdings.undo(u.holdings);
        view.hideToast();
      },

      onDateChange: function (iso) {
        ui.date = /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso <= holdings.today() ? iso : holdings.today();
        view.setDates(ui.date, null, holdings.today());
        render();
      },

      onRange: function (r) { ui.range = r; render(); },
      onFilter: function (id) { ui.filter = id; render(); },

      /* Corriger le montant réellement prélevé du compte (ou crédité) pour une ligne déjà enregistrée.
       * On change le montant de l'opération du compte ET celui retenu dans la ligne du placement. */
      onAccountAmountEdit: function (id) {
        var e = holdings.entry(id);
        if (!e) return;
        var cur = e.accountAmount || e.amount;
        ui.amountEdit = { id: id, raw: (cur / 100).toFixed(2).replace('.', ','), error: '', focus: true };
        render();
        ui.amountEdit.focus = false;
      },
      onAccountAmountSave: function (id, raw) {
        var e = holdings.entry(id);
        if (!e) return;
        var typed = String(raw || '').trim();
        var amount = typed === '' ? e.amount : U.parseCents(typed);
        function fail(code) { ui.amountEdit = { id: id, raw: raw, error: MESSAGES[code], focus: true }; render(); ui.amountEdit.focus = false; }
        if (!Number.isInteger(amount) || amount <= 0) return fail('invalid-account-amount');
        if (!e.ledgerItemId || !ledger.item(e.ledgerItemId)) return fail('no-item');
        var r1 = ledger.setItemAmount(e.ledgerItemId, amount);
        if (!r1.ok) return fail(r1.error);
        holdings.setAccountAmount(id, amount === e.amount ? null : amount);
        ui.amountEdit = null;
        render();
      },
      onAccountAmountCancel: function () { ui.amountEdit = null; render(); },

      /* Compléter ou corriger le nombre de parts d'une ligne déjà enregistrée. */
      onSharesEdit: function (id) {
        var e = holdings.entry(id);
        if (!e) return;
        ui.sharesEdit = { id: id, raw: e.shares ? String(e.shares).replace('.', ',') : '', error: '', focus: true };
        render();
        ui.sharesEdit.focus = false;
      },
      onSharesSave: function (id, raw) {
        var res = holdings.setShares(id, readShares(raw));
        if (!res.ok) { ui.sharesEdit = { id: id, raw: raw, error: MESSAGES[res.error], focus: true }; render(); ui.sharesEdit.focus = false; return; }
        ui.sharesEdit = null;
        render();
      },
      onSharesCancel: function () { ui.sharesEdit = null; render(); }
    };

    function start() {
      view.bind(handlers);
      view.setDates(ui.date, holdings.today(), holdings.today());
      holdings.onChange(render);
      ledger.onChange(render);       // un compte renommé, supprimé, ou une opération retirée dans « Mes comptes »
      render();
    }

    return { start: start };
  }

  C.TrackingController = TrackingController;
})(typeof window !== 'undefined' ? window : globalThis);
