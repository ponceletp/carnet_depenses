# Partager un décompte « Entre nous » à deux

Prérequis : la synchronisation personnelle fonctionne (voir `docs/synchronisation.md`) : vous avez un projet Supabase et vous êtes connecté dans l'onglet « Synchro ».

## 1. Ajouter les tables du partage (une seule fois)

1. Supabase > **SQL Editor** > New query.
2. Collez tout le contenu de `docs/partage.sql` et cliquez **Run**. Le script peut être relancé sans danger.

## 2. L'autre personne

- Elle utilise **le même projet Supabase** : elle saisit la même *Project URL* et la même *Publishable key* dans l'onglet « Synchro » de son appli (ce ne sont pas des secrets).
- Elle crée **son propre compte** (e-mail + mot de passe). Elle n'a pas besoin de phrase secrète personnelle pour le partage, ni de synchroniser ses propres données.

## 3. Créer l'invitation (vous)

1. Onglet « Entre nous », choisissez la personne, ouvrez le panneau « Partager ce décompte ».
2. Choisissez une **phrase secrète pour ce décompte** (8 caractères minimum, différente de celle de votre compte) et validez. L'historique déjà saisi est envoyé (chiffré).
3. Transmettez **le code d'invitation** et **la phrase** à l'autre personne, par deux canaux différents si possible.

## 4. Rejoindre (l'autre personne)

« Rejoindre un décompte » : code + phrase, puis soit un nouveau nom, soit un décompte existant de son appli. Une mauvaise phrase ou un mauvais code ne crée rien.

## Fonctionnement et limites

- Au maximum **2 personnes** par décompte. Chacun peut ajouter et supprimer des lignes ; les modifications se rejoignent automatiquement (à l'ouverture, après une modification, toutes les 45 s, ou avec « Actualiser »).
- Une ligne ne se modifie pas : on la supprime puis on la recrée.
- Chacun voit les montants de son point de vue (« j'ai payé » / « l'autre a payé »).
- Le lien avec « Mes comptes » reste **personnel** : si l'autre supprime une ligne, l'opération liée dans vos comptes n'est pas retirée ; un remboursement reçu de l'autre n'est pas ajouté automatiquement à vos comptes.
- La phrase du décompte est mémorisée sur l'appareil et incluse dans la sauvegarde complète : gardez ce fichier en lieu sûr. Si les deux la perdent, les données sont irrécupérables.
- « Arrêter le partage » garde les lignes chez vous et coupe le lien.
