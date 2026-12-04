// Mini-jeux et matchs en vraie 3D (three.js, chargé seulement à l'ouverture d'un mini-jeu).
// Tout ce qu'on voit vient des packs de Maël (30 nov. 2026 : « n'utilise que ce que je t'ai envoyé », « recode tout avec les
// nouvelles animations »), préparés par scripts/modeles3d/pack.py :
//  - personnages : modeles/joueur/ et modeles/joueuse/ (même squelette de 24 os, une texture par tenue) ;
//  - animations : modeles/<genre>/anims/ (79 clips par genre), repères dans modeles/index-clips.json (images du lâcher du ballon,
//    de l'appel, de la réception, du contact…). Aucun geste n'est calculé : un personnage joue une boucle de fond (repos, course,
//    dribble, position de défense, attente du gardien…) et, par-dessus, un geste du pack (tir, passe, parade, contre…) dont le jeu
//    règle l'avancement pour que ses repères tombent aux instants du jeu (le lâcher du clip = l'instant où le ballon part) ; les
//    clips sont joués tels quels : le jeu n'ajoute ni regard ni corps penché ;
//  - salle : le COSEC (modeles/cosec/ : salle, supporters, cages, filets, ballon) ; le filet réagit avec le module du pack
//    (physique-filet.js : ressort amorti, déformation des mailles, ballon qui meurt dans le filet).
// Le serveur décide toujours du résultat (mini_jouer) : ce fichier ne fait que montrer et mesurer le geste.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {courbeGeste, rotationVol, finitions} from './modeles/cosec/qualite/gestes/gestes-cosec.js';
import {makeShot as filetTir, tick as filetPas, deform as filetDeforme, backDepth as filetFond, ballRadius as RAYON} from './modeles/cosec/physique-filet.js';

const V = '34';
const DOSSIER = new URL('./modeles/', import.meta.url);
// duel-test.html (page de test publiée à part) : adresses sans « ?v= », et les .glb sous une autre extension (MHC_GLB : là où elle est
// publiée, un fichier .glb n'est pas servi ; le contenu est le même)
// Graphismes (graphismes.js, 2 déc. 2026) : chaque fichier est pris dans le pack du niveau joué s'il s'y trouve (modeles/packs/<niveau>/,
// liste dans modeles/packs/index.json), sinon dans le pack du dessous, sinon dans les modèles de base (= Faible). Les animations et
// leurs repères sont communs à tous les niveaux. GFX : le niveau et l'index chargés (packsPrets), vidés quand le niveau change.
const Gfx = typeof Graphismes !== 'undefined' ? Graphismes : null;
const GFX = {niveau: 'faible', index: null, pret: null, manifs: {}, anims: null};
const reglagesGfx = () => Gfx ? Gfx.reglages(GFX.niveau) : {ratio: 1, lissage: true, ombres: 1024, ombresDouces: false, anisotropie: 4, public: true};
const dansPack = f => Gfx && GFX.index ? Gfx.chemin(f, GFX.niveau, GFX.index) : f;
const fichier = f => { const c = dansPack(f); return new URL(c + (c.endsWith('.glb') ? globalThis.MHC_GLB || '' : '') + (globalThis.MHC_SANS_VERSION ? '' : '?v=' + V), DOSSIER).href; };
function packsPrets() {
  const n = Gfx ? Gfx.niveau() : 'faible';
  if (n !== GFX.niveau) { GFX.niveau = n; for (const k in ressources) delete ressources[k]; decor = null; }   // autre niveau : autres modèles
  const json = f => fetch(new URL(f + (globalThis.MHC_SANS_VERSION ? '' : '?v=' + V), DOSSIER).href).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  GFX.pret ||= json('packs/index.json').then(i => { GFX.index = i; });
  // animations retouchées du niveau (modeles/qualite-animations/, 2 déc. 2026) : son manifeste dit quels lots existent ; rien au niveau Faible
  const m = n === 'faible' ? Promise.resolve(null) : GFX.manifs[n] ||= json(`qualite-animations/manifeste-${n}.json`);
  return Promise.all([GFX.pret, m.then(x => { if (GFX.niveau === n) GFX.anims = x; })]);
}
// Un lot d'animations d'un genre : celui du niveau joué si son manifeste le liste (mêmes clips, mêmes durées, mêmes os que
// l'original : seules des poses du haut du corps sont retouchées), sinon l'original de modeles/<genre>/anims/ ; si le lot du niveau ne
// se charge pas, l'original. Les repères (index-clips.json) sont communs. Un seul niveau est chargé à la fois.
function chargerLot(g, lot) {
  const f = `${g}-${lot}.glb`, n = GFX.niveau, origine = () => charge.loadAsync(fichier(`${g}/anims/${f}`));
  return GFX.anims?.lots?.[g]?.includes(f) ? charge.loadAsync(fichier(`qualite-animations/${n}/${g}/${f}`)).catch(origine) : origine();
}
export function graphismesChanges() { GFX.niveau = null; }   // le joueur a changé de niveau : tout est rechargé à la prochaine scène
let A = null;            // fonctions du jeu (app.js) : MJ, miniAide, miniEnvoyer, miniFin, fermerMini, toast, vibrer, moinsAnim, Compte, genre
export function init(api) { A = api; }

const lerp = (a, b, u) => a + (b - a) * u, cl = u => Math.max(0, Math.min(1, u)), doux = u => u * u * (3 - 2 * u);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ── chargement : un personnage par genre, une texture par tenue, les clips du pack ───────────────────────────────────
const KITS = ['medoc', 'adv', 'gb-medoc', 'gb-adv'];
// lots d'animations chargés avec le personnage (les autres lots du pack, « match » et « tactiques », attendent leurs scènes)
const LOTS = ['deplacements-v2', 'lateraux', 'ballon', 'tirs-passes', 'gardien-defense', 'celebrations'];
// clips qui n'existent que d'un côté dans le pack : l'autre côté est leur miroir (os gauches et droits échangés, pose réfléchie),
// comme le demande le guide du pack pour les parades
const MIROIRS = {parade_haute_cote_droite: 'parade_haute_cote_gauche', parade_mi_hauteur_cote_droite: 'parade_mi_hauteur_cote_gauche', parade_basse_cote_droite: 'parade_basse_cote_gauche'};
// genre des personnages de la scène : celui que donne le jeu (app.js : la carte jouée, sinon l'équipe alignée), 'F' = joueuse
const nomGenre = g => g === 'F' || g === 'joueuse' ? 'joueuse' : 'joueur';
const genre = () => nomGenre(globalThis.MHC_GENRE || A?.genre?.());
let indexClips = null;
const charge = new GLTFLoader();
function miroirClip(c, nom) {
  const pistes = c.tracks.map(t => {
    const n = t.name.replace(/^(Left|Right)/, m => m === 'Left' ? 'Right' : 'Left'), v = Float32Array.from(t.values);
    if (t.name.endsWith('.quaternion')) for (let i = 0; i < v.length; i += 4) { v[i + 1] = -v[i + 1]; v[i + 2] = -v[i + 2]; }
    else if (t.name.endsWith('.position')) for (let i = 0; i < v.length; i += 3) v[i] = -v[i];
    return new t.constructor(n, Float32Array.from(t.times), v);
  });
  return new THREE.AnimationClip(nom, c.duration, pistes);
}
// Joueurs gauchers (demande de Maël, 1er déc. 2026 : « des joueurs gauchers sur le terrain, en inversant les animations ») : un gaucher joue le
// miroir de chaque clip (os gauches et droits échangés). Les clips de main (tir, passe, dribble, ballon tenu… : « _droite » = le bras droit) sont
// retournés tels quels ; pour les clips de direction qui existent des deux côtés (pas chassés, parades, débordements… : « _droite » = vers la
// droite), il joue le miroir de l'autre côté : la direction reste la bonne, seul le bras change.
const CLIPS_MAIN = /^(tir_|passe_|dribble_|repos_ballon|reception_|jet_7m|engagement_|gardien_relance|perte_balle)/;
function clipGaucher(R, nom) {
  const G = R.clipsG ||= {}; if (G[nom]) return G[nom];
  const autre = nom.replace(/_(droite|gauche)$/, (m, c) => c === 'droite' ? '_gauche' : '_droite'), src = !CLIPS_MAIN.test(nom) && autre !== nom && R.clips[autre] ? autre : nom;
  return G[nom] = miroirClip(R.clips[src], nom + '~g');
}
// Les clips tels que le jeu les joue :
//  - le bassin ne se déplace pas à l'horizontale (c'est le jeu qui déplace le personnage) et ne monte pas pendant un saut
//    (c'est le jeu qui le fait sauter : la hauteur dépend des stats) ; il garde ses flexions ;
//  - chaque clip pilote les mêmes os : ceux qu'il ne pilote pas (un geste du haut du corps, des jambes seules…) prennent la pose
//    du repos, pour qu'un geste remplace entièrement la boucle de fond quand il la recouvre.
function preparerClips(clips, reperes, repos = clips.repos_debout) {
  const ref = new Map(repos.tracks.map(t => [t.name, t]));
  for (const c of Object.values(clips)) {
    const bassin = c.tracks.find(t => t.name === 'Hips.position'), saut = reperes[c.name]?.takeoffFrame !== undefined;
    if (bassin) { const v = bassin.values, x0 = v[0], y0 = v[1], z0 = v[2]; for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; if (saut) v[i + 1] = Math.min(v[i + 1], y0); } }
    const noms = new Set(c.tracks.map(t => t.name));
    for (const [n, t] of ref) if (!noms.has(n)) { const k = t.getValueSize(), v0 = Array.from(t.values.slice(0, k)); c.tracks.push(new t.constructor(n, [0, c.duration], [...v0, ...v0])); }
  }
}
// repères d'un clip, en avancement de 0 à 1 : lâcher du ballon, appel (les pieds quittent le sol), réception, contact (parade, contre)
function reperesClips(reperes, clips) {
  const R = {};
  for (const [nom, c] of Object.entries(clips)) {
    const e = reperes[MIROIRS[nom] || nom] || {}, n = e.lastFrame || Math.round(c.duration * 30), u = f => f === undefined ? undefined : f / n;
    R[nom] = {n, duree: c.duration, lacher: u(e.ballReleaseFrame), appel: u(e.takeoffFrame), reception: u(e.landingFrame), contact: u(e.ballContactFrame ?? e.ballReceiveFrame ?? e.ballCatchFrame),
      rebonds: (e.ballReleaseFrames || []).map((f, i) => [f / n, e.ballRecaptureFrames[(i + 1) % e.ballRecaptureFrames.length] / n])};
  }
  return R;
}
const ressources = {};
async function charger(g = genre()) {
  await packsPrets();
  return chargerGenre(g);
}
function chargerGenre(g) {
  return ressources[g] ||= (async () => {
    const tl = new THREE.TextureLoader(), reg = reglagesGfx();
    // textures d'un modèle glTF : pas de retournement vertical
    const tex = (f, couleur = true) => tl.loadAsync(fichier(`${g}/${f}`)).then(t => { t.flipY = false; if (couleur) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = reg.anisotropie; return t; });
    // textures en plus qu'un pack Moyen ou Haut peut apporter (absentes de la base) : orm.jpg = rugosité (vert) et métal (bleu)
    const enPlus = f => Gfx && Gfx.present(`${g}/${f}`, GFX.niveau, GFX.index) ? tex(f, false).catch(() => null) : null;
    // lot COSEC (2 déc. 2026) : relief en JPG, relief et ORM propres à la tête ; l'ORM porte aussi l'occlusion (rouge)
    const [orm, normaleJ, teteN, teteO] = await Promise.all([enPlus('orm.jpg'), enPlus('normale.jpg'), enPlus('tete-normale.jpg'), enPlus('tete-orm.jpg')]);
    indexClips ||= fetch(fichier('index-clips.json')).then(r => { if (!r.ok) throw new Error('index'); return r.json(); });
    const [mod, tete, normale, lots, index, ...kits] = await Promise.all([charge.loadAsync(fichier(`${g}/${g}.glb`)), tex('tete.jpg'), normaleJ || tex('normale.png', false),
      Promise.all(LOTS.map(l => chargerLot(g, l))), indexClips, ...KITS.map(k => tex(`corps-${k}.jpg`))]);
    const clips = {}; for (const l of lots) for (const c of l.animations) clips[c.name] = c;
    for (const [nom, src] of Object.entries(MIROIRS)) clips[nom] = miroirClip(clips[src], nom);
    preparerClips(clips, index.characters[g]);
    // réglages des matériaux du lot (ceux de ses fichiers) : métal 0, rugosité lue dans l'ORM, relief × 0,74, occlusion × 0,67 ;
    // double face si le modèle le demande (cheveux en volume)
    const lot = !!teteN, cote = {}; mod.scene.traverse(n => { if (n.isMesh) cote[n.material.name] = n.material.side; });
    const finDe = o => o ? {roughnessMap: o, metalnessMap: o, roughness: 1, metalness: lot ? 0 : 1, ...(lot ? {aoMap: o, aoMapIntensity: .67} : null)} : null;
    const relief = lot ? {normalScale: new THREE.Vector2(.74, .74)} : null;
    const matTete = new THREE.MeshStandardMaterial({name: 'tete', map: tete, normalMap: teteN || normale, roughness: .62, side: lot ? cote.tete ?? THREE.FrontSide : THREE.FrontSide, ...relief, ...finDe(teteO || orm)});
    const mat = Object.fromEntries(KITS.map((k, i) => [k, new THREE.MeshStandardMaterial({map: kits[i], normalMap: normale, roughness: .86, side: lot ? cote.corps ?? THREE.FrontSide : THREE.FrontSide, ...relief, ...finDe(orm)})]));
    return {g: mod, clips, rep: reperesClips(index.characters[g], clips), matTete, mat, genre: g, index: index.characters[g]};
  })().catch(e => { delete ressources[g]; throw e; });
}
// Les gestes des combos (match 7 contre 7, tutos) : 19 gestes droitiers, débordements, lot « tactiques ». Chargés seulement pour le
// match (les mini-jeux n'en ont pas besoin), une fois par genre ; ils rejoignent les clips et les repères du personnage.
const LOTS_COMBOS = ['sol', 'suspension', 'kungfu', 'defense', 'debordements', 'tactiques'];
function chargerCombos(R) {
  return R.combos ||= Promise.all(LOTS_COMBOS.map(l => chargerLot(R.genre, l))).then(lots => {
    const clips = {}; for (const l of lots) for (const c of l.animations) if (!R.clips[c.name]) clips[c.name] = c;
    preparerClips(clips, R.index, R.clips.repos_debout);
    Object.assign(R.clips, clips); Object.assign(R.rep, reperesClips(R.index, clips));
    return R;
  }).catch(e => { R.combos = null; throw e; });
}
// la salle du COSEC : salle, cage, filet et ballon tout de suite ; les supporters (2 Mo) arrivent après, sans faire attendre le jeu
let decor = null;
async function chargerDecor() {
  await packsPrets();
  // cartes d'éclairage de la salle (lot COSEC, niveaux Moyen et Haut si le pack les apporte) : occlusion et lumière sur le 2e dépliage
  // de la salle, environnement pour les reflets
  const tl = new THREE.TextureLoader(), avec = GFX.niveau !== 'faible' && Gfx?.present('cosec/eclairage/ao.jpg', GFX.niveau, GFX.index);
  const carte = (f, couleur) => !avec ? null : tl.loadAsync(fichier(`cosec/eclairage/${f}`)).then(t => { t.colorSpace = couleur ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; }).catch(() => null);
  return decor ||= Promise.all([...['salle', 'cage', 'filet', 'ballon'].map(f => charge.loadAsync(fichier(`cosec/${f}.glb`))), carte('ao.jpg'), carte('lumiere.jpg', true), carte('environnement.jpg', true)])
    .then(([salle, cage, filet, ballon, ao, lum, env]) => ({salle: salle.scene, cage: cage.scene, filet: filet.scene, ballon: ballon.scene, ecl: ao && lum ? {ao, lum, env} : null}))
    .catch(e => { decor = null; throw e; });
}

// ── un personnage : une boucle de fond et des gestes du pack par-dessus ────────────────────────────────────────────
// Les clips sont joués tels quels (demande de Maël, 30 nov. 2026 : « ne corrige pas le regard et le corps penché des animations
// de base ») : le jeu n'ajoute aucune rotation aux os, ni tête qui suit le ballon, ni corps penché dans la course.
const vt = new THREE.Vector3();
// boucles de fond : le nom court que les scènes utilisent → le clip du pack. La course du jeu (sprint) prend le clip « trot » du
// pack et le trot du jeu le clip « course_rapide » : mesurés au sol, le premier avance de 1,9 m/s et le second de 1,1 m/s.
const FONDS = {repos: 'repos_debout', marche: 'marche', trot: 'course_rapide', course: 'trot', arriere: 'course_arriere', pasG: 'pas_chasses_gauche', pasD: 'pas_chasses_droite',
  ballon: 'repos_ballon_droite', dribble: 'dribble_trot_droite', dribbleVite: 'dribble_sprint_droite', defense: 'defense_position', defenseG: 'defense_laterale_gauche', defenseD: 'defense_laterale_droite',
  gardien: 'gardien_attente', gardienG: 'gardien_lateral_gauche', gardienD: 'gardien_lateral_droite', dissuasion: 'pas_chasses_dissuasion_droite'};
