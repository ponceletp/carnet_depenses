/*
 * CONTRÔLEUR · appearance-controller.js  (relie le modèle Appearance et la vue du réglage « Apparence »)
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  function AppearanceController(model, view) {
    function refresh() {
      var s = model.get(), info = model.info(s.look);
      view.apply(s, info.themeColor);
      view.render(s, model.looks(), model.modes(), info.name);
    }

    function start() {
      view.bind({
        onLook: function (id) { model.set({ look: id }); },
        onMode: function (id) { model.set({ mode: id }); }
      });
      model.onChange(refresh);
      refresh();
    }
    return { start: start };
  }

  C.AppearanceController = AppearanceController;
})(typeof window !== 'undefined' ? window : globalThis);
