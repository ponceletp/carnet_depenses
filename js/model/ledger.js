/*
 * MODÈLE · ledger.js  (le « grand livre » : comptes, opérations, budget)
 *
 * Ce fichier contient toutes les règles de l'application de dépenses :
 *   - ce qu'est un compte, une dépense, un revenu, un transfert, un versement vers un placement ;
 *   - comment se calcule un solde ;
 *   - ce qu'on a le droit de faire (pas deux comptes du même nom, pas de transfert vers soi-même...).
 *
 * Il ne touche JAMAIS à la page (pas de document, pas de balises) et ne connaît ni la vue ni
 * le contrôleur. Quand quelque chose change, il enregistre puis « prévient » ceux qui écoutent
 * (ledger.onChange(fonction)). C'est ce qui permet de le tester sans navigateur.
 *
 * Montants : toujours en centimes entiers (1250 = 12,50 €) pour éviter les erreurs d'arrondi.
 * Les méthodes qui modifient les données renvoient { ok: true, ... } ou { ok: false, error: 'code' }.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util;

  var EXPENSE_CATEGORIES = ['Logement', 'Courses', 'Transport', 'Loisirs', 'Santé', 'Abonnements', 'Autre'];
  var INCOME_CATEGORIES = ['Salaire', 'Allocations', 'Remboursement', 'Autre revenu'];
  var TRANSFER_CATEGORY = 'Transfert';
  var INVEST_CATEGORY = 'Placement';

  /* ---------- Règles sur le type d'une opération ----------
   * expense  dépense              income   revenu
   * transfer transfert entre deux de vos comptes
   * invest   versement vers un placement (l'argent SORT du compte)
   * divest   retrait d'un placement      (l'argent ENTRE sur le compte)
   * Comme les transferts, invest et divest ne comptent ni comme dépense ni comme revenu : l'argent ne fait que
   * changer de poche. Ils sont créés depuis l'onglet « Placements » (suivi réel). */
  var TYPES = ['expense', 'income', 'transfer', 'invest', 'divest'];
  function typeOf(t) { return TYPES.indexOf(t) >= 0 ? t : 'expense'; }
  function isIncome(x) { return x.type === 'income'; }
  function isTransfer(x) { return x.type === 'transfer'; }
  function isInvestment(x) { return x.type === 'invest' || x.type === 'divest'; }
  function isExpense(x) { return typeOf(x.type) === 'expense'; }
  /* L'opération fait-elle ENTRER de l'argent sur son compte (accountId) ? */
  function isInflow(x) { return x.type === 'income' || x.type === 'divest'; }
  function touches(x, accountId) { return x.accountId === accountId || x.toAccountId === accountId; }
  /* Catégories d'un type. custom : vos catégories à vous (dépenses ou revenus), placées avant la dernière (« Autre »), qui reste le choix par défaut. */
  function categoriesFor(type, custom) {
    if (type === 'transfer') return [TRANSFER_CATEGORY];
    if (type === 'invest' || type === 'divest') return [INVEST_CATEGORY];
    var base = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    var mine = (custom && custom[type === 'income' ? 'income' : 'expense']) || [];
    return base.slice(0, -1).concat(mine, base[base.length - 1]);
  }
  var MAX_CUSTOM = 20, CATEGORY_NAME_MAX = 30, GROUP_NAME_MAX = 40;
  function cleanCustom(c) {
    var out = { expense: [], income: [] };
    ['expense', 'income'].forEach(function (k) {
      var base = k === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      ((c && Array.isArray(c[k])) ? c[k] : []).forEach(function (n) {
        if (typeof n !== 'string') return;
        n = n.trim().slice(0, CATEGORY_NAME_MAX);
        var low = n.toLowerCase();
        if (!n || out[k].length >= MAX_CUSTOM) return;
        if (base.concat(out.expense, out.income, [TRANSFER_CATEGORY, INVEST_CATEGORY]).some(function (b) { return b.toLowerCase() === low; })) return;
        out[k].push(n);
      });
    });
    return out;
  }
  function findAccount(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ---------- Données d'exemple (première visite) ---------- */
  function seed(now) {
    now = now || new Date();
    var cur = U.ym(now);
    var prev = U.ym(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    var cc = { id: U.uid(), name: 'Compte courant', opening: 100000, ex: true };
    var cash = { id: U.uid(), name: 'Espèces', opening: 20000, ex: true };
    function op(type, m, day, amount, cat, label, acc, toAcc) {
      var x = { id: U.uid(), type: type, date: m + '-' + U.pad(day), amount: amount, cat: cat, label: label, accountId: acc.id, ex: true };
      if (toAcc) x.toAccountId = toAcc.id;
      return x;
    }
    return {
      budget: 200000,
      accounts: [cc, cash],
      items: [
        op('expense', cur, 1, 78000, 'Logement', 'Loyer', cc),
        op('expense', cur, 3, 8645, 'Courses', 'Courses de la semaine', cc),
        op('expense', cur, 5, 5230, 'Transport', 'Plein d\'essence', cc),
        op('expense', cur, 8, 1299, 'Abonnements', 'Streaming', cc),
        op('expense', cur, 10, 4200, 'Loisirs', 'Restaurant', cash),
        op('expense', cur, 12, 2290, 'Santé', 'Pharmacie', cash),
        op('expense', prev, 2, 78000, 'Logement', 'Loyer', cc),
        op('expense', prev, 9, 11250, 'Courses', 'Courses du mois', cc),
        op('expense', prev, 21, 6000, 'Loisirs', 'Cinéma et sortie', cash),
        op('income', cur, 2, 245000, 'Salaire', 'Salaire', cc),
        op('income', prev, 2, 245000, 'Salaire', 'Salaire', cc),
        op('transfer', cur, 6, 10000, TRANSFER_CATEGORY, 'Retrait d\'espèces', cc, cash)
      ]
    };
  }

  /* ---------- Remise en ordre de données venant du stockage ou d'une sauvegarde ----------
   * Met à niveau les anciennes versions (sans comptes, sans type d'opération) et rattache toute
   * opération orpheline à un compte. */
  /* Note libre d'une opération (300 caractères au plus). */
  var NOTE_MAX = 300;
  function cleanNote(n) { return typeof n === 'string' ? n.trim().slice(0, NOTE_MAX) : ''; }

  function normalize(s, now) {
    if (!Array.isArray(s.accounts)) {
      if (s.items.length && s.items.every(function (x) { return x.ex; })) return seed(now);
      s.accounts = [];
    }
    s.accounts = s.accounts.filter(function (a) {
      return a && typeof a.id === 'string' && typeof a.name === 'string' && Number.isInteger(a.opening);
    });
    /* Exemples d'une version d'avant les revenus : on les remplace par de nouveaux exemples, budget conservé. */
    if (s.items.length && s.items.every(function (x) { return x.ex; }) &&
        s.accounts.every(function (a) { return a.ex; }) && !s.items.some(function (x) { return x.type; })) {
      var fresh = seed(now);
      if (s.budget > 0) fresh.budget = s.budget;
      return fresh;
    }
    s.items = s.items.filter(function (x) {
      return x.type !== 'transfer' ||
        (findAccount(s.accounts, x.accountId) && findAccount(s.accounts, x.toAccountId) && x.accountId !== x.toAccountId);
    });
    s.categories = cleanCustom(s.categories);
    /* Groupes de dépenses : { id, name }. Une dépense dont le groupe n'existe plus devient une dépense simple. */
    s.groups = (Array.isArray(s.groups) ? s.groups : []).filter(function (g) { return g && typeof g.id === 'string' && typeof g.name === 'string' && g.name.trim(); })
      .map(function (g) { return { id: g.id, name: g.name.trim().slice(0, GROUP_NAME_MAX) }; });
    s.items.forEach(function (x) {
      x.type = typeOf(x.type);
      if (x.groupId && (x.type !== 'expense' || !s.groups.some(function (g) { return g.id === x.groupId; }))) delete x.groupId;
      if (!findAccount(s.accounts, x.accountId)) {
        var a = s.accounts[0];
        if (!a) { a = { id: U.uid(), name: 'Compte courant', opening: 0 }; s.accounts.push(a); }
        x.accountId = a.id;
      }
    });
    return s;
  }

  /* ====================================================================== */
  function Ledger(storage, now) {
    var bus = U.emitter();
    var state = load();

    /* « À venir » : une opération datée d'après aujourd'hui n'est pas encore comptée (solde, dépenses et revenus du mois, budgets).
     * Elle compte toute seule le jour venu ; rien n'est stocké pour cela. */
    function todayIso() { var d = now || new Date(); return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }
    function isPlanned(x) { return x.date > todayIso(); }

    function load() {
      var raw = storage.read();
      var st = raw && Array.isArray(raw.items) ? normalize(raw, now) : seed(now);
      st.categories = cleanCustom(st.categories);
      if (!Array.isArray(st.groups)) st.groups = [];
      return st;
    }
    /* Toute modification passe par là : on enregistre, puis on prévient les écouteurs. */
    function commit() {
      storage.write(state);
      bus.emit();
    }
    function account(id) { return findAccount(state.accounts, id); }
    function findItem(id) { for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i]; return null; }

    /* ---------------- Lecture (ne rien modifier dans ce qui est renvoyé) ---------------- */
    function accounts() { return state.accounts.slice(); }
    function items() { return state.items.slice(); }
    function item(id) { return findItem(id); }
    function budget() { return state.budget || 0; }
    function hasExamples() {
      return state.items.some(function (x) { return x.ex; }) || state.accounts.some(function (a) { return a.ex; });
    }

    /* ---------------- Remboursements liés à une dépense ou à un groupe ----------------
     * Un revenu peut porter refundOf : l'identifiant d'une dépense, ou « g: » + l'identifiant d'un groupe de dépenses.
     *   - il vient en déduction de la dépense (donc de sa catégorie et de son mois), et n'est plus compté comme revenu ;
     *   - pour un groupe, la déduction est répartie entre ses dépenses au prorata de leurs montants ;
     *   - le solde du compte ne change pas : l'argent est bien rentré ;
     *   - un remboursement à venir ne déduit rien avant sa date ; si la dépense ou le groupe disparaît, il redevient un simple revenu. */
    function groupRef(ref) { return typeof ref === 'string' && ref.slice(0, 2) === 'g:' ? ref.slice(2) : null; }
    function refundTarget(x) {      // la dépense visée (null si le remboursement vise un groupe, ou rien)
      if (!x || x.type !== 'income' || !x.refundOf || groupRef(x.refundOf)) return null;
      var t = findItem(x.refundOf);
      return t && isExpense(t) ? t : null;
    }
    function isLinkedRefund(x) {
      if (!x || x.type !== 'income' || !x.refundOf) return false;
      return groupRef(x.refundOf) ? !!group(groupRef(x.refundOf)) : !!refundTarget(x);
    }
    /* Nom de ce que le remboursement rembourse (dépense ou groupe), pour l'affichage. */
    function refundLabel(x) {
      if (!isLinkedRefund(x)) return '';
      if (groupRef(x.refundOf)) return group(groupRef(x.refundOf)).name;
      var t = refundTarget(x); return t.label || t.cat;
    }
    function refundsOf(ref) {
      return state.items.filter(function (x) { return x.type === 'income' && x.refundOf === ref; });
    }
    function ownRefunded(e) {       // remboursements reçus qui visent directement cette dépense
      return refundsOf(e.id).reduce(function (s, x) { return isPlanned(x) ? s : s + x.amount; }, 0);
    }
    /* Part des remboursements de groupe qui revient à cette dépense (centimes entiers, répartis au plus fort reste). */
    function groupShare(e) {
      if (!e.groupId || !group(e.groupId)) return 0;
      var paid = refundsOf('g:' + e.groupId).reduce(function (s, x) { return isPlanned(x) ? s : s + x.amount; }, 0);
      if (!paid) return 0;
      var members = state.items.filter(function (x) { return x.groupId === e.groupId && isExpense(x); });
      var base = members.map(function (m) { return Math.max(0, m.amount - ownRefunded(m)); });
      var total = base.reduce(function (a, v) { return a + v; }, 0);
      if (!total) return 0;
      var d = Math.min(paid, total);
      var parts = base.map(function (v, i) { var q = d * v / total; return { i: i, whole: Math.floor(q), frac: q - Math.floor(q) }; });
      var left = d - parts.reduce(function (a, p) { return a + p.whole; }, 0);
      parts.slice().sort(function (a, b) { return b.frac - a.frac || a.i - b.i; }).forEach(function (p) { if (left > 0) { p.whole++; left--; } });
      var idx = members.indexOf(e);
      return idx >= 0 ? parts[idx].whole : 0;
    }
    /* Ce que la dépense coûte vraiment : montant moins remboursements déjà reçus (directs et via son groupe). */
    function netAmount(x) {
      if (!isExpense(x)) return x.amount;
      return Math.max(0, x.amount - ownRefunded(x) - groupShare(x));
    }
    /* Montant déjà déduit de cette dépense (les remboursements à venir ne comptent pas encore). */
    function refundedAmount(expenseId) {
      var e = findItem(expenseId);
      return e && isExpense(e) ? e.amount - netAmount(e) : 0;
    }
    /* Combien reste-t-il à rembourser sur cette dépense (ou sur « g:groupe »), en ignorant éventuellement un remboursement qu'on modifie ? */
    function refundable(ref, exceptId) {
      var gid = groupRef(ref);
      function others(r) { return refundsOf(r).reduce(function (s, x) { return x.id === exceptId ? s : s + x.amount; }, 0); }
      if (gid) {
        if (!group(gid)) return 0;
        var members = state.items.filter(function (x) { return x.groupId === gid && isExpense(x); });
        return members.reduce(function (s, m) { return s + m.amount - refundsOf(m.id).reduce(function (a, x) { return x.id === exceptId ? a : a + x.amount; }, 0); }, 0) - others(ref);
      }
      var e = findItem(ref);
      if (!e || !isExpense(e)) return 0;
      return e.amount - others(ref);
    }
    /* Vérifie le lien d'un revenu avec une dépense ou un groupe. Renvoie un code d'erreur, ou '' si tout va bien. */
    function refundError(ref, amount, exceptId) {
      var gid = groupRef(ref);
      if (gid ? !group(gid) : !(findItem(ref) && isExpense(findItem(ref)))) return 'refund-target';
      return amount > refundable(ref, exceptId) ? 'refund-too-big' : '';
    }

    /* Solde actuel d'un compte : solde de départ + tout ce qui est entré - tout ce qui est sorti. */
    function balance(id, withPlanned) {
      var a = account(id);
      if (!a) return 0;
      return a.opening + state.items.reduce(function (s, x) {
        if (!withPlanned && isPlanned(x)) return s;
        if (isTransfer(x)) return s + (x.toAccountId === id ? x.amount : 0) - (x.accountId === id ? x.amount : 0);
        return x.accountId === id ? s + (isInflow(x) ? x.amount : -x.amount) : s;
      }, 0);
    }

    /* Opérations à venir (datées d'après aujourd'hui), la plus proche d'abord. */
    function upcoming() {
      return state.items.filter(isPlanned).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    }

    function itemsInMonth(month) {
      return state.items.filter(function (x) { return x.date.slice(0, 7) === month; });
    }

    /* Opérations d'un mois, les plus récentes d'abord, filtrées par catégorie et/ou compte (vides = tout). */
    function itemsForMonth(month, filter) {
      filter = filter || {};
      return itemsInMonth(month).filter(function (x) {
        return (!filter.category || x.cat === filter.category) && (!filter.accountId || touches(x, filter.accountId));
      }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    }

    /* État du budget par rapport aux dépenses du mois : 'none' (pas de budget), 'ok', 'warn' (>= 80 %), 'over'. */
    function budgetStatus(spent) {
      var b = budget();
      if (b <= 0) return { amount: 0, percent: 0, status: 'none', remaining: 0, overBy: 0 };
      var status = spent > b ? 'over' : spent >= b * 0.8 ? 'warn' : 'ok';
      return { amount: b, percent: Math.min(100, Math.round(spent / b * 100)), status: status, remaining: b - spent, overBy: spent - b };
    }

    /* Résumé d'un mois. Les transferts et les mouvements vers ou depuis un placement ne comptent ni comme dépense ni comme revenu. */
    function summary(month) {
      var all = itemsInMonth(month);
      var inMonth = all.filter(function (x) { return !isPlanned(x); });
      var later = all.filter(isPlanned);
      var planned = {
        count: later.length,
        expense: later.filter(isExpense).reduce(function (s, x) { return s + x.amount; }, 0),
        income: later.filter(function (x) { return isIncome(x) && !isLinkedRefund(x); }).reduce(function (s, x) { return s + x.amount; }, 0)
      };
      var expenses = inMonth.filter(isExpense);
      var expense = expenses.reduce(function (s, x) { return s + netAmount(x); }, 0);
      var income = inMonth.filter(function (x) { return isIncome(x) && !isLinkedRefund(x); }).reduce(function (s, x) { return s + x.amount; }, 0);
      var refunded = expenses.reduce(function (s, x) { return s + (x.amount - netAmount(x)); }, 0);   // déjà déduit des dépenses ci-dessus
      var byCat = {};
      expenses.forEach(function (x) { byCat[x.cat] = (byCat[x.cat] || 0) + netAmount(x); });
      /* Dépenses du mois précédent par catégorie : sert à dire de combien chaque catégorie a monté ou baissé (en montant). */
      var before = {};
      itemsInMonth(U.shiftMonth(month, -1)).filter(function (x) { return !isPlanned(x) && isExpense(x); })
        .forEach(function (x) { before[x.cat] = (before[x.cat] || 0) + netAmount(x); });
      var byCategory = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).map(function (cat) {
        var prev = before[cat] || 0;
        return {
          category: cat, amount: byCat[cat], share: expense ? byCat[cat] / expense : 0,
          previous: prev, change: prev > 0 ? Math.round((byCat[cat] - prev) / prev * 100) : null   // null = rien le mois d'avant
        };
      });
      return { expense: expense, income: income, refunded: refunded, net: income - expense, byCategory: byCategory, budget: budgetStatus(expense), planned: planned };
    }

    /* Une ligne par compte : solde actuel, revenus et dépenses du mois (transferts exclus). */
    function accountStats(month) {
      var inMonth = itemsInMonth(month).filter(function (x) { return !isPlanned(x); });
      var total = 0;
      var list = state.accounts.map(function (a) {
        var bal = balance(a.id);
        total += bal;
        return {
          account: a,
          balance: bal,
          forecast: balance(a.id, true),          // solde une fois toutes les opérations à venir passées
          monthExpense: inMonth.reduce(function (s, x) { return x.accountId === a.id && isExpense(x) ? s + netAmount(x) : s; }, 0),
          monthIncome: inMonth.reduce(function (s, x) { return x.accountId === a.id && isIncome(x) && !isLinkedRefund(x) ? s + x.amount : s; }, 0)
        };
      });
      return { list: list, total: total };
    }

    /* Combien d'opérations (dont combien de transferts) seraient supprimées avec ce compte. */
    function relatedCount(accountId) {
      var related = state.items.filter(function (x) { return touches(x, accountId); });
      return { operations: related.length, transfers: related.filter(isTransfer).length };
    }

    /* ---------------- Comptes ---------------- */
    function addAccount(name, opening) {
      name = String(name || '').trim();
      if (!name) return { ok: false, error: 'name-empty' };
      if (state.accounts.some(function (a) { return a.name.toLowerCase() === name.toLowerCase(); })) return { ok: false, error: 'name-duplicate' };
      if (opening === null || !Number.isInteger(opening)) return { ok: false, error: 'invalid-opening' };
      var a = { id: U.uid(), name: name.slice(0, 40), opening: opening };
      state.accounts.push(a);
      commit();
      return { ok: true, account: a };
    }

    function setOpening(id, cents) {
      var a = account(id);
      if (!a || !Number.isInteger(cents)) return { ok: false, error: 'invalid-opening' };
      a.opening = cents;
      commit();
      return { ok: true };
    }

    /* Supprime le compte ET toutes les opérations qui le touchent (transferts compris).
     * Renvoie un « reçu » à donner à undo() pour tout rétablir. */
    function removeAccount(id) {
      var i = state.accounts.findIndex(function (a) { return a.id === id; });
      if (i < 0) return null;
      var removed = [];
      state.items.forEach(function (x, idx) { if (touches(x, id)) removed.push({ item: x, index: idx }); });
      var receipt = { kind: 'account', account: state.accounts[i], index: i, items: removed };
      state.accounts.splice(i, 1);
      state.items = state.items.filter(function (x) { return !touches(x, id); });
      commit();
      return receipt;
    }

    /* ---------------- Groupes de dépenses ----------------
     * Un groupe réunit plusieurs dépenses (un voyage, une fête…) pour les voir comme UNE dépense dans la liste.
     * Chaque dépense garde sa date, sa catégorie et son compte : les statistiques par catégorie et par mois restent exactes. */
    function groups() { return state.groups.map(function (g) { return { id: g.id, name: g.name }; }); }
    function group(id) { for (var i = 0; i < state.groups.length; i++) if (state.groups[i].id === id) return state.groups[i]; return null; }
    function cleanGroupName(n) { return String(n || '').trim().slice(0, GROUP_NAME_MAX); }
    function groupNameError(name, exceptId) {
      if (!name) return 'group-empty';
      var low = name.toLowerCase();
      return state.groups.some(function (g) { return g.id !== exceptId && g.name.toLowerCase() === low; }) ? 'group-duplicate' : '';
    }
    function addGroup(name) {
      name = cleanGroupName(name);
      var err = groupNameError(name, null);
      if (err) return { ok: false, error: err };
      var g = { id: U.uid(), name: name };
      state.groups.push(g);
      commit();
      return { ok: true, group: { id: g.id, name: g.name } };
    }
    function renameGroup(id, name) {
      var g = group(id);
      if (!g) return { ok: false, error: 'no-group' };
      name = cleanGroupName(name);
      var err = groupNameError(name, id);
      if (err) return { ok: false, error: err };
      g.name = name; commit();
      return { ok: true };
    }
    /* Dissout le groupe : ses dépenses restent, simplement séparées. */
    function removeGroup(id) {
      var g = group(id);
      if (!g) return false;
      state.groups = state.groups.filter(function (x) { return x.id !== id; });
      state.items.forEach(function (x) { if (x.groupId === id) delete x.groupId; if (x.refundOf === 'g:' + id) delete x.refundOf; });
      commit();
      return true;
    }
    function groupItems(id) { return state.items.filter(function (x) { return x.groupId === id; }); }

    /* ---------------- Opérations ---------------- */
    /* fields : { type, date, amount (centimes ou null), accountId, toAccountId, category, label, note } */
    function makeItem(fields) {
      var type = typeOf(fields.type);
      if (!account(fields.accountId)) return { ok: false, error: 'no-account' };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date || '')) return { ok: false, error: 'invalid-date' };
      if (!Number.isInteger(fields.amount) || fields.amount <= 0) return { ok: false, error: 'invalid-amount' };
      var label = String(fields.label || '').trim().slice(0, 80);
      var item;
      if (type === 'transfer') {
        if (state.accounts.length < 2) return { ok: false, error: 'need-two-accounts' };
        if (!account(fields.toAccountId) || fields.toAccountId === fields.accountId) return { ok: false, error: 'same-account' };
        item = { id: U.uid(), type: 'transfer', date: fields.date, amount: fields.amount, cat: TRANSFER_CATEGORY, label: label, accountId: fields.accountId, toAccountId: fields.toAccountId };
      } else {
        var list = categoriesFor(type, state.categories);
        var cat = list.indexOf(fields.category) >= 0 ? fields.category : list[list.length - 1];
        item = { id: U.uid(), type: type, date: fields.date, amount: fields.amount, cat: cat, label: label, accountId: fields.accountId };
      }
      var note = cleanNote(fields.note);
      if (note) item.note = note;
      if (fields.check === true) item.check = true;
      if (type === 'expense' && fields.groupId) {
        if (!group(fields.groupId)) return { ok: false, error: 'no-group' };
        item.groupId = fields.groupId;
      }
      if (type === 'income' && fields.refundOf) {
        var rerr = refundError(fields.refundOf, fields.amount, null);
        if (rerr) return { ok: false, error: rerr };
        item.refundOf = fields.refundOf;
      }
      return { ok: true, item: item };
    }
    function addItem(fields) {
      var made = makeItem(fields);
      if (!made.ok) return made;
      state.items.push(made.item);
      commit();
      return made;
    }

    /* Ajoute plusieurs opérations d'un coup (import d'un relevé) : un seul enregistrement, une seule mise à jour de l'affichage.
     * Les lignes refusées sont ignorées. Renvoie { ok, added: [opérations], skipped: nombre }. */
    function addMany(list) {
      var added = [], skipped = 0;
      list.forEach(function (f) {
        var made = makeItem(f);
        if (made.ok) added.push(made.item); else skipped++;
      });
      if (added.length) { state.items = state.items.concat(added); commit(); }
      return { ok: true, added: added, skipped: skipped };
    }
    /* Retire ces opérations (annuler un import). Renvoie combien ont été retirées. */
    function removeMany(ids) {
      var set = {}; ids.forEach(function (id) { set[id] = true; });
      var before = state.items.length;
      state.items = state.items.filter(function (x) { return !set[x.id]; });
      if (state.items.length !== before) commit();
      return before - state.items.length;
    }

    /*
     * Corrige une opération (dépense, revenu ou transfert ; pas les mouvements de placements, qui se corrigent dans « Placements »).
     * Le type ne change pas. fields : { date, amount, accountId, toAccountId (transfert), category, label }.
     * Rien ne change si une valeur est refusée.
     */
    function updateItem(id, fields) {
      var x = findItem(id);
      if (!x) return { ok: false, error: 'no-item' };
      if (isInvestment(x)) return { ok: false, error: 'linked' };
      if (!account(fields.accountId)) return { ok: false, error: 'no-account' };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date || '')) return { ok: false, error: 'invalid-date' };
      if (!Number.isInteger(fields.amount) || fields.amount <= 0) return { ok: false, error: 'invalid-amount' };
      var label = String(fields.label || '').trim().slice(0, 80);
      var next = { date: fields.date, amount: fields.amount, accountId: fields.accountId, label: label };
      var note = cleanNote(fields.note);
      if (x.type === 'transfer') {
        if (!account(fields.toAccountId) || fields.toAccountId === fields.accountId) return { ok: false, error: 'same-account' };
        next.toAccountId = fields.toAccountId;
      } else {
        var list = categoriesFor(x.type, state.categories);
        next.cat = list.indexOf(fields.category) >= 0 ? fields.category : list[list.length - 1];
      }
      if (x.type === 'income' && 'refundOf' in fields) {
        if (fields.refundOf) {
          var rerr = refundError(fields.refundOf, fields.amount, x.id);
          if (rerr) return { ok: false, error: rerr };
        }
        if (fields.refundOf) x.refundOf = fields.refundOf; else delete x.refundOf;
      } else if (x.type === 'income' && x.refundOf && fields.amount > refundable(x.refundOf, x.id)) {
        return { ok: false, error: 'refund-too-big' };
      }
      if (isExpense(x) && fields.amount < refundsOf(x.id).reduce(function (s, r) { return s + r.amount; }, 0)) return { ok: false, error: 'below-refunds' };
      if (isExpense(x) && 'groupId' in fields) {
        if (fields.groupId && !group(fields.groupId)) return { ok: false, error: 'no-group' };
        if (fields.groupId) x.groupId = fields.groupId; else delete x.groupId;
      }
      Object.keys(next).forEach(function (k) { x[k] = next[k]; });
      if (note) x.note = note; else delete x.note;
      if (fields.check === true) x.check = true; else if (fields.check === false) delete x.check;
      commit();
      return { ok: true, item: x };
    }

    /* ---------------- Catégories personnelles ---------------- */
    function kindOf(type) { return type === 'income' ? 'income' : 'expense'; }
    function categories(type) { return categoriesFor(type, state.categories); }
    /* Seulement les vôtres : { expense: [...], income: [...] }. */
    function customCategories() { return { expense: state.categories.expense.slice(), income: state.categories.income.slice() }; }
    function checkCategoryName(type, name, except) {
      name = String(name || '').trim().slice(0, CATEGORY_NAME_MAX);
      if (!name) return { error: 'cat-empty' };
      var all = EXPENSE_CATEGORIES.concat(INCOME_CATEGORIES, state.categories.expense, state.categories.income, [TRANSFER_CATEGORY, INVEST_CATEGORY]);
      if (all.some(function (c) { return c.toLowerCase() === name.toLowerCase() && c !== except; })) return { error: 'cat-duplicate' };
      return { name: name };
    }
    function addCategory(type, name) {
      var list = state.categories[kindOf(type)];
      var c = checkCategoryName(type, name);
      if (c.error) return { ok: false, error: c.error };
      if (list.length >= MAX_CUSTOM) return { ok: false, error: 'cat-max' };
      list.push(c.name);
      commit();
      return { ok: true, name: c.name };
    }
    function renameCategory(type, oldName, newName) {
      var list = state.categories[kindOf(type)], i = list.indexOf(oldName);
      if (i < 0) return { ok: false, error: 'cat-unknown' };
      var c = checkCategoryName(type, newName, oldName);
      if (c.error) return { ok: false, error: c.error };
      list[i] = c.name;
      state.items.forEach(function (x) { if (x.cat === oldName && kindOf(x.type) === kindOf(type) && !isTransfer(x) && !isInvestment(x)) x.cat = c.name; });
      commit();
      return { ok: true, name: c.name };
    }
    function categoryUsage(type, name) {
      return state.items.filter(function (x) { return x.cat === name && kindOf(x.type) === kindOf(type) && !isTransfer(x) && !isInvestment(x); }).length;
    }
    /* Retire une catégorie à vous ; ses opérations passent dans « Autre » (« Autre revenu » pour les revenus). */
    function removeCategory(type, name) {
      var list = state.categories[kindOf(type)], i = list.indexOf(name);
      if (i < 0) return { ok: false, error: 'cat-unknown' };
      var fallback = kindOf(type) === 'income' ? INCOME_CATEGORIES[INCOME_CATEGORIES.length - 1] : EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
      var moved = 0;
      state.items.forEach(function (x) { if (x.cat === name && kindOf(x.type) === kindOf(type) && !isTransfer(x) && !isInvestment(x)) { x.cat = fallback; moved++; } });
      list.splice(i, 1);
      commit();
      return { ok: true, moved: moved, fallback: fallback };
    }

    /* Change le montant d'une opération (même identifiant, même compte, même date). */
    /* Marque (ou démarque) une opération « à vérifier » : une erreur à corriger, un document manquant… */
    function setItemCheck(id, on) {
      var x = findItem(id);
      if (!x) return { ok: false, error: 'no-item' };
      if (on) x.check = true; else delete x.check;
      commit();
      return { ok: true, item: x };
    }

    function setItemAmount(id, amount) {
      var x = findItem(id);
      if (!x) return { ok: false, error: 'no-item' };
      if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: 'invalid-amount' };
      x.amount = amount;
      commit();
      return { ok: true, item: x };
    }

    /* Supprime une opération. Renvoie un reçu pour undo(), ou null si elle n'existe pas. */
    function removeItem(id) {
      var i = state.items.findIndex(function (x) { return x.id === id; });
      if (i < 0) return null;
      var receipt = { kind: 'item', item: state.items[i], index: i };
      state.items.splice(i, 1);
      commit();
      return receipt;
    }

    /* Annule une suppression à partir de son reçu (opération seule, ou compte avec ses opérations). */
    function undo(receipt) {
      if (!receipt) return false;
      if (receipt.kind === 'account') {
        state.accounts.splice(Math.min(receipt.index, state.accounts.length), 0, receipt.account);
        receipt.items.forEach(function (r) { state.items.splice(Math.min(r.index, state.items.length), 0, r.item); });
      } else {
        state.items.splice(Math.min(receipt.index, state.items.length), 0, receipt.item);
      }
      commit();
      return true;
    }

    /* ---------------- Budget et exemples ---------------- */
    function setBudget(cents) {
      state.budget = Number.isInteger(cents) && cents > 0 ? cents : 0;
      commit();
    }

    /* Retire les exemples. Un compte d'exemple qui contient une vraie opération est conservé. */
    function clearExamples() {
      state.items = state.items.filter(function (x) { return !x.ex; });
      state.accounts = state.accounts.filter(function (a) {
        if (!a.ex) return true;
        if (state.items.some(function (x) { return touches(x, a.id); })) { delete a.ex; return true; }
        return false;
      });
      commit();
    }

    /* ---------------- Sauvegarde / restauration (texte JSON) ---------------- */
    function exportJSON() {
      return JSON.stringify({
        budget: budget(),
        categories: customCategories(),
        groups: state.groups.map(function (g) { return { id: g.id, name: g.name }; }),
        accounts: state.accounts.map(function (a) { return { id: a.id, name: a.name, opening: a.opening }; }),
        items: state.items.map(function (x) {
          var t = refundTarget(x);   // les identifiants ne sont pas sauvegardés : le lien est noté par la place de la dépense dans la liste
          return { type: x.type, date: x.date, amount: x.amount, accountId: x.accountId, toAccountId: x.toAccountId, cat: x.cat, label: x.label, note: x.note, check: x.check === true ? true : undefined,
            refundIndex: t ? state.items.indexOf(t) : undefined, refundGroup: groupRef(x.refundOf) || undefined, groupId: x.groupId };
        })
      }, null, 2);
    }

    /* Remplace TOUT par le contenu d'une sauvegarde. Si le texte est invalide, rien ne change. */
    function importJSON(text) {
      try {
        var data = JSON.parse(text);
        if (!data || !Array.isArray(data.items)) throw new Error('format');
        var accs = [];
        if (Array.isArray(data.accounts)) {
          data.accounts.forEach(function (a) {
            if (!(a && typeof a.id === 'string' && typeof a.name === 'string' && Number.isInteger(a.opening))) throw new Error('comptes');
            accs.push({ id: a.id, name: a.name.slice(0, 40), opening: a.opening });
          });
        }
        var valid = data.items.every(function (x) {
          return x && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Number.isInteger(x.amount) && x.amount > 0 &&
            typeof x.cat === 'string' && typeof x.label === 'string';
        });
        if (!valid) throw new Error('lignes');
        var custom = cleanCustom(data.categories);
        var built = data.items.map(function (x) { return x; });
        state = normalize({
          categories: custom,
          budget: Number.isInteger(data.budget) && data.budget > 0 ? data.budget : 0,
          groups: Array.isArray(data.groups) ? data.groups : [],
          accounts: accs,
          items: data.items.map(function (x) {
            var type = typeOf(x.type);
            var list = categoriesFor(type, custom);
            var item = {
              id: U.uid(), type: type, date: x.date, amount: x.amount,
              cat: list.indexOf(x.cat) >= 0 ? x.cat : list[list.length - 1],
              label: x.label.slice(0, 80), accountId: x.accountId
            };
            if (type === 'transfer') item.toAccountId = x.toAccountId;
            if (cleanNote(x.note)) item.note = cleanNote(x.note);
            if (x.check === true) item.check = true;
            if (type === 'expense' && typeof x.groupId === 'string') item.groupId = x.groupId;   // normalize() l'enlève si le groupe n'existe pas
            return item;
          })
        }, now);
        /* Liens remboursement → dépense (par place dans la liste) */
        built.forEach(function (x, i) {
          var tgt = Number.isInteger(x.refundIndex) ? state.items[x.refundIndex] : null;
          if (tgt && isExpense(tgt) && state.items[i] && state.items[i].type === 'income') state.items[i].refundOf = tgt.id;
          if (typeof x.refundGroup === 'string' && group(x.refundGroup) && state.items[i] && state.items[i].type === 'income') state.items[i].refundOf = 'g:' + x.refundGroup;
        });
        commit();
        return { ok: true, accounts: state.accounts.length, operations: state.items.length };
      } catch (e) {
        return { ok: false };
      }
    }

    return {
      onChange: bus.on,
      accounts: accounts, account: account, items: items, item: item, netAmount: netAmount, isLinkedRefund: isLinkedRefund, refundTarget: refundTarget, refundLabel: refundLabel, refundedAmount: refundedAmount, refundable: refundable, setItemAmount: setItemAmount, setItemCheck: setItemCheck, budget: budget, hasExamples: hasExamples,
      balance: balance, isPlanned: isPlanned, upcoming: upcoming, today: todayIso, itemsForMonth: itemsForMonth, summary: summary, accountStats: accountStats, relatedCount: relatedCount,
      groups: groups, group: group, addGroup: addGroup, renameGroup: renameGroup, removeGroup: removeGroup, groupItems: groupItems,
      addAccount: addAccount, setOpening: setOpening, removeAccount: removeAccount,
      addItem: addItem, addMany: addMany, removeMany: removeMany, updateItem: updateItem, removeItem: removeItem, undo: undo,
      categories: categories, customCategories: customCategories, addCategory: addCategory, renameCategory: renameCategory,
      removeCategory: removeCategory, categoryUsage: categoryUsage,
      setBudget: setBudget, clearExamples: clearExamples,
      exportJSON: exportJSON, importJSON: importJSON
    };
  }

  /* Règles et listes utiles aussi à la vue et au contrôleur (lecture seule). */
  Ledger.NOTE_MAX = NOTE_MAX;
  Ledger.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;
  Ledger.INCOME_CATEGORIES = INCOME_CATEGORIES;
  Ledger.TRANSFER_CATEGORY = TRANSFER_CATEGORY;
  Ledger.INVEST_CATEGORY = INVEST_CATEGORY;
  Ledger.categoriesFor = categoriesFor;
  Ledger.isIncome = isIncome;
  Ledger.isTransfer = isTransfer;
  Ledger.isExpense = isExpense;
  Ledger.isInvestment = isInvestment;
  Ledger.isInflow = isInflow;

  C.Ledger = Ledger;
})(typeof window !== 'undefined' ? window : globalThis);
