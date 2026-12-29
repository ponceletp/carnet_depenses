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
    'invalid-opening': 'Entrez un solde valide, par exemple 1250,00.',
    'cat-empty': 'Donnez un nom à la catégorie.',
    'cat-duplicate': 'Une catégorie porte déjà ce nom.',
    'cat-max': 'Vous ne pouvez pas créer plus de 20 catégories de ce type.',
    'linked': 'Cette opération vient de « Placements » ou « Entre nous » : modifiez-la là-bas.',
    'refund-target': 'La dépense choisie n\'existe plus.',
    'refund-too-big': 'Ce remboursement dépasse ce qu\'il reste à rembourser sur cette dépense.',
    'below-refunds': 'Cette dépense a déjà des remboursements plus élevés que ce nouveau montant.',
    'group-empty': 'Donnez un nom au groupe.',
    'group-duplicate': 'Un groupe porte déjà ce nom.',
    'no-group': 'Ce groupe n\'existe plus.',
    'no-item': 'Cette opération n\'existe plus.'
  };

  var SEARCH_MAX = 300;

  function BudgetController(ledger, view, backup, isLinked, onCategoryRenamed, receipts, reminder, isSynced) {
    isLinked = isLinked || function () { return false; };
    reminder = reminder || { status: function () { return { due: false, days: 0, never: true }; }, get: function () { return { lastBackup: null, every: 30 }; }, touch: function () {}, markBackup: function () {}, snooze: function () {}, setEvery: function () { return true; }, onChange: function () {} };
    isSynced = isSynced || function () { return false; };
    receipts = receipts || { has: function () { return false; }, put: function () { return Promise.resolve(); }, remove: function () { return Promise.resolve(); }, get: function () { return Promise.resolve(null); }, ready: function () { return Promise.resolve(); }, purge: function () { return Promise.resolve(0); }, onChange: function () {} };
    /* État de l'écran (pas des données : celles-ci vivent dans le modèle). */
    var displayStore = C.Storage && C.Storage.local ? C.Storage.local('carnet-affichage-v1') : null;
    var saved = displayStore ? displayStore.read() : null;
    var ui = {
      search: '',
      display: saved && saved.display === 'chart' ? 'chart' : 'list',   // « Liste » ou « Graphique du mois » (mémorisé)
      month: U.ym(new Date()),
      filterCategory: '',
      filterAccount: '',
      formType: 'expense',
      editingId: null, editRaw: '', editError: '', focusEdit: false,
      confirmId: null,
      editItemId: null,                           // opération en cours de correction (le formulaire « Nouvelle opération » sert à la modifier)
      catEdit: null, catEditError: '', catConfirm: null,
      lastUndo: null,
      openGroups: {}, renamingGroup: null, renameRaw: '', renameError: ''
    };

    /* ---------------- Préparer les données pour la vue ---------------- */
    /* Dépenses qu'un remboursement peut viser : les plus récentes d'abord, avec ce qu'il reste à rembourser. */
    function refundOptions() {
      if (ui.formType !== 'income') return [];
      var F = C.Format;
      var groupsOpt = ledger.groups().map(function (g) {
        var all = ledger.groupItems(g.id), rest = ledger.refundable('g:' + g.id, ui.editItemId);
        var total = all.reduce(function (s, i) { return s + i.amount; }, 0);
        return { id: 'g:' + g.id, rest: rest, label: 'Groupe « ' + g.name + ' » · ' + F.cents(total) + (rest < total ? ' (reste ' + F.cents(rest) + ')' : '') };
      }).filter(function (g) { return g.rest > 0; });
      var items = ledger.items().filter(function (x) { return x.type === 'expense'; })
        .map(function (x) { return { x: x, rest: ledger.refundable(x.id, ui.editItemId) }; })
        .filter(function (r) { return r.rest > 0; })
        .sort(function (a, b) { return a.x.date < b.x.date ? 1 : a.x.date > b.x.date ? -1 : 0; })
        .slice(0, 200)
        .map(function (r) {
          return { id: r.x.id, rest: r.rest, label: F.date(r.x.date) + ' · ' + (r.x.label || r.x.cat) + ' · ' + F.cents(r.x.amount) + (r.rest < r.x.amount ? ' (reste ' + F.cents(r.rest) + ')' : '') };
        });
      return groupsOpt.concat(items);
    }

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

    /* Les catégories à soi, avec leur emploi et l'état (modifier / confirmer la suppression). */
    function categoryGroups() {
      var mine = ledger.customCategories();
      return [{ type: 'expense', label: 'Dépenses' }, { type: 'income', label: 'Revenus' }].map(function (g) {
        return {
          type: g.type, label: g.label,
          items: mine[g.type].map(function (name) {
            var editing = ui.catEdit && ui.catEdit.type === g.type && ui.catEdit.name === name;
            var confirming = ui.catConfirm && ui.catConfirm.type === g.type && ui.catConfirm.name === name;
            return {
              name: name, usage: ledger.categoryUsage(g.type, name),
              fallback: g.type === 'income' ? 'Autre revenu' : 'Autre',
              mode: editing ? 'edit' : confirming ? 'confirm' : 'view',
              raw: editing ? ui.catEdit.raw : name, error: editing ? ui.catEditError : ''
            };
          })
        };
      });
    }

    function rowOf(x) {
      var from = ledger.account(x.accountId), to = x.toAccountId ? ledger.account(x.toAccountId) : null;
      return {
        id: x.id, date: x.date, label: x.label, category: x.cat, type: x.type, amount: x.amount, example: !!x.ex,
        note: x.note || '', hasPhoto: receipts.has(x.id), planned: ledger.isPlanned(x), check: !!x.check,
        fromName: from ? from.name : null, toName: to ? to.name : null,
        refundOfLabel: ledger.refundLabel(x), refundOfGroup: !!(x.refundOf && x.refundOf.slice(0, 2) === 'g:' && ledger.isLinkedRefund(x)),
        refunded: x.type === 'expense' ? ledger.refundedAmount(x.id) : 0,
        groupId: x.groupId || '', groupName: x.groupId && ledger.group(x.groupId) ? ledger.group(x.groupId).name : '',
        editable: !Ledger.isInvestment(x) && !isLinked(x.id)
      };
    }

    /* Dans la liste d'un mois (pas dans une recherche) : les dépenses d'un même groupe sont réunies en une ligne, à la place de la plus récente. */
    function withGroups(rows) {
      var out = [], seen = {};
      rows.forEach(function (x) {
        var g = x.groupId && x.groupName ? ledger.group(x.groupId) : null;
        if (!g) { out.push(x); return; }
        var block = seen[g.id];
        if (!block) {
          var all = ledger.groupItems(g.id);
          var months = {}; all.forEach(function (i) { months[i.date.slice(0, 7)] = true; });
          block = seen[g.id] = {
            group: true, id: g.id, name: g.name, date: x.date, items: [], total: 0, count: 0,
            grandTotal: all.reduce(function (s, i) { return s + ledger.netAmount(i); }, 0), refunded: all.reduce(function (s, i) { return s + (i.amount - ledger.netAmount(i)); }, 0), allCount: all.length, spread: Object.keys(months).length > 1,
            open: !!ui.openGroups[g.id], renaming: ui.renamingGroup === g.id, renameRaw: ui.renameRaw, renameError: ui.renameError
          };
          out.push(block);
        }
        block.items.push(x); block.count++; block.total += ledger.netAmount(ledger.item(x.id));
      });
      return out;
    }

    function buildViewModel() {
      var summary = ledger.summary(ui.month);
      var stats = ledger.accountStats(ui.month);
      var search = { active: false, count: 0, expense: 0, income: 0, truncated: false };
      var rows, searching = !!(C.Search && ui.search.trim());
      if (searching) {
        /* Recherche : tous les mois ; les filtres compte et catégorie s'appliquent encore. */
        var found = C.Search.run(ledger.items().filter(function (x) {
          return (!ui.filterCategory || x.cat === ui.filterCategory) && (!ui.filterAccount || x.accountId === ui.filterAccount || x.toAccountId === ui.filterAccount);
        }), ui.search, { accountName: function (id) { var a = ledger.account(id); return a ? a.name : ''; }, netAmount: ledger.netAmount, isLinkedRefund: ledger.isLinkedRefund });
        search = { active: found.active, count: found.count, expense: found.expense, income: found.income, truncated: found.count > SEARCH_MAX };
        rows = found.items.slice(0, SEARCH_MAX);
      } else rows = ledger.itemsForMonth(ui.month, { category: ui.filterCategory, accountId: ui.filterAccount });
      var planned = ledger.upcoming().filter(function (x) {
        return (!ui.filterCategory || x.cat === ui.filterCategory) && (!ui.filterAccount || x.accountId === ui.filterAccount || x.toAccountId === ui.filterAccount);
      });
      var plannedExpense = planned.filter(Ledger.isExpense).reduce(function (s, x) { return s + x.amount; }, 0);
      var plannedIncome = planned.filter(Ledger.isIncome).reduce(function (s, x) { return s + x.amount; }, 0);
      var today = U.todayISO();
      var hasData = ledger.items().some(function (x) { return !x.ex; });
      reminder.touch(today, hasData);
      var rem = reminder.status(today, { hasData: hasData, synced: isSynced() });

      return {
        display: ui.display,
        search: search,
        checkCount: ledger.items().filter(function (x) { return x.check; }).length,
        reminder: { due: rem.due, days: rem.days, never: rem.never, every: reminder.get().every, last: reminder.get().lastBackup },
        dayBars: ui.display === 'chart' && !search.active ? dayBars(rows.filter(function (x) { return !ledger.isPlanned(x); })) : [],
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
              balance: s.balance, forecast: s.forecast, monthIncome: s.monthIncome, monthExpense: s.monthExpense,
              mode: ui.editingId === a.id ? 'edit' : ui.confirmId === a.id ? 'confirm' : 'view',
              edit: { raw: ui.editRaw, error: ui.editError },
              confirm: ledger.relatedCount(a.id)
            };
          })
        },
        bars: summary.byCategory,
        cats: categoryGroups(),
        rows: searching ? rows.map(rowOf) : withGroups(rows.map(rowOf)),
        upcoming: { count: planned.length, expense: plannedExpense, income: plannedIncome, rows: planned.map(rowOf) },
        rowsEmpty: rows.length ? null : search.active ? 'search' : (ledger.itemsForMonth(ui.month).length ? 'filters' : 'month')
      };
    }

    function renderForm() {
      if (ui.editItemId && !ledger.item(ui.editItemId)) ui.editItemId = null;
      view.renderForm({ type: ui.formType, categories: ledger.categories(ui.formType), accounts: accountOptions(), editing: !!ui.editItemId, refunds: refundOptions(), groups: ledger.groups() });
      syncTransferTarget();
    }

    function renderFilters() {
      /* Un filtre sur un compte supprimé n'a plus de sens : on l'abandonne. */
      if (ui.filterAccount && !ledger.account(ui.filterAccount)) ui.filterAccount = '';
      if (ui.filterCategory && ledger.categories('expense').concat(ledger.categories('income'), [Ledger.TRANSFER_CATEGORY, Ledger.INVEST_CATEGORY]).indexOf(ui.filterCategory) < 0) ui.filterCategory = '';
      view.renderFilters({
        groups: [
          { label: 'Dépenses', categories: ledger.categories('expense') },
          { label: 'Revenus', categories: ledger.categories('income') },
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
      view.showFutureHint(ledger.today());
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

    /* Enregistre, remplace ou retire la photo de l'opération ; dit à l'écran si l'appareil la refuse. */
    function savePhoto(id, raw) {
      var job = raw.photo ? receipts.put(id, raw.photo) : raw.removePhoto ? receipts.remove(id) : null;
      if (job) job.catch(function () { ui.lastUndo = null; view.showToast('La photo n\'a pas pu être enregistrée (place insuffisante sur l\'appareil ?). L\'opération, elle, est bien enregistrée.', true); });
    }

    var handlers = {
      onMonthShift: function (delta) { ui.month = U.shiftMonth(ui.month, delta); render(); },

      onTypeChange: function (type) { ui.formType = type; renderForm(); },
      onFromChange: function () { syncTransferTarget(); },

      onEditItem: function (id) {
        var x = ledger.item(id);
        if (!x) return;
        if (Ledger.isInvestment(x) || isLinked(id)) { view.setItemError(MESSAGES.linked); return; }
        ui.editItemId = id; ui.formType = x.type;
        render();
        view.setItemError('');
        view.fillItemForm({
          date: x.date, amount: U.centsText(x.amount), accountId: x.accountId, toAccountId: x.toAccountId || '',
          category: x.type === 'transfer' ? '' : x.cat, label: x.label, note: x.note || '', hasPhoto: receipts.has(x.id), check: !!x.check, refundOf: x.refundOf || '', groupId: x.groupId || ''
        });
      },
      onToggleGroup: function (id) { ui.openGroups[id] = !ui.openGroups[id]; render(); },
      onGroupRename: function (id) { ui.renamingGroup = id; ui.renameError = ''; var g = id ? ledger.group(id) : null; ui.renameRaw = g ? g.name : ''; render(); },
      onGroupRenameSave: function (id, raw) {
        var res = ledger.renameGroup(id, raw);
        if (!res.ok) { ui.renameRaw = raw; ui.renameError = MESSAGES[res.error]; render(); return; }
        ui.renamingGroup = null; ui.renameError = ''; render();
      },
      onGroupDissolve: function (id) {
        if (ledger.removeGroup(id)) { delete ui.openGroups[id]; view.showToast('Groupe dissous : ses dépenses sont conservées.', true); }
      },
      onCancelEdit: function () {
        ui.editItemId = null; view.setItemError(''); view.resetItemForm(); render();
      },

      onCategoryAdd: function (type, name) {
        var res = ledger.addCategory(type, name);
        if (!res.ok) { view.setCategoryError(MESSAGES[res.error]); return; }
        view.setCategoryError(''); view.afterCategoryAdded();
      },
      onCategoryEdit: function (type, name) { ui.catEdit = { type: type, name: name, raw: name }; ui.catEditError = ''; ui.catConfirm = null; render(); },
      onCategoryEditCancel: function () { ui.catEdit = null; ui.catEditError = ''; render(); },
      onCategoryEditSave: function (type, name, raw) {
        var res = ledger.renameCategory(type, name, raw);
        if (!res.ok) { ui.catEdit.raw = raw; ui.catEditError = MESSAGES[res.error]; render(); return; }
        if (ui.filterCategory === name) ui.filterCategory = res.name;
        if (type === 'expense' && onCategoryRenamed) onCategoryRenamed(name, res.name);   // son budget la suit
        ui.catEdit = null; ui.catEditError = ''; render();
      },
      onCategoryDelete: function (type, name) { ui.catConfirm = { type: type, name: name }; ui.catEdit = null; render(); },
      onCategoryDeleteCancel: function () { ui.catConfirm = null; render(); },
      onCategoryDeleteConfirm: function (type, name) {
        ui.catConfirm = null;
        ledger.removeCategory(type, name);
        render();
      },

      onSubmitItem: function (raw) {
        if (raw.type === 'expense' && raw.groupId === '__new') {   // nouveau groupe créé à la volée
          var made = ledger.addGroup(raw.groupNew);
          if (!made.ok) { view.setItemError(MESSAGES[made.error]); return; }
          raw.groupId = made.group.id;
          view.selectGroup(made.group.id);
        }
        if (ui.editItemId) {
          var upd = ledger.updateItem(ui.editItemId, {
            date: raw.date, amount: U.parseCents(raw.amount),
            accountId: raw.accountId, toAccountId: raw.toAccountId, category: raw.category, label: raw.label, note: raw.note, check: raw.check, refundOf: raw.refundOf, groupId: raw.groupId
          });
          if (!upd.ok) { view.setItemError(MESSAGES[upd.error]); return; }
          view.setItemError('');
          savePhoto(ui.editItemId, raw);
          ui.editItemId = null; ui.month = raw.date.slice(0, 7);
          view.resetItemForm();
          render();
          return;
        }
        var res = ledger.addItem({
          type: raw.type, date: raw.date, amount: U.parseCents(raw.amount),
          accountId: raw.accountId, toAccountId: raw.toAccountId, category: raw.category, label: raw.label, note: raw.note, check: raw.check, refundOf: raw.refundOf, groupId: raw.groupId
        });
        if (!res.ok) { view.setItemError(MESSAGES[res.error]); return; }
        view.setItemError('');
        savePhoto(res.item.id, raw);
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

      onShowPhoto: function (id) { receipts.get(id).then(function (blob) { if (blob) view.showPhoto(id, blob); }); },
      onDeletePhoto: function (id) { receipts.remove(id).then(function () { view.hidePhoto(); }); },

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
      onBackupDone: function () { reminder.markBackup(U.todayISO()); render(); },
      onBackupLater: function () { reminder.snooze(U.todayISO()); render(); },
      onBackupEvery: function (n) { reminder.setEvery(n); render(); },
      onToggleCheck: function (id, on) { ledger.setItemCheck(id, on); },
      onDateInput: function () { view.showFutureHint(ledger.today()); },
      onSearch: function (text) { ui.search = String(text || '').slice(0, 100); render(); },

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
      receipts.onChange(render);             // une photo ajoutée ou retirée aussi
      receipts.ready().then(function () {
        render();
        return receipts.purge(ledger.items().map(function (x) { return x.id; }));   // photos d'opérations disparues
      });
      render();
    }

    return { start: start, currentMonth: function () { return ui.month; } };
  }

  C.BudgetController = BudgetController;
})(typeof window !== 'undefined' ? window : globalThis);
