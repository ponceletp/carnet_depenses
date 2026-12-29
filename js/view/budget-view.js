/*
 * VUE · budget-view.js  (l'onglet « Mes comptes »)
 *
 * Cette couche ne fait que deux choses :
 *   1. DESSINER : elle reçoit des données toutes prêtes (render, renderForm, renderFilters) et fabrique la page ;
 *   2. SIGNALER : quand l'utilisateur clique ou tape, elle appelle une fonction du contrôleur (onXxx).
 *
 * Elle ne connaît pas le modèle : elle n'en lit rien et n'en modifie rien. Elle ne décide de rien
 * (« peut-on supprimer ? », « ce montant est-il valide ? ») : ce sont les règles du modèle et du contrôleur.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format, U = C.Util;
  var $ = D.$, el = D.el;

  function BudgetView() {
    var h = {};           // les fonctions du contrôleur, branchées par bind()
    var toastTimer = null;

    /* ---------------- Lecture des champs (valeurs brutes, en texte) ---------------- */
    function currentType() {
      var r = document.querySelector('input[name="f-type"]:checked');
      return r && (r.value === 'income' || r.value === 'transfer') ? r.value : 'expense';
    }

    /* Photo du formulaire : réduite à la sélection, gardée ici jusqu'à l'envoi du formulaire (jamais enregistrée par la vue). */
    var photo = { blob: null, remove: false, stored: false };
    var phone = root.matchMedia ? root.matchMedia('(max-width: 720px)') : { matches: false };

    function readItemForm() {
      return {
        note: $('f-note').value.trim(),
        check: $('f-check').checked,
        photo: photo.blob, removePhoto: photo.remove,
        type: currentType(),
        date: $('f-date').value,
        amount: $('f-amount').value,
        accountId: $('f-acc').value,
        toAccountId: $('f-to').value,
        category: $('f-cat').value,
        refundOf: currentType() === 'income' ? $('f-refund').value : '',
        groupId: currentType() === 'expense' ? $('f-group').value : '',
        groupNew: $('f-group-new').value.trim(),
        label: $('f-label').value.trim()
      };
    }

    /* ---------------- Branchement des événements ---------------- */
    function bind(handlers) {
      h = handlers;
      $('prev').addEventListener('click', function () { h.onMonthShift(-1); });
      $('next').addEventListener('click', function () { h.onMonthShift(1); });
      Array.prototype.forEach.call(document.querySelectorAll('input[name="f-type"]'), function (r) {
        r.addEventListener('change', function () { h.onTypeChange(currentType()); });
      });
      $('f-acc').addEventListener('change', function () { h.onFromChange(); });
      $('f-cancel').addEventListener('click', function () { h.onCancelEdit(); });
      $('f-group').addEventListener('change', function () { $('group-new-field').hidden = this.value !== '__new'; if (this.value === '__new') $('f-group-new').focus(); });
      $('f-refund').addEventListener('change', function () {
        $('f-refund-note').hidden = !this.value;
        if (!this.value) return;
        var rests = {}; try { rests = JSON.parse(this.dataset.rests || '{}'); } catch (e) { rests = {}; }
        if (!$('f-amount').value.trim() && rests[this.value]) $('f-amount').value = U.centsText(rests[this.value]);   // par défaut : ce qu'il reste à rembourser
        var cat = $('f-cat'); if (Array.prototype.some.call(cat.options, function (o) { return o.value === 'Remboursement'; })) cat.value = 'Remboursement';
      });
      $('check-chip').addEventListener('click', function () { $('search').value = '!'; h.onSearch('!'); $('search').focus(); });
      $('f-date').addEventListener('input', function () { if (h.onDateInput) h.onDateInput($('f-date').value); });
      $('search').addEventListener('input', function () { h.onSearch(this.value); });
      $('bk-now').addEventListener('click', function () { h.onBackupRefresh(); downloadBackup(); });
      $('bk-later').addEventListener('click', function () { h.onBackupLater(); });
      $('bk-every').addEventListener('change', function () { h.onBackupEvery(this.value); });
      $('fab-add').addEventListener('click', function () { openSheet(); $('f-amount').focus(); });
      $('sheet-close').addEventListener('click', function () { if (h.onCancelEdit) h.onCancelEdit(); closeSheet(); });
      $('f-photo').addEventListener('change', onPhotoChosen);
      $('f-photo-remove').addEventListener('click', function () { photo.blob = null; photo.remove = photo.stored; showPhotoState(); });
      $('photo-close').addEventListener('click', hidePhoto);
      $('photo-del').addEventListener('click', function () { if (viewing && h.onDeletePhoto) h.onDeletePhoto(viewing); });
      $('photo-view').addEventListener('click', function (ev) { if (ev.target === this) hidePhoto(); });
      document.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Escape') return;
        if (!$('photo-view').hidden) hidePhoto(); else if (document.body.classList.contains('sheet-open')) { if (h.onCancelEdit) h.onCancelEdit(); closeSheet(); }
      });
      $('cat-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        h.onCategoryAdd($('cat-type').value, $('cat-name').value);
      });
      $('add-form').addEventListener('submit', function (ev) { ev.preventDefault(); h.onSubmitItem(readItemForm()); });
      $('acc-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        h.onSubmitAccount({ name: $('a-name').value, opening: $('a-opening').value });
      });
      $('budget').addEventListener('change', function () { h.onBudgetChange(this.value); });
      $('filter-cat').addEventListener('change', function () { h.onFilterCategory(this.value); });
      $('filter-acc').addEventListener('change', function () { h.onFilterAccount(this.value); });
      Array.prototype.forEach.call(document.querySelectorAll('input[name="f-display"]'), function (r) {
        r.addEventListener('change', function () { if (r.checked) h.onDisplayChange(r.value); });
      });
      $('clear-examples').addEventListener('click', function () { h.onClearExamples(); });
      $('restore').addEventListener('click', function () { h.onRestore($('json').value); });
      $('toast-undo').addEventListener('click', function () { h.onUndo(); });
      $('copy').addEventListener('click', function () { h.onBackupRefresh(); copyBackup(); });
      $('download').addEventListener('click', function () { h.onBackupRefresh(); downloadBackup(); });
      $('backup-file').addEventListener('change', loadBackupFile);
      document.querySelector('details.data').addEventListener('toggle', function () { if (this.open) h.onBackupRefresh(); });
    }

    /* Télécharger la sauvegarde dans un fichier : purement visuel (le texte est déjà dans la zone). */
    function downloadBackup() {
      var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
      var name = 'carnet-depenses-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.json';
      var url = URL.createObjectURL(new Blob([$('json').value], { type: 'application/json' }));
      var a = document.createElement('a'); a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      setDataMessage('Fichier « ' + name + ' » téléchargé : gardez-le en lieu sûr.');
      if (h.onBackupDone) h.onBackupDone();
    }

    /* Lire un fichier choisi : son texte est placé dans la zone, rien n'est restauré avant le clic sur « Restaurer ». */
    function loadBackupFile() {
      var f = this.files && this.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () { $('json').value = String(reader.result); setDataMessage('Fichier lu : cliquez sur « Restaurer » pour remplacer vos données par son contenu.'); };
      reader.onerror = function () { setDataMessage('Ce fichier n\'a pas pu être lu.'); };
      reader.readAsText(f);
      this.value = '';
    }

    /* Copier la sauvegarde : purement visuel (presse-papiers), le contrôleur n'a pas à s'en mêler. */
    function copyBackup() {
      var ta = $('json');
      function fallback() { ta.focus(); ta.select(); setDataMessage('Texte sélectionné : copiez-le avec Ctrl+C (ou Cmd+C).'); }
      try {
        navigator.clipboard.writeText(ta.value).then(function () { setDataMessage('Sauvegarde copiée.'); if (h.onBackupDone) h.onBackupDone(); }, fallback);
      } catch (e) { fallback(); }
    }


    /* ---------------- Fenêtre de saisie (téléphone) et photo du ticket ---------------- */
    /* Sur téléphone, le formulaire s'ouvre en plein écran par le bouton « + » ; sur ordinateur il reste dans la page (le CSS décide). */
    function openSheet() { document.body.classList.add('sheet-open'); }
    function closeSheet() { document.body.classList.remove('sheet-open'); }

    var PHOTO_HELP = 'La photo est réduite et reste sur cet appareil (elle n\'est pas dans la sauvegarde ni la synchronisation).';
    function showPhotoState() {
      var has = !!photo.blob || (photo.stored && !photo.remove);
      $('f-photo-remove').hidden = !has;
      $('f-photo-status').textContent = photo.blob ? 'Photo prête (' + Math.max(1, Math.round(photo.blob.size / 1024)) + ' Ko) : elle sera enregistrée avec l\'opération.'
        : photo.stored && !photo.remove ? 'Une photo est déjà enregistrée pour cette opération. Choisissez-en une autre pour la remplacer.'
        : photo.remove ? 'La photo sera retirée quand vous enregistrerez.' : PHOTO_HELP;
    }
    function clearPhotoState(stored) { photo.blob = null; photo.remove = false; photo.stored = !!stored; $('f-photo').value = ''; showPhotoState(); }

    /* Réduit l'image (grand côté 1400 px, JPEG) pour qu'elle reste légère. */
    function shrink(file) {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () {
          var max = 1400, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          c.toBlob(function (b) { if (b) resolve(b); else reject(new Error('blob')); }, 'image/jpeg', 0.72);
        };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
        img.src = url;
      });
    }
    function onPhotoChosen() {
      var f = this.files && this.files[0];
      if (!f) return;
      $('f-photo-status').textContent = 'Préparation de la photo…';
      shrink(f).then(function (b) { photo.blob = b; photo.remove = false; showPhotoState(); },
        function () { photo.blob = null; $('f-photo-status').textContent = 'Cette image n\'a pas pu être lue. Essayez une photo au format JPEG ou PNG.'; });
    }

    var viewing = null, viewUrl = null;
    function showPhoto(id, blob) {
      if (!blob) return;
      if (viewUrl) URL.revokeObjectURL(viewUrl);
      viewUrl = URL.createObjectURL(blob); viewing = id;
      $('photo-img').src = viewUrl; $('photo-view').hidden = false;
      $('photo-close').focus();
    }
    function hidePhoto() {
      $('photo-view').hidden = true; $('photo-img').removeAttribute('src'); viewing = null;
      if (viewUrl) { URL.revokeObjectURL(viewUrl); viewUrl = null; }
    }

    /* ---------------- Formulaire « Nouvelle opération » ---------------- */
    /* f : { type, categories: [texte], accounts: [{ id, name }] } */
    function renderForm(f) {
      var isTransfer = f.type === 'transfer';
      Array.prototype.forEach.call(document.querySelectorAll('input[name="f-type"]'), function (r) { r.checked = r.value === f.type; });

      D.setOptions($('f-cat'), f.categories.map(function (c) { return { value: c, label: c }; }), $('f-cat').value);
      $('cat-field').hidden = isTransfer;
      var groupsList = f.groups || [];
      D.setOptions($('f-group'), [{ value: '', label: 'Aucun groupe' }].concat(groupsList.map(function (g) { return { value: g.id, label: g.name }; }), [{ value: '__new', label: '+ Nouveau groupe…' }]), $('f-group').value);
      $('group-field').hidden = f.type !== 'expense';
      $('group-new-field').hidden = f.type !== 'expense' || $('f-group').value !== '__new';
      var refunds = f.refunds || [];
      var isIncomeForm = f.type === 'income';
      $('refund-field').hidden = !isIncomeForm || !refunds.length;
      D.setOptions($('f-refund'), [{ value: '', label: 'Aucune : revenu ordinaire' }].concat(refunds.map(function (r) { return { value: r.id, label: r.label }; })), $('f-refund').value);
      $('f-refund-note').hidden = !isIncomeForm || !$('f-refund').value;
      $('to-field').hidden = !isTransfer;
      $('f-acc-label').textContent = isTransfer ? 'Depuis le compte' : 'Compte';
      $('f-submit').textContent = f.editing ? 'Enregistrer la modification'
        : isTransfer ? 'Faire le transfert' : f.type === 'income' ? 'Ajouter le revenu' : 'Ajouter la dépense';
      $('f-title').textContent = f.editing ? 'Modifier l\'opération' : 'Nouvelle opération';
      $('f-cancel').hidden = !f.editing;
      Array.prototype.forEach.call(document.querySelectorAll('input[name="f-type"]'), function (r) { r.disabled = !!f.editing; });
      $('f-refund').dataset.rests = JSON.stringify(refunds.reduce(function (m, r) { m[r.id] = r.rest; return m; }, {}));
      $('f-label').placeholder = isTransfer ? 'ex. Retrait d\'espèces' : f.type === 'income' ? 'ex. Salaire de novembre' : 'ex. Courses au Delhaize';

      var from = $('f-acc'), to = $('f-to');
      if (!f.accounts.length) {
        D.setOptions(from, [{ value: '', label: 'Aucun compte' }], '');
        D.setOptions(to, [{ value: '', label: 'Aucun compte' }], '');
        from.disabled = true; to.disabled = true; $('f-submit').disabled = true;
      } else {
        var options = f.accounts.map(function (a) { return { value: a.id, label: a.name }; });
        D.setOptions(from, options, from.value);
        D.setOptions(to, options, to.value);
        from.disabled = false; to.disabled = false; $('f-submit').disabled = false;
      }
    }

    /* Mode « modifier » : remplit le formulaire avec l'opération choisie (values : textes déjà prêts) et le met sous les yeux. */
    function fillItemForm(v) {
      $('f-date').value = v.date; $('f-amount').value = v.amount; $('f-acc').value = v.accountId;
      if (v.toAccountId) $('f-to').value = v.toAccountId;
      if (v.category) $('f-cat').value = v.category;
      $('f-label').value = v.label;
      $('f-note').value = v.note || '';
      $('f-check').checked = !!v.check;
      if (v.groupId !== undefined) { $('f-group').value = v.groupId; $('group-new-field').hidden = true; }
      if (v.refundOf !== undefined) { $('f-refund').value = v.refundOf; $('f-refund-note').hidden = !v.refundOf; }
      clearPhotoState(v.hasPhoto);
      if (phone.matches) openSheet(); else $('add-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('f-amount').focus();
    }
    function resetItemForm() { $('f-group').value = ''; $('f-group-new').value = ''; $('group-new-field').hidden = true; $('f-refund').value = ''; $('f-refund-note').hidden = true; $('f-amount').value = ''; $('f-label').value = ''; $('f-note').value = ''; $('f-check').checked = false; clearPhotoState(false); closeSheet(); }

    function setTransferTarget(accountId) { $('f-to').value = accountId; }
    function selectGroup(id) { $('f-group').value = id; $('group-new-field').hidden = id !== '__new'; }
    function setItemError(msg) { $('f-err').textContent = msg; }
    function afterItemAdded() {
      $('f-amount').value = '';
      $('f-label').value = '';
      $('f-note').value = '';
      $('f-check').checked = false;
      $('f-refund').value = ''; $('f-refund-note').hidden = true;
      $('f-group-new').value = ''; $('group-new-field').hidden = $('f-group').value !== '__new';   // on garde le groupe choisi : on en saisit souvent plusieurs à la suite
      clearPhotoState(false);
      if (phone.matches) closeSheet(); else $('f-amount').focus();
    }
    function setAccountError(msg) { $('a-err').textContent = msg; }
    function afterAccountAdded() {
      $('a-name').value = '';
      $('a-opening').value = '';
      $('a-name').focus();
    }

    /* ---------------- Filtres de la liste ---------------- */
    /* f : { groups: [{ label, categories: [texte] }], accounts: [{ id, name }], category, accountId } */
    function renderFilters(f) {
      var cat = $('filter-cat');
      cat.textContent = '';
      var all = el('option', '', 'Toutes les catégories'); all.value = ''; cat.appendChild(all);
      f.groups.forEach(function (g) {
        var og = document.createElement('optgroup'); og.label = g.label;
        g.categories.forEach(function (c) { var o = el('option', '', c); o.value = c; og.appendChild(o); });
        cat.appendChild(og);
      });
      cat.value = f.category;

      D.setOptions($('filter-acc'),
        [{ value: '', label: 'Tous les comptes' }].concat(f.accounts.map(function (a) { return { value: a.id, label: a.name }; })),
        f.accountId);
    }

    /* ---------------- Page principale ---------------- */
    /*
     * vm (« view-model », préparé par le contrôleur) :
     *   monthLabel, hasExamples, backup (texte JSON), focusEdit,
     *   summary : { expense, income, net, budget: { amount, percent, status, remaining, overBy } },
     *   accounts : { total, list: [ { id, name, example, balance, monthIncome, monthExpense, opening,
     *                                 mode: 'view'|'edit'|'confirm', edit: { raw, error }, confirm: { operations, transfers } } ] },
     *   bars : [ { category, amount, share } ],
     *   rows : [ { id, date, label, category, type, amount, example, fromName, toName } ],
     *   rowsEmpty : null | 'month' | 'filters'
     */
    function render(vm) {
      $('month-label').textContent = vm.monthLabel;
      renderSummary(vm.summary);
      renderAccounts(vm.accounts);
      renderBars(vm.bars);
      renderCategories(vm.cats);
      renderSearch(vm.search);
      renderCheckChip(vm.checkCount);
      renderUpcoming(vm.upcoming);
      renderPlannedLine(vm.summary.planned);
      renderReminder(vm.reminder);
      renderDisplay(vm);
      $('banner').hidden = !vm.hasExamples;
      $('json').value = vm.backup;
      if (vm.focusEdit) {
        var ei = $('edit-opening');
        if (ei) { ei.focus(); ei.select(); }
      }
    }

    function renderSummary(s) {
      $('total').textContent = F.cents(s.expense);
      $('income').textContent = F.cents(s.income);
      $('net').textContent = F.signedCents(s.net);
      $('net').className = 'num ' + (s.net > 0 ? 'pos' : s.net < 0 ? 'neg' : '');

      var b = s.budget, meter = $('meter'), msg = $('budget-msg');
      $('budget').value = b.amount ? U.centsText(b.amount) : '';
      meter.className = 'meter';
      msg.className = 'msg num';
      if (b.status === 'none') {
        meter.firstElementChild.style.width = '0';
        meter.setAttribute('aria-valuenow', '0');
        msg.textContent = 'Indiquez un budget pour suivre votre marge.';
        return;
      }
      meter.firstElementChild.style.width = b.percent + '%';
      meter.setAttribute('aria-valuenow', String(b.percent));
      if (b.status === 'over') {
        meter.classList.add('crit'); msg.classList.add('crit');
        msg.textContent = 'Budget dépassé de ' + F.cents(b.overBy);
      } else {
        if (b.status === 'warn') { meter.classList.add('warn'); msg.classList.add('warn'); }
        msg.textContent = 'Il reste ' + F.cents(b.remaining) + ' (' + b.percent + ' % utilisé)';
      }
    }

    function renderAccounts(acc) {
      var ul = $('accounts');
      ul.textContent = '';
      if (!acc.list.length) ul.appendChild(el('li', 'empty', 'Aucun compte. Ajoutez-en un ci-dessous pour enregistrer des dépenses.'));
      acc.list.forEach(function (a) {
        var li = el('li', 'acc');
        var name = el('div', 'name');
        var open = el('button', 'acc-open', a.name); open.type = 'button';
        open.setAttribute('data-open-account', a.id);
        open.setAttribute('aria-label', 'Récapitulatif du compte ' + a.name);
        name.appendChild(open);
        if (a.example) name.appendChild(el('span', 'ex', 'exemple'));
        li.appendChild(name);
        li.appendChild(el('div', 'bal num' + (a.balance < 0 ? ' neg' : ''), F.cents(a.balance)));
        li.appendChild(el('div', 'sub num', 'Revenus ce mois-ci : ' + F.cents(a.monthIncome)));
        li.appendChild(el('div', 'sub num', 'Dépenses ce mois-ci : ' + F.cents(a.monthExpense)));
        if (a.forecast !== a.balance) li.appendChild(el('div', 'sub num', 'Après les opérations à venir : ' + F.cents(a.forecast)));
        li.appendChild(el('div', 'sub num', 'Solde de départ : ' + F.cents(a.opening)));

        if (a.mode === 'edit') li.appendChild(editForm(a));
        else if (a.mode === 'confirm') li.appendChild(confirmBox(a));
        else li.appendChild(actionButtons(a));
        ul.appendChild(li);
      });
      $('acc-total').textContent = acc.list.length ? 'Total des comptes : ' + F.cents(acc.total) : '';
    }

    function editForm(a) {
      var f = el('form', 'acc-edit'); f.noValidate = true;
      var inp = el('input', 'num'); inp.id = 'edit-opening'; inp.type = 'text'; inp.inputMode = 'decimal';
      inp.value = a.edit.raw;
      inp.setAttribute('aria-label', 'Solde de départ de ' + a.name);
      var ok = el('button', 'btn small', 'Enregistrer'); ok.type = 'submit';
      var no = el('button', 'btn ghost small', 'Annuler'); no.type = 'button';
      var err = el('p', 'err', a.edit.error); err.setAttribute('role', 'alert');
      f.appendChild(inp); f.appendChild(ok); f.appendChild(no); f.appendChild(err);
      f.addEventListener('submit', function (ev) { ev.preventDefault(); h.onAccountEditSave(a.id, inp.value); });
      no.addEventListener('click', function () { h.onAccountEditCancel(); });
      return f;
    }

    function confirmBox(a) {
      var frag = document.createDocumentFragment();
      var c = a.confirm;
      frag.appendChild(el('p', 'confirm', 'Supprimer ce compte et ses ' + c.operations + ' opération(s) ?' +
        (c.transfers ? ' Cela inclut ' + c.transfers + ' transfert(s) : le solde de l\'autre compte changera.' : '')));
      var box = el('div', 'actions');
      var yes = el('button', 'btn danger solid small', 'Supprimer'); yes.type = 'button';
      var cancel = el('button', 'btn ghost small', 'Annuler'); cancel.type = 'button';
      yes.addEventListener('click', function () { h.onAccountDeleteConfirm(a.id); });
      cancel.addEventListener('click', function () { h.onAccountDeleteCancel(); });
      box.appendChild(yes); box.appendChild(cancel);
      frag.appendChild(box);
      return frag;
    }

    function actionButtons(a) {
      var acts = el('div', 'actions');
      var edit = el('button', 'btn ghost small', 'Solde de départ'); edit.type = 'button';
      edit.setAttribute('aria-label', 'Modifier le solde de départ de ' + a.name);
      var del = el('button', 'btn danger small', 'Supprimer'); del.type = 'button';
      del.setAttribute('aria-label', 'Supprimer le compte ' + a.name);
      edit.addEventListener('click', function () { h.onAccountEdit(a.id); });
      del.addEventListener('click', function () { h.onAccountDelete(a.id); });
      acts.appendChild(edit); acts.appendChild(del);
      return acts;
    }

    /* groups : [{ type, label, items: [{ name, usage, mode: 'view'|'edit'|'confirm', raw, error }] }] */
    function renderCategories(groups) {
      var box = $('cat-lists');
      var focusName = null;
      var active = document.activeElement;
      if (active && box.contains(active) && active.getAttribute('data-cat')) focusName = active.getAttribute('data-cat');
      box.textContent = '';
      groups.forEach(function (g) {
        box.appendChild(el('h3', 'grp-title', g.label));
        if (!g.items.length) { box.appendChild(el('p', 'note', 'Aucune catégorie à vous pour l\'instant.')); return; }
        var ul = el('ul', 'catlist');
        g.items.forEach(function (c) {
          var li = el('li', 'cat');
          if (c.mode === 'edit') {
            var f = el('form', 'acc-edit'); f.noValidate = true;
            var inp = el('input'); inp.type = 'text'; inp.maxLength = 30; inp.value = c.raw; inp.setAttribute('data-cat', c.name);
            inp.setAttribute('aria-label', 'Nouveau nom de la catégorie ' + c.name);
            var ok = el('button', 'btn small', 'Enregistrer'); ok.type = 'submit';
            var no = el('button', 'btn ghost small', 'Annuler'); no.type = 'button';
            var err = el('p', 'err', c.error); err.setAttribute('role', 'alert');
            f.appendChild(inp); f.appendChild(ok); f.appendChild(no); f.appendChild(err);
            f.addEventListener('submit', function (ev) { ev.preventDefault(); h.onCategoryEditSave(g.type, c.name, inp.value); });
            no.addEventListener('click', function () { h.onCategoryEditCancel(); });
            li.appendChild(f);
            setTimeout(function () { inp.focus(); inp.select(); }, 0);
          } else if (c.mode === 'confirm') {
            li.appendChild(el('p', 'confirm', 'Supprimer « ' + c.name + ' » ? ' + (c.usage ? c.usage + ' opération(s) passeront dans « ' + c.fallback + ' ».' : 'Aucune opération ne l\'utilise.')));
            var yes = el('button', 'btn danger solid small', 'Supprimer'); yes.type = 'button';
            var cancel = el('button', 'btn ghost small', 'Annuler'); cancel.type = 'button';
            yes.addEventListener('click', function () { h.onCategoryDeleteConfirm(g.type, c.name); });
            cancel.addEventListener('click', function () { h.onCategoryDeleteCancel(); });
            var acts = el('div', 'actions'); acts.appendChild(yes); acts.appendChild(cancel); li.appendChild(acts);
          } else {
            li.appendChild(el('span', 'nm', c.name));
            li.appendChild(el('span', 'use num', c.usage ? c.usage + ' opération(s)' : 'inutilisée'));
            var ren = el('button', 'btn ghost small', 'Renommer'); ren.type = 'button'; ren.setAttribute('data-cat', c.name);
            ren.setAttribute('aria-label', 'Renommer la catégorie ' + c.name);
            var del = el('button', 'btn danger small', 'Supprimer'); del.type = 'button';
            del.setAttribute('aria-label', 'Supprimer la catégorie ' + c.name);
            ren.addEventListener('click', function () { h.onCategoryEdit(g.type, c.name); });
            del.addEventListener('click', function () { h.onCategoryDelete(g.type, c.name); });
            li.appendChild(ren); li.appendChild(del);
          }
          ul.appendChild(li);
        });
        box.appendChild(ul);
      });
    }
    function setCategoryError(msg) { $('cat-err').textContent = msg; }
    function afterCategoryAdded() { $('cat-name').value = ''; $('cat-name').focus(); }

    function renderBars(bars) {
      var ul = $('bars');
      ul.textContent = '';
      if (!bars.length) ul.appendChild(el('li', 'empty', 'Aucune dépense ce mois-ci.'));
      bars.forEach(function (b) {
        var li = el('li');
        var val = el('span', 'num', F.cents(b.amount));
        val.appendChild(el('span', 'pct', Math.round(b.share * 100) + ' %'));
        var chg = el('span', 'chg ' + (b.change === null ? 'new' : b.change > 0 ? 'up' : b.change < 0 ? 'down' : ''),
          b.change === null ? 'nouveau' : (b.change > 0 ? '▲ +' : b.change < 0 ? '▼ −' : '= ') + Math.abs(b.change) + ' %');
        chg.title = b.change === null ? 'Aucune dépense dans cette catégorie le mois précédent'
          : 'Mois précédent : ' + F.cents(b.previous) + ' (variation du montant)';
        val.appendChild(chg);
        var track = el('div', 'track');
        var fill = el('span'); fill.style.width = Math.max(2, Math.round(b.share * 100)) + '%';
        track.appendChild(fill);
        li.appendChild(el('span', '', b.category)); li.appendChild(val); li.appendChild(track);
        ul.appendChild(li);
      });
    }



    /* Opérations à venir : un volet replié sous « Opérations ». up : { count, expense, income, rows } */
    function renderUpcoming(up) {
      $('upcoming-box').hidden = !up.count;
      if (!up.count) return;
      var parts = [up.count + (up.count > 1 ? ' opérations' : ' opération')];
      if (up.expense) parts.push('− ' + F.cents(up.expense));
      if (up.income) parts.push('+ ' + F.cents(up.income));
      $('upcoming-sum').textContent = parts.join(' · ');
      renderRows(up.rows, 'none', true, 'up-list');
    }

    /* Sous les totaux du mois : ce qui est prévu plus tard dans ce mois (non compté avant sa date). */
    function renderPlannedLine(p) {
      var line = $('planned-line');
      line.hidden = !p.count;
      if (!p.count) return;
      var parts = [];
      if (p.expense) parts.push('dépenses ' + F.cents(p.expense));
      if (p.income) parts.push('revenus ' + F.cents(p.income));
      line.textContent = 'Encore à venir ce mois-ci (pas encore compté) : ' + parts.join(' · ') + '.';
    }

    /* Date future dans le formulaire : on prévient que l'opération ne comptera qu'à partir de ce jour. */
    function showFutureHint(today) { $('f-future').hidden = !($('f-date').value > today); }

    /* Raccourci « À vérifier (N) » : lance la recherche des opérations marquées. */
    function renderCheckChip(n) {
      var b = $('check-chip');
      b.hidden = !n;
      b.textContent = '⚑ À vérifier (' + n + ')';
    }

    /* Résumé sous la zone de recherche. s : { active, count, expense, income, truncated } */
    function renderSearch(s) {
      var info = $('search-info');
      info.hidden = !s.active;
      $('display-seg').hidden = s.active;
      if (!s.active) return;
      var parts = [s.count ? s.count + ' opération' + (s.count > 1 ? 's' : '') + ' dans tous les mois' : 'Aucun résultat dans tous les mois'];
      if (s.expense) parts.push('dépenses : ' + F.cents(s.expense));
      if (s.income) parts.push('revenus : ' + F.cents(s.income));
      if (s.truncated) parts.push('les 300 plus récentes sont affichées : précisez la recherche');
      info.textContent = parts.join(' · ');
    }

    /* Rappel de sauvegarde : bandeau (si dû) et réglage. r : { due, days, never, every, last } */
    function renderReminder(r) {
      $('bk-banner').hidden = !r.due;
      if (r.due) $('bk-text').textContent = r.never
        ? 'Vous n\'avez encore jamais sauvegardé vos données (elles sont seulement dans ce navigateur). Faites-le maintenant : un fichier suffit.'
        : 'Dernière sauvegarde il y a ' + r.days + ' jours. Pensez à en refaire une : un fichier suffit.';
      D.setOptions($('bk-every'), [{ value: '15', label: 'Tous les 15 jours' }, { value: '30', label: 'Chaque mois' }, { value: '90', label: 'Tous les 3 mois' }, { value: '0', label: 'Jamais' }], String(r.every));
      $('bk-last').textContent = r.last ? 'Dernière sauvegarde faite depuis cet appareil : ' + F.date(r.last) + '.' : 'Aucune sauvegarde faite depuis cet appareil.';
    }

    /* Liste des opérations OU graphique des dépenses du mois (vm.display : 'list' | 'chart'). */
    function renderDisplay(vm) {
      var chart = vm.display === 'chart' && !vm.search.active;
      Array.prototype.forEach.call(document.querySelectorAll('input[name="f-display"]'), function (r) { r.checked = r.value === vm.display; });
      $('list').hidden = chart;
      $('month-chart').hidden = !chart;
      if (chart) {
        $('month-chart').className = 'chart month-chart';
        C.Charts.stackedBars($('month-chart'), {
          rows: vm.dayBars,
          ariaLabel: 'Dépenses de chaque jour du mois',
          emptyText: 'Aucune dépense à afficher pour ce mois (avec ces filtres).'
        });
      } else renderRows(vm.rows, vm.rowsEmpty, vm.search.active);
    }

    function renderRows(rows, emptyReason, searching, listId) {
      var list = $(listId || 'list');
      list.textContent = '';
      if (!rows.length && emptyReason !== 'none') {
        list.appendChild(el('li', 'empty', emptyReason === 'search' ? 'Aucune opération ne correspond à cette recherche.' : emptyReason === 'filters' ? 'Aucune opération avec ces filtres.' : 'Rien pour ce mois. Ajoutez une première opération.'));
      }
      var lastDay = '';
      rows.forEach(function (x) {
        if (x.date !== lastDay) {
          lastDay = x.date;
          list.appendChild(el('li', 'day', searching ? F.date(x.date) : F.day(x.date)));
        }
        list.appendChild(x.group ? buildGroup(x) : buildRow(x));
      });
    }

    /* Un groupe de dépenses : une ligne repliable avec le total ; dépliée, elle montre chaque dépense. */
    function buildGroup(g) {
      var li = el('li', 'group' + (g.open ? ' open' : ''));
      var head = el('div', 'group-head');
      var tog = el('button', 'group-toggle', (g.open ? '▾ ' : '▸ ') + g.name); tog.type = 'button';
      tog.setAttribute('aria-expanded', g.open ? 'true' : 'false');
      tog.addEventListener('click', function () { h.onToggleGroup(g.id); });
      var what = el('div', 'what');
      what.appendChild(tog);
      what.appendChild(el('span', 'cat', g.count + (g.count > 1 ? ' dépenses' : ' dépense') +
        (g.refunded ? ' · ↩ remboursé ' + F.cents(g.refunded) : '') + (g.spread ? ' · total du groupe ' + F.cents(g.grandTotal) + ' (' + g.allCount + ' dépenses)' : '')));
      head.appendChild(what);
      head.appendChild(el('span', 'amt num', F.cents(g.total)));
      var ren = el('button', 'del edit', '✎'); ren.type = 'button';
      ren.setAttribute('aria-label', 'Renommer le groupe ' + g.name); ren.setAttribute('title', 'Renommer le groupe');
      ren.addEventListener('click', function () { h.onGroupRename(g.id); });
      var dis = el('button', 'del', '⛓'); dis.type = 'button';
      dis.setAttribute('aria-label', 'Dissoudre le groupe ' + g.name); dis.setAttribute('title', 'Dissoudre le groupe (les dépenses restent)');
      dis.addEventListener('click', function () { h.onGroupDissolve(g.id); });
      head.appendChild(ren); head.appendChild(dis);
      li.appendChild(head);
      if (g.renaming) {
        var f = el('form', 'group-rename'); f.noValidate = true;
        var inp = el('input'); inp.type = 'text'; inp.maxLength = 40; inp.value = g.renameRaw; inp.setAttribute('aria-label', 'Nouveau nom du groupe');
        var ok = el('button', 'btn small', 'Enregistrer'); ok.type = 'submit';
        var no = el('button', 'btn ghost small', 'Annuler'); no.type = 'button';
        f.appendChild(inp); f.appendChild(ok); f.appendChild(no);
        if (g.renameError) f.appendChild(el('p', 'err', g.renameError));
        f.addEventListener('submit', function (ev) { ev.preventDefault(); h.onGroupRenameSave(g.id, inp.value); });
        no.addEventListener('click', function () { h.onGroupRename(null); });
        li.appendChild(f);
        setTimeout(function () { inp.focus(); inp.select(); }, 0);
      }
      if (g.open) {
        var ul = el('ul', 'group-items');
        var day = '';
        g.items.forEach(function (x) {
          if (x.date !== day) { day = x.date; ul.appendChild(el('li', 'day', F.day(x.date))); }
          ul.appendChild(buildRow(x, true));
        });
        li.appendChild(ul);
      }
      return li;
    }

    function buildRow(x, inGroup) {
      {
        var li = el('li', 'row ledger' + (x.planned ? ' planned' : '') + (x.check ? ' flagged' : ''));
        var what = el('div', 'what');
        var title = el('span', '', x.label || x.category);
        if (x.example) title.appendChild(el('span', 'ex', 'exemple'));
        if (x.planned) title.appendChild(el('span', 'tag soon', 'à venir'));
        if (x.check) title.appendChild(el('span', 'tag verify', 'à vérifier'));
        what.appendChild(title);
        what.appendChild(el('span', 'cat', x.type === 'transfer'
          ? 'Transfert · ' + (x.fromName || '?') + ' → ' + (x.toName || '?')
          : x.category + ' · ' + (x.fromName || 'Compte supprimé') + (x.groupName && !inGroup ? ' · groupe « ' + x.groupName + ' »' : '')));
        if (x.refundOfLabel) what.appendChild(el('span', 'cat refund-line', (x.refundOfGroup ? '↩ Remboursement du groupe « ' : '↩ Remboursement de « ') + x.refundOfLabel + ' »'));
        if (x.refunded) what.appendChild(el('span', 'cat refund-line', '↩ Remboursé : ' + F.cents(x.refunded) + ' · coût réel ' + F.cents(Math.max(0, x.amount - x.refunded))));
        if (x.note) what.appendChild(el('span', 'note-line', x.note));
        var income = x.type === 'income' || x.type === 'divest';   // l'argent entre sur le compte
        var amt = el('span', 'amt num' + (income ? ' inc' : ''), (income ? '+ ' : '') + F.cents(x.amount));
        var del = el('button', 'del', '×'); del.type = 'button';
        del.setAttribute('aria-label', 'Supprimer ' + (x.label || x.category));
        del.addEventListener('click', function () { h.onDeleteItem(x.id); });
        li.appendChild(what); li.appendChild(amt);
        var fl = el('button', 'del flag' + (x.check ? ' on' : ''), '⚑'); fl.type = 'button';
        fl.setAttribute('aria-pressed', x.check ? 'true' : 'false');
        fl.setAttribute('aria-label', (x.check ? 'Ne plus marquer « à vérifier » : ' : 'Marquer « à vérifier » : ') + (x.label || x.category));
        fl.setAttribute('title', x.check ? 'Retirer « à vérifier »' : 'Marquer « à vérifier »');
        fl.addEventListener('click', function () { h.onToggleCheck(x.id, !x.check); });
        li.appendChild(fl);
        if (x.hasPhoto) {
          var ph = el('button', 'del photo', '📎'); ph.type = 'button';
          ph.setAttribute('aria-label', 'Voir la photo du ticket : ' + (x.label || x.category));
          ph.addEventListener('click', function () { h.onShowPhoto(x.id); });
          li.appendChild(ph);
        }
        if (x.editable) {
          var ed = el('button', 'del edit', '✎'); ed.type = 'button';
          ed.setAttribute('aria-label', 'Modifier ' + (x.label || x.category));
          ed.addEventListener('click', function () { h.onEditItem(x.id); });
          li.appendChild(ed);
        } else {
          var lk = el('span', 'lock', 'liée'); lk.setAttribute('title', 'Liée à « Entre nous » ou « Placements » : à modifier là-bas');
                    li.appendChild(lk);
        }
        li.appendChild(del);
        return li;
      }
    }

    /* ---------------- Message sous la sauvegarde, et petit bandeau « Annuler » ---------------- */
    function setBackupText(text) { $('json').value = text; }
    function reload() { root.location.reload(); }
    function setDataMessage(msg) { $('data-msg').textContent = msg; }

    function showToast(text, noUndo) {
      $('toast-text').textContent = text;
      $('toast-undo').hidden = !!noUndo;
      $('toast').hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(hideToast, 6000);
    }
    function hideToast() { $('toast').hidden = true; }

    /* Date du jour dans le champ de date, au démarrage. */
    function setDefaultDate(iso) { $('f-date').value = iso; }

    return {
      bind: bind, render: render, renderForm: renderForm, renderFilters: renderFilters,
      readItemForm: readItemForm, setTransferTarget: setTransferTarget, setItemError: setItemError, selectGroup: selectGroup, afterItemAdded: afterItemAdded,
      setAccountError: setAccountError, afterAccountAdded: afterAccountAdded,
      fillItemForm: fillItemForm, resetItemForm: resetItemForm, setCategoryError: setCategoryError, afterCategoryAdded: afterCategoryAdded,
      setDataMessage: setDataMessage, setBackupText: setBackupText, reload: reload, showToast: showToast, hideToast: hideToast, showFutureHint: showFutureHint, showPhoto: showPhoto, hidePhoto: hidePhoto, setDefaultDate: setDefaultDate
    };
  }

  C.BudgetView = BudgetView;
})(typeof window !== 'undefined' ? window : globalThis);
