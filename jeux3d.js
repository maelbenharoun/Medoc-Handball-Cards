// Mini-jeux en vraie 3D (three.js, chargé seulement à l'ouverture d'un mini-jeu).
// Personnages : avatar libre Microsoft Rocketbox (licence MIT, voir modeles/LICENCE-rocketbox.txt), maillots repeints
// d'après les photos du club (scripts/modeles3d/). Animations de course et de repos du même projet ; les gestes de
// handball (bras armé, tir, parades, contre, saut) sont des poses calculées sur le squelette (POSES plus bas).
// Le serveur décide toujours du résultat (mini_jouer) : ce fichier ne fait que montrer et mesurer le geste.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const V = '31';
const DOSSIER = new URL('./modeles/', import.meta.url);
const fichier = f => new URL(f + (globalThis.MHC_SANS_VERSION ? '' : '?v=' + V), DOSSIER).href;   // duel-test.html : adresses sans « ?v= »
let A = null;            // fonctions du jeu (app.js) : MJ, miniAide, miniEnvoyer, miniFin, fermerMini, toast, vibrer, moinsAnim, Compte
export function init(api) { A = api; }

// ── chargement : modèle, textures (une par tenue) ─────────────────────────────────────────────────────────────────
const KITS = ['medoc', 'adv', 'gb-medoc', 'gb-adv'];
let ressources = null;
function charger() {
  return ressources ||= (async () => {
    const tl = new THREE.TextureLoader();
    const tex = (f, couleur = true) => tl.loadAsync(fichier(f)).then(t => { if (couleur) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
    const [g, tete, teteN, corpsN, corpsNgb, ...kits] = await Promise.all([globalThis.MHC_MODELE ? new GLTFLoader().parseAsync(globalThis.MHC_MODELE, '') : new GLTFLoader().loadAsync(fichier('joueur.glb')),   // MHC_MODELE : duel-test.html
      tex('tete.jpg'), tex('tete-n.jpg', false), tex('corps-n.jpg', false), tex('corps-n-gb.jpg', false), ...KITS.map(k => tex(`corps-${k}.jpg`))]);
    const matTete = new THREE.MeshStandardMaterial({map: tete, normalMap: teteN, roughness: .62});
    const mat = Object.fromEntries(KITS.map((k, i) => [k, new THREE.MeshStandardMaterial({map: kits[i], normalMap: k.startsWith('gb') ? corpsNgb : corpsN, roughness: .86})]));
    return {g, matTete, mat, jogging: null};
  })().catch(e => { ressources = null; throw e; });
}

// Bas de jogging des gardiens : chaque sommet de la jambe est posé sur une ellipse qui va du bas du short à la cheville
// (un tube lisse, sans le genou ni le revers des chaussettes du modèle). Maillage en cm, vertical = z local.
const lin = (y, a, va, b, vb) => va + (vb - va) * Math.min(1, Math.max(0, (y - a) / (b - a)));
function jogging(geo) {
  geo = geo.clone(); const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), yl = p.getY(i), y = p.getZ(i);
    if (y > 66 || y < 8 || Math.abs(x) > 26 || Math.abs(x) < 1) continue;
    const cx = Math.sign(x) * (12.9 - .044 * y), cz = .5 - .05 * y;
    const hx = y < 30 ? lin(y, 10, 5.4, 30, 7) : lin(y, 30, 7, 60, 8.4), hz = y < 30 ? lin(y, 10, 6.2, 30, 7.4) : lin(y, 30, 7.4, 60, 9.9);
    const dx = x - cx, dz = yl - cz, e = Math.hypot(dx / hx, dz / hz), poids = lin(y, 8, 0, 12, 1) * lin(y, 66, 0, 59, 1);
    if (e < .05) continue;
    const k = 1 + (1 / e - 1) * poids;
    p.setXYZ(i, cx + dx * k, cz + dz * k, y);
    if (Math.abs(k - 1) > .02) { const nx = dx / (hx * hx), nz = dz / (hz * hz), l = Math.hypot(nx, nz); n.setXYZ(i, nx / l, nz / l, 0); }
  }
  return geo;
}

// ── poses : rotations d'os autour d'axes du repère du joueur (X = sa gauche, Y = haut, Z = devant) ─────────────
const qa = new THREE.Quaternion(), qp = new THREE.Quaternion(), qr = new THREE.Quaternion(), ax = new THREE.Vector3(), qm = new THREE.Quaternion();
const AXES = {x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1)};
function tourner(perso, os, axe, deg) {
  if (axe === 'lx') { os.rotateX(deg * Math.PI / 180); os.updateMatrixWorld(true); return; }   // autour de l'os lui-même (poignet)
  perso.getWorldQuaternion(qr); ax.copy(AXES[axe]).applyQuaternion(qr);
  os.parent.getWorldQuaternion(qp);
  qa.setFromAxisAngle(ax, deg * Math.PI / 180);
  qm.copy(qp).invert().multiply(qa).multiply(qp);
  os.quaternion.premultiply(qm);
  os.updateMatrixWorld(true);
}
const B = n => 'Bip01_' + n;
// parades de handball (on reste debout : bras tendus vers le ballon, jambe qui part sur le côté pour les tirs bas),
// écrites pour le côté droit du gardien ; l'autre côté est le miroir
const POSES = {
  pret: [[B('L_Thigh'), 'z', 12], [B('R_Thigh'), 'z', -12], [B('L_Thigh'), 'x', -8], [B('R_Thigh'), 'x', -8], [B('L_Calf'), 'x', 14], [B('R_Calf'), 'x', 14],
    [B('R_UpperArm'), 'z', -95], [B('R_Forearm'), 'z', -80], [B('L_UpperArm'), 'z', 95], [B('L_Forearm'), 'z', 80], [B('R_Hand'), 'lx', 90], [B('L_Hand'), 'lx', -90]],
  paradeHaut: [[B('Spine'), 'z', 10], [B('R_UpperArm'), 'z', -160], [B('R_Forearm'), 'z', -5], [B('L_UpperArm'), 'z', 185], [B('L_Forearm'), 'z', 5],
    [B('R_Thigh'), 'z', -32], [B('R_Thigh'), 'x', -25], [B('R_Calf'), 'x', 40], [B('L_Thigh'), 'x', -8], [B('L_Calf'), 'x', 14], [B('R_Hand'), 'lx', 90], [B('L_Hand'), 'lx', -90]],
  paradeMilieu: [[B('Spine'), 'z', 12], [B('R_UpperArm'), 'z', -105], [B('R_Forearm'), 'z', -10], [B('L_UpperArm'), 'z', 150], [B('L_Forearm'), 'z', 15],
    [B('R_Thigh'), 'z', -50], [B('R_Calf'), 'x', 12], [B('L_Thigh'), 'x', -15], [B('L_Calf'), 'x', 28], [B('R_Hand'), 'lx', 90], [B('L_Hand'), 'lx', -90]],
  paradeBas: [[B('Spine'), 'z', 20], [B('R_UpperArm'), 'z', -38], [B('R_Forearm'), 'z', -8], [B('L_UpperArm'), 'z', 125], [B('L_Forearm'), 'z', 25],
    [B('R_Thigh'), 'z', -72], [B('R_Calf'), 'x', 4], [B('L_Thigh'), 'x', -28], [B('L_Calf'), 'x', 50], [B('R_Hand'), 'lx', 90], [B('L_Hand'), 'lx', -90]],
  paradeHautCentre: [[B('R_UpperArm'), 'z', -168], [B('L_UpperArm'), 'z', 168], [B('R_Thigh'), 'x', -20], [B('R_Calf'), 'x', 35], [B('L_Thigh'), 'x', -10], [B('L_Calf'), 'x', 15], [B('R_Hand'), 'lx', 90], [B('L_Hand'), 'lx', -90]],
  paradeBasCentre: [[B('R_UpperArm'), 'z', -30], [B('L_UpperArm'), 'z', 30], [B('R_Forearm'), 'x', -25], [B('L_Forearm'), 'x', -25],
    [B('L_Thigh'), 'z', 8], [B('R_Thigh'), 'z', -8], [B('R_Thigh'), 'x', -20], [B('R_Calf'), 'x', 35], [B('L_Thigh'), 'x', -20], [B('L_Calf'), 'x', 35], [B('Spine'), 'x', 14]],
  // jet de 7 m (photos envoyées par Maël, 23 nov. 2026) : buste droit (pas penché comme pour une feinte), jambe gauche devant
  // juste derrière la ligne, épaule et pied droits loin derrière pour « ouvrir le geste » ; appui7m = hanches et jambes (posée la
  // première : elle tourne tout le haut du corps), bras7m = épaules, tête vers le but, bras armé (coude à hauteur d'épaule, ballon
  // derrière la tête au niveau de l'oreille) et l'autre bras tendu vers le but
  appui7m: [[B('Spine'), 'y', -30], [B('L_Thigh'), 'x', -32], [B('L_Calf'), 'x', 30], [B('R_Thigh'), 'x', 30], [B('R_Calf'), 'x', 6]],
  bras7m: [[B('Spine1'), 'y', -25], [B('Neck'), 'y', 22], [B('Head'), 'y', 30],
    [B('R_Forearm'), 'x', -95], [B('R_UpperArm'), 'z', -90], [B('R_UpperArm'), 'x', -90], [B('R_UpperArm'), 'z', -14],
    [B('R_UpperArm'), 'y', -50],
    [B('L_UpperArm'), 'z', 48], [B('L_UpperArm'), 'x', -45], [B('L_Forearm'), 'x', -10]],
  arme: [[B('Spine1'), 'y', 25], [B('R_UpperArm'), 'z', -105], [B('R_UpperArm'), 'y', -40], [B('R_Forearm'), 'z', -95], [B('L_UpperArm'), 'z', 45], [B('L_UpperArm'), 'x', -40], [B('L_Forearm'), 'x', -50]],
  tir: [[B('Spine1'), 'y', -20], [B('Spine1'), 'x', 15], [B('R_UpperArm'), 'z', -120], [B('R_UpperArm'), 'y', 45], [B('R_Forearm'), 'z', -15], [B('L_UpperArm'), 'z', 25]],
  contre: [[B('R_UpperArm'), 'z', -165], [B('L_UpperArm'), 'z', 165], [B('R_Forearm'), 'z', -5], [B('L_Forearm'), 'z', 5], [B('R_Hand'), 'lx', 90], [B('L_Hand'), 'lx', -90]],
  dribble: [[B('R_UpperArm'), 'z', -18], [B('R_UpperArm'), 'x', -30], [B('R_Forearm'), 'x', -55]],
  defense: [[B('R_UpperArm'), 'z', -55], [B('L_UpperArm'), 'z', 55], [B('R_Forearm'), 'x', -60], [B('L_Forearm'), 'x', -60], [B('L_Thigh'), 'z', 10], [B('R_Thigh'), 'z', -10],
    [B('L_Thigh'), 'x', -14], [B('R_Thigh'), 'x', -14], [B('L_Calf'), 'x', 24], [B('R_Calf'), 'x', 24]],
  saut: [[B('L_Thigh'), 'x', -70], [B('L_Calf'), 'x', 95], [B('R_Thigh'), 'x', -20], [B('R_Calf'), 'x', 30]],
  porte: [[B('R_UpperArm'), 'x', -30], [B('R_Forearm'), 'x', -70]],
  passe: [[B('Spine1'), 'y', 20], [B('R_UpperArm'), 'z', -70], [B('R_UpperArm'), 'x', -55], [B('R_Forearm'), 'x', -20]],
  joie: [[B('R_UpperArm'), 'z', -150], [B('L_UpperArm'), 'z', 150], [B('R_Forearm'), 'z', -40], [B('L_Forearm'), 'z', 40]],
};
function poser(perso, nom, w, miroir) {
  for (let [n, a, d] of POSES[nom] || []) {
    if (miroir) { n = n.replace(/_R_|_L_/, m => m === '_R_' ? '_L_' : '_R_'); if (a !== 'x') d = -d; }
    const os = perso.getObjectByName(n); if (os) tourner(perso, os, a, d * w);
  }
}

