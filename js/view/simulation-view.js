/*
 * VUE · simulation-view.js  (l'onglet « Simulation immobilière »)
 *
 * Même principe que budget-view.js : elle dessine ce qu'on lui donne et signale les actions au contrôleur.
 * Les phrases (« Au-dessus du seuil... ») sont écrites ici : choisir les mots est un travail de présentation.
 * Les chiffres, eux, viennent tout faits du modèle (loan.js).
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format, U = C.Util;
  var $ = D.$, el = D.el;

  /* Identifiant du champ de saisie pour chaque paramètre. */
  var FIELD_IDS = {
    price: 's-price', works: 's-works', deposit: 's-deposit', regPct: 's-reg', notaryPct: 's-notary', bankFee: 's-bankFee',
    rate: 's-rate', years: 's-years', insurance: 's-insurance', income: 's-income', otherDebt: 's-otherDebt', target: 's-target'
  };

  function SimulationView() {
    var h = {};

    /* ---------------- Champs de saisie ---------------- */
    function readFields() {
      var raw = {};
      Object.keys(FIELD_IDS).forEach(function (k) { raw[k] = $(FIELD_IDS[k]).value; });
      return raw;
    }
    function setFields(values) {
      Object.keys(FIELD_IDS).forEach(function (k) { $(FIELD_IDS[k]).value = U.numberText(values[k]); });
    }
    function setField(key, value) { $(FIELD_IDS[key]).value = U.numberText(value); }
    function readPreset() { return $('s-preset').value; }
    function setPreset(value) { $('s-preset').value = value; }
    function markInvalid(badKeys) {
      Object.keys(FIELD_IDS).forEach(function (k) {
        $(FIELD_IDS[k]).setAttribute('aria-invalid', badKeys.indexOf(k) >= 0 ? 'true' : 'false');
      });
    }
    function setNote(text) { $('s-income-note').textContent = text; }
    function clearScenarioName() { $('sc-name').value = ''; }
    function focusScenarioName() { $('sc-name').focus(); }
    function scrollToTop() { window.scrollTo({ top: 0 }); }

    function bind(handlers) {
      h = handlers;
      Object.keys(FIELD_IDS).forEach(function (k) {
        $(FIELD_IDS[k]).addEventListener('input', function () { h.onFieldInput(k); });
      });
      $('s-preset').addEventListener('change', function () { h.onPresetChange(this.value); });
      $('s-income-fill').addEventListener('click', function () { h.onIncomeFill(); });
      $('sc-form').addEventListener('submit', function (ev) { ev.preventDefault(); h.onScenarioSave($('sc-name').value); });
    }

    /* ---------------- Affichage ----------------
     * vm : { inputs, result, schedule: [{ year, capital, interest, balance }], sensitivity,
     *        scenarios: [{ name, inputs, result }] }                                          */
    function render(vm) {
      renderResults(vm.inputs, vm.result);
      renderSchedule(vm.schedule, vm.result.loan > 0);
      renderSensitivity(vm.sensitivity, vm.result.loan > 0);
      renderScenarios(vm.inputs, vm.result, vm.scenarios);
    }

    function kvRow(dl, label, value, strong) {
      dl.appendChild(el('dt', strong ? 'strong' : '', label));
      dl.appendChild(el('dd', strong ? 'strong' : '', value));
    }

    function renderResults(p, c) {
      $('r-monthly').textContent = F.euros(c.monthly);
      $('r-sub').textContent = c.loan > 0
        ? 'dont ' + F.euros(c.pay) + ' de remboursement et ' + F.euros(p.insurance) + ' d\'assurance, pendant ' + p.years + ' ans'
        : 'Aucun emprunt nécessaire avec cet apport';

      var dl = $('r-kv'); dl.textContent = '';
      kvRow(dl, 'Prix d\'achat', F.euros(p.price));
      if (p.works > 0) kvRow(dl, 'Travaux', F.euros(p.works));
      kvRow(dl, 'Droits d\'enregistrement (' + F.percent(p.regPct) + ' %)', F.euros(c.reg));
      kvRow(dl, 'Notaire, acte, hypothèque (' + F.percent(p.notaryPct) + ' %)', F.euros(c.notary));
      if (p.bankFee > 0) kvRow(dl, 'Frais de dossier bancaire', F.euros(p.bankFee));
      kvRow(dl, 'Coût total de l\'acquisition', F.euros(c.cost), true);
      kvRow(dl, 'Apport personnel', '− ' + F.euros(Math.min(p.deposit, c.cost)));
      kvRow(dl, 'Montant emprunté', F.euros(c.loan), true);
      kvRow(dl, 'Part du prix empruntée', F.percent(c.ltv * 100) + ' %');
      kvRow(dl, 'Intérêts sur la durée', F.euros(c.interest));
      kvRow(dl, 'Assurance sur la durée', F.euros(c.loan > 0 ? c.insTotal : 0));
      kvRow(dl, 'Total remboursé à la banque', F.euros(c.totalPaid), true);

      var notes = $('r-notes'); notes.textContent = '';
      if (c.flags.highLtv) notes.appendChild(el('p', '', 'Vous empruntez plus de 80 % du prix. Les banques proposent souvent un taux plus élevé au-delà de ce seuil : demandez-leur le taux pour votre quotité.'));
      if (c.flags.depositBelowFees) notes.appendChild(el('p', '', 'Votre apport (' + F.eurosRound(p.deposit) + ') est inférieur aux frais d\'acquisition (' + F.eurosRound(c.fees) + '). Certaines banques exigent que ces frais soient couverts par un apport personnel.'));
      if (c.flags.depositAboveCost) notes.appendChild(el('p', '', 'Votre apport dépasse le coût total : le surplus n\'est pas utilisé.'));
      notes.hidden = !notes.firstChild;

      renderDebtRatio(p, c);
    }

    function renderDebtRatio(p, c) {
      var meter = $('dti-meter'), txt = $('dti-text'), sub = $('dti-sub');
      meter.className = 'meter'; txt.className = 'msg num'; sub.className = 'msg num';
      var cap = $('r-cap'); cap.textContent = '';

      if (c.dtiStatus === 'none') {
        meter.firstElementChild.style.width = '0'; meter.setAttribute('aria-valuenow', '0');
        txt.textContent = 'Indiquez vos revenus nets pour voir le taux d\'endettement.';
        sub.textContent = '';
        cap.hidden = true;
        return;
      }
      var rel = Math.min(100, Math.round(c.dti * 100 / p.target * 100));
      meter.firstElementChild.style.width = rel + '%';
      meter.setAttribute('aria-valuenow', String(rel));
      txt.textContent = 'Endettement : ' + F.percent(c.dti * 100) + ' % des revenus (seuil visé : ' + F.percent(p.target) + ' %)';

      if (c.dtiStatus === 'over') {
        meter.classList.add('crit'); sub.classList.add('crit');
        sub.textContent = 'Au-dessus du seuil : mensualités et charges dépassent de ' + F.euros(c.overMonthly) + ' par mois. ' +
          (c.maxMonthly > 0
            ? 'Pour que le crédit soit accordé à ce seuil, il faudrait un apport supplémentaire d\'au moins ' + F.eurosRound(c.extraDeposit) + ', soit ' + F.eurosRound(p.deposit + c.extraDeposit) + ' au total.'
            : 'Vos charges laissent trop peu de marge : le crédit ne serait accordé qu\'avec un apport couvrant tout le coût de l\'achat, soit ' + F.eurosRound(c.cost) + '.');
      } else if (c.dtiStatus === 'near') {
        meter.classList.add('warn'); sub.classList.add('warn');
        sub.textContent = 'Proche du seuil : il reste ' + F.euros(c.marginMonthly) + ' par mois.';
      } else {
        sub.textContent = 'Sous le seuil : il reste ' + F.euros(c.marginMonthly) + ' par mois.';
      }
      cap.appendChild(el('p', 'num', 'Pour rester à ' + F.percent(p.target) + ' % : mensualité maximale de ' + F.euros(c.maxMonthly) +
        ' (assurance déduite), soit un emprunt d\'environ ' + F.eurosRound(c.maxLoan) + ' à ' + F.percent(p.rate) + ' % sur ' + p.years + ' ans.'));
      cap.hidden = false;
    }

    /* ---------------- Graphique et tableau d'amortissement ---------------- */
    /* Le dessin est confié au graphique partagé (charts.js) : ici on prépare seulement ses données. */
    function drawChart(rows) {
      C.Charts.stackedBars($('chart'), {
        emptyText: 'Aucun emprunt nécessaire avec cet apport.',
        ariaLabel: 'Graphique en barres : capital et intérêts remboursés chaque année sur ' + rows.length + ' ans',
        rows: rows.map(function (r) {
          return {
            label: String(r.year), a: r.capital, b: r.interest,
            tip: 'Année ' + r.year + ' : capital ' + F.eurosRound(r.capital) + ', intérêts ' + F.eurosRound(r.interest)
          };
        })
      });
    }

    function renderSchedule(rows) {
      drawChart(rows);
      var t = $('amort'); t.textContent = '';
      var head = el('tr');
      ['Année', 'Capital remboursé', 'Intérêts', 'Capital restant dû'].forEach(function (x) { head.appendChild(el('th', '', x)); });
      var thead = el('thead'); thead.appendChild(head); t.appendChild(thead);
      var tb = el('tbody');
      rows.forEach(function (r) {
        var tr = el('tr');
        tr.appendChild(el('td', '', String(r.year)));
        tr.appendChild(el('td', '', F.eurosRound(r.capital)));
        tr.appendChild(el('td', '', F.eurosRound(r.interest)));
        tr.appendChild(el('td', '', F.eurosRound(r.balance)));
        tb.appendChild(tr);
      });
      t.appendChild(tb);
    }

    /* ---------------- « Et si le taux ou la durée changent ? » ---------------- */
    function renderSensitivity(sens, hasLoan) {
      var t = $('sens'); t.textContent = '';
      if (!hasLoan) { t.appendChild(el('caption', '', 'Aucun emprunt nécessaire avec cet apport.')); return; }
      var thead = el('thead'), hr = el('tr');
      hr.appendChild(el('th', '', 'Durée \\ Taux'));
      sens.rates.forEach(function (r) { hr.appendChild(el('th', '', F.percent(r) + ' %')); });
      thead.appendChild(hr); t.appendChild(thead);
      var tb = el('tbody');
      sens.rows.forEach(function (row) {
        var tr = el('tr');
        tr.appendChild(el('td', '', row.years + ' ans'));
        row.monthly.forEach(function (m, i) {
          tr.appendChild(el('td', row.current && i === sens.currentRate ? 'cur' : '', F.euros(m)));
        });
        tb.appendChild(tr);
      });
      t.appendChild(tb);
    }

    /* ---------------- Scénarios enregistrés ---------------- */
    function renderScenarios(p, c, scenarios) {
      var host = $('sc-wrap'); host.textContent = '';
      var t = el('table', 't num');
      var thead = el('thead'), hr = el('tr');
      ['Scénario', 'Prix', 'Emprunt', 'Taux / durée', 'Mensualité', 'Intérêts', 'Endettement', ''].forEach(function (x) { hr.appendChild(el('th', '', x)); });
      thead.appendChild(hr); t.appendChild(thead);
      var tb = el('tbody');

      function row(name, sp, sc, isCurrent, idx) {
        var tr = el('tr');
        var cls = isCurrent ? 'cur' : '';
        tr.appendChild(el('td', cls, name));
        [F.eurosRound(sp.price), F.eurosRound(sc.loan), F.percent(sp.rate) + ' % / ' + sp.years + ' ans', F.euros(sc.monthly), F.eurosRound(sc.interest),
          sc.dti === null ? '–' : F.percent(sc.dti * 100) + ' %'].forEach(function (v) { tr.appendChild(el('td', cls, v)); });
        var act = el('td', cls);
        if (!isCurrent) {
          var box = el('div', 'sc-actions');
          var open = el('button', 'btn ghost small', 'Rouvrir'); open.type = 'button';
          open.setAttribute('aria-label', 'Rouvrir le scénario ' + name);
          open.addEventListener('click', function () { h.onScenarioOpen(idx); });
          var del = el('button', 'btn danger small', 'Supprimer'); del.type = 'button';
          del.setAttribute('aria-label', 'Supprimer le scénario ' + name);
          del.addEventListener('click', function () { h.onScenarioDelete(idx); });
          box.appendChild(open); box.appendChild(del); act.appendChild(box);
        }
        tr.appendChild(act);
        tb.appendChild(tr);
      }

      row('Simulation en cours', p, c, true, -1);
      scenarios.forEach(function (s, i) { row(s.name, s.inputs, s.result, false, i); });
      t.appendChild(tb);
      host.appendChild(t);
      if (!scenarios.length) host.appendChild(el('p', 'note', 'Aucun scénario enregistré. Réglez une simulation, donnez-lui un nom et enregistrez-la pour la comparer à une autre.'));
    }

    return {
      bind: bind, render: render,
      readFields: readFields, setFields: setFields, setField: setField, readPreset: readPreset, setPreset: setPreset,
      markInvalid: markInvalid, setNote: setNote, clearScenarioName: clearScenarioName, focusScenarioName: focusScenarioName, scrollToTop: scrollToTop
    };
  }

  C.SimulationView = SimulationView;
})(typeof window !== 'undefined' ? window : globalThis);
