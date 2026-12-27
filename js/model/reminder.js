/*
 * MODÈLE · reminder.js  (rappel de sauvegarde)
 *
 * Retient quand la dernière sauvegarde a été faite (téléchargée ou copiée) sur CET appareil, et dit si un rappel est dû.
 * Pas de rappel si : le rappel est désactivé, il n'y a pas encore de vraies données (seulement les exemples), ou la
 * synchronisation en ligne est active (les données sont déjà copiées en ligne).
 * Les dates sont des textes AAAA-MM-JJ, passés par l'appelant : le modèle ne lit pas l'horloge.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};
  var ISO = /^\d{4}-\d{2}-\d{2}$/;
  var CHOICES = [15, 30, 90, 0];      // jours entre deux rappels ; 0 = jamais
  var DEFAULT_EVERY = 30, SNOOZE_DAYS = 7;

  function dayNumber(iso) { var p = iso.split('-'); return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000); }
  function plusDays(iso, n) { var d = new Date((dayNumber(iso) + n) * 86400000); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }

  function Reminder(storage) {
    var bus = C.Util.emitter();
    var raw = storage.read() || {};
    var s = {
      lastBackup: ISO.test(raw.lastBackup) ? raw.lastBackup : null,
      since: ISO.test(raw.since) ? raw.since : null,
      snoozeUntil: ISO.test(raw.snoozeUntil) ? raw.snoozeUntil : null,
      every: CHOICES.indexOf(raw.every) >= 0 ? raw.every : DEFAULT_EVERY
    };
    function save() { storage.write(s); bus.emit(); }

    function get() { return { lastBackup: s.lastBackup, every: s.every }; }
    /* Premier jour où l'on a vu de vraies données : le compteur part de là tant qu'aucune sauvegarde n'a été faite. */
    function touch(today, hasData) { if (hasData && !s.since && !s.lastBackup && ISO.test(today)) { s.since = today; save(); } }
    function markBackup(today) { if (!ISO.test(today)) return; s.lastBackup = today; s.snoozeUntil = null; save(); }
    function snooze(today) { if (!ISO.test(today)) return; s.snoozeUntil = plusDays(today, SNOOZE_DAYS); save(); }
    function setEvery(n) { n = +n; if (CHOICES.indexOf(n) < 0) return false; s.every = n; s.snoozeUntil = null; save(); return true; }

    /* ctx : { hasData, synced }. Renvoie { due, days (depuis la dernière sauvegarde ou le début), never }. */
    function status(today, ctx) {
      ctx = ctx || {};
      var ref = s.lastBackup || s.since;
      var out = { due: false, days: ref ? Math.max(0, dayNumber(today) - dayNumber(ref)) : 0, never: !s.lastBackup };
      if (!s.every || !ctx.hasData || ctx.synced || !ref) return out;
      if (s.snoozeUntil && today < s.snoozeUntil) return out;
      out.due = out.days >= s.every;
      return out;
    }

    return { get: get, touch: touch, markBackup: markBackup, snooze: snooze, setEvery: setEvery, status: status, onChange: bus.on };
  }

  Reminder.CHOICES = CHOICES;
  C.Reminder = Reminder;
})(typeof window !== 'undefined' ? window : globalThis);
