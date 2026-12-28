/*
 * MODÈLE · dashboard.js  (tableau de bord)
 *
 * Ne stocke rien : il LIT le carnet (Ledger), les placements réels (Holdings) et les budgets par catégorie (Budgets)
 * et en tire des chiffres : patrimoine net, vue d'une année, état des budgets d'un mois.
 * Tous les montants sont en centimes.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;

  function isoOf(d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }
  function monthEnd(month) {
    var y = +month.slice(0, 4), m = +month.slice(5, 7);
    return month + '-' + U.pad(new Date(y, m, 0).getDate());
  }
  /* 'ok' / 'warn' (80 % atteints) / 'over' (plafond dépassé) */
  function statusOf(spent, limit) { return spent > limit ? 'over' : spent >= limit * 0.8 ? 'warn' : 'ok'; }

  function Dashboard(ledger, holdings, budgets, now) {
    function today() { return isoOf(now || new Date()); }

    /* Total des comptes à une date : solde de départ + tout ce qui est entré - sorti jusqu'à cette date (virements entre comptes : neutres). */
    function accountsAt(date) {
      var total = ledger.accounts().reduce(function (s, a) { return s + a.opening; }, 0);
      ledger.items().forEach(function (x) {
        if (x.date > date) return;
        if (C.Ledger.isTransfer(x)) return;
        total += C.Ledger.isInflow(x) ? x.amount : -x.amount;
      });
      return total;
    }
    function placementsAt(date) { return holdings.summary(date).total.value; }

    /* Patrimoine net = tous les comptes + la valeur de tous les placements (même ceux masqués du graphique). */
    function netWorth(date) {
      date = date || today();
      var a = accountsAt(date), p = placementsAt(date);
      return { date: date, accounts: a, placements: p, total: a + p };
    }

    /* Les `count` derniers mois, jusqu'au mois de `endMonth` : une valeur à la fin de chaque mois (aujourd'hui pour le mois en cours). */
    function netWorthSeries(count, endMonth) {
      var end = endMonth || today().slice(0, 7), t = today(), out = [];
      for (var i = count - 1; i >= 0; i--) {
        var month = U.shiftMonth(end, -i), date = monthEnd(month);
        if (date > t) date = t;
        var nw = netWorth(date);
        out.push({ month: month, date: date, accounts: nw.accounts, placements: nw.placements, total: nw.total });
      }
      return out;
    }

    /* Date de référence d'une année : aujourd'hui pour l'année en cours (ou à venir), sinon le 31 décembre de cette année. */
    function yearEndDate(y) {
      var t = today();
      return String(y) >= t.slice(0, 4) ? t : y + '-12-31';
    }

    /* Une année : 12 mois (revenus, dépenses, solde), totaux, répartition par catégorie, taux d'épargne. */
    function year(y) {
      var months = [], byCat = {}, income = 0, expense = 0;
      for (var m = 1; m <= 12; m++) {
        var key = y + '-' + U.pad(m), s = ledger.summary(key);
        months.push({ month: key, income: s.income, expense: s.expense, net: s.net });
        income += s.income; expense += s.expense;
        s.byCategory.forEach(function (c) { byCat[c.category] = (byCat[c.category] || 0) + c.amount; });
      }
      var byCategory = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).map(function (k) {
        return { category: k, amount: byCat[k], share: expense ? byCat[k] / expense : 0 };
      });
      var t = today(), counted = months.filter(function (x) { return x.month <= t.slice(0, 7) && (x.income || x.expense); });
      return {
        year: y, months: months, income: income, expense: expense, net: income - expense,
        savingRate: income > 0 ? (income - expense) / income : null,
        avgExpense: counted.length ? Math.round(expense / counted.length) : 0,
        byCategory: byCategory
      };
    }

    /* Années pour lesquelles il y a des opérations (la plus récente d'abord), toujours avec l'année en cours. */
    function years() {
      var set = {};
      set[today().slice(0, 4)] = true;
      ledger.items().forEach(function (x) { set[x.date.slice(0, 4)] = true; });
      return Object.keys(set).sort().reverse().map(Number);
    }

    /* État de chaque budget pour un mois ('AAAA-MM'), du plus consommé au moins consommé. */
    function budgetStatus(month) {
      var spentBy = {};
      ledger.summary(month).byCategory.forEach(function (c) { spentBy[c.category] = c.amount; });
      var known = ledger.categories('expense');
      return budgets.list().map(function (b) {
        var spent = spentBy[b.category] || 0;
        return {
          category: b.category, limit: b.amount, spent: spent, percent: Math.round(spent / b.amount * 100),
          status: statusOf(spent, b.amount), remaining: b.amount - spent, overBy: spent - b.amount,
          orphan: known.indexOf(b.category) < 0
        };
      }).sort(function (a, b) { return b.percent - a.percent; });
    }
    /* Seulement ceux à surveiller (80 % atteints ou dépassés). */
    function alerts(month) { return budgetStatus(month).filter(function (b) { return b.status !== 'ok'; }); }

    return { today: today, netWorth: netWorth, netWorthSeries: netWorthSeries, year: year, yearEndDate: yearEndDate, years: years, budgetStatus: budgetStatus, alerts: alerts };
  }

  C.Dashboard = Dashboard;
})(typeof window !== 'undefined' ? window : globalThis);
