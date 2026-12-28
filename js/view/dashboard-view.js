/*
 * VUE · dashboard-view.js  (l'onglet « Tableau de bord » et l'alerte de budgets dans « Mes comptes »)
 *
 * Elle dessine ce qu'on lui donne (render, renderAlerts) et signale les actions au contrôleur (onXxx).
 * Elle ne connaît pas le modèle.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format;
  var $ = D.$, el = D.el;

  function signed(c) { return F.signedCents(c); }

  function DashboardView() {
    var h = {};

    function bind(handlers) {
      h = handlers;
      $('d-year').addEventListener('change', function () { h.onYear(+$('d-year').value); });
      $('d-month').addEventListener('change', function () { h.onMonth($('d-month').value); });
      $('d-bud-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        h.onSetBudget($('d-bud-cat').value, $('d-bud-amount').value);
      });
      $('bud-alerts-go').addEventListener('click', function () { h.onSeeBudgets(); });
    }

    function renderWorth(w) {
      $('d-total').textContent = F.cents(w.total);
      $('d-year-note').textContent = w.current ? '' : 'Patrimoine et courbe : situation au ' + F.date(w.date) + '.';
      $('d-sub').textContent = (w.current ? '' : 'au ' + F.date(w.date) + ' · ') + 'Comptes : ' + F.cents(w.accounts) + ' · Placements : ' + F.cents(w.placements);
      C.Charts.lines($('d-nw-chart'), {
        zoom: true, focus: [1],       // l'échelle suit le patrimoine net ; « comptes seuls » peut sortir du cadre
        labels: w.points.map(function (p) { return F.shortMonth(p.date); }),
        series: [
          { values: w.points.map(function (p) { return p.accounts / 100; }), color: 'var(--s2)', dashed: true },
          { values: w.points.map(function (p) { return p.total / 100; }), color: 'var(--accent)' }
        ],
        tips: w.points.map(function (p) {
          return F.date(p.date) + ' : patrimoine ' + F.cents(p.total) + ' (comptes ' + F.cents(p.accounts) + ', placements ' + F.cents(p.placements) + ')';
        }),
        ariaLabel: 'Évolution du patrimoine net ' + (w.current ? 'sur les 12 derniers mois' : 'sur les 12 mois jusqu\'au ' + F.date(w.date)),
        emptyText: 'Pas encore de données.'
      });
    }

    function renderYear(y) {
      D.setOptions($('d-year'), y.years.map(function (n) { return { value: String(n), label: String(n) }; }), String(y.year));
      $('d-y-income').textContent = F.cents(y.income);
      $('d-y-expense').textContent = F.cents(y.expense);
      var net = $('d-y-net'); net.textContent = signed(y.net); net.className = 'num ' + (y.net >= 0 ? 'pos' : 'neg');
      $('d-y-rate').textContent = y.savingRate === null ? '—' : F.percent(Math.round(y.savingRate * 1000) / 10) + ' %';
      $('d-y-avg').textContent = y.avgExpense ? F.cents(y.avgExpense) : '—';
      var empty = !y.income && !y.expense;
      $('d-y-chart').hidden = empty;
      $('d-y-legend').hidden = empty;
      if (!empty) {
        C.Charts.lines($('d-y-chart'), {
          labels: y.months.map(function (m) { return F.shortMonth(m.month + '-01'); }),
          series: [
            { values: y.months.map(function (m) { return m.expense / 100; }), color: 'var(--s2)' },
            { values: y.months.map(function (m) { return m.income / 100; }), color: 'var(--accent)' }
          ],
          tips: y.months.map(function (m) {
            return F.month(m.month) + ' : revenus ' + F.cents(m.income) + ', dépenses ' + F.cents(m.expense) + ', solde ' + signed(m.net);
          }),
          ariaLabel: 'Revenus et dépenses de chaque mois de ' + y.year
        });
      }
      var ul = $('d-y-cats'); ul.textContent = '';
      if (empty) ul.appendChild(el('li', 'empty', 'Aucune opération en ' + y.year + '.'));
      y.byCategory.forEach(function (c) {
        var li = el('li');
        var name = el('span', '', c.category);
        var amt = el('span', 'num', F.cents(c.amount));
        amt.appendChild(el('span', 'pct', Math.round(c.share * 100) + ' %'));
        var track = el('div', 'track'); var bar = el('span'); bar.style.width = Math.max(2, Math.round(c.share * 100)) + '%'; track.appendChild(bar);
        li.appendChild(name); li.appendChild(amt); li.appendChild(track); ul.appendChild(li);
      });
    }

    /* b : { monthValue, categories: [texte], rows: [{ category, limit, spent, percent, status, remaining, overBy, orphan }], error } */
    function renderBudgets(b) {
      $('d-month').value = b.monthValue;
      D.setOptions($('d-bud-cat'), b.categories.map(function (c) { return { value: c, label: c }; }), $('d-bud-cat').value);
      $('d-bud-err').textContent = b.error || '';
      var ul = $('d-budgets'); ul.textContent = '';
      if (!b.rows.length) ul.appendChild(el('li', 'empty', 'Aucun budget. Fixez un plafond mensuel pour une catégorie (ex. Courses : 400 €) et l\'application vous prévient quand vous approchez de la limite.'));
      b.rows.forEach(function (r) {
        var li = el('li', 'bud');
        var head = el('div', 'bud-head');
        head.appendChild(el('span', 'nm', r.category + (r.orphan ? ' (catégorie supprimée)' : '')));
        head.appendChild(el('span', 'num', F.cents(r.spent) + ' / ' + F.cents(r.limit)));
        var del = el('button', 'btn ghost small', '×'); del.type = 'button'; del.setAttribute('aria-label', 'Supprimer le budget ' + r.category);
        del.addEventListener('click', function () { h.onRemoveBudget(r.category); });
        head.appendChild(del);
        var meter = el('div', 'meter' + (r.status === 'over' ? ' crit' : r.status === 'warn' ? ' warn' : ''));
        meter.setAttribute('role', 'progressbar'); meter.setAttribute('aria-valuemin', '0'); meter.setAttribute('aria-valuemax', '100');
        meter.setAttribute('aria-valuenow', String(Math.min(100, r.percent))); meter.setAttribute('aria-label', 'Budget ' + r.category + ' utilisé');
        var bar = el('span'); bar.style.width = Math.min(100, r.percent) + '%'; meter.appendChild(bar);
        var msg = el('div', 'msg ' + r.status, r.status === 'over' ? 'Dépassé de ' + F.cents(r.overBy) + ' (' + r.percent + ' %)'
          : 'Reste ' + F.cents(r.remaining) + ' (' + r.percent + ' %)' + (r.status === 'warn' ? ' · à surveiller' : ''));
        li.appendChild(head); li.appendChild(meter); li.appendChild(msg); ul.appendChild(li);
      });
    }

    function render(vm) {
      renderWorth(vm.worth);
      renderYear(vm.year);
      renderBudgets(vm.budgets);
      $('tab-dash').classList.toggle('alert', vm.alertCount > 0);
    }

    /* L'alerte de « Mes comptes » : rows = les budgets à surveiller de CE MOIS-CI. */
    function renderAlerts(rows) {
      var box = $('bud-alerts');
      box.hidden = !rows.length;
      if (!rows.length) return;
      var parts = rows.map(function (r) {
        return r.category + ' ' + r.percent + ' %' + (r.status === 'over' ? ' (dépassé de ' + F.cents(r.overBy) + ')' : '');
      });
      $('bud-alerts-text').textContent = 'Budgets à surveiller ce mois-ci : ' + parts.join(' · ') + '.';
    }

    function clearBudgetForm() { $('d-bud-amount').value = ''; $('d-bud-amount').focus(); }

    return { bind: bind, render: render, renderAlerts: renderAlerts, clearBudgetForm: clearBudgetForm };
  }

  C.DashboardView = DashboardView;
})(typeof window !== 'undefined' ? window : globalThis);
