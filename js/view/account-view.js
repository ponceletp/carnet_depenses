/*
 * VUE · account-view.js  (le récapitulatif d'un compte, ouvert en cliquant sur son nom dans « Mes comptes »)
 *
 * Elle dessine ce qu'on lui donne (render) et signale les choix au contrôleur (onXxx). Elle ne connaît pas le modèle.
 * Le nom du compte est dessiné par budget-view.js sous forme de bouton portant data-open-account ; on l'écoute ici.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, F = C.Format;
  var $ = D.$, el = D.el;

  function signed(c) { return F.signedCents(c); }
  function cls(v) { return v > 0 ? 'pos' : v < 0 ? 'neg' : ''; }

  function AccountView() {
    var h = {};

    function bind(handlers) {
      h = handlers;
      $('accounts').addEventListener('click', function (ev) {
        var b = ev.target.closest ? ev.target.closest('[data-open-account]') : null;
        if (b) h.onOpen(b.getAttribute('data-open-account'));
      });
      $('ad-close').addEventListener('click', function () { h.onClose(); });
      $('ad-kind').addEventListener('change', function () { h.onKind(this.value); });
      $('ad-month').addEventListener('change', function () { if (this.value) h.onMonth(this.value); });
      $('ad-year').addEventListener('change', function () { h.onYear(+this.value); });
      $('ad-from').addEventListener('change', function () { h.onRange($('ad-from').value, $('ad-to').value); });
      $('ad-to').addEventListener('change', function () { h.onRange($('ad-from').value, $('ad-to').value); });
      $('ad-mode').addEventListener('change', function () { h.onMode(this.value); });
      $('ad-transfers').addEventListener('change', function () { h.onTransfers(this.checked); });
      document.addEventListener('click', function (ev) { var d = $('ad-cats'); if (d.open && ev.composedPath().indexOf(d) < 0) d.open = false; });
      document.addEventListener('keydown', function (ev) { var d = $('ad-cats'); if (ev.key === 'Escape' && d.open) { d.open = false; $('ad-cats-sum').focus(); } });
    }

    function kv(dl, label, value, extra) {
      var d = el('div'); d.appendChild(el('dt', '', label));
      d.appendChild(el('dd', 'num ' + (extra || ''), value)); dl.appendChild(d);
    }

    function renderCats(c) {
      var menu = $('ad-cats-menu'); menu.textContent = '';
      var n = c.selected.length;
      $('ad-cats-sum').textContent = n ? 'Catégories (' + n + '/' + c.all.length + ')' : 'Catégories (toutes)';
      function collect() {
        return Array.prototype.filter.call(menu.querySelectorAll('input[type=checkbox]'), function (i) { return i.checked; })
          .map(function (i) { return i.getAttribute('data-cat'); });
      }
      c.all.forEach(function (name) {
        var lab = el('label'); var cb = el('input'); cb.type = 'checkbox';
        cb.checked = c.selected.indexOf(name) >= 0; cb.setAttribute('data-cat', name);
        cb.addEventListener('change', function () { h.onCats(collect()); });
        lab.appendChild(cb); lab.appendChild(el('span', '', name)); menu.appendChild(lab);
      });
      var quick = el('div', 'quick');
      var none = el('button', 'btn ghost small', 'Toutes les catégories'); none.type = 'button';
      none.addEventListener('click', function () { h.onCats([]); });
      quick.appendChild(none); menu.appendChild(quick);
    }

    /* vm : null (rien d'ouvert) ou { name, kind, month, year, years, from, to, mode, transfers, cats: { all, selected }, report } */
    function render(vm) {
      var box = $('acc-detail');
      var wasHidden = box.hidden;
      box.hidden = !vm;
      if (!vm) return;
      var r = vm.report;
      $('ad-title').textContent = 'Récapitulatif : ' + vm.name;
      $('ad-kind').value = vm.kind;
      $('ad-month-f').hidden = vm.kind !== 'month';
      $('ad-year-f').hidden = vm.kind !== 'year';
      $('ad-range-f').hidden = vm.kind !== 'range';
      $('ad-month').value = vm.month;
      D.setOptions($('ad-year'), vm.years.map(function (y) { return { value: String(y), label: String(y) }; }), String(vm.year));
      $('ad-from').value = vm.from; $('ad-to').value = vm.to;
      $('ad-mode').value = vm.mode;
      $('ad-transfers').checked = vm.transfers;
      renderCats(vm.cats);

      var dl = $('ad-kv'); dl.textContent = '';
      kv(dl, 'Solde avant le ' + F.date(r.from), F.cents(r.opening));
      kv(dl, 'Revenus', F.cents(r.income), r.income ? 'pos' : '');
      kv(dl, 'Dépenses', F.cents(r.expense));
      if (vm.transfers) kv(dl, 'Transferts et placements', signed(r.other), cls(r.other));
      kv(dl, 'Variation', signed(r.net), cls(r.net));
      kv(dl, 'Solde au ' + F.date(r.to), F.cents(r.closing));

      var pts = r.points;
      var labels = pts.map(function (p) { return r.byDay ? F.date(p.date).replace(/ \d{4}$/, '') : F.shortMonth(p.date); });
      var total = vm.mode === 'total';
      var empty = !r.count && !(total && !r.filtered);
      C.Charts.lines($('ad-chart'), {
        zoom: total,
        labels: labels,
        series: total
          ? [{ values: pts.map(function (p) { return p.cumul / 100; }), color: 'var(--accent)' }]
          : [{ values: pts.map(function (p) { return p.expense / 100; }), color: 'var(--s2)' },
             { values: pts.map(function (p) { return p.income / 100; }), color: 'var(--accent)' }],
        tips: pts.map(function (p) {
          var when = r.byDay ? F.date(p.date) : F.month(p.key);
          return total ? when + ' : ' + F.cents(p.cumul) + ' (variation ' + signed(p.net) + ')'
            : when + ' : revenus ' + F.cents(p.income) + ', dépenses ' + F.cents(p.expense) + (vm.transfers ? ', autres ' + signed(p.other) : '') + ', variation ' + signed(p.net);
        }),
        ariaLabel: total ? 'Évolution du solde de ' + vm.name : 'Revenus et dépenses de ' + vm.name,
        emptyText: 'Aucune opération sur cette période.'
      });
      var lg = $('ad-legend'); lg.textContent = '';
      function sw(color, text) { var s = el('span'); var i = el('i', 'sw'); i.style.background = color; s.appendChild(i); s.appendChild(document.createTextNode(text)); lg.appendChild(s); }
      if (total) sw('var(--accent)', r.filtered ? 'Cumul des opérations choisies' : 'Solde du compte');
      else { sw('var(--accent)', 'Revenus'); sw('var(--s2)', 'Dépenses'); }
      lg.hidden = empty;
      $('ad-chart').hidden = false;

      var notes = [];
      if (r.filtered && total) notes.push('Avec un filtre (catégories choisies ou transferts exclus), la courbe part de 0 et ne montre que le cumul des opérations gardées ; le solde de départ et d\'arrivée ci-dessus restent ceux du compte.');
      if (r.to < vm.requestedTo) notes.push('Les opérations à venir ne sont pas comptées : la période s\'arrête à aujourd\'hui.');
      $('ad-note').textContent = notes.join(' ');
      $('ad-note').hidden = !notes.length;

      var ul = $('ad-bycat'); ul.textContent = '';
      var max = r.byCategory.reduce(function (a, x) { return Math.max(a, Math.abs(x.amount)); }, 1);
      r.byCategory.forEach(function (c) {
        var li = el('li');
        li.appendChild(el('span', '', c.category));
        li.appendChild(el('span', 'num ' + cls(c.amount), signed(c.amount)));
        var track = el('div', 'track'); var bar = el('span');
        bar.style.width = Math.max(2, Math.round(Math.abs(c.amount) / max * 100)) + '%';
        if (c.amount < 0) bar.style.background = 'var(--s2)';
        track.appendChild(bar); li.appendChild(track); ul.appendChild(li);
      });
      if (wasHidden) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    return { bind: bind, render: render };
  }

  C.AccountView = AccountView;
})(typeof window !== 'undefined' ? window : globalThis);
