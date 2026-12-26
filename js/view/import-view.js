/*
 * VUE · import-view.js  (le bloc « Importer un relevé de banque » de l'onglet « Mes comptes »)
 *
 * Elle lit le fichier choisi (sur l'appareil, rien n'est envoyé nulle part), dessine l'aperçu et signale les actions au contrôleur.
 * Elle ne connaît pas le modèle.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format;
  var $ = D.$, el = D.el;
  var MAX_SHOWN = 1500;

  /* Les banques exportent en UTF-8 ou en Windows-1252 (accents) : on essaie le premier, sinon le second. */
  function decode(buffer) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
    catch (e) { return new TextDecoder('windows-1252').decode(buffer); }
  }

  function ImportView() {
    var h = {};
    var COLS = [['date', 'imp-c-date'], ['amount', 'imp-c-amount'], ['credit', 'imp-c-credit'], ['debit', 'imp-c-debit'], ['label', 'imp-c-label'], ['label2', 'imp-c-label2']];

    function readMapping() {
      var m = { invert: $('imp-invert').checked };
      COLS.forEach(function (c) { m[c[0]] = +$(c[1]).value; });
      return m;
    }

    function bind(handlers) {
      h = handlers;
      $('imp-file').addEventListener('change', function () {
        var f = $('imp-file').files && $('imp-file').files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () { h.onFile(decode(reader.result), f.name); };
        reader.onerror = function () { h.onFileError(); };
        reader.readAsArrayBuffer(f);
      });
      $('imp-acc').addEventListener('change', function () { h.onAccount($('imp-acc').value); });
      COLS.forEach(function (c) { $(c[1]).addEventListener('change', function () { h.onMapping(readMapping()); }); });
      $('imp-invert').addEventListener('change', function () { h.onMapping(readMapping()); });
      $('imp-all').addEventListener('click', function () { h.onCheck('all'); });
      $('imp-none').addEventListener('click', function () { h.onCheck('none'); });
      $('imp-new').addEventListener('click', function () { h.onCheck('new'); });
      $('imp-go').addEventListener('click', function () { h.onImport(); });
      $('imp-undo').addEventListener('click', function () { h.onUndo(); });
    }

    function fillColumn(id, headers, value, none) {
      var opts = [{ value: '-1', label: none }].concat(headers.map(function (t, i) { return { value: String(i), label: (t || '—').slice(0, 40) }; }));
      D.setOptions($(id), opts, String(value));
    }

    /*
     * vm : { open, accounts: [{ id, name }], accountId, headers, mapping: { date, amount, credit, debit, label, label2, invert },
     *        info, rows: [{ date, label, amount (centimes, signé), type, categories, category, checked, dup }], selected, message, canUndo }
     */
    function render(vm) {
      $('imp-step2').hidden = !vm.open;
      D.setOptions($('imp-acc'), vm.accounts.length ? vm.accounts.map(function (a) { return { value: a.id, label: a.name }; }) : [{ value: '', label: 'Aucun compte' }], vm.accountId);
      $('imp-msg').textContent = vm.message || '';
      $('imp-undo').hidden = !vm.canUndo;
      if (!vm.open) return;
      fillColumn('imp-c-date', vm.headers, vm.mapping.date, 'Introuvable');
      fillColumn('imp-c-amount', vm.headers, vm.mapping.amount, 'Aucune (voir Débit / Crédit)');
      fillColumn('imp-c-credit', vm.headers, vm.mapping.credit, 'Aucune');
      fillColumn('imp-c-debit', vm.headers, vm.mapping.debit, 'Aucune');
      fillColumn('imp-c-label', vm.headers, vm.mapping.label, 'Aucune');
      fillColumn('imp-c-label2', vm.headers, vm.mapping.label2, 'Aucune');
      $('imp-invert').checked = !!vm.mapping.invert;
      $('imp-info').textContent = vm.info;
      var ul = $('imp-list'); ul.textContent = '';
      vm.rows.slice(0, MAX_SHOWN).forEach(function (r, i) {
        var li = el('li', 'imp-row' + (r.dup ? ' dup' : ''));
        var cb = el('input'); cb.type = 'checkbox'; cb.checked = r.checked;
        cb.setAttribute('aria-label', 'Importer : ' + r.label);
        cb.addEventListener('change', function () { h.onToggle(i, cb.checked); });
        var main = el('div', 'imp-main');
        main.appendChild(el('span', 'imp-label', r.label || '(sans libellé)'));
        var sub = el('span', 'imp-sub', F.date(r.date) + (r.dup === 'same' ? ' · déjà dans votre carnet' : r.dup === 'maybe' ? ' · même date et même montant qu\'une opération existante' : ''));
        main.appendChild(sub);
        var amt = el('span', 'num imp-amt' + (r.amount > 0 ? ' pos' : ''), F.signedCents(r.amount));
        var sel = el('select'); sel.setAttribute('aria-label', 'Catégorie : ' + r.label);
        D.setOptions(sel, r.categories.map(function (c) { return { value: c, label: c }; }), r.category);
        sel.addEventListener('change', function () { h.onCategory(i, sel.value); });
        li.appendChild(cb); li.appendChild(main); li.appendChild(amt); li.appendChild(sel);
        ul.appendChild(li);
      });
      if (vm.rows.length > MAX_SHOWN) ul.appendChild(el('li', 'note', 'Seules les ' + MAX_SHOWN + ' premières lignes sont affichées. Importez par morceaux (par période) si le fichier est plus long.'));
      setSelected(vm.selected);
    }

    function setSelected(n) {
      $('imp-go').disabled = n === 0;
      $('imp-go').textContent = n === 0 ? 'Rien à importer' : 'Importer ' + n + ' opération' + (n > 1 ? 's' : '');
    }
    function resetFile() { $('imp-file').value = ''; }
    function setSummary(text) { $('imp-sum').textContent = text; }

    return { bind: bind, render: render, setSelected: setSelected, resetFile: resetFile, setSummary: setSummary };
  }

  C.ImportView = ImportView;
})(typeof window !== 'undefined' ? window : globalThis);
