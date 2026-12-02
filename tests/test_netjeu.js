// Match à deux en direct : deux appareils simulés reliés par un réseau lent et irrégulier, chacun avec sa propre cadence d'images.
//   node tests/test_netjeu.js
globalThis.Duel = require('../duel.js');
const M = require('../match7.js'), N = require('../netjeu.js');
let ok = 0, ko = 0;
const verif = (nom, v, d) => { if (v) { ok++; console.log('✓', nom); } else { ko++; console.log('✗', nom, d === undefined ? '' : JSON.stringify(d)); } };
const st = n => ({tir: n, pas: n, def: n, men: n, phy: n, vit: n, ref: n, pla: n, rel: n});
const eq = n => ({joueurs: M.ROLES.map(role => ({role, nom: role, s: st(n)})), gb: {nom: 'GB', s: st(n)}});
const hasard = g => { let a = g >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const cfg = g => ({equipes: [eq(78), eq(77)], duree: 30, graine: g});
// un joueur : il change de commandes toutes les 0,2 s, dessine un tir de temps en temps
const joueur = g => { const r = hasard(g); let c = {}, t = 0; return dt => { t += dt; if (t > .2) { t = 0; c = {mx: r() * 2 - 1, mz: r() * 2 - 1, a: r() < .35, b: r() < .2, gardien: true}; return r() < .15 ? {...c, tir: {ax: r() - .5, ay: r() - .5, type: ''}} : c; } return c; }; };
// une partie entre deux appareils : délais du réseau en ms (aller, retour, gigue), images par seconde de chacun
function partie({graine = 3, delais = [40, 40], gigue = 10, ips = [60, 60], duree = 20, quitte = 0, perdu = null}) {
  const r = hasard(graine * 7 + 1), file = [], envois = [[], []]; let t = 0;
  const S = [0, 1].map(p => N.creer({M, cfg: cfg(graine), place: p, envoyer: m => { const msg = JSON.parse(JSON.stringify(m)); envois[p].push(msg); file.push({a: 1 - p, t: t + (delais[p] + r() * gigue) / 1000, m: msg}); }}));
  const J = [joueur(graine + 10), joueur(graine + 20)], prochain = [0, 0], vues = [null, null]; let parti = false;
  const livrer = () => { file.sort((x, y) => x.t - y.t); while (file.length && file[0].t <= t) { const x = file.shift(); if (!(parti && x.a === 1)) S[x.a].recevoir(x.m); } };   // ordre gardé (comme une connexion WebSocket)
  for (; t < duree; t += 1 / 480) {
    livrer();
    if (quitte && t >= quitte && !parti) { parti = true; S[0].recevoir({t: 'parti', place: 1}); }
    for (const p of [0, 1]) if (t >= prochain[p] && !(parti && p === 1)) { const dt = 1 / ips[p] * (.8 + .4 * r()); prochain[p] = t + dt; vues[p] = S[p].image(dt, J[p](dt)); }
  }
  return {S, envois, vues};
}
// le match rejoué d'un trait avec les commandes vraiment envoyées par les deux appareils
function rejouer(graine, envois, jusqua) {
  const L = [[], []]; for (const p of [0, 1]) for (const m of envois[p]) if (m.t === 'c') m.l.forEach((c, i) => { L[p][m.n + i] = c; });
  const e = M.creer(cfg(graine)); for (let k = 0; k < jusqua; k++) { M.avancer(e, [L[0][k] || {}, L[1][k] || {}]); e.ev.length = 0; }
  return e;
}
const pareil = (S, envois, graine) => { const c = Math.min(S[0].c, S[1].c), a = rejouer(graine, envois, c);
  const etat = s => { const e2 = rejouer(graine, envois, s.c); return M.empreinte(e2) === M.empreinte(s.conf); };
  return {c, ok: etat(S[0]) && etat(S[1]), ref: M.empreinte(a)}; };

{ // réseau correct : 40 ms dans chaque sens
  const {S, envois} = partie({graine: 3}), p = pareil(S, envois, 3);
  verif('40 ms de délai : les deux appareils ont exactement le match qu’on obtient en rejouant leurs commandes', p.ok && p.c > 120 * 15, p);
  verif('aucun écart d’empreinte signalé, et des empreintes ont bien été comparées', S[0].info.ecart < 0 && S[1].info.ecart < 0 && envois[0].some(m => m.t === 'h') && envois[1].some(m => m.t === 'h'));
  verif('des commandes devinées ont été corrigées (c’est le retour en arrière)', S[0].info.corrections > 100 && S[1].info.corrections > 100, [S[0].info.corrections, S[1].info.corrections]);
  verif('l’image montrée n’a que quelques pas d’avance sur le match confirmé', S[0].info.retard < 30 && S[1].info.retard < 30, [S[0].info.retard, S[1].info.retard]);
}
{ // mauvais réseau et téléphones différents : 120 ms et 60 ms, gigue de 40 ms, 60 et 40 images par seconde
  const {S, envois} = partie({graine: 5, delais: [120, 60], gigue: 40, ips: [60, 40]}), p = pareil(S, envois, 5);
  verif('120 et 60 ms, gigue de 40 ms, 60 et 40 images par seconde : toujours exactement le même match', p.ok && p.c > 120 * 14 && S[0].info.ecart < 0 && S[1].info.ecart < 0, {c: p.c, e: [S[0].info.ecart, S[1].info.ecart]});
  verif('les deux appareils restent au même instant du match (à 0,2 s près)', Math.abs(S[0].n - S[1].n) < 24, [S[0].n, S[1].n]);
}
{ // un appareil plus lent que l'autre : son horloge se cale
  const {S} = partie({graine: 7, ips: [60, 30], duree: 25});
  verif('un téléphone à 30 images par seconde contre un à 60 : ils avancent ensemble', Math.abs(S[0].n - S[1].n) < 30 && S[0].n > 120 * 20, [S[0].n, S[1].n]);
}
{ // le joueur de la place 1 voit le match retourné
  const {S, vues} = partie({graine: 9, duree: 6}), e = S[1].pred, v = vues[1];
  verif('place 1 : sur mon écran, mon équipe est l’équipe 0 et mes joueurs sont ceux de l’équipe 1 du match, terrain retourné', v.J[2].eq === 0 && Math.abs(v.J[2].x + e.J[9].x) < 1e-9 && Math.abs(v.J[2].z - (40 - e.J[9].z)) < 1e-9 && v.ctl[0] === (e.ctl[1] + 7) % 14 && v.score[0] === e.score[1] && v.poss === 1 - e.poss);
  verif('place 0 : l’écran montre le match tel quel', vues[0].J[2].x === S[0].pred.J[2].x && vues[0].ctl[0] === S[0].pred.ctl[0]);
  verif('les événements sont traduits pour la place 1', N.evVue('but:0', 1) === 'but:1' && N.evVue('geste:tirer:9', 1) === 'geste:tirer:2' && N.evVue('course:3', 1) === 'course:10' && N.evVue('passe', 1) === 'passe' && N.evVue('but:0', 0) === 'but:0');
  const c = N.versMatch({mx: .5, mz: -1, a: true, main: {x: 1, y: 2}, course: {i: 3, pts: [{x: 2, z: 10}]}}, 1);
  verif('mes commandes de la place 1 sont retournées vers le vrai match', c.mx === -.5 && c.mz === 1 && c.a === true && c.main.x === -1 && c.course.i === 10 && c.course.pts[0].x === -2 && c.course.pts[0].z === 30);
  // pousser le joystick « vers le haut » fait avancer mon joueur vers le but que j'attaque, des deux places
  const avance = place => { const s = N.creer({M, cfg: cfg(11), place, envoyer() {}}); s.finDist = 0; let v0 = null, v1 = null, qui = -1; for (let k = 0; k < 300; k++) { const v2 = s.image(1 / 60, k > 240 ? {mz: -1} : {}); if (k === 240) { qui = v2.ctl[0]; v0 = v2.J[qui].z; } if (k > 240 && v2.ctl[0] !== qui) break; if (k >= 240) v1 = v2.J[qui].z; } return v0 - v1; };
  verif('joystick vers le haut : sur mon écran mon joueur monte, que je sois à la place 0 ou 1', avance(0) > .5 && avance(1) > .5, [avance(0), avance(1)]);
}
{ // l'adversaire quitte : l'ordinateur reprend son équipe, le match continue
  const {S} = partie({graine: 13, duree: 16, quitte: 6});
  verif('l’adversaire part à la 6e seconde : mon match continue jusqu’au bout sans attendre', S[0].info.parti && !S[0].info.attente && S[0].c > 120 * 14, [S[0].c, S[0].info]);
}
{ // plus de nouvelles (sans message de départ) : on attend au lieu de deviner sans fin
  const s = N.creer({M, cfg: cfg(15), place: 0, envoyer() {}}); for (let k = 0; k < 300; k++) s.image(1 / 60, {mx: .2});
  verif('sans aucune nouvelle de l’adversaire, le match s’arrête au bout de 0,75 s et le signale', s.info.attente && s.n - s.c <= N.ATTENTE + 1, [s.n, s.c]);
}
{ // coût d'une image avec 100 ms de délai
  const {S} = partie({graine: 17, delais: [100, 100], gigue: 0, duree: 8}); const s = S[0]; let t = process.hrtime.bigint(), n = 300;
  for (let k = 0; k < n; k++) { s.c = Math.max(0, s.c); s.image(0, {}); } const ms = Number(process.hrtime.bigint() - t) / 1e6 / n;
  verif('recalculer l’image (100 ms de délai) prend moins de 2 ms ici', ms < 2 && s.info.retard > 5, {ms, retard: s.info.retard});
}
console.log(`${ok} vérifications réussies, ${ko} échouées`); process.exit(ko ? 1 : 0);
