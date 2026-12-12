/* Teste le MODÈLE seul, sans navigateur : lancez  node tests/test-model.js  (Node.js requis). Les fichiers du modèle sont chargés dans un contexte vide, sans document ni page : si un test passe, c'est que le modèle ne dépend pas de l'affichage. */
var fs = require('fs'), vm = require('vm'), path = require('path');
var root = path.join(__dirname, '..', 'js') + path.sep;
var ctx = vm.createContext({ console: console, Intl: Intl, Date: Date, Math: Math, JSON: JSON, Object: Object, Array: Array, Number: Number, String: String, isFinite: isFinite, parseFloat: parseFloat, Error: Error });
ctx.globalThis = ctx;
['util.js', 'model/storage.js', 'model/ledger.js', 'model/loan.js', 'model/simulation.js', 'model/invest.js', 'model/portfolio.js', 'model/tracking.js', 'model/holdings.js', 'model/settlement.js', 'model/shared.js', 'model/backup.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(root + f, 'utf8'), ctx, { filename: f });
});
var C = ctx.Carnet;
console.log('couches chargées sans document ni window :', Object.keys(C).join(', '));

var fails = 0;
function ok(c, m) { if (!c) { fails++; console.log('ÉCHEC', m); } else console.log('ok  ', m); }
function near(a, b, t) { return Math.abs(a - b) <= (t || 1e-6); }

/* ---------- Ledger ---------- */
var NOW = new Date(2026, 10, 15);   // novembre 2026
var store = C.Storage.memory();
var L = new C.Ledger(store, NOW);
var changes = 0; L.onChange(function () { changes++; });

ok(L.accounts().length === 2 && L.items().length === 12 && L.hasExamples(), 'première visite : 2 comptes et 12 opérations d\'exemple');
var cc = L.accounts()[0], cash = L.accounts()[1];
/* Solde du compte courant : 1000 + salaire 2450 - loyer 780 - courses 86,45 - essence 52,30 - streaming 12,99 - transfert 100 */
ok(L.balance(cc.id) === 100000 + 245000 + 245000 - 78000 - 78000 - 8645 - 11250 - 5230 - 1299 - 10000, 'solde du compte courant = ' + L.balance(cc.id));
ok(L.balance(cash.id) === 20000 + 10000 - 4200 - 2290 - 6000, 'solde des espèces (le transfert entre) = ' + L.balance(cash.id));
var tot = L.balance(cc.id) + L.balance(cash.id);
var m = '2026-11';
var s = L.summary(m);
ok(s.expense === 78000 + 8645 + 5230 + 1299 + 4200 + 2290, 'dépenses de novembre (le transfert est exclu)');
ok(s.income === 245000 && s.net === s.income - s.expense, 'revenus et solde du mois');
ok(s.byCategory[0].category === 'Logement' && near(s.byCategory.reduce(function (a, b) { return a + b.share; }, 0), 1), 'répartition triée, parts = 100 %');
ok(s.budget.status === 'ok' && s.budget.amount === 200000, 'budget 2 000 € : ' + s.budget.status + ' (' + s.budget.percent + ' %)');
var st = L.accountStats(m);
ok(st.total === tot && st.list.length === 2, 'total des comptes = somme des soldes');

/* Transfert : le total des comptes ne change pas, les deux soldes bougent. */
var before = L.balance(cc.id), beforeCash = L.balance(cash.id), beforeTotal = tot;
var r = L.addItem({ type: 'transfer', date: '2026-11-14', amount: 5000, accountId: cc.id, toAccountId: cash.id, label: 'test' });
ok(r.ok && L.balance(cc.id) === before - 5000 && L.balance(cash.id) === beforeCash + 5000, 'transfert : -50 € / +50 €');
ok(L.balance(cc.id) + L.balance(cash.id) === beforeTotal, 'transfert : le total ne change pas');
ok(L.summary(m).expense === s.expense, 'transfert : pas compté comme dépense');
ok(changes > 0, 'le modèle prévient (onChange) à chaque modification : ' + changes);

/* Refus */
ok(L.addItem({ type: 'transfer', date: '2026-11-14', amount: 100, accountId: cc.id, toAccountId: cc.id }).error === 'same-account', 'refus : transfert vers soi-même');
ok(L.addItem({ type: 'expense', date: '2026-11-14', amount: 100, accountId: 'inconnu' }).error === 'no-account', 'refus : compte inconnu');
ok(L.addItem({ type: 'expense', date: '', amount: 100, accountId: cc.id }).error === 'invalid-date', 'refus : date vide');
ok(L.addItem({ type: 'expense', date: '2026-11-14', amount: null, accountId: cc.id }).error === 'invalid-amount', 'refus : montant invalide');
ok(L.addItem({ type: 'expense', date: '2026-11-14', amount: -5, accountId: cc.id }).error === 'invalid-amount', 'refus : montant négatif');
ok(L.addAccount('  ', 0).error === 'name-empty', 'refus : nom vide');
ok(L.addAccount('compte COURANT', 0).error === 'name-duplicate', 'refus : nom déjà pris (sans tenir compte des majuscules)');
ok(L.addAccount('Épargne', null).error === 'invalid-opening', 'refus : solde de départ invalide');

/* Revenu */
var balBefore = L.balance(cc.id);
L.addItem({ type: 'income', date: '2026-11-15', amount: 30000, accountId: cc.id, category: 'Remboursement', label: 'mutuelle' });
ok(L.balance(cc.id) === balBefore + 30000, 'revenu : le solde augmente');
ok(L.addItem({ type: 'expense', date: '2026-11-15', amount: 100, accountId: cc.id, category: 'Salaire' }).item.cat === 'Autre', 'catégorie inconnue pour une dépense : « Autre »');