// ── un joueur : modèle cloné, tenue, animations, poses mélangées ─────────────────────────────────────────────────
const vt = new THREE.Vector3();
// vitesse au sol (m/s) des clips de course à vitesse ×1 : les jambes suivent la vitesse réelle
const FOULEE = {course: 6.5, trot: 3.4};
class Joueur {
  constructor(R, kit) {
    this.g = new THREE.Group();
    this.o = SkeletonUtils.clone(R.g.scene); this.g.add(this.o);
    this.o.traverse(n => {
      if (!n.isMesh) return;
      n.castShadow = true; n.frustumCulled = false;
      const tete = n.material.name === 'tete';
      if (!tete && kit.startsWith('gb')) n.geometry = (R.jogging ||= jogging(n.geometry));
      n.material = tete ? R.matTete : R.mat[kit];
    });
    this.mixer = new THREE.AnimationMixer(this.o);
    this.actions = Object.fromEntries(R.g.animations.map(c => [c.name, this.mixer.clipAction(c)]));
    this.os = {mainD: this.o.getObjectByName(B('R_Hand')), mainG: this.o.getObjectByName(B('L_Hand')), piedG: this.o.getObjectByName(B('L_Toe0')), piedD: this.o.getObjectByName(B('R_Toe0')),
      tete: this.o.getObjectByName(B('Head')), cou: this.o.getObjectByName(B('Neck')), dos: this.o.getObjectByName(B('Spine1')), bassin: this.o.getObjectByName(B('Spine'))};
    this.poses = {}; this.ancre = false; this.anim = null;
    // fluidité (demande de Maël : « on dirait un jeu des années 2000 ») : vitesse mesurée, cap qui tourne en douceur, poses qui
    // se mélangent, corps penché selon la course et les virages, tête qui suit le ballon
    this.vit = new THREE.Vector3(); this.pp = null; this.capCible = null; this.lacet = 0; this.penche = {av: 0, cote: 0}; this.teteAng = {y: 0, x: 0};
    this.cibleTete = null; this.frais = true;
    this.jouer('repos', 0); this.mixer.update(Math.random() * 3);
  }
  jouer(nom, fondu = .2, vitesse = 1) {
    const a = this.actions[nom]; a.timeScale = vitesse; this.vitesseClip = vitesse;
    if (this.anim === a) return;
    const avant = this.anim;
    a.reset().play();
    // de la course au trot (ou l'inverse) : même moment de la foulée, sinon le joueur fait un pas de trop ; fondu jamais trop sec
    if (avant && FOULEE[nom] && FOULEE[avant.getClip().name]) a.time = (avant.time / avant.getClip().duration) * a.getClip().duration;
    if (avant && fondu > 0) a.crossFadeFrom(avant, Math.max(fondu, .18), false); else if (avant) avant.stop();
    this.anim = a;
  }
  // une pose (geste de handball) : son poids rejoint la valeur demandée en douceur (pas de saut d'une image à l'autre)
  pose(nom, w, miroir = false) {
    const p = this.poses[nom] || (w > 0 ? (this.poses[nom] = {w: this.frais ? Math.min(1, w) : 0, cible: 0, miroir}) : null);
    if (!p) return;
    p.cible = Math.max(0, Math.min(1, w)); p.miroir = miroir;
  }
  sansPoses() { this.poses = {}; this.frais = true; }
  mettre(x, y, z, cap) {
    const p = this.g.position;
    if (this.pp && Math.hypot(x - p.x, z - p.z) > 2.5) this.pp = null;   // déplacé d'un coup (nouvel essai) : pas une vraie course
    p.set(x, y, z);
    if (cap !== undefined) { this.g.rotation.y = cap; this.capCible = null; }
  }
  // se tourner vers un point du sol : le cap y va en douceur (un vrai joueur ne pivote pas d'un coup)
  regarder(x, z) { const dx = x - this.g.position.x, dz = z - this.g.position.z; if (Math.hypot(dx, dz) > .05) this.capCible = Math.atan2(dx, dz); }
  maj(dt) {
    const k = (tau) => 1 - Math.exp(-dt / tau), p = this.g.position;
    // vitesse au sol, lissée
    if (this.pp && dt > 0) { this.vit.x += ((p.x - this.pp.x) / dt - this.vit.x) * k(.12); this.vit.z += ((p.z - this.pp.z) / dt - this.vit.z) * k(.12); }
    else this.vit.set(0, 0, 0);
    (this.pp ||= new THREE.Vector3()).copy(p);
    const v = Math.hypot(this.vit.x, this.vit.z);
    // cap : rotation douce vers la cible, plus vive en courant ; on garde la vitesse de rotation pour pencher dans les virages
    let rot = 0;
    if (this.capCible !== null && !this.frais) {
      let d = this.capCible - this.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
      const pas = d * k(v > 2 ? .09 : .14); this.g.rotation.y += pas; rot = dt > 0 ? pas / dt : 0;
    } else if (this.capCible !== null) { this.g.rotation.y = this.capCible; }
    // jambes calées sur la vitesse réelle : pas de patinage
    const nom = this.anim?.getClip().name;
    if (FOULEE[nom] && v > .4) this.anim.timeScale += (Math.max(.6, Math.min(1.7, v / FOULEE[nom])) - this.anim.timeScale) * k(.15);
    this.mixer.update(dt);
    this.o.position.y = 0;
    this.g.updateMatrixWorld(true);
    // poses : poids lissés (≈ 60 ms), retirées quand elles sont revenues à zéro
    for (const [n, q] of Object.entries(this.poses)) {
      q.w += (q.cible - q.w) * (this.frais ? 1 : k(.06));
      if (q.cible === 0 && q.w < .004) { delete this.poses[n]; continue; }
      poser(this.o, n, q.w, q.miroir);
    }
    // corps penché : en avant selon la vitesse, vers l'intérieur dans les virages (comme un vrai coureur)
    const cap0 = this.g.rotation.y, vAvant = this.vit.x * Math.sin(cap0) + this.vit.z * Math.cos(cap0);   // vitesse vers l'avant seulement
    const av = Math.max(-3, Math.min(9, vAvant * 1.4)), cote = Math.max(-11, Math.min(11, -rot * v * 2.2));
    this.penche.av += (av - this.penche.av) * k(.2); this.penche.cote += (cote - this.penche.cote) * k(.15);
    if (this.os.bassin && (Math.abs(this.penche.av) > .2 || Math.abs(this.penche.cote) > .2)) {
      tourner(this.o, this.os.bassin, 'x', this.penche.av * .5); tourner(this.o, this.os.dos, 'x', this.penche.av * .5);
      tourner(this.o, this.os.bassin, 'z', this.penche.cote * .6); tourner(this.o, this.os.dos, 'z', this.penche.cote * .4);
    }
    // tête : suit le ballon (ou un point), sans se dévisser (±65° de côté, ±30° en hauteur), le cou en prend une part
    let ty = 0, tx = 0;
    if (this.cibleTete?.visible !== false && this.cibleTete && this.os.tete) {
      const c = this.cibleTete.position || this.cibleTete, t = this.os.tete.getWorldPosition(vt);
      const dx = c.x - t.x, dy = c.y - t.y, dz = c.z - t.z, cap = this.g.rotation.y, porte = Math.hypot(dx, dy, dz) < 1.1;   // ballon en main : il regarde devant
      const lx = dx * Math.cos(cap) - dz * Math.sin(cap), lz = dx * Math.sin(cap) + dz * Math.cos(cap);
      if (lz > -.5 && !porte) { ty = Math.max(-65, Math.min(65, Math.atan2(lx, Math.max(.2, lz)) * 180 / Math.PI)); tx = Math.max(-30, Math.min(30, -Math.atan2(dy, Math.hypot(lx, lz)) * 180 / Math.PI)); }
    }
    this.teteAng.y += (ty - this.teteAng.y) * k(.12); this.teteAng.x += (tx - this.teteAng.x) * k(.12);
    if (this.os.tete && (Math.abs(this.teteAng.y) > .3 || Math.abs(this.teteAng.x) > .3)) {
      tourner(this.o, this.os.cou, 'y', this.teteAng.y * .35); tourner(this.o, this.os.tete, 'y', this.teteAng.y * .65);
      tourner(this.o, this.os.cou, 'x', this.teteAng.x * .4); tourner(this.o, this.os.tete, 'x', this.teteAng.x * .6);
    }
    this.frais = false;
    if (this.ancre) {   // pieds au sol malgré les genoux pliés
      const bas = Math.min(this.os.piedG.getWorldPosition(vt).y, this.os.piedD.getWorldPosition(vt).y) - this.g.position.y;
      this.o.position.y = .035 - bas;
    }
  }
  mainProche(p) { const d = this.main('D'), g = this.main('G'); return d.distanceTo(p) < g.distanceTo(p) ? d : g; }
  // position du ballon dans la main : posé dans la paume, devant la main (côté où regarde le joueur), pas au centre de la main
  // (sinon, vu de derrière, le ballon passe devant les doigts : remarque de Maël)
  main(cote = 'D') {
    const c = this.g.rotation.y;
    return this.os['main' + cote].getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(Math.sin(c) * .1, .03, Math.cos(c) * .1));
  }
}

