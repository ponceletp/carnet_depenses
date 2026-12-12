/*
 * main.js : le point de départ. Il assemble les trois couches, sans rien décider lui-même.
 *
 *   MODÈLE       (js/model/*)       les données et les règles
 *   VUE          (js/view/*)        ce qui s'affiche
 *   CONTRÔLEUR   (js/controller/*)  le lien entre les deux
 *
 * Chaque partie a son trio : Ledger + BudgetView + BudgetController, Simulation + SimulationView + SimulationController,
 * Portfolio + InvestView + InvestController (simulation de placements), Holdings + TrackingView + TrackingController
 * (placements réels ; ce contrôleur utilise aussi le Ledger pour débiter ou créditer les comptes), Shared + SharedView +
 * SharedController (« Entre nous » : régler ses comptes avec une personne ; utilise aussi le Ledger).
 */
(function () {
  var C = window.Carnet;

  /* 1. Modèles : chacun reçoit l'endroit où conserver ses données. */
  var ledger = new C.Ledger(C.Storage.local('carnet-depenses-v1'));
  var simulation = new C.Simulation(C.Storage.local('carnet-simulation-v1'));
  var portfolio = new C.Portfolio(C.Storage.local('carnet-placements-v1'));
  var holdings = new C.Holdings(C.Storage.local('carnet-suivi-placements-v1'));
  var shared = new C.Shared(C.Storage.local('carnet-entre-nous-v1'));

  /* 2. Vues. */
  var budgetView = new C.BudgetView();
  var simulationView = new C.SimulationView();
  var investView = new C.InvestView();
  var trackingView = new C.TrackingView();
  var sharedView = new C.SharedView();
  new C.TabsView();

  /* 3. Contrôleurs : ils relient chaque vue à son modèle, puis démarrent. */
  var budgetController = new C.BudgetController(ledger, budgetView);
  var simulationController = new C.SimulationController(simulation, simulationView, ledger, budgetController.currentMonth);

  var investController = new C.InvestController(portfolio, investView);
  var trackingController = new C.TrackingController(holdings, ledger, trackingView);   // relie placements réels ET comptes
  var sharedController = new C.SharedController(shared, ledger, sharedView);   // relie « Entre nous » ET comptes

  budgetController.start();
  simulationController.start();
  investController.start();
  trackingController.start();
  sharedController.start();
})();
