// Les trois modes d'un match dans le jeu (2 déc. 2026) : « Joueur » (au joystick, vérifié par le relais), « Entraîneur », « Simuler ».
// Un navigateur, le faux serveur du jeu et le vrai relais lancé en local (cd relais && npm install).   node tests/test_joueur_jeu.js [captures]
const R = __dirname + '/../'; const http = require('http'); const {chromium} = require('playwright'); const {spawn} = require('child_process');
const FS = require('./fauxsupabase');
const {rpc, rpcJoueur, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const SP = process.argv[2], attendre = ms => new Promise(o => setTimeout(o, ms)), CLE = 'cle-du-relais-pour-les-tests-0123456789', PJ = 8791, PR = 8790;
let relaisPid = 0;
(async () => {
  const web = await servir(8792), sb = await FS.demarrer(), db = sb.db;
  const q = async (s, p = []) => (await db.query(s, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 0, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  await q('insert into relais_cle (cle) values ($1)', [CLE]);
  await q(`update parametres set valeurs = valeurs || '{"joueur_duree": 90}'`);   // match court pour le test (le jeu : 2 × 4 min)
  const uid = (await sb.creerUtilisateur('alice@test.fr', 'motdepasse-alice')).id;
  await rpcJoueur(db, uid, 'creer_profil', ['Alice', true]); await rpcJoueur(db, uid, 'ouvrir_depart');
  // le serveur du jeu vu par le relais
  const srv = http.createServer((req, res) => { let corps = ''; req.on('data', d => corps += d).on('end', async () => {
    const fn = (req.url.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/) || [])[1], p = JSON.parse(corps || '{}');
    const args = fn === 'relais_config' ? [p.p_cle, p.p_salle] : fn === 'relais_resultat' ? [p.p_cle, p.p_salle, p.p_a, p.p_b] : null;
    const r = args ? await rpcJoueur(db, null, fn, args) : {erreur: 'fonction refusée'};
    res.writeHead(r && r.erreur ? 400 : 200, {'content-type': 'application/json'}); res.end(JSON.stringify(r && r.erreur ? {message: r.erreur} : r)); }); });
  await new Promise(o => srv.listen(PJ, '127.0.0.1', o));
  const relais = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(PR), '--var', `SUPABASE_URL:http://127.0.0.1:${PJ}`, '--var', `CLE_JEU:${CLE}`], {cwd: R + 'relais', stdio: ['ignore', 'pipe', 'pipe'], detached: true});
  relaisPid = relais.pid; let pret = false; relais.stdout.on('data', d => { if (String(d).includes('Ready on')) pret = true; }); relais.stderr.on('data', () => {});
  for (let k = 0; k < 80 && !pret; k++) await attendre(500);
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const fin = async () => { try { process.kill(-relais.pid); } catch (e) {} srv.close(); await b.close(); process.exit(bilan() ? 1 : 0); };
  if (!pret) { verif('le relais local démarre (cd relais && npm install)', false); return fin(); }
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true, deviceScaleFactor: SP ? 2 : 1}); await sb.brancher(ctx);
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\//, x => x.fulfill({path: R + 'tests/node_modules/three/' + x.request().url().split(/three@[^/]+\//)[1].split('?')[0], contentType: 'text/javascript'}));
  await ctx.addInitScript(() => { try { localStorage.setItem('mhc-intro', new Date().toISOString().slice(0, 10)); localStorage.setItem('mhc-son', '{"musique":0,"effets":0}'); localStorage.setItem('mhc-main', 'D'); } catch (e) {} });
  const pg = await ctx.newPage(); pg.erreurs = []; pg.on('pageerror', x => pg.erreurs.push(x.message));
  await pg.goto(web.url + `?relais=ws://127.0.0.1:${PR}`); await pg.waitForSelector('form[data-form=connexion]');
  await pg.fill('[name=email]', 'alice@test.fr'); await pg.fill('[name=mdp]', 'motdepasse-alice'); await pg.click('button[value=connexion]');
  await pg.waitForSelector('.niveau');
  await pg.evaluate(() => { document.querySelectorAll('.ob, .j7').forEach(x => x.remove()); location.hash = '#championnat'; });
  await pg.waitForSelector('.jouer-3');
  const boutons = await pg.$$eval('.jouer-3', l => l.map(x => [...x.querySelectorAll('button')].map(y => y.dataset.act + (y.disabled ? ' (grisé)' : ''))));
  verif('Championnat : Joueur, Entraîneur, Simuler pour la journée et pour l’amical', JSON.stringify(boutons) === JSON.stringify([['championnat-joueur', 'championnat', 'simuler'], ['amical-joueur', 'amical', 'amical-sim']]), boutons);
  if (SP) await pg.screenshot({path: SP + '/joueur-modes.png'});
  const avant = await pg.evaluate(() => ({pieces: S().pieces, matchs: S().matchs}));

  // ── Joueur : le match au joystick, joué jusqu'au bout
  await pg.click('[data-act="championnat-joueur"]');
  await pg.waitForFunction(() => DJ.L && DJ.L.session, null, {timeout: 180000}).catch(() => {});
  let x = await pg.evaluate(() => DJ.L && DJ.L.session ? {solo: DJ.L.session.solo, n: DJ.L.session.n, noms: document.querySelector('.j7-score')?.textContent} : null);
  verif('« Joueur » : le terrain s’ouvre, le match au joystick commence', !!x && x.solo === true, x || await pg.evaluate(() => document.querySelector('.j7-aide')?.textContent));
  if (!x) return fin();
  await attendre(4000);
  if (SP) await pg.screenshot({path: SP + '/joueur-match.png'});
  // la suite du match en accéléré (les mêmes appels que l'affichage, sans attendre le temps réel)
  await pg.evaluate(() => { const s = DJ.L.session; let k = 0; while (s.conf.phase !== 'fin' && k++ < 200000) s.image(1 / 120, {mx: Math.sin(k / 40), mz: -1, a: k % 100 < 25, b: false, gardien: true}); });
  await pg.waitForSelector('.sheet.match .resultat', {timeout: 30000}).catch(() => {});
  x = await pg.evaluate(() => ({res: document.querySelector('.sheet.match .resultat')?.textContent, score: [document.querySelector('#sc-a')?.textContent, document.querySelector('#sc-b')?.textContent],
    mini: !!document.querySelector('.j7'), pieces: S().pieces, md: S().matchDirect, matchs: S().matchs}));
  const sc = (await q('select score from matchs_joueur where user_id = $1 order by cree_le desc limit 1', [uid]))[0]?.score;
  verif(`fin du match : le résultat du serveur s’affiche (${x.score.join(' – ')}), au score donné par le relais`, !!x.res && !!sc && String(sc[0]) === x.score[0] && String(sc[1]) === x.score[1] && !x.mini, [x, sc]);
  verif('pièces gagnées, match de la réserve pris, plus de match en cours', x.pieces > avant.pieces && x.matchs === avant.matchs - 1 && !x.md, [avant, x]);
  if (SP) await pg.screenshot({path: SP + '/joueur-resultat.png'});
  await pg.click('[data-act="fin-match"]');

  // ── Joueur, puis je quitte : l'ordinateur finit le match, le résultat arrive quand même
  await pg.waitForSelector('[data-act="amical-joueur"]'); await pg.click('[data-act="amical-joueur"]');
  await pg.waitForFunction(() => DJ.L && DJ.L.session, null, {timeout: 180000}).catch(() => {});
  await attendre(2500);
  await pg.click('.j7-quitter'); await pg.waitForSelector('.dmd-oui'); 
  verif('quitter un match au joystick : une confirmation', /ordinateur le finira/.test(await pg.$eval('.dmd', e => e.textContent)));
  await pg.click('.dmd-oui');
  await pg.waitForSelector('.sheet.match .resultat', {timeout: 40000}).catch(() => {});
  x = await pg.evaluate(() => ({res: document.querySelector('.sheet.match .resultat')?.textContent, mini: !!document.querySelector('.j7'), md: S().matchDirect}));
  verif('je quitte : l’ordinateur finit à ma place, le résultat s’affiche et le match est conclu', !!x.res && !x.mini && !x.md, x);
  await pg.click('[data-act="fin-match"]');

  // ── Entraîneur et Simuler : comme avant
  await pg.waitForSelector('[data-act="simuler"]'); await pg.click('[data-act="simuler"]');
  await pg.waitForSelector('.sheet.match', {timeout: 15000}); await pg.click('[data-act="passer"]').catch(() => {}); await pg.waitForSelector('.sheet.match .resultat');
  verif('« Simuler » : le résultat tout de suite, gains réduits', /simulé/.test(await pg.$eval('.sheet.match', e => e.textContent)));
  await pg.click('[data-act="fin-match"]');
  await pg.waitForSelector('[data-act="championnat"]'); await pg.click('[data-act="championnat"]');
  await pg.waitForSelector('.md', {timeout: 15000});
  verif('« Entraîneur » : le match en direct par tranches s’ouvre', !!(await pg.$('.md')));
  verif('aucune erreur de page', !pg.erreurs.length, pg.erreurs);
  await fin();
})().catch(e => { console.log('✗ erreur :', e); try { process.kill(-relaisPid); } catch (x) {} process.exit(1); });
