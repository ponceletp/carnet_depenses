/*
 * main.js : le point de départ. Il assemble les trois couches, sans rien décider lui-même.
 *
 *   MODÈLE       (js/model/*)       les données et les règles
 *   VUE          (js/view/*)        ce qui s'affiche
 *   CONTRÔLEUR   (js/controller/*)  le lien entre les deux
 *
 * Chaque onglet a son trio : Ledger + BudgetView + BudgetController, et Simulation + SimulationView + SimulationController.
 */
(function () {
  var C = window.Carnet;

  /* 1. Modèles : chacun reçoit l'endroit où conserver ses données. */
  var ledger = new C.Ledger(C.Storage.local('carnet-depenses-v1'));
  var simulation = new C.Simulation(C.Storage.local('carnet-simulation-v1'));
  var portfolio = new C.Portfolio(C.Storage.local('carnet-placements-v1'));

  /* 2. Vues. */
  var budgetView = new C.BudgetView();
  var simulationView = new C.SimulationView();
  var investView = new C.InvestView();
  new C.TabsView();

  /* 3. Contrôleurs : ils relient chaque vue à son modèle, puis démarrent. */
  var budgetController = new C.BudgetController(ledger, budgetView);
  var simulationController = new C.SimulationController(simulation, simulationView, ledger, budgetController.currentMonth);

  var investController = new C.InvestController(portfolio, investView);

  budgetController.start();
  simulationController.start();
  investController.start();
})();
