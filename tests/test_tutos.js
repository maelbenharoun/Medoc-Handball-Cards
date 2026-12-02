// Tutos du match (demande de Maël, 30 nov. 2026) : chaque tuto réussi donne ses pièces une seule fois ; la liste du serveur est celle
// de touches.js. Puis, dans le jeu (390 px, WebGL logiciel) : le menu des tutos, un tuto joué au clavier, ses pièces.
//   node tests/test_tutos.js [dossier des captures]
const {chromium} = require('playwright');
const FS = require('./fauxsupabase'), T = require('../touches.js');
const {rpc, rpcJoueur, lignesCatalogue, servir, verifs} = require('./base');
const SP = process.argv[2];
const {verif, bilan} = verifs();
(async () => {
  const sb = await FS.demarrer(), db = sb.db, q = async (sql, p = []) => (await db.query(sql, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 1000, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  const al = await sb.creerUtilisateur('alice@test.fr', 'motdepasse-alice'); await rpc(db, al.id, 'creer_profil', ['Alice', true]);
  const pieces = async () => (await q('select pieces from profils where user_id = $1', [al.id]))[0].pieces;
  // la liste : mêmes gestes et mêmes récompenses que touches.js
  const srv = (await q('select tuto_gestes() g'))[0].g, tarif = (await q("select param('tuto_pieces') t"))[0].t;
  verif('les 28 gestes du serveur sont ceux de touches.js', JSON.stringify(Object.keys(srv).sort()) === JSON.stringify(T.TOUS.map(m => m.id).sort()));
  verif('mêmes récompenses que touches.js (20 pour une base, 50 pour un combo)', T.TOUS.every(m => tarif[srv[m.id]] === m.pieces), T.TOUS.filter(m => tarif[srv[m.id]] !== m.pieces).map(m => m.id));
  const p0 = await pieces();
  // les tutos se débloquent l'un après l'autre : même ordre que touches.js, et un tuto ne se valide pas avant le précédent
  const ordre = (await q('select tuto_ordre() o'))[0].o;
  verif('le serveur a le même ordre que touches.js', JSON.stringify(ordre) === JSON.stringify(T.TOUS.map(m => m.id)), ordre);
  let r = await rpcJoueur(db, al.id, 'tuto_valider', ['debordement']).catch(e => ({erreur: String(e.message || e)}));
  verif('un tuto verrouillé (le précédent n’est pas fait) est refusé, sans pièces', /précédent/.test(r?.erreur || '') && await pieces() === p0, r);
  r = await rpc(db, al.id, 'tuto_valider', ['courir']);
  verif('le premier tuto, une base : +20 pièces, noté dans l’état', r.pieces === 20 && await pieces() === p0 + 20 && r.etat.tutos.includes('courir'), r.pieces);
  r = await rpc(db, al.id, 'tuto_valider', ['courir']);
  verif('le refaire ne donne plus rien', r.pieces === 0 && r.deja === true && await pieces() === p0 + 20);
  r = await rpcJoueur(db, al.id, 'tuto_valider', ['tirer']).catch(e => ({erreur: String(e.message || e)}));
  verif('on ne saute pas un tuto : « tirer » avant « sauter » est refusé', !!r?.erreur && await pieces() === p0 + 20, r);
  r = await rpcJoueur(db, al.id, 'tuto_valider', ['triche']).catch(e => ({erreur: String(e.message || e)}));
  verif('un geste inconnu est refusé', !!r?.erreur && await pieces() === p0 + 20, r);
  // deux validations en même temps du même tuto : une seule paie
  await Promise.all([rpc(db, al.id, 'tuto_valider', ['sauter']).catch(() => {}), rpc(db, al.id, 'tuto_valider', ['sauter']).catch(() => {})]);
  verif('deux validations simultanées : une seule récompense', await pieces() === p0 + 40, await pieces() - p0);
  for (const m of T.TOUS) await rpc(db, al.id, 'tuto_valider', [m.id]);
  verif('les 28 tutos dans l’ordre : 1 250 pièces en tout, pas une de plus', await pieces() === p0 + 1250 && (await q('select jsonb_array_length(tutos) n from profils where user_id = $1', [al.id]))[0].n === 28, await pieces() - p0);
  const a2 = await sb.creerUtilisateur('bob@test.fr', 'motdepasse-bob');
  r = await rpcJoueur(db, a2.id, 'tuto_valider', ['courir']).catch(e => ({erreur: String(e.message || e)}));
  verif('sans profil de joueur : refusé', !!r?.erreur, r);
  // ── dans le jeu ──
  const web = await servir(8795), ca = await sb.creerUtilisateur('carla@test.fr', 'motdepasse-carla'); await rpc(db, ca.id, 'creer_profil', ['Carla', true]); await rpc(db, ca.id, 'ouvrir_depart');
  for (const g of ['courir', 'sauter', 'tirer']) await rpc(db, ca.id, 'tuto_valider', [g]);   // « passer » est le 4e tuto : les 3 premiers sont faits
  const piecesC = async () => (await q('select pieces from profils where user_id = $1', [ca.id]))[0].pieces, c0 = await piecesC();
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true}); await sb.brancher(ctx);
  await ctx.addInitScript(() => { try { localStorage.setItem('mhc-intro', new Date().toISOString().slice(0, 10)); } catch (e) {} });
  const p = await ctx.newPage(); const erreurs = []; p.on('pageerror', e => erreurs.push(e.message));
  await p.goto(web.url); await p.waitForSelector('form[data-form=connexion]');
  await p.fill('[name=email]', 'carla@test.fr'); await p.fill('[name=mdp]', 'motdepasse-carla'); await p.click('button[value=connexion]');
  await p.waitForSelector('.niveau');
  await p.goto(web.url + '#pieces'); await p.waitForSelector('[data-geste]');
  verif('Gagner des pièces : les 28 tutos, avec leurs touches, avant les mini-jeux', (await p.$$('[data-geste]')).length === 28 && (await p.$$('.tutos .tb')).length >= 1 && /3 tutos sur 28/.test(await p.textContent('.t-bilan'))
    && await p.evaluate(() => (document.querySelector('.tutos').compareDocumentPosition(document.querySelector('.jeux')) & Node.DOCUMENT_POSITION_FOLLOWING) > 0));
  verif('les tutos suivants sont verrouillés : « passer » ouvert, « contrer » fermé', !(await p.$('[data-geste=passer][disabled]')) && !!(await p.$('[data-geste=contrer][disabled]')) && (await p.$$('.tc.verrou')).length === 24, (await p.$$('.tc.verrou')).length);
  verif('pas de débordement', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (SP) await p.screenshot({path: SP + '/tutos-1-menu.png'});
  await p.click('[data-geste=passer]');
  // droitier ou gaucher (Maël, 1er déc. 2026) : demandé une fois avant le premier tuto ; gaucher = boutons à gauche
  await p.waitForSelector('.dmd-main [data-main=G]', {timeout: 5000});
  verif('avant le premier tuto : « Tu es droitier ou gaucher ? », le tuto attend la réponse', !(await p.$('.mj-tuto')));
  await p.click('.dmd-main [data-main=G]');
  verif('gaucher : choix gardé sur l’appareil, page marquée', await p.evaluate(() => localStorage.getItem('mhc-main') === 'G' && document.body.classList.contains('main-g') && Touches.main() === 'G'));
  await p.waitForSelector('.mj-tuto .du-btn'); await p.evaluate(() => document.activeElement?.blur());
  verif('gaucher : les deux boutons sont à gauche de l’écran', await p.evaluate(() => [...document.querySelectorAll('.mj-tuto .du-btn, .mj-tuto .du-btn2')].every(b => { const r = b.getBoundingClientRect(); return r.left + r.width / 2 < innerWidth / 2; })));
  await p.waitForFunction(() => document.querySelector('.mj-tuto .j7-score')?.textContent.includes('Tuto'), null, {timeout: 90000});
  verif('le tuto s’ouvre : son nom, ses touches en haut, les deux boutons', /Passer/.test(await p.textContent('.j7-score')) && !!(await p.$('.tu-conseil .tb.rouge')) && !!(await p.$('.du-btn')) && !!(await p.$('.du-btn2')));
  // d'abord la démo (l'ordinateur fait la passe), puis c'est à moi (« Revoir la démo » apparaît)
  const demoVue = await p.waitForSelector('.tu-demo', {timeout: 8000}).then(() => true).catch(() => false);
  if (SP) await p.screenshot({path: SP + '/tutos-2-demo.png'});
  const aMoi = await p.waitForSelector('.tu-revoir', {timeout: 60000}).then(() => true).catch(() => false);
  verif('le tuto commence par sa démo, puis c’est à moi', demoVue && aMoi, {demoVue, aMoi});
  await p.waitForTimeout(1500);
  if (SP) await p.screenshot({path: SP + '/tutos-2-jeu.png'});
  // passer : joystick à gauche + bouton rouge (Maj), relâché (le navigateur de test est lent : appuis longs)
  await p.keyboard.down('ArrowLeft'); await p.keyboard.down('Shift'); await p.waitForTimeout(450); await p.keyboard.up('Shift'); await p.waitForTimeout(700); await p.keyboard.up('ArrowLeft');
  const ok = await p.waitForSelector('.tu-suivant', {timeout: 40000}).then(() => true).catch(() => false);
  await p.waitForFunction(() => /pièces/.test(document.querySelector('.j7-resultat')?.textContent || ''), null, {timeout: 8000}).catch(() => {});
  verif('la passe valide le tuto : « Réussi ! +20 pièces », données par le serveur', ok && (await p.textContent('.j7-resultat')).includes('+20 pièces') && await piecesC() === c0 + 20, [await p.textContent('.j7-resultat'), await piecesC() - c0]);
  if (SP) await p.screenshot({path: SP + '/tutos-3-reussi.png'});
  await p.click('.du-fin'); await p.waitForSelector('.tc.fait [data-geste=passer]', {timeout: 8000}).catch(() => {});
  verif('retour au menu : le tuto est coché, 4 sur 28, le suivant s’ouvre', !!(await p.$('.tc.fait [data-geste=passer]')) && (await p.textContent('.t-bilan')).includes('4 tutos sur 28 · 80 pièces') && !(await p.$('[data-geste=contrer][disabled]')) && !!(await p.$('[data-geste=debordement][disabled]')), await p.textContent('.t-bilan'));
  verif('aucune erreur dans la page', erreurs.length === 0, erreurs);
  await b.close();
  bilan(); process.exit(0);
})();
