# Carnet de dépenses (version Modèle-Vue-Contrôleur)

Application web 100 % JavaScript, sans framework et sans serveur. Vos données restent dans votre navigateur.

**Pour l'ouvrir : double-cliquez sur `index.html`.**

## Commandes (Node.js requis)

```
npm test          vérifie le modèle (comptes, prêt, placements)
npm run build     fabrique le fichier unique dans dist/ (pour la page publiée en ligne)
```

## Les trois couches

```
        l'utilisateur clique, tape
                  │
                  ▼
   VUE  ──────────────►  CONTRÔLEUR  ──────────────►  MODÈLE
 (js/view/)   « il a      (js/controller/)  « ajoute     (js/model/)
              cliqué »                       ce compte »
   ▲                           │                            │
   │      données prêtes       │       « ça a changé »      │
   └───────────────────────────┴────────────────────────────┘
```

| Couche | Rôle | Ce qu'elle ne fait JAMAIS |
|---|---|---|
| **Modèle** | Les données et les règles : qu'est-ce qu'un solde, qu'est-ce qui est refusé, comment se calcule un prêt. Il enregistre et prévient quand quelque chose change. | Toucher à la page. Il ne connaît ni la vue ni le contrôleur. |
| **Vue** | Dessiner la page à partir de données toutes prêtes, et signaler les clics. | Décider quoi que ce soit, ou lire le modèle. |
| **Contrôleur** | Écouter la vue, transformer le texte tapé en nombres, demander au modèle d'agir, traduire ses refus en phrases, puis redonner des données à la vue. Il garde l'état de l'écran (mois affiché, filtres...). | Fabriquer des morceaux de page ou calculer des soldes. |

## Les fichiers

```
index.html                       la page (le squelette HTML et l'ordre de chargement)
css/style.css                    l'apparence

js/util.js                       outils partagés : lire « 12,5 », afficher « 12,50 € », dates
js/model/storage.js              où les données sont conservées (le navigateur, ou la mémoire pour les tests)
js/model/ledger.js               comptes, dépenses, revenus, transferts, budget, sauvegarde
js/model/loan.js                 les mathématiques du prêt (fonctions pures)
js/model/simulation.js           les paramètres d'une simulation immobilière et les scénarios enregistrés
js/model/invest.js               les mathématiques des placements (capitalisation, dividendes, taxe, inflation)
js/model/portfolio.js            la liste des placements simulés (8 au plus), la durée, l'inflation
js/model/tracking.js             les mathématiques du suivi RÉEL (valeur à une date, gain, rendement annualisé, évolution)
js/model/holdings.js             vos placements réels et leur historique (versements, retraits, relevés)
js/model/backup.js               la sauvegarde COMPLÈTE (toutes les parties en un fichier, avec numéro de version)
js/model/vault.js                chiffrer / déchiffrer un texte avec une phrase secrète (AES-256)
js/model/cloud.js                le client du service en ligne (Supabase) : connexion, lecture, écriture conditionnelle
js/model/sync.js                 la synchronisation entre appareils (quand envoyer, reprendre, signaler un conflit)

js/view/dom.js                   petits outils pour fabriquer des éléments de page
js/view/budget-view.js           l'onglet « Mes comptes »
js/view/simulation-view.js       l'onglet « Simulation immobilière » (dont le graphique)
js/view/invest-view.js           l'onglet « Placements », partie « Simulation »
js/view/tracking-view.js         l'onglet « Placements », partie « Mes placements réels »
js/view/charts.js                le graphique en barres, partagé par les deux simulations
js/view/tabs-view.js             les trois onglets

js/controller/budget-controller.js
js/controller/simulation-controller.js
js/controller/invest-controller.js
js/controller/tracking-controller.js   relie le suivi réel à ses données ET aux comptes (versements débités)
js/main.js                       assemble le tout au démarrage

package.json                     les commandes du projet (npm test, npm run build)
tests/test-model.js              teste le modèle sans navigateur   →  npm test
tools/build.js                   assemble tout en un seul fichier  →  npm run build  (écrit dans dist/)
dist/                            les fichiers uniques produits par build.js (non enregistrés dans git : recréez-les avec npm run build)
```

Les scripts sont de simples balises `<script>` dans `index.html`, dans l'ordre : outils, modèle, vue, contrôleur, `main.js`. Tout est rangé dans un objet global `Carnet`.