// ── la salle, aux dimensions officielles (règles IHF) ─────────────────────────────────────────────────────────────
// Terrain 40 × 20 m, zone de sécurité 1 m le long des touches et 2 m derrière les lignes de but. Lignes de 5 cm (8 cm
// pour la ligne de but entre les poteaux), dessinées en vrai relief sur le sol (nettes de près comme de loin) :
// zone des 6 m (quarts de cercle de 6 m autour de l'arrière intérieur des poteaux, reliés par 3 m de droite),
// 9 m en traits de 15 cm espacés de 15 cm, 7 m (1 m), limite du gardien à 4 m (15 cm), ligne médiane, zones des
// remplaçants (15 cm à 4,50 m de la ligne médiane). Buts 3 × 2 m (intérieur), poteaux carrés de 8 cm à bandes de
// 20 cm, coins de 28 cm ; filet 1 m de profondeur en bas, 80 cm en haut. Salle omnisports : sol synthétique brillant,
// tracé de basket discret comme dans les gymnases, gradins avec public, bancs, table de marque, tableau d'affichage.
function toile(w, h, dessin) { const c = document.createElement('canvas'); c.width = w; c.height = h; dessin(c.getContext('2d'), w, h); return c; }
function texGrain(base, ampl = 10) {   // grain fin du revêtement synthétique
  const c = toile(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const im = g.getImageData(0, 0, w, h), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const k = (Math.random() - .5) * ampl; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
    g.putImageData(im, 0, 0);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function texTexte(w, h, dessin) { const t = new THREE.CanvasTexture(toile(w, h, dessin)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function texPanneau() {
  const t = texTexte(1024, 64, (g, w, h) => {
    g.fillStyle = '#0f1a30'; g.fillRect(0, 0, w, h);
    g.font = '800 36px system-ui, sans-serif'; g.textBaseline = 'middle';
    const txt = ['MÉDOC HANDBALL', 'ALLEZ MÉDOC !', 'MÉDOC HAND CARDS'];
    let x = 10; for (let i = 0; x < w; i++) { g.fillStyle = i % 2 ? '#ffd257' : '#ffffff'; const s = txt[i % 3] + '   •   '; g.fillText(s, x, h / 2); x += g.measureText(s).width; }
  });
  t.wrapS = THREE.RepeatWrapping; return t;
}
// bandes des poteaux : coin de 28 cm (rouge) puis bandes de 20 cm alternées
function texBandes(longueur, coins) {
  const px = 50, n = Math.round(longueur * px);
  const t = texTexte(4, n, (g) => {
    g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, 4, n);
    g.fillStyle = '#d3312a';
    const coin = .28 * px; g.fillRect(0, 0, 4, coin); if (coins === 2) g.fillRect(0, n - coin, 4, coin);
    for (let y = coin + .2 * px, k = 0; y < n - (coins === 2 ? coin : 0) - 1; y += .2 * px, k++) if (k % 2 === 0) g.fillRect(0, y, 4, .2 * px);
  });
  return t;
}
function texFilet() {
  const t = texTexte(64, 64, (g) => { g.strokeStyle = 'rgba(255, 255, 255, .9)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(32, 0); g.lineTo(32, 64); g.moveTo(0, 32); g.lineTo(64, 32); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 2.6, 0, 7); g.fill(); });   // mailles de 10 cm, avec leurs nœuds
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function texBallon() {
  return texTexte(256, 128, (g, w, h) => {
    g.fillStyle = '#f2cf3b'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1f4f9a'; g.lineWidth = 14;
    for (let i = 0; i < 4; i++) { g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, h / 2 + Math.sin(x / w * Math.PI * 4 + i * 1.6) * h * .32); g.stroke(); }
    g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, h / 2 + Math.cos(x / w * Math.PI * 2) * h * .4); g.stroke();
  });
}

class But {
  // sens = 1 : but en z = 0, filet vers les z négatifs ; sens = -1 : but en z = 40
  constructor(sc, z0, sens) {
    this.z0 = z0; this.sens = sens;
    const g = new THREE.Group(); g.position.z = z0; if (sens < 0) g.rotation.y = Math.PI; sc.add(g);
    const matP = new THREE.MeshStandardMaterial({map: texBandes(2.08, 1), roughness: .35, metalness: .1});
    const tb = texBandes(3.16, 2); tb.center.set(.5, .5); tb.rotation = Math.PI / 2;
    const matT = new THREE.MeshStandardMaterial({map: tb, roughness: .35, metalness: .1});
    for (const x of [-1.54, 1.54]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.08, 2.08, .08), matP); p.position.set(x, 1.04, -.04); p.castShadow = true; g.add(p); }
    const t = new THREE.Mesh(new THREE.BoxGeometry(3.16, .08, .08), matT); t.position.set(0, 2.04, -.04); t.castShadow = true; g.add(t);
    // cadre arrière qui tient le filet (tubes gris au sol et en haut)
    const matC = new THREE.MeshStandardMaterial({color: '#8d939b', roughness: .4, metalness: .6});
    for (const x of [-1.5, 1.5]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, 1), matC); b.rotation.x = Math.PI / 2; b.position.set(x, .02, -.5); g.add(b); }
    const bas = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, 3), matC); bas.rotation.z = Math.PI / 2; bas.position.set(0, .02, -1); g.add(bas);
    // filet : fond (déformable), côtés, dessus
    const fil = texFilet(), mat = new THREE.MeshStandardMaterial({alphaMap: fil, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false, color: '#f2f4f7', roughness: .9});
    const plan = (rx, ry) => { const m = mat.clone(); m.alphaMap = fil.clone(); m.alphaMap.repeat.set(rx, ry); m.alphaMap.needsUpdate = true; return m; };
    this.fond = new THREE.Mesh(new THREE.PlaneGeometry(3, 2, 18, 12), plan(30, 20)); this.fond.position.set(0, 1, -1); g.add(this.fond);
    // le fond penche (1 m en bas, 80 cm en haut) et pend un peu
    const pf = this.fond.geometry.attributes.position;
    for (let i = 0; i < pf.count; i++) { const x = pf.getX(i), y = pf.getY(i) + 1; pf.setZ(i, .2 * y / 2 - .05 * Math.sin(Math.PI * (x + 1.5) / 3) * Math.sin(Math.PI * y / 2)); }
    this.base = Float32Array.from(pf.array);
    const cote = x => { const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute([x, 0, 0, x, 0, -1, x, 2, -.8, x, 2, 0], 3));
      ge.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, .8, 1, 0, 1], 2)); ge.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
      ge.setIndex([0, 1, 2, 0, 2, 3]); return new THREE.Mesh(ge, plan(10, 20)); };
    g.add(cote(-1.5), cote(1.5));
    const dessus = new THREE.Mesh(new THREE.PlaneGeometry(3, .8), plan(30, 8)); dessus.rotation.x = -Math.PI / 2; dessus.position.set(0, 2, -.4); g.add(dessus);
    this.g = g; this.bosseT = -1; this.bx = this.by = 0;
  }
  bosse(x, y) { this.bx = this.sens > 0 ? x : -x; this.by = y; this.bosseT = 0; }
  maj(dt) {
    if (this.bosseT < 0) return;
    this.bosseT += dt; const p = this.fond.geometry.attributes.position, a = Math.max(0, Math.sin(Math.min(1, this.bosseT / .5) * Math.PI)) * .45;
    for (let i = 0; i < p.count; i++) { const x = this.base[i * 3], y = this.base[i * 3 + 1] + 1, d = Math.hypot(x - this.bx, y - this.by); p.setZ(i, this.base[i * 3 + 2] - a * Math.exp(-d * d / .5)); }
    p.needsUpdate = true;
    if (this.bosseT > .55) { this.bosseT = -1; for (let i = 0; i < p.count; i++) p.setZ(i, this.base[i * 3 + 2]); }
  }
}

// lignes au sol : bandes fines (droites) et anneaux (arcs), posées juste au-dessus du revêtement
const SOL = {lignes: .004, zone: .002, terrain: .001};
function bande(grp, mat, x1, z1, x2, z2, l = .05, y = SOL.lignes) {
  const d = Math.hypot(x2 - x1, z2 - z1), m = new THREE.Mesh(new THREE.PlaneGeometry(d, l), mat);
  m.rotation.set(-Math.PI / 2, 0, -Math.atan2(z2 - z1, x2 - x1)); m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2); m.receiveShadow = true; grp.add(m); return m;
}
function arc(grp, mat, cx, cz, r, a0, a1, l = .05, y = SOL.lignes) {   // angles depuis +x vers +z
  const m = new THREE.Mesh(new THREE.RingGeometry(r - l, r, Math.max(6, Math.ceil(Math.abs(a1 - a0) * r * 6)), 1, a0, a1 - a0), mat);
  m.rotation.x = Math.PI / 2; m.position.set(cx, y, cz); m.receiveShadow = true; grp.add(m); return m;
}
function marquesDeBut(grp, matL, matZ) {   // demi-terrain vu depuis le but en z = 0 (le terrain est du côté des z positifs)
  const s = new THREE.Shape();
  s.moveTo(-7.5, 0); s.absarc(-1.5, 0, 6, Math.PI, Math.PI / 2, true); s.lineTo(1.5, 6); s.absarc(1.5, 0, 6, Math.PI / 2, 0, true); s.lineTo(-7.5, 0);
  const zone = new THREE.Mesh(new THREE.ShapeGeometry(s, 32), matZ); zone.rotation.x = Math.PI / 2; zone.position.y = SOL.zone; zone.receiveShadow = true; grp.add(zone);
  arc(grp, matL, 1.5, 0, 6, 0, Math.PI / 2); arc(grp, matL, -1.5, 0, 6, Math.PI / 2, Math.PI); bande(grp, matL, -1.5, 5.975, 1.5, 5.975);
  // 9 m : traits de 15 cm, espaces de 15 cm, arrêtés à la ligne de touche
  const a9 = Math.acos(8.5 / 9), pas = .3 / 9, trait = .15 / 9;
  for (let a = a9; a < Math.PI / 2 - trait; a += pas) { arc(grp, matL, 1.5, 0, 9, a, a + trait); arc(grp, matL, -1.5, 0, 9, Math.PI - a - trait, Math.PI - a); }
  for (let x = -1.5 + .075; x < 1.5; x += .3) bande(grp, matL, x - .075, 8.975, Math.min(1.5, x + .075), 8.975);
  bande(grp, matL, -.5, 6.975, .5, 6.975);                 // 7 m
  bande(grp, matL, -.075, 3.975, .075, 3.975);             // limite du gardien (4 m)
  bande(grp, matL, -1.5, .04, 1.5, .04, .08);              // ligne de but entre les poteaux : 8 cm
}

// tout le décor fixe (lignes, tribune, murs, plafond…) fusionné par matériau : quelques dizaines d'appels de dessin au lieu de centaines
function fusionnerFixes(sc) {
  sc.updateMatrixWorld(true);
  const parMat = new Map();
  sc.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) { const l = parMat.get(o.material) || []; l.push(o); parMat.set(o.material, l); } });
  for (const [mat, liste] of parMat) {
    if (liste.length < 2) continue;
    const geos = liste.map(m => { const g = m.geometry.index ? m.geometry : null; return g && g.clone().applyMatrix4(m.matrixWorld); });
    if (geos.some(g => !g)) continue;
    const geo = mergeGeometries(geos); if (!geo) continue;
    const m = new THREE.Mesh(geo, mat); m.castShadow = liste.some(x => x.castShadow); m.receiveShadow = liste.some(x => x.receiveShadow);
    liste.forEach(x => x.removeFromParent()); sc.add(m);
  }
}

