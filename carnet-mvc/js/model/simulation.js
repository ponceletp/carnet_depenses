/*
 * MODÈLE · simulation.js  (les paramètres d'une simulation immobilière et les scénarios enregistrés)
 *
 * Garde en mémoire les valeurs saisies, les enregistre, et sait calculer le résultat grâce à loan.js.
 * Comme ledger.js, il ne touche pas à la page et prévient ses écouteurs par onChange().
 *
 * Les montants sont en euros ; les pourcentages en « points » (3,5 = 3,5 %).
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  /* Chaque paramètre : bornes permises, nom lisible, et s'il peut rester vide (alors = 0). */
  var FIELDS = {
    price:     { min: 1, max: 100000000, label: 'Prix d\'achat' },
    works:     { min: 0, max: 100000000, label: 'Travaux', optional: true },
    deposit:   { min: 0, max: 100000000, label: 'Apport', optional: true },
    regPct:    { min: 0, max: 30,        label: 'Droits d\'enregistrement' },
    notaryPct: { min: 0, max: 20,        label: 'Frais de notaire' },
    bankFee:   { min: 0, max: 1000000,   label: 'Frais de dossier', optional: true },
    rate:      { min: 0, max: 20,        label: 'Taux annuel' },
    years:     { min: 1, max: 40,        label: 'Durée', integer: true },
    insurance: { min: 0, max: 100000,    label: 'Assurance', optional: true },
    income:    { min: 0, max: 10000000,  label: 'Revenus', optional: true },
    otherDebt: { min: 0, max: 10000000,  label: 'Autres charges', optional: true },
    target:    { min: 1, max: 100,       label: 'Seuil d\'endettement' }
  };
  var KEYS = Object.keys(FIELDS);

  /* Valeurs de départ : des exemples à remplacer par ses propres chiffres. */
  var DEFAULTS = {
    price: 300000, works: 0, deposit: 60000, regPct: 3, notaryPct: 2.5, bankFee: 500,
    rate: 3.5, years: 25, insurance: 40, income: 4000, otherDebt: 0, target: 35
  };

  /* Droits d'enregistrement en Wallonie : 3 % (habitation propre et unique, sous conditions) ou 12,5 % (autres cas). */
  var PRESETS = { reduced: 3, standard: 12.5 };
  function presetFor(regPct) {
    return regPct === PRESETS.reduced ? '3' : regPct === PRESETS.standard ? '12.5' : 'custom';
  }

  function isValid(key, value) {
    var f = FIELDS[key];
    return !!f && typeof value === 'number' && isFinite(value) && value >= f.min && value <= f.max &&
      (!f.integer || Math.floor(value) === value);
  }

  function Simulation(storage) {
    var bus = C.Util.emitter();
    var Loan = C.Loan;
    var inputs = {}, preset = '3', scenarios = [];

    (function load() {
      var store = storage.read() || {};
      KEYS.forEach(function (k) {
        var v = store.inputs && store.inputs[k];
        inputs[k] = typeof v === 'number' && isFinite(v) ? v : DEFAULTS[k];
      });
      preset = store.inputs && typeof store.inputs.preset === 'string' ? store.inputs.preset : '3';
      scenarios = Array.isArray(store.scenarios) ? store.scenarios.filter(function (s) {
        return s && typeof s.name === 'string' && s.p && KEYS.every(function (k) { return typeof s.p[k] === 'number' && isFinite(s.p[k]); });
      }) : [];
    })();

    function commit() {
      var saved = {};
      KEYS.forEach(function (k) { saved[k] = inputs[k]; });
      saved.preset = preset;
      storage.write({ inputs: saved, scenarios: scenarios });
      bus.emit();
    }
    function copyOf(p) { var c = {}; KEYS.forEach(function (k) { c[k] = p[k]; }); return c; }

    /* ---------------- Lecture ---------------- */
    function getInputs() { return copyOf(inputs); }
    function getPreset() { return preset; }
    function result() { return Loan.calc(inputs); }
    /* Remboursement année par année (liste vide s'il n'y a rien à emprunter). */
    function schedule() {
      var c = result();
      return c.loan > 0 ? Loan.yearly(c.loan, inputs.rate, inputs.years) : [];
    }
    function sensitivity() { return Loan.sensitivity(inputs, result().loan); }
    /* Scénarios enregistrés, chacun avec son résultat recalculé. */
    function scenarioList() {
      return scenarios.map(function (s) { return { name: s.name, inputs: copyOf(s.p), result: Loan.calc(s.p) }; });
    }

    /* ---------------- Modification ---------------- */
    function setInputs(values, newPreset) {
      KEYS.forEach(function (k) { if (isValid(k, values[k])) inputs[k] = values[k]; });
      if (typeof newPreset === 'string') preset = newPreset;
      commit();
    }

    /* Enregistre la simulation actuelle sous un nom (même nom = remplacement). */
    function saveScenario(name) {
      name = String(name || '').trim().slice(0, 40);
      if (!name) return { ok: false, error: 'name-empty' };
      var snap = { name: name, p: copyOf(inputs) };
      var i = scenarios.findIndex(function (s) { return s.name.toLowerCase() === name.toLowerCase(); });
      if (i >= 0) scenarios[i] = snap; else scenarios.push(snap);
      commit();
      return { ok: true };
    }

    function removeScenario(i) {
      if (i < 0 || i >= scenarios.length) return false;
      scenarios.splice(i, 1);
      commit();
      return true;
    }

    /* Recharge les paramètres d'un scénario enregistré. */
    function openScenario(i) {
      var s = scenarios[i];
      if (!s) return false;
      KEYS.forEach(function (k) { inputs[k] = s.p[k]; });
      preset = presetFor(s.p.regPct);
      commit();
      return true;
    }

    return {
      onChange: bus.on,
      inputs: getInputs, preset: getPreset, result: result, schedule: schedule, sensitivity: sensitivity, scenarioList: scenarioList,
      setInputs: setInputs, saveScenario: saveScenario, removeScenario: removeScenario, openScenario: openScenario
    };
  }

  Simulation.FIELDS = FIELDS;
  Simulation.KEYS = KEYS;
  Simulation.DEFAULTS = DEFAULTS;
  Simulation.PRESETS = PRESETS;
  Simulation.presetFor = presetFor;
  Simulation.isValid = isValid;

  C.Simulation = Simulation;
})(typeof window !== 'undefined' ? window : globalThis);
