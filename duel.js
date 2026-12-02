// Duel 1 contre 1 : les règles et la physique, sans affichage (jeux3d.js montre, ce fichier calcule).
// Une manche = une attaque : un attaquant (ballon en main), un défenseur, un gardien. Demi-terrain, but en z = 0,
// le terrain du côté des z positifs, x = largeur (−10 à 10). Mètres, secondes.
// Idées reprises du jeu de volley étudié (demande de Maël, 30 nov. 2026) : on dirige vraiment son joueur (inertie), saut
// chargé (on maintient pour sauter plus haut), l'élan de la course part dans le saut, le ballon va où l'on vise, et le
// moment du geste compte (au sommet du saut = tir parfait). Le reste est du handball : zone des 6 m interdite au sol
// (on saute par-dessus), contre du défenseur, neutralisation au contact, tir à rebond, gardien.
// Les 6 stats de la carte font le joueur (profilChamp, profilGardien). Tout est tiré d'une graine : même graine et
// mêmes commandes = même manche (utile pour les tests, et plus tard pour jouer à deux en ligne).
const Duel = (() => {
  // Calculs identiques sur tous les appareils (mode joueur à deux en ligne, 2 déc. 2026 : chaque téléphone calcule le match, il faut donc
  // exactement les mêmes nombres sur iPhone et Android). Les quatre opérations et la racine carrée sont exactes partout ; sinus, cosinus,
  // exponentielle, arc tangente et « hypot » ne le sont pas d'un navigateur à l'autre : ils sont recalculés ici avec les seules opérations
  // exactes. Dans ce fichier, « Math » est cet objet : ne pas y appeler une autre fonction de Math sans l'ajouter ici.
  const Math = (() => {
    const M = globalThis.Math, PI = M.PI, DPI = 2 * PI, LN2 = 0.6931471805599453;
    const hypot = (a, b, c) => M.sqrt(a * a + b * b + (c === undefined ? 0 : c * c));
    const sin = x => { let y = x - DPI * M.floor(x / DPI + .5); if (y > PI / 2) y = PI - y; else if (y < -PI / 2) y = -PI - y; const z = y * y;
      return y * (1 + z * (-1 / 6 + z * (1 / 120 + z * (-1 / 5040 + z * (1 / 362880 + z * (-1 / 39916800 + z * (1 / 6227020800 + z * (-1 / 1307674368000)))))))); };
    const cos = x => sin(x + PI / 2);
    const atan = t => { let n = 0, s = 1; if (t < 0) { t = -t; s = -1; } let inv = false; if (t > 1) { t = 1 / t; inv = true; }
      while (t > .2) { t = t / (1 + M.sqrt(1 + t * t)); n++; }   // atan(t) = 2 atan(t / (1 + racine(1 + t²)))
      const z = t * t; let r = t * (1 + z * (-1 / 3 + z * (1 / 5 + z * (-1 / 7 + z * (1 / 9 + z * (-1 / 11 + z * (1 / 13)))))));
      for (; n > 0; n--) r *= 2; if (inv) r = PI / 2 - r; return s * r; };
    const atan2 = (y, x) => x > 0 ? atan(y / x) : x < 0 ? (y >= 0 ? atan(y / x) + PI : atan(y / x) - PI) : y > 0 ? PI / 2 : y < 0 ? -PI / 2 : 0;
    const exp = x => { const n = M.floor(x / LN2 + .5), r = x - n * LN2; let s = 1 + r * (1 + r / 2 * (1 + r / 3 * (1 + r / 4 * (1 + r / 5 * (1 + r / 6 * (1 + r / 7 * (1 + r / 8 * (1 + r / 9 * (1 + r / 10 * (1 + r / 11 * (1 + r / 12)))))))))));
      for (let k = n; k > 0; k--) s *= 2; for (let k = n; k < 0; k++) s /= 2; return s; };
    const acos = x => atan2(M.sqrt(M.max(0, 1 - x * x)), x);
    return {PI, max: M.max, min: M.min, abs: M.abs, sign: M.sign, sqrt: M.sqrt, floor: M.floor, imul: M.imul, hypot, sin, cos, atan2, exp, acos};
  })();
  const G = 9.81, R = .095, ZONE = 6, DUREE = 14, CHARGE = .45;
  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const u = s => cl(((s ?? 60) - 25) / 74);   // une stat ramenée de 0 à 1 (25 : point faible d'une carte Bronze ; 99 : le maximum)
  function alea(g) { let a = (g >>> 0) || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // ce que chaque stat change sur le terrain
  const profilChamp = s => ({
    vmax: 4.4 + 2.6 * u(s.vit), acc: 15 + 11 * u(s.vit),      // VIT : vitesse de course et de démarrage
    saut: .42 + .38 * u(s.phy), tenue: u(s.phy),               // PHY : hauteur du saut, tenir au contact
    tir: 16.5 + 9.5 * u(s.tir),                                // TIR : vitesse du ballon (m/s)
    disp: .40 - .30 * u(s.pas),                                // PAS : précision (écart au point visé, m)
    fen: .05 + .09 * u(s.men),                                 // MEN : largeur du « tir parfait » autour du sommet (s)
    bloc: .24 + .20 * u(s.def), reac: .30 - .20 * u(s.def), prise: u(s.def),   // DÉF : contre, réaction, neutralisation
  });
  const profilGardien = s => ({
    reac: .25 - .11 * u(s.ref),                                // RÉF : temps de réaction (il lit déjà le geste du tireur)
    vit: 3.6 + 2.6 * (u(s.vit) + u(s.ref)) / 2,                // VIT : vitesse de la parade
    place: .10 + .12 * u(s.pla),                               // PLA : il se décale avec le ballon (ferme l'angle)
    env: .5 + .18 * u(s.phy),                                 // PHY : envergure
    rebond: .10 - .07 * u(s.men),                              // MEN : gêne sur un tir à rebond
  });
  const dZone = (x, z) => Math.hypot(x - cl(x, -1.5, 1.5), z);
  function horsZone(p, marge = .03) {   // au sol, personne dans la zone ; ni hors du demi-terrain
    const d = dZone(p.x, p.z);
    if (d < ZONE + marge) { const cx = cl(p.x, -1.5, 1.5), k = (ZONE + marge) / Math.max(d, .01); p.x = cx + (p.x - cx) * k; p.z = Math.max(.01, p.z) * k; }
    p.x = cl(p.x, -9.6, 9.6); p.z = cl(p.z, .4, 19.5);
  }
  function creer(cfg) {
    const r = alea(cfg.graine || 1), j = (x, z) => ({x, z, y: 0, vx: 0, vz: 0, vy: 0, ch: 0, btn: false, air: false, tAir: 0, tApex: 0, h: 0, cap: 0});
    const e = {t: 0, phase: 'jeu', res: null, r, pa: profilChamp(cfg.att), pd: profilChamp(cfg.def), pg: profilGardien(cfg.gb),
      A: j((r() - .5) * 6, 14), D: j(0, 7.4), K: {x: 0, hx: 0, hy: 1.15, plonge: null}, b: {x: 0, y: 1, z: 14, vx: 0, vy: 0, vz: 0, tenu: true}, accro: 0, contact: false, tir: null, ev: [], tFin: 0};
    e.seuil = cl(.9 + .6 * e.pa.tenue - .45 * e.pd.prise, .5, 1.5);   // secondes de contact avant d'être neutralisé
    e.D.cap = 0; e.A.cap = Math.PI;
    return e;
  }
  const fin = (e, res) => { if (e.phase === 'fin') return; e.phase = 'fin'; e.res = res; e.tFin = e.t; e.ev.push(res); };
  function bouger(e, j, p, c, frein) {
    if (!j.air) {
      let mx = c.mx || 0, mz = c.mz || 0; const n = Math.hypot(mx, mz); if (n > 1) { mx /= n; mz /= n; }
      const vm = p.vmax * (j.btn ? .8 : 1) * frein, dx = mx * vm - j.vx, dz = mz * vm - j.vz, d = Math.hypot(dx, dz), a = p.acc * e.dt;
      if (d > a) { j.vx += dx / d * a; j.vz += dz / d * a; } else { j.vx += dx; j.vz += dz; }
      j.x += j.vx * e.dt; j.z += j.vz * e.dt;
      if (Math.hypot(j.vx, j.vz) > .6) j.cap = Math.atan2(j.vx, j.vz);
      if (c.btn) { j.btn = true; j.ch = Math.min(1, j.ch + e.dt / CHARGE); }
      else if (j.btn) {   // bouton relâché : saut, plus haut si on a chargé ; l'élan de la course part avec
        j.h = p.saut * (.4 + .6 * j.ch) * (frein < 1 ? .75 : 1); j.vy = Math.sqrt(2 * G * j.h); j.tApex = j.vy / G;
        j.btn = false; j.ch = 0; j.air = true; j.tAir = 0; j.vx *= .92; j.vz *= .92; e.ev.push(j === e.A ? 'saut' : 'saut-d');
      }
      horsZone(j);
    } else {
      j.tAir += e.dt; j.x += j.vx * e.dt; j.z += j.vz * e.dt; j.y += j.vy * e.dt; j.vy -= G * e.dt;
      j.x = cl(j.x, -9.6, 9.6); j.z = Math.max(.6, j.z);
      if (j.y <= 0) { j.y = 0; j.vy = 0; j.air = false; j.vx *= .3; j.vz *= .3; return true; }
    }
    return false;
  }
  // qualité du geste : 1 au sommet du saut (± la fenêtre du joueur), moins avant et après
  function qualite(e) { const A = e.A; if (!A.air) return 0; const d = Math.abs(A.tAir - A.tApex); return d <= e.pa.fen ? 1 : cl(1 - (d - e.pa.fen) / Math.max(.1, A.tApex) * .85, .3, 1); }
  // où vise le joueur : ax de −1 (gauche) à 1, ay de −1 (au sol : tir à rebond) à 1 (sous la barre)
  const viser = (ax, ay) => ({x: cl(ax, -1, 1) * 1.62, y: 1 + cl(ay, -1, 1) * (ay > 0 ? .82 : 1.15)});
  function lancer(b, tx, ty, tz, v) { const d = Math.hypot(tx - b.x, tz - b.z, ty - b.y), T = d / v; b.vx = (tx - b.x) / T; b.vz = (tz - b.z) / T; b.vy = (ty - b.y) / T + .5 * G * T; }
  function volBallon(b, dt) {   // renvoie true s'il a rebondi
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= G * dt;
    if (b.y < R && b.vy < 0) { b.y = R; b.vy *= -.74; b.vx *= .9; b.vz *= .9; return true; }
    return false;
  }
  function tirer(e, ax, ay) {
    const A = e.A, b = e.b, q = qualite(e), c = viser(ax, ay), parfait = q >= 1;
    const disp = e.pa.disp * (1 + 2.4 * (1 - q)), ang = e.r() * Math.PI * 2, ray = disp * Math.sqrt(e.r());
    let tx = c.x + Math.cos(ang) * ray, ty = c.y + Math.sin(ang) * ray * .7;
    const cap = Math.atan2(-A.x * .3, -A.z);
    b.tenu = false; b.x = A.x - Math.cos(cap) * .3; b.z = A.z - .25; b.y = A.y + 2.1;
    const v = e.pa.tir * (.72 + .28 * q), rebond = ty < .12;
    if (rebond) lancer(b, tx * .78 + b.x * .05, R, 1.7, v); else lancer(b, tx, Math.max(.2, ty), 0, v);
    // le gardien : il voit partir le ballon, réagit, et va vers le point d'arrivée aussi loin qu'il peut
    const s = {...b}; let tf = 0, reb = false;
    while (s.z > .55 && tf < 2.5) { reb = volBallon(s, 1 / 240) || reb; tf += 1 / 240; }
    const K = e.K, pg = e.pg, dispo = tf - pg.reac - (reb ? pg.rebond : 0), d = Math.hypot(s.x - K.x, (s.y - 1.15) * .9);
    const besoin = Math.max(0, d - pg.env), peut = pg.vit * Math.max(0, dispo), cadre = Math.abs(s.x) < 1.56 && s.y < 2.08;
    const p = besoin <= 0 ? .93 : dispo <= 0 ? 0 : cl(.5 + (peut - besoin) / .7) * .97;
    K.sauve = cadre && e.r() < p;
    const k = K.sauve ? 1 : cl((peut + pg.env * .6) / Math.max(.2, d)) * .9;
    K.plonge = {x0: K.x, x: K.x + (s.x - K.x) * k, y: 1.15 + (s.y - 1.15) * k, t0: e.t + Math.max(0, tf - Math.max(.12, dispo)), t1: e.t + tf};
    e.phase = 'tir'; e.tir = {q, parfait, rebond: reb, v, tx: s.x, ty: s.y, t0: e.t};
    e.ev.push('tir'); if (parfait) e.ev.push('parfait');
  }
  function ballonEnVol(e) {
    const b = e.b, D = e.D, n = 6, dt = e.dt / n;
    for (let i = 0; i < n; i++) {
      const z0 = b.z;
      if (volBallon(b, dt)) e.ev.push('rebond');
      if (e.phase !== 'tir') { if (b.z < -.75) { b.z = -.75; b.vz = 0; b.vx *= .2; } continue; }
      // contre : les bras levés du défenseur (plus large en haut), son corps en dessous
      const dxz = Math.hypot(b.x - D.x, b.z - D.z), haut = b.y - D.y;
      if (haut > 0 && haut < 2.42 + e.pd.bloc * .5 && dxz < (haut > 1.25 ? e.pd.bloc + .1 : .3)) { b.vz = Math.abs(b.vz) * .25; b.vx *= .3; b.vy = 3.5; return fin(e, 'contre'); }
      if (z0 > .55 && b.z <= .55 && e.K.sauve) { b.vz = Math.abs(b.vz) * .18; b.vx *= .25; b.vy = 1.5; return fin(e, 'arret'); }
      if (b.z <= 0) {
        const poteau = (Math.abs(Math.abs(b.x) - 1.54) < .1 && b.y < 2.1) || (Math.abs(b.y - 2.04) < .1 && Math.abs(b.x) < 1.6);
        if (poteau) { b.vz = Math.abs(b.vz) * .5; b.vy *= .5; b.z = .01; return fin(e, 'poteau'); }
        return fin(e, Math.abs(b.x) < 1.5 && b.y < 2 ? 'but' : 'dehors');
      }
    }
  }
  // une image : ca = commandes de l'attaquant, cd = du défenseur : {mx, mz (déplacement, −1 à 1), btn (maintenu), ax, ay (visée en l'air)}
  function pas(e, dt, ca = {}, cd = {}) {
    e.dt = dt; e.t += dt;
    const A = e.A, D = e.D, K = e.K, b = e.b, jeu = e.phase === 'jeu';
    const stop = {mx: 0, mz: 0, btn: false};
    if (jeu && A.air && ca.btn && !A.btnAir) tirer(e, ca.ax || 0, ca.ay || 0);   // en l'air : un appui = le tir
    A.btnAir = A.air && !!ca.btn;
    const atterri = bouger(e, A, e.pa, e.phase === 'fin' ? stop : A.air ? stop : ca, e.contact ? .55 : 1);
    bouger(e, D, e.pd, e.phase === 'fin' ? stop : cd, 1);
    if (jeu && atterri) fin(e, dZone(A.x, A.z) < ZONE ? 'zone' : 'marcher');   // retombé avec le ballon
    // contact au sol : le défenseur placé entre l'attaquant et le but l'accroche ; tenu assez longtemps, il le neutralise
    const dx = A.x - D.x, dz = A.z - D.z, d = Math.hypot(dx, dz);
    e.contact = false;
    const bras = .8 + .2 * e.pd.prise;   // les bons défenseurs accrochent de plus loin
    if (jeu && !A.air && !D.air && d < bras && D.z < A.z + .35) { e.contact = true; e.accro += dt; if (e.accro >= e.seuil) fin(e, 'neutralise'); }
    if (d < .85 && Math.abs(A.y - D.y) < 1.2) {   // on ne se traverse pas, même en l'air
      const k = (.85 - d) / Math.max(d, .01); A.x += dx * k * .6; A.z += dz * k * .6; D.x -= dx * k * .4; D.z -= dz * k * .4;
      if (!A.air) horsZone(A); else { A.vx *= .9; A.vz *= .9; } if (!D.air) horsZone(D);
    }
    if (!e.contact) e.accro = Math.max(0, e.accro - dt * 2);
    if (jeu && e.t > DUREE && !A.air) fin(e, 'temps');
    // gardien : se décale avec le ballon, puis sa parade
    if (K.plonge) { const p = K.plonge, k = cl((e.t - p.t0) / Math.max(.05, p.t1 - p.t0)); K.x = p.x0 + (p.x - p.x0) * k * .8; K.hx = p.x0 + (p.x - p.x0) * k; K.hy = 1.15 + (p.y - 1.15) * k; }
    else { const c = cl(A.x * e.pg.place, -1.05, 1.05), v = 3 * dt; K.x += cl(c - K.x, -v, v); K.hx = K.x; K.hy = 1.15; }
    if (b.tenu) { b.x = A.x; b.y = A.y + 1.1; b.z = A.z; } else ballonEnVol(e);
    return e;
  }
  // ── l'ordinateur : mêmes commandes qu'un joueur ───────────────────────────────────────────────────────────────
  // défenseur : il voit l'attaquant avec son temps de réaction (une feinte le prend à contre-pied), reste entre lui et le but,
  // sort au contact quand il est près, saute au contre quand il le voit sauter
  function iaDefenseur(e) {
    const m = e.iaD ||= {h: [], t0: null}, A = e.A, D = e.D;
    m.h.push({t: e.t, x: A.x + A.vx * e.pd.reac * e.pd.prise, z: A.z + A.vz * e.pd.reac * e.pd.prise, air: A.air || A.btn});   // les bons défenseurs anticipent la course
    while (m.h.length > 2 && m.h[1].t <= e.t - e.pd.reac) m.h.shift();
    // sa place : au bord de la zone, sur la ligne entre l'attaquant et le but ; il sort sur lui quand il arrive
    const a = m.h[0], gx = cl(a.x, -1.5, 1.5) * .6, dx = a.x - gx, dz = a.z, n = Math.hypot(dx, dz) || 1, c = {x: 0, z: 0};
    for (let i = 0, k = 6.25; i < 4; i++) { c.x = gx + dx / n * k; c.z = dz / n * k; k += 6.25 - dZone(c.x, c.z); }
    horsZone(c, .2);
    if (Math.hypot(a.x - c.x, a.z - c.z) < 1.8 + 1.2 * e.pd.prise) { const k = Math.max(0, n - .55) / n; c.x = gx + dx * k; c.z = dz * k; horsZone(c, .1); }
    const c2 = {mx: cl((c.x - D.x) / .4, -1, 1), mz: cl((c.z - D.z) / .4, -1, 1), btn: false};
    if (a.air && !D.air && !m.fait && Math.hypot(A.x - D.x, A.z - D.z) < 3) { m.t0 ??= e.t; if (e.t - m.t0 < .12 + .1 * e.pd.prise) c2.btn = true; else m.fait = true; }
    return c2;
  }
  // attaquant : il choisit un couloir, feinte parfois, évite le défenseur, saute près de la zone et tire vers le coin libre
  function iaAttaquant(e) {
    const r = e.r, A = e.A, D = e.D, K = e.K, pa = e.pa;
    const m = e.iaA ||= {cote: r() < .5 ? -1 : 1, lx: 1.2 + r() * 3.6, tf: r() < .5 ? 1 + r() * 1.4 : 99, hold: .12 + r() * .33, t0: null, err: (r() + r() + r() - 1.5) * (.16 - .1 * pa.fen / .14), aim: null};
    if (A.air) {
      if (!m.aim) {   // loin du gardien, loin du contre ; un tir à rebond de temps en temps
        const cote = Math.abs(D.x - A.x) < .5 && D.z < A.z ? (D.x > A.x ? -1 : 1) : K.x > .1 ? -1 : K.x < -.1 ? 1 : r() < .5 ? -1 : 1, bas = r() < .45, br = pa.disp * 1.2;
        m.aim = {ax: cote * (.72 - r() * .15) + (r() - .5) * br, ay: (bas ? (r() < .4 ? -1 : -.6) : .6) + (r() - .5) * br};
      }
      return {btn: A.tAir >= Math.max(.07, A.tApex + m.err), ax: m.aim.ax, ay: m.aim.ay};
    }
    if (e.t > m.tf) { m.tf = 99; m.cote *= -1; m.lx = 1 + r() * 3; }
    const x = m.cote * m.lx, c = {x, z: 0}; { const cx = cl(x, -1.5, 1.5); c.z = Math.sqrt(Math.max(0, 6.3 * 6.3 - (x - cx) * (x - cx))); }
    let mx = c.x - A.x, mz = c.z - A.z; const n = Math.hypot(mx, mz) || 1; mx /= n; mz /= n;
    const dd = Math.hypot(D.x - A.x, D.z - A.z);
    // défenseur devant lui : il part d'un côté, change d'appui (feinte) pour le prendre à contre-pied, et ne saute qu'une fois décalé
    const gene = D.z < A.z + .2 && dd < 2.6 && Math.abs(D.x - A.x) < 1;
    if (gene) { if (e.t > (m.tw ?? 0)) { m.w = m.w ? -m.w : (A.x - D.x >= 0 ? 1 : -1); m.tw = e.t + .35 + r() * .5; } mx = m.w * 1.2 + mx * .3; mz = dd < 1.35 ? .7 : Math.min(mz, 0) * .35; }
    const pret = (dZone(A.x, A.z) < 7.3 && !gene) || e.t > 7.5;
    if (pret && m.t0 === null) m.t0 = e.t;
    return {mx, mz: m.t0 !== null ? Math.min(mz, -.6) : mz, btn: m.t0 !== null && e.t - m.t0 < m.hold};
  }
  return {creer, pas, qualite, viser, dZone, iaDefenseur, iaAttaquant, profilChamp, profilGardien, DUREE, ZONE, CHARGE, Maths: Math};
})();
if (typeof module !== 'undefined') module.exports = Duel;
