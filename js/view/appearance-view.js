/*
 * VUE · appearance-view.js  (le réglage « Apparence » et l'application du look à la page)
 *
 * Elle dessine le choix du look et du mode, signale le choix au contrôleur, et pose sur la page
 * les attributs data-look / data-theme que css/themes.css utilise. Elle ne connaît pas le modèle.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom;
  var $ = D.$, el = D.el;

  function AppearanceView() {
    var h = {};

    function bind(handlers) {
      h = handlers;
      $('look-mode').addEventListener('change', function () { if (h.onMode) h.onMode($('look-mode').value); });
    }

    /* Applique sur la page. mode « auto » : aucun attribut, la page suit alors l'appareil. */
    function apply(state, themeColor) {
      var html = document.documentElement;
      html.dataset.look = state.look;
      if (state.mode === 'light' || state.mode === 'dark') html.dataset.theme = state.mode; else delete html.dataset.theme;
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta && themeColor) meta.setAttribute('content', themeColor);
    }

    function render(state, looks, modes, lookName) {
      var box = $('look-list');
      box.textContent = '';
      box.appendChild(el('legend', '', 'Apparence'));
      looks.forEach(function (l) {
        var input = el('input');
        input.type = 'radio'; input.name = 'look'; input.value = l.id;
        input.checked = l.id === state.look;
        input.addEventListener('change', function () { if (input.checked && h.onLook) h.onLook(l.id); });
        var sw = el('span', 'sw');
        l.swatch.forEach(function (c) { var i = el('i'); i.style.background = c; sw.appendChild(i); });
        var lab = el('label', 'look');
        [input, sw, el('span', 'nm', l.name), el('span', 'ds', l.desc)].forEach(function (n) { lab.appendChild(n); });
        box.appendChild(lab);
      });
      var sel = $('look-mode');
      D.setOptions(sel, modes.map(function (m) { return { value: m.id, label: m.name }; }), state.mode);
      $('look-sum').textContent = lookName;
    }

    return { bind: bind, render: render, apply: apply };
  }

  C.AppearanceView = AppearanceView;
})(typeof window !== 'undefined' ? window : globalThis);
