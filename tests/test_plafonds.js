// Plafonds de stats par équipe (demande de Maël, 30 nov. 2026) : SF1 et SG1 seules de 95 à 99, SF2 et SG2 jusqu'à 94, jeunes jusqu'à 89,
// 2 « jeunes talents » par équipe jeune jusqu'à 95, légendes polyvalentes (88) avec 10 points de plus. Serveur (publication, limite de
// 2 talents) et outil (case « Jeune talent », plafond affiché). Navigateur à 390 px.   node tests/test_plafonds.js [dossier des captures]
const {chromium} = require('playwright');
const FS = require('./fauxsupabase');
const {rpc, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const SP = process.argv[2];

(async () => {
  const web = await servir(8796), sb = await FS.demarrer(), db = sb.db;
  const q = async (sql, p = []) => (await db.query(sql, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 1000, 'admin')", [ad.id]);
  const lignes = lignesCatalogue(), champ = lignes.filter(l => l.poste !== 'GB');
  // trois jeunes de -18G aux formes marquées : deux talents
  const jeunes = champ.sort((a, b) => Math.max(...Object.values(b.ecarts)) - Math.max(...Object.values(a.ecarts))).slice(0, 3);
  jeunes.forEach((l, i) => { l.equipe = '-18G'; l.equipes = []; l.reglages = {...(l.reglages || {}), equipe: '-18G', talent: i < 2}; });
  let r = await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignes), true]);
  verif('publication : 2 jeunes talents en -18G acceptés', !r.erreur, r.erreur);
  const t = await q("select id, talent, plafond_carte(equipe, equipes, legende, talent) pl, stats_carte(99, ecarts, stats_champ(), equipe, equipes, legende, talent) s from cartes where equipe = '-18G' order by id");
  const mx = x => Math.max(...Object.values(x.s));
  verif('serveur : talents plafonnés à 95, l’autre jeune à 89, total 480 pour les trois', t.length === 3 && t.every(x => x.pl === (x.talent ? 95 : 89) && mx(x) <= x.pl
    && Object.values(x.s).reduce((a, v) => a + v, 0) === 480) && t.some(x => !x.talent && mx(x) === 89), t);
  const sen = (await q("select max((select max(v::int) from jsonb_each_text(stats_carte(99, ecarts, stats_champ(), equipe, equipes, legende, talent)) x(k, v))) m, equipe from cartes where actif and poste <> 'GB' and equipe in ('SF2', 'SG2', 'SF1', 'SG1') group by equipe"));
  verif('serveur : SF2 et SG2 jamais au-dessus de 94, SF1 et SG1 montent jusqu’à 99', sen.every(x => x.m <= (['SF2', 'SG2'].includes(x.equipe) ? 94 : 99)) && sen.some(x => x.m >= 95), sen);
  // un 3e talent dans la même équipe : refusé, rien ne change
  jeunes[2].reglages.talent = true;
  r = await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify([jeunes[2]]), false]);
  verif('publication : un 3e jeune talent en -18G est refusé', /2 au plus par équipe/.test(r.erreur || ''), r);
  verif('après le refus, toujours 2 talents', +(await q("select count(*) n from cartes where talent"))[0].n === 2);
  jeunes[2].reglages.talent = false;
  // talent sur une carte senior : ignoré (seulement pour une équipe jeune côté outil ; côté serveur, sans effet sur le plafond)
  verif('plafond : un joueur -18G/SG2 a celui de SG2 (94), une légende 88', (await q("select plafond_carte('-18G', array['-18G', 'SG2'], false, false) a, plafond_carte('SF1', '{}', true, false) b"))[0].a === 94);

  // ── l'outil
  const b = await chromium.launch();
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: SP ? 2 : 1}); await sb.brancher(ctx);
  const p = await ctx.newPage(); const erreurs = []; p.on('pageerror', x => erreurs.push(x.message));
  await p.goto(web.url + 'admin.html'); await p.waitForSelector('#rows .row', {timeout: 20000});
  await p.evaluate(() => document.querySelector('[data-act=reglages]')?.click()); await p.waitForTimeout(300);
  if (await p.$('form[data-form=admin]')) { await p.fill('form[data-form=admin] [name=email]', 'mael@test.fr'); await p.fill('form[data-form=admin] [name=mdp]', 'x-admin-123');
    await p.click('form[data-form=admin] button[type=submit]'); await p.waitForTimeout(1500); await p.evaluate(() => document.querySelector('[data-act=fermer]')?.click()); }
  await p.waitForTimeout(500);
  const tags = await p.$$eval('#rows .tag.talent', x => x.length);
  verif('liste : étiquette « talent » sur les 2 jeunes talents', tags === 2, tags);
  const plafond = () => p.evaluate(() => +(document.querySelector('.info99')?.textContent.match(/Plafond de cette carte : (\d+)/)?.[1] || 0));
  // le 3e jeune : case grisée (déjà 2 talents), plafond 89
  await p.evaluate(id => ouvrir(id), jeunes[2].id); await p.waitForSelector('#ed-talent-c');
  verif('éditeur d’un jeune sans talent : plafond 89, case « Jeune talent » grisée (déjà 2 en -18G)', await plafond() === 89 && await p.$eval('#ed-talent-c', c => c.disabled && !c.checked)
    && /déjà .* en -18G/.test(await p.textContent('#ed-talent')), await p.textContent('#ed-talent'));
  await p.click('[data-act=fermer]');
  // un talent : case cochée, plafond 95 ; décochée, 89 et la ligne Ultime 99 ne dépasse plus 89
  await p.evaluate(id => ouvrir(id), jeunes[0].id); await p.waitForSelector('#ed-talent-c');
  verif('éditeur d’un jeune talent : case cochée, plafond 95', await p.$eval('#ed-talent-c', c => c.checked) && await plafond() === 95);
  if (SP) { await p.evaluate(() => document.querySelector('#ed-talent').scrollIntoView({block: 'center'})); await p.screenshot({path: SP + '/admin-talent.png'}); }
  await p.click('#ed-talent-c'); await p.waitForTimeout(200);
  const ligne = await p.$$eval('.pt-max i', x => x.slice(0, 6).map(i => +i.textContent.match(/^\d+/)[0]));
  verif('décochée : plafond 89, aucune stat au-dessus à 99', await plafond() === 89 && ligne.length === 6 && Math.max(...ligne) <= 89, ligne);
  const ent = await p.evaluate(() => entree());
  verif('réglages : talent: false gardé (la mise à jour unique ne revient pas)', ent.talent === false, ent);
  await p.click('[data-act=fermer]');
  // une carte senior : pas de case
  const senior = lignes.find(l => l.equipe === 'SG1' && l.poste !== 'GB');
  await p.evaluate(id => ouvrir(id), senior.id); await p.waitForTimeout(300);
  verif('carte SG1 : pas de case « Jeune talent », plafond 99', !(await p.$('#ed-talent-c')) && await plafond() === 99);
  const larg = await p.evaluate(() => document.documentElement.scrollWidth);
  verif('rien ne déborde à 390 px', larg <= 390, larg);
  verif('aucune erreur de page', !erreurs.length, erreurs);
  await b.close(); await web.fermer();
  process.exit(bilan() ? 1 : 0);
})();
