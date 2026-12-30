/*
 * VUE · goals-view.js  (le cadre « Projets d'épargne » du tableau de bord)
 *
 * Elle dessine ce qu'on lui donne (render) et signale les actions au contrôleur (onXxx).
 * Elle garde seulement de petits états d'affichage : quel formulaire est ouvert, quel historique est déplié.
 * Elle ne connaît pas le modèle.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format;
  var $ = D.$, el = D.el;

  function GoalsView() {
    var h = {};
    var ui = { move: null, transfer: null, history: {}, edit: null, confirm: null, add: false, last: null };   // move : { id, sign }

    function bind(handlers) {
      h = handlers;
      $('g-add').addEventListener('click', function () { ui.add = true; ui.edit = null; redraw(); var n = $('g-f-name'); if (n) n.focus(); });
    }

    function redraw() { if (ui.last) render(ui.last); }

    function field(label, input) { var l = el('label', 'field'); l.appendChild(el('span', '', label)); l.appendChild(input); return l; }
    function input(type, id, value, ph, extra) {
      var i = el('input', extra || ''); i.type = type; i.id = id; i.value = value || '';
      if (ph) i.placeholder = ph;
      if (type === 'text') { i.autocomplete = 'off'; }
      return i;
    }
    function btn(text, cls, fn, label) {
      var b = el('button', 'btn ' + cls, text); b.type = 'button';
      if (label) b.setAttribute('aria-label', label);
      b.addEventListener('click', fn); return b;
    }
    function euros(c) { return (c / 100).toFixed(2).replace('.', ','); }

    /* Formulaire de création ou de modification d'un projet. g : null (création) ou le projet. */
    function goalForm(g, today) {
      var f = el('form', 'newacc g-form'); f.noValidate = true;
      var name = input('text', 'g-f-name', g ? g.name : '', 'ex. Travaux'); name.maxLength = 40;
      var target = input('text', 'g-f-target', g && g.target ? euros(g.target) : '', 'ex. 6000', 'num'); target.inputMode = 'decimal';
      var date = input('date', 'g-f-date', g ? g.date : '');
      f.appendChild(field('Nom du projet', name));
      f.appendChild(field('Objectif (€, facultatif)', target));
      f.appendChild(field('Date cible (facultative)', date));
      var init = null;
      if (!g) { init = input('text', 'g-f-init', '', 'ex. 500', 'num'); init.inputMode = 'decimal'; f.appendChild(field('Déjà mis de côté (€, facultatif)', init)); }
      f.appendChild(el('button', 'btn', g ? 'Enregistrer' : 'Créer le projet')).type = 'submit';
      f.appendChild(btn('Annuler', 'ghost', function () { ui.add = false; ui.edit = null; h.onClearError(); redraw(); }));
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var v = { name: name.value, target: target.value, date: date.value };
        if (g) h.onUpdateGoal(g.id, v); else { v.initial = init.value; h.onAddGoal(v); }
      });
      return f;
    }

    function moveForm(g, sign, today) {
      var f = el('form', 'newacc g-form g-move'); f.noValidate = true;
      var amt = input('text', 'g-m-amount', '', 'ex. 100', 'num'); amt.inputMode = 'decimal';
      f.appendChild(field(sign > 0 ? 'Montant à verser (€)' : 'Montant à retirer (€)', amt));
      var free = ui.last ? ui.last.summary.free : 0;
      if (sign > 0 && free > 0) f.appendChild(btn('Tout l\'argent libre (' + F.cents(free) + ')', 'ghost small', function () { amt.value = euros(free); }));
      f.appendChild(field('Date', input('date', 'g-m-date', today)));
      var note = input('text', 'g-m-note', '', 'facultatif'); note.maxLength = 80;
      f.appendChild(field('Note', note));
      f.appendChild(el('button', 'btn', sign > 0 ? 'Verser' : 'Retirer')).type = 'submit';
      f.appendChild(btn('Annuler', 'ghost', function () { ui.move = null; h.onClearError(); redraw(); }));
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        h.onAddMove(g.id, sign, amt.value, $('g-m-date').value, note.value);
      });
      return f;
    }

    function transferForm(g, today, others) {
      var f = el('form', 'newacc g-form g-move'); f.noValidate = true;
      var dest = el('select'); dest.id = 'g-t-dest';
      D.setOptions(dest, others.map(function (o) { return { value: o.id, label: o.name }; }), others[0].id);
      f.appendChild(field('Vers le projet', dest));
      var amt = input('text', 'g-t-amount', euros(g.saved), '', 'num'); amt.inputMode = 'decimal';
      f.appendChild(field('Montant à transférer (€)', amt));
      f.appendChild(field('Date', input('date', 'g-t-date', today)));
      f.appendChild(el('button', 'btn', 'Transférer')).type = 'submit';
      f.appendChild(btn('Annuler', 'ghost', function () { ui.transfer = null; h.onClearError(); redraw(); }));
      f.addEventListener('submit', function (ev) { ev.preventDefault(); h.onTransfer(g.id, dest.value, amt.value, $('g-t-date').value); });
      return f;
    }

    function card(g, today) {
      var li = el('li', 'goal');
      var head = el('div', 'goal-head');
      head.appendChild(el('span', 'nm', g.name));
      head.appendChild(el('span', 'num', F.cents(g.saved) + (g.target ? ' / ' + F.cents(g.target) : '')));
      li.appendChild(head);
      if (g.target) {
        var pct = Math.round(g.progress * 100);
        var meter = el('div', 'meter');
        meter.setAttribute('role', 'progressbar'); meter.setAttribute('aria-valuemin', '0'); meter.setAttribute('aria-valuemax', '100');
        meter.setAttribute('aria-valuenow', String(pct)); meter.setAttribute('aria-label', 'Avancement du projet ' + g.name);
        var bar = el('span'); bar.style.width = pct + '%'; meter.appendChild(bar); li.appendChild(meter);
        var txt = g.done ? 'Objectif atteint ✓ (' + pct + ' %)' : 'Reste ' + F.cents(g.remaining) + ' (' + pct + ' %)';
        li.appendChild(el('div', 'msg', txt));
      }
      if (ui.last.surplus.value !== null && !g.done) {
        var av = ui.last.surplus;
        li.appendChild(el('div', 'msg', 'Il vous reste en moyenne ' + F.signedCents(av.value) + ' par mois sur vos comptes (sur ' + av.months + ' mois)'));
      }
      if (!g.done && g.target) {
        var eta = null, cl = 'msg';
        if (g.covered) eta = 'Déjà couvert par l\'argent libre de vos comptes ✓';
        else if (g.etaMonth) {
          eta = 'À ce rythme : objectif atteint vers ' + F.month(g.etaMonth);
          if (g.onTrack === true) eta += ' ✓ dans les temps';
          else if (g.onTrack === false) { eta += ' · après la date cible'; cl += ' warn'; }
        }
        if (eta) li.appendChild(el('div', cl, eta));
      }
      if (g.date) {
        var line;
        if (g.done) line = 'Date cible : ' + F.date(g.date);
        else if (g.late) line = 'Date cible dépassée (' + F.date(g.date) + ')';
        else if (g.perMonth !== null) line = 'Date cible : ' + F.date(g.date) + ' · à mettre de côté : ' + F.cents(g.perMonth) + ' par mois (' + g.monthsLeft + ' mois)';
        else line = 'Date cible : ' + F.date(g.date);
        li.appendChild(el('div', 'msg' + (g.late ? ' over' : ''), line));
      }
      var acts = el('div', 'goal-acts');
      acts.appendChild(btn('+ Verser', 'small', function () { ui.move = { id: g.id, sign: 1 }; ui.transfer = null; h.onClearError(); redraw(); var a = $('g-m-amount'); if (a) a.focus(); }));
      acts.appendChild(btn('− Retirer', 'ghost small', function () { ui.move = { id: g.id, sign: -1 }; ui.transfer = null; h.onClearError(); redraw(); var a = $('g-m-amount'); if (a) a.focus(); }));
      var others = ui.last.summary.goals.filter(function (o) { return o.id !== g.id; });
      if (g.saved > 0 && others.length) acts.appendChild(btn('⇄ Transférer', 'ghost small', function () { ui.transfer = g.id; ui.move = null; h.onClearError(); redraw(); }));
      acts.appendChild(btn('Historique (' + g.moves.length + ')', 'ghost small', function () { ui.history[g.id] = !ui.history[g.id]; redraw(); }));
      acts.appendChild(btn('✎', 'ghost small', function () { ui.edit = g.id; ui.add = false; ui.move = null; h.onClearError(); redraw(); }, 'Modifier le projet ' + g.name));
      var del = ui.confirm === g.id
        ? btn('Confirmer la suppression', 'ghost small danger', function () { ui.confirm = null; h.onRemoveGoal(g.id); })
        : btn('×', 'ghost small', function () { ui.confirm = g.id; redraw(); }, 'Supprimer le projet ' + g.name);
      acts.appendChild(del);
      li.appendChild(acts);
      if (ui.edit === g.id) li.appendChild(goalForm(g, today));
      if (ui.transfer === g.id && g.saved > 0 && others.length) li.appendChild(transferForm(g, today, others));
      if (ui.move && ui.move.id === g.id) li.appendChild(moveForm(g, ui.move.sign, today));
      if (ui.history[g.id]) {
        var ul = el('ul', 'goal-moves');
        if (!g.moves.length) ul.appendChild(el('li', 'empty', 'Aucun versement pour le moment.'));
        g.moves.forEach(function (m) {
          var r = el('li');
          r.appendChild(el('span', 'dt', F.date(m.date)));
          r.appendChild(el('span', 'nt', m.note || (m.amount > 0 ? 'Versement' : 'Retrait')));
          r.appendChild(el('span', 'num ' + (m.amount >= 0 ? 'pos' : 'neg'), F.signedCents(m.amount)));
          r.appendChild(btn('×', 'ghost small', function () { h.onRemoveMove(m.id); }, 'Supprimer ce mouvement du ' + F.date(m.date)));
          ul.appendChild(r);
        });
        li.appendChild(ul);
      }
      return li;
    }

    /* vm : { summary: { goals, allocated, pool, free, over }, today, error } */
    function render(vm) {
      ui.last = vm;
      var s = vm.summary;
      var sum = $('g-summary'); sum.textContent = '';
      [['Sur les comptes', F.cents(s.pool), ''], ['Réparti en projets', F.cents(s.allocated), ''], ['Libre', F.cents(s.free), s.free < 0 ? 'neg' : '']].forEach(function (p) {
        var d = el('div', 'g-sum');
        d.appendChild(el('div', 'k', p[0])); d.appendChild(el('div', 'v num ' + p[2], p[1]));
        sum.appendChild(d);
      });
      var rb = $('g-rhythm'); rb.textContent = '';
      var sel = el('select'); sel.id = 'g-avg'; sel.setAttribute('aria-label', 'Période de la moyenne');
      D.setOptions(sel, [3, 6, 12].map(function (n) { return { value: String(n), label: n + ' mois' }; }), String(vm.avgMonths));
      sel.addEventListener('change', function () { h.onAvgMonths(+sel.value); });
      var lab = el('label', 'inline'); lab.appendChild(el('span', '', 'Ce qui reste chaque mois sur vos comptes (revenus − dépenses), moyenne sur les ')); lab.appendChild(sel); lab.appendChild(el('span', '', ' derniers'));
      rb.appendChild(lab);
      var sv = vm.surplus.value;
      rb.appendChild(el('div', 'g-rhythm-v num ' + (sv !== null && sv < 0 ? 'neg' : ''), sv === null ? 'Pas encore assez d\'opérations.' : F.signedCents(sv) + ' par mois' + (vm.surplus.months < vm.avgMonths ? ' (calculé sur ' + vm.surplus.months + ' mois seulement)' : '')));
      if (sv !== null && sv <= 0) rb.appendChild(el('div', 'msg warn', 'Vous ne mettez rien de côté en moyenne : impossible d\'estimer l\'arrivée des projets.'));
      var warn = $('g-warn');
      warn.hidden = !s.over;
      warn.textContent = s.over ? 'Attention : vous avez réparti ' + F.cents(-s.free) + ' de plus que ce qu\'il y a sur vos comptes.' : '';
      var ul = $('g-list'); ul.textContent = '';
      if (!s.goals.length) ul.appendChild(el('li', 'empty', 'Aucun projet. Créez-en un (ex. Travaux : 6 000 €) et dites combien d\'argent de vos comptes lui est réservé.'));
      s.goals.forEach(function (g) { ul.appendChild(card(g, vm.today)); });
      var box = $('g-form-box'); box.textContent = '';
      $('g-add').hidden = ui.add;
      if (ui.add) box.appendChild(goalForm(null, vm.today));
      $('g-err').textContent = vm.error || '';
    }

    /* Après un enregistrement réussi : on referme les formulaires. */
    function closeForms() { ui.add = false; ui.edit = null; ui.move = null; ui.transfer = null; ui.confirm = null; }

    return { bind: bind, render: render, closeForms: closeForms };
  }

  C.GoalsView = GoalsView;
})(typeof window !== 'undefined' ? window : globalThis);
