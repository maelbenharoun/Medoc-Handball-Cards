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
  const G = 9.81, R = .095, CHARGE = .45, PASSIF = 30;
  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const u = s => cl(((s ?? 60) - 25) / 74);
  function alea(g) { let a = (g >>> 0) || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const ROLES = ['AG', 'ARG', 'DC', 'ARD', 'AD', 'PIV'], CHAINE = ['AG', 'ARG', 'DC', 'ARD', 'AD'];
  // places en attaque (repère d'attaque) et en défense 0-6 (x dans le repère de l'équipe qui attaque : l'ailier droit défend face à l'ailier gauche)
  const ATT = {AG: [-8.7, 2.3], ARG: [-5.2, 10.2], DC: [0, 11.3], ARD: [5.2, 10.2], AD: [8.7, 2.3], PIV: [.9, 6.7]};
  const DEFX = {AD: -7, ARD: -4.2, PIV: -1.4, DC: 1.4, ARG: 4.2, AG: 7};
  const zoneZ = (x, r) => Math.abs(x) <= 1.5 ? r : Math.sqrt(Math.max(0, r * r - (Math.abs(x) - 1.5) ** 2));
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
    const r = alea(cfg.graine || 1), J = [];
    for (const eq of [0, 1]) {
      const E = cfg.equipes[eq];
      ROLES.forEach((role, i) => { const j = E.joueurs.find(x => x.role === role) || E.joueurs[i];
        J.push({i: J.length, eq, role, nom: j.nom, p: D.profilChamp(j.s), x: 0, z: 20, y: 0, vx: 0, vz: 0, vy: 0, ch: 0, btn: false, air: false, tAir: 0, tApex: 0, h: 0, cap: 0, gele: 0, m: {}}); });
      J.push({i: J.length, eq, role: 'GB', gb: true, nom: E.gb.nom, p: D.profilGardien(E.gb.s), x: 0, z: eq === 0 ? 39.4 : .6, y: 0, vx: 0, vz: 0, vy: 0, air: false, cap: eq === 0 ? Math.PI : 0, hx: 0, hy: 1.15, plonge: null, m: {}});
    }
    const e = {t: 0, r, J, duree: cfg.duree || 150, per: 1, horloge: cfg.duree || 150, phase: 'pause', tPause: 1.6, apres: null, score: [0, 0], poss: 0, tPoss: 0,
      b: {x: 0, y: 1, z: 20, porteur: -1, vol: null, libre: null}, tir: null, ctl: [2, 9], bPrev: [false, false], accro: 0, contact: false, serie: 0, ia: [{}, {}], ev: [], stats: [{tirs: 0, arrets: 0}, {tirs: 0, arrets: 0}]};
    engagement(e, 0);
    return e;
  }
  // engagement : l'équipe eq au centre avec son demi-centre, l'autre en défense devant sa zone
  function engagement(e, eq) {
    for (const j of e.J) {
      Object.assign(j, {vx: 0, vz: 0, vy: 0, y: 0, air: false, ch: 0, btn: false, gele: 0, m: {}});
      if (j.gb) { j.x = 0; j.z = j.eq === 0 ? 39.4 : .6; j.plonge = null; continue; }
      const l = j.eq === eq ? {x: j.role === 'DC' ? 0 : ATT[j.role][0] * .75, z: j.role === 'DC' ? 20.3 : j.role === 'PIV' ? 21 : 21.5 + Math.abs(ATT[j.role][0]) * .15}
        : {x: DEFX[j.role], z: zoneZ(DEFX[j.role], 6.45)};
      const w = mon(eq, l); j.x = w.x; j.z = w.z; j.cap = j.eq === 0 ? Math.PI : 0;
    }
    e.poss = eq; e.tPoss = 0; e.tir = null; e.accro = 0; e.ia = [{}, {}];
    Object.assign(e.b, {porteur: eq * 7 + 2, vol: null, libre: null}); e.ctl = [2, 9]; e.serie++;
    recu(e, eq * 7 + 2);
  }
  const pause = (e, s, apres) => { e.phase = 'pause'; e.tPause = e.t + s; e.apres = apres; };
  function recu(e, i) { const j = e.J[i]; e.serie++; e.ia[j.eq] = {tDec: e.t + .45 + e.r() * .9}; e.accro = 0; }
  // ballon rendu à l'autre équipe (zone, jeu passif, tir manqué, arrêt) : son gardien relance
  function rendre(e, eq, pourquoi) {
    const g = e.J[gb(eq)]; e.poss = eq; e.tPoss = 0; e.tir = null;
    Object.assign(e.b, {porteur: g.i, vol: null, libre: null}); g.m.relance = e.t + .9; e.serie++; e.accro = 0; e.ia[eq] = {};
    if (pourquoi) e.ev.push(pourquoi);
  }
  // chemin (passe dessinée au doigt) : des points du sol que le ballon suit avant d'arriver dans les mains du receveur, qui court
  // vers le dernier point (une passe dans la course, ou qui contourne un défenseur)
  function passer(e, de, a, chemin) {
    const j = e.J[de], c = e.J[a], b = e.b, v = j.gb ? 15 : 13 + 7 * (1 - (j.p.disp - .1) / .3);
    const pts = [{x: j.x, z: j.z}, ...(chemin || [])]; let d = 0; for (let i = 1; i < pts.length; i++) d += dist(pts[i - 1], pts[i]);
    const fin = pts[pts.length - 1]; if (chemin) { c.m.appel = {x: fin.x, z: fin.z, t: e.t + 2.5}; d += Math.min(3, dist(fin, c)) * .5; } else d = dist(j, c);
    b.porteur = -1; b.vol = {type: 'passe', de, a, x0: j.x, y0: j.y + 1.7, z0: j.z, t0: e.t, T: Math.max(.2, d / v), vus: {}, pts: chemin ? pts : null};
    e.ev.push('passe'); e.serie++;
  }
  const qualite = j => { if (!j.air) return 0; const d = Math.abs(j.tAir - j.tApex); return d <= j.p.fen ? 1 : cl(1 - (d - j.p.fen) / Math.max(.1, j.tApex) * .85, .3, 1); };
  function lancer(b, tx, ty, tz, v) { const d = Math.hypot(tx - b.x, tz - b.z, ty - b.y), T = d / v; b.vx = (tx - b.x) / T; b.vz = (tz - b.z) / T; b.vy = (ty - b.y) / T + .5 * G * T; }
  function volBallon(b, dt) { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= G * dt; if (b.y < R && b.vy < 0) { b.y = R; b.vy *= -.74; b.vx *= .9; b.vz *= .9; return true; } return false; }
  // tir (comme le duel) : dans le repère d'attaque du tireur ; le gardien adverse réagit et va aussi loin qu'il peut
  function tirer(e, i, ax, ay) {
    const j = e.J[i], f = j.eq, L = loc(f, j), q = qualite(j), c = D.viser(ax, ay), parfait = q >= 1;
    const disp = j.p.disp * (1 + 2.4 * (1 - q)), ang = e.r() * Math.PI * 2, ray = disp * Math.sqrt(e.r());
    const tx = c.x + Math.cos(ang) * ray, ty = c.y + Math.sin(ang) * ray * .7;
    const lb = {x: L.x, y: j.y + 2.1, z: L.z - .25, vx: 0, vy: 0, vz: 0}, v = j.p.tir * (.72 + .28 * q) * cl(1.25 - L.z / 40, .8, 1);   // de très loin, le tir perd de la force
    if (ty < .12) lancer(lb, tx * .78 + lb.x * .05, R, 1.7, v); else lancer(lb, tx, Math.max(.2, ty), 0, v);
    const s = {...lb}; let tf = 0, reb = false;
    while (s.z > .55 && tf < 3) { reb = volBallon(s, 1 / 240) || reb; tf += 1 / 240; }
    const K = e.J[gb(1 - f)], pg = K.p, kx = loc(f, K).x, dispo = tf - pg.reac - (reb ? pg.rebond : 0), d = Math.hypot(s.x - kx, (s.y - 1.15) * .9);
    const besoin = Math.max(0, d - pg.env), peut = pg.vit * Math.max(0, dispo), cadre = Math.abs(s.x) < 1.56 && s.y < 2.08;
    const p = besoin <= 0 ? .93 : dispo <= 0 ? 0 : cl(.5 + (peut - besoin) / .7) * .97, sauve = cadre && e.r() < p, k = sauve ? 1 : cl((peut + pg.env * .6) / Math.max(.2, d)) * .9;
    K.plonge = {x0: kx, x: kx + (s.x - kx) * k, y: 1.15 + (s.y - 1.15) * k, t0: e.t + Math.max(0, tf - Math.max(.12, dispo)), t1: e.t + tf, f};
    e.tir = {f, de: i, lb, sauve, q, parfait, rebond: reb, t0: e.t};
    e.b.porteur = -1; e.b.vol = {type: 'tir'}; e.stats[f].tirs++; e.serie++;
    e.ev.push('tir'); if (parfait) e.ev.push('parfait:' + f);
  }
  function ballon(e) {
    const b = e.b, dt = e.dt;
    if (b.libre) {   // ballon contré : il retombe, le contreur le ramasse
      volBallon(b.libre.lb, dt); const w = mon(b.libre.f, b.libre.lb); b.x = w.x; b.z = w.z; b.y = b.libre.lb.y;
      if (e.t >= b.libre.t) { const a = b.libre.a; b.libre = null; b.porteur = a; e.poss = e.J[a].eq; e.tPoss = 0; e.tir = null; recu(e, a); e.ev.push('recupere'); }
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
      b.y = v.y0 + (c.y + 1.5 - v.y0) * k + Math.sin(Math.PI * k) * Math.min(1.2, v.T * 1.1);
      // interception : un adversaire sur la trajectoire, bras tendus
      if (k > .15 && k < .92) for (const i of champ(1 - c.eq)) { const o = e.J[i]; if (v.vus[i] || b.y > o.y + 2.35 || dist(o, b) > .5 + .35 * o.p.prise) continue;
        v.vus[i] = 1; if (e.r() < .45 + .45 * o.p.prise) { b.vol = null; b.porteur = i; e.poss = o.eq; e.tPoss = 0; recu(e, i); e.ev.push('interception:' + o.eq); return; } }
      if (k >= 1) { b.vol = null; b.porteur = v.a; c.m.appel = null; recu(e, v.a); if (c.gb) c.m.relance = e.t + .7; }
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
        const o = e.J[i], l = loc(f, o), dxz = Math.hypot(lb.x - l.x, lb.z - l.z), haut = lb.y - o.y;
        if (haut > 0 && haut < 2.42 + o.p.bloc * .5 && dxz < (haut > 1.25 ? o.p.bloc + .1 : .3)) {
          lb.vz = Math.abs(lb.vz) * .25; lb.vx *= .3; lb.vy = 3.5; b.vol = null; b.libre = {lb, f, a: i, t: e.t + .5}; e.ev.push('contre:' + o.eq); return; }
      }
      if (z0 > .55 && lb.z <= .55 && T.sauve) { e.stats[1 - f].arrets++; rendre(e, 1 - f, 'arret:' + (1 - f)); return; }
      if (lb.z <= 0) {
        const poteau = (Math.abs(Math.abs(lb.x) - 1.54) < .1 && lb.y < 2.1) || (Math.abs(lb.y - 2.04) < .1 && Math.abs(lb.x) < 1.6);
        if (poteau) { rendre(e, 1 - f, 'poteau'); return; }
        if (Math.abs(lb.x) < 1.5 && lb.y < 2) { e.score[f]++; T.fini = true; e.but = {f, x: lb.x, y: lb.y, de: T.de}; e.ev.push('but:' + f); pause(e, 2, {eng: 1 - f}); }
        else { rendre(e, 1 - f, 'dehors'); return; }
      }
    }
    const w = mon(f, lb); b.x = w.x; b.z = w.z; b.y = lb.y;
  }
  function bouger(e, j, c, frein) {
    if (e.t < j.gele) c = {};
    if (!j.air) {
      let mx = c.mx || 0, mz = c.mz || 0; const n = Math.hypot(mx, mz); if (n > 1) { mx /= n; mz /= n; }
      const vm = j.p.vmax * (j.btn ? .8 : 1) * frein, dx = mx * vm - j.vx, dz = mz * vm - j.vz, d = Math.hypot(dx, dz), a = j.p.acc * e.dt;
      if (d > a) { j.vx += dx / d * a; j.vz += dz / d * a; } else { j.vx += dx; j.vz += dz; }
      j.x += j.vx * e.dt; j.z += j.vz * e.dt;
      if (Math.hypot(j.vx, j.vz) > .6) j.cap = Math.atan2(j.vx, j.vz);
      if (c.btn) { j.btn = true; j.ch = Math.min(1, j.ch + e.dt / CHARGE); }
      else if (j.btn) { j.h = j.p.saut * (.4 + .6 * j.ch) * (frein < 1 ? .75 : 1); j.vy = Math.sqrt(2 * G * j.h); j.tApex = j.vy / G;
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
  const ligneLibre = (e, a, c) => { const eq = e.J[a].eq, A = e.J[a], C = e.J[c], dx = C.x - A.x, dz = C.z - A.z, l2 = dx * dx + dz * dz || 1;
    return champ(1 - eq).every(i => { const o = e.J[i], t = cl(((o.x - A.x) * dx + (o.z - A.z) * dz) / l2, .1, .95); return Math.hypot(A.x + dx * t - o.x, A.z + dz * t - o.z) > 1.1; }); };
  // ── l'ordinateur ────────────────────────────────────────────────────────────────────────────────────────────────
  // le porteur : il monte, fait tourner le ballon, puis l'un des joueurs s'engage (course dans l'intervalle, feinte, saut, tir)
  function iaPorteur(e, j) {
    const r = e.r, f = j.eq, L = loc(f, j), m = e.ia[f], pa = j.p, spot = ATT[j.role];
    const defs = champ(1 - f).map(i => ({o: e.J[i], l: loc(f, e.J[i])})), K = e.J[gb(1 - f)], kx = loc(f, K).x;
    if (j.air) {
      if (!m.aim) { const pres = defs.find(d => Math.abs(d.l.x - L.x) < .5 && d.l.z < L.z && L.z - d.l.z < 2.5);
        const cote = pres ? (pres.l.x > L.x ? -1 : 1) : kx > .1 ? -1 : kx < -.1 ? 1 : r() < .5 ? -1 : 1, bas = r() < .45, br = pa.disp * 1.2;
        m.aim = {ax: cote * (.72 - r() * .15) + (r() - .5) * br, ay: (bas ? (r() < .4 ? -1 : -.6) : .6) + (r() - .5) * br}; m.err ??= (r() + r() + r() - 1.5) * (.24 - .1 * pa.fen / .14); }
      return {btn: j.tAir >= Math.max(.07, j.tApex + m.err), ax: m.aim.ax, ay: m.aim.ay};
    }
    if (L.z > 13.5) { m.drive = false; m.tDec = Math.max(m.tDec || 0, e.t + .3); const c = mon(f, {x: spot[0] * .7, z: Math.max(10.5, spot[1])}); return vers(j, c, .6); }   // la montée de balle
    if (!m.drive) {
      if (e.t < (m.tDec || 0)) return vers(j, mon(f, {x: spot[0], z: spot[1]}), 1.2);
      const pD = (['AG', 'AD', 'PIV'].includes(j.role) ? .7 : .2) + e.tPoss * .035;
      if (r() < pD || e.tPoss > 22) Object.assign(m, {drive: true, t0: null, td: e.t, hold: .12 + r() * .33, aim: null, err: null, w: 0, tw: 0});
      else {   // une passe : au voisin, ou au pivot s'il est démarqué
        const k = CHAINE.indexOf(j.role), voisins = (k < 0 ? ['ARG', 'DC', 'ARD'] : [CHAINE[k - 1], CHAINE[k + 1]]).filter(Boolean);
        if (j.role !== 'PIV' && r() < .22) voisins.push('PIV'); if (k >= 0 && r() < .15) voisins.push(CHAINE[k + 2] || CHAINE[k - 2]);
        const c = voisins.map(x => f * 7 + ROLES.indexOf(x)).filter(i => i !== j.i && ligneLibre(e, j.i, i));
        if (c.length) return {passeA: c[Math.floor(r() * c.length)]};
        m.tDec = e.t + .3; return {};
      }
    }
    // il s'engage vers la zone ; défenseur devant lui : il change d'appui, et ne saute qu'une fois décalé
    const x = L.x * .65, c = {x, z: zoneZ(x, 6.3)};
    let mx = c.x - L.x, mz = c.z - L.z; const n = Math.hypot(mx, mz) || 1; mx /= n; mz /= n;
    const d = defs.filter(q => q.l.z < L.z + .2).sort((a, b) => dist(a.l, L) - dist(b.l, L))[0], dd = d ? dist(d.l, L) : 99, gene = d && dd < 2.6 && Math.abs(d.l.x - L.x) < 1;
    if (gene) { if (e.t > m.tw) { m.w = m.w ? -m.w : (L.x - d.l.x >= 0 ? 1 : -1); m.tw = e.t + .35 + r() * .5; } mx = m.w * 1.2 + mx * .3; mz = dd < 1.35 ? .7 : Math.min(mz, 0) * .35; }
    const duree = e.t - m.td, pret = (D.dZone(L.x, L.z) < 7.3 && !gene) || duree > 3.2;
    if (duree > 2.2 && gene && D.dZone(L.x, L.z) > 8.5) { m.drive = false; m.tDec = e.t; }   // bloqué loin du but : il ressort le ballon
    if (pret && m.t0 === null) m.t0 = e.t;
    const s = f === 0 ? 1 : -1;
    return {mx: mx * s, mz: (m.t0 !== null ? Math.min(mz, -.6) : mz) * s, btn: m.t0 !== null && e.t - m.t0 < m.hold};
  }
  function iaChamp(e, j) {
    const b = e.b, f = e.poss;
    if (j.eq === f) {   // en attaque : à sa place (le receveur d'une passe va au ballon)
      if (b.porteur === j.i) return iaPorteur(e, j);
      if (j.m.appel && e.t < j.m.appel.t && b.vol?.a === j.i) return vers(j, j.m.appel, .3);   // passe dessinée : il court là où elle arrive
      const s = ATT[j.role], P = b.porteur >= 0 ? loc(f, e.J[b.porteur]) : loc(f, b), recul = Math.max(0, P.z - 16);   // pendant la montée de balle, personne ne part seul devant
      const bouge = Math.sin(e.t * .9 + j.i * 2.1);
      return vers(j, mon(f, {x: s[0] + bouge * .5, z: s[1] + recul * .8 + (j.role === 'PIV' ? 0 : bouge * .4)}), .8);
    }
    // en défense : sa place devant la zone, décalée vers le ballon ; celui qui fait face au porteur sort sur lui, et saute au contre
    const P = loc(f, b), sx = DEFX[j.role] + (cl(P.x, -9, 9) - DEFX[j.role]) * .22, m = j.m, c = {x: sx, z: zoneZ(sx, 6.45)};
    const por = b.porteur >= 0 && !e.J[b.porteur].gb ? e.J[b.porteur] : null, cmd = {};
    if (por && e.sortant === j.i) { const C = loc(f, por), gx = cl(C.x, -1.5, 1.5) * .6, dx = gx - C.x, dz = -C.z, n = Math.hypot(dx, dz) || 1;
      c.x = C.x + dx / n * .55; c.z = C.z + dz / n * .55; if (D.dZone(c.x, c.z) < 6.15) { const k = 6.15 / Math.max(.1, D.dZone(c.x, c.z)), cx = cl(c.x, -1.5, 1.5); c.x = cx + (c.x - cx) * k; c.z *= k; } }
    // il voit le jeu avec son temps de réaction : sa cible suit en retard (une feinte le prend à contre-pied)
    const w = mon(f, c), k = 1 - Math.exp(-e.dt / Math.max(.05, j.p.reac));
    m.tx = m.tx === undefined ? w.x : m.tx + (w.x - m.tx) * k; m.tz = m.tz === undefined ? w.z : m.tz + (w.z - m.tz) * k;
    Object.assign(cmd, vers(j, {x: m.tx, z: m.tz}));
    if (por && (por.air || por.btn) && !j.air && m.serie !== e.serie && dist(por, j) < 2.8 && loc(f, j).z < loc(f, por).z + .5) {
      m.t0 ??= e.t; if (e.t - m.t0 < j.p.reac + .12 + .1 * j.p.prise) cmd.btn = e.t - m.t0 > j.p.reac; else { m.serie = e.serie; m.t0 = undefined; } }
    else if (!por || !(por.air || por.btn)) m.t0 = undefined;
    return cmd;
  }
  function gardiens(e) {
    for (const eq of [0, 1]) {
      const K = e.J[gb(eq)], f = 1 - eq, b = e.b;   // f : l'équipe qui attaque son but
      if (K.plonge) { const p = K.plonge, k = cl((e.t - p.t0) / Math.max(.05, p.t1 - p.t0)), w = mon(f, {x: p.x0 + (p.x - p.x0) * k * .8, z: .6});
        K.x = w.x; K.z = w.z; K.hx = p.x0 + (p.x - p.x0) * k; K.hy = 1.15 + (p.y - 1.15) * k; if (e.t > p.t1 + .9 && !e.tir) K.plonge = null; }
      else { const P = loc(f, b), c = e.poss === f ? cl(P.x * K.p.place, -1.05, 1.05) : 0, l = loc(f, K), v = 3 * e.dt, w = mon(f, {x: l.x + cl(c - l.x, -v, v), z: .6}); K.x = w.x; K.z = w.z; K.hy = 1.15; }
      if (b.porteur === K.i && e.t >= (K.m.relance || 0)) {   // la relance : vers le demi-centre, sinon un arrière démarqué
        const c = [2, 1, 3].map(i => eq * 7 + i).find(i => ligneLibre(e, K.i, i)) ?? eq * 7 + 2; passer(e, K.i, c); }
    }
  }
  // le joueur dirigé par une équipe aux commandes : le porteur (ou le receveur de la passe) ; en défense, le plus proche du ballon
  function diriges(e, cmds) {
    const b = e.b;
    for (const eq of [0, 1]) {
      const c = cmds[eq]; if (!c) continue;
      const cible = b.porteur >= 0 ? b.porteur : b.vol?.type === 'passe' ? b.vol.a : -1, B = !!c.b && !e.bPrev[eq];
      if (cible >= 0 && e.J[cible].eq === eq) { if (!e.J[cible].gb) e.ctl[eq] = cible; }
      else if (e.poss !== eq) {
        const ordre = champ(eq).sort((x, y) => dist(e.J[x], b) - dist(e.J[y], b)), cur = e.ctl[eq];
        if (B) e.ctl[eq] = ordre[(ordre.indexOf(cur) + 1) % 3];                      // B en défense : changer de joueur (les 3 plus proches)
        else if (e.ctlSerie !== e.serie && dist(e.J[cur], b) > dist(e.J[ordre[0]], b) + 2.5) e.ctl[eq] = ordre[0];   // le ballon a changé de mains : le mieux placé
      }
    }
    e.ctlSerie = e.serie;
  }
  // la passe du joueur : vers le coéquipier dans la direction du joystick, sinon le plus proche
  function cibleePasse(e, j, mx, mz) {
    const n = Math.hypot(mx, mz); let mieux = -1, score = 1e9;
    for (const i of champ(j.eq)) { if (i === j.i) continue; const o = e.J[i], d = dist(o, j);
      const s = n > .3 ? Math.acos(cl(((o.x - j.x) * mx + (o.z - j.z) * mz) / (d * n || 1), -1, 1)) + d * .01 : d * .1;
      if (s < score) { score = s; mieux = i; } }
    return mieux;
  }
  // une image. cmds[eq] = {mx, mz (joystick), a (saut / tir / contre, maintenu), b (passe / changer), ax, ay (visée)} ou rien (ordinateur) ; passe : [{x, z}, …] = une passe dessinée (points du sol), envoyée une seule fois
  function pas(e, dt, cmds = []) {
    e.dt = dt; e.t += dt;
    if (e.phase === 'fin') return e;
    const b = e.b, jeu = e.phase === 'jeu';
    if (e.phase === 'pause' && e.t >= e.tPause) {
      const a = e.apres; e.apres = null; e.phase = 'jeu';
      if (a?.fin) { e.phase = 'fin'; e.ev.push('fin'); return e; }
      if (a?.eng !== undefined) { engagement(e, a.eng); e.ev.push('engagement'); }
    }
    if (jeu) {
      e.horloge -= dt; e.tPoss += dt;
      if (e.horloge <= 0 && !e.tir) { if (e.per === 1) { e.per = 2; e.horloge = e.duree; e.ev.push('mi-temps'); pause(e, 3, {eng: 1}); } else { e.horloge = 0; e.ev.push('sifflet-fin'); pause(e, 1.5, {fin: true}); } }
    }
    diriges(e, cmds);
    // qui sort sur le porteur : le défenseur dont la place est la plus proche de lui
    e.sortant = -1;
    if (b.porteur >= 0 && !e.J[b.porteur].gb) { const C = loc(e.poss, e.J[b.porteur]); if (C.z < 12.5) e.sortant = champ(1 - e.poss).sort((x, y) => Math.abs(DEFX[e.J[x].role] - C.x) - Math.abs(DEFX[e.J[y].role] - C.x))[0]; }
    let atterri = -1; e.contact = false;
    for (const j of e.J) {
      if (j.gb) continue;
      const h = cmds[j.eq] && e.ctl[j.eq] === j.i ? cmds[j.eq] : null, actif = e.phase === 'jeu';
      let c = !actif ? {} : h ? {mx: h.mx, mz: h.mz, btn: !!h.a, ax: h.ax, ay: h.ay} : iaChamp(e, j);
      // le receveur d'une passe dessinée court seul vers la fin du trait tant que le joueur ne touche pas au joystick
      if (actif && h && j.m.appel && e.t < j.m.appel.t && b.vol?.a === j.i && Math.hypot(h.mx || 0, h.mz || 0) < .2) Object.assign(c, vers(j, j.m.appel, .3));
      if (actif && b.porteur === j.i) {
        if (h && h.passe?.length) {   // passe dessinée : au coéquipier le plus proche de la fin du trait
          const pts = h.passe.slice(0, 12).map(q => ({x: cl(+q.x || 0, -9.7, 9.7), z: cl(+q.z || 0, .4, 39.6)})), fin = pts[pts.length - 1];
          const a = champ(j.eq).filter(i => i !== j.i).sort((x, y) => dist(e.J[x], fin) - dist(e.J[y], fin))[0];
          if (dist(e.J[a], fin) < 9) { horsZones(fin); passer(e, j.i, a, pts); } }
        else if (h && h.b && !e.bPrev[j.eq]) { const a = cibleePasse(e, j, h.mx || 0, h.mz || 0); if (a >= 0) passer(e, j.i, a); }
        else if (c.passeA !== undefined) passer(e, j.i, c.passeA);
        else if (j.air && c.btn && !j.btnAir) tirer(e, j.i, c.ax || 0, c.ay || 0);
      }
      j.btnAir = j.air && !!c.btn;
      const frein = b.porteur === j.i && e.accroPrev ? .55 : 1;
      if (bouger(e, j, j.air ? {} : c, frein) && b.porteur === j.i) atterri = j.i;
    }
    for (const eq of [0, 1]) e.bPrev[eq] = !!cmds[eq]?.b;
    if (atterri >= 0 && e.phase === 'jeu') { const j = e.J[atterri], L = loc(j.eq, j); if (D.dZone(L.x, L.z) < 6 || D.dZone(-L.x, 40 - L.z) < 6) rendre(e, 1 - j.eq, 'zone:' + j.eq); }
    // contacts : on ne se traverse pas ; un défenseur placé entre le porteur et le but l'accroche, tenu assez longtemps = coup franc
    const por = b.porteur >= 0 && !e.J[b.porteur].gb ? e.J[b.porteur] : null;
    for (let i = 0; i < 14; i++) for (let k = i + 1; k < 14; k++) {
      const p = e.J[i], q = e.J[k]; if (p.gb || q.gb) continue;
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (por && p.eq !== q.eq && (p === por || q === por) && !p.air && !q.air) { const o = p === por ? q : p, lp = loc(por.eq, por), lo = loc(por.eq, o);
        if (d < .8 + .2 * o.p.prise && lo.z < lp.z + .35) { e.contact = true; e.seuil = cl(.9 + .6 * por.p.tenue - .45 * o.p.prise, .5, 1.5); } }
      if (d < .8 && Math.abs(p.y - q.y) < 1.2) { const m = (.8 - d) / Math.max(d, .01) * .5; p.x += dx * m; p.z += dz * m; q.x -= dx * m; q.z -= dz * m; if (!p.air) horsZones(p); if (!q.air) horsZones(q); }
    }
    if (e.contact && e.phase === 'jeu') { e.accro += dt; if (e.accro >= e.seuil) {   // coup franc : l'attaque garde le ballon mais repart de plus loin
      const L = loc(por.eq, por), n = Math.hypot(L.x, L.z) || 1, w = mon(por.eq, {x: L.x + L.x / n * 1.3, z: L.z + L.z / n * 1.3});
      por.x = w.x; por.z = w.z; horsZones(por); por.vx = por.vz = 0; por.gele = e.t + .7; por.btn = false; por.ch = 0; e.accro = 0; e.ia[por.eq] = {tDec: e.t + .8}; e.ev.push('coup-franc:' + por.eq); } }
    else e.accro = Math.max(0, e.accro - dt * 2);
    e.accroPrev = e.contact;
    if (e.phase === 'jeu' && e.tPoss > PASSIF && por && !por.air) rendre(e, 1 - e.poss, 'passif:' + e.poss);
    gardiens(e);
    ballon(e);
    return e;
  }
  return {creer, pas, loc, qualite, ciblePasse: cibleePasse, ROLES, ATT, PASSIF, CHARGE};
})();
if (typeof module !== 'undefined') module.exports = Match7;