/* Suppression + annulation */
var nOps = L.items().length;
var rec = L.removeItem(r.item.id);
ok(L.items().length === nOps - 1 && L.balance(cash.id) === beforeCash, 'suppression d\'un transfert : soldes rétablis');
L.undo(rec);
ok(L.items().length === nOps && L.balance(cash.id) === beforeCash + 5000, 'annulation : l\'opération revient, au même endroit');

/* Suppression d'un compte avec transferts, puis annulation */
var rc = L.relatedCount(cash.id);
ok(rc.operations === 5 && rc.transfers === 2, 'le compte Espèces touche ' + rc.operations + ' opérations dont ' + rc.transfers + ' transferts');
var balCC = L.balance(cc.id);
var rec2 = L.removeAccount(cash.id);
ok(L.accounts().length === 1 && L.items().every(function (x) { return x.accountId !== cash.id && x.toAccountId !== cash.id; }), 'compte supprimé avec toutes ses opérations');
ok(L.balance(cc.id) === balCC + 10000 + 5000, 'les transferts sortis du compte courant disparaissent : son solde remonte');
L.undo(rec2);
ok(L.accounts().length === 2 && L.balance(cc.id) === balCC && L.relatedCount(cash.id).operations === 5, 'annulation du compte : tout revient');

/* Solde de départ, budget */
L.setOpening(cc.id, 0); ok(L.balance(cc.id) === balCC - 100000, 'solde de départ modifié');
L.setBudget(0); ok(L.summary(m).budget.status === 'none', 'budget à 0 : pas de suivi');
L.setBudget(50000); ok(L.summary(m).budget.status === 'over' && L.summary(m).budget.overBy > 0, 'budget dépassé détecté');

/* Filtres de liste */
var all = L.itemsForMonth(m);
ok(all.every(function (x, i) { return i === 0 || all[i - 1].date >= x.date; }), 'opérations triées, la plus récente d\'abord');
ok(L.itemsForMonth(m, { accountId: cash.id }).every(function (x) { return x.accountId === cash.id || x.toAccountId === cash.id; }), 'filtre par compte (transferts compris)');
ok(L.itemsForMonth(m, { category: 'Courses' }).length === 1, 'filtre par catégorie');

/* Exemples */
var L2 = new C.Ledger(C.Storage.memory(), NOW);
L2.addItem({ type: 'expense', date: '2026-11-10', amount: 999, accountId: L2.accounts()[1].id, category: 'Autre', label: 'vrai' });
L2.clearExamples();
ok(L2.items().length === 1 && L2.accounts().length === 1 && !L2.accounts()[0].ex && !L2.hasExamples(), 'effacer les exemples : un compte d\'exemple contenant une vraie opération est gardé');

/* Sauvegarde / restauration */
var json = L.exportJSON();
var L3 = new C.Ledger(C.Storage.memory(), NOW);
var imp = L3.importJSON(json);
ok(imp.ok && imp.accounts === 2 && imp.operations === L.items().length, 'restauration d\'une sauvegarde : ' + imp.accounts + ' comptes, ' + imp.operations + ' opérations');
ok(L3.balance(L3.accounts()[0].id) === L.balance(L.accounts()[0].id), 'après restauration, les soldes sont identiques');
var snapshot = L3.exportJSON();
ok(L3.importJSON('pas du json').ok === false && L3.importJSON('{"items":[{"date":"x"}]}').ok === false && L3.exportJSON() === snapshot, 'sauvegarde invalide refusée, rien ne change');

/* Persistance : un nouveau modèle sur le même stockage retrouve les données */
var persisted = new C.Ledger(store, NOW);
ok(persisted.items().length === L.items().length && persisted.budget() === 50000, 'les données sont retrouvées après rechargement');

/* Migration d'une ancienne version : opérations sans comptes ni types */
var old = C.Storage.memory({ budget: 150000, items: [{ id: 'a', date: '2026-11-03', amount: 1234, cat: 'Courses', label: 'ancien' }] });
var L4 = new C.Ledger(old, NOW);
ok(L4.accounts().length === 1 && L4.items()[0].type === 'expense' && L4.items()[0].accountId === L4.accounts()[0].id, 'ancienne version : opération rattachée à un « Compte courant »');

/* ---------- Simulation (modèle) ---------- */
var Sim = C.Simulation;
var S = new Sim(C.Storage.memory());
var res = S.result();
ok(near(res.cost, 317000) && near(res.loan, 257000), 'simulation par défaut : coût 317 000 €, emprunt 257 000 €');
ok(S.schedule().length === 25 && near(S.schedule().reduce(function (a, r) { return a + r.capital; }, 0), 257000, 0.01), 'amortissement : 25 années, capital total = emprunt');
var sens = S.sensitivity();
ok(sens.rows.length === 3 && sens.rates.length === 5 && sens.rows[1].current && near(sens.rows[1].monthly[sens.currentRate], res.monthly, 1e-9), 'tableau de sensibilité : la case centrale = mensualité actuelle');
S.setInputs({ rate: 4.2 });
var r42 = S.result();
ok(r42.dtiStatus === 'over' && r42.extraDeposit > 0, 'taux 4,2 % : seuil dépassé, apport en plus ' + r42.extraDeposit + ' €');
var inp = S.inputs(); inp.deposit += r42.extraDeposit; S.setInputs(inp);
ok(S.result().dtiStatus !== 'over', 'avec cet apport, le seuil est respecté');
S.setInputs({ price: -5, rate: 999 });
ok(S.inputs().price === 300000 && S.inputs().rate === 4.2, 'valeurs hors bornes ignorées par le modèle');
S.saveScenario('A'); S.setInputs({ rate: 3 }); S.saveScenario('B'); S.saveScenario('a');
ok(S.scenarioList().length === 2 && S.scenarioList()[0].name === 'a', 'scénarios : un même nom (sans tenir compte des majuscules) remplace l\'ancien');
S.openScenario(0); ok(S.inputs().rate === 3, 'rouvrir un scénario recharge ses paramètres');
S.removeScenario(0); ok(S.scenarioList().length === 1, 'supprimer un scénario');
ok(Sim.presetFor(3) === '3' && Sim.presetFor(12.5) === '12.5' && Sim.presetFor(7) === 'custom', 'présélections des droits d\'enregistrement');

