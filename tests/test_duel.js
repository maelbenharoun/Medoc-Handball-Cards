// Duel 1 contre 1 (demande de Maël, 30 nov. 2026) : les règles (duel.js) sans navigateur, puis une manche jouée dans un
// navigateur à 390 px (WebGL logiciel) : porte dans Jouer, choix du joueur, puis un duel entier avec les règles du match (2 déc. 2026 :
// Match7 avec cfg.duel), A touché au doigt et tir dessiné.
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

  // ── le duel avec les règles du match (Match7, cfg.duel) ──
  { global.Duel = Duel; const M = require('../match7.js'), eq = n => ({joueurs: M.ROLES.map(r => ({role: r, nom: r, s: st(n)})), gb: {nom: 'G', s: st(n)}});
    const jouer = (a, b, g, cmd) => { const e = M.creer({equipes: [eq(a), eq(b)], graine: g, duel: {manches: 5}}), ev = {}; let i = 0;
      while (e.phase !== 'fin' && i++ < 120 * 900) { M.pas(e, 1 / 120, [cmd || null, null]); for (const x of e.ev.splice(0)) { const k = x.split(':')[0]; ev[k] = (ev[k] || 0) + 1; } } return {e, ev}; };
    let fins = 0, buts = 0, att = 0; for (let k = 1; k <= 12; k++) { const {e} = jouer(75, 75, k * 7919); fins += e.phase === 'fin'; buts += e.score[0] + e.score[1]; att += e.duel.n; }
    verif('duel (règles du match) : 12 duels vont au bout, 5 attaques chacun au moins, un vainqueur', fins === 12 && att >= 120, [fins, att]);
    verif('duel : entre 35 et 80 % de buts par attaque à stats égales', buts / att > .35 && buts / att < .8, buts / att);
    const {e, ev} = jouer(75, 75, 4242);
    verif('duel : seuls 2 joueurs de champ et le gardien qui défend sont là', e.J.filter(j => !j.absent).length === 3, e.J.filter(j => !j.absent).map(j => j.i).join());
    verif('duel : une « manche » par attaque, jamais de mi-temps ni d’engagement', ev.manche === e.duel.n - 1 && !ev['mi-temps'] && !ev.engagement, JSON.stringify(ev));
    const p = jouer(75, 75, 77, {mx: 0, mz: 0});   // je ne touche à rien : mes attaques finissent au jeu passif (14 s), je ne marque pas
    verif('duel : sans rien faire, mes attaques finissent à 14 s et je ne marque pas', p.e.score[0] === 0 && p.ev.passif >= 5, JSON.stringify(p.ev));
    let fort = 0, faible = 0; for (let k = 1; k <= 10; k++) { const x = jouer(95, 55, k * 31).e, y = jouer(55, 95, k * 31).e; fort += x.score[0] > x.score[1]; faible += y.score[0] > y.score[1]; }
    verif('duel : 95 contre 55 gagne presque toujours', fort >= 8 && faible <= 2, [fort, faible]); }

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
  await p.evaluate(() => localStorage.setItem('mhc-main', 'D'));
  await p.click('[data-act=duel]');
  await p.waitForSelector('.mj-duel .t3-gl', {timeout: 40000});
  await p.waitForFunction(() => /Manche 1\/5/.test(document.querySelector('.j7-score')?.textContent || ''), null, {timeout: 30000});
  verif('le duel s’ouvre avec l’écran du match : score, boutons A et B, « tu attaques »', /tu attaques/.test(await p.textContent('.j7-score')) && (await p.textContent('.du-btn span')) === 'A' && (await p.textContent('.du-btn2 span')) === 'B' && !!(await p.$('.mj-match')));
  await p.evaluate(() => { window.__ann = []; new MutationObserver(() => { const t = document.querySelector('.j7-resultat'); if (t && !t.hidden) window.__ann.push(t.textContent); }).observe(document.querySelector('.j7-resultat'), {childList: true, subtree: true, attributes: true}); });
  await p.waitForTimeout(1600);
  if (SP) await p.screenshot({path: SP + '/duel-2-attaque.png'});
  await p.mouse.move(100, 600); await p.mouse.down(); await p.mouse.move(100, 560, {steps: 3});
  verif('le stick apparaît sous le doigt', await p.$eval('.du-joy', e => e.classList.contains('on')));
  await p.waitForTimeout(700); await p.mouse.up();
  // une attaque au doigt (le duel d'avant ne pouvait pas tirer au doigt : le bouton disparaissait en l'air) : élan, A touché, puis le tir dessiné
  const bA = await (await p.$('.du-btn')).boundingBox();
  const attaque = async photo => {
    await p.keyboard.down('ArrowUp'); await p.waitForTimeout(900);
    await p.mouse.move(bA.x + bA.width / 2, bA.y + bA.height / 2); await p.mouse.down(); await p.waitForTimeout(120); await p.mouse.up();
    const pov = await p.waitForFunction(() => document.querySelector('.du').classList.contains('du-pov'), null, {timeout: 4000, polling: 'raf'}).then(() => true).catch(() => false);
    await p.keyboard.up('ArrowUp');
    if (photo && SP) await p.screenshot({path: SP + '/duel-3-tir.png'});
    if (pov) { await p.mouse.move(195, 560); await p.mouse.down(); await p.mouse.move(200, 330, {steps: 5}); await p.mouse.up(); }
    return pov;
  };
  // (un coup franc sifflé juste avant l'appui : le joueur ne saute pas, on recommence une fois)
  const pov1 = await attaque(true) || await attaque(false);
  verif('A touché au doigt : mon joueur saute, vue du tireur', pov1);
  await p.waitForFunction(() => /tu défends/.test(document.querySelector('.j7-score').textContent), null, {timeout: 20000});
  verif('après le tir dessiné, l’attaque se conclut et les rôles s’échangent', true);
  let n = 0, gbVu = false, stick = false, bouge = null;
  const visX = () => p.$eval('.du-vis', v => new DOMMatrix(getComputedStyle(v).transform).m41);
  for (let i = 0; i < 200 && !(await p.$('.du-rejouer')); i++) {
    const att = /tu attaques/.test(await p.textContent('.j7-score'));
    if (att) await attaque(false);
    else if (!gbVu) {   // mode gardien au stick (2 déc. 2026) : pouce posé en bas à gauche, la parade suit le stick
      const gb = await p.waitForFunction(() => document.querySelector('.du').classList.contains('du-gb'), null, {timeout: 16000, polling: 'raf'}).then(() => true).catch(() => false);
      if (gb) { gbVu = true; const x0 = await visX();
        await p.mouse.move(90, 770); await p.mouse.down(); await p.mouse.move(40, 770, {steps: 4}); await p.waitForTimeout(500);
        stick = await p.evaluate(() => { const j = document.querySelector('.du-joy'); return j.classList.contains('on') && +getComputedStyle(j).opacity > .9 && !document.querySelector('.du').classList.contains('du-trait'); });
        const x1 = await visX(); if (SP) await p.screenshot({path: SP + '/duel-4-gardien-stick.png'}); await p.mouse.up(); bouge = [x0, x1]; } }
    else { await p.waitForTimeout(900); if (SP && n === 1) await p.screenshot({path: SP + '/duel-4-defense.png'}); await p.keyboard.down(' '); await p.waitForTimeout(200); await p.keyboard.up(' '); }
    n++; await p.waitForTimeout(1500);
  }
  const ann = await p.evaluate(() => [...new Set(window.__ann)]);
  verif('mode gardien : le stick se pose en bas à gauche et se voit, sans trait dessiné', gbVu && stick, [gbVu, stick]);
  verif('mode gardien : stick à gauche, la parade part à gauche', !!bouge && bouge[1] < bouge[0] - 25, JSON.stringify(bouge));
  verif('mes tirs partent : but, arrêt, contre ou poteau annoncé', ann.some(t => /BUT !|Arrêté !|Contré !|Poteau/.test(t)), ann.join(' | '));
  verif('le duel va au bout : bilan et « Rejouer »', !!(await p.$('.du-rejouer')) && /Victoire|Défaite/.test(await p.textContent('.j7-resultat')));
  if (SP) await p.screenshot({path: SP + '/duel-5-bilan.png'});
  verif('duel d’essai : aucune pièce gagnée', await pieces() === p0);
  await p.click('.du-fin'); await p.waitForSelector('.mj-duel', {state: 'detached'});
  verif('« Fermer » revient au jeu', !!(await p.$('[data-act=duel]')));
  verif('aucune erreur dans la page', !erreurs.length, erreurs.join(' | '));
  await b.close(); await web.fermer();
  bilan();
})().catch(e => { console.error(e); process.exit(1); });
