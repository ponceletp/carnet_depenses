# Synchroniser ses données entre appareils

Principe : vos données sont **chiffrées sur votre appareil** (AES-256, avec votre phrase secrète) puis envoyées à un service en ligne gratuit (Supabase). Le service ne voit qu'un texte illisible. Chaque appareil garde aussi sa copie locale : l'application marche sans connexion et se synchronise dès qu'elle en retrouve une.

Il y a trois choses à préparer, une seule fois : le service en ligne, l'adresse de l'application (pour le téléphone), puis la connexion de chaque appareil.

## 1. Créer le service en ligne (Supabase)

1. Créez un compte gratuit sur <https://supabase.com>, puis « New project ». Choisissez une région européenne (par exemple Frankfurt) et notez le mot de passe de base de données (vous n'en aurez pas besoin dans l'application).
2. Dans le menu de gauche, ouvrez **SQL Editor**, collez le script ci-dessous et cliquez sur **Run**. Il crée la table qui contiendra votre texte chiffré, et une règle qui garantit que chaque utilisateur ne voit que SA ligne.

```sql
create table public.carnet_sync (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  revision bigint not null default 1,
  blob text not null,
  updated_at timestamptz not null default now()
);

alter table public.carnet_sync enable row level security;

-- droit d'utiliser la table pour les utilisateurs connectés (sans cela : erreur 403 / 42501)
grant select, insert, update on public.carnet_sync to authenticated;

create policy "lire sa ligne" on public.carnet_sync
  for select using (auth.uid() = user_id);
create policy "creer sa ligne" on public.carnet_sync
  for insert with check (auth.uid() = user_id);
create policy "modifier sa ligne" on public.carnet_sync
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

   Si vous aviez déjà exécuté une version plus courte du script et obtenez une erreur 403 (code `42501`), il suffit d'exécuter cette seule ligne : `grant select, insert, update on public.carnet_sync to authenticated;`

3. **Authentication → Sign In / Providers → Email** : laissez « Email » activé. Pour un usage personnel, vous pouvez désactiver « Confirm email » : le compte est alors utilisable tout de suite. Sinon, cliquez sur le lien reçu par e-mail après avoir créé le compte.
4. **La clé publique** : Supabase l'appelle maintenant **« Publishable key »** (elle commence par `sb_publishable_`). C'est le remplaçant de l'ancienne clé « anon public » : les deux conviennent à l'application. Où la trouver :
   - dans votre projet, cliquez sur le bouton **Connect** (en haut de la page) : la clé et l'adresse du projet y sont affichées ; ou
   - menu de gauche **Project Settings → API Keys**, onglet **« Publishable and secret API keys »** (ou, sur un ancien projet, onglet **« Legacy API Keys »** pour la clé « anon »). Si aucune clé n'existe encore, cliquez sur « Create new API Keys », c'est sans risque.
   - **L'adresse du projet** (Project URL, `https://xxxx.supabase.co`) se trouve aussi dans le bouton Connect, ou dans **Project Settings → Data API**.

   Ne copiez **jamais** la clé « secret » (`sb_secret_…`) ni « service_role » : elles donnent tous les droits.

La clé publique est faite pour être dans une application web : c'est la règle de sécurité du point 2 qui protège vos données, pas le secret de cette clé.

## 2. Rendre l'application accessible depuis le téléphone (GitHub Pages)

1. Sur GitHub, dans le dépôt : **Settings → Pages**. « Build and deployment » : *Deploy from a branch*, branche `main`, dossier `/ (root)`, puis Save.
2. Après une minute, l'application est disponible à l'adresse `https://<votre-nom>.github.io/carnet_depenses/`. Ouvrez-la sur l'ordinateur et sur le téléphone (vous pouvez l'ajouter à l'écran d'accueil).

Le code de l'application est public (le dépôt l'est déjà), mais vos données ne le sont pas : elles ne sont jamais dans le dépôt.

**Important** : les données d'une adresse ne sont pas visibles depuis une autre (le navigateur les range par adresse). Ce que vous avez saisi jusqu'ici dans l'ancienne adresse (ou le fichier ouvert directement) n'apparaîtra donc pas sur la nouvelle tout seul. Procédez ainsi :

1. Dans l'ancienne version, faites l'étape 3 ci-dessous (connexion + phrase secrète) : vos données partent en ligne.
2. Dans la nouvelle adresse (GitHub Pages), faites la même connexion, et quand l'application signale une différence, choisissez **« Garder la version en ligne »**.

Avant tout cela, téléchargez une sauvegarde fichier (« Sauvegarde et restauration » dans « Mes comptes »), par prudence.

## 3. Connecter un appareil (onglet « Synchro »)

1. **Le service** : collez l'adresse du projet et la clé publique (« Publishable key »), puis Enregistrer.
2. **Le compte** : e-mail + mot de passe (8 caractères au moins), « Créer le compte » la première fois, puis « Se connecter ».
3. **La phrase secrète** : choisissez-la une seule fois, retapez-la, et utilisez **exactement la même** sur tous vos appareils. Elle ne peut pas être retrouvée : si vous la perdez, les données en ligne sont perdues (vos copies locales et vos sauvegardes fichier restent bonnes).

Ensuite tout est automatique : les changements sont envoyés environ 4 secondes après chaque modification, et l'application vérifie le service en ligne au démarrage et chaque fois que vous revenez dessus.

## Si deux appareils diffèrent

Si vous avez modifié des données sur deux appareils sans synchroniser entre-temps, l'application ne choisit pas à votre place et n'écrase rien : elle affiche les deux boutons « Garder la version en ligne » et « Garder celle de cet appareil ». Pour limiter ce cas, laissez l'application ouverte quelques secondes après une modification.

## Ce qui est synchronisé, ce qui ne l'est pas

Synchronisé : Mes comptes, Simulation immobilière, Placements (simulation et réels), anciennes données « Entre nous » (onglet retiré) — c'est-à-dire exactement le contenu de la sauvegarde fichier. Reste sur chaque appareil : les réglages de synchronisation (adresse, connexion) et l'affichage (mois choisi, filtres).

Limite connue : tout est envoyé d'un bloc (pas ligne par ligne). C'est très largement suffisant pour des données personnelles, mais cela veut dire que la version la plus récente remplace l'autre en entier, d'où le choix proposé en cas de différence.
