/*
 * MODÈLE · holdings.js  (« Mes placements réels » : la liste de vos placements et leur historique)
 *
 * À ne pas confondre avec portfolio.js, qui garde des placements IMAGINAIRES pour la simulation.
 * Ici, on enregistre ce qui s'est vraiment passé : versements, retraits et relevés de valeur.
 * Les calculs (valeur, gain, rendement annualisé, évolution) sont dans tracking.js.
 *
 * Comme ledger.js : il ne touche jamais à la page, enregistre puis prévient (onChange), et les méthodes qui
 * modifient renvoient { ok: true, ... } ou { ok: false, error: 'code' }.
 *
 * Le lien avec « Mes comptes » : quand un versement débite un compte, le CONTRÔLEUR crée l'opération dans le
 * grand livre (ledger.js) et note son identifiant ici (ledgerItemId). Ce modèle ne connaît pas le grand livre.
 *
 * Un placement peut aussi avoir (tout est facultatif, les anciens placements restent valables sans) :
 *   kind         son type : actions/ETF, épargne-pension, assurance-vie, compte d'épargne, obligations, autre ;
 *   lockedUntil  la date jusqu'à laquelle l'argent est bloqué (ex. épargne-pension) ;
 *   chartHidden  vrai = le placement n'est pas dessiné dans le graphique d'évolution (il n'apparaît pas non plus dans le total, les cartes, la répartition et l'historique de l'onglet).
 *
 * Montants en centimes. Dates « AAAA-MM-JJ ». Parts (shares) : nombre décimal > 0, facultatif, seulement pour
 * les versements et les retraits. Les anciennes lignes, sans parts, restent valables telles quelles.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, T = C.Tracking;

  var MAX_HOLDINGS = 30;
  var KINDS = ['equity', 'pension', 'life', 'savings', 'bonds', 'other'];

  function cleanKind(k) { return KINDS.indexOf(k) >= 0 ? k : ''; }
  function cleanLock(d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ''; }
  var MAX_SHARE_DECIMALS = 6;

  /* Un nombre de parts acceptable : > 0, fini, au plus 6 décimales (arrondi au millionième). null = pas de parts. */
  function cleanShares(v) {
    if (v === null || v === undefined) return null;
    if (typeof v !== 'number' || !isFinite(v) || v <= 0) return undefined;     // undefined = invalide
    return Math.round(v * 1e6) / 1e6 || undefined;
  }

  function isoOf(d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }

  function cleanState(raw) {
    var s = { holdings: [], entries: [], realGain: false, avgMonths: 6 };
    if (!raw || !Array.isArray(raw.holdings) || !Array.isArray(raw.entries)) return s;
    s.realGain = raw.realGain === true;
    if (raw.avgMonths === 3 || raw.avgMonths === 6 || raw.avgMonths === 12) s.avgMonths = raw.avgMonths;
    raw.holdings.forEach(function (h) {
      if (!h || typeof h.id !== 'string' || typeof h.name !== 'string') return;
      var x = { id: h.id, name: h.name.slice(0, 40) };
      if (cleanKind(h.kind)) x.kind = h.kind;
      if (cleanLock(h.lockedUntil)) x.lockedUntil = h.lockedUntil;
      if (h.chartHidden === true) x.chartHidden = true;
      s.holdings.push(x);
    });
    raw.entries.forEach(function (e) {
      if (!e || typeof e.id !== 'string' || T.TYPES.indexOf(e.type) < 0) return;
      if (!s.holdings.some(function (h) { return h.id === e.holdingId; })) return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !Number.isInteger(e.amount) || e.amount < 0) return;
      var x = { id: e.id, holdingId: e.holdingId, type: e.type, date: e.date, amount: e.amount };
      if (typeof e.ledgerItemId === 'string') x.ledgerItemId = e.ledgerItemId;
      if (e.type !== 'value' && cleanShares(e.shares)) x.shares = cleanShares(e.shares);
      if (e.type !== 'value' && Number.isInteger(e.accountAmount) && e.accountAmount > 0 && e.accountAmount !== e.amount) x.accountAmount = e.accountAmount;
      if (e.check === true) x.check = true;
      s.entries.push(x);
    });
    return s;
  }

  /* now : date « d'aujourd'hui » (modifiable pour les tests). */
  function Holdings(storage, now) {
    var bus = U.emitter();
    var state = cleanState(storage.read());

    function today() { return isoOf(now || new Date()); }
    function commit() { storage.write(state); bus.emit(); }
    function copy(x) { return JSON.parse(JSON.stringify(x)); }
    function findHolding(id) { for (var i = 0; i < state.holdings.length; i++) if (state.holdings[i].id === id) return state.holdings[i]; return null; }
    function entriesOf(holdingId) { return state.entries.filter(function (e) { return e.holdingId === holdingId; }); }

    /* ---------------- Lecture ---------------- */
    function holdings() { return state.holdings.map(copy); }
    function holding(id) { var h = findHolding(id); return h ? copy(h) : null; }
    function entry(id) { for (var i = 0; i < state.entries.length; i++) if (state.entries[i].id === id) return copy(state.entries[i]); return null; }

    /* Les lignes, les plus récentes d'abord (un relevé passe après les versements du même jour). Filtre facultatif par placement. */
    function entries(holdingId) {
      var order = { value: 0, withdrawal: 1, deposit: 2 };
      return state.entries.filter(function (e) { return !holdingId || e.holdingId === holdingId; })
        .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : order[a.type] - order[b.type]; })
        .map(copy);
    }

    /* Situation de chaque placement et du total à la date donnée (par défaut aujourd'hui). */
    /* shownOnly : ne compter que les placements affichés (ceux que le menu « Placements affichés » n'a pas masqués). */
    function summary(date, shownOnly) {
      date = date || today();
      var chosen = state.holdings.filter(function (h) { return !shownOnly || !h.chartHidden; });
      var list = chosen.map(function (h) {
        var es = entriesOf(h.id);
        return { holding: copy(h), position: T.position(es, date, state.realGain), annual: T.annualized([es], date, state.realGain), count: es.length };
      });
      var lists = chosen.map(function (h) { return entriesOf(h.id); });
      /* Le total ne se calcule pas sur toutes les lignes mélangées (un relevé ne vaut que pour son placement) : on additionne. */
      var total = list.reduce(function (t, x) {
        var p = x.position;
        t.fees += p.fees;
        t.value += p.value; t.deposited += p.deposited; t.withdrawn += p.withdrawn; t.netInvested += p.netInvested;
        t.estimated = t.estimated || p.estimated;
        return t;
      }, { value: 0, deposited: 0, withdrawn: 0, netInvested: 0, fees: 0, estimated: false });
      total.gain = total.value - total.netInvested;
      total.gainPct = total.netInvested > 0 ? total.gain / total.netInvested : null;
      var positive = list.reduce(function (s, x) { return s + Math.max(0, x.position.value); }, 0);
      list.forEach(function (x) { x.share = positive > 0 ? Math.max(0, x.position.value) / positive : 0; });
      return { date: date, list: list, total: total, annual: T.annualized(lists, date, state.realGain) };
    }

    /*
     * De quoi alimenter une simulation à partir des placements réels (tous : c'est l'appelant qui choisit).
     * Pour chacun : valeur à la date (en centimes), rendement annualisé observé (fraction, ou null si on ne peut pas le calculer)
     * et versement mensuel moyen des 12 derniers mois (versements − retraits, en centimes, jamais négatif).
     */
    function forSimulation(date) {
      date = date || today();
      var from = new Date(date + 'T00:00:00'); from.setFullYear(from.getFullYear() - 1);
      var since = isoOf(from);
      return summary(date).list.map(function (x) {
        var net = 0;
        entriesOf(x.holding.id).forEach(function (e) {
          if (e.date <= since || e.date > date) return;
          if (e.type === 'deposit') net += e.amount; else if (e.type === 'withdrawal') net -= e.amount;
        });
        return {
          id: x.holding.id, name: x.holding.name,
          value: Math.max(0, x.position.value),
          hasValue: !!x.position.hasValue,
          rate: x.position.hasValue && x.annual.rate !== null ? x.annual.rate : null,
          rateDays: x.annual.days,
          monthly: Math.max(0, Math.round(net / 12))
        };
      });
    }

    /* Évolution de la valeur totale et du montant versé net, mois par mois, jusqu'à la date donnée. */
    function series(date) {
      return T.series(state.holdings.filter(function (h) { return !h.chartHidden; })
        .map(function (h) { return entriesOf(h.id); }), date || today(), state.realGain);
    }


    /*
     * Ce que les placements rapportent par mois : variation du gain (valeur − net versé, hors frais) d'un mois sur l'autre.
     * Moyenne sur les n derniers mois COMPLETS (le mois de `date` est en cours : il est donné à part, sans entrer dans la moyenne).
     * Un mois avant la première opération d'un placement ne compte pas pour lui : la moyenne porte alors sur moins de n mois.
     * Sans relevé de valeur, un placement vaut ce qu'on y a versé : son gain reste nul (voir tracking.js).
     */
    function monthEnd(ym) {
      var y = +ym.slice(0, 4), m = +ym.slice(5, 7);
      return ym + '-' + U.pad(new Date(y, m, 0).getDate());
    }
    function gainAt(es, date) { return T.position(es, date, false).gain; }
    function monthlyGain(date, n, shownOnly) {
      date = date || today();
      n = n === 3 || n === 12 ? n : 6;
      var cur = date.slice(0, 7);
      var chosen = state.holdings.filter(function (h) { return !shownOnly || !h.chartHidden; });
      var data = chosen.map(function (h) {
        var es = entriesOf(h.id);
        var first = es.reduce(function (m, e) { return !m || e.date < m ? e.date : m; }, '');
        return { holding: copy(h), es: es, firstMonth: first ? first.slice(0, 7) : null };
      });
      function gainOf(d, ym) {   // gain d'un mois (ym) jusqu'à la date d ; 0 si le placement n'existait pas encore ce mois-là
        var prev = U.shiftMonth(ym, -1);
        return d.firstMonth && ym >= d.firstMonth
          ? gainAt(d.es, d.end) - (prev >= d.firstMonth ? gainAt(d.es, monthEnd(prev)) : 0) : null;
      }
      var months = [];
      for (var i = n; i >= 1; i--) {
        var ym = U.shiftMonth(cur, -i), total = 0, active = false;
        data.forEach(function (d) {
          d.end = monthEnd(ym);
          var g = gainOf(d, ym);
          if (g !== null) { total += g; active = true; }
        });
        if (active) months.push({ month: ym, gain: total });
      }
      var perHolding = data.map(function (d) {
        var gs = [];
        for (var i = n; i >= 1; i--) {
          var ym = U.shiftMonth(cur, -i); d.end = monthEnd(ym);
          var g = gainOf(d, ym); if (g !== null) gs.push(g);
        }
        return { holding: d.holding, count: gs.length, average: gs.length ? Math.round(gs.reduce(function (a, b) { return a + b; }, 0) / gs.length) : null };
      });
      var current = 0;
      data.forEach(function (d) { d.end = date; var g = gainOf(d, cur); if (g !== null) current += g; });
      var sum = months.reduce(function (a, m) { return a + m.gain; }, 0);
      var anyValue = data.some(function (d) { return T.position(d.es, date, false).hasValue; });
      return {
        n: n, months: months, average: months.length ? Math.round(sum / months.length) : null,
        currentMonth: cur, current: current, perHolding: perHolding, hasValue: anyValue
      };
    }
    function avgMonths() { return state.avgMonths; }
    function setAvgMonths(n) { if (n !== 3 && n !== 6 && n !== 12) return; state.avgMonths = n; commit(); }

    /* Mode « gain réel » : le gain, le coût et le rendement tiennent compte des frais (voir tracking.js). */
    function realGain() { return state.realGain; }
    function setRealGain(on) { state.realGain = !!on; commit(); }

    /* ---------------- Placements ---------------- */
    /* Vérifie type et date de blocage (facultatifs : '' ou absent = non précisé). Renvoie un code d'erreur ou null. */
    function checkTraits(o) {
      if (o.kind && cleanKind(o.kind) === '') return 'invalid-kind';
      if (o.lockedUntil && cleanLock(o.lockedUntil) === '') return 'invalid-lock';
      return null;
    }
    function applyTraits(h, o) {
      if (cleanKind(o.kind)) h.kind = o.kind; else delete h.kind;
      if (cleanLock(o.lockedUntil)) h.lockedUntil = o.lockedUntil; else delete h.lockedUntil;
    }

    /* opts : { kind, lockedUntil } facultatifs */
    function addHolding(name, opts) {
      opts = opts || {};
      var bad = checkTraits(opts);
      if (bad) return { ok: false, error: bad };
      name = String(name || '').trim();
      if (!name) return { ok: false, error: 'name-empty' };
      if (state.holdings.some(function (h) { return h.name.toLowerCase() === name.toLowerCase(); })) return { ok: false, error: 'name-duplicate' };
      if (state.holdings.length >= MAX_HOLDINGS) return { ok: false, error: 'max' };
      var h = { id: U.uid(), name: name.slice(0, 40) };
      applyTraits(h, opts);
      state.holdings.push(h);
      commit();
      return { ok: true, holding: copy(h) };
    }

    /* Change le type et la date de blocage d'un placement ('' pour les effacer). */
    function updateHolding(id, opts) {
      var h = findHolding(id);
      if (!h) return { ok: false, error: 'no-holding' };
      var bad = checkTraits(opts || {});
      if (bad) return { ok: false, error: bad };
      applyTraits(h, opts || {});
      commit();
      return { ok: true, holding: copy(h) };
    }

    /* Montre ou cache un placement dans le graphique d'évolution. */
    function setChartHidden(id, hidden) {
      var h = findHolding(id);
      if (!h) return { ok: false, error: 'no-holding' };
      if (hidden) h.chartHidden = true; else delete h.chartHidden;
      commit();
      return { ok: true };
    }

    /* Choisit en une fois les placements dessinés dans le graphique : tous les autres sont masqués. */
    function setChartVisible(ids) {
      state.holdings.forEach(function (h) {
        if (ids.indexOf(h.id) >= 0) delete h.chartHidden; else h.chartHidden = true;
      });
      commit();
      return { ok: true };
    }

    /* Supprime le placement et tout son historique. Renvoie un reçu pour undo() (avec les lignes supprimées). */
    function removeHolding(id) {
      var i = state.holdings.findIndex(function (h) { return h.id === id; });
      if (i < 0) return null;
      var removed = [];
      state.entries.forEach(function (e, idx) { if (e.holdingId === id) removed.push({ entry: e, index: idx }); });
      var receipt = { kind: 'holding', holding: state.holdings[i], index: i, entries: removed };
      state.holdings.splice(i, 1);
      state.entries = state.entries.filter(function (e) { return e.holdingId !== id; });
      commit();
      return receipt;
    }

    /* ---------------- Lignes ---------------- */
    /* Vérifie une ligne SANS l'enregistrer. Renvoie null si elle est acceptable, sinon un code d'erreur.
     * Utile au contrôleur pour tout vérifier avant de toucher au grand livre. */
    function checkEntry(f) {
      if (!findHolding(f.holdingId)) return 'no-holding';
      if (T.TYPES.indexOf(f.type) < 0) return 'invalid-type';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date || '')) return 'invalid-date';
      if (f.date > today()) return 'future-date';
      if (!Number.isInteger(f.amount) || f.amount < 0 || (f.amount === 0 && f.type !== 'value')) return 'invalid-amount';
      if (f.shares !== undefined && f.shares !== null) {
        if (f.type === 'value') return 'shares-not-allowed';
        if (cleanShares(f.shares) === undefined) return 'invalid-shares';
      }
      if (f.accountAmount !== undefined && f.accountAmount !== null) {
        if (f.type === 'value') return 'account-amount-not-allowed';
        if (!Number.isInteger(f.accountAmount) || f.accountAmount <= 0) return 'invalid-account-amount';
      }
      return null;
    }

    /* f : { holdingId, type, date, amount (centimes), shares (facultatif), ledgerItemId (facultatif) } */
    function addEntry(f) {
      var err = checkEntry(f);
      if (err) return { ok: false, error: err };
      var e = { id: U.uid(), holdingId: f.holdingId, type: f.type, date: f.date, amount: f.amount };
      if (typeof f.ledgerItemId === 'string') e.ledgerItemId = f.ledgerItemId;
      if (cleanShares(f.shares)) e.shares = cleanShares(f.shares);
      if (f.accountAmount && f.accountAmount !== f.amount) e.accountAmount = f.accountAmount;
      if (f.check === true) e.check = true;
      state.entries.push(e);
      commit();
      return { ok: true, entry: copy(e) };
    }

    /* Ajoute, change ou efface (shares = null) le nombre de parts d'un versement ou d'un retrait déjà enregistré.
     * Utile pour compléter les anciennes lignes. */
    function setShares(id, shares) {
      var e = null;
      for (var i = 0; i < state.entries.length; i++) if (state.entries[i].id === id) e = state.entries[i];
      if (!e) return { ok: false, error: 'no-entry' };
      if (e.type === 'value') return { ok: false, error: 'shares-not-allowed' };
      var v = cleanShares(shares);
      if (v === undefined) return { ok: false, error: 'invalid-shares' };
      if (v === null) delete e.shares; else e.shares = v;
      commit();
      return { ok: true };
    }

    /* Change le montant réellement prélevé / crédité d'une ligne (null = identique au montant du placement : pas de frais). */
    function setAccountAmount(id, amount) {
      var e = null;
      for (var i = 0; i < state.entries.length; i++) if (state.entries[i].id === id) e = state.entries[i];
      if (!e) return { ok: false, error: 'no-entry' };
      if (e.type === 'value') return { ok: false, error: 'account-amount-not-allowed' };
      if (amount !== null && (!Number.isInteger(amount) || amount <= 0)) return { ok: false, error: 'invalid-account-amount' };
      if (amount === null || amount === e.amount) delete e.accountAmount; else e.accountAmount = amount;
      commit();
      return { ok: true };
    }

    /* Marque (ou démarque) une ligne « à vérifier » : une erreur à corriger, un document manquant… */
    function setEntryCheck(id, on) {
      for (var i = 0; i < state.entries.length; i++) if (state.entries[i].id === id) {
        if (on) state.entries[i].check = true; else delete state.entries[i].check;
        commit();
        return { ok: true };
      }
      return { ok: false, error: 'no-entry' };
    }

    function removeEntry(id) {
      var i = state.entries.findIndex(function (e) { return e.id === id; });
      if (i < 0) return null;
      var receipt = { kind: 'entry', entry: state.entries[i], index: i };
      state.entries.splice(i, 1);
      commit();
      return receipt;
    }

    function undo(receipt) {
      if (!receipt) return false;
      if (receipt.kind === 'holding') {
        state.holdings.splice(Math.min(receipt.index, state.holdings.length), 0, receipt.holding);
        receipt.entries.forEach(function (r) { state.entries.splice(Math.min(r.index, state.entries.length), 0, r.entry); });
      } else {
        state.entries.splice(Math.min(receipt.index, state.entries.length), 0, receipt.entry);
      }
      commit();
      return true;
    }

    return {
      onChange: bus.on, today: today, usesLedgerItem: function (itemId) { return state.entries.some(function (e) { return e.ledgerItemId === itemId; }); }, realGain: realGain, setRealGain: setRealGain, monthlyGain: monthlyGain, avgMonths: avgMonths, setAvgMonths: setAvgMonths,
      holdings: holdings, holding: holding, entries: entries, entry: entry, summary: summary, series: series, forSimulation: forSimulation,
      addHolding: addHolding, updateHolding: updateHolding, setChartHidden: setChartHidden, setChartVisible: setChartVisible, removeHolding: removeHolding,
      checkEntry: checkEntry, addEntry: addEntry, setShares: setShares, setAccountAmount: setAccountAmount, setEntryCheck: setEntryCheck, removeEntry: removeEntry, undo: undo
    };
  }

  Holdings.MAX_HOLDINGS = MAX_HOLDINGS;
  Holdings.KINDS = KINDS;
  Holdings.MAX_SHARE_DECIMALS = MAX_SHARE_DECIMALS;
  C.Holdings = Holdings;
})(typeof window !== 'undefined' ? window : globalThis);
