/*
 * MODÈLE · accountreport.js  (récapitulatif d'un compte sur une période)
 *
 * Il ne stocke rien : il lit le carnet (Ledger) et calcule, pour UN compte et UNE période, ce qui est entré, sorti,
 * le solde de départ et d'arrivée, et la courbe (jour par jour jusqu'à environ 2 mois, sinon mois par mois).
 *
 *   report(accountId, { from, to, transfers, categories })
 *     from, to    : dates 'AAAA-MM-JJ' (incluses) ; les opérations à venir (après aujourd'hui) ne comptent pas ;
 *     transfers   : true (défaut) = les transferts et les mouvements vers/depuis un placement comptent dans le total ;
 *     categories  : liste de catégories à garder (vide ou absente = toutes).
 *
 * Revenus et dépenses sont les vrais revenus et dépenses du compte (comme partout dans l'application) : les transferts
 * et les placements ne sont JAMAIS comptés dedans, ils apparaissent à part (« autres mouvements »).
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, L = C.Ledger;

  function isoOf(d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }
  function parse(iso) { return new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)); }
  function addDays(iso, n) { var d = parse(iso); d.setDate(d.getDate() + n); return isoOf(d); }
  function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
  function monthEnd(ym) { return ym + '-' + U.pad(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate()); }

  function AccountReport(ledger, now) {
    function today() { return isoOf(now || new Date()); }

    /* Effet d'une opération sur CE compte (centimes, positif = entre). */
    function effect(x, id) {
      if (L.isTransfer(x)) return (x.toAccountId === id ? x.amount : 0) - (x.accountId === id ? x.amount : 0);
      return x.accountId === id ? (L.isInflow(x) ? x.amount : -x.amount) : 0;
    }
    function mine(id) {
      return ledger.items().filter(function (x) { return x.accountId === id || x.toAccountId === id; });
    }

    /* Catégories présentes sur ce compte (pour le menu de choix). */
    function categories(id) {
      var set = {};
      mine(id).forEach(function (x) { set[x.cat] = true; });
      return Object.keys(set).sort();
    }

    /* Première opération du compte (pour proposer une période de départ), ou '' si aucune. */
    function firstDate(id) {
      return mine(id).reduce(function (m, x) { return !m || x.date < m ? x.date : m; }, '');
    }

    function report(id, opts) {
      opts = opts || {};
      var acc = ledger.account(id);
      var t = today();
      var from = opts.from || t.slice(0, 7) + '-01', to = opts.to || t;
      if (from > to) { var swap = from; from = to; to = swap; }
      if (to > t) to = t;                         // pas d'opérations à venir dans le récapitulatif
      var withMoves = opts.transfers !== false;
      var cats = Array.isArray(opts.categories) ? opts.categories : [];
      var filtered = !withMoves || cats.length > 0;
      var all = mine(id).filter(function (x) { return x.date <= t; });

      /* Solde réel avant la période (tout compris) : sert de point de départ à la courbe quand rien n'est filtré. */
      var opening = acc ? acc.opening : 0;
      all.forEach(function (x) { if (x.date < from) opening += effect(x, id); });

      var kept = all.filter(function (x) {
        if (x.date < from || x.date > to) return false;
        var plain = !L.isTransfer(x) && !L.isInvestment(x);
        if (!plain && !withMoves) return false;
        return !cats.length || cats.indexOf(x.cat) >= 0;
      });

      var perDay = (to < from) ? 0 : daysBetween(from, to) + 1;
      var byDay = perDay <= 62;
      var buckets = [], index = {};
      function bucket(key, date, label) {
        var b = { key: key, date: date, income: 0, expense: 0, other: 0, net: 0, cumul: 0 };
        buckets.push(b); index[key] = b; return b;
      }
      if (byDay) {
        for (var d = from; d <= to; d = addDays(d, 1)) bucket(d, d);
      } else {
        for (var m = from.slice(0, 7); m <= to.slice(0, 7); m = U.shiftMonth(m, 1)) bucket(m, monthEnd(m) > to ? to : monthEnd(m));
      }

      var income = 0, expense = 0, other = 0, byCat = {};
      kept.forEach(function (x) {
        var e = effect(x, id), b = index[byDay ? x.date : x.date.slice(0, 7)];
        if (!b) return;
        if (L.isIncome(x)) { b.income += x.amount; income += x.amount; }
        else if (L.isExpense(x)) { b.expense += x.amount; expense += x.amount; }
        else { b.other += e; other += e; }
        b.net += e;
        byCat[x.cat] = (byCat[x.cat] || 0) + e;
      });

      var run = filtered ? 0 : opening;
      buckets.forEach(function (b) { run += b.net; b.cumul = run; });
      var net = income - expense + other;
      var byCategory = Object.keys(byCat).sort(function (a, b) { return Math.abs(byCat[b]) - Math.abs(byCat[a]); })
        .map(function (k) { return { category: k, amount: byCat[k] }; });

      return {
        account: acc, from: from, to: to, byDay: byDay, filtered: filtered,
        opening: opening, closing: opening + (filtered ? all.filter(function (x) { return x.date >= from && x.date <= to; })
          .reduce(function (s, x) { return s + effect(x, id); }, 0) : net),
        income: income, expense: expense, other: other, net: net, count: kept.length,
        points: buckets, byCategory: byCategory
      };
    }

    return { report: report, categories: categories, firstDate: firstDate, today: today };
  }

  C.AccountReport = AccountReport;
})(typeof window !== 'undefined' ? window : globalThis);