/* ---------- Placements (modèle) ---------- */
var I = C.Invest;
/* capitalisation, sans taxe : comparaison avec la formule fermée de la valeur future */
var capP = { mode: 'capitalisation', capital: 10000, monthly: 200, rate: 6, fees: 0, tax: 0, freq: 12 };
var mr = Math.pow(1.06, 1 / 12) - 1, n = 240;
var fv = 10000 * Math.pow(1 + mr, n) + 200 * (Math.pow(1 + mr, n) - 1) / mr;
var sc = I.simulate(capP, n);
ok(near(sc.summary.netValue, fv, 0.01) && near(sc.summary.invested, 10000 + 200 * n, 1e-9), 'capitalisation 20 ans : valeur = formule de la valeur future (' + Math.round(fv) + ' €)');
ok(near(I.simulate({ mode: 'capitalisation', capital: 1000, monthly: 0, rate: 6, fees: 0, tax: 0, freq: 12 }, 12).summary.netValue, 1060, 1e-6), 'capitalisation : 1 000 € à 6 % pendant 1 an = 1 060 €');
ok(near(I.simulate({ mode: 'capitalisation', capital: 1000, monthly: 0, rate: 6, fees: 1, tax: 0, freq: 12 }, 12).summary.netValue, 1050, 1e-6), 'les frais sont retirés du rendement (6 % - 1 % = 5 %)');
ok(near(I.simulate({ mode: 'capitalisation', capital: 1000, monthly: 0, rate: 6, fees: 0, tax: 30, freq: 12 }, 12).summary.netValue, 1000 + 60 * 0.7, 1e-6), 'capitalisation : taxe de 30 % sur le gain (42 € net)');
ok(I.simulate({ mode: 'capitalisation', capital: 1000, monthly: 0, rate: 0, fees: 2, tax: 30, freq: 12 }, 12).summary.netValue < 1000, 'frais > rendement : la valeur baisse, sans remboursement de taxe');
/* dividendes */
var d = I.simulate({ mode: 'dividendes', capital: 12000, monthly: 0, rate: 5, fees: 0, tax: 0, freq: 12 }, 12);
ok(near(d.summary.incomeNet, 600, 1e-9) && near(d.summary.netValue, 12600, 1e-9) && near(d.summary.capitalEnd, 12000, 1e-9), 'dividendes : 12 000 € à 5 % = 600 € sur un an, capital inchangé');
var dq = I.simulate({ mode: 'dividendes', capital: 12000, monthly: 0, rate: 5, fees: 0, tax: 30, freq: 3 }, 12);
ok(near(dq.summary.incomeNet, 420, 1e-9) && near(dq.summary.taxPaid, 180, 1e-9), 'dividendes trimestriels, taxe 30 % : 420 € nets');
var dp = I.simulate({ mode: 'dividendes', capital: 12000, monthly: 0, rate: 5, fees: 0, tax: 0, freq: 12 }, 6);
ok(near(dp.summary.incomeNet, 0) && near(dp.summary.accruedUnpaid, 300, 1e-9), 'dividende annuel pas encore versé après 6 mois : 300 € courus, 0 € perçu');
var dm = I.simulate({ mode: 'dividendes', capital: 0, monthly: 100, rate: 12, fees: 0, tax: 0, freq: 1 }, 3);
ok(near(dm.summary.incomeNet, 0 + 1 + 2, 1e-9), 'versements en fin de mois : dividendes 0 € + 1 € + 2 €');
/* portefeuille */
var pf = I.portfolio([{ id: 'a', name: 'A', mode: 'capitalisation', capital: 1000, monthly: 0, rate: 6, fees: 0, tax: 0, freq: 12 }, { id: 'b', name: 'B', mode: 'dividendes', capital: 12000, monthly: 0, rate: 5, fees: 0, tax: 0, freq: 12 }], 12, 2);
ok(near(pf.totals.netValue, 1060 + 12600, 1e-6) && near(pf.totals.invested, 13000, 1e-9), 'portefeuille : totaux = somme des placements');
ok(near(pf.totals.realNetValue, (1060 + 12600) / 1.02, 1e-6), 'inflation 2 % : valeur en euros d\'aujourd\'hui');
ok(pf.periods.length === 12 && pf.periods[0].unit === 'mois', 'horizon ≤ 36 mois : un point par mois');
ok(I.portfolio(pf.items.map(function (i) { return i.placement; }), 240, 0).periods.length === 20, 'horizon 20 ans : un point par année');
/* Portfolio */
var PF = new C.Portfolio(C.Storage.memory());
ok(PF.placements().length === 2 && PF.horizon().unit === 'years' && PF.horizon().value === 20, 'placements d\'exemple au départ, 20 ans');
var added = PF.addPlacement(); ok(added.ok && PF.placements().length === 3, 'ajouter un placement');
for (var q = 0; q < 10; q++) PF.addPlacement();
ok(PF.placements().length === 8 && PF.addPlacement().error === 'max', 'maximum de 8 placements');
PF.updatePlacement(PF.placements()[0].id, { rate: 999 }); ok(PF.placements()[0].rate === 6, 'rendement hors bornes ignoré');
PF.setGlobal({ horizon: 60, unit: 'years' }); ok(PF.horizon().value === 50 || PF.horizon().value !== 60, 'durée > 50 ans refusée');
PF.setGlobal({ horizon: 18, unit: 'months', inflation: 3 }); ok(PF.months() === 18 && PF.inflation() === 3, 'durée en mois et inflation');
PF.removePlacement(PF.placements()[0].id); ok(PF.placements().length === 7, 'retirer un placement');
var st = C.Storage.memory(); var P1 = new C.Portfolio(st); P1.setGlobal({ horizon: 5, unit: 'years' });
ok(new C.Portfolio(st).horizon().value === 5, 'les placements sont retrouvés après rechargement');


