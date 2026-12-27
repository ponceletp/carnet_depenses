/*
 * MODÈLE · appearance.js  (apparence de l'application)
 *
 * Retient l'apparence choisie (« look ») et le mode clair / sombre. Ce choix est propre à CET appareil :
 * il n'est ni dans la sauvegarde ni dans la synchronisation (un téléphone et un ordinateur peuvent avoir un look différent).
 * Le modèle ne touche pas à l'affichage : c'est la vue qui applique le look à la page.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  var LOOKS = [
    { id: 'ardoise',    name: 'Ardoise',    desc: 'Sobre et lumineux, bleu, onglets soulignés.', themeColor: '#1f4fd8', swatch: ['#1f4fd8', '#f4f6f9', '#ffffff'] },
    { id: 'encre',      name: 'Encre',      desc: 'Menu latéral foncé sur ordinateur, vert d\'eau.', themeColor: '#0f1b33', swatch: ['#0f1b33', '#0b7d71', '#f5f7fa'] },
    { id: 'registre',   name: 'Registre',   desc: 'Bandeau vert, présentation dense de registre.', themeColor: '#0f6b4f', swatch: ['#0f6b4f', '#f7f8f6', '#ffffff'] },
    { id: 'chaleureux', name: 'Chaleureux', desc: 'L\'ancien look : crème et terre cuite, arrondi.', themeColor: '#a84322', swatch: ['#a84322', '#f7f1e6', '#fffaf0'] }
  ];
  var MODES = [
    { id: 'auto', name: 'Automatique (suit l\'appareil)' },
    { id: 'light', name: 'Toujours clair' },
    { id: 'dark', name: 'Toujours sombre' }
  ];
  var DEFAULT_LOOK = 'ardoise', DEFAULT_MODE = 'auto';

  function isLook(v) { return LOOKS.some(function (l) { return l.id === v; }); }
  function isMode(v) { return MODES.some(function (m) { return m.id === v; }); }

  function Appearance(storage) {
    var bus = C.Util.emitter();
    var raw = storage.read();
    var state = {
      look: raw && isLook(raw.look) ? raw.look : DEFAULT_LOOK,
      mode: raw && isMode(raw.mode) ? raw.mode : DEFAULT_MODE
    };

    function get() { return { look: state.look, mode: state.mode }; }
    function info(id) { return LOOKS.filter(function (l) { return l.id === id; })[0] || LOOKS[0]; }

    /* Change le look et/ou le mode ; les valeurs inconnues sont refusées (renvoie false). */
    function set(change) {
      change = change || {};
      var look = change.look === undefined ? state.look : change.look;
      var mode = change.mode === undefined ? state.mode : change.mode;
      if (!isLook(look) || !isMode(mode)) return false;
      if (look === state.look && mode === state.mode) return true;
      state.look = look; state.mode = mode;
      storage.write({ look: look, mode: mode });
      bus.emit();
      return true;
    }

    return { get: get, set: set, info: info, looks: function () { return LOOKS.slice(); }, modes: function () { return MODES.slice(); }, onChange: bus.on };
  }

  Appearance.LOOKS = LOOKS; Appearance.MODES = MODES;
  C.Appearance = Appearance;
})(typeof window !== 'undefined' ? window : globalThis);