// vieux téléphones (demande de Maël, 24 nov. 2026 : « jouables même avec des vieux téléphones ») : la 3D est dessinée à la résolution
// de l'écran (pas ×2 ou ×3 : 4 à 9 fois moins de pixels), avec des ombres simples ; si les images arrivent encore trop lentement
// (moins de ~35 par seconde une fois la scène lancée), elle passe en mode léger (sans ombres, résolution réduite), retenu pour les
// parties suivantes (localStorage « mhc-3d »)
const LEGER = () => { try { return localStorage.getItem('mhc-3d') === 'leger'; } catch (e) { return false; } };
class Salle {
  constructor(R) {
    this.R = R; this.leger = LEGER(); this.mesure = [];
    const r = this.r = new THREE.WebGLRenderer({antialias: !this.leger, powerPreference: 'high-performance'});
    r.setPixelRatio(this.leger ? .75 : 1);
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .9;
    r.shadowMap.enabled = !this.leger; r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.className = 't3-gl';
    const sc = this.sc = new THREE.Scene(); sc.background = new THREE.Color('#151a21');
    // éclairage de salle : reflets doux venus de partout (environnement), un grand projecteur qui donne les ombres
    const pm = new THREE.PMREMGenerator(r); sc.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
    sc.environmentIntensity = .55;
    this.cam = new THREE.PerspectiveCamera(45, 1, .1, 160);
    sc.add(new THREE.HemisphereLight('#fff8ee', '#3c3a36', .7));
    const s = this.soleil = new THREE.DirectionalLight('#fffaf0', 2.1);
    s.castShadow = true; s.shadow.mapSize.set(1024, 1024); Object.assign(s.shadow.camera, {left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50});
    s.shadow.bias = -.0004; s.shadow.normalBias = .03; sc.add(s, s.target);
    const f = new THREE.DirectionalLight('#e4ecff', .45); f.position.set(-8, 10, -6); sc.add(f);
    // sol : zone de sécurité (1 m le long des touches, 2 m derrière les buts) et au-delà, puis le terrain bleu
    // revêtement satiné : un léger reflet des projecteurs, sans blanchir les couleurs du terrain
    const matSol = (couleur, rep, rough = .66) => { const m = new THREE.MeshStandardMaterial({map: texGrain(couleur), roughness: rough, metalness: 0, envMapIntensity: .12}); m.map.repeat.set(rep, rep); return m; };
    const plan = (w, h, mat, y, z = 20) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.rotation.x = -Math.PI / 2; m.position.set(0, y, z); m.receiveShadow = true; sc.add(m); return m; };
    plan(60, 90, matSol('#2a5246', 30, .78), -.03);                // tout autour (vert, comme beaucoup de salles), un peu dessous : pas de scintillement
    plan(20, 40, matSol('#245b9e', 20), SOL.terrain);              // terrain
    // lignes du handball (blanches) et, discrètes, celles du basket (comme dans un gymnase)
    const matL = new THREE.MeshStandardMaterial({color: '#f2f2ee', roughness: .5, envMapIntensity: .15, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2});
    const matZ = matSol('#cf6d2a', 6);                              // zones des 6 m
    matZ.polygonOffset = true; matZ.polygonOffsetFactor = -1; matZ.side = THREE.DoubleSide;
    const lignes = new THREE.Group(); sc.add(lignes);
    bande(lignes, matL, -9.975, 0, -9.975, 40); bande(lignes, matL, 9.975, 0, 9.975, 40);           // touches
    bande(lignes, matL, -10, .025, 10, .025); bande(lignes, matL, -10, 39.975, 10, 39.975);         // lignes de but (sorties)
    bande(lignes, matL, -10, 20, 10, 20);                                                            // médiane
    for (const z of [15.5, 24.5]) bande(lignes, matL, -10.15, z, -9.85, z);                          // zones des remplaçants
    const g0 = new THREE.Group(), g1 = new THREE.Group(); g1.position.z = 40; g1.rotation.y = Math.PI; lignes.add(g0, g1);
    marquesDeBut(g0, matL, matZ); marquesDeBut(g1, matL, matZ);
    const matB = new THREE.MeshStandardMaterial({color: '#e9c13b', roughness: .45, transparent: true, opacity: .55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2});
    const basket = new THREE.Group(); sc.add(basket);   // terrain de basket 28 × 15 m, plus fin
    bande(basket, matB, -7.5, 6, 7.5, 6, .04); bande(basket, matB, -7.5, 34, 7.5, 34, .04); bande(basket, matB, -7.5, 6, -7.5, 34, .04); bande(basket, matB, 7.5, 6, 7.5, 34, .04);
    arc(basket, matB, 0, 20, 1.8, 0, Math.PI * 2, .04);
    for (const [z0, s0] of [[6, 1], [34, -1]]) { const z = z0 + 1.575 * s0; arc(basket, matB, 0, z, 6.75, s0 > 0 ? .2 : Math.PI + .2, s0 > 0 ? Math.PI - .2 : Math.PI * 2 - .2, .04);
      bande(basket, matB, -2.45, z0, -2.45, z0 + 5.8 * s0, .04); bande(basket, matB, 2.45, z0, 2.45, z0 + 5.8 * s0, .04); bande(basket, matB, -2.45, z0 + 5.8 * s0, 2.45, z0 + 5.8 * s0, .04); }
    // panneaux publicitaires le long de la touche, côté tribune, et derrière le but du fond
    const pan = texPanneau(), matPan = n => { const m = new THREE.MeshStandardMaterial({map: pan.clone(), emissive: '#ffffff', emissiveIntensity: .35, roughness: .5}); m.emissiveMap = m.map; m.map.repeat.set(n, 1); m.map.needsUpdate = true; return m; };
    { const p = new THREE.Mesh(new THREE.BoxGeometry(.1, .9, 40), matPan(4)); p.position.set(11.6, .45, 20); p.castShadow = true; sc.add(p); }
    { const p = new THREE.Mesh(new THREE.BoxGeometry(20, .9, .1), matPan(2)); p.position.set(0, .45, 42.6); p.rotation.y = Math.PI; sc.add(p); }
    // tribune : 7 rangs, sièges bleus, public
    const matG = new THREE.MeshStandardMaterial({color: '#3a4049', roughness: .85}), matSiege = new THREE.MeshStandardMaterial({color: '#1d5b8f', roughness: .6});
    const sieges = [];
    for (let i = 0; i < 7; i++) {
      const x = 13 + i * .85, h = .45 * (i + 1);
      const m = new THREE.Mesh(new THREE.BoxGeometry(.85, h, 44), matG); m.position.set(x + .42, h / 2, 20); m.receiveShadow = true; sc.add(m);
      const sg = new THREE.Mesh(new THREE.BoxGeometry(.38, .12, 44), matSiege); sg.position.set(x + .3, h + .2, 20); sc.add(sg);
      for (let z = -1.6; z < 41.6; z += .55) if (Math.random() < .42) sieges.push([x + .32, h + .26, z + (Math.random() - .5) * .08]);
    }
    const corps = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.19, .42, 2, 6), new THREE.MeshStandardMaterial({roughness: .8}), sieges.length);
    const tetes = new THREE.InstancedMesh(new THREE.SphereGeometry(.105, 7, 5), new THREE.MeshStandardMaterial({roughness: .7}), sieges.length);
    const habits = ['#f4f4f4', '#1d5b8f', '#2b2f36', '#c8372d', '#ffd257', '#5c6b7a', '#e9e2d0', '#121417', '#3f7d5b'], peaux = ['#e8bf9a', '#c98f62', '#8a5a3b', '#f1d0b5', '#a8704a'];
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    sieges.forEach(([x, y, z], i) => {
      m4.makeTranslation(x, y + .32, z); corps.setMatrixAt(i, m4); corps.setColorAt(i, col.set(habits[Math.floor(Math.random() * habits.length)]));
      m4.makeTranslation(x - .02, y + .72, z); tetes.setMatrixAt(i, m4); tetes.setColorAt(i, col.set(peaux[Math.floor(Math.random() * peaux.length)]));
    });
    sc.add(corps, tetes);
    // côté bancs : deux bancs d'équipe et la table de marque
    const matBanc = new THREE.MeshStandardMaterial({color: '#20252c', roughness: .6}), matTable = new THREE.MeshStandardMaterial({color: '#e9ecef', roughness: .5});
    for (const [z0, z1] of [[12.5, 17.5], [22.5, 27.5]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(.5, .45, z1 - z0), matBanc); b.position.set(-11.6, .225, (z0 + z1) / 2); b.castShadow = true; sc.add(b);
      const dos = new THREE.Mesh(new THREE.BoxGeometry(.08, .5, z1 - z0), matBanc); dos.position.set(-11.85, .7, (z0 + z1) / 2); sc.add(dos);
    }
    { const tb = new THREE.Mesh(new THREE.BoxGeometry(.8, .75, 4), matTable); tb.position.set(-11.4, .375, 20); tb.castShadow = true; sc.add(tb); }
    // murs : bas bleu (protections) et haut clair à panneaux ; plafond sombre avec poutres et projecteurs
    const texMur = texTexte(512, 256, (g, w, h) => {
      g.fillStyle = '#c9ced4'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 32) { g.fillStyle = x % 64 ? '#c2c7cd' : '#ced3d9'; g.fillRect(x, 0, 32, h); }
      g.fillStyle = '#16365e'; g.fillRect(0, h * .78, w, h * .22); g.fillStyle = '#ffd257'; g.fillRect(0, h * .78, w, 3);
    });
    texMur.wrapS = THREE.RepeatWrapping;
    const mur = (w, x, z, ry) => { const t = texMur.clone(); t.repeat.set(w / 16, 1); t.needsUpdate = true;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 12), new THREE.MeshStandardMaterial({map: t, roughness: .9})); m.position.set(x, 6, z); m.rotation.y = ry; sc.add(m); };
    mur(34, -15, 20, Math.PI / 2); mur(90, 19.5, 20, -Math.PI / 2); mur(35, 2.25, -12, 0); mur(35, 2.25, 52, Math.PI);
    const plafond = new THREE.Mesh(new THREE.PlaneGeometry(40, 70), new THREE.MeshStandardMaterial({color: '#2a2f36', roughness: 1})); plafond.rotation.x = Math.PI / 2; plafond.position.set(2.25, 12, 20); sc.add(plafond);
    const matPoutre = new THREE.MeshStandardMaterial({color: '#59606a', roughness: .6, metalness: .4}), matLum = new THREE.MeshBasicMaterial({color: '#fffbea'});
    for (let z = -8; z <= 48; z += 8) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(34, .5, .25), matPoutre); p.position.set(2.25, 11.6, z); sc.add(p);
      for (const x of [-8, -2.5, 3, 8.5]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .9), matLum); l.rotation.x = Math.PI / 2; l.position.set(x, 11.3, z + 4); sc.add(l); }
    }
    // tableau d'affichage au fond
    const texScore = texTexte(512, 160, (g, w, h) => {
      g.fillStyle = '#05070a'; g.fillRect(0, 0, w, h);
      g.font = '800 30px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.fillText('MÉDOC', 110, 42); g.fillText('VISITEURS', 402, 42);
      g.font = '900 78px ui-monospace, monospace'; g.fillStyle = '#ffb21a'; g.fillText('00', 110, 128); g.fillText('00', 402, 128);
      g.fillStyle = '#ff4b3a'; g.font = '900 56px ui-monospace, monospace'; g.fillText('60:00', 256, 110);
    });
    const tab = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.9), new THREE.MeshBasicMaterial({map: texScore})); tab.position.set(0, 6.5, 51.9); tab.rotation.y = Math.PI; sc.add(tab);
    fusionnerFixes(sc);
    this.buts = [new But(sc, 0, 1), new But(sc, 40, -1)];
    const ballon = this.ballon = new THREE.Mesh(new THREE.SphereGeometry(.095, 28, 18), new THREE.MeshStandardMaterial({map: texBallon(), roughness: .55}));
    ballon.castShadow = true; sc.add(ballon);
    // trajectoire montrée : points lumineux
    this.points = new THREE.InstancedMesh(new THREE.SphereGeometry(.035, 8, 6), new THREE.MeshBasicMaterial({color: '#ffd257', transparent: true, opacity: .95}), 40);
    this.points.count = 0; this.points.frustumCulled = false; sc.add(this.points);
    this.joueurs = {};
    this.v = new THREE.Vector3(); this.ray = new THREE.Raycaster(); this.plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.horloge = performance.now();
  }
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
  joueur(role, kit) {
    const j = this.joueurs[role] ||= (() => { const j = new Joueur(this.R, kit); this.sc.add(j.g); return j; })();
    j.g.visible = true; j.sansPoses(); j.ancre = false; j.enlair = j.sorti = false; j.sauteT = 0; j.g.position.set(0, 0, 0); j.g.rotation.set(0, 0, 0); j.jouer('repos', 0);
    j.capCible = null; j.pp = null; j.vit.set(0, 0, 0); j.cibleTete = this.ballon;   // nouvel essai : rien d'hérité ; la tête suit le ballon
    return j;
  }
  // compile les matériaux et fait un premier rendu avant de lancer l'horloge du jeu (sinon le premier affichage saute)
  prechauffer() { this.r.compile(this.sc, this.cam); this.maj(0); this.horloge = performance.now(); }
  cacherJoueurs(sauf) { for (const [k, j] of Object.entries(this.joueurs)) j.g.visible = sauf.includes(k); }
  pas() {
    const t = performance.now(), brut = t - this.horloge, dt = Math.min(.05, brut / 1000); this.horloge = t;
    // les 20 premières images (compilation, chargement) ne comptent pas ; puis 40 images : trop lentes = mode léger
    if (!this.leger && this.mesure.length < 60 && brut > 0 && brut < 1000) { this.mesure.push(brut);
      if (this.mesure.length === 60) { const m = this.mesure.slice(20).sort((a, b) => a - b)[20]; if (m > 28) this.alleger(); } }
    return dt;
  }
  alleger() {
    this.leger = true; try { localStorage.setItem('mhc-3d', 'leger'); } catch (e) {}
    this.r.shadowMap.enabled = false; this.r.setPixelRatio(.75);
    this.sc.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    this.w = 0; this.taille();
  }
  maj(dt, cible) {
    for (const j of Object.values(this.joueurs)) if (j.g.visible) j.maj(dt);
    for (const b of this.buts) b.maj(dt);
    if (cible) { this.soleil.target.position.copy(cible); this.soleil.position.copy(cible).add(new THREE.Vector3(5, 15, 7)); }
    this.r.render(this.sc, this.cam);
  }
  ecran(x, y, z) { const v = this.v.set(x, y, z).project(this.cam); return {x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h, z: v.z}; }
  sol(px, py) {
    this.ray.setFromCamera({x: px / this.w * 2 - 1, y: 1 - py / this.h * 2}, this.cam);
    const p = this.ray.ray.intersectPlane(this.plan, new THREE.Vector3()); return p && {x: p.x, z: p.z};
  }
  montrerTrajectoire(f, n = 28) {   // f(u) → Vector3, u de 0 à 1
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const p = f((i + 1) / (n + 1)); m.makeTranslation(p.x, p.y, p.z); this.points.setMatrixAt(i, m); }
    this.points.count = n; this.points.instanceMatrix.needsUpdate = true;
  }
  cacherTrajectoire() { this.points.count = 0; }
  regarder(px, py, pz, cx, cy, cz) { this.cam.position.set(px, py, pz); this.cam.lookAt(cx, cy, cz); this.cam.updateMatrixWorld(); }
  detruire() { this.ro?.disconnect(); this.r.dispose(); this.r.forceContextLoss?.(); this.r.domElement.remove(); }
}

