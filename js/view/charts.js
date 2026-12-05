/*
 * VUE · charts.js
 * Le graphique en barres empilées, partagé par « Simulation immobilière » (capital et intérêts)
 * et « Placements » (montant versé et gains). Il dessine ce qu'on lui donne, rien de plus.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var D = C.Dom, el = D.el, svg = D.svg;

  function niceMax(v) {
    if (v <= 0) return 1;
    var exp = Math.pow(10, Math.floor(Math.log10(v)));
    var f = v / exp;
    var nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return nice * exp;
  }
  function kEur(v) { return v >= 1000 ? Math.round(v / 1000) + ' k€' : Math.round(v) + ' €'; }

  /*
   * host  : l'élément de page où dessiner
   * opts  : { rows: [{ label, a, b, tip }], ariaLabel, emptyText }
   *         a = partie du bas (couleur d'accent), b = partie du haut (deuxième couleur),
   *         label = repère sous la barre, tip = texte au survol.
   */
  function stackedBars(host, opts) {
    host.textContent = '';
    var rows = opts.rows;
    if (!rows.length) { host.appendChild(el('p', 'empty', opts.emptyText || '')); return; }
    var W = 640, H = 250, L = 52, R = 8, T = 10, B = 28;
    var pw = W - L - R, ph = H - T - B;
    var maxV = rows.reduce(function (m, r) { return Math.max(m, r.a + r.b); }, 0);
    var top = niceMax(maxV);
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.ariaLabel });
    var ticks = 4;
    for (var i = 0; i <= ticks; i++) {
      var val = top * i / ticks, y = T + ph - ph * i / ticks;
      s.appendChild(svg('line', { x1: L, x2: W - R, y1: y, y2: y, style: 'stroke: var(--line); stroke-width: 1' }));
      s.appendChild(svg('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', style: 'fill: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums' }, kEur(val)));
    }
    var slot = pw / rows.length, bw = Math.max(3, slot * 0.7);
    var step = Math.ceil(rows.length / 12);
    rows.forEach(function (r, idx) {
      var x = L + slot * idx + (slot - bw) / 2;
      var ha = ph * r.a / top, hb = ph * r.b / top;
      var g = svg('g');
      g.appendChild(svg('title', {}, r.tip));
      g.appendChild(svg('rect', { x: x, y: T + ph - ha, width: bw, height: Math.max(0, ha), style: 'fill: var(--accent)' }));
      g.appendChild(svg('rect', { x: x, y: T + ph - ha - hb, width: bw, height: Math.max(0, hb), style: 'fill: var(--s2)' }));
      s.appendChild(g);
      if (idx % step === 0) {
        s.appendChild(svg('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', style: 'fill: var(--muted); font-size: 11px' }, r.label));
      }
    });
    host.appendChild(s);
  }

  C.Charts = { stackedBars: stackedBars };
})(typeof window !== 'undefined' ? window : globalThis);
