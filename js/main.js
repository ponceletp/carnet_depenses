/*
 * main.js : le point de départ. Il assemble les trois couches, sans rien décider lui-même.
 *
 *   MODÈLE       (js/model/*)       les données et les règles
 *   VUE          (js/view/*)        ce qui s'affiche
 *   CONTRÔLEUR   (js/controller/*)  le lien entre les deux
 *
 * Chaque partie a son trio : Ledger + BudgetView + BudgetController, Simulation + SimulationView + SimulationController,
 * Portfolio + InvestView + InvestController (simulation de placements), Holdings + TrackingView + TrackingController
 * (placements réels ; ce contrôleur utilise aussi le Ledger pour débiter ou créditer les comptes).
 */
(function () {
  var C = window.Carnet;

  /* 1. Modèles : chacun reçoit l'endroit où conserver ses données. */
  var stores = {
    ledger: C.Storage.local('carnet-depenses-v1'),
    simulation: C.Storage.local('carnet-simulation-v1'),
    portfolio: C.Storage.local('carnet-placements-v1'),
    holdings: C.Storage.local('carnet-suivi-placements-v1'),
    shared: C.Storage.local('carnet-entre-nous-v1'),   // ancien onglet « Entre nous » (retiré) : ses données sont seulement conservées telles quelles dans la sauvegarde et la synchronisation
    recurring: C.Storage.local('carnet-recurrentes-v1'),
    budgets: C.Storage.local('carnet-budgets-categories-v1'),
    goals: C.Storage.local('carnet-projets-epargne-v1')
  };
  var ledger = new C.Ledger(stores.ledger);
  var simulation = new C.Simulation(stores.simulation);
  var portfolio = new C.Portfolio(stores.portfolio);
  var holdings = new C.Holdings(stores.holdings);
  var recurring = new C.Recurring(stores.recurring);
  var budgets = new C.Budgets(stores.budgets);
  var goals = new C.Goals(stores.goals);
  var syncState = C.Storage.local('carnet-synchro-v1');      // réglages de synchronisation : SUR CET APPAREIL seulement, jamais dans la sauvegarde
  var appearance = new C.Appearance(C.Storage.local('carnet-apparence-v1'));   // look choisi : SUR CET APPAREIL seulement, jamais dans la sauvegarde
  var receipts = new C.Receipts(C.Storage.blobs('carnet-tickets'));   // photos de tickets : SUR CET APPAREIL seulement (ni sauvegarde ni synchro)
  var reminder = new C.Reminder(C.Storage.local('carnet-rappel-sauvegarde-v1'));   // rappel de sauvegarde : SUR CET APPAREIL seulement
  var backup = new C.Backup(stores);          // sauvegarde complète : lit et remet en place tous les stockages

  /* 2. Vues. */
  var budgetView = new C.BudgetView();
  var recurringView = new C.RecurringView();
  var dashboardView = new C.DashboardView();
  var accountView = new C.AccountView();
  var accountReport = new C.AccountReport(ledger);
  var importView = new C.ImportView();
  var simulationView = new C.SimulationView();
  var investView = new C.InvestView();
  var trackingView = new C.TrackingView();
  var syncView = new C.SyncView();
  var appearanceView = new C.AppearanceView();
  var tabs = new C.TabsView();

  /* 3. Contrôleurs : ils relient chaque vue à son modèle, puis démarrent. */
  var budgetController = new C.BudgetController(ledger, budgetView, backup, function (id) { return holdings.usesLedgerItem(id); }, function (from, to) { budgets.rename(from, to); }, receipts, reminder, function () { return sync.ready(); });
  var simulationController = new C.SimulationController(simulation, simulationView, ledger, budgetController.currentMonth);

  var investController = new C.InvestController(portfolio, investView, holdings);
  var trackingController = new C.TrackingController(holdings, ledger, trackingView);   // relie placements réels ET comptes
  var sync = new C.Sync(syncState, backup, C.Vault, undefined, undefined, C.Storage.session('carnet-synchro-phrase'));
  var syncController = new C.SyncController(sync, syncView, [ledger, simulation, portfolio, holdings, recurring, budgets, goals]);   // envoie tout changement

  var gateView = new C.GateView();
  var gateController = new C.GateController(sync, gateView, function () { syncController.syncNow(); });   // écran de connexion au démarrage
  var recurringController = new C.RecurringController(recurring, ledger, holdings, recurringView, function () { return sync.ready(); });   // ajoute à leur date les opérations récurrentes

  var dashboard = new C.Dashboard(ledger, holdings, budgets);
  var dashboardController = new C.DashboardController(dashboard, budgets, ledger, holdings, dashboardView, function () { tabs.show('dash'); });   // chiffres et budgets par catégorie

  var goalsView = new C.GoalsView();
  var goalsController = new C.GoalsController(goals, ledger, goalsView);   // projets d'épargne (argent des comptes réservé)

  var accountController = new C.AccountController(accountReport, ledger, accountView);   // récapitulatif d'un compte (clic sur son nom)
  var importController = new C.ImportController(ledger, importView);   // relevés de banque (CSV) → opérations

  var appearanceController = new C.AppearanceController(appearance, appearanceView);   // look et mode clair / sombre

  appearanceController.start();
  budgetController.start();
  simulationController.start();
  investController.start();
  trackingController.start();
  syncController.start();
  gateController.start();
  dashboardController.start();
  goalsController.start();
  accountController.start();
  importController.start();
  recurringController.start();      // en dernier : tout est prêt, et la synchronisation voit les opérations ajoutées
})();
