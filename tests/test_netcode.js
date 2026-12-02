// Socle du mode joueur à deux en ligne (2 déc. 2026) : chaque téléphone calcule le match, ils n'échangent que les commandes.
// Il faut donc : des calculs identiques partout, un match qui se copie et se reprend, et une empreinte pour comparer.
//   node tests/test_netcode.js
globalThis.Duel = require('../duel.js');
const M = require('../match7.js');
let ok = 0, ko = 0;
const verif = (nom, v, d) => { if (v) { ok++; console.log('✓', nom); } else { ko++; console.log('✗', nom, d === undefined ? '' : JSON.stringify(d)); } };
const st = n => ({tir: n, pas: n, def: n, men: n, phy: n, vit: n, ref: n, pla: n, rel: n});
const eq = n => ({joueurs: M.ROLES.map(role => ({role, nom: role, s: st(n)})), gb: {nom: 'GB', s: st(n)}});
const match = g => M.creer({equipes: [eq(78), eq(76)], duree: 40, graine: g});
// des commandes de deux joueurs, tirées d'une graine (les mêmes à chaque fois) : joystick qui change, boutons, de temps en temps un tir dessiné
const hasard = g => { let a = g >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const commandes = (g, n) => { const r = hasard(g), L = []; let c = [{}, {}];
  for (let k = 0; k < n; k++) { if (k % 24 === 0) c = [0, 1].map(() => ({mx: r() * 2 - 1, mz: r() * 2 - 1, a: r() < .3, b: r() < .2, gardien: true}));
    L.push(c.map(x => r() < .01 ? {...x, tir: {ax: r() - .5, ay: r() - .5, type: ''}} : x)); }
  return L; };
const jouer = (e, L, de = 0, a = L.length) => { for (let k = de; k < a; k++) { M.pas(e, M.TICK, L[k]); e.ev.length = 0; } return e; };

{ // les calculs du moteur : les mêmes opérations partout (aucune fonction de Math qui dépend du navigateur)
  const fs = require('fs'), noms = new Set();
  for (const f of ['match7.js', 'duel.js']) for (const m of fs.readFileSync(__dirname + '/../' + f, 'utf8').matchAll(/Math\.([a-zA-Z0-9]+)/g)) noms.add(m[1]);
  const exacts = Object.keys(Duel.Maths);
  verif('le moteur n’appelle que des calculs refaits à l’identique (duel.js : Maths)', [...noms].every(n => exacts.includes(n)), [...noms].filter(n => !exacts.includes(n)));
  const src = fs.readFileSync(__dirname + '/../match7.js', 'utf8') + fs.readFileSync(__dirname + '/../duel.js', 'utf8');
  verif('ni puissance « ** », ni Math.random, ni Date dans le moteur', !/\*\*/.test(src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '')) && !/Math\.random|Date\.now|new Date/.test(src));
  let w = 0; const m = Duel.Maths; for (let x = -20; x < 20; x += .0137) w = Math.max(w, Math.abs(m.sin(x) - Math.sin(x)), Math.abs(m.cos(x) - Math.cos(x)), Math.abs(m.exp(-Math.abs(x)) - Math.exp(-Math.abs(x))), Math.abs(m.atan2(x, 3.1) - Math.atan2(x, 3.1)), Math.abs(m.atan2(-x, -.7) - Math.atan2(-x, -.7)), Math.abs(m.hypot(x, 2, 3) - Math.hypot(x, 2, 3)));
  verif('ces calculs sont justes (à un milliardième près)', w < 1e-9, w);
}
{ // même graine + mêmes commandes = même match, pas après pas
  const n = 120 * 60, L = commandes(11, n), a = match(5), b = match(5); let pareil = true, premier = -1;
  for (let k = 0; k < n; k++) { M.pas(a, M.TICK, L[k]); M.pas(b, M.TICK, L[k]); a.ev.length = 0; b.ev.length = 0; if (k % 60 === 0 && M.empreinte(a) !== M.empreinte(b)) { pareil = false; if (premier < 0) premier = k; } }
  verif('deux appareils, même graine et mêmes commandes : la même empreinte tout au long d’une minute de match', pareil && M.empreinte(a) === M.empreinte(b), premier);
  const c = jouer(match(6), L); verif('une autre graine donne un autre match', M.empreinte(c) !== M.empreinte(a));
  const L2 = L.map((x, k) => k >= 3000 && k < 3240 ? [{...x[0], mx: -x[0].mx, mz: -x[0].mz, a: !x[0].a}, x[1]] : x), d = jouer(match(5), L2);
  verif('deux secondes de commandes différentes : l’empreinte change (un écart se voit)', M.empreinte(d) !== M.empreinte(a));
}
{ // copier un match et le reprendre
  const n = 120 * 40, L = commandes(23, n), droit = jouer(match(9), L);
  const e = jouer(match(9), L, 0, 1700), c = M.copier(e); jouer(e, L, 1700); jouer(c, L, 1700);
  verif('un match copié en cours de route finit exactement comme l’original', M.empreinte(c) === M.empreinte(droit) && M.empreinte(e) === M.empreinte(droit));
  const f = jouer(match(9), L, 0, 900), avant = M.empreinte(f), g = M.copier(f); jouer(g, L, 900, 1500);
  verif('la copie est indépendante : la faire avancer ne touche pas l’original', M.empreinte(f) === avant && M.empreinte(g) !== avant);
}
{ // retour en arrière (rollback) : je devine la commande de l'adversaire, je corrige quand la vraie arrive, je rejoue
  const n = 120 * 40, L = commandes(31, n), droit = jouer(match(13), L), RETARD = 10;   // ses commandes arrivent 10 pas plus tard (83 ms)
  const e0 = match(13); let e = e0, sauvegardes = [], corrections = 0, rejoues = 0;
  for (let k = 0; k < n; k++) {
    sauvegardes[k] = M.copier(e);                                         // l'état avant le pas k
    const connu = k - RETARD;                                             // la dernière commande adverse que je connais
    if (connu >= 1 && JSON.stringify(L[connu][1]) !== JSON.stringify(L[connu - 1][1])) {   // je m'étais trompé depuis ce pas : je reviens et je rejoue
      corrections++; e = M.copier(sauvegardes[connu]);
      for (let q = connu; q < k; q++) { sauvegardes[q] = M.copier(e); M.pas(e, M.TICK, [L[q][0], L[Math.min(q, connu)][1]]); e.ev.length = 0; rejoues++; }
      sauvegardes[k] = M.copier(e);
    }
    M.pas(e, M.TICK, [L[k][0], L[Math.max(0, connu)][1]]); e.ev.length = 0;   // ma commande tout de suite, la sienne devinée (la dernière connue)
    if (k > 200) sauvegardes[k - 200] = null;
  }
  // les 10 derniers pas restent devinés : on compare donc à 10 pas de la fin
  const fin = M.copier(sauvegardes[n - RETARD]), ref = jouer(match(13), L, 0, n - RETARD);
  verif('avec 83 ms de retard sur ses commandes, deviner puis corriger donne exactement le vrai match', M.empreinte(fin) === M.empreinte(ref), {corrections, rejoues});
  verif('il y a bien eu des corrections (les commandes changent pendant le match)', corrections > 50, corrections);
}
{ // le ralenti est décidé par le moteur : le même pour deux appareils, et il fait partie du match rejoué
  const n = 120 * 40, L = commandes(41, n), a2 = match(17), b2 = match(17); let lents = 0, pareil = true;
  for (let k = 0; k < n; k++) { M.avancer(a2, L[k]); M.avancer(b2, L[k]); a2.ev.length = 0; b2.ev.length = 0; if (a2.rythme < 1) lents++; if (a2.rythme !== b2.rythme) pareil = false; }
  verif('M.avancer : même ralenti et même empreinte sur deux appareils', pareil && M.empreinte(a2) === M.empreinte(b2));
  verif('il y a bien du ralenti dans le match (tirs, suspensions)', lents > 50, lents);
  const e = match(17); let k = 0; while (!(e.tir && !e.tir.fini) && k < n) { M.avancer(e, [undefined, undefined]); e.ev.length = 0; k++; }
  verif('tir entre deux équipes de l’ordinateur : × 0,3 ; contre un but défendu par un joueur : × 0,22', !!e.tir && M.rythme(e, []) === .3 && M.rythme(e, e.tir.f === 0 ? [undefined, {}] : [{}, undefined]) === .22, [e.tir && e.tir.f]);
}
{ // coût : un pas, une copie (un retour en arrière de 8 images = 16 pas et 16 copies)
  const e = jouer(match(3), commandes(5, 1200)); let t = process.hrtime.bigint(); for (let k = 0; k < 4000; k++) { M.pas(e, M.TICK, [{mx: .3}, {mz: .4}]); e.ev.length = 0; } const pas = Number(process.hrtime.bigint() - t) / 4e9;
  t = process.hrtime.bigint(); for (let k = 0; k < 2000; k++) M.copier(e); const copie = Number(process.hrtime.bigint() - t) / 2e9;
  verif('un retour en arrière de 8 images (16 pas, 8 copies) coûte moins de 3 ms ici (≈ 10 fois plus sur un téléphone lent)', 16 * pas + 8 * copie < 3, {pas, copie, total: 16 * pas + 8 * copie});
}
console.log(`${ok} vérifications réussies, ${ko} échouées`); process.exit(ko ? 1 : 0);
