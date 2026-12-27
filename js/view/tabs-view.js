/*
 * VUE · tabs-view.js  (les onglets de la page)
 *
 * Choisir l'onglet affiché est un simple fait de présentation : cela ne change aucune donnée.
 * Cette vue le gère donc seule, sans passer par le contrôleur.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var $ = C.Dom.$;

  /* Pour ajouter un onglet : une ligne ici, et le bouton + le panneau correspondants dans index.html. */
  var TABS = [
    { key: 'budget', tab: 'tab-budget', panel: 'view-budget' },
    { key: 'dash',   tab: 'tab-dash',   panel: 'view-dash' },
    { key: 'sim',    tab: 'tab-sim',    panel: 'view-sim' },
    { key: 'invest', tab: 'tab-invest', panel: 'view-invest' },
    { key: 'shared', tab: 'tab-shared', panel: 'view-shared' },
    { key: 'sync',   tab: 'tab-sync',   panel: 'view-sync' }
  ];

  function TabsView() {
    function show(key, focus) {
      TABS.forEach(function (t) {
        var on = t.key === key;
        $(t.panel).hidden = !on;
        $(t.tab).setAttribute('aria-selected', on ? 'true' : 'false');
        $(t.tab).tabIndex = on ? 0 : -1;
        if (on && focus) $(t.tab).focus();
      });
      document.body.dataset.tab = key;             // le CSS s'en sert (bouton « + » seulement dans « Mes comptes »)
      $('monthnav').hidden = key !== 'budget';     // le choix du mois ne sert que pour « Mes comptes »
    }

    TABS.forEach(function (t, i) {
      $(t.tab).addEventListener('click', function () { show(t.key); });
      $(t.tab).addEventListener('keydown', function (ev) {
        var to = null;
        if (ev.key === 'ArrowRight') to = TABS[(i + 1) % TABS.length];
        else if (ev.key === 'ArrowLeft') to = TABS[(i - 1 + TABS.length) % TABS.length];
        else if (ev.key === 'Home') to = TABS[0];
        else if (ev.key === 'End') to = TABS[TABS.length - 1];
        if (to) { ev.preventDefault(); show(to.key, true); }
      });
    });

    return { show: show };
  }

  C.TabsView = TabsView;
})(typeof window !== 'undefined' ? window : globalThis);
