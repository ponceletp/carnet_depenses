/*
 * MODÈLE · settlement.js  (mathématiques du décompte « Entre nous »)
 *
 * Fonctions pures, comme loan.js et tracking.js : des lignes en entrée, des nombres en sortie, aucune page,
 * aucun stockage. Montants en CENTIMES. Deux personnes : « me » (vous) et « other » (l'autre).
 *
 * Une ligne (« entry ») :
 *   type 'expense'   une dépense payée par l'une des deux :
 *     payer         'me' ou 'other' : qui a sorti l'argent
 *     amount        le montant TOTAL payé
 *     personalMe    la part qui ne concerne que vous (achat pour vous seul, tarif préférentiel…) : à ne pas rembourser
 *     personalOther la part qui ne concerne que l'autre
 *     myPct         votre part, en %, du reste (la « partie commune »), 0 à 100. 50 = moitié-moitié.
 *   type 'payment'   un remboursement : payer donne `amount` à l'autre pour régler une dette.
 *
 * Pour une dépense :
 *   partie commune = total - part de vous seul - part de l'autre seul
 *   vous consommez  = part de vous seul + (partie commune × myPct %)       (arrondi au centime ; l'autre prend le reste,
 *   l'autre consomme = part de l'autre seul + le reste de la partie commune  donc le total tombe toujours juste)
 *
 * Solde (« balance ») : positif = l'autre vous doit ce montant ; négatif = vous lui devez ; 0 = comptes à jour.
 *   dépense payée par vous  : solde += total - ce que vous consommez   (= ce que l'autre a consommé)
 *   dépense payée par l'autre : solde -= ce que vous consommez
 *   remboursement fait par vous : solde += montant ; fait par l'autre : solde -= montant
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  var DEFAULT_PCT = 50;

  /* Répartition d'une dépense : { shared, sharedMe, sharedOther, consumedMe, consumedOther }. */
  function split(e) {
    var personalMe = e.personalMe || 0, personalOther = e.personalOther || 0;
    var pct = typeof e.myPct === 'number' ? e.myPct : DEFAULT_PCT;
    var shared = e.amount - personalMe - personalOther;
    var sharedMe = Math.round(shared * pct / 100);
    var sharedOther = shared - sharedMe;
    return {
      shared: shared, sharedMe: sharedMe, sharedOther: sharedOther,
      consumedMe: personalMe + sharedMe, consumedOther: personalOther + sharedOther
    };
  }

  /* Effet d'UNE ligne sur le solde (positif : l'autre vous doit davantage). */
  function effect(e) {
    if (e.type === 'payment') return e.payer === 'me' ? e.amount : -e.amount;
    var s = split(e);
    return e.payer === 'me' ? e.amount - s.consumedMe : -s.consumedMe;
  }

  /*
   * Situation d'ensemble pour une liste de lignes.
   * Renvoie { balance, paidMe, paidOther, consumedMe, consumedOther, repaidByMe, repaidByOther }
   *   paidMe / paidOther : total des dépenses payées par vous / par l'autre ;
   *   consumedMe / consumedOther : ce que chacun a réellement « consommé » (sa part) ;
   *   repaidByMe / repaidByOther : remboursements déjà faits.
   */
  function totals(entries) {
    var t = { balance: 0, paidMe: 0, paidOther: 0, consumedMe: 0, consumedOther: 0, repaidByMe: 0, repaidByOther: 0 };
    entries.forEach(function (e) {
      t.balance += effect(e);
      if (e.type === 'payment') {
        if (e.payer === 'me') t.repaidByMe += e.amount; else t.repaidByOther += e.amount;
        return;
      }
      var s = split(e);
      if (e.payer === 'me') t.paidMe += e.amount; else t.paidOther += e.amount;
      t.consumedMe += s.consumedMe; t.consumedOther += s.consumedOther;
    });
    return t;
  }

  C.Settlement = { DEFAULT_PCT: DEFAULT_PCT, split: split, effect: effect, totals: totals };
})(typeof window !== 'undefined' ? window : globalThis);
