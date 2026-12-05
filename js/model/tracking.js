/*
 * MODÈLE · tracking.js  (mathématiques du suivi RÉEL des placements)
 *
 * Fonctions pures, comme loan.js et invest.js : des données en entrée, des nombres en sortie,
 * aucune page, aucun stockage. Montants en CENTIMES, dates en texte « AAAA-MM-JJ ».
 *
 * Une ligne de suivi (« entry ») : { type, date, amount }
 *   deposit     versement : vous ajoutez de l'argent au placement
 *   withdrawal  retrait   : vous en reprenez
 *   value       relevé    : la valeur TOTALE du placement ce jour-là (lue sur votre relevé ou votre appli bancaire)
 *
 * Valeur d'un placement à une date D :
 *   - on part du dernier relevé fait au plus tard le jour D ;
 *   - on ajoute les versements et on retire les retraits faits APRÈS ce relevé (jusqu'au jour D inclus) ;
 *   - sans aucun relevé, la valeur est ce que vous avez versé moins ce que vous avez retiré.
 *   Les deux derniers cas sont des ESTIMATIONS (estimated: true) : la vraie valeur n'est connue qu'aux dates des relevés.
 *   Un relevé est supposé tenir compte des versements et retraits du même jour.
 *
 * Rendement annualisé : le taux annuel moyen qui, appliqué à chaque versement depuis sa date, redonne la valeur
 * à la date D (méthode « XIRR » des tableurs). Il tient compte du moment où l'argent a été versé : 1 000 € versés
 * hier ne comptent pas comme 1 000 € versés il y a trois ans.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  var TYPES = ['deposit', 'withdrawal', 'value'];
  var MIN_DAYS_FOR_ANNUAL = 30;      // en dessous, un rendement « par an » n'a pas de sens

  function isFlow(e) { return e.type === 'deposit' || e.type === 'withdrawal'; }

  /* Jour numéro N (pour compter les jours entre deux dates, sans souci de fuseau horaire). */
  function dayNumber(iso) {
    var p = iso.split('-');
    return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
  }
  function daysBetween(a, b) { return dayNumber(b) - dayNumber(a); }

  /* Le dernier jour du mois « AAAA-MM ». */
  function monthEnd(ym) {
    var p = ym.split('-');
    var last = new Date(Date.UTC(+p[0], +p[1], 0)).getUTCDate();
    return ym + '-' + (last < 10 ? '0' : '') + last;
  }
  function nextMonth(ym) {
    var p = ym.split('-'), y = +p[0], m = +p[1] + 1;
    if (m > 12) { m = 1; y++; }
    return y + '-' + (m < 10 ? '0' : '') + m;
  }

  /*
   * Situation d'UN placement à la date D.
   * Renvoie { value, deposited, withdrawn, netInvested, gain, gainPct, estimated, lastValueDate, hasValue, firstDate }
   *   netInvested = versé - retiré ; gain = valeur - versé net ; gainPct = gain / versé net (null si versé net <= 0).
   */
  function position(entries, date) {
    var upTo = entries.filter(function (e) { return e.date <= date; });
    var deposited = 0, withdrawn = 0, last = null, firstDate = null;
    upTo.forEach(function (e) {
      if (!firstDate || e.date < firstDate) firstDate = e.date;
      if (e.type === 'deposit') deposited += e.amount;
      else if (e.type === 'withdrawal') withdrawn += e.amount;
      else if (e.type === 'value' && (!last || e.date >= last.date)) last = e;
    });
    var value, estimated;
    if (last) {
      value = last.amount;
      var after = upTo.filter(function (e) { return isFlow(e) && e.date > last.date; });
      after.forEach(function (e) { value += e.type === 'deposit' ? e.amount : -e.amount; });
      estimated = after.length > 0;
    } else {
      value = deposited - withdrawn;
      estimated = upTo.length > 0;
    }
    var netInvested = deposited - withdrawn;
    var gain = value - netInvested;
    return {
      value: value, deposited: deposited, withdrawn: withdrawn, netInvested: netInvested,
      gain: gain, gainPct: netInvested > 0 ? gain / netInvested : null,
      estimated: estimated, hasValue: !!last, lastValueDate: last ? last.date : null, firstDate: firstDate
    };
  }

  /*
   * Taux annuel « r » tel que la somme des flux actualisés soit nulle.
   * flows : [{ date, amount }] du point de vue de l'épargnant : versement < 0, retrait > 0, valeur finale > 0.
   * Renvoie un nombre (0,05 = 5 % par an) ou null si le calcul n'a pas de solution.
   */
  function xirr(flows) {
    if (flows.length < 2) return null;
    if (!flows.some(function (f) { return f.amount > 0; }) || !flows.some(function (f) { return f.amount < 0; })) return null;
    var start = flows.reduce(function (m, f) { return f.date < m ? f.date : m; }, flows[0].date);
    var t = flows.map(function (f) { return daysBetween(start, f.date) / 365; });
    function npv(r) {
      var s = 0;
      for (var i = 0; i < flows.length; i++) s += flows[i].amount * Math.pow(1 + r, -t[i]);
      return s;
    }
    var lo = -0.9999, hi = 1;
    while (npv(hi) > 0 && hi < 1e6) hi *= 2;
    var flo = npv(lo), fhi = npv(hi);
    if (!isFinite(flo) || !isFinite(fhi) || flo * fhi > 0) return null;
    for (var k = 0; k < 200; k++) {
      var mid = (lo + hi) / 2, fm = npv(mid);
      if (fm === 0) return mid;
      if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else { hi = mid; }
      if (hi - lo < 1e-10) break;
    }
    return (lo + hi) / 2;
  }

  /*
   * Rendement annualisé à la date D, pour une ou plusieurs listes de lignes (tout un portefeuille).
   * Renvoie { rate, days } ; rate vaut null si la période est trop courte (moins de 30 jours) ou sans solution.
   */
  function annualized(entryLists, date) {
    var flows = [], start = null, value = 0;
    entryLists.forEach(function (entries) {
      entries.forEach(function (e) {
        if (e.date > date || !isFlow(e)) return;
        flows.push({ date: e.date, amount: e.type === 'deposit' ? -e.amount : e.amount });
        if (!start || e.date < start) start = e.date;
      });
      value += position(entries, date).value;
    });
    if (!start) return { rate: null, days: 0 };
    var days = daysBetween(start, date);
    if (days < MIN_DAYS_FOR_ANNUAL) return { rate: null, days: days };
    flows.push({ date: date, amount: value });
    return { rate: xirr(flows), days: days };
  }

  /*
   * Évolution, un point par fin de mois, du premier mois avec une ligne jusqu'à la date D (dernier point = D).
   * Renvoie [{ date, value, invested }] (totaux de toutes les listes données).
   */
  function series(entryLists, date) {
    var first = null;
    entryLists.forEach(function (entries) {
      entries.forEach(function (e) { if (e.date <= date && (!first || e.date < first)) first = e.date; });
    });
    if (!first) return [];
    var points = [], ym = first.slice(0, 7), lastYm = date.slice(0, 7);
    while (ym <= lastYm) {
      var d = ym === lastYm ? date : monthEnd(ym);
      var value = 0, invested = 0;
      entryLists.forEach(function (entries) {
        var p = position(entries, d);
        value += p.value; invested += p.netInvested;
      });
      points.push({ date: d, value: value, invested: invested });
      ym = nextMonth(ym);
    }
    return points;
  }

  C.Tracking = {
    TYPES: TYPES, MIN_DAYS_FOR_ANNUAL: MIN_DAYS_FOR_ANNUAL,
    position: position, xirr: xirr, annualized: annualized, series: series, daysBetween: daysBetween
  };
})(typeof window !== 'undefined' ? window : globalThis);
