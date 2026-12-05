/*
 * util.js : petits outils partagés par les trois couches (modèle, vue, contrôleur).
 * Rien ici ne touche à la page (DOM) ni au stockage.
 *
 * Tous les fichiers du projet se rangent dans un seul objet global, `Carnet`,
 * pour fonctionner avec de simples balises <script> (ouverture par double-clic, sans serveur).
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var U = C.Util = {};

  /* ---------- Identifiants et dates ---------- */
  U.pad = function (n) { return (n < 10 ? '0' : '') + n; };
  U.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  /* « 2026-11 » pour une date. */
  U.ym = function (d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1); };
  U.monthDate = function (m) { var p = m.split('-'); return new Date(+p[0], +p[1] - 1, 1); };
  U.shiftMonth = function (m, delta) {
    var d = U.monthDate(m);
    return U.ym(new Date(d.getFullYear(), d.getMonth() + delta, 1));
  };
  U.todayISO = function () {
    var d = new Date();
    return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate());
  };

  /* ---------- Lecture de ce que tape l'utilisateur ---------- */

  /* Montant en centimes. Accepte « 12,5 », « 12.50 », « 1 250 € ». Renvoie null si invalide.
   * Options : signed (autorise le moins), allowZero (autorise 0). */
  U.parseCents = function (text, opts) {
    opts = opts || {};
    var t = String(text).replace(/\s/g, '').replace('€', '').replace(',', '.');
    var re = opts.signed ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/;
    if (!re.test(t)) return null;
    var cents = Math.round(parseFloat(t) * 100) || 0;
    if (cents === 0 && !opts.allowZero) return null;
    return cents;
  };

  /* Nombre décimal (« 3,5 » ou « 3.5 »), NaN si invalide. */
  U.parseNumber = function (text) {
    var t = String(text).replace(/\s/g, '').replace('€', '').replace('%', '').replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
    return parseFloat(t);
  };

  /* ---------- Écriture dans un champ de saisie ---------- */
  U.numberText = function (v) { return String(Math.round(v * 100) / 100).replace('.', ','); };
  U.centsText = function (c) { return String(c / 100).replace('.', ','); };

  /* ---------- Observateur minimal : le modèle « prévient » sans connaître la vue ---------- */
  U.emitter = function () {
    var listeners = [];
    return {
      on: function (fn) { listeners.push(fn); },
      emit: function () { listeners.slice().forEach(function (fn) { fn(); }); }
    };
  };

  /* ---------- Affichage des nombres (formats belges) ---------- */
  var eurFmt = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR' });
  var eur0Fmt = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  var pctFmt = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 1 });
  var sharesFmt = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 6 });
  var monthFmt = new Intl.DateTimeFormat('fr-BE', { month: 'long', year: 'numeric' });
  var dayFmt = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' });
  var dateFmt = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'short', year: 'numeric' });
  var shortMonthFmt = new Intl.DateTimeFormat('fr-BE', { month: 'short', year: '2-digit' });
  function isoDate(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }

  C.Format = {
    cents: function (c) { return eurFmt.format(c / 100); },            // 1250 -> « 12,50 € »
    euros: function (v) { return eurFmt.format(v); },                  // 12.5 -> « 12,50 € »
    eurosRound: function (v) { return eur0Fmt.format(v); },            // 12.5 -> « 13 € »
    percent: function (v) { return pctFmt.format(v); },                // 3.55 -> « 3,6 »
    shares: function (v) { return sharesFmt.format(v); },              // 4.25 -> « 4,25 » (jusqu'à 6 décimales)
    signedCents: function (c) { return (c > 0 ? '+ ' : c < 0 ? '− ' : '') + eurFmt.format(Math.abs(c) / 100); },
    month: function (m) { return monthFmt.format(U.monthDate(m)); },
    day: function (iso) { return dayFmt.format(isoDate(iso)); },
    date: function (iso) { return dateFmt.format(isoDate(iso)); },              // « 5 déc. 2026 »
    shortMonth: function (iso) { return shortMonthFmt.format(isoDate(iso)); }   // « déc. 26 »
  };
})(typeof window !== 'undefined' ? window : globalThis);
