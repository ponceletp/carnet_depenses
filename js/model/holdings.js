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
 * Montants en centimes. Dates « AAAA-MM-JJ ». Parts (shares) : nombre décimal > 0, facultatif, seulement pour
 * les versements et les retraits. Les anciennes lignes, sans parts, restent valables telles quelles.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, T = C.Tracking;

  var MAX_HOLDINGS = 30;
  var MAX_SHARE_DECIMALS = 6;

  /* Un nombre de parts acceptable : > 0, fini, au plus 6 décimales (arrondi au millionième). null = pas de parts. */
  function cleanShares(v) {
    if (v === null || v === undefined) return null;
    if (typeof v !== 'number' || !isFinite(v) || v <= 0) return undefined;     // undefined = invalide
    return Math.round(v * 1e6) / 1e6 || undefined;
  }

  function isoOf(d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }

  function cleanState(raw) {
    var s = { holdings: [], entries: [] };
    if (!raw || !Array.isArray(raw.holdings) || !Array.isArray(raw.entries)) return s;
    raw.holdings.forEach(function (h) {
      if (h && typeof h.id === 'string' && typeof h.name === 'string') s.holdings.push({ id: h.id, name: h.name.slice(0, 40) });
    });
    raw.entries.forEach(function (e) {
      if (!e || typeof e.id !== 'string' || T.TYPES.indexOf(e.type) < 0) return;
      if (!s.holdings.some(function (h) { return h.id === e.holdingId; })) return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !Number.isInteger(e.amount) || e.amount < 0) return;
      var x = { id: e.id, holdingId: e.holdingId, type: e.type, date: e.date, amount: e.amount };
      if (typeof e.ledgerItemId === 'string') x.ledgerItemId = e.ledgerItemId;
      if (e.type !== 'value' && cleanShares(e.shares)) x.shares = cleanShares(e.shares);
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
    function summary(date) {
      date = date || today();
      var list = state.holdings.map(function (h) {
        var es = entriesOf(h.id);
        return { holding: copy(h), position: T.position(es, date), annual: T.annualized([es], date), count: es.length };
      });
      var lists = state.holdings.map(function (h) { return entriesOf(h.id); });
      /* Le total ne se calcule pas sur toutes les lignes mélangées (un relevé ne vaut que pour son placement) : on additionne. */
      var total = list.reduce(function (t, x) {
        var p = x.position;
        t.value += p.value; t.deposited += p.deposited; t.withdrawn += p.withdrawn; t.netInvested += p.netInvested;
        t.estimated = t.estimated || p.estimated;
        return t;
      }, { value: 0, deposited: 0, withdrawn: 0, netInvested: 0, estimated: false });
      total.gain = total.value - total.netInvested;
      total.gainPct = total.netInvested > 0 ? total.gain / total.netInvested : null;
      var positive = list.reduce(function (s, x) { return s + Math.max(0, x.position.value); }, 0);
      list.forEach(function (x) { x.share = positive > 0 ? Math.max(0, x.position.value) / positive : 0; });
      return { date: date, list: list, total: total, annual: T.annualized(lists, date) };
    }

    /* Évolution de la valeur totale et du montant versé net, mois par mois, jusqu'à la date donnée. */
    function series(date) {
      return T.series(state.holdings.map(function (h) { return entriesOf(h.id); }), date || today());
    }

    /* ---------------- Placements ---------------- */
    function addHolding(name) {
      name = String(name || '').trim();
      if (!name) return { ok: false, error: 'name-empty' };
      if (state.holdings.some(function (h) { return h.name.toLowerCase() === name.toLowerCase(); })) return { ok: false, error: 'name-duplicate' };
      if (state.holdings.length >= MAX_HOLDINGS) return { ok: false, error: 'max' };
      var h = { id: U.uid(), name: name.slice(0, 40) };
      state.holdings.push(h);
      commit();
      return { ok: true, holding: copy(h) };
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
      return null;
    }

    /* f : { holdingId, type, date, amount (centimes), shares (facultatif), ledgerItemId (facultatif) } */
    function addEntry(f) {
      var err = checkEntry(f);
      if (err) return { ok: false, error: err };
      var e = { id: U.uid(), holdingId: f.holdingId, type: f.type, date: f.date, amount: f.amount };
      if (typeof f.ledgerItemId === 'string') e.ledgerItemId = f.ledgerItemId;
      if (cleanShares(f.shares)) e.shares = cleanShares(f.shares);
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
      onChange: bus.on, today: today,
      holdings: holdings, holding: holding, entries: entries, entry: entry, summary: summary, series: series,
      addHolding: addHolding, removeHolding: removeHolding,
      checkEntry: checkEntry, addEntry: addEntry, setShares: setShares, removeEntry: removeEntry, undo: undo
    };
  }

  Holdings.MAX_HOLDINGS = MAX_HOLDINGS;
  Holdings.MAX_SHARE_DECIMALS = MAX_SHARE_DECIMALS;
  C.Holdings = Holdings;
})(typeof window !== 'undefined' ? window : globalThis);