// une seule salle par mini-jeu ouvert (le contexte WebGL est gardé d'un essai à l'autre)
async function salle(z) {
  const {MJ} = A;
  if (!MJ.salle) A.miniAide('Chargement du terrain…');
  let R;
  try { R = await charger(); } catch (e) { A.toast('Impossible de charger le terrain 3D : vérifie ta connexion'); A.fermerMini(); return null; }
  if (!MJ.el) return null;
  if (!MJ.salle) {
    try { MJ.salle = new Salle(R); } catch (e) { A.toast('Ton téléphone ne peut pas afficher la 3D'); A.fermerMini(); return null; }
  }
  MJ.salle.cadrage = null; MJ.salle.w = 0;
  MJ.salle.attacher(z);
  MJ.salle.buts.forEach(b => { b.bosseT = 0.56; b.maj(0); });
  MJ.salle.cacherTrajectoire(); MJ.salle.ballon.visible = true;
  return MJ.salle;
}
export function fermer() { A?.MJ.salle?.detruire(); if (A) A.MJ.salle = null; }

const lerp = (a, b, u) => a + (b - a) * u, cl = u => Math.max(0, Math.min(1, u)), doux = u => u * u * (3 - 2 * u);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
// parade du gardien vers une zone (côté vu par le gardien : 'droite' = son côté droit)
function parade(gb, droite, centre, hauteur) {
  const nom = centre ? (hauteur > .55 ? 'paradeHautCentre' : 'paradeBasCentre') : hauteur > 1.25 ? 'paradeHaut' : hauteur > .7 ? 'paradeMilieu' : 'paradeBas';
  return {nom, miroir: !droite};
}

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
  moi.mettre(0, 0, .55, 0); moi.ancre = true; moi.pose('pret', 1);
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
  tireur.mettre(dep.x, 0, dep.z, Math.PI);
  if (fixe) { tireur.regarder(0, 0); tireur.jouer('repos', .1); tireur.ancre = true; tireur.pose('appui7m', 1); miniAide('Il arme son tir…'); }
  else { tireur.regarder(appui.x, appui.z); tireur.jouer('course', .1, 1.15); miniAide('Le tireur arrive…'); }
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
    // tireur : course d'élan, appel, saut ; bras armé puis tir
    if (t < course) { const u = t / course; tireur.mettre(lerp(dep.x, appui.x, u), 0, lerp(dep.z, appui.z, u)); }
    else if (fixe) {   // debout sur le point de 7 m : il arme, puis tire, sans sauter
      tireur.mettre(0, 0, Z7);
      tireur.pose('appui7m', 1);
      if (t < saut) tireur.pose('bras7m', doux(cl(t / 350)));
      else { const v = doux(cl((t - saut) / 120)); tireur.pose('bras7m', 1 - v); tireur.pose('tir', v); }
    } else {
      const u = cl((t - course) / (saut + 520));
      tireur.mettre(appui.x, Math.sin(Math.PI * u) * .55, appui.z - u * .9);
      if (!tireur.enlair) { tireur.enlair = true; tireur.jouer('repos', .15); miniAide('Regarde le ballon…'); }
      tireur.pose('saut', doux(cl((t - course) / 200)) * (1 - doux(cl((t - course - saut - 300) / 200))));
      if (t < course + saut) tireur.pose('arme', doux(cl((t - course) / 260)));
      else { const v = doux(cl((t - course - saut) / 120)); tireur.pose('arme', 1 - v); tireur.pose('tir', v); }
    }
    // gardien : prêt, puis parade vers la zone touchée
    if (par) { const v = doux(cl((now - tChoix) / 170)); moi.pose('pret', 1 - v); moi.pose(par.nom, v, par.miroir);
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
      S.ballon.position.copy(p);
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
    if (arret) { vibrer(30); z.animate([{translate: '0 0'}, {translate: '-5px 3px'}, {translate: '5px -2px'}, {translate: '0 0'}], {duration: 240}); }
    else if (!rate) S.buts[0].bosse(a.x, a.y);
    const pas = now => {
      if (!MJ.el) return fin();
      const u = cl((now - t1) / (arret ? 620 : 380)), dt = S.pas();
      const p = v3(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + (arret ? Math.sin(Math.PI * u) * 1.2 : 0), lerp(a.z, b.z, u));
      if (!arret && u >= 1) p.y = Math.max(.1, b.y - (now - t1 - 380) / 400);
      S.ballon.position.copy(p);
      if (par) { const v = doux(cl((now - tChoix) / 170)); moi.pose('pret', 1 - v); moi.pose(par.nom, v, par.miroir); }
      S.maj(dt, v3(0, 0, 4));
      if (now - t1 < 820) MJ.raf = requestAnimationFrame(pas); else fin();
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
  ja.jouer('course', .1, vA / 6.5); jb.jouer('course', .1, vB / 6.5); jd.jouer('trot', .1, .8);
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
      if (t >= engage && !jd.sorti) { jd.sorti = true; jd.jouer('course', .2, .85); }
      jd.mettre(D.x, 0, D.z); if (t < engage) jd.g.rotation.y = Math.PI; else jd.regarder(c.x, c.z);
      jd.pose('defense', t < engage ? 1 : .4);
      if (!decision && t > limite && prep.defenseur === 'A' && dist < 1.1) decider({passe: false, temps: Math.round(t * vite)}, null);
      if (!decision && t > duree) decider({passe: false, temps: Math.round(t * vite)}, null);
      ja.mettre(a.x, 0, a.z, Math.atan2(A1.x - A0.x, A1.z - A0.z)); jb.mettre(b.x, 0, b.z, Math.atan2(B1.x - B0.x, B1.z - B0.z));
      camera(a, b);
      S.maj(dt, v3(a.x, 0, a.z + 4));
      if (!decision) {   // il dribble : le ballon descend au sol devant sa main droite et remonte (un rebond tous les 2 pas)
        const k = Math.abs(Math.cos(Math.PI * t / 470));
        ja.pose('dribble', .45 + .55 * k);
        S.ballon.position.copy(ja.g.localToWorld(v3(-.3, .11 + .82 * k, .42)));
      }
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
    ja.pose('dribble', 0); ja.pose('porte', 1);
    let t2 = 0, etape = 0, tE = 0, tireur = null, depT = null, ciblT = null;
    const tir = (j, t) => {   // saut puis tir vers l'angle opposé
      if (!tireur) { tireur = j; j.jouer('repos', .15); depT = null; }
      const u = cl(t / 520); j.pose('saut', Math.sin(Math.PI * u)); j.pose('porte', 0);
      if (t < 300) { j.pose('arme', doux(cl(t / 250))); S.ballon.position.copy(j.main()); return false; }
      j.pose('arme', 1 - doux(cl((t - 300) / 100))); j.pose('tir', doux(cl((t - 300) / 100)));
      if (!depT) { depT = j.main(); ciblT = v3((j.g.position.x < 0 ? -1 : 1) * 1.1, 1.3, 39.95); }
      const v = cl((t - 300) / 380); S.ballon.position.set(lerp(depT.x, ciblT.x, v), lerp(depT.y, ciblT.y, v), lerp(depT.z, ciblT.z, v));
      if (v >= 1 && !etape) { etape = 1; tE = t2; if (r.resultat === 'but') S.buts[1].bosse(ciblT.x, ciblT.y); }
      return etape && t2 - tE > 600;
    };
    const saut = (j, p, t) => j.mettre(p.x, Math.sin(Math.PI * cl(t / 520)) * .6, p.z + Math.min(1.8, t / 400));
    anim = (now, dt) => {
      t2 += dt * 1000; const t = t2;
      ja.anim !== ja.actions.repos && t > 300 && ja.jouer('repos', .3);
      if (ent.passe) {
        const arrivee = 520, inter = r.resultat === 'interception';
        const c = inter ? {x: lerp((a.x + sol.x) / 2, d.x, .6), z: (a.z + sol.z) / 2} : sol;
        if (t < arrivee) {
          const u = t / arrivee; if (t < 160) ja.pose('passe', doux(t / 160)); else ja.pose('passe', 1 - doux(cl((t - 160) / 200)));
          S.ballon.position.set(lerp(a.x, c.x, u), 1.2 + Math.sin(Math.PI * u) * 2 * (inter ? .6 : 1), lerp(a.z, c.z, u));
          jb.mettre(lerp(b.x, sol.x, u), 0, lerp(b.z, sol.z, u));
          if (inter) { jd.mettre(lerp(d.x, c.x, u), 0, lerp(d.z, c.z, u)); jd.regarder(a.x, a.z); jd.pose('contre', doux(u)); }
          camera(a, jb.g.position); S.maj(dt, v3(a.x, 0, a.z + 4)); return;
        }
        if (inter) { jd.jouer('repos', .2); jd.pose('contre', 1 - doux(cl((t - arrivee) / 300))); jd.pose('porte', doux(cl((t - arrivee) / 300)));
          S.ballon.position.copy(jd.main()); jb.jouer('trot', .3, .6); camera(a, jb.g.position); S.maj(dt, v3(a.x, 0, a.z + 4)); if (t > arrivee + 900) fin(); return; }
        const tt = t - arrivee; saut(jb, sol, tt);
        const ok = tir(jb, tt); camera(a, jb.g.position); S.maj(dt, v3(sol.x, 0, sol.z + 3)); if (ok) fin(); return;
      }
      if (r.resultat === 'neutralise') {
        const u = cl(t / 280); jd.mettre(lerp(d.x, a.x, u), 0, lerp(d.z, a.z + .7, u)); jd.regarder(a.x, a.z); jd.pose('defense', 0); jd.pose('porte', doux(u));
        ja.pose('porte', 1 - u); S.ballon.position.copy(u < .7 ? ja.main() : jd.main()); camera(a, b); S.maj(dt, v3(a.x, 0, a.z + 4)); if (t > 1000) fin(); return;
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
  def.mettre(D.x, 0, D.z, Math.PI); def.pose('contre', .85); def.ancre = true;
  gb.mettre(0, 0, 39.4, Math.PI); gb.pose('pret', 1); gb.ancre = true;
  let v = 1.6, phase = 'course', tAppel = 0, vAppel = 0, tSaut = 0, Tvol = 0, Hsaut = 0, zSaut = 0, tir = null, par = null, tPar = 0;
  moi.jouer('trot', .1, .7);   // il dribble pendant la course (même geste que la contre-attaque), prend la balle à l'appel
  miniAide('Touche vite pour courir !');
  let tCourse = 0, balleDribble = null;
  // vu de face (caméra derrière le tireur), la gauche de l'écran est du côté des x positifs
  const versX = fx => 1.5 - 3 * fx, versY = fy => 2 * (1 - fy);
  const finir = async ent => {
    phase = 'tire'; MJ.toucher = null; miniAide('');
    let r; try { r = await miniEnvoyer(ent); } catch (e) { toast(e.message); return fermerMini(); }
    // où part le ballon : loin du gardien si but, sur lui s'il arrête, dans les bras du contreur s'il est contré
    const g = r.reponse && r.reponse.x !== undefined ? r.reponse : {x: Math.random() < .5 ? .2 : .8, y: Math.random() < .5 ? .3 : .75};
    const opp = g.x < .5 ? .86 : g.x > .5 ? .14 : (Math.random() < .5 ? .14 : .86), haut = Math.random() < .5 ? .18 : .78;
    const fx = r.resultat === 'arret' ? g.x : opp, fy = r.resultat === 'arret' ? g.y : haut;
    tir = {r, t: performance.now(), dep: moi.main(), arr: v3(versX(fx), versY(fy), ZB + .1), duree: 430};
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
      if (v > 3.6) moi.jouer('course', .25, v / 6.5); else moi.jouer('trot', .25, v / 3.4);
      // le dribble : le ballon descend au sol devant sa main droite et remonte, un peu plus vite quand il court vite
      tCourse += dt * 1000 * (.8 + v / VMAX * .5);
      const kd = Math.abs(Math.cos(Math.PI * tCourse / 470));
      moi.pose('dribble', .45 + .55 * kd); balleDribble = v3(-.3, .11 + .82 * kd, .42);
      jauge.style.transform = `scaleY(${v / VMAX})`;
      // fin de la course : la barre se bloque et montre sa valeur, puis disparaît pendant une seconde d'appel (touchers ignorés)
      if (jo.z >= 31 - .55 * v) {
        phase = 'appel'; tAppel = now; vAppel = Math.max(2, v * .55); moi.jouer('trot', .3, vAppel / 3.4);
        moi.pose('dribble', 0); moi.pose('porte', 1); balleDribble = null;   // il prend la balle à deux mains
        const pc = Math.min(1, v / VMAX);
        barre.dataset.valeur = pc >= .99 ? 'Parfait !' : Math.round(pc * 100) + ' %';
        barre.classList.toggle('parfaite', pc >= .99); barre.classList.add('bloquee'); vibrer(pc >= .99 ? [20, 30, 20] : 15);
        MJ.timers.push(setTimeout(() => barre.classList.add('partie'), 650));
        miniAide('Appel…');
      }
    } else if (phase === 'appel') {
      jo.z += vAppel * dt;
      if (now - tAppel >= 1000) { phase = 'vol'; tSaut = now; Tvol = (500 + 65 * v) * 1.5;   // un peu de ralenti en l'air
        Hsaut = .25 + .1 * v; zSaut = jo.z; moi.jouer('repos', .12); def.sauteT = now + 120;
        miniAide('Touche pour tirer au sommet du saut !'); vibrer(15); }
    } else if (tSaut) {
      const u = cl((now - tSaut) / Tvol);
      jo.z = zSaut + v * .2 * u * Tvol / 1000; jo.y = Hsaut * Math.sin(Math.PI * u);
      moi.pose('saut', Math.sin(Math.PI * Math.min(1, u * 1.2))); moi.pose('porte', 1 - doux(cl(u * 4)));
      if (!tir) moi.pose('arme', doux(cl(u * 3)));
      if (phase === 'vol' && u >= 1) tirer(now, true);   // retombé sans tirer
    }
    if (tir) { const w = doux(cl((now - tir.t) / 110)); moi.pose('arme', 1 - w); moi.pose('tir', w); }
    moi.mettre(jo.x, jo.y, jo.z, 0);
    // contreur : il saute avec toi, bras levés (plus haut que toi si tu tires bas)
    const ds = def.sauteT && now > def.sauteT ? cl((now - def.sauteT) / (Tvol * .8)) : 0;
    def.mettre(D.x, Math.sin(Math.PI * ds) * .42, D.z); def.pose('contre', .85 + .15 * Math.sin(Math.PI * ds)); def.ancre = !ds;
    if (par && now > tPar) { const w = doux(cl((now - tPar) / 170)); gb.pose('pret', 1 - w); gb.pose(par.nom, w, par.miroir);
      gb.mettre(lerp(0, par.dx, w), par.saut * Math.sin(Math.PI * cl((now - tPar) / 420)), 39.4); }
    // en course la caméra suit de près ; en l'air elle recule et monte pour montrer le but au-dessus du contreur
    const k = tSaut ? doux(cl((now - tSaut) / 350)) : 0;
    S.regarder(lerp(jo.x * .75, jo.x * .5, k), lerp(2.7, 3.5, k), jo.z - lerp(4.4, 6, k), lerp(jo.x * .3, 0, k), lerp(1.4, 1.2, k), lerp(jo.z + 9, ZB, k));
    if (tir) {
      const u = cl((now - tir.t) / tir.duree), a = tir.dep, b = tir.arr;
      const p = v3(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + Math.sin(Math.PI * u) * .2, lerp(a.z, b.z, u));
      if (!tir.rebond && tir.r.resultat === 'arret') p.lerp(gb.mainProche(p), doux(cl((u - .7) / .3)));
      if (!tir.rebond && tir.r.resultat === 'contre') p.lerp(def.mainProche(p), doux(cl((u - .5) / .5)));
      S.ballon.position.copy(p);
      if (u >= 1 && !tir.arrive) {
        tir.arrive = true; const res = tir.r.resultat;
        if (!tir.rebond && ['arret', 'contre', 'poteau'].includes(res)) { tir.dep = p.clone(); tir.arr = v3(p.x + (p.x < 0 ? -2 : 2), .1, p.z - 4); tir.t = now; tir.duree = 500; tir.arrive = false; tir.rebond = true; vibrer(30); }
        else { if (res === 'but') S.buts[1].bosse(b.x, b.y); MJ.timers.push(setTimeout(() => tir.fin?.(), 520)); }
      }
    }
    S.maj(dt, v3(jo.x, 0, jo.z + 3));
    if (!tir) S.ballon.position.copy(balleDribble ? moi.g.localToWorld(balleDribble.clone()) : moi.main());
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
  let R; try { R = await charger(); } catch (e) { return null; }
  if (!J7.el) return null;
  let S = J7.salle;
  if (!S) { try { S = J7.salle = new Salle(R); } catch (e) { return null; } }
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
  let etat = null, enMain = true, fige = false, rendu = 0;
  const placer = () => {
    etat = null; enMain = true;
    // même pose que le tireur adverse : pied gauche juste derrière la ligne de 7 m, bras armé pendant la visée (à moitié, le ballon sortait de l'écran)
    tireur.sansPoses(); tireur.jouer('repos', 0); tireur.mettre(0, 0, 7.47, Math.PI); tireur.ancre = true; tireur.pose('appui7m', 1); tireur.pose('bras7m', 1);
    gb.sansPoses(); gb.jouer('repos', 0); gb.ancre = true; gb.mettre(0, 0, .5, 0); gb.pose('pret', 1);
    S.buts.forEach(b => { b.bosseT = .56; b.maj(0); }); S.ballon.visible = true;
  };
  placer(); S.prechauffer();
  const boucle = () => {
    if (!J7.el) return;
    const now = performance.now();
    if (fige && !etat && now - rendu < 250) { J7.raf3 = requestAnimationFrame(boucle); return; }
    const dt = S.pas(); rendu = now;
    if (etat) etat(now);
    S.maj(dt, v3(0, 0, 4));
    if (enMain) S.ballon.position.copy(tireur.main());
    J7.raf3 = requestAnimationFrame(boucle);
  };
  J7.raf3 = requestAnimationFrame(boucle);
  return {
    nouveau: placer,
    armer() { tireur.pose('bras7m', 1); },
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
          const w = doux(cl(t / 110)); tireur.pose('bras7m', 1 - w); tireur.pose('tir', w);
          const v = doux(cl((t - 150) / Math.max(180, duree * .7)));
          gb.pose('pret', 1 - v); gb.pose(P.nom, v, P.miroir); gb.mettre(lerp(0, dx, v), saut * Math.sin(Math.PI * cl((t - 150) / 420)), .5);
          if (t < 110) return;
          if (!dep) { dep = tireur.main(); enMain = false; }
          if (!rebond) {
            const u = cl((t - 110) / duree), p = v3(lerp(dep.x, cible.x, u), lerp(dep.y, cible.y, u) + Math.sin(Math.PI * u) * .12, lerp(dep.z, cible.z, u));
            if (arret) p.lerp(gb.mainProche(p), doux(cl((u - .7) / .3)));   // dans les mains du gardien
            S.ballon.position.copy(p);
            if (u >= 1) {
              tR = now; const a = p.clone();
              if (r.resultat === 'but') { S.buts[0].bosse(a.x, a.y); rebond = {a, b: v3(a.x * .9, Math.max(.12, a.y - .3), -.85), d: 380, chute: true}; }
              else if (arret) rebond = {a, b: v3(a.x * 2.4 + (Math.random() - .5), .1, 5), d: 620, h: 1.1};
              else if (r.resultat === 'poteau') rebond = iy === 0 ? {a, b: v3(a.x * 1.2, 3.4, -2.5), d: 520} : {a, b: v3(a.x * 2.2, .1, 4.5), d: 560, h: .6};
              else rebond = {a, b: v3(a.x * 1.4 + (a.x - dep.x) * .3, a.y + (a.y - dep.y) * .4, -4.5), d: 420};   // à côté : il file
            }
          } else {
            const u = cl((now - tR) / rebond.d), {a, b} = rebond;
            const p = v3(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + (rebond.h || 0) * Math.sin(Math.PI * u), lerp(a.z, b.z, u));
            if (rebond.chute && u >= 1) p.y = Math.max(.1, b.y - (now - tR - rebond.d) / 400);
            S.ballon.position.copy(p);
            if (!fini && now - tR > rebond.d + 250) { fini = true; fin(); }
          }
        };
      });
    },
  };
}

