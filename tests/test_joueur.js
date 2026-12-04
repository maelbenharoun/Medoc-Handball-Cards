// Mode joueur vérifié par le relais (2 déc. 2026) : un match au joystick est calculé par le téléphone, le relais le rejoue avec les
// commandes reçues et donne lui-même le score au serveur du jeu. Serveur (clé du relais, score une seule fois, pas de simulation
// pendant que le relais a le match), puis le vrai relais lancé en local (cd relais && npm install) contre la base de test.
//   node tests/test_joueur.js
const R = __dirname + '/../'; const http = require('http'); const {spawn} = require('child_process');
const {creerBase, rpc, rpcJoueur, nouvelUtilisateur, lignesCatalogue, verifs} = require('./base');
const Match7 = require(R + 'match7.js'), NetJeu = require(R + 'netjeu.js');
const {verif, bilan} = verifs();
const attendre = ms => new Promise(o => setTimeout(o, ms)), CLE = 'cle-du-relais-pour-les-tests-0123456789', PORT_JEU = 8794, PORT_RELAIS = 8793;
let relaisPid = 0;
(async () => {
  const db = await creerBase(); const q = async (s, p = []) => (await db.query(s, p)).rows;
  const ad = await nouvelUtilisateur(db); await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 0, 'admin')", [ad]);
  await rpc(db, ad, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  const U = {};
  for (const n of ['Alice', 'Bob']) { U[n] = await nouvelUtilisateur(db); await rpcJoueur(db, U[n], 'creer_profil', [n, true]); await rpcJoueur(db, U[n], 'ouvrir_depart'); }
  // le serveur du jeu vu par le relais : les deux seules fonctions qu'il peut appeler, sans compte de joueur (une à la fois : une seule connexion)
  let file = Promise.resolve();
  const srv = http.createServer((req, res) => { let corps = ''; req.on('data', d => corps += d).on('end', () => {
    const fn = (req.url.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/) || [])[1], p = JSON.parse(corps || '{}');
    const args = fn === 'relais_config' ? [p.p_cle, p.p_salle] : fn === 'relais_resultat' ? [p.p_cle, p.p_salle, p.p_a, p.p_b, p.p_stats ? JSON.stringify(p.p_stats) : null] : null;
    file = file.then(async () => { const r = args ? await rpcJoueur(db, null, fn, args) : {erreur: 'fonction refusée'};
      res.writeHead(r && r.erreur ? 400 : 200, {'content-type': 'application/json'}); res.end(JSON.stringify(r && r.erreur ? {message: r.erreur} : r)); }); }); });
  await new Promise(o => srv.listen(PORT_JEU, '127.0.0.1', o));
  const base = (fn, uid, args) => (file = file.then(() => rpcJoueur(db, uid, fn, args)));

  // ── 1. serveur
  let r = await base('match_commencer', U.Alice, ['championnat', null, 'duels:06', 'normal', false, true]);
  const J = r.joueur;
  verif('commencer en mode joueur : la salle, mes 7 alignés et l’équipe de l’ordinateur', !!J?.salle && J.solo === true && J.moi?.e?.joueurs?.length === 6 && J.lui?.e?.joueurs?.length === 6 && J.duree === 90 && !!J.adversaire, r.erreur || J);
  verif('le match est « en cours », marqué au joystick', r.etat?.matchDirect?.joueur === J.salle, r.etat?.matchDirect);
  verif('le relais sans la clé : refusé (aucune clé réglée)', /Relais refusé/.test((await base('relais_config', null, [CLE, J.salle])).erreur || ''));
  await q('insert into relais_cle (cle) values ($1)', [CLE]);
  verif('une mauvaise clé : refusée', /Relais refusé/.test((await base('relais_config', null, [CLE + 'x', J.salle])).erreur || ''));
  verif('un joueur connecté ne peut pas appeler les fonctions du relais', !!(await base('relais_resultat', U.Alice, [CLE, J.salle, 30, 0])).erreur);
  verif('un score sans la clé : refusé', /Relais refusé/.test((await base('relais_resultat', null, ['', J.salle, 30, 0])).erreur || ''));
  verif('avant que le relais ait le match : pas de résultat', (await base('match_joueur_resultat', U.Alice, [J.salle])).attente === true);
  verif('le résultat d’un autre joueur : refusé', !!(await base('match_joueur_resultat', U.Bob, [J.salle])).erreur);
  verif('la suite d’un match au joystick ne se joue pas en mode entraîneur', /mode joueur/.test((await base('match_bloc', U.Alice, [null, null, false])).erreur || ''));

  // ── 2. le vrai relais, en local
  const relais = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(PORT_RELAIS), '--var', `SUPABASE_URL:http://127.0.0.1:${PORT_JEU}`, '--var', `CLE_JEU:${CLE}`],
    {cwd: R + 'relais', stdio: ['ignore', 'pipe', 'pipe'], detached: true});
  relaisPid = relais.pid; let pret = false; relais.stdout.on('data', d => { if (String(d).includes('Ready on')) pret = true; }); relais.stderr.on('data', () => {});
  for (let k = 0; k < 80 && !pret; k++) await attendre(500);
  const fin = () => { try { process.kill(-relais.pid); } catch (e) {} srv.close(); process.exit(bilan() ? 1 : 0); };
  if (!pret) { verif('le relais local démarre (cd relais && npm install)', false); return fin(); }
  const url = 'ws://127.0.0.1:' + PORT_RELAIS;
  // un joueur : il joue son match (joystick au hasard, quelques sauts et tirs), aussi vite que possible ; arret : il ferme au pas donné
  const jouer = (J, arret) => new Promise(ok => { let s = null, L = null, k = 0, g = 12345; const al = () => (g = (g * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const tour = () => { if (!s) return; for (let i = 0; i < 40 && s.conf.phase !== 'fin'; i++) { k++;
        const c = {mx: Math.sin(k / 37), mz: -Math.abs(Math.cos(k / 53)), a: k % 90 < 30, b: k % 400 === 5, gardien: true};
        if (k % 250 === 0) c.tir = {ax: al() - .5, ay: al() * .6}; s.image(Match7.TICK, c);
        if (arret && s.n >= arret) { L.fermer(); return ok({s, coupe: true}); } }
      if (s.conf.phase !== 'fin') setImmediate(tour); };
    L = NetJeu.liaison({url, salle: 'm-' + J.salle, places: [0], solo: true, moi: {e: J.moi.e}, lui: {e: J.lui.e}, M: Match7, duree: J.duree,
      abandon: t => ok({abandon: t}), fin: m => ok({s, m}),
      ouvrir: async Lx => { s = await Lx.net.pret(); tour(); }}); });
  let x = await jouer(J);
  verif('le relais rejoue le match et annonce la fin', !!x.m?.score && x.m.ok === true, x.abandon || x.m);
  verif('son score est exactement celui du téléphone, sans écart', x.s && JSON.stringify(x.m.score) === JSON.stringify(x.s.conf.score) && x.m.ecart === false && x.m.n === x.s.n, [x.m, x.s?.conf.score, x.s?.n]);
  r = await base('match_joueur_resultat', U.Alice, [J.salle]);
  verif(`le match est conclu sur le serveur avec ce score (${r.match?.a} – ${r.match?.b}) : pièces, XP, parcours`, r.match?.a === x.m.score[0] && r.match.b === x.m.score[1] && r.gains?.pieces > 0 && !r.etat?.matchDirect && r.gain === 1, r.erreur || r.match);
  verif('le score ne se donne qu’une fois', (await base('relais_resultat', null, [CLE, J.salle, 99, 0])).deja === true);
  verif('on ne rentre plus dans une salle finie', await new Promise(o => { const w = new WebSocket(`${url}/salle/m-${J.salle}?place=0`); w.onopen = () => o(false); w.onerror = () => o(true); }));
  verif('une salle vérifiée inconnue : refusée', await new Promise(o => { const w = new WebSocket(`${url}/salle/m-00000000-0000-4000-8000-000000000999?place=0`); w.onopen = () => o(false); w.onerror = () => o(true); }));

  // quitter en cours de match : l'ordinateur finit à ma place, le match est quand même conclu ; pas de simulation pendant ce temps
  r = await base('match_commencer', U.Alice, ['amical', null, 'duels:06', 'normal', false, true]);
  const J2 = r.joueur; verif('un amical en mode joueur', !!J2?.salle && J2.type === 'amical', r.erreur || J2);
  const p = jouer(J2, 3000); await attendre(300);
  x = await p;
  verif('pendant que le relais a le match, « Simuler » est refusé', /mode joueur/.test((await base('match_simuler_fin', U.Alice, [])).erreur || '') || !(await q('select 1 from matchs_direct where user_id = $1', [U.Alice])).length);
  for (let k = 0; k < 40; k++) { r = await base('match_joueur_resultat', U.Alice, [J2.salle]); if (!r.attente) break; await attendre(250); }
  verif(`je quitte au pas 3 000 : l’ordinateur finit le match, il est conclu (${r.match?.a} – ${r.match?.b})`, x.coupe && r.match && r.match.a + r.match.b >= 0 && !r.etat?.matchDirect, r.erreur || r);

  // un tricheur : joystick plus grand que 1 et commandes qui ne se suivent pas
  r = await base('match_commencer', U.Bob, ['championnat', null, 'duels:06', 'normal', false, true]);
  const J3 = r.joueur, w = new WebSocket(`${url}/salle/m-${J3.salle}?place=0`);
  await new Promise(o => { w.onopen = o; });
  w.send(JSON.stringify({t: 'c', n: 500, l: [{mx: 0, mz: -1}]}));                    // un trou : ignoré
  w.send(JSON.stringify({t: 'c', n: 0, l: Array(240).fill({mx: 40, mz: -40, a: false})}));   // joystick × 40
  w.send(JSON.stringify({t: 'fin', score: [50, 0]}));                                 // « j'ai gagné 50 à 0 »
  await attendre(400); w.close();
  for (let k = 0; k < 40; k++) { r = await base('match_joueur_resultat', U.Bob, [J3.salle]); if (!r.attente) break; await attendre(250); }
  const temoin = Match7.creer({equipes: [J3.moi.e, J3.lui.e], duree: J3.duree, graine: (await q('select graine from matchs_joueur where id = $1', [J3.salle]))[0].graine});
  for (let k = 0; temoin.phase !== 'fin'; k++) Match7.avancer(temoin, [k < 240 ? Match7.propre({mx: 40, mz: -40}) : undefined, undefined]);
  verif(`un tricheur : son « 50 à 0 » est ignoré, son joystick ramené à 1, le match conclu au score rejoué (${r.match?.a} – ${r.match?.b})`, r.match && r.match.a === temoin.score[0] && r.match.b === temoin.score[1] && r.match.a < 50, [r.match, temoin.score]);
  fin();
})().catch(e => { console.log('✗ erreur :', e); try { process.kill(-relaisPid); } catch (x) {} process.exit(1); });
