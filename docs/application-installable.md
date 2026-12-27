# Installer le Carnet sur le téléphone (et l'utiliser sans connexion)

C'est **la même application**, simplement installable : une icône sur l'écran d'accueil, une ouverture en plein écran, et un fonctionnement sans connexion (vos données sont déjà gardées sur l'appareil ; la synchronisation reprend toute seule quand le réseau revient).

Pour qu'elle soit installable, elle doit être servie par une **adresse web en https** : ouverte comme simple fichier (`index.html` sur l'ordinateur), elle ne peut pas être installée.

## 1. La mettre en ligne (une seule fois, gratuit)

1. Sur GitHub, dans le dépôt : **Settings → Pages**.
2. « Build and deployment » : *Deploy from a branch*, branche `main`, dossier `/ (root)`, puis **Save**.
3. Après une minute, l'adresse est : `https://<votre-nom>.github.io/carnet_depenses/`.

## 2. Retrouver vos données à la nouvelle adresse

Les données restent dans le navigateur, **par adresse** : la nouvelle adresse démarre vide. Deux façons de les y mettre :

- **Avec la synchronisation** (si elle est déjà en place) : ouvrez l'onglet « Synchro » à la nouvelle adresse, connectez-vous avec le même compte et la même phrase secrète, et choisissez **« Garder la version en ligne »** si l'application signale une différence.
- **Avec une sauvegarde** : à l'ancienne adresse (ou dans l'ancien fichier), ouvrez « Sauvegarde et restauration » en bas de « Mes comptes » et exportez ; à la nouvelle adresse, importez ce fichier.

## 3. Installer sur Android

1. Ouvrez l'adresse dans **Chrome**.
2. Cliquez sur **« Installer l'application »** (bouton en bas de « Mes comptes ») ou, dans le menu ⋮ de Chrome, **« Installer l'application »** / « Ajouter à l'écran d'accueil ».
3. L'icône « Carnet » apparaît sur l'écran d'accueil. Sur l'ordinateur, Chrome et Edge proposent aussi l'installation (icône dans la barre d'adresse).

## 4. Mises à jour

Quand vous faites `git push`, GitHub met la nouvelle version en ligne en une ou deux minutes. L'application installée la récupère **à la prochaine ouverture avec une connexion** (fermez-la complètement puis rouvrez-la si besoin). Sans connexion, elle ouvre la dernière version gardée.

## Si quelque chose ne va pas

- **Le bouton « Installer » n'apparaît pas** : utilisez le menu ⋮ de Chrome, ou vérifiez que l'adresse commence par `https://`.
- **L'application ne se met pas à jour** : fermez-la, rouvrez-la en ligne ; sinon dans Chrome, *Paramètres du site → Effacer les données du site* **efface aussi vos données locales** : faites d'abord une sauvegarde (ou assurez-vous que la synchronisation est à jour).
- **Pour ajouter un fichier à l'application** (script, image…) : ajoutez-le aussi à la liste `ASSETS` de `sw.js`. `npm test` vous prévient si la liste ne correspond plus à `index.html`.
