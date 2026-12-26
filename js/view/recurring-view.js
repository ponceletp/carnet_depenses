/*
 * VUE · recurring-view.js  (le bloc « Opérations récurrentes » de l'onglet « Mes comptes »)
 *
 * Elle dessine ce qu'on lui donne (render) et signale les actions au contrôleur (onXxx). Elle ne connaît pas le modèle.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format;
  var $ = D.$, el = D.el;

  function RecurringView() {
    var h = {};

    function read() {
      return {
        kind: $('r-kind').value, amount: $('r-amount').value, accountId: $('r-acc').value, toAccountId: $('r-to').value,
        category: $('r-cat').value, holdingId: $('r-hold').value, label: $('r-label').value.trim(),
        day: $('r-day').value, every: $('r-every').value, start: $('r-start').value
      };
    }

    function bind(handlers) {
      h = handlers;
      $('r-kind').addEventListener('change', function () { h.onKindChange($('r-kind').value); });
      $('rec-form').addEventListener('submit', function (ev) { ev.preventDefault(); h.onSubmit(read()); });
      $('rec-news-ok').addEventListener('click', function () { h.onNewsDismiss(); });
    }

    /*
     * f : { kind, accounts: [{ id, name }], categories: [texte], holdings: [{ id, name }] }
     * Les champs changent selon le type : transfert (compte d'arrivée), versement (placement), sinon catégorie.
     */
    function renderForm(f) {
      var kind = f.kind;
      $('r-kind').value = kind;
      $('r-to-field').hidden = kind !== 'transfer';
      $('r-cat-field').hidden = kind === 'transfer' || kind === 'invest';
      $('r-hold-field').hidden = kind !== 'invest';
      $('r-acc-label').textContent = kind === 'income' ? 'Compte crédité' : kind === 'transfer' ? 'Depuis le compte' : 'Compte débité';
      var accs = f.accounts.map(function (a) { return { value: a.id, label: a.name }; });
      D.setOptions($('r-acc'), accs.length ? accs : [{ value: '', label: 'Aucun compte' }], $('r-acc').value);
      D.setOptions($('r-to'), accs.length ? accs : [{ value: '', label: 'Aucun compte' }], $('r-to').value);
      if (accs.length > 1 && $('r-to').value === $('r-acc').value) $('r-to').value = accs.filter(function (a) { return a.value !== $('r-acc').value; })[0].value;
      D.setOptions($('r-cat'), f.categories.map(function (c) { return { value: c, label: c }; }), $('r-cat').value);
      D.setOptions($('r-hold'), f.holdings.length ? f.holdings.map(function (x) { return { value: x.id, label: x.name }; }) : [{ value: '', label: 'Aucun placement réel' }], $('r-hold').value);
    }
    function setDefaults(startMonth) { if (!$('r-start').value) $('r-start').value = startMonth; }
    function setError(msg) { $('r-err').textContent = msg; }
    function afterAdded() { $('r-amount').value = ''; $('r-label').value = ''; $('r-amount').focus(); }

    /*
     * vm : { summary, rules: [{ id, title, detail, amountText, status: 'on'|'paused'|'problem', problemText, confirm }], news }
     */
    function render(vm) {
      $('rec-sum').textContent = vm.summary;
      var ul = $('rec-list');
      ul.textContent = '';
      if (!vm.rules.length) ul.appendChild(el('li', 'note', 'Aucune opération récurrente pour l\'instant.'));
      vm.rules.forEach(function (r) {
        var li = el('li', 'cat');
        var what = el('div', 'nm');
        what.appendChild(el('div', '', r.title));
        what.appendChild(el('div', 'use', r.detail));
        if (r.status === 'problem') what.appendChild(el('div', 'err', r.problemText));
        else if (r.status === 'paused') what.appendChild(el('div', 'use', 'En pause'));
        li.appendChild(what);
        li.appendChild(el('span', 'num', r.amountText));
        if (r.confirm) {
          li.appendChild(el('p', 'confirm', 'Supprimer cette règle ? Les opérations déjà ajoutées restent.'));
          var yes = el('button', 'btn danger solid small', 'Supprimer'); yes.type = 'button';
          var no = el('button', 'btn ghost small', 'Annuler'); no.type = 'button';
          yes.addEventListener('click', function () { h.onDeleteConfirm(r.id); });
          no.addEventListener('click', function () { h.onDeleteCancel(); });
          li.appendChild(yes); li.appendChild(no);
        } else {
          var tog = el('button', 'btn ghost small', r.status === 'on' ? 'Mettre en pause' : 'Reprendre'); tog.type = 'button';
          tog.addEventListener('click', function () { h.onToggle(r.id, r.status !== 'on'); });
          var del = el('button', 'btn danger small', 'Supprimer'); del.type = 'button';
          del.setAttribute('aria-label', 'Supprimer la règle ' + r.title);
          del.addEventListener('click', function () { h.onDelete(r.id); });
          li.appendChild(tog); li.appendChild(del);
        }
        ul.appendChild(li);
      });
      $('rec-news').hidden = !vm.news;
      if (vm.news) $('rec-news-text').textContent = vm.news;
    }

    return { bind: bind, renderForm: renderForm, render: render, setDefaults: setDefaults, setError: setError, afterAdded: afterAdded };
  }

  C.RecurringView = RecurringView;
})(typeof window !== 'undefined' ? window : globalThis);
