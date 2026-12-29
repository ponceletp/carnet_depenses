/*
 * MODÈLE · search.js  (recherche dans les opérations)
 *
 * La recherche porte sur TOUS les mois. Ce qu'on peut taper, séparé par des espaces (toutes les conditions doivent être vraies) :
 *   - des mots : « essence », « delhaize » (sans tenir compte des majuscules ni des accents) ; ils sont cherchés dans la description,
 *     la note, la catégorie et le nom des comptes ;
 *   - un montant avec un signe : « >100 », « <=50 », « =12,50 » (en euros) ; un nombre seul (« 12,50 ») cherche ce montant exact ;
 *   - « ! » ou « verifier » : les opérations marquées « à vérifier » ;
 *   - une période : « 2026 » (l'année) ou « 2026-11 » (le mois) ou « 2026-11-15 » (le jour).
 * Le modèle ne touche pas à l'affichage ; il ne fait que filtrer des opérations.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;

  function plain(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

  /* « >100 essence 2026-11 » → { words, amounts: [{op, cents}], dates, exact: [cents], empty } */
  function parse(query) {
    var q = String(query || ''), p = { words: [], amounts: [], dates: [], exact: [], empty: true };
    q = q.replace(/(>=|<=|>|<|=)\s*(\d[\d\s.,]*\d|\d)\s*€?/g, function (all, op, num) {
      var cents = U.parseCents(num, { allowZero: true });
      if (cents !== null) p.amounts.push({ op: op, cents: cents });
      return ' ';
    });
    q.split(/\s+/).forEach(function (tok) {
      if (!tok) return;
      if (tok === '!') { p.words.push('a verifier'); return; }
      if (/^\d{4}(-\d{2}){0,2}$/.test(tok) && /^(19|20)/.test(tok)) { p.dates.push(tok); return; }
      if (/^\d+([.,]\d{1,2})?€?$/.test(tok)) {
        var c = U.parseCents(tok, { allowZero: true });
        if (c !== null) p.exact.push({ cents: c, text: plain(tok.replace('€', '')) });
        return;
      }
      p.words.push(plain(tok));
    });
    p.empty = !p.words.length && !p.amounts.length && !p.dates.length && !p.exact.length;
    return p;
  }

  function compare(op, a, b) {
    return op === '>' ? a > b : op === '<' ? a < b : op === '>=' ? a >= b : op === '<=' ? a <= b : a === b;
  }

  /* ctx.accountName(id) : nom d'un compte (facultatif). */
  function matches(item, p, ctx) {
    if (p.empty) return true;
    var names = ctx && ctx.accountName ? plain(ctx.accountName(item.accountId) + ' ' + (item.toAccountId ? ctx.accountName(item.toAccountId) : '')) : '';
    var hay = plain([item.label, item.note, item.cat].join(' ')) + ' ' + names + (item.check ? ' a verifier verifier' : '');
    var ok = p.words.every(function (w) { return hay.indexOf(w) >= 0; });
    ok = ok && p.amounts.every(function (a) { return compare(a.op, item.amount, a.cents); });
    ok = ok && p.dates.every(function (d) { return String(item.date).indexOf(d) === 0; });
    /* un nombre seul : le montant exact, ou ce chiffre dans le texte (« Ticket 12 ») */
    ok = ok && p.exact.every(function (e) { return item.amount === e.cents || hay.indexOf(e.text) >= 0; });
    return ok;
  }

  /* Opérations qui répondent à la recherche, de la plus récente à la plus ancienne, avec les totaux. */
  function run(items, query, ctx) {
    var p = parse(query);
    var found = p.empty ? [] : items.filter(function (x) { return matches(x, p, ctx); });
    found.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    var expense = 0, income = 0;
    found.forEach(function (x) {
      if (x.type === 'expense') expense += ctx && ctx.netAmount ? ctx.netAmount(x) : x.amount;
      else if (x.type === 'income' && !(ctx && ctx.isLinkedRefund && ctx.isLinkedRefund(x))) income += x.amount;
    });
    return { items: found, count: found.length, expense: expense, income: income, active: !p.empty };
  }

  C.Search = { parse: parse, matches: matches, run: run };
})(typeof window !== 'undefined' ? window : globalThis);