// ── 5. Le duel 1 contre 1 (demande de Maël, 30 nov. 2026) : un vrai petit match attaque / défense, chacun son tour.
// Les règles et la physique sont dans duel.js (Duel) : ici, on lit le joystick et le bouton, on fait avancer la manche
// et on la montre. Caméra derrière l'attaquant, toujours tournée vers le but (z = 0) : le joystick vers le haut = vers
// le but, pour l'attaquant comme pour le défenseur. En l'air, le joystick vise (le viseur sur le but) et le bouton tire ;
// l'anneau du viseur se resserre jusqu'au sommet du saut (doré = tir parfait). cfg = {moi, gb, adv, advGb : {nom, s}, manches}.
export async function duel(sc, cfg) {
  const {MJ, miniAide, fermerMini, vibrer, son} = A, D = Duel;   // Duel : duel.js, chargé par index.html
  const z = sc.querySelector('.t3'), S = await salle(z); if (!S) return;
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
  let e = null, att = true, jA, jD, jK, attente = 0, conclu = false, par = null, tDrib = 0, fini = false;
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
    att = M.n % 2 === 0; conclu = false; par = null; tDrib = 0; aim.x = aim.y = 0;
    e = D.creer({att: att ? cfg.moi.s : cfg.adv.s, def: att ? cfg.adv.s : cfg.moi.s, gb: att ? cfg.advGb.s : cfg.gb.s, graine: Math.floor(Math.random() * 2147483647) + 1});
    const r = att ? ['a-medoc', 'd-adv', 'k-adv'] : ['a-adv', 'd-medoc', 'k-medoc'];
    S.cacherJoueurs(r);
    jA = S.joueur(r[0], att ? 'medoc' : 'adv'); jD = S.joueur(r[1], att ? 'adv' : 'medoc'); jK = S.joueur(r[2], att ? 'gb-adv' : 'gb-medoc');
    for (const j of [jA, jD, jK]) j.nomAnim = 'repos';
    jA.mettre(e.A.x, 0, e.A.z, Math.PI); jD.mettre(e.D.x, 0, e.D.z, 0); jK.mettre(0, 0, .6, 0); jK.ancre = true; jK.pose('pret', 1);
    S.ballon.visible = true; z.classList.toggle('du-att', att); z.classList.remove('du-air');
    bout.querySelector('span').textContent = att ? 'SAUT' : 'CONTRE';
    majScore(); bas.innerHTML = '';
    annonce(att ? 'Attaque' : 'Défense', att ? `${cfg.moi.nom} contre ${cfg.adv.nom}` : `${cfg.adv.nom} attaque`);
    miniAide(att ? 'Déborde-le · maintiens SAUT, relâche pour sauter' : 'Reste entre lui et le but · saute pour contrer');
    attente = 1.25; if (M.n) son('sifflet');
  }
  function evenements() {
    for (const ev of e.ev.splice(0)) {
      if (ev === 'saut') { vibrer(12); if (att) miniAide('Vise au joystick · TIR au sommet !'); }
      else if (ev === 'tir') { son('tap'); miniAide(''); }
      else if (ev === 'parfait' && att) { vibrer([15, 20, 30]); z.classList.add('du-parfait'); MJ.timers.push(setTimeout(() => z.classList.remove('du-parfait'), 700)); }
      else if (ev === 'but') S.buts[0].bosse(e.b.x, Math.min(1.9, e.b.y));
    }
  }
  function conclure() {
    conclu = true; const res = e.res, but = res === 'but', bon = att ? but : !but;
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
  const anim = (j, p, lent) => {
    const v = Math.hypot(p.vx, p.vz), nom = p.air ? 'repos' : v > (lent ? 9 : 3.4) ? 'course' : v > .5 ? 'trot' : 'repos';
    if (j.nomAnim !== nom) { j.nomAnim = nom; j.jouer(nom, .2, nom === 'course' ? v / 6.5 : nom === 'trot' ? Math.max(.6, v / 3.4) : 1); }
    j.mettre(p.x, p.y, p.z); j.ancre = false;
  };
  function montrer(dt) {
    const {A: a, D: d, K: k, b} = e, jeu = e.phase === 'jeu';
    // attaquant : il dribble en courant, prend le ballon à l'appel, arme en l'air, tire
    anim(jA, a);
    if (a.air || e.phase !== 'jeu') jA.regarder(0, 0); else if (Math.hypot(a.vx, a.vz) > .6) jA.regarder(a.x + a.vx, a.z + a.vz); else jA.regarder(0, 0);
    const haut = a.air ? Math.sin(Math.PI * cl(a.tAir / Math.max(.1, 2 * a.tApex))) : 0, tire = !b.tenu;
    tDrib += dt * 1000 * (.7 + Math.hypot(a.vx, a.vz) / 9);
    const kd = Math.abs(Math.cos(Math.PI * tDrib / 470)), drib = jeu && !a.air && !a.btn && Math.hypot(a.vx, a.vz) > .8;
    jA.pose('dribble', drib ? .45 + .55 * kd : 0); jA.pose('porte', jeu && !a.air && !drib ? 1 : 0);
    jA.pose('saut', haut); jA.pose('arme', a.air && !tire ? 1 : 0); jA.pose('tir', tire && e.t - (e.tir?.t0 ?? 0) < .5 ? 1 : 0);
    // défenseur : face à l'attaquant, bras écartés ; bras levés dès qu'il le voit sauter
    anim(jD, d, true); jD.regarder(a.x, a.z);
    const leve = d.air || d.btn || (a.air && jeu);
    jD.pose('contre', leve ? 1 : 0); jD.pose('defense', leve ? 0 : 1);
    // gardien : il se décale, puis sa parade (son côté droit est vers les x négatifs)
    let ky = 0;
    if (k.plonge) {
      const p = k.plonge, w = doux(cl((e.t - p.t0) / Math.max(.08, p.t1 - p.t0)));
      par ||= parade(jK, p.x < p.x0, Math.abs(p.x - p.x0) < .35, p.y);
      jK.pose('pret', 1 - w); jK.pose(par.nom, w, par.miroir); ky = p.y > 1.5 ? .16 * Math.sin(Math.PI * w) : 0;
    }
    jK.mettre(k.x, ky, .6, 0);
    // ballon : au dribble, dans la main, ou en vol
    if (b.tenu) S.ballon.position.copy(drib ? jA.g.localToWorld(v3(-.3, .11 + .82 * kd, .42)) : jA.main());
    else S.ballon.position.set(b.x, b.y, b.z);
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
    if (att) bout.querySelector('span').textContent = a.air && jeu ? 'TIR' : 'SAUT';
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

// ── 6. Le match 7 contre 7 (demande de Maël, 30 nov. 2026 : « un vrai match, comme un FIFA du handball »). Règles et physique :
// match7.js (Match7) ; ici, les commandes et l'affichage. Mon équipe (0, en blanc) attaque vers le haut de l'écran (but z = 0),
// caméra haute derrière le ballon. Joystick : le joueur que je dirige (anneau doré : le porteur en attaque, le défenseur le plus
// proche en défense). Bouton A : saut chargé puis tir (attaque), contre (défense). Bouton B : passe vers le coéquipier dans la
// direction du joystick (anneau blanc), ou changer de défenseur. Passe dessinée : un doigt posé sur mon porteur trace la trajectoire, le
// ballon la suit et le coéquipier le plus proche de la fin du trait court la recevoir. cfg = {equipes: [moi, adversaire], noms: [..], duree}.
export async function match7(sc, cfg) {
  const {MJ, miniAide, fermerMini, vibrer, son} = A, M = Match7, D = Duel;   // match7.js et duel.js, chargés par la page
  const z = sc.querySelector('.t3'), S = await salle(z); if (!S) return;
  const el = MJ.el, q = s => z.querySelector(s), score = el.querySelector('.j7-score'), box = el.querySelector('.j7-resultat'), bas = el.querySelector('.j7-bas');
  const joyEl = q('.du-joy'), bA = q('.du-btn'), bB = q('.du-btn2'), vis = q('.du-vis'), temps = q('.du-temps i'), accro = q('.du-accro i');
  S.cam.fov = 58; S.cam.updateProjectionMatrix();
  // commandes : joystick (hors des boutons), boutons A et B, clavier (flèches ou ZQSD, espace = A, Maj ou E = B)
  const C = {mx: 0, mz: 0, a: false, b: false, passe: null}, joy = {id: null, x0: 0, y0: 0}, touches = new Set(), RJ = 54;
  const trait = {id: null, pts: []}, poly = q('.t3-trace polyline');   // la passe dessinée au doigt
  const monPorteur = () => e && e.phase === 'jeu' && e.b.porteur === e.ctl[0] ? e.J[e.ctl[0]] : null;
  const local = e => { const r = z.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
  z.addEventListener('pointerdown', e => {
    const bt = e.target.closest('.du-btn, .du-btn2');
    if (bt) { C[bt === bA ? 'a' : 'b'] = true; bt.classList.add('on'); try { bt.setPointerCapture(e.pointerId); } catch (er) {} return; }
    const p = local(e);
    // un doigt posé sur mon porteur : je dessine la passe (le trait part de lui) ; ailleurs : le joystick
    const m = monPorteur();
    if (trait.id === null && m) { const s2 = S.ecran(m.x, 1, m.z);
      if (Math.hypot(p.x - s2.x, p.y - s2.y) < 70) { trait.id = e.pointerId; trait.pts = [p]; poly.setAttribute('points', `${p.x},${p.y}`); z.classList.add('du-trait'); try { z.setPointerCapture(e.pointerId); } catch (er) {} return; } }
    if (joy.id !== null) return;
    joy.id = e.pointerId; joy.x0 = p.x; joy.y0 = p.y; try { z.setPointerCapture(e.pointerId); } catch (er) {}
    joyEl.style.transform = `translate(${p.x}px, ${p.y}px)`; joyEl.classList.add('on'); joyEl.firstElementChild.style.transform = '';
  });
  z.addEventListener('pointermove', e => {
    if (e.pointerId === trait.id) { const p = local(e), d = trait.pts[trait.pts.length - 1]; if (Math.hypot(p.x - d.x, p.y - d.y) > 6) { trait.pts.push(p); poly.setAttribute('points', trait.pts.map(q => `${q.x},${q.y}`).join(' ')); } return; }
    if (e.pointerId !== joy.id) return;
    const p = local(e); let dx = (p.x - joy.x0) / RJ, dy = (p.y - joy.y0) / RJ; const n = Math.hypot(dx, dy); if (n > 1) { dx /= n; dy /= n; }
    C.mx = dx; C.mz = dy; joyEl.firstElementChild.style.transform = `translate(${dx * RJ}px, ${dy * RJ}px)`;
  });
  const lache = e => {
    for (const [bt, k] of [[bA, 'a'], [bB, 'b']]) if (e.target === bt || bt.contains(e.target) || bt.hasPointerCapture?.(e.pointerId)) { C[k] = false; bt.classList.remove('on'); }
    if (e.pointerId === joy.id) { joy.id = null; C.mx = C.mz = 0; joyEl.classList.remove('on'); }
    if (e.pointerId === trait.id) {   // doigt levé : la passe part le long du trait (8 points du sol au plus)
      const P = trait.pts, fin = P[P.length - 1]; trait.id = null; z.classList.remove('du-trait');
      if (P.length > 2 && Math.hypot(fin.x - P[0].x, fin.y - P[0].y) > 36 && e.type === 'pointerup') {
        const pas = Math.max(1, Math.floor(P.length / 8)), sol = P.filter((q, i) => i && (i % pas === 0 || i === P.length - 1)).map(q => S.sol(q.x, q.y)).filter(Boolean);
        if (sol.length) C.passe = sol; MJ.timers.push(setTimeout(() => { if (trait.id === null) poly.setAttribute('points', ''); }, 350));
      } else poly.setAttribute('points', '');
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
  let e = null, J3 = [], pars = [null, null], tDrib = 0, fini = false, aideVue = 0;
  const cam = {x: 0, z: 31, cx: 0, cz: 15}, aim = {x: 0, y: 0};
  // anneaux au sol : doré = le joueur que je dirige, blanc = celui qui recevrait la passe
  const anneau = (c, r) => { const m = new THREE.Mesh(new THREE.RingGeometry(r - .09, r, 28), new THREE.MeshBasicMaterial({color: c, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false})); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; S.sc.add(m); return m; };
  const anMoi = S.anMoi ||= anneau('#ffd257', .62), anPasse = S.anPasse ||= anneau('#ffffff', .5);
  const annonce = (titre, sous, cls, duree) => { box.hidden = true; void box.offsetWidth; box.innerHTML = `<b>${titre}</b>${sous ? `<small>${sous}</small>` : ''}`; el.classList.remove('r-but', 'r-rate'); if (cls) el.classList.add(cls); box.hidden = false;
    clearTimeout(annonce.t); if (duree) annonce.t = setTimeout(() => { box.hidden = true; }, duree); MJ.timers.push(annonce.t); };
  const horloge = () => { const s = Math.max(0, e.duree - e.horloge) / e.duree * 1800 + (e.per - 1) * 1800, m = Math.floor(s / 60); return `${String(Math.min(60, m)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
  const majScore = () => { score.innerHTML = `<span class="du-sc"><i>${noms[0]}</i><b>${e.score[0]} – ${e.score[1]}</b><i>${noms[1]}</i></span><small>${e.phase === 'fin' ? 'Match terminé' : `${e.per === 1 ? '1re' : '2e'} mi-temps · ${horloge()}`}</small>`; };
  function nouveau() {
    e = M.creer({equipes: cfg.equipes, duree: cfg.duree || 150, graine: Math.floor(Math.random() * 2147483647) + 1});
    const cles = e.J.map(j => `m${j.i}`); S.cacherJoueurs(cles);
    J3 = e.J.map((j, i) => { const o = S.joueur(cles[i], j.gb ? (j.eq ? 'gb-adv' : 'gb-medoc') : j.eq ? 'adv' : 'medoc'); o.nomAnim = 'repos'; o.mettre(j.x, 0, j.z, j.cap); if (j.gb) { o.ancre = true; o.pose('pret', 1); } return o; });
    pars = [null, null]; fini = false; z.classList.remove('du-fini'); bas.innerHTML = ''; S.ballon.visible = true;
    Object.assign(cam, {x: 0, z: 31, cx: 0, cz: 15});
    majScore(); annonce('Coup d’envoi', `${noms[0]} contre ${noms[1]}`, null, 1500);
    miniAide('Passe : le bouton, ou dessine-la au doigt depuis ton joueur');
  }
  function evenements() {
    for (const ev of e.ev.splice(0)) {
      const [n, qui] = ev.split(':'), moi = qui === '0';
      if (n === 'but') { S.buts[+qui].bosse(M.loc(+qui, {x: e.but.x, z: 0}).x, Math.min(1.9, e.but.y)); annonce(moi ? 'BUT !' : 'But encaissé', `${e.J[e.but.de].nom} · ${e.score[0]} – ${e.score[1]}`, moi ? 'r-but' : 'r-rate', 1800); son(moi ? 'but' : 'encaisse'); vibrer(moi ? [30, 40, 60] : 40); majScore(); }
      else if (n === 'arret') { son(moi ? 'parade' : 'arret'); annonce(moi ? 'Arrêt !' : 'Arrêté !', '', moi ? 'r-but' : 'r-rate', 900); }
      else if (n === 'contre') { son('arret'); annonce(moi ? 'Contre !' : 'Contré !', '', moi ? 'r-but' : 'r-rate', 900); }
      else if (n === 'poteau') { son('poteau'); annonce('Poteau !', '', null, 900); }
      else if (n === 'dehors') son('rate');
      else if (n === 'interception') { annonce(moi ? 'Interception !' : 'Ballon perdu', '', moi ? 'r-but' : 'r-rate', 900); vibrer(20); }
      else if (n === 'zone') annonce('Zone !', moi ? 'Ballon rendu' : 'Ballon pour toi', moi ? 'r-rate' : 'r-but', 900);
      else if (n === 'passif') annonce('Jeu passif', moi ? 'Ballon rendu' : 'Ballon pour toi', moi ? 'r-rate' : 'r-but', 900);
      else if (n === 'coup-franc') { son('sifflet'); miniAide(moi ? 'Coup franc : repars de plus loin' : 'Bien défendu : coup franc'); aideVue = e.t; }
      else if (n === 'parfait' && moi) { vibrer([15, 20, 30]); z.classList.add('du-parfait'); MJ.timers.push(setTimeout(() => z.classList.remove('du-parfait'), 700)); }
      else if (n === 'tir') son('tap');
      else if (n === 'saut' && e.poss === 0) { vibrer(12); miniAide('Vise au joystick · TIR au sommet !'); aideVue = e.t; }
      else if (n === 'engagement') son('sifflet');
      else if (n === 'mi-temps') { son('sifflet'); annonce('Mi-temps', `${e.score[0]} – ${e.score[1]}`, null, 2600); }
      else if (n === 'fin') bilan();
    }
  }
  function bilan() {
    fini = true; const [a, b] = e.score, g = a > b, nul = a === b, st = e.stats;
    annonce(nul ? 'Match nul' : g ? 'Victoire !' : 'Défaite', `${noms[0]} ${a} – ${b} ${noms[1]}`, nul ? null : g ? 'r-but' : 'r-rate'); son(g ? 'but' : nul ? 'sifflet' : 'encaisse'); majScore();
    bas.innerHTML = `<p class="j7-bilan">Tirs ${st[0].tirs} – ${st[1].tirs} · arrêts ${st[0].arrets} – ${st[1].arrets} · match d’essai, sans pièces</p><button class="btn gold large du-rejouer">Rejouer</button><button class="btn ghost large du-fin">Fermer</button>`;
    bas.querySelector('.du-rejouer').addEventListener('click', ev => { ev.stopPropagation(); box.hidden = true; nouveau(); });
    bas.querySelector('.du-fin').addEventListener('click', ev => { ev.stopPropagation(); fermerMini(); });
    z.classList.add('du-fini'); miniAide('');
  }
  function montrer(dt) {
    const b = e.b, por = b.porteur >= 0 ? e.J[b.porteur] : null, jeu = e.phase === 'jeu', moi = e.J[e.ctl[0]];
    tDrib += dt * 1000;
    const kd = Math.abs(Math.cos(Math.PI * tDrib / 470));
    e.J.forEach((j, i) => {
      const o = J3[i], v = Math.hypot(j.vx, j.vz);
      if (j.gb) {   // gardien : il se décale, puis sa parade (dans le repère de l'équipe qui l'attaque)
        let ky = 0; const p = j.plonge;
        if (p) { const w = doux(cl((e.t - p.t0) / Math.max(.08, p.t1 - p.t0))); pars[j.eq] ||= parade(o, p.x < p.x0, Math.abs(p.x - p.x0) < .35, p.y);
          o.pose('pret', 1 - w); o.pose(pars[j.eq].nom, w, pars[j.eq].miroir); ky = p.y > 1.5 ? .16 * Math.sin(Math.PI * w) : 0; }
        else { if (pars[j.eq]) { o.pose(pars[j.eq].nom, 0, pars[j.eq].miroir); pars[j.eq] = null; } o.pose('pret', por === j ? 0 : 1); }
        o.pose('porte', por === j ? 1 : 0); o.mettre(j.x, ky, j.z, j.eq === 0 ? Math.PI : 0); return;
      }
      const nom = j.air ? 'repos' : v > 3.4 ? 'course' : v > .5 ? 'trot' : 'repos';
      if (o.nomAnim !== nom) { o.nomAnim = nom; o.jouer(nom, .2, nom === 'course' ? v / 6.5 : nom === 'trot' ? Math.max(.6, v / 3.4) : 1); }
      o.mettre(j.x, j.y, j.z); o.ancre = false;
      const but = j.eq === 0 ? 0 : 40, def = j.eq !== e.poss, a = por === j;
      if (a) {   // le porteur : dribble en courant, ballon tenu à l'arrêt, armé en l'air
        if (j.air || v < .6) o.regarder(0, but); else o.regarder(j.x + j.vx, j.z + j.vz);
        const drib = !j.air && !j.btn && v > .8;
        o.pose('dribble', drib ? .45 + .55 * kd : 0); o.pose('porte', !j.air && !drib ? 1 : 0); o.pose('saut', j.air ? Math.sin(Math.PI * cl(j.tAir / Math.max(.1, 2 * j.tApex))) : 0);
        o.pose('arme', j.air ? 1 : 0); o.pose('tir', 0); o.pose('defense', 0); o.pose('contre', 0); o.drib = drib;
      } else {
        const tire = e.tir && e.tir.de === i && e.t - e.tir.t0 < .5;
        o.pose('dribble', 0); o.pose('porte', 0); o.pose('arme', 0); o.pose('tir', tire ? 1 : 0); o.pose('saut', j.air ? Math.sin(Math.PI * cl(j.tAir / Math.max(.1, 2 * j.tApex))) : 0);
        const pres = def && Math.hypot(j.x - b.x, j.z - b.z) < 9, leve = def && (j.air || j.btn || (por && por.air && Math.hypot(j.x - por.x, j.z - por.z) < 3));
        o.pose('contre', leve ? 1 : 0); o.pose('defense', pres && !leve ? 1 : 0);
        if (def) o.regarder(b.x, b.z); else if (v > .8) o.regarder(j.x + j.vx, j.z + j.vz); else o.regarder(tire ? 0 : b.x, tire ? but : b.z);
      }
    });
    if (por) { const o = J3[por.i]; S.ballon.position.copy(!por.gb && o.drib ? o.g.localToWorld(v3(-.3, .11 + .82 * kd, .42)) : o.main()); }
    else S.ballon.position.set(b.x, b.y, b.z);
    // anneaux : mon joueur ; le receveur de la passe quand j'ai le ballon
    anMoi.visible = !fini; anMoi.position.set(moi.x, .03, moi.z);
    const cible = jeu && por === moi ? M.ciblePasse(e, moi, C.mx, C.mz) : -1;
    anPasse.visible = cible >= 0; if (cible >= 0) anPasse.position.set(e.J[cible].x, .03, e.J[cible].z);
    // caméra : haute, derrière le ballon, tournée vers le but que j'attaque
    // (en défense elle recule et regarde plus près du ballon : l'action reste au-dessus des boutons)
    const att = e.poss === 0, c = 1 - Math.exp(-dt / .22), large = S.w > S.h, recul = large ? 8 : att ? 10.5 : 12.5;
    cam.x += (b.x * .6 - cam.x) * c; cam.z += (Math.min(50.5, b.z + recul) - cam.z) * c; cam.cx += (b.x * .5 - cam.cx) * c; cam.cz += (b.z - (att ? 3.5 : 1) - cam.cz) * c;
    cam.y = (cam.y || 10) + ((large ? 6.5 : att ? 10 : 11.5) - (cam.y || 10)) * c;
    S.regarder(cam.x, cam.y, cam.z, cam.cx, .5, cam.cz);
    // viseur (mon porteur près du but, à l'appel ou en l'air), boutons, chrono de l'attaque
    const vise = jeu && por === moi && (moi.air || moi.btn) && moi.z < 18;
    aim.x += (C.mx - aim.x) * (1 - Math.exp(-dt / .05)); aim.y += (-C.mz - aim.y) * (1 - Math.exp(-dt / .05));
    z.classList.toggle('du-vise', vise); z.classList.toggle('du-air', vise && moi.air);
    if (vise) {
      const c2 = D.viser(aim.x, aim.y), p = S.ecran(c2.x, Math.max(.06, c2.y), 0), ecart = moi.air ? Math.min(1.6, Math.abs(moi.tAir - moi.tApex) / Math.max(.1, moi.tApex) * 1.6) : 1.6;
      vis.style.transform = `translate(${p.x}px, ${p.y}px)`; vis.firstElementChild.style.transform = `scale(${1 + ecart})`;
      vis.classList.toggle('or', moi.air && M.qualite(moi) >= 1); vis.classList.toggle('rebond', c2.y < .12);
    }
    bA.firstElementChild.style.transform = `scaleY(${moi.air ? 0 : moi.ch})`;
    const la = att ? (por === moi && moi.air ? 'TIR' : 'SAUT') : 'CONTRE', lb = att ? 'PASSE' : 'CHANGER';
    if (bA.lastElementChild.textContent !== la) bA.lastElementChild.textContent = la;
    if (bB.lastElementChild.textContent !== lb) bB.lastElementChild.textContent = lb;
    z.classList.toggle('du-def', !att);
    temps.style.transform = `scaleX(${cl(1 - e.tPoss / M.PASSIF)})`;
    accro.style.transform = `scaleX(${cl(e.accro / (e.seuil || 1))})`; z.classList.toggle('du-contact', e.accro > .05 && jeu && att);
    S.maj(dt, v3(b.x, 0, b.z - 2));
  }
  nouveau(); montrer(0); S.prechauffer();
  let tScore = 0;
  const boucle = () => {
    if (MJ.el !== el) return;
    const dt = S.pas();
    if (!fini) {
      const moi = e.J[e.ctl[0]], suspendu = e.b.porteur === moi.i && moi.air && e.phase === 'jeu';   // un peu de ralenti pendant ma suspension
      let reste = dt * (suspendu ? .5 : trait.id !== null ? .6 : 1);   // et pendant que je dessine une passe
      while (reste > 1e-5) { const h = Math.min(1 / 120, reste); M.pas(e, h, [{mx: C.mx, mz: C.mz, a: C.a, b: C.b, ax: aim.x, ay: aim.y, passe: C.passe}]); C.passe = null; reste -= h; }
      evenements();
      if (e.t - tScore > .25 || e.t < tScore) { tScore = e.t; majScore(); if (aideVue && e.t - aideVue > 2.5) { miniAide(''); aideVue = 0; } if (!aideVue && e.t > 9 && e.t < 9.4) miniAide(''); }
    }
    montrer(dt);
    MJ.raf = requestAnimationFrame(boucle);
  };
  MJ.raf = requestAnimationFrame(boucle);
}