/* ---------- Grand livre : versements vers un placement (invest) et retraits (divest) ---------- */
var LI = new C.Ledger(C.Storage.memory(), NOW);
var acc = LI.accounts()[0], b0 = LI.balance(acc.id), exp0 = LI.summary(m).expense, inc0 = LI.summary(m).income;
var inv = LI.addItem({ type: 'invest', date: '2026-11-10', amount: 50000, accountId: acc.id, label: 'Versement · ETF' });
ok(inv.ok && inv.item.cat === 'Placement' && LI.balance(acc.id) === b0 - 50000, 'versement vers un placement : le compte baisse de 500 €');
LI.addItem({ type: 'divest', date: '2026-11-11', amount: 20000, accountId: acc.id, label: 'Retrait · ETF' });
ok(LI.balance(acc.id) === b0 - 30000, 'retrait d\'un placement : le compte remonte de 200 €');
ok(LI.summary(m).expense === exp0 && LI.summary(m).income === inc0, 'ni dépense ni revenu : le budget du mois ne change pas');
ok(LI.item(inv.item.id).type === 'invest', 'item(id) retrouve une opération');
var LI2 = new C.Ledger(C.Storage.memory(), NOW); LI2.importJSON(LI.exportJSON());
ok(LI2.balance(LI2.accounts()[0].id) === LI.balance(acc.id), 'sauvegarde / restauration : les mouvements de placement sont conservés');

/* ---------- Suivi réel : calculs (tracking.js) ---------- */
var TR = C.Tracking;
var es = [
  { type: 'deposit', date: '2025-01-01', amount: 100000 },
  { type: 'value', date: '2025-06-30', amount: 104000 },
  { type: 'deposit', date: '2025-07-01', amount: 50000 },
  { type: 'value', date: '2026-01-01', amount: 160000 }
];
var p1 = TR.position(es, '2025-07-15');
ok(p1.value === 154000 && p1.estimated && p1.lastValueDate === '2025-06-30', 'valeur estimée = dernier relevé + versements faits depuis');
ok(p1.netInvested === 150000 && p1.gain === 4000, 'gain = valeur - versé net');
var p2 = TR.position(es, '2026-01-01');
ok(p2.value === 160000 && !p2.estimated && p2.gain === 10000 && near(p2.gainPct, 10000 / 150000), 'jour du relevé : valeur exacte, gain 100 € (6,7 %)');
ok(TR.position(es, '2024-12-31').value === 0 && !TR.position(es, '2024-12-31').estimated, 'avant la première ligne : rien');
var noVal = TR.position([{ type: 'deposit', date: '2025-01-01', amount: 5000 }, { type: 'withdrawal', date: '2025-02-01', amount: 1000 }], '2025-03-01');
ok(noVal.value === 4000 && noVal.gain === 0 && !noVal.hasValue, 'sans relevé : valeur = versé - retiré, gain nul');
var simple = TR.annualized([[{ type: 'deposit', date: '2025-01-01', amount: 100000 }, { type: 'value', date: '2026-01-01', amount: 105000 }]], '2026-01-01');
ok(near(simple.rate, 0.05, 1e-6) && simple.days === 365, '1 000 € devenus 1 050 € en un an : 5 % par an');
var two = TR.annualized([[{ type: 'deposit', date: '2024-01-01', amount: 100000 }, { type: 'value', date: '2026-01-01', amount: 121000 }]], '2026-01-01');
ok(near(two.rate, 0.1, 1e-3), '1 000 € devenus 1 210 € en deux ans : 10 % par an');
ok(TR.annualized([[{ type: 'deposit', date: '2026-11-01', amount: 100 }]], '2026-11-15').rate === null, 'moins de 30 jours : pas de rendement annualisé');
var loss = TR.annualized([[{ type: 'deposit', date: '2025-01-01', amount: 100000 }, { type: 'value', date: '2026-01-01', amount: 90000 }]], '2026-01-01');
ok(near(loss.rate, -0.1, 1e-6), 'perte : -10 % par an');
var ser = TR.series([es], '2025-03-10');
ok(ser.length === 3 && ser[0].date === '2025-01-31' && ser[2].date === '2025-03-10' && ser[2].value === 100000, 'évolution : un point par fin de mois, le dernier à la date choisie');

