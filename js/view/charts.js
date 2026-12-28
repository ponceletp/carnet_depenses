/*
 * VUE · charts.js
 * Les graphiques. Ils dessinent ce qu'on leur donne, rien de plus.
 *   stackedBars : barres empilées, partagé par « Simulation immobilière » (capital et intérêts)
 *                 et la simulation de « Placements » (montant versé et gains) ;
 *   lines       : courbes (patrimoine, valeur des placements). Option zoom : l'axe ne part pas de 0 mais un peu sous le minimum.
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

  /*
   * host : l'élément de page où dessiner
   * opts : { labels: [texte], series: [{ values: [euros], color, dashed }], tips: [texte], ariaLabel, emptyText }
   *        labels[i] = repère sous le point i ; tips[i] = texte au survol du point i (toutes les courbes).
   */
  function lines(host, opts) {
    host.textContent = '';
    var n = opts.labels.length;
    if (!n) { host.appendChild(el('p', 'empty', opts.emptyText || '')); return; }
    var W = 640, H = 250, L = 52, R = 12, T = 10, B = 28;
    var pw = W - L - R, ph = H - T - B;
    var all = [];
    opts.series.forEach(function (sr) { all = all.concat(sr.values); });
    var maxV = Math.max.apply(null, all.concat([0])), minV = Math.min.apply(null, all.concat([0]));
    /* Graduations « rondes » (1, 2, 2,5 ou 5 × 10^n) : 4 intervalles égaux au-dessus de 0 (et en dessous si besoin). */
    var step, top, bottom;
    if (opts.zoom) {
      /* Échelle « zoomée » : l'axe ne part pas de 0 mais un peu sous le minimum, pour bien voir les variations. */
      var basis = [];
      opts.series.forEach(function (sr, i) { if (!opts.focus || opts.focus.indexOf(i) >= 0) basis = basis.concat(sr.values); });   // focus : courbes qui fixent l'échelle
      var lo = Math.min.apply(null, basis), hi = Math.max.apply(null, basis), range = hi - lo;
      if (range < Math.max(Math.abs(hi), 1) * 0.02) range = Math.max(Math.abs(hi) * 0.1, 10);   // courbe presque plate
      step = niceMax((range * 1.3) / 4);
      bottom = Math.floor((lo - range * 0.15) / step) * step;
      if (lo >= 0 && bottom < 0) bottom = 0;
      top = Math.ceil((hi + range * 0.1) / step) * step;
      if (top <= bottom) top = bottom + step * 4;
    } else {
      step = niceMax(Math.max(maxV, -minV) / 4);
      top = Math.max(step, Math.ceil(maxV / step) * step); bottom = minV < 0 ? Math.floor(minV / step) * step : 0;
    }
    function axisText(v) {
      var a = Math.abs(v), t = a >= 1000 ? String(Math.round(a / 100) / 10).replace('.', ',') + ' k€' : Math.round(a) + ' €';
      return (v < 0 ? '−' : '') + t;
    }
    function y(v) { return T + ph - ph * (v - bottom) / (top - bottom); }
    function x(i) { return n === 1 ? L + pw / 2 : L + pw * i / (n - 1); }

    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.ariaLabel });
    var ticks = Math.round((top - bottom) / step);
    for (var k = 0; k <= ticks; k++) {
      var val = bottom + step * k, yy = y(val);
      s.appendChild(svg('line', { x1: L, x2: W - R, y1: yy, y2: yy, style: 'stroke: var(--line); stroke-width: 1' }));
      s.appendChild(svg('text', { x: L - 6, y: yy + 4, 'text-anchor': 'end', style: 'fill: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums' },
        axisText(val)));
    }
    var every = Math.ceil(n / 8);
    opts.labels.forEach(function (lab, i) {
      if (i === n - 1 || (i % every === 0 && n - 1 - i >= every * 0.6)) {   // toujours le dernier, sans chevauchement
        s.appendChild(svg('text', { x: x(i), y: H - 8, 'text-anchor': i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle', style: 'fill: var(--muted); font-size: 11px' }, lab));
      }
    });
    var clipId = 'clip' + Math.random().toString(36).slice(2, 8);
    var defs = svg('defs'), cp = svg('clipPath', { id: clipId });
    cp.appendChild(svg('rect', { x: L, y: T - 4, width: pw + 8, height: ph + 8 })); defs.appendChild(cp); s.appendChild(defs);
    var outside = false;
    opts.series.forEach(function (sr) {
      var d = sr.values.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join(' ');
      s.appendChild(svg('path', { d: d, fill: 'none', 'clip-path': 'url(#' + clipId + ')', style: 'stroke: ' + sr.color + '; stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round' +
        (sr.dashed ? '; stroke-dasharray: 6 5' : '') }));
      if (n === 1 || n <= 24) {
        sr.values.forEach(function (v, i) { if (v < bottom || v > top) { outside = true; return; } s.appendChild(svg('circle', { cx: x(i), cy: y(v), r: 3, style: 'fill: ' + sr.color })); });
      }
    });
    /* Zones de survol invisibles, une par point : le texte d'aide donne toutes les valeurs de ce point. */
    var slot = n === 1 ? pw : pw / (n - 1);
    opts.labels.forEach(function (lab, i) {
      var g = svg('g');
      g.appendChild(svg('title', {}, opts.tips ? opts.tips[i] : lab));
      g.appendChild(svg('rect', { x: x(i) - slot / 2, y: T, width: slot, height: ph, style: 'fill: transparent' }));
      s.appendChild(g);
    });
    host.appendChild(s);
    if (opts.zoom && bottom !== 0) host.appendChild(el('p', 'note chart-note', 'L\'échelle verticale ne part pas de zéro, pour mieux voir les variations.' + (outside ? ' Une courbe trop éloignée sort du cadre ; survolez un point pour voir ses valeurs.' : '')));
  }

  C.Charts = { stackedBars: stackedBars, lines: lines };
})(typeof window !== 'undefined' ? window : globalThis);
