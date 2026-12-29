/* Teste le MODÈLE seul, sans navigateur : lancez  node tests/test-model.js  (Node.js requis). Les fichiers du modèle sont chargés dans un contexte vide, sans document ni page : si un test passe, c'est que le modèle ne dépend pas de l'affichage. */
var fs = require('fs'), vm = require('vm'), path = require('path');
var root = path.join(__dirname, '..', 'js') + path.sep;
var webcrypto = require('crypto').webcrypto;
var ctx = vm.createContext({ crypto: webcrypto, TextEncoder: TextEncoder, TextDecoder: TextDecoder, Uint8Array: Uint8Array, btoa: btoa, atob: atob, Promise: Promise, setTimeout: setTimeout, console: console, Intl: Intl, Date: Date, Math: Math, JSON: JSON, Object: Object, Array: Array, Number: Number, String: String, isFinite: isFinite, parseFloat: parseFloat, Error: Error });
ctx.globalThis = ctx;
['util.js', 'model/storage.js', 'model/ledger.js', 'model/loan.js', 'model/simulation.js', 'model/invest.js', 'model/portfolio.js', 'model/tracking.js', 'model/holdings.js', 'model/settlement.js', 'model/shared.js', 'model/recurring.js', 'model/budgets.js', 'model/dashboard.js', 'model/accountreport.js', 'model/csvimport.js', 'model/appearance.js', 'model/receipts.js', 'model/search.js', 'model/reminder.js', 'model/backup.js', 'model/vault.js', 'model/cloud.js', 'model/sync.js', 'model/groupsync.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(root + f, 'utf8'), ctx, { filename: f });
});
var C = ctx.Carnet;
console.log('couches chargées sans document ni window :', Object.keys(C).join(', '));

var fails = 0;
function ok(c, m) { if (!c) { fails++; console.log('ÉCHEC', m); } else console.log('ok  ', m); }
function near(a, b, t) { return Math.abs(a - b) <= (t || 1e-6); }

/* ---------- Apparence (propre à l'appareil) ---------- */
(function () {
  var st = C.Storage.memory();
  var A = new C.Appearance(st), n = 0; A.onChange(function () { n++; });
  ok(A.get().look === 'ardoise' && A.get().mode === 'auto', 'apparence : Ardoise et mode automatique par défaut');
  ok(A.looks().length === 4 && A.info('encre').name === 'Encre', 'apparence : 4 looks disponibles');
  ok(A.set({ look: 'registre' }) && A.get().look === 'registre' && A.get().mode === 'auto' && n === 1, 'apparence : changer le look garde le mode');
  ok(A.set({ mode: 'dark' }) && A.get().mode === 'dark', 'apparence : changer le mode garde le look');
  ok(!A.set({ look: 'inconnu' }) && !A.set({ mode: 'rose' }) && A.get().look === 'registre' && A.get().mode === 'dark', 'apparence : valeur inconnue refusée');
  var B = new C.Appearance(st);
  ok(B.get().look === 'registre' && B.get().mode === 'dark', 'apparence : retrouvée après rechargement');
  var D = new C.Appearance(C.Storage.memory({ look: 'x', mode: 'y' }));
  ok(D.get().look === 'ardoise' && D.get().mode === 'auto', 'apparence : données abîmées → valeurs par défaut');
  ok(C.Backup.PARTS.indexOf('appearance') < 0 && JSON.stringify(C.Backup.PARTS).indexOf('apparence') < 0, 'apparence : absente de la sauvegarde');
})();

/* ---------- Notes et photos de tickets ---------- */
(async function () {
  var Lx = new C.Ledger(C.Storage.memory(), new Date(2026, 10, 15));
  var acc = Lx.accounts()[0];
  var r = Lx.addItem({ type: 'expense', date: '2026-11-10', amount: 1250, accountId: acc.id, category: 'Courses', label: 'Pain', note: '  Garantie 2 ans  ' });
  ok(r.ok && r.item.note === 'Garantie 2 ans', 'note : enregistrée sans espaces autour');
  var r2 = Lx.addItem({ type: 'expense', date: '2026-11-10', amount: 100, accountId: acc.id, category: 'Courses', label: 'Sans note' });
  ok(r2.ok && !('note' in r2.item), 'note : absente quand elle est vide');
  ok(Lx.addItem({ type: 'expense', date: '2026-11-10', amount: 100, accountId: acc.id, category: 'Courses', label: 'x', note: 'a'.repeat(500) }).item.note.length === 300, 'note : limitée à 300 caractères');
  ok(Lx.updateItem(r.item.id, { date: '2026-11-10', amount: 1250, accountId: acc.id, category: 'Courses', label: 'Pain', note: 'Autre' }).item.note === 'Autre', 'note : modifiable');
  ok(!('note' in Lx.updateItem(r.item.id, { date: '2026-11-10', amount: 1250, accountId: acc.id, category: 'Courses', label: 'Pain', note: '' }).item), 'note : effacée quand on la vide');
  Lx.updateItem(r.item.id, { date: '2026-11-10', amount: 1250, accountId: acc.id, category: 'Courses', label: 'Pain', note: 'Garder' });
  var Ly = new C.Ledger(C.Storage.memory(), new Date(2026, 10, 15));
  ok(Ly.importJSON(Lx.exportJSON()).ok && Ly.items().some(function (x) { return x.note === 'Garder'; }), 'note : gardée par l\'export / import de « Mes comptes »');

  var store = C.Storage.blobsMemory(); await store.put('a', 'AAA'); await store.put('b', 'BBB');
  var R = new C.Receipts(store); var ch = 0; R.onChange(function () { ch++; });
  await R.ready();
  ok(R.has('a') && R.has('b') && !R.has('c') && R.count() === 2, 'photos : retrouvées au démarrage');
  await R.put('c', 'CCC');
  ok(R.has('c') && (await R.get('c')) === 'CCC' && ch === 1, 'photos : ajout et relecture');
  await R.remove('a');
  ok(!R.has('a') && (await store.keys()).indexOf('a') < 0, 'photos : retrait');
  ok((await R.purge(['b'])) === 1 && R.has('b') && !R.has('c'), 'photos : celles des opérations disparues sont effacées');
  var bad = false; try { await R.put('', 'x'); } catch (e) { bad = true; }
  ok(bad, 'photos : identifiant vide refusé');
  ok(!JSON.stringify(C.Backup.PARTS).match(/receipt|photo|ticket/), 'photos : absentes de la sauvegarde');
})().catch(function (e) { fails++; console.log('ÉCHEC photos', e); });

/* ---------- Recherche et rappel de sauvegarde ---------- */
(function () {
  var accs = { a1: 'Compte courant', a2: 'Espèces' };
  var ctx = { accountName: function (id) { return accs[id] || ''; } };
  var items = [
    { id: '1', type: 'expense', date: '2026-11-10', amount: 8645, cat: 'Courses', label: 'Delhaize', accountId: 'a1' },
    { id: '2', type: 'expense', date: '2026-10-03', amount: 5230, cat: 'Transport', label: 'Essence', note: 'Garantie été', accountId: 'a1' },
    { id: '3', type: 'income', date: '2025-12-24', amount: 245000, cat: 'Salaire', label: 'Salaire décembre', accountId: 'a1' },
    { id: '4', type: 'expense', date: '2026-11-12', amount: 1250, cat: 'Loisirs', label: 'Cinéma', accountId: 'a2' }
  ];
  function ids(q) { return C.Search.run(items, q, ctx).items.map(function (x) { return x.id; }).join(','); }
  ok(ids('delhaize') === '1' && ids('DELHAIZE') === '1', 'recherche : un mot, sans tenir compte des majuscules');
  ok(ids('ete') === '2' && ids('cinema') === '4', 'recherche : sans tenir compte des accents, dans la note aussi');
  ok(ids('especes') === '4', 'recherche : le nom du compte compte aussi');
  ok(ids('>100') === '3', 'recherche : montant supérieur à 100 €');
  ok(ids('>=50') === '1,2,3', 'recherche : montant à partir de 50 € (du plus récent au plus ancien)');
  ok(ids('<20') === '4' && ids('> 20 <60') === '2', 'recherche : intervalle de montants');
  ok(ids('12,50') === '4' && ids('=12,5') === '4', 'recherche : montant exact');
  ok(ids('2026-11') === '4,1' && ids('2025') === '3', 'recherche : période (mois, année)');
  ok(ids('2026 essence') === '2' && ids('2026 <20') === '4', 'recherche : plusieurs conditions ensemble');
  var r = C.Search.run(items, 'courses 2026', ctx);
  ok(r.count === 1 && r.expense === 8645 && r.income === 0 && r.active, 'recherche : totaux');
  ok(!C.Search.run(items, '   ', ctx).active && C.Search.run(items, '', ctx).count === 0, 'recherche : texte vide = pas de recherche');

  var st = C.Storage.memory(), R = new C.Reminder(st);
  var real = { hasData: true, synced: false };
  ok(!R.status('2026-12-27', real).due, 'rappel : rien tant que le compteur n\'a pas démarré');
  R.touch('2026-11-01', true);
  ok(!R.status('2026-11-20', real).due && R.status('2026-12-01', real).due && R.status('2026-12-01', real).never, 'rappel : dû après 30 jours sans sauvegarde');
  ok(!R.status('2026-12-01', { hasData: false }).due && !R.status('2026-12-01', { hasData: true, synced: true }).due, 'rappel : pas dû sans vraies données ou avec la synchro');
  R.snooze('2026-12-01');
  ok(!R.status('2026-12-07', real).due && R.status('2026-12-08', real).due, 'rappel : « plus tard » repousse de 7 jours');
  R.markBackup('2026-12-08');
  ok(!R.status('2026-12-30', real).due && R.status('2026-12-30', real).days === 22 && !R.status('2026-12-30', real).never, 'rappel : une sauvegarde remet le compteur à zéro');
  ok(R.setEvery(15) && R.status('2026-12-30', real).due && !R.setEvery(7), 'rappel : fréquence au choix (7 jours refusé)');
  ok(R.setEvery(0) && !R.status('2027-06-01', real).due, 'rappel : « jamais »');
  var R2 = new C.Reminder(st);
  ok(R2.get().lastBackup === '2026-12-08' && R2.get().every === 0, 'rappel : retenu après rechargement');
  ok(JSON.stringify(C.Backup.PARTS).indexOf('rappel') < 0, 'rappel : absent de la sauvegarde');
})();

