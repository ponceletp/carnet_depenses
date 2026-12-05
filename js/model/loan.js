/*
 * MODÈLE · loan.js  (mathématiques du prêt immobilier)
 *
 * Fonctions pures : on leur donne des nombres, elles rendent des nombres. Pas de page, pas de stockage,
 * pas d'état. Les montants sont ici en EUROS (pas en centimes) : ce sont des simulations arrondies.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  /* Taux annuel converti en taux mensuel équivalent : (1 + taux)^(1/12) - 1.
   * Une banque peut arrondir autrement, d'où un écart possible de quelques euros. */
  function monthlyRate(annualPct) { return Math.pow(1 + annualPct / 100, 1 / 12) - 1; }

  /* Mensualité de remboursement (hors assurance) d'un prêt à mensualités constantes. */
  function payment(loan, annualPct, years) {
    var n = Math.round(years * 12);
    if (loan <= 0 || n <= 0) return 0;
    var r = monthlyRate(annualPct);
    if (r < 1e-12) return loan / n;
    return loan * r / (1 - Math.pow(1 + r, -n));
  }

  /* Capital maximal que l'on peut emprunter pour une mensualité donnée. */
  function maxLoanFor(monthly, annualPct, years) {
    var n = Math.round(years * 12);
    if (monthly <= 0 || n <= 0) return 0;
    var r = monthlyRate(annualPct);
    if (r < 1e-12) return monthly * n;
    return monthly * (1 - Math.pow(1 + r, -n)) / r;
  }

  /* Remboursement année par année : capital, intérêts et capital restant dû à la fin de chaque année. */
  function yearly(loan, annualPct, years) {
    var n = Math.round(years * 12), r = monthlyRate(annualPct), pay = payment(loan, annualPct, years);
    var bal = loan, rows = [], capY = 0, intY = 0;
    for (var m = 1; m <= n; m++) {
      var interest = bal * r;
      var cap = Math.min(bal, pay - interest);
      bal -= cap; capY += cap; intY += interest;
      if (m % 12 === 0 || m === n) {
        rows.push({ year: Math.ceil(m / 12), capital: capY, interest: intY, balance: Math.max(0, bal) });
        capY = 0; intY = 0;
      }
    }
    return rows;
  }

  /*
   * Calcul complet d'une simulation.
   * p : price, works, deposit, regPct, notaryPct, bankFee, rate, years, insurance, income, otherDebt, target
   */
  function calc(p) {
    var reg = p.price * p.regPct / 100;
    var notary = p.price * p.notaryPct / 100;
    var fees = reg + notary + p.bankFee;
    var cost = p.price + p.works + fees;
    var loan = Math.max(0, cost - p.deposit);
    var pay = payment(loan, p.rate, p.years);
    var n = Math.round(p.years * 12);
    var interest = loan > 0 ? pay * n - loan : 0;
    var insTotal = p.insurance * n;
    var monthly = pay + (loan > 0 ? p.insurance : 0);
    var dti = p.income > 0 ? (monthly + p.otherDebt) / p.income : null;
    var budget = p.target / 100 * p.income - p.otherDebt - p.insurance;
    var out = {
      reg: reg, notary: notary, fees: fees, cost: cost, loan: loan, pay: pay, monthly: monthly,
      interest: interest, insTotal: insTotal, totalPaid: loan + interest + (loan > 0 ? insTotal : 0),
      ltv: p.price > 0 ? loan / p.price : 0, dti: dti,
      maxMonthly: Math.max(0, budget),
      maxLoan: Math.max(0, maxLoanFor(Math.max(0, budget), p.rate, p.years)),
      extraDeposit: 0,
      /* État de l'endettement : 'none' (revenus inconnus), 'ok', 'near' (>= 85 % du seuil), 'over'. */
      dtiStatus: 'none',
      overMonthly: 0,    // dépassement du seuil, en € par mois (si 'over')
      marginMonthly: 0,  // marge restante sous le seuil, en € par mois (sinon)
      /* Points d'attention, sans texte : c'est la vue qui choisit les mots. */
      flags: {
        highLtv: p.price > 0 && loan / p.price > 0.8,
        depositBelowFees: p.deposit < fees,
        depositAboveCost: p.deposit > cost
      }
    };
    if (dti !== null) {
      var pct = dti * 100;
      out.dtiStatus = pct > p.target ? 'over' : pct >= p.target * 0.85 ? 'near' : 'ok';
      out.overMonthly = Math.max(0, (dti - p.target / 100) * p.income);
      out.marginMonthly = Math.max(0, (p.target / 100 - dti) * p.income);
    }
    /* Apport en plus pour ramener le prêt au maximum finançable sous le seuil (les frais ne dépendent pas du prêt). */
    if (loan > 0 && out.dtiStatus === 'over') {
      out.extraDeposit = Math.ceil(Math.max(0, loan - out.maxLoan));
    }
    return out;
  }

  /* Mensualité (assurance comprise) si le taux ou la durée changent : taux -1 à +1 point, durée -5 / 0 / +5 ans. */
  function sensitivity(p, loan) {
    var deltas = [-1, -0.5, 0, 0.5, 1];
    var rates = deltas.map(function (d) { return Math.max(0, Math.round((p.rate + d) * 100) / 100); });
    var yearsList = [p.years - 5, p.years, p.years + 5].filter(function (y) { return y >= 5 && y <= 40; });
    return {
      rates: rates,
      currentRate: deltas.indexOf(0),
      rows: yearsList.map(function (y) {
        return { years: y, current: y === p.years, monthly: rates.map(function (r) { return payment(loan, r, y) + p.insurance; }) };
      })
    };
  }

  C.Loan = { monthlyRate: monthlyRate, payment: payment, maxLoanFor: maxLoanFor, yearly: yearly, calc: calc, sensitivity: sensitivity };
})(typeof window !== 'undefined' ? window : globalThis);