## Où modifier quoi ?

- **Une nouvelle catégorie de dépense** : `EXPENSE_CATEGORIES` en haut de `js/model/ledger.js`.
- **Un texte, une couleur, une disposition** : la vue (`js/view/`) et `css/style.css`.
- **Une nouvelle règle** (par exemple refuser une dépense dans le futur) : dans le modèle, `addItem` de `ledger.js`, qui renvoie un code d'erreur. Ajoutez ensuite la phrase correspondante dans `MESSAGES` en haut de `budget-controller.js`.
- **Un nouveau calcul** : une fonction dans le modèle. La vue n'a qu'à l'afficher.
- **Conserver les données autrement** (un serveur, un fichier) : écrivez un stockage avec `read()` et `write()` dans `storage.js`, puis donnez-le aux modèles dans `main.js`.

Règle simple pour s'y retrouver : si le code parle de **données ou de règles**, c'est le modèle ; s'il parle de **balises ou d'affichage**, c'est la vue ; s'il **relie** les deux ou retient **ce que l'écran est en train de montrer**, c'est le contrôleur.

## Vos données

Elles sont enregistrées dans le navigateur (`localStorage`, clés `carnet-depenses-v1`, `carnet-simulation-v1`, `carnet-placements-v1` et `carnet-suivi-placements-v1` et `carnet-entre-nous-v1`), exactement comme avant : elles sont retrouvées telles quelles. Elles ne passent pas d'un navigateur ou d'un appareil à l'autre : utilisez « Sauvegarde et restauration » (en bas de « Mes comptes ») pour les déplacer.

Cette sauvegarde est **complète** : comptes, simulation immobilière, placements simulés, placements réels (et les anciennes données « Entre nous »), en un seul fichier (`carnet-depenses-AAAA-MM-JJ.json`) avec un numéro de version du format. Téléchargez-la régulièrement. Pour restaurer, choisissez le fichier puis cliquez sur « Restaurer » : tout est vérifié avant d'écrire, et si le fichier est abîmé rien ne change. Une ancienne sauvegarde (comptes seulement) reste restaurable ; elle ne touche pas aux placements.

## L'onglet « Synchro » : plusieurs appareils

Pour retrouver les mêmes données sur l'ordinateur et le téléphone : un service en ligne gratuit (Supabase) conserve une copie **chiffrée sur votre appareil** (phrase secrète, AES-256) ; il ne peut pas la lire. Mise en place pas à pas, avec le script SQL : **docs/synchronisation.md**. Les réglages de synchronisation restent sur chaque appareil (ils ne sont pas dans la sauvegarde). En cas de modifications sur deux appareils à la fois, rien n'est écrasé : l'application vous demande quelle version garder.

## L'ancien onglet « Entre nous » (retiré)

L'onglet « Entre nous » (régler ses comptes avec une personne, avec partage à deux) a été retiré : les groupes de dépenses et les remboursements liés couvrent mieux ce besoin. Rien n'est effacé : les décomptes déjà saisis restent dans le navigateur (`carnet-entre-nous-v1`), dans la sauvegarde et dans la synchronisation, simplement sans être affichés, et une sauvegarde ancienne qui les contient se restaure sans erreur. Les dépenses que cet onglet avait créées dans « Mes comptes » sont de vraies dépenses, désormais modifiables comme les autres. Les tables du partage en ligne éventuellement créées dans Supabase ne servent plus (on peut les laisser ou les supprimer).

## L'onglet « Placements » : mes placements réels

Pour suivre l'argent que vous avez vraiment placé. Trois sortes d'opérations :

- **Versement** : vous ajoutez de l'argent. Il est retiré du compte choisi dans « Mes comptes » (opération « Placement », qui ne compte ni comme dépense ni dans le budget). Choisissez « Aucun » pour un versement ancien déjà compté ailleurs.
- **Retrait** : vous reprenez de l'argent. Il est ajouté au compte choisi.
- **Relevé** : la valeur totale du placement à une date, lue sur votre relevé ou votre application. Rien ne bouge dans vos comptes.

