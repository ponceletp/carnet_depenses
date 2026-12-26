/*
 * MODÈLE · budgets.js  (budgets par catégorie)
 *
 * Un plafond mensuel (en centimes) pour certaines catégories de dépenses, par exemple « Courses : 400 € ».
 * Le modèle ne fait que retenir ces plafonds ; ce qui a été dépensé se calcule dans dashboard.js.
 * Rien ici ne touche à l'affichage.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var MAX = 60;

  function cleanName(n) { return typeof n === 'string' ? n.trim().slice(0, 60) : ''; }

  function Budgets(storage) {
    var bus = C.Util.emitter();
    var raw = storage.read();
    var limits = {};
    if (raw && raw.limits && typeof raw.limits === 'object' && !Array.isArray(raw.limits)) {
      Object.keys(raw.limits).slice(0, MAX).forEach(function (k) {
        var v = raw.limits[k], name = cleanName(k);
        if (name && Number.isInteger(v) && v > 0) limits[name] = v;
      });
    }
    function commit() { storage.write({ limits: limits }); bus.emit(); }

    /* [{ category, amount }] triés par nom. */
    function list() {
      return Object.keys(limits).sort(function (a, b) { return a.localeCompare(b, 'fr'); })
        .map(function (k) { return { category: k, amount: limits[k] }; });
    }
    function limit(category) { return limits[category] || 0; }

    /* Fixe (ou remplace) le plafond mensuel d'une catégorie. */
    function setLimit(category, cents) {
      var name = cleanName(category);
      if (!name) return { ok: false, error: 'cat-empty' };
      if (!Number.isInteger(cents) || cents <= 0) return { ok: false, error: 'invalid-amount' };
      if (!(name in limits) && Object.keys(limits).length >= MAX) return { ok: false, error: 'bud-max' };
      limits[name] = cents;
      commit();
      return { ok: true };
    }
    function remove(category) {
      if (!(category in limits)) return false;
      delete limits[category];
      commit();
      return true;
    }
    /* Une catégorie a été renommée : son plafond la suit (si le nouveau nom en a déjà un, on garde celui-là). */
    function rename(from, to) {
      if (!(from in limits)) return;
      var v = limits[from];
      delete limits[from];
      if (!(to in limits)) limits[to] = v;
      commit();
    }

    return { onChange: bus.on, list: list, limit: limit, setLimit: setLimit, remove: remove, rename: rename };
  }

  Budgets.MAX = MAX;
  C.Budgets = Budgets;
})(typeof window !== 'undefined' ? window : globalThis);
