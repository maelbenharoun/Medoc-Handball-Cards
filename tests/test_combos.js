// Combos du match 7 contre 7 (demande de Maël, 30 nov. 2026) : chaque geste de touches.js se déclenche avec sa séquence
// (joystick + bouton vert ou rouge), dans la situation de son tuto, et valide le tuto.   node tests/test_combos.js
const M = require('../match7.js'), T = require('../touches.js');
const {verifs} = require('./base');
const {verif, bilan} = verifs();
const st = n => ({tir: n, pas: n, def: n, men: n, phy: n, vit: n, ref: n, pla: n, rel: n});
const eq = n => ({joueurs: M.ROLES.map(role => ({role, nom: role, s: st(n)})), gb: {nom: 'GB', s: st(n)}});
const H = 1 / 120;
// une situation de tuto, et de quoi jouer une suite de commandes : [commandes, nombre d'images]
const tuto = (geste, cote = 'att', role = 'DC', graine = 3) => M.creer({equipes: [eq(80), eq(70)], duree: 90, graine, tuto: {geste, cote, role, avec: T.par(geste)?.avec}});   // la situation d'entraînement du geste : seuls les joueurs utiles
const vus = e => { const l = e.vus ||= []; l.push(...e.ev.splice(0)); return l; };
const jouer = (e, ...suite) => { for (const [c, n] of suite) for (let i = 0; i < n; i++) { M.pas(e, H, [c]); vus(e); } return e; };
const fait = (e, nom) => vus(e).some(x => x.startsWith(`geste:${nom}:`)), ok = e => vus(e).includes('tuto-ok');
const moi = e => e.J[e.ctl[0]];
const N = {}, HAUT = {mz: -1}, BAS = {mz: 1}, G = {mx: -1}, D = {mx: 1};
const coller = (e, d = 1.2) => { const j = moi(e), o = e.J.filter(x => x.eq === 1 && !x.gb && !x.absent).sort((x, y) => Math.hypot(x.x - j.x, x.z - j.z) - Math.hypot(y.x - j.x, y.z - j.z))[0] || e.J[9]; o.x = j.x; o.z = j.z - d; o.m.tx = o.x; o.m.tz = o.z; };   // un défenseur juste devant moi
const sauter = e => jouer(e, [{a: true}, 40], [N, 2]);

// la liste de touches.js : chaque geste a un identifiant, une situation de tuto, et il y en a 28
const tous = T.LISTE.flatMap(g => g.mouvements);
verif('touches.js : 28 gestes, chacun avec son identifiant et sa situation de tuto', tous.length === 28 && tous.every(m => m.id && m.tuto && m.pieces > 0) && new Set(tous.map(m => m.id)).size === 28, tous.filter(m => !m.id || !m.tuto).map(m => m.nom));

