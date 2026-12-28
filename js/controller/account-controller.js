/*
 * CONTRÔLEUR · account-controller.js  (récapitulatif d'un compte : lien entre le carnet, le calcul et la vue)
 *
 * Il retient seulement ce qui est affiché (quel compte, quelle période, quelles options) : rien n'est enregistré.
 * Il se remet à jour dès que les opérations changent, et se ferme si le compte est supprimé.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;

  function AccountController(reports, ledger, view) {
    var t = reports.today();
    var ui = {
      id: null, kind: 'month', month: t.slice(0, 7), year: +t.slice(0, 4),
      from: t.slice(0, 7) + '-01', to: t, mode: 'total', transfers: true, cats: []
    };

    function period() {
      if (ui.kind === 'year') return { from: ui.year + '-01-01', to: ui.year + '-12-31' };
      if (ui.kind === 'range') return { from: ui.from || t, to: ui.to || t };
      var last = new Date(+ui.month.slice(0, 4), +ui.month.slice(5, 7), 0).getDate();
      return { from: ui.month + '-01', to: ui.month + '-' + U.pad(last) };
    }

    function viewModel() {
      var a = ledger.account(ui.id);
      if (!a) return null;
      var p = period();
      var years = {}; years[t.slice(0, 4)] = true; years[ui.year] = true;
      ledger.items().forEach(function (x) { if (x.accountId === ui.id || x.toAccountId === ui.id) years[x.date.slice(0, 4)] = true; });
      var all = reports.categories(ui.id);
      ui.cats = ui.cats.filter(function (c) { return all.indexOf(c) >= 0; });
      var rep = reports.report(ui.id, { from: p.from, to: p.to, transfers: ui.transfers, categories: ui.cats });
      return {
        name: a.name, kind: ui.kind, month: ui.month, year: ui.year,
        years: Object.keys(years).map(Number).sort().reverse(),
        from: ui.from, to: ui.to, mode: ui.mode, transfers: ui.transfers,
        cats: { all: all, selected: ui.cats },
        requestedTo: p.to, report: rep
      };
    }

    function render() {
      var vm = ui.id ? viewModel() : null;
      if (ui.id && !vm) ui.id = null;
      view.render(vm);
    }

    function start() {
      view.bind({
        onOpen: function (id) {
          if (ui.id !== id) { ui.cats = []; }
          ui.id = id; render();
        },
        onClose: function () { ui.id = null; render(); },
        onKind: function (k) {
          ui.kind = k;
          if (k === 'range') {   // la période libre part de la période affichée
            var p = period(); ui.from = ui.from || p.from; ui.to = ui.to || p.to;
          }
          render();
        },
        onMonth: function (m) { if (/^\d{4}-\d{2}$/.test(m)) { ui.month = m; render(); } },
        onYear: function (y) { ui.year = y; render(); },
        onRange: function (from, to) { if (from) ui.from = from; if (to) ui.to = to; render(); },
        onMode: function (m) { ui.mode = m === 'gains' ? 'gains' : 'total'; render(); },
        onTransfers: function (on) { ui.transfers = !!on; render(); },
        onCats: function (list) { ui.cats = list; render(); }
      });
      ledger.onChange(render);
      render();
    }

    return { start: start };
  }

  C.AccountController = AccountController;
})(typeof window !== 'undefined' ? window : globalThis);