/* ---------- Opérations à venir ---------- */
(function () {
  var L = new C.Ledger(C.Storage.memory(), new Date(2026, 10, 15));   // « aujourd'hui » = 15 nov. 2026
  L.clearExamples();
  var a = L.addAccount('Courant', 100000).account;
  function add(date, amount, type, cat) { return L.addItem({ type: type, date: date, amount: amount, accountId: a.id, category: cat || (type === 'income' ? 'Salaire' : 'Courses'), label: 'x' }); }
  add('2026-11-10', 5000, 'expense');
  add('2026-11-20', 20000, 'expense');     // dans 5 jours
  add('2026-11-28', 300000, 'income');     // fin de mois
  add('2026-12-05', 7000, 'expense');      // mois suivant
  ok(L.balance(a.id) === 95000, 'à venir : le solde ne compte pas les opérations futures');
  ok(L.balance(a.id, true) === 95000 - 20000 + 300000 - 7000, 'à venir : solde prévisionnel avec tout');
  var s = L.summary('2026-11');
  ok(s.expense === 5000 && s.income === 0 && s.planned.count === 2 && s.planned.expense === 20000 && s.planned.income === 300000, 'à venir : totaux du mois sans le futur, et le prévu à part');
  ok(L.summary('2026-12').expense === 0 && L.summary('2026-12').planned.expense === 7000, 'à venir : un mois futur est entièrement « à venir »');
  var st = L.accountStats('2026-11');
  ok(st.list[0].balance === 95000 && st.list[0].forecast === 368000 && st.list[0].monthExpense === 5000, 'à venir : fiche du compte');
  ok(L.upcoming().length === 3 && L.upcoming()[0].date === '2026-11-20', 'à venir : liste de la plus proche à la plus lointaine');
  var later = new C.Ledger(C.Storage.memory(), new Date(2026, 10, 25));
  later.importJSON(L.exportJSON());
  ok(later.balance(later.accounts()[0].id) === 95000 - 20000, 'à venir : le jour venu, l\'opération compte toute seule (rien à faire)');
  ok(later.summary('2026-11').expense === 25000 && later.upcoming().length === 2, 'à venir : les totaux suivent la date');
  ok(L.balance(a.id) === 95000 && add('2026-11-15', 1000, 'expense').ok && L.balance(a.id) === 94000, 'à venir : une opération d\'aujourd\'hui compte tout de suite');
})();

/* ---------- Opérations « à vérifier » ---------- */
(function () {
  var L = new C.Ledger(C.Storage.memory(), new Date(2026, 10, 15)); L.clearExamples();
  var a = L.addAccount('Courant', 0).account;
  function f(extra) { var o = { type: 'expense', date: '2026-11-10', amount: 1000, accountId: a.id, category: 'Courses', label: 'Ticket' }; for (var k in extra) o[k] = extra[k]; return o; }
  var r1 = L.addItem(f({ check: true })), r2 = L.addItem(f({ label: 'Normal' }));
  ok(r1.item.check === true && !('check' in r2.item), 'à vérifier : marqué à la création, absent sinon');
  ok(L.setItemCheck(r2.item.id, true).ok && L.item(r2.item.id).check === true && L.setItemCheck(r2.item.id, false).ok && !('check' in L.item(r2.item.id)), 'à vérifier : se marque et se démarque');
  ok(L.updateItem(r1.item.id, f({ check: false })).ok && !('check' in L.item(r1.item.id)), 'à vérifier : se retire en modifiant');
  L.setItemCheck(r1.item.id, true);
  var L2 = new C.Ledger(C.Storage.memory(), new Date(2026, 10, 15));
  ok(L2.importJSON(L.exportJSON()).ok && L2.items().filter(function (x) { return x.check; }).length === 1, 'à vérifier : gardé par export / import');
  ok(!L.setItemCheck('nope', true).ok, 'à vérifier : opération inconnue refusée');
  var items = [{ id: '1', type: 'expense', date: '2026-11-10', amount: 100, cat: 'Courses', label: 'A', accountId: 'a', check: true }, { id: '2', type: 'expense', date: '2026-11-10', amount: 100, cat: 'Courses', label: 'B', accountId: 'a' }];
  function ids(q) { return C.Search.run(items, q, {}).items.map(function (x) { return x.id; }).join(','); }
  ok(ids('!') === '1' && ids('vérifier') === '1' && ids('à vérifier') === '1' && ids('! courses') === '1', 'à vérifier : retrouvé par la recherche (« ! » ou « vérifier »)');
})();

/* ---------- Placements : lignes « à vérifier » ---------- */
(function () {
  var Hh = new C.Holdings(C.Storage.memory(), new Date(2026, 10, 15));
  var h = Hh.addHolding('ETF').holding;
  var e1 = Hh.addEntry({ holdingId: h.id, type: 'deposit', date: '2026-10-01', amount: 10000, check: true }).entry;
  var e2 = Hh.addEntry({ holdingId: h.id, type: 'deposit', date: '2026-10-02', amount: 10000 }).entry;
  ok(e1.check === true && !('check' in e2), 'placements à vérifier : marqué à la création, absent sinon');
  ok(Hh.setEntryCheck(e2.id, true).ok && Hh.entry(e2.id).check === true && Hh.setEntryCheck(e2.id, false).ok && !('check' in Hh.entry(e2.id)), 'placements à vérifier : se marque et se démarque');
  ok(!Hh.setEntryCheck('nope', true).ok, 'placements à vérifier : ligne inconnue refusée');
  var st = C.Storage.memory(); var Hx = new C.Holdings(st, new Date(2026, 10, 15)); var hx = Hx.addHolding('A').holding;
  var ex = Hx.addEntry({ holdingId: hx.id, type: 'value', date: '2026-10-01', amount: 5000, check: true }).entry;
  ok(new C.Holdings(st, new Date(2026, 10, 15)).entry(ex.id).check === true, 'placements à vérifier : retenu après rechargement');
})();

/* ---------- Rapport mensuel des placements ---------- */
(function () {
  var st = C.Storage.memory(); var M = new C.Holdings(st, new Date(2026, 8, 10));
  var a = M.addHolding('A').holding;
  M.addEntry({ holdingId: a.id, type: 'deposit', date: '2026-06-15', amount: 100000 });
  M.addEntry({ holdingId: a.id, type: 'value', date: '2026-06-30', amount: 101000 });
  M.addEntry({ holdingId: a.id, type: 'value', date: '2026-07-31', amount: 103000 });
  M.addEntry({ holdingId: a.id, type: 'value', date: '2026-08-31', amount: 106000 });
  var r = M.monthlyGain('2026-09-10', 3);
  ok(r.months.length === 3 && r.months[0].gain === 1000 && r.months[1].gain === 2000 && r.months[2].gain === 3000, 'rapport mensuel : gain de chaque mois complet');
  ok(r.average === 2000, 'rapport mensuel : moyenne sur 3 mois');
  ok(r.current === 0, 'rapport mensuel : mois en cours à part (sans relevé : 0)');
  var r6 = M.monthlyGain('2026-09-10', 6);
  ok(r6.months.length === 3 && r6.average === 2000, 'rapport mensuel : mois avant la première opération ignorés');
  ok(r6.perHolding[0].average === 2000, 'rapport mensuel : moyenne par placement');
  var b = M.addHolding('B').holding;
  M.addEntry({ holdingId: b.id, type: 'deposit', date: '2026-08-05', amount: 50000 });
  M.addEntry({ holdingId: b.id, type: 'value', date: '2026-08-31', amount: 50500 });
  var r2 = M.monthlyGain('2026-09-10', 3);
  ok(r2.months[2].gain === 3500 && r2.average === Math.round((1000 + 2000 + 3500) / 3), 'rapport mensuel : somme des placements');
  M.setChartHidden(b.id, true);
  ok(M.monthlyGain('2026-09-10', 3, true).months[2].gain === 3000, 'rapport mensuel : placements masqués exclus');
  ok(M.monthlyGain('2026-09-10', 3).hasValue === true && new C.Holdings(C.Storage.memory(), new Date(2026, 8, 10)).monthlyGain('2026-09-10', 3).average === null, 'rapport mensuel : sans données, pas de moyenne');
  M.setAvgMonths(3); M.setAvgMonths(5);
  ok(new C.Holdings(st, new Date(2026, 8, 10)).avgMonths() === 3, 'rapport mensuel : durée choisie retenue (3, 6 ou 12 seulement)');
})();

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