/* ---------- Suivi réel : le modèle (holdings.js) ---------- */
var hs = C.Storage.memory();
var H = new C.Holdings(hs, NOW);
ok(H.holdings().length === 0, 'aucun placement réel au départ');
var etf = H.addHolding('ETF Monde').holding, av = H.addHolding('Assurance-vie').holding;
ok(H.addHolding(' etf monde ').error === 'name-duplicate' && H.addHolding('').error === 'name-empty', 'refus : nom vide ou déjà pris');
ok(H.checkEntry({ holdingId: etf.id, type: 'deposit', date: '2026-12-01', amount: 100 }) === 'future-date', 'refus : date dans le futur');
ok(H.checkEntry({ holdingId: etf.id, type: 'deposit', date: '2026-11-01', amount: 0 }) === 'invalid-amount', 'refus : versement de 0 €');
ok(H.checkEntry({ holdingId: etf.id, type: 'value', date: '2026-11-01', amount: 0 }) === null, 'un relevé à 0 € est accepté');
ok(H.checkEntry({ holdingId: 'x', type: 'deposit', date: '2026-11-01', amount: 100 }) === 'no-holding', 'refus : placement inconnu');
H.addEntry({ holdingId: etf.id, type: 'deposit', date: '2025-11-15', amount: 300000, ledgerItemId: 'abc' });
H.addEntry({ holdingId: etf.id, type: 'value', date: '2026-11-15', amount: 330000 });
H.addEntry({ holdingId: av.id, type: 'deposit', date: '2025-11-15', amount: 100000 });
H.addEntry({ holdingId: av.id, type: 'value', date: '2026-11-15', amount: 102000 });
var sm = H.summary('2026-11-15');
ok(sm.total.value === 432000 && sm.total.netInvested === 400000 && sm.total.gain === 32000, 'total : 4 320 € pour 4 000 € versés');
ok(near(sm.list[0].share, 330000 / 432000) && near(sm.list[0].annual.rate, 0.1, 1e-6), 'répartition et rendement de l\'ETF (10 %)');
ok(near(sm.annual.rate, 0.08, 1e-6), 'rendement annualisé du total : 8 %');
ok(H.entries()[0].type === 'value' && H.entries(etf.id).length === 2, 'historique : plus récent d\'abord, filtre par placement');
ok(new C.Holdings(hs, NOW).entries(etf.id)[1].ledgerItemId === 'abc', 'le lien vers le compte est retrouvé après rechargement');
var rc = H.removeHolding(etf.id);
ok(H.holdings().length === 1 && H.entries().length === 2 && rc.entries.length === 2, 'supprimer un placement supprime son historique');
H.undo(rc);
ok(H.holdings().length === 2 && H.entries().length === 4, 'annuler la suppression rétablit tout');
var re = H.removeEntry(H.entries(av.id)[0].id); H.undo(re);
ok(H.entries().length === 4, 'supprimer puis rétablir une ligne');

/* ---------- Nombre de parts : valeur calculée à chaque versement ---------- */
var sh = [
  { type: 'deposit', date: '2025-01-10', amount: 100000, shares: 10 },     // 100 € la part
  { type: 'deposit', date: '2025-06-10', amount: 55000, shares: 5 },       // 110 € la part -> 15 parts = 1 650 €
  { type: 'value', date: '2025-08-01', amount: 170000 },
  { type: 'withdrawal', date: '2025-09-10', amount: 60000, shares: 5 }     // 120 € la part -> 10 parts = 1 200 €
];
var ps = TR.position(sh, '2025-06-30');
ok(ps.value === 165000 && ps.lastValueSource === 'shares' && !ps.estimated && ps.shares === 15, 'versement avec parts : 15 parts × 110 € = 1 650 €');
ok(ps.gain === 10000 && Math.round(ps.lastPrice) === 11000, 'gain de 100 € grâce au prix de la part');
ok(TR.position(sh, '2025-08-15').value === 170000 && TR.position(sh, '2025-08-15').lastValueSource === 'statement', 'un relevé plus récent l\'emporte');
var pw = TR.position(sh, '2025-09-10');
ok(pw.value === 120000 && pw.shares === 10, 'retrait de 5 parts à 120 € : il reste 10 parts = 1 200 €');
var sameDay = TR.position([{ type: 'deposit', date: '2025-01-10', amount: 100000, shares: 10 }, { type: 'value', date: '2025-01-10', amount: 99000 }], '2025-01-10');
ok(sameDay.value === 99000 && sameDay.lastValueSource === 'statement', 'même jour : le relevé saisi l\'emporte');
var mixed = [{ type: 'deposit', date: '2025-01-10', amount: 100000 }, { type: 'deposit', date: '2025-06-10', amount: 55000, shares: 5 }];
var pm = TR.position(mixed, '2025-06-30');
ok(pm.shares === null && pm.missingShares === 1 && !pm.hasValue && pm.value === 155000, 'un versement sans parts : pas de calcul automatique, rien d\'inventé');
var old = new C.Holdings(C.Storage.memory({ holdings: [{ id: 'h', name: 'ETF' }], entries: [
  { id: 'e1', holdingId: 'h', type: 'deposit', date: '2025-01-10', amount: 100000, ledgerItemId: 'L1' },
  { id: 'e2', holdingId: 'h', type: 'value', date: '2025-03-01', amount: 102000 }] }), NOW);
ok(old.entries().length === 2 && old.summary('2025-03-01').total.value === 102000, 'anciennes données sans parts : retrouvées et inchangées');
ok(old.setShares('e1', 8).ok && old.entry('e1').shares === 8 && old.entry('e1').ledgerItemId === 'L1', 'compléter les parts d\'un ancien versement (le lien au compte est gardé)');
old.addEntry({ holdingId: 'h', type: 'deposit', date: '2025-04-01', amount: 26000, shares: 2 });
ok(old.summary('2025-04-01').total.value === 130000, 'ensuite : 10 parts × 130 € = 1 300 €');
ok(old.setShares('e2', 3).error === 'shares-not-allowed' && old.setShares('e1', -1).error === 'invalid-shares', 'refus : parts sur un relevé, parts négatives');
ok(old.checkEntry({ holdingId: 'h', type: 'deposit', date: '2025-04-01', amount: 100, shares: NaN }) === 'invalid-shares', 'refus : parts illisibles');
ok(old.setShares('e1', null).ok && old.entry('e1').shares === undefined, 'effacer les parts d\'un versement');

/* ---------- Type de placement, blocage, masquage dans le graphique ---------- */
var oldH = C.Storage.memory({ holdings: [{ id: 'a', name: 'ETF' }, { id: 'b', name: 'Épargne-pension' }], entries: [
  { id: 'e1', holdingId: 'a', type: 'deposit', date: '2025-01-10', amount: 100000 },
  { id: 'e2', holdingId: 'b', type: 'deposit', date: '2025-01-10', amount: 100000 }] });
