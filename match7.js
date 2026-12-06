// Match 7 contre 7 dirigé au joystick (demande de Maël, 30 nov. 2026 : « un vrai match, comme un FIFA du handball »).
// Règles et physique, sans affichage (jeux3d.js montre, ce fichier calcule), sur les bases du duel (duel.js : profils des
// stats, visée, saut chargé, tir au sommet, contre, gardien). Terrain entier 40 × 20 : x = largeur (−10 à 10), z = longueur,
// buts en z = 0 et z = 40. L'équipe 0 attaque le but z = 0, l'équipe 1 le but z = 40. Joueurs 0 à 5 = champ de l'équipe 0
// (AG, ARG, DC, ARD, AD, PIV), 6 = son gardien ; 7 à 12 et 13 pour l'équipe 1.
// « Repère d'attaque » d'une équipe : x vers la droite de l'attaquant, z = distance au but qu'elle attaque (loc / mon).
// Une équipe sans commandes est jouée par l'ordinateur ; avec des commandes, le joueur dirige un seul de ses joueurs (le
// porteur en attaque, le défenseur le plus proche du ballon en défense), l'ordinateur place les autres.
// Tout vient d'une graine : même graine et mêmes commandes = même match (tests, et plus tard deux joueurs en ligne).
const Match7 = (() => {
  const D = typeof Duel !== 'undefined' ? Duel : require('./duel.js');
  const Math = D.Maths;   // les calculs identiques sur tous les appareils (voir duel.js) : jamais le Math du navigateur dans ce fichier
  const G = 9.81, R = .095, CHARGE = .45, PASSIF = 30;
  // Trois pas (demande de Maël, 4 déc. 2026 : « seul en contre-attaque laisse-le dribbler, en attaque placée 3 pas doivent suffire ») :
  // le porteur dribble librement tant qu'aucun défenseur de champ n'est à moins de SEUL mètres de lui, à sa hauteur ou devant lui ; sinon il a PAS3 mètres (3 pas)
  // balle en main (ballon tenu : y mettre la main est une faute). Au-delà (demande de Maël, 6 déc. 2026 : « si on dépasse les 3 pas il faut lancer
  // automatiquement le dribble, par contre le dribble devant un joueur est risqué car il peut piquer la balle ») : il dribble tout seul (pasD >= pasMax,
  // événement dribble) et continue d'avancer ; un défenseur à portée peut alors lui prendre le ballon : harceler (B) pour un joueur, avec DRIB_BONUS de
  // chance en plus ; un défenseur de l'ordinateur essaie tout seul, DRIB_REAC s après le début du dribble, à DRIB_ORDI fois la chance d'un joueur.
  const PAS3 = 3.6, SEUL = 3.2, PLACEE = 14, DRIB_BONUS = .1, DRIB_ORDI = .6, DRIB_REAC = .45;   // PLACEE : à moins de 14 m du but attaqué, c'est l'attaque placée ; plus loin (montée de balle, contre-attaque), le dribble est libre
  // Styles de jeu (4 déc. 2026) : chaque joueur a un style, celui de sa meilleure stat (à égalité : la première de la liste), qui change
  // un détail de son jeu. Champ : TIR, PAS, VIT, PHY, MEN, DÉF ; gardien : RÉF, PLA, PHY.
  const STYLES = {
    tir: {nom: 'Canonnier', texte: 'Ses tirs partent 6 % plus vite'}, pas: {nom: 'Meneur', texte: 'Ses passes vont 15 % plus vite'},
    vit: {nom: 'Flèche', texte: '4 pas balle en main au lieu de 3'}, phy: {nom: 'Roc', texte: 'Tient mieux au contact et saute plus haut'},
    men: {nom: 'Sang-froid', texte: 'Le tir parfait est plus facile à trouver'}, def: {nom: 'Verrou', texte: 'Vole le ballon et contre mieux'},
    'g-ref': {nom: 'Chat', texte: 'Réagit plus vite aux tirs'}, 'g-pla': {nom: 'Stratège', texte: 'Ferme mieux l’angle'}, 'g-phy': {nom: 'Pieuvre', texte: 'Plus d’envergure'}};
  function styleDe(s, gardien) { let m = '', v = -1; for (const k of gardien ? ['ref', 'pla', 'phy'] : ['tir', 'pas', 'vit', 'phy', 'men', 'def']) { const x = +(s && s[k]) || 0; if (x > v) { v = x; m = k; } } return gardien ? 'g-' + m : m; }
  function profil(s, gardien) {
    const st = styleDe(s, gardien), p = gardien ? D.profilGardien(s) : D.profilChamp(s);
    if (gardien) { if (st === 'g-ref') p.reac -= .012; else if (st === 'g-pla') p.place += .03; else p.env += .035; return p; }
    p.pasMax = PAS3 * (st === 'vit' ? 4 / 3 : 1); p.vPasse = st === 'pas' ? 1.15 : 1;
    if (st === 'tir') p.tir *= 1.06; else if (st === 'phy') { p.tenue = Math.min(1, p.tenue + .15); p.saut *= 1.05; } else if (st === 'men') p.fen *= 1.25; else if (st === 'def') { p.prise = Math.min(1, p.prise + .12); p.bloc += .03; }
    return p;
  }
  // Fatigue (4 déc. 2026) : chaque joueur de champ se fatigue de 0 à 1 sur le terrain (plus vite en courant, moins avec du PHY) et
  // récupère sur le banc et à la mi-temps ; au-delà de 0,45 il court moins vite, saute moins haut et tire moins fort (fatK : de 0 à 1).
  const fatK = j => cl(((j.fat || 0) - .45) / .55);
  const stat0 = () => ({b: 0, t: 0, p: 0, i: 0, a: 0});   // buts, tirs, passes décisives, ballons récupérés, arrêts
  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const u = s => cl(((s ?? 60) - 25) / 74);
  // le hasard du match : son état est e.ra (un entier), la fonction e.r() le fait avancer. Pas de fonction cachée : un match se copie.
  function brancher(e) { Object.defineProperty(e, 'r', {enumerable: false, configurable: true, writable: true, value: () => { e.ra = e.ra + 0x6D2B79F5 | 0; let t = Math.imul(e.ra ^ e.ra >>> 15, 1 | e.ra); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }}); return e; }
  // Mode joueur à deux en ligne : le match avance par pas fixes (TICK), se copie (copier : pour revenir quelques images en arrière quand la
  // commande de l'adversaire arrive en retard, puis rejouer) et se résume en une empreinte (deux appareils qui ont la même sont au même match).
  const TICK = 1 / 120;
  // Le ralenti est décidé par le moteur, d'après l'état du match et les commandes (pas par l'affichage) : deux joueurs en ligne ont donc
  // le même. Tir en vol : × 0,3, ou × 0,22 si c'est un joueur qui défend ce but (le temps de dessiner sa parade) ; le porteur d'un joueur est en
  // l'air avec le ballon : × 0,25 (le temps de dessiner son tir ; pas avant le tuto « tirer » : commande sansTir) ; un joueur dessine la course
  // d'un partenaire (commande dessin) : × 0,6.
  function rythme(e, cmds = []) {
    const T = e.tir && !e.tir.fini && !e.b.libre ? e.tir : null;
    if (T) return cmds[1 - T.f] ? .22 : .3;
    if (e.phase === 'jeu') for (const q of [0, 1]) { const c = cmds[q]; if (!c || c.sansTir) continue; const j = e.J[e.ctl[q]]; if (j.air && e.b.porteur === j.i) return .25; }
    return cmds.some(c => c && c.dessin) ? .6 : 1;
  }
  // un pas du match à deux joueurs ou seul : toujours TICK de temps réel, le temps de jeu suit le ralenti (e.rythme : celui de ce pas)
  // Une commande telle que le match la lit : rien d'autre, tout borné. Le téléphone l'applique à ses propres commandes avant de les jouer
  // et de les envoyer, le relais à celles qu'il reçoit : les deux jouent donc exactement les mêmes (propre(propre(c)) = propre(c)), et
  // un joueur qui modifie sa page ne peut pas envoyer un joystick plus grand que 1 ou des valeurs que le match ne prévoit pas.
  const TIRS_OK = ['appui', 'chabala', 'desaxe', 'hanche', 'lob', 'plongeant', 'roucoulette'];
  function propre(c) {
    if (!c || typeof c !== 'object') return {};
    const nb = (x, a, b) => { x = +x; return x > a ? (x < b ? (x === 0 ? 0 : x) : b) : x <= a ? a : 0; };
    let mx = nb(c.mx, -1, 1), mz = nb(c.mz, -1, 1); const n = Math.hypot(mx, mz); if (n > 1.001) { mx = mx / n; mz = mz / n; }
    const r = {mx, mz, a: !!c.a, b: !!c.b, ax: nb(c.ax, -1, 1), ay: nb(c.ay, -1, 1)};
    if (c.gardien) r.gardien = true; if (c.dessin) r.dessin = true;
    if (c.main && typeof c.main === 'object') r.main = {x: nb(c.main.x, -12, 12), y: nb(c.main.y, 0, 4)};
    if (c.tir && typeof c.tir === 'object') { const T = c.tir; r.tir = {ax: nb(T.ax, -2, 2), ay: nb(T.ay, -2, 2)}; if (TIRS_OK.indexOf(T.type) >= 0) r.tir.type = T.type; if (+T.cote) r.tir.cote = +T.cote > 0 ? 1 : -1; if (+T.dx) r.tir.dx = nb(T.dx, -1, 1); }
    const course = k => ({i: Math.floor(nb(k.i, 0, 13)), pts: k.pts.slice(0, 8).map(p => ({x: nb(p && p.x, -12, 12), z: nb(p && p.z, 0, 40)}))});
    if (c.course && typeof c.course === 'object' && Array.isArray(c.course.pts)) r.course = course(c.course);
    // schéma (plusieurs courses lancées d'un toucher, 4 au plus), changements demandés (postes de champ 0 à 5)
    if (Array.isArray(c.courses)) { const l = c.courses.slice(0, 4).filter(k => k && typeof k === 'object' && Array.isArray(k.pts)).map(course); if (l.length) r.courses = l; }
    if (Array.isArray(c.chg)) { const l = []; for (const x of c.chg.slice(0, 6)) { const k = Math.floor(nb(x, 0, 5)); if (l.indexOf(k) < 0) l.push(k); } if (l.length) r.chg = l; }
    return r;
  }
  function avancer(e, cmds = []) { e.rythme = rythme(e, cmds); return pas(e, TICK * e.rythme, cmds); }
  function copier(e) {
    const vu = new Map(), c = o => { if (o === null || typeof o !== 'object') return o; let n = vu.get(o); if (n) return n;
      if (Array.isArray(o)) { n = new Array(o.length); vu.set(o, n); for (let i = 0; i < o.length; i++) n[i] = c(o[i]); return n; }
      n = {}; vu.set(o, n); for (const k in o) { const v = o[k]; if (typeof v !== 'function') n[k] = c(v); } return n; };
    return brancher(c(e));
  }
  function empreinte(e) {
    let h = 2166136261 >>> 0; const f = x => { const v = Math.floor((+x || 0) * 100000 + .5) | 0; h = Math.imul(h ^ (v & 255), 16777619); h = Math.imul(h ^ (v >>> 8 & 255), 16777619); h = Math.imul(h ^ (v >>> 16 & 255), 16777619); h = Math.imul(h ^ (v >>> 24), 16777619); };
    f(e.n); f(e.ra); f(e.score[0]); f(e.score[1]); f(e.poss); f(e.b.porteur); f(e.b.x); f(e.b.y); f(e.b.z); f(e.horloge);
    for (const j of e.J) { f(j.x); f(j.z); f(j.y); f(j.vx); f(j.vz); f(j.air ? 1 : 0); f(j.exclu > e.t ? 1 : 0); f(j.fat); f(j.pasD); }
    return h >>> 0;
  }
  const ROLES = ['AG', 'ARG', 'DC', 'ARD', 'AD', 'PIV'], CHAINE = ['AG', 'ARG', 'DC', 'ARD', 'AD'];
  // places en attaque (repère d'attaque) et en défense 0-6 (x dans le repère de l'équipe qui attaque : l'ailier droit défend face à l'ailier gauche)
  const ATT = {AG: [-8.7, 2.3], ARG: [-5.2, 10.2], DC: [0, 11.3], ARD: [5.2, 10.2], AD: [8.7, 2.3], PIV: [.9, 6.7]};
  const DEFX = {AD: -7, ARD: -4.2, PIV: -1.4, DC: 1.4, ARG: 4.2, AG: 7};
  const zoneZ = (x, r) => Math.abs(x) <= 1.5 ? r : Math.sqrt(Math.max(0, r * r - (Math.abs(x) - 1.5) * (Math.abs(x) - 1.5)));
  const loc = (f, p) => f === 0 ? {x: p.x, z: p.z} : {x: -p.x, z: 40 - p.z};   // monde → repère d'attaque de l'équipe f (et l'inverse : même calcul)
  const mon = loc;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const gb = eq => eq * 7 + 6, champ = eq => [0, 1, 2, 3, 4, 5].map(i => eq * 7 + i);
  function horsZones(p) {   // au sol, aucun joueur de champ dans une zone ; ni hors du terrain
    for (const f of [0, 1]) { const l = loc(f, p), d = D.dZone(l.x, l.z);
      if (d < 6.03) { const cx = cl(l.x, -1.5, 1.5), k = 6.03 / Math.max(d, .01), w = mon(f, {x: cx + (l.x - cx) * k, z: Math.max(.01, l.z) * k}); p.x = w.x; p.z = w.z; } }
    p.x = cl(p.x, -9.7, 9.7); p.z = cl(p.z, .4, 39.6);
  }
  // cfg = {equipes: [{joueurs: [{role, nom, s}, × 6], gb: {nom, s}}, × 2], duree (secondes par mi-temps), graine}
  function creer(cfg) {
    const J = [];
    for (const eq of [0, 1]) {
      const E = cfg.equipes[eq];
      ROLES.forEach((role, i) => { const j = E.joueurs.find(x => x.role === role) || E.joueurs[i];
        J.push({i: J.length, eq, role, nom: j.nom, s: j.s, num: j.num, gaucher: !!j.gaucher, c: typeof j.c === 'string' ? j.c : undefined, style: styleDe(j.s), fat: 0, pasD: 0, st: stat0(), p: profil(j.s), x: 0, z: 20, y: 0, vx: 0, vz: 0, vy: 0, ch: 0, btn: false, air: false, tAir: 0, tApex: 0, h: 0, cap: 0, gele: 0, m: {}}); });
      J.push({i: J.length, eq, role: 'GB', gb: true, nom: E.gb.nom, s: E.gb.s, c: typeof E.gb.c === 'string' ? E.gb.c : undefined, style: styleDe(E.gb.s, true), st: stat0(), p: profil(E.gb.s, true), x: 0, z: eq === 0 ? 39.4 : .6, y: 0, vx: 0, vz: 0, vy: 0, air: false, cap: eq === 0 ? Math.PI : 0, hx: 0, hy: 1.15, plonge: null, m: {}});
    }
    const e = {t: 0, ra: (cfg.graine >>> 0) || 1, n: 0, J, duree: cfg.duree || 150, per: 1, horloge: cfg.duree || 150, phase: 'pause', tPause: 1.6, apres: null, score: [0, 0], poss: 0, tPoss: 0,
      b: {x: 0, y: 1, z: 20, porteur: -1, vol: null, libre: null}, tir: null, ctl: [2, 9], bPrev: [false, false], lu: [lecteur(), lecteur()], tuto: cfg.tuto || (cfg.duel ? duelSituation(0) : null), duel: cfg.duel ? {n: 0, N: Math.max(1, Math.min(9, +cfg.duel.manches || 5))} : null, accro: 0, contact: false, serie: 0, ia: [{}, {}], ev: [], stats: [{tirs: 0, arrets: 0}, {tirs: 0, arrets: 0}], appelT: [0, 0], chg: [0, 0], cele: null,
      // le banc : le remplaçant de chaque poste de champ (ou rien), dans l'ordre des postes ; une équipe sans banc se fatigue moins vite
      banc: [0, 1].map(eq => { const B = cfg.equipes[eq].banc; return Array.isArray(B) && B.length ? ROLES.map(role => { const r = B.find(x => x && x.role === role); return r ? {nom: r.nom, s: r.s, num: r.num, gaucher: !!r.gaucher, c: typeof r.c === 'string' ? r.c : undefined, fat: 0, st: stat0()} : null; }) : null; })};
    brancher(e); engagement(e, 0);
    // Moment (scénario court) : cfg.moment = {score: [a, b], reste (secondes), poss (qui a le ballon), exclu: [[joueur, secondes]]} ; on entre en 2e mi-temps
    if (cfg.moment && !cfg.tuto && !cfg.duel) { const m = cfg.moment; e.moment = true; e.per = 2; e.score = [Math.max(0, Math.floor(+m.score?.[0] || 0)), Math.max(0, Math.floor(+m.score?.[1] || 0))]; e.horloge = cl(+m.reste || 30, 5, e.duree);
      engagement(e, m.poss === 1 ? 1 : 0); for (const x of m.exclu || []) { const j = e.J[+x[0]]; if (j && !j.gb) j.exclu = +x[1] || 10; } }
    if (e.tuto) scenario(e);
    return e;
  }
  // ── tutos (demande de Maël, 30 nov. 2026 : « un tuto pour chaque geste ») : une situation d'entraînement qui recommence tant que le
  // geste demandé n'est pas fait ; pas d'horloge, pas de score. tuto = {geste, cote: 'att' | 'def', role}. Le geste réussi : événement « tuto-ok »
  function scenario(e) {
    const t = e.tuto, att = t.cote !== 'def', eq = att ? 0 : 1, role = t.role || 'DC', i = eq * 7 + ROLES.indexOf(role);
    // situation d'entraînement (t.avec = {n: mes coéquipiers, a: les adversaires}, par poste ; 'GB' ; 'D' = un défenseur juste en face de moi) :
    // seuls ces joueurs sont sur le terrain, les autres sont absents (ni joués, ni montrés). Sans t.avec : les deux équipes entières
    const A = t.avec, mi = ROLES.indexOf(role), mx = ATT[role][0];   // mi : mon joueur (toujours l'équipe 0)
    const enFace = A && (A.a || []).includes('D') ? champ(1).sort((x, y) => Math.abs(DEFX[e.J[x].role] - mx) - Math.abs(DEFX[e.J[y].role] - mx))[0] : -1;
    const present = j => !A || (j.i === mi && !A.seul) || j.i === enFace ||   // seul : sans mon joueur de champ (tuto du gardien : le tireur et mon gardien)
      ((j.eq === 0 ? A.n : A.a) || []).includes(j.role);
    for (const j of e.J) {
      Object.assign(j, {vx: 0, vz: 0, vy: 0, y: 0, air: false, ch: 0, btn: false, gele: 0, exclu: 0, g: null, place: null, m: {}});
      j.absent = !present(j); if (j.absent && !j.gb) j.exclu = 1e9;
      if (j.gb) { j.x = 0; j.z = j.eq === 0 ? 39.4 : .6; j.plonge = null; continue; }
      const l = j.eq === eq ? {x: ATT[j.role][0], z: ATT[j.role][1] + (j.role === 'PIV' ? 0 : 1.2)} : {x: DEFX[j.role], z: zoneZ(DEFX[j.role], 6.45)};
      if (j.i === enFace) { l.x = mx * .85; l.z = zoneZ(l.x, 6.45); }
      const w = mon(eq, l); j.x = w.x; j.z = w.z; j.cap = j.eq === 0 ? Math.PI : 0;
    }
    e.poss = eq; e.tPoss = 0; e.tir = null; e.accro = 0; e.ia = [{}, {}]; e.lu = [lecteur(), lecteur()];
    Object.assign(e.b, {porteur: i, vol: null, libre: null}); e.ctl = [att ? i : ROLES.indexOf(role), 9]; e.serie++; e.phase = 'jeu';
    recu(e, i);
  }
  // Duel 1 contre 1 (demande de Maël, 2 déc. 2026 : « applique les règles du match 7 contre 7 au duel ») : cfg.duel = {manches}. Les règles et
  // les commandes du match, dans une situation réduite qui alterne : j'attaque (mon demi-centre contre leur défenseur et leur gardien), puis
  // ils attaquent (leur demi-centre contre mon défenseur et mon gardien). Une attaque finit par un but, un tir manqué, une faute de l'attaquant,
  // un ballon perdu ou 14 secondes ; e.duel.N attaques chacun, puis mort subite ; e.score = les buts. Événements « manche », « perdu », « fin ».
  const DUEL_TEMPS = 14;
  const duelSituation = n => n % 2 === 0 ? {geste: null, cote: 'att', role: 'DC', avec: {n: [], a: ['D', 'GB']}} : {geste: null, cote: 'def', role: 'DC', avec: {n: ['GB'], a: ['DC']}};
  function duelSuite(e) {
    const d = e.duel; d.n++;
    if (d.n % 2 === 0 && d.n >= 2 * d.N && e.score[0] !== e.score[1]) { e.phase = 'fin'; e.ev.push('fin'); return; }
    e.tuto = duelSituation(d.n); scenario(e); e.ev.push('manche');
  }
  // engagement : l'équipe eq au centre avec son demi-centre, l'autre en défense devant sa zone
  function engagement(e, eq) {
    for (const j of e.J) {
      Object.assign(j, {vx: 0, vz: 0, vy: 0, y: 0, air: false, ch: 0, btn: false, gele: 0, place: null, m: {}});
      if (j.gb) { j.x = 0; j.z = j.eq === 0 ? 39.4 : .6; j.plonge = null; continue; }
      const l = j.eq === eq ? {x: j.role === 'DC' ? 0 : ATT[j.role][0] * .75, z: j.role === 'DC' ? 20.3 : j.role === 'PIV' ? 21 : 21.5 + Math.abs(ATT[j.role][0]) * .15}
        : {x: DEFX[j.role], z: zoneZ(DEFX[j.role], 6.45)};
      const w = mon(eq, l); j.x = w.x; j.z = w.z; j.cap = j.eq === 0 ? Math.PI : 0;
    }
    e.poss = eq; e.tPoss = 0; e.tir = null; e.accro = 0; e.ia = [{}, {}];
    Object.assign(e.b, {porteur: eq * 7 + 2, vol: null, libre: null}); e.ctl = [2, 9]; e.serie++;
    recu(e, eq * 7 + 2);
  }
  // Changement (4 déc. 2026) : le joueur de champ j sort, le remplaçant de son poste entre à sa place (son nom, ses stats, son style, sa
  // fatigue) ; le sortant va sur le banc, où il récupère. Demandé par la commande chg, fait au prochain arrêt de jeu (but, mi-temps) ou
  // quand son gardien a le ballon. L'ordinateur fait tourner tout seul (au début d'un arrêt de jeu) une équipe qui a un banc.
  function remplacer(e, j) {
    const B = e.banc[j.eq], k = j.i % 7, r = B && B[k]; if (!r || j.gb) return;
    B[k] = {nom: j.nom, s: j.s, num: j.num, gaucher: j.gaucher, c: j.c, fat: j.fat, st: j.st};
    Object.assign(j, {nom: r.nom, s: r.s, num: r.num, gaucher: r.gaucher, c: r.c, fat: r.fat, st: r.st, style: styleDe(r.s), p: profil(r.s)}); e.ev.push(`changement:${j.i}`);
  }
  function changements(e) {
    for (const eq of [0, 1]) { if (!e.banc[eq]) continue;
      const arret = e.phase === 'pause' || e.b.porteur === gb(eq);
      if (e.chg[eq] && arret) { for (let k = 0; k < 6; k++) if (e.chg[eq] >> k & 1) remplacer(e, e.J[eq * 7 + k]); e.chg[eq] = 0; }
      if (!e.humain[eq] && e.phase === 'pause' && e.chgP !== e.tPause + eq) { e.chgP = e.tPause + eq;
        for (const i of champ(eq)) { const j = e.J[i], r = e.banc[eq][i % 7]; if (r && j.fat > .5 && r.fat < j.fat - .25) remplacer(e, j); } }
    }
  }
  // les statistiques de chaque joueur (titulaires et remplaçants), par équipe : pour le relais, qui les donne au serveur (évolutions)
  const bilan = e => [0, 1].map(eq => e.J.filter(j => j.eq === eq).map(j => ({c: j.c, ...j.st})).concat((e.banc[eq] || []).filter(Boolean).map(r => ({c: r.c, ...r.st}))));
  const pause = (e, s, apres) => { e.phase = 'pause'; e.tPause = e.t + s; e.apres = e.tuto ? {tuto: true} : apres; };
  // Course dessinée (demande de Maël, 1er déc. 2026 : « dessiner une trajectoire depuis un joueur non porteur de balle le fasse bouger dans cette
  // direction, ça permettrait de faire des enclenchements ») : commandes course = {i: un de mes joueurs de champ sans ballon, pts: 8 points du sol
  // au plus}. Seulement quand mon équipe a le ballon. Il suit le trait en sprintant (jamais dans la zone : le trait est ramené à 6,7 m), attend 2 s au bout, puis reprend sa
  // place ; la course s'arrête s'il reçoit le ballon ou si le ballon est perdu. Arrivé au bout d'une course de 3 m ou plus : « geste:course ».
  function lancerCourse(e, eq, c) {
    const j = e.J[+c.i]; if (!j || j.eq !== eq || j.gb || j.absent || j.exclu > e.t || e.poss !== eq || e.b.porteur === j.i || e.phase !== 'jeu' || !Array.isArray(c.pts)) return;
    const pts = c.pts.slice(0, 8).map(p => { const L = loc(eq, {x: cl(+p.x || 0, -9.6, 9.6), z: cl(+p.z || 0, .5, 39.5)}); L.z = Math.max(L.z, zoneZ(L.x, 6.7)); return mon(eq, L); });
    if (!pts.length) return; let long = 0, a = j; for (const p of pts) { long += Math.hypot(p.x - a.x, p.z - a.z); a = p; }
    j.m.course = {pts, k: 0, t: e.t + 8, long, fin: false}; e.ev.push(`course:${j.i}`);
  }
  // (un joueur de l'ordinateur qui reçoit le ballon dans sa course lancée s'engage tout de suite : il a 3 pas et son élan)
  function recu(e, i) { const j = e.J[i], lance = !!(j.m && j.m.course && j.m.course.auto && !j.m.course.fin); if (j.m) { j.m.course = null; j.m.recuDe = null; } for (const q of e.J) { q.stoppe = false; q.pasD = 0; } e.serie++;
    e.ia[j.eq] = lance ? {drive: true, t0: null, td: e.t, hold: .12 + e.r() * .2, aim: null, err: null, w: 0, tw: 0} : {tDec: e.t + .45 + e.r() * .9}; e.accro = 0; }
  // ballon rendu à l'autre équipe (zone, jeu passif, tir manqué, arrêt) : son gardien relance
  function rendre(e, eq, pourquoi) {
    if (e.tuto) { if (pourquoi) e.ev.push(pourquoi); e.tir = null; e.b.vol = null; return pause(e, 1.1); }   // tuto : on recommence la situation
    const g = e.J[gb(eq)]; e.poss = eq; e.tPoss = 0; e.tir = null; for (const q of e.J) q.place = null;
    Object.assign(e.b, {porteur: g.i, vol: null, libre: null}); g.m.relance = e.t + .9; e.serie++; e.accro = 0; e.ia[eq] = {};
    if (pourquoi) e.ev.push(pourquoi);
  }
  // chemin (passe dessinée au doigt) : des points du sol que le ballon suit avant d'arriver dans les mains du receveur, qui court
  // vers le dernier point (une passe dans la course, ou qui contourne un défenseur)
  // o : {dos (sans interception, plus lente), rebond (au pivot), longue, kungfu (le receveur la prend en l'air)}
  function passer(e, de, a, chemin, o = {}) {
    const j = e.J[de], c = e.J[a], b = e.b, v = (j.gb ? 15 : (13 + 7 * (1 - (j.p.disp - .1) / .3)) * (j.p.vPasse || 1)) * (o.dos ? .82 : o.longue ? 1.25 : 1);
    const pts = [{x: j.x, z: j.z}, ...(chemin || [])]; let d = 0; for (let i = 1; i < pts.length; i++) d += dist(pts[i - 1], pts[i]);
    const fin = pts[pts.length - 1]; if (chemin) { c.m.appel = {x: fin.x, z: fin.z, t: e.t + 2.5}; d += Math.min(3, dist(fin, c)) * .5; } else d = dist(j, c);
    b.porteur = -1; b.vol = {type: 'passe', de, a, x0: j.x, y0: j.y + 1.7, z0: j.z, t0: e.t, T: Math.max(o.kungfu ? .5 : .2, d / v), vus: {}, pts: chemin ? pts : null, sansInter: !!o.dos, rebond: !!o.rebond, haut: o.longue ? 1.9 : o.kungfu ? 1.4 : 0};
    if (o.kungfu) { c.m.kungfu = e.t + b.vol.T;
      // Le gardien face au kung-fu (Maël, 1er déc. 2026 : « s'il fait une parade sur le premier saut il doit être en retard sur le deuxième tir, sinon
      // il est bien placé ») : il croit au tir du premier joueur selon la qualité de passe de celui-ci contre son propre placement (20 à 85 %).
      // S'il y croit, il part en parade du côté du premier tireur : hors de position, et 0,22 s de retard sur le tir du partenaire. Sinon il
      // se replace normalement entre le nouveau porteur et le centre du but. (Un gardien dirigé par un joueur décide lui-même.)
      const K = e.J[gb(1 - j.eq)], f = j.eq;
      if (!K.absent && !e.gardienH?.[1 - f] && !K.plonge && e.r() < cl(.5 + .5 * (cl((.4 - j.p.disp) / .3) - cl((K.p.place - .1) / .12)), .2, .85)) {
        const kx = loc(f, K).x, cote = Math.sign(loc(f, j).x - kx) || (e.r() < .5 ? -1 : 1);
        K.plonge = {x0: kx, x: cl(kx + cote * .9, -1.4, 1.4), y: 1.45, t0: e.t, t1: e.t + .28, f, z0: cl(loc(f, K).z, .55, 1.3), faux: true}; K.m.parti = e.t + b.vol.T + 1; e.ev.push('gardien-parti:' + (1 - f)); } }
    e.ev.push('passe'); e.serie++;
  }
  const qualite = j => { if (!j.air) return 0; const d = Math.abs(j.tAir - j.tApex); return d <= j.p.fen ? 1 : cl(1 - (d - j.p.fen) / Math.max(.1, j.tApex) * .85, .3, 1); };
  function lancer(b, tx, ty, tz, v) { const d = Math.hypot(tx - b.x, tz - b.z, ty - b.y), T = d / v; b.vx = (tx - b.x) / T; b.vz = (tz - b.z) / T; b.vy = (ty - b.y) / T + .5 * G * T; }
  function volBallon(b, dt) { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= G * dt; if (b.y < R && b.vy < 0) { const roule = b.vy > -.9;   // il ne rebondit presque plus : il roule (sans le frottement d'un rebond à chaque image, qui l'arrêtait net)
    b.y = R; b.vy *= -(b.rest ?? .74); if (roule) { b.vy = 0; return false; } b.vx *= .9; b.vz *= .9;   // rest : rebond plus mou (roucoulette : le ballon reste bas)
    // roucoulette : l'effet donné au ballon le fait tourner au rebond, il repart vers le point visé dans le but (cibleX)
    // (il repart droit vers le point visé, à 70 % de la vitesse à laquelle il est arrivé : Maël, 1er déc. 2026, « fais ralentir un peu le rebond, environ 30 % »)
    if (b.cibleX !== undefined && b.vz < 0) { const vh = Math.hypot(b.vx, b.vz) / .9 * .7, dx = b.cibleX - b.x, dz = -b.z, n = Math.hypot(dx, dz) || 1; b.vx = dx / n * vh; b.vz = dz / n * vh; b.cibleX = undefined; }
    return true; } return false; }
  // tir (comme le duel) : dans le repère d'attaque du tireur ; le gardien adverse réagit et va aussi loin qu'il peut
  // type : la variante du tir (combos) : appui (sans saut), hanche (sous le bras du défenseur : pas de contre), roucoulette (vrille au
  // rebond), lob, desaxe (parti à côté du contre : cote = −1 ou 1), chabala (feinte puis lob), plongeant (plus près, plus d'angle)
  function tirer(e, i, ax, ay, type = '', cote = 0, dx = .65) {   // dx : de combien le tir désaxé part à côté (mètres)
    const j = e.J[i], f = j.eq, L = loc(f, j);
    // kung-fu (Maël, 1er déc. 2026 : « il faut que le deuxième joueur tire pour réussir le kung-fu ») : le geste est fait quand le partenaire,
    // qui a reçu la passe en l'air, tire avant de retomber
    if (j.m.volee && j.air) { j.m.volee = false; e.ev.push(`geste:kung-fu:${i}`); }
    const sol = type === 'appui' || type === 'hanche', q = sol ? .62 : qualite(j), lobe = type === 'lob' || type === 'chabala';
    const c = D.viser(lobe ? ax * .5 : type === 'desaxe' ? cl(ax, -.9, .9) : ax, lobe ? .55 : type === 'roucoulette' ? -1 : ay), parfait = q >= 1 && !sol;
    const disp = j.p.disp * (1 + 2.4 * (1 - q)) * (type === 'desaxe' ? 1.5 : type === 'roucoulette' ? .8 : 1), ang = e.r() * Math.PI * 2, ray = disp * Math.sqrt(e.r());
    const tx = c.x + Math.cos(ang) * ray, ty = c.y + Math.sin(ang) * ray * .7;
    const lb = {x: L.x + (type === 'desaxe' ? cote * cl(dx, .3, .85) : 0), y: j.y + (type === 'hanche' ? 1 : sol ? 1.9 : 2.1), z: L.z - .25, vx: 0, vy: 0, vz: 0};
    if (type === 'plongeant') { lb.x *= .62; lb.z = Math.max(1.6, lb.z - 1.1); }
    // élan (demande de Maël, 2 déc. 2026 : « un malus à la vitesse de tir assez conséquent si je prends le shoot sans courir, sauf tir en
    // appui ») : la vitesse du tireur au moment du tir, 0 à l'arrêt, 1 à 3,2 m/s ou plus ; sans élan le ballon part à 68 % de sa vitesse
    const elan = type === 'appui' ? 1 : cl(Math.hypot(j.vx, j.vz) / 3.2), kElan = .68 + .32 * elan;
    const v = j.p.tir * (.72 + .28 * q) * kElan * cl(1.25 - L.z / 40, .8, 1) * (type === 'hanche' ? .8 : lobe ? .45 : 1) * (1 - .07 * fatK(j));   // de très loin, le tir perd de la force
    // Chabala (Maël, 1er déc. 2026 : « il doit passer juste au-dessus de la tête ») : feinte d'un tir fort vers le bas, le gardien se baisse, le
    // poignet casse et le ballon flotte juste au-dessus de sa tête (1,95 m à sa hauteur), puis retombe sous la barre, dans l'axe du gardien.
    // Ce n'est pas une grande cloche : on prend le vol le plus court qui passe au-dessus de lui.
    if (type === 'chabala') { const Kc = e.J[gb(1 - f)], lk = loc(f, Kc), zk = cl(lk.z, .55, 1.3), xk = lk.x + Math.cos(ang) * ray * .4; let T = .45, vy = 0;
      for (; T <= 1.2; T += .05) { vy = (1.5 - lb.y) / T + .5 * G * T; const tk = T * (lb.z - zk) / lb.z; if (lb.y + vy * tk - .5 * G * tk * tk >= 1.95) break; }
      lb.vx = (xk - lb.x) / T; lb.vz = -lb.z / T; lb.vy = vy; }
    else if (lobe) { const T = .95; lb.vx = (tx - lb.x) / T; lb.vz = (0 - lb.z) / T; lb.vy = (1.75 - lb.y) / T + .5 * G * T; }   // lob : en cloche, il retombe sous la barre
    // roucoulette (demande de Maël, 1er déc. 2026 : « avec le rebond sur le sol le ballon prend un effet et rentre dans le but ») : il part à côté
    // (90 cm au-delà du point visé, du côté opposé au tireur), touche le sol à 1,5 m du but, et l'effet le ramène dans le but
    else if (type === 'roucoulette') { lancer(lb, tx - (Math.sign(L.x - tx) || 1) * .9, R, 1.5, v); lb.cibleX = tx; lb.rest = .22; }   // c'est un tir en bas : il rebondit à peine et rentre au ras du sol (Maël, 1er déc. 2026)
    else if (ty < .12) lancer(lb, tx * .78 + lb.x * .05, R, 1.7, v); else lancer(lb, tx, Math.max(.2, ty), 0, v);
    const s = {...lb}; let tf = 0, reb = false;
    const K0 = e.J[gb(1 - f)], zG = cl(loc(f, K0).z, .55, 1.3);   // le plan du gardien : là où il s'est placé
    while (s.z > zG && tf < 3) { reb = volBallon(s, 1 / 240) || reb; tf += 1 / 240; }
    const K = e.J[gb(1 - f)], pg = K.p, kx = loc(f, K).x, sorti = K.m.sorti || 0, pas01 = cl((.4 - j.p.disp) / .3), men01 = cl((j.p.fen - .05) / .09);
    // le gardien réagit moins vite s'il vient de mordre à une feinte de tir, et sur la vrille d'une roucoulette
    // (0,03 s d'avance : placé plus près du tireur, il a moins de temps ; sans elle, les arrêts de l'ordinateur tombaient de 40 % à 26 % des tirs)
    const dispo = .03 + tf - pg.reac - (reb ? pg.rebond : 0) - (e.t < (K.m.feinte || 0) ? .12 : 0) - (e.t < (K.m.parti || 0) ? .22 : 0) - (type === 'roucoulette' ? .05 + .09 * pas01 : 0), d = Math.hypot(s.x - kx, (s.y - 1.15) * .9) * (1 - sorti * .1);
    const besoin = Math.max(0, d - pg.env), peut = pg.vit * Math.max(0, dispo), cadre = type === 'chabala' || (Math.abs(s.x) < 1.56 && s.y < 2.08);
    // lob : imparable par-dessus un gardien sorti, facile pour un gardien resté sur sa ligne ; chabala : il mord à la feinte selon le MEN du tireur
    // et ses propres réflexes (10 à 60 % d'arrêts : il reste debout, ou se relève à temps)
    const p = type === 'chabala' ? cl(.45 - .35 * men01 + .25 * cl((.25 - pg.reac) / .11), .1, .6) : type === 'lob' ? (sorti > .5 ? .12 : .9) : besoin <= 0 ? .93 : dispo <= 0 ? 0 : cl(.5 + (peut - besoin) / .7) * .97;
    const sauve = !K.absent && cadre && e.r() < p && !e.demoTir, k = sauve ? 1 : cl((peut + pg.env * .6) / Math.max(.2, d)) * .9;
    K.plonge = {x0: kx, x: kx + (s.x - kx) * k, y: 1.15 + (s.y - 1.15) * k, t0: e.t + Math.max(0, tf - Math.max(.12, dispo)), t1: e.t + tf, f, z0: zG};
    if (type === 'chabala' && !sauve) Object.assign(K.plonge, {x: kx, y: .45, t0: e.t});   // il a mordu à la feinte : il se baisse, le ballon passe au-dessus
    // gardien dirigé par un joueur (mode gardien : il dessine sa parade) : rien n'est décidé d'avance. Ses mains partent tout de suite mais
    // vont à la vitesse de ses stats (VIT et RÉF ; plus lentes s'il a mordu à une feinte, sur un rebond ou une vrille, ou lobé alors qu'il
    // est sorti) ; l'arrêt : ses mains à moins de « rayon » (PHY : envergure) du ballon quand il arrive
    const man = !!e.gardienH?.[1 - f] && !K.absent, lobe2 = lobe && sorti > .5;
    if (man) K.plonge = {x0: kx, x: kx, y: 1.15, t0: e.t, t1: e.t + tf, f, manuel: true, z0: zG};
    if (K.absent) K.plonge = null;
    e.tir = {f, de: i, elan, lb, sauve, q, parfait, rebond: reb, t0: e.t, type, cote, manuel: man, tf, arr: {x: s.x, y: s.y}, zG, rayon: pg.env * (lobe2 ? .5 : 1),
      // retour de Maël (1er déc. 2026 : « le gardien ne répond pas assez vite, impossible à arrêter pour un humain ») : ses mains vont bien plus vite
      // (4 à 10 m/s selon VIT et RÉF, au lieu de 1 à 4) : un bon gardien touche la lucarne s'il part dans la première moitié du vol
      vitG: pg.vit * cl(2.2 - 4 * (tf - dispo), .5, 1.7) * (lobe2 ? .3 : 1)};
    e.demoTir = false; e.b.porteur = -1; e.b.vol = {type: 'tir'}; e.stats[f].tirs++; j.st.t++; e.serie++;
    e.ev.push('tir'); if (parfait) e.ev.push('parfait:' + f);
    if (!type) e.ev.push(`geste:tirer:${i}`);
  }
  function ballon(e) {
    const b = e.b, dt = e.dt;
    if (b.libre) {   // ballon contré : il retombe, le contreur le ramasse
      volBallon(b.libre.lb, dt); const w = mon(b.libre.f, b.libre.lb); b.x = w.x; b.z = w.z; b.y = b.libre.lb.y;
      if (e.t >= b.libre.t && !e.J[b.libre.a].air) { const a = b.libre.a;   /* le contreur le ramasse une fois retombé (en l'air, l'ordinateur tirait aussitôt, de son camp) */ b.libre = null; b.porteur = a; e.poss = e.J[a].eq; e.tPoss = 0; e.tir = null; recu(e, a); e.J[a].st.i++; e.ev.push('recupere'); }
      return;
    }
    if (b.porteur >= 0) { const j = e.J[b.porteur]; b.x = j.x; b.y = j.y + 1.1; b.z = j.z; return; }
    const v = b.vol; if (!v) return;
    if (v.type === 'passe') {
      const c = e.J[v.a], k = cl((e.t - v.t0) / v.T);
      if (v.pts) {   // le long du chemin dessiné, le dernier point glissant vers le receveur à mesure qu'il arrive
        const P = v.pts, n = P.length - 1, fin = {x: P[n].x + (c.x - P[n].x) * k, z: P[n].z + (c.z - P[n].z) * k}, pt = i => i >= n ? fin : P[i];
        let L = 0; const seg = []; for (let i = 1; i <= n; i++) { const l = dist(pt(i - 1), pt(i)); seg.push(l); L += l; }
        let r = k * L, i = 0; while (i < n - 1 && r > seg[i]) { r -= seg[i]; i++; }
        const u2 = seg[i] ? cl(r / seg[i]) : 1, A = pt(i), B = pt(i + 1); b.x = A.x + (B.x - A.x) * u2; b.z = A.z + (B.z - A.z) * u2;
      } else { b.x = v.x0 + (c.x - v.x0) * k; b.z = v.z0 + (c.z - v.z0) * k; }
      b.y = v.rebond ? Math.max(R, (v.y0 * (1 - k) + (c.y + 1.2) * k) * Math.abs(Math.cos(Math.PI * k)))   // passe à rebond : elle touche le sol à mi-chemin
        : v.y0 + (c.y + 1.5 - v.y0) * k + Math.sin(Math.PI * k) * Math.max(v.haut || 0, Math.min(1.2, v.T * 1.1));
      // interception : un adversaire sur la trajectoire, bras tendus
      // (un défenseur qui tente l'interception ou fait de la dissuasion couvre plus large ; une passe dans le dos ne s'intercepte pas)
      if (k > .15 && k < .92 && !v.sansInter) for (const i of champ(1 - c.eq)) { const o = e.J[i], large = e.t < (o.m.inter || 0) ? 1.9 : o.m.gene === v.de ? 1.7 : (o.m.dissu?.ok && o.m.dissu.a === v.a) || o.m.guet === v.a ? 1.6 : 1; if (o.exclu > e.t || v.vus[i] || b.y > o.y + 2.35 || dist(o, b) > (.5 + .35 * o.p.prise) * large) continue;
        v.vus[i] = 1; if (e.r() < .45 + .45 * o.p.prise + (large > 1.6 ? .3 : 0)) { b.vol = null; b.porteur = i; e.poss = o.eq; e.tPoss = 0; recu(e, i); o.st.i++; e.ev.push('interception:' + o.eq); if (large > 1.6) e.ev.push(`geste:interception:${i}`); return; } }
      if (k >= 1) { b.vol = null; b.porteur = v.a; c.m.appel = null; recu(e, v.a); if (!e.J[v.de].gb) c.m.recuDe = v.de; if (c.gb) c.m.relance = e.t + .7;
        if (c.m.kungfu) { c.m.kungfu = 0; if (c.air) { c.m.volee = true; /* il a le ballon en l'air : son tir fera le kung-fu */ e.ev.push(`geste:reprise-volee:${v.a}`); } } if (v.rebond && e.ia[c.eq]) Object.assign(e.ia[c.eq], {drive: true, t0: null, td: e.t, hold: .2, aim: null, err: null, w: 0, tw: 0}); }
      return;
    }
    // tir en vol, dans le repère d'attaque du tireur
    const T = e.tir, lb = T.lb, f = T.f, n = 6;
    if (!T.fini && e.t - T.t0 > 2.5) { rendre(e, 1 - f, 'dehors'); return; }   // un tir qui n'arrive jamais au but (rebonds) : au gardien
    for (let s = 0; s < n; s++) {
      const z0 = lb.z;
      if (volBallon(lb, dt / n)) e.ev.push('rebond');
      if (T.fini) { if (lb.z < -.75) { lb.z = -.75; lb.vz = 0; lb.vx *= .2; } continue; }
      for (const i of champ(1 - f)) {   // contre : bras levés d'un défenseur, ou son corps
        const o = e.J[i], l = loc(f, o), haut = lb.y - o.y, ub = o.m.unBras && e.t < o.m.unBras.t ? (f === 0 ? o.m.unBras.w : -o.m.unBras.w) : 0;
        if (o.exclu > e.t || T.type === 'hanche' || T.type === 'lob' || T.type === 'chabala') continue;   // sous le bras, ou par-dessus : pas de contre
        // contre à un bras : le bras est décalé d'un côté (la réponse au tir désaxé, qui passe à côté d'un contre de face)
        const dxz = Math.hypot(lb.x - l.x - ub * .55, lb.z - l.z);
        if (T.type === 'desaxe' && ub !== T.cote) continue;
        if (haut > 0 && haut < 2.42 + o.p.bloc * .5 && dxz < (haut > 1.25 ? o.p.bloc + .1 : .3)) {
          lb.vz = Math.abs(lb.vz) * .25; lb.vx *= .3; lb.vy = 3.5; b.vol = null; b.libre = {lb, f, a: i, t: e.t + .5}; e.ev.push('contre:' + o.eq); return; }
      }
      const pl = e.J[gb(1 - f)].plonge;
      if (z0 > T.zG && lb.z <= T.zG && (T.manuel ? !!pl && Math.hypot(lb.x - pl.x, lb.y - pl.y) < T.rayon : T.sauve)) { e.stats[1 - f].arrets++; e.J[gb(1 - f)].st.a++; if (T.manuel) e.ev.push(`geste:arreter:${gb(1 - f)}`); rendre(e, 1 - f, 'arret:' + (1 - f)); return; }   // arrêt d'un gardien dirigé : le geste « arrêter »
      if (lb.z <= 0) {
        const poteau = (Math.abs(Math.abs(lb.x) - 1.54) < .1 && lb.y < 2.1) || (Math.abs(lb.y - 2.04) < .1 && Math.abs(lb.x) < 1.6);
        if (poteau) { rendre(e, 1 - f, 'poteau'); return; }
        if (Math.abs(lb.x) < 1.5 && lb.y < 2) { e.score[f]++; T.fini = true; e.but = {f, x: lb.x, y: lb.y, de: T.de}; e.ev.push('but:' + f); const bu = e.J[T.de]; bu.st.b++; if (bu.m.recuDe != null && e.J[bu.m.recuDe].eq === f) e.J[bu.m.recuDe].st.p++;
          pause(e, 2, {eng: 1 - f}); }
        else { rendre(e, 1 - f, 'dehors'); return; }
      }
    }
    const w = mon(f, lb); b.x = w.x; b.z = w.z; b.y = lb.y;
  }
  function bouger(e, j, c, frein) {
    if (e.t < j.gele) c = {};
    if (!j.air) {
      let mx = c.mx || 0, mz = c.mz || 0; const n = Math.hypot(mx, mz); if (n > 1) { mx /= n; mz /= n; }
      const vm = j.p.vmax * (1 - .16 * fatK(j)) * (j.btn ? .8 : 1) * frein, dx = mx * vm - j.vx, dz = mz * vm - j.vz, d = Math.hypot(dx, dz), a = j.p.acc * e.dt;
      if (d > a) { j.vx += dx / d * a; j.vz += dz / d * a; } else { j.vx += dx; j.vz += dz; }
      j.x += j.vx * e.dt; j.z += j.vz * e.dt;
      if (Math.hypot(j.vx, j.vz) > .6) j.cap = Math.atan2(j.vx, j.vz);
      if (c.btn && !(j.btn && j.ch >= 1)) { j.btn = true; j.ch = Math.min(1, j.ch + e.dt / CHARGE); }   // charge pleine : il saute sans attendre le relâché
      else if (j.btn) { j.h = j.p.saut * (1 - .1 * fatK(j)) * (.4 + .6 * j.ch) * (frein < 1 ? .75 : 1); j.vy = Math.sqrt(2 * G * j.h); j.tApex = j.vy / G;
        j.btn = false; j.ch = 0; j.air = true; j.tAir = 0; j.vx *= .92; j.vz *= .92; if (e.b.porteur === j.i) e.ev.push('saut'); }
      horsZones(j);
    } else {
      j.tAir += e.dt; j.x += j.vx * e.dt; j.z += j.vz * e.dt; j.y += j.vy * e.dt; j.vy -= G * e.dt;
      j.x = cl(j.x, -9.7, 9.7); j.z = cl(j.z, .6, 39.4);
      if (j.y <= 0) { j.y = 0; j.vy = 0; j.air = false; j.vx *= .3; j.vz *= .3; return true; }
    }
    return false;
  }
  const vers = (j, c, k = .4) => ({mx: cl((c.x - j.x) / k, -1, 1), mz: cl((c.z - j.z) / k, -1, 1)});
  // ── combos (demande de Maël, 30 nov. 2026 : « à l'instar de Street Fighter ») : la liste et les séquences sont celles de touches.js.
  // Un lecteur par équipe aux commandes : les directions successives du joystick (h, b, g, d dans le repère d'attaque : haut = vers le
  // but attaqué), sa rotation cumulée, les appuis sur les deux boutons. Chaque geste lancé : événement « geste:<nom>:<joueur> »
  // (jeux3d.js joue son animation, le tuto le valide) ; j.g = le geste en cours du joueur.
  const lecteur = () => ({dir: 'n', creux: false, hist: [], ang: null, rot: [], a0: false, b0: false, aT: -9, bT: -9, taps: [], pend: null, pendD: 0, lob: 0, dist: 0});
  const geste = (e, j, nom, T = .6, plus) => { j.g = {nom, t0: e.t, T, ...plus}; e.ev.push(`geste:${nom}:${j.i}`); };
  const p01 = {vit: j => cl((j.p.vmax - 4.4) / 2.6), pas: j => cl((.4 - j.p.disp) / .3), men: j => cl((j.p.fen - .05) / .09)};   // une stat du profil, de 0 à 1
  const adversaires = (e, j) => champ(1 - j.eq).map(i => e.J[i]).filter(o => !(o.exclu > e.t)).sort((x, y) => dist(x, j) - dist(y, j));
  const sauter = (j, k) => { j.h = j.p.saut * k; j.vy = Math.sqrt(2 * G * j.h); j.tApex = j.vy / G; j.air = true; j.tAir = 0; j.btn = false; j.ch = 0; };
  function coupFranc(e, por) {   // l'attaque garde le ballon mais repart de plus loin
    const L = loc(por.eq, por), n = Math.hypot(L.x, L.z) || 1, w = mon(por.eq, {x: L.x + L.x / n * 1.3, z: L.z + L.z / n * 1.3});
    por.x = w.x; por.z = w.z; horsZones(por); por.vx = por.vz = 0; por.gele = e.t + .7; por.btn = false; por.ch = 0; por.stoppe = false; e.accro = 0; e.ia[por.eq] = {tDec: e.t + .8}; e.ev.push('coup-franc:' + por.eq);
  }
  // débordement : feinte d'un côté, départ de l'autre (cote = 1 : il sort à sa droite) ; le défenseur en face est pris à contre-pied si sa DÉF ne suit pas la VIT
  function debordement(e, j, cote, adv) {
    geste(e, j, 'debordement', .55, {cote, elan: 1.3}); e.accro = 0;
    if (adv && dist(adv, j) < 2.6 && e.r() < cl(.55 + .6 * (p01.vit(j) - adv.p.prise), .25, .95)) { adv.gele = e.t + .7; geste(e, adv, 'contre-pied', .9); }
  }
  // demi-tour contact : pivot dos au défenseur, on ressort de l'autre côté ; le ballon est protégé (l'accroche repart de zéro)
  function demiTour(e, j, cote, adv) {
    geste(e, j, 'demi-tour-contact', .9, {cote, elan: .9}); e.accro = 0;
    if (adv) { geste(e, adv, 'defenseur-demi-tour', .9); if (e.r() < cl(.5 + .6 * (j.p.tenue - adv.p.prise), .2, .9)) adv.gele = e.t + .6; }
  }
  // feinte de tir : les défenseurs proches sautent au contre pour rien, le gardien mord (il réagira plus tard au vrai tir)
  function feinteTir(e, j) {
    geste(e, j, 'feinte-tir', .5, {bloque: true});
    const L = loc(j.eq, j);
    for (const o of adversaires(e, j)) if (!o.air && dist(o, j) < 3 && loc(j.eq, o).z < L.z + .5 && e.r() < cl(.45 + .5 * (p01.men(j) - o.p.prise), .15, .9)) { sauter(o, .7); o.m.serie = e.serie; }
    e.J[gb(1 - j.eq)].m.feinte = e.t + 1.3;
  }
  // feinte de passe : le défenseur le plus proche part du côté de la fausse passe
  function feintePasse(e, j, P) {
    geste(e, j, 'feinte-passe', .45);
    const o = adversaires(e, j)[0];
    if (o && dist(o, j) < 5 && e.r() < cl(.5 + .5 * (p01.pas(j) - o.p.prise), .2, .95)) o.m.leurre = {dx: P.mx * 2.2, dz: P.mz * 2.2, t: e.t + .6};
  }
  // croisé : remise au voisin (cote = 1 : celui de droite), qui croise derrière le passeur ; les défenseurs d'en face hésitent
  // Le croisé (demande de Maël, 1er déc. 2026 : « il faut que les deux joueurs échangent de place ») : le porteur s'engage vers son voisin
  // (cote = 1 : celui de droite) pour fixer le défenseur ; le voisin passe dans son dos, en sens inverse ; quand ils se croisent, remise courte
  // (impossible à intercepter) ; le voisin attaque la place que le porteur vient de quitter et le porteur prend celle du voisin : ils ont
  // échangé leurs places (j.place), jusqu'au prochain engagement ou changement de possession. Les défenseurs d'en face hésitent.
  const placeDe = j => j.place || j.role, auPoste = (e, eq, p) => champ(eq).find(i => placeDe(e.J[i]) === p);
  function croise(e, j, cote) {
    const k = CHAINE.indexOf(placeDe(j)), role = k < 0 ? null : CHAINE[k + cote]; if (!role) return false;
    const a = auPoste(e, j.eq, role); if (a === undefined || e.J[a].exclu > e.t) return false;
    const L = loc(j.eq, j), w = mon(j.eq, {x: L.x - cote * 1.1, z: Math.max(7.2, L.z - .6)}), v = e.J[a];
    geste(e, j, 'croise', 1.1, {cote, elan: 1, croise: {a, t: e.t + .85}}); v.m.appel = {x: w.x, z: w.z, t: e.t + 1.7}; v.m.croise = e.t + 1.7;
    for (const o of adversaires(e, j).slice(0, 2)) if (e.r() < .35 + .4 * p01.men(j)) o.gele = e.t + .3;
    return true;
  }
  function remiseCroise(e, j) {   // ils se croisent : la remise, et l'échange des places
    const g = j.g, v = e.J[g.croise.a], pj = placeDe(j), pv = placeDe(v);
    passer(e, j.i, v.i, null, {dos: true}); j.place = pv; v.place = pj; g.croise = null; g.elan = 0; g.T = e.t - g.t0 + .25;
    e.ev.push(`geste:croise-reception:${v.i}`); e.ev.push('croise-fait');
  }
  function passeLongue(e, j) {
    const l = champ(j.eq).filter(i => i !== j.i && !(e.J[i].exclu > e.t)).sort((x, y) => loc(j.eq, e.J[x]).z - loc(j.eq, e.J[y]).z), a = l.find(i => ligneLibre(e, j.i, i)) ?? l[0];
    if (a === undefined) return; passer(e, j.i, a, null, {longue: true}); geste(e, j, 'passe-longue', .6);
  }
  const NOM_TIR = {roucoulette: 'roucoulette', lob: 'lob', desaxe: 'tir-desaxe', chabala: 'chabala', plongeant: 'tir-plongeant', appui: 'tir-appui', hanche: 'tir-hanche'};
  function tirSpecial(e, j, type, c, cote = 0) { tirer(e, j.i, c.ax || 0, c.ay || 0, type, cote, c.dx ?? .65); if (type !== 'appui' && type !== 'hanche') geste(e, j, NOM_TIR[type], .6); }
  // en défense
  // Stopper le porteur (demande de Maël, 1er déc. 2026 : « juste lui foncer dessus doit suffire à lui faire arrêter son dribble, il ne peut donc
  // plus avancer ») : le défenseur que je dirige arrive vite au contact. Bien placé (entre le porteur et mon but) : le porteur arrête son dribble
  // (por.stoppe) : il ne peut plus avancer, il lui reste la passe ou le tir, jusqu'à ce que le ballon change de mains. Par-derrière : une fois
  // sur deux, 2 minutes ; sinon mon joueur perd un instant.
  function stopper(e, j, por) {
    geste(e, j, 'stopper', .5);
    if (loc(por.eq, j).z < loc(por.eq, por).z + .35) { por.stoppe = e.t + 3; por.vx = por.vz = 0;   /* stoppe = l'instant où ses 3 secondes sont passées */ por.btn = false; por.ch = 0; e.ev.push('dribble-stoppe:' + por.eq); if (e.ia[por.eq]) Object.assign(e.ia[por.eq], {drive: false, tDec: e.t + .35}); }
    else if (e.r() < .5) { j.exclu = e.t + 10; e.ev.push('exclusion:' + j.eq); } else j.gele = e.t + .6;
  }
  // Voler le ballon (demande de Maël, 1er déc. 2026 : « permette de récupérer la balle si l'adversaire dribble, mais tu restes un petit temps sur
  // place si tu es trop loin de lui ») : la main part vers le ballon, à n'importe quelle distance. À portée (1,3 à 1,8 m selon la DÉF) d'un porteur
  // qui dribble (au sol, en mouvement, pas stoppé) : ballon récupéré. Trop loin : mon joueur reste sur place 0,6 s. À portée d'un porteur qui ne
  // dribble pas (ballon tenu, en l'air) : la main touche le bras, coup franc.
  function voler(e, j, por, k = 1) {
    // une tentative à la fois (demande de Maël, 2 déc. 2026) : le geste (main vers le ballon) dure 0,9 s et ne se relance pas avant sa fin ;
    // pendant ce temps mon joueur, penché vers le ballon, se déplace à moitié moins vite
    if (e.t < (j.m.volT || 0)) return;
    j.m.volT = e.t + .9; geste(e, j, 'vol-ballon-essai', .9);
    const d = Math.hypot(por.x - j.x, por.z - j.z), portee = 1.3 + .5 * j.p.prise;
    if (d > portee) { j.gele = e.t + .6; j.vx = j.vz = 0; e.ev.push('vol-rate:' + j.eq); return; }
    const sousP = por.pasD > 0 && !e.tuto && !e.duel, tenu = sousP && por.pasD < por.p.pasMax;   /* ses 3 pas, ballon en main : pas de vol possible, c'est une faute */
    if (!por.air && !por.stoppe && !tenu && Math.hypot(por.vx, por.vz) > .8) {
      // une part de chance (demande de Maël, 2 déc. 2026 : à coup sûr, le vol était trop fort) : 50 % à niveau égal, de 20 à 80 % selon ma DÉF
      // contre sa PAS ; raté, la main touche quand même le ballon : il arrête son dribble, comme si je lui avais foncé dessus (3 secondes)
      if (e.demoVol || e.r() < k * cl(.5 + (sousP ? DRIB_BONUS : 0) + .6 * (j.p.prise - p01.pas(por)), .2, .85)) { e.b.porteur = j.i; e.poss = j.eq; e.tPoss = 0; recu(e, j.i); j.st.i++; e.ev.push('interception:' + j.eq); e.ev.push(`geste:vol-ballon:${j.i}`); }
      else { por.stoppe = e.t + 3; por.vx = por.vz = 0; por.btn = false; por.ch = 0; e.ev.push('vol-manque:' + j.eq); e.ev.push('dribble-stoppe:' + por.eq); if (e.ia[por.eq]) Object.assign(e.ia[por.eq], {drive: false, tDec: e.t + .35}); }
    }
    else { coupFranc(e, por); j.gele = e.t + .6; }
  }
  // Piéger (côté + rouge) : mon coéquipier le plus proche quitte sa place et fonce sur le porteur pendant 2,5 s ; s'il arrive à 1,5 m de lui alors
  // que je suis encore à moins de 2 m, le porteur est pris à deux : le ballon est à moi. Sinon son joueur est laissé libre pour rien.
  function pieger(e, j, por) {
    geste(e, j, 'pieger-essai', .5);
    const l = champ(j.eq).filter(i => i !== j.i && !(e.J[i].exclu > e.t)).sort((x, y) => dist(e.J[x], por) - dist(e.J[y], por));
    if (l.length) e.J[l[0]].m.piege = {t: e.t + 2.5, a: por.i, de: j.i};
  }
  // ce que font le joystick et les deux boutons du joueur h pour son joueur j : renvoie ses commandes de déplacement, et lance les gestes
  function combos(e, j, h) {
    const eq = j.eq, I = e.lu[eq], b = e.b, sg = eq === 0 ? 1 : -1, lx = (h.mx || 0) * sg, lz = (h.mz || 0) * sg, n = Math.hypot(lx, lz), t = e.t;
    const dir = n < .45 ? 'n' : Math.abs(lz) >= Math.abs(lx) ? (lz < 0 ? 'h' : 'b') : lx < 0 ? 'g' : 'd';
    let nouveau = false;
    // Lecture faite pour un pouce (retour de Maël, 1er déc. 2026 : « le temps entre les combos est trop dur pour un pouce humain », « le pouce reste
    // souvent appuyé sur l'écran ») : chaque direction prise est notée avec son début et sa fin. Un pouce qui glisse sans se lever :
    // - refait la même direction en revenant vers le centre (sous 0,6) puis en repartant (au-dessus de 0,8), sans passer par le point mort ;
    // - passe d'un côté à l'autre en arc : la direction traversée en chemin (moins de 0,2 s, entre deux directions opposées) ne compte pas.
    const der = I.hist[I.hist.length - 1];
    if (dir !== I.dir) { if (der && !der.fin) der.fin = t; if (dir !== 'n') { I.hist.push({d: dir, t}); nouveau = true; } I.dir = dir; I.creux = false; }
    else if (dir !== 'n') { if (n < .6) I.creux = true; else if (n > .8 && I.creux) { I.creux = false; if (der) der.fin = t; I.hist.push({d: dir, t}); nouveau = true; } }
    if (n > .55) { const a = Math.atan2(lx, -lz); if (I.ang !== null) { const da = Math.atan2(Math.sin(a - I.ang), Math.cos(a - I.ang)); if (Math.abs(da) < 1.2) I.rot.push({t, da}); else I.rot.length = 0; } I.ang = a; } else I.ang = null;   // un saut d'un bord à l'autre n'est pas une rotation
    while (I.hist.length > 6 || (I.hist.length > 1 && t - (I.hist[0].fin ?? t) > 2.5)) I.hist.shift();
    while (I.rot.length && t - I.rot[0].t > 1.3) I.rot.shift();
    const OPP = {g: 'd', d: 'g', h: 'b', b: 'h'}, F = I.hist.filter((x, i, H) => !(i > 0 && i < H.length - 1 && (x.fin ?? t) - x.t < .2 && H[i - 1].d === OPP[H[i + 1].d]));
    // les k dernières directions. 'total' : toute la suite en moins de d secondes (coups brefs : débordement, doubles coups) ;
    // 'apres' : la première peut être tenue aussi longtemps qu'on veut, la suite doit venir en moins de d secondes (passe au pivot)
    const suite = (k, d, mode = 'total') => { const l = F.slice(-k); return l.length === k && t - l[mode === 'apres' ? 1 : 0].t <= d ? l.map(x => x.d).join('') : ''; };
    const somme = d => I.rot.reduce((a, x) => a + (t - x.t <= d ? x.da : 0), 0), tour = d => Math.abs(somme(d)) * 180 / Math.PI;
    const vide = () => { I.hist.length = 0; I.rot.length = 0; };
    const aBas = !!h.a && !I.a0, bBas = !!h.b && !I.b0;
    if (aBas) I.aT = t; if (bBas) I.bT = t;
    I.a0 = !!h.a; I.b0 = !!h.b;
    // le bouton vert fait toujours sauter, même d'un appui bref (retour de Maël, 1er déc. 2026 : « souvent j'appuie mais ça ne saute pas » :
    // un appui de moins de 0,12 s ne faisait rien) ; un geste au bouton vert (tir en appui, feinte…) met I.aT dans le futur : pas de saut
    const c = {mx: h.mx, mz: h.mz, btn: !!h.a && t >= I.aT, ax: h.ax, ay: h.ay};
    I.dist += Math.hypot(j.vx, j.vz) * e.dt; if (I.dist > 3 && !I.couru) { I.couru = true; e.ev.push(`geste:courir:${j.i}`); }
    if (j.g && t - j.g.t0 < j.g.T && j.g.bloque) return {...c, mx: 0, mz: 0, btn: false};
    const por = b.porteur === j.i;
    if (por && !j.air) {   // ── en attaque, au sol ──
      I.lob = 0;
      const adv = adversaires(e, j)[0], dAdv = adv ? dist(adv, j) : 99, sD = suite(2, .6), s2 = suite(2, 1.1), sA = suite(2, 1.2, 'apres');   // sD : débordement (un coup bref puis l'autre côté) ; s2 : doubles coups ; sA : bas puis haut
      // débordement : gauche puis droite, ou l'inverse (il part du côté du 2e coup) ; pas pendant une passe en préparation (la feinte de passe inverse aussi le joystick)
      if (nouveau && (sD === 'gd' || sD === 'dg') && !h.b && !I.pend) { debordement(e, j, sD === 'gd' ? 1 : -1, adv); vide(); }
      else if (dAdv < 1.8 && tour(.9) >= 140 && !(j.g && t - j.g.t0 < j.g.T)) { demiTour(e, j, Math.sign(somme(.9)) || 1, adv); vide(); }
      // tir en appui : deux coups vers l'arrière puis vert (Maël, 1er déc. 2026 : « vers l'avant + saut » ne doit jamais être une combinaison : c'est la course d'élan de tous les tirs)
      else if (aBas && s2 === 'bb') { geste(e, j, 'tir-appui', .7, {tir: t + .25, type: 'appui', bloque: true}); vide(); I.aT = t + 9; c.btn = false; }
      if (bBas && h.a && j.btn) { feinteTir(e, j); vide(); j.btn = false; j.ch = 0; I.aT = t + 9; c.btn = false; }   // feinte de tir : il arme son saut (vert tenu), le rouge l'annule
      else if (bBas && b.porteur === j.i) {
        const q = tour(.6);
        if (q >= 70 && q < 200 && n > .5) { const a = cibleePasse(e, j, h.mx || 0, h.mz || 0); if (a >= 0) { passer(e, j.i, a, null, {dos: true}); geste(e, j, 'passe-dos', .5); } vide(); }
        else if (sA === 'bh' && j.role !== 'PIV' && !(e.J[eq * 7 + 5].exclu > e.t)) { passer(e, j.i, eq * 7 + 5, null, {rebond: true}); geste(e, j, 'passe-pivot', .5); vide(); }
        else if ((s2 === 'gg' || s2 === 'dd') && croise(e, j, s2 === 'dd' ? 1 : -1)) vide();   // croisé : deux coups vers le voisin, puis rouge
        else I.pend = {t, lx, lz, mx: h.mx || 0, mz: h.mz || 0};
      }
      if (I.pend && b.porteur === j.i) {   // passe : elle part au relâché (0,16 s au moins : le temps d'une feinte) ; maintenue = passe longue
        const P = I.pend, np = Math.hypot(P.lx, P.lz), dot = (lx * P.lx + lz * P.lz) / ((n || 1) * (np || 1));
        if (t - P.t < .5 && h.b && n > .5 && np > .5 && dot < -.4) { I.pend = null; feintePasse(e, j, P); }   // rouge encore tenu, joystick inversé dans la demi-seconde
        else if (!h.b && t - P.t >= .16) { I.pend = null; if (t - P.t >= .55) passeLongue(e, j); else { const a = cibleePasse(e, j, P.mx, P.mz); if (a >= 0) { passer(e, j.i, a); e.ev.push(`geste:passer:${j.i}`); } } }
      } else I.pend = null;
    } else if (por) {   // ── en l'air, après un saut ──
      c.btn = false; I.pend = null;
      if (h.tir) {   // tir dessiné au doigt : le trait donne le point visé et la variante du tir
        const T = h.tir, cc = {ax: cl(+T.ax || 0, -1.2, 1.2), ay: cl(+T.ay || 0, -1, 1), dx: +T.dx || .65}; I.lob = 0;
        e.demoTir = !!(T.demo && e.tuto);   // la démo d'un tuto montre le geste réussi : le gardien ne l'arrête pas (jamais hors d'un tuto)
        let type = ['roucoulette', 'lob', 'desaxe', 'chabala', 'plongeant', 'hanche'].includes(T.type) ? T.type : '';
        if (type === 'plongeant' && !['AG', 'AD', 'PIV'].includes(j.role)) type = '';
        if (type) { tirSpecial(e, j, type, cc, Math.sign(+T.cote || 0) || 1); if (type === 'hanche') geste(e, j, 'tir-hanche', .6); } else { c.tirer = true; c.ax = cc.ax; c.ay = cc.ay; }
      }
      else if (aBas) c.tirer = true;   // sans dessin (clavier) : un tir droit, visé au joystick ; les variantes ne se font plus qu'au trait
      else if (bBas) { const a = cibleePasse(e, j, h.mx || 0, h.mz || 0); if (a >= 0) { passer(e, j.i, a, null, {kungfu: true}); geste(e, j, 'kung-fu-passe', .6); } }
    } else if (e.poss !== eq && !j.air) {   // ── en défense ──
      // Défense (demande de Maël, 2 déc. 2026 : « on contre rarement, on perd trop souvent ») : je suis toujours le défenseur du porteur.
      // VERT = protéger le but : près du porteur au sol, neutraliser (il arrête son dribble, 3 secondes pour passer ou tirer) ; s'il arme ou saute,
      // ou de loin : contre ; côté + vert : contre à un bras. ROUGE = récupérer le ballon : bref = harceler (main sur le ballon : volé s'il dribble
      // à portée) ; tenu = gêner (bras écartés devant lui : ses passes s'interceptent mieux) ; côté + rouge = piéger (mon coéquipier le plus proche
      // vient le prendre à deux) ; pendant leur passe = interception. Mes coéquipiers suivent (e.defMode, 3 s) : après un vert ils restent bas,
      // prêts à m'aider ; après un rouge ils passent en homme à homme (dissuasion du non-porteur proche, interception sur le non-porteur éloigné).
      const P = b.porteur >= 0 && !e.J[b.porteur].gb ? e.J[b.porteur] : null, dP = P ? dist(P, j) : 99;
      j.m.dissu = null; j.m.gene = null; I.pend = null; I.lob = 0;
      const mode = m => { (e.defMode ||= [null, null])[eq] = {m, t: t + 3}; }, cote = Math.abs(lx) > .8 && Math.abs(lz) < .5;
      if (aBas) { mode('v');
        if (cote) { j.m.unBras = {w: Math.sign(h.mx || 0), t: t + 1.6}; e.ev.push(`geste:contre-un-bras:${j.i}`); }
        else if (P && !P.air && !P.btn && !P.stoppe && dP < 1.9 && t >= (j.m.stopT || 0)) { j.m.stopT = t + 1; stopper(e, j, P); I.aT = t + 9; c.btn = false; }   // neutraliser : pas de saut
      }
      if (bBas) { mode('r');
        if (b.vol?.type === 'passe') { j.m.inter = t + .55; geste(e, j, 'interception-essai', .55); j.vx += (h.mx || 0) * 4; j.vz += (h.mz || 0) * 4; }   // interception : il se jette dans la ligne de passe
        else { I.pendD = t; I.rCote = cote; }
      }
      if (I.pendD) {
        if (!h.b) { if (t - I.pendD < .3 && P) { if (I.rCote && t >= (I.piegeT || 0)) { I.piegeT = t + 3; pieger(e, j, P); } else voler(e, j, P); } I.pendD = 0; I.gene = false; }
        else if (t - I.pendD >= .3 && P) { mode('r'); j.m.gene = P.i;
          if (!I.gene && dP < 2.2 && loc(P.eq, j).z < loc(P.eq, P).z + .35) { I.gene = true; e.ev.push(`geste:gener:${j.i}`); } }
      }
    } else { I.pend = null; I.pendD = 0; }
    return c;
  }
  const ligneLibre = (e, a, c) => { const eq = e.J[a].eq, A = e.J[a], C = e.J[c], dx = C.x - A.x, dz = C.z - A.z, l2 = dx * dx + dz * dz || 1;
    if (e.J.some(o => o.eq !== eq && o.m.dissu?.ok && o.m.dissu.a === c && Math.hypot(o.x - C.x, o.z - C.z) < 1.7)) return false;   // dissuasion : un défenseur est sur ce receveur
    return champ(1 - eq).every(i => { const o = e.J[i], t = cl(((o.x - A.x) * dx + (o.z - A.z) * dz) / l2, .1, .95); return Math.hypot(A.x + dx * t - o.x, A.z + dz * t - o.z) > 1.1; }); };
  // ── l'ordinateur ────────────────────────────────────────────────────────────────────────────────────────────────
  // le porteur : il monte, fait tourner le ballon, puis l'un des joueurs s'engage (course dans l'intervalle, feinte, saut, tir)
  function iaPorteur(e, j) {
    const r = e.r, f = j.eq, L = loc(f, j), m = e.ia[f], pa = j.p, spot = ATT[placeDe(j)];
    const defs = champ(1 - f).map(i => ({o: e.J[i], l: loc(f, e.J[i])})), K = e.J[gb(1 - f)], kx = loc(f, K).x;
    if (j.air) {
      if (!m.aim) { const pres = defs.find(d => Math.abs(d.l.x - L.x) < .5 && d.l.z < L.z && L.z - d.l.z < 2.5);
        const cote = pres ? (pres.l.x > L.x ? -1 : 1) : kx > .1 ? -1 : kx < -.1 ? 1 : r() < .5 ? -1 : 1, bas = r() < .45, br = pa.disp * 1.2;
        m.aim = {ax: cote * (.72 - r() * .15) + (r() - .5) * br, ay: (bas ? (r() < .4 ? -1 : -.6) : .6) + (r() - .5) * br}; m.err ??= (r() + r() + r() - 1.5) * (.24 - .1 * pa.fen / .14); }
      return {btn: j.tAir >= Math.max(.07, j.tApex + m.err), ax: m.aim.ax, ay: m.aim.ay};
    }
    if (j.stoppe) { if (D.dZone(L.x, L.z) < 8.6) { m.t0 ??= e.t; m.hold ||= .25; return {btn: e.t - m.t0 < m.hold}; } m.drive = false; }   // dribble arrêté : un tir sur place s'il est assez près, sinon une passe
    if (L.z > 13.5 && !j.stoppe) { m.drive = false; m.tDec = Math.max(m.tDec || 0, e.t + .3); const c = mon(f, {x: spot[0] * .7, z: Math.max(10.5, spot[1])}); return vers(j, c, .6); }   // la montée de balle
    if (!m.drive) {
      if (e.t < (m.tDec || 0)) return j.pasD > .5 ? {} : vers(j, mon(f, {x: spot[0], z: spot[1]}), 1.2);   // sous pression, il garde ses pas pour s'engager
      const sansP = !!e.duel && champ(f).every(i => i === j.i || e.J[i].absent);   /* duel, situation réduite : personne à servir, il s'engage */
      const pD = sansP ? 1 : (['AG', 'AD', 'PIV'].includes(j.role) ? .6 : .08) + e.tPoss * .03;   // parti de l'arrêt, il n'a que 3 pas : il préfère servir un partenaire lancé
      if ((r() < pD || e.tPoss > 22) && !j.stoppe) Object.assign(m, {drive: true, t0: null, td: e.t, hold: .12 + r() * .33, aim: null, err: null, w: 0, tw: 0});
      else {   // une passe : au voisin, ou au pivot s'il est démarqué
        const k = CHAINE.indexOf(placeDe(j)), voisins = (k < 0 ? ['ARG', 'DC', 'ARD'] : [CHAINE[k - 1], CHAINE[k + 1]]).filter(Boolean);
        if (j.role !== 'PIV' && r() < .22) voisins.push('PIV'); if (k >= 0 && r() < .15) voisins.push(CHAINE[k + 2] || CHAINE[k - 2]);
        const c = voisins.map(x => auPoste(e, f, x)).filter(i => i !== undefined && i !== j.i && !(e.J[i].exclu > e.t) && ligneLibre(e, j.i, i));
        const lances = c.filter(i => e.J[i].m.course?.auto && !e.J[i].m.course.fin);   // un partenaire lancé vers la zone : servi 7 fois sur 10
        if (lances.length && r() < .85) return {passeA: lances[0]};
        if (c.length) return {passeA: c[Math.floor(r() * c.length)]};
        m.tDec = e.t + .3; return {};
      }
    }
    // il s'engage vers la zone ; défenseur devant lui : il change d'appui, et ne saute qu'une fois décalé
    const x = L.x * .65, c = {x, z: zoneZ(x, 6.3)};
    let mx = c.x - L.x, mz = c.z - L.z; const n = Math.hypot(mx, mz) || 1; mx /= n; mz /= n;
    const d = defs.filter(q => q.l.z < L.z + .2).sort((a, b) => dist(a.l, L) - dist(b.l, L))[0], dd = d ? dist(d.l, L) : 99, gene = d && dd < 2.6 && Math.abs(d.l.x - L.x) < 1;
    // défenseur devant lui : un seul changement d'appui, du côté libre, sans reculer (il n'a que 3 pas : plus de va-et-vient)
    if (gene) { if (!m.w) m.w = L.x - d.l.x >= 0 ? 1 : -1; mx = m.w * .9 + mx * .5; mz = Math.min(mz, -.45); const n2 = Math.hypot(mx, mz); mx /= n2; mz /= n2; }
    const duree = e.t - m.td, pret = (D.dZone(L.x, L.z) < 7.3 && !gene) || duree > 3.2;
    if (duree > 2.2 && gene && D.dZone(L.x, L.z) > 8.5) { m.drive = false; m.tDec = e.t; }   // bloqué loin du but : il ressort le ballon
    if (pret && m.t0 === null) m.t0 = e.t;
    if (m.t0 === null && j.pasD > 0 && pa.pasMax - j.pasD < .24 * Math.hypot(j.vx, j.vz)) { m.t0 = e.t; m.hold = .14; }   // ses 3 pas vont finir : il s'élève plutôt que de dribbler devant un défenseur
    const s = f === 0 ? 1 : -1;
    return {mx: mx * s, mz: (m.t0 !== null ? Math.min(mz, -.6) : mz) * s, btn: m.t0 !== null && e.t - m.t0 < m.hold};
  }
  function iaChamp(e, j) {
    const b = e.b, f = e.poss;
    if (j.m.course && (j.eq !== f || b.porteur === j.i || e.t > j.m.course.t)) j.m.course = null;   // ballon perdu, ballon reçu, ou course finie
    if (j.eq === f) {   // en attaque : à sa place (le receveur d'une passe va au ballon)
      if (b.porteur === j.i) return iaPorteur(e, j);
      if (j.m.course) { const co = j.m.course, der = co.k === co.pts.length - 1, pt = co.pts[co.k];   // course dessinée : il suit le trait, puis attend au bout
        if (Math.hypot(pt.x - j.x, pt.z - j.z) < (der ? .35 : .9)) { if (!der) co.k++; else if (!co.fin) { co.fin = true; co.t = e.t + (co.auto ? .6 : 2); if (co.long >= 3) e.ev.push(`geste:course:${j.i}`); } }
        return vers(j, co.pts[co.k], .3); }
      if (j.m.appel && e.t < j.m.appel.t && (b.vol?.a === j.i || e.t < (j.m.croise || 0))) return vers(j, j.m.appel, .3);   // receveur d'une passe, ou voisin d'un croisé qui passe dans le dos du porteur   // passe dessinée : il court là où elle arrive
      const s = ATT[placeDe(j)], P = b.porteur >= 0 ? loc(f, e.J[b.porteur]) : loc(f, b), recul = Math.max(0, P.z - 16);   // pendant la montée de balle, personne ne part seul devant
      const bouge = Math.sin(e.t * .9 + j.i * 2.1);
      return vers(j, mon(f, {x: s[0] + bouge * .5, z: s[1] + recul * .8 + (j.role === 'PIV' ? 0 : bouge * .4)}), .8);
    }
    // en défense : sa place devant la zone, décalée vers le ballon ; celui qui fait face au porteur sort sur lui, et saute au contre
    const P = loc(f, b), sx = DEFX[j.role] + (cl(P.x, -9, 9) - DEFX[j.role]) * .22, m = j.m, c = {x: sx, z: zoneZ(sx, 6.45)};
    const por = b.porteur >= 0 && !e.J[b.porteur].gb ? e.J[b.porteur] : null, cmd = {};
    m.dissu = null; m.guet = null;
    const hors = c => { if (D.dZone(c.x, c.z) < 6.15) { const k = 6.15 / Math.max(.1, D.dZone(c.x, c.z)), cx = cl(c.x, -1.5, 1.5); c.x = cx + (c.x - cx) * k; c.z *= k; } };   // jamais dans sa propre zone
    // pris à deux (piéger) : il fonce sur le porteur ; à 1,5 m de lui, avec le joueur qui l'a appelé encore à 2 m : ballon volé
    if (m.piege) { const q = e.J[m.piege.de];
      if (e.t > m.piege.t || !por || por.i !== m.piege.a) m.piege = null;
      else if (!por.air && dist(por, j) < 1.5 && dist(por, q) < 2) { m.piege = null; b.porteur = q.i; e.poss = q.eq; e.tPoss = 0; recu(e, q.i); q.st.i++; e.ev.push('interception:' + q.eq); e.ev.push(`geste:pieger:${q.i}`); return {}; }
      else return vers(j, por, .3); }
    if (e.humain?.[j.eq]) c.x = sx + (cl(P.x, -9, 9) - sx) * .25;   // coéquipiers d'un joueur : bas, resserrés vers le ballon
    // homme à homme : entre son attaquant et le porteur. Attaquant proche du porteur : dissuasion (collé à lui, on ne lui passe plus le ballon) ;
    // attaquant éloigné : il guette la passe, à 2,6 m de lui dans la ligne, et se jette dessus quand elle part
    const homme = por && e.marq?.[j.i] !== undefined ? e.J[e.marq[j.i]] : null;
    if (homme) { const pres = dist(homme, por) < 7.5, A = loc(f, homme), C = loc(f, por), dx = C.x - A.x, dz = C.z - A.z, n = Math.hypot(dx, dz) || 1, d = Math.min(pres ? 1 : 2.6, n * .5);
      c.x = A.x + dx / n * d; c.z = A.z + dz / n * d; hors(c);
      if (pres) m.dissu = {a: homme.i, ok: dist(j, homme) < 1.7}; else m.guet = homme.i; }
    if (b.vol?.type === 'passe' && m.guetV !== b.vol && e.marq?.[j.i] === b.vol.a && !m.dissu) { m.guetV = b.vol; m.inter = e.t + .55; geste(e, j, 'interception-essai', .55); const L = loc(f, b); c.x = L.x; c.z = L.z; hors(c); }
    if (por && (e.sortant === j.i || e.aide?.[j.eq] === j.i)) { const C = loc(f, por), gx = cl(C.x, -1.5, 1.5) * .6, dx = gx - C.x, dz = -C.z, n = Math.hypot(dx, dz) || 1;
      c.x = C.x + dx / n * .55; c.z = C.z + dz / n * .55; hors(c); }
    // il voit le jeu avec son temps de réaction : sa cible suit en retard (une feinte le prend à contre-pied)
    const w = mon(f, c), k = 1 - Math.exp(-e.dt / Math.max(.05, j.p.reac));
    m.tx = m.tx === undefined ? w.x : m.tx + (w.x - m.tx) * k; m.tz = m.tz === undefined ? w.z : m.tz + (w.z - m.tz) * k;
    Object.assign(cmd, vers(j, m.leurre && e.t < m.leurre.t ? {x: m.tx + m.leurre.dx, z: m.tz + m.leurre.dz} : {x: m.tx, z: m.tz}));
    if (por && (por.air || por.btn) && !j.air && m.serie !== e.serie && dist(por, j) < 2.8 && loc(f, j).z < loc(f, por).z + .5) {
      m.t0 ??= e.t; if (e.t - m.t0 < j.p.reac + .12 + .1 * j.p.prise) cmd.btn = e.t - m.t0 > j.p.reac; else { m.serie = e.serie; m.t0 = undefined; } }
    else if (!por || !(por.air || por.btn)) m.t0 = undefined;
    return cmd;
  }
  function gardiens(e) {
    for (const eq of [0, 1]) {
      const K = e.J[gb(eq)], f = 1 - eq, b = e.b;   // f : l'équipe qui attaque son but
      if (K.absent) continue;
      if (K.plonge?.manuel && e.tir && !e.tir.fini && e.mains?.[eq]) {   // ses mains vont vers le point demandé (x du monde, y = hauteur)
        const p = K.plonge, c = e.mains[eq], tx = cl(loc(f, {x: +c.x || 0, z: 0}).x, -2.3, 2.3), ty = cl(+c.y || 0, .1, 2.7), dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy), v = e.tir.vitG * e.dt;
        if (d > v) { p.x += dx / d * v; p.y += dy / d * v; } else { p.x = tx; p.y = ty; } }
      if (K.plonge) { const p = K.plonge, k = p.manuel ? 1 : cl((e.t - p.t0) / Math.max(.05, p.t1 - p.t0)), px = cl(p.x, -3, 3) /* un tir très à côté : il ne quitte pas son but */, w = mon(f, {x: p.x0 + (px - p.x0) * k * .8, z: p.z0 ?? .6});
        K.x = w.x; K.z = w.z; K.hx = p.x0 + (px - p.x0) * k; K.hy = 1.15 + (p.y - 1.15) * k; if (e.t > p.t1 + .9 && !e.tir) K.plonge = null; }
      else { const P = loc(f, b), l = loc(f, K), por = b.porteur >= 0 ? e.J[b.porteur] : null;
        // il sort fermer l'angle devant un tireur qui s'élance près de la zone (un lob passe alors par-dessus lui)
        const veut = por && por.eq === f && !por.gb && (por.air || por.btn) && P.z < 9.5 && Math.abs(P.x) < 5.5 ? 1 : 0; K.m.sorti = (K.m.sorti || 0) + (veut - (K.m.sorti || 0)) * Math.min(1, e.dt * 5);
        // placement (demande de Maël, 1er déc. 2026 : « il doit se placer entre le tireur et le centre du but ») : sur la ligne qui va du centre
        // du but au porteur (au ballon pendant une passe), à 90 cm du centre, plus loin quand il sort ; jamais hors des poteaux. Sa stat PLA
        // donne la vitesse à laquelle il se replace (2,2 à 4,8 m/s) : sur une passe rapide, un gardien mal placé arrive en retard
        const n = Math.hypot(P.x, P.z) || 1, ray = .9 + K.m.sorti * 1.1, c = e.poss === f ? {x: cl(P.x / n * ray, -1.3, 1.3), z: Math.max(.3, P.z / n * ray)} : {x: 0, z: .6};
        const v = (2.2 + 2.6 * cl((K.p.place - .1) / .12)) * e.dt, dx = c.x - l.x, dz = c.z - l.z, d = Math.hypot(dx, dz), k2 = d > v ? v / d : 1;
        const w = mon(f, {x: l.x + dx * k2, z: l.z + dz * k2}); K.x = w.x; K.z = w.z; K.hy = 1.15; }
      if (b.porteur === K.i && e.t >= (K.m.relance || 0)) {   // la relance : vers le demi-centre, sinon un arrière démarqué
        const c = [2, 1, 3].map(i => eq * 7 + i).find(i => ligneLibre(e, K.i, i)) ?? eq * 7 + 2; passer(e, K.i, c); }
    }
  }
  // le joueur dirigé par une équipe aux commandes : le porteur (ou le receveur de la passe) ; en défense, le plus proche du ballon
  function diriges(e, cmds) {
    const b = e.b;
    for (const eq of [0, 1]) {
      const c = cmds[eq]; if (!c) continue;
      const cible = b.porteur >= 0 ? b.porteur : b.vol?.type === 'passe' ? b.vol.a : -1;
      if (cible >= 0 && e.J[cible].eq === eq) { if (!e.J[cible].gb) e.ctl[eq] = cible; }
      else if (e.poss !== eq) {   // en défense : toujours le défenseur du porteur (du receveur pendant une passe), sans bouton pour changer
        const but = b.porteur >= 0 ? e.J[b.porteur] : b.vol?.type === 'passe' ? e.J[b.vol.a] : b;
        const ordre = champ(eq).filter(i => !(e.J[i].exclu > e.t)).sort((x, y) => dist(e.J[x], but) - dist(e.J[y], but)), cur = e.ctl[eq];
        if (!ordre.length) {}   // situation d'entraînement : mon seul joueur est exclu
        else if (!ordre.includes(cur)) e.ctl[eq] = ordre[0];
        else if (!e.J[cur].air && dist(e.J[cur], but) > dist(e.J[ordre[0]], but) + .8) e.ctl[eq] = ordre[0];   // un autre est nettement mieux placé
      }
    }
    e.ctlSerie = e.serie;
  }
  // la passe du joueur : vers le coéquipier dans la direction du joystick, sinon le plus proche
  function cibleePasse(e, j, mx, mz) {
    const n = Math.hypot(mx, mz); let mieux = -1, score = 1e9;
    for (const i of champ(j.eq)) { if (i === j.i || e.J[i].exclu > e.t) continue; const o = e.J[i], d = dist(o, j);
      const s = n > .3 ? Math.acos(cl(((o.x - j.x) * mx + (o.z - j.z) * mz) / (d * n || 1), -1, 1)) + d * .01 : d * .1;
      if (s < score) { score = s; mieux = i; } }
    return mieux;
  }
  // une image. cmds[eq] = {mx, mz (joystick), a (saut / tir / contre, maintenu), b (passe / changer), ax, ay (visée)} ou rien (ordinateur) ;
  // tir : {ax, ay, type, cote} = le tir dessiné, envoyé une seule fois ; gardien : true = cette équipe arrête elle-même les tirs, main : {x, y} = où vont ses mains
  function pas(e, dt, cmds = []) {
    e.dt = dt; e.t += dt; e.n++;
    if (e.phase === 'fin') return e;
    e.humain = [0, 1].map(q => !!cmds[q]); e.demoVol = !!(e.tuto && cmds[0]?.demo);   /* démo d'un tuto : le vol de ballon réussit toujours, pour montrer le geste */ e.gardienH = [0, 1].map(q => !!cmds[q]?.gardien); e.mains = [0, 1].map(q => cmds[q]?.main || null);
    for (const q of [0, 1]) { const c = cmds[q]; if (!c) continue;
      if (c.course) lancerCourse(e, q, c.course);
      if (c.courses) for (const k of c.courses) lancerCourse(e, q, k);   // un schéma : plusieurs courses d'un toucher
      if (c.chg) for (const k of c.chg) if (k >= 0 && k < 6) e.chg[q] ^= 1 << k; }   // demander un changement, ou l'annuler
    changements(e);
    const b = e.b, jeu = e.phase === 'jeu';
    if (e.phase === 'pause' && e.t >= e.tPause) {
      const a = e.apres; e.apres = null; e.phase = 'jeu';
      if (a?.fin) { e.phase = 'fin'; e.ev.push('fin'); return e; }
      if (a?.tuto) { if (e.duel) duelSuite(e); else scenario(e); }
      else if (a?.eng !== undefined) { engagement(e, a.eng); e.ev.push('engagement'); }
    }
    if (jeu && e.duel) e.tPoss += dt;
    if (jeu && !e.tuto) {
      e.horloge -= dt; e.tPoss += dt;
      if (e.horloge <= 0 && !e.tir) { if (e.per === 1) { e.per = 2; e.horloge = e.duree; e.ev.push('mi-temps'); for (const j of e.J) if (!j.gb) j.fat = Math.max(0, j.fat - .3); for (const B of e.banc) for (const r of B || []) if (r) r.fat = Math.max(0, r.fat - .5); pause(e, 3, {eng: 1}); } else { e.horloge = 0; e.ev.push('sifflet-fin'); pause(e, 1.5, {fin: true}); } }
    }
    diriges(e, cmds);
    // qui sort sur le porteur : le défenseur dont la place est la plus proche de lui
    e.sortant = -1;
    if (b.porteur >= 0 && !e.J[b.porteur].gb) { const C = loc(e.poss, e.J[b.porteur]); if (C.z < 12.5) e.sortant = champ(1 - e.poss).filter(i => !(e.J[i].exclu > e.t)).sort((x, y) => Math.abs(DEFX[e.J[x].role] - C.x) - Math.abs(DEFX[e.J[y].role] - C.x))[0]; }
    // équipe dirigée par un joueur : c'est lui qui sort sur le porteur. Ses coéquipiers : bas, et le plus proche du porteur vient l'aider s'il est
    // passé (e.aide) ; après une action rouge (e.defMode 'r'), homme à homme (e.marq : à chaque défenseur l'attaquant sans ballon le plus en face)
    e.aide = [-1, -1]; e.marq = {};
    { const dq = 1 - e.poss; if (e.humain[dq] && e.phase === 'jeu') { e.sortant = -1; const f = e.poss, M = e.J[e.ctl[dq]], por2 = b.porteur >= 0 && !e.J[b.porteur].gb ? e.J[b.porteur] : null;
      const autres = champ(dq).filter(i => i !== e.ctl[dq] && !(e.J[i].exclu > e.t)), dm = e.defMode?.[dq];
      if (por2 && loc(f, por2).z < 12.5 && (!M || M.exclu > e.t || e.t < (M.gele || 0) || loc(f, M).z > loc(f, por2).z + .3) && autres.length) e.aide[dq] = autres.slice().sort((x, y) => dist(e.J[x], por2) - dist(e.J[y], por2))[0];
      if (dm && dm.m === 'r' && e.t < dm.t) { const A = champ(f).filter(i => i !== b.porteur && !(e.J[i].exclu > e.t));
        for (const i of autres.slice().sort((x, y) => DEFX[e.J[x].role] - DEFX[e.J[y].role])) { if (!A.length) break; A.sort((x, y) => Math.abs(loc(f, e.J[x]).x - DEFX[e.J[i].role]) - Math.abs(loc(f, e.J[y]).x - DEFX[e.J[i].role])); e.marq[i] = A.shift(); } } } }
    // Courses des partenaires (demande de Maël, 4 déc. 2026 : « en attaque placée favorise des courses avant que je fasse la passe ») : toutes
    // les 2 à 3 secondes, un voisin du porteur s'engage tout seul vers la zone (un ailier : le long de la zone) ; servi dans sa course, il a
    // ses 3 pas et son élan. Une seule course à la fois par équipe ; pas dans une situation d'entraînement.
    if (jeu && !e.tuto && b.porteur >= 0 && !e.J[b.porteur].gb) { const P = e.J[b.porteur], f = P.eq, PL = loc(f, P);
      if (PL.z < 13.5 && e.t >= e.appelT[f] && !champ(f).some(i => e.J[i].m.course)) {
        const k = CHAINE.indexOf(placeDe(P)), l = (k < 0 ? ['ARG', 'ARD'] : [CHAINE[k - 1], CHAINE[k + 1]]).filter(Boolean).map(x => auPoste(e, f, x)).filter(i => i !== undefined && !(e.J[i].exclu > e.t) && !e.J[i].air);
        e.appelT[f] = e.t + 1.8 + e.r() * 1.4;
        if (l.length) { const a = e.J[l[Math.floor(e.r() * l.length)]], s = ATT[placeDe(a)], aile = Math.abs(s[0]) > 8, x = aile ? s[0] * .72 : s[0] * .55 + PL.x * .2;
          a.m.course = {pts: [mon(f, {x, z: zoneZ(x, aile ? 7 : 8.3)})], k: 0, t: e.t + 2.4, long: 0, fin: false, auto: true}; e.ev.push(`appel:${a.i}`); } } }
    // fatigue : sur le terrain elle monte (plus vite en courant, moins avec du PHY ; une équipe sans banc : à 60 %), sur le banc elle redescend
    if (jeu && !e.tuto) { for (const j of e.J) if (!j.gb && !(j.exclu > e.t)) j.fat = Math.min(1, j.fat + (.0035 + .0045 * cl(Math.hypot(j.vx, j.vz) / j.p.vmax)) * (1.15 - .3 * j.p.tenue) * (e.banc[j.eq] ? 1 : .6) * dt);
      for (const B of e.banc) for (const r of B || []) if (r) r.fat = Math.max(0, r.fat - .006 * dt); }
    let atterri = -1; e.contact = false;
    for (const j of e.J) {
      if (j.gb) continue;
      const h = cmds[j.eq] && e.ctl[j.eq] === j.i ? cmds[j.eq] : null, actif = e.phase === 'jeu';
      if (j.exclu > e.t) { j.x = 10.7; j.z = 20 + (j.eq ? -3 : 3) + (j.i % 7) * .5; j.vx = j.vz = 0; j.y = 0; j.air = false; continue; }   // exclu : sur le côté
      let c = !actif ? {} : h ? combos(e, j, h) : iaChamp(e, j), frein = 1;
      const g = j.g && e.t - j.g.t0 < j.g.T ? j.g : null;
      if (actif && g) {
        if (g.tir && e.t >= g.tir && b.porteur === j.i) { g.tir = 0; tirSpecial(e, j, g.type, c); }   // tir en appui, tir à la hanche : après l'armé
        if (g.croise && b.porteur === j.i && (e.t >= g.croise.t || (e.t - g.t0 > .25 && dist(j, e.J[g.croise.a]) < 1.7))) remiseCroise(e, j);
        if (g.elan) { const s2 = j.eq === 0 ? 1 : -1; c.mx = g.cote * .8 * s2; c.mz = -.6 * s2; c.btn = false; frein = g.elan; }   // débordement, demi-tour : la course du geste
      }
      // kung-fu : le receveur court vers la zone et saute pour prendre la passe en l'air (tout seul, tant que le joueur ne le dirige pas)
      if (actif && j.m.kungfu && b.vol?.a === j.i && !j.air) { const L = loc(j.eq, j), k = 6.25 / Math.max(.1, D.dZone(L.x, L.z)), cx = cl(L.x, -1.5, 1.5);
        if (j.m.kungfu - e.t < .15) { sauter(j, .9); /* il saute tard : il lui reste du temps en l'air pour tirer */ const w = mon(j.eq, {x: 0, z: 0}), dn = Math.hypot(w.x - j.x, w.z - j.z) || 1; j.vx = (w.x - j.x) / dn * 3.5; j.vz = (w.z - j.z) / dn * 3.5; }
        else if (!h || Math.hypot(h.mx || 0, h.mz || 0) < .2) Object.assign(c, vers(j, mon(j.eq, {x: cx + (L.x - cx) * k, z: L.z * k}), .3)); }
      if (j.m.dissu?.ok || j.m.gene != null) frein *= .8;   // bras écartés devant son attaquant
      if (e.t < (j.m.volT || 0)) frein *= .5;   // en plein geste de vol de ballon
      if (j.m.interFin === undefined && j.m.inter) j.m.interFin = j.m.inter;
      if (j.m.interFin && e.t >= j.m.interFin) { if (b.porteur !== j.i) j.gele = e.t + .35; j.m.interFin = j.m.inter = 0; }
      // le receveur d'un croisé court seul vers sa place tant que le joueur ne touche pas au joystick
      if (actif && h && j.m.appel && e.t < j.m.appel.t && b.vol?.a === j.i && Math.hypot(h.mx || 0, h.mz || 0) < .2) Object.assign(c, vers(j, j.m.appel, .3));
      if (actif && b.porteur === j.i) {
        if (c.passeA !== undefined) passer(e, j.i, c.passeA);
        else if (j.air && (h ? c.tirer : c.btn && !j.btnAir)) tirer(e, j.i, c.ax || 0, c.ay || 0);
      }
      j.btnAir = j.air && !!c.btn; if (!j.air) j.m.volee = false;   // retombé sans tirer : pas de kung-fu
      if (b.porteur === j.i && e.accroPrev && !g?.elan) frein *= .55;
      if (b.porteur === j.i && j.stoppe && !j.air) frein = 0;
      const enAir = j.air;
      if (bouger(e, j, j.air ? {} : c, frein) && b.porteur === j.i) atterri = j.i;
      // trois pas : sous la pression d'un défenseur (à moins de SEUL mètres), le porteur a 3 pas balle en main ; ensuite il dribble tout seul, et un défenseur à portée peut lui prendre le ballon
      if (actif && !e.duel /* duel 1 contre 1 : personne à qui passer, le dribble reste libre */ && b.porteur === j.i && !j.air && !j.stoppe && !g?.elan && loc(j.eq, j).z < PLACEE && champ(1 - j.eq).some(i => !(e.J[i].exclu > e.t) && dist(e.J[i], j) < SEUL && loc(j.eq, e.J[i]).z < loc(j.eq, j).z + .5)) {   /* un défenseur revenu à sa hauteur ou devant lui ; un adversaire qui le poursuit ne compte pas */
        j.pasD += Math.hypot(j.vx, j.vz) * dt;
        if (j.pasD >= j.p.pasMax && j.pasD - Math.hypot(j.vx, j.vz) * dt < j.p.pasMax) { e.dribT = e.t; e.appelT[j.eq] = Math.min(e.appelT[j.eq], e.t + .2); e.ev.push('dribble:' + j.eq); }   /* ses 3 pas sont faits : il dribble */
        /* dribble devant un défenseur : celui de l'ordinateur le plus proche, à portée, tente de prendre le ballon */
        if (j.pasD >= j.p.pasMax && Math.hypot(j.vx, j.vz) > .8 && !e.humain[1 - j.eq] && !e.tuto && e.t - (e.dribT || 0) > DRIB_REAC) { const d = champ(1 - j.eq).map(i => e.J[i]).filter(q => !(q.exclu > e.t) && !q.air && !(q.gele > e.t) && dist(q, j) < 1.3 + .5 * q.p.prise).sort((x, y) => dist(x, j) - dist(y, j))[0]; if (d) voler(e, d, j, DRIB_ORDI); } }
      if (h && !enAir && j.air) e.ev.push(`geste:${b.porteur === j.i ? 'sauter' : j.eq !== e.poss ? 'contrer' : 'sauter'}:${j.i}`);
    }
    for (const eq of [0, 1]) e.bPrev[eq] = !!cmds[eq]?.b;
    if (atterri >= 0 && e.phase === 'jeu') { const j = e.J[atterri], L = loc(j.eq, j); if (D.dZone(L.x, L.z) < 6 || D.dZone(-L.x, 40 - L.z) < 6) rendre(e, 1 - j.eq, 'zone:' + j.eq); }
    // contacts : on ne se traverse pas ; un défenseur placé entre le porteur et le but l'accroche, tenu assez longtemps = coup franc
    const por = b.porteur >= 0 && !e.J[b.porteur].gb ? e.J[b.porteur] : null;
    for (let i = 0; i < 14; i++) for (let k = i + 1; k < 14; k++) {
      if (por && !por.air && !por.stoppe && e.phase === 'jeu') { const o = e.J[i] === por ? e.J[k] : e.J[k] === por ? e.J[i] : null;   // « foncer dessus » : au moins 2,2 m/s vers lui, au contact
        if (o && o.eq !== por.eq && !o.gb && !o.air && !(o.exclu > e.t) && cmds[o.eq] && e.ctl[o.eq] === o.i && e.t >= (o.m.stopT || 0) && !(o.g && e.t - o.g.t0 < o.g.T)) { const ux = por.x - o.x, uz = por.z - o.z, n = Math.hypot(ux, uz) || 1;
          if (n < .95 && (o.vx * ux + o.vz * uz) / n >= 2.2) { o.m.stopT = e.t + 1; stopper(e, o, por); } } }
      const p = e.J[i], q = e.J[k]; if (p.gb || q.gb || p.exclu > e.t || q.exclu > e.t) continue;   // ni gardien, ni joueur sorti (exclu, absent d'une situation)
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (por && p.eq !== q.eq && (p === por || q === por) && !p.air && !q.air) { const o = p === por ? q : p, lp = loc(por.eq, por), lo = loc(por.eq, o);
        if (d < .8 + .2 * o.p.prise && lo.z < lp.z + .35 && !(o.exclu > e.t) && !(por.g?.elan && e.t - por.g.t0 < por.g.T)) { e.contact = true; e.seuil = cl(.9 + .6 * por.p.tenue - .45 * o.p.prise, .5, 1.5); } }
      if (d < .8 && Math.abs(p.y - q.y) < 1.2) { const m = (.8 - d) / Math.max(d, .01) * .5; p.x += dx * m; p.z += dz * m; q.x -= dx * m; q.z -= dz * m; if (!p.air) horsZones(p); if (!q.air) horsZones(q); }
    }
    if (e.contact && e.phase === 'jeu') { e.accro += dt; if (e.accro >= e.seuil) coupFranc(e, por); }
    else e.accro = Math.max(0, e.accro - dt * 2);
    e.accroPrev = e.contact;
    if (e.phase === 'jeu' && e.tPoss > (e.duel ? DUEL_TEMPS : PASSIF) && por && !por.air) rendre(e, 1 - e.poss, 'passif:' + e.poss);
    // dribble arrêté (stopper) : comme en vrai, 3 secondes pour passer ou tirer, sinon le ballon est rendu
    else if (e.phase === 'jeu' && por && por.stoppe && !por.air && e.t > por.stoppe && b.porteur === por.i) rendre(e, 1 - por.eq, 'trois-secondes:' + por.eq);
    gardiens(e);
    ballon(e);
    if (e.duel && e.phase === 'jeu' && e.poss !== (e.tuto.cote === 'def' ? 1 : 0)) { e.ev.push('perdu:' + (1 - e.poss)); pause(e, 1.1); }   /* duel : ballon perdu, l'attaque est finie */
    if (e.tuto && !e.tuto.ok && e.ev.some(x => { const [k, n, i] = x.split(':'); return k === 'geste' && n === e.tuto.geste && e.J[+i]?.eq === 0; })) { e.tuto.ok = true; e.ev.push('tuto-ok'); }
    return e;
  }
  // Démos des tutos (demande de Maël, 1er déc. 2026 : « une démo avec la vitesse du combo et le résultat visuel, un ordi le fait à ta
  // place ») : pour chaque geste, les commandes qu'un joueur ferait, à sa vitesse. Une étape = {c: commandes (ou fonction (e, j, u) → commandes,
  // u de 0 à 1), t: sa durée en secondes de jeu, j: fin anticipée quand cette condition est vraie} ou {trait: forme du tir dessiné}.
  // Mon équipe attaque vers z = 0 : joystick mz = −1 = vers le but.
  const DEMOS = (() => {
    const N = {}, H = {mz: -1}, B = {mz: 1}, G = {mx: -1}, Dr = {mx: 1};
    const versBut = (e, j) => { const dx = j.x * .45 - j.x, dz = -j.z, n = Math.hypot(dx, dz) || 1; return {mx: dx / n, mz: dz / n}; };
    const porteur = e => e.b.porteur >= 7 && e.b.porteur < 13 ? e.J[e.b.porteur] : null;
    const dP = (e, j) => { const q = porteur(e); return q ? Math.hypot(q.x - j.x, q.z - j.z) : 99; };
    const versP = (e, j) => { const q = porteur(e); if (!q) return {}; const dx = q.x - j.x, dz = q.z - j.z, n = Math.hypot(dx, dz) || 1; return {mx: dx / n, mz: dz / n}; };
    const axeP = (e, j) => { const q = porteur(e); if (!q) return {}; const dx = q.x - j.x, dz = q.z - j.z; return Math.abs(dz) >= Math.abs(dx) ? {mx: 0, mz: Math.sign(dz)} : {mx: Math.sign(dx), mz: 0}; };
    const adv = (e, j) => Math.min(99, ...e.J.filter(o => o.eq === 1 && !o.gb && !o.absent).map(o => Math.hypot(o.x - j.x, o.z - j.z)));
    const pres = (e, j) => D.dZone(j.x, j.z) < 8.2;
    const tourne = (a0, a1, t, plus) => ({c: (e, j, u) => { const a = a0 + (a1 - a0) * u; return {mx: Math.sin(a), mz: -Math.cos(a), ...plus}; }, t});
    const saut = () => [{c: versBut, t: 1.6, j: pres}, {c: (e, j) => ({...versBut(e, j), a: true}), t: .3}, {c: N, t: .12}];
    const tir = forme => [...saut(), {trait: forme}];
    return {
      courir: () => [{c: G, t: .9}, {c: H, t: .7}],
      sauter: () => [{c: N, t: .5}, {c: {a: true}, t: .3}, {c: N, t: .3}],
      tirer: () => tir('tir'),
      passer: () => [{c: N, t: .5}, {c: G, t: .25}, {c: {mx: -1, b: true}, t: .2}, {c: G, t: .3}],
      contrer: () => [{c: N, t: 14, j: e => { const q = porteur(e); return !!q && (q.air || q.btn); }}, {c: {a: true}, t: .2}, {c: N, t: .5}],
      debordement: () => [{c: H, t: 1.6, j: (e, j) => adv(e, j) < 2.4}, {c: N, t: .1}, {c: G, t: .12}, {c: Dr, t: .14}, {c: N, t: .8}],   // il avance, s'arrête, gauche puis droite
      'demi-tour-contact': () => [{c: H, t: 2.6, j: (e, j) => adv(e, j) < 1.5}, tourne(0, Math.PI, .35), {c: N, t: .8}],
      'feinte-tir': () => [{c: N, t: .5}, {c: {a: true}, t: .22}, {c: {a: true, b: true}, t: .1}, {c: N, t: .8}],
      'feinte-passe': () => [{c: N, t: .5}, {c: G, t: .2}, {c: {mx: -1, b: true}, t: .08}, {c: {mx: 1, b: true}, t: .1}, {c: N, t: .5}],
      'tir-appui': () => [{c: N, t: .5}, {c: B, t: .12}, {c: N, t: .06}, {c: B, t: .12}, {c: {mz: 1, a: true}, t: .1}, {c: N, t: 1}],
      'tir-hanche': () => [{c: N, t: 1}, {c: {a: true}, t: .3}, {c: N, t: .12}, {trait: 'hanche'}],   // il saute de loin, le défenseur vient au contre : le trait part d'en bas
      'passe-dos': () => [{c: N, t: .5}, tourne(0, -Math.PI / 2, .2), {c: {mx: -1, b: true}, t: .1}, {c: N, t: .5}],
      'passe-pivot': () => [{c: N, t: .5}, {c: B, t: .12}, {c: N, t: .04}, {c: H, t: .12}, {c: {mz: -1, b: true}, t: .1}, {c: N, t: .8}],
      croise: () => [{c: N, t: .5}, {c: G, t: .1}, {c: N, t: .05}, {c: G, t: .1}, {c: {mx: -1, b: true}, t: .1}, {c: N, t: 2}],
      'passe-longue': () => [{c: N, t: .5}, {c: {b: true}, t: .75}, {c: N, t: .8}],
      // course dessinée : le doigt part du pivot (le partenaire qu'on voit à l'écran d'un téléphone) et trace sa course, en arc, vers l'extérieur
      course: () => [{c: N, t: .6}, {course: e => { const a = e.J[5]; return {i: 5, pts: [{x: a.x + 1, z: a.z + .7}, {x: a.x + 1.9, z: a.z + 1.7}, {x: a.x + 2.3, z: a.z + 2.9}]}; }}, {c: N, t: 6, j: e => !e.J[5].m.course || e.J[5].m.course.fin}, {c: N, t: .5}],
      roucoulette: () => tir('roucoulette'), lob: () => tir('lob'), 'tir-desaxe': () => [{c: N, t: 1}, {c: {a: true}, t: .3}, {c: N, t: .12}, {trait: 'desaxe'}],   // il saute de loin : le défenseur sort au contre, juste devant lui
      chabala: () => tir('chabala'),
      'kung-fu': () => [...saut(), {c: {mx: .6, mz: -.6, b: true}, t: .1}, {c: N, t: .1}, {trait: 'tir'}],   // la passe en l'air, puis le tir du partenaire
      // stopper : il se place face au porteur, entre lui et mon but (« vers lui » = vers le haut), puis deux coups vers lui et rouge
    stopper: () => [{c: versP, t: 8, j: (e, j) => dP(e, j) < 1.7}, {c: {a: true}, t: .12}, {c: N, t: .9}],   // il s'approche du porteur, puis vert : neutralisé
    // interception : il se place à 1,4 m de la ligne de passe entre les deux attaquants (sur la ligne, ils ne se passeraient pas le ballon), attend
    // la passe, puis se jette vers le ballon ; il recommence tant qu'il n'a pas récupéré le ballon
    interception: () => { const A = e => e.J[9], Bq = e => e.J[8], pt = e => ({x: (A(e).x + Bq(e).x) / 2, z: (A(e).z + Bq(e).z) / 2 + 1.4});
      const va = (e, j, c) => { const dx = c.x - j.x, dz = c.z - j.z, n = Math.hypot(dx, dz); return n < .25 ? {} : {mx: dx / Math.max(n, .6), mz: dz / Math.max(n, .6)}; };
      return Object.assign([{c: (e, j) => va(e, j, pt(e)), t: 20, j: (e, j) => e.b.vol?.type === 'passe' && Math.hypot(e.b.x - j.x, e.b.z - j.z) < 2.6},
        {c: (e, j) => { const dx = e.b.x - j.x, dz = e.b.z - j.z, n = Math.hypot(dx, dz) || 1; return {mx: dx / n, mz: dz / n, b: true}; }, t: .12}, {c: N, t: .7}], {boucle: true}); },
      'vol-ballon': () => Object.assign([{c: versP, t: 5, j: (e, j) => dP(e, j) < 1.6}, {c: N, t: .06}, {c: {b: true}, t: .1}, {c: N, t: .7}], {boucle: true}),   // il s'approche du dribbleur, puis rouge bref ; il recommence tant qu'il n'a pas le ballon
      gener: () => [{c: versP, t: 6, j: (e, j) => dP(e, j) < 1.9}, {c: {b: true}, t: 1.4}, {c: N, t: .4}],   // devant le porteur, rouge tenu : bras écartés
      pieger: () => Object.assign([{c: versP, t: 6, j: (e, j) => dP(e, j) < 1.9}, {c: N, t: .06}, {c: {mx: 1, b: true}, t: .1}, {c: N, t: 3, j: e => e.poss === 0}], {boucle: true}),   // côté + rouge : le coéquipier vient, pris à deux
      'contre-un-bras': () => [{c: N, t: .5}, {c: Dr, t: .1}, {c: {mx: 1, a: true}, t: .25}, {c: N, t: .6}],

      // arrêter : il attend le tir, puis ses mains vont au ballon (étape « gardien », jouée par l'affichage) ; recommence tant que l'arrêt n'est pas fait
      arreter: () => Object.assign([{c: N, t: 30, j: e => !!(e.tir && e.tir.f === 1 && !e.tir.fini)}, {gardien: true}], {boucle: true}),
    };
  })();
  return {creer, pas, avancer, rythme, TICK, copier, empreinte, propre, loc, qualite, ciblePasse: cibleePasse, ROLES, ATT, PASSIF, CHARGE, NOM_TIR, DEMOS, STYLES, styleDe, bilan, fatK, PAS3};
})();
if (typeof module !== 'undefined') module.exports = Match7;
