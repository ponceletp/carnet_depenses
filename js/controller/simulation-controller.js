/*
 * CONTRÔLEUR · simulation-controller.js  (l'onglet « Simulation immobilière »)
 *
 * Même rôle que budget-controller.js : il lit ce que la vue lui signale, vérifie les valeurs avec les règles
 * du modèle (bornes de chaque paramètre), demande au modèle de les retenir, puis donne le résultat à la vue.
 *
 * Il reçoit aussi le « grand livre » des comptes, uniquement pour une chose : reprendre les revenus du mois affiché.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, Sim = C.Simulation;

  /* getMonth : fonction qui donne le mois actuellement affiché dans l'onglet « Mes comptes ». */
  function SimulationController(sim, view, ledger, getMonth) {

    /* Lit les champs : texte -> nombre. Une valeur invalide est signalée et remplacée par la dernière bonne valeur. */
    function readFields() {
      var raw = view.readFields();
      var current = sim.inputs();
      var values = {}, bad = [];
      Sim.KEYS.forEach(function (k) {
        var f = Sim.FIELDS[k];
        var text = raw[k].trim();
        var v = text === '' ? (f.optional ? 0 : NaN) : U.parseNumber(text);
        var ok = Sim.isValid(k, v);
        if (!ok) bad.push(k);
        values[k] = ok ? v : current[k];
      });
      return { values: values, bad: bad };
    }

    function badLabels(bad) { return bad.map(function (k) { return Sim.FIELDS[k].label; }).join(', '); }

    /* Les saisies ont changé : on contrôle, on les confie au modèle, et le modèle prévient pour redessiner. */
    function update(fromUser) {
      var r = readFields();
      view.markInvalid(r.bad);
      if (r.bad.length) view.setNote('Valeur à corriger : ' + badLabels(r.bad) + '.');
      else if (fromUser) view.setNote('');
      sim.setInputs(r.values, view.readPreset());
    }

    function render() {
      var inputs = sim.inputs();
      view.render({
        inputs: inputs,
        result: sim.result(),
        schedule: sim.schedule(),
        sensitivity: sim.sensitivity(),
        scenarios: sim.scenarioList()
      });
    }

    var handlers = {
      onFieldInput: function (key) {
        if (key === 'regPct') {
          /* Si le taux tapé correspond à un cas connu (3 % ou 12,5 %), on l'indique dans la liste « Type d'achat ». */
          view.setPreset(Sim.presetFor(U.parseNumber(view.readFields().regPct)));
        }
        update(true);
      },

      onPresetChange: function (value) {
        if (value !== 'custom') view.setField('regPct', parseFloat(value));
        update(true);
      },

      onIncomeFill: function () {
        var income = ledger.summary(getMonth()).income / 100;
        var label = C.Format.month(getMonth());
        if (income > 0) {
          view.setField('income', income);
          update(true);
          view.setNote('Revenus de ' + label + ' repris : ' + C.Format.euros(income) + '. Ajustez si vos revenus varient.');
        } else {
          view.setNote('Aucun revenu enregistré pour ' + label + '. Saisissez-le à la main ou ajoutez un revenu dans « Mes comptes ».');
        }
      },

      onScenarioSave: function (name) {
        if (!name.trim()) { view.focusScenarioName(); return; }
        var r = readFields();
        if (r.bad.length) { view.setNote('Corrigez d\'abord : ' + badLabels(r.bad) + '.'); return; }
        sim.setInputs(r.values, view.readPreset());
        sim.saveScenario(name);
        view.clearScenarioName();
      },

      onScenarioOpen: function (index) {
        if (!sim.openScenario(index)) return;
        view.setFields(sim.inputs());
        view.setPreset(sim.preset());
        view.markInvalid([]);
        view.scrollToTop();
      },

      onScenarioDelete: function (index) { sim.removeScenario(index); }
    };

    function start() {
      view.bind(handlers);
      view.setFields(sim.inputs());
      view.setPreset(sim.preset());
      sim.onChange(render);
      update(false);                         // contrôle les valeurs de départ et fait le premier affichage
    }

    return { start: start };
  }

  C.SimulationController = SimulationController;
})(typeof window !== 'undefined' ? window : globalThis);
