// Répartition automatique (demande de Maël, 30 nov. 2026) : une stat qui dépasserait 99 s'arrête à 99 et le surplus va aux autres stats,
// à l'identique dans le jeu (statsNote) et sur le serveur (stats_note) ; et le menu de tri du choix d'un joueur (note générale, équipe,
// chaque stat du poste). Navigateur à 390 px.   node tests/test_repartition_tri.js [dossier des captures]
const {chromium} = require('playwright');
const FS = require('./fauxsupabase');
const {rpc, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const SP = process.argv[2];

(async () => {
  const web = await servir(8794), sb = await FS.demarrer(), db = sb.db;
  const q = async (sql, p = []) => (await db.query(sql, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 1000, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  // ── serveur : un profil extrême à 99
  const ext = {tir: 30, pas: 20, def: -20, men: -10, phy: -10, vit: -10};
  const srv = (await q("select stats_note(99, $1::jsonb, stats_champ()) s", [JSON.stringify(ext)]))[0].s;
  const tot = Object.values(srv).reduce((t, v) => t + v, 0);
  verif(`serveur : TIR et PAS bloqués à 99, le surplus réparti sur les 4 autres, total ${tot} (480 à 99)`, srv.tir === 99 && srv.pas === 99 && Math.abs(tot - 480) <= 2 && srv.def > Math.round(80 * (1 - 20 / 40)), srv);
  // la répartition garde le total d'avant le blocage (à 3 points près, les arrondis) : plus aucun point perdu
  const r = await q(`select count(*) filter (where abs((select sum(v::int) from jsonb_each_text(stats_note(n, c.ecarts, stats_champ())) x(k, v))
      - (select sum((40 + (n - 50) * 40 / 49.0) * (1 + coalesce((c.ecarts ->> k)::numeric, 0) / 40)) from unnest(stats_champ()) k)) > 3) n,
    count(*) filter (where (select max(v::int) from jsonb_each_text(stats_note(n, c.ecarts, stats_champ())) x(k, v)) = 99) bloques, count(*) tout
    from cartes c, generate_series(90, 99) n where c.actif and not c.legende and c.poste <> 'GB'`);
  verif(`serveur : de 90 à 99, aucune carte ne perd de points (${r[0].bloques} cartes-notes avec une stat à 99 sur ${r[0].tout})`, +r[0].n === 0 && +r[0].bloques > 0, r[0]);
  // ── jeu
  const al = await sb.creerUtilisateur('alice@test.fr', 'motdepasse-alice');
  await rpc(db, al.id, 'creer_profil', ['Alice', true]); await rpc(db, al.id, 'ouvrir_depart');
  const dcs = (await q("select id from cartes where actif and not legende and 'DC' = any(postes) order by id limit 6")).map(x => x.id);
  for (const [i, c] of dcs.entries()) await q("insert into exemplaires (proprietaire, carte_id, palier, note) values ($1, $2, $3, $4)", [al.id, c, i % 2 ? 'or' : 'ultime', i % 2 ? 80 : 95]);
  const b = await chromium.launch();
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: SP ? 2 : 1}); await sb.brancher(ctx);
  await ctx.addInitScript(() => { try { localStorage.setItem('mhc-intro', new Date().toISOString().slice(0, 10)); } catch (er) {} });
  const p = await ctx.newPage(); const erreurs = []; p.on('pageerror', x => erreurs.push(x.message));
  await p.goto(web.url); await p.waitForSelector('form[data-form=connexion]');
  await p.fill('[name=email]', 'alice@test.fr'); await p.fill('[name=mdp]', 'motdepasse-alice'); await p.click('button[value=connexion]');
  await p.waitForSelector('.niveau');
  const cli = await p.evaluate(e => statsNote(99, e, null), ext);
  verif('le jeu calcule exactement les mêmes stats que le serveur', JSON.stringify(Object.keys(srv).sort().map(k => srv[k])) === JSON.stringify(Object.keys(cli).sort().map(k => cli[k])), {srv, cli});
  // ── le menu de tri au choix d'un joueur
  await p.goto(web.url + '#equipe'); await p.waitForSelector('.slot[data-slot=DC]');
  await p.click('.slot[data-slot=DC]'); await p.waitForSelector('[data-tri-choix]');
  const opts = await p.$$eval('[data-tri-choix] option', o => o.map(x => x.textContent));
  verif('menu « Trier par » : Note générale, Équipe et les 6 stats', opts.join() === 'Note générale,Équipe,Tir,Passes,Défense,Mental,Physique,Vitesse', opts);
  const ordre = () => p.evaluate(() => [...document.querySelectorAll('#pick-liste [data-choix]')].map(b => { const c = vue(exParId(b.dataset.choix)); return {n: noteAuPoste(c, 'DC'), eq: c.equipe, tir: statsPoste(c, 'DC').tir}; }));
  let o = await ordre();
  verif('par défaut : par note générale (note au poste), de la plus haute à la plus basse', o.length >= 4 && o.every((x, i) => !i || x.n <= o[i - 1].n), o.map(x => x.n));
  await p.selectOption('[data-tri-choix]', 'tir'); await p.waitForTimeout(150);
  o = await ordre();
  verif('tri par Tir : les joueurs rangés selon leur TIR à ce poste, la valeur affichée', o.every((x, i) => !i || x.tir <= o[i - 1].tir) && /Tir|TIR/.test(await p.textContent('#pick-liste .tri-v')), o.map(x => x.tir));
  if (SP) await p.screenshot({path: SP + '/tri-choix.png'});
  await p.selectOption('[data-tri-choix]', 'equipe'); await p.waitForTimeout(150);
  o = await ordre();
  verif('tri par Équipe : regroupés par équipe', o.every((x, i) => !i || x.eq.localeCompare(o[i - 1].eq, 'fr') >= 0), o.map(x => x.eq));
  await p.click('[data-act=fermer]');
  await p.click('.banc-s[data-banc=DC]'); await p.waitForSelector('[data-banc-liste]');
  verif('le choix du remplaçant garde le tri choisi (Équipe), gardé dans le téléphone', await p.$eval('[data-tri-choix]', s => s.value) === 'equipe' && await p.evaluate(() => localStorage.getItem('mhc-tri-choix')) === 'equipe');
  verif('aucune erreur de page', !erreurs.length, erreurs);
  await b.close(); await web.fermer();
  process.exit(bilan() ? 1 : 0);
})();
