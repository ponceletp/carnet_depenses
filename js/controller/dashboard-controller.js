/*
 * CONTRÔLEUR · dashboard-controller.js  (lien entre le tableau de bord, le carnet, les placements et les budgets)
 *
 * Il ne stocke rien : il demande les chiffres à Dashboard, les passe à la vue, et transmet les budgets saisis à Budgets.
 * Il se remet à jour dès que les comptes, les placements ou les budgets changent.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;

  var MESSAGES = {
    'invalid-amount': 'Montant invalide : entrez un plafond mensuel supérieur à 0 (ex. 400).',
    'cat-empty': 'Choisissez une catégorie.',
    'bud-max': 'Nombre maximum de budgets atteint.'
  };

  function DashboardController(dashboard, budgets, ledger, holdings, view, showDashTab) {
    var ui = { year: +dashboard.today().slice(0, 4), month: dashboard.today().slice(0, 7), error: '' };

    function viewModel() {
      var years = dashboard.years();
      if (years.indexOf(ui.year) < 0) years.push(ui.year);
      var y = dashboard.year(ui.year); y.years = years.sort().reverse();
      var ref = dashboard.yearEndDate(ui.year);   // patrimoine à la fin de l'année choisie (aujourd'hui pour l'année en cours)
      var w = dashboard.netWorth(ref); w.points = dashboard.netWorthSeries(12, ref.slice(0, 7));
      w.current = ref === dashboard.today();
      var rows = dashboard.budgetStatus(ui.month);
      return {
        worth: w, year: y,
        budgets: { monthValue: ui.month, categories: ledger.categories('expense'), rows: rows, error: ui.error },
        alertCount: dashboard.alerts(dashboard.today().slice(0, 7)).length
      };
    }

    function render() {
      view.render(viewModel());
      view.renderAlerts(dashboard.alerts(dashboard.today().slice(0, 7)));
    }

    function start() {
      view.bind({
        onYear: function (y) { ui.year = y; render(); },
        onMonth: function (m) { if (/^\d{4}-\d{2}$/.test(m)) { ui.month = m; render(); } },
        onSetBudget: function (category, raw) {
          var res = budgets.setLimit(category, U.parseCents(raw));
          if (!res.ok) { ui.error = MESSAGES[res.error]; render(); return; }
          ui.error = ''; render(); view.clearBudgetForm();
        },
        onRemoveBudget: function (category) { budgets.remove(category); },
        onSeeBudgets: function () { showDashTab(); }
      });
      ledger.onChange(render);
      holdings.onChange(render);
      budgets.onChange(function () { ui.error = ''; render(); });
      render();
    }

    return { start: start };
  }

  C.DashboardController = DashboardController;
})(typeof window !== 'undefined' ? window : globalThis);
