/*
 * build.js : assemble le projet en UN SEUL fichier HTML (CSS et scripts inclus).
 *
 * Utile pour la page publiée en ligne (un seul fichier à envoyer). Le projet lui-même reste en
 * fichiers séparés : vous n'avez besoin de ce script que si vous voulez un fichier unique.
 *
 *   Usage :  node tools/build.js
 *   Produit : dist/carnet-depenses.html   (fichier autonome, à ouvrir ou à héberger)
 *             dist/page-publiee.html      (même contenu, sans l'enveloppe <html>, pour la page publiée en ligne)
 */
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

var html = read('index.html');

/* La feuille de style. */
html = html.replace(/<link rel="stylesheet" href="(css\/[^"]+)">/g, function (_, href) {
  return '<style>\n/* ===== ' + href + ' ===== */\n' + read(href).replace(/\s+$/, '') + '\n</style>';
});

/* Les scripts, dans l'ordre de la page. */
html = html.replace(/<script src="(js\/[^"]+)"><\/script>/g, function (_, src) {
  return '<script>\n/* ===== ' + src + ' ===== */\n' + read(src).replace(/\s+$/, '') + '\n</script>';
});

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'carnet-depenses.html'), html);

/* Variante pour la page publiée : sans doctype, <html>, <head> et <body> (l'hébergeur les ajoute). */
var hosted = html.split('\n').filter(function (line) {
  return !/^\s*(<!doctype|<html|<head>|<\/head>|<body>|<\/body>|<\/html>|<meta charset|<meta name="viewport")/i.test(line);
}).join('\n').replace('<title>Carnet de dépenses</title>',
  '<title>Carnet de dépenses</title>\n<meta name="claude:viewport-fit-sides" content="cover">');
fs.writeFileSync(path.join(root, 'dist', 'page-publiee.html'), hosted);

console.log('OK : dist/carnet-depenses.html (' + html.length + ' octets), dist/page-publiee.html (' + hosted.length + ' octets)');
