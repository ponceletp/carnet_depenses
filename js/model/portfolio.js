/*
 * MODÈLE · portfolio.js  (la liste de placements simulés, la durée, et leur enregistrement)
 *
 * Comme ledger.js et simulation.js : il garde les données, vérifie ce qui est permis, enregistre,
 * puis prévient ses écouteurs (onChange). Il ne touche pas à la page. Les calculs sont dans invest.js.
 *
 * Un placement : { id, name, mode, capital, monthly, rate, fees, tax, freq }
 *   mode : 'capitalisation' ou 'dividendes'
 *   freq : tous les combien de mois un dividende est versé (1, 3, 6 ou 12), utile seulement pour 'dividendes'
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, Invest = C.Invest;

  var MAX_PLACEMENTS = 8;
  var MAX_MONTHS = 600;                       // 50 ans
  var FREQUENCIES = [1, 3, 6, 12];
  var UNITS = ['years', 'months'];

  /* Chaque paramètre numérique d'un placement : bornes permises, nom lisible, et s'il peut rester vide (alors = 0). */
  var FIELDS = {
    capital: { min: 0, max: 1000000000, label: 'Capital de départ', optional: true },
    monthly: { min: 0, max: 10000000,   label: 'Versement mensuel', optional: true },
    rate:    { min: 0, max: 100,        label: 'Rendement annuel' },
    fees:    { min: 0, max: 20,         label: 'Frais annuels', optional: true },
    tax:     { min: 0, max: 100,        label: 'Taxe sur les revenus', optional: true }
  };
  var KEYS = Object.keys(FIELDS);

  function isValid(key, value) {
    var f = FIELDS[key];
    return !!f && typeof value === 'number' && isFinite(value) && value >= f.min && value <= f.max;
  }
  function monthsOf(value, unit) { return unit === 'months' ? value : value * 12; }
  /* Durée valable : entier d'au moins 1, et pas plus de 50 ans. */
  function isValidHorizon(value, unit) {
    return typeof value === 'number' && isFinite(value) && Math.floor(value) === value && value >= 1 &&
      monthsOf(value, unit) <= MAX_MONTHS;
  }
  function isValidInflation(value) { return typeof value === 'number' && isFinite(value) && value >= 0 && value <= 20; }

  /* Exemples de départ, à remplacer par ses propres placements. Les chiffres sont des hypothèses, pas des prévisions. */
  function exampleList() {
    return [
      { id: U.uid(), name: 'ETF mondial', mode: Invest.CAPITALISATION, capital: 10000, monthly: 200, rate: 6, fees: 0.3, tax: 0, freq: 3 },
      { id: U.uid(), name: 'Actions à dividendes', mode: Invest.DIVIDENDES, capital: 10000, monthly: 100, rate: 4, fees: 0.5, tax: 30, freq: 3 }
    ];
  }

  function cleanPlacement(x) {
    if (!x || typeof x.id !== 'string' || typeof x.name !== 'string') return null;
    var p = {
      id: x.id, name: x.name.slice(0, 40),
      mode: x.mode === Invest.DIVIDENDES ? Invest.DIVIDENDES : Invest.CAPITALISATION,
      freq: FREQUENCIES.indexOf(x.freq) >= 0 ? x.freq : 3
    };
    for (var i = 0; i < KEYS.length; i++) {
      if (!isValid(KEYS[i], x[KEYS[i]])) return null;
      p[KEYS[i]] = x[KEYS[i]];
    }
    return p;
  }

  function Portfolio(storage) {
    var bus = U.emitter();
    var placements, horizon = { value: 20, unit: 'years' }, inflation = 2;

    (function load() {
      var s = storage.read();
      if (s && Array.isArray(s.placements)) {
        placements = s.placements.map(cleanPlacement).filter(Boolean).slice(0, MAX_PLACEMENTS);
        if (s.horizon && isValidHorizon(s.horizon.value, s.horizon.unit) && UNITS.indexOf(s.horizon.unit) >= 0) horizon = { value: s.horizon.value, unit: s.horizon.unit };
        if (isValidInflation(s.inflation)) inflation = s.inflation;
      } else {
        placements = exampleList();
      }
    })();

    function commit() {
      storage.write({ placements: placements, horizon: horizon, inflation: inflation });
      bus.emit();
    }
    function find(id) {
      for (var i = 0; i < placements.length; i++) if (placements[i].id === id) return placements[i];
      return null;
    }
    function copy(p) { return JSON.parse(JSON.stringify(p)); }

    /* ---------------- Lecture ---------------- */
    function list() { return placements.map(copy); }
    function getHorizon() { return { value: horizon.value, unit: horizon.unit }; }
    function getInflation() { return inflation; }
    function months() { return monthsOf(horizon.value, horizon.unit); }
    /* Résultat complet de la simulation (voir invest.js). */
    function result() { return Invest.portfolio(placements, months(), inflation); }

    /* ---------------- Modification ---------------- */
    function addPlacement() {
      if (placements.length >= MAX_PLACEMENTS) return { ok: false, error: 'max' };
      var p = { id: U.uid(), name: 'Placement ' + (placements.length + 1), mode: Invest.CAPITALISATION, capital: 0, monthly: 100, rate: 5, fees: 0.5, tax: 0, freq: 3 };
      placements.push(p);
      commit();
      return { ok: true, placement: copy(p) };
    }

    /*
     * Ajoute des placements simulés à partir de données réelles. items : [{ name, capital, monthly, rate }] en euros et en points
     * (rate absent ou null : rendement par défaut). Les valeurs sont ramenées dans les bornes permises.
     * Renvoie { added, skipped } : skipped = ceux qui n'ont pas trouvé de place (8 placements au plus).
     */
    function importPlacements(items) {
      var added = 0, skipped = 0;
      function clamp(k, v) { v = Math.round(v * 100) / 100; return Math.min(FIELDS[k].max, Math.max(FIELDS[k].min, isFinite(v) ? v : 0)); }
      items.forEach(function (it) {
        if (placements.length >= MAX_PLACEMENTS) { skipped++; return; }
        placements.push({
          id: U.uid(), name: String(it.name || 'Placement').slice(0, 40), mode: Invest.CAPITALISATION, freq: 3,
          capital: clamp('capital', it.capital), monthly: clamp('monthly', it.monthly),
          rate: typeof it.rate === 'number' ? clamp('rate', it.rate) : 5, fees: 0, tax: 0
        });
        added++;
      });
      if (added) commit();
      return { added: added, skipped: skipped };
    }

    function removePlacement(id) {
      var i = placements.findIndex(function (p) { return p.id === id; });
      if (i < 0) return false;
      placements.splice(i, 1);
      commit();
      return true;
    }

    /* values : une partie ou la totalité de { name, mode, freq, capital, monthly, rate, fees, tax }.
     * Une valeur interdite est ignorée (l'ancienne reste). */
    function updatePlacement(id, values) {
      var p = find(id);
      if (!p) return false;
      if (typeof values.name === 'string' && values.name.trim()) p.name = values.name.trim().slice(0, 40);
      if (values.mode === Invest.CAPITALISATION || values.mode === Invest.DIVIDENDES) p.mode = values.mode;
      if (FREQUENCIES.indexOf(values.freq) >= 0) p.freq = values.freq;
      KEYS.forEach(function (k) { if (isValid(k, values[k])) p[k] = values[k]; });
      commit();
      return true;
    }

    function setGlobal(values) {
      var unit = UNITS.indexOf(values.unit) >= 0 ? values.unit : horizon.unit;
      var value = isValidHorizon(values.horizon, unit) ? values.horizon : horizon.value;
      if (!isValidHorizon(value, unit)) value = Math.min(value, Math.floor(MAX_MONTHS / (unit === 'months' ? 1 : 12)));
      horizon = { value: value, unit: unit };
      if (isValidInflation(values.inflation)) inflation = values.inflation;
      commit();
    }

    return {
      onChange: bus.on,
      placements: list, horizon: getHorizon, inflation: getInflation, months: months, result: result,
      addPlacement: addPlacement, importPlacements: importPlacements, removePlacement: removePlacement, updatePlacement: updatePlacement, setGlobal: setGlobal
    };
  }

  Portfolio.FIELDS = FIELDS;
  Portfolio.KEYS = KEYS;
  Portfolio.FREQUENCIES = FREQUENCIES;
  Portfolio.MAX_PLACEMENTS = MAX_PLACEMENTS;
  Portfolio.MAX_MONTHS = MAX_MONTHS;
  Portfolio.isValid = isValid;
  Portfolio.isValidHorizon = isValidHorizon;
  Portfolio.isValidInflation = isValidInflation;

  C.Portfolio = Portfolio;
})(typeof window !== 'undefined' ? window : globalThis);