/* Corriger une opération, catégories personnelles */
var E = new C.Ledger(C.Storage.memory(), NOW);
var ea = E.addAccount('Courant', 100000).account, eb = E.addAccount('Epargne', 0).account;
var ex = E.addItem({ type: 'expense', date: '2026-11-03', amount: 5000, accountId: ea.id, category: 'Courses', label: 'Marché' }).item;
var balE = E.balance(ea.id);
ok(E.updateItem(ex.id, { date: '2026-11-04', amount: 7000, accountId: ea.id, category: 'Loisirs', label: ' Cinéma ' }).ok && E.item(ex.id).amount === 7000 && E.item(ex.id).cat === 'Loisirs' && E.item(ex.id).label === 'Cinéma' && E.balance(ea.id) === balE - 2000, 'corriger une dépense : montant, date, catégorie, texte ; le solde suit');
ok(E.updateItem(ex.id, { date: '2026-11-04', amount: 0, accountId: ea.id, category: 'Loisirs', label: '' }).error === 'invalid-amount' && E.item(ex.id).amount === 7000, 'montant invalide : rien ne change');
ok(E.updateItem(ex.id, { date: 'x', amount: 100, accountId: ea.id }).error === 'invalid-date' && E.updateItem(ex.id, { date: '2026-11-04', amount: 100, accountId: 'zz' }).error === 'no-account', 'date ou compte invalide refusés');
E.updateItem(ex.id, { date: '2026-11-04', amount: 7000, accountId: eb.id, category: 'Inconnue', label: '' });
ok(E.item(ex.id).accountId === eb.id && E.item(ex.id).cat === 'Autre', 'changer de compte ; catégorie inconnue : « Autre »');
var et = E.addItem({ type: 'transfer', date: '2026-11-05', amount: 1000, accountId: ea.id, toAccountId: eb.id, label: '' }).item;
ok(E.updateItem(et.id, { date: '2026-11-05', amount: 2000, accountId: ea.id, toAccountId: ea.id }).error === 'same-account' && E.updateItem(et.id, { date: '2026-11-06', amount: 2000, accountId: eb.id, toAccountId: ea.id }).ok && E.item(et.id).toAccountId === ea.id, 'corriger un transfert (comptes différents obligatoires)');
var ei = E.addItem({ type: 'invest', date: '2026-11-07', amount: 100, accountId: ea.id, label: '' }).item;
ok(E.updateItem(ei.id, { date: '2026-11-07', amount: 200, accountId: ea.id }).error === 'linked', 'un mouvement de placement ne se corrige pas ici');
ok(E.addCategory('expense', ' Voiture ').ok && E.categories('expense').join() === 'Logement,Courses,Transport,Loisirs,Santé,Abonnements,Voiture,Autre', 'catégorie à soi : placée avant « Autre »');
ok(E.addCategory('expense', 'voiture').error === 'cat-duplicate' && E.addCategory('expense', 'santé').error === 'cat-duplicate' && E.addCategory('income', 'Autre revenu').error === 'cat-duplicate' && E.addCategory('expense', '  ').error === 'cat-empty', 'doublons (casse ignorée) et nom vide refusés');
var ev = E.addItem({ type: 'expense', date: '2026-11-08', amount: 900, accountId: ea.id, category: 'Voiture', label: 'Pneus' }).item;
ok(ev.cat === 'Voiture' && E.categoryUsage('expense', 'Voiture') === 1, 'une opération peut utiliser la catégorie à soi');
ok(E.renameCategory('expense', 'Voiture', 'Auto').ok && E.item(ev.id).cat === 'Auto' && E.categories('expense').indexOf('Voiture') < 0, 'renommer : les opérations suivent');
ok(E.renameCategory('expense', 'Courses', 'X').error === 'cat-unknown', 'les catégories d\'origine ne se renomment pas');
var kept = JSON.parse(JSON.stringify(E.customCategories()));
var E2 = new C.Ledger(C.Storage.memory(JSON.parse(E.exportJSON())), NOW);
E2.importJSON(E.exportJSON());
ok(E2.categories('expense').indexOf('Auto') >= 0 && E2.items().some(function (x) { return x.cat === 'Auto'; }), 'sauvegarde / restauration : catégories à soi conservées');
var rm = E.removeCategory('expense', 'Auto');
ok(rm.ok && rm.moved === 1 && E.item(ev.id).cat === 'Autre' && E.customCategories().expense.length === 0, 'supprimer : les opérations passent dans « Autre »');
ok(E.addCategory('income', 'Prime').ok && E.categories('income').join() === 'Salaire,Allocations,Remboursement,Prime,Autre revenu', 'catégorie de revenu');
for (var ci = 0; ci < 25; ci++) E.addCategory('expense', 'Cat' + ci);
ok(E.customCategories().expense.length === 20, 'au plus 20 catégories à soi par type');

/* Opérations récurrentes */
var RT = new Date(2026, 11, 26);   // 26 décembre 2026
var RS = C.Storage.memory();
var R = new C.Recurring(RS, RT);
var rr = R.addRule({ kind: 'invest', amount: 8750, accountId: 'a1', holdingId: 'h1', label: 'Epargne pension', day: 5, every: 1, start: '2026-10' });
ok(rr.ok && R.rules().length === 1, 'règle créée (versement de 87,50 € vers un placement)');
var dueNow = R.due();
ok(dueNow.length === 3 && dueNow[0].date === '2026-10-05' && dueNow[2].date === '2026-12-05', 'rattrapage : octobre, novembre et décembre sont dus (aujourd\'hui = 26/12)');
R.advance(rr.rule.id, '2026-10'); R.advance(rr.rule.id, '2026-12');
ok(R.due().length === 2 && R.rule(rr.rule.id).next === '2026-11', 'avancer un mois déjà passé ou hors ordre ne change rien d\'inattendu');
R.advance(rr.rule.id, '2026-11'); R.advance(rr.rule.id, '2026-12');
ok(R.due().length === 0 && R.rule(rr.rule.id).next === '2027-01' && R.nextDate(R.rule(rr.rule.id)) === '2027-01-05', 'tout est à jour : prochaine occurrence en janvier');
var rl = R.addRule({ kind: 'expense', amount: 1000, accountId: 'a1', category: 'Logement', label: 'Fin de mois', day: 31, every: 1, start: '2027-02' });
ok(R.nextDate(R.rule(rl.rule.id)) === '2027-02-28', 'jour 31 : un mois court prend son dernier jour');
var rq = R.addRule({ kind: 'expense', amount: 5000, accountId: 'a1', label: 'Assurance', day: 10, every: 3, start: '2026-06' });
ok(R.due().map(function (d) { return d.date; }).join() === '2026-06-10,2026-09-10,2026-12-10', 'tous les 3 mois : juin, septembre, décembre');
R.setActive(rq.rule.id, false);
ok(R.due().length === 0, 'une règle en pause ne produit rien');
R.setActive(rq.rule.id, true);
ok(R.rule(rq.rule.id).next === '2026-12' && R.due().length === 1, 'reprise : on ne rattrape pas ce qui a eu lieu pendant la pause');
R.suspend(rq.rule.id, 'account');
ok(R.rule(rq.rule.id).active === false && R.rule(rq.rule.id).problem === 'account', 'suspension automatique avec sa raison');
ok(R.addRule({ kind: 'transfer', amount: 100, accountId: 'a1', toAccountId: 'a1', day: 1, every: 1, start: '2026-12' }).error === 'same-account' && R.addRule({ kind: 'expense', amount: 0, accountId: 'a1', day: 1, every: 1, start: '2026-12' }).error === 'invalid-amount' && R.addRule({ kind: 'expense', amount: 5, accountId: 'a1', day: 40, every: 1, start: '2026-12' }).error === 'rec-day' && R.addRule({ kind: 'expense', amount: 5, accountId: 'a1', day: 4, every: 2, start: '2026-12' }).error === 'rec-invalid', 'règles invalides refusées');
var R2 = new C.Recurring(RS, RT);
ok(R2.rules().length === R.rules().length && R2.rule(rr.rule.id).next === '2027-01', 'les règles sont conservées après rechargement');
ok(R.remove(rl.rule.id) && R.rules().length === 2, 'suppression d\'une règle');
var bkR = new C.Backup({ recurring: RS }, RT);
var txR = bkR.exportText();
ok(JSON.parse(txR).data.recurring.rules.length === 2, 'sauvegarde complète : règles récurrentes incluses');
var RS3 = C.Storage.memory();
ok(new C.Backup({ recurring: RS3 }).importText(txR).ok && RS3.read().rules.length === 2, 'restauration des règles récurrentes');

/* Tableau de bord : budgets par catégorie, année, patrimoine net */
var DN = new Date(2026, 11, 20);   // 20 décembre 2026
var dl = new C.Ledger(C.Storage.memory(), DN); dl.clearExamples();
var da = dl.addAccount('Courant', 100000).account, db = dl.addAccount('Épargne', 50000).account;
dl.addItem({ type: 'income', date: '2026-11-25', amount: 300000, accountId: da.id, category: 'Salaire', label: 's' });
dl.addItem({ type: 'expense', date: '2026-11-03', amount: 40000, accountId: da.id, category: 'Courses', label: 'c1' });
dl.addItem({ type: 'expense', date: '2026-12-02', amount: 35000, accountId: da.id, category: 'Courses', label: 'c2' });
dl.addItem({ type: 'expense', date: '2026-12-10', amount: 12000, accountId: da.id, category: 'Loisirs', label: 'l' });
dl.addItem({ type: 'transfer', date: '2026-12-11', amount: 20000, accountId: da.id, toAccountId: db.id, label: 'virement' });
dl.addItem({ type: 'expense', date: '2025-06-01', amount: 5000, accountId: da.id, category: 'Santé', label: 'vieux' });