var K = new C.Holdings(oldH, NOW);
ok(K.holdings().length === 2 && K.holding('a').kind === undefined && K.series('2025-03-10').length === 3, 'anciens placements sans type : retrouvés, graphique complet');
var totalAvant = K.summary('2025-03-10').total.value;
ok(K.updateHolding('b', { kind: 'pension', lockedUntil: '2045-01-01' }).ok && K.holding('b').kind === 'pension' && K.holding('b').lockedUntil === '2045-01-01', 'type et date de blocage enregistrés');
ok(K.updateHolding('b', { kind: 'nimporte' }).error === 'invalid-kind' && K.updateHolding('b', { lockedUntil: 'demain' }).error === 'invalid-lock', 'refus : type ou date invalides');
K.setChartHidden('b', true);
ok(K.series('2025-03-10')[2].value === 100000, 'placement masqué : absent du graphique');
ok(K.summary('2025-03-10').total.value === totalAvant && K.holding('b').chartHidden === true, 'mais toujours compté dans le total');
ok(new C.Holdings(oldH, NOW).holding('b').chartHidden === true, 'le masquage est conservé après rechargement');
K.setChartHidden('b', false);
ok(K.series('2025-03-10')[2].value === 200000 && K.holding('b').chartHidden === undefined, 'on peut le remettre dans le graphique');
K.setChartVisible(['a']);
ok(K.holding('b').chartHidden === true && K.holding('a').chartHidden === undefined && K.series('2025-03-10')[2].value === 100000, 'liste déroulante : seuls les placements choisis sont dessinés');
K.setChartVisible(['a', 'b']);
ok(K.series('2025-03-10')[2].value === 200000, 'tout réafficher');
ok(K.updateHolding('b', { kind: '', lockedUntil: '' }).ok && K.holding('b').kind === undefined && K.holding('b').lockedUntil === undefined, 'effacer type et blocage');
ok(K.addHolding('Nouveau', { kind: 'life' }).holding.kind === 'life' && K.addHolding('X', { kind: 'zzz' }).error === 'invalid-kind', 'création avec un type');

/* ---------- Frais d'entrée : montant prélevé du compte ≠ montant placé ---------- */
var LF = new C.Ledger(C.Storage.memory(), NOW), af = LF.accounts()[0], bf = LF.balance(af.id);
var itf = LF.addItem({ type: 'invest', date: '2026-11-10', amount: 101000, accountId: af.id, label: 'Versement' }).item;
ok(LF.setItemAmount(itf.id, 102000).ok && LF.balance(af.id) === bf - 102000 && LF.item(itf.id).id === itf.id, 'montant d\'une opération modifié, même identifiant');
ok(LF.setItemAmount(itf.id, 0).error === 'invalid-amount' && LF.setItemAmount('zzz', 5).error === 'no-item', 'refus : montant nul, opération inconnue');
var HF = new C.Holdings(C.Storage.memory(), NOW), pf = HF.addHolding('ETF').holding;
ok(HF.addEntry({ holdingId: pf.id, type: 'deposit', date: '2026-01-10', amount: 100000, accountAmount: 101000 }).entry.accountAmount === 101000, 'versement : 1 000 € placés pour 1 010 € prélevés');
ok(HF.addEntry({ holdingId: pf.id, type: 'deposit', date: '2026-02-10', amount: 50000, accountAmount: 50000 }).entry.accountAmount === undefined, 'montant identique : rien de stocké');
ok(HF.checkEntry({ holdingId: pf.id, type: 'deposit', date: '2026-02-10', amount: 100, accountAmount: 0 }) === 'invalid-account-amount' && HF.checkEntry({ holdingId: pf.id, type: 'value', date: '2026-02-10', amount: 100, accountAmount: 100 }) === 'account-amount-not-allowed', 'refus : montant du compte nul ou sur un relevé');
HF.addEntry({ holdingId: pf.id, type: 'withdrawal', date: '2026-03-10', amount: 20000, accountAmount: 19500 });
var sf = HF.summary('2026-03-10');
ok(sf.total.fees === 1500 && sf.total.netInvested === 130000, 'frais = 10 € d\'entrée + 5 € de sortie ; le montant placé ne change pas');
var ef = HF.entries(pf.id).filter(function (e) { return e.date === '2026-02-10'; })[0];
ok(HF.setAccountAmount(ef.id, 50500).ok && HF.summary('2026-03-10').total.fees === 2000 && HF.setAccountAmount(ef.id, null).ok && HF.summary('2026-03-10').total.fees === 1500, 'corriger puis effacer le montant du compte d\'une ligne');
ok(new C.Holdings(C.Storage.memory({ holdings: [{ id: 'h', name: 'X' }], entries: [{ id: 'e', holdingId: 'h', type: 'deposit', date: '2025-01-10', amount: 100000 }] }), NOW).summary('2025-02-01').total.fees === 0, 'anciennes lignes : aucun frais');

