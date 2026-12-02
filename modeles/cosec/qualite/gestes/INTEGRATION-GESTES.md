# Médoc Handball · joueurs, gestes et ballon

## Message à Claude Code

Intègre sur une branche les profils correspondant au sélecteur graphique existant. Référence examinée : `maelbenharoun/Medoc-Handball-Cards` v162, commit `c5fdad53609e42f6ae73db121e34a901a340cae3`. Préserve les modèles joueur/joueuse, leurs rigs, les tenues, les numéros, les clips gauche/droite, la caméra, les coordonnées, les temps de gameplay, le résultat et Supabase. Ne mets pas ce banc en production. Ne remplace aucun fichier existant. Ne pousse rien automatiquement.

Les trois ZIP ne sont pas des copies du jeu. Ils contiennent le même module JavaScript autonome et le même test, compatibles. Les manifests de profils sont distincts. Installer une seule fois le module dans `modeles/cosec/qualite/gestes/` et copier les JSON utiles. La version Faible ne doit pas charger ce module en production : garder les branches du rendu actuel. Ne pas dupliquer les GLB ni les textures. Les profils sont des **réglages visuels appliqués aux clips existants**, pas de nouvelles animations ou de capture de mouvement. Ils peuvent se superposer aux profils de salle COSEC, mais n'en dépendent pas.

## Comparaison : réels vs v162

