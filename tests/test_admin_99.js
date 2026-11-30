// Outil admin (demande de Maël, 30 nov. 2026) : les stats au-delà de 99 et les points perdus à la note maximale, pour qu'il rééquilibre
// les cartes à la main. Rien ne change dans le jeu.   node tests/test_admin_99.js [dossier des captures]
const {chromium} = require('playwright');
const FS = require('./fauxsupabase');
const {rpc, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const SP = process.argv[2];

(async () => {
  const web = await servir(8795), sb = await FS.demarrer(), db = sb.db;
  const q = async (sql, p = []) => (await db.query(sql, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 1000, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  const b = await chromium.launch();
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: SP ? 2 : 1}); await sb.brancher(ctx);
  const p = await ctx.newPage(); const erreurs = []; p.on('pageerror', x => erreurs.push(x.message));
  await p.goto(web.url + 'admin.html'); await p.waitForSelector('#rows .row', {timeout: 20000});
  if (await p.$('form[data-form=admin]') || true) {
    await p.evaluate(() => document.querySelector('[data-act=reglages]')?.click()); await p.waitForTimeout(300);
    if (await p.$('form[data-form=admin]')) { await p.fill('form[data-form=admin] [name=email]', 'mael@test.fr'); await p.fill('form[data-form=admin] [name=mdp]', 'x-admin-123');
      await p.click('form[data-form=admin] button[type=submit]'); await p.waitForTimeout(1500); await p.evaluate(() => document.querySelector('[data-act=fermer]')?.click()); }
  }
  // la liste : tri par points perdus, étiquette « −N à 99 »
  await p.click('[data-tri=perte]'); await p.waitForSelector('#rows .row');
  const l = await p.evaluate(() => [...document.querySelectorAll('#rows .row')].slice(0, 40).map(r => ({nom: r.querySelector(':scope > div > b').textContent, perte: +(r.querySelector('.tag.perte')?.textContent.match(/↻(\d+)/)?.[1] || 0)})));
  verif('liste triée par points répartis à 99, avec l’étiquette « ↻N à 99 »', l[0].perte > 0 && l.every((x, i) => !i || x.perte <= l[i - 1].perte), l.slice(0, 5));
  if (SP) await p.screenshot({path: SP + '/admin-99-liste.png'});
  // tri par une stat : la valeur à Ultime 90, les cartes sans cette stat (gardiens pour le tir) en dernier
  await p.selectOption('[data-tri-stat]', 'tir'); await p.waitForTimeout(200);
  const ts = await p.evaluate(() => [...document.querySelectorAll('#rows .row')].map(r => +(r.querySelector('.tri-v')?.textContent.match(/(\d+)$/)?.[1] ?? -1)));
  const nGB = ts.filter(v => v < 0).length;
  verif(`tri « Par stat… » Tir : du plus haut au plus bas (${ts.slice(0, 3).join(', ')}…), valeur affichée, les ${nGB} sans TIR en dernier`, ts.length > 10 && ts[0] > 0
    && ts.every((v, i) => !i || v <= ts[i - 1]) && ts.slice(ts.length - nGB).every(v => v < 0), ts.slice(0, 8));
  if (SP) await p.screenshot({path: SP + '/admin-tri-stat.png'});
  await p.selectOption('[data-tri-stat]', 'ref'); await p.waitForTimeout(200);
  const tr = await p.evaluate(() => [...document.querySelectorAll('#rows .row')].slice(0, 3).map(r => r.querySelector('.tri-v')?.textContent));
  verif('tri Réflexes : les gardien(ne)s en premier', tr.every(x => /RÉF \d+/.test(x || '')), tr);
  await p.click('[data-tri=perte]'); await p.waitForSelector('#rows .row');
  // l'éditeur de la carte qui perd le plus : la ligne « Ultime 99 max », les stats en rouge, les points perdus
  await p.click('#rows .row'); await p.waitForSelector('.pal-tab .pt-max');
  const e = await p.evaluate(() => { const m = document.querySelector('.pal-tab .pt-max');
    return {rouges: [...m.querySelectorAll('i.au-dela')].map(i => +i.title.match(/\d+/)[0]), bloques: [...m.querySelectorAll('i.au-dela')].map(i => i.textContent),
      recoit: m.querySelectorAll('i.recoit').length, brut: [...m.querySelectorAll('i:not(:last-child)')].reduce((t, i) => t + (i.classList.contains('au-dela') ? +i.title.match(/\d+/)[0] : i.classList.contains('recoit') ? +i.firstChild.textContent - +i.querySelector('small').textContent.slice(1) : +i.textContent), 0), total: +m.querySelector('i:last-child').firstChild.textContent,
      perte: +(m.querySelector('.perte')?.textContent.match(/↻(\d+)/)?.[1] || 0),
      alerte: document.querySelector('#stats .info99')?.textContent || '', titre: document.querySelector('.pal-tab .pt-l.on > span')?.textContent, lignes: document.querySelectorAll('.pal-tab .pt-l:not(.pt-t)').length,
      deborde: document.documentElement.scrollWidth > innerWidth}; });
  const pl = +(e.alerte.match(/Plafond de cette carte : (\d+)/)?.[1] || 0);
  verif(`éditeur : réglage en Ultime seulement (Ultime 90 et Ultime 99 max) ; à 99, stats bloquées au plafond de la carte (${pl}, avant : ${e.rouges.join(', ')}), ${e.perte} points répartis sur les autres (total ${e.total})`,
    e.lignes === 2 && e.titre === 'Ultime 90' && [94, 99].includes(pl) && e.rouges.length > 0 && e.rouges.every(v => v > pl) && e.bloques.every(x => +x === pl) && e.recoit > 0
    && e.total === 480 && e.perte === l[0].perte && e.perte === e.rouges.reduce((t, v) => t + v - pl, 0) && /réparti automatiquement/.test(e.alerte) && !e.deborde, e);
  if (SP) { await p.evaluate(() => document.querySelector('.pal-tab').scrollIntoView({block: 'center'})); await p.screenshot({path: SP + '/admin-99-editeur.png'}); }
  // changer de palier (pour la photo) ne change pas le réglage des stats
  const avant = await p.evaluate(() => document.querySelector('#stats .pts small').textContent);
  await p.click('[data-palier=bronze]'); await p.waitForTimeout(200);
  verif('palier Bronze choisi (photo) : les stats se règlent toujours en Ultime 90', await p.evaluate(() => document.querySelector('#stats .pts small').textContent) === avant && /Ultime 90/.test(avant), avant);
  verif('aucune erreur de page', !erreurs.length, erreurs);
  await b.close(); await web.fermer();
  process.exit(bilan() ? 1 : 0);
})();