/* Groupes de dépenses */
(function () {
  var Lg = new C.Ledger(C.Storage.memory(), new Date(2026, 11, 20)); Lg.clearExamples();
  var ac = Lg.addAccount('Courant', 100000).account;
  var g = Lg.addGroup('Voyage Espagne').group;
  ok(Lg.addGroup('voyage espagne').error === 'group-duplicate' && Lg.addGroup('  ').error === 'group-empty', 'groupe : nom obligatoire et unique');
  var a = Lg.addItem({ type: 'expense', date: '2026-11-29', amount: 30000, accountId: ac.id, category: 'Transport', label: 'Hôtel', groupId: g.id }).item;
  var b = Lg.addItem({ type: 'expense', date: '2026-12-02', amount: 12000, accountId: ac.id, category: 'Loisirs', label: 'Musée', groupId: g.id }).item;
  var c = Lg.addItem({ type: 'expense', date: '2026-12-03', amount: 5000, accountId: ac.id, category: 'Courses', label: 'Pain' }).item;
  ok(Lg.groupItems(g.id).length === 2 && !c.groupId, 'groupe : réunit des dépenses');
  ok(Lg.summary('2026-12').expense === 17000 && Lg.summary('2026-11').expense === 30000 && Lg.summary('2026-12').byCategory.length === 2, 'groupe : chaque dépense garde son mois et sa catégorie');
  ok(Lg.addItem({ type: 'expense', date: '2026-12-03', amount: 100, accountId: ac.id, groupId: 'inconnu' }).error === 'no-group' && !Lg.addItem({ type: 'income', date: '2026-12-03', amount: 100, accountId: ac.id, groupId: g.id }).item.groupId, 'groupe : réservé aux dépenses, groupe inconnu refusé');
  ok(Lg.updateItem(c.id, { date: c.date, amount: c.amount, accountId: ac.id, category: 'Courses', label: 'Pain', groupId: g.id }).ok && Lg.groupItems(g.id).length === 3, 'groupe : ajouter une dépense existante');
  ok(Lg.updateItem(c.id, { date: c.date, amount: c.amount, accountId: ac.id, category: 'Courses', label: 'Pain', groupId: '' }).ok && Lg.groupItems(g.id).length === 2, 'groupe : en retirer une dépense');
  ok(Lg.renameGroup(g.id, 'Espagne 2026').ok && Lg.group(g.id).name === 'Espagne 2026', 'groupe : renommer');
  var back = new C.Ledger(C.Storage.memory(), new Date(2026, 11, 20));
  ok(back.importJSON(Lg.exportJSON()).ok && back.groups().length === 1 && back.groupItems(back.groups()[0].id).length === 2, 'groupe : conservé dans la sauvegarde');
  Lg.removeGroup(g.id);
  ok(Lg.groups().length === 0 && Lg.items().every(function (x) { return !x.groupId; }) && Lg.summary('2026-12').expense === 17000, 'groupe : dissoudre garde les dépenses');
})();

/* Remboursement d'un groupe de dépenses */
(function () {
  var Lq = new C.Ledger(C.Storage.memory(), new Date(2026, 11, 20)); Lq.clearExamples();
  var ac = Lq.addAccount('Courant', 100000).account;
  var g = Lq.addGroup('Voyage').group;
  var a = Lq.addItem({ type: 'expense', date: '2026-11-28', amount: 30000, accountId: ac.id, category: 'Transport', label: 'Hôtel', groupId: g.id }).item;
  var b = Lq.addItem({ type: 'expense', date: '2026-12-02', amount: 10000, accountId: ac.id, category: 'Loisirs', label: 'Musée', groupId: g.id }).item;
  var r = Lq.addItem({ type: 'income', date: '2026-12-10', amount: 10000, accountId: ac.id, category: 'Remboursement', label: 'Assurance', refundOf: 'g:' + g.id });
  ok(r.ok && Lq.isLinkedRefund(r.item) && Lq.refundLabel(r.item) === 'Voyage', 'remboursement de groupe : accepté');
  ok(Lq.netAmount(a) === 22500 && Lq.netAmount(b) === 7500 && Lq.refundedAmount(a.id) === 7500, 'remboursement de groupe : réparti au prorata des dépenses');
  ok(Lq.summary('2026-11').expense === 22500 && Lq.summary('2026-12').expense === 7500 && Lq.summary('2026-12').income === 0, 'remboursement de groupe : chaque mois et chaque catégorie');
  ok(Lq.refundable('g:' + g.id) === 30000 && Lq.addItem({ type: 'income', date: '2026-12-11', amount: 30001, accountId: ac.id, refundOf: 'g:' + g.id }).error === 'refund-too-big', 'remboursement de groupe : pas plus que le total');
  var odd = Lq.addItem({ type: 'income', date: '2026-12-12', amount: 1, accountId: ac.id, category: 'Remboursement', label: 'cent', refundOf: 'g:' + g.id }).item;
  ok(Lq.netAmount(a) + Lq.netAmount(b) === 40000 - 10001, 'remboursement de groupe : les centimes tombent juste');
  var back = new C.Ledger(C.Storage.memory(), new Date(2026, 11, 20));
  ok(back.importJSON(Lq.exportJSON()).ok && back.summary('2026-11').expense === Lq.summary('2026-11').expense && back.items().filter(function (x) { return back.isLinkedRefund(x); }).length === 2, 'remboursement de groupe : conservé dans la sauvegarde');
  Lq.removeGroup(g.id);
  ok(Lq.summary('2026-12').income === 10001 && Lq.summary('2026-11').expense === 30000, 'remboursement de groupe : si le groupe est dissous, il redevient un revenu');
})();

/* Remboursements liés à une dépense */
(function () {
  var Lr = new C.Ledger(C.Storage.memory(), new Date(2026, 11, 20)); Lr.clearExamples();
  var ac = Lr.addAccount('Courant', 100000).account;
  var ex = Lr.addItem({ type: 'expense', date: '2026-11-10', amount: 10000, accountId: ac.id, category: 'Santé', label: 'Dentiste' }).item;
  var bal0 = Lr.balance(ac.id);
  var rf = Lr.addItem({ type: 'income', date: '2026-12-05', amount: 6000, accountId: ac.id, category: 'Remboursement', label: 'Mutuelle', refundOf: ex.id });
  ok(rf.ok && Lr.isLinkedRefund(rf.item), 'remboursement : lié à la dépense');
  ok(Lr.balance(ac.id) === bal0 + 6000, 'remboursement : le solde du compte augmente bien');
  var nov = Lr.summary('2026-11'), dec = Lr.summary('2026-12');
  ok(nov.expense === 4000 && nov.byCategory[0].amount === 4000 && nov.refunded === 6000, 'remboursement : déduit dans le mois et la catégorie de la dépense');
  ok(dec.income === 0 && dec.expense === 0, 'remboursement : plus compté comme revenu');
  ok(Lr.accountStats('2026-12').list[0].monthIncome === 0 && Lr.accountStats('2026-11').list[0].monthExpense === 4000, 'remboursement : aussi dans les comptes');
  ok(Lr.addItem({ type: 'income', date: '2026-12-06', amount: 5000, accountId: ac.id, category: 'Remboursement', label: 'x', refundOf: ex.id }).error === 'refund-too-big', 'remboursement : pas plus que ce qu\'il reste');
  ok(Lr.addItem({ type: 'income', date: '2026-12-06', amount: 1000, accountId: ac.id, label: 'x', refundOf: 'nimporte' }).error === 'refund-target', 'remboursement : dépense inconnue refusée');
  ok(Lr.refundable(ex.id) === 4000 && Lr.updateItem(ex.id, { date: '2026-11-10', amount: 5000, accountId: ac.id, category: 'Santé', label: 'Dentiste' }).error === 'below-refunds', 'remboursement : une dépense ne descend pas sous ses remboursements');
  var fut = Lr.addItem({ type: 'income', date: '2026-12-28', amount: 4000, accountId: ac.id, category: 'Remboursement', label: 'Reste', refundOf: ex.id }).item;
  ok(Lr.summary('2026-11').expense === 4000, 'remboursement à venir : rien ne change avant sa date');
  var Lx2 = new C.Ledger(C.Storage.memory(), new Date(2026, 11, 30));
  var back = new C.Ledger(C.Storage.memory(), new Date(2026, 11, 20));
  ok(back.importJSON(Lr.exportJSON()).ok && back.summary('2026-11').expense === 4000 && back.items().filter(function (x) { return back.isLinkedRefund(x); }).length === 2, 'remboursement : conservé dans la sauvegarde');
  Lr.removeItem(ex.id);
  ok(Lr.items().every(function (x) { return !Lr.isLinkedRefund(x); }) && Lr.summary('2026-12').income === 6000, 'remboursement : si la dépense disparaît, il redevient un revenu');
})();

/* Variation par catégorie d'un mois à l'autre */
(function () {
  var sm = dl.summary('2026-12');
  var courses = sm.byCategory.filter(function (c) { return c.category === 'Courses'; })[0];
  var loisirs = sm.byCategory.filter(function (c) { return c.category === 'Loisirs'; })[0];
  ok(courses.previous === 40000 && courses.change === -12, 'catégorie : baisse en montant par rapport au mois précédent (350 € contre 400 €)');
  ok(loisirs.previous === 0 && loisirs.change === null, 'catégorie : « nouveau » si rien le mois précédent');
})();