/* ---------- Gain réel (frais compris) ---------- */
var rl = [{ type: 'deposit', date: '2025-01-01', amount: 100000, accountAmount: 101000 }, { type: 'value', date: '2026-01-01', amount: 105000 }];
var pn = TR.position(rl, '2026-01-01'), pr = TR.position(rl, '2026-01-01', true);
ok(pn.gain === 5000 && pn.netInvested === 100000 && pr.gain === 4000 && pr.netInvested === 101000 && near(pr.gainPct, 4000 / 101000), 'gain réel : 1 050 € pour 1 010 sortis = 40 € (et non 50 €)');
ok(near(TR.annualized([rl], '2026-01-01').rate, 0.05, 1e-6) && near(TR.annualized([rl], '2026-01-01', true).rate, 105000 / 101000 - 1, 1e-6), 'rendement réel : calculé sur les 1 010 € prélevés');
ok(TR.series([rl], '2025-02-10', true)[0].invested === 101000 && TR.series([rl], '2025-02-10')[0].invested === 100000, 'courbe : le versé inclut les frais en mode réel');
var wr = [{ type: 'deposit', date: '2025-01-01', amount: 100000, accountAmount: 101000 }, { type: 'withdrawal', date: '2025-02-01', amount: 20000, accountAmount: 19500 }];
ok(TR.position(wr, '2025-02-01', true).gain === -1500 && TR.position(wr, '2025-02-01').gain === 0, 'sans relevé : gain réel = - frais d\'entrée et de sortie');
var hr = new C.Holdings(C.Storage.memory(), NOW), pr1 = hr.addHolding('ETF').holding;
hr.addEntry({ holdingId: pr1.id, type: 'deposit', date: '2025-01-01', amount: 100000, accountAmount: 101000 });
hr.addEntry({ holdingId: pr1.id, type: 'value', date: '2026-01-01', amount: 105000 });
ok(hr.realGain() === false && hr.summary('2026-01-01').total.gain === 5000, 'par défaut : gain sur la somme placée');
hr.setRealGain(true);
ok(hr.summary('2026-01-01').total.gain === 4000 && hr.summary('2026-01-01').total.netInvested === 101000 && hr.summary('2026-01-01').total.fees === 1000, 'option activée : gain réel dans le résumé, frais toujours visibles');
ok(hr.series('2026-01-01')[0].invested === 101000, 'l\'option change aussi la courbe');
ok(new C.Holdings(C.Storage.memory({ holdings: [], entries: [], realGain: true }), NOW).realGain() === true && new C.Holdings(C.Storage.memory({ holdings: [], entries: [] }), NOW).realGain() === false, 'option conservée ; anciennes données : désactivée');

/* ---------- Entre nous (décompte avec une personne) ---------- */
var ST = C.Settlement;
var tkt = { type: 'expense', payer: 'me', amount: 1700, personalMe: 1000, personalOther: 700, myPct: 50 };
ok(ST.effect(tkt) === 700 && ST.split(tkt).shared === 0, 'entrées à tarifs différents (10 € + 7 €) : chacun paie sa part, l\'autre me doit 7 €');
var rest = { type: 'expense', payer: 'me', amount: 10000, personalMe: 0, personalOther: 0, myPct: 50 };
ok(ST.effect(rest) === 5000, 'dépense commune de 100 € payée par moi, 50/50 : l\'autre me doit 50 €');
var mixte = { type: 'expense', payer: 'other', amount: 6000, personalMe: 1000, personalOther: 0, myPct: 50 };
ok(ST.effect(mixte) === -3500, 'payé par l\'autre, 10 € pour moi seul + 50 € à moitié : je dois 35 €');
ok(ST.effect({ type: 'expense', payer: 'me', amount: 10000, personalMe: 0, personalOther: 0, myPct: 70 }) === 3000, 'part modifiée à 70 % : l\'autre me doit 30 €');
var odd = { type: 'expense', payer: 'me', amount: 101, personalMe: 0, personalOther: 0, myPct: 50 };
var so = ST.split(odd);
ok(so.consumedMe + so.consumedOther === 101, 'arrondi : le total reste exact au centime');
ok(ST.effect({ type: 'payment', payer: 'other', amount: 2000 }) === -2000 && ST.effect({ type: 'payment', payer: 'me', amount: 2000 }) === 2000, 'un remboursement fait bouger le solde dans le bon sens');
var tt = ST.totals([rest, mixte, { type: 'payment', payer: 'other', amount: 1500 }]);
ok(tt.balance === 5000 - 3500 - 1500 && tt.paidMe === 10000 && tt.paidOther === 6000 && tt.repaidByOther === 1500, 'totaux : solde ' + tt.balance);
ok(ST.totals([]).balance === 0, 'sans ligne : comptes à jour');

var shNow = new Date(2026, 10, 15);
var shStore = C.Storage.memory();
var SH = new C.Shared(shStore, shNow);
var shChanges = 0; SH.onChange(function () { shChanges++; });
var anna = SH.addPerson('  Anna ').person;
ok(anna.name === 'Anna' && SH.people().length === 1 && shChanges === 1, 'ajout d\'une personne');
ok(SH.addPerson('anna').error === 'name-duplicate' && SH.addPerson(' ').error === 'name-empty', 'doublon et nom vide refusés');
var good = { personId: anna.id, type: 'expense', date: '2026-11-10', payer: 'me', amount: 6000, personalMe: 1000, personalOther: 0, label: 'Restaurant' };
ok(SH.checkEntry(good) === null, 'ligne correcte acceptée');
ok(SH.checkEntry(Object.assign({}, good, { amount: 0 })) === 'invalid-amount', 'montant nul refusé');
ok(SH.checkEntry(Object.assign({}, good, { date: '2026-12-01' })) === 'future-date', 'date future refusée');
ok(SH.checkEntry(Object.assign({}, good, { personalMe: 5000, personalOther: 2000 })) === 'personal-too-high', 'parts personnelles > total refusées');
ok(SH.checkEntry(Object.assign({}, good, { myPct: 120 })) === 'invalid-pct' && SH.checkEntry(Object.assign({}, good, { payer: 'x' })) === 'invalid-payer', 'pourcentage et payeur invalides refusés');
ok(SH.checkEntry(Object.assign({}, good, { personId: 'nope' })) === 'no-person', 'personne inconnue refusée');
var r1 = SH.addEntry(good);
ok(r1.ok && r1.entry.myPct === 50 && SH.summary(anna.id).balance === 2500, 'dépense ajoutée, 50/50 par défaut : Anna me doit 25 €');
SH.addEntry({ personId: anna.id, type: 'payment', date: '2026-11-12', payer: 'other', amount: 1000 });
ok(SH.summary(anna.id).balance === 1500 && SH.entries(anna.id)[0].date === '2026-11-12', 'remboursement reçu : solde 15 € ; tri du plus récent');
var bob = SH.addPerson('Bob').person;
ok(SH.summary(bob.id).balance === 0 && SH.entries(bob.id).length === 0, 'un décompte par personne : Bob est à égalité');
var rcp = SH.removeEntry(r1.entry.id);
ok(SH.entries(anna.id).length === 1 && SH.undo(rcp) && SH.entries(anna.id).length === 2 && SH.summary(anna.id).balance === 1500, 'suppression d\'une ligne puis annulation');
var rcpP = SH.removePerson(anna.id);
ok(SH.people().length === 1 && SH.entries(anna.id).length === 0 && SH.undo(rcpP) && SH.people().length === 2 && SH.entries(anna.id).length === 2, 'suppression d\'une personne avec son historique puis annulation');
var SH2 = new C.Shared(shStore, shNow);
ok(SH2.people().length === 2 && SH2.summary(anna.id).balance === 1500, 'les données sont conservées au rechargement');
ok(new C.Shared(C.Storage.memory({ people: 'x', entries: 5 }), shNow).people().length === 0 && new C.Shared(C.Storage.memory({ people: [{ id: 'a', name: 'A' }], entries: [{ id: 'e', personId: 'zz', type: 'expense', payer: 'me', date: '2026-01-01', amount: 100 }] }), shNow).entries('a').length === 0, 'données abîmées : ignorées sans erreur');

