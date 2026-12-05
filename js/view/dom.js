/*
 * VUE · dom.js
 * Petits outils pour fabriquer des morceaux de page. Utilisés uniquement par les fichiers de la vue.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom = {};

  D.$ = function (id) { return document.getElementById(id); };

  /* Crée un élément : tag, classe(s) CSS, texte (le texte est inséré tel quel, jamais interprété comme du HTML). */
  D.el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /* Éléments de dessin SVG (graphiques). */
  var SVGNS = 'http://www.w3.org/2000/svg';
  D.svg = function (tag, attrs, text) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (a) { e.setAttribute(a, attrs[a]); });
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /* Remplit une liste déroulante. options : [{ value, label }]. Garde la valeur `keep` si elle existe encore. */
  D.setOptions = function (select, options, keep) {
    select.textContent = '';
    options.forEach(function (o) {
      var opt = D.el('option', '', o.label);
      opt.value = o.value;
      select.appendChild(opt);
    });
    var wanted = options.some(function (o) { return o.value === keep; }) ? keep : (options[0] ? options[0].value : '');
    select.value = wanted;
  };
})(typeof window !== 'undefined' ? window : globalThis);