/* Récapitulatif d'un compte */
(function () {
  var AR = new C.AccountReport(dl, DN);
  var r = AR.report(da.id, { from: '2026-12-01', to: '2026-12-31' });   // 'to' ramené à aujourd'hui (20 déc.)
  ok(r.to === '2026-12-20' && r.byDay && r.points.length === 20, 'compte : période limitée à aujourd\'hui, jour par jour');
  ok(r.income === 0 && r.expense === 47000 && r.other === -20000 && r.net === -67000, 'compte : revenus, dépenses, autres mouvements du mois');
  ok(r.opening === 100000 - 5000 + 300000 - 40000 && r.closing === r.opening - 67000 && r.points[19].cumul === r.closing, 'compte : solde de départ et d\'arrivée, courbe qui finit au solde');
  ok(r.closing === dl.balance(da.id), 'compte : solde d\'arrivée = solde du compte');
  var rt = AR.report(da.id, { from: '2026-12-01', to: '2026-12-31', transfers: false });
  ok(rt.other === 0 && rt.net === -47000 && rt.filtered && rt.points[19].cumul === -47000 && rt.closing === r.closing, 'compte : sans transferts, le total ne les compte pas (mais le solde reste vrai)');
  var rc = AR.report(da.id, { from: '2026-12-01', to: '2026-12-31', categories: ['Loisirs'] });
  ok(rc.expense === 12000 && rc.count === 1 && rc.byCategory.length === 1, 'compte : une seule catégorie');
  var ry = AR.report(da.id, { from: '2026-01-01', to: '2026-12-31' });
  ok(!ry.byDay && ry.points.length === 12 && ry.income === 300000 && ry.expense === 87000, 'compte : année, mois par mois');
  var rb = AR.report(db.id, { from: '2026-12-01', to: '2026-12-31' });
  ok(rb.other === 20000 && rb.income === 0 && rb.closing === 70000, 'compte : le transfert entre sur l\'autre compte');
  ok(AR.categories(da.id).indexOf('Transfert') >= 0 && AR.firstDate(da.id) === '2025-06-01', 'compte : catégories et première date');
})();
var dh = new C.Holdings(C.Storage.memory(), DN); var dp = dh.addHolding('Pension').holding;
dh.addEntry({ holdingId: dp.id, type: 'deposit', date: '2026-09-15', amount: 100000 });
dh.addEntry({ holdingId: dp.id, type: 'value', date: '2026-12-15', amount: 110000 });
var dbud = new C.Budgets(C.Storage.memory());
var DB = new C.Dashboard(dl, dh, dbud, DN);
var nw = DB.netWorth();
ok(nw.accounts === 100000 + 50000 + 300000 - 40000 - 35000 - 12000 - 5000 && nw.placements === 110000 && nw.total === nw.accounts + nw.placements, 'patrimoine net = comptes (virements neutres) + placements : ' + nw.total);
ok(DB.netWorth('2026-10-31').accounts === 150000 - 5000, 'patrimoine à une date passée (octobre)');
ok(DB.yearEndDate(2026) === '2026-12-20' && DB.yearEndDate(2025) === '2025-12-31' && DB.yearEndDate(2027) === '2026-12-20', 'tableau de bord : date de référence d\'une année');
ok(DB.netWorth(DB.yearEndDate(2025)).total === 0 + DB.netWorth('2025-12-31').total, 'tableau de bord : patrimoine à la fin d\'une année passée');
var nws = DB.netWorthSeries(3);
ok(nws.length === 3 && nws[0].month === '2026-10' && nws[2].month === '2026-12' && nws[2].date === '2026-12-20' && nws[1].date === '2026-11-30', 'évolution sur 3 mois, le mois en cours s\'arrête à aujourd\'hui');
ok(nws[2].total === nw.total, 'le dernier point = le patrimoine d\'aujourd\'hui');
var yr = DB.year(2026);
ok(yr.income === 300000 && yr.expense === 40000 + 35000 + 12000 && yr.net === 300000 - 87000, 'année 2026 : revenus, dépenses, solde');
ok(yr.months.length === 12 && yr.months[10].income === 300000 && yr.months[11].expense === 47000, '12 mois détaillés');
ok(yr.byCategory[0].category === 'Courses' && yr.byCategory[0].amount === 75000, 'catégorie la plus chère de l\'année : Courses');
ok(near(yr.savingRate, 213000 / 300000), 'taux d\'épargne');
ok(yr.avgExpense === Math.round(87000 / 2), 'dépense moyenne = sur les mois qui ont de l\'activité jusqu\'à aujourd\'hui : ' + yr.avgExpense);
ok(DB.year(2024).savingRate === null && DB.year(2024).expense === 0, 'année vide : pas de taux d\'épargne');
ok(DB.years().join() === '2026,2025', 'années proposées : 2026, 2025');
ok(dbud.setLimit('Courses', 40000).ok && dbud.setLimit('Loisirs', 12000).ok && dbud.setLimit('Transport', 5000).ok, 'trois budgets créés');
ok(dbud.setLimit('Courses', 0).error === 'invalid-amount' && dbud.setLimit(' ', 100).error === 'cat-empty', 'budgets invalides refusés');
var bs = DB.budgetStatus('2026-12');
ok(bs[0].category === 'Loisirs' && bs[0].status === 'warn' && bs[0].percent === 100 && bs[0].remaining === 0, 'Loisirs : 100 % exactement = à surveiller, pas dépassé');
var bc = bs.filter(function (b) { return b.category === 'Courses'; })[0];
ok(bc.spent === 35000 && bc.percent === 88 && bc.status === 'warn' && bc.remaining === 5000, 'Courses : 350 € sur 400 € = 88 %, à surveiller');
ok(bs.filter(function (b) { return b.category === 'Transport'; })[0].status === 'ok', 'Transport : rien dépensé, tout va bien');
dl.addItem({ type: 'expense', date: '2026-12-12', amount: 6000, accountId: da.id, category: 'Courses', label: 'c3' });
var bc2 = DB.budgetStatus('2026-12').filter(function (b) { return b.category === 'Courses'; })[0];
ok(bc2.status === 'over' && bc2.overBy === 1000 && DB.alerts('2026-12').length === 2, 'Courses dépassé de 10 € : 2 alertes (Courses, Loisirs)');
ok(DB.alerts('2026-11').length === 1 && DB.alerts('2026-11')[0].category === 'Courses', 'novembre : Courses à 100 %, une seule alerte');
dbud.rename('Courses', 'Alimentation');
ok(dbud.limit('Alimentation') === 40000 && dbud.limit('Courses') === 0, 'renommer une catégorie : son budget la suit');
ok(DB.budgetStatus('2026-12').filter(function (b) { return b.category === 'Alimentation'; })[0].orphan === true, 'budget d\'une catégorie qui n\'existe plus : repéré');
ok(dbud.remove('Alimentation') && !dbud.remove('Alimentation') && dbud.list().length === 2, 'suppression d\'un budget');
var dbs = C.Storage.memory(); var dbud2 = new C.Budgets(dbs); dbud2.setLimit('Loisirs', 12345);
ok(new C.Budgets(dbs).limit('Loisirs') === 12345, 'les budgets sont conservés après rechargement');
var dbs3 = C.Storage.memory(); dbs3.write({ limits: { Courses: 5000, Faux: -4, Autre: 'x', '': 100 } });
ok(new C.Budgets(dbs3).list().length === 1, 'données abîmées : seules les valeurs correctes sont gardées');
var txB = new C.Backup({ budgets: dbs }, DN).exportText();
var dbs4 = C.Storage.memory();
ok(JSON.parse(txB).data.budgets.limits.Loisirs === 12345 && new C.Backup({ budgets: dbs4 }).importText(txB).ok && dbs4.read().limits.Loisirs === 12345, 'sauvegarde complète : budgets inclus et restaurés');

/* Import d'un relevé de banque (CSV) */
var CI = C.CsvImport;
ok(CI.parseAmount('-1.234,56') === -123456 && CI.parseAmount('1 234,56') === 123456 && CI.parseAmount('+12,50') === 1250 && CI.parseAmount('1234.56') === 123456 && CI.parseAmount('12,50-') === -1250 && CI.parseAmount('(8,00)') === -800 && CI.parseAmount('1.234') === 123400 && CI.parseAmount('-0,5') === -50 && CI.parseAmount('EUR 3,10') === 310 && CI.parseAmount('abc') === null && CI.parseAmount('') === null, 'montants : formats belges et autres');
ok(CI.parseDate('05/12/2026') === '2026-12-05' && CI.parseDate('5-1-26') === '2026-01-05' && CI.parseDate('2026-12-05') === '2026-12-05' && CI.parseDate('31.02.2026') === '' && CI.parseDate('texte') === '', 'dates : jj/mm/aaaa, aaaa-mm-jj, jj.mm.aa ; dates impossibles refusées');
var kbc = '\uFEFFNuméro de compte;Nom de la rubrique;Numéro d\'extrait;Date;Nom de la contrepartie;Adresse;Numéro de compte de la contrepartie;Communication;Montant;Devise\n' +
  'BE12 3456;Compte courant;12;02/12/2026;DELHAIZE LE LION BRUXELLES;Rue 1;;ACHAT 1234;-45,60;EUR\n' +
  'BE12 3456;Compte courant;12;03/12/2026;EMPLOYEUR SA;Rue 2;BE99;Salaire décembre;2.450,00;EUR\n' +
  'BE12 3456;Compte courant;12;03/12/2026;"Café ""Chez Jo""; Namur";;;Boisson;-12,00;EUR\n';
