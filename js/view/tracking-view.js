/*
 * VUE · tracking-view.js  (onglet « Placements », partie « Mes placements réels »)
 *
 * Même principe que les autres vues : elle DESSINE ce que le contrôleur lui donne et SIGNALE les actions.
 * Elle ne lit pas le modèle et ne décide de rien. Les phrases et la mise en forme des nombres sont écrites ici.
 *
 * Elle gère aussi seule le petit sélecteur « Mes placements réels / Simulation » : c'est un choix d'affichage
 * qui ne change aucune donnée (comme les onglets de tabs-view.js).
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format;
  var $ = D.$, el = D.el;

  var TYPE_TEXT = {
    deposit:    { amount: 'Montant versé (€)',       shares: 'Nombre de parts achetées (facultatif)', accAmount: 'Montant prélevé du compte, frais compris (facultatif)', account: 'Débiter le compte',  submit: 'Ajouter le versement',  row: 'Versement' },
    withdrawal: { amount: 'Montant retiré (€)',      shares: 'Nombre de parts vendues (facultatif)',  accAmount: 'Montant crédité sur le compte, après frais (facultatif)', account: 'Créditer le compte', submit: 'Ajouter le retrait',    row: 'Retrait' },
    value:      { amount: 'Valeur du placement (€)', shares: '',                                      accAmount: '',                                                   account: '',                   submit: 'Enregistrer le relevé', row: 'Relevé de valeur' }
  };
  var KIND_LABELS = {
    equity: 'Actions / ETF', pension: 'Épargne-pension', life: 'Assurance-vie',
    savings: 'Compte d\'épargne / à terme', bonds: 'Obligations', other: 'Autre'
  };
  function kindOptions(kinds) {
    return [{ value: '', label: 'Non précisé' }].concat(kinds.map(function (k) { return { value: k, label: KIND_LABELS[k] || k }; }));
  }

  var HELP = {
    deposit: 'L\'argent versé est retiré du compte choisi dans « Mes comptes ». Choisissez « Aucun » pour un versement ancien déjà compté ailleurs. ' +
      'Avec le nombre de parts, la valeur du placement est calculée automatiquement ce jour-là. ' +
      'S\'il y a des frais d\'entrée, le compte est débité d\'un autre montant : indiquez-le dans le champ prévu (laissé vide, c\'est le même montant).',
    withdrawal: 'L\'argent retiré est ajouté au compte choisi dans « Mes comptes ». Choisissez « Aucun » pour ne toucher à aucun compte. ' +
      'Avec le nombre de parts vendues, la valeur restante est calculée automatiquement.',
    value: 'Indiquez la valeur TOTALE du placement ce jour-là, telle qu\'elle figure sur votre relevé ou votre application. Ce n\'est pas un mouvement d\'argent : vos comptes ne changent pas.'
  };

  function TrackingView() {
    var h = {};
    var toastTimer = null;

    /* ---------------- Sélecteur « Mes placements réels / Simulation » ---------------- */
    function showPart(real) {
      $('invest-real').hidden = !real;
      $('invest-sim').hidden = real;
      $('sub-real').setAttribute('aria-pressed', real ? 'true' : 'false');
      $('sub-sim').setAttribute('aria-pressed', real ? 'false' : 'true');
    }
    $('sub-real').addEventListener('click', function () { showPart(true); });
    $('sub-sim').addEventListener('click', function () { showPart(false); });

    /* ---------------- Lecture des champs (texte brut) ---------------- */
    function currentType() {
      var r = document.querySelector('input[name="t-type"]:checked');
      return r ? r.value : 'deposit';
    }
    function readEntryForm() {
      return {
        type: currentType(), holdingId: $('t-holding').value, date: $('t-entry-date').value,
        amount: $('t-amount').value, shares: $('t-shares').value, accountAmount: $('t-account-amount').value, accountId: $('t-account').value,
        check: $('t-check').checked
      };
    }

    function bind(handlers) {
      h = handlers;
      Array.prototype.forEach.call(document.querySelectorAll('input[name="t-type"]'), function (r) {
        r.addEventListener('change', function () { h.onTypeChange(currentType()); });
      });
      $('t-form').addEventListener('submit', function (ev) { ev.preventDefault(); h.onSubmitEntry(readEntryForm()); });
      $('t-holding-form').addEventListener('submit', function (ev) { ev.preventDefault(); h.onAddHolding({ name: $('t-holding-name').value, kind: $('t-holding-kind').value, lockedUntil: $('t-holding-lock').value }); });
      $('t-date').addEventListener('change', function () { h.onDateChange(this.value); });
      $('t-filter').addEventListener('change', function () { h.onFilter(this.value); });
      $('t-toast-undo').addEventListener('click', function () { h.onUndo(); });
      $('t-real').addEventListener('change', function () { h.onToggleReal(this.checked); });
      $('t-range').addEventListener('change', function () { h.onRange(this.value); });
      $('t-avg-months').addEventListener('change', function () { h.onAvgMonths(+this.value); });
      /* La liste déroulante du graphique se ferme au clic ailleurs ou avec Échap. */
      document.addEventListener('click', function (ev) { var d = $('t-pick'); if (d.open && ev.composedPath().indexOf(d) < 0) d.open = false; });   // composedPath : le menu a pu être redessiné pendant le clic
      document.addEventListener('keydown', function (ev) { var d = $('t-pick'); if (ev.key === 'Escape' && d.open) { d.open = false; $('t-pick-sum').focus(); } });
    }

    /* ---------------- Formulaire « Nouvelle opération » ----------------
     * f : { type, holdings: [{ id, name }], holdingId, accounts: [{ id, name }], accountId } */
    function renderForm(f) {
      var txt = TYPE_TEXT[f.type];
      Array.prototype.forEach.call(document.querySelectorAll('input[name="t-type"]'), function (r) { r.checked = r.value === f.type; });
      $('t-amount-label').textContent = txt.amount;
      $('t-account-label').textContent = txt.account;
      $('t-account-field').hidden = f.type === 'value';
      $('t-shares-field').hidden = f.type === 'value';
      $('t-account-amount-field').hidden = f.type === 'value';
      $('t-account-amount-label').textContent = txt.accAmount;
      $('t-shares-label').textContent = txt.shares;
      $('t-submit').textContent = txt.submit;
      $('t-form-help').textContent = HELP[f.type];

      if (!f.holdings.length) {
        D.setOptions($('t-holding'), [{ value: '', label: 'Ajoutez d\'abord un placement' }], '');
      } else {
        D.setOptions($('t-holding'), f.holdings.map(function (x) { return { value: x.id, label: x.name }; }), f.holdingId);
      }
      $('t-holding').disabled = !f.holdings.length;
      $('t-submit').disabled = !f.holdings.length;
      D.setOptions($('t-account'),
        f.accounts.map(function (a) { return { value: a.id, label: a.name }; })
          .concat([{ value: '', label: 'Aucun : ne pas toucher à mes comptes' }]),
        f.accountId);
    }
    function setEntryError(msg) { $('t-err').textContent = msg; }
    function afterEntryAdded() { $('t-amount').value = ''; $('t-shares').value = ''; $('t-account-amount').value = ''; $('t-check').checked = false; $('t-amount').focus(); }
    function setHoldingError(msg) { $('t-holding-err').textContent = msg; }
    function afterHoldingAdded() { $('t-holding-name').value = ''; $('t-holding-kind').value = ''; $('t-holding-lock').value = ''; }
    function setDates(summaryDate, entryDate, maxDate) {
      $('t-date').value = summaryDate; $('t-date').max = maxDate;
      if (entryDate) $('t-entry-date').value = entryDate;
      $('t-entry-date').max = maxDate;
    }

    /* ---------------- Mise en forme ---------------- */
    function signed(c) { return F.signedCents(c); }
    function pct(v) {
      if (Math.abs(v * 100) < 0.05) return '0 %';            // évite « − 0 % »
      return (v > 0 ? '+ ' : '− ') + F.percent(Math.abs(v * 100)) + ' %';
    }
    function cls(v) { return v > 0 ? 'pos' : v < 0 ? 'neg' : ''; }
    /* hasValue : au moins un relevé existe. Sans relevé, la valeur égale le versé : un rendement n'aurait aucun sens. */
    function annualText(a, hasValue) {
      if (!hasValue) return 'en attente d\'un relevé';
      if (a.rate === null) return a.days < C.Tracking.MIN_DAYS_FOR_ANNUAL ? 'trop tôt pour le calculer' : '—';
      return pct(a.rate) + ' par an' + (a.days < 365 ? ' (sur moins d\'un an)' : '');
    }
    function kvRow(dl, label, value, extra) {
      dl.appendChild(el('dt', '', label));
      dl.appendChild(el('dd', extra || '', value));
    }

    /* ---------------- Page ----------------
     * vm (préparé par le contrôleur) :
     *   date, hasHoldings,
     *   total : { value, deposited, withdrawn, netInvested, gain, gainPct, estimated }, annual : { rate, days },
     *   cards : [{ id, name, position, annual, share, count, linked, confirm }],
     *   points : [{ date, value, invested }],
     *   filter : { holdings: [{ id, name }], selected },
     *   rows : [{ id, date, type, amount, holdingName, accountName, linkLost }], rowsEmpty : null | 'none' | 'filter'
     */
    function render(vm) {
      renderSummary(vm);
      D.setOptions($('t-holding-kind'), kindOptions(vm.kinds), $('t-holding-kind').value);
      $('t-real').checked = vm.real;
      $('t-legend-invested').textContent = vm.real ? 'Coût réel (versé net + frais)' : 'Montant versé (moins les retraits)';
      D.setOptions($('t-range'), vm.rangeOptions, vm.range);
      renderChart(vm.points, vm.chartHiddenNames.length > 0, vm.real);
      renderPick(vm.pick);
      renderCards(vm.cards, vm.kinds, vm.real, vm.hasHoldings);
      renderHiddenNote(vm.hiddenCount, vm.cards.length);
      renderBars(vm.cards);
      renderFilter(vm.filter);
      renderRows(vm.rows, vm.rowsEmpty);
      renderCheckSum(vm.checkCount);
      renderMonthly(vm.monthly);
      $('t-evolution').hidden = !vm.hasHoldings;
      $('t-monthly').hidden = !vm.hasHoldings;
    }

    function renderSummary(vm) {
      var t = vm.total;
      $('t-total').textContent = F.cents(t.value);
      $('t-total').className = 'v num';
      $('t-sub').textContent = !vm.hasHoldings ? 'Ajoutez un premier placement ci-dessous.'
        : 'au ' + F.date(vm.date) + (t.estimated ? ' (estimation)' : '') +
          (vm.hiddenCount ? ' · ' + (vm.hiddenCount === 1 ? '1 placement masqué' : vm.hiddenCount + ' placements masqués') : '');
      var dl = $('t-kv'); dl.textContent = '';
      if (vm.hasHoldings) {
        kvRow(dl, vm.real ? 'Coût réel (versé net + frais)' : 'Versé net (versements − retraits)', F.cents(t.netInvested));
        if (t.fees) kvRow(dl, 'Frais payés (entrée et sortie)', F.cents(t.fees));
        kvRow(dl, vm.real ? 'Gain réel (frais compris)' : 'Gain ou perte', signed(t.gain) + (t.gainPct === null ? '' : ' (' + pct(t.gainPct) + ')'), cls(t.gain));
        var anyValue = vm.cards.some(function (c) { return c.position.hasValue; });
        kvRow(dl, 'Rendement annualisé', annualText(vm.annual, anyValue), vm.annual.rate === null || !anyValue ? '' : cls(vm.annual.rate));
      }
      var notes = $('t-notes'); notes.textContent = '';
      var missing = vm.cards.filter(function (c) { return c.count && !c.position.hasValue; });
      if (missing.length) {
        notes.appendChild(el('p', '', 'Sans relevé de valeur, un placement vaut simplement ce que vous y avez versé : gain nul. ' +
          'Ajoutez un relevé pour ' + missing.map(function (c) { return c.name; }).join(', ') + '.'));
      }
      notes.hidden = !notes.childNodes.length;
    }

    /* Rapport par mois : moyenne du gain mensuel, détail mois par mois et par placement. */
    function renderMonthly(m) {
      $('t-avg-months').value = String(m.n);
      var big = $('t-avg-big');
      var sumEl = $('t-avg-sum');
      var list = $('t-avg-list'); list.textContent = '';
      var per = $('t-avg-holdings'); per.textContent = '';
      var note = $('t-avg-note');
      if (m.average === null) {
        big.textContent = '';
        sumEl.textContent = 'Pas encore de mois complet';
        note.textContent = 'Il faut au moins un mois complet depuis la première opération pour estimer ce que rapportent vos placements.';
        return;
      }
      var count = m.months.length;
      big.textContent = '≈ ' + signed(m.average) + ' par mois';
      big.className = 'big num ' + cls(m.average);
      sumEl.textContent = '≈ ' + signed(m.average) + ' / mois · sur ' + (count === 1 ? '1 mois' : count + ' mois');
      var max = m.months.reduce(function (a, x) { return Math.max(a, Math.abs(x.gain)); }, 1);
      function addBar(ul, label, gain, ratio) {
        var li = el('li');
        li.appendChild(el('span', '', label));
        li.appendChild(el('span', 'num ' + cls(gain), signed(gain)));
        var track = el('div', 'track');
        var fill = el('span'); fill.style.width = Math.max(2, Math.round(ratio * 100)) + '%';
        if (gain < 0) fill.style.background = 'var(--crit)';
        track.appendChild(fill); li.appendChild(track); ul.appendChild(li);
      }
      m.months.forEach(function (x) { addBar(list, F.month(x.month), x.gain, Math.abs(x.gain) / max); });
      if (m.perHolding.filter(function (x) { return x.average !== null; }).length > 1) {
        var maxP = m.perHolding.reduce(function (a, x) { return Math.max(a, Math.abs(x.average || 0)); }, 1);
        per.appendChild(el('li', 'empty', 'Moyenne par placement'));
        m.perHolding.forEach(function (x) { if (x.average !== null) addBar(per, x.holding.name, x.average, Math.abs(x.average) / maxP); });
      }
      var txt = 'Variation de la valeur moins ce que vous avez versé, d\'un mois à l\'autre, frais non compris. ' +
        (count < m.n ? 'Moyenne faite sur ' + count + ' mois seulement : les placements sont plus récents. ' : '') +
        'Le mois en cours (' + F.month(m.currentMonth) + ') n\'est pas compté : ' + signed(m.current) + ' pour l\'instant.';
      if (!m.hasValue) txt += ' Aucun relevé de valeur : ajoutez-en pour que l\'estimation ait un sens.';
      else txt += ' Un mois sans relevé compte 0 et le suivant rattrape l\'écart : une moyenne sur plus de mois est plus fiable.';
      note.textContent = txt;
    }

    function renderChart(points, someHidden, real) {
      C.Charts.lines($('t-chart'), {
        zoom: true,
        labels: points.map(function (p) { return F.shortMonth(p.date); }),
        series: [
          { values: points.map(function (p) { return p.invested / 100; }), color: 'var(--s2)', dashed: true },
          { values: points.map(function (p) { return p.value / 100; }), color: 'var(--accent)' }
        ],
        tips: points.map(function (p) {
          return F.date(p.date) + ' : valeur ' + F.cents(p.value) + (real ? ', coût réel ' : ', versé net ') + F.cents(p.invested) + (real ? ', gain réel ' : ', gain ') + signed(p.value - p.invested);
        }),
        ariaLabel: 'Évolution de la valeur des placements et du montant versé',
        emptyText: someHidden ? 'Tous les placements concernés sont masqués du graphique.' : 'Aucune opération avant cette date.'
      });
    }

    /* Liste déroulante du graphique : une case par placement + « Tout afficher / Tout masquer ». */
    function renderPick(items) {
      var menu = $('t-pick-menu');
      var active = document.activeElement && menu.contains(document.activeElement) ? document.activeElement.getAttribute('data-id') : null;
      menu.textContent = '';
      $('t-pick').hidden = !items.length;
      var shown = items.filter(function (x) { return x.shown; }).length;
      $('t-pick-sum').textContent = 'Placements affichés (' + shown + '/' + items.length + ')';
      function collect() {
        return Array.prototype.filter.call(menu.querySelectorAll('input[type=checkbox]'), function (i) { return i.checked; })
          .map(function (i) { return i.getAttribute('data-id'); });
      }
      items.forEach(function (x) {
        var lab = el('label'); var cb = el('input'); cb.type = 'checkbox'; cb.checked = x.shown; cb.setAttribute('data-id', x.id);
        cb.addEventListener('change', function () { h.onChartPick(collect()); });
        lab.appendChild(cb); lab.appendChild(el('span', '', x.name));
        if (x.kind) lab.appendChild(el('span', 'kind', KIND_LABELS[x.kind] || ''));
        menu.appendChild(lab);
        if (x.id === active) setTimeout(function () { cb.focus(); }, 0);
      });
      var quick = el('div', 'quick');
      var all = el('button', 'btn ghost small', 'Tout afficher'); all.type = 'button';
      var none = el('button', 'btn ghost small', 'Tout masquer'); none.type = 'button';
      all.addEventListener('click', function () { h.onChartPick(items.map(function (x) { return x.id; })); });
      none.addEventListener('click', function () { h.onChartPick([]); });
      quick.appendChild(all); quick.appendChild(none); menu.appendChild(quick);
    }

    function lockText(c) {
      return c.locked ? 'Bloqué jusqu\'au ' + F.date(c.lockedUntil) : 'Disponible (blocage terminé le ' + F.date(c.lockedUntil) + ')';
    }

    /* Petit formulaire sous une carte : type et date de blocage. */
    function holdingForm(c, kinds) {
      var f = el('form', 'hold-edit'); f.noValidate = true;
      var sel = el('select'); sel.setAttribute('aria-label', 'Type du placement');
      D.setOptions(sel, kindOptions(kinds), c.edit.kind);
      var lock = el('input'); lock.type = 'date'; lock.value = c.edit.lockedUntil; lock.setAttribute('aria-label', 'Bloqué jusqu\'au');
      var ok = el('button', 'btn small', 'Enregistrer'); ok.type = 'submit';
      var no = el('button', 'btn ghost small', 'Annuler'); no.type = 'button';
      var err = el('p', 'err', c.edit.error); err.setAttribute('role', 'alert');
      var box = el('div', 'actions'); box.appendChild(ok); box.appendChild(no);
      f.appendChild(el('span', 'note', 'Type')); f.appendChild(sel);
      f.appendChild(el('span', 'note', 'Bloqué jusqu\'au (vide = pas de blocage)')); f.appendChild(lock);
      f.appendChild(box); f.appendChild(err);
      f.addEventListener('submit', function (ev) { ev.preventDefault(); h.onHoldingSave(c.id, { kind: sel.value, lockedUntil: lock.value }); });
      no.addEventListener('click', function () { h.onHoldingEditCancel(); });
      return f;
    }

    function renderCards(cards, kinds, real, hasAny) {
      var ul = $('t-holdings');
      ul.textContent = '';
      if (!cards.length) ul.appendChild(el('li', 'empty', hasAny
        ? 'Aucun placement à afficher : choisissez-en avec « Placements affichés » en haut.'
        : 'Aucun placement. Ajoutez-en un ci-dessous, puis enregistrez vos versements et vos relevés.'));
      cards.forEach(function (c) {
        var p = c.position;
        var li = el('li', 'acc');
        li.appendChild(el('div', 'name', c.name));
        if (c.kind || c.lockedUntil) {
          li.appendChild(el('div', 'sub', [c.kind ? KIND_LABELS[c.kind] : '', c.lockedUntil ? lockText(c) : ''].filter(Boolean).join(' · ')));
        }
        li.appendChild(el('div', 'bal num' + (p.estimated ? ' est' : ''), F.cents(p.value)));
        li.appendChild(el('div', 'gain num ' + cls(p.gain), signed(p.gain) + (p.gainPct === null ? '' : ' (' + pct(p.gainPct) + ')')));
        li.appendChild(el('div', 'sub num', (real ? 'Coût réel : ' : 'Versé net : ') + F.cents(p.netInvested)));
        if (p.fees) li.appendChild(el('div', 'sub num', 'Frais payés : ' + F.cents(p.fees)));
        li.appendChild(el('div', 'sub num', 'Rendement annualisé : ' + annualText(c.annual, p.hasValue)));
        if (p.shares !== null) {
          li.appendChild(el('div', 'sub num', 'Parts détenues : ' + F.shares(p.shares) +
            (p.lastPrice !== null ? ' · ' + F.cents(Math.round(p.lastPrice)) + ' la part (' + F.date(p.lastPriceDate) + ')' : '')));
        } else if (c.usesShares && p.missingShares) {
          li.appendChild(el('div', 'warn', p.missingShares + ' versement(s) ou retrait(s) sans nombre de parts : complétez-les dans l\'historique (bouton « Parts ») pour calculer la valeur automatiquement.'));
        }
        li.appendChild(el('div', 'sub', !p.lastValueDate ? 'Pas encore de valeur connue'
          : 'Dernière valeur connue : ' + F.date(p.lastValueDate) + (p.lastValueSource === 'shares' ? ' (calculée avec les parts)' : ' (relevé)')));

        if (c.confirm) {
          li.appendChild(el('p', 'confirm', 'Supprimer ce placement et ses ' + c.count + ' opération(s) ?' +
            (c.linked ? ' Les ' + c.linked + ' mouvement(s) enregistré(s) dans vos comptes seront aussi retirés.' : '')));
          var box = el('div', 'actions');
          var yes = el('button', 'btn danger solid small', 'Supprimer'); yes.type = 'button';
          var no = el('button', 'btn ghost small', 'Annuler'); no.type = 'button';
          yes.addEventListener('click', function () { h.onRemoveHoldingConfirm(c.id); });
          no.addEventListener('click', function () { h.onRemoveHoldingCancel(); });
          box.appendChild(yes); box.appendChild(no);
          li.appendChild(box);
        } else {
          var acts = el('div', 'actions');
          var edit = el('button', 'btn ghost small', 'Modifier'); edit.type = 'button';
          edit.setAttribute('aria-label', 'Modifier le type et le blocage de ' + c.name);
          edit.addEventListener('click', function () { h.onHoldingEdit(c.id); });
          var add = el('button', 'btn ghost small', 'Nouvelle opération'); add.type = 'button';
          add.setAttribute('aria-label', 'Nouvelle opération sur ' + c.name);
          add.addEventListener('click', function () { h.onPickHolding(c.id); $('t-amount').focus(); });
          var del = el('button', 'btn danger small', 'Supprimer'); del.type = 'button';
          del.setAttribute('aria-label', 'Supprimer le placement ' + c.name);
          del.addEventListener('click', function () { h.onRemoveHolding(c.id); });
          acts.appendChild(add); acts.appendChild(edit); acts.appendChild(del);
          li.appendChild(acts);
          if (c.edit) li.appendChild(holdingForm(c, kinds));
        }
        ul.appendChild(li);
      });
    }

    function renderHiddenNote(hidden, shown) {
      var n = $('t-hidden-note');
      n.hidden = !hidden;
      n.textContent = hidden ? (hidden === 1 ? '1 placement est masqué' : hidden + ' placements sont masqués') +
        (shown ? '' : ' (aucun n\'est affiché)') + ' (total, évolution, répartition, historique). Changez le choix avec « Placements affichés » en haut.' : '';
    }

    function renderBars(cards) {
      var ul = $('t-bars');
      ul.textContent = '';
      var shown = cards.filter(function (c) { return c.share > 0; }).sort(function (a, b) { return b.share - a.share; });
      if (!shown.length) ul.appendChild(el('li', 'empty', 'Rien à répartir à cette date.'));
      shown.forEach(function (c) {
        var li = el('li');
        var val = el('span', 'num', F.cents(c.position.value));
        val.appendChild(el('span', 'pct', F.percent(c.share * 100) + ' %'));
        var track = el('div', 'track');
        var fill = el('span'); fill.style.width = Math.max(2, Math.round(c.share * 100)) + '%';
        track.appendChild(fill);
        li.appendChild(el('span', '', c.name)); li.appendChild(val); li.appendChild(track);
        ul.appendChild(li);
      });
    }

    function renderFilter(f) {
      D.setOptions($('t-filter'),
        [{ value: '', label: 'Tous les placements' }].concat(f.holdings.map(function (x) { return { value: x.id, label: x.name }; })),
        f.selected);
    }

    /* Compteur dans le titre de l'historique (replié, on voit quand même qu'il y a des lignes à vérifier). */
    function renderCheckSum(n) { $('t-check-sum').textContent = n ? '⚑ ' + n + ' à vérifier' : ''; }

    function renderRows(rows, emptyReason) {
      var list = $('t-list');
      list.textContent = '';
      if (!rows.length) {
        list.appendChild(el('li', 'empty', emptyReason === 'filter' ? 'Aucune opération pour ce placement.' : 'Aucune opération enregistrée.'));
      }
      rows.forEach(function (x) {
        var li = el('li', 'row' + (x.check ? ' flagged' : ''));
        var what = el('div', 'what');
        var head = el('span', '', TYPE_TEXT[x.type].row + ' · ' + x.holdingName);
        if (x.check) head.appendChild(el('span', 'tag verify', 'à vérifier'));
        what.appendChild(head);
        var where = F.date(x.date);
        if (x.type !== 'value') {
          where += x.accountName ? ' · ' + (x.type === 'deposit' ? 'débité de ' : 'crédité sur ') + x.accountName
            : x.linkLost ? ' · mouvement retiré de vos comptes' : ' · sans compte';
        }
        if (x.shares) where += ' · ' + F.shares(x.shares) + ' part(s) à ' + F.cents(Math.round(x.price));
        if (x.accountAmount) {
          where += ' · ' + (x.type === 'deposit' ? 'prélevé ' : 'crédité ') + F.cents(x.accountAmount) +
            (x.fees > 0 ? ' (frais ' + F.cents(x.fees) + ')' : x.fees < 0 ? ' (écart ' + F.cents(-x.fees) + ')' : '');
        }
        what.appendChild(el('span', 'cat', where));
        /* Signe vu du placement : un versement l'augmente (+), un retrait le diminue (−), un relevé fixe sa valeur (=). */
        var amt = el('span', 'amt num' + (x.type === 'value' ? ' val' : ''),
          x.type === 'value' ? '= ' + F.cents(x.amount) : x.type === 'deposit' ? '+ ' + F.cents(x.amount) : '− ' + F.cents(x.amount));
        var del = el('button', 'del', '×'); del.type = 'button';
        del.setAttribute('aria-label', 'Supprimer ' + TYPE_TEXT[x.type].row.toLowerCase() + ' du ' + F.date(x.date));
        del.addEventListener('click', function () { h.onDeleteEntry(x.id); });
        var tools = el('span', 'tools');
        var fl = el('button', 'del flag' + (x.check ? ' on' : ''), '⚑'); fl.type = 'button';
        fl.setAttribute('aria-pressed', x.check ? 'true' : 'false');
        fl.setAttribute('aria-label', (x.check ? 'Ne plus marquer « à vérifier » : ' : 'Marquer « à vérifier » : ') + TYPE_TEXT[x.type].row.toLowerCase() + ' du ' + F.date(x.date));
        fl.setAttribute('title', x.check ? 'Retirer « à vérifier »' : 'Marquer « à vérifier »');
        fl.addEventListener('click', function () { h.onToggleCheck(x.id, !x.check); });
        tools.appendChild(fl);
        if (x.type !== 'value') {
          var ed = el('button', 'btn ghost small', 'Parts'); ed.type = 'button';
          ed.setAttribute('aria-label', (x.shares ? 'Modifier' : 'Ajouter') + ' le nombre de parts du ' + TYPE_TEXT[x.type].row.toLowerCase() + ' du ' + F.date(x.date));
          ed.addEventListener('click', function () { h.onSharesEdit(x.id); });
          tools.appendChild(ed);
        }
        if (x.canEditAccount) {
          var ea = el('button', 'btn ghost small', 'Compte'); ea.type = 'button';
          ea.setAttribute('aria-label', 'Modifier le montant ' + (x.type === 'deposit' ? 'prélevé' : 'crédité') + ' pour le ' + TYPE_TEXT[x.type].row.toLowerCase() + ' du ' + F.date(x.date));
          ea.addEventListener('click', function () { h.onAccountAmountEdit(x.id); });
          tools.appendChild(ea);
        }
        tools.appendChild(del);
        li.appendChild(what); li.appendChild(amt); li.appendChild(tools);
        if (x.sharesEdit) li.appendChild(sharesForm(x));
        if (x.amountEdit) li.appendChild(accountAmountForm(x));
        list.appendChild(li);
      });
    }

    /* Petit formulaire sous une ligne : montant réellement prélevé du compte / crédité (vide = même montant que le placement). */
    function accountAmountForm(x) {
      var f = el('form', 'shares-edit'); f.noValidate = true;
      var inp = el('input', 'num'); inp.type = 'text'; inp.inputMode = 'decimal'; inp.value = x.amountEdit.raw; inp.placeholder = 'vide = ' + F.cents(x.amount);
      inp.setAttribute('aria-label', 'Montant du compte');
      var ok = el('button', 'btn small', 'Enregistrer'); ok.type = 'submit';
      var no = el('button', 'btn ghost small', 'Annuler'); no.type = 'button';
      var err = el('p', 'err', x.amountEdit.error); err.setAttribute('role', 'alert');
      f.appendChild(el('span', 'note', (x.type === 'deposit' ? 'Prélevé du compte' : 'Crédité sur le compte') + ' (€) :'));
      f.appendChild(inp); f.appendChild(ok); f.appendChild(no); f.appendChild(err);
      f.addEventListener('submit', function (ev) { ev.preventDefault(); h.onAccountAmountSave(x.id, inp.value); });
      no.addEventListener('click', function () { h.onAccountAmountCancel(); });
      if (x.amountEdit.focus) setTimeout(function () { inp.focus(); inp.select(); }, 0);
      return f;
    }

    /* Petit formulaire sous une ligne de l'historique : nombre de parts (vide = aucune). */
    function sharesForm(x) {
      var f = el('form', 'shares-edit'); f.noValidate = true;
      var inp = el('input', 'num'); inp.type = 'text'; inp.inputMode = 'decimal'; inp.value = x.sharesEdit.raw; inp.placeholder = 'ex. 4,25';
      inp.setAttribute('aria-label', 'Nombre de parts');
      var ok = el('button', 'btn small', 'Enregistrer'); ok.type = 'submit';
      var no = el('button', 'btn ghost small', 'Annuler'); no.type = 'button';
      var err = el('p', 'err', x.sharesEdit.error); err.setAttribute('role', 'alert');
      f.appendChild(el('span', 'note', 'Parts ' + (x.type === 'deposit' ? 'achetées' : 'vendues') + ' :'));
      f.appendChild(inp); f.appendChild(ok); f.appendChild(no); f.appendChild(err);
      f.addEventListener('submit', function (ev) { ev.preventDefault(); h.onSharesSave(x.id, inp.value); });
      no.addEventListener('click', function () { h.onSharesCancel(); });
      if (x.sharesEdit.focus) setTimeout(function () { inp.focus(); inp.select(); }, 0);
      return f;
    }

    /* ---------------- Bandeau « Annuler » ---------------- */
    function showToast(text) {
      $('t-toast-text').textContent = text;
      $('t-toast').hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(hideToast, 6000);
    }
    function hideToast() { $('t-toast').hidden = true; }

    return {
      bind: bind, render: render, renderForm: renderForm, readEntryForm: readEntryForm,
      setEntryError: setEntryError, afterEntryAdded: afterEntryAdded,
      setHoldingError: setHoldingError, afterHoldingAdded: afterHoldingAdded, setDates: setDates,
      showToast: showToast, hideToast: hideToast
    };
  }

  C.TrackingView = TrackingView;
})(typeof window !== 'undefined' ? window : globalThis);
