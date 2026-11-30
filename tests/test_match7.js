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
{ // passe dessinée : le ballon suit le trait, le coéquipier le plus proche de la fin court la recevoir
  const e = M.creer({equipes: [eq(75), eq(75)], duree: 90, graine: 5}); let k = 0;
  while (e.phase !== 'jeu' && k++ < 600) M.pas(e, 1 / 120, [{}]);
  const j = e.J[2], arg = e.J[1], fin = {x: arg.x - 1.5, z: arg.z - 3};
  M.pas(e, 1 / 120, [{passe: [{x: j.x - 3, z: j.z + 2}, {x: (j.x - 3 + fin.x) / 2, z: fin.z + 2.5}, fin]}]);
  verif('passe dessinée : elle part vers le coéquipier le plus proche de la fin du trait', e.b.vol?.type === 'passe' && e.b.vol.a === 1 && e.b.vol.pts?.length === 4);
  let ecart = 0, recu = false; k = 0;
  while (k++ < 600 && !recu) { M.pas(e, 1 / 120, [{}]); if (e.b.vol) ecart = Math.max(ecart, Math.abs((e.b.x - j.x) * (fin.z - j.z) - (e.b.z - j.z) * (fin.x - j.x)) / Math.hypot(fin.x - j.x, fin.z - j.z)); recu = e.b.porteur === 1; }
  verif('le ballon suit le trait (il s’écarte de la ligne droite) et arrive au receveur', recu && ecart > 1, {recu, ecart});
  verif('le receveur a couru vers la fin du trait', Math.hypot(e.J[1].x - fin.x, e.J[1].z - fin.z) < 2.5, [e.J[1].x, e.J[1].z, fin]);
}
process.exit(bilan() ? 1 : 0);