var pk = CI.parse(kbc), dk = CI.detect(pk.rows);
ok(pk.delimiter === ';' && pk.rows.length === 4 && pk.rows[3][4] === 'Café "Chez Jo"; Namur', 'lecture : séparateur ; guillemets et BOM gérés');
ok(dk.headerRow === 0 && dk.columns.date === 3 && dk.columns.amount === 8 && dk.columns.label === 4 && dk.columns.label2 === 7, 'KBC : colonnes reconnues d\'après les titres');
var rk = CI.read(pk.rows, Object.assign({ headerRow: dk.headerRow, invert: false }, dk.columns));
ok(rk.items.length === 3 && rk.items[0].amount === -4560 && rk.items[1].amount === 245000 && rk.items[0].label === 'DELHAIZE LE LION BRUXELLES · ACHAT 1234' && rk.rejected === 0, 'lecture des opérations : montants signés et libellés');
var ing = 'Numéro de compte;Nom du compte;Compte partie adverse;N° de transaction;Date comptable;Date valeur;Montant;Devise;Communications\nBE1;X;BE2;1;04/12/2026;05/12/2026;-9,99;EUR;NETFLIX.COM\n';
var di = CI.detect(CI.parse(ing).rows);
ok(di.columns.date === 4 && di.columns.amount === 6 && di.columns.label2 === 8 || di.columns.label === 8, 'ING : date comptable (pas la date valeur) et montant');
var fortis = 'Numéro de séquence,Date d\'exécution,Date valeur,Montant,Devise du compte,Détails,Numéro de compte\n2026-0001,06/12/2026,06/12/2026,"-1 250,00",EUR,VIREMENT LOYER,BE3\n';
var df = CI.detect(CI.parse(fortis).rows), rf = CI.read(CI.parse(fortis).rows, Object.assign({ headerRow: df.headerRow }, df.columns));
ok(CI.parse(fortis).delimiter === ',' && rf.items.length === 1 && rf.items[0].amount === -125000 && rf.items[0].date === '2026-12-06', 'Fortis : séparateur virgule, montant entre guillemets');
var split = 'Date;Libellé;Débit;Crédit\n01/12/2026;Courses;50,00;\n02/12/2026;Remboursement;;20,00\nn’importe quoi;x;;\n';
var ds = CI.detect(CI.parse(split).rows), rs = CI.read(CI.parse(split).rows, Object.assign({ headerRow: ds.headerRow }, ds.columns));
ok(rs.items.length === 2 && rs.items[0].amount === -5000 && rs.items[1].amount === 2000 && rs.rejected === 1, 'colonnes Débit / Crédit séparées ; ligne illisible ignorée et comptée');
var rinv = CI.read(CI.parse(split).rows, Object.assign({ headerRow: ds.headerRow, invert: true }, ds.columns));
ok(rinv.items[0].amount === 5000, 'signes inversés à la demande');
var nohead = '01/12/2026;COLRUYT GENT;-23,40\n02/12/2026;SALAIRE;1500,00\n03/12/2026;SHELL;-60,00\n';
var dn = CI.detect(CI.parse(nohead).rows);
ok(dn.headerRow === -1 && dn.columns.date === 0 && dn.columns.amount === 2 && dn.columns.label === 1, 'sans titres : colonnes devinées d\'après le contenu');
/* Catégories et doublons */
var il = new C.Ledger(C.Storage.memory(), new Date(2026, 11, 20)); il.clearExamples();
var ia = il.addAccount('Courant', 0).account, ib = il.addAccount('Autre', 0).account;
il.addItem({ type: 'expense', date: '2026-12-02', amount: 4560, accountId: ia.id, category: 'Courses', label: 'DELHAIZE LE LION BRUXELLES · ACHAT 1234' });
il.addItem({ type: 'expense', date: '2026-12-03', amount: 1200, accountId: ia.id, category: 'Loisirs', label: 'bière entre amis' });
il.addItem({ type: 'expense', date: '2026-12-09', amount: 3000, accountId: ia.id, category: 'Santé', label: 'MA PHARMACIE VERTE' });
var cats = { expense: il.categories('expense'), income: il.categories('income') };
var prep = CI.prepare(rk.items, il.items(), ia.id, cats);
ok(prep[0].dup === 'same' && prep[1].dup === '' && prep[2].dup === 'maybe', 'doublons : identique / même date + montant (saisie à la main ?) / nouvelle');
ok(prep[1].type === 'income' && prep[1].category === 'Salaire', 'un montant positif est un revenu ; « salaire » → catégorie Salaire');
var prepB = CI.prepare(rk.items, il.items(), ib.id, cats);
ok(prepB.every(function (p) { return p.dup === ''; }), 'les doublons se cherchent sur le compte choisi seulement');
var twice = CI.prepare([{ date: '2026-12-02', amount: -4560, label: 'DELHAIZE LE LION BRUXELLES · ACHAT 1234', line: 2 }, { date: '2026-12-02', amount: -4560, label: 'DELHAIZE LE LION BRUXELLES · ACHAT 1234', line: 3 }], il.items(), ia.id, cats);
ok(twice[0].dup === 'same' && twice[1].dup === '', 'deux achats identiques le même jour : un seul est un doublon');
var g = CI.prepare([{ date: '2026-12-10', amount: -999, label: 'NETFLIX.COM', line: 1 }, { date: '2026-12-10', amount: -2000, label: 'TOTAL STATION SHELL', line: 2 }, { date: '2026-12-10', amount: -500, label: 'MACHIN INCONNU', line: 3 }, { date: '2026-12-11', amount: -2500, label: 'MA PHARMACIE VERTE · FACTURE 77', line: 4 }], il.items(), ia.id, cats);
ok(g[0].category === 'Abonnements' && g[1].category === 'Transport' && g[2].category === 'Autre', 'catégories devinées par mots-clés, « Autre » par défaut');
ok(g[3].category === 'Santé', 'catégorie apprise : même commerçant que dans le carnet');
var imp = il.addMany(prep.filter(function (p) { return !p.dup; }).map(function (p) { return { type: p.type, date: p.date, amount: p.amount, accountId: ia.id, category: p.category, label: p.label }; }).concat([{ type: 'expense', date: '', amount: 5, accountId: ia.id }]));
ok(imp.added.length === 1 && imp.skipped === 1 && il.items().length === 4, 'addMany : ajoute les lignes valides, ignore les autres');
ok(il.removeMany(imp.added.map(function (x) { return x.id; })) === 1 && il.items().length === 3, 'removeMany : annule un import');

/* Application installable : la liste des fichiers gardés hors ligne (sw.js) doit correspondre à index.html */
var htmlTxt = fs.readFileSync(path.join(root, '..', 'index.html'), 'utf8'), swTxt = fs.readFileSync(path.join(root, '..', 'sw.js'), 'utf8');
var used = [].concat(htmlTxt.match(/<script src="([^"]+)"/g) || [], htmlTxt.match(/<link rel="stylesheet" href="(css\/[^"]+)"/g) || []).map(function (t) { return /(?:src|href)="([^"]+)"/.exec(t)[1]; });
var listed = (/var ASSETS = \[([\s\S]*?)\];/.exec(swTxt)[1].match(/'[^']+'/g) || []).map(function (t) { return t.slice(1, -1); });
var missing = used.filter(function (f) { return listed.indexOf(f) < 0; }), extra = listed.filter(function (f) { return f !== './' && used.indexOf(f) < 0 && !/^(index\.html|manifest\.webmanifest|icons\/)/.test(f); });
ok(used.length > 30 && !missing.length && !extra.length, 'sw.js garde exactement les fichiers de index.html' + (missing.length ? ' ; manquants : ' + missing.join(', ') : '') + (extra.length ? ' ; en trop : ' + extra.join(', ') : ''));
var mf = JSON.parse(fs.readFileSync(path.join(root, '..', 'manifest.webmanifest'), 'utf8'));
ok(mf.start_url === './' && mf.display === 'standalone' && mf.icons.every(function (i) { return fs.existsSync(path.join(root, '..', i.src)); }) && listed.indexOf('manifest.webmanifest') >= 0, 'manifeste : démarrage relatif, plein écran, icônes présentes');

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
var shownA = K.summary('2025-03-10', true);
ok(shownA.list.length === 1 && shownA.list[0].holding.id === 'a' && shownA.total.value === K.summary('2025-03-10').list.filter(function (x) { return x.holding.id === 'a'; })[0].position.value, 'total « affichés seulement » : le placement masqué n\'est pas compté');
ok(K.summary('2025-03-10').list.length === 2, 'sans l\'option, tous les placements sont comptés');
var sim = K.forSimulation('2025-03-10');
ok(sim.length === 2 && sim[0].id === 'a' && typeof sim[0].value === 'number' && sim[0].monthly >= 0, 'pour la simulation : valeur, rendement et versement mensuel moyen de chaque placement');
var PF = new C.Portfolio(C.Storage.memory());
var nBefore = PF.placements().length;
var imp = PF.importPlacements([{ name: 'Réel A', capital: 1234.567, monthly: 50, rate: 7.123 }, { name: 'Réel B', capital: 10, monthly: 0, rate: null }, { name: 'Réel C', capital: 5, monthly: 5, rate: -3 }]);
var pl = PF.placements();
ok(imp.added === 3 && pl.length === nBefore + 3 && pl[nBefore].capital === 1234.57 && pl[nBefore].rate === 7.12 && pl[nBefore + 1].rate === 5 && pl[nBefore + 2].rate === 0, 'import dans la simulation : arrondi, rendement par défaut, négatif ramené à 0');
var imp2 = PF.importPlacements([1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return { name: 'X' + n, capital: n, monthly: 0, rate: 1 }; }));
ok(PF.placements().length === 8 && imp2.skipped === 9 - imp2.added && imp2.skipped > 0, 'import : 8 placements au plus, le reste est signalé');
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

