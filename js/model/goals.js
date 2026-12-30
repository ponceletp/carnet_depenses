/*
 * MODÈLE · goals.js  (projets d'épargne : « x € sont destinés à tel projet »)
 *
 * Un projet est un partage VIRTUEL de l'argent des comptes : on note « 200 € pour les travaux », rien ne bouge sur les comptes.
 *   goal : { id, name, target (objectif en centimes, 0 = aucun), date (date cible AAAA-MM-JJ ou '') }
 *   move : { id, goalId, date, amount (centimes, + versé au projet / − retiré), note }
 * Le modèle ne connaît pas les comptes : l'argent disponible lui est donné par le contrôleur (summary(pool)).
 * Rien ici ne touche à l'affichage.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;
  var NAME_MAX = 40, NOTE_MAX = 80, MAX_GOALS = 30, MAX_MOVES = 2000;

  function isoOk(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function cleanName(n) { return typeof n === 'string' ? n.trim().slice(0, NAME_MAX) : ''; }
  function cleanNote(n) { return typeof n === 'string' ? n.trim().slice(0, NOTE_MAX) : ''; }
  function monthIndex(iso) { return +iso.slice(0, 4) * 12 + (+iso.slice(5, 7) - 1); }

  function Goals(storage, now) {
    var bus = U.emitter();
    var state = { goals: [], moves: [], avgMonths: 6 };
    var raw = storage.read();
    if (raw && (raw.avgMonths === 3 || raw.avgMonths === 6 || raw.avgMonths === 12)) state.avgMonths = raw.avgMonths;
    if (raw && Array.isArray(raw.goals)) {
      raw.goals.slice(0, MAX_GOALS).forEach(function (g) {
        if (!g || typeof g.id !== 'string' || !cleanName(g.name)) return;
        state.goals.push({ id: g.id, name: cleanName(g.name), target: Number.isInteger(g.target) && g.target > 0 ? g.target : 0, date: isoOk(g.date) ? g.date : '' });
      });
      (Array.isArray(raw.moves) ? raw.moves : []).slice(0, MAX_MOVES).forEach(function (m) {
        if (!m || typeof m.id !== 'string' || !Number.isInteger(m.amount) || m.amount === 0 || !isoOk(m.date)) return;
        if (!state.goals.some(function (g) { return g.id === m.goalId; })) return;
        state.moves.push({ id: m.id, goalId: m.goalId, date: m.date, amount: m.amount, note: cleanNote(m.note) });
      });
    }
    function today() { var d = now || new Date(); return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }
    function commit() { storage.write({ goals: state.goals, moves: state.moves, avgMonths: state.avgMonths }); bus.emit(); }
    function find(id) { for (var i = 0; i < state.goals.length; i++) if (state.goals[i].id === id) return state.goals[i]; return null; }
    function saved(id) { return state.moves.reduce(function (s, m) { return m.goalId === id ? s + m.amount : s; }, 0); }

    function checkGoal(f) {
      var name = cleanName(f.name);
      if (!name) return 'name-empty';
      var low = name.toLowerCase();
      if (state.goals.some(function (g) { return g.id !== f.exceptId && g.name.toLowerCase() === low; })) return 'name-duplicate';
      if (f.target !== undefined && f.target !== 0 && (!Number.isInteger(f.target) || f.target < 0)) return 'invalid-target';
      if (f.date && !isoOk(f.date)) return 'invalid-date';
      return null;
    }

    /* fields : { name, target (centimes, 0 ou absent = pas d'objectif), date (facultative) } */
    function addGoal(f) {
      var err = checkGoal(f);
      if (err) return { ok: false, error: err };
      if (state.goals.length >= MAX_GOALS) return { ok: false, error: 'goal-max' };
      var g = { id: U.uid(), name: cleanName(f.name), target: f.target || 0, date: f.date || '' };
      state.goals.push(g); commit();
      return { ok: true, goal: copy(g) };
    }
    function updateGoal(id, f) {
      var g = find(id);
      if (!g) return { ok: false, error: 'no-goal' };
      var err = checkGoal({ name: f.name, target: f.target, date: f.date, exceptId: id });
      if (err) return { ok: false, error: err };
      g.name = cleanName(f.name); g.target = f.target || 0; g.date = f.date || '';
      commit();
      return { ok: true };
    }
    /* Supprime le projet et son historique. Renvoie un reçu pour undo(). */
    function removeGoal(id) {
      var i = state.goals.findIndex(function (g) { return g.id === id; });
      if (i < 0) return null;
      var receipt = { goal: state.goals[i], index: i, moves: state.moves.filter(function (m) { return m.goalId === id; }) };
      state.goals.splice(i, 1);
      state.moves = state.moves.filter(function (m) { return m.goalId !== id; });
      commit();
      return receipt;
    }
    function undo(receipt) {
      if (!receipt) return false;
      state.goals.splice(Math.min(receipt.index, state.goals.length), 0, receipt.goal);
      state.moves = state.moves.concat(receipt.moves);
      commit();
      return true;
    }

    /* Verse (montant > 0) ou retire (montant < 0) de l'argent d'un projet. On ne peut pas retirer plus que ce qui y est. */
    function addMove(f) {
      var g = find(f.goalId);
      if (!g) return { ok: false, error: 'no-goal' };
      if (!Number.isInteger(f.amount) || f.amount === 0) return { ok: false, error: 'invalid-amount' };
      var date = f.date || today();
      if (!isoOk(date)) return { ok: false, error: 'invalid-date' };
      if (saved(g.id) + f.amount < 0) return { ok: false, error: 'goal-negative' };
      if (state.moves.length >= MAX_MOVES) return { ok: false, error: 'move-max' };
      var m = { id: U.uid(), goalId: g.id, date: date, amount: f.amount, note: cleanNote(f.note) };
      state.moves.push(m); commit();
      return { ok: true, move: copy(m) };
    }
    /* Déplace de l'argent d'un projet vers un autre : un retrait d'un côté, un versement de l'autre, à la même date. */
    function transfer(f) {
      var a = find(f.fromId), b = find(f.toId);
      if (!a || !b) return { ok: false, error: 'no-goal' };
      if (a.id === b.id) return { ok: false, error: 'same-goal' };
      if (!Number.isInteger(f.amount) || f.amount <= 0) return { ok: false, error: 'invalid-amount' };
      var date = f.date || today();
      if (!isoOk(date)) return { ok: false, error: 'invalid-date' };
      if (saved(a.id) < f.amount) return { ok: false, error: 'goal-negative' };
      if (state.moves.length + 2 > MAX_MOVES) return { ok: false, error: 'move-max' };
      state.moves.push({ id: U.uid(), goalId: a.id, date: date, amount: -f.amount, note: 'Transfert vers ' + b.name });
      state.moves.push({ id: U.uid(), goalId: b.id, date: date, amount: f.amount, note: 'Transfert depuis ' + a.name });
      commit();
      return { ok: true };
    }
    function removeMove(id) {
      var m = state.moves.filter(function (x) { return x.id === id; })[0];
      if (!m) return { ok: false, error: 'no-move' };
      if (saved(m.goalId) - m.amount < 0) return { ok: false, error: 'goal-negative' };   // annuler ce versement laisserait le projet en négatif
      state.moves = state.moves.filter(function (x) { return x.id !== id; });
      commit();
      return { ok: true };
    }

    function copy(o) { return JSON.parse(JSON.stringify(o)); }

    /* Un projet avec ses chiffres : montant mis de côté, objectif, reste, avancement, et ce qu'il faut mettre de côté chaque mois. */
    function describe(g) {
      var s = saved(g.id), t = today();
      var d = { id: g.id, name: g.name, target: g.target, date: g.date, saved: s,
        remaining: g.target ? Math.max(0, g.target - s) : 0,
        progress: g.target ? Math.min(1, s / g.target) : null, done: !!g.target && s >= g.target,
        monthsLeft: null, perMonth: null, late: false,
        moves: state.moves.filter(function (m) { return m.goalId === g.id; })
          .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }) };
      if (g.target && g.date && !d.done) {
        if (g.date < t) d.late = true;
        else {
          d.monthsLeft = monthIndex(g.date) - monthIndex(t) + 1;   // le mois en cours compte, la date cible aussi
          d.perMonth = Math.ceil(d.remaining / d.monthsLeft);
        }
      }
      return d;
    }

    /* Vue d'ensemble : pool = argent des comptes (centimes). free = ce qui n'est affecté à aucun projet (peut être négatif).
       surplus = ce qui reste en moyenne chaque mois sur les comptes (revenus − dépenses), donné par le contrôleur ; null = inconnu.
       Prévision : les projets avec objectif se remplissent dans l'ordre de la liste, d'abord avec l'argent libre, puis avec ce surplus mensuel.
       Pour chacun : covered (déjà couvert par l'argent libre), etaMonth (mois d'arrivée estimé), onTrack (avant la date cible ?). */
    function summary(pool, surplus) {
      var list = state.goals.map(describe);
      var allocated = list.reduce(function (s, g) { return s + g.saved; }, 0);
      var free = pool - allocated, cum = 0, t = today();
      list.forEach(function (g) {
        g.covered = false; g.etaMonth = null; g.onTrack = null;
        if (!g.target || g.done) return;
        cum += g.remaining;
        if (cum <= free) { g.covered = true; g.etaMonth = t.slice(0, 7); }
        else if (surplus > 0) {
          var k = Math.ceil((cum - free) / surplus), e = new Date(+t.slice(0, 4), +t.slice(5, 7) - 1 + k, 1);
          g.etaMonth = e.getFullYear() + '-' + U.pad(e.getMonth() + 1);
        }
        if (g.etaMonth && g.date) g.onTrack = monthIndex(g.etaMonth + '-01') <= monthIndex(g.date);
      });
      return { goals: list, allocated: allocated, pool: pool, free: free, over: allocated > pool, surplus: surplus === undefined ? null : surplus };
    }

    function avgMonths() { return state.avgMonths; }
    function setAvgMonths(n) { if (n !== 3 && n !== 6 && n !== 12) return; state.avgMonths = n; commit(); }

    return { avgMonths: avgMonths, setAvgMonths: setAvgMonths, onChange: bus.on, today: today, goals: function () { return state.goals.map(copy); }, goal: function (id) { var g = find(id); return g ? copy(g) : null; },
      saved: saved, addGoal: addGoal, updateGoal: updateGoal, removeGoal: removeGoal, undo: undo, addMove: addMove, transfer: transfer, removeMove: removeMove, summary: summary };
  }

  C.Goals = Goals;
})(typeof window !== 'undefined' ? window : globalThis);
