// Duel 1 contre 1 (demande de Maël, 30 nov. 2026) : les règles (duel.js) sans navigateur, puis une manche jouée dans un
// navigateur à 390 px (WebGL logiciel) : porte dans Jouer, choix du joueur, joystick et bouton, un duel entier au clavier.
//   node tests/test_duel.js [dossier des captures]
const {chromium} = require('playwright');
const Duel = require('../duel.js');
const FS = require('./fauxsupabase');
const {rpc, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const SP = process.argv[2];
const st = n => ({tir: n, pas: n, def: n, men: n, phy: n, vit: n, ref: n, pla: n, rel: n});
const serie = (a, d, g, N = 600) => { const r = {}; for (let i = 0; i < N; i++) { const e = Duel.creer({att: st(a), def: st(d), gb: st(g), graine: i * 7919 + 13}); let k = 0;
  while (e.phase !== 'fin' && k++ < 4000) Duel.pas(e, 1 / 120, Duel.iaAttaquant(e), Duel.iaDefenseur(e)); r[e.res] = (r[e.res] || 0) + 1 / N; } return r; };

(async () => {
  // ── règles ──
  const egal = serie(75, 75, 75), fort = serie(95, 55, 55), faible = serie(55, 95, 95), gb = serie(75, 75, 95), def = serie(75, 95, 75);
  verif('à stats égales, entre 35 et 65 % de buts', egal.but > .35 && egal.but < .65, JSON.stringify(egal));
  verif('un attaquant bien plus fort marque bien plus', fort.but > egal.but + .15, fort.but);
  verif('un attaquant bien plus faible ne marque presque jamais', faible.but < .15, faible.but);
  verif('un meilleur gardien arrête plus', (gb.arret || 0) > (egal.arret || 0) + .1);
  verif('un meilleur défenseur fait baisser les buts', def.but < egal.but - .08, def.but);
  { const m = g => { const e = Duel.creer({att: st(75), def: st(75), gb: st(75), graine: g}); let k = 0; while (e.phase !== 'fin' && k++ < 4000) Duel.pas(e, 1 / 120, Duel.iaAttaquant(e), Duel.iaDefenseur(e)); return [e.res, e.t, e.b.x]; };
    verif('même graine, mêmes commandes : même manche', JSON.stringify(m(42)) === JSON.stringify(m(42)) && JSON.stringify(m(42)) !== JSON.stringify(m(43))); }
  { const e = Duel.creer({att: st(75), def: st(75), gb: st(75), graine: 5}); let k = 0;   // sans rien faire : jeu passif
    while (e.phase !== 'fin' && k++ < 4000) Duel.pas(e, 1 / 120, {}, {});
    verif('sans rien faire : « temps » à 14 s', e.res === 'temps' && Math.abs(e.t - Duel.DUREE) < .1, e.res); }
  { const e = Duel.creer({att: st(75), def: st(40), gb: st(75), graine: 5}); let k = 0;   // on fonce : jamais dans la zone au sol
    let min = 99; while (e.phase !== 'fin' && k++ < 1500) { Duel.pas(e, 1 / 120, {mx: 0, mz: -1}, {mx: 1, mz: 1}); min = Math.min(min, Duel.dZone(e.A.x, e.A.z)); }
    verif('au sol, l’attaquant ne rentre pas dans la zone', min >= Duel.ZONE - .01, min); }
  { const e = Duel.creer({att: st(75), def: st(40), gb: st(75), graine: 5}); let k = 0;   // sauter et retomber dans la zone sans tirer
    while (e.phase !== 'fin' && k++ < 3000) Duel.pas(e, 1 / 120, {mx: 0, mz: -1, btn: e.t > 1.1 && e.t < 1.5}, {mx: 1, mz: 1});
    verif('retomber dans la zone avec le ballon : « zone »', e.res === 'zone', e.res); }

  // ── dans le jeu ──
  const web = await servir(8797), sb = await FS.demarrer(), db = sb.db;
  const q = async (sql, p = []) => (await db.query(sql, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 1000, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  const al = await sb.creerUtilisateur('alice@test.fr', 'motdepasse-alice'); await rpc(db, al.id, 'creer_profil', ['Alice', true]);
  const pieces = async () => (await q('select pieces from profils where user_id = $1', [al.id]))[0].pieces;
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true}); await sb.brancher(ctx);
  const p = await ctx.newPage(); const erreurs = []; p.on('pageerror', e => erreurs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && process.env.DEBUG) console.log('console :', m.text()); });
  process.on('exit', () => { if (erreurs.length) console.log('erreurs de page :', erreurs.join(' | ')); });
  await p.goto(web.url); await p.waitForSelector('form[data-form=connexion]');
  await p.fill('[name=email]', 'alice@test.fr'); await p.fill('[name=mdp]', 'motdepasse-alice'); await p.click('button[value=connexion]');
  await p.waitForSelector('.niveau');
  await p.goto(web.url + '#jouer'); await p.waitForSelector('.porte.duel');
  verif('Jouer : la porte « Duel 1 contre 1 »', /Duel 1 contre 1/.test(await p.textContent('.porte.duel')));
  await p.click('.porte.duel'); await p.waitForSelector('[data-act=duel]');
  verif('page du duel : un joueur à choisir, ses 6 stats', (await p.$$('.du-j')).length >= 1 && (await p.$$('.du-stats p')).length === 6);
  verif('pas de débordement', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (SP) await p.screenshot({path: SP + '/duel-1-page.png', fullPage: true});
  const p0 = await pieces();
  await p.click('[data-act=duel]');
  await p.waitForSelector('.mj-duel .t3-gl', {timeout: 40000});
  await p.waitForFunction(() => /Manche 1\/5/.test(document.querySelector('.j7-score')?.textContent || ''), null, {timeout: 20000});
  verif('le duel s’ouvre : score, bouton, « tu attaques »', /tu attaques/.test(await p.textContent('.j7-score')) && !!(await p.$('.du-btn')));
  await p.waitForTimeout(1600);
  if (SP) await p.screenshot({path: SP + '/duel-2-attaque.png'});
  // joystick au doigt : il apparaît sous le doigt
  await p.mouse.move(100, 600); await p.mouse.down(); await p.mouse.move(100, 560, {steps: 3});
  verif('le joystick apparaît sous le doigt', await p.$eval('.du-joy', e => e.classList.contains('on')));
  await p.waitForTimeout(900); await p.mouse.up();
  // premier saut : on court en biais, on charge, on relâche ; en l'air le viseur est sur le but et le bouton devient « TIR »
  await p.keyboard.down('ArrowRight'); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(400); await p.keyboard.down(' '); await p.waitForTimeout(420); await p.keyboard.up(' ');
  await p.waitForFunction(() => document.querySelector('.du').classList.contains('du-air'), null, {timeout: 5000, polling: 'raf'}).catch(() => {});
  await p.keyboard.up('ArrowUp'); await p.waitForTimeout(150);
  verif('en l’air : viseur sur le but, bouton « TIR »', await p.$eval('.du', e => e.classList.contains('du-vise')) && (await p.textContent('.du-btn span')) === 'TIR');
  if (SP) await p.screenshot({path: SP + '/duel-3-saut.png'});
  await p.keyboard.press(' '); await p.keyboard.up('ArrowRight');
  await p.waitForFunction(() => /Manche 1\/5 · tu défends/.test(document.querySelector('.j7-score').textContent), null, {timeout: 15000});
  verif('après le tir, la manche se conclut et les rôles s’échangent', true);
  // un duel entier au clavier : on fonce, on saute près de la zone, on tire ; en défense, on saute de temps en temps
  let n = 0;
  for (let i = 0; i < 400 && !(await p.$('.du-rejouer')); i++) {
    const att = /tu attaques/.test(await p.textContent('.j7-score'));
    if (att) { await p.keyboard.down('ArrowUp'); await p.waitForTimeout(1300); await p.keyboard.down(' '); await p.waitForTimeout(350); await p.keyboard.up(' ');
      await p.waitForTimeout(280); await p.keyboard.up('ArrowUp'); await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(120); await p.keyboard.press(' '); await p.keyboard.up('ArrowLeft'); }
    else { await p.waitForTimeout(900); if (SP && n === 1) await p.screenshot({path: SP + '/duel-4-defense.png'}); await p.keyboard.down(' '); await p.waitForTimeout(200); await p.keyboard.up(' '); }
    n++; await p.waitForTimeout(1500);
  }
  verif('le duel va au bout : bilan et « Rejouer »', !!(await p.$('.du-rejouer')) && /Victoire|Défaite/.test(await p.textContent('.j7-resultat')));
  if (SP) await p.screenshot({path: SP + '/duel-5-bilan.png'});
  verif('duel d’essai : aucune pièce gagnée', await pieces() === p0);
  await p.click('.du-fin'); await p.waitForSelector('.mj-duel', {state: 'detached'});
  verif('« Fermer » revient au jeu', !!(await p.$('[data-act=duel]')));
  verif('aucune erreur dans la page', !erreurs.length, erreurs.join(' | '));
  await b.close(); await web.fermer();
  bilan();
})().catch(e => { console.error(e); process.exit(1); });