/* ---------- Synchronisation entre appareils (chiffrement + faux serveur) ---------- */
function fakeServer() {
  var users = {}, rows = {}, tokens = {}, n = 0, log = [];
  function res(status, data) { return Promise.resolve({ status: status, text: function () { return Promise.resolve(data === undefined ? '' : JSON.stringify(data)); } }); }
  function fetchFn(url, o) {
    var path = url.replace('https://fake.test', ''), body = o.body ? JSON.parse(o.body) : null, auth = (o.headers.Authorization || '').replace('Bearer ', '');
    log.push(o.method + ' ' + path);
    if (path.indexOf('/auth/v1/signup') === 0) {
      if (users[body.email]) return res(422, { error_code: 'user_already_exists' });
      users[body.email] = { id: 'u' + (++n), pw: body.password };
      return res(200, { id: users[body.email].id });                          // sans session : confirmation demandée
    }
    if (path.indexOf('/auth/v1/token?grant_type=password') === 0) {
      var u = users[body.email];
      if (!u || u.pw !== body.password) return res(400, { error_code: 'invalid_credentials' });
      var t = 't' + (++n); tokens[t] = u.id;
      return res(200, { access_token: t, refresh_token: 'r-' + u.id, expires_in: 3600, user: { id: u.id } });
    }
    if (path.indexOf('/auth/v1/token?grant_type=refresh_token') === 0) {
      var uid = body.refresh_token.slice(2), t2 = 't' + (++n); tokens[t2] = uid;
      return res(200, { access_token: t2, refresh_token: body.refresh_token, expires_in: 3600, user: { id: uid } });
    }
    var uid2 = tokens[auth];
    if (!uid2) return res(401, { message: 'JWT' });
    if (o.method === 'GET') return res(200, rows[uid2] ? [rows[uid2]] : []);
    if (o.method === 'POST') { if (rows[uid2]) return res(409, {}); rows[uid2] = { revision: body.revision, blob: body.blob, updated_at: 'x' }; return res(201, [rows[uid2]]); }
    if (o.method === 'PATCH') {
      var rev = Number(path.split('revision=eq.')[1]);
      if (!rows[uid2] || rows[uid2].revision !== rev) return res(200, []);
      rows[uid2] = { revision: body.revision, blob: body.blob, updated_at: body.updated_at };
      return res(200, [rows[uid2]]);
    }
    return res(500, {});
  }
  /* Décompte partagé : groupes, membres (2 au plus), lignes ; seuls les membres y accèdent (comme les règles du service). */
  var groups = {}, members = {}, gentries = {}, gn = 0;
  function groupFetch(url, o) {
    var path = url.replace('https://fake.test', ''), body = o.body ? JSON.parse(o.body) : null, auth = (o.headers.Authorization || '').replace('Bearer ', '');
    var isGroup = path.indexOf('/rest/v1/rpc/carnet_') === 0 || path.indexOf('/rest/v1/carnet_group_entries') === 0;
    if (!isGroup) return fetchFn(url, o);
    log.push(o.method + ' ' + path.split('?')[0]);
    var uid = tokens[auth];
    if (!uid) return res(401, { message: 'JWT' });
    if (path.indexOf('/rpc/carnet_create_group') >= 0) {
      var id = 'g' + (++gn), code = 'CODE' + String(gn).padStart(14, '0');
      groups[id] = { id: id, code: code, check: body.p_check }; members[id] = [{ user: uid, side: 'a' }]; gentries[id] = {};
      return res(200, { group_id: id, invite_code: code, side: 'a' });
    }
    if (path.indexOf('/rpc/carnet_join_group') >= 0) {
      var g = Object.keys(groups).map(function (k) { return groups[k]; }).filter(function (x) { return x.code === body.p_code; })[0];
      if (!g) return res(400, { message: 'carnet:invalid_code' });
      var mine = members[g.id].filter(function (m) { return m.user === uid; })[0];
      if (!mine) { if (members[g.id].length >= 2) return res(400, { message: 'carnet:full' }); mine = { user: uid, side: 'b' }; members[g.id].push(mine); }
      return res(200, { group_id: g.id, side: mine.side, check: g.check });
    }
    var gid = (path.match(/group_id=eq\.([A-Za-z0-9_-]+)/) || [])[1];
    var isMember = !!gid && members[gid] && members[gid].some(function (m) { return m.user === uid; });
    if (o.method === 'GET') {
      if (!isMember) return res(200, []);                                     // règle de sécurité : rien de visible pour un non-membre
      var off = Number((path.match(/offset=(\d+)/) || [0, 0])[1]);
      var all = Object.keys(gentries[gid]).sort().map(function (k) { return { entry_id: k, blob: gentries[gid][k].blob, deleted: gentries[gid][k].deleted }; });
      return res(200, all.slice(off, off + 1000));
    }
    if (o.method === 'POST') {
      if (!body.every(function (r) { return members[r.group_id] && members[r.group_id].some(function (m) { return m.user === uid; }); })) return res(403, { code: '42501' });
      body.forEach(function (r) { if (!gentries[r.group_id][r.entry_id]) gentries[r.group_id][r.entry_id] = { blob: r.blob, deleted: false }; });
      return res(201);
    }
    if (o.method === 'PATCH') {
      if (!isMember) return res(200);
      var ids = decodeURIComponent((path.match(/entry_id=in\.\(([^)]*)\)/) || [0, ''])[1]).split(',');
      ids.forEach(function (i) { if (gentries[gid][i]) gentries[gid][i] = { blob: '', deleted: true }; });
      return res(204);
    }
    return res(500, {});
  }
  return { fetch: groupFetch, rows: rows, log: log, groups: groups, members: members, gentries: gentries };
}
function device() {
  var st = { ledger: C.Storage.memory(), simulation: C.Storage.memory(), portfolio: C.Storage.memory(), holdings: C.Storage.memory(), shared: C.Storage.memory() };
  var d = { st: st, shared: new C.Shared(st.shared, NOW), holdings: new C.Holdings(st.holdings, NOW), ledger: new C.Ledger(st.ledger, NOW) };
  d.backup = new C.Backup(st, NOW);
  d.state = C.Storage.memory();
  d.make = function (server) { d.sync = new C.Sync(d.state, d.backup, C.Vault, server.fetch, function () { return 1700000000000; }); return d.sync; };
  return d;
}
var SYNC_KEY = 'a'.repeat(30), PASS = 'phrase secrete 1';

