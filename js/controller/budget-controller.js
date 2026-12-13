/*
 * CONTRÔLEUR · budget-controller.js  (l'onglet « Mes comptes »)
 *
 * Le chef d'orchestre. Il fait trois choses :
 *   1. ÉCOUTE la vue : quand l'utilisateur agit, la vue appelle une de ses fonctions onXxx ;
 *   2. DÉCIDE : il transforme le texte tapé en nombres, demande au modèle d'agir, et traduit les refus du modèle en phrases ;
 *   3. REDESSINE : quand le modèle prévient d'un changement, il prépare les données et les donne à la vue.
 *
 * Il garde aussi l'état purement « d'écran » qui n'a pas sa place dans le modèle : le mois affiché,
 * les filtres, quel compte est en cours de modification ou de suppression, et la dernière suppression annulable.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, Ledger = C.Ledger;

  /* Les refus du modèle (codes) traduits en phrases pour l'utilisateur. */
  var MESSAGES = {
    'no-account': 'Créez d\'abord un compte pour y enregistrer l\'opération.',
    'invalid-date': 'Choisissez une date.',
    'invalid-amount': 'Entrez un montant valide, par exemple 12,50.',
    'need-two-accounts': 'Il faut au moins deux comptes pour faire un transfert.',
    'same-account': 'Choisissez deux comptes différents.',
    'name-empty': 'Donnez un nom au compte.',
    'name-duplicate': 'Un compte porte déjà ce nom.',
    'invalid-opening': 'Entrez un solde valide, par exemple 1250,00.'
  };

  function BudgetController(ledger, view, backup) {
    /* État de l'écran (pas des données : celles-ci vivent dans le modèle). */
    var displayStore = C.Storage && C.Storage.local ? C.Storage.local('carnet-affichage-v1') : null;
    var saved = displayStore ? displayStore.read() : null;
    var ui = {
      display: saved && saved.display === 'chart' ? 'chart' : 'list',   // « Liste » ou « Graphique du mois » (mémorisé)
      month: U.ym(new Date()),
      filterCategory: '',
      filterAccount: '',
      formType: 'expense',
      editingId: null, editRaw: '', editError: '', focusEdit: false,
      confirmId: null,
      lastUndo: null
    };

    /* ---------------- Préparer les données pour la vue ---------------- */
    function accountOptions() {
      return ledger.accounts().map(function (a) { return { id: a.id, name: a.name }; });
    }

    /* Texte de la sauvegarde : COMPLÈTE si le modèle de sauvegarde est fourni, sinon « Mes comptes » seulement. */
    function backupText() { return backup ? backup.exportText() : ledger.exportJSON(); }

    /* Dépenses de chaque jour du mois affiché (filtres respectés) : une barre par jour. */
    function dayBars(rows) {
      var parts = ui.month.split('-'), days = new Date(+parts[0], +parts[1], 0).getDate();
      var totals = [];
      for (var d = 0; d < days; d++) totals.push(0);
      rows.forEach(function (x) {
        if (x.type !== 'expense') return;
        var day = parseInt(String(x.date).slice(8, 10), 10);
        if (day >= 1 && day <= days) totals[day - 1] += x.amount;
      });
      if (!totals.some(function (t) { return t > 0; })) return [];
      return totals.map(function (t, i) {
        return { label: String(i + 1), a: t / 100, b: 0, tip: (i + 1) + ' ' + C.Format.month(ui.month) + ' : ' + C.Format.cents(t) };
      });
    }

    function buildViewModel() {
      var summary = ledger.summary(ui.month);
      var stats = ledger.accountStats(ui.month);
      var rows = ledger.itemsForMonth(ui.month, { category: ui.filterCategory, accountId: ui.filterAccount });

      return {
        display: ui.display,
        dayBars: ui.display === 'chart' ? dayBars(rows) : [],
        monthLabel: C.Format.month(ui.month),
        hasExamples: ledger.hasExamples(),
        backup: backupText(),
        focusEdit: ui.focusEdit,
        summary: summary,
        accounts: {
          total: stats.total,
          list: stats.list.map(function (s) {
            var a = s.account;
            return {
              id: a.id, name: a.name, example: !!a.ex, opening: a.opening,
              balance: s.balance, monthIncome: s.monthIncome, monthExpense: s.monthExpense,
              mode: ui.editingId === a.id ? 'edit' : ui.confirmId === a.id ? 'confirm' : 'view',
              edit: { raw: ui.editRaw, error: ui.editError },
              confirm: ledger.relatedCount(a.id)
            };
          })
        },
        bars: summary.byCategory,
        rows: rows.map(function (x) {
          var from = ledger.account(x.accountId), to = x.toAccountId ? ledger.account(x.toAccountId) : null;
          return {
            id: x.id, date: x.date, label: x.label, category: x.cat, type: x.type, amount: x.amount, example: !!x.ex,
            fromName: from ? from.name : null, toName: to ? to.name : null
          };
        }),
        rowsEmpty: rows.length ? null : (ledger.itemsForMonth(ui.month).length ? 'filters' : 'month')
      };
    }

    function renderForm() {
      view.renderForm({ type: ui.formType, categories: Ledger.categoriesFor(ui.formType), accounts: accountOptions() });
      syncTransferTarget();
    }

    function renderFilters() {
      /* Un filtre sur un compte supprimé n'a plus de sens : on l'abandonne. */
      if (ui.filterAccount && !ledger.account(ui.filterAccount)) ui.filterAccount = '';
      view.renderFilters({
        groups: [
          { label: 'Dépenses', categories: Ledger.EXPENSE_CATEGORIES },
          { label: 'Revenus', categories: Ledger.INCOME_CATEGORIES },
          { label: 'Transferts', categories: [Ledger.TRANSFER_CATEGORY] },
          { label: 'Placements', categories: [Ledger.INVEST_CATEGORY] }
        ],
        accounts: accountOptions(),
        category: ui.filterCategory,
        accountId: ui.filterAccount
      });
    }

    function render() {
      renderForm();
      renderFilters();                 // avant la construction du modèle de vue : il peut corriger le filtre de compte
      view.render(buildViewModel());
      ui.focusEdit = false;
    }

    /* Pour un transfert, le compte d'arrivée proposé doit différer du compte de départ. */
    function syncTransferTarget() {
      var f = view.readItemForm();
      var accounts = ledger.accounts();
      if (!accounts.length) return;
      var preferred = ledger.account(f.toAccountId) && f.toAccountId !== f.accountId ? f.toAccountId : null;
      if (!preferred) {
        var other = accounts.filter(function (a) { return a.id !== f.accountId; })[0];
        preferred = other ? other.id : f.accountId;
      }
      view.setTransferTarget(preferred);
    }

    /* ---------------- Ce que la vue peut demander ---------------- */
    function removedToast(receipt) {
      if (receipt.kind === 'account') {
        return receipt.items.length ? 'Compte supprimé avec ses ' + receipt.items.length + ' opération(s)' : 'Compte supprimé';
      }
      var t = receipt.item.type;
      return t === 'income' ? 'Revenu supprimé' : t === 'transfer' ? 'Transfert supprimé'
        : t === 'invest' || t === 'divest' ? 'Mouvement de placement supprimé (le placement garde sa ligne)' : 'Dépense supprimée';
    }

    function deleteAccount(id) {
      ui.confirmId = null;
      if (ui.editingId === id) ui.editingId = null;
      var receipt = ledger.removeAccount(id);
      if (!receipt) return;
      ui.lastUndo = receipt;
      view.showToast(removedToast(receipt));
    }

    var handlers = {
      onMonthShift: function (delta) { ui.month = U.shiftMonth(ui.month, delta); render(); },

      onTypeChange: function (type) { ui.formType = type; renderForm(); },
      onFromChange: function () { syncTransferTarget(); },

      onSubmitItem: function (raw) {
        var res = ledger.addItem({
          type: raw.type, date: raw.date, amount: U.parseCents(raw.amount),
          accountId: raw.accountId, toAccountId: raw.toAccountId, category: raw.category, label: raw.label
        });
        if (!res.ok) { view.setItemError(MESSAGES[res.error]); return; }
        view.setItemError('');
        ui.month = raw.date.slice(0, 7);       // on affiche le mois où l'opération vient d'être classée
        view.afterItemAdded();
        render();
      },

      onSubmitAccount: function (raw) {
        var opening = raw.opening.trim() === '' ? 0 : U.parseCents(raw.opening, { signed: true, allowZero: true });
        var res = ledger.addAccount(raw.name, opening);
        if (!res.ok) { view.setAccountError(MESSAGES[res.error]); return; }
        view.setAccountError('');
        view.afterAccountAdded();
      },

      onBudgetChange: function (raw) {
        var text = raw.trim();
        if (text === '') { ledger.setBudget(0); return; }
        var cents = U.parseCents(text);
        if (cents !== null) ledger.setBudget(cents);
        else render();                         // texte invalide : on remet la valeur enregistrée
      },

      onDisplayChange: function (value) {
        ui.display = value === 'chart' ? 'chart' : 'list';
        if (displayStore) displayStore.write({ display: ui.display });
        render();
      },
      onFilterCategory: function (value) { ui.filterCategory = value; render(); },
      onFilterAccount: function (value) { ui.filterAccount = value; render(); },

      onDeleteItem: function (id) {
        var receipt = ledger.removeItem(id);
        if (!receipt) return;
        ui.lastUndo = receipt;
        view.showToast(removedToast(receipt));
      },

      onAccountEdit: function (id) {
        var a = ledger.account(id);
        if (!a) return;
        ui.editingId = id; ui.editRaw = U.centsText(a.opening); ui.editError = ''; ui.confirmId = null; ui.focusEdit = true;
        render();
      },
      onAccountEditSave: function (id, raw) {
        var cents = raw.trim() === '' ? 0 : U.parseCents(raw, { signed: true, allowZero: true });
        if (cents === null) {
          ui.editRaw = raw; ui.editError = 'Montant invalide, par exemple 1250,00.';
          render();
          return;
        }
        ui.editingId = null; ui.editError = '';
        ledger.setOpening(id, cents);
      },
      onAccountEditCancel: function () { ui.editingId = null; ui.editError = ''; render(); },

      onAccountDelete: function (id) {
        if (ledger.relatedCount(id).operations > 0) {   // des opérations disparaîtraient : on demande confirmation
          ui.confirmId = id; ui.editingId = null; render();
        } else {
          deleteAccount(id);
        }
      },
      onAccountDeleteConfirm: function (id) { deleteAccount(id); },
      onAccountDeleteCancel: function () { ui.confirmId = null; render(); },

      onClearExamples: function () { ui.editingId = null; ui.confirmId = null; ledger.clearExamples(); },

      /* La zone de texte est remise à jour quand on l'ouvre, la copie ou la télécharge : d'autres onglets ont pu changer des données. */
      onBackupRefresh: function () { view.setBackupText(backupText()); },

      onRestore: function (text) {
        var kind = backup ? backup.kind(text) : 'ledger';
        if (kind === 'full') {
          var full = backup.importText(text);
          if (!full.ok) {
            view.setDataMessage(full.error === 'too-new'
              ? 'Cette sauvegarde vient d\'une version plus récente de l\'application : mettez l\'application à jour avant de la restaurer.'
              : 'Cette sauvegarde est incomplète ou abîmée : rien n\'a été changé.');
            return;
          }
          view.setDataMessage('Sauvegarde restaurée : rechargement de la page…');
          view.reload();          // chaque partie relit ses données restaurées
          return;
        }
        var res = ledger.importJSON(text);
        if (res.ok) {
          ui.editingId = null; ui.confirmId = null; ui.filterAccount = '';
          render();                            // les anciens états d'écran ne s'appliquent plus aux nouvelles données
        }
        view.setDataMessage(res.ok
          ? 'Données de « Mes comptes » restaurées : ' + res.accounts + ' compte(s), ' + res.operations + ' opération(s). Vos placements n\'ont pas été touchés.'
          : 'Ce texte n\'est pas une sauvegarde valide. Vérifiez qu\'il est complet.');
      },

      onUndo: function () {
        if (!ui.lastUndo) return;
        ledger.undo(ui.lastUndo);
        ui.lastUndo = null;
        view.hideToast();
      }
    };

    /* ---------------- Démarrage ---------------- */
    function start() {
      view.bind(handlers);
      view.setDefaultDate(U.todayISO());
      ledger.onChange(render);               // chaque changement du modèle redessine la page
      render();
    }

    return { start: start, currentMonth: function () { return ui.month; } };
  }

  C.BudgetController = BudgetController;
})(typeof window !== 'undefined' ? window : globalThis);
