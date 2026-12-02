// Graphismes (demande de Maël, 2 déc. 2026) : niveau conseillé selon l'appareil, choix du joueur, plafond mesuré, fichiers des packs ;
// puis dans un navigateur (page de test, WebGL logiciel) : au niveau Moyen, la scène demande les fichiers du pack et dessine en × 1,5.
//   node tests/test_graphismes.js
const fs = require('fs'), path = require('path');
const {chromium} = require('playwright');
const {servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const REPO = path.join(__dirname, '..');
// un faux stockage du téléphone, puis le module
const mem = {}; global.localStorage = {getItem: k => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }};
const G = require('../graphismes.js');

(async () => {
  const c = (gpu, o = {}) => G.classer({gpu, mobile: true, memoire: 8, coeurs: 8, dpr: 3, ecranL: 393, ecranH: 852, ...o}).niveau;
  verif('Samsung S23 (Adreno 740) : Haut', c('Adreno (TM) 740') === 'haut');
  verif('Adreno 660 : Moyen ; Adreno 610 : Faible', c('Adreno (TM) 660') === 'moyen' && c('Adreno (TM) 610') === 'faible');
  verif('Mali-G715 et Immortalis : Haut ; Mali-G78 : Moyen ; Mali-G52 : Faible', c('Mali-G715') === 'haut' && c('Mali-G715-Immortalis MC11') === 'haut' && c('Mali-G78 MP14') === 'moyen' && c('Mali-G52 MC2') === 'faible');
  verif('PowerVR et rendu logiciel : Faible', c('PowerVR Rogue GE8320') === 'faible' && c('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)', {mobile: false}) === 'faible');
  verif('iPhone récent (grand écran dense) : Haut ; petit écran : Moyen', c('Apple GPU') === 'haut' && c('Apple GPU', {ecranL: 375, ecranH: 667, dpr: 2}) === 'moyen');
  verif('PC : carte dédiée Haut, Intel intégrée Moyen', c('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)', {mobile: false}) === 'haut' && c('ANGLE (Intel, Intel(R) UHD Graphics 620)', {mobile: false}) === 'moyen');
  verif('peu de mémoire : un cran de moins (4 Go : Moyen au plus ; 2 Go : Faible)', c('Adreno (TM) 740', {memoire: 4}) === 'moyen' && c('Adreno (TM) 740', {memoire: 2}) === 'faible');
  verif('4 cœurs sur mobile : un cran de moins', c('Adreno (TM) 740', {coeurs: 4}) === 'moyen');
  verif('puce inconnue : Moyen (prudent)', c('') === 'moyen' && c('Truc 3000') === 'moyen');
  // choix du joueur, Auto, plafond mesuré
  verif('par défaut : Auto', G.choix() === 'auto' && G.NIVEAUX.includes(G.niveau()));
  G.regler('haut');
  verif('niveau choisi : il est joué, et « trop lent » ne le change pas', G.niveau() === 'haut' && G.tropLent('haut') === null && G.niveau() === 'haut' && !('mhc-gfx-plafond' in mem));
  G.regler('auto');
  const cons = G.conseil().niveau;   // sous Node : pas d'appareil, donc « Moyen »
  verif('Auto : le niveau conseillé', G.niveau() === cons && cons === 'moyen');
  verif('Auto et trop lent : un cran de moins aux parties suivantes', G.tropLent('moyen') === 'faible' && G.niveau() === 'faible' && mem['mhc-gfx-plafond'] === 'faible');
  verif('au niveau Faible, rien en dessous', G.tropLent('faible') === null);
  G.regler('auto');
  verif('revenir à Auto oublie le plafond mesuré', G.niveau() === 'moyen' && !('mhc-gfx-plafond' in mem));
  mem['mhc-3d'] = 'leger';
  verif('un téléphone déjà en mode léger reste en Faible en Auto', G.niveau() === 'faible');
  delete mem['mhc-3d'];
  // fichiers des packs
  const idx = {moyen: ['joueur/joueur.glb', 'joueur/tete.jpg', 'joueur/orm.jpg'], haut: ['joueur/joueur.glb']};
  verif('Haut : le fichier du pack Haut, sinon celui du pack Moyen, sinon la base', G.chemin('joueur/joueur.glb', 'haut', idx) === 'packs/haut/joueur/joueur.glb'
    && G.chemin('joueur/tete.jpg', 'haut', idx) === 'packs/moyen/joueur/tete.jpg' && G.chemin('cosec/salle.glb', 'haut', idx) === 'cosec/salle.glb');
  verif('Moyen ne prend rien au pack Haut ; Faible ne prend rien aux packs', G.chemin('joueur/joueur.glb', 'moyen', idx) === 'packs/moyen/joueur/joueur.glb' && G.chemin('joueur/joueur.glb', 'faible', idx) === 'joueur/joueur.glb');
  verif('animations et repères : toujours ceux de la base', G.chemin('joueur/anims/joueur-ballon.glb', 'haut', {haut: ['joueur/anims/joueur-ballon.glb']}) === 'joueur/anims/joueur-ballon.glb' && G.chemin('index-clips.json', 'haut', {haut: ['index-clips.json']}) === 'index-clips.json');
  verif('texture en plus (orm.jpg) : présente seulement là où un pack l’apporte', G.present('joueur/orm.jpg', 'moyen', idx) && !G.present('joueur/orm.jpg', 'faible', idx) && !G.present('joueuse/orm.jpg', 'haut', idx));
  verif('réglages : la résolution et les ombres montent avec le niveau', G.REGLAGES.faible.ratio < G.REGLAGES.moyen.ratio && G.REGLAGES.moyen.ratio < G.REGLAGES.haut.ratio && G.REGLAGES.faible.ombres <= G.REGLAGES.moyen.ombres);
  verif('l’index du dépôt est lisible et ne cite que des fichiers présents', (() => { const i = JSON.parse(fs.readFileSync(path.join(REPO, 'modeles/packs/index.json')));
    return ['moyen', 'haut'].every(n => Array.isArray(i[n]) && i[n].every(f => fs.existsSync(path.join(REPO, 'modeles/packs', n, f)))); })());

  // ── dans un navigateur : niveau Moyen choisi, un faux pack Moyen (la tenue de Médoc et la texture en plus) ──
  const web = await servir(8795);
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 3});
  await ctx.route(/cdn\.jsdelivr\.net/, r => { const m = r.request().url().match(/three@[\d.]+\/(.*)$/); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'node_modules/three', m[1]))}); });
  await ctx.route(/modeles\/packs\/index\.json/, r => r.fulfill({contentType: 'application/json', body: JSON.stringify({moyen: ['joueur/corps-medoc.jpg', 'joueuse/corps-medoc.jpg', 'joueur/orm.jpg', 'joueuse/orm.jpg'], haut: []})}));
  await ctx.route(/modeles\/packs\/moyen\//, r => { const f = r.request().url().split('/packs/moyen/')[1].split('?')[0].replace('orm.jpg', 'corps-medoc.jpg'); r.fulfill({contentType: 'image/jpeg', body: fs.readFileSync(path.join(REPO, 'modeles', f))}); });
  await ctx.addInitScript(() => { try { localStorage.setItem('mhc-gfx', 'moyen'); localStorage.setItem('mhc-main', 'D'); } catch (e) {} });
  const p = await ctx.newPage(), err = [], demandes = []; p.on('pageerror', e => err.push(e.message)); p.on('request', r => { if (/\/modeles\//.test(r.url())) demandes.push(r.url().split('/modeles/')[1].split('?')[0]); });
  await p.goto(web.url + 'duel-test.html'); await p.waitForSelector('#dt-eq option', {state: 'attached'});
  verif('dans la page : le niveau choisi est Moyen, un niveau est conseillé', await p.evaluate(() => Graphismes.niveau() === 'moyen' && Graphismes.NIVEAUX.includes(Graphismes.conseil().niveau)));
  await p.click('#dt-match'); await p.waitForSelector('.t3-gl', {timeout: 60000});
  await p.waitForTimeout(1500);
  verif('la scène demande la tenue et la texture en plus dans le pack Moyen', demandes.some(f => /^packs\/moyen\/joueu(r|se)\/corps-medoc\.jpg$/.test(f)) && demandes.some(f => /^packs\/moyen\/joueu(r|se)\/orm\.jpg$/.test(f)), demandes.filter(f => /packs/.test(f)));
  verif('niveau Moyen : ses lots d’animations', demandes.some(f => /^qualite-animations\/moyen\/joueu(r|se)\/joueu(r|se)-deplacements-v2\.glb$/.test(f)) && !demandes.some(f => /qualite-animations\/haut\//.test(f)), demandes.filter(f => /anim/.test(f)).slice(0, 4));
  verif('le reste vient des modèles de base (personnage, salle)', demandes.some(f => /^joueu(r|se)\/joueu(r|se)\.glb/.test(f)) && demandes.some(f => /^cosec\/salle\.glb/.test(f)) && !demandes.some(f => /^packs\/.*anims/.test(f)));
  const taille = await p.$eval('.t3-gl', c => [c.width, c.clientWidth]);
  verif('au niveau Moyen, l’image est dessinée en × 1,5 (× 1 avant)', Math.abs(taille[0] / taille[1] - 1.5) < .02, taille);
  verif('aucune erreur dans la page', !err.length, err.join(' | '));
  // ── niveau Haut : les gestes du pack (rythme, rotation du ballon en vol, finitions) pendant un match, sans erreur ──
  const ctx2 = await b.newContext({viewport: {width: 390, height: 844}});
  await ctx2.route(/cdn\.jsdelivr\.net/, r => { const m = r.request().url().match(/three@[\d.]+\/(.*)$/); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'node_modules/three', m[1]))}); });
  await ctx2.route(/qualite-animations\/haut\/joueu(r|se)\/joueu(r|se)-ballon\.glb/, r => r.fulfill({status: 404, body: ''}));   // un lot du niveau qui manque
  await ctx2.addInitScript(() => { try { globalThis.MHC_DEBUG = {}; localStorage.setItem('mhc-gfx', 'haut'); localStorage.setItem('mhc-main', 'D'); } catch (e) {} });
  const p2 = await ctx2.newPage(), err2 = [], dem2 = []; p2.on('pageerror', e => err2.push(e.message)); p2.on('request', r => dem2.push(r.url())); const rates = []; p2.on('response', r => { if (r.status() >= 400) rates.push(r.url()); });
  await p2.goto(web.url + 'duel-test.html'); await p2.waitForSelector('#dt-eq option', {state: 'attached'});
  await p2.click('#dt-match'); await p2.waitForSelector('.t3-gl', {timeout: 60000});
  await p2.waitForFunction(() => !/00:00/.test(document.querySelector('.j7-score')?.textContent || '00:00'), null, {timeout: 60000}).catch(() => {});
  for (let i = 0; i < 6; i++) { await p2.keyboard.down('Shift'); await p2.waitForTimeout(350); await p2.keyboard.up('Shift'); await p2.waitForTimeout(1500); }   // des passes : geste, ballon en vol
  const anims = dem2.filter(u => /deplacements-v2\.glb|tirs-passes\.glb|gardien-defense\.glb/.test(u)).map(u => u.split('/modeles/')[1].split('?')[0]);
  verif('niveau Haut : les lots d’animations viennent du dossier du niveau, pas des originaux', anims.length >= 3 && anims.every(f => /^qualite-animations\/haut\/joueu(r|se)\//.test(f)), anims);
  verif('un lot du niveau introuvable : le lot d’origine est chargé à sa place', dem2.some(u => /\/modeles\/joueu(r|se)\/anims\/joueu(r|se)-ballon\.glb/.test(u)));
  verif('niveau Haut : le module des gestes du pack est chargé', dem2.some(u => /qualite\/gestes\/gestes-cosec\.js/.test(u)));
  verif('niveau Haut : le match tourne (passes, ballon en vol) sans erreur', !err2.length && !!(await p2.$('.t3-gl')), err2.join(' | '));
  // ── lot COSEC (2 déc. 2026) : au niveau Haut, les modèles du pack, l'éclairage de la salle, le public animé et les effets de match ──
  const pack = dem2.filter(u => /\/modeles\/packs\//.test(u)).map(u => u.split('/modeles/packs/')[1].split('?')[0]);
  verif('niveau Haut : personnage, salle, ballon et cage viennent du pack Haut ; les cartes d’éclairage du pack Moyen', ['haut/cosec/salle.glb', 'haut/cosec/ballon.glb', 'haut/cosec/cage.glb', 'moyen/cosec/eclairage/ao.jpg', 'moyen/cosec/eclairage/lumiere.jpg', 'moyen/cosec/eclairage/environnement.jpg'].every(f => pack.includes(f))
    && ['joueur', 'joueuse'].some(g => pack.includes(`haut/${g}/${g}.glb`) && pack.includes(`haut/${g}/tete-normale.jpg`)) && !dem2.some(u => /cosec\/filet\.glb/.test(u) && /packs/.test(u)), pack.join(' '));
  await p2.waitForFunction(() => MHC_DEBUG.salle?.gradins && MHC_DEBUG.salle.fx, null, {timeout: 60000}).catch(() => {});
  const lot = await p2.evaluate(() => { const S = MHC_DEBUG.salle; let cartes = 0, jour = 0; S.decor.traverse(o => { if (o.isMesh && o.material.lightMap && o.material.aoMap) { cartes++; if (o.material.onBeforeCompile && /^(terrain__sol|surface_zone__zone|sol__marge)/.test(o.name)) jour++; } });
    const avant = S.fx?.actifs(); S.but({x: 0, y: 1, z: -.3}); S.maj(.016);
    return {gradins: S.gradins?.people.length, anciens: !!S.sc.getObjectByName('supporters'), cartes, jour, env: !!S.sc.environment?.isTexture && S.sc.environment.mapping, avant, apres: S.fx?.actifs(), expo: S.r.toneMappingExposure > S.expo}; });
  verif('niveau Haut : 16 supporters animés sur la tribune du lot', lot.gradins === 16, JSON.stringify(lot));
  verif('niveau Haut : la salle porte ses cartes d’occlusion et de lumière, le sol le jour des fenêtres', lot.cartes >= 30 && lot.jour >= 1, JSON.stringify(lot));
  verif('un but : confettis et bref éclat', lot.apres > lot.avant && lot.expo, JSON.stringify(lot));
  verif('pas de fichier du pack hors de l’index ni de demande restée sans réponse (404)', !rates.some(u => /\/modeles\/packs\//.test(u)), rates.join(' '));
  verif('le lot ne casse rien : aucune erreur de page', !err2.length, err2.join(' | '));
  await b.close(); await web.fermer();
  process.exit(bilan() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
