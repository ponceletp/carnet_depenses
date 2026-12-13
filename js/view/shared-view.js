/*
 * VUE · shared-view.js  (onglet « Entre nous » : régler ses comptes avec une personne)
 *
 * Même principe que les autres vues : elle DESSINE ce que le contrôleur lui donne et SIGNALE les actions.
 * Elle ne calcule rien (qui doit combien est calculé par le modèle) et ne lit pas les données.
 * Les phrases et la mise en forme des montants sont écrites ici.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format;
  var $ = D.$, el = D.el;

  var HELP = {
    expense: 'Indiquez le montant TOTAL payé. Ce qui ne concerne qu\'une personne (achat pour soi seul, tarif préférentiel…) n\'est pas remboursé ; le reste est partagé selon le pourcentage.',
    payment: 'Un remboursement règle tout ou partie de la dette : la personne qui paie donne l\'argent à l\'autre.'
  };

  function SharedView() {
    var h = {};
    var toastTimer = null;

    function type() { var r = document.querySelector('input[name="s-type"]:checked'); return r ? r.value : 'expense'; }
    function payer() { var r = document.querySelector('input[name="s-payer"]:checked'); return r ? r.value : 'me'; }

    function readForm() {
      return {
        type: type(), payer: payer(), date: $('s-date').value, amount: $('s-amount').value, label: $('s-label').value,
        personalMe: $('s-pme').value, personalOther: $('s-pother').value, pct: $('s-pct').value,
        accountId: $('s-account').value, category: $('s-cat').value
      };
    }

    function bind(handlers) {
      h = handlers;
      Array.prototype.forEach.call(document.querySelectorAll('input[name="s-type"], input[name="s-payer"]'), function (r) {
        r.addEventListener('change', function () { h.onFormChange(readForm()); });
      });
      ['s-amount', 's-pme', 's-pother', 's-pct', 's-date'].forEach(function (id) {
        $(id).addEventListener('input', function () { h.onFormInput(readForm()); });
      });
      $('s-form').addEventListener('submit', function (ev) { ev.preventDefault(); h.onSubmit(readForm()); });
      $('s-person-form').addEventListener('submit', function (ev) { ev.preventDefault(); h.onAddPerson($('s-person-name').value); });
      $('s-del-person').addEventListener('click', function () { h.onRemovePerson(); });
      $('s-confirm-yes').addEventListener('click', function () { h.onRemovePersonConfirm(); });
      $('s-confirm-no').addEventListener('click', function () { h.onRemovePersonCancel(); });
      $('s-settle').addEventListener('click', function () { h.onSettleUp(); });
      $('s-toast-undo').addEventListener('click', function () { h.onUndo(); });
      $('s-share-open').addEventListener('click', function () { h.onShareOpen(); });
      $('s-share-form').addEventListener('submit', function (ev) { ev.preventDefault(); h.onShareCreate($('s-share-pass1').value, $('s-share-pass2').value); });
      $('s-share-refresh').addEventListener('click', function () { h.onShareRefresh(); });
      $('s-share-stop').addEventListener('click', function () { h.onShareStop(); });
      $('s-join-target').addEventListener('change', function () { $('s-join-name-field').hidden = this.value !== ''; });
      $('s-join-form').addEventListener('submit', function (ev) {
        ev.preventDefault(); h.onJoin({ code: $('s-join-code').value, pass: $('s-join-pass').value, personId: $('s-join-target').value, name: $('s-join-name').value });
      });
      /* Retour sur la page et vérification régulière : l'autre personne a pu ajouter des lignes. */
      document.addEventListener('visibilitychange', function () { if (!document.hidden && h.onVisible) h.onVisible(); });
      setInterval(function () { if (!document.hidden && h.onTick) h.onTick(); }, 45000);
    }

    /* Formulaire : f = { type, payer, otherName, accounts, accountId, categories, category, showAccount, showCategory } */
    function renderForm(f) {
      var isExp = f.type === 'expense';
      document.querySelector('input[name="s-type"][value="' + f.type + '"]').checked = true;
      document.querySelector('input[name="s-payer"][value="' + f.payer + '"]').checked = true;
      $('s-payer-other').textContent = f.otherName;
      $('s-payer-legend').textContent = isExp ? 'Qui a payé ?' : 'Qui rembourse ?';
      $('s-amount-label').textContent = isExp ? 'Montant total payé (€)' : 'Montant remboursé (€)';
      $('s-pother-label').textContent = 'Dont pour ' + f.otherName + ' seul (€)';
      $('s-expense-fields').hidden = !isExp;
      $('s-account-field').hidden = !f.showAccount;
      $('s-cat-field').hidden = !f.showCategory;
      $('s-account-label').textContent = isExp ? 'Compte débité' : f.payer === 'me' ? 'Compte débité' : 'Compte crédité';
      D.setOptions($('s-account'), f.accounts.map(function (a) { return { value: a.id, label: a.name }; })
        .concat([{ value: '', label: 'Aucun : ne pas toucher à mes comptes' }]), f.accountId);
      D.setOptions($('s-cat'), f.categories.map(function (c) { return { value: c, label: c }; }), f.category);
      $('s-help').textContent = HELP[f.type];
      $('s-submit').textContent = isExp ? 'Ajouter la dépense' : 'Ajouter le remboursement';
    }

    function setPreview(text) { $('s-preview').textContent = text; $('s-preview').hidden = !text; }
    function setError(msg) { $('s-err').textContent = msg; }
    function setPersonError(msg) { $('s-person-err').textContent = msg; }
    function afterAdded() {
      ['s-amount', 's-pme', 's-pother', 's-label'].forEach(function (id) { $(id).value = ''; });
      $('s-pct').value = '50'; $('s-amount').focus();
    }
    function afterPersonAdded() { $('s-person-name').value = ''; }
    function setDates(date, max) { $('s-date').value = date; $('s-date').max = max; }
    function fillAmount(text) { $('s-amount').value = text; }

    function cls(v) { return v > 0 ? 'pos' : v < 0 ? 'neg' : ''; }

    /* vm : voir SharedController.buildViewModel */
    function render(vm) {
      var box = $('s-people');
      box.textContent = '';
      vm.people.forEach(function (p) {
        var b = el('button', 'person', p.name); b.type = 'button';
        if (p.shared) b.appendChild(el('span', 'tag', '⇄ partagé'));
        b.setAttribute('aria-pressed', p.selected ? 'true' : 'false');
        b.addEventListener('click', function () { h.onSelectPerson(p.id); });
        box.appendChild(b);
      });
      /* choix de la personne à associer quand on rejoint un partage */
      var keepTarget = $('s-join-target').value;
      D.setOptions($('s-join-target'), [{ value: '', label: 'Une nouvelle personne' }].concat(vm.joinTargets.map(function (x) { return { value: x.id, label: x.name }; })), keepTarget);
      $('s-join-name-field').hidden = $('s-join-target').value !== '';
      $('s-join-err').textContent = vm.joinError;
      if (vm.joinDone) { $('s-join-code').value = ''; $('s-join-pass').value = ''; $('s-join-name').value = ''; $('s-join-box').open = false; }
      if (!vm.people.length) box.appendChild(el('p', 'note', 'Ajoutez une personne (conjoint, ami, voyage…) pour commencer un décompte.'));
      $('s-main').hidden = !vm.current;
      if (!vm.current) return;

      renderShare(vm.current.share, vm.current.name);
      var cur = vm.current, t = cur.totals, name = cur.name;
      $('s-name').textContent = 'Décompte avec ' + name;
      var sentence = $('s-sentence');
      if (!cur.count) { sentence.textContent = 'Aucune ligne pour l\'instant'; sentence.className = 'v'; }
      else if (t.balance > 0) { sentence.textContent = name + ' vous doit ' + F.cents(t.balance); sentence.className = 'v num pos'; }
      else if (t.balance < 0) { sentence.textContent = 'Vous devez ' + F.cents(-t.balance) + ' à ' + name; sentence.className = 'v num neg'; }
      else { sentence.textContent = 'Les comptes sont à jour'; sentence.className = 'v'; }
      $('s-sub').textContent = cur.count ? cur.count + ' ligne(s)' : '';
      $('s-settle').hidden = t.balance === 0;
      $('s-settle').textContent = t.balance > 0 ? 'Enregistrer le remboursement de ' + name : 'Enregistrer mon remboursement à ' + name;

      var dl = $('s-kv'); dl.textContent = '';
      function row(l, v, c) { dl.appendChild(el('dt', '', l)); dl.appendChild(el('dd', c || '', v)); }
      row('Dépenses payées par vous', F.cents(t.paidMe));
      row('Dépenses payées par ' + name, F.cents(t.paidOther));
      row('Votre part (ce que vous avez consommé)', F.cents(t.consumedMe));
      row('Part de ' + name, F.cents(t.consumedOther));
      if (t.repaidByMe || t.repaidByOther) {
        row('Remboursé par vous', F.cents(t.repaidByMe));
        row('Remboursé par ' + name, F.cents(t.repaidByOther));
      }
      row(t.balance > 0 ? name + ' vous doit' : t.balance < 0 ? 'Vous devez' : 'Solde', F.cents(Math.abs(t.balance)), 'strong ' + cls(t.balance));

      $('s-confirm').hidden = !cur.confirm;
      $('s-del-person').hidden = cur.confirm;
      if (cur.confirm) $('s-confirm-text').textContent = 'Supprimer ' + name + ' et ses ' + cur.count + ' ligne(s)' +
        (cur.linked ? ', avec ' + cur.linked + ' opération(s) de « Mes comptes »' : '') + ' ?';

      var list = $('s-list'); list.textContent = '';
      if (!cur.rows.length) list.appendChild(el('li', 'note', 'Aucune ligne.'));
      cur.rows.forEach(function (x) {
        var li = el('li', 'row');
        var what = el('div', 'what');
        what.appendChild(el('span', '', x.title));
        what.appendChild(el('span', 'cat', x.detail));
        var amt = el('span', 'amt num', F.cents(x.amount));
        amt.appendChild(el('span', 'sub-amt ' + cls(x.effect), x.effectText));
        var del = el('button', 'del', '×'); del.type = 'button';
        del.setAttribute('aria-label', 'Supprimer la ligne du ' + F.date(x.date));
        del.addEventListener('click', function () { h.onDeleteEntry(x.id); });
        li.appendChild(what); li.appendChild(amt); li.appendChild(del);
        list.appendChild(li);
      });
    }

    /* sh : { linked, canShare, formOpen, code, side, lastSyncAt, busy, status, error, message } */
    function renderShare(sh, name) {
      $('s-share-off').hidden = sh.linked;
      $('s-share-on').hidden = !sh.linked;
      $('s-share-form').hidden = sh.linked || !sh.formOpen;
      $('s-share-open').hidden = sh.linked || sh.formOpen;
      $('s-share-open').disabled = !sh.canShare;
      $('s-share-status').textContent = sh.status;
      $('s-share-note').textContent = sh.linked
        ? 'Ce décompte est partagé : ' + name + ' voit et complète les mêmes lignes depuis son propre compte. Le reste de vos données reste privé.'
        : sh.canShare ? 'Partagez ce décompte pour que ' + name + ' puisse le consulter et le compléter depuis son appareil. Seul le décompte est partagé, le reste de vos données reste privé.'
          : 'Pour partager, connectez-vous d\'abord dans l\'onglet « Synchro » (service en ligne et compte).';
      var dl = $('s-share-kv'); dl.textContent = '';
      (sh.rows || []).forEach(function (r) {
        dl.appendChild(el('dt', '', r[0]));
        var dd = el('dd', '');
        if (r[2]) dd.appendChild(el('code', 'invite', r[1])); else dd.textContent = r[1];
        dl.appendChild(dd);
      });
      $('s-share-refresh').disabled = sh.busy;
      $('s-share-err').textContent = sh.error;
      $('s-share-msg').textContent = sh.message;
    }
    function clearShareSecrets() { $('s-share-pass1').value = ''; $('s-share-pass2').value = ''; }

    function showToast(text) {
      $('s-toast-text').textContent = text; $('s-toast').hidden = false;
      clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 6000);
    }
    function hideToast() { $('s-toast').hidden = true; }

    return { bind: bind, render: render, renderForm: renderForm, setPreview: setPreview, setError: setError,
      setPersonError: setPersonError, afterAdded: afterAdded, afterPersonAdded: afterPersonAdded, setDates: setDates,
      fillAmount: fillAmount, clearShareSecrets: clearShareSecrets, showToast: showToast, hideToast: hideToast };
  }

  C.SharedView = SharedView;
})(typeof window !== 'undefined' ? window : globalThis);
