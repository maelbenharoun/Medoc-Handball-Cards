// Matchs à deux au joystick, vérifiés par le relais (2 déc. 2026) : le défi d'un(e) ami(e) (« Défi » au joystick ou « Défi entraîneur »)
// et le Classé (au joystick seulement). Serveur, puis deux navigateurs dans le jeu, avec le vrai relais lancé en local
// (cd relais && npm install) contre la base de test.   node tests/test_defi.js [dossier des captures]
const R = __dirname + '/../'; const http = require('http'); const {chromium} = require('playwright'); const {spawn} = require('child_process');
const FS = require('./fauxsupabase');
const {rpc, rpcJoueur, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const SP = process.argv[2], attendre = ms => new Promise(o => setTimeout(o, ms)), CLE = 'cle-du-relais-pour-les-tests-0123456789', PJ = 8788, PR = 8797;
let relaisPid = 0;
(async () => {
  const web = await servir(8796), sb = await FS.demarrer(), db = sb.db;
  const q = async (s, p = []) => (await db.query(s, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 0, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  await q(`update parametres set valeurs = valeurs || '{"pvp_classe_joueur": true}'`);   // le réglage du jeu (les autres tests gardent le Classé par tranches)
  await q('insert into relais_cle (cle) values ($1)', [CLE]);
  const U = {};
  for (const n of ['Alice', 'Bob', 'Chloe', 'Dani']) {
    U[n] = (await sb.creerUtilisateur(n.toLowerCase() + '@test.fr', 'motdepasse-' + n.toLowerCase())).id;
    await rpcJoueur(db, U[n], 'creer_profil', [n, true]); await rpcJoueur(db, U[n], 'ouvrir_depart');
  }
  await rpcJoueur(db, U.Alice, 'ajouter_ami', ['Bob']); await rpcJoueur(db, U.Bob, 'ajouter_ami', ['Alice']);
  const passer = () => q(`update pvp_matchs set meta = meta || jsonb_build_object('prochain', extract(epoch from now()) - 1) where statut = 'prepa'`);

  // ── 1. serveur
  let r = await rpcJoueur(db, U.Alice, 'pvp_inviter', ['Chloe', 'joueur']);
  verif('inviter quelqu’un qui n’est pas un(e) ami(e) : refusé', !!r.erreur, r);
  let inv = await rpcJoueur(db, U.Alice, 'pvp_inviter', ['Bob', 'joueur']);
  verif('Alice invite Bob au défi (mode joueur)', !!inv.invitation && inv.mode === 'joueur', inv);
  r = await rpcJoueur(db, U.Bob, 'mon_etat');
  verif('Bob voit l’invitation et son mode', r.pvp.invitations[0]?.de === 'Alice' && r.pvp.invitations[0].mode === 'joueur', r.pvp);
  verif('une autre joueuse ne peut pas y répondre', !!(await rpcJoueur(db, U.Chloe, 'pvp_repondre', [inv.invitation, true])).erreur);
  r = await rpcJoueur(db, U.Bob, 'pvp_repondre', [inv.invitation, true]);
  verif('Bob accepte : la présentation des équipes, comme pour un défi entraîneur', r.prepa?.classe === false && r.prepa.adversaire.pseudo === 'Alice', r.erreur || r);
  await passer();
  r = await rpcJoueur(db, U.Alice, 'pvp_attendre', [inv.invitation]);
  const jA = r.joueur || r.match?.joueur;
  r = await rpcJoueur(db, U.Bob, 'pvp_vue', [0]);
  const jB = r.joueur || r.match?.joueur, st = j => Object.values(j.s);
  verif('la présentation passée : chacun reçoit la salle du relais, Alice place 0, Bob place 1', !!jA?.salle && jA.salle === jB?.salle && jA.place === 0 && jB.place === 1 && jA.adversaire === 'Bob' && jB.adversaire === 'Alice' && jA.classe === false, [jA, jB]);
  verif('… et les deux équipes, les mêmes des deux côtés, données par le serveur', jA && jB && JSON.stringify(jA.moi) === JSON.stringify(jB.lui) && JSON.stringify(jA.lui) === JSON.stringify(jB.moi)
    && jA.moi.e.joueurs.map(j => j.role).join() === 'AG,ARG,DC,ARD,AD,PIV' && [...jA.moi.e.joueurs, jA.moi.e.gb].every(j => j.nom && st(j).length === 6 && st(j).every(v => v >= 10 && v <= 99)));
  const nts = (await q("select force_equipe(equipe, tactique) -> 'notes' n from profils where user_id = $1", [U.Alice]))[0].n;
  const moy = jA.moi.e.joueurs.map(j => st(j).reduce((a, v) => a + v, 0) / 6), att = jA.moi.e.joueurs.map(j => 40 + (nts[j.role] - 50) * 40 / 49);
  verif('les stats suivent la note au poste de chaque joueur', moy.every((m, k) => Math.abs(m - att[k]) < 1.5), [moy, att]);
  verif('le match par tranches ne s’avance pas ici (c’est le relais qui donne le score)', (await q('select (etat ->> $1)::int b from pvp_matchs', ['bloc']))[0].b === 0);
  const avA = (await q('select pieces from profils where user_id = $1', [U.Alice]))[0].pieces;
  verif('le score ne vient que du relais : sans la clé, refusé', !!(await rpcJoueur(db, null, 'relais_resultat', ['x'.repeat(30), jA.salle, 9, 0])).erreur && !!(await rpcJoueur(db, U.Alice, 'relais_resultat', [CLE, jA.salle, 9, 0])).erreur);
  r = await rpcJoueur(db, null, 'relais_resultat', [CLE, jA.salle, 4, 2]);
  const rA = await rpcJoueur(db, U.Alice, 'match_joueur_resultat', [jA.salle]), rB = await rpcJoueur(db, U.Bob, 'match_joueur_resultat', [jA.salle]);
  verif('le relais donne 4 – 2 : Alice gagne (30 pièces), Bob perd, chacun son résultat', r.ok && rA.match?.resultat === 'gagne' && rA.match.a === 4 && rA.gains.pieces === 30 && rB.match?.resultat === 'perdu' && rB.match.a === 2 && rB.match.b === 4
    && (await q('select pieces from profils where user_id = $1', [U.Alice]))[0].pieces === avA + 30, [r, rA.match, rA.gains, rB.match]);
  verif('une autre joueuse ne lit pas ce résultat', !!(await rpcJoueur(db, U.Chloe, 'match_joueur_resultat', [jA.salle])).erreur);
  inv = await rpcJoueur(db, U.Alice, 'pvp_inviter', ['Bob', 'nimporte']);
  verif('un mode inconnu = défi entraîneur', inv.mode === 'entraineur', inv);
  await rpcJoueur(db, U.Bob, 'pvp_repondre', [inv.invitation, true]); await passer();
  r = await rpcJoueur(db, U.Alice, 'pvp_attendre', [inv.invitation]);
  verif('défi entraîneur : le match par tranches du serveur, comme avant', r.statut === 'acceptee' && !!(r.match?.pvp || r.pvp) && !(r.joueur || r.match?.joueur), r.erreur || Object.keys(r));
  await q('delete from pvp_matchs'); await q('delete from pvp_invitations'); await q('delete from matchs_joueur'); await q('delete from rencontres');
  // Classé : toujours au joystick ; le fantôme aussi
  await rpcJoueur(db, U.Chloe, 'pvp_chercher');
  await q("update pvp_file set entree = now() - interval '121 seconds' where user_id = $1", [U.Chloe]);
  r = await rpcJoueur(db, U.Chloe, 'pvp_chercher');
  verif(`Classé, personne après 2 min : un fantôme, au joystick (${r.vue?.joueur?.adversaire})`, r.fantome === true && r.vue?.joueur?.solo === true && /^Fantôme de /.test(r.vue.joueur.adversaire) && r.vue.joueur.type === 'classe', r.erreur || r.vue);
  const trC = (await q('select trophees, pieces from profils where user_id = $1', [U.Chloe]))[0];
  await rpcJoueur(db, null, 'relais_resultat', [CLE, r.vue.joueur.salle, 6, 1]);
  r = await rpcJoueur(db, U.Chloe, 'match_joueur_resultat', [r.vue.joueur.salle]);
  verif('fantôme battu : des pièces, aucun trophée', r.match?.resultat === 'gagne' && r.gains?.pieces > 0 && (await q('select trophees from profils where user_id = $1', [U.Chloe]))[0].trophees === trC.trophees, r.erreur || r);

  // ── 2. deux navigateurs, dans le jeu, avec le vrai relais
  const srv = http.createServer((req, res) => { let corps = ''; req.on('data', d => corps += d).on('end', async () => {
    const fn = (req.url.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/) || [])[1], p = JSON.parse(corps || '{}');
    const args = fn === 'relais_config' ? [p.p_cle, p.p_salle] : fn === 'relais_resultat' ? [p.p_cle, p.p_salle, p.p_a, p.p_b, p.p_stats ? JSON.stringify(p.p_stats) : null] : null;
    const x = args ? await rpcJoueur(db, null, fn, args) : {erreur: 'fonction refusée'};
    res.writeHead(x && x.erreur ? 400 : 200, {'content-type': 'application/json'}); res.end(JSON.stringify(x && x.erreur ? {message: x.erreur} : x)); }); });
  await new Promise(o => srv.listen(PJ, '127.0.0.1', o));
  const relais = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(PR), '--var', `SUPABASE_URL:http://127.0.0.1:${PJ}`, '--var', `CLE_JEU:${CLE}`], {cwd: R + 'relais', stdio: ['ignore', 'pipe', 'pipe'], detached: true});
  relaisPid = relais.pid; let pret = false; relais.stdout.on('data', d => { if (String(d).includes('Ready on')) pret = true; }); relais.stderr.on('data', () => {});
  for (let k = 0; k < 80 && !pret; k++) await attendre(500);
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const fin = async () => { try { process.kill(-relais.pid); } catch (e) {} srv.close(); await b.close(); process.exit(bilan() ? 1 : 0); };
  if (!pret) { verif('le relais local démarre (cd relais && npm install)', false); return fin(); }
  const ouvrir = async n => {
    const ctx = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true, deviceScaleFactor: SP ? 2 : 1}); await sb.brancher(ctx);
    await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\//, x => x.fulfill({path: R + 'tests/node_modules/three/' + x.request().url().split(/three@[^/]+\//)[1].split('?')[0], contentType: 'text/javascript'}));
    await ctx.addInitScript(() => { try { localStorage.setItem('mhc-intro', new Date().toISOString().slice(0, 10)); localStorage.setItem('mhc-son', '{"musique":0,"effets":0}'); localStorage.setItem('mhc-main', 'D'); } catch (e) {} });
    const pg = await ctx.newPage(); pg.erreurs = []; pg.on('pageerror', x => pg.erreurs.push(x.message));
    await pg.goto(web.url + `?relais=ws://127.0.0.1:${PR}`); await pg.waitForSelector('form[data-form=connexion]');
    await pg.fill('[name=email]', n.toLowerCase() + '@test.fr'); await pg.fill('[name=mdp]', 'motdepasse-' + n.toLowerCase()); await pg.click('button[value=connexion]');
    await pg.waitForSelector('.niveau');
    await pg.evaluate(() => { document.querySelectorAll('.ob, .j7').forEach(x => x.remove()); });
    return pg;
  };
  const lu = p => p.evaluate(() => DJ.L && DJ.L.session ? {place: DJ.L.place, n: DJ.L.session.n, c: DJ.L.session.c, info: DJ.L.session.info, noms: document.querySelector('.j7-score')?.textContent} : null);
  // la suite du match en accéléré : chaque page avance de quelques pas à la fois, tour à tour, jusqu'à la fin
  const accelerer = async pages => { for (let k = 0; k < 4000; k++) {
      const f = await Promise.all(pages.map(p => p.evaluate(() => { const s = DJ.L && DJ.L.session; if (!s) return true; for (let i = 0; i < 30 && s.conf.phase !== 'fin'; i++) s.image(1 / 120, {mx: 0, mz: -1, a: false, b: false, gardien: true}); return s.conf.phase === 'fin'; })));
      if (f.every(Boolean)) return true; await attendre(15); } return false; };
  const A = await ouvrir('Alice'), B = await ouvrir('Bob');
  await A.evaluate(() => { SOC.amis = SOC.amis || {}; fenetreDefi('Bob'); });
  const tx = await A.$eval('#overlay', x => x.textContent);
  verif('la fenêtre du défi propose « Défi » et « Défi entraîneur », pièces au gagnant pour les deux', !!(await A.$('[data-act="defi-joueur"]')) && !!(await A.$('[data-act="defi-live"]')) && /Défi entraîneur/.test(tx) && (tx.match(/pièces au gagnant/g) || []).length === 2, tx);
  if (SP) await A.screenshot({path: SP + '/defi-choix.png'});
  await A.click('[data-act="defi-joueur"]'); await A.waitForSelector('#pvp-file:not([hidden])');
  await B.evaluate(() => Compte.rafraichir().then(() => majEntete())); await B.waitForSelector('#pvp-invit:not([hidden])', {timeout: 8000});
  verif('Bob voit « Alice te défie en mode joueur ! »', /Alice te défie en mode joueur/.test(await B.$eval('#pvp-invit', x => x.textContent)));
  await B.click('[data-pvp-inv$=":1"]');
  await Promise.all([A.waitForSelector('#pvp-pres', {timeout: 10000}), B.waitForSelector('#pvp-pres', {timeout: 10000})]);
  verif('accepté : la présentation des équipes des deux côtés', true);
  await A.click('[data-act="pvp-pret-prepa"]'); await B.click('[data-act="pvp-pret-prepa"]');
  await Promise.all([A, B].map(p => p.waitForFunction(() => DJ.L && DJ.L.session, null, {timeout: 180000}).catch(() => {})));
  let a = await lu(A), c = await lu(B);
  verif('les deux prêts : le terrain s’ouvre des deux côtés, le match au joystick démarre (Alice place 0, Bob place 1)', !!a && !!c && a.place === 0 && c.place === 1, [a, c]);
  if (!a || !c) { for (const p of [A, B]) console.log(p.erreurs, await p.evaluate(() => document.querySelector('.j7-aide')?.textContent)); return fin(); }
  await attendre(6000); a = await lu(A); c = await lu(B);
  verif('le match avance sur les deux téléphones, sans écart', a.c > 40 && c.c > 40 && a.info.ecart < 0 && c.info.ecart < 0, [a, c]);
  verif('chacun voit « Toi » contre le pseudo de l’autre', /Toi/.test(a.noms) && /Bob/.test(a.noms) && /Alice/.test(c.noms), [a.noms, c.noms]);
  if (SP) { await A.screenshot({path: SP + '/defi-a.png'}); await B.screenshot({path: SP + '/defi-b.png'}); }
  verif('la suite du match, jusqu’au coup de sifflet final', await accelerer([A, B]));
  await Promise.all([A, B].map(p => p.waitForSelector('.sheet.match .resultat', {timeout: 40000}).catch(() => {})));
  const res = await Promise.all([A, B].map(p => p.evaluate(() => ({t: document.querySelector('.sheet.match .resultat')?.textContent, s: [document.querySelector('#sc-a')?.textContent, document.querySelector('#sc-b')?.textContent], mini: !!document.querySelector('.j7')}))));
  const sc = (await q("select score from matchs_joueur where genre = 'pvp' order by cree_le desc limit 1"))[0]?.score;
  verif(`fin : chacun voit le résultat du serveur, au score du relais (${sc})`, !!sc && res[0].s.join() === sc.join() && res[1].s.join() === [sc[1], sc[0]].join() && !res[0].mini && !res[1].mini, [res, sc]);
  verif('le défi est dans les derniers matchs des deux joueurs', (await q("select count(*)::int n from rencontres where type = 'pvp' and detail ->> 'classe' = 'false'"))[0].n === 2, await q("select type, detail from rencontres"));
  if (SP) await A.screenshot({path: SP + '/defi-resultat.png'});
  for (const p of [A, B]) await p.click('[data-act="fin-match"]');

  // ── Classé : file, « Match trouvé », présentation, match au joystick ; un joueur part, l'autre finit contre l'ordinateur ; trophées
  const tr0 = await q('select pseudo, trophees from profils where user_id in ($1, $2) order by pseudo', [U.Alice, U.Bob]);
  for (const p of [A, B]) { await p.evaluate(() => { location.hash = '#classe'; }); await p.waitForSelector('[data-act="pvp-chercher"]:not([disabled])'); }
  verif('Classé : le texte annonce le match au joystick', /en mode joueur/.test(await A.$eval('main', x => x.textContent)));
  await A.click('[data-act="pvp-chercher"]'); await attendre(800); await B.click('[data-act="pvp-chercher"]');
  await Promise.all([A, B].map(p => p.waitForSelector('#pvp-pret', {timeout: 15000})));
  for (const p of [A, B]) await p.click('#pvp-pret .btn.gold');
  await Promise.all([A, B].map(p => p.waitForSelector('#pvp-pres', {timeout: 15000})));
  for (const p of [A, B]) await p.click('[data-act="pvp-pret-prepa"]');
  await Promise.all([A, B].map(p => p.waitForFunction(() => DJ.L && DJ.L.session, null, {timeout: 180000}).catch(() => {})));
  a = await lu(A); c = await lu(B);
  verif('Classé : match trouvé, accepté, présentation, puis le match au joystick des deux côtés', !!a && !!c, [a, c]);
  if (!a || !c) return fin();
  await attendre(3000);
  await B.click('.j7-quitter'); await B.waitForSelector('.dmd-oui'); await B.click('.dmd-oui'); await attendre(2500);
  a = await lu(A);
  verif('Bob quitte : chez Alice le match continue, l’ordinateur tient l’équipe de Bob', a && a.info.parti && !a.info.attente, a && a.info);
  verif('… la suite du match d’Alice, jusqu’au bout', await accelerer([A]));
  await A.waitForSelector('.sheet.match .resultat', {timeout: 40000}).catch(() => {});
  const ra = await A.evaluate(() => document.querySelector('.sheet.match')?.textContent || '');
  const tr1 = await q('select pseudo, trophees from profils where user_id in ($1, $2) order by pseudo', [U.Alice, U.Bob]);
  const mc = (await q("select statut, resultat -> 'a' -> 'match' ->> 'resultat' ra from pvp_matchs where classe order by cree_le desc limit 1"))[0];
  verif(`le match classé est conclu au score du relais (${mc?.ra} pour Alice), trophées : ${tr0.map(x => x.trophees)} → ${tr1.map(x => x.trophees)}`, mc?.statut === 'fini' && /🏆/.test(ra)
    && (mc.ra === 'nul' || tr1[0].trophees !== tr0[0].trophees || tr1[1].trophees !== tr0[1].trophees || tr0.every(x => x.trophees === 0)), [mc, ra.slice(0, 200), tr0, tr1]);
  for (const pg of [A, B]) verif('aucune erreur de page', !pg.erreurs.length, pg.erreurs);
  await fin();
})().catch(e => { console.log('✗ erreur :', e); try { process.kill(-relaisPid); } catch (x) {} process.exit(1); });
