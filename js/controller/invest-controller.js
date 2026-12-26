/*
 * CONTRÔLEUR · invest-controller.js  (l'onglet « Placements »)
 *
 * Même rôle que les autres contrôleurs : il lit ce que la vue lui signale, transforme le texte en nombres,
 * vérifie avec les bornes du modèle, demande au modèle de retenir les valeurs, puis donne le résultat à la vue.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util, P = C.Portfolio;

  function InvestController(model, view, holdings) {

    function findPlacement(id) {
      var list = model.placements();
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    }
    function labels(keys) { return keys.map(function (k) { return P.FIELDS[k] ? P.FIELDS[k].label : k; }).join(', '); }

    /* Lit durée et inflation : texte -> nombre. Une valeur invalide est signalée et la précédente est conservée. */
    function readGlobal() {
      var raw = view.readGlobal();
      var current = { horizon: model.horizon(), inflation: model.inflation() };
      var bad = [];
      var horizon = U.parseNumber(raw.horizon.trim());
      if (!P.isValidHorizon(horizon, raw.unit)) { bad.push('horizon'); horizon = current.horizon.value; }
      var inflation = raw.inflation.trim() === '' ? 0 : U.parseNumber(raw.inflation);
      if (!P.isValidInflation(inflation)) { bad.push('inflation'); inflation = current.inflation; }
      return { values: { horizon: horizon, unit: raw.unit, inflation: inflation }, bad: bad };
    }

    /* Lit une carte de placement. */
    function readPlacement(id) {
      var raw = view.readPlacement(id);
      var current = findPlacement(id);
      var values = { name: raw.name.trim(), mode: raw.mode, freq: parseInt(raw.freq, 10) };
      var bad = [];
      P.KEYS.forEach(function (k) {
        var text = raw[k].trim();
        var v = text === '' ? (P.FIELDS[k].optional ? 0 : NaN) : U.parseNumber(text);
        if (P.isValid(k, v)) values[k] = v;
        else { bad.push(k); values[k] = current ? current[k] : 0; }
      });
      return { values: values, bad: bad };
    }

    /* Redessine la liste ; le contrôleur décide si l'on peut encore ajouter un placement. */
    function showPlacements(focusId) {
      var list = model.placements();
      view.renderPlacements(list, list.length < P.MAX_PLACEMENTS, focusId);
    }

    /* Placements réels proposés à la reprise (facultatif : sans les placements réels, la liste reste vide). */
    function showReal() {
      var F = C.Format;
      var items = holdings ? holdings.forSimulation().map(function (x) {
        var parts = ['valeur ' + F.cents(x.value)];
        parts.push(x.rate === null ? 'rendement : pas encore calculable' : 'rendement observé ' + F.percent(x.rate * 100) + ' %');
        parts.push('versé ' + F.cents(x.monthly) + '/mois');
        return { id: x.id, name: x.name, detailText: parts.join(' · ') };
      }) : [];
      view.renderReal(items);
    }

    function render() {
      view.render({ horizon: model.horizon(), inflation: model.inflation(), result: model.result() });
    }

    var handlers = {
      /* Copie les placements réels cochés dans la simulation : capital = valeur d'aujourd'hui. */
      onRealImport: function (ids, opts) {
        if (!holdings) return;
        if (!ids.length) { view.setRealMessage('Cochez d\'abord au moins un placement.'); return; }
        var chosen = holdings.forSimulation().filter(function (x) { return ids.indexOf(x.id) >= 0; });
        var res = model.importPlacements(chosen.map(function (x) {
          return {
            name: x.name, capital: x.value / 100,
            monthly: opts.monthly ? x.monthly / 100 : 0,
            rate: opts.rate && x.rate !== null ? x.rate * 100 : null
          };
        }));
        showPlacements();
        view.uncheckReal();
        var msg = res.added + (res.added > 1 ? ' placements ajoutés' : ' placement ajouté') + ' à la simulation.';
        if (opts.rate && chosen.some(function (x) { return x.rate !== null && x.rate < 0; })) msg += ' Un rendement observé négatif est ramené à 0 % (la simulation n\'accepte pas les rendements négatifs) : corrigez-le si besoin.';
        if (res.skipped) msg += ' ' + res.skipped + ' non ajouté(s) : ' + P.MAX_PLACEMENTS + ' placements au plus (supprimez-en pour faire de la place).';
        view.setRealMessage(msg);
      },

      onGlobalInput: function (key) {
        var r = readGlobal();
        view.markInvalidGlobal(r.bad);
        view.setNote(r.bad.length
          ? 'Valeur à corriger : ' + r.bad.map(function (k) { return k === 'horizon' ? 'durée (entier, 50 ans au plus)' : 'inflation (0 à 20 %)'; }).join(', ') + '.'
          : '');
        model.setGlobal(r.values);
        /* Changer d'unité peut ramener la durée à son maximum : on remet le champ d'accord avec le modèle. */
        if (key === 'unit' && !r.bad.length) view.setGlobal({ horizon: model.horizon().value, unit: model.horizon().unit, inflation: model.inflation() });
      },

      onPlacementInput: function (id, key) {
        var r = readPlacement(id);
        view.markInvalid(id, r.bad);
        view.setNote(r.bad.length ? 'Valeur à corriger : ' + labels(r.bad) + '.' : '');
        if (key === 'mode') view.setMode(id, r.values.mode);
        model.updatePlacement(id, r.values);
      },

      onPlacementAdd: function () {
        var res = model.addPlacement();
        if (!res.ok) { view.setNote('Vous ne pouvez pas simuler plus de ' + P.MAX_PLACEMENTS + ' placements à la fois.'); return; }
        view.setNote('');
        showPlacements(res.placement.id);
      },

      onPlacementRemove: function (id) {
        model.removePlacement(id);
        view.setNote('');
        showPlacements();
      }
    };

    function start() {
      view.bind(handlers);
      view.setGlobal({ horizon: model.horizon().value, unit: model.horizon().unit, inflation: model.inflation() });
      showPlacements();
      model.onChange(render);
      if (holdings) holdings.onChange(showReal);
      showReal();
      render();
    }

    return { start: start };
  }

  C.InvestController = InvestController;
})(typeof window !== 'undefined' ? window : globalThis);