**Frais d'entrée et de sortie** : le montant d'un versement est la somme réellement placée ; si votre compte est débité d'un autre montant (frais d'entrée), indiquez-le dans « Montant prélevé du compte ». C'est ce montant qui sort du compte dans « Mes comptes », et l'écart apparaît comme « frais » dans l'historique et sur la carte. Même chose pour un retrait (« Montant crédité sur le compte »). Pour une ligne déjà saisie, le bouton « Compte » de l'historique corrige le montant, y compris dans « Mes comptes ». Par défaut, le gain se mesure par rapport à la somme placée ; la case « Gain réel : compter les frais » le mesure par rapport à ce qui est vraiment sorti de votre poche (versé net + frais) : gain réel = gain − frais, et le rendement annualisé part des montants réellement prélevés. Ce choix est conservé.

**Nombre de parts (facultatif)** : indiquez-le à chaque versement (parts achetées) et à chaque retrait (parts vendues). Le prix d'une part ce jour-là est montant ÷ parts, et la valeur du placement est calculée automatiquement : parts détenues × ce prix. Il faut les parts de TOUS les versements et retraits d'un placement ; pour les anciennes lignes, utilisez le bouton « Parts » de l'historique. Un relevé saisi le même jour l'emporte sur ce calcul.

**Type et blocage** (facultatifs) : chaque placement peut avoir un type (actions / ETF, épargne-pension, assurance-vie, compte d'épargne, obligations, autre) et une date de blocage. Le bouton « Modifier » de la carte les change à tout moment. La liste déroulante « Placements affichés » au-dessus du graphique choisit les placements dessinés dans la courbe d'évolution (utile pour cacher un placement bloqué) ; un placement masqué reste compté dans le total, le gain et la répartition.

Le résumé se calcule à la date de votre choix : valeur, versé net (versements moins retraits), gain ou perte, rendement annualisé (qui tient compte de la date de chaque versement, comme la fonction XIRR des tableurs), répartition et évolution mois par mois. Entre deux relevés, la valeur est **estimée** : dernier relevé, plus les versements et moins les retraits faits depuis.

Supprimer un versement ou un placement retire aussi les mouvements correspondants de vos comptes (bouton « Annuler » pendant quelques secondes). La « Sauvegarde et restauration » de « Mes comptes » ne contient pas encore cet historique.

**Rapport par mois** : un volet « Rapport par mois » estime ce que les placements rapportent chaque mois : la variation du gain (valeur − net versé, frais non compris) d'un mois à l'autre, en moyenne sur les 3, 6 ou 12 derniers mois complets (choix retenu sur l'appareil et dans la sauvegarde). Le mois en cours n'entre pas dans la moyenne (il est indiqué à part). Un placement récent ne compte qu'à partir de son premier mois. Il tient compte du choix « Placements affichés ». Un mois sans relevé de valeur compte 0 puis le suivant rattrape : plus la période est longue, plus la moyenne est fiable.

## L'onglet « Placements » : simulation

Chaque placement a un type : **capitalisation** (les gains sont réinvestis et produisent eux-mêmes des gains) ou **dividendes** (le capital ne grandit pas ; les dividendes sont versés chaque mois, trimestre, semestre ou année). Hypothèses du calcul, toutes dans `js/model/invest.js` :

- les versements mensuels arrivent en fin de mois ;
- les frais annuels sont retirés du rendement annuel ;
- la taxe s'applique à chaque dividende versé ; pour une capitalisation, aux gains « comme si vous vendiez à la fin » ;
- l'inflation sert seulement à afficher la valeur en euros d'aujourd'hui ;
- l'exonération annuelle sur les dividendes n'est pas modélisée.

Les rendements sont des hypothèses que vous saisissez : ce n'est ni une prévision ni un conseil en investissement.

## Application installable

L'application peut être installée sur un téléphone ou un ordinateur et s'ouvrir sans connexion (`manifest.webmanifest`, `sw.js`, `js/pwa.js`, dossier `icons/`). Voir `docs/application-installable.md`.


## Apparence

Quatre looks au choix (Ardoise, Encre, Registre, Chaleureux), chacun en clair et en sombre : onglet « Mes comptes » → Réglages → **Apparence**. Le choix est propre à l'appareil (il n'est ni dans la sauvegarde ni dans la synchronisation).
Les couleurs, polices et formes sont dans `css/themes.css` (un bloc de variables par look) ; la logique est dans `js/model/appearance.js`, `js/view/appearance-view.js` et `js/controller/appearance-controller.js`. Sur téléphone, les onglets passent en barre fixe en bas de l'écran.

## Notes, photos de tickets et bouton « + »

Chaque opération peut avoir une **note** (300 caractères, elle voyage avec l'opération : sauvegarde et synchronisation) et une **photo de ticket** (réduite à 1400 px, JPEG ; gardée seulement sur l'appareil, dans IndexedDB : `js/model/receipts.js`, `Storage.blobs`). Les photos des opérations supprimées sont effacées au démarrage suivant. Sur téléphone, le bouton « + » (onglet « Mes comptes ») ouvre la saisie en plein écran.

## Recherche et rappel de sauvegarde

- **Recherche** (« Opérations ») : sur tous les mois, par mots (description, note, catégorie, compte), montants (`>100`, `<=50`, `=12,50`) et périodes (`2026`, `2026-11`) ; voir `js/model/search.js`.
- **Rappel de sauvegarde** : un bandeau apparaît quand la dernière sauvegarde (téléchargée ou copiée) date de plus de 15 jours, 1 mois (par défaut) ou 3 mois, selon le réglage dans « Sauvegarde et restauration ». Pas de rappel avec la synchronisation active ou sans vraies données. Retenu sur l'appareil seulement : `js/model/reminder.js`.

## Opérations à venir

Une opération datée d'après aujourd'hui est « à venir » : elle n'entre ni dans le solde du compte, ni dans les dépenses / revenus du mois, ni dans les budgets, et elle compte toute seule le jour venu (rien n'est stocké : c'est la date qui décide, voir `isPlanned` dans `js/model/ledger.js`). Elles apparaissent dans un volet « À venir » sous « Opérations », avec « Après les opérations à venir » sur la fiche de chaque compte.

## Tableau de bord : choix de l'année

Le choix de l'année est en haut du tableau de bord et vaut pour tout ce qui concerne le passé : la vue annuelle, mais aussi le patrimoine net et sa courbe (12 mois jusqu'au 31 décembre de l'année choisie). L'année en cours montre la situation d'aujourd'hui. Les budgets gardent leur propre choix de mois.

## Groupes de dépenses

Dans le formulaire d'une dépense, le champ « Groupe de dépenses » permet de la ranger dans un groupe existant ou d'en créer un (« + Nouveau groupe… »), par exemple « Voyage en Espagne ». Dans la liste du mois, les dépenses d'un même groupe sont réunies en UNE ligne repliable avec leur total (un clic la déplie). Chaque dépense garde sa date, sa catégorie et son compte : les statistiques par catégorie, par mois et les budgets restent exacts. Un groupe peut s'étaler sur plusieurs mois (la ligne montre alors la part du mois et le total du groupe). On peut renommer un groupe (✎) ou le dissoudre (⛓) : ses dépenses restent. Dans une recherche, les dépenses sont listées seules avec le nom de leur groupe. Données : `groups` (liste { id, name }) et `groupId` sur les dépenses, conservés dans la sauvegarde. Le total d'un groupe tient compte des remboursements liés.

## Remboursements liés à une dépense

En ajoutant (ou en modifiant) un revenu, le champ « Rembourse une dépense » permet de le lier à une dépense. Le remboursement vient alors en déduction de CETTE dépense : sa catégorie et son mois baissent, le remboursement n'est plus compté comme revenu, et le solde du compte monte quand même (l'argent est rentré). Un remboursement peut être partiel, et une dépense peut en avoir plusieurs, sans jamais dépasser son montant. Un remboursement daté dans le futur ne déduit rien avant sa date. Si la dépense est supprimée, le remboursement redevient un simple revenu. Un remboursement peut aussi viser un GROUPE de dépenses : la déduction est répartie entre ses dépenses au prorata de leurs montants (au centime près), chacune dans son mois et sa catégorie ; si le groupe est dissous, le remboursement redevient un revenu. Le lien est noté `refundOf` (identifiant de la dépense, ou `g:` suivi de l'identifiant du groupe) et conservé dans la sauvegarde. Le récapitulatif d'un compte reste, lui, « de caisse » : il montre le remboursement à sa date.

## Variation par catégorie

Dans le récapitulatif du mois (« Mes comptes »), chaque catégorie de dépenses indique, à côté de sa part du total, de combien son MONTANT a changé par rapport au mois précédent (▲ en rouge si la dépense monte, ▼ en vert si elle baisse, « nouveau » si rien le mois d'avant). Survolez le chiffre pour voir le montant du mois précédent.

## Récapitulatif d'un compte

Dans « Mes comptes », un clic sur le nom d'un compte ouvre son récapitulatif : solde avant et après la période, revenus, dépenses, transferts et placements, variation, courbe et répartition par catégorie. La période est un mois, une année ou un intervalle libre (les opérations à venir ne comptent pas). Le graphique montre soit le solde du compte (total), soit les revenus et dépenses (gains) ; on peut ne pas compter les transferts et placements, et ne garder que certaines catégories. Jusqu'à environ deux mois, la courbe est jour par jour, au-delà mois par mois. Avec un filtre, la courbe du total part de 0 (cumul des opérations gardées) ; les soldes de départ et d'arrivée restent ceux du compte. Rien n'est enregistré : c'est un affichage. Fichiers : `model/accountreport.js` (calcul), `view/account-view.js`, `controller/account-controller.js`.

## Opérations « à vérifier »

Une opération peut être marquée « à vérifier » (une erreur, un document manquant…) : case dans le formulaire ou drapeau ⚑ sur la ligne. Elle prend une teinte discrète et une étiquette ; le bouton « ⚑ À vérifier (N) » sous la recherche (ou la recherche `!` ou `vérifier`) les retrouve dans tous les mois. Le marquage voyage avec l'opération (sauvegarde, synchronisation).

Même chose dans « Placements » : une ligne de l'historique (versement, retrait, relevé de valeur) peut être marquée « à vérifier » (case dans le formulaire ou drapeau ⚑ sur la ligne) ; un compteur apparaît dans le titre « Historique ». Pas de recherche dans cet onglet.

## Projets d'épargne (tableau de bord)

Dans le tableau de bord, le cadre « Projets d'épargne » permet de réserver une part de l'argent des **comptes** (placements exclus) à des projets : un projet a un nom, un objectif et une date cible facultatifs, et un historique de versements / retraits saisis à la main. C'est un partage virtuel : aucune opération n'est créée sur les comptes. Chaque projet affiche le montant mis de côté, la barre d'avancement, le reste à atteindre et, avec une date cible, le montant à mettre de côté par mois. Le cadre indique aussi ce qui est « libre » (comptes − projets) et prévient si l'on a réparti plus que le solde des comptes.

- Modèle : `js/model/goals.js` (stockage `carnet-projets-epargne-v1`, inclus dans la sauvegarde et la synchronisation).
- Vue : `js/view/goals-view.js` · Contrôleur : `js/controller/goals-controller.js`.

Un projet peut aussi recevoir tout l'argent libre (bouton « Tout l'argent libre » dans « + Verser »), et l'argent d'un projet peut être déplacé vers un autre (« ⇄ Transférer » : un retrait d'un côté, un versement de l'autre, total inchangé).

Le cadre calcule aussi **ce qui reste chaque mois** sur les comptes (revenus − dépenses, moyenne sur les 3, 6 ou 12 derniers mois complets) et en déduit, pour chaque projet avec objectif, le mois d'arrivée estimé. Les projets se remplissent dans l'ordre de la liste : d'abord avec l'argent libre des comptes, puis avec ce surplus mensuel. L'estimation est comparée à la date cible.

Dans Placements → « Évolution », la liste « Période affichée » limite le graphique aux 3, 6, 12 derniers mois, aux 2 dernières années, ou à une année précise (les années présentes dans vos données) ; « Tout » montre l'ensemble. C'est un simple filtre d'affichage : les chiffres du résumé ne changent pas.

## Écran de connexion au démarrage

Quand un service en ligne est configuré (onglet « Synchro ») et que vous êtes déconnecté, l'application n'affiche qu'un écran **e-mail + mot de passe** (le compte Supabase de la synchronisation) : `js/view/gate-view.js`, `js/controller/gate-controller.js`, `Sync.locked()` dans `js/model/sync.js`. Une fois connecté, la session reste sur l'appareil : l'application s'ouvre ensuite **sans réseau** jusqu'à « Se déconnecter » (onglet Synchro). La case « Écran de connexion » (même onglet, visible une fois connecté) permet de le désactiver ; réglage propre à l'appareil. Sans service configuré, rien n'est verrouillé (la première configuration se fait dans l'onglet Synchro).

Limite à connaître : c'est un verrou d'affichage. Les données restent stockées dans le navigateur de l'appareil, non chiffrées ; l'écran protège d'un simple curieux, pas d'une personne technique qui a accès à l'appareil.
