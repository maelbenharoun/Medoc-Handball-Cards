// Installer l'appli et télécharger les graphismes à l'avance (demande de Maël, 16 déc. 2026) :
//  1. la liste à télécharger (aTelecharger de jeux3d.js) à chaque niveau : tous ses fichiers existent, et un vrai match ne demande
//     aucun modèle qui n'y est pas ;
//  2. dans le jeu : la fenêtre du compte propose d'installer et de télécharger, la barre avance, « sur ton téléphone » à la fin ;
//  3. sw.js : les modèles restent en cache quand la version du jeu change, l'ancienne version d'un fichier est retirée.
//   node tests/test_telechargement.js        (il faut three dans tests/node_modules)
const fs = require('fs'), path = require('path');
const {chromium} = require('playwright');
const FS = require('./fauxsupabase');
const {rpc, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const three = r => { const m = r.request().url().match(/three@[\d.]+\/(.*)$/); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'node_modules/three', m[1]))}); };

(async () => {
  const web = await servir(8789);
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  // ── 1. la liste, niveau par niveau (page de test : adresses sans « ?v= »)
  for (const n of ['faible', 'moyen', 'haut']) {
    const ctx = await b.newContext({viewport: {width: 390, height: 844}}); await ctx.route(/cdn\.jsdelivr\.net/, three);
    await ctx.addInitScript(n => { try { localStorage.setItem('mhc-gfx', n); localStorage.setItem('mhc-main', 'D'); } catch (e) {} }, n);
    const p = await ctx.newPage(), dem = []; p.on('request', r => { const u = r.url(); if (/\/modeles\/.*\.(glb|jpg|png|json)(\?|$)/.test(u)) dem.push(u.split('/modeles/')[1].split('?')[0]); });
    await p.goto(web.url + 'duel-test.html'); await p.waitForSelector('#dt-eq option', {state: 'attached'});
    const l = await p.evaluate(async () => { const m = await import('./jeux3d.js'), r = await m.aTelecharger();
      const etats = await Promise.all(r.urls.map(u => fetch(u, {method: 'HEAD'}).then(x => x.ok ? null : u)));
      return {niveau: r.niveau, f: r.urls.map(u => u.split('/modeles/')[1]), absents: etats.filter(Boolean)}; });
    verif(`${n} : la liste est celle du niveau et tous ses fichiers existent (${l.f.length})`, l.niveau === n && l.f.length > 30 && !l.absents.length, l.absents.join(' '));
    dem.length = 0;
    await p.click('#dt-match'); await p.waitForSelector('.t3-gl', {timeout: 90000}); await p.waitForTimeout(n === 'faible' ? 3000 : 9000);
    // les images incluses dans un .glb du public (atlas) sont demandées par le modèle lui-même, sans passer par le jeu
    const hors = [...new Set(dem)].filter(f => !l.f.includes(f) && !/atlas-public\.jpg$/.test(f));
    verif(`${n} : un match ne demande aucun modèle hors de la liste (${new Set(dem).size} demandés)`, dem.length > 20 && !hors.length, hors.join(' '));
    await ctx.close();
  }
  // ── 2. dans le jeu
  const sb = await FS.demarrer(), db = sb.db;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await db.query("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 1000, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  const al = await sb.creerUtilisateur('alice@test.fr', 'motdepasse-alice');
  await rpc(db, al.id, 'creer_profil', ['Alice', true]); await rpc(db, al.id, 'ouvrir_depart');
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}); await sb.brancher(ctx);
  await ctx.addInitScript(() => { try { localStorage.setItem('mhc-intro', new Date().toISOString().slice(0, 10)); localStorage.setItem('mhc-gfx', 'faible'); } catch (er) {} });
  const p = await ctx.newPage(), err = []; p.on('pageerror', x => err.push(x.message));
  await p.goto(web.url); await p.waitForSelector('form[data-form=connexion]');
  await p.fill('[name=email]', 'alice@test.fr'); await p.fill('[name=mdp]', 'motdepasse-alice'); await p.click('button[value=connexion]');
  await p.waitForSelector('.niveau'); await p.waitForTimeout(2500);
  await p.click('#moi'); await p.waitForSelector('.compte-s .gfx.inst');
  verif('fenêtre du compte : « Installer l’appli » avec la marche à suivre (pas de fenêtre du navigateur ici)', /Installer l’appli/.test(await p.textContent('.gfx.inst')) && /menu du navigateur/.test(await p.textContent('.gfx.inst')) && !(await p.$('[data-act=installer]')));
  await p.waitForSelector('[data-act=tel]');
  verif('bouton « Télécharger les graphismes Faible »', /Télécharger les graphismes Faible/.test(await p.textContent('[data-act=tel]')));
  await p.click('[data-act=tel]');
  await p.waitForSelector('.tel i b', {timeout: 20000});
  verif('pendant le téléchargement : le compte des fichiers et la barre', /\d+ \/ \d+/.test(await p.textContent('.tel')));
  await p.waitForSelector('.tel.ok', {timeout: 120000});
  verif('à la fin : « sur ton téléphone »', /sur ton téléphone/.test(await p.textContent('.tel.ok')));
  // le navigateur propose l'installation (Android) : le bouton apparaît
  await p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => { window.__inst = 1; }; e.userChoice = Promise.resolve({outcome: 'accepted'}); window.dispatchEvent(e); });
  await p.click('[data-act=fermer]'); await p.waitForTimeout(400); await p.click('#moi'); await p.waitForSelector('[data-act=installer]');
  await p.click('[data-act=installer]'); await p.waitForTimeout(300);
  verif('Android : le bouton « Installer » ouvre la fenêtre du navigateur', await p.evaluate(() => window.__inst === 1));
  verif('appli déjà installée : plus de bloc « Installer »', await p.evaluate(() => { const m = window.matchMedia; window.matchMedia = q => /standalone/.test(q) ? {matches: true} : m.call(window, q); const r = blocInstaller() === ''; window.matchMedia = m; return r; }));
  verif('aucune erreur dans la page', !err.length, err.join(' | '));
  await ctx.close();
  // ── 3. le cache des modèles de sw.js
  const c3 = await b.newContext(), p3 = await c3.newPage();
  await p3.goto(web.url + 'mentions-legales.html');
  await p3.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; }); await p3.waitForTimeout(1500);
  await p3.reload(); await p3.waitForTimeout(1000);
  const o = await p3.evaluate(async () => {
    await caches.open('mhc-v100');   // le cache d'une ancienne version du jeu
    await fetch('modeles/index-clips.json?v=33'); await fetch('modeles/cosec/ballon.glb?v=33'); await new Promise(r => setTimeout(r, 500));
    await fetch('modeles/index-clips.json?v=34'); await fetch('modeles/cosec/physique-filet.js'); await new Promise(r => setTimeout(r, 800));
    const c = await caches.open('mhc-modeles'); return {ctl: !!navigator.serviceWorker.controller, ks: (await c.keys()).map(k => k.url.split('/modeles/')[1]).sort()};
  });
  verif('sw.js : les modèles vont dans leur cache ; l’ancienne version d’un fichier est retirée ; un module sans « ?v= » n’y va pas', o.ctl && o.ks.join() === 'cosec/ballon.glb?v=33,index-clips.json?v=34', JSON.stringify(o));
  const sw = fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8');
  verif('sw.js : l’activation d’une nouvelle version garde le cache des modèles', /k !== VERSION && k !== MODELES/.test(sw));
  await b.close(); await web.fermer();
  process.exit(bilan() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
