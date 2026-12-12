/*
 * MODÈLE · shared.js  (« Entre nous » : régler ses comptes avec une ou plusieurs personnes)
 *
 * Il garde :
 *   - les personnes (un décompte par personne : conjoint, ami, voyage…) ;
 *   - leurs lignes : dépenses payées par vous ou par elle, et remboursements.
 * Les calculs (qui doit combien) sont dans settlement.js.
 *
 * Comme ledger.js et holdings.js : il ne touche jamais à la page, enregistre puis prévient (onChange), et les méthodes
 * qui modifient renvoient { ok: true, ... } ou { ok: false, error: 'code' }.
 *
 * Le lien avec « Mes comptes » : quand une ligne vous concerne (vous avez payé, ou remboursé, ou été remboursé), le
 * CONTRÔLEUR crée l'opération dans le grand livre (ledger.js) et note son identifiant ici (ledgerItemId). Ce modèle ne
 * connaît pas le grand livre.
 *
 * Montants en centimes. Dates « AAAA-MM-JJ ».
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, S = C.Settlement;

  var MAX_PEOPLE = 20;
  var TYPES = ['expense', 'payment'];
  var PAYERS = ['me', 'other'];

  function isoOf(d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }
  function isCents(v) { return Number.isInteger(v) && v >= 0; }

  function cleanState(raw) {
    var s = { people: [], entries: [] };
    if (!raw || !Array.isArray(raw.people) || !Array.isArray(raw.entries)) return s;
    raw.people.forEach(function (p) {
      if (p && typeof p.id === 'string' && typeof p.name === 'string') s.people.push({ id: p.id, name: p.name.slice(0, 30) });
    });
    raw.entries.forEach(function (e) {
      if (!e || typeof e.id !== 'string' || TYPES.indexOf(e.type) < 0 || PAYERS.indexOf(e.payer) < 0) return;
      if (!s.people.some(function (p) { return p.id === e.personId; })) return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !Number.isInteger(e.amount) || e.amount <= 0) return;
      var x = { id: e.id, personId: e.personId, type: e.type, date: e.date, payer: e.payer, amount: e.amount,
                label: typeof e.label === 'string' ? e.label.slice(0, 60) : '' };
      if (e.type === 'expense') {
        x.personalMe = isCents(e.personalMe) ? e.personalMe : 0;
        x.personalOther = isCents(e.personalOther) ? e.personalOther : 0;
        x.myPct = Number.isInteger(e.myPct) && e.myPct >= 0 && e.myPct <= 100 ? e.myPct : S.DEFAULT_PCT;
        if (x.personalMe + x.personalOther > x.amount) return;
      }
      if (typeof e.ledgerItemId === 'string') x.ledgerItemId = e.ledgerItemId;
      s.entries.push(x);
    });
    return s;
  }

  /* now : date « d'aujourd'hui » (modifiable pour les tests). */
  function Shared(storage, now) {
    var bus = U.emitter();
    var state = cleanState(storage.read());

    function today() { return isoOf(now || new Date()); }
    function commit() { storage.write(state); bus.emit(); }
    function copy(x) { return JSON.parse(JSON.stringify(x)); }
    function findPerson(id) { for (var i = 0; i < state.people.length; i++) if (state.people[i].id === id) return state.people[i]; return null; }
    function entriesOf(personId) { return state.entries.filter(function (e) { return e.personId === personId; }); }

    /* ---------------- Lecture ---------------- */
    function people() { return state.people.map(copy); }
    function person(id) { var p = findPerson(id); return p ? copy(p) : null; }
    function entry(id) { for (var i = 0; i < state.entries.length; i++) if (state.entries[i].id === id) return copy(state.entries[i]); return null; }

    /* Les lignes d'une personne, les plus récentes d'abord. */
    function entries(personId) {
      return entriesOf(personId).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }).map(copy);
    }

    /* Situation avec une personne (voir Settlement.totals). */
    function summary(personId) { return S.totals(entriesOf(personId)); }

    /* ---------------- Personnes ---------------- */
    function addPerson(name) {
      name = String(name || '').trim();
      if (!name) return { ok: false, error: 'name-empty' };
      if (state.people.some(function (p) { return p.name.toLowerCase() === name.toLowerCase(); })) return { ok: false, error: 'name-duplicate' };
      if (state.people.length >= MAX_PEOPLE) return { ok: false, error: 'max' };
      var p = { id: U.uid(), name: name.slice(0, 30) };
      state.people.push(p);
      commit();
      return { ok: true, person: copy(p) };
    }

    /* Supprime la personne et tout son historique. Renvoie un reçu pour undo(). */
    function removePerson(id) {
      var i = state.people.findIndex(function (p) { return p.id === id; });
      if (i < 0) return null;
      var removed = [];
      state.entries.forEach(function (e, idx) { if (e.personId === id) removed.push({ entry: e, index: idx }); });
      var receipt = { kind: 'person', person: state.people[i], index: i, entries: removed };
      state.people.splice(i, 1);
      state.entries = state.entries.filter(function (e) { return e.personId !== id; });
      commit();
      return receipt;
    }

    /* ---------------- Lignes ---------------- */
    /* Vérifie une ligne SANS l'enregistrer. Renvoie null si elle est acceptable, sinon un code d'erreur.
     * f : { personId, type, date, payer, amount, personalMe, personalOther, myPct, label } */
    function checkEntry(f) {
      if (!findPerson(f.personId)) return 'no-person';
      if (TYPES.indexOf(f.type) < 0) return 'invalid-type';
      if (PAYERS.indexOf(f.payer) < 0) return 'invalid-payer';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date || '')) return 'invalid-date';
      if (f.date > today()) return 'future-date';
      if (!Number.isInteger(f.amount) || f.amount <= 0) return 'invalid-amount';
      if (f.type === 'expense') {
        var pm = f.personalMe === undefined || f.personalMe === null ? 0 : f.personalMe;
        var po = f.personalOther === undefined || f.personalOther === null ? 0 : f.personalOther;
        if (!isCents(pm) || !isCents(po)) return 'invalid-personal';
        if (pm + po > f.amount) return 'personal-too-high';
        if (f.myPct !== undefined && f.myPct !== null && !(Number.isInteger(f.myPct) && f.myPct >= 0 && f.myPct <= 100)) return 'invalid-pct';
      }
      return null;
    }

    function addEntry(f) {
      var err = checkEntry(f);
      if (err) return { ok: false, error: err };
      var e = { id: U.uid(), personId: f.personId, type: f.type, date: f.date, payer: f.payer, amount: f.amount,
                label: String(f.label || '').trim().slice(0, 60) };
      if (f.type === 'expense') {
        e.personalMe = f.personalMe || 0;
        e.personalOther = f.personalOther || 0;
        e.myPct = f.myPct === undefined || f.myPct === null ? S.DEFAULT_PCT : f.myPct;
      }
      if (typeof f.ledgerItemId === 'string') e.ledgerItemId = f.ledgerItemId;
      state.entries.push(e);
      commit();
      return { ok: true, entry: copy(e) };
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
      if (receipt.kind === 'person') {
        state.people.splice(Math.min(receipt.index, state.people.length), 0, receipt.person);
        receipt.entries.forEach(function (r) { state.entries.splice(Math.min(r.index, state.entries.length), 0, r.entry); });
      } else {
        state.entries.splice(Math.min(receipt.index, state.entries.length), 0, receipt.entry);
      }
      commit();
      return true;
    }

    return {
      onChange: bus.on, today: today,
      people: people, person: person, entry: entry, entries: entries, summary: summary,
      addPerson: addPerson, removePerson: removePerson,
      checkEntry: checkEntry, addEntry: addEntry, removeEntry: removeEntry, undo: undo
    };
  }

  Shared.MAX_PEOPLE = MAX_PEOPLE;
  C.Shared = Shared;
})(typeof window !== 'undefined' ? window : globalThis);