(async function () {
  var enc = await C.Vault.encrypt('Bonjour, données 123 €', PASS);
  var env = JSON.parse(enc.text);
  ok(enc.ok && env.v === 1 && env.iter === C.Vault.ITERATIONS && enc.text.indexOf('Bonjour') < 0, 'coffre : le texte chiffré ne contient pas le texte clair');
  var dec = await C.Vault.decrypt(enc.text, PASS);
  ok(dec.ok && dec.text === 'Bonjour, données 123 €', 'coffre : déchiffrement avec la bonne phrase');
  ok((await C.Vault.decrypt(enc.text, 'mauvaise phrase')).error === 'bad-passphrase', 'coffre : mauvaise phrase refusée');
  ok((await C.Vault.decrypt('pas du json', PASS)).error === 'format' && (await C.Vault.encrypt('x', '')).error === 'empty-passphrase', 'coffre : texte illisible et phrase vide refusés');
  var enc2 = await C.Vault.encrypt('Bonjour, données 123 €', PASS);
  ok(enc2.text !== enc.text, 'coffre : deux chiffrements du même texte sont différents (sel et IV aléatoires)');

  var srv = fakeServer();
  var A = device(), sa = A.make(srv);
  ok(!sa.info().configured && (await sa.sync()).status === 'not-connected', 'sync : non configurée');
  ok(sa.configure('http://exemple.com', SYNC_KEY).error === 'invalid-url' && sa.configure('https://fake.test', 'court').error === 'invalid-key', 'sync : adresse et clé vérifiées');
  ok(sa.configure('https://fake.test/', SYNC_KEY).ok && sa.info().url === 'https://fake.test', 'sync : configurée');
  ok((await sa.signIn('pasunmail', 'motdepasse1')).error === 'invalid-email' && (await sa.signIn('a@b.be', 'court')).error === 'short-password', 'sync : e-mail et mot de passe vérifiés');
  ok((await sa.signUp('a@b.be', 'motdepasse1')).needsConfirmation === true, 'sync : compte créé (confirmation demandée par le service)');
  ok((await sa.signIn('a@b.be', 'mauvais-mdp')).error === 'invalid-credentials', 'sync : mauvais mot de passe refusé');
  ok((await sa.signIn('a@b.be', 'motdepasse1')).ok && sa.info().signedIn, 'sync : connexion');
  ok((await sa.sync()).status === 'need-passphrase' && sa.setPassphrase('court').error === 'short-passphrase', 'sync : la phrase secrète est exigée (8 caractères au moins)');
  sa.setPassphrase(PASS, false);
  var p = A.shared.addPerson('Anna').person;
  var r1 = await sa.sync();
  ok(r1.status === 'pushed' && r1.revision === 1 && !sa.info().dirty, 'sync : premier envoi, révision 1');
  var stored = Object.keys(srv.rows).map(function (k) { return srv.rows[k].blob; })[0];
  ok(stored.indexOf('Anna') < 0 && stored.indexOf('people') < 0, 'le service ne reçoit que du texte chiffré (ni nom ni structure lisibles)');
  ok((await sa.sync()).status === 'uptodate', 'sync : rien à faire quand tout est à jour');

  /* second appareil, même compte */
  var B = device(), sb = B.make(srv);
  sb.configure('https://fake.test', SYNC_KEY); await sb.signIn('a@b.be', 'motdepasse1'); sb.setPassphrase(PASS, false);
  var rb = await sb.sync();
  ok(rb.status === 'conflict', 'second appareil neuf : les deux côtés ont des données, c\'est à vous de choisir');
  var wrong = device(), sw = wrong.make(srv);
  sw.configure('https://fake.test', SYNC_KEY); await sw.signIn('a@b.be', 'motdepasse1'); sw.setPassphrase('autre phrase 99', false);
  ok((await sw.resolve('cloud')).error === 'bad-passphrase' && wrong.shared.people().length === 0, 'mauvaise phrase secrète : rien n\'est repris');
  ok((await sb.resolve('cloud')).status === 'pulled', 'choix « garder la version en ligne » : données reprises');
  var B2 = new C.Shared(B.st.shared, NOW);
  ok(B2.people().length === 1 && B2.people()[0].name === 'Anna' && !sb.info().dirty, 'les données de A sont chez B, déchiffrées');
  ok((await sb.sync()).status === 'uptodate', 'B est à jour');

  /* B modifie, A reprend */
  B.shared = B2; B2.addPerson('Bob'); sb.markDirty();
  ok(sb.info().dirty && (await sb.sync()).status === 'pushed', 'B envoie sa modification (révision 2)');
  var ra = await sa.sync();
  ok(ra.status === 'pulled' && new C.Shared(A.st.shared, NOW).people().length === 2, 'A reprend la modification de B sans conflit');

  /* conflit : A et B modifient chacun de leur côté */
  var A3 = new C.Shared(A.st.shared, NOW); A3.addPerson('Chloé'); sa.markDirty();
  B2.addPerson('David'); sb.markDirty();
  ok((await sb.sync()).status === 'pushed', 'B envoie en premier');
  var rc = await sa.sync();
  ok(rc.status === 'conflict' && sa.info().dirty, 'A a aussi modifié : conflit signalé, rien n\'est écrasé');
  ok((await sa.resolve('local')).status === 'pushed', 'choix « garder cet appareil » : la version de A est envoyée');
  ok((await sb.sync()).status === 'pulled' && new C.Shared(B.st.shared, NOW).people().some(function (x) { return x.name === 'Chloé'; }), 'B reprend la version de A');

  /* écriture simultanée : l'écriture conditionnelle ne laisse passer qu'un seul appareil */
  var rowRev = Object.keys(srv.rows).map(function (k) { return srv.rows[k].revision; })[0];
  var raw = await sa.resolve('local');
  ok(raw.status === 'pushed' && raw.revision === rowRev + 1, 'chaque envoi augmente la révision en ligne de 1');

  /* un changement fait pendant un envoi n'est pas perdu */
  var C1 = device(), sc = C1.make(srv);
  sc.configure('https://fake.test', SYNC_KEY); await sc.signIn('a@b.be', 'motdepasse1'); sc.setPassphrase(PASS, true);
  ok(sc.info().remember && JSON.stringify(C1.state.read()).indexOf(PASS) > 0, 'phrase retenue sur l\'appareil seulement si demandé');
  sc.signOut();
  ok(!sc.info().signedIn && !sc.info().hasPassphrase && JSON.stringify(C1.state.read()).indexOf(PASS) < 0, 'déconnexion : connexion et phrase effacées');
  var D1 = new C.Sync(C1.state, C1.backup, C.Vault, srv.fetch);
  ok(!D1.info().hasPassphrase, 'une phrase non retenue n\'est pas conservée après redémarrage');
  var tabStore = C.Storage.memory();
  var T1 = new C.Sync(C.Storage.memory(), C1.backup, C.Vault, srv.fetch, undefined, tabStore); T1.setPassphrase(PASS, false);
  ok(new C.Sync(C.Storage.memory(), C1.backup, C.Vault, srv.fetch, undefined, tabStore).info().hasPassphrase, 'phrase gardée le temps de l\'onglet : pas à la retaper après un rechargement de la page');

  /* ---------- Décompte partagé entre deux comptes ---------- */
  var srv2 = fakeServer();
  async function user(email) {
    var d = device(), sy = d.make(srv2);
    sy.configure('https://fake.test', SYNC_KEY);
    await sy.signUp(email, 'motdepasse1'); await sy.signIn(email, 'motdepasse1');
    d.gs = new C.GroupSync(d.shared, sy, C.Vault);
    return d;
  }
  var U1 = await user('un@x.be'), U2 = await user('deux@x.be'), U3 = await user('trois@x.be');
  var SHARE_PASS = 'phrase commune 7';

  /* neutralisation des points de vue */
  var gsT = U1.gs;
  var le = { id: 'e1', type: 'expense', date: '2026-11-01', payer: 'me', amount: 6000, personalMe: 1000, personalOther: 0, myPct: 70, label: 'x' };
  var rr = gsT.toRemote(le, 'b');
  ok(rr.payer === 'b' && rr.personalB === 1000 && rr.personalA === 0 && rr.pctA === 30, 'ligne vue du côté B : exprimée en A / B');
  var back = gsT.fromRemote(rr, 'a');
  ok(back.payer === 'other' && back.personalOther === 1000 && back.myPct === 30, 'lue du côté A : « payé par l\'autre », sa part de 1 000 €, ma part 30 %');
  ok(gsT.fromRemote(rr, 'b').payer === 'me' && gsT.fromRemote(rr, 'b').myPct === 70, 'et retraduite du côté B : identique à l\'original');

  /* U1 crée un partage avec une personne déjà saisie (son historique est conservé et envoyé) */
  var anna1 = U1.shared.addPerson('Léa').person;
  U1.shared.addEntry({ personId: anna1.id, type: 'expense', date: '2026-11-10', payer: 'me', amount: 8000, personalMe: 2000, label: 'Resto' });
  ok((await U1.gs.create(anna1.id, 'court')).error === 'short-passphrase', 'partage : phrase trop courte refusée');
  var cr = await U1.gs.create(anna1.id, SHARE_PASS);
  ok(cr.status === 'created' && /^CODE/.test(cr.code) && U1.shared.link(anna1.id).side === 'a', 'partage créé : code d\'invitation obtenu');
  var rawBlob = JSON.stringify(srv2.gentries);
  ok(rawBlob.indexOf('Resto') < 0 && Object.keys(srv2.gentries[U1.shared.link(anna1.id).groupId]).length === 1, 'en ligne : une ligne chiffrée par ligne, rien de lisible');
  ok((await U1.gs.create(anna1.id, SHARE_PASS)).error === 'already-linked', 'une personne déjà partagée ne peut pas l\'être deux fois');

  /* U2 rejoint */
  ok((await U2.gs.join('mauvaiscode1234567', SHARE_PASS, { name: 'Moi' })).error === 'invalid-code', 'code inconnu refusé');
  ok((await U2.gs.join(cr.code, 'mauvaise phrase 9', { name: 'Paul' })).error === 'bad-passphrase' && U2.shared.people().length === 0, 'mauvaise phrase commune : rien n\'est créé chez la personne qui rejoint');
  var jn = await U2.gs.join(cr.code, SHARE_PASS, { name: 'Paul' });
  ok(jn.status === 'joined' && U2.shared.link(jn.personId).side === 'b', 'la deuxième personne rejoint avec le code et la phrase');
  var paulId = jn.personId;
  var got = U2.shared.entries(paulId);
  ok(got.length === 1, 'la ligne de U1 arrive chez U2')
  ok(got[0].payer === 'other' && got[0].personalOther === 2000 && got[0].myPct === 50, 'chez U2 : « payé par l\'autre », 20 € pour l\'autre seul');
  ok(U1.shared.summary(anna1.id).balance === 3000 && U2.shared.summary(paulId).balance === -3000, 'les deux soldes sont opposés : U1 est créditée de 30 €, U2 doit 30 €');
  ok((await U3.gs.join(cr.code, SHARE_PASS, { name: 'Intrus' })).status === 'joined' ? false : true, 'une troisième personne est refusée (2 membres au plus)');
  ok(U3.shared.people().length === 0, 'et rien n\'est créé chez elle');

  /* ajouts simultanés des deux côtés : ils se cumulent */
  U1.shared.addEntry({ personId: anna1.id, type: 'expense', date: '2026-11-11', payer: 'me', amount: 1000, label: 'Pain' });
  U2.shared.addEntry({ personId: paulId, type: 'expense', date: '2026-11-12', payer: 'me', amount: 4000, myPct: 25, label: 'Essence' });
  await U1.gs.syncAll(); await U2.gs.syncAll(); await U1.gs.syncAll();
  ok(U1.shared.entries(anna1.id).length === 3 && U2.shared.entries(paulId).length === 3, 'ajouts faits en même temps : les deux côtés ont les trois lignes');
  ok(U1.shared.summary(anna1.id).balance === -U2.shared.summary(paulId).balance, 'soldes toujours opposés après fusion (' + U1.shared.summary(anna1.id).balance + ')');
  var ess = U1.shared.entries(anna1.id).filter(function (e) { return e.label === 'Essence'; })[0];
  ok(ess.payer === 'other' && ess.myPct === 75, 'l\'essence payée par U2 à 25 % pour lui : chez U1, sa part est de 75 %');
  ok((await U1.gs.syncAll()).status === 'uptodate', 'rien à faire : à jour');

  /* suppression chez U2 -> disparaît chez U1 ; elle n'est pas « ressuscitée » */
  var pain = U2.shared.entries(paulId).filter(function (e) { return e.label === 'Pain'; })[0];
  U2.shared.removeEntry(pain.id);
  await U2.gs.syncAll(); var s1 = await U1.gs.syncAll();
  ok(s1.results[0].removedHere === 1 && U1.shared.entries(anna1.id).every(function (e) { return e.label !== 'Pain'; }), 'ligne supprimée par U2 : retirée aussi chez U1');
  await U2.gs.syncAll(); await U1.gs.syncAll();
  ok(U1.shared.entries(anna1.id).length === 2 && U2.shared.entries(paulId).length === 2, 'la ligne supprimée ne revient pas');
  ok(JSON.stringify(srv2.gentries).indexOf('Pain') < 0 && Object.keys(srv2.gentries[U1.shared.link(anna1.id).groupId]).length === 3, 'en ligne : la ligne supprimée est vidée (3 lignes dont 1 marquée supprimée)');

  /* arrêt du partage : les lignes restent, plus d'échange */
  ok(U2.gs.unlink(paulId) && !U2.shared.link(paulId) && U2.shared.entries(paulId).length === 2, 'arrêt du partage : les lignes restent chez celui qui arrête');
  U1.shared.addEntry({ personId: anna1.id, type: 'payment', date: '2026-11-13', payer: 'me', amount: 500 });
  await U1.gs.syncAll();
  ok(U2.shared.entries(paulId).length === 2, 'U2 ne reçoit plus rien après avoir arrêté');

  /* sans connexion */
  var off = device(); off.make(srv2); off.gs = new C.GroupSync(off.shared, off.sync, C.Vault);
  ok((await off.gs.join(cr.code, SHARE_PASS, { name: 'X' })).status === 'not-signed-in', 'sans compte connecté : le partage demande d\'abord de se connecter');
  console.log(fails ? ('\nÉCHECS : ' + fails) : '\nTOUS LES TESTS DU MODÈLE PASSENT');
  process.exit(fails ? 1 : 0);
})();
