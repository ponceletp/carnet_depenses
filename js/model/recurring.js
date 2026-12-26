/*
 * MODÈLE · recurring.js  (les opérations qui reviennent : loyer, abonnements, versement mensuel vers un placement...)
 *
 * Ce modèle garde les RÈGLES et sait calculer quelles occurrences sont arrivées à échéance. Il ne crée pas lui-même les
 * opérations (il ne connaît ni les comptes ni les placements) : c'est le contrôleur qui, pour chaque occurrence due,
 * ajoute l'opération dans « Mes comptes » (ou le versement dans « Placements »), puis dit ici « c'est fait » (advance).
 *
 * Une règle : { id, kind, amount, accountId, toAccountId?, category?, holdingId?, label, day, every, start, next, active, problem? }
 *   kind   : 'expense' | 'income' | 'transfer' | 'invest' (versement vers un placement réel)
 *   day    : jour du mois (1 à 31 ; un mois plus court prend son dernier jour)
 *   every  : tous les combien de mois (1, 3, 6 ou 12)
 *   start  : premier mois concerné ; next : prochain mois à produire (avance à chaque occurrence créée)
 *   active : false = en pause ; problem : raison d'une suspension automatique ('account', 'holding', 'invalid')
 *
 * Rattrapage : si l'application n'a pas été ouverte pendant plusieurs mois, toutes les occurrences manquées sont dues.
 * Comme tout est dans la même sauvegarde que « Mes comptes », deux appareils synchronisés ne produisent pas deux fois la même.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;

  var KINDS = ['expense', 'income', 'transfer', 'invest'];
  var EVERY = [1, 3, 6, 12];
  var MAX_RULES = 30;
  var MAX_CATCHUP = 36;                           // occurrences de rattrapage au plus par règle et par passage

  function isMonth(m) { return typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m); }
  function daysIn(month) { var p = month.split('-'); return new Date(+p[0], +p[1], 0).getDate(); }
  function dateOf(month, day) { return month + '-' + U.pad(Math.min(day, daysIn(month))); }
  function add(month, n) { return U.shiftMonth(month, n); }

  function cleanRule(x) {
    if (!x || typeof x.id !== 'string' || KINDS.indexOf(x.kind) < 0) return null;
    if (!Number.isInteger(x.amount) || x.amount <= 0 || typeof x.accountId !== 'string') return null;
    if (!Number.isInteger(x.day) || x.day < 1 || x.day > 31 || EVERY.indexOf(x.every) < 0 || !isMonth(x.start) || !isMonth(x.next)) return null;
    var r = { id: x.id, kind: x.kind, amount: x.amount, accountId: x.accountId, label: typeof x.label === 'string' ? x.label.slice(0, 80) : '',
              day: x.day, every: x.every, start: x.start, next: x.next, active: x.active !== false };
    if (x.kind === 'transfer') { if (typeof x.toAccountId !== 'string' || x.toAccountId === x.accountId) return null; r.toAccountId = x.toAccountId; }
    if (x.kind === 'invest') { if (typeof x.holdingId !== 'string') return null; r.holdingId = x.holdingId; }
    if (x.kind === 'expense' || x.kind === 'income') r.category = typeof x.category === 'string' ? x.category : '';
    if (typeof x.problem === 'string') r.problem = x.problem;
    return r;
  }

  function Recurring(storage, now) {
    var bus = U.emitter();
    var raw = storage.read();
    var rules = raw && Array.isArray(raw.rules) ? raw.rules.map(cleanRule).filter(Boolean).slice(0, MAX_RULES) : [];

    function commit() { storage.write({ rules: rules }); bus.emit(); }
    function today() { var d = now || new Date(); return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }
    function copy(r) { return JSON.parse(JSON.stringify(r)); }
    function find(id) { for (var i = 0; i < rules.length; i++) if (rules[i].id === id) return rules[i]; return null; }

    function list() { return rules.map(copy); }
    function rule(id) { var r = find(id); return r ? copy(r) : null; }
    /* Date de la prochaine occurrence d'une règle. */
    function nextDate(r) { return dateOf(r.next, r.day); }

    /* f : { kind, amount (centimes), accountId, toAccountId, category, holdingId, label, day, every, start }.
     * Le contrôleur vérifie que les comptes et le placement existent. */
    function addRule(f) {
      if (rules.length >= MAX_RULES) return { ok: false, error: 'rec-max' };
      if (KINDS.indexOf(f.kind) < 0) return { ok: false, error: 'rec-invalid' };
      if (!Number.isInteger(f.amount) || f.amount <= 0) return { ok: false, error: 'invalid-amount' };
      if (!f.accountId) return { ok: false, error: 'no-account' };
      if (f.kind === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) return { ok: false, error: 'same-account' };
      if (f.kind === 'invest' && !f.holdingId) return { ok: false, error: 'rec-no-holding' };
      if (!Number.isInteger(f.day) || f.day < 1 || f.day > 31) return { ok: false, error: 'rec-day' };
      if (EVERY.indexOf(f.every) < 0) return { ok: false, error: 'rec-invalid' };
      if (!isMonth(f.start)) return { ok: false, error: 'rec-start' };
      var r = cleanRule({ id: U.uid(), kind: f.kind, amount: f.amount, accountId: f.accountId, toAccountId: f.toAccountId, category: f.category,
        holdingId: f.holdingId, label: String(f.label || '').trim(), day: f.day, every: f.every, start: f.start, next: f.start, active: true });
      if (!r) return { ok: false, error: 'rec-invalid' };
      rules.push(r);
      commit();
      return { ok: true, rule: copy(r) };
    }

    function setActive(id, on) {
      var r = find(id);
      if (!r) return false;
      r.active = !!on;
      if (on) delete r.problem;
      /* Reprise après une longue pause : on ne rattrape pas ce qui s'est passé pendant la pause. */
      if (on) { var t = today().slice(0, 7); while (dateOf(r.next, r.day) < today() && r.next < t) r.next = add(r.next, r.every); }
      commit();
      return true;
    }
    /* Suspend une règle qui ne peut plus fonctionner (compte ou placement supprimé). */
    function suspend(id, problem) {
      var r = find(id);
      if (!r) return false;
      r.active = false; r.problem = problem;
      commit();
      return true;
    }
    function remove(id) {
      var i = rules.findIndex(function (r) { return r.id === id; });
      if (i < 0) return false;
      rules.splice(i, 1);
      commit();
      return true;
    }

    /* Occurrences arrivées à échéance (date <= aujourd'hui), les plus anciennes d'abord : [{ ruleId, month, date }]. */
    function due(todayIso) {
      todayIso = todayIso || today();
      var out = [];
      rules.forEach(function (r) {
        if (!r.active) return;
        var m = r.next, n = 0;
        while (dateOf(m, r.day) <= todayIso && n < MAX_CATCHUP) { out.push({ ruleId: r.id, month: m, date: dateOf(m, r.day) }); m = add(m, r.every); n++; }
      });
      return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    }
    /* L'occurrence de ce mois est créée : la règle passe au mois suivant de son rythme. */
    function advance(id, month) {
      var r = find(id);
      if (!r || r.next !== month) return false;
      r.next = add(month, r.every);
      commit();
      return true;
    }

    return { onChange: bus.on, today: today, rules: list, rule: rule, nextDate: nextDate, addRule: addRule, setActive: setActive, suspend: suspend, remove: remove, due: due, advance: advance };
  }

  Recurring.KINDS = KINDS; Recurring.EVERY = EVERY; Recurring.MAX_RULES = MAX_RULES;
  C.Recurring = Recurring;
})(typeof window !== 'undefined' ? window : globalThis);