/* ---------- Sauvegarde complète ---------- */
var bkStores = { ledger: C.Storage.memory(), simulation: C.Storage.memory(), portfolio: C.Storage.memory(), holdings: C.Storage.memory(), shared: C.Storage.memory() };
var bkL = new C.Ledger(bkStores.ledger, NOW), bkH = new C.Holdings(bkStores.holdings, NOW), bkS = new C.Shared(bkStores.shared, NOW);
var bkAcc = bkL.accounts()[0];
var bkItem = bkL.addItem({ type: 'invest', date: '2026-11-01', amount: 10000, accountId: bkAcc.id, label: 'Versement' }).item;
var bkHold = bkH.addHolding('ETF Monde').holding;
bkH.addEntry({ holdingId: bkHold.id, type: 'deposit', date: '2026-11-01', amount: 10000, ledgerItemId: bkItem.id });
var bkPerson = bkS.addPerson('Anna').person;
bkS.addEntry({ personId: bkPerson.id, type: 'expense', date: '2026-11-02', payer: 'me', amount: 5000 });
var BK = new C.Backup(bkStores, NOW);
var bkText = BK.exportText();
var bkData = JSON.parse(bkText);
ok(bkData.app === 'carnet-depenses' && bkData.version === 1 && bkData.savedAt === '2026-11-15', 'sauvegarde : application, version du format et date');
ok(bkData.data.ledger && bkData.data.holdings && bkData.data.shared && !bkData.data.simulation, 'sauvegarde : toutes les parties qui ont des données (identifiants compris)');
ok(bkData.data.holdings.entries[0].ledgerItemId === bkItem.id, 'les liens entre placements et comptes sont conservés');
ok(BK.kind(bkText) === 'full' && BK.kind(L.exportJSON()) === 'ledger' && BK.kind('abc') === null && BK.kind('{"x":1}') === null, 'reconnaissance du format (complet / ancien / illisible)');
/* restauration dans de nouveaux stockages vides */
var bkStores2 = { ledger: C.Storage.memory(), simulation: C.Storage.memory(), portfolio: C.Storage.memory(), holdings: C.Storage.memory(), shared: C.Storage.memory() };
var BK2 = new C.Backup(bkStores2, NOW);
var bkRes = BK2.importText(bkText);
ok(bkRes.ok && bkRes.parts.length === 3, 'restauration : trois parties remises en place');
var L2 = new C.Ledger(bkStores2.ledger, NOW), H2 = new C.Holdings(bkStores2.holdings, NOW), S2 = new C.Shared(bkStores2.shared, NOW);
ok(L2.item(bkItem.id) && L2.balance(bkAcc.id) === bkL.balance(bkAcc.id), 'comptes restaurés à l\'identique (mêmes identifiants et soldes)');
ok(H2.entries(bkHold.id)[0].ledgerItemId === bkItem.id && S2.summary(bkPerson.id).balance === 2500, 'placements et « Entre nous » restaurés');
/* une partie absente est remise à zéro */
var partial = JSON.stringify({ app: 'carnet-depenses', version: 1, data: { shared: bkData.data.shared } });
BK2.importText(partial);
ok(new C.Holdings(bkStores2.holdings, NOW).holdings().length === 0 && new C.Shared(bkStores2.shared, NOW).people().length === 1, 'partie absente de la sauvegarde : remise à zéro');
/* refus : rien n'est écrit */
var before = JSON.stringify(bkStores2.shared.read());
ok(BK2.importText('pas du json').error === 'unreadable', 'texte illisible refusé');
ok(BK2.importText('{"app":"autre","data":{}}').error === 'format' && BK2.importText('{"items":[]}').error === 'format', 'format inconnu refusé');
ok(BK2.importText(JSON.stringify({ app: 'carnet-depenses', version: 9, data: {} })).error === 'too-new', 'sauvegarde d\'une version plus récente refusée');
var broken = JSON.stringify({ app: 'carnet-depenses', version: 1, data: { shared: bkData.data.shared, holdings: { holdings: 'x', entries: [] } } });
var brRes = BK2.importText(broken);
ok(!brRes.ok && brRes.part === 'holdings' && JSON.stringify(bkStores2.shared.read()) === before, 'une partie abîmée : tout est refusé, rien n\'est écrit');

console.log(fails ? ('\nÉCHECS : ' + fails) : '\nTOUS LES TESTS DU MODÈLE PASSENT');
process.exit(fails ? 1 : 0);