| Geste | Référence observée | Clip / repère v162 | Amélioration à brancher |
|---|---|---|---|
| Jet de 7 m | [Séance EHF Füchse Berlin–Veszprém](https://www.youtube.com/watch?v=Ky4aT9zD0wo), début et dernière série, env. 0:15–0:20 et 3:18–3:23. Les préparations varient ; l'action de lancer proprement dite est courte. La prise de vue large est insuffisante pour mesurer le poignet ou l'axe de rotation. | `jet_7m_droite` : lâcher à l'image 32/48 ; le jeu tient déjà une pose armée avant de lancer. | Garder l'attente interactive telle quelle. Au déclenchement, donner plus de temps à la préparation et accélérer près du lâcher **sur la fenêtre existante**, puis accompagner le geste. |
| Tir en suspension | [IHF Education Centre, Jump shot — Basic technique 1](https://www.youtube.com/watch?v=hoiWZtt_stY), env. 0:06–0:13, images d'approche, d'appel, de lancer en l'air et de retour au sol. | `tir_suspension_9m_droite` : appel 12/42, lâcher 23/42, réception 30/42. `tir_ailier_droite` a ses propres repères 11, 22, 29 sur 41. | Donner une courbe distincte à la préparation, l'appel, le lâcher et la réception ; garder la hauteur et la trajectoire de saut du moteur, ne pas recaler le bassin ou le regard. |
| Parade | [IHF, Espagne–Russie 2011, photos de Sidorova](https://archive.ihf.info/en-us/ihfcompetitions/worldchampionships/womensworldchampionships/womensworldchampionship2011-bra/technicalcorner/rusgoalkeepers.aspx), première série : appui actif, genoux prêts, bras qui montent, puis poussée, jambe et bras engagés. Le dossier documente aussi Sedoykina. | Parade haute latérale : contact 13/27 ; basse latérale : 13/29. Le miroir déjà intégré fournit le côté opposé s'il manque. | La poussée visuelle se lit plus tard et plus vite : `debut` → `contact` ; préserver le vrai contact et le côté, y compris sur un tir qui finit en but. |
| Passe et dribble | [IHF, Handball at School, p. 84](https://www.ihf.info/sites/default/files/2020-02/H%40S%20booklet_0.pdf#page=84), repères techniques complémentaires. Pas de mesure vidéo de la rotation ni du rebond. | `passe_epaule_droite` 13/23 ; `dribble_trot_droite` lâchers 5/23/41, reprises 1/19/37 sur le cycle de 54 images (reprises à apparier cycliquement). | Optionnel : courbe de passe dédiée ; arrondir le rebond purement visuel sans déplacer le contact moteur ni écraser la logique d'un dribble partagé. |

Les courbes sont des réglages d'animation, pas des mesures biomécaniques tirées des ralentis. Aucun média EHF/IHF n'est redistribué dans les packs.

## Points de branchement dans `jeux3d.js`

1. Garder `suivre(...)` et les matériaux d'origine en **Faible**. Activer les couches indépendamment en Moyen/Haut. Les courbes se construisent **une fois par geste** ; si un moteur fournit des temps dupliqués, non ordonnés ou des phases qui reculent, garder `suivre` pour ce geste plutôt que fabriquer des repères. Initialement, monter le 7 m et la parade, puis vérifier suspension et passe séparément. Ne pas remplacer globalement `suivre` et ne pas toucher à la cadence des foulées.
2. `courbeGeste` prend **les points que la scène donne déjà à `suivre`**. Ajoute des noms aux points mais ne change ni t ni u. Pour le jet 7 m v162, la pose de visée `ARME` reste fixe jusqu'au déclenchement ; exemple local au jet :

```js
const profilActif = profil; // relève le sélecteur du projet
const phaseJet7m = profilActif === 'faible' ? null : gestes.courbeGeste(profilActif, 'jet', [
  {nom:'debut', t:0, u:ARME},
  {nom:'lacher', t:110, u:r7.lacher},
  {nom:'fin', t:560, u:1},
]);
// Dans la boucle déjà existante, garder tous les temps (110 et 560 ici, exemple v162).
tireur.geste(J7C, phaseJet7m ? phaseJet7m(t) : suivre(t,[0,ARME],[110,r7.lacher],[560,1]));
```

Retimer la pose uniquement. Si la branche échantillonne `tireur.main()` avant la mise à jour du mixeur sur l'image de départ, l'échantillon doit provenir de **la pose exacte du lâcher** déjà attendue par la logique, et pas de la pose de l'image précédente. Ne pas supprimer une éventuelle correction qui existe déjà ; ne pas avancer le match pour rattraper la pose. Pour une suspension, donner `debut → appel → lacher → reception → fin` aux temps que la scène utilise déjà, en reprenant son ratio clip et son `R.rep`. Pour les parades donner `debut → contact → retour → fin` si le retour figure dans `suivre` ; sinon garder les points réels. Les fondus de `Joueur.geste`, l'usage de `clipGaucher` et la hauteur de déplacement restent ceux du jeu.

3. `rotationVol(THREE, profil, qInitial, velociteDejaCalculee, {gaucher,geste})` donne un `sample(ms, meshBallon.quaternion)`. Modifier seulement l'orientation graphique en vol, **pas la position**. Poser l'orientation au rendu après la mise à jour existante, ou ignorer l'ancien roulement automatique de `Salle.maj` exactement sur la portion de vol où cette rotation est active. Initialiser à partir de l'orientation courante lors du lâcher ; au contact rendre la main à la rotation moteur à partir de la dernière orientation visuelle (pas un retour à l'identité). Ne pas boucler sur le filet avec la rotation de vol. Une trajectoire inchangée reste la source unique.
4. `finitions(profil, {ballon: salle.ballon, joueurs: Object.values(salle.joueurs).map(j => j.o)})` ne modifie que la rugosité, le contraste du ballon et la force des textures déjà existantes. Monte après les kits, `dispose()` avant un changement de look, de kit ou de scène ; recompose après arrivée de nouveaux joueurs ou nouveau genre. Ne pas remplacer les normales, UV, couleurs d'équipe, identifiants de matériaux ni chiffres du maillot. Aucun nouveau maillage ni texture à télécharger. Pas de halo ou de traînée de tir qui pourrait fausser la visée.
5. Dribble facultatif : `hauteurDribble(profil,u,ySol,yMain,pContact)` restitue exactement la même hauteur de contact et les extrémités. Le résultat retourne `null` en Faible. **N'activer que sur une copie purement visuelle de la hauteur** si la valeur de `Joueur.ballon()` sert aussi au jeu ou au réseau ; ne pas remplacer cette valeur autoritaire. Si séparation incertaine, laisser le rebond optionnel désactivé.

## Validation et limites

- `node modeles/cosec/qualite/gestes/test-gestes.mjs`. Vérification des repères et fonctions sur quatre familles × trois profils, y compris le retour Faible et les cas de rebond. Dans le navigateur : 12 combinaisons famille/genre/main (jet, suspension, parade), même position de main au repère entre les profils pour la même scène, rotation initiale continue, arrivée au filet pour le 7 m fictif dans les trois profils. Les contrôles de suspension/parade portaient sur les poses aux repères, pas sur tout un match ou une capture vidéo de joueur réel.
- Dans ton dépôt, vérifier sur les vraies scènes 7 m/appui, suspension, passe et arrêt, en plus d'un tir manqué et d'un poteau. Filmer de côté au ralenti : pied d'appui, départ aérien, main-ballon, impact et rétablissement. Une séquence au filet doit se poursuivre après le passage en profil léger. Cibles de profils inchangées : anciennes machines / intermédiaires / Galaxy S23 ou équivalent. Pas de FPS physique mesuré ; rendre à la baisse d'abord les réglages de salle, pas les repères d'animation.
