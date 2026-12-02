// Défi d'un(e) ami(e) : « Défi » (mode joueur : le match 7 contre 7 au joystick, à deux par le relais) et « Défi entraîneur » (le match
// par tranches du serveur). Serveur, puis deux navigateurs dans le jeu, avec le relais lancé en local (cd relais && npm install).
//   node tests/test_defi.js [dossier des captures]
const R = __dirname + '/../'; const {chromium} = require('playwright'); const {spawn} = require('child_process');
const FS = require('./fauxsupabase');
const {rpc, rpcJoueur, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const SP = process.argv[2], attendre = ms => new Promise(o => setTimeout(o, ms));
(async () => {
  const relais = spawn('npx', ['wrangler', 'dev', '--local', '--port', '8797'], {cwd: R + 'relais', stdio: ['ignore', 'pipe', 'pipe'], detached: true});
  let pret = false; relais.stdout.on('data', d => { if (String(d).includes('Ready on')) pret = true; }); relais.stderr.on('data', () => {});
  const web = await servir(8796), sb = await FS.demarrer(), db = sb.db;
  const q = async (s, p = []) => (await db.query(s, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 0, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  const U = {};
  for (const n of ['Alice', 'Bob', 'Chloe']) {
    U[n] = (await sb.creerUtilisateur(n.toLowerCase() + '@test.fr', 'motdepasse-' + n.toLowerCase())).id;
    await rpcJoueur(db, U[n], 'creer_profil', [n, true]); await rpcJoueur(db, U[n], 'ouvrir_depart');
  }
  await rpcJoueur(db, U.Alice, 'ajouter_ami', ['Bob']); await rpcJoueur(db, U.Bob, 'ajouter_ami', ['Alice']);

  // ── 1. serveur
  let r = await rpcJoueur(db, U.Alice, 'pvp_inviter', ['Chloe', 'joueur']);
  verif('inviter quelqu’un qui n’est pas un(e) ami(e) : refusé', !!r.erreur, r);
  let inv = await rpcJoueur(db, U.Alice, 'pvp_inviter', ['Bob', 'joueur']);
  verif('Alice invite Bob au défi (mode joueur)', !!inv.invitation && inv.mode === 'joueur', inv);
  r = await rpcJoueur(db, U.Bob, 'mon_etat');
  verif('Bob voit l’invitation et son mode', r.pvp.invitations[0]?.de === 'Alice' && r.pvp.invitations[0].mode === 'joueur', r.pvp);
  r = await rpcJoueur(db, U.Chloe, 'pvp_repondre', [inv.invitation, true]);
  verif('une autre joueuse ne peut pas y répondre', !!r.erreur, r);
  r = await rpcJoueur(db, U.Bob, 'pvp_repondre', [inv.invitation, true]);
  verif('Bob accepte : la salle du relais, place 1, contre Alice ; aucun match sur le serveur', r.joueur?.salle === inv.invitation && r.joueur.place === 1 && r.joueur.adversaire === 'Alice' && !r.prepa
    && (await q('select count(*)::int n from pvp_matchs'))[0].n === 0, r);
  const eqB = r.joueur?.moi, eqA = r.joueur?.lui, st = j => Object.values(j.s);
  verif('… avec les deux équipes données par le serveur : 6 joueurs de champ et un gardien, stats jusqu’à 99', eqA?.e?.joueurs?.length === 6 && eqB?.e?.joueurs?.length === 6
    && eqA.e.joueurs.map(j => j.role).join() === 'AG,ARG,DC,ARD,AD,PIV' && [...eqA.e.joueurs, eqA.e.gb, ...eqB.e.joueurs, eqB.e.gb].every(j => j.nom && st(j).length === 6 && st(j).every(v => v >= 10 && v <= 99))
    && ['M', 'F'].includes(eqA.g) && 'ref' in eqA.e.gb.s && 'tir' in eqA.e.joueurs[0].s, [eqA, eqB]);
  const nts = (await q("select force_equipe(equipe, tactique) -> 'notes' n from profils where user_id = $1", [U.Alice]))[0].n;
  const moy = eqA.e.joueurs.map(j => st(j).reduce((a, v) => a + v, 0) / 6), att = eqA.e.joueurs.map(j => 40 + (nts[j.role] - 50) * 40 / 49);
  verif('les stats suivent la note au poste de chaque joueur (même total qu’une carte de cette note)', moy.every((m, k) => Math.abs(m - att[k]) < 1.5), [moy, att]);
  r = await rpcJoueur(db, U.Alice, 'pvp_attendre', [inv.invitation]);
  verif('Alice reçoit les mêmes équipes, à l’envers', JSON.stringify(r.joueur?.moi) === JSON.stringify(eqA) && JSON.stringify(r.joueur?.lui) === JSON.stringify(eqB));
  verif('Alice l’apprend : la même salle, place 0, contre Bob', r.statut === 'acceptee' && r.joueur?.salle === inv.invitation && r.joueur.place === 0 && r.joueur.adversaire === 'Bob', r);
  r = await rpcJoueur(db, U.Bob, 'pvp_repondre', [inv.invitation, true]);
  verif('une invitation déjà acceptée ne se rejoue pas', !!r.erreur, r);
  inv = await rpcJoueur(db, U.Alice, 'pvp_inviter', ['Bob', 'nimporte']);
  verif('un mode inconnu = défi entraîneur', inv.mode === 'entraineur', inv);
  r = await rpcJoueur(db, U.Bob, 'pvp_repondre', [inv.invitation, true]);
  verif('défi entraîneur accepté : la présentation du match du serveur, comme avant', r.prepa?.classe === false && !r.joueur, r.erreur || r);
  await q("delete from pvp_matchs"); await q("delete from pvp_invitations");

  // ── 2. deux navigateurs, dans le jeu
  for (let k = 0; k < 80 && !pret; k++) await attendre(500);
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const fin = async () => { try { process.kill(-relais.pid); } catch (e) {} await b.close(); process.exit(bilan() ? 1 : 0); };
  if (!pret) { verif('le relais local démarre (cd relais && npm install)', false); return fin(); }
  const ouvrir = async n => {
    const ctx = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true, deviceScaleFactor: SP ? 2 : 1}); await sb.brancher(ctx);
    await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\//, x => x.fulfill({path: R + 'tests/node_modules/three/' + x.request().url().split(/three@[^/]+\//)[1].split('?')[0], contentType: 'text/javascript'}));
    await ctx.addInitScript(() => { try { localStorage.setItem('mhc-intro', new Date().toISOString().slice(0, 10)); localStorage.setItem('mhc-son', '{"musique":0,"effets":0}'); localStorage.setItem('mhc-main', 'D'); } catch (e) {} });
    const pg = await ctx.newPage(); pg.erreurs = []; pg.on('pageerror', x => pg.erreurs.push(x.message));
    await pg.goto(web.url + '?relais=ws://127.0.0.1:8797'); await pg.waitForSelector('form[data-form=connexion]');
    await pg.fill('[name=email]', n.toLowerCase() + '@test.fr'); await pg.fill('[name=mdp]', 'motdepasse-' + n.toLowerCase()); await pg.click('button[value=connexion]');
    await pg.waitForSelector('.niveau');
    await pg.evaluate(() => { document.querySelectorAll('.ob, .j7').forEach(x => x.remove()); });
    return pg;
  };
  const A = await ouvrir('Alice'), B = await ouvrir('Bob');
  await A.evaluate(() => { SOC.amis = SOC.amis || {}; fenetreDefi('Bob'); });
  const tx = await A.$eval('#overlay', x => x.textContent);
  verif('la fenêtre du défi propose « Défi » et « Défi entraîneur »', !!(await A.$('[data-act="defi-joueur"]')) && !!(await A.$('[data-act="defi-live"]')) && /Défi entraîneur/.test(tx), tx);
  if (SP) await A.screenshot({path: SP + '/defi-choix.png'});
  await A.click('[data-act="defi-joueur"]'); await A.waitForSelector('#pvp-file:not([hidden])');
  verif('Alice attend Bob (bandeau)', /En attente de Bob/.test(await A.$eval('#pvp-file', x => x.textContent)));
  await B.evaluate(() => Compte.rafraichir().then(() => majEntete())); await B.waitForSelector('#pvp-invit:not([hidden])', {timeout: 8000});
  verif('Bob voit « Alice te défie : match au joystick ! »', /Alice te défie : match au joystick/.test(await B.$eval('#pvp-invit', x => x.textContent)), await B.$eval('#pvp-invit', x => x.textContent));
  if (SP) await B.screenshot({path: SP + '/defi-invit.png'});
  await B.click('[data-pvp-inv$=":1"]');
  await Promise.all([A, B].map(p => p.waitForFunction(() => DJ.L && DJ.L.session, null, {timeout: 180000}).catch(() => {})));
  const lu = p => p.evaluate(() => DJ.L && DJ.L.session ? {place: DJ.L.place, n: DJ.L.session.n, c: DJ.L.session.c, info: DJ.L.session.info, noms: document.querySelector('.j7-score')?.textContent} : null);
  let a = await lu(A), c = await lu(B);
  verif('Bob accepte : le terrain s’ouvre des deux côtés et le match démarre (Alice place 0, Bob place 1)', !!a && !!c && a.place === 0 && c.place === 1, [a, c]);
  if (!a || !c) { for (const p of [A, B]) console.log(p.erreurs, await p.evaluate(() => document.querySelector('.j7-aide')?.textContent)); return fin(); }
  await attendre(9000); a = await lu(A); c = await lu(B);
  verif('le match avance sur les deux téléphones, sans écart', a.c > 40 && c.c > 40 && a.info.ecart < 0 && c.info.ecart < 0, [a, c]);
  const eqs = await Promise.all([A, B].map(p => p.evaluate(() => JSON.stringify(DJ.L.session.conf.J.map(j => [j.nom, j.eq])))));
  verif('les deux téléphones jouent avec les mêmes équipes (celles du serveur)', eqs[0] === eqs[1] && eqs[0].length > 50, eqs);
  verif('chacun voit « Toi » contre le pseudo de l’autre', /Toi/.test(a.noms) && /Bob/.test(a.noms) && /Alice/.test(c.noms), [a.noms, c.noms]);
  if (SP) { await A.screenshot({path: SP + '/defi-a.png'}); await B.screenshot({path: SP + '/defi-b.png'}); }
  await B.click('.j7-quitter'); await attendre(4000); a = await lu(A);
  verif('Bob ferme : la salle est quittée, Alice continue contre l’ordinateur', (await B.evaluate(() => !DJ.L && !document.querySelector('.j7'))) && a.info.parti, a && a.info);
  verif('rien n’a été écrit sur le serveur pour ce match', (await q('select count(*)::int n from pvp_matchs'))[0].n === 0);
  for (const pg of [A, B]) verif('aucune erreur de page', !pg.erreurs.length, pg.erreurs);
  await fin();
})().catch(e => { console.log('✗ erreur :', e.message); process.exit(1); });
