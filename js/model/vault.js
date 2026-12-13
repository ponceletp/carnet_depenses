/*
 * MODÈLE · vault.js  (le coffre : chiffrer et déchiffrer un texte avec une phrase secrète)
 *
 * Avant d'envoyer vos données en ligne, elles sont chiffrées ICI, sur votre appareil. Le service en ligne ne reçoit
 * qu'un texte illisible : sans votre phrase secrète, personne (même pas lui, même pas moi) ne peut le lire.
 *
 * Technique : la phrase est transformée en clé par PBKDF2 (SHA-256, 250 000 tours, « sel » aléatoire), puis le texte est
 * chiffré en AES-256-GCM (IV aléatoire). GCM détecte aussi une phrase fausse ou un texte modifié.
 * Résultat : un petit texte JSON { v, kdf, iter, salt, iv, data } (tout en base64).
 *
 * Utilise l'API Web Crypto du navigateur (disponible en https et sur localhost). Les fonctions renvoient des promesses.
 */
(function (root) {
  var C = root.Carnet = root.Carnet || {};

  var ITERATIONS = 250000;
  var VERSION = 1;

  function subtle() { return root.crypto && root.crypto.subtle ? root.crypto.subtle : null; }

  function toB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return root.btoa(s);
  }
  function fromB64(text) {
    var s = root.atob(text), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function deriveKey(pass, salt, iterations, usage) {
    var enc = new root.TextEncoder();
    return subtle().importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return subtle().deriveKey({ name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, [].concat(usage));
    });
  }

  /* Chiffre `text`. Promesse : { ok: true, text } ou { ok: false, error: 'unavailable' | 'empty-passphrase' }. */
  function encrypt(text, pass) {
    if (!subtle()) return Promise.resolve({ ok: false, error: 'unavailable' });
    if (!pass) return Promise.resolve({ ok: false, error: 'empty-passphrase' });
    var salt = root.crypto.getRandomValues(new Uint8Array(16));
    var iv = root.crypto.getRandomValues(new Uint8Array(12));
    return deriveKey(pass, salt, ITERATIONS, 'encrypt').then(function (key) {
      return subtle().encrypt({ name: 'AES-GCM', iv: iv }, key, new root.TextEncoder().encode(text));
    }).then(function (buf) {
      return { ok: true, text: JSON.stringify({ v: VERSION, kdf: 'PBKDF2-SHA256', iter: ITERATIONS, salt: toB64(salt), iv: toB64(iv), data: toB64(new Uint8Array(buf)) }) };
    }, function () { return { ok: false, error: 'unavailable' }; });
  }

  /* Déchiffre. Promesse : { ok: true, text } ou { ok: false, error: 'unavailable' | 'format' | 'bad-passphrase' }. */
  function decrypt(envelope, pass) {
    if (!subtle()) return Promise.resolve({ ok: false, error: 'unavailable' });
    var e;
    try {
      e = JSON.parse(envelope);
      if (!e || e.v !== VERSION || e.kdf !== 'PBKDF2-SHA256' || !Number.isInteger(e.iter) || e.iter < 1 || e.iter > 5000000) throw new Error('format');
      e = { iter: e.iter, salt: fromB64(e.salt), iv: fromB64(e.iv), data: fromB64(e.data) };
    } catch (err) { return Promise.resolve({ ok: false, error: 'format' }); }
    return deriveKey(pass || '', e.salt, e.iter, 'decrypt').then(function (key) {
      return subtle().decrypt({ name: 'AES-GCM', iv: e.iv }, key, e.data);
    }).then(function (buf) {
      return { ok: true, text: new root.TextDecoder().decode(buf) };
    }, function () { return { ok: false, error: 'bad-passphrase' }; });
  }

  /* ---------------- Décompte PARTAGÉ : une clé commune, plusieurs petits messages ----------------
   * Pour le partage entre deux personnes, chaque ligne est chiffrée séparément. Dériver la clé (250 000 tours) à chaque
   * ligne serait trop lent : on la dérive UNE fois, à partir de la phrase commune et d'un « sel » conservé dans un petit
   * texte de contrôle (`check`) que les deux personnes possèdent. Ce texte sert aussi à vérifier que la phrase est la bonne.
   * Les deux phrases (celle du compte et celle du partage) sont indépendantes. */
  var CHECK_TEXT = 'carnet-ok';

  /* Crée (check = null) ou rouvre (check = texte de contrôle) la clé d'un partage.
   * Promesse : { ok, key, check } | { ok: false, error: 'unavailable' | 'empty-passphrase' | 'format' | 'bad-passphrase' }. */
  function openGroup(pass, check) {
    if (!subtle()) return Promise.resolve({ ok: false, error: 'unavailable' });
    if (!pass) return Promise.resolve({ ok: false, error: 'empty-passphrase' });
    if (check === null || check === undefined) {
      var salt = root.crypto.getRandomValues(new Uint8Array(16));
      return deriveKey(pass, salt, ITERATIONS, ['encrypt', 'decrypt']).then(function (key) {
        return seal(key, CHECK_TEXT).then(function (sealed) {
          return { ok: true, key: key, check: JSON.stringify({ v: VERSION, iter: ITERATIONS, salt: toB64(salt), c: sealed }) };
        });
      }, function () { return { ok: false, error: 'unavailable' }; });
    }
    var e;
    try {
      e = JSON.parse(check);
      if (!e || e.v !== VERSION || !Number.isInteger(e.iter) || e.iter < 1 || e.iter > 5000000 || typeof e.c !== 'string') throw new Error('format');
      e = { iter: e.iter, salt: fromB64(e.salt), c: e.c };
    } catch (err) { return Promise.resolve({ ok: false, error: 'format' }); }
    return deriveKey(pass, e.salt, e.iter, ['encrypt', 'decrypt']).then(function (key) {
      return unseal(key, e.c).then(function (r) {
        return r.ok && r.text === CHECK_TEXT ? { ok: true, key: key, check: check } : { ok: false, error: 'bad-passphrase' };
      });
    }, function () { return { ok: false, error: 'unavailable' }; });
  }

  /* Chiffre un message avec la clé du partage : texte « iv.données » en base64. */
  function seal(key, text) {
    var iv = root.crypto.getRandomValues(new Uint8Array(12));
    return subtle().encrypt({ name: 'AES-GCM', iv: iv }, key, new root.TextEncoder().encode(text)).then(function (buf) {
      return toB64(iv) + '.' + toB64(new Uint8Array(buf));
    });
  }
  /* Promesse : { ok: true, text } ou { ok: false }. */
  function unseal(key, sealed) {
    try {
      var parts = String(sealed).split('.');
      if (parts.length !== 2) return Promise.resolve({ ok: false });
      return subtle().decrypt({ name: 'AES-GCM', iv: fromB64(parts[0]) }, key, fromB64(parts[1])).then(
        function (buf) { return { ok: true, text: new root.TextDecoder().decode(buf) }; },
        function () { return { ok: false }; });
    } catch (e) { return Promise.resolve({ ok: false }); }
  }

  C.Vault = { encrypt: encrypt, decrypt: decrypt, openGroup: openGroup, seal: seal, unseal: unseal, ITERATIONS: ITERATIONS };
})(typeof window !== 'undefined' ? window : globalThis);
