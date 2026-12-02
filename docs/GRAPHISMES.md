# Graphismes : trois niveaux et leurs packs

Demande de Maël (2 déc. 2026) : le jeu en graphismes **Hauts** doit tourner sur un téléphone récent (exemple : Samsung S23), les
graphismes **Faibles** sur un vieux téléphone, les **Moyens** entre les deux. Les modèles actuels du jeu sont le niveau Faible.
Ce document est le cahier des charges des deux packs à produire (Moyen et Haut) et la façon de les déposer dans le jeu.

## Comment le jeu choisit

- `graphismes.js` regarde le téléphone (puce graphique, mémoire, nombre de cœurs, écran) et **conseille** un niveau.
- Le joueur choisit dans la fenêtre du compte : Auto (le niveau conseillé), Faible, Moyen ou Haut. Son choix n'est jamais changé
  à sa place.
- En Auto seulement, si les images arrivent trop lentement pendant une scène (moins de ~35 par seconde), les parties suivantes se
  jouent un cran en dessous.
- Le code règle lui-même, par niveau : la résolution du dessin, les ombres (taille, bords doux), la netteté des textures. Les
  packs n'ont pas à s'en occuper.

| Réglage du code | Faible | Moyen | Haut |
|---|---|---|---|
| Résolution (au plus celle de l'écran) | × 1 | × 1,5 | × 2 |
| Carte d'ombres | 1024, bords nets | 2048, bords doux | 2048, bords doux |
| Netteté des textures de biais (anisotropie) | 4 | 8 | 16 |

## Où déposer un pack

```
modeles/                      ← les modèles de base = niveau Faible (ne pas y toucher)
modeles/packs/moyen/          ← pack Moyen
modeles/packs/haut/           ← pack Haut
modeles/packs/index.json      ← écrit par le script de contrôle, jamais à la main
```

Chaque pack reprend **les mêmes chemins et les mêmes noms de fichiers** que `modeles/`. Il ne contient que ce qu'il change : un
fichier absent du pack Haut est pris dans le pack Moyen, sinon dans les modèles de base. On peut donc livrer un pack en plusieurs
fois (d'abord les personnages, puis la salle).

Fichiers acceptés dans un pack (tout autre fichier est refusé) :

| Fichier | Rôle |
|---|---|
| `joueur/joueur.glb`, `joueuse/joueuse.glb` | le personnage (maillage et squelette, sans animation, sans texture incluse) |
| `<genre>/corps-medoc.jpg`, `corps-adv.jpg`, `corps-gb-medoc.jpg`, `corps-gb-adv.jpg` | une texture de couleur par tenue |
| `<genre>/tete.jpg` | texture de couleur de la tête |
| `<genre>/normale.png` | relief (normal map), commune à la tête et au corps |
| `<genre>/orm.jpg` | **en option, nouveau** : rugosité dans le vert, métal dans le bleu (tissu mat, peau, chaussures brillantes) |
| `cosec/salle.glb` | la salle (matériaux et textures inclus dans le fichier) |
| `cosec/supporters.glb` | le public et ses sièges |
| `cosec/cage.glb`, `cosec/ballon.glb` | la cage, le ballon |
| `<genre>/normale.jpg`, `tete-normale.jpg`, `tete-orm.jpg` | **lot COSEC** : relief en JPG (5 fois plus léger que le PNG), relief et carte ORM propres à la tête |
| `cosec/eclairage/ao.jpg`, `lumiere.jpg`, `environnement.jpg` | **lot COSEC** : occlusion et lumière de la salle (sur son 2e dépliage, `TEXCOORD_1`), image de la salle pour les reflets |
| `cosec/public/tribune-<niveau>.glb`, `cosec/public/personnages-livraison/<niveau>/…` | **lot COSEC** : tribune et supporters animés (leurs propres animations et leur image), à la place de `supporters.glb` |

Ne se livrent **pas** dans un pack : les animations (`anims/`), `index-clips.json`, `cosec/filet.glb` et `physique-filet.js`. Le
squelette et les clips sont les mêmes aux trois niveaux, et la physique du filet dépend de son maillage.

## Ce qui ne doit pas changer (sinon le jeu casse)

Personnages :

- **Le même squelette** : 24 os, mêmes noms, même ordre, même pose de départ, même taille (joueur 1,80 m, joueuse 1,70 m), debout
  face à +Z, pieds à y = 0, en mètres. Les 79 animations du jeu sont rejouées telles quelles sur ce squelette.
  `Hips, Spine02, Spine01, Spine, neck, Head, head_end, headfront, LeftShoulder, LeftArm, LeftForeArm, LeftHand, RightShoulder,
  RightArm, RightForeArm, RightHand, LeftUpLeg, LeftLeg, LeftFoot, LeftToeBase, RightUpLeg, RightLeg, RightFoot, RightToeBase`
- **Deux matériaux nommés `corps` et `tete`** : le jeu remplace le matériau `tete` par la texture de la tête et tous les autres par
  la texture de la tenue. Le dépliage UV doit donc rester compatible avec une texture « corps » par tenue et une texture « tête ».
- Le buste garde à peu près la même épaisseur : le numéro de maillot est collé dessus par le jeu (dos et poitrine).
- Les mains (`RightHand`, `LeftHand`) restent à la même place : le ballon y est tenu.

Salle (`cosec/salle.glb`) :

- Origine au centre du terrain, terrain de 40 × 20 m dans le plan XZ, y vers le haut, en mètres ; buts aux deux bouts.
- Les objets du sol gardent leurs préfixes de nom : `sol__`, `terrain__`, `surface_zone__`, `lignes__` (ce sont eux qui reçoivent les
  ombres ; tout le reste peut être coupé à l'affichage quand la caméra passe derrière un mur ou au-dessus du toit).
- Les lumières incluses dans le fichier sont ignorées : le jeu éclaire lui-même. L'ambiance se fait par les matériaux et les
  textures (y compris un éclairage « cuit » dans les textures).

## Budgets par niveau

Ce sont des plafonds, contrôlés automatiquement. Repère : en match il y a 14 personnages à l'écran, dessinés deux fois (image et
ombres), dans un navigateur de téléphone, sans textures compressées : la mémoire des textures compte plus que les triangles.

| | Faible (actuel) | Moyen | Haut |
|---|---|---|---|
| Personnage (triangles) | ~2 700 à 2 900 | 12 000 | 30 000 |
| Texture de tenue `corps-*.jpg` | 1024 | 1024 | 2048 |
| Texture `tete.jpg` | 512 | 1024 | 1024 |
| Relief `normale.png` | 512 | 1024 | 2048 |
| `orm.jpg` (option) | – | 1024 | 1024 |
| Salle (triangles) | ~9 900 | 60 000 | 150 000 |
| Supporters (triangles) | ~45 000 | 80 000 | 150 000 |
| Ballon / cage (triangles) | 2 560 / 376 | 6 000 / 3 000 | 12 000 / 8 000 |
| Textures incluses dans un `.glb` de la salle | – | 2048 au plus | 2048 au plus |
| Poids total du pack | 12 Mo (tout le dossier) | 15 Mo | 35 Mo |

Textures : carrées, côté en puissance de 2 (512, 1024, 2048), JPG pour la couleur, PNG pour le relief. Pas de 4096 : une seule
texture 4096 non compressée occupe ~85 Mo de mémoire graphique.

## Ce qui améliore vraiment l'image, par ordre d'effet

1. **Personnages** : silhouette plus ronde (épaules, mollets, mains avec des doigts), visage et cheveux en volume, plis du maillot
   dans le relief (`normale.png`), `orm.jpg` pour distinguer peau, tissu et chaussures.
2. **Salle** : éclairage cuit dans les textures (ombres portées des tribunes, reflets du parquet), panneaux, bancs, table de marque,
   filets de protection, détails du plafond.
3. **Public** : plus de variété (Moyen), silhouettes en volume aux premiers rangs (Haut).
4. **Ballon et cage** : coutures en relief, filet et poteaux plus fins.

## Le lot COSEC (2 déc. 2026)

Première livraison complète (personnages, salle, éclairage, public, ballon, cages, effets). Elle n'est pas copiée telle quelle :
`python3 -I scripts/modeles3d/meshy.py <dossier de la livraison extraite>` la range dans les deux packs (modèles sans textures
incluses, reliefs PNG réécrits en JPG, cartes d'éclairage EXR décodées par `exr.mjs` et écrites en JPG, textures de la salle à 1024
au niveau Moyen). Les cartes d'éclairage sont les mêmes aux deux niveaux : rangées une fois dans le pack Moyen, le niveau Haut les
prend là. Modules du lot gardés inchangés à côté des modèles communs : `modeles/cosec/qualite/public/public-cosec.js` (le public)
et `modeles/cosec/qualite/effets/` (effets de match et leurs images). Pas repris : le niveau Faible du lot (le jeu garde ses
modèles de base), le filet (sa physique dépend de son maillage), les 3 visages de plus par genre (ils feraient dépasser le budget
du pack Haut), la carte de lumière en EXR (12 Mo).

## Livrer et contrôler

1. Déposer les fichiers dans `modeles/packs/moyen/` ou `modeles/packs/haut/`, aux mêmes chemins que dans `modeles/`.
2. Lancer `python3 scripts/modeles3d/index_packs.py` : il contrôle chaque fichier (nom prévu, squelette identique, matériaux,
   objets du sol, triangles, taille des textures, poids), affiche les écarts et écrit `modeles/packs/index.json`.
   Avec `--strict`, un seul écart fait échouer la commande.
3. Changer `V` dans `jeux3d.js` et la version du jeu (les téléphones gardent sinon les anciens fichiers).
4. Essayer : fenêtre du compte → Graphismes → Moyen ou Haut, puis ouvrir un mini-jeu ou un match.
