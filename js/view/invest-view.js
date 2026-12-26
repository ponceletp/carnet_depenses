/*
 * VUE · invest-view.js  (l'onglet « Placements »)
 *
 * Même principe que les autres vues : elle dessine ce qu'on lui donne et signale les actions au contrôleur.
 * Les phrases sont écrites ici ; les chiffres viennent tout faits du modèle (invest.js).
 *
 * La liste des placements est faite de « cartes » fabriquées à la demande (renderPlacements). On ne les refabrique
 * que lorsqu'on ajoute ou retire un placement, jamais à chaque frappe : sinon le curseur sauterait.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format;
  var $ = D.$, el = D.el;

  var FREQ_LABELS = { 1: 'chaque mois', 3: 'chaque trimestre', 6: 'chaque semestre', 12: 'chaque année' };
  var CARD_FIELDS = ['name', 'mode', 'freq', 'capital', 'monthly', 'rate', 'fees', 'tax'];

  function InvestView() {
    var h = {};

    function fid(id, key) { return 'pl-' + id + '-' + key; }

    /* ---------------- Durée et inflation ---------------- */
    function readGlobal() {
      return { horizon: $('i-horizon').value, unit: $('i-unit').value, inflation: $('i-inflation').value };
    }
    function setGlobal(values) {
      $('i-horizon').value = String(values.horizon);
      $('i-unit').value = values.unit;
      $('i-inflation').value = String(values.inflation).replace('.', ',');
    }
    function markInvalidGlobal(keys) {
      $('i-horizon').setAttribute('aria-invalid', keys.indexOf('horizon') >= 0 ? 'true' : 'false');
      $('i-inflation').setAttribute('aria-invalid', keys.indexOf('inflation') >= 0 ? 'true' : 'false');
    }
    function setNote(text) { $('i-note').textContent = text; }

    function bind(handlers) {
      h = handlers;
      $('i-horizon').addEventListener('input', function () { h.onGlobalInput('horizon'); });
      $('i-unit').addEventListener('change', function () { h.onGlobalInput('unit'); });
      $('i-inflation').addEventListener('input', function () { h.onGlobalInput('inflation'); });
      $('pl-add').addEventListener('click', function () { h.onPlacementAdd(); });
      $('pl-real-add').addEventListener('click', function () {
        h.onRealImport(realChecked(), { monthly: $('pl-real-monthly').checked, rate: $('pl-real-rate').checked });
      });
    }

    /* ---------------- Cartes de placements ---------------- */
    function field(id, key, label, node, full) {
      var l = el('label', 'field' + (full ? ' full' : ''));
      l.id = fid(id, key) + '-field';
      l.appendChild(el('span', '', label));
      node.id = fid(id, key);
      l.appendChild(node);
      return l;
    }
    function textInput(value, cls, mode) {
      var i = el('input', cls || ''); i.type = 'text'; i.value = value;
      if (mode) i.inputMode = mode;
      return i;
    }
    function select(options, value) {
      var s = el('select');
      options.forEach(function (o) { var op = el('option', '', o.label); op.value = o.value; s.appendChild(op); });
      s.value = value;
      return s;
    }

    function card(p) {
      var li = el('li', 'pl');
      var id = p.id;

      var head = el('div', 'pl-head');
      var name = textInput(p.name, '', null); name.maxLength = 40;
      head.appendChild(field(id, 'name', 'Nom du placement', name));
      var rm = el('button', 'btn danger small', 'Retirer'); rm.type = 'button';
      rm.setAttribute('aria-label', 'Retirer le placement ' + p.name);
      rm.addEventListener('click', function () { h.onPlacementRemove(id); });
      head.appendChild(rm);
      li.appendChild(head);

      var grid = el('div', 'grp');
      grid.appendChild(field(id, 'mode', 'Type', select([
        { value: 'capitalisation', label: 'Capitalisation (gains réinvestis)' },
        { value: 'dividendes', label: 'Dividendes (revenus versés)' }
      ], p.mode), true));
      grid.appendChild(field(id, 'freq', 'Versement des dividendes', select(
        [1, 3, 6, 12].map(function (n) { return { value: String(n), label: FREQ_LABELS[n] }; }), String(p.freq)), true));
      grid.appendChild(field(id, 'capital', 'Capital de départ (€)', textInput(String(p.capital).replace('.', ','), 'num', 'decimal')));
      grid.appendChild(field(id, 'monthly', 'Versement mensuel (€)', textInput(String(p.monthly).replace('.', ','), 'num', 'decimal')));
      grid.appendChild(field(id, 'rate', 'Rendement annuel (%)', textInput(String(p.rate).replace('.', ','), 'num', 'decimal')));
      grid.appendChild(field(id, 'fees', 'Frais annuels (%)', textInput(String(p.fees).replace('.', ','), 'num', 'decimal')));
      grid.appendChild(field(id, 'tax', 'Taxe sur les revenus (%)', textInput(String(p.tax).replace('.', ','), 'num', 'decimal'), true));
      li.appendChild(grid);

      CARD_FIELDS.forEach(function (key) {
        var node = $(fid(id, key)) || li.querySelector('#' + fid(id, key));
        var evt = key === 'mode' || key === 'freq' ? 'change' : 'input';
        node.addEventListener(evt, function () { h.onPlacementInput(id, key); });
      });
      return li;
    }

    /* ---------------- Reprise des placements réels ---------------- */
    function realChecked() {
      return Array.prototype.filter.call($('pl-real-list').querySelectorAll('input[type=checkbox]'), function (i) { return i.checked; })
        .map(function (i) { return i.getAttribute('data-id'); });
    }
    /* items : [{ id, name, valueText, detailText }] ; les cases déjà cochées le restent quand la liste est redessinée. */
    function renderReal(items) {
      var keep = realChecked();
      var ul = $('pl-real-list');
      ul.textContent = '';
      $('pl-real-add').disabled = !items.length;
      if (!items.length) { ul.appendChild(el('li', 'note', 'Vous n\'avez pas encore de placement réel (onglet « Mes placements réels »).')); return; }
      items.forEach(function (x) {
        var li = el('li'); var lab = el('label'); var cb = el('input');
        cb.type = 'checkbox'; cb.setAttribute('data-id', x.id); cb.checked = keep.indexOf(x.id) >= 0;
        lab.appendChild(cb); lab.appendChild(el('span', 'nm', x.name)); lab.appendChild(el('span', 'det num', x.detailText));
        li.appendChild(lab); ul.appendChild(li);
      });
    }
    function setRealMessage(text) { $('pl-real-msg').textContent = text; }
    function uncheckReal() { Array.prototype.forEach.call($('pl-real-list').querySelectorAll('input[type=checkbox]'), function (i) { i.checked = false; }); }

    /* list : placements du modèle ; canAdd : le bouton « Ajouter » est-il permis (décidé par le contrôleur) ;
       focusId : placement dont on met le champ « nom » au premier plan. */
    function renderPlacements(list, canAdd, focusId) {
      var ul = $('pl-list');
      ul.textContent = '';
      $('pl-add').disabled = !canAdd;
      if (!list.length) {
        ul.appendChild(el('li', 'empty', 'Aucun placement. Ajoutez-en un pour lancer la simulation.'));
        return;
      }
      list.forEach(function (p) {
        var li = card(p);
        ul.appendChild(li);
      });
      list.forEach(function (p) { setMode(p.id, p.mode); });
      if (focusId) { var n = $(fid(focusId, 'name')); if (n) { n.focus(); n.select(); } }
    }

    /* Le choix « capitalisation / dividendes » change ce que la carte demande (fréquence des versements). */
    function setMode(id, mode) {
      var freq = $(fid(id, 'freq') + '-field');
      if (freq) freq.hidden = mode !== 'dividendes';
      var rate = $(fid(id, 'rate') + '-field');
      if (rate) rate.firstChild.textContent = mode === 'dividendes' ? 'Rendement en dividendes (% par an)' : 'Rendement annuel (%)';
    }

    function readPlacement(id) {
      var raw = {};
      CARD_FIELDS.forEach(function (key) { var n = $(fid(id, key)); raw[key] = n ? n.value : ''; });
      return raw;
    }
    function markInvalid(id, keys) {
      CARD_FIELDS.forEach(function (key) {
        var n = $(fid(id, key));
        if (n) n.setAttribute('aria-invalid', keys.indexOf(key) >= 0 ? 'true' : 'false');
      });
    }

    /* ---------------- Résultats ----------------
     * vm : { horizon: { value, unit }, inflation, result: { items, totals, periods, months } }        */
    function render(vm) {
      var r = vm.result;
      var empty = !r.items.length;
      $('i-results').hidden = empty;
      $('i-evolution').hidden = empty;
      if (empty) return;

      $('i-heading').textContent = 'Résultat après ' + horizonText(vm.horizon);
      renderSummary(r, vm.inflation);
      renderTable(r);
      renderChart(r);
    }

    function horizonText(hz) {
      return hz.unit === 'months' ? hz.value + ' mois' : hz.value + (hz.value === 1 ? ' an' : ' ans');
    }
    function signedRound(v) { return (v > 0 ? '+ ' : v < 0 ? '− ' : '') + F.eurosRound(Math.abs(v)); }
    function kvRow(dl, label, value, strong) {
      dl.appendChild(el('dt', strong ? 'strong' : '', label));
      dl.appendChild(el('dd', strong ? 'strong' : '', value));
    }

    function renderSummary(r, inflation) {
      var t = r.totals;
      $('i-total').textContent = F.eurosRound(t.netValue);
      $('i-sub').textContent = 'pour ' + F.eurosRound(t.invested) + ' versés, soit ' + signedRound(t.gainNet) + ' de gains et revenus nets';

      var dl = $('i-kv'); dl.textContent = '';
      kvRow(dl, 'Total versé', F.eurosRound(t.invested));
      kvRow(dl, 'Gains et revenus nets', signedRound(t.gainNet));
      kvRow(dl, 'Valeur nette à la fin', F.eurosRound(t.netValue), true);
      if (inflation > 0) kvRow(dl, 'En euros d\'aujourd\'hui (inflation de ' + F.percent(inflation) + ' % par an)', F.eurosRound(t.realNetValue));
      var hasDividends = r.items.some(function (i) { return i.placement.mode === 'dividendes'; });
      if (hasDividends) {
        kvRow(dl, 'Dividendes nets déjà versés', F.eurosRound(t.dividendsNet));
        kvRow(dl, 'Revenu annuel des dividendes en fin de période (net)',
          F.eurosRound(t.annualDividendIncomeNet) + ' (environ ' + F.eurosRound(t.annualDividendIncomeNet / 12) + ' par mois)');
      }

      var notes = $('i-notes'); notes.textContent = '';
      if (r.items.some(function (i) { return i.flags.taxOnGains; })) {
        notes.appendChild(el('p', '', 'Pour un placement en capitalisation, la taxe est calculée sur les gains comme si vous vendiez à la fin de la période.'));
      }
      if (t.accruedUnpaid > 0.005) {
        notes.appendChild(el('p', '', 'À la fin de la période, ' + F.eurosRound(t.accruedUnpaid) + ' de dividendes (avant taxe) sont courus mais pas encore versés : ils ne sont pas comptés ci-dessus.'));
      }
      var bad = r.items.filter(function (i) { return i.flags.feesAboveRate; }).map(function (i) { return i.placement.name; });
      if (bad.length) {
        notes.appendChild(el('p', '', 'Les frais dépassent le rendement pour : ' + bad.join(', ') + '. Une capitalisation perd alors de la valeur, et des dividendes ne sont pas versés.'));
      }
      notes.hidden = !notes.firstChild;
    }

    function renderTable(r) {
      var t = $('i-table'); t.textContent = '';
      var thead = el('thead'), hr = el('tr');
      ['Placement', 'Versé', 'Capital à la fin', 'Revenus nets perçus', 'Valeur nette', 'Gain net'].forEach(function (x) { hr.appendChild(el('th', '', x)); });
      thead.appendChild(hr); t.appendChild(thead);
      var tb = el('tbody');
      r.items.forEach(function (i) {
        var s = i.summary, div = i.placement.mode === 'dividendes';
        var tr = el('tr');
        var first = el('td', '', i.placement.name);
        first.appendChild(el('span', 'tag', div ? 'dividendes' : 'capitalisation'));
        tr.appendChild(first);
        tr.appendChild(el('td', '', F.eurosRound(s.invested)));
        tr.appendChild(el('td', '', F.eurosRound(s.capitalEnd)));
        tr.appendChild(el('td', '', div ? F.eurosRound(s.incomeNet) : '–'));
        tr.appendChild(el('td', '', F.eurosRound(s.netValue)));
        tr.appendChild(el('td', '', signedRound(s.gainNet)));
        tb.appendChild(tr);
      });
      if (r.items.length > 1) {
        var tot = el('tr', 'total-row'), tt = r.totals;
        tot.appendChild(el('td', '', 'Total'));
        tot.appendChild(el('td', '', F.eurosRound(tt.invested)));
        tot.appendChild(el('td', '', ''));
        tot.appendChild(el('td', '', ''));
        tot.appendChild(el('td', '', F.eurosRound(tt.netValue)));
        tot.appendChild(el('td', '', signedRound(tt.gainNet)));
        tb.appendChild(tot);
      }
      t.appendChild(tb);
    }

    function renderChart(r) {
      var perMonth = r.periods.length && r.periods[0].unit === 'mois';
      var noun = perMonth ? 'Mois' : 'Année';
      $('i-chart-sub').textContent = perMonth ? 'Un point par mois' : 'Un point par année';
      $('i-periods-title').textContent = 'Tableau ' + (perMonth ? 'mois par mois' : 'année par année');

      C.Charts.stackedBars($('i-chart'), {
        emptyText: '',
        ariaLabel: 'Graphique en barres : montant versé et gains nets, ' + (perMonth ? 'mois par mois' : 'année par année'),
        rows: r.periods.map(function (p) {
          return {
            label: String(p.index),
            a: Math.min(p.invested, p.netValue), b: Math.max(0, p.netValue - p.invested),
            tip: noun + ' ' + p.index + ' : versé ' + F.eurosRound(p.invested) + ', gains et revenus nets ' + signedRound(p.gains) + ', valeur nette ' + F.eurosRound(p.netValue)
          };
        })
      });

      var t = $('i-periods'); t.textContent = '';
      var thead = el('thead'), hr = el('tr');
      [noun, 'Versé', 'Gains et revenus nets', 'Valeur nette'].forEach(function (x) { hr.appendChild(el('th', '', x)); });
      thead.appendChild(hr); t.appendChild(thead);
      var tb = el('tbody');
      r.periods.forEach(function (p) {
        var tr = el('tr');
        tr.appendChild(el('td', '', String(p.index)));
        tr.appendChild(el('td', '', F.eurosRound(p.invested)));
        tr.appendChild(el('td', '', signedRound(p.gains)));
        tr.appendChild(el('td', '', F.eurosRound(p.netValue)));
        tb.appendChild(tr);
      });
      t.appendChild(tb);
    }

    return {
      bind: bind, render: render, renderPlacements: renderPlacements,
      readGlobal: readGlobal, setGlobal: setGlobal, markInvalidGlobal: markInvalidGlobal, setNote: setNote,
      readPlacement: readPlacement, markInvalid: markInvalid, setMode: setMode,
      renderReal: renderReal, setRealMessage: setRealMessage, uncheckReal: uncheckReal
    };
  }

  C.InvestView = InvestView;
})(typeof window !== 'undefined' ? window : globalThis);
