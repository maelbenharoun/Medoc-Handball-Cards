# Modèles 3D du jeu

Tout vient des packs fournis par Maël le 30 nov. 2026 (« pack-joueurs-handball-web » et « pack-cosec-handball-web »).

    python3 scripts/modeles3d/pack.py <pack joueurs décompressé> <dossier cosec/ du pack COSEC>

écrit `modeles/joueur/`, `modeles/joueuse/` (personnage allégé, tenues sans numéro, gardien adverse en vert, tous les fichiers
d'animations dans `anims/`), `modeles/index-clips.json` (repères des 79 clips : lâcher du ballon, appel, réception, contact) et
`modeles/cosec/` (salle, supporters, cage, filet, ballon, physique du filet). Après un changement : changer `V` dans `jeux3d.js`.

Lots d'animations chargés par le jeu : `LOTS` dans `jeux3d.js` (déplacements, latéraux, ballon, tirs et passes, gardien et défense,
célébrations). Les lots « match » et « tactiques » sont dans le dépôt, pas encore utilisés.
