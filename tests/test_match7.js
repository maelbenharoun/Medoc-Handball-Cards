// Match 7 contre 7 (demande de Maël, 30 nov. 2026) : les règles de match7.js, sans navigateur. Des matchs entiers ordinateur contre
// ordinateur (tous finissent, aucune position invalide), l'effet des stats, la même graine redonne le même match, et les commandes
// d'un joueur (passe vers le joystick, saut puis tir).   node tests/test_match7.js
const M = require('../match7.js');
const {verifs} = require('./base');
const {verif, bilan} = verifs();
const st = n => ({tir: n, pas: n, def: n, men: n, phy: n, vit: n, ref: n, pla: n, rel: n});
const eq = n => ({joueurs: M.ROLES.map(role => ({role, nom: role, s: st(n)})), gb: {nom: 'GB', s: st(n)}});
function match(a, b, g, cmd) {
  const e = M.creer({equipes: [eq(a), eq(b)], duree: 90, graine: g}), ev = {}; let k = 0, ok = true;
  while (e.phase !== 'fin' && k++ < 120 * 300) { M.pas(e, 1 / 120, cmd ? [cmd(e)] : []);
    for (const x of e.ev.splice(0)) { const n = x.split(':')[0]; ev[n] = (ev[n] || 0) + 1; }
    if (!e.J.every(j => isFinite(j.x + j.y + j.z) && Math.abs(j.x) <= 10 && j.z >= 0 && j.z <= 40) || !isFinite(e.b.x + e.b.y + e.b.z)) ok = false; }
  return {e, ev, ok, fini: e.phase === 'fin'};
}
const N = 10, serie = (a, b) => Array.from({length: N}, (_, i) => match(a, b, i * 31 + 7));
const egal = serie(75, 75), fort = serie(92, 60);
verif('10 matchs à stats égales : tous finissent, positions toujours valides', egal.every(m => m.fini && m.ok));
const buts = egal.reduce((t, m) => t + m.e.score[0] + m.e.score[1], 0) / N, tirs = egal.reduce((t, m) => t + m.ev.tir, 0) / N;
verif('des buts et des tirs dans chaque match (3 minutes)', buts >= 3 && buts <= 14 && tirs > buts, {buts, tirs});
verif('du jeu : passes, arrêts, coups francs', egal.every(m => m.ev.passe > 10) && egal.some(m => m.ev.arret) && egal.some(m => m.ev['coup-franc']));
verif('une équipe bien plus forte gagne presque toujours', fort.filter(m => m.e.score[0] > m.e.score[1]).length >= 8, fort.map(m => m.e.score.join('-')).join(' '));
{ const a = match(75, 75, 99), b = match(75, 75, 99), c = match(75, 75, 100);
  verif('même graine : même match', a.e.score.join() === b.e.score.join() && a.e.t === b.e.t && JSON.stringify(a.ev) === JSON.stringify(b.ev) && JSON.stringify(a.ev) !== JSON.stringify(c.ev)); }
{ // un joueur aux commandes : au coup d'envoi il a le ballon avec son demi-centre ; B + joystick à gauche = passe à l'arrière gauche
  const e = M.creer({equipes: [eq(75), eq(75)], duree: 90, graine: 5}); let k = 0;
  while (e.phase !== 'jeu' && k++ < 600) M.pas(e, 1 / 120, [{}]);
  verif('coup d’envoi : mon demi-centre a le ballon, c’est lui que je dirige', e.b.porteur === 2 && e.ctl[0] === 2);
  // la passe part au relâché du bouton rouge (0,16 s au moins après l'appui : le temps d'une feinte de passe)
  for (let i = 0; i < 12; i++) M.pas(e, 1 / 120, [{mx: -1, mz: 0, b: true}]);
  for (let i = 0; i < 12 && !e.b.vol; i++) M.pas(e, 1 / 120, [{mx: -1, mz: 0}]);
  verif('PASSE + joystick à gauche : la passe part vers un coéquipier à gauche', e.b.vol?.type === 'passe' && e.J[e.b.vol.a].x < e.J[2].x, e.b.vol);
  const a = e.b.vol.a; k = 0; while (e.b.porteur !== a && k++ < 400) M.pas(e, 1 / 120, [{}]);
  verif('il reçoit le ballon, et c’est lui que je dirige', e.b.porteur === a && e.ctl[0] === a);
  // on fonce vers le but, on charge un saut près de la zone, on tire en l'air
  k = 0; let tire = false;
  while (k++ < 120 * 12 && !tire && e.poss === 0) { const j = e.J[e.ctl[0]], pres = j.z < 9; M.pas(e, 1 / 120, [{mx: -j.x * .2, mz: -1, a: pres && !j.air ? (j.ch < .9) : j.air && j.tAir >= j.tApex}]); tire = !!e.tir; }
  verif('course, saut chargé puis tir en l’air : le tir part', tire && e.stats[0].tirs === 1, {poss: e.poss, t: e.t});
}
{ // au sol, jamais dans une zone : un joueur qui fonce droit vers le but reste à 6 m
  const e = M.creer({equipes: [eq(75), eq(40)], duree: 90, graine: 8}); let k = 0, min = 99;
  while (k++ < 120 * 8 && e.poss === 0) { M.pas(e, 1 / 120, [{mx: 0, mz: -1}]); const j = e.J[e.ctl[0]]; if (!j.air) min = Math.min(min, Math.hypot(j.x - Math.max(-1.5, Math.min(1.5, j.x)), j.z)); }
  verif('au sol, mon joueur ne rentre pas dans la zone', min >= 5.99, min);
}
{ // le saut (retour de Maël, 1er déc. 2026 : « souvent j'appuie mais ça ne saute pas ») : un appui très bref suffit, et un appui tenu saute tout seul
  const pret = g => { const e = M.creer({equipes: [eq(75), eq(75)], duree: 90, graine: g}); let k = 0; while (e.phase !== 'jeu' && k++ < 600) M.pas(e, 1 / 120, [{}]); return e; };
  let e = pret(5); for (let k = 0; k < 4; k++) M.pas(e, 1 / 120, [{a: true}]); for (let k = 0; k < 3; k++) M.pas(e, 1 / 120, [{}]);
  verif('un appui de 0,03 s sur le bouton vert fait sauter le porteur', e.J[e.ctl[0]].air && e.b.porteur === e.ctl[0]);
  e = pret(6); let n = 0; while (!e.J[e.ctl[0]].air && n++ < 200) M.pas(e, 1 / 120, [{a: true}]);
  verif('bouton vert tenu : il saute tout seul une fois la charge pleine', e.J[e.ctl[0]].air && n > 40 && n < 70, n);
  // tir dessiné : le trait donne le point visé et la variante
  e = pret(7); const j = e.J[e.ctl[0]]; j.x = 0; j.z = 8.5; for (let k = 0; k < 30; k++) M.pas(e, 1 / 120, [{a: true}]); for (let k = 0; k < 20; k++) M.pas(e, 1 / 120, [{}]);
  M.pas(e, 1 / 120, [{tir: {ax: .8, ay: .7, type: ''}}]);
  verif('tir dessiné : le tir part vers le point visé (à droite, en haut)', e.tir && e.tir.type === '' && e.tir.arr.x > .6 && e.tir.arr.y > 1.2, e.tir && e.tir.arr);
  for (const [type, nom] of [['lob', 'lob'], ['roucoulette', 'roucoulette'], ['desaxe', 'tir-desaxe'], ['chabala', 'chabala']]) {
    e = pret(8); const q = e.J[e.ctl[0]]; q.x = 0; q.z = 8.5; for (let k = 0; k < 30; k++) M.pas(e, 1 / 120, [{a: true}]); for (let k = 0; k < 20; k++) M.pas(e, 1 / 120, [{}]);
    M.pas(e, 1 / 120, [{tir: {ax: .3, ay: 0, type, cote: 1}}]);
    verif(`tir dessiné : ${type}`, e.tir?.type === type && e.ev.some(x => x.startsWith(`geste:${nom}:`)), [e.tir?.type, e.ev.slice(-4)]);
  }
  e = pret(9); { const q = e.J[e.ctl[0]]; q.x = 0; q.z = 8.5; for (let k = 0; k < 30; k++) M.pas(e, 1 / 120, [{a: true}]); for (let k = 0; k < 20; k++) M.pas(e, 1 / 120, [{}]); M.pas(e, 1 / 120, [{tir: {ax: 0, ay: 0, type: 'plongeant'}}]); }
  verif('tir en plongeant refusé à un demi-centre : tir normal', e.tir && e.tir.type === '');
}
{ // mode gardien : l'équipe qui a des commandes arrête elle-même les tirs ; ses mains suivent le point demandé, à la vitesse de ses stats
  const essai = (g, gbNote, suivre) => {
    const e = M.creer({equipes: [{...eq(75), gb: {nom: 'GB', s: st(gbNote)}}, eq(80)], duree: 90, graine: g}); let k = 0, vu = null, res = '';
    while (k++ < 120 * 60 && !res) {
      const T = e.tir && e.tir.f === 1 && !e.tir.fini ? e.tir : null; if (T) vu = T;
      M.pas(e, 1 / 120, [{gardien: true, main: T && suivre ? {x: -T.arr.x, y: T.arr.y} : null}]);   // x du monde : le repère de l'équipe 1 est retourné
      for (const x of e.ev.splice(0)) if (vu && (x === 'but:1' || x === 'arret:0' || x === 'poteau' || x === 'dehors' || x === 'contre:0')) res = x;
    }
    return {res, vu};
  };
  let sans = 0, avecFort = 0, avecFaible = 0, n = 0, manuel = true;
  for (let g = 1; g <= 40; g++) {
    const a = essai(g, 90, false), b = essai(g, 90, true), c = essai(g, 45, true);
    if (!a.vu) continue; n++; manuel &&= a.vu.manuel === true;
    if (a.res === 'arret:0') sans++; if (b.res === 'arret:0') avecFort++; if (c.res === 'arret:0') avecFaible++;
  }
  verif('mode gardien : le tir adverse n’est pas décidé d’avance', n >= 30 && manuel, {n, manuel});
  verif('sans bouger les mains, presque aucun arrêt ; en suivant le ballon, un bon gardien en arrête beaucoup', sans <= n * .25 && avecFort >= n * .5, {n, sans, avecFort});
  verif('un gardien faible arrête moins qu’un bon gardien avec le même geste', avecFaible < avecFort, {avecFaible, avecFort});
}
process.exit(bilan() ? 1 : 0);
