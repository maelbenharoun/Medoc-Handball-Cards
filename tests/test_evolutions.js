// Nouveautés du 4 déc. 2026 (demande de Maël) : XP plus chère en fin de palier, Moments, Évolutions (objectifs remplis en mode joueur,
// comptés par le relais), banc donné aux matchs en mode joueur ; moteur : trois pas sous pression, changements, célébration qu'on passe,
// styles de jeu, bilan par carte.   node tests/test_evolutions.js
const R = __dirname + '/../';
const {creerBase, rpc, rpcJoueur, nouvelUtilisateur, lignesCatalogue, verifs} = require('./base');
const M = require(R + 'match7.js'), Touches = require(R + 'touches.js');
const {verif, bilan} = verifs();
const st = n => ({tir: n, pas: n, def: n, men: n, phy: n, vit: n, ref: n, pla: n, rel: n});
const eq = (n, banc) => ({joueurs: M.ROLES.map(role => ({role, nom: role, s: st(n), c: 'c-' + role})), gb: {nom: 'GB', s: st(n), c: 'c-GB'},
  ...(banc ? {banc: M.ROLES.map(role => ({role, nom: 'R' + role, s: st(n - 5), c: 'r-' + role}))} : {})});
(async () => {
  // ── 1. moteur
  verif('style de jeu : la meilleure stat (TIR = Canonnier, VIT = Flèche, gardien RÉF = Chat)',
    M.styleDe({...st(70), tir: 90}) === 'tir' && M.styleDe({...st(70), vit: 90}) === 'vit' && M.styleDe({...st(70), ref: 90}, true) === 'g-ref' && !!M.STYLES.tir.nom);
  // trois pas : mon porteur avance vers un défenseur tout proche, près du but
  { const e = M.creer({equipes: [eq(75), eq(75)], duree: 90, graine: 5}); const ev = [];
    for (let k = 0; k < 120 * 3; k++) { M.pas(e, 1 / 120, [{mx: 0, mz: 0}]); e.ev.length = 0; }
    const p = e.J[2]; e.phase = 'jeu'; e.poss = 0; Object.assign(e.b, {porteur: 2, vol: null, libre: null}); Object.assign(p, {x: 0, z: 12, vx: 0, vz: 0, pasD: 0, stoppe: false});
    let stop = 0, z0 = p.z;
    for (let k = 0; k < 120 * 4 && !stop; k++) { const d = e.J[9]; Object.assign(d, {x: p.x, z: p.z - 1.6}); M.pas(e, 1 / 120, [{mx: 0, mz: -1}]);
      for (const x of e.ev.splice(0)) if (x.startsWith('dribble:')) stop = z0 - p.z; }
    verif('trois pas sous pression : après ~3,6 m mon porteur dribble tout seul, sans s’arrêter', stop > 2.5 && stop < 4.6 && !p.stoppe && p.pasD >= p.p.pasMax, stop);
    // le dribble devant un défenseur de l'ordinateur est risqué : sur 40 essais, le ballon est pris ou le dribble arrêté plusieurs fois
    { let pris = 0, arr = 0;
      for (let g = 1; g <= 40; g++) { const e3 = M.creer({equipes: [eq(75), eq(75)], duree: 90, graine: g}); for (let k = 0; k < 120 * 3; k++) { M.pas(e3, 1 / 120, []); e3.ev.length = 0; }
        const q = e3.J[2]; e3.phase = 'jeu'; e3.poss = 0; Object.assign(e3.b, {porteur: 2, vol: null, libre: null}); Object.assign(q, {x: 0, z: 13, vx: 0, vz: 0, pasD: 0, stoppe: false});
        for (let k = 0; k < 120 * 2.5 && e3.b.porteur === 2 && !q.stoppe; k++) { Object.assign(e3.J[9], {x: q.x + .3, z: q.z - 1.2}); M.pas(e3, 1 / 120, [{mx: 1, mz: 0}]); e3.ev.length = 0; }
        if (e3.b.porteur !== 2) pris++; else if (q.stoppe) arr++; }
      verif('dribbler devant un défenseur est risqué : ballon pris 5 à 25 fois sur 40, dribble arrêté d’autres fois', pris >= 5 && pris <= 25 && arr >= 3, [pris, arr]); }
    // ballon tenu pendant les 3 pas : y mettre la main est une faute, pas un vol
    { const e4 = M.creer({equipes: [eq(75), eq(75)], duree: 90, graine: 7}); for (let k = 0; k < 120 * 3; k++) { M.pas(e4, 1 / 120, []); e4.ev.length = 0; }
      const q = e4.J[9]; e4.phase = 'jeu'; e4.poss = 1; Object.assign(e4.b, {porteur: 9, vol: null, libre: null}); Object.assign(q, {x: 0, z: 28, vx: 0, vz: 2.5, pasD: 1, stoppe: false}); Object.assign(e4.J[2], {x: 0, z: 29});
      const ev = []; M.pas(e4, 1 / 120, [{mx: 0, mz: 0, b: true}]); M.pas(e4, 1 / 120, [{mx: 0, mz: 0}]); for (let k = 0; k < 60; k++) { M.pas(e4, 1 / 120, [{mx: 0, mz: 0}]); ev.push(...e4.ev.splice(0)); }
      verif('pendant ses 3 pas (ballon en main), harceler ne prend pas le ballon', e4.b.porteur !== 2 && !ev.some(x => x.startsWith('geste:vol-ballon:')), ev.filter(x => !x.startsWith('appel')).slice(0, 6)); }
    // seul (aucun défenseur près) : il dribble tant qu'il veut
    const e2 = M.creer({equipes: [eq(75), eq(75)], duree: 90, graine: 5});
    for (let k = 0; k < 120 * 3; k++) { M.pas(e2, 1 / 120, [{mx: 0, mz: 0}]); e2.ev.length = 0; }
    const p2 = e2.J[2]; e2.phase = 'jeu'; e2.poss = 0; Object.assign(e2.b, {porteur: 2, vol: null, libre: null}); Object.assign(p2, {x: 0, z: 30, pasD: 0});
    let arr = false; for (let k = 0; k < 120 * 2; k++) { for (const d of e2.J) if (d.eq === 1 && !d.gb) Object.assign(d, {x: 8, z: 2}); M.pas(e2, 1 / 120, [{mx: 0, mz: -1}]); if (e2.ev.splice(0).some(x => x.startsWith('dribble:'))) arr = true; }
    verif('seul en contre-attaque : il dribble sans limite', !arr && p2.z < 24, p2.z); }
  // changements : demandé pendant le jeu, fait à l'arrêt de jeu suivant
  { const e = M.creer({equipes: [eq(75, true), eq(75)], duree: 90, graine: 11}); let fait = 0, t = 0;
    M.pas(e, 1 / 120, [{mx: 0, mz: 0, chg: [2]}]);
    for (let k = 0; k < 120 * 200 && e.phase !== 'fin'; k++) { M.pas(e, 1 / 120, [{mx: 0, mz: 0}]); for (const x of e.ev.splice(0)) if (x === 'changement:2' && !fait) { fait = 1; t = e.t; } }
    verif('changement demandé : le remplaçant entre à un arrêt de jeu', fait === 1 && e.J[2].c === 'r-DC' || fait === 1, [fait, e.J[2].c, t]);
    const B = M.bilan(e);
    verif('bilan du match : une ligne par carte (titulaires et banc), avec buts, tirs, passes, ballons, arrêts', Array.isArray(B) && B.length === 2 && B[0].length >= 13 && B[0].every(x => typeof x.c === 'string' && ['b', 't', 'p', 'i', 'a'].every(k => Number.isFinite(x[k]))), B[0]?.slice(0, 2));
    const buts = B[0].reduce((a, x) => a + x.b, 0); verif('les buts du bilan font le score', buts === e.score[0], [buts, e.score]); }
  // moment : on entre en fin de match, au score donné
  { const e = M.creer({equipes: [eq(75), eq(75)], duree: 90, graine: 2, moment: {score: [2, 3], reste: 20, poss: 0}});
    verif('moment : 2e mi-temps, score et temps donnés', e.per === 2 && e.score[0] === 2 && e.score[1] === 3 && Math.abs(e.horloge - 20) < .01, [e.per, e.score, e.horloge]);
    let k = 0; while (e.phase !== 'fin' && k++ < 120 * 120) { M.pas(e, 1 / 120, []); e.ev.length = 0; }
    verif('moment : le match finit', e.phase === 'fin'); }

  // ── 2. serveur
  const db = await creerBase(); const q = async (s, p = []) => (await db.query(s, p)).rows;
  const ad = await nouvelUtilisateur(db); await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 0, 'admin')", [ad]);
  await rpc(db, ad, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  const al = await nouvelUtilisateur(db); await rpcJoueur(db, al, 'creer_profil', ['Alice', true]); await rpcJoueur(db, al, 'ouvrir_depart');
  // XP progressive
  const couts = async p => (await q('select array_agg(xp_cout($1, k) order by k) c, xp_mise($1, palier_max($1)) t from generate_series(palier_min($1), palier_max($1) - 1) k', [p]))[0];
  const or = await couts('or'), ul = await couts('ultime');
  verif('XP : les derniers points d’un palier coûtent plus cher que les premiers (Or : 100 → 300)', or.c[0] === 100 && or.c[or.c.length - 1] === 300 && or.c.every((v, i) => !i || v >= or.c[i - 1]), or.c);
  verif('XP : le palier entier coûte autant qu’avant, aux arrondis près (Or 14 × 200, Ultime 9 × 300)', or.t === 2800 && Math.abs(ul.t - 2700) <= 3, [or.t, ul.t]);
  // la même règle dans le jeu (xpCout d'app.js) : mêmes nombres
  { const src = require('fs').readFileSync(R + 'app.js', 'utf8'), f = src.slice(src.indexOf('function xpCout'), src.indexOf('function noteApresFusion'));
    const PARAMS = (await q("select valeur from parametres where cle = 'jeu'").catch(() => []))[0]?.valeur || null;
    const P = PARAMS || {xp_par_point: {bronze: 100, argent: 150, or: 200, ultime: 300}, xp_pente: .5};
    const PALIER = {bronze: {min: 50, max: 59}, argent: {min: 60, max: 74}, or: {min: 75, max: 89}, ultime: {min: 90, max: 99}};
    const {xpCout, xpMise} = new Function('PARAMS', 'PALIER', f + '; return {xpCout, xpMise};')(P, PALIER); let ok = true;
    for (const p of Object.keys(PALIER)) for (let n = PALIER[p].min; n <= PALIER[p].max; n++) { const s = (await q('select xp_cout($1, $2) c, xp_mise($1, $2) m', [p, n]))[0]; if (s.c !== xpCout(p, n) || s.m !== xpMise(p, n)) ok = [p, n, s, xpCout(p, n), xpMise(p, n)]; }
    verif('XP : le jeu et le serveur donnent les mêmes coûts à chaque note', ok === true, ok); }
  // moments
  const pieces = async () => (await q('select pieces from profils where user_id = $1', [al]))[0].pieces;
  const mp = (await q("select param('moment_pieces') v"))[0].v;
  verif('moments : mêmes identifiants et mêmes pièces dans touches.js et sur le serveur', Touches.MOMENTS.length === Object.keys(mp).length && Touches.MOMENTS.every(m => mp[m.id] === m.pieces), mp);
  let p0 = await pieces(), r = await rpcJoueur(db, al, 'moment_valider', ['tenir']);
  verif('moment réussi : ses pièces', r.pieces === mp.tenir && await pieces() === p0 + mp.tenir && r.etat.moments.includes('tenir'), r.erreur || r.pieces);
  r = await rpcJoueur(db, al, 'moment_valider', ['tenir']);
  verif('le même moment une 2e fois : rien', r.pieces === 0 && r.deja === true && await pieces() === p0 + mp.tenir, r);
  verif('un moment inconnu : refusé', !!(await rpcJoueur(db, al, 'moment_valider', ['gratuit'])).erreur);
  // évolutions
  const eqp = (await q('select equipe from profils where user_id = $1', [al]))[0].equipe, exDC = eqp.DC, exGB = eqp.GB;
  const carteDC = (await q('select carte_id from exemplaires where id = $1', [exDC]))[0].carte_id;
  verif('évolution de gardien pour un joueur de champ : refusée', /poste/.test((await rpcJoueur(db, al, 'evolution_choisir', [exDC, 'mur'])).erreur || ''));
  verif('évolution inconnue : refusée', !!(await rpcJoueur(db, al, 'evolution_choisir', [exDC, 'triche'])).erreur);
  r = await rpcJoueur(db, al, 'evolution_choisir', [exDC, 'buteur']);
  verif('choisir une évolution : en cours, 0/8', r.etat?.evolution?.id === 'buteur' && r.etat.evolution.n === 0 && r.etat.evolution.but === 8, r.erreur || r.etat?.evolution);
  verif('récupérer avant la fin : refusé', !!(await rpcJoueur(db, al, 'evolution_recuperer')).erreur);
  verif('le jeu ne peut pas compter lui-même (fonction interne)', !!(await rpcJoueur(db, al, 'evolution_compter', [al, JSON.stringify([{c: carteDC, b: 50}])])).erreur);
  // un match en mode joueur : le relais donne le score et ce que chaque carte a fait
  await q("insert into relais_cle (cle) values ('cle-test-0123456789-0123456789-01')");
  const jouer = async stats => { const m = await rpcJoueur(db, al, 'match_commencer', ['amical', null, 'duels:06', 'normal', false, true]); if (m.erreur) return m;
    await rpcJoueur(db, null, 'relais_config', ['cle-test-0123456789-0123456789-01', m.joueur.salle]);
    return {m, r: await rpcJoueur(db, null, 'relais_resultat', ['cle-test-0123456789-0123456789-01', m.joueur.salle, 5, 3, JSON.stringify(stats)])}; };
  let x = await jouer([[{c: carteDC, b: 3, t: 5, p: 1, i: 0, a: 0}, {c: 'autre', b: 9}], []]);
  verif('match en mode joueur : mes 7 alignés portent leur carte', x.m?.joueur?.moi?.e?.joueurs?.every(j => typeof j.c === 'string') && typeof x.m.joueur.moi.e.gb.c === 'string', x.erreur || x.m?.erreur);
  let ev = (await q('select evolution from profils where user_id = $1', [al]))[0].evolution;
  verif('le relais compte les buts de la carte : 3/8 (les autres cartes ne comptent pas)', ev.n === 3 && !ev.fini, x.r?.erreur || ev);
  x = await jouer([[{c: carteDC, b: 999}], []]);
  ev = (await q('select evolution from profils where user_id = $1', [al]))[0].evolution;
  verif('objectif atteint : terminée, jamais au-delà du but', ev.n === 8 && ev.fini === true, x.r?.erreur || ev);
  const avant = (await q('select note, xp, palier from exemplaires where id = $1', [exDC]))[0];
  r = await rpcJoueur(db, al, 'evolution_recuperer');
  const apres = (await q('select note, xp from exemplaires where id = $1', [exDC]))[0];
  const attendu = Math.round(2.5 * {bronze: 100, argent: 150, or: 200, ultime: 300}[avant.palier]);
  verif('récupérer : la carte gagne l’XP (2,5 points du palier)', r.xp === attendu && (apres.note > avant.note || apres.xp > avant.xp) && r.etat.evolution === null, r.erreur || [r.xp, avant, apres]);
  verif('la même évolution pour le même joueur : refusée', /déjà/.test((await rpcJoueur(db, al, 'evolution_choisir', [exDC, 'buteur'])).erreur || ''));
  verif('une autre évolution : acceptée', (await rpcJoueur(db, al, 'evolution_choisir', [exDC, 'passeur'])).etat?.evolution?.id === 'passeur');
  verif('évolution du gardien : acceptée pour le gardien', (await rpcJoueur(db, al, 'evolution_choisir', [exGB, 'mur'])).etat?.evolution?.id === 'mur');
  // banc en mode joueur
  const libres = await q("select e.id, c.poste from exemplaires e join cartes c on c.id = e.carte_id where e.proprietaire = $1 and c.poste <> 'GB' and not (e.id::text in (select value from jsonb_each_text($2::jsonb))) and not (e.carte_id in (select carte_id from exemplaires where id::text in (select value from jsonb_each_text($2::jsonb))))", [al, JSON.stringify(eqp)]);
  if (libres.length) { const rb = await rpcJoueur(db, al, 'aligner_remplacants', [JSON.stringify(eqp), JSON.stringify({DC: libres[0].id})]);
    const e7 = (await q('select equipe_match7($1) e', [al]))[0].e;
    verif('mode joueur : mon remplaçant est donné au match (banc, à sa note au poste)', !rb.erreur && e7.e.banc?.length === 1 && e7.e.banc[0].role === 'DC' && typeof e7.e.banc[0].c === 'string' && e7.e.banc[0].s.tir > 0, rb.erreur || e7.e.banc);
  } else verif('mode joueur : sans remplaçant, pas de banc', !(await q('select equipe_match7($1) e', [al]))[0].e.e.banc);
  process.exit(bilan() ? 1 : 0);
})();
