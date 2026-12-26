/*
 * CONTRÔLEUR · recurring-controller.js  (les opérations récurrentes de « Mes comptes »)
 *
 * Deux rôles :
 *   1. le formulaire : il lit le texte, vérifie, demande au modèle (recurring.js) de retenir la règle ;
 *   2. l'EXÉCUTION : à l'ouverture de l'application (et quand on revient sur la page), il crée chaque opération arrivée à
 *      échéance dans « Mes comptes » (ou le versement dans « Placements »), puis prévient le modèle que c'est fait.
 *      Une règle qui ne peut plus s'exécuter (compte ou placement supprimé) est suspendue, jamais effacée.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, F = C.Format;

  var MESSAGES = {
    'invalid-amount': 'Entrez un montant valide, par exemple 87,50.',
    'no-account': 'Créez d\'abord un compte.',
    'same-account': 'Choisissez deux comptes différents.',
    'rec-no-holding': 'Choisissez un placement (créez-en un dans l\'onglet « Placements »).',
    'rec-day': 'Le jour doit être un nombre de 1 à 31.',
    'rec-start': 'Choisissez le premier mois.',
    'rec-max': 'Vous ne pouvez pas avoir plus de ' + C.Recurring.MAX_RULES + ' opérations récurrentes.',
    'rec-invalid': 'Cette opération récurrente n\'est pas valide.'
  };
  var PROBLEMS = {
    account: 'Un compte a été supprimé : la règle est suspendue. Supprimez-la ou recréez-la.',
    holding: 'Le placement a été supprimé : la règle est suspendue. Supprimez-la ou recréez-la.',
    invalid: 'Cette règle ne peut pas être exécutée : elle est suspendue.'
  };
  var KIND_NAMES = { expense: 'Dépense', income: 'Revenu', transfer: 'Transfert', invest: 'Versement vers un placement' };
  var EVERY_TEXT = { 1: 'chaque mois', 3: 'tous les 3 mois', 6: 'tous les 6 mois', 12: 'chaque année' };

  function RecurringController(recurring, ledger, holdings, view, syncOn) {
    var ui = { kind: 'expense', confirmId: null, news: '' };

    function nextMonth() { return U.shiftMonth(U.ym(new Date()), 1); }

    function renderForm() {
      view.renderForm({
        kind: ui.kind,
        accounts: ledger.accounts().map(function (a) { return { id: a.id, name: a.name }; }),
        categories: ledger.categories(ui.kind === 'income' ? 'income' : 'expense'),
        holdings: holdings.holdings().map(function (x) { return { id: x.id, name: x.name }; })
      });
    }

    function describe(r) {
      var acc = ledger.account(r.accountId), to = r.toAccountId ? ledger.account(r.toAccountId) : null;
      var h = r.holdingId ? holdings.holding(r.holdingId) : null;
      var parts = [KIND_NAMES[r.kind]];
      if (r.kind === 'transfer') parts.push((acc ? acc.name : '?') + ' → ' + (to ? to.name : '?'));
      else if (r.kind === 'invest') parts.push((h ? h.name : '?') + ' depuis ' + (acc ? acc.name : '?'));
      else parts.push((r.category || 'Autre') + ' · ' + (acc ? acc.name : '?'));
      parts.push('le ' + r.day + ' ' + EVERY_TEXT[r.every]);
      if (r.active) parts.push('prochaine : ' + F.date(recurring.nextDate(r)));
      return parts.join(' · ');
    }

    function render() {
      var rules = recurring.rules();
      var active = rules.filter(function (r) { return r.active; }).length;
      view.render({
        summary: rules.length ? active + ' active' + (active > 1 ? 's' : '') + ' sur ' + rules.length : 'Aucune',
        rules: rules.map(function (r) {
          return {
            id: r.id, title: r.label || KIND_NAMES[r.kind], detail: describe(r), amountText: F.cents(r.amount),
            status: r.problem ? 'problem' : r.active ? 'on' : 'paused', problemText: PROBLEMS[r.problem] || '',
            confirm: ui.confirmId === r.id
          };
        }),
        news: ui.news
      });
      renderForm();
    }

    /* Crée l'opération d'une occurrence. Renvoie { ok } ou { ok: false, problem }. */
    function apply(r, date) {
      if (!ledger.account(r.accountId) || (r.kind === 'transfer' && !ledger.account(r.toAccountId))) return { ok: false, problem: 'account' };
      var res;
      if (r.kind === 'invest') {
        var h = holdings.holding(r.holdingId);
        if (!h) return { ok: false, problem: 'holding' };
        var fields = { holdingId: r.holdingId, type: 'deposit', date: date, amount: r.amount };
        if (holdings.checkEntry(fields)) return { ok: false, problem: 'invalid' };
        res = ledger.addItem({ type: 'invest', date: date, amount: r.amount, accountId: r.accountId, label: 'Versement · ' + h.name });
        if (!res.ok) return { ok: false, problem: 'invalid' };
        fields.ledgerItemId = res.item.id;
        holdings.addEntry(fields);
        return { ok: true };
      }
      res = ledger.addItem({ type: r.kind, date: date, amount: r.amount, accountId: r.accountId, toAccountId: r.toAccountId, category: r.category, label: r.label });
      return res.ok ? { ok: true } : { ok: false, problem: 'invalid' };
    }

    /* Crée tout ce qui est arrivé à échéance. Renvoie le nombre d'opérations ajoutées. */
    function generate() {
      var count = 0, names = [];
      recurring.due().forEach(function (o) {
        var r = recurring.rule(o.ruleId);
        if (!r || !r.active || r.next !== o.month) return;          // la règle a changé (suspendue) pendant ce passage
        var res = apply(r, o.date);
        if (res.ok) {
          recurring.advance(r.id, o.month); count++;
          var n = r.label || KIND_NAMES[r.kind];
          if (names.indexOf(n) < 0) names.push(n);
        } else recurring.suspend(r.id, res.problem);
      });
      if (count) {
        var shown = names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : '');
        ui.news = count + (count > 1 ? ' opérations récurrentes ajoutées' : ' opération récurrente ajoutée') + ' (' + shown + ').';
      }
      return count;
    }

    var handlers = {
      onKindChange: function (kind) { ui.kind = kind; renderForm(); },

      onSubmit: function (raw) {
        var kind = raw.kind;
        var amount = U.parseCents(raw.amount);
        var day = /^\d{1,2}$/.test(raw.day.trim()) ? parseInt(raw.day, 10) : NaN;
        if (!ledger.account(raw.accountId)) { view.setError(MESSAGES['no-account']); return; }
        if (kind === 'invest' && !holdings.holding(raw.holdingId)) { view.setError(MESSAGES['rec-no-holding']); return; }
        var res = recurring.addRule({
          kind: kind, amount: amount, accountId: raw.accountId, toAccountId: raw.toAccountId,
          category: kind === 'expense' || kind === 'income' ? raw.category : '', holdingId: kind === 'invest' ? raw.holdingId : undefined,
          label: raw.label, day: day, every: parseInt(raw.every, 10), start: raw.start || nextMonth()
        });
        if (!res.ok) { view.setError(MESSAGES[res.error] || MESSAGES['rec-invalid']); return; }
        view.setError('');
        view.afterAdded();
        generate();            // si le premier mois choisi est déjà arrivé, on l'ajoute tout de suite
        render();
      },

      onToggle: function (id, on) {
        var r = recurring.rule(id);
        if (!r) return;
        if (on && (!ledger.account(r.accountId) || (r.kind === 'transfer' && !ledger.account(r.toAccountId)) || (r.kind === 'invest' && !holdings.holding(r.holdingId)))) {
          recurring.suspend(id, !ledger.account(r.accountId) || (r.kind === 'transfer' && !ledger.account(r.toAccountId)) ? 'account' : 'holding');
          return;
        }
        recurring.setActive(id, on);
        generate();
      },
      onDelete: function (id) { ui.confirmId = id; render(); },
      onDeleteCancel: function () { ui.confirmId = null; render(); },
      onDeleteConfirm: function (id) { ui.confirmId = null; recurring.remove(id); },
      onNewsDismiss: function () { ui.news = ''; render(); }
    };

    function start() {
      view.bind(handlers);
      view.setDefaults(nextMonth());
      recurring.onChange(render);
      ledger.onChange(render);
      holdings.onChange(render);
      render();
      /* Synchronisation active : on laisse d'abord l'appareil reprendre ce que l'autre a déjà ajouté (sinon deux appareils
       * ajouteraient chacun le loyer du mois et la synchronisation poserait une question). */
      var wait = syncOn && syncOn() ? 4000 : 0;
      if (wait) setTimeout(function () { if (generate()) render(); }, wait); else generate();
      /* Page laissée ouverte (plusieurs jours) : on vérifie de nouveau quand on y revient. */
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', function () { if (!document.hidden && generate()) render(); });
      }
    }

    return { start: start, generate: generate };
  }

  C.RecurringController = RecurringController;
})(typeof window !== 'undefined' ? window : globalThis);
