/*
 * CONTRÔLEUR · import-controller.js  (importer un relevé de banque dans « Mes comptes »)
 *
 * Le fichier est lu et analysé par CsvImport ; ce contrôleur garde l'aperçu en mémoire (jamais enregistré),
 * relaie les cases cochées, et n'ajoute les opérations au carnet que quand la personne clique sur « Importer ».
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var CI = C.CsvImport;

  function ImportController(ledger, view) {
    var ui = { rows: null, detect: null, mapping: null, accountId: '', cands: [], rejected: 0, fileName: '', message: '', lastIds: null, truncated: false };

    function categoriesOf() { return { expense: ledger.categories('expense'), income: ledger.categories('income') }; }

    function ensureAccount() {
      var accs = ledger.accounts();
      if (!accs.some(function (a) { return a.id === ui.accountId; })) ui.accountId = accs[0] ? accs[0].id : '';
    }

    /* Relit le fichier avec les colonnes choisies, puis recalcule l'aperçu (types, catégories devinées, doublons). */
    function analyse(keepChecks) {
      var checks = keepChecks ? ui.cands.map(function (c) { return c.checked; }) : null;
      var read = CI.read(ui.rows, ui.mapping);
      ui.rejected = read.rejected;
      var prepared = CI.prepare(read.items, ledger.items(), ui.accountId, categoriesOf());
      ui.cands = prepared.map(function (p, i) { p.checked = checks && i < checks.length ? checks[i] : !p.dup; return p; });
    }

    function selected() { return ui.cands.filter(function (c) { return c.checked; }).length; }

    function render() {
      ensureAccount();
      var cats = categoriesOf();
      var dups = ui.cands.filter(function (c) { return c.dup; }).length;
      var info = '';
      if (ui.rows) {
        info = ui.fileName + ' : ' + ui.cands.length + ' opération(s) lue(s)' + (dups ? ', dont ' + dups + ' déjà présente(s) ou probablement déjà saisie(s) (décochées)' : '') +
          (ui.rejected ? ' · ' + ui.rejected + ' ligne(s) ignorée(s) (date ou montant illisible)' : '') + (ui.truncated ? ' · fichier tronqué à 5000 lignes' : '') + '.';
        if (!ui.cands.length) info += ' Vérifiez les colonnes ci-dessous.';
      }
      view.render({
        open: !!ui.rows, accounts: ledger.accounts().map(function (a) { return { id: a.id, name: a.name }; }), accountId: ui.accountId,
        headers: ui.detect ? ui.detect.headers : [], mapping: ui.mapping || { invert: false }, info: info,
        rows: ui.cands.map(function (c) {
          return { date: c.date, label: c.label, amount: c.type === 'expense' ? -c.amount : c.amount, type: c.type, categories: cats[c.type], category: c.category, checked: c.checked, dup: c.dup };
        }),
        selected: selected(), message: ui.message, canUndo: !!ui.lastIds
      });
      view.setSummary(ui.rows ? 'Aperçu en cours' : 'Fichier CSV de votre banque');
    }

    function start() {
      view.bind({
        onFile: function (text, name) {
          var parsed = CI.parse(text);
          ui.message = ''; ui.lastIds = null;
          if (!parsed.rows.length) { ui.rows = null; ui.message = 'Ce fichier est vide ou illisible. Choisissez un fichier CSV exporté par votre banque.'; render(); return; }
          ui.rows = parsed.rows; ui.truncated = parsed.truncated; ui.fileName = name;
          ui.detect = CI.detect(parsed.rows);
          ui.mapping = Object.assign({ headerRow: ui.detect.headerRow, invert: false }, ui.detect.columns);
          ensureAccount(); analyse(false); render();
        },
        onFileError: function () { ui.message = 'Impossible de lire ce fichier.'; render(); },
        onAccount: function (id) { ui.accountId = id; if (ui.rows) analyse(false); render(); },
        onMapping: function (m) { ui.mapping = Object.assign({ headerRow: ui.detect.headerRow }, m); analyse(false); render(); },
        onToggle: function (i, on) { if (ui.cands[i]) ui.cands[i].checked = on; view.setSelected(selected()); },
        onCategory: function (i, cat) { if (ui.cands[i]) ui.cands[i].category = cat; },
        onCheck: function (mode) {
          ui.cands.forEach(function (c) { c.checked = mode === 'all' ? true : mode === 'none' ? false : !c.dup; });
          render();
        },
        onImport: function () {
          ensureAccount();
          var chosen = ui.cands.filter(function (c) { return c.checked; });
          if (!chosen.length || !ui.accountId) return;
          var res = ledger.addMany(chosen.map(function (c) {
            return { type: c.type, date: c.date, amount: c.amount, accountId: ui.accountId, category: c.category, label: c.label };
          }));
          ui.lastIds = res.added.map(function (x) { return x.id; });
          ui.message = res.added.length + ' opération(s) ajoutée(s) à « ' + ledger.account(ui.accountId).name + ' »' + (res.skipped ? ' (' + res.skipped + ' refusée(s))' : '') + '. Vous pouvez encore les corriger dans la liste des opérations.';
          ui.rows = null; ui.cands = []; ui.detect = null; view.resetFile();
          render();
        },
        onUndo: function () {
          if (!ui.lastIds) return;
          var n = ledger.removeMany(ui.lastIds);
          ui.lastIds = null; ui.message = 'Import annulé : ' + n + ' opération(s) retirée(s).';
          render();
        }
      });
      ledger.onChange(function () { if (!ui.rows) return; /* l'aperçu garde ses cases ; seuls les comptes/catégories ont pu changer */ ensureAccount(); analyse(true); render(); });
      render();
    }

    return { start: start };
  }

  C.ImportController = ImportController;
})(typeof window !== 'undefined' ? window : globalThis);
