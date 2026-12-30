/*
 * CONTRÔLEUR · goals-controller.js  (lien entre les projets d'épargne, les comptes et leur cadre du tableau de bord)
 *
 * Il ne stocke rien : il lit l'argent des comptes dans le carnet (placements exclus), le donne à Goals pour le calcul,
 * et transmet à Goals ce qui est saisi. Il se remet à jour dès que les comptes ou les projets changent.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;

  var MESSAGES = {
    'name-empty': 'Donnez un nom au projet.',
    'name-duplicate': 'Un projet porte déjà ce nom.',
    'invalid-target': 'Objectif invalide : entrez un montant supérieur à 0, ou laissez vide.',
    'invalid-date': 'Date invalide.',
    'invalid-amount': 'Montant invalide : entrez un montant supérieur à 0 (ex. 100).',
    'goal-negative': 'Impossible : le projet ne contient pas assez d\'argent pour ce retrait.',
    'goal-max': 'Nombre maximum de projets atteint.',
    'move-max': 'Nombre maximum de mouvements atteint.',
    'same-goal': 'Choisissez un autre projet de destination.',
    'no-goal': 'Projet introuvable.',
    'no-move': 'Mouvement introuvable.'
  };

  function GoalsController(goals, ledger, view) {
    var error = '';

    function pool() { return ledger.accounts().reduce(function (s, a) { return s + ledger.balance(a.id); }, 0); }
    function render() { view.render({ summary: goals.summary(pool()), today: goals.today(), error: error }); }
    function fail(code) { error = MESSAGES[code] || 'Action impossible.'; render(); }
    function ok() { error = ''; view.closeForms(); render(); }

    /* Montant facultatif : vide = 0 ; sinon un nombre > 0. Renvoie null si invalide. */
    function optCents(raw) {
      if (!String(raw || '').trim()) return 0;
      return U.parseCents(raw);
    }

    function start() {
      view.bind({
        onClearError: function () { error = ''; render(); },
        onAddGoal: function (v) {
          var target = optCents(v.target), initial = optCents(v.initial);
          if (target === null) return fail('invalid-target');
          if (initial === null) return fail('invalid-amount');
          var res = goals.addGoal({ name: v.name, target: target, date: v.date });
          if (!res.ok) return fail(res.error);
          if (initial > 0) goals.addMove({ goalId: res.goal.id, amount: initial, note: 'Départ', noAvg: true });
          ok();
        },
        onUpdateGoal: function (id, v) {
          var target = optCents(v.target);
          if (target === null) return fail('invalid-target');
          var res = goals.updateGoal(id, { name: v.name, target: target, date: v.date });
          if (!res.ok) return fail(res.error);
          ok();
        },
        onRemoveGoal: function (id) { goals.removeGoal(id); ok(); },
        onAddMove: function (id, sign, raw, date, note) {
          var c = U.parseCents(raw);
          if (c === null) return fail('invalid-amount');
          var res = goals.addMove({ goalId: id, amount: sign * c, date: date, note: note });
          if (!res.ok) return fail(res.error);
          ok();
        },
        onTransfer: function (fromId, toId, raw, date) {
          var c = U.parseCents(raw);
          if (c === null) return fail('invalid-amount');
          var res = goals.transfer({ fromId: fromId, toId: toId, amount: c, date: date });
          if (!res.ok) return fail(res.error);
          ok();
        },
        onRemoveMove: function (id) {
          var res = goals.removeMove(id);
          if (!res.ok) return fail(res.error);
          ok();
        }
      });
      goals.onChange(render);
      ledger.onChange(render);
      render();
    }

    return { start: start };
  }

  C.GoalsController = GoalsController;
})(typeof window !== 'undefined' ? window : globalThis);