// cadence : vitesse au sol (m/s) à laquelle chaque boucle se joue à ×1 (foulées courtes des clips : cadence d'un sprint à
// 6,5 m/s, d'un trot à 3,4 m/s) ; les jambes suivent ensuite la vitesse réelle, entre ×0,6 et ×1,7
const CADENCE = {course: 4.4, trot: 2.6, marche: 1.2, arriere: 2.2, pasG: 1.6, pasD: 1.6, dribble: 2.6, dribbleVite: 4.4, defenseG: 1.6, defenseD: 1.6, gardienG: 1.4, gardienD: 1.4};
const FOULEES = new Set(['course', 'trot', 'dribble', 'dribbleVite']);   // même foulée : on passe de l'une à l'autre au même moment du pas
class Joueur {
  constructor(R, kit) {
    this.g = new THREE.Group(); this.R = R;
    this.o = SkeletonUtils.clone(R.g.scene); this.g.add(this.o);
    this.o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.frustumCulled = false; n.material = n.material.name === 'tete' ? R.matTete : R.mat[kit]; } });
    this.mixer = new THREE.AnimationMixer(this.o);
    const os = n => this.o.getObjectByName(n);
    this.os = {mainD: os('RightHand'), mainG: os('LeftHand'), piedG: os('LeftToeBase'), piedD: os('RightToeBase')};
    this.actions = {}; this.fonds = {}; this.gestes = {}; this.fond = null; this.ancre = false; this.gaucher = false;
    // numéro de maillot (demande de Maël, 1er déc. 2026 : les tenues du pack n'en ont pas) : deux panneaux collés au buste, un grand dans le
    // dos et un petit sur la poitrine, accrochés à la colonne (ils suivent le joueur dans tous ses gestes). Posés ici, dans la pose de départ
    // du modèle (debout, face à +z), avant toute animation ; cachés tant qu'aucun numéro n'est donné (numero())
    { const H = R.genre === 'joueuse' ? 1.7 : 1.8, dos = R.genre === 'joueuse' ? -.128 : -.166, os2 = os('Spine') || os('Spine01');
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
      const mt = new THREE.MeshStandardMaterial({map: tx, transparent: true, alphaTest: .25, roughness: .9, polygonOffset: true, polygonOffsetFactor: -2});
      const pan = (l, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(l, l), mt); m.position.set(0, y, z); m.rotation.y = ry; m.visible = false; this.g.add(m); return m; };
      this.num = {cv, tx, n: null, clair: null, pans: [pan(.31, .735 * H, dos, Math.PI), pan(.13, .75 * H, .134, 0)]};
      if (os2) { this.g.updateMatrixWorld(true); for (const m of this.num.pans) os2.attach(m); } }
    // vitesse mesurée (cadence des jambes), cap qui tourne en douceur
    this.vit = new THREE.Vector3(); this.pp = null; this.capCible = null; this.frais = true;
    this.aller('repos', 0); this.fonds.repos.a.time = Math.random() * 3;
  }
  action(clip) { const a = this.actions[clip] ||= this.mixer.clipAction(this.gaucher ? clipGaucher(this.R, clip) : this.R.clips[clip]); return a; }
  // droitier ou gaucher : un gaucher joue les animations en miroir et tient le ballon de la main gauche
  gauche(v) { v = !!v; if (v === this.gaucher) return; this.mixer.stopAllAction(); this.actions = {}; this.fonds = {}; this.gestes = {}; this.fond = null; this.gaucher = v; }
  // le numéro de maillot affiché (null : aucun) ; clair = chiffres blancs (tenue sombre), sinon noirs
  numero(n, clair = false) {
    const N = this.num; if (N.n === n && N.clair === clair) return; N.n = n; N.clair = clair;
    for (const m of N.pans) m.visible = n != null; if (n == null) return;
    const c = N.cv.getContext('2d'); c.clearRect(0, 0, 128, 128); c.font = `900 ${String(n).length > 1 ? 86 : 104}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 7; c.strokeStyle = clair ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.7)'; c.strokeText(String(n), 64, 70); c.fillStyle = clair ? '#fff' : '#111'; c.fillText(String(n), 64, 70);
    N.tx.needsUpdate = true;
  }
  // boucle de fond (repos, course, dribble, défense…) : fondu vers elle ; vitesse = cadence de départ (les jambes suivent ensuite la vitesse réelle)
  aller(nom, fondu = .2, vitesse = 1) {
    if (this.fond === nom) return;
    const avant = this.fond && this.fonds[this.fond], f = this.fonds[nom] ||= {a: this.action(FONDS[nom]), w: 0};
    if (!f.a.isRunning()) f.a.reset().play();
    f.a.timeScale = vitesse; f.fondu = Math.max(fondu, avant ? .18 : 0);
    if (avant && FOULEES.has(nom) && FOULEES.has(this.fond)) f.a.time = (avant.a.time / avant.a.getClip().duration) * f.a.getClip().duration;
    if (!avant || fondu <= 0) { for (const x of Object.values(this.fonds)) x.w = 0; f.w = 1; }
    this.fond = nom;
  }
  // un geste du pack à l'avancement u (0 à 1), à redemander à chaque image tant qu'il dure : sans demande, il s'efface en douceur
  geste(clip, u, fondu = .08) {
    const g = this.gestes[clip] ||= {a: this.action(clip), w: this.frais ? 1 : 0};
    if (!g.a.isRunning()) { g.a.reset().play(); g.a.timeScale = 0; }
    g.u = cl(u); g.vu = true; g.fondu = fondu;
  }
  enGeste(clip) { return !!this.gestes[clip]; }
  sansGestes() { for (const g of Object.values(this.gestes)) g.a.stop(); this.gestes = {}; this.frais = true; }
  mettre(x, y, z, cap) {
    const p = this.g.position;
    if (this.pp && Math.hypot(x - p.x, z - p.z) > 2.5) this.pp = null;   // déplacé d'un coup (nouvel essai) : pas une vraie course
    p.set(x, y, z);
    if (cap !== undefined) { this.g.rotation.y = cap; this.capCible = null; }
  }
  // se tourner vers un point du sol : le cap y va en douceur (un vrai joueur ne pivote pas d'un coup)
  regarder(x, z) { const dx = x - this.g.position.x, dz = z - this.g.position.z; if (Math.hypot(dx, dz) > .05) this.capCible = Math.atan2(dx, dz); }
  maj(dt) {
    const k = tau => 1 - Math.exp(-dt / tau), p = this.g.position;
    // vitesse au sol, lissée
    if (this.pp && dt > 0) { this.vit.x += ((p.x - this.pp.x) / dt - this.vit.x) * k(.12); this.vit.z += ((p.z - this.pp.z) / dt - this.vit.z) * k(.12); }
    else this.vit.set(0, 0, 0);
    (this.pp ||= new THREE.Vector3()).copy(p);
    const v = Math.hypot(this.vit.x, this.vit.z);
    // cap : rotation douce vers la cible, plus vive en courant
    if (this.capCible !== null && !this.frais) {
      let d = this.capCible - this.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.g.rotation.y += d * k(v > 2 ? .09 : .14);
    } else if (this.capCible !== null) { this.g.rotation.y = this.capCible; }
    // gestes : leur poids monte tant qu'on les demande, redescend sinon ; leur temps est celui que le jeu a fixé
    let wg = 0;
    for (const [n, g] of Object.entries(this.gestes)) {
      g.w += ((g.vu ? 1 : 0) - g.w) * (this.frais ? 1 : k(g.vu ? g.fondu : .1));
      if (!g.vu && g.w < .01) { g.a.stop(); delete this.gestes[n]; continue; }
      g.a.time = g.u * g.a.getClip().duration * .9999; g.vu = false; wg += g.w;
    }
    const ng = wg > 1 ? 1 / wg : 1; wg = Math.min(1, wg);
    for (const g of Object.values(this.gestes)) g.a.setEffectiveWeight(g.w * ng);
    // boucles de fond : fondu vers la boucle demandée, cadence des jambes calée sur la vitesse réelle ; elles se partagent ce que les gestes laissent
    let wf = 0;
    for (const [n, f] of Object.entries(this.fonds)) {
      const cible = n === this.fond ? 1 : 0; f.w += (cible - f.w) * (this.frais ? 1 : k((this.fonds[this.fond].fondu || .2) / 2.5));
      if (!cible && f.w < .01) { f.a.stop(); delete this.fonds[n]; continue; }
      if (CADENCE[n] && v > .4) f.a.timeScale += (Math.max(.6, Math.min(1.7, v / CADENCE[n])) - f.a.timeScale) * k(.15);
      wf += f.w;
    }
    for (const f of Object.values(this.fonds)) f.a.setEffectiveWeight(f.w / (wf || 1) * (1 - wg) + 1e-4);
    this.mixer.update(dt);
    this.o.position.y = 0;
    this.g.updateMatrixWorld(true);
    this.frais = false;
    if (this.ancre) {   // pieds au sol malgré les genoux pliés
      const bas = Math.min(this.os.piedG.getWorldPosition(vt).y, this.os.piedD.getWorldPosition(vt).y) - this.g.position.y;
      this.o.position.y = .04 - bas;
    }
  }
  mainProche(p) { const d = this.main('D'), g = this.main('G'); return d.distanceTo(p) < g.distanceTo(p) ? d : g; }
  // position du ballon tenu : dans la paume (repère du pack : 13 cm le long de l'os de la main), un rayon de ballon devant, du côté
  // où regarde le joueur (le squelette n'a pas de doigts : « la prise du ballon est à régler par sa position dans la paume »)
  main(cote = this.gaucher ? 'G' : 'D') {
    const c = this.g.rotation.y;
    return this.os['main' + cote].localToWorld(new THREE.Vector3(0, 11, 0)).add(new THREE.Vector3(Math.sin(c) * RAYON * .8, .02, Math.cos(c) * RAYON * .8));
  }
  // le ballon du porteur : dans sa main, ou au rebond pendant un dribble (repères du pack : images du lâcher et de la reprise ;
  // entre les deux, le ballon descend au sol sous la main et remonte)
  ballon() {
    const m = this.main(), f = this.fonds[this.fond];
    if (this.fond !== 'dribble' && this.fond !== 'dribbleVite' || !f) return m;
    const u = f.a.time / f.a.getClip().duration;
    for (const [a, b] of this.R.rep[FONDS[this.fond]].rebonds) {
      const s = b > a ? (u - a) / (b - a) : ((u >= a ? u - a : u + 1 - a) / (b + 1 - a));
      if (s > 0 && s < 1) { const h = 1 - Math.abs(2 * s - 1); m.y = lerp(m.y, RAYON, Math.sin(h * Math.PI / 2)); break; }
    }
    return m;
  }
}
// avancement d'un geste (0 à 1) à l'instant t, pour que ses repères tombent aux instants du jeu : points = [[instant, avancement], …]
// dans l'ordre ; avant le premier et après le dernier, l'avancement reste à leur valeur
// Gestes aux niveaux Moyen et Haut (module du pack de Maël, 2 déc. 2026 : modeles/cosec/qualite/gestes/, voir sa notice) : les mêmes
// repères aux mêmes instants (le lâcher, le contact… ne bougent pas, le jeu ne change pas), mais entre deux repères le geste n'avance
// plus à vitesse constante : préparation plus longue, accélération vers le lâcher, poussée de la parade plus tardive et plus vive.
// famille : jet, suspension, parade ou passe ; noms : le nom de chaque point (debut, arme, appel, lacher, contact, retour, reception,
// fin). Au niveau Faible, ou si les points ne conviennent pas à la courbe (instants égaux, avancement qui recule) : suivre(), comme avant.
const COURBES = new Map();
function rythme(famille, noms, t, ...points) {
  const n = GFX.niveau;
  if (!n || n === 'faible') return suivre(t, ...points);
  const cle = famille + n + noms + '|' + points;
  let f = COURBES.get(cle);
  if (f === undefined) { if (COURBES.size > 400) COURBES.clear();
    try { f = courbeGeste(n, famille, points.map(([pt, u], i) => ({nom: noms[i], t: pt, u}))); } catch (e) { f = null; }
    COURBES.set(cle, f); }
  return f ? f(t) : suivre(t, ...points);
}
function suivre(t, ...points) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (t <= points[i][0]) { const [t0, u0] = points[i - 1], [t1, u1] = points[i]; return u0 + (u1 - u0) * (t - t0) / Math.max(1e-6, t1 - t0); }
  return points[points.length - 1][1];
}

// ── le ballon et les buts du COSEC ───────────────────────────────────────────────────────────────────────────────────
// But : la cage et le filet du pack, à leur place (cage locale : +Z vers le terrain). Le filet réagit avec le module du pack :
// on lui donne le ballon au moment où il franchit la ligne (entrer), il le freine dans les mailles, le laisse tomber au sol et
// déforme le filet autour de l'impact ; bosse() fait seulement réagir le filet (le ballon reste au jeu).
class But {
  // sens = 1 : but en z = 0, filet vers les z négatifs ; sens = -1 : but en z = 40
  constructor(sc, D, z0, sens) {
    this.z0 = z0; this.sens = sens;
    const g = this.g = new THREE.Group(); g.position.z = z0; if (sens < 0) g.rotation.y = Math.PI; sc.add(g);
    const cage = D.cage.clone(); cage.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.add(cage);
    const filet = D.filet.clone(); g.add(filet);
    filet.traverse(o => { if (o.isMesh) { o.geometry = o.geometry.clone(); o.material = o.material.clone(); o.material.side = THREE.DoubleSide; o.frustumCulled = false; this.mailles = o; } });
    filet.updateMatrixWorld(true);
    this.base = Float32Array.from(this.mailles.geometry.attributes.position.array);
    this.etat = null; this.balle = null; this.v = [0, 0, 0];
  }
  local(x, z) { return this.sens > 0 ? [x, z - this.z0] : [-x, this.z0 - z]; }
  // le ballon franchit la ligne en p (monde) à la vitesse v (m/s, monde) : la physique du filet prend le relais ; this.balle = sa position (monde)
  entrer(p, v) {
    const [x, z] = this.local(p.x, p.z), s = filetTir(0, 1, 17);
    s.p = [Math.max(-1.5 + RAYON, Math.min(1.5 - RAYON, x)), Math.max(RAYON, Math.min(2 - RAYON, p.y)), Math.min(-RAYON, z)];
    s.v = [this.sens * v.x, v.y, Math.min(-3, this.sens * v.z)]; s.goal = true;
    this.etat = s; this.balle = new THREE.Vector3(); this.poser(); this.surBut?.(this.balle);
    return this;
  }
  // le filet se creuse autour de (x, y) (monde), comme sous un tir à la vitesse donnée : le ballon reste à la scène
  bosse(x, y, vitesse = 17) {
    const lx = Math.max(-1.45, Math.min(1.45, this.sens > 0 ? x : -x)), ly = Math.max(.07, Math.min(1.95, y)), s = filetTir(0, 1, vitesse), fond = filetFond(lx, ly);
    s.p = [lx, ly, fond + RAYON]; s.v = [0, 0, 0]; s.goal = true;
    s.impact = {x: lx, y: ly, z: fond, at: 0, speed: vitesse, kind: 'fond', base: fond + RAYON}; s.netSpeed = Math.min(5.65, Math.max(1.25, vitesse * .26));
    this.etat = s; this.balle = null; this.surBut?.(vt.set(x, ly, this.z0 - this.sens * .3));
  }
  poser() { const p = this.etat.p; this.balle.set(this.sens * p[0], p[1], this.z0 + this.sens * p[2]); }
  repos() { if (!this.etat) return; this.etat = null; this.balle = null; const p = this.mailles.geometry.attributes.position; p.array.set(this.base); p.needsUpdate = true; }
  maj(dt) {
    const s = this.etat; if (!s) return;
    filetPas(s, dt); if (this.balle) this.poser();
    if (s.impact) {
      const p = this.mailles.geometry.attributes.position, a = p.array, b = this.base, v = this.v;
      for (let i = 0; i < a.length; i += 3) { filetDeforme(s, b[i], b[i + 1], b[i + 2], v); a[i] = v[0]; a[i + 1] = v[1]; a[i + 2] = v[2]; }
      p.needsUpdate = true;
      if (!this.balle && s.elapsed > 2.5) this.repos();   // le filet est revenu au repos
    }
  }
}

// vieux téléphones (demande de Maël, 24 nov. 2026 : « jouables même avec des vieux téléphones ») : la 3D est dessinée à la résolution
// de l'écran (pas ×2 ou ×3 : 4 à 9 fois moins de pixels), avec des ombres simples ; si les images arrivent encore trop lentement
// (moins de ~35 par seconde une fois la scène lancée), elle passe en mode léger (sans ombres, résolution réduite, sans supporters),
// retenu pour les parties suivantes (localStorage « mhc-3d »)
// Éclairage du lot COSEC (niveaux Moyen et Haut, d'après les profils de son module p3-eclairage) : la salle porte une carte
// d'occlusion et une carte de lumière (2e dépliage), le sol reçoit le jour des cinq fenêtres hautes, les reflets viennent d'une image de
// la salle. Le projecteur du jeu, qui suit l'action, garde les ombres. lum est multiplié par LUMIERE_MAX (meshy.py divise la carte).
const LUMIERE_MAX = 4;
const ECLAIRAGE = {moyen: {expo: .88, hemi: .75, soleil: 1.5, appoint: .3, env: .62, ao: .17, lum: .18, fen: .2}, haut: {expo: .88, hemi: .75, soleil: 1.5, appoint: .3, env: .83, ao: .24, lum: .27, fen: .32}};
// le jour des fenêtres sur le sol (repris du module du lot) : cinq bandes de lumière, dans le repère de la salle
function fenetres(m, origine, force) {
  m.customProgramCacheKey = () => 'cosec-fenetres';
  m.onBeforeCompile = s => {
    s.uniforms.p3Origin = {value: origine}; s.uniforms.p3Sun = {value: force};
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 p3Pos;').replace('#include <project_vertex>', 'p3Pos=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 p3Pos;uniform vec3 p3Origin;uniform float p3Sun;').replace('#include <opaque_fragment>',
      'vec3 q=p3Pos-p3Origin;float d=max(0.,13.34-q.x);float y=q.y+d*.41;float z=q.z+d*.24;float b=0.;for(int i=0;i<5;i++){float ctr=i==0?-16.8:i==1?-10.5:i==2?1.:i==3?6.35:12.;b+=1.-smoothstep(1.47,2.28,abs(z-ctr));}float g=smoothstep(3.72,4.36,y)*(1.-smoothstep(6.14,6.91,y));outgoingLight+=vec3(.23,.19,.14)*g*min(b,1.)*p3Sun;\n#include <opaque_fragment>');
  };
}
const LEGER = () => { try { return localStorage.getItem('mhc-3d') === 'leger'; } catch (e) { return false; } };
class Salle {
  constructor(R, D) {
    // niveau de graphismes (graphismes.js) : résolution, ombres, public ; le mode léger ne joue qu'au niveau Faible
    const reg = this.reg = reglagesGfx(); this.niveau = GFX.niveau || 'faible';
    this.R = R; this.leger = this.niveau === 'faible' && LEGER(); this.mesure = [];
    const r = this.r = new THREE.WebGLRenderer({antialias: !this.leger && reg.lissage, powerPreference: 'high-performance'});
    r.setPixelRatio(this.leger ? .75 : Math.max(1, Math.min(globalThis.devicePixelRatio || 1, reg.ratio)));
    const E = this.ecl = !this.leger && D.ecl ? ECLAIRAGE[this.niveau] : null;
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = this.expo = E ? E.expo : .8;
    r.shadowMap.enabled = !this.leger; r.shadowMap.type = reg.ombresDouces ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    r.domElement.className = 't3-gl';
    const sc = this.sc = new THREE.Scene(); sc.background = new THREE.Color('#1b1f26');
    // éclairage de salle : reflets doux venus de partout (environnement), un grand projecteur qui donne les ombres
    if (E && D.ecl.env) { D.ecl.env.mapping = THREE.EquirectangularReflectionMapping; sc.environment = D.ecl.env; sc.environmentIntensity = E.env; }
    else { const pm = new THREE.PMREMGenerator(r); sc.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); sc.environmentIntensity = .3; }
    this.cam = new THREE.PerspectiveCamera(45, 1, .1, 160);
    sc.add(new THREE.HemisphereLight('#fff8ee', '#5a4a3a', E ? E.hemi : .45));
    const s = this.soleil = new THREE.DirectionalLight('#fffaf0', E ? E.soleil : 1.5);
    s.castShadow = true; s.shadow.mapSize.set(reg.ombres, reg.ombres); Object.assign(s.shadow.camera, {left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50});
    s.shadow.bias = -.0004; s.shadow.normalBias = .03; sc.add(s, s.target);
    const f = new THREE.DirectionalLight('#e4ecff', E ? E.appoint : .3); f.position.set(-8, 10, -6); sc.add(f);
    // le COSEC : son origine est au centre du terrain ; dans le jeu, le but que l'on attaque est en z = 0 et l'autre en z = 40
    const salle = this.decor = D.salle.clone(); salle.position.z = 20; sc.add(salle);
    // la salle v3 apporte ses lumières (12 projecteurs en candelas) : elles brûlent l'image avec l'éclairage du jeu et coûtent cher à un
    // téléphone ; on garde ses matériaux et on éclaire avec les lumières ci-dessus
    { const l = []; salle.traverse(o => { if (o.isLight) l.push(o); }); l.forEach(o => o.removeFromParent()); }
    // On doit toujours voir le terrain (Maël, 30 nov. 2026 : dans le match, « on ne voit que le toit ») : quand la caméra est au-dessus
    // de la charpente ou derrière un mur du fond, ce qui se trouve entre elle et le terrain n'est pas dessiné (plans de coupe sur les
    // murs et le toit, jamais sur le sol ; regarder() les règle à chaque image)
    this.coupes = [new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e3), new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e3), new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e3)];
    r.localClippingEnabled = true;
    const mats = new Map();
    salle.traverse(o => { if (!o.isMesh) return; const sol = /^(sol|terrain|surface_zone|lignes)__/.test(o.name); o.receiveShadow = sol; o.matrixAutoUpdate = false; o.updateMatrix();
      const cartes = E && o.geometry.hasAttribute('uv1') && o.material.isMeshStandardMaterial, jour = cartes && /^(terrain__sol|surface_zone__zone|sol__marge)/.test(o.name);
      if (!sol || cartes) { if (!mats.has(o.material)) { const m = o.material.clone(); if (!sol) m.clippingPlanes = this.coupes;
        if (cartes) { m.aoMap = D.ecl.ao; m.aoMapIntensity = E.ao; m.lightMap = D.ecl.lum; m.lightMapIntensity = E.lum * LUMIERE_MAX; if (jour) fenetres(m, salle.position, E.fen); }
        mats.set(o.material, m); } o.material = mats.get(o.material); } });
    if (E) for (const t of [D.ecl.ao, D.ecl.lum]) { t.flipY = false; t.channel = 1; t.needsUpdate = true; }
    this.buts = [new But(sc, D, 0, 1), new But(sc, D, 40, -1)];
    for (const b of this.buts) b.surBut = p => this.but(p);
    if (globalThis.MHC_DEBUG) globalThis.MHC_DEBUG.salle = this;   // tests : la scène, pour la photographier d'ailleurs
    if (!this.leger && this.niveau !== 'faible') this.effets();
    const ballon = this.ballon = D.ballon.clone(); ballon.traverse(o => { if (o.isMesh) o.castShadow = true; }); sc.add(ballon);
    this.pb = new THREE.Vector3(); this.axe = new THREE.Vector3();
    if (!this.leger && reg.public) this.supporters();
    // trajectoire montrée : points lumineux
    this.points = new THREE.InstancedMesh(new THREE.SphereGeometry(.035, 8, 6), new THREE.MeshBasicMaterial({color: '#ffd257', transparent: true, opacity: .95}), 40);
    this.points.count = 0; this.points.frustumCulled = false; sc.add(this.points);
    this.joueurs = {};
    this.v = new THREE.Vector3(); this.ray = new THREE.Raycaster(); this.plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.horloge = performance.now();
  }
  // les supporters et leurs sièges : chargés après le reste, ajoutés quand ils arrivent (jamais en mode léger)
  supporters() {
    // lot COSEC : la tribune et 16 supporters animés (module du lot, inchangé), si le pack du niveau (ou celui du dessous) les apporte
    const t = this.niveau !== 'faible' && ['haut', 'moyen'].slice(this.niveau === 'haut' ? 0 : 1).find(k => GFX.index?.[k]?.includes(`cosec/public/tribune-${k}.glb`));
    if (t) { const g = new THREE.Group(); g.position.z = 20; this.sc.add(g);
      const lire = u => charge.loadAsync(u + (globalThis.MHC_SANS_VERSION ? '' : '?v=' + V));
      return import('./modeles/cosec/qualite/public/public-cosec.js').then(m => m.monterPublic(THREE, {scene: g, load: lire, cloneSkinned: SkeletonUtils.clone, base: new URL(`packs/${t}/cosec/public/`, DOSSIER), profil: t}))
        .then(p => { if (this.detruite || this.leger) { p.dispose(); g.removeFromParent(); return; } this.public = g; this.gradins = p; })
        .catch(() => { g.removeFromParent(); this.ancienPublic(); }); }
    this.ancienPublic();
  }
  ancienPublic() {
    charge.loadAsync(fichier('cosec/supporters.glb')).then(g => { if (this.detruite || this.leger) return; const o = this.public = g.scene; o.position.z = 20;
      o.traverse(m => { if (m.isMesh) { m.matrixAutoUpdate = false; m.updateMatrix(); } }); this.sc.add(o); }).catch(() => {});
  }
  // effets de match du lot COSEC (niveaux Moyen et Haut) : traînée d'un ballon rapide, poussière au rebond, confettis et éclat au but
  effets() {
    const tl = new THREE.TextureLoader(), sprites = {};
    for (const n of ['poussiere', 'halo', 'confetti']) tl.loadAsync(fichier(`cosec/qualite/effets/${n}.png`)).then(t => { t.colorSpace = THREE.SRGBColorSpace; sprites[n] = t; }).catch(() => {});
    import('./modeles/cosec/qualite/effets/effets-match.js').then(m => { if (this.detruite || this.leger) return;
      this.fx = m.creerEffetsMatch(THREE, {scene: this.sc, profil: this.niveau, sprites, onFlash: k => { this.r.toneMappingExposure = this.expo * (1 + .22 * k); }}); }).catch(() => {});
  }
  // un but : le public se lève, confettis
  but(p) { this.gradins?.reaction('but'); this.fx?.but([p.x, p.y, p.z]); }
  attacher(z) {
    this.z = z; z.prepend(this.r.domElement);
    this.ro?.disconnect(); this.ro = new ResizeObserver(() => this.taille()); this.ro.observe(z); this.taille();
  }
  taille() {
    const w = this.z.clientWidth || 390, h = this.z.clientHeight || 600;
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; this.r.setSize(w, h, false); this.r.domElement.style.width = w + 'px'; this.r.domElement.style.height = h + 'px';
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.cadrage?.();
  }
  joueur(role, kit, R = this.R, gaucher = false) {   // R : les ressources d'un genre (match 7 contre 7 : une équipe de joueuses contre des joueurs)
    if (this.joueurs[role] && this.joueurs[role].R !== R) { this.sc.remove(this.joueurs[role].g); delete this.joueurs[role]; }
    const j = this.joueurs[role] ||= (() => { const j = new Joueur(R, kit); this.sc.add(j.g); this.aFinir = true; return j; })();
    j.gauche(gaucher); j.g.visible = true; j.sansGestes(); j.numero(null); j.ancre = false; j.enlair = j.sorti = false; j.sauteT = 0; j.g.position.set(0, 0, 0); j.g.rotation.set(0, 0, 0); j.aller('repos', 0);
    j.capCible = null; j.pp = null; j.vit.set(0, 0, 0);   // nouvel essai : rien d'hérité
    return j;
  }
  // Finitions des niveaux Moyen et Haut (module du pack) : ballon plus contrasté, tissu des tenues un peu moins mat, relief plus marqué ;
  // sur des copies des matériaux (textures, tenues, numéros et squelette inchangés) ; refaites quand un joueur arrive dans la scène
  finir() {
    this.aFinir = false; this.fin?.dispose(); this.fin = null;
    if (this.niveau === 'faible' || this.leger) return;
    try { this.fin = finitions(this.niveau, {ballon: this.ballon, joueurs: Object.values(this.joueurs).map(j => j.o)}); } catch (e) { this.fin = null; }
  }
  // compile les matériaux et fait un premier rendu avant de lancer l'horloge du jeu (sinon le premier affichage saute)
  prechauffer() { this.r.compile(this.sc, this.cam); this.maj(0); this.horloge = performance.now(); }
  cacherJoueurs(sauf) { for (const [k, j] of Object.entries(this.joueurs)) j.g.visible = sauf.includes(k); }
  pas() {
    const t = performance.now(), brut = t - this.horloge, dt = Math.min(.05, brut / 1000); this.horloge = t;
    // les 20 premières images (compilation, chargement) ne comptent pas ; puis 40 images : trop lentes = mode léger
    if (!this.leger && this.mesure.length < 60 && brut > 0 && brut < 1000) { this.mesure.push(brut);
      if (this.mesure.length === 60) { const m = this.mesure.slice(20).sort((a, b) => a - b)[20]; if (m > 28) this.tropLent(); } }
    return dt;
  }
  // images trop lentes : au niveau Faible, le mode léger ; plus haut, cette partie finit en résolution simple et sans ombres douces,
  // et en « Auto » les suivantes se joueront un cran en dessous (un niveau choisi par le joueur n'est jamais changé : on le lui dit)
  tropLent() {
    if (this.niveau === 'faible' || !Gfx) return this.alleger();
    const bas = Gfx.tropLent(this.niveau);
    this.r.setPixelRatio(1); this.r.shadowMap.type = THREE.PCFShadowMap; this.sc.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    this.w = 0; this.taille();
    if (!bas && !Salle.conseille) { Salle.conseille = true; A?.toast?.('Ton téléphone a du mal à ce niveau de graphismes : essaie un niveau plus bas (fenêtre du compte)'); }
  }
  alleger() {
    this.leger = true; try { localStorage.setItem('mhc-3d', 'leger'); } catch (e) {}
    this.r.shadowMap.enabled = false; this.r.setPixelRatio(.75);
    if (this.public) { this.gradins?.dispose(); this.gradins = null; this.sc.remove(this.public); this.public = null; }
    if (this.fx) { this.fx.dispose(); this.fx = null; }
    this.sc.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    this.w = 0; this.taille();
  }
  maj(dt, cible) {
    if (this.aFinir) this.finir();
    for (const j of Object.values(this.joueurs)) if (j.g.visible) j.maj(dt);
    for (const b of this.buts) b.maj(dt);
    // le ballon roule dans le sens où il avance (ses panneaux se voient tourner)
    const p = this.ballon.position, dx = p.x - this.pb.x, dy = p.y - this.pb.y, dz = p.z - this.pb.z, d = Math.hypot(dx, dy, dz);
    // En vol aux niveaux Moyen et Haut (la scène l'annonce à chaque image par enVol = 'jet', 'suspension' ou 'passe') : la rotation du
    // lancer donnée par le module du pack (un axe d'après la vitesse de départ, à vitesse constante), reprise depuis l'orientation du
    // moment ; elle ne touche jamais à la position. Sinon, comme avant : il roule dans le sens où il avance.
    const vol = this.enVol; this.enVol = null;
    if (vol && this.niveau !== 'faible' && !this.leger && dt > 0 && d > 1e-4 && d < 3) {
      if (!this.rot || this.rot.g !== vol) { const r = rotationVol(THREE, this.niveau, this.ballon.quaternion, this.axe.set(dx, dy, dz).divideScalar(dt), {geste: vol}); this.rot = r && {r, g: vol, ms: 0}; }
    } else this.rot = null;
    if (this.rot) { this.rot.ms += dt * 1000; this.rot.r.sample(this.rot.ms, this.ballon.quaternion); }
    else if (d > 1e-4 && d < 3) { this.axe.set(dz, 0, -dx); if (this.axe.lengthSq() < 1e-8) this.axe.set(1, 0, 0); this.ballon.rotateOnWorldAxis(this.axe.normalize(), d / RAYON * .6); }
    if (this.fx && dt > 0) { const vy = dy / dt;
      if (d < 3) { this.fx.trainee([p.x, p.y, p.z], d / dt); if (this.vyB < -2.5 && vy > .5 && p.y < .45) this.fx.poussiere([p.x, .03, p.z]); }
      this.vyB = vy; this.fx.update(dt); }
    this.gradins?.update(dt);
    this.pb.copy(p);
    if (cible) { this.soleil.target.position.copy(cible); this.soleil.position.copy(cible).add(new THREE.Vector3(5, 15, 7)); }
    this.r.render(this.sc, this.cam);
  }
  ecran(x, y, z) { const v = this.v.set(x, y, z).project(this.cam); return {x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h, z: v.z}; }
  sol(px, py) {
    this.ray.setFromCamera({x: px / this.w * 2 - 1, y: 1 - py / this.h * 2}, this.cam);
    const p = this.ray.ray.intersectPlane(this.plan, new THREE.Vector3()); return p && {x: p.x, z: p.z};
  }
  // le point d'un plan vertical z = constante sous un point de l'écran (le plan du but, ou celui du gardien)
  surZ(px, py, z) {
    this.ray.setFromCamera({x: px / this.w * 2 - 1, y: 1 - py / this.h * 2}, this.cam);
    const o = this.ray.ray.origin, d = this.ray.ray.direction, t = (z - o.z) / d.z; return t > 0 && isFinite(t) ? {x: o.x + d.x * t, y: o.y + d.y * t} : null;
  }
  montrerTrajectoire(f, n = 28) {   // f(u) → Vector3, u de 0 à 1
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const p = f((i + 1) / (n + 1)); m.makeTranslation(p.x, p.y, p.z); this.points.setMatrixAt(i, m); }
    this.points.count = n; this.points.instanceMatrix.needsUpdate = true;
  }
  cacherTrajectoire() { this.points.count = 0; }
  regarder(px, py, pz, cx, cy, cz) {
    this.cam.position.set(px, py, pz); this.cam.lookAt(cx, cy, cz); this.cam.updateMatrixWorld();
    // caméra derrière un mur du fond (les buts sont en z = 0 et 40, les murs 3 m derrière) ou au-dessus de la charpente : on coupe ce qui la gêne
    this.coupes[0].constant = pz < -1.9 ? 1.9 : 1e3; this.coupes[1].constant = pz > 41.9 ? 41.9 : 1e3; this.coupes[2].constant = py > 5.8 ? Math.max(4.2, Math.min(5.8, py - 1.5)) : 1e3;
  }
  detruire() { this.detruite = true; this.fin?.dispose(); this.gradins?.dispose(); this.fx?.dispose(); this.ro?.disconnect(); this.r.dispose(); this.r.forceContextLoss?.(); this.r.domElement.remove(); }
}

// une seule salle par mini-jeu ouvert (le contexte WebGL est gardé d'un essai à l'autre)
async function salle(z, g) {   // g : genre imposé par la scène ('F' ou 'M' : la carte jouée), sinon celui de l'équipe
  const {MJ} = A;
  if (!MJ.salle) A.miniAide('Chargement du terrain…');
  let R, D;
  try { [R, D] = await Promise.all([charger(g ? nomGenre(g) : genre()), chargerDecor()]); } catch (e) { A.toast('Impossible de charger le terrain 3D : vérifie ta connexion'); A.fermerMini(); return null; }
  if (!MJ.el) return null;
  if (!MJ.salle) {
    try { MJ.salle = new Salle(R, D); } catch (e) { A.toast('Ton téléphone ne peut pas afficher la 3D'); A.fermerMini(); return null; }
  }
  MJ.salle.R = R;   // autre genre que la scène d'avant : joueur() refait les personnages
  MJ.salle.cadrage = null; MJ.salle.w = 0;
  MJ.salle.attacher(z);
  MJ.salle.buts.forEach(b => b.repos());
  MJ.salle.cacherTrajectoire(); MJ.salle.ballon.visible = true;
  return MJ.salle;
}
export function fermer() { A?.MJ.salle?.detruire(); if (A) A.MJ.salle = null; }

// parade du gardien vers une zone : le clip du pack (côté vu par le gardien : droite = son côté droit)
function parade(gb, droite, centre, hauteur) {
  const nom = centre ? (hauteur > .55 ? 'parade_haute_centre' : 'parade_basse_centre') : (hauteur > 1.25 ? 'parade_haute_cote' : hauteur > .7 ? 'parade_mi_hauteur_cote' : 'parade_basse_cote') + (droite ? '_droite' : '_gauche');
  return {nom, contact: gb.R.rep[nom].contact};
}
// la parade à l'instant t (ms) depuis le choix : le contact du clip (bras ou jambe sur le ballon) tombe à « en » ms, tenu, puis retour
const jouerParade = (gb, P, t, en = 170) => gb.geste(P.nom, rythme('parade', ['debut', 'contact', 'retour', 'fin'], t, [0, 0], [en, P.contact], [en + 420, P.contact + .04], [en + 950, 1]), .06);

// ── 1. L'arrêt réflexe : caméra haute derrière ton but (but dans la moitié basse, poteaux aux bords de l'écran),
// le tireur arrive en face, au-dessus de la barre. Dès que le ballon part, sa trajectoire s'affiche en points
// lumineux : touche la zone du but où il va avant qu'il arrive. 5 tirs enchaînés par série.
export async function gardien(sc, n) {
  const {MJ, miniAide, miniEnvoyer, miniFin, fermerMini, toast, vibrer, Compte} = A;
  const z = sc.querySelector('.t3'), S = await salle(z); if (!S) return;
  const q = s => z.querySelector(s);
  let prep;
  // jet de 7 m en match (MJ.match) : le tir vient du match (en Classé, quand le tireur adverse a visé)
  if (MJ.match) miniAide('Le tireur se concentre sur le point de 7 m…');
  try { prep = MJ.match ? await MJ.match.prep() : MJ.demo ? (MJ.secret = {colonne: ['g', 'c', 'd'][Math.random() < .4 ? 0 : Math.random() < 2 / 3 ? 2 : 1], hauteur: Math.random() < .5 ? 'h' : 'b',
    duree: Math.max(520, 980 - 18 * MJ.liste.length - Math.floor(Math.random() * 120))}) : await Compte.miniPreparer('gardien'); }
  catch (e) { toast(e.message); return fermerMini(); }
  if (!MJ.el) return;
  S.cacherJoueurs(['tireur', 'gardien']);
  const tireur = S.joueur('tireur', 'adv'), moi = S.joueur('gardien', 'gb-medoc');
  moi.mettre(0, 0, .55, 0); moi.ancre = true; moi.aller('gardien', 0);
  // cadrage : caméra haute, 10 m derrière le but : poteaux aux bords de l'écran, barre au milieu (le but occupe la
  // moitié basse) et le tireur, qui prend son appel au 9 m, entièrement au-dessus de la barre
  S.cadrage = () => {
    const cam = S.cam, v = new THREE.Vector3(), D = 10, H = 5.3;
    const essai = (ly, fov) => { cam.fov = fov; cam.updateProjectionMatrix(); S.regarder(0, H, -D, 0, ly, 8);
      return {px: v.set(1.6, 1, 0).project(cam).x, barre: v.set(0, 2.04, 0).project(cam).y, bas: v.set(0, 0, 0).project(cam).y}; };
    // le bas du but reste dans l'écran, au-dessus des textes du bas (sur PC, écran large, il sortait de l'écran : impossible d'arrêter
    // un tir en bas ; Maël, 20 nov. 2026) : sur téléphone rien ne change, sur écran large le but est un peu moins large
    const fovPour = ly => { let a = 8, b = 90; for (let k = 0; k < 18; k++) { const m = (a + b) / 2, r = essai(ly, m); if (Math.abs(r.px) > .985 || r.bas < -.6) a = m; else b = m; } return (a + b) / 2; };
    let a = -4, b = 4;   // plus on vise haut, plus la barre descend à l'écran
    for (let k = 0; k < 22; k++) { const m = (a + b) / 2; if (essai(m, fovPour(m)).barre > -.02) a = m; else b = m; }
    essai(a, fovPour(a));
    const g0 = S.ecran(1.5, 2, 0), g1 = S.ecran(-1.5, 0, 0);
    Object.assign(q('.t3-zones').style, {left: g0.x + 'px', top: g0.y + 'px', width: (g1.x - g0.x) + 'px', height: (g1.y - g0.y) + 'px'});
  };
  S.w = 0; S.taille();
  q('.t3-zones').innerHTML = ['g', 'c', 'd'].map(c => ['h', 'b'].map(h => `<i data-z="${c}${h}"></i>`).join('')).join('');
  // à l'écran, la gauche du but est du côté des x positifs (on regarde vers le terrain)
  const X = {g: 1.05, c: 0, d: -1.05};
  // course d'élan plus courte (Maël, 20 nov. 2026 : « c'est trop long de voir le mec courir ») : il part de 12 m au lieu de 15,5
  // jet de 7 m (Maël, 23 nov. 2026) : le tireur ne bouge pas le pied du point de 7 m, pas de trajectoire dessinée
  const fixe = !!MJ.match;
  // pied gauche (devant) juste derrière la ligne de 7 m (6,95-7 m), jamais dessus (Maël, 23 nov. 2026)
  const Z7 = 7.47;
  const x0 = fixe ? 0 : (Math.random() - .5) * 4, dep = fixe ? {x: 0, z: Z7} : {x: x0, z: 12.2}, appui = fixe ? {x: 0, z: Z7} : {x: x0 * .55, z: 9.6};
  const cible = v3(X[prep.colonne] + (Math.random() - .5) * .3, {h: 1.55, b: .42}[prep.hauteur] + (Math.random() - .5) * .25, 0);
  const vite = Math.max(.85, 1 - (MJ.serieN || 0) * .02), course = fixe ? 0 : 520 * vite, saut = fixe ? 900 : 440 * vite, duree = prep.duree;
  // le geste du tireur : le jet de 7 m du pack (pieds au sol) ou le tir en suspension à 9 m ; rt = ses repères (appel, lâcher, réception)
  const TIR = fixe ? 'jet_7m_droite' : 'tir_suspension_9m_droite', rt = S.R.rep[TIR];
  tireur.mettre(dep.x, 0, dep.z, Math.PI);
  if (fixe) { tireur.regarder(0, 0); tireur.aller('ballon', .1); tireur.ancre = true; miniAide('Il arme son tir…'); }
  else { tireur.regarder(appui.x, appui.z); tireur.aller('course', .1, 1.15); miniAide('Le tireur arrive…'); }
  let choisi = null, envoye = false, r = null, quand = 0, depart = null, fini = false, tChoix = 0, par = null;
  const envoyer = async ent => {
    if (envoye) return; envoye = true; MJ.toucher = null;
    try { r = await miniEnvoyer(ent); } catch (e) { toast(e.message); return fermerMini(); }
  };
  const posBallon = u => { const a = depart; return v3(lerp(a.x, cible.x, u), lerp(a.y, cible.y, u) + Math.sin(Math.PI * u) * .3, lerp(a.z, cible.z, u)); };
  S.prechauffer(); let t = 0;
  const boucle = now => {
    if (!MJ.el || fini) return;
    const dt = S.pas(); t += dt * 1000;
    // tireur : le geste du pack, calé sur le jeu (le lâcher du clip tombe à l'instant où le ballon part)
    if (fixe) {   // debout sur le point de 7 m : il arme (le geste tenu un peu avant le lâcher), puis tire, sans sauter
      tireur.mettre(0, 0, Z7);
      tireur.geste(TIR, rythme('jet', ['debut', 'arme', 'arme', 'lacher', 'fin'], t, [0, 0], [350, rt.lacher * .8], [saut - 140, rt.lacher * .8], [saut, rt.lacher], [saut + 450, 1]));
    } else {   // course d'élan, appel au bout de la course, lâcher en l'air, réception
      if (t < course) { const u = t / course; tireur.mettre(lerp(dep.x, appui.x, u), 0, lerp(dep.z, appui.z, u)); }
      else {
        const u = cl((t - course) / (saut + 520));
        tireur.mettre(appui.x, Math.sin(Math.PI * u) * .55, appui.z - u * .9);
        if (!tireur.enlair) { tireur.enlair = true; tireur.aller('repos', .15); miniAide('Regarde le ballon…'); }
      }
      if (t > course - 180) tireur.geste(TIR, rythme('suspension', ['debut', 'appel', 'lacher', 'reception', 'fin'], t, [course - 180, 0], [course, rt.appel], [course + saut, rt.lacher], [course + saut + 520, rt.reception], [course + saut + 820, 1]));
    }
    // gardien : en attente, puis la parade du pack vers la zone touchée
    if (par) { const v = doux(cl((now - tChoix) / 170)); jouerParade(moi, par, now - tChoix);
      moi.mettre(lerp(0, par.dx, v), par.saut * Math.sin(Math.PI * cl((now - tChoix) / 420)), .55); }
    // ballon : dans la main, puis sur sa trajectoire (montrée dès qu'il part)
    if (t >= course + saut) {
      if (!depart) {
        depart = tireur.main(); quand = now; vibrer(10); miniAide('Touche la zone du but où va le ballon !');
        if (!fixe) S.montrerTrajectoire(posBallon);
        MJ.timers.push(setTimeout(() => { if (!choisi) { choisi = {colonne: 'c', hauteur: 'b', temps: 99999}; envoyer(choisi); } }, duree + 80));
      }
      const u = cl((now - quand) / duree), p = posBallon(u);
      // arrêt : le ballon finit dans les mains du gardien (un peu devant la ligne), et c'est sur lui qu'il rebondit
      const arret = r?.resultat === 'arret', uStop = 1 - .75 / depart.z;
      if (arret) p.lerp(moi.mainProche(p), doux(cl((u - uStop + .3) / .3)));
      S.enVol = 'jet'; S.ballon.position.copy(p);
      if (r && (u >= 1 || (arret && u >= uStop))) { fini = true; S.cacherTrajectoire(); impact().then(() => miniFin(r)); }
    }
    S.maj(dt, v3(0, 0, 4));
    if (!depart) S.ballon.position.copy(tireur.main());
    if (!fini) MJ.raf = requestAnimationFrame(boucle);
  };
  // la suite : arrêt (le ballon repart vers le terrain) ou but (filet qui se creuse)
  const impact = () => new Promise(fin => {
    const t1 = performance.now(), arret = r.resultat === 'arret', rate = r.resultat === 'poteau' || r.resultat === 'dehors', a = arret ? S.ballon.position.clone() : cible.clone();
    const b = arret ? v3(a.x * 2.2 + (Math.random() - .5), .1, 5.5) : rate ? v3((a.x || .5) * 2.4, a.y + .4, -2.5) : v3(a.x * .9, Math.max(.12, a.y - .3), -.85);   // repoussé vers le terrain
    const but = !arret && !rate;
    if (arret) { vibrer(30); z.animate([{translate: '0 0'}, {translate: '-5px 3px'}, {translate: '5px -2px'}, {translate: '0 0'}], {duration: 240}); }
    // but : le filet du COSEC prend le ballon à la ligne (il le freine, se creuse, le laisse tomber)
    else if (but) S.buts[0].entrer(cible, cible.clone().sub(depart).multiplyScalar(1000 / duree));
    const pas = now => {
      if (!MJ.el) return fin();
      const u = cl((now - t1) / (arret ? 620 : 380)), dt = S.pas();
      if (but) S.ballon.position.copy(S.buts[0].balle);
      else S.ballon.position.set(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + (arret ? Math.sin(Math.PI * u) * 1.2 : 0), lerp(a.z, b.z, u));
      if (par) jouerParade(moi, par, now - tChoix);
      S.maj(dt, v3(0, 0, 4));
      if (now - t1 < (but ? 1100 : 820)) MJ.raf = requestAnimationFrame(pas); else fin();
    };
    MJ.raf = requestAnimationFrame(pas);
  });
  MJ.toucher = e => {
    if (choisi) return;
    const zr = q('.t3-zones').getBoundingClientRect(), fx = (e.clientX - zr.left) / zr.width, fy = (e.clientY - zr.top) / zr.height;
    if (fy < -.8 || fy > 1.6) return;
    choisi = {colonne: fx < 1 / 3 ? 'g' : fx > 2 / 3 ? 'd' : 'c', hauteur: fy < .5 ? 'h' : 'b', temps: quand ? Math.round(performance.now() - quand) : -1};
    vibrer(15); miniAide('');
    q(`.t3-zones [data-z="${choisi.colonne}${choisi.hauteur}"]`)?.classList.add('choisie');
    // vu de dos, la droite de l'écran est la droite de ton gardien
    const P = parade(moi, choisi.colonne === 'd', choisi.colonne === 'c', choisi.hauteur === 'h' ? 1.5 : .4);
    par = {...P, dx: X[choisi.colonne] * .42, saut: choisi.hauteur === 'h' ? .14 : 0}; tChoix = performance.now();
    envoyer(choisi);
  };
  MJ.raf = requestAnimationFrame(boucle);
}

// ── 2. La contre-attaque en 2 contre 1, filmée de derrière : tu portes le ballon, ton partenaire court sur l'autre
// couloir, le défenseur (en bleu) sort sur l'un des deux. Dessine la passe au doigt, ou garde le ballon s'il part sur
// ton partenaire. Pas de gardien : le but est vide.
export async function contre(sc, n) {
  const {MJ, miniAide, miniEnvoyer, miniFin, fermerMini, toast, Compte} = A;
  const z = sc.querySelector('.t3'), S = await salle(z); if (!S) return;
  const q = s => z.querySelector(s);
  let prep;
  // le défenseur feinte parfois : il part vers l'un, puis bascule sur l'autre (retour de Rémi, 29 nov. 2026 ; mêmes règles que mini_preparer)
  const tirerContre = () => { const engage = 800 + Math.floor(Math.random() * 600), feinte = Math.random() < (A.PARAMS?.contre_feinte ?? .3);
    return {defenseur: Math.random() < .8 ? 'A' : 'B', engage, feinte, bascule: engage + (feinte ? A.PARAMS?.contre_feinte_ms ?? 320 : 0), fenetre: A.PARAMS?.contre_fenetre_ms ?? 400}; };
  try { prep = MJ.demo ? (MJ.secret = tirerContre()) : await Compte.miniPreparer('contre'); }
  catch (e) { toast(e.message); return fermerMini(); }
  if (!MJ.el) return;
  S.cacherJoueurs(['a', 'b', 'd']);
  const ja = S.joueur('a', 'medoc'), jb = S.joueur('b', 'medoc'), jd = S.joueur('d', 'adv');
  S.cam.fov = 60; S.cam.updateProjectionMatrix();
  const vite = Math.max(.85, 1 - n * .04), duree = 3100 / vite, engage = prep.engage / vite;
  const bascule = (prep.bascule ?? prep.engage) / vite, limite = ((prep.bascule ?? prep.engage) + (prep.fenetre ?? 900)) / vite;
  const cible = t => (prep.feinte && t < bascule) === (prep.defenseur === 'A') ? 'B' : 'A';   // pendant la feinte : l'autre
  const A0 = {x: -1.9, z: 12}, A1 = {x: -1.6, z: 31}, B0 = {x: 2.3, z: 11}, B1 = {x: 2, z: 32.5};
  const lp = (a, b, u) => ({x: lerp(a.x, b.x, u), z: lerp(a.z, b.z, u)});
  const posA = t => lp(A0, A1, cl(t / duree)), posB = t => lp(B0, B1, cl(t / duree));
  const vA = Math.hypot(A1.x - A0.x, A1.z - A0.z) / duree * 1000, vB = Math.hypot(B1.x - B0.x, B1.z - B0.z) / duree * 1000;
  const rep = S.R.rep, TC = 'tir_course_6m_droite';
  ja.aller('dribbleVite', .1, vA / 4.4); jb.aller('course', .1, vB / 4.4); jd.aller('arriere', .1, .9);   // le porteur dribble, le défenseur recule face à eux
  miniAide('Dessine ta passe… ou garde le ballon');
  let decision = null, fini = false, dessin = false, trace = [], D = {x: .3, z: 27}, anim = null;
  const poly = q('.t3-trace polyline');
  const camera = (a, b) => { const mz = Math.min(a.z, b.z), mx = (a.x + b.x) / 2; S.regarder(mx * .8, 9, mz - 8.5, mx * .8, 0, mz + 5.5); };
  camera(A0, B0); S.prechauffer(); let t = 0;
  const boucle = now => {
    if (!MJ.el) return;
    const dt = S.pas(); t += dt * 1000;
    if (!fini) {
      const a = posA(t), b = posB(t);
      // défenseur : il recule entre les deux, puis sort sur sa cible (m/s réalistes : 1,8 puis 5)
      // il vise un peu devant sa cible, pour lui faire face
      const c = t < engage ? {x: (a.x + b.x) / 2, z: Math.max(a.z, b.z) + 5} : cible(t) === 'A' ? posA(t + 450) : posB(t + 450), v = t < engage ? 1.8 : 5;
      const dx = c.x - D.x, dz = c.z - D.z, dist = Math.hypot(dx, dz), pas = Math.min(dist, v * dt);
      if (dist > .8) { D.x += dx / dist * pas; D.z += dz / dist * pas; }
      if (t >= engage && !jd.sorti) { jd.sorti = true; jd.aller('course', .2, .85); }
      jd.mettre(D.x, 0, D.z); if (t < engage) jd.g.rotation.y = Math.PI; else jd.regarder(c.x, c.z);
      if (!decision && t > limite && prep.defenseur === 'A' && dist < 1.1) decider({passe: false, temps: Math.round(t * vite)}, null);
      if (!decision && t > duree) decider({passe: false, temps: Math.round(t * vite)}, null);
      ja.mettre(a.x, 0, a.z, Math.atan2(A1.x - A0.x, A1.z - A0.z)); jb.mettre(b.x, 0, b.z, Math.atan2(B1.x - B0.x, B1.z - B0.z));
      camera(a, b);
      S.maj(dt, v3(a.x, 0, a.z + 4));
      if (!decision) S.ballon.position.copy(ja.ballon());   // il dribble : le ballon quitte sa main et y revient aux images du clip
    } else if (anim) anim(now, dt);
    MJ.raf = requestAnimationFrame(boucle);
  };
  const decider = async (ent, sol) => {
    if (decision) return; decision = ent; MJ.toucher = null; miniAide('');
    let r; try { r = await miniEnvoyer(ent); } catch (e) { toast(e.message); return fermerMini(); }
    fini = true;
    await suite(r, ent, sol, posA(t), posB(t), {...D});
    anim = null; miniFin(r);
  };
  // la suite, filmée : passe en cloche (ou interception), réception, saut, tir dans le but vide ; ou ballon gardé ; ou perdu
  const suite = (r, ent, sol, a, b, d) => new Promise(fin => {
    ja.aller(ent.passe ? 'repos' : 'ballon', .25);
    let t2 = 0, etape = 0, tE = 0, tireur = null, depT = null, ciblT = null, depP = null, filet = false;
    const tir = (j, t) => {   // tir en course du pack : appel à t = 0, lâcher à 300 ms, réception à 520 ms ; vers l'angle opposé
      if (!tireur) { tireur = j; j.aller('repos', .15); depT = null; }
      j.geste(TC, rythme('suspension', ['debut', 'appel', 'lacher', 'reception', 'fin'], t, [-150, 0], [0, rep[TC].appel], [300, rep[TC].lacher], [520, rep[TC].reception], [820, 1]));
      if (t < 300) { S.ballon.position.copy(j.main()); return false; }
      if (!depT) { depT = j.main(); ciblT = v3((j.g.position.x < 0 ? -1 : 1) * 1.1, 1.3, 39.95); }
      const v = cl((t - 300) / 380);
      if (filet) S.ballon.position.copy(S.buts[1].balle); else { S.enVol = 'suspension'; S.ballon.position.set(lerp(depT.x, ciblT.x, v), lerp(depT.y, ciblT.y, v), lerp(depT.z, ciblT.z, v)); }
      if (v >= 1 && !etape) { etape = 1; tE = t2; if (r.resultat === 'but') { filet = true; S.buts[1].entrer(ciblT, ciblT.clone().sub(depT).multiplyScalar(1000 / 380)); } }
      return etape && t2 - tE > 900;
    };
    const saut = (j, p, t) => j.mettre(p.x, Math.sin(Math.PI * cl(t / 520)) * .6, p.z + Math.min(1.8, t / 400));
    anim = (now, dt) => {
      t2 += dt * 1000; const t = t2;
      if (ent.passe) {
        // passe à l'épaule du pack : le ballon quitte la main au lâcher du clip (140 ms), le receveur (ou le défenseur) le prend au contact du clip de réception
        const arrivee = 520, tL = 140, inter = r.resultat === 'interception', PA = 'passe_epaule_droite', RE = 'reception_droite';
        const c = inter ? {x: lerp((a.x + sol.x) / 2, d.x, .6), z: (a.z + sol.z) / 2} : sol;
        if (t < arrivee + 250) ja.geste(PA, rythme('passe', ['debut', 'lacher', 'fin'], t, [0, 0], [tL, rep[PA].lacher], [tL + 320, 1]));
        if (t < arrivee) {
          const u = t / arrivee, w = cl((t - tL) / (arrivee - tL));
          if (t >= tL && !depP) depP = ja.main();
          if (depP) S.enVol = 'passe';
          if (depP) S.ballon.position.set(lerp(depP.x, c.x, w), lerp(depP.y, 1.2, w) + Math.sin(Math.PI * w) * 2 * (inter ? .6 : 1), lerp(depP.z, c.z, w)); else S.ballon.position.copy(ja.main());
          jb.mettre(lerp(b.x, sol.x, u), 0, lerp(b.z, sol.z, u));
          if (inter) { jd.mettre(lerp(d.x, c.x, u), 0, lerp(d.z, c.z, u)); jd.regarder(a.x, a.z); jd.geste(RE, suivre(t, [arrivee - 300, 0], [arrivee, rep[RE].contact])); }
          else jb.geste(RE, suivre(t, [arrivee - 300, 0], [arrivee, rep[RE].contact]));
          camera(a, jb.g.position); S.maj(dt, v3(a.x, 0, a.z + 4)); return;
        }
        if (inter) { jd.aller('ballon', .2); jd.geste(RE, suivre(t, [arrivee, rep[RE].contact], [arrivee + 500, 1]));
          S.ballon.position.copy(jd.main()); jb.aller('trot', .3, .6); camera(a, jb.g.position); S.maj(dt, v3(a.x, 0, a.z + 4)); if (t > arrivee + 900) fin(); return; }
        const tt = t - arrivee; saut(jb, sol, tt);
        const ok = tir(jb, tt); camera(a, jb.g.position); S.maj(dt, v3(sol.x, 0, sol.z + 3)); if (ok) fin(); return;
      }
      if (r.resultat === 'neutralise') {
        const u = cl(t / 280); jd.mettre(lerp(d.x, a.x, u), 0, lerp(d.z, a.z + .7, u)); jd.regarder(a.x, a.z); if (u >= 1) jd.aller('defense', .2);
        S.ballon.position.copy(u < .7 ? ja.main() : jd.main()); camera(a, b); S.maj(dt, v3(a.x, 0, a.z + 4)); if (t > 1000) fin(); return;
      }
      saut(ja, a, t); const ok = tir(ja, t); camera(ja.g.position, b); S.maj(dt, v3(a.x, 0, a.z + 3)); if (ok) fin();
    };
  });
  const local = e => { const b = z.getBoundingClientRect(); return {x: e.clientX - b.left, y: e.clientY - b.top}; };
  MJ.toucher = e => {
    const p = local(e), a = posA(t), s = S.ecran(a.x, 1, a.z);
    if (Math.hypot(p.x - s.x, p.y - s.y) > 90) return;   // la passe part de ton joueur
    dessin = true; trace = [p]; poly.setAttribute('points', `${p.x},${p.y}`);
  };
  z.addEventListener('pointermove', e => { if (!dessin) return; trace.push(local(e)); poly.setAttribute('points', trace.map(p => `${p.x},${p.y}`).join(' ')); });
  const lache = () => {
    if (!dessin) return; dessin = false;
    const fin = trace[trace.length - 1];
    if (trace.length < 3 || Math.hypot(fin.x - trace[0].x, fin.y - trace[0].y) < 40) { poly.setAttribute('points', ''); return; }
    const sol = S.sol(fin.x, fin.y) || {x: 0, z: 0}, ideal = posB(t + 600);
    sol.z = Math.min(36, sol.z);
    const qualite = Math.max(0, 1 - Math.hypot(sol.x - ideal.x, sol.z - ideal.z) / 3.5);
    z.classList.add(qualite > .7 ? 'passe-top' : qualite > .35 ? 'passe-moy' : 'passe-rate');
    decider({passe: true, qualite: Math.round(qualite * 1000) / 1000, temps: Math.round(t * vite)}, sol);
  };
  z.addEventListener('pointerup', lache); z.addEventListener('pointercancel', lache);
  MJ.raf = requestAnimationFrame(boucle);
}

// ── 3. Le tir en suspension : la caméra suit le tireur de dos. Chaque toucher est un appui (on court plus vite ; la
// barre de vitesse se remplit). À la fin de la course, la barre se bloque (on voit sa valeur), disparaît, une seconde
// d'appel, puis le saut part tout seul (plus haut si l'on a couru vite) ; le contreur saute aussi. En l'air, on touche
// pour tirer : plus on est haut, plus on a de chances ; au sommet du saut avec une barre pleine, c'est toujours but.
export async function suspension(sc, n) {
  const {MJ, miniAide, miniEnvoyer, miniFin, fermerMini, toast, vibrer} = A;
  const z = sc.querySelector('.t3'), S = await salle(z); if (!S) return;
  const q = s => z.querySelector(s), barre = q('.s3-vitesse'), jauge = q('.s3-vitesse i');
  S.cacherJoueurs(['moi', 'def', 'gb']);
  const moi = S.joueur('moi', 'medoc'), def = S.joueur('def', 'adv'), gb = S.joueur('gb', 'gb-adv');
  S.cam.fov = 52; S.cam.updateProjectionMatrix();
  const ZB = 40, ZDEF = 33.7, VMAX = 8, jo = {x: -1.3, y: 0, z: 18}, D = {x: -.9, z: ZDEF};
  // gestes du pack : mon tir en suspension (rs : appel, lâcher, réception), le contre du défenseur (rc : appel, contact, réception)
  const TS = 'tir_suspension_9m_droite', rs = S.R.rep[TS], rc = S.R.rep.contre, ARME = rs.lacher - .06;
  def.mettre(D.x, 0, D.z, Math.PI); def.aller('defense', 0); def.ancre = true;
  gb.mettre(0, 0, 39.4, Math.PI); gb.aller('gardien', 0); gb.ancre = true;
  let v = 1.6, phase = 'course', tAppel = 0, vAppel = 0, tSaut = 0, Tvol = 0, Hsaut = 0, zSaut = 0, tir = null, par = null, tPar = 0;
  moi.aller('dribble', .1, .7);   // il dribble pendant la course (le dribble du pack), prend la balle à l'appel
  miniAide('Touche vite pour courir !');
  let uGeste = 0;
  // vu de face (caméra derrière le tireur), la gauche de l'écran est du côté des x positifs
  const versX = fx => 1.5 - 3 * fx, versY = fy => 2 * (1 - fy);
  const finir = async ent => {
    phase = 'tire'; MJ.toucher = null; miniAide('');
    let r; try { r = await miniEnvoyer(ent); } catch (e) { toast(e.message); return fermerMini(); }
    // où part le ballon : loin du gardien si but, sur lui s'il arrête, dans les bras du contreur s'il est contré
    const g = r.reponse && r.reponse.x !== undefined ? r.reponse : {x: Math.random() < .5 ? .2 : .8, y: Math.random() < .5 ? .3 : .75};
    const opp = g.x < .5 ? .86 : g.x > .5 ? .14 : (Math.random() < .5 ? .14 : .86), haut = Math.random() < .5 ? .18 : .78;
    const fx = r.resultat === 'arret' ? g.x : opp, fy = r.resultat === 'arret' ? g.y : haut;
    tir = {r, t0: performance.now(), t: performance.now() + 110, u0: uGeste, dep: null, arr: v3(versX(fx), versY(fy), ZB + .1), duree: 430};
    if (r.resultat === 'contre') { tir.arr = v3(D.x + .1, 2.55, ZDEF + .1); tir.duree = 200; }
    if (r.resultat === 'arret') tir.arr.z = ZB - .85;   // arrêté devant la ligne, dans les mains du gardien
    // le gardien part vers son choix (vers le ballon s'il l'arrête) ; vu de face, sa droite est à gauche de l'écran
    const gx = Math.abs(g.x - .5) < .18 ? .5 : g.x, hy = versY(g.y);
    par = {...parade(gb, gx < .5, gx === .5, hy), dx: versX(gx) * .45, saut: hy > 1.2 ? .14 : 0}; tPar = performance.now() + 40;
    await new Promise(res => { tir.fin = res; });
    miniFin(r);
  };
  const tirer = (now, auto) => {
    const u = cl((now - tSaut) / Tvol);
    finir({vitesse: Math.round(Math.min(1, v / VMAX) * 1000) / 1000, hauteur: auto ? 0 : Math.round(Math.sin(Math.PI * u) * 1000) / 1000});
  };
  S.regarder(jo.x * .75, 2.7, jo.z - 4.4, jo.x * .3, 1.4, jo.z + 9); S.prechauffer();
  const boucle = now => {
    if (!MJ.el) return;
    const dt = S.pas();
    if (phase === 'course') {
      // la barre redescend d'autant plus vite qu'on court vite (Maël, 20 nov. 2026 : « trop facile ») : il faut tenir le rythme
      // jusqu'au bout (≈ 3,4 touchers par seconde pour rester au maximum, contre 2 avant)
      v = Math.max(1.2, v - (1 + .2 * v) * dt); jo.z += v * dt;
      moi.aller(v > 3.6 ? 'dribbleVite' : 'dribble', .25);   // dribble du pack : au trot, puis en sprint ; sa cadence suit la vitesse
      jauge.style.transform = `scaleY(${v / VMAX})`;
      // fin de la course : la barre se bloque et montre sa valeur, puis disparaît pendant une seconde d'appel (touchers ignorés)
      if (jo.z >= 31 - .55 * v) {
        phase = 'appel'; tAppel = now; vAppel = Math.max(2, v * .55); moi.aller('trot', .3);   // il prend la balle en main
        const pc = Math.min(1, v / VMAX);
        barre.dataset.valeur = pc >= .99 ? 'Parfait !' : Math.round(pc * 100) + ' %';
        barre.classList.toggle('parfaite', pc >= .99); barre.classList.add('bloquee'); vibrer(pc >= .99 ? [20, 30, 20] : 15);
        MJ.timers.push(setTimeout(() => barre.classList.add('partie'), 650));
        miniAide('Appel…');
      }
    } else if (phase === 'appel') {
      jo.z += vAppel * dt;
      if (now - tAppel > 800) moi.geste(TS, uGeste = suivre(now - tAppel, [800, 0], [1000, rs.appel]));   // la flexion d'avant l'appel
      if (now - tAppel >= 1000) { phase = 'vol'; tSaut = now; Tvol = (500 + 65 * v) * 1.5;   // un peu de ralenti en l'air
        Hsaut = .25 + .1 * v; zSaut = jo.z; moi.aller('repos', .12); def.sauteT = now + 120;
        miniAide('Touche pour tirer au sommet du saut !'); vibrer(15); }
    } else if (tSaut) {
      const u = cl((now - tSaut) / Tvol);
      jo.z = zSaut + v * .2 * u * Tvol / 1000; jo.y = Hsaut * Math.sin(Math.PI * u);
      // en l'air : le geste va de l'appel au bras armé (juste avant le lâcher du clip) et s'y tient jusqu'au toucher
      if (!tir) moi.geste(TS, uGeste = suivre(u, [0, rs.appel], [.4, ARME]));
      if (phase === 'vol' && u >= 1) tirer(now, true);   // retombé sans tirer
    }
    // le tir : le lâcher du clip 110 ms après le toucher (le ballon part à ce moment-là), puis la réception
    if (tir) moi.geste(TS, rythme('suspension', ['appel', 'lacher', 'reception', 'fin'], now - tir.t0, [0, tir.u0], [110, rs.lacher], [460, rs.reception], [800, 1]));
    moi.mettre(jo.x, jo.y, jo.z, 0);
    // contreur : il saute avec toi, bras levés (plus haut que toi si tu tires bas)
    const ds = def.sauteT && now > def.sauteT ? cl((now - def.sauteT) / (Tvol * .8)) : 0;
    def.mettre(D.x, Math.sin(Math.PI * ds) * .42, D.z); def.ancre = !ds || ds >= 1;
    if (ds > 0) def.geste('contre', suivre(ds, [0, rc.appel], [.5, rc.contact], [1, rc.reception]));   // le contre du pack : appel, bras au plus haut, réception
    else if (phase !== 'course') def.geste('contre', rc.appel * .8);                                   // il fléchit dès qu'il voit l'appel
    if (par && now > tPar) { const w = doux(cl((now - tPar) / 170)); jouerParade(gb, par, now - tPar);
      gb.mettre(lerp(0, par.dx, w), par.saut * Math.sin(Math.PI * cl((now - tPar) / 420)), 39.4); }
    // en course la caméra suit de près ; en l'air elle recule et monte pour montrer le but au-dessus du contreur
    const k = tSaut ? doux(cl((now - tSaut) / 350)) : 0;
    S.regarder(lerp(jo.x * .75, jo.x * .5, k), lerp(2.7, 3.5, k), jo.z - lerp(4.4, 6, k), lerp(jo.x * .3, 0, k), lerp(1.4, 1.2, k), lerp(jo.z + 9, ZB, k));
    if (tir && tir.dep) {
      const u = cl((now - tir.t) / tir.duree), a = tir.dep, b = tir.arr;
      const p = v3(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + Math.sin(Math.PI * u) * .2, lerp(a.z, b.z, u));
      if (!tir.rebond && tir.r.resultat === 'arret') p.lerp(gb.mainProche(p), doux(cl((u - .7) / .3)));
      if (!tir.rebond && tir.r.resultat === 'contre') p.lerp(def.mainProche(p), doux(cl((u - .5) / .5)));
      if (!tir.filet) S.enVol = 'suspension';
      S.ballon.position.copy(tir.filet ? S.buts[1].balle : p);
      if (u >= 1 && !tir.arrive) {
        tir.arrive = true; const res = tir.r.resultat;
        if (!tir.rebond && ['arret', 'contre', 'poteau'].includes(res)) { tir.dep = p.clone(); tir.arr = v3(p.x + (p.x < 0 ? -2 : 2), .1, p.z - 4); tir.t = now; tir.duree = 500; tir.arrive = false; tir.rebond = true; vibrer(30); }
        else {   // but : le filet du COSEC prend le ballon à la ligne
          if (res === 'but') { tir.filet = true; S.buts[1].entrer(v3(b.x, b.y, ZB), b.clone().sub(a).multiplyScalar(1000 / tir.duree)); }
          MJ.timers.push(setTimeout(() => tir.fin?.(), res === 'but' ? 900 : 520)); }
      }
    }
    S.maj(dt, v3(jo.x, 0, jo.z + 3));
    // ballon en main : au dribble pendant la course (ballon()), dans la paume ensuite, jusqu'au lâcher du clip
    if (!tir || !tir.dep) { S.ballon.position.copy(phase === 'course' ? moi.ballon() : moi.main()); if (tir && now >= tir.t) tir.dep = moi.main(); }
    MJ.raf = requestAnimationFrame(boucle);
  };
  MJ.toucher = () => {
    if (phase === 'course') { v = Math.min(VMAX, v + 1.15 / 1.5); vibrer(5); return; }   // 1,5 fois plus d'appuis qu'avant pour la remplir
    if (phase === 'vol') tirer(performance.now(), false);
  };
  MJ.raf = requestAnimationFrame(boucle);
}

// ── 4. Le jet de 7 mètres : caméra derrière le tireur (Médoc), le gardien adverse en face. Le viseur et la jauge restent
// dans app.js (même règles, tirer_7m) ; ici on ne fait que la scène : le but projeté sert de cadre au viseur, puis le tir.
// J7 = l'état du jeu de app.js (el, salle, raf3) ; renvoie les commandes de la scène, ou null si la 3D est impossible.
export async function jet7m(J7, z) {
  let R, D; try { [R, D] = await Promise.all([charger(), chargerDecor()]); } catch (e) { return null; }
  if (!J7.el) return null;
  let S = J7.salle;
  if (!S) { try { S = J7.salle = new Salle(R, D); } catch (e) { return null; } }
  S.R = R;
  S.w = 0; S.attacher(z);
  S.cacherJoueurs(['t7', 'g7']);
  const tireur = S.joueur('t7', 'medoc'), gb = S.joueur('g7', 'gb-adv'), but = J7.el.querySelector('.j7-but');
  // cadrage : on voit le but en grand, avec de la place autour pour viser à côté ; le tireur, de dos, sous le but
  S.cadrage = () => {
    const cam = S.cam, v = new THREE.Vector3();
    const essai = fov => { cam.fov = fov; cam.updateProjectionMatrix(); S.regarder(-.5, 3.3, 11.8, 0, .9, 0); return v.set(1.5, 1, 0).project(cam).x; };
    let a = 8, b = 90; for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (essai(m) > .7) a = m; else b = m; }
    essai((a + b) / 2);
    // vu depuis le tireur, la gauche de l'écran est du côté des x négatifs
    const g0 = S.ecran(-1.5, 2, 0), g1 = S.ecran(1.5, 0, 0);
    Object.assign(but.style, {left: g0.x + 'px', top: g0.y + 'px', width: (g1.x - g0.x) + 'px', height: (g1.y - g0.y) + 'px'});
  };
  // téléphones lents (retour de Guilhem, 24 nov. 2026 : « injouable quand le téléphone lag ») : pendant la visée, la scène n'est
  // redessinée que 4 fois par seconde (rien n'y bouge) : le viseur et la jauge, qui ne sont pas en 3D, restent fluides
  S.w = 0; S.taille();
  const J7C = 'jet_7m_droite', r7 = R.rep[J7C], ARME = r7.lacher * .8;
  let etat = null, enMain = true, fige = false, rendu = 0;
  const placer = () => {
    etat = null; enMain = true;
    // le jet de 7 m du pack, tenu bras armé (un peu avant le lâcher du clip) pendant la visée ; le gardien dans son attente
    tireur.sansGestes(); tireur.aller('ballon', 0); tireur.mettre(0, 0, 7.47, Math.PI); tireur.ancre = true;
    gb.sansGestes(); gb.aller('gardien', 0); gb.ancre = true; gb.mettre(0, 0, .5, 0);
    S.buts.forEach(b => b.repos()); S.ballon.visible = true;
  };
  placer(); S.prechauffer();
  const boucle = () => {
    if (!J7.el) return;
    const now = performance.now();
    if (fige && !etat && now - rendu < 250) { J7.raf3 = requestAnimationFrame(boucle); return; }
    const dt = S.pas(); rendu = now;
    if (etat) etat(now); else tireur.geste(J7C, ARME);
    S.maj(dt, v3(0, 0, 4));
    if (enMain) S.ballon.position.copy(tireur.main());
    J7.raf3 = requestAnimationFrame(boucle);
  };
  J7.raf3 = requestAnimationFrame(boucle);
  return {
    nouveau: placer,
    armer() { tireur.geste(J7C, ARME); },
    figer(v) { fige = !!v; },
    // r : réponse de tirer_7m (x, y sur le but, 0-1 de gauche à droite et de haut en bas ; gardien {x, y}) ; duree du vol en ms
    tirer(r, duree) {
      fige = false;
      return new Promise(fin => {
        const t0 = performance.now(), arret = r.resultat === 'arret';
        const ix = r.resultat === 'poteau' ? (r.x < .05 ? 0 : r.x > .95 ? 1 : r.x) : r.x, iy = r.resultat === 'poteau' && r.y < .05 ? 0 : r.y;
        const cible = v3(-1.5 + 3 * ix, 2 * (1 - iy), arret ? .7 : 0);
        // le gardien pare vers ce qu'il a deviné (vers le ballon s'il l'arrête) ; il nous fait face : sa droite est à gauche de l'écran
        const g = arret ? {x: Math.abs(r.x - .5) < .2 ? .5 : r.x, y: r.y} : r.gardien || {x: .5, y: .5};
        const P = parade(gb, g.x < .5, g.x === .5, 2 * (1 - g.y)), dx = (-1.5 + 3 * g.x) * .42, saut = 2 * (1 - g.y) > 1.2 ? .14 : 0;
        let dep = null, rebond = null, tR = 0, fini = false;
        etat = now => {
          const t = now - t0;
          tireur.geste(J7C, rythme('jet', ['debut', 'lacher', 'fin'], t, [0, ARME], [110, r7.lacher], [560, 1]));   // le lâcher du clip à 110 ms : le ballon part
          const v = doux(cl((t - 150) / Math.max(180, duree * .7)));
          if (t > 150) jouerParade(gb, P, t - 150, Math.max(180, duree * .7));
          gb.mettre(lerp(0, dx, v), saut * Math.sin(Math.PI * cl((t - 150) / 420)), .5);
          if (t < 110) return;
          if (!dep) { dep = tireur.main(); enMain = false; }
          if (!rebond) {
            const u = cl((t - 110) / duree), p = v3(lerp(dep.x, cible.x, u), lerp(dep.y, cible.y, u) + Math.sin(Math.PI * u) * .12, lerp(dep.z, cible.z, u));
            if (arret) p.lerp(gb.mainProche(p), doux(cl((u - .7) / .3)));   // dans les mains du gardien
            S.enVol = 'jet'; S.ballon.position.copy(p);
            if (u >= 1) {
              tR = now; const a = p.clone();
              if (r.resultat === 'but') { S.buts[0].entrer(a, cible.clone().sub(dep).multiplyScalar(1000 / duree)); rebond = {a, b: a, d: 750, filet: true}; }   // le filet du COSEC prend le ballon
              else if (arret) rebond = {a, b: v3(a.x * 2.4 + (Math.random() - .5), .1, 5), d: 620, h: 1.1};
              else if (r.resultat === 'poteau') rebond = iy === 0 ? {a, b: v3(a.x * 1.2, 3.4, -2.5), d: 520} : {a, b: v3(a.x * 2.2, .1, 4.5), d: 560, h: .6};
              else rebond = {a, b: v3(a.x * 1.4 + (a.x - dep.x) * .3, a.y + (a.y - dep.y) * .4, -4.5), d: 420};   // à côté : il file
            }
          } else {
            const u = cl((now - tR) / rebond.d), {a, b} = rebond;
            const p = v3(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + (rebond.h || 0) * Math.sin(Math.PI * u), lerp(a.z, b.z, u));
            S.ballon.position.copy(rebond.filet ? S.buts[0].balle : p);
            if (!fini && now - tR > rebond.d + 250) { fini = true; fin(); }
          }
        };
      });
    },
  };
}

// ── personnages pilotés par un moteur (duel.js, match7.js) : la boucle de fond et les gestes du pack d'après leur état ──
// boucle de fond d'un joueur de champ : p = son état dans le moteur ({vx, vz, air}). Le porteur dribble (au trot ou en sprint) ou
// tient le ballon ; un défenseur prend sa position de défense, se déplace en pas chassés quand il glisse de côté, recule en course arrière
function fondChamp(o, p, {porteur = false, dribble = false, defend = false} = {}) {
  const v = Math.hypot(p.vx, p.vz);
  let nom;
  if (p.air) nom = porteur ? 'ballon' : 'repos';
  else if (v < .5) nom = porteur ? 'ballon' : defend ? 'defense' : 'repos';
  else if (porteur) nom = dribble ? (v > 3.4 ? 'dribbleVite' : 'dribble') : v > 3.4 ? 'course' : 'trot';
  else {   // vitesse dans le repère du joueur (X = sa gauche, Z = devant lui)
    const c = o.g.rotation.y, av = p.vx * Math.sin(c) + p.vz * Math.cos(c), co = p.vx * Math.cos(c) - p.vz * Math.sin(c);
    if (defend && Math.abs(co) > Math.abs(av) * 1.2 && v < 4.5) nom = co > 0 ? 'defenseG' : 'defenseD';
    else if (av < -.5 * v && v < 4.5) nom = 'arriere';
    else nom = v > 3.4 ? 'course' : 'trot';
  }
  o.aller(nom, .2);
}
// boucle de fond d'un gardien : son attente, ou ses pas de côté sur sa ligne (d'après son déplacement mesuré)
function fondGardien(o, porteur) {
  const c = o.g.rotation.y, co = o.vit.x * Math.cos(c) - o.vit.z * Math.sin(c);
  o.aller(porteur ? 'ballon' : Math.abs(co) > .6 ? (co > 0 ? 'gardienG' : 'gardienD') : 'gardien', .2);
}
const TS9 = 'tir_suspension_9m_droite';
// combos : le clip de chaque geste du moteur (match7.js, événement « geste:<nom>:<joueur> ») ; de = le repère du clip où le geste commence
// à l'écran ('lacher' : le ballon est déjà parti quand le moteur annonce une passe) ; T = sa durée à l'écran (secondes) ;
// cote : le clip a une version par côté (cote du geste : 1 = « _droite », −1 = « _gauche »)
const GESTES = {
  debordement: {clip: 'debordement_cote_bras', cote: true, T: .75}, 'demi-tour-contact': {clip: 'debordement_demi_tour_contact', cote: true, T: 1.1},
  'defenseur-demi-tour': {clip: 'defenseur_demi_tour_contact_droite', T: 1.1}, 'contre-pied': {clip: 'pris_a_contre_pied_droite', T: 1.1},
  'feinte-tir': {clip: 'feinte_tir_droite', T: .8}, 'feinte-passe': {clip: 'feinte_passe_droite', T: .7},
  'tir-appui': {clip: 'tir_appui_droite', lacherA: .25, T: .8}, 'tir-hanche': {clip: 'tir_hanche_droite', lacherA: .22, T: .8},
  'passe-dos': {clip: 'passe_dos_droite', de: 'lacher', T: .45}, 'passe-pivot': {clip: 'passe_rebond_pivot_droite', de: 'lacher', T: .45},
  croise: {clip: 'croise_remise_droite', T: .7}, 'croise-reception': {clip: 'croise_reception_droite', T: .9}, 'passe-longue': {clip: 'passe_longue_droite', de: 'lacher', T: .45},
  'kung-fu-passe': {clip: 'passe_en_suspension_droite', de: 'lacher', T: .5}, 'reprise-volee': {clip: 'reprise_de_volee_en_suspension_droite', de: 'contact', T: .25, fin: 'lacher'},
  'interception-essai': {clip: 'interception_droite', T: .7}, stopper: {clip: 'contact_neutralisation', T: .8}, 'vol-ballon-essai': {clip: 'vol_ballon_bas_droite', T: .9}, 'pieger-essai': {clip: 'vol_ballon_bas_droite', T: .8},
};
// le tir d'un combo : son clip de suspension (du lâcher à la réception, comme gesteTir)
const TIRS = {roucoulette: 'roucoulette_suspension_droite', lob: 'lob_suspension_droite', desaxe: 'tir_desaxe_suspension_droite', chabala: 'chabala_suspension_droite', plongeant: 'tir_en_plongeant_droite'};
// joue le geste de combo en cours d'un personnage : gs = {nom, t0, cote}, t = l'heure du moteur
function gesteCombo(o, gs, t) {
  const G = GESTES[gs.nom]; if (!G) return false;
  const clip = G.cote ? G.clip + (gs.cote < 0 ? '_gauche' : '_droite') : G.clip, rp = o.R.rep[clip], dt = t - gs.t0;
  if (!rp || dt > G.T) return false;
  const u0 = G.de ? rp[G.de] ?? 0 : 0, u1 = G.fin ? rp[G.fin] ?? 1 : 1;
  o.geste(clip, G.lacherA ? suivre(dt, [0, 0], [G.lacherA, rp.lacher ?? .5], [G.T, 1]) : suivre(dt, [0, u0], [G.T, u1]), .08);
  return true;
}
// le tir en suspension du porteur, d'après le moteur : la flexion pendant qu'il charge son saut (ch de 0 à 1), puis de l'appel
// au bras armé pendant la montée ; il s'y tient jusqu'au tir
function gesteSaut(o, p) {
  const rs = o.R.rep[TS9];
  if (p.air) o.geste(TS9, suivre(p.tAir, [0, rs.appel], [Math.max(.1, p.tApex) * .9, rs.lacher - .06]));
  else if (p.btn) o.geste(TS9, rs.appel * cl(p.ch || 0));
}
// après le tir (t secondes depuis qu'il est parti) : du lâcher du clip à la réception
const gesteTir = (o, t, type) => { const clip = o.R.rep[TIRS[type]] ? TIRS[type] : TS9, rs = o.R.rep[clip]; o.geste(clip, rythme('suspension', ['lacher', 'reception', 'fin'], t, [0, rs.lacher], [.35, rs.reception ?? .8], [.9, 1])); };
// le contre du pack : flexion quand il s'y prépare, puis appel, bras au plus haut au sommet du saut, réception
function gesteContre(o, p, pret, unBras) {
  const clip = unBras && o.R.rep.contre_un_bras_droite ? 'contre_un_bras_droite' : 'contre', rc = o.R.rep[clip];
  if (p.air) o.geste(clip, suivre(p.tAir || 0, [0, rc.appel], [Math.max(.1, p.tApex || .3), rc.contact], [2 * Math.max(.1, p.tApex || .3), rc.reception]));
  else if (p.btn || pret) o.geste(clip, rc.appel * (p.btn ? cl(p.ch || 0) : .7));
}
// la parade d'un gardien qui plonge (p = {t0, t1, x, x0, y} du moteur, t = l'heure du moteur) : le contact du clip tombe à t1
const gesteParade = (o, P, p, t) => o.geste(P.nom, rythme('parade', ['debut', 'contact', 'retour', 'fin'], t, [p.t0, 0], [Math.max(p.t0 + .08, p.t1), P.contact], [p.t1 + .45, P.contact + .04], [p.t1 + 1, 1]), .06);

// ── 5. Le duel 1 contre 1 (demande de Maël, 30 nov. 2026) : un vrai petit match attaque / défense, chacun son tour.
// Les règles et la physique sont dans duel.js (Duel) : ici, on lit le joystick et le bouton, on fait avancer la manche
// et on la montre. Caméra derrière l'attaquant, toujours tournée vers le but (z = 0) : le joystick vers le haut = vers
// le but, pour l'attaquant comme pour le défenseur. En l'air, le joystick vise (le viseur sur le but) et le bouton tire ;
// l'anneau du viseur se resserre jusqu'au sommet du saut (doré = tir parfait). cfg = {moi, gb, adv, advGb : {nom, s}, manches}.
export async function duel(sc, cfg) {
  const {MJ, miniAide, fermerMini, vibrer, son} = A, D = Duel;   // Duel : duel.js, chargé par index.html
  const z = sc.querySelector('.t3'), S = await salle(z, cfg.genre); if (!S) return;
  const el = MJ.el, q = s => z.querySelector(s), score = el.querySelector('.j7-score'), box = el.querySelector('.j7-resultat'), bas = el.querySelector('.j7-bas');
  const joyEl = q('.du-joy'), bout = q('.du-btn'), vis = q('.du-vis'), temps = q('.du-temps i'), accro = q('.du-accro i');
  S.cam.fov = 62; S.cam.updateProjectionMatrix();
  // ── commandes : joystick (pouce gauche, n'importe où hors du bouton), bouton (pouce droit), clavier sur PC ──
  const C = {mx: 0, mz: 0, btn: false}, joy = {id: null, x0: 0, y0: 0}, touches = new Set(), RJ = 54;
  const local = e => { const b = z.getBoundingClientRect(); return {x: e.clientX - b.left, y: e.clientY - b.top}; };
  z.addEventListener('pointerdown', e => {
    if (e.target.closest('.du-btn')) { C.btn = true; bout.classList.add('on'); try { bout.setPointerCapture(e.pointerId); } catch (er) {} return; }
    if (joy.id !== null) return;
    const p = local(e); joy.id = e.pointerId; joy.x0 = p.x; joy.y0 = p.y; try { z.setPointerCapture(e.pointerId); } catch (er) {}
    joyEl.style.transform = `translate(${p.x}px, ${p.y}px)`; joyEl.classList.add('on'); joyEl.firstElementChild.style.transform = '';
  });
  z.addEventListener('pointermove', e => {
    if (e.pointerId !== joy.id) return;
    const p = local(e); let dx = (p.x - joy.x0) / RJ, dy = (p.y - joy.y0) / RJ; const n = Math.hypot(dx, dy); if (n > 1) { dx /= n; dy /= n; }
    C.mx = dx; C.mz = dy; joyEl.firstElementChild.style.transform = `translate(${dx * RJ}px, ${dy * RJ}px)`;
  });
  const lache = e => {
    if (e.target.closest?.('.du-btn') || bout.hasPointerCapture?.(e.pointerId)) { C.btn = false; bout.classList.remove('on'); }
    if (e.pointerId === joy.id) { joy.id = null; C.mx = C.mz = 0; joyEl.classList.remove('on'); }
  };
  z.addEventListener('pointerup', lache); z.addEventListener('pointercancel', lache);
  const clavier = e => {
    if (MJ.el !== el) { removeEventListener('keydown', clavier); removeEventListener('keyup', clavier); return; }
    const k = e.key.toLowerCase(), bas = e.type === 'keydown';
    if (k === ' ') { C.btn = bas; bout.classList.toggle('on', bas); e.preventDefault(); return; }
    if (!['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'z', 'q', 's', 'd', 'w', 'a'].includes(k)) return;
    bas ? touches.add(k) : touches.delete(k); e.preventDefault();
    const t = (...l) => l.some(x => touches.has(x)) ? 1 : 0;
    C.mx = t('arrowright', 'd') - t('arrowleft', 'q', 'a'); C.mz = t('arrowdown', 's') - t('arrowup', 'z', 'w');
  };
  addEventListener('keydown', clavier); addEventListener('keyup', clavier);

  const M = {moi: 0, adv: 0, n: 0, hist: []};   // n = numéro de la manche ; paire : j'attaque
  const N = cfg.manches || 5;
  let e = null, att = true, jA, jD, jK, attente = 0, conclu = false, par = null, tConclu = 0, fini = false;
  const cam = {x: 0, y: 4.6, z: 21, cx: 0, cz: 8}, aim = {x: 0, y: 0};
  const TXT = {
    moi: {but: 'BUT !', arret: 'Arrêté !', contre: 'Contré !', dehors: 'À côté !', poteau: 'Poteau !', neutralise: 'Neutralisé !', zone: 'Zone !', marcher: 'Marcher !', temps: 'Trop long !'},
    adv: {but: 'But encaissé', arret: 'Arrêt de ton gardien !', contre: 'Quel contre !', dehors: 'À côté !', poteau: 'Poteau !', neutralise: 'Neutralisé !', zone: 'Zone : ballon rendu', marcher: 'Marcher : ballon rendu', temps: 'Jeu passif : bien défendu'},
  };
  const majScore = () => {
    const tour = Math.floor(M.n / 2) + 1;
    score.innerHTML = `<span class="du-sc"><i>${cfg.moi.nom}</i><b>${M.moi} – ${M.adv}</b><i>${cfg.adv.nom}</i></span><small>${tour > N ? 'Mort subite' : `Manche ${tour}/${N}`} · ${att ? 'tu attaques' : 'tu défends'}</small>`;
  };
  const annonce = (titre, sous, cls) => { box.hidden = true; void box.offsetWidth; box.innerHTML = `<b>${titre}</b>${sous ? `<small>${sous}</small>` : ''}`; el.classList.remove('r-but', 'r-rate'); if (cls) el.classList.add(cls); box.hidden = false; };
  function manche() {
    att = M.n % 2 === 0; conclu = false; par = null; aim.x = aim.y = 0;
    e = D.creer({att: att ? cfg.moi.s : cfg.adv.s, def: att ? cfg.adv.s : cfg.moi.s, gb: att ? cfg.advGb.s : cfg.gb.s, graine: Math.floor(Math.random() * 2147483647) + 1});
    const r = att ? ['a-medoc', 'd-adv', 'k-adv'] : ['a-adv', 'd-medoc', 'k-medoc'];
    S.cacherJoueurs(r);
    jA = S.joueur(r[0], att ? 'medoc' : 'adv'); jD = S.joueur(r[1], att ? 'adv' : 'medoc'); jK = S.joueur(r[2], att ? 'gb-adv' : 'gb-medoc');
    jA.mettre(e.A.x, 0, e.A.z, Math.PI); jA.aller('ballon', 0); jD.mettre(e.D.x, 0, e.D.z, 0); jD.aller('defense', 0); jK.mettre(0, 0, .6, 0); jK.ancre = true; jK.aller('gardien', 0);
    S.ballon.visible = true; z.classList.toggle('du-att', att); z.classList.remove('du-air');
    bout.querySelector('span').textContent = 'A';
    majScore(); bas.innerHTML = '';
    annonce(att ? 'Attaque' : 'Défense', att ? `${cfg.moi.nom} contre ${cfg.adv.nom}` : `${cfg.adv.nom} attaque`);
    miniAide(att ? 'Déborde-le · maintiens A, relâche pour sauter' : 'Reste entre lui et le but · A pour contrer');
    attente = 1.25; if (M.n) son('sifflet');
  }
  function evenements() {
    for (const ev of e.ev.splice(0)) {
      if (ev === 'saut') { vibrer(12); if (att) miniAide('Vise au stick · A au sommet pour tirer !'); }
      else if (ev === 'tir') { son('tap'); miniAide(''); }
      else if (ev === 'parfait' && att) { vibrer([15, 20, 30]); z.classList.add('du-parfait'); MJ.timers.push(setTimeout(() => z.classList.remove('du-parfait'), 700)); }
      else if (ev === 'but') S.buts[0].bosse(e.b.x, Math.min(1.9, e.b.y));
    }
  }
  function conclure() {
    conclu = true; tConclu = performance.now(); const res = e.res, but = res === 'but', bon = att ? but : !but;
    if (but) att ? M.moi++ : M.adv++;
    M.hist.push({att, res}); M.n++;
    annonce((att ? TXT.moi : TXT.adv)[res] || res, e.tir?.parfait && att ? 'Tir parfait' : e.tir?.rebond && but ? 'Tir à rebond' : '', bon ? 'r-but' : 'r-rate');
    vibrer(bon ? [30, 40, 60] : 40);
    son(att ? (but ? 'but' : {arret: 'arret', contre: 'arret', poteau: 'poteau'}[res] || 'rate') : (but ? 'encaisse' : 'parade'));
    miniAide(''); majScore();
    const egalite = M.n % 2 === 0, finie = egalite && M.n >= 2 * N && M.moi !== M.adv;
    MJ.timers.push(setTimeout(() => { if (MJ.el !== el) return; finie ? bilan() : manche(); }, 1500));
  }
  function bilan() {
    fini = true; const g = M.moi > M.adv;
    annonce(g ? 'Victoire !' : 'Défaite', `${M.moi} – ${M.adv} contre ${cfg.adv.nom}`, g ? 'r-but' : 'r-rate'); son(g ? 'but' : 'encaisse');
    bas.innerHTML = `<p class="j7-bilan">Duel d’essai : ni pièces ni XP pour l’instant</p><button class="btn gold large du-rejouer">Rejouer</button><button class="btn ghost large du-fin">Fermer</button>`;
    bas.querySelector('.du-rejouer').addEventListener('click', ev => { ev.stopPropagation(); Object.assign(M, {moi: 0, adv: 0, n: 0, hist: []}); fini = false; z.classList.remove('du-fini'); manche(); });
    bas.querySelector('.du-fin').addEventListener('click', ev => { ev.stopPropagation(); fermerMini(); });
    z.classList.add('du-fini');
    score.querySelector('small').textContent = 'Duel terminé';
  }
  function montrer(dt) {
    const {A: a, D: d, K: k, b} = e, jeu = e.phase === 'jeu', fete = conclu ? cl((performance.now() - tConclu) / 1500) : 0;
    // attaquant : il dribble en courant (le dribble du pack), tient le ballon à l'arrêt, charge son saut, arme en l'air, tire
    jA.mettre(a.x, a.y, a.z); jA.ancre = false;
    if (a.air || e.phase !== 'jeu') jA.regarder(0, 0); else if (Math.hypot(a.vx, a.vz) > .6) jA.regarder(a.x + a.vx, a.z + a.vz); else jA.regarder(0, 0);
    fondChamp(jA, a, {porteur: b.tenu, dribble: jeu && !a.btn});
    if (b.tenu) gesteSaut(jA, a);
    else if (e.tir && e.t - e.tir.t0 < .9) gesteTir(jA, e.t - e.tir.t0);
    if (conclu && e.res === 'but') jA.geste('joie_but_deux_bras', fete, .15);   // but : la joie du pack
    // défenseur : face à l'attaquant, en position de défense ; il fléchit dès qu'il le voit sauter, puis le contre du pack
    jD.mettre(d.x, d.y, d.z); jD.ancre = false; jD.regarder(a.x, a.z);
    fondChamp(jD, d, {defend: true});
    gesteContre(jD, d, a.air && jeu);
    // gardien : il se décale sur sa ligne, puis sa parade (son côté droit est vers les x négatifs)
    let ky = 0;
    fondGardien(jK);
    if (k.plonge) {
      const p = k.plonge, w = doux(cl((e.t - p.t0) / Math.max(.08, p.t1 - p.t0)));
      par ||= parade(jK, p.x < p.x0, Math.abs(p.x - p.x0) < .35, p.y);
      gesteParade(jK, par, p, e.t); ky = p.y > 1.5 ? .16 * Math.sin(Math.PI * w) : 0;
    }
    if (conclu && e.res === 'arret') jK.geste('parade_joie', fete, .15);
    jK.mettre(k.x, ky, .6, 0);
    // ballon : au dribble ou dans la main du porteur (ballon()), ou en vol
    if (b.tenu) S.ballon.position.copy(jA.ballon());
    else { if (e.phase === 'tir') S.enVol = 'suspension'; S.ballon.position.set(b.x, b.y, b.z); }
    // caméra : derrière l'attaquant (un peu plus haut et plus loin quand je défends, pour voir les deux)
    const f = att ? a : {x: (a.x + d.x) / 2, z: Math.max(a.z, d.z)}, c = 1 - Math.exp(-dt / .16), large = S.w > S.h;
    cam.x += (f.x * .8 - cam.x) * c; cam.z += (f.z + (large ? 5.5 : att ? 7 : 8) - cam.z) * c; cam.cx += (f.x * .45 - cam.cx) * c; cam.cz += (f.z - 7 - cam.cz) * c;
    S.regarder(cam.x, large ? 3.6 : att ? 4.6 : 5.4, cam.z, cam.cx, 1.1, cam.cz);
    // viseur, bouton, chrono, accroche
    const moi = att ? a : d, vise = att && jeu && (a.air || a.btn);
    aim.x += (C.mx - aim.x) * (1 - Math.exp(-dt / .05)); aim.y += (-C.mz - aim.y) * (1 - Math.exp(-dt / .05));
    z.classList.toggle('du-vise', vise); z.classList.toggle('du-air', att && a.air && jeu);
    if (vise) {
      const c2 = D.viser(aim.x, aim.y), p = S.ecran(c2.x, Math.max(.06, c2.y), 0), ecart = a.air ? Math.min(1.6, Math.abs(a.tAir - a.tApex) / Math.max(.1, a.tApex) * 1.6) : 1.6;
      vis.style.transform = `translate(${p.x}px, ${p.y}px)`; vis.firstElementChild.style.transform = `scale(${1 + ecart})`;
      vis.classList.toggle('or', a.air && D.qualite(e) >= 1); vis.classList.toggle('rebond', c2.y < .12);
    }
    bout.firstElementChild.style.transform = `scaleY(${moi.air ? 0 : moi.ch})`;

    temps.style.transform = `scaleX(${cl(1 - e.t / D.DUREE)})`;
    accro.style.transform = `scaleX(${cl(e.accro / e.seuil)})`; z.classList.toggle('du-contact', e.accro > .05 && jeu);
    S.maj(dt, v3(a.x, 0, Math.max(3, a.z - 2)));
  }
  manche(); montrer(0); S.prechauffer();
  const boucle = () => {
    if (MJ.el !== el) return;
    const dt = S.pas();
    if (attente > 0) { attente -= dt; if (attente <= 0) { box.hidden = true; son('sifflet'); } }
    else if (!fini) {
      // un peu de ralenti pendant ma suspension : le temps de viser, comme le « temps suspendu » d'un tir
      let reste = dt * (att && e.A.air && e.phase === 'jeu' ? .5 : 1);
      while (reste > 1e-5) {
        const h = Math.min(1 / 120, reste), moi = {mx: C.mx, mz: C.mz, btn: C.btn, ax: aim.x, ay: aim.y};
        D.pas(e, h, att ? moi : D.iaAttaquant(e), att ? D.iaDefenseur(e) : moi); reste -= h;
      }
      evenements();
      if (e.phase === 'fin' && !conclu) conclure();
    }
    montrer(dt);
    MJ.raf = requestAnimationFrame(boucle);
  };
  MJ.raf = requestAnimationFrame(boucle);
}

// le nom de chaque geste de combo, annoncé à l'écran quand mon joueur le fait
const NOMS_GESTES = {debordement: 'Débordement !', 'demi-tour-contact': 'Demi-tour contact !', 'feinte-tir': 'Feinte de tir', 'feinte-passe': 'Feinte de passe', 'tir-appui': 'Tir en appui', 'tir-hanche': 'Tir à la hanche',
  'passe-dos': 'Passe dans le dos', 'passe-pivot': 'Passe au pivot', croise: 'Croisé', 'passe-longue': 'Passe longue', roucoulette: 'Roucoulette !', lob: 'Lob !', 'tir-desaxe': 'Tir désaxé', chabala: 'Chabala !', 'kung-fu': 'Kung-fu !',
  'tir-plongeant': 'Tir en plongeant', stopper: 'Stoppé ! 3 secondes', 'interception-essai': 'Interception…', 'vol-ballon-essai': 'Main sur le ballon', 'vol-ballon': 'Ballon volé !', 'contre-un-bras': 'Contre à un bras', gener: 'Gêné !', 'pieger-essai': 'À deux sur lui !', pieger: 'Piégé !'};
// ── 6. Le match 7 contre 7 (demande de Maël, 30 nov. 2026 : « un vrai match, comme un FIFA du handball »). Règles et physique :
// match7.js (Match7) ; ici, les commandes et l'affichage. Mon équipe (0, en blanc) attaque vers le haut de l'écran (but z = 0),
// caméra haute derrière le ballon. Joystick : le joueur que je dirige (anneau doré : le porteur en attaque, le défenseur le plus
// proche en défense). Bouton vert : saut (attaque), contre (défense). Bouton rouge : passe vers le coéquipier dans la direction du
// joystick (anneau blanc), ou changer de défenseur. cfg = {equipes: [moi, adversaire], noms: [..], duree}.
// Tirs (demande de Maël, 1er déc. 2026) : dès que mon porteur saute, vue du tireur et ralenti ; le tir se dessine au doigt, du joueur
// vers le but (lireTir : le ballon va où finit le trait ; une courbe par-dessus la barre = lob, un angle au sol dans la zone = roucoulette,
// un départ de côté = tir désaxé…) ; le duel tireur / gardien se joue au ralenti. Quand l'adversaire tire, je passe en mode gardien
// (vue de derrière mon but, ralenti) : je dessine la parade, les mains de mon gardien suivent mon doigt à la vitesse de ses stats.
export async function match7(sc, cfg) {
  const {MJ, miniAide, fermerMini, vibrer, son} = A, M = Match7, D = Duel;   // match7.js et duel.js, chargés par la page
  const z = sc.querySelector('.t3'), S = await salle(z, cfg.genres?.[0]); if (!S) return;
  let RG; try { RG = await Promise.all([0, 1].map(i => cfg.genres?.[i] ? charger(nomGenre(cfg.genres[i])) : S.R)); await Promise.all(RG.map(chargerCombos)); }   // et les gestes des combos
  catch (er) { A.toast('Impossible de charger le terrain 3D : vérifie ta connexion'); return A.fermerMini(); }
  if (!A.MJ.el) return;
  // tuto (cfg.tuto = {geste, cote, role, nom, sequence (HTML des touches), pieces, fait, reussi(), suivant()}) : la situation recommence
  // tant que le geste n'est pas fait ; les touches à faire restent affichées en haut
  const TU = cfg.tuto || null;
  let conseil = z.querySelector('.tu-conseil'); if (TU && !conseil) { conseil = document.createElement('div'); conseil.className = 'tu-conseil'; z.appendChild(conseil); }
  // un tuto commence par sa démo (l'ordinateur fait le geste à ma place, à la vitesse d'un joueur : joystick et boutons se voient bouger),
  // puis c'est à moi ; après le geste, le jeu continue un instant pour montrer son résultat avant « Réussi ! »
  // un tuto ne montre pas ce qu'on apprend dans un tuto suivant (demande de Maël, 1er déc. 2026 : « ne mets pas le tir dans le tuto de saut ») :
  // avant le tuto « tirer », un saut reste un saut (ni vue du tireur, ni ralenti, ni tir) ; le mode gardien n'existe que dans son tuto « arrêter »
  const rangT = id => typeof Touches !== 'undefined' ? Touches.TOUS.findIndex(m => m.id === id) : -1;
  const sansTir = !!TU && rangT(TU.geste) >= 0 && rangT(TU.geste) < rangT('tirer'), sansGb = !!TU && TU.geste !== 'arreter';
  let mode = TU && M.DEMOS[TU.geste] ? 'demo' : 'jeu', demo = null, okT = 0, pauseT = 0;
  const majConseil = () => { if (!conseil) return; conseil.hidden = !TU; if (TU) conseil.innerHTML = `<b>${TU.nom}</b><span class="tc-s">${TU.sequence}</span>` +
    (mode === 'demo' ? '<em class="tu-demo">Démo : regarde · touche l’écran pour essayer</em>' : M.DEMOS[TU.geste] ? '<button type="button" class="tu-revoir">▶ Revoir la démo</button>' : ''); };
  majConseil();
  const el = MJ.el, q = s => z.querySelector(s), score = el.querySelector('.j7-score'), box = el.querySelector('.j7-resultat'), bas = el.querySelector('.j7-bas');
  const joyEl = q('.du-joy'), bA = q('.du-btn'), bB = q('.du-btn2'), vis = q('.du-vis'), temps = q('.du-temps i'), accro = q('.du-accro i');
  S.cam.fov = 58; S.cam.updateProjectionMatrix();
  // commandes : joystick (hors des boutons), boutons A et B, clavier (flèches ou ZQSD, espace = A, Maj ou E = B)
  const C = {mx: 0, mz: 0, a: false, b: false, tir: null, main: null}, joy = {id: null, x0: 0, y0: 0}, touches = new Set(), RJ = 54;
  const trait = {id: null, pts: [], mode: ''}, poly = q('.t3-trace polyline');   // le tir, ou la parade, dessinés au doigt
  const ZGB = 39.45;   // le plan de mon gardien (mon but est en z = 40)
  let accPas = 0;   // temps réel pas encore joué (pas fixes de M.TICK)
  // Match à deux en direct (cfg.net, voir netjeu.js) : la scène est chargée, on attend l'adversaire ; ensuite c'est la partie en ligne qui
  // fait avancer le match (NET.image) et qui donne l'état à montrer, déjà retourné pour le joueur de la place 1.
  let NET = null, netDit = '';
  if (cfg.net) { miniAide('Terrain prêt : en attente de l’adversaire…'); NET = await cfg.net.pret(); if (!A.MJ.el) return; if (!NET) { A.toast('L’adversaire n’est pas venu'); return A.fermerMini(); } }
  let vue = '', vueFin = 0, tReel = 0, tireur = -1, povCam = null;   // vue : '' (normale), 'tir' (vue du tireur), 'gb' (mode gardien)
  const peutTirer = () => e && e.phase === 'jeu' && e.b.porteur === e.ctl[0] && e.J[e.ctl[0]].air && !e.tir;
  const effacerTrait = () => { trait.id = null; trait.pts = []; z.classList.remove('du-trait'); MJ.timers.push(setTimeout(() => { if (trait.id === null) poly.setAttribute('points', ''); }, 350)); };
  // ce que dit le trait d'un tir : le point visé (là où il finit, sur le plan du but) et la variante
  function lireTir(P, role) {
    const Q = [P[0]]; for (const pt of P) { const d = Q[Q.length - 1]; if (Math.hypot(pt.x - d.x, pt.y - d.y) >= 10) Q.push(pt); }
    const n = Q.length - 1, fin = P[P.length - 1], G = Q.map(pt => S.surZ(pt.x, pt.y, 0) || {x: 0, y: 1}), gf = S.surZ(fin.x, fin.y, 0) || {x: 0, y: 1};
    const res = {ax: gf.x / 1.62, ay: gf.y > 1 ? (gf.y - 1) / .82 : (gf.y - 1) / 1.15, type: '', cote: 0};
    let long = 0; const cum = [0]; for (let i = 1; i <= n; i++) { long += Math.hypot(Q[i].x - Q[i - 1].x, Q[i].y - Q[i - 1].y); cum.push(long); }
    if (n >= 3 && long > 60) {
      let iH = 0; G.forEach((g, i) => { if (g.y > G[iH].y) iH = i; });
      if (G[iH].y > 2.35 && gf.y < 2.15 && iH > 0 && iH < n && G[iH].y - G[0].y > .5) {   // une courbe par-dessus la barre qui retombe dans le but : lob
        res.type = 'lob';
      } else {   // le plus grand changement de direction du trait
        const k = Math.min(3, Math.floor(n / 2)); let iC = -1, aC = 0;
        for (let i = k; i <= n - k; i++) { const ux = Q[i].x - Q[i - k].x, uy = Q[i].y - Q[i - k].y, vx = Q[i + k].x - Q[i].x, vy = Q[i + k].y - Q[i].y;
          const a = Math.acos(cl((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1), -1, 1)); if (a > aC) { aC = a; iC = i; } }
        if (iC >= 0 && aC > .95) {   // ~55° et plus
          const sol = S.sol(Q[iC].x, Q[iC].y), ux = Q[iC].x - Q[0].x, uy = Q[iC].y - Q[0].y;
          if (G[iC].y < .25 && sol && sol.z > .2 && D.dZone(sol.x, sol.z) < 7) res.type = 'roucoulette';   // l'angle est au sol, dans la zone : le ballon y rebondit en vrille
        }
      }
    }
    // tir désaxé (Maël, 1er déc. 2026) : c'est le point de départ du trait qui le décide : commencé à côté du tireur (40 cm ou plus), le ballon
    // part de là, à côté du contre
    // chabala (Maël, 1er déc. 2026 : « trop compliquée à faire ») : le trait finit juste au-dessus de la tête du gardien (à 50 cm près, de 1,7 à 2,6 m
    // de haut, là où il se tient) : tir doux qui flotte au-dessus de lui
    if (!res.type) { const Kg = e.J[13], kp = S.surZ(fin.x, fin.y, Kg.z); if (kp && Math.abs(kp.x - Kg.x) < .5 && kp.y > 1.7 && kp.y < 2.6) res.type = 'chabala'; }
    // tir à la hanche (« pareil pour le costal ») : le trait commence bas, à hauteur de hanche (moins de 1,25 m au-dessus de ses pieds) : le ballon part de là, sous les bras du contre
    if (!res.type && povCam) { const dep = S.surZ(P[0].x, P[0].y, povCam.tz), off = dep ? dep.x - povCam.tx : 0, haut = dep ? dep.y - e.J[e.ctl[0]].y : 9;
      if (haut < 1.25) res.type = 'hanche'; else if (Math.abs(off) >= .4) { res.type = 'desaxe'; res.cote = Math.sign(off); res.dx = Math.min(.85, Math.abs(off)); } }
    if (!res.type && ['AG', 'AD', 'PIV'].includes(role)) res.type = 'plongeant';   // ailier, pivot : ils plongent vers la zone
    return res;
  }
  // course dessinée (demande de Maël, 1er déc. 2026) : un doigt posé sur un partenaire sans ballon (à moins de 70 px de lui à l'écran) trace sa
  // course ; doigt levé, le trait devient 8 points du sol au plus, envoyés une fois au moteur. Pas avant son tuto (sansCourse).
  const sansCourse = !!TU && rangT(TU.geste) >= 0 && rangT(TU.geste) < rangT('course');
  const partenairePres = p => { if (sansCourse || e.poss !== 0 || e.phase !== 'jeu') return -1; let m = -1, dm = 70;
    for (let i = 0; i < 6; i++) { const j = e.J[i]; if (j.absent || j.exclu > e.t || i === e.b.porteur || i === e.ctl[0]) continue; const s = S.ecran(j.x, 1, j.z), d = Math.hypot(s.x - p.x, s.y - p.y); if (d < dm) { dm = d; m = i; } }
    return m; };
  const envoyerCourse = () => { const P = trait.pts;
    if (P.length > 2) { const n = Math.min(8, P.length - 1), pts = []; for (let k = 1; k <= n; k++) { const q2 = P[Math.round(k * (P.length - 1) / n)], s = S.sol(q2.x, q2.y); if (s) pts.push({x: s.x, z: s.z}); } if (pts.length) C.course = {i: trait.qui, pts}; }
    effacerTrait(); };
  const envoyerTir = () => { if (peutTirer() && trait.pts.length) C.tir = lireTir(trait.pts, e.J[e.ctl[0]].role); effacerTrait(); };
  // un appui plus court qu'une image (téléphone qui saccade) ne doit pas être perdu : il reste jusqu'à ce qu'une image l'ait envoyé au match
  const vuBtn = {a: 0, b: 0}, relBtn = {a: false, b: false};
  const local = e => { const r = z.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
  const centrerStick = p => { joy.x0 = joy.px = p.x; joy.y0 = joy.py = p.y; C.mx = C.mz = 0; joyEl.style.transform = `translate(${p.x}px, ${p.y}px)`; joyEl.firstElementChild.style.transform = ''; };
  const poserStick = (e, p) => { joy.id = e.pointerId; try { z.setPointerCapture(e.pointerId); } catch (er) {} centrerStick(p); joyEl.classList.add('on'); };
  z.addEventListener('pointerdown', e => {
    if (e.target.closest('.tu-revoir')) { mode = 'demo'; nouveau(); return; }
    if (e.target.closest('.m7-ui')) { if (e.target.closest('button')) toucherUI(e); return; }
    if (demo) { mode = 'jeu'; nouveau(); return; }   // pendant la démo : un toucher, et c'est à moi
    const bt = e.target.closest('.du-btn, .du-btn2');
    if (bt) { const k = bt === bA ? 'a' : 'b'; C[k] = true; vuBtn[k] = 0; relBtn[k] = false; bt.classList.add('on'); try { bt.setPointerCapture(e.pointerId); } catch (er) {} return; }
    const p = local(e);
    // mon joueur est en l'air avec le ballon : je dessine le tir ; l'adversaire a tiré : je dessine la parade ; sinon : le joystick
    // mode gardien : un pouce posé en bas, du côté du stick, pose le stick (il déplace la parade) ; ailleurs, on dessine la parade
    if (vue === 'gb' && joy.id === null && p.y > z.clientHeight * .6 && (document.body.classList.contains('main-g') ? p.x > z.clientWidth / 2 : p.x < z.clientWidth / 2)) { poserStick(e, p); return; }
    if (trait.id === null && (vue === 'gb' || peutTirer())) { trait.id = e.pointerId; trait.mode = vue === 'gb' ? 'gb' : 'tir'; trait.pts = [p]; poly.setAttribute('points', `${p.x},${p.y}`); z.classList.add('du-trait');
      if (trait.mode === 'gb') C.main = S.surZ(p.x, p.y, ZGB); try { z.setPointerCapture(e.pointerId); } catch (er) {} return; }
    if (vue) return;
    { const qi = trait.id === null ? partenairePres(p) : -1;   // le doigt est posé sur un partenaire sans ballon : je dessine sa course
      if (qi >= 0) { trait.id = e.pointerId; trait.mode = 'course'; trait.qui = qi; trait.pts = [p]; poly.setAttribute('points', `${p.x},${p.y}`); z.classList.add('du-trait'); try { z.setPointerCapture(e.pointerId); } catch (er) {} return; } }
    if (joy.id !== null) return;
    poserStick(e, p);
  });
  z.addEventListener('pointermove', e => {
    if (e.pointerId === trait.id) { const p = local(e), d = trait.pts[trait.pts.length - 1]; if (Math.hypot(p.x - d.x, p.y - d.y) > 6) { trait.pts.push(p); poly.setAttribute('points', trait.pts.map(q => `${q.x},${q.y}`).join(' ')); }
      if (trait.mode === 'gb' && vue === 'gb') C.main = S.surZ(p.x, p.y, ZGB) || C.main; return; }
    if (e.pointerId !== joy.id) return;
    const p = local(e); let dx = (p.x - joy.x0) / RJ, dy = (p.y - joy.y0) / RJ; const n = Math.hypot(dx, dy); if (n > 1) { dx /= n; dy /= n; }
    joy.px = p.x; joy.py = p.y; C.mx = dx; C.mz = dy; joyEl.firstElementChild.style.transform = `translate(${dx * RJ}px, ${dy * RJ}px)`;
  });
  const lache = e => {
    for (const [bt, k] of [[bA, 'a'], [bB, 'b']]) if (e.target === bt || bt.contains(e.target) || bt.hasPointerCapture?.(e.pointerId)) { if (vuBtn[k] > 0) C[k] = false; else relBtn[k] = true; /* relâché avant qu'une image l'ait lu : gardé jusqu'à la suivante */ bt.classList.remove('on'); }
    if (e.pointerId === joy.id) { joy.id = null; C.mx = C.mz = 0; joyEl.classList.remove('on'); }
    if (e.pointerId === trait.id) {   // doigt levé : le tir part ; en mode gardien, les mains restent où le trait finit
      if (trait.mode === 'tir' && e.type === 'pointerup') envoyerTir(); else if (trait.mode === 'course' && e.type === 'pointerup') envoyerCourse(); else effacerTrait();
    }
  };
  z.addEventListener('pointerup', lache); z.addEventListener('pointercancel', lache);
  const clavier = e => {
    if (MJ.el !== el) { removeEventListener('keydown', clavier); removeEventListener('keyup', clavier); return; }
    const k = e.key.toLowerCase(), enfonce = e.type === 'keydown';
    if (k === ' ') { C.a = enfonce; bA.classList.toggle('on', enfonce); e.preventDefault(); return; }
    if (k === 'shift' || k === 'e' || k === 'enter') { C.b = enfonce; bB.classList.toggle('on', enfonce); e.preventDefault(); return; }
    if (!['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'z', 'q', 's', 'd', 'w', 'a'].includes(k)) return;
    enfonce ? touches.add(k) : touches.delete(k); e.preventDefault();
    const t = (...l) => l.some(x => touches.has(x)) ? 1 : 0;
    C.mx = t('arrowright', 'd') - t('arrowleft', 'q', 'a'); C.mz = t('arrowdown', 's') - t('arrowup', 'z', 'w');
  };
  addEventListener('keydown', clavier); addEventListener('keyup', clavier);

  const noms = cfg.noms || ['Médoc', 'Visiteurs'];
  let e = null, J3 = [], pars = [null, null], porAvant = -1, fini = false, aideVue = 0;
  // ── Ajouts du 4 déc. 2026 (demandes de Maël). Les éléments sont créés ici : les pages qui ouvrent un match n'ont rien à changer.
  // Pastilles des 3 pas ; schémas (4 raccourcis qui lancent des courses de partenaires, ceux de Touches.schemas) ; banc (fraîcheur et
  // changements) ; après un but : célébration du buteur, ralenti du but (rejoué d'après des copies du match), bouton « Passer ».
  const ui = (cls, html) => { let n = z.querySelector('.' + cls); if (!n) { n = document.createElement('div'); n.className = cls + ' m7-ui'; z.appendChild(n); } n.innerHTML = html; return n; };
  const vraiMatch = !TU && !cfg.duel, SCH = vraiMatch && typeof Touches !== 'undefined' && Touches.schemas ? Touches.schemas() : [];
  const pasEl = ui('m7-pas', '<i></i><i></i><i></i><i></i>');
  const schEl = ui('m7-sch', SCH.map((x, i) => `<button type="button" data-m7-sch="${i}" aria-label="Schéma ${i + 1} : ${x.nom}">${i + 1}</button>`).join(''));
  const bancBtn = ui('m7-banc', '<button type="button" data-m7-banc aria-label="Banc et changements">🔁<small></small></button>'), bancP = ui('m7-bancp', ''); bancP.hidden = true; bancBtn.hidden = true;
  const celeEl = ui('m7-cele', '<b></b><button type="button" data-m7-passer>Passer ›</button>'); celeEl.hidden = true;
  const fr = x => Math.round(100 - 100 * (x || 0)), zoneFr = x => x > .6 ? ' rouge' : x > .35 ? ' orange' : '';
  let bancVu = '';
  const majBanc = () => { const B = e.banc?.[0]; bancBtn.hidden = !vraiMatch || !B || fini; if (bancBtn.hidden) { bancP.hidden = true; return; }
    const rouges = e.J.slice(0, 6).filter((j, k) => B[k] && j.fat > .6).length, dem = e.chg?.[0] || 0, txt = rouges ? `${rouges}` : '';
    const sm = bancBtn.querySelector('small'); if (sm.textContent !== txt) sm.textContent = txt; bancBtn.classList.toggle('alerte', rouges > 0);
    if (bancP.hidden) return;
    const h = `<h3>Changements <button type="button" data-m7-banc aria-label="Fermer">✕</button></h3><p>Fait au prochain arrêt de jeu, ou quand ton gardien a le ballon.</p>` + e.J.slice(0, 6).map((j, k) => { const r = B[k];
      return `<button type="button" class="m7-chg${dem >> k & 1 ? ' dem' : ''}" ${r ? `data-m7-chg="${k}"` : 'disabled'}><em>${j.role}</em><span><b>${j.nom}</b><i class="fr${zoneFr(j.fat)}">${fr(j.fat)} %</i></span><u>${dem >> k & 1 ? 'demandé' : '⇄'}</u><span>${r ? `<b>${r.nom}</b><i class="fr${zoneFr(r.fat)}">${fr(r.fat)} %</i>` : '<b>—</b>'}</span></button>`; }).join('') +
      '<button type="button" class="m7-tous" data-m7-tous>⇄ Sortir tous les fatigués</button>';
    if (h !== bancVu) { bancVu = h; bancP.innerHTML = h; } };
  // après un but : cele = {t0 (temps réel), f, de, ral: les copies du ralenti}. hist : les copies du match (30 par seconde de jeu, 2,2 s)
  let cele = null, camRep = null, hist = [], histT = -9;
  const noter = () => { if (!vraiMatch || S.leger || cele || e.phase === 'fin' || Math.abs(e.t - histT) < 1 / 30) return; histT = e.t; hist.push(M.copier(e)); while (hist.length > 1 && e.t - hist[0].t > 2.2) hist.shift(); };
  const entre = (A, B, t) => { const k = cl((t - A.t) / Math.max(1e-6, B.t - A.t)), l = (a, b) => a + (b - a) * k;
    return {...A, t, J: A.J.map((j, i) => ({...j, x: l(j.x, B.J[i].x), y: l(j.y, B.J[i].y), z: l(j.z, B.J[i].z)})), b: {...A.b, x: l(A.b.x, B.b.x), y: l(A.b.y, B.b.y), z: l(A.b.z, B.b.z)}}; };
  const finCele = () => { cele = null; camRep = null; celeEl.hidden = true; z.classList.remove('m7-ralenti'); hist = []; };
  const toucherUI = ev => { const t = ev.target, d = k => t.closest(`[${k}]`);
    if (d('data-m7-passer')) { C.passer = true; if (NET && cfg.duo && !NET.info?.parti) celeEl.querySelector('button').textContent = 'En attente de l’adversaire…'; return; }
    if (d('data-m7-banc')) { bancP.hidden = !bancP.hidden; bancVu = ''; majBanc(); return; }
    if (d('data-m7-chg')) { C.chg = [+d('data-m7-chg').dataset.m7Chg]; vibrer(10); return; }
    if (d('data-m7-tous')) { const B = e.banc?.[0] || [], dem = e.chg?.[0] || 0, l = []; e.J.slice(0, 6).forEach((j, k) => { if (B[k] && !(dem >> k & 1) && j.fat > .35 && B[k].fat < j.fat - .15) l.push(k); }); if (l.length) C.chg = l; else A.toast('Personne à sortir : tes joueurs sont frais'); return; }
    const sb = d('data-m7-sch'); if (sb && e.poss === 0 && e.phase === 'jeu') { const X = SCH[+sb.dataset.m7Sch]; if (!X) return;
      C.courses = X.courses.map(c => ({i: M.ROLES.indexOf(c.role), pts: c.pts.map(q2 => ({x: q2[0], z: q2[1]}))})).filter(c => c.i >= 0 && c.i !== e.b.porteur).slice(0, 4);
      annonce(X.nom, 'Schéma lancé', null, 700); vibrer(12); } };
  const cam = {x: 0, z: 31, cx: 0, cz: 15}, aim = {x: 0, y: 0};
  // anneaux au sol : doré = le joueur que je dirige, blanc = celui qui recevrait la passe
  const anneau = (c, r) => { const m = new THREE.Mesh(new THREE.RingGeometry(r - .09, r, 28), new THREE.MeshBasicMaterial({color: c, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false})); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; S.sc.add(m); return m; };
  const anMoi = S.anMoi ||= anneau('#ffd257', .62), anPasse = S.anPasse ||= anneau('#ffffff', .5);
  const annonce = (titre, sous, cls, duree) => { box.hidden = true; void box.offsetWidth; box.innerHTML = `<b>${titre}</b>${sous ? `<small>${sous}</small>` : ''}`; el.classList.remove('r-but', 'r-rate'); if (cls) el.classList.add(cls); box.hidden = false;
    clearTimeout(annonce.t); if (duree) annonce.t = setTimeout(() => { box.hidden = true; }, duree); MJ.timers.push(annonce.t); };
  const horloge = () => { const s = Math.max(0, e.duree - e.horloge) / e.duree * 1800 + (e.per - 1) * 1800, m = Math.floor(s / 60); return `${String(Math.min(60, m)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
  const majScore = () => { if (TU) { score.innerHTML = `<span class="du-sc"><b>Tuto</b></span><small>${TU.nom}${TU.fait ? ' · déjà réussi' : ` · +${TU.pieces} pièces`}</small>`; return; }
    score.innerHTML = `<span class="du-sc"><i>${noms[0]}</i><b>${e.score[0]} – ${e.score[1]}</b><i>${noms[1]}</i></span><small>${e.duel ? (e.phase === 'fin' ? 'Duel terminé' : `${e.duel.n >= 2 * e.duel.N ? 'Mort subite' : `Manche ${Math.floor(e.duel.n / 2) + 1}/${e.duel.N}`} · ${e.duel.n % 2 ? 'tu défends' : 'tu attaques'}`) : e.phase === 'fin' ? 'Match terminé' : `${e.per === 1 ? '1re' : '2e'} mi-temps · ${horloge()}`}</small>`; };
  function nouveau() {
    if (NET) e = NET.vue(); else e = M.creer({equipes: cfg.equipes, duree: cfg.duree || 150, graine: Math.floor(Math.random() * 2147483647) + 1, duel: cfg.duel || null, moment: cfg.moment?.cfg || null, tuto: TU ? {geste: TU.geste, cote: TU.cote, role: TU.role, avec: TU.avec || (typeof Touches !== 'undefined' ? Touches.par(TU.geste)?.avec : null)} : null});
    const cles = e.J.map(j => `m${j.i}`); S.cacherJoueurs(cles);
    // numéros de maillot : ceux des cartes (cfg.equipes[..].joueurs[..].num, gb.num) ; sans numéro, ou déjà porté dans l'équipe : le premier libre
    const nums = []; for (const q of [0, 1]) { const E = cfg.equipes[q], pris = new Set(), veut = M.ROLES.map((role, i) => (E.joueurs.find(x => x.role === role) || E.joueurs[i])?.num).concat([E.gb?.num]);
      const ok = n => Number.isInteger(n) && n > 0 && n < 100 && !pris.has(n); veut.forEach((n, i) => { if (ok(n)) { pris.add(n); nums[q * 7 + i] = n; } });
      veut.forEach((n, i) => { if (nums[q * 7 + i] === undefined) { let k = i === 6 ? 1 : 2; while (pris.has(k)) k++; pris.add(k); nums[q * 7 + i] = k; } }); }
    const carteDe = j => { const E = cfg.equipes[j.eq], k = j.i % 7; return k === 6 ? E.gb : E.joueurs.find(x => x.role === j.role) || E.joueurs[k]; };   // droitier ou gaucher : celui de la carte
    J3 = e.J.map((j, i) => { const kit = j.gb ? (j.eq ? 'gb-adv' : 'gb-medoc') : j.eq ? 'adv' : 'medoc', o = S.joueur(cles[i], kit, RG[j.eq], !!carteDe(j)?.gaucher); o.mettre(j.x, 0, j.z, j.cap); o.passeT = o.recT = o.joieT = -9; o.gs = null; o.numJ = nums[i]; o.numero(nums[i], kit !== 'medoc'); if (j.gb) { o.ancre = true; o.aller('gardien', 0); } return o; });
    pars = [null, null]; porAvant = -1; fini = false; z.classList.remove('du-fini'); bas.innerHTML = ''; S.ballon.visible = true;
    Object.assign(cam, {x: 0, z: 31, cx: 0, cz: 15});
    majScore();
    doigtEl && (doigtEl.style.display = 'none'); okT = pauseT = 0; demo = TU && mode === 'demo' ? {i: 0, t: 0, fini: 0, tr: null, etapes: M.DEMOS[TU.geste]()} : null; majConseil();
    C.mx = C.mz = 0; C.a = C.b = false; relBtn.a = relBtn.b = false; bA.classList.remove('on'); bB.classList.remove('on'); joyEl.classList.remove('on'); joy.id = null;
    if (demo) { annonce('Démo', 'Regarde le geste, à sa vraie vitesse', null, 1500); miniAide(''); }
    else if (TU) { annonce(M.DEMOS[TU.geste] ? 'À toi !' : TU.nom, TU.cote === 'def' ? 'Situation d’entraînement : fais le geste en défense' : 'Situation d’entraînement : tu as le ballon', null, 1800); miniAide(''); }
    else if (cfg.duel) { annonce('Attaque', `${noms[0]} contre ${noms[1]}`, null, 1300); miniAide('A : saute, puis dessine ton tir jusqu’au but'); }
    else { annonce('Coup d’envoi', `${noms[0]} contre ${noms[1]}`, null, 1500); miniAide('A : saute, puis dessine ton tir · B : passe'); }
    vue = ''; vueFin = 0; C.tir = C.main = C.course = C.courses = C.chg = null; C.passer = false; effacerTrait(); finCele(); histT = -9; bancP.hidden = true; bancVu = ''; majBanc();
    if (cfg.moment) { annonce(cfg.moment.nom, cfg.moment.but, null, 2600); miniAide(cfg.moment.but); }
  }
  function evenements() {
    for (const ev of e.ev.splice(0)) {
      const [n, qui, num] = ev.split(':'), moi = qui === '0';
      if (n === 'geste') {   // un geste de combo : son animation, et son nom à l'écran quand c'est le mien
        const j = e.J[+num], o = J3[+num]; if (!o) continue;
        o.gs = {nom: qui, t0: e.t, cote: j.g?.nom === qui ? j.g.cote || 1 : 1};
        if (qui === 'feinte-tir') { const k = J3[(1 - j.eq) * 7 + 6]; if (k.R.rep.gardien_battu_feinte_droite) k.gs = {nom: 'gardien-feinte', t0: e.t}; }
        if (j.eq === 0 && NOMS_GESTES[qui] && !TU) annonce(NOMS_GESTES[qui], '', 'r-but', 700);
        continue;
      }
      if (n === 'tuto-ok') { okT ||= tReel || 1e-3; continue; }
      if (n === 'appel') continue;
      if (n === 'trois-pas') { if (moi && !demo) { vibrer(15); if (TU) { miniAide('3 pas : passe ou tire, tu as 3 secondes'); aideVue = e.t; } else annonce('3 pas !', 'Passe ou tire : 3 secondes', 'r-rate', 900); } continue; }
      if (n === 'changement') { const i = +qui, j = e.J[i], o = J3[i]; if (o) { const pris = new Set(e.J.filter(x => x.eq === j.eq && x.i !== i).map(x => J3[x.i].numJ)); let k = Number.isInteger(j.num) && j.num > 0 && j.num < 100 ? j.num : 2; while (pris.has(k)) k++; o.numJ = k; o.numero(k, j.eq !== 0); o.gauche(!!j.gaucher); }
        if (j.eq === 0) { miniAide(`Changement : ${j.nom} entre`); aideVue = e.t; } bancVu = ''; continue; }   // le geste est fait : on laisse voir son résultat (boucle)
      if (n === 'exclusion') { son('sifflet'); annonce(moi ? '2 minutes !' : '2 minutes pour eux', moi ? 'Ton joueur sort un moment' : '', moi ? 'r-rate' : 'r-but', 1500); continue; }
      if (TU && ['mi-temps', 'fin', 'engagement', 'zone', 'passif'].includes(n)) continue;
      if (n === 'but') { J3[e.but.de].joieT = e.t; if (vraiMatch) { cele = {t0: tReel, f: +qui, de: e.but.de, tBut: e.t, ral: hist.length > 8 ? hist : null}; hist = []; celeEl.hidden = false; celeEl.querySelector('b').textContent = ''; celeEl.querySelector('button').textContent = 'Passer ›'; } S.buts[+qui].bosse(M.loc(+qui, {x: e.but.x, z: 0}).x, Math.min(1.9, e.but.y)); annonce(moi ? 'BUT !' : 'But encaissé', `${e.J[e.but.de].nom} · ${e.score[0]} – ${e.score[1]}`, moi ? 'r-but' : 'r-rate', 1800); son(moi ? 'but' : 'encaisse'); vibrer(moi ? [30, 40, 60] : 40); majScore(); }
      else if (n === 'arret') { son(moi ? 'parade' : 'arret'); annonce(moi ? 'Arrêt !' : 'Arrêté !', '', moi ? 'r-but' : 'r-rate', 900); }
      else if (n === 'contre') { son('arret'); annonce(moi ? 'Contre !' : 'Contré !', '', moi ? 'r-but' : 'r-rate', 900); }
      else if (n === 'poteau') { son('poteau'); annonce('Poteau !', '', null, 900); }
      else if (n === 'dehors') son('rate');
      else if (n === 'interception') { annonce(moi ? 'Interception !' : 'Ballon perdu', '', moi ? 'r-but' : 'r-rate', 900); vibrer(20); }
      else if (n === 'zone') annonce('Zone !', moi ? 'Ballon rendu' : 'Ballon pour toi', moi ? 'r-rate' : 'r-but', 900);
      else if (n === 'trois-secondes') annonce('3 secondes !', moi ? 'Dribble arrêté : il fallait passer ou tirer' : 'Ballon pour toi', moi ? 'r-rate' : 'r-but', 1000);
      else if (n === 'passif') annonce('Jeu passif', moi ? 'Ballon rendu' : 'Ballon pour toi', moi ? 'r-rate' : 'r-but', 900);
      else if (n === 'coup-franc') { son('sifflet'); miniAide(moi ? 'Coup franc : repars de plus loin' : 'Bien défendu : coup franc'); aideVue = e.t; }
      else if (n === 'parfait' && moi) { vibrer([15, 20, 30]); z.classList.add('du-parfait'); MJ.timers.push(setTimeout(() => z.classList.remove('du-parfait'), 700)); }
      else if (n === 'tir') { son('tap'); if (e.tir?.f === 0 && e.tir.elan < .4 && !demo) { miniAide('Tir sans élan : cours avant de sauter, le ballon part bien plus fort'); aideVue = e.t; } if (e.tir?.f === 1) { vibrer(12); miniAide('Mode gardien : déplace ta parade au stick, ou dessine-la jusqu’au ballon'); aideVue = e.t; } }
      else if (n === 'saut' && e.poss === 0 && !sansTir) { vibrer(12); miniAide('Dessine ton tir : de ton joueur jusqu’au but'); aideVue = e.t; }
      else if (n === 'engagement') { finCele(); son('sifflet'); }
      else if (n === 'manche') { const att = e.duel.n % 2 === 0; son('sifflet'); majScore(); annonce(att ? 'Attaque' : 'Défense', att ? 'À toi de marquer' : `${noms[1]} attaque`, null, 1200); miniAide(att ? 'A : saute, puis dessine ton tir jusqu’au but' : 'A : neutralise ou contre · B : vole le ballon · dessine la parade de ton gardien'); aideVue = e.t; }
      else if (n === 'perdu') annonce(moi ? 'Ballon perdu' : 'Ballon récupéré !', '', moi ? 'r-rate' : 'r-but', 900);
      else if (n === 'mi-temps') { finCele(); son('sifflet'); annonce('Mi-temps', `${e.score[0]} – ${e.score[1]}`, null, 2600); }
      else if (n === 'fin' && !TU) bilan();
    }
  }
  // tuto réussi : la récompense (une seule fois), puis le tuto suivant
  function reussi() {
    if (fini) return; fini = true; son('but'); vibrer([30, 40, 60]); z.classList.add('du-fini'); miniAide('');
    annonce('Réussi !', TU.fait ? 'Tuto déjà validé' : `+${TU.pieces} pièces`, 'r-but');
    Promise.resolve(TU.reussi?.()).then(txt => { if (MJ.el !== el) return; if (txt) annonce('Réussi !', txt, 'r-but'); TU.fait = true;
      bas.innerHTML = `${TU.suivant ? '<button class="btn gold large tu-suivant">Tuto suivant</button>' : ''}<button class="btn ghost large du-rejouer">Refaire</button><button class="btn ghost large du-fin">Fermer</button>`;
      bas.querySelector('.tu-suivant')?.addEventListener('click', ev => { ev.stopPropagation(); TU.suivant(); });
      bas.querySelector('.du-rejouer').addEventListener('click', ev => { ev.stopPropagation(); box.hidden = true; nouveau(); });
      bas.querySelector('.du-fin').addEventListener('click', ev => { ev.stopPropagation(); fermerMini(); }); });
  }
  function bilan() {
    fini = true; const [a, b] = e.score, g = a > b, nul = a === b, st = e.stats;
    annonce(nul ? 'Match nul' : g ? 'Victoire !' : 'Défaite', `${noms[0]} ${a} – ${b} ${noms[1]}`, nul ? null : g ? 'r-but' : 'r-rate'); son(g ? 'but' : nul ? 'sifflet' : 'encaisse'); majScore();
    finCele(); bancBtn.hidden = true; bancP.hidden = true;
    const MO = cfg.moment, moOk = MO ? !!MO.ok(e.score) : false;
    if (MO) { annonce(moOk ? 'Moment réussi !' : 'Raté…', `${noms[0]} ${a} – ${b} ${noms[1]}`, moOk ? 'r-but' : 'r-rate'); if (moOk) Promise.resolve(MO.reussi?.()).then(txt => { if (MJ.el === el && txt) annonce('Moment réussi !', txt, 'r-but'); }); }
    bas.innerHTML = `<p class="j7-bilan">Tirs ${st[0].tirs} – ${st[1].tirs} · arrêts ${st[0].arrets} – ${st[1].arrets}${MO ? ` · ${MO.but}` : NET ? '' : ` · ${cfg.duel ? 'duel' : 'match'} d’essai, sans pièces`}</p>${NET ? '' : `<button class="btn gold large du-rejouer">${MO && !moOk ? 'Réessayer' : 'Rejouer'}</button>`}<button class="btn ghost large du-fin">Fermer</button>`;
    bas.querySelector('.du-rejouer')?.addEventListener('click', ev => { ev.stopPropagation(); box.hidden = true; nouveau(); });
    bas.querySelector('.du-fin').addEventListener('click', ev => { ev.stopPropagation(); fermerMini(); });
    z.classList.add('du-fini'); miniAide('');
  }
  function montrer(dt) {
    const b = e.b, por = b.porteur >= 0 ? e.J[b.porteur] : null, jeu = e.phase === 'jeu', moi = e.J[e.ctl[0]];
    // le ballon change de mains : le passeur finit sa passe (du lâcher du clip à la fin), le receveur finit sa réception (depuis le contact)
    if (b.porteur !== porAvant) {
      if (porAvant >= 0 && b.porteur < 0 && !(e.tir && e.t - e.tir.t0 < .2)) J3[porAvant].passeT = e.t;
      if (porAvant < 0 && b.porteur >= 0) J3[b.porteur].recT = e.t;
      porAvant = b.porteur;
    }
    e.J.forEach((j, i) => {
      const o = J3[i], v = Math.hypot(j.vx, j.vz), rep = o.R.rep;
      o.g.visible = !j.absent; if (j.absent) return;   // situation d'entraînement : seuls les joueurs utiles sont là
      if (j.exclu > e.t) { o.mettre(j.x, 0, j.z, -Math.PI / 2); o.aller('repos', .3); return; }   // exclu : sur le côté
      if (j.gb) {   // gardien : il se décale sur sa ligne, puis sa parade du pack (dans le repère de l'équipe qui l'attaque)
        let ky = 0; const p = j.plonge;
        fondGardien(o, por === j);
        if (p) { const w = doux(cl((e.t - p.t0) / Math.max(.08, p.t1 - p.t0)));
          if (p.manuel && e.tir && !e.tir.fini) { const np = parade(o, p.x < p.x0, Math.abs(p.x - p.x0) < .35, p.y); if (pars[j.eq]?.nom !== np.nom) pars[j.eq] = np; }   // mode gardien : la parade suit mes mains
          pars[j.eq] ||= parade(o, p.x < p.x0, Math.abs(p.x - p.x0) < .35, p.y);
          gesteParade(o, pars[j.eq], p, e.t); ky = p.y > 1.5 ? .16 * Math.sin(Math.PI * w) : 0; }
        else { pars[j.eq] = null; if (o.gs?.nom === 'gardien-feinte' && e.t - o.gs.t0 < 1.4) o.geste('gardien_battu_feinte_droite', suivre(e.t - o.gs.t0, [0, 0], [1.4, .7]), .1); }
        // le gardien regarde toujours le tireur (demande de Maël, 1er déc. 2026) : celui qui a tiré, sinon le porteur, sinon le ballon ;
        // il tourne en douceur, sans jamais tourner le dos au terrain (70° au plus de chaque côté)
        { const base = j.eq === 0 ? Math.PI : 0, q2 = e.tir ? e.J[e.tir.de] : por === j ? null : por || b, voulu = q2 ? Math.atan2(q2.x - j.x, q2.z - j.z) : base;   // ballon en main : droit devant
          const ecart = cl(Math.atan2(Math.sin(voulu - base), Math.cos(voulu - base)), -1.22, 1.22); o.capG = (o.capG ?? 0) + (ecart - (o.capG ?? 0)) * (1 - Math.exp(-dt / .12));
          o.mettre(j.x, ky, j.z, base + o.capG); } return;
      }
      o.mettre(j.x, j.y, j.z); o.ancre = false;
      const but = j.eq === 0 ? 0 : 40, def = j.eq !== e.poss, a = por === j;
      if (a) {   // le porteur : il dribble en courant, tient le ballon à l'arrêt, charge son saut, arme en l'air
        if (j.air || v < .6) o.regarder(0, but); else o.regarder(j.x + j.vx, j.z + j.vz);
        fondChamp(o, j, {porteur: true, dribble: !j.btn});
        if (o.gs && gesteCombo(o, o.gs, e.t)) { if (GESTES[o.gs.nom]?.de === 'contact') gesteSaut(o, j); }   // débordement, demi-tour, feintes, tirs au sol, reprise de volée
        else { gesteSaut(o, j);
          if (e.t - o.recT < .5) o.geste('reception_droite', suivre(e.t - o.recT, [0, rep.reception_droite.contact], [.5, 1])); }
      } else {
        const tire = e.tir && e.tir.de === i && e.t - e.tir.t0 < .9;
        const pres = def && Math.hypot(j.x - b.x, j.z - b.z) < 9, pret = def && por && por.air && Math.hypot(j.x - por.x, j.z - por.z) < 3;
        if (def) o.regarder(b.x, b.z); else if (v > .8) o.regarder(j.x + j.vx, j.z + j.vz); else o.regarder(tire ? 0 : b.x, tire ? but : b.z);
        if (j.m.dissu || j.m.gene != null) o.aller('dissuasion', .2); else fondChamp(o, j, {defend: pres});
        if (tire && !['appui', 'hanche'].includes(e.tir.type)) gesteTir(o, e.t - e.tir.t0, e.tir.type);   // le tir, ou sa variante de combo
        else if (o.gs && gesteCombo(o, o.gs, e.t)) {}
        else if (e.t - o.passeT < .35) o.geste('passe_epaule_droite', rythme('passe', ['lacher', 'fin'], e.t - o.passeT, [0, rep.passe_epaule_droite.lacher], [.35, 1]));
        else if (def) gesteContre(o, j, pret, j.m.unBras && e.t < j.m.unBras.t);
        if (e.t - o.joieT < 1.8 && e.t >= o.joieT) o.geste(cele && i % 2 ? 'joie_but_deux_bras' : 'joie_but_un_bras', (e.t - o.joieT) / 1.8, .15);   // le buteur fête son but
      }
    });
    if (por) S.ballon.position.copy(J3[por.i].ballon());
    else { if (e.b.vol) S.enVol = e.b.vol.type === 'passe' ? 'passe' : 'suspension'; S.ballon.position.set(b.x, b.y, b.z); }
    // anneaux : mon joueur ; le receveur de la passe quand j'ai le ballon
    anMoi.visible = !fini && !vue && !moi.absent && !cele; anMoi.position.set(moi.x, .03, moi.z);
    const cible = jeu && !vue && por === moi ? M.ciblePasse(e, moi, C.mx, C.mz) : -1;
    anPasse.visible = cible >= 0; if (cible >= 0) anPasse.position.set(e.J[cible].x, .03, e.J[cible].z);
    // caméra : haute, derrière le ballon, tournée vers le but que j'attaque
    // (en défense elle recule et regarde plus près du ballon : l'action reste au-dessus des boutons)
    const att = e.poss === 0, c = 1 - Math.exp(-dt / .22), large = S.w > S.h, recul = large ? 8 : att ? 10.5 : 12.5;
    // écran étroit (téléphone tenu droit) : on ne voit que ~3,7 m de chaque côté du point regardé ; près d'une touche, la caméra suit donc le ballon
    // de plus près (jamais à plus de 1,6 m de l'axe ; retour de Maël, 3 déc. 2026 : le porteur sortait de l'écran sur l'aile)
    const mg = large ? 6 : 1.6, pres = v => Math.max(b.x - mg, Math.min(b.x + mg, v));
    cam.x += (pres(b.x * .6) - cam.x) * c; cam.z += (Math.min(50.5, b.z + recul) - cam.z) * c; cam.cx += (pres(b.x * .5) - cam.cx) * c; cam.cz += (b.z - (att ? 3.5 : 1) - cam.cz) * c;
    cam.y = (cam.y || 10) + ((large ? 6.5 : att ? 10 : 11.5) - (cam.y || 10)) * c;
    const fov = camRep ? camRep.fov : vue === 'tir' ? 66 : vue === 'gb' ? (large ? 46 : 60) : 58; if (S.cam.fov !== fov) { S.cam.fov = fov; S.cam.updateProjectionMatrix(); }
    if (camRep) S.regarder(camRep.x, camRep.y, camRep.z, camRep.cx, camRep.cy, camRep.cz);   // célébration, ralenti du but
    else if (vue === 'tir' && tireur >= 0) {   // vue du tireur : à hauteur de ses yeux, vers le but ; elle ne bouge plus une fois le tir parti
      // (par-dessus son épaule gauche, 1,5 m derrière lui : on voit son bras, le ballon, et les défenseurs montés au contre devant lui ;
      // Maël, 1er déc. 2026 : « quand il y a des joueurs au contre on doit les voir sur l'écran du tireur » ; aux yeux du tireur, ils étaient hors champ)
      const t = e.J[tireur]; if (!e.tir || !povCam) povCam = {x: t.x + (J3[tireur].gaucher ? .3 : -.3), y: t.y + 2.1, z: t.z + 1.5, tx: t.x, tz: t.z};   // par-dessus l'épaule qui ne tire pas
      S.regarder(povCam.x, povCam.y, povCam.z, povCam.tx * .3, 1.2, 0);
    } else if (vue === 'gb') S.regarder(0, 3.3, 46.4, 0, 1.05, 38);   // mode gardien : derrière mon but, poteaux aux bords de l'écran
    else { povCam = null; S.regarder(cam.x, cam.y, cam.z, cam.cx, .5, cam.cz); }
    // en mode gardien, un repère sur les mains de mon gardien ; trait vert quand mon tir serait parfait (au sommet du saut)
    const pl = vue === 'gb' ? e.J[6].plonge : null;
    z.classList.toggle('du-vise', !!pl); z.classList.toggle('du-air', jeu && por === moi && moi.air); z.classList.toggle('du-pov', !!vue); z.classList.toggle('du-gb', vue === 'gb');
    if (pl) { const p2 = S.ecran(-pl.x, pl.y, ZGB); vis.style.transform = `translate(${p2.x}px, ${p2.y}px)`; vis.firstElementChild.style.transform = ''; vis.classList.remove('rebond'); vis.classList.add('or'); }
    z.classList.toggle('passe-top', vue === 'tir' && por === moi && moi.air && M.qualite(moi) >= 1);
    bA.firstElementChild.style.transform = `scaleY(${moi.air ? 0 : moi.ch})`;
    const la = 'A', lb = 'B';   // les deux boutons s'appellent A (vert) et B (rouge), en attaque comme en défense (demande de Maël, 2 déc. 2026)
    if (bA.lastElementChild.textContent !== la) bA.lastElementChild.textContent = la;
    if (bB.lastElementChild.textContent !== lb) bB.lastElementChild.textContent = lb;
    z.classList.toggle('du-def', !att); z.classList.toggle('m7-att', att && jeu && !vue && vraiMatch && !fini);
    // pastilles des 3 pas : autant que de pas permis (3, ou 4 pour une Flèche), allumées à mesure qu'ils sont faits
    { const mp = por === moi && jeu && !moi.air && !vue && (moi.pasD > .05 || moi.stoppe), np = Math.round((moi.p?.pasMax || 3.6) / 1.2), fait = moi.stoppe ? np : Math.floor((moi.pasD || 0) / 1.2 + .02), cls = 'm7-pas m7-ui' + (mp ? ' on' : '') + (moi.stoppe ? ' fin' : '');
      if (pasEl.className !== cls) pasEl.className = cls; if (mp) for (let k = 0; k < 4; k++) { const c2 = k >= np ? 'x' : k < fait ? 'f' : ''; if (pasEl.children[k].className !== c2) pasEl.children[k].className = c2; } }
    temps.style.transform = `scaleX(${cl(1 - e.tPoss / M.PASSIF)})`;
    accro.style.transform = `scaleX(${cl(e.accro / (e.seuil || 1))})`; z.classList.toggle('du-contact', e.accro > .05 && jeu && att);
    S.maj(dt, v3(b.x, 0, b.z - 2));
  }
  // la forme du trait d'un tir de démo, à l'écran (vue du tireur) : du bas de l'écran vers le but
  function formeTrait(type) {
    const tj = e.J[e.ctl[0]], P0 = S.ecran(tj.x + .2, tj.y + 1.9, tj.z), seg = (a, b, n = 8) => Array.from({length: n}, (_, i) => ({x: a.x + (b.x - a.x) * (i + 1) / n, y: a.y + (b.y - a.y) * (i + 1) / n}));
    const bez = (a, c, b, n = 14) => Array.from({length: n}, (_, i) => { const u = (i + 1) / n, v = 1 - u; return {x: v * v * a.x + 2 * u * v * c.x + u * u * b.x, y: v * v * a.y + 2 * u * v * c.y + u * u * b.y}; });
    const cible = S.ecran(1.05, 1.55, 0), haut = S.ecran(.3, 4.3, 0), dedans = S.ecran(.3, 1.5, 0);
    if (type === 'lob') return [P0, ...bez(P0, haut, dedans)];
    if (type === 'chabala') { const Kg = e.J[13]; return [P0, ...seg(P0, S.ecran(Kg.x, 2.1, Kg.z), 10)]; }   // un trait droit jusqu'au-dessus de la tête du gardien
    if (type === 'roucoulette') { const sol = S.ecran(e.J[e.ctl[0]].x * .35, 0, 2.4), fin = S.ecran(.9, .8, 0); return [P0, ...seg(P0, sol), ...seg(sol, fin)]; }
    if (type === 'desaxe') { const b2 = S.ecran(tj.x + .75, tj.y + 1.9, tj.z); return [b2, ...seg(b2, cible, 10)]; }   // le trait commence à côté du tireur
    if (type === 'hanche') { const b2 = S.ecran(tj.x + .3, tj.y + .95, tj.z); return [b2, ...seg(b2, S.ecran(.9, .7, 0), 10)]; }   // il commence bas, à sa hanche
    return [P0, ...seg(P0, cible, 10)];
  }
  // le doigt de la démo : un rond au bout du trait qui se dessine (dans le même dessin que le trait)
  let doigtEl = null;
  const doigtA = pt => { if (!doigtEl) { doigtEl = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); doigtEl.setAttribute('r', 15); doigtEl.setAttribute('class', 'tu-doigt'); poly.parentNode.appendChild(doigtEl); }
    doigtEl.style.display = pt ? '' : 'none'; if (pt) { doigtEl.setAttribute('cx', pt.x); doigtEl.setAttribute('cy', pt.y); } };
  // la démo : les commandes de l'étape en cours (dt : temps de jeu, dtR : temps réel, pour le trait qui se dessine) ; joystick et boutons montrés
  function cmdDemo(dt, dtR) {
    const d = demo, j = e.J[e.ctl[0]], st = d.etapes[d.i]; let c = {};
    if (!st) { if (d.etapes.boucle && e.t < 60) { d.i = 0; d.t = 0; } else d.fini += dtR; }
    else if (st.gardien) {   // mode gardien : le trait part des mains et va là où le ballon arrive ; les mains suivent
      const T = e.tir && e.tir.f === 1 && !e.tir.fini ? e.tir : null, pl = e.J[6].plonge;
      if (T && pl && vue === 'gb') { d.vu = true; d.t += dtR; const u = cl((d.t - .35) / .55) /* 0,35 s pour voir le tir, puis le trait d'un doigt en 0,55 s */, a = S.ecran(-pl.x0, 1.15, ZGB), w = {x: -pl.x0 + (-T.arr.x + pl.x0) * u, y: 1.15 + (T.arr.y - 1.15) * u}, b2 = S.ecran(w.x, w.y, ZGB);
        C.main = w; poly.setAttribute('points', `${a.x},${a.y} ${b2.x},${b2.y}`); doigtA(b2); }
      else if (d.vu && !T) { d.vu = false; d.i++; d.t = 0; C.main = null; poly.setAttribute('points', ''); doigtA(null); }
      else if (!T && (d.t += dtR) > 3) { d.i++; d.t = 0; }
    }
    else if (st.trait || st.course) {
      if (!d.tr && st.course) { const co = st.course(e), a = e.J[co.i], W = [{x: a.x, z: a.z}, ...co.pts], pts = [];   // course dessinée : le trait part du partenaire, au sol
        for (let i = 1; i < W.length; i++) for (let k = i === 1 ? 0 : 1; k <= 6; k++) pts.push(S.ecran(W[i - 1].x + (W[i].x - W[i - 1].x) * k / 6, .6, W[i - 1].z + (W[i].z - W[i - 1].z) * k / 6));
        d.tr = {pts, t: 0, course: co}; }
      if (!d.tr) { if (peutTirer() && vue === 'tir') d.tr = {pts: formeTrait(st.trait), t: 0}; else if ((d.t += dtR) > 2) { d.i++; d.t = 0; } }
      // le trait se dessine à la vitesse d'un doigt (demande de Maël, 1er déc. 2026 : « montre le tracé avec une vitesse humaine ») : le doigt se
      // pose (0,3 s), trace à ~380 px par seconde (entre 0,8 et 1,6 s selon la longueur), puis se lève : le tir part. Un rond montre le doigt.
      if (d.tr) { const T = d.tr; T.t += dtR;
        if (!T.long) { T.cum = [0]; for (let i = 1; i < T.pts.length; i++) T.cum.push(T.cum[i - 1] + Math.hypot(T.pts[i].x - T.pts[i - 1].x, T.pts[i].y - T.pts[i - 1].y)); T.long = T.cum[T.cum.length - 1] || 1; T.dur = cl(T.long / 380, .8, 1.6); }
        const presse = j.air && 2 * j.tApex - j.tAir < .07;   // le joueur retombe : le doigt finit son trait tout de suite
        const u = presse ? 1 : cl((T.t - .3) / T.dur), fait = u * T.long; let n = 1; while (n < T.pts.length && T.cum[n] <= fait) n++;
        const A = T.pts[n - 1], B = T.pts[Math.min(n, T.pts.length - 1)], k = n < T.pts.length ? (fait - T.cum[n - 1]) / Math.max(1e-6, T.cum[n] - T.cum[n - 1]) : 0, bout = {x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k};
        poly.setAttribute('points', [...T.pts.slice(0, n), bout].map(q => `${q.x},${q.y}`).join(' ')); doigtA(bout);
        if (u >= 1 && T.course) { doigtA(null); C.course = T.course; d.tr = null; d.i++; d.t = 0; effacerTrait(); }
        else if (u >= 1) { doigtA(null); const res = lireTir(T.pts, j.role); if (st.trait !== 'tir') { res.type = st.trait; res.cote ||= 1; } res.demo = true; if (peutTirer()) C.tir = res; d.tr = null; d.i++; d.t = 0; effacerTrait(); } }
    } else { d.t += dt; c = typeof st.c === 'function' ? st.c(e, j, cl(d.t / st.t)) : st.c; if (d.t >= st.t || st.j?.(e, j)) { d.i++; d.t = 0; } }
    const n = Math.hypot(c.mx || 0, c.mz || 0), on = n > .1;
    joyEl.classList.toggle('on', on || !!c.a || !!c.b); joyEl.style.transform = `translate(${S.w * (document.body.classList.contains('main-g') ? .74 : .26)}px, ${S.h * .8}px)`; joyEl.firstElementChild.style.transform = `translate(${(c.mx || 0) * RJ}px, ${(c.mz || 0) * RJ}px)`;
    bA.classList.toggle('on', !!c.a); bB.classList.toggle('on', !!c.b);
    return c;
  }
  nouveau(); montrer(0); S.prechauffer();
  let tScore = 0;
  const boucle = () => {
    if (MJ.el !== el) return;
    const dt = S.pas();
    if (!fini) {
      const moi = e.J[e.ctl[0]], suspendu = e.b.porteur === moi.i && moi.air && e.phase === 'jeu' && !sansTir, T = e.tir && !e.tir.fini && !e.b.libre ? e.tir : null;
      // la vue : celle du tireur dès que mon porteur saute, le mode gardien dès que l'adversaire tire ; elle reste un instant après le résultat
      tReel += dt;
      const nv = suspendu ? 'tir' : T ? (T.f === 0 ? 'tir' : 'gb') : '';
      if (nv) { if (nv !== vue) { if (trait.id !== null) effacerTrait(); C.main = null; if (nv === 'gb' && joy.id !== null) centrerStick({x: joy.px, y: joy.py}); /* le pouce qui courait repart du centre : il ne lance pas la parade tout seul */ } vue = nv; tireur = T ? T.de : moi.i; vueFin = tReel + (T ? 1 : .12); }
      else if (vue && tReel > vueFin) { vue = ''; C.main = null; if (trait.id !== null) effacerTrait(); }
      // je dessine encore quand mon joueur retombe : le tir part avec le trait tel qu'il est
      if (suspendu && !e.tir && trait.id !== null && trait.mode === 'tir' && trait.pts.length > 1 && 2 * moi.tApex - moi.tAir < .05) envoyerTir();
      // ralenti : ma suspension (le temps de dessiner), puis le duel tireur / gardien
      const dessin = trait.id !== null && trait.mode === 'course';   // un peu de ralenti pendant que je dessine une course
      const lent = M.rythme(e, [{sansTir, dessin}]);   // le ralenti est décidé par le moteur (le même pour deux joueurs en ligne)
      // mode gardien au stick (demande de Maël, 2 déc. 2026) : le stick déplace la parade autour du gardien (à fond = 2,3 m de côté, 1,5 m de haut) ;
      // stick relâché, elle reste où elle est ; un trait dessiné garde la main
      { const pg = e.J[6].plonge; if (!demo && vue === 'gb' && pg && trait.id === null && (joy.id !== null || touches.size) && Math.hypot(C.mx, C.mz) > .15) C.main = {x: -pg.x0 + C.mx * 2.3, y: Math.max(.1, Math.min(2.7, 1.15 - C.mz * 1.5))}; }
      const K = demo ? cmdDemo(dt * lent, dt) : C;
      const sg = !demo && vue === 'gb';   // en mode gardien, le stick est à la parade : mon défenseur ne bouge plus avec lui   // démo d'un tuto : l'ordinateur tient le joystick et les boutons
      // Pas fixes (socle du mode joueur à deux, 2 déc. 2026) : le match avance toujours de 120 pas par seconde réelle, quel que soit le téléphone ;
      // au ralenti, chaque pas fait simplement avancer moins de temps de jeu. 12 pas au plus par image (onglet resté caché).
      if (NET) {   // à deux : mes commandes partent, l'état montré revient (mes commandes tout de suite, les siennes devinées puis corrigées)
        e = NET.image(dt, {dessin, mx: sg ? 0 : K.mx || 0, mz: sg ? 0 : K.mz || 0, a: !!K.a, b: !!K.b, ax: K.mx || 0, ay: -(K.mz || 0), tir: C.tir, course: C.course, courses: C.courses, chg: C.chg, passer: C.passer, gardien: true, main: vue === 'gb' ? C.main : null}); C.tir = null; C.course = null; C.courses = C.chg = null; C.passer = false;
        const I = NET.info, dit = I.ecart >= 0 ? 'Les deux appareils ne montrent plus le même match (écart au pas ' + I.ecart + ')' : I.parti ? 'Ton adversaire est parti : l’ordinateur le remplace' : I.attente ? 'Connexion avec l’adversaire…' : '';
        if (dit !== netDit) { netDit = dit; if (dit || !aideVue) miniAide(dit); }
      } else accPas = Math.min(accPas + dt, M.TICK * 12);
      while (!NET && accPas >= M.TICK) { accPas -= M.TICK; M.avancer(e, [{sansTir, dessin, mx: sg ? 0 : K.mx || 0, mz: sg ? 0 : K.mz || 0, a: !!K.a && !(sansTir && moi.air), b: !!K.b, ax: K.mx || 0, ay: -(K.mz || 0), tir: C.tir, course: C.course, courses: C.courses, chg: C.chg, passer: C.passer, demo: !!demo, gardien: !sansGb, main: vue === 'gb' ? C.main : null}]); C.tir = null; C.course = null; C.courses = C.chg = null; C.passer = false; }
      for (const k of ['a', 'b']) { if (C[k]) vuBtn[k]++; if (relBtn[k] && vuBtn[k] > 0) { C[k] = false; relBtn[k] = false; } }
      noter(); evenements();
      // tuto : le geste est fait, son résultat reste à l'écran (le tir va au bout, le but est annoncé…), puis « Réussi ! » ; après la démo : à moi
      if (TU && okT && !fini) { if (e.phase === 'pause' && !pauseT) pauseT = tReel; const vol = e.tir && !e.tir.fini && !e.b.libre;
        if ((tReel - okT > 2.4 && !vol && !pauseT) || (pauseT && tReel - pauseT > .9) || tReel - okT > 4.5) { if (demo) { mode = 'jeu'; nouveau(); } else reussi(); } }
      else if (demo && (demo.fini > 2.5 || e.t > 30)) { mode = 'jeu'; nouveau(); }   // la démo n'a pas abouti : à moi
      if (e.t - tScore > .25 || e.t < tScore) { tScore = e.t; majScore(); majBanc(); if (aideVue && e.t - aideVue > 2.5) { miniAide(''); aideVue = 0; } if (!aideVue && e.t > 9 && e.t < 9.4) miniAide(''); }
    }
    // Après un but (demande de Maël, 4 déc. 2026 : célébration et ralenti, « la possibilité de les passer comme dans FUT ») : 1,6 s sur le buteur
    // qui fête son but, puis le but rejoué à demi-vitesse depuis le côté du but (les copies du match gardées par noter) ; « Passer » : la
    // commande passer, que le moteur applique (à deux : quand les deux joueurs l'ont demandé)
    if (cele && !fini) { const dc = tReel - cele.t0, bu = e.J[cele.de], versBut = cele.f === 0 ? -1 : 1, R0 = cele.ral;
      if (dc < 1.6 || !R0) { camRep = {x: bu.x * .7, y: 3.3, z: bu.z + versBut * 4.6, cx: bu.x, cy: 1.3, cz: bu.z, fov: 42};   /* de haut : par-dessus les défenseurs restés devant lui */ z.classList.remove('m7-ralenti'); montrer(dt); }
      else { const t0 = Math.max(R0[0].t, cele.tBut - 1.5), tr = Math.min(R0[R0.length - 1].t, t0 + (dc - 1.6) * .5); let k = 0; while (k < R0.length - 2 && R0[k + 1].t <= tr) k++;
        const vrai = e, pa = porAvant, zb = cele.f === 0 ? 0 : 40, cote = (e.but?.x || 0) >= 0 ? 1 : -1;
        if (!z.classList.contains('m7-ralenti')) { z.classList.add('m7-ralenti'); celeEl.querySelector('b').textContent = 'Ralenti'; }
        e = entre(R0[k], R0[k + 1], tr); camRep = {x: -cote * 6.5 * (cele.f === 0 ? 1 : -1), y: 2.4, z: zb - versBut * 11, cx: e.b.x * .5, cy: 1.2, cz: zb - versBut * 4, fov: S.w > S.h ? 40 : 62};   /* écran étroit : champ large, pour voir le tireur et le but */
        const v0 = vue; vue = ''; montrer(dt); vue = v0; e = vrai; porAvant = pa; }
    } else montrer(dt);
    MJ.raf = requestAnimationFrame(boucle);
  };
  MJ.raf = requestAnimationFrame(boucle);
}
