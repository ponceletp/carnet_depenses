/*
 * MODÈLE · csvimport.js  (importer un relevé de banque au format CSV)
 *
 * Ne stocke rien et ne touche à aucun compte : il TRANSFORME le texte d'un fichier en une liste d'opérations proposées.
 *   parse(texte)                 → les lignes du fichier (séparateur ; , ou tabulation reconnu tout seul)
 *   detect(lignes)               → quelles colonnes sont la date, le montant, le libellé (d'après les titres, ou d'après le contenu)
 *   read(lignes, choix)          → les opérations lues : { date, amount (centimes, négatif = dépense), label }
 *   prepare(...)                 → les opérations proposées : type, catégorie devinée, et « doublon » si elle existe déjà
 * Les montants sont en centimes entiers. La décision d'ajouter quoi que ce soit revient à la personne (aperçu à cocher).
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;
  var MAX_ROWS = 5000;

  /* ---------- Lecture du fichier ---------- */
  function guessDelimiter(text) {
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 8);
    var best = ';', bestScore = -1;
    [';', '\t', ',', '|'].forEach(function (d) {
      var counts = lines.map(function (l) { var inQ = false, n = 0; for (var i = 0; i < l.length; i++) { if (l[i] === '"') inQ = !inQ; else if (!inQ && l[i] === d) n++; } return n; });
      var min = Math.min.apply(null, counts.concat([0])), max = Math.max.apply(null, counts.concat([0]));
      var score = counts.length ? (min > 0 ? 1000 : 0) + max : 0;
      if (score > bestScore) { bestScore = score; best = d; }
    });
    return best;
  }

  function parse(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    var delimiter = guessDelimiter(text);
    var rows = [], row = [], cell = '', inQ = false;
    for (var i = 0; i < text.length && rows.length <= MAX_ROWS; i++) {
      var ch = text[i];
      if (inQ) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
        else cell += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === delimiter) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(function (c) { return c.trim(); })) rows.push(row);
        row = [];
      } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); if (row.some(function (c) { return c.trim(); })) rows.push(row); }
    return { delimiter: delimiter, rows: rows.map(function (r) { return r.map(function (c) { return c.trim(); }); }), truncated: rows.length > MAX_ROWS };
  }

  /* ---------- Dates et montants ---------- */
  function parseDate(s) {
    s = String(s || '').trim();
    var m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
    var d, mo, y;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else {
      m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})(?!\d)/.exec(s);
      if (!m) return '';
      d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000;
    }
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return '';
    return y + '-' + U.pad(mo) + '-' + U.pad(d);
  }

  /* « -1.234,56 », « 1 234,56 », « +12,50 », « 1234.56 », « 12,50- », « (12,50) » → centimes (ou null). */
  function parseAmount(s) {
    s = String(s || '').replace(/[\s\u00a0€]|EUR/gi, '');
    if (!s) return null;
    var neg = /^-|-$|^\(.*\)$/.test(s);
    s = s.replace(/^[+-]|-$|^\(|\)$/g, '');
    if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
    var lastC = s.lastIndexOf(','), lastD = s.lastIndexOf('.');
    var dec = -1;
    if (lastC >= 0 && lastD >= 0) dec = Math.max(lastC, lastD);
    else if (lastC >= 0) dec = s.split(',').length === 2 ? lastC : -1;                                            // une virgule seule = décimale
    else if (lastD >= 0) dec = s.split('.').length === 2 && s.length - lastD - 1 !== 3 ? lastD : -1;               // un point seul = décimal, sauf « 1.234 » (milliers)
    var intPart = dec >= 0 ? s.slice(0, dec) : s, frac = dec >= 0 ? s.slice(dec + 1) : '';
    intPart = intPart.replace(/[.,]/g, '');
    if (frac.length > 2) { if (/[1-9]/.test(frac.slice(2))) return null; frac = frac.slice(0, 2); }
    var cents = parseInt(intPart || '0', 10) * 100 + parseInt((frac + '00').slice(0, 2), 10);
    if (!isFinite(cents) || cents > 1e12) return null;
    return neg ? -cents : cents;
  }

  /* ---------- Reconnaître les colonnes ---------- */
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }

  function findCol(headers, tests) {
    for (var t = 0; t < tests.length; t++)
      for (var i = 0; i < headers.length; i++) if (tests[t].test(headers[i])) return i;
    return -1;
  }
  function headerColumns(headers) {
    var h = headers.map(norm);
    var cols = {
      date: findCol(h, [/^date (comptable|de comptabilisation|d execution|d operation|operation|de l operation|comptabilisation|execution)/, /^(boekingsdatum|uitvoeringsdatum)/, /^date$/, /^datum$/, /date(?!.*valeur)(?!.*value)/, /datum/, /date/]),
      amount: findCol(h, [/^montant( de l operation)?$/, /^(amount|bedrag)$/, /^montant/, /montant|amount|bedrag/]),
      credit: findCol(h, [/^(credit|crediteur|recette)/]),
      debit: findCol(h, [/^(debit|debiteur|depense)/]),
      label: findCol(h, [/nom (de la )?contrepartie/, /^contrepartie$/, /^(naam|name) /, /beneficiaire|begunstigde|tegenpartij|nom du beneficiaire/, /^(nom|naam)$/]),
      label2: findCol(h, [/^communication/, /^mededeling/, /^details?$/, /^libelle/, /^omschrijving/, /^description/, /communication|details?|libelle|omschrijving|description|transaction/])
    };
    if (cols.label2 === cols.label) cols.label2 = -1;
    if (cols.label < 0 && cols.label2 >= 0) { cols.label = cols.label2; cols.label2 = -1; }
    return cols;
  }

  /* Sans titres : on regarde le contenu de chaque colonne. */
  function contentColumns(rows) {
    var sample = rows.slice(0, 40), n = rows[0] ? Math.max.apply(null, rows.slice(0, 40).map(function (r) { return r.length; })) : 0;
    var best = { date: -1, amount: -1, label: -1 }, bd = 0, ba = 0, bl = 0;
    for (var c = 0; c < n; c++) {
      var vals = sample.map(function (r) { return r[c] || ''; }).filter(Boolean);
      if (!vals.length) continue;
      var dates = vals.filter(function (v) { return parseDate(v); }).length / vals.length;
      var amts = vals.filter(function (v) { return parseAmount(v) !== null && /[.,]\d{1,2}$|^[+-]/.test(v.replace(/\s/g, '')); }).length / vals.length;
      var len = vals.reduce(function (s, v) { return s + (parseDate(v) || parseAmount(v) !== null ? 0 : v.length); }, 0) / vals.length;
      if (dates > bd) { bd = dates; best.date = c; }
      if (amts > ba) { ba = amts; best.amount = c; }
      if (len > bl) { bl = len; best.label = c; }
    }
    return { date: bd >= 0.6 ? best.date : -1, amount: ba >= 0.6 ? best.amount : -1, credit: -1, debit: -1, label: bl > 4 ? best.label : -1, label2: -1 };
  }

  /* Renvoie { headerRow (-1 s'il n'y a pas de titres), headers, columns: { date, amount, credit, debit, label, label2 } } (numéros de colonnes, -1 = aucune). */
  function detect(rows) {
    for (var i = 0; i < Math.min(rows.length, 25); i++) {
      var cols = headerColumns(rows[i]);
      var nums = rows[i].filter(function (c) { return parseAmount(c) !== null && /\d/.test(c); }).length;
      if (nums === 0 && cols.date >= 0 && (cols.amount >= 0 || cols.credit >= 0 || cols.debit >= 0)) {
        return { headerRow: i, headers: rows[i], columns: cols };
      }
    }
    var width = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    var headers = []; for (var k = 0; k < width; k++) headers.push('Colonne ' + (k + 1));
    return { headerRow: -1, headers: headers, columns: contentColumns(rows) };
  }

  /* ---------- Lire les opérations ---------- */
  /* choix : { headerRow, date, amount, credit, debit, label, label2, invert } (numéros de colonnes, -1 = aucune ; invert : signes inversés)
   * Renvoie { items: [{ date, amount (centimes, négatif = argent sorti), label, line }], rejected: nombre de lignes ignorées }. */
  function read(rows, choix) {
    var items = [], rejected = 0;
    for (var i = choix.headerRow + 1; i < rows.length; i++) {
      var r = rows[i];
      var date = choix.date >= 0 ? parseDate(r[choix.date]) : '';
      var amount = null;
      if (choix.amount >= 0) amount = parseAmount(r[choix.amount]);
      else if (choix.credit >= 0 || choix.debit >= 0) {
        var cr = choix.credit >= 0 ? parseAmount(r[choix.credit]) : null, de = choix.debit >= 0 ? parseAmount(r[choix.debit]) : null;
        if (cr !== null || de !== null) amount = Math.abs(cr || 0) - Math.abs(de || 0);
      }
      if (!date || amount === null || amount === 0) { rejected++; continue; }
      if (choix.invert) amount = -amount;
      items.push({ date: date, amount: amount, label: buildLabel(choix.label >= 0 ? r[choix.label] : '', choix.label2 >= 0 ? r[choix.label2] : ''), line: i + 1 });
    }
    return { items: items, rejected: rejected };
  }

  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function buildLabel(a, b) {
    a = clean(a); b = clean(b);
    var out = a && b && a.toLowerCase() !== b.toLowerCase() ? a + ' · ' + b : a || b;
    return out.slice(0, 80);
  }

  /* ---------- Deviner la catégorie ---------- */
  var RULES = {
    expense: [
      ['Courses', ['delhaize', 'colruyt', 'aldi', 'lidl', 'carrefour', 'albert heijn', ' okay ', ' spar ', 'intermarche', 'cora ', 'boucherie', 'boulangerie', 'bakkerij', 'supermarch', 'match ', 'proxy delhaize', 'bio planet']],
      ['Transport', ['shell', 'q8', 'esso ', 'texaco', 'lukoil', 'totalenergies station', 'sncb', 'nmbs', 'stib', 'mivb', ' tec ', 'de lijn', 'parking', 'telepeage', 'viapass', 'garage', 'carwash', 'uber', 'bolt ']],
      ['Santé', ['pharmac', 'apotheek', 'mutualit', 'mutualite', 'dentiste', 'tandarts', 'docteur', 'huisarts', 'hopital', 'ziekenhuis', 'optic', 'solidaris', 'partenamut', 'kine']],
      ['Abonnements', ['netflix', 'spotify', 'disney', 'proximus', 'telenet', 'orange belgium', 'voo ', 'scarlet', 'youtube', 'prime video', 'apple.com', 'google play', 'mobile vikings', 'streaming', 'abonnement', 'dazn', 'playstation', 'xbox']],
      ['Logement', ['loyer', 'huur', 'engie', 'luminus', 'electrabel', 'eneco', 'vivaqua', 'swde', 'pidpa', 'sibelga', 'ores ', 'fluvius', 'assurance habitation', 'brandverzekering', 'immo', 'syndic', 'ikea', 'brico', 'hubo', 'gamma', 'castorama']],
      ['Loisirs', ['restaurant', 'resto', 'cafe ', 'brasserie', 'cinema', 'kinepolis', 'pizza', 'mcdonald', 'burger king', 'steam', 'fnac', 'decathlon', 'bar ', 'friterie', 'frituur', 'booking.com', 'airbnb', 'ryanair', 'brussels airlines']]
    ],
    income: [
      ['Salaire', ['salaire', 'loon', 'wedde', 'paie ', 'employeur', 'remuneration']],
      ['Allocations', ['allocation', 'kinderbijslag', 'onem', 'rva', 'actiris', 'forem', 'vdab', 'pension', 'groeipakket', 'famifed']],
      ['Remboursement', ['remboursement', 'terugbetaling', 'mutualite', 'mutualit', 'ziekenfonds']]
    ]
  };
  function words(s) { return ' ' + norm(s) + ' '; }

  /* Les trois premiers mots du libellé hors chiffres : « DELHAIZE LE LION 1234 BRUXELLES » → « delhaize le lion ». */
  function key(label) { return norm(label).replace(/\d+/g, ' ').split(/\s+/).filter(Boolean).slice(0, 3).join(' '); }

  /* history : les opérations déjà dans le carnet. Une catégorie déjà choisie pour le même commerçant passe avant les mots-clés. */
  function makeGuesser(history, categoriesByType) {
    var learned = { expense: {}, income: {} };
    history.forEach(function (x) {
      if (x.type !== 'expense' && x.type !== 'income') return;
      var k = key(x.label); if (!k) return;
      if (!learned[x.type][k] || (x.cat !== 'Autre' && x.cat !== 'Autre revenu')) learned[x.type][k] = x.cat;
    });
    return function (type, label) {
      var list = categoriesByType[type], fallback = list[list.length - 1], k = key(label);
      if (k && learned[type][k] && list.indexOf(learned[type][k]) >= 0) return learned[type][k];
      var w = words(label);
      for (var i = 0; i < RULES[type].length; i++) {
        var cat = RULES[type][i][0];
        if (list.indexOf(cat) < 0) continue;
        for (var j = 0; j < RULES[type][i][1].length; j++) if (w.indexOf(RULES[type][i][1][j]) >= 0) return cat;
      }
      return fallback;
    };
  }

  /* ---------- Proposer ---------- */
  function sig(date, type, amount, label) { return date + '|' + type + '|' + amount + '|' + norm(label).replace(/ /g, '').slice(0, 40); }
  function loose(date, type, amount) { return date + '|' + type + '|' + amount; }

  /*
   * items     : ce que read() a lu
   * existing  : les opérations du carnet (ledger.items())
   * accountId : le compte qui recevra l'import (les doublons se cherchent sur ce compte)
   * categories: { expense: [...], income: [...] } (ledger.categories)
   * Renvoie [{ date, type, amount (> 0), label, category, dup: '' | 'same' | 'maybe', line }]
   *   dup 'same'  : la même opération (date, montant, libellé) est déjà dans le carnet ;
   *   dup 'maybe' : même date et même montant, libellé différent (saisie à la main ?).
   */
  function prepare(items, existing, accountId, categories) {
    var guess = makeGuesser(existing, categories);
    var exact = {}, looseCount = {};
    existing.forEach(function (x) {
      if (x.accountId !== accountId || (x.type !== 'expense' && x.type !== 'income')) return;
      var s = sig(x.date, x.type, x.amount, x.label), l = loose(x.date, x.type, x.amount);
      exact[s] = (exact[s] || 0) + 1; looseCount[l] = (looseCount[l] || 0) + 1;
    });
    var out = items.map(function (it) {
      var type = it.amount < 0 ? 'expense' : 'income', amount = Math.abs(it.amount);
      return { date: it.date, type: type, amount: amount, label: it.label, category: guess(type, it.label), dup: '', line: it.line };
    });
    /* D'abord les « mêmes », puis les « peut-être » sur ce qui reste : une même dépense répétée deux fois le même jour compte pour deux. */
    out.forEach(function (o) {
      var s = sig(o.date, o.type, o.amount, o.label);
      if (exact[s] > 0) { exact[s]--; o.dup = 'same'; var l = loose(o.date, o.type, o.amount); looseCount[l]--; }
    });
    out.forEach(function (o) {
      if (o.dup) return;
      var l = loose(o.date, o.type, o.amount);
      if (looseCount[l] > 0) { looseCount[l]--; o.dup = 'maybe'; }
    });
    return out;
  }

  C.CsvImport = { parse: parse, detect: detect, read: read, prepare: prepare, parseDate: parseDate, parseAmount: parseAmount };
})(typeof window !== 'undefined' ? window : globalThis);
