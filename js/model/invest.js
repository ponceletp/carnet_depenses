/*
 * MODÈLE · invest.js  (mathématiques des placements)
 *
 * Fonctions pures, comme loan.js : des nombres en entrée, des nombres en sortie, aucune page, aucun stockage.
 * Les montants sont en EUROS, les taux en points (6 = 6 % par an).
 *
 * Deux façons de gagner de l'argent avec un placement :
 *
 *   CAPITALISATION : le rendement est réinvesti. Le capital grandit chaque mois (intérêts composés).
 *                    La taxe, si on en indique une, est appliquée aux gains « comme si on vendait à la fin ».
 *
 *   DIVIDENDES     : le capital reste le même (il augmente seulement des versements). Chaque mois il « produit »
 *                    un dividende (rendement / 12), mis de côté et versé à la fréquence choisie (tous les 1, 3, 6 ou 12 mois).
 *                    La taxe est retenue sur chaque dividende versé.
 *
 * Hypothèses communes : le rendement saisi est un taux annuel ; les frais annuels sont retirés du rendement ;
 * les versements mensuels arrivent en fin de mois (ils ne rapportent rien le mois même).
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  var CAPITALISATION = 'capitalisation';
  var DIVIDENDES = 'dividendes';

  /* Rendement annuel net de frais, en fraction (6 % - 0,3 % de frais = 0,057). Jamais en dessous de -99 %. */
  function netAnnual(p) { return Math.max(-0.99, (p.rate - p.fees) / 100); }

  /*
   * Simule UN placement mois par mois.
   * p : { mode, capital, monthly, rate, fees, tax, freq }       months : nombre de mois simulés
   * Renvoie { rows, summary } ; rows[i] décrit la fin du mois i+1 :
   *   { month, invested, capital, incomeNet, netValue }
   *   invested  = tout ce que vous avez versé (capital de départ compris)
   *   capital   = valeur du capital (capitalisation : avec les gains ; dividendes : égal à invested)
   *   incomeNet = gains nets (capitalisation, comme si vous vendiez) ou dividendes nets déjà versés
   *   netValue  = invested + incomeNet : ce que vous auriez en main
   */
  function simulate(p, months) {
    var rn = netAnnual(p), t = p.tax / 100;
    var rows = [];
    var invested = p.capital;
    var summary = { accruedUnpaid: 0, incomeGross: 0, taxPaid: 0, annualIncomeNet: 0 };

    if (p.mode === DIVIDENDES) {
      var cap = p.capital, accrued = 0, paidGross = 0;
      var monthlyYield = Math.max(0, rn) / 12;
      for (var m = 1; m <= months; m++) {
        accrued += cap * monthlyYield;                 // le dividende du mois se forme sur le capital du début de mois
        if (m % p.freq === 0) { paidGross += accrued; accrued = 0; }
        cap += p.monthly; invested += p.monthly;       // le versement arrive en fin de mois
        var net = paidGross * (1 - t);
        rows.push({ month: m, invested: invested, capital: cap, incomeNet: net, netValue: invested + net });
      }
      summary.accruedUnpaid = accrued;
      summary.incomeGross = paidGross;
      summary.taxPaid = paidGross * t;
      summary.annualIncomeNet = cap * Math.max(0, rn) * (1 - t);   // ce que le capital final rapporterait en 12 mois
    } else {
      var mRate = Math.pow(1 + rn, 1 / 12) - 1;
      var bal = p.capital;
      for (var k = 1; k <= months; k++) {
        bal = bal * (1 + mRate) + p.monthly; invested += p.monthly;
        var gain = bal - invested;
        var tax = gain > 0 ? gain * t : 0;             // pas de remboursement de taxe en cas de perte
        rows.push({ month: k, invested: invested, capital: bal, incomeNet: gain - tax, netValue: invested + gain - tax });
      }
      var last = rows.length ? rows[rows.length - 1] : { capital: p.capital };
      var g = (last.capital || 0) - invested;
      summary.incomeGross = g;
      summary.taxPaid = g > 0 ? g * t : 0;
    }

    var end = rows.length ? rows[rows.length - 1] : { invested: p.capital, capital: p.capital, incomeNet: 0, netValue: p.capital };
    summary.invested = end.invested;
    summary.capitalEnd = end.capital;
    summary.incomeNet = end.incomeNet;
    summary.netValue = end.netValue;
    summary.gainNet = end.netValue - end.invested;
    return { rows: rows, summary: summary };
  }

  /*
   * Simule tous les placements ensemble.
   * placements : liste de p ; months : durée ; inflationPct : inflation annuelle (0 = ignorée).
   * Renvoie { months, items, totals, periods } :
   *   items   : un { placement, summary } par placement
   *   totals  : sommes de tous les placements + valeur en euros d'aujourd'hui
   *   periods : points pour le graphique (un par mois si la durée est courte, sinon un par année)
   */
  function portfolio(placements, months, inflationPct) {
    var sims = placements.map(function (p) { return simulate(p, months); });

    var totals = { invested: 0, netValue: 0, gainNet: 0, dividendsNet: 0, annualDividendIncomeNet: 0, accruedUnpaid: 0 };
    sims.forEach(function (s, i) {
      totals.invested += s.summary.invested;
      totals.netValue += s.summary.netValue;
      totals.gainNet += s.summary.gainNet;
      if (placements[i].mode === DIVIDENDES) {
        totals.dividendsNet += s.summary.incomeNet;
        totals.annualDividendIncomeNet += s.summary.annualIncomeNet;
        totals.accruedUnpaid += s.summary.accruedUnpaid;
      }
    });
    var years = months / 12;
    totals.realNetValue = totals.netValue / Math.pow(1 + inflationPct / 100, years);

    /* Points du graphique : fin de chaque mois si la durée est courte (36 mois ou moins), sinon fin de chaque année. */
    var step = months <= 36 ? 1 : 12;
    var periods = [];
    for (var m = step; m <= months + step - 1; m += step) {
      var month = Math.min(m, months);
      var invested = 0, netValue = 0;
      sims.forEach(function (s) { var r = s.rows[month - 1]; invested += r.invested; netValue += r.netValue; });
      periods.push({ month: month, unit: step === 1 ? 'mois' : 'an', index: step === 1 ? month : Math.ceil(month / 12), invested: invested, netValue: netValue, gains: netValue - invested });
      if (month === months) break;
    }

    return {
      months: months,
      items: placements.map(function (p, i) {
        return {
          placement: p, summary: sims[i].summary,
          /* Points d'attention, sans texte : c'est la vue qui choisit les mots. */
          flags: { taxOnGains: p.mode === CAPITALISATION && p.tax > 0, feesAboveRate: p.fees > p.rate }
        };
      }),
      totals: totals,
      periods: periods
    };
  }

  C.Invest = { CAPITALISATION: CAPITALISATION, DIVIDENDES: DIVIDENDES, netAnnual: netAnnual, simulate: simulate, portfolio: portfolio };
})(typeof window !== 'undefined' ? window : globalThis);