const essais = {
  // ── les bases ──
  courir: e => jouer(e, [G, 120]),
  sauter: e => sauter(e),
  tirer: e => { sauter(e); jouer(e, [{a: true}, 2], [N, 10]); },
  passer: e => jouer(e, [{mx: -1, b: true}, 10], [G, 20]),
  contrer: e => jouer(e, [{a: true}, 40], [N, 4]),
  // ── en attaque, au sol ──
  debordement: e => jouer(e, [N, 6], [G, 8], [D, 12]),   // gauche puis droite
  'demi-tour-contact': e => { coller(e); for (let i = 0; i <= 24; i++) { const a = Math.PI * i / 24; jouer(e, [{mx: Math.sin(a), mz: -Math.cos(a)}, 1]); } },
  'feinte-tir': e => jouer(e, [{a: true}, 20], [{a: true, b: true}, 6], [N, 30]),
  'feinte-passe': e => jouer(e, [{mx: -1, b: true}, 6], [{mx: 1, b: true}, 8], [N, 4]),
  'tir-appui': e => jouer(e, [BAS, 6], [N, 3], [BAS, 6], [{mz: 1, a: true}, 4], [N, 60]),
  'tir-hanche': e => { sauter(e); jouer(e, [{tir: {ax: .4, ay: -.3, type: 'hanche'}}, 1], [N, 4]); },
  'passe-dos': e => { for (let i = 0; i <= 14; i++) { const a = Math.PI / 2 * i / 14; jouer(e, [{mx: Math.sin(a), mz: -Math.cos(a)}, 1]); } jouer(e, [{mx: 1, b: true}, 4], [N, 4]); },
  'passe-pivot': e => jouer(e, [BAS, 6], [N, 2], [HAUT, 6], [{mz: -1, b: true}, 4], [N, 4]),
  croise: e => jouer(e, [G, 6], [N, 2], [G, 6], [{mx: -1, b: true}, 4], [N, 4]),
  'passe-longue': e => jouer(e, [{b: true}, 84], [N, 4]),
  course: e => { const a = e.J[5]; jouer(e, [{course: {i: 5, pts: [{x: a.x + 1.5, z: a.z + .8}, {x: a.x + 3.5, z: a.z + 2}]}}, 1], [N, 600]); },   // la course du pivot, dessinée
  // ── en l'air ──
  roucoulette: e => { sauter(e); jouer(e, [{tir: {ax: .5, ay: -1, type: 'roucoulette'}}, 1], [N, 4]); },
  lob: e => { sauter(e); jouer(e, [{tir: {ax: .2, ay: .5, type: 'lob'}}, 1], [N, 40]); },
  'tir-desaxe': e => { sauter(e); jouer(e, [{tir: {ax: .5, ay: .5, type: 'desaxe', cote: 1}}, 1], [N, 4]); },
  chabala: e => { sauter(e); jouer(e, [{tir: {ax: .2, ay: .5, type: 'chabala'}}, 1], [N, 4]); },
  'kung-fu': e => { sauter(e); jouer(e, [{mx: -1, b: true}, 3]); let k = 0; while (k++ < 360 && !(e.b.porteur >= 0 && e.b.porteur !== 1 && e.J[e.b.porteur].air)) jouer(e, [N, 1]); jouer(e, [{tir: {ax: .4, ay: .3, type: ''}}, 1], [N, 4]); },   // la passe en l'air, puis le tir du partenaire
  // ── en défense (l'adversaire a le ballon) ──
  stopper: e => { for (let k = 0; k < 720 && !fait(e, 'stopper'); k++) { const p = e.J[e.b.porteur] || e.b, j = moi(e), n = Math.hypot(p.x - j.x, p.z - j.z) || 1; jouer(e, [{mx: (p.x - j.x) / n, mz: (p.z - j.z) / n}, 1]); } },   // je fonce sur le porteur
  // interception : à 1,4 m de la ligne de passe, je me jette vers le ballon quand il passe ; jusqu'à le récupérer
  interception: e => { for (let k = 0; k < 120 * 90 && !fait(e, 'interception'); k++) { const j = moi(e), A = e.J[9], B2 = e.J[8], c = {x: (A.x + B2.x) / 2, z: (A.z + B2.z) / 2 + 1.4}, v = e.b.vol?.type === 'passe' && Math.hypot(e.b.x - j.x, e.b.z - j.z) < 2.6;
    if (v) { const dx = e.b.x - j.x, dz = e.b.z - j.z, n = Math.hypot(dx, dz) || 1; jouer(e, [{mx: dx / n, mz: dz / n, b: true}, 14], [N, 80]); } else { const dx = c.x - j.x, dz = c.z - j.z, n = Math.hypot(dx, dz); jouer(e, [n < .25 ? N : {mx: dx / Math.max(n, .6), mz: dz / Math.max(n, .6)}, 1]); } } },
  'vol-ballon': e => { for (let k = 0; k < 40 && !fait(e, 'vol-ballon'); k++) { let n = 0; while (n++ < 1200 && !(e.b.porteur === 9 && !e.J[9].air && !e.J[9].stoppe && Math.hypot(e.J[9].vx, e.J[9].vz) > 1)) jouer(e, [N, 1]); const p = e.J[9], j = moi(e); j.x = p.x; j.z = p.z + 1.1; j.vx = j.vz = 0; jouer(e, [{b: true}, 3], [N, 80]); } },   // à côté du dribbleur : rouge bref
  'contre-un-bras': e => jouer(e, [{mx: 1, a: true}, 40], [N, 4]),
  // gêner : devant le porteur, rouge tenu ; piéger : côté + rouge près du porteur, le coéquipier arrive
  gener: e => { for (let k = 0; k < 900 && !fait(e, 'gener'); k++) { const p = e.J[9], j = moi(e), d = Math.hypot(p.x - j.x, p.z - j.z) || 1; jouer(e, [d > 1.7 ? {mx: (p.x - j.x) / d * .6, mz: (p.z - j.z) / d * .6, b: true} : {b: true}, 1]); } jouer(e, [N, 4]); },
  pieger: e => { for (let k = 0; k < 12 && !fait(e, 'pieger'); k++) { for (let q = 0; q < 600; q++) { const p = e.J[e.b.porteur] || e.J[9], j = moi(e), d = Math.hypot(p.x - j.x, p.z - j.z) || 1; if (d < 1.7) break; jouer(e, [{mx: (p.x - j.x) / d * .7, mz: (p.z - j.z) / d * .7}, 1]); } jouer(e, [{mx: 1, b: true}, 3], [N, 330]); } },
  // le gardien : mes mains vont là où le ballon arrive, jusqu'à ce qu'un tir soit arrêté
  arreter: e => { let k = 0; while (k++ < 120 * 90 && !ok(e)) { const T = e.tir && e.tir.f === 1 && !e.tir.fini ? e.tir : null; M.pas(e, H, [{gardien: true, main: T ? {x: -T.arr.x, y: T.arr.y} : null}]); vus(e); } },
};
for (const m of tous) {
  const e = tuto(m.id, m.tuto, m.role);
  verif(`${m.nom} : sa situation démarre (${m.tuto === 'def' ? 'l’adversaire a le ballon' : 'j’ai le ballon'})`, e.phase === 'jeu' && (m.tuto === 'def' ? e.poss === 1 : e.b.porteur === e.ctl[0]), {poss: e.poss, por: e.b.porteur, ctl: e.ctl});
  if (!essais[m.id]) { verif(`${m.nom} : un essai est écrit`, false); continue; }
  essais[m.id](e);
  verif(`${m.nom} : la séquence lance le geste et valide le tuto`, fait(e, m.id) && ok(e), vus(e).filter(x => x.startsWith('geste') || x.startsWith('tuto')).slice(0, 6));
}
// effets : quelques règles
{ const e = tuto('tir-hanche'); essais['tir-hanche'](e); verif('tir à la hanche : un tir part, de type « hanche »', vus(e).includes('tir') || e.tir?.type === 'hanche', vus(e).slice(-8)); }
{ let buts = 0, n = 0; for (let g = 1; g <= 40; g++) { const e = tuto('lob', 'att', 'DC', g); e.J[13].m.sorti = 0; essais.lob(e); if (e.tir || vus(e).includes('tir')) { n++; jouer(e, [N, 200]); if (vus(e).some(x => x === 'but:0')) buts++; } }
  verif('lob : le tir part, et il marque parfois (gardien sorti ou non)', n >= 35, {n, buts}); }
{ const e = tuto('feinte-tir'); coller(e, 1.5); essais['feinte-tir'](e); verif('feinte de tir : le gardien mord (il réagira plus tard)', e.J[13].m.feinte > e.t - 1); }
{ // stopper le porteur (Maël, 1er déc. 2026) : lui foncer dessus suffit ; il arrête son dribble et ne peut plus avancer
  const fonce = (e, n = 720) => { for (let k = 0; k < n && !fait(e, 'stopper'); k++) { const p = e.J[e.b.porteur] || e.b, j = moi(e), d = Math.hypot(p.x - j.x, p.z - j.z) || 1; jouer(e, [{mx: (p.x - j.x) / d, mz: (p.z - j.z) / d}, 1]); } };
  { const e = tuto('stopper', 'def'); fonce(e); const p = e.J[9];
    verif('foncer sur le porteur, sans aucun bouton : il est stoppé', fait(e, 'stopper') && !!p.stoppe && ok(e), vus(e).filter(x => x.startsWith('geste')).slice(-3));
    const z0 = p.z, x0 = p.x; let max = 0; for (let k = 0; k < 180 && e.b.porteur === 9 && !p.air && !vus(e).some(x => x.startsWith('coup-franc')); k++) { jouer(e, [G, 1]); if (!vus(e).some(x => x.startsWith('coup-franc'))) max = Math.max(max, Math.hypot(p.x - x0, p.z - z0)); }
    verif('dribble arrêté : il n’avance plus (je m’écarte : il reste sur place)', max < .4, max); }
  { const e = tuto('stopper', 'def'), p = e.J[9]; p.x = 0; p.z = 31.5; p.stoppe = true; moi(e).x = 6; jouer(e, [N, 240]);
    verif('stoppé près de la zone, il lui reste le tir : il tire sur place', vus(e).includes('tir'), vus(e).filter(x => !x.startsWith('geste')).slice(-5)); }
  { const e = tuto('interception', 'def'), p = e.J[9]; jouer(e, [N, 30]); p.stoppe = true; let k = 0; while (k++ < 1200 && !vus(e).includes('passe')) jouer(e, [N, 1]);
    verif('stoppé loin du but avec un partenaire : il passe, et le receveur peut de nouveau dribbler', vus(e).includes('passe') && e.J.every(q => !q.stoppe || e.b.vol), [vus(e).includes('passe')]); }
  { const e = tuto('stopper', 'def'), j = moi(e); for (let k = 0; k < 360 && !fait(e, 'stopper'); k++) { const p = e.J[9], d = Math.hypot(p.x - j.x, p.z - j.z) || 1; jouer(e, [{mx: (p.x - j.x) / d * .25, mz: (p.z - j.z) / d * .25}, 1]); }
    verif('arriver doucement au contact ne le stoppe pas', !fait(e, 'stopper')); }
  let ex = 0, st2 = 0; for (let g = 1; g <= 30; g++) { const e = tuto('stopper', 'def', 'DC', g), p = e.J[9], j = moi(e); j.x = p.x; j.z = p.z - 2.2;   // par-derrière : du côté du but que le porteur attaque... à l'opposé de mon but
    fonce(e, 240); if (vus(e).includes('exclusion:0')) ex++; if (p.stoppe) st2++; }
  verif('par-derrière : 2 minutes de temps en temps, et le porteur n’est pas stoppé', ex > 3 && ex < 27 && st2 === 0, {ex, st2});
}
{ // situations d'entraînement (demande de Maël, 1er déc. 2026) : seuls les joueurs utiles au geste sont sur le terrain
  const la = id => { const m = T.par(id), e = tuto(id, m.tuto, m.role); return e.J.filter(j => !j.absent).map(j => (j.eq ? 'a:' : 'n:') + j.role).sort().join(' '); };
  verif('courir : mon joueur, seul', la('courir') === 'n:DC', la('courir'));
  verif('tirer : mon joueur et le gardien adverse', la('tirer') === 'a:GB n:DC', la('tirer'));
  verif('débordement : mon joueur et un défenseur, sans gardien', la('debordement').split(' ').length === 2 && !la('debordement').includes('GB'), la('debordement'));
  verif('contrer : un attaquant, mon défenseur et mon gardien', la('contrer') === 'a:DC n:DC n:GB', la('contrer'));
  verif('arrêter : le tireur et mon gardien, sans joueur de champ à moi', la('arreter') === 'a:DC n:GB', la('arreter'));
  verif('aucun tuto ne met les deux équipes entières', T.TOUS.every(m => la(m.id).split(' ').length <= 4), T.TOUS.map(m => [m.id, la(m.id).split(' ').length]).filter(x => x[1] > 4));
  { const e = tuto('debordement', 'att', 'ARG'), j = moi(e), d = e.J.find(x => x.eq === 1 && !x.absent); verif('le défenseur est placé juste en face de moi', Math.abs(d.x - j.x) < 1.5 && d.z < j.z, [d.x, j.x]); }
  { const e = tuto('tirer'); let k = 0; while (k++ < 4000) { M.pas(e, H, []); } verif('les absents ne bougent pas et ne touchent jamais le ballon', e.J.filter(j => j.absent && !j.gb).every(j => j.x > 10)); }
}
{ // démos des tutos (demande de Maël, 1er déc. 2026) : l'ordinateur fait chaque geste à la vitesse d'un joueur, dans sa situation, et le tuto se valide
  const rejouer = (m, graine, pasT) => { const e = tuto(m.id, m.tuto, m.role, graine), et = M.DEMOS[m.id](); let i = 0, t = 0, k = 0, tir = null, main = null, vuT = false, course = null;
    while (k++ < (et.boucle ? 120 : 40) / pasT && !ok(e)) { if (i >= et.length && et.boucle) i = 0; const j = moi(e), s = et[i]; let c = {};
      if (s && s.gardien) { const T = e.tir && e.tir.f === 1 && !e.tir.fini ? e.tir : null; if (T) { main = {x: -T.arr.x, y: T.arr.y}; vuT = true; } else { main = null; if (vuT) { vuT = false; i++; t = 0; } } }
      else if (s && s.course) { course = s.course(e); i++; t = 0; }
      else if (s && s.trait) { if (e.b.porteur === j.i && j.air && !e.tir) { tir = {ax: .65, ay: .6, type: s.trait === 'tir' ? (['AG', 'AD', 'PIV'].includes(j.role) ? 'plongeant' : '') : s.trait, cote: 1}; i++; t = 0; } else if ((t += pasT) > 2) { i++; t = 0; } }
      else if (s) { t += pasT; c = typeof s.c === 'function' ? s.c(e, j, Math.min(1, t / s.t)) : s.c; if (t >= s.t || s.j?.(e, j)) { i++; t = 0; } }
      for (let q = 0; q < Math.round(pasT * 120); q++) { M.pas(e, H, [{mx: c.mx || 0, mz: c.mz || 0, a: !!c.a, b: !!c.b, tir, course, gardien: true, main}]); tir = null; course = null; vus(e); } }
    return ok(e); };
  const rates = [];
  for (const m of tous) { if (!M.DEMOS[m.id]) { rates.push(m.id + ' (pas de démo)'); continue; } let n = 0; for (let g = 1; g <= 6; g++) if (rejouer(m, g, 1 / 60)) n++; if (n < 5) rates.push(`${m.id} ${n}/6`); }
  verif('chaque geste a sa démo, qui valide le tuto à 60 images par seconde', rates.length === 0, rates);
  const lents = []; for (const m of tous) { let n = 0; for (let g = 1; g <= 6; g++) if (rejouer(m, g, 1 / 30)) n++; if (n < 5) lents.push(`${m.id} ${n}/6`); }
  verif('et aussi à 30 images par seconde (téléphone lent)', lents.length === 0, lents);
}
{ // audit du 1er déc. 2026 (Maël : « des tutos obsolètes et des combos qui se répètent ») : deux gestes n'ont jamais les mêmes touches dans la même situation
  const cle = m => (m.tuto === 'def' ? 'def' : 'att') + ' ' + m.seq.join(' '), vues = {}, doubles = [];
  for (const m of tous) { const k = cle(m); if (vues[k]) doubles.push(`${vues[k]} = ${m.id} (${k})`); vues[k] = m.id; }
  verif('aucune séquence en double', doubles.length === 0, doubles);
  { const e = tuto('debordement', 'att', 'ARG'); jouer(e, [N, 6], [D, 8], [G, 12]); verif('débordement droite puis gauche : il part à gauche', fait(e, 'debordement') && moi(e).g?.cote === -1, moi(e).g); }
  { const e = tuto('feinte-passe'); essais['feinte-passe'](e); verif('feinte de passe : l’inversion du joystick ne lance pas un débordement', fait(e, 'feinte-passe') && !fait(e, 'debordement'), vus(e).slice(-6)); }
  { const e = tuto('croise'); essais.croise(e); verif('croisé (deux coups vers le voisin + rouge) : pas de débordement', fait(e, 'croise') && !fait(e, 'debordement')); }
  { const e = tuto('feinte-tir'); essais['feinte-tir'](e); verif('feinte de tir (vert tenu puis rouge) : le joueur ne saute pas et garde le ballon', !moi(e).air && e.b.porteur === moi(e).i && fait(e, 'feinte-tir'), vus(e).slice(-6)); }
  { const e = tuto('tirer'); sauter(e); jouer(e, [{mz: 1, a: true}, 3], [N, 30]); verif('en l’air, plus de combo au joystick : bas + vert donne un tir normal, pas un lob', (e.tir?.type ?? '') === '' && !fait(e, 'lob'), [e.tir?.type, vus(e).slice(-5)]); }
}
{ // au pouce (retour de Maël, 1er déc. 2026 : « la passe au pivot est infaisable », « le pouce reste souvent appuyé ») : des gestes lents, sans lever le pouce
  const S = s => Math.round(s * 120);   // secondes → images
  const glisse = (e, de, a, s, plus = {}) => { const n = S(s); for (let i = 1; i <= n; i++) jouer(e, [{mx: de.mx + (a.mx - de.mx) * i / n, mz: de.mz + (a.mz - de.mz) * i / n, ...plus}, 1]); };
  const P = {b: {mx: 0, mz: 1}, h: {mx: 0, mz: -1}, g: {mx: -1, mz: 0}, d: {mx: 1, mz: 0}, c: {mx: 0, mz: .3}, o: {mx: 0, mz: 0}};
  { const e = tuto('passe-pivot'); jouer(e, [P.b, S(.8)]); glisse(e, P.b, P.h, .25); jouer(e, [P.h, S(.45)], [{...P.h, b: true}, S(.2)], [P.h, S(.2)]);
    verif('passe au pivot lente : bas tenu 0,8 s, glissé vers le haut, rouge 0,45 s plus tard', fait(e, 'passe-pivot'), vus(e).filter(x => x.startsWith('geste')).slice(-4)); }
  { const e = tuto('croise'); jouer(e, [P.o, 6]); glisse(e, P.o, P.g, .1); jouer(e, [P.g, S(.2)]); glisse(e, P.g, {mx: -.4, mz: 0}, .12); glisse(e, {mx: -.4, mz: 0}, P.g, .12); jouer(e, [P.g, S(.25)], [{...P.g, b: true}, S(.2)], [P.g, S(.2)]);
    verif('croisé sans lever le pouce : gauche, retour vers le centre, gauche, rouge', fait(e, 'croise'), vus(e).filter(x => x.startsWith('geste')).slice(-4)); }
  { const e = tuto('tir-appui', 'att', 'ARG'); jouer(e, [P.o, 6], [P.b, S(.25)]); glisse(e, P.b, {mx: 0, mz: .4}, .12); glisse(e, {mx: 0, mz: .4}, P.b, .12); jouer(e, [P.b, S(.3)], [{...P.b, a: true}, S(.15)], [P.o, S(.5)]);
    verif('tir en appui sans lever le pouce : bas, retour vers le centre, bas, vert', fait(e, 'tir-appui'), vus(e).filter(x => x.startsWith('geste')).slice(-4)); }
  { const e = tuto('debordement', 'att', 'ARG'); jouer(e, [P.o, 6], [P.g, S(.3)]); const n = S(.14); for (let i = 1; i <= n; i++) { const a2 = Math.PI * (1.5 + i / n); jouer(e, [{mx: Math.sin(a2), mz: -Math.cos(a2)}, 1]); } jouer(e, [P.d, S(.3)]);
    verif('débordement en arc : gauche, le pouce passe par le haut, droite', fait(e, 'debordement') && !fait(e, 'demi-tour-contact'), vus(e).filter(x => x.startsWith('geste')).slice(-4)); }
  { const e = tuto('feinte-passe'); jouer(e, [P.g, S(.3)], [{...P.g, b: true}, S(.25)]); glisse(e, P.g, P.d, .12, {b: true}); jouer(e, [{...P.d, b: true}, S(.1)], [P.d, S(.3)]);
    verif('feinte de passe lente : rouge tenu, joystick inversé 0,3 s après', fait(e, 'feinte-passe'), vus(e).filter(x => x.startsWith('geste')).slice(-4)); }
  { const e = tuto('courir'); jouer(e, [P.g, S(1.5)], [P.d, S(.6)]); verif('courir longtemps à gauche puis repartir à droite : pas de débordement', !fait(e, 'debordement')); }
  { const e = tuto('courir'); jouer(e, [P.h, S(.2)], [P.o, S(.08)], [P.h, S(.2)], [P.o, S(.08)], [P.h, S(.2)], [{...P.h, a: true}, S(.1)], [P.o, S(.3)]); verif('vers l’avant + vert n’est jamais une combinaison : même après des coups répétés vers le but, c’est un saut', !fait(e, 'tir-appui') && fait(e, 'sauter'), vus(e).filter(x => x.startsWith('geste')).slice(-4)); }
}
{ // déblocage dans l'ordre (demande de Maël, 1er déc. 2026)
  verif('au départ, seul le premier tuto est ouvert', T.TOUS.filter(m => T.ouvert(m.id, [])).map(m => m.id).join() === 'courir');
  verif('un tuto réussi ouvre le suivant, pas plus', T.ouvert('sauter', ['courir']) && !T.ouvert('tirer', ['courir']) && T.ouvert('courir', ['courir']));
  verif('le menu : les tutos fermés ont un bouton désactivé', (T.html(['courir']).match(/disabled/g) || []).length === 26);
}
{ // le croisé (demande de Maël, 1er déc. 2026) : le porteur s'engage vers son voisin, qui passe dans son dos ; remise ; ils échangent leurs places
  const e = tuto('croise'), dc = moi(e), arg = e.J[1], x0 = {dc: dc.x, arg: arg.x}; essais.croise(e);
  verif('croisé : le geste part, le ballon reste d’abord au porteur qui s’engage', fait(e, 'croise') && e.b.porteur === dc.i);
  let cx = null; for (let k = 0; k < 240 && e.b.porteur !== arg.i; k++) { jouer(e, [N, 1]); if (e.b.vol && cx === null) cx = {dc: dc.x, arg: arg.x, d: Math.hypot(dc.x - arg.x, dc.z - arg.z)}; }
  verif('remise courte au moment où ils se croisent, le voisin a le ballon', e.b.porteur === arg.i && !!cx && cx.d < 3.2, cx);
  verif('le porteur est allé vers son voisin, le voisin vers la place du porteur', !!cx && cx.dc < x0.dc - .8 && cx.arg > x0.arg + .8, [x0, cx]);
  verif('ils ont échangé leurs places', dc.place === 'ARG' && arg.place === 'DC', [dc.place, arg.place]);
  jouer(e, [N, 300]);
  verif('2,5 s après : l’ancien porteur est à la place d’arrière gauche', Math.abs(dc.x - M.ATT.ARG[0]) < 1.6, [dc.x, M.ATT.ARG[0]]);
  { const e2 = M.creer({equipes: [eq(75), eq(75)], duree: 60, graine: 4}); let k = 0; while (e2.phase !== 'jeu' && k++ < 600) M.pas(e2, H, [{}]); e2.J[2].place = 'ARG'; e2.J[1].place = 'DC';
    while (!vus(e2).some(x => x === 'engagement') && k++ < 120 * 200) M.pas(e2, H, []);
    verif('à l’engagement suivant, chacun retrouve sa place', e2.J.every(q => !q.place), e2.J.filter(q => q.place).map(q => q.i)); }
}
{ // roucoulette (demande de Maël, 1er déc. 2026) : le ballon part à côté, rebondit, et l'effet le ramène dans le but
  let n = 0, tourne = 0, dedans = 0, cote = 0, bas = 0, vif = 0; const autres = [];
  for (let g = 1; g <= 30; g++) { const e = tuto('roucoulette', 'att', 'AD', g); e.J[13].absent = true; sauter(e); jouer(e, [{tir: {ax: -.4, ay: -1, type: 'roucoulette'}}, 1]);
    const T = e.tir; if (!T) continue; n++; const lb = T.lb, vx0 = lb.vx; let rebond = null, fin = null, k = 0, vAvant = Math.hypot(lb.vx, lb.vz);
    while (k++ < 600 && e.tir && !fin) { const y0 = lb.vy; jouer(e, [N, 1]); if (!rebond && y0 < 0 && lb.vy > 0) rebond = {x: lb.x, z: lb.z, vx: lb.vx, v: Math.hypot(lb.vx, lb.vz), v0: vAvant}; vAvant = Math.hypot(lb.vx, lb.vz); if (lb.z <= .05) fin = {x: lb.x, y: lb.y}; }
    if (rebond && Math.abs(rebond.vx - vx0 * .9) > 1 && Math.sign(rebond.vx) !== Math.sign(vx0)) tourne++;
    if (rebond && Math.abs(rebond.x) > 1.5) cote++;
    if (fin && fin.y < .45) bas++;
    if (rebond && rebond.v > rebond.v0 * .62 && rebond.v < rebond.v0 * .78) vif++;
    jouer(e, [N, 30]); if (vus(e).includes('but:0')) dedans++; else autres.push(vus(e).filter(x => !x.startsWith('geste')).slice(-3).join('+') + ' x=' + (fin ? fin.x.toFixed(2) + ' y=' + fin.y.toFixed(2) : '?')); }
  verif('le ballon change de direction au rebond (l’effet)', n >= 28 && tourne >= n - 2, {n, tourne});
  verif('au rebond, le ballon ralentit d’environ 30 %', vif >= n - 2, {n, vif});
  verif('c’est un tir en bas : après le rebond, le ballon entre à moins de 45 cm du sol', bas >= n - 2, {n, bas});
  verif('et sans gardien il finit dans le but, alors qu’il a souvent rebondi hors de l’axe du but', dedans >= n * .8 && cote >= n * .3, {n, dedans, cote, autres: autres.slice(0, 6)});
}
{ // placement du gardien (demande de Maël, 1er déc. 2026) : entre le porteur et le centre du but
  const aligne = (K, por) => { const d = Math.hypot(por.x, por.z), k = Math.hypot(K.x, K.z); return Math.abs(K.x * por.z - K.z * por.x) / d < .12 && k > .6 && k < 1.2 && Math.abs(K.x) <= 1.31; };
  { const e = tuto('tirer'), K = e.J[13], j = moi(e); jouer(e, [N, 240]); verif('porteur dans l’axe : le gardien est devant le centre du but', Math.abs(K.x) < .15 && K.z > .7 && K.z < 1.1, [K.x, K.z]); }
  { const e = tuto('roucoulette', 'att', 'AD'), K = e.J[13], j = moi(e); jouer(e, [N, 240]); verif('porteur à l’aile : le gardien est sur la ligne porteur → centre du but, près de son poteau', aligne(K, j) && K.x > .5, [K.x, K.z, j.x, j.z]); }
  { const e = tuto('tirer'), K = e.J[13], j = moi(e); jouer(e, [G, 360]); verif('il suit le porteur qui se déplace', aligne(K, j), [K.x, K.z, j.x, j.z]); }
}
{ // tir à la hanche dessiné (Maël, 1er déc. 2026 : « pareil pour le costal ») : il part bas et passe sous le contre
  const e = tuto('tir-hanche'), j = moi(e); sauter(e); const d = e.J.find(x => x.eq === 1 && !x.gb && !x.absent); d.x = j.x; d.z = j.z - 1; d.y = .4; d.air = true; d.vy = 1; d.tAir = .1; d.tApex = .3;
  jouer(e, [{tir: {ax: 0, ay: -.3, type: 'hanche'}}, 1]); const y0 = e.tir?.lb.y - j.y; jouer(e, [N, 60]);
  verif('le ballon part à hauteur de hanche (1 m au-dessus des pieds) et n’est pas contré', e.tir !== undefined && Math.abs(y0 - 1) < .15 && !vus(e).some(x => x.startsWith('contre')), [y0, vus(e).slice(-5)]);
  { const e2 = tuto('tir-hanche'); coller(e2, .7); jouer(e2, [HAUT, 30]); coller(e2, .7); jouer(e2, [{mz: 1}, 3], [{mz: 1, a: true}, 4], [N, 30]); verif('bas + vert au contact n’est plus une combinaison : c’est un saut', !fait(e2, 'tir-hanche')); }
}
{ // chabala (Maël, 1er déc. 2026) : le ballon passe juste au-dessus de la tête du gardien et retombe sous la barre ; elle n'est pas toujours arrêtée
  let n = 0, auDessus = 0, buts = 0, arrets = 0; const hauteurs = [];
  for (let g = 1; g <= 60; g++) { const e = tuto('chabala', 'att', 'DC', g), K = e.J[13]; jouer(e, [HAUT, 60]); sauter(e); jouer(e, [{tir: {ax: 0, ay: .8, type: 'chabala'}}, 1]);
    const T = e.tir; if (!T) continue; n++; const lb = T.lb; let yK = null, k = 0;
    while (k++ < 400 && e.tir && !vus(e).some(x => x === 'but:0' || x === 'arret:1' || x === 'dehors' || x === 'poteau')) { const z0 = lb.z; jouer(e, [N, 1]); if (yK === null && z0 > T.zG && lb.z <= T.zG) yK = lb.y; }
    if (yK !== null) hauteurs.push(+yK.toFixed(2)); if (yK !== null && yK >= 1.85 && yK <= 2.25) auDessus++;
    if (vus(e).includes('but:0')) buts++; if (vus(e).includes('arret:1')) arrets++; }
  verif('le ballon passe juste au-dessus de la tête du gardien (1,85 à 2,25 m)', n >= 55 && auDessus >= n * .7, {n, auDessus, hauteurs: hauteurs.slice(0, 8)});
  verif('elle marque souvent, et n’est pas toujours arrêtée', buts >= n * .35 && arrets <= n * .65, {n, buts, arrets});
}
{ // le tir d'une démo de tuto n'est jamais arrêté ; hors d'un tuto, la marque « démo » ne change rien
  let arr = 0; for (let g = 1; g <= 30; g++) { const e = tuto('tirer', 'att', 'DC', g); jouer(e, [HAUT, 60]); sauter(e); jouer(e, [{tir: {ax: 0, ay: 0, type: '', demo: true}}, 1], [N, 240]); if (vus(e).includes('arret:1')) arr++; }
  verif('démo d’un tuto : même un tir en plein centre n’est pas arrêté', arr === 0, arr);
  const e = M.creer({equipes: [eq(75), eq(75)], duree: 60, graine: 3}); let k = 0; while (e.phase !== 'jeu' && k++ < 600) M.pas(e, H, [{}]);
  const j = e.J[e.ctl[0]]; j.x = 0; j.z = 8.5; for (let q = 0; q < 30; q++) M.pas(e, H, [{a: true}]); for (let q = 0; q < 20; q++) M.pas(e, H, [{}]); M.pas(e, H, [{tir: {ax: 0, ay: 0, type: '', demo: true}}]);
  verif('en match, « démo » est ignoré', e.demoTir === false && !!e.tir);
}
{ // kung-fu (Maël, 1er déc. 2026) : la passe en suspension ne suffit pas, il faut le tir du partenaire en l'air
  const e = tuto('kung-fu', 'att', 'ARG'); sauter(e); jouer(e, [{mx: -1, b: true}, 3], [N, 6]);
  verif('après la passe en suspension : pas encore de kung-fu', !fait(e, 'kung-fu') && !ok(e) && fait(e, 'kung-fu-passe'));
  let k = 0; while (k++ < 360 && !(e.b.porteur === 5 && e.J[5].air)) jouer(e, [N, 1]);
  const reste = e.b.porteur === 5 ? 2 * e.J[5].tApex - e.J[5].tAir : 0;
  verif('le pivot reçoit le ballon en l’air, avec au moins 0,3 s avant de retomber (le temps de dessiner au ralenti)', e.b.porteur === 5 && e.J[5].air && e.ctl[0] === 5 && reste > .3, reste);
  jouer(e, [{tir: {ax: .3, ay: .2, type: ''}}, 1], [N, 4]);
  verif('il tire avant de retomber : kung-fu, tuto validé', fait(e, 'kung-fu') && ok(e));
  { const e2 = tuto('kung-fu', 'att', 'ARG'); sauter(e2); jouer(e2, [{mx: -1, b: true}, 3], [N, 300]); verif('il retombe sans tirer : pas de kung-fu', !fait(e2, 'kung-fu') && !ok(e2)); }
}
{ // kung-fu et gardien (Maël, 1er déc. 2026) : parti en parade sur le premier saut, il est en retard sur le tir du partenaire ; sinon il est bien placé
  const serie = (passeur, gardien) => { let parti = 0, n = 0, butsP = 0, nP = 0, butsR = 0, nR = 0;
    for (let g = 1; g <= 80; g++) { const e = M.creer({equipes: [{...eq(80), joueurs: M.ROLES.map(role => ({role, nom: role, s: {...st(80), pas: passeur}}))}, {...eq(80), gb: {nom: 'G', s: {...st(80), pla: gardien}}}], duree: 90, graine: g, tuto: {geste: 'kung-fu', cote: 'att', role: 'ARG', avec: T.par('kung-fu').avec}});
      sauter(e); jouer(e, [{mx: -1, b: true}, 3]); const p = vus(e).some(x => x.startsWith('gardien-parti')); let k = 0; while (k++ < 360 && !(e.b.porteur === 5 && e.J[5].air)) jouer(e, [N, 1]);
      if (e.b.porteur !== 5) continue; n++; if (p) parti++; jouer(e, [{tir: {ax: .75, ay: .5, type: ''}}, 1], [N, 200]); const but = vus(e).includes('but:0'); if (p) { nP++; if (but) butsP++; } else { nR++; if (but) butsR++; } }
    return {n, parti, tauxParti: nP ? butsP / nP : 0, tauxReste: nR ? butsR / nR : 0, nP, nR}; };
  const a1 = serie(92, 50), a2 = serie(50, 92);
  verif('bon passeur contre gardien mal placé : il part souvent sur le premier saut ; l’inverse : rarement', a1.parti > a1.n * .6 && a2.parti < a2.n * .4, [a1, a2]);
  const tous2 = {nP: a1.nP + a2.nP, nR: a1.nR + a2.nR, bP: a1.tauxParti * a1.nP + a2.tauxParti * a2.nP, bR: a1.tauxReste * a1.nR + a2.tauxReste * a2.nR};
  verif('parti en parade, il encaisse nettement plus souvent que resté en place', tous2.bP / tous2.nP > tous2.bR / tous2.nR + .15, [tous2.bP / tous2.nP, tous2.bR / tous2.nR]);
}
{ // interception (Maël, 1er déc. 2026) : la tentative ne suffit pas, il faut récupérer le ballon
  const e = tuto('interception', 'def'); let k = 0; while (e.b.vol?.type !== 'passe' && k++ < 4800) jouer(e, [N, 1]);
  const j = moi(e); j.x = 9; j.z = 36; jouer(e, [{mx: 1, b: true}, 3], [N, 60]);
  verif('se jeter loin du ballon : la tentative est faite, le tuto n’est pas validé', fait(e, 'interception-essai') && !fait(e, 'interception') && !ok(e));
  const e2 = tuto('interception', 'def'); essais.interception(e2);
  verif('ballon récupéré : interception, tuto validé, et c’est mon joueur qui a le ballon', fait(e2, 'interception') && ok(e2) && vus(e2).includes('interception:0'), vus(e2).filter(x => x.startsWith('geste') || x.startsWith('inter')).slice(-4));
}
{ // voler le ballon (Maël, 1er déc. 2026) : récupéré si l'adversaire dribble ; trop loin, mon joueur reste sur place un instant
  const dribble = e => { let n = 0; while (n++ < 1200 && !(e.b.porteur === 9 && !e.J[9].air && !e.J[9].stoppe && Math.hypot(e.J[9].vx, e.J[9].vz) > 1)) jouer(e, [N, 1]); return e.J[9]; };
  { let vol = 0, stop = 0, n = 0, faute = 0;   // une part de chance : volé une fois sur deux à niveau égal ; raté, il arrête quand même son dribble
    for (let g = 1; g <= 60; g++) { const e = M.creer({equipes: [eq(80), eq(80)], duree: 90, graine: g, tuto: {geste: 'vol-ballon', cote: 'def', role: 'DC', avec: T.par('vol-ballon').avec}}), p = dribble(e), j = moi(e); j.x = p.x; j.z = p.z + 1.1; j.vx = j.vz = 0; jouer(e, [{b: true}, 3], [N, 4]);
      n++; if (e.b.porteur === j.i && fait(e, 'vol-ballon') && ok(e)) vol++; else if (p.stoppe && vus(e).includes('vol-manque:0') && !ok(e)) stop++; if (vus(e).some(x => x.startsWith('coup-franc'))) faute++; }
    verif('à portée d’un joueur qui dribble, à niveau égal : volé environ une fois sur deux ; sinon son dribble est arrêté, sans faute', vol >= 18 && vol <= 42 && vol + stop === n && faute === 0, {n, vol, stop, faute});
    let fort = 0, faible = 0; for (let g = 1; g <= 60; g++) for (const [a2, b2] of [[95, 60], [60, 95]]) { const e = M.creer({equipes: [eq(a2), eq(b2)], duree: 90, graine: g, tuto: {geste: 'vol-ballon', cote: 'def', role: 'DC', avec: T.par('vol-ballon').avec}}), p = dribble(e), j = moi(e); j.x = p.x; j.z = p.z + 1.1; j.vx = j.vz = 0; jouer(e, [{b: true}, 3], [N, 4]); if (e.b.porteur === j.i) { if (a2 > b2) fort++; else faible++; } }
    verif('un bon défenseur vole bien plus souvent qu’un faible (DÉF contre PAS)', fort > faible + 12, {fort, faible});
    const e = tuto('vol-ballon', 'def'), p = dribble(e), j = moi(e); j.x = p.x; j.z = p.z + 1.1; j.vx = j.vz = 0; for (let k = 0; k < 3; k++) M.pas(e, H, [{b: true, demo: true}]); for (let k = 0; k < 4; k++) M.pas(e, H, [{demo: true}]);
    verif('dans la démo d’un tuto, le vol réussit toujours', e.b.porteur === j.i); }
  { const e = tuto('vol-ballon', 'def'), p = dribble(e), j = moi(e); j.x = p.x; j.z = p.z + 5; j.vx = j.vz = 0; jouer(e, [{b: true}, 3]);
    const x0 = j.x, z0 = j.z; let max = 0; for (let k = 0; k < 50; k++) { jouer(e, [{mz: -1}, 1]); max = Math.max(max, Math.hypot(j.x - x0, j.z - z0)); }
    verif('trop loin : tentative, pas de ballon, pas de faute, tuto non validé', fait(e, 'vol-ballon-essai') && !fait(e, 'vol-ballon') && !ok(e) && e.b.porteur !== j.i && vus(e).includes('vol-rate:0'), vus(e).slice(-5));
    verif('trop loin : il reste sur place un instant (moins de 30 cm en 0,4 s, joystick poussé)', max < .3, max);
    jouer(e, [{mz: -1}, 80]); verif('puis il repart', Math.hypot(j.x - x0, j.z - z0) > .5, Math.hypot(j.x - x0, j.z - z0)); }
  { const e = tuto('vol-ballon', 'def'), p = dribble(e), j = moi(e); p.stoppe = true; p.vx = p.vz = 0; j.x = p.x; j.z = p.z + 1.1; j.vx = j.vz = 0; jouer(e, [{b: true}, 3], [N, 4]);
    verif('à portée d’un porteur qui ne dribble pas : pas de ballon', !fait(e, 'vol-ballon') && e.b.porteur !== j.i && !ok(e)); }
}
{ // course dessinée (Maël, 1er déc. 2026) : un trait depuis un partenaire sans ballon le fait courir le long du trait
  { const e = tuto('course'), a = e.J[5], x0 = a.x, z0 = a.z, fin = {x: x0 + 3.5, z: z0 + 2};
    jouer(e, [{course: {i: 5, pts: [{x: x0 + 1.5, z: z0 + .8}, fin]}}, 1], [N, 60]);
    verif('la course est lancée : il part tout de suite, le long du trait', vus(e).includes('course:5') && Math.hypot(a.x - x0, a.z - z0) > .8 && !ok(e), Math.hypot(a.x - x0, a.z - z0));
    jouer(e, [N, 300]);
    verif('il arrive au bout du trait : tuto validé, et il y attend', fait(e, 'course') && ok(e) && Math.hypot(a.x - fin.x, a.z - fin.z) < .6, [a.x, a.z, fin]);
    jouer(e, [N, 420]); verif('puis il reprend sa place', Math.hypot(a.x - fin.x, a.z - fin.z) > 1.5 && !a.m.course, [a.x, a.z]); }
  { const e = tuto('course'), a = e.J[5]; jouer(e, [{course: {i: 5, pts: [{x: a.x + .8, z: a.z + .3}]}}, 1], [N, 300]);
    verif('une course trop courte (moins de 3 m) ne valide pas le tuto', vus(e).includes('course:5') && !fait(e, 'course') && !ok(e)); }
  { const e = tuto('course'), j = moi(e), x0 = j.x, z0 = j.z; jouer(e, [{course: {i: j.i, pts: [{x: 0, z: 20}]}}, 1], [{course: {i: 9, pts: [{x: 0, z: 20}]}}, 1], [{course: {i: 6, pts: [{x: 0, z: 20}]}}, 1], [N, 60]);
    verif('ni le porteur, ni un adversaire, ni le gardien ne reçoivent de course', !vus(e).some(x => x.startsWith('course:')) && Math.hypot(j.x - x0, j.z - z0) < .3); }
  { const e = tuto('course'), a = e.J[5]; a.x = 4; a.z = 12; let zmin = 99; jouer(e, [{course: {i: 5, pts: [{x: 0, z: 2}]}}, 1]); for (let k = 0; k < 300; k++) { jouer(e, [N, 1]); zmin = Math.min(zmin, a.z); }
    verif('un trait qui finit dans la zone : il s’arrête au bord de la zone, sans y entrer', vus(e).includes('course:5') && zmin > 6.2 && zmin < 7.2, zmin); }
  { const e = tuto('course'), a = e.J[5], x0 = a.x, z0 = a.z; jouer(e, [{course: {i: 5, pts: [{x: x0 + 3.5, z: z0 + 2}]}}, 1], [N, 40], [{mx: .6, mz: -.8, b: true}, 30], [N, 200]);
    verif('passe dans la course : il reçoit le ballon et la course s’arrête', e.b.porteur === 5 && !a.m.course, [e.b.porteur, vus(e).filter(x => !x.startsWith('geste')).slice(-4)]); }
}
{ // comme en vrai (Maël, 1er déc. 2026) : 3 secondes après un dribble arrêté ; dissuasion = monter sur un attaquant sans ballon
  { const e = tuto('stopper', 'def'), p = e.J[9]; p.x = 0; p.z = 22; p.vx = p.vz = 0; p.stoppe = e.t + 3; const j0 = moi(e); j0.x = 6; j0.z = 36; let rendu = -1; const t0 = e.t;   // loin du but : ni tir, ni partenaire
    for (let k = 0; k < 600 && rendu < 0; k++) { jouer(e, [N, 1]); if (vus(e).includes('trois-secondes:1')) rendu = e.t - t0; }
    verif('dribble arrêté, ni passe ni tir : ballon rendu au bout de 3 secondes', rendu > 2.9 && rendu < 3.3, [rendu, vus(e).slice(-4)]); }
}
{ // défense (Maël, 2 déc. 2026) : vert = protéger le but, rouge = récupérer le ballon ; toujours le défenseur du porteur ; les coéquipiers suivent
  const match = g => M.creer({equipes: [eq(80), eq(75)], duree: 90, graine: g});
  const enDefense = e => { let k = 0; while (k++ < 4800 && !(e.poss === 1 && e.b.porteur >= 7 && e.b.porteur < 13 && e.phase === 'jeu' && Math.abs(e.J[e.b.porteur].z - 40) < 13)) M.pas(e, H, [{}]); e.ev.length = 0; return e.J[e.b.porteur]; };
  { let bon = 0, n = 0; for (let g = 1; g <= 6; g++) { const e = match(g); enDefense(e);
      for (let k = 0; k < 120 * 6; k++) { M.pas(e, H, [{}]); if (e.poss === 1 && e.b.porteur >= 7 && e.b.porteur < 13 && e.phase === 'jeu') { const p = e.J[e.b.porteur], d = i => Math.hypot(e.J[i].x - p.x, e.J[i].z - p.z), mieux = Math.min(...[0, 1, 2, 3, 4, 5].map(d)); n++; if (d(e.ctl[0]) <= mieux + .85) bon++; } } }
    verif('sans rien toucher, je dirige toujours le défenseur le plus proche du porteur (à 80 cm près)', n > 500 && bon >= n * .97, {n, bon}); }
  { const e = tuto('stopper', 'def'), p = e.J[9], j = moi(e); jouer(e, [N, 40]); j.x = p.x; j.z = p.z + 1.5; j.vx = j.vz = 0; jouer(e, [{a: true}, 3], [N, 10]);
    verif('vert près du porteur qui dribble : neutralisé (dribble arrêté), sans sauter', fait(e, 'stopper') && !!p.stoppe && !j.air && ok(e), [vus(e).slice(-4), j.air]); }
  { const e = tuto('contrer', 'def'), p = e.J[9], j = moi(e); jouer(e, [N, 40]); j.x = p.x; j.z = p.z + 5; j.vx = j.vz = 0; jouer(e, [{a: true}, 40], [N, 4]);
    verif('vert loin du porteur : il saute au contre, sans neutraliser', fait(e, 'contrer') && !p.stoppe); }
  { const e = tuto('gener', 'def'), j = moi(e); jouer(e, [{b: true}, 20]); verif('rouge tenu loin du porteur : pas encore gêné', !fait(e, 'gener') && !ok(e)); essais.gener(e);
    verif('rouge tenu devant le porteur : gêné, tuto validé, et aucune tentative de vol', fait(e, 'gener') && ok(e) && !fait(e, 'vol-ballon-essai')); }
  { const e = tuto('pieger', 'def'); essais.pieger(e);
    verif('côté + rouge : mon coéquipier vient, le porteur est pris à deux, le ballon est à moi', fait(e, 'pieger-essai') && fait(e, 'pieger') && ok(e) && vus(e).includes('interception:0'), vus(e).filter(x => x.startsWith('geste')).slice(-4)); }
  { // les coéquipiers : après un vert, bas ; après un rouge, homme à homme (dissuasion près du porteur, guet au loin)
    const mesure = (cmd, g) => { const e = match(g); enDefense(e); let zone = 0, colle = 0, n = 0, dis = 0, guet = 0;
      for (let k = 0; k < 120 * 3; k++) { M.pas(e, H, [k % 60 < 3 ? cmd : {}]); if (e.poss !== 1 || e.phase !== 'jeu' || e.b.porteur < 7 || e.b.porteur > 12) continue;
        for (const i of [0, 1, 2, 3, 4, 5]) { if (i === e.ctl[0]) continue; const o = e.J[i]; n++; zone += M.D ? 0 : 0; const dz = 40 - o.z; if (Math.hypot(Math.max(0, Math.abs(o.x) - 1.5), dz) < 7.3) zone++;
          if (Math.min(...[7, 8, 9, 10, 11, 12].filter(a => a !== e.b.porteur).map(a => Math.hypot(e.J[a].x - o.x, e.J[a].z - o.z))) < 2) colle++; if (o.m.dissu) dis++; if (o.m.guet != null) guet++; } }
      return {zone: zone / n, colle: colle / n, dis, guet}; };
    let v = {zone: 0, colle: 0, dis: 0, guet: 0}, r2 = {zone: 0, colle: 0, dis: 0, guet: 0};
    for (let g = 1; g <= 6; g++) { const a = mesure({a: true}, g), b2 = mesure({mz: -1, b: true}, g); for (const k in v) { v[k] += a[k] / 6; r2[k] += b2[k] / 6; } }
    verif('après un vert, mes coéquipiers restent bas (bien plus souvent devant la zone qu’après un rouge), sans marquage', v.zone > r2.zone + .2 && v.dis === 0 && v.guet === 0, {v, r2});
    verif('après un rouge, ils passent en homme à homme : plus hauts, dissuasion près du porteur et guet au loin', r2.zone < v.zone - .2 && r2.dis > 50 && r2.guet > 50, {v, r2}); }
}
{ // vol de ballon : une tentative à la fois (Maël, 2 déc. 2026) : le geste dure 0,9 s et ne se relance pas avant sa fin
  const essaisDe = e => vus(e).filter(x => x.startsWith('geste:vol-ballon-essai')).length;
  const e = tuto('vol-ballon', 'def'), j = moi(e), p = e.J[9]; jouer(e, [N, 40]); j.x = p.x + 6; j.z = p.z + 4; j.vx = j.vz = 0;   // trop loin : chaque tentative rate
  const appui = () => jouer(e, [{b: true}, 3], [N, 3]);
  appui(); const n1 = essaisDe(e); for (let k = 0; k < 8; k++) appui(); const n2 = essaisDe(e);   // 9 appuis en 0,45 s
  verif('appuyer plusieurs fois de suite : une seule tentative tant que le geste n’est pas fini', n1 === 1 && n2 === 1, [n1, n2]);
  jouer(e, [N, 70]); appui();
  verif('une fois le geste fini (0,9 s), une nouvelle tentative part', essaisDe(e) === 2, essaisDe(e));
}
{ // élan (Maël, 2 déc. 2026) : un tir pris sans courir part nettement moins fort, sauf le tir en appui
  const vit = T2 => Math.hypot(T2.lb.vx, T2.lb.vy, T2.lb.vz);
  const tirA = (cours, type) => { const e = tuto('tirer'); if (cours) jouer(e, [HAUT, 70]); else jouer(e, [N, 30]); const j = moi(e), z = j.z; sauter2(e, cours); jouer(e, [{tir: {ax: .3, ay: .3, type: type || ''}, ...(cours ? HAUT : {})}, 1]); return {v: e.tir ? vit(e.tir) : 0, elan: e.tir?.elan, z}; };
  const sauter2 = (e, cours) => jouer(e, [{a: true, ...(cours ? HAUT : {})}, 40], [cours ? HAUT : N, 2]);
  const a1 = tirA(true), a0 = tirA(false);
  verif('tir en courant : plein élan ; tir à l’arrêt : aucun élan', a1.elan > .9 && a0.elan < .1, [a1.elan, a0.elan]);
  verif('à l’arrêt, le ballon part au moins 20 % moins vite', a0.v > 0 && a0.v < a1.v * .8, [a0.v, a1.v]);
  { const e = tuto('tir-appui', 'att', 'ARG'); jouer(e, [N, 20], [BAS, 5], [N, 4], [BAS, 5], [{mz: 1, a: true}, 4]); let k = 0; while (!e.tir && k++ < 120) jouer(e, [N, 1]);
    verif('tir en appui, à l’arrêt : pas de malus d’élan', !!e.tir && e.tir.elan === 1, e.tir?.elan); }
}
{ // un match entier joué par l'ordinateur reste le même qu'avant les combos pour une équipe sans commandes
  const e = M.creer({equipes: [eq(75), eq(75)], duree: 60, graine: 11}); let k = 0; while (e.phase !== 'fin' && k++ < 60000) M.pas(e, H, []);
  verif('un match ordinateur contre ordinateur va au bout', e.phase === 'fin' && e.score[0] + e.score[1] > 0, e.score); }
bilan();
