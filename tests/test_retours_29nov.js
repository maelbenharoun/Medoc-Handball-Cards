// Retours du 29 nov. 2026 (Rémi et Guilhem, demandes de Maël) : la pause du récit n'expire plus (un changement après plus de 3 minutes
// dans « Tactique » tombait à la fin de la tranche), la fatigue affichée est celle de la seconde racontée, le préparateur physique
// compte aussi après les matchs, la passe en contre est plus dure (feinte, 0,4 s pour lâcher la passe).
//   node tests/test_retours_29nov.js
const {chromium} = require('playwright');
const FS = require('./fauxsupabase');
const {rpc, rpcJoueur, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();

(async () => {
  const web = await servir(8796), sb = await FS.demarrer(), db = sb.db;
  const q = async (sql, p = []) => (await db.query(sql, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 1000, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  await q(`update parametres set valeurs = valeurs || '{"blessure_chance": 0}'`);
  const al = (await sb.creerUtilisateur('alice@test.fr', 'motdepasse-alice')).id;
  await rpc(db, al, 'creer_profil', ['Alice', true]); await rpc(db, al, 'ouvrir_depart');
  await q('update profils set matchs = 10, pieces = 50000 where user_id = $1', [al]);
  const pris = (await q('select carte_id from exemplaires where proprietaire = $1', [al])).map(x => x.carte_id), rem = {};
  for (const po of ['AG', 'ARG', 'DC', 'ARD', 'AD', 'PIV', 'GB']) {
    const c = (await q('select id from cartes where actif and not legende and poste = $1 and not (id = any($2)) order by id limit 1', [po, pris]))[0].id; pris.push(c);
    rem[po] = (await q("insert into exemplaires (proprietaire, carte_id, palier, note) values ($1, $2, 'bronze', 52) returning id", [al, c]))[0].id;
  }
  const eq = (await q('select equipe from profils where user_id = $1', [al]))[0].equipe;
  await rpcJoueur(db, al, 'aligner_remplacants', [JSON.stringify(eq), JSON.stringify(rem)]);
  const etat = async () => (await q('select etat from matchs_direct where user_id = $1', [al]))[0].etat;
  const P = (await q('select valeurs from parametres'))[0].valeurs;

  // ── 1. la pause du récit n'expire plus
  verif('réglage : match_pause_max_secondes = 0 (pas de limite)', P.match_pause_max_secondes === 0);
  let r = await rpcJoueur(db, al, 'match_commencer', ['championnat', null, 'duels:06', 'normal', false]);
  r = await rpcJoueur(db, al, 'match_bloc', ['duels:06', 'normal', false]);   // 0' → 5'
  r = await rpcJoueur(db, al, 'match_bloc', ['duels:06', 'normal', false]);   // 5' → 10'
  await rpcJoueur(db, al, 'match_pause', [320]);
  // 10 minutes dans « Tactique » (Rémi y restait pour ses captures)
  await q(`update matchs_direct set etat = etat || jsonb_build_object('servi', (etat ->> 'servi')::numeric - 600,
    'pause', (etat -> 'pause') || jsonb_build_object('le', (etat #>> '{pause,le}')::numeric - 600)) where user_id = $1`, [al]);
  r = await rpcJoueur(db, al, 'match_changer', [JSON.stringify(['ARG']), 320]);
  verif(`10 minutes dans le panneau puis un changement : il entre à la seconde affichée (${r.reprise}), pas à la fin de la tranche`, !r.erreur && r.reprise >= 320 && r.reprise <= 330, r.erreur || r.reprise);

  // ── 2. la fatigue de la vue : début de la tranche, fin, et juste avant la mi-temps
  const ef = r.vue.nous.effectif.ARG;
  verif('la vue donne la fatigue au début de la tranche (f0, rf0) et ses bornes (ft)', ef.f0 != null && ef.rf0 != null && Array.isArray(r.vue.nous.ft) && r.vue.nous.ft[1] === 600 && r.vue.nous.ft[0] === 320, {ef, ft: r.vue.nous.ft});
  for (let i = 0; i < 4; i++) r = await rpcJoueur(db, al, 'match_bloc', ['duels:06', 'normal', false]);   // jusqu'à 30'
  const ef6 = r.vue.nous.effectif.ARG;
  verif('à la mi-temps : la fatigue juste avant la pause (f1) est plus forte que celle d’après la récupération (f)', r.vue.bloc === 6 && ef6.f1 != null && ef6.f1 > ef6.f, ef6);
  await rpcJoueur(db, al, 'match_simuler_fin');

  // ── 4. préparateur physique : aussi l'XP des cartes après un match
  await q("insert into staff_cartes (user_id, staff, palier) values ($1, 'prepa', 'bronze')", [al]); await rpcJoueur(db, al, 'choisir_staff', ['prepa']);
  const ex = (await q("select id, xp, note from exemplaires where proprietaire = $1 order by note, id limit 1", [al]))[0];
  await q('update exemplaires set xp = 0 where id = $1', [ex.id]);
  await q('select xp_equipe($1::jsonb, 8)', [JSON.stringify({AG: ex.id})]);
  const x2 = (await q('select xp, note from exemplaires where id = $1', [ex.id]))[0];
  verif(`préparateur physique Bronze (+25 %) : 8 XP de match → 10 XP sur la carte (${x2.xp})`, x2.xp === 10 && x2.note === ex.note, x2);

  // ── 5. passe en contre : feinte et fenêtre de 0,4 s
  const contre = async (info, ent) => {
    await q("update profils set minijeux = '{}' where user_id = $1", [al]);
    const prep = await rpcJoueur(db, al, 'mini_preparer', ['contre']);
    if (info) await q('update mini_attente set info = info || $2::jsonb where user_id = $1', [al, JSON.stringify(info)]);
    return {prep, r: await rpcJoueur(db, al, 'mini_jouer', ['contre', JSON.stringify(ent)])};
  };
  let c = await contre(null, {passe: false, qualite: 0, temps: 0});
  verif('mini_preparer donne la feinte, la bascule et la fenêtre', 'feinte' in c.prep && c.prep.bascule >= c.prep.engage && c.prep.fenetre === 400, c.prep);
  c = await contre({defenseur: 'A', engage: 1000, feinte: false, bascule: 1000, fenetre: 400}, {passe: true, qualite: 1, temps: 1450});
  verif('passe 450 ms après sa sortie (0,4 s au plus) : trop tard', c.r.resultat === 'neutralise', c.r.resultat);
  c = await contre({defenseur: 'A', engage: 1000, feinte: false, bascule: 1000, fenetre: 400}, {passe: true, qualite: 1, temps: 1350});
  verif('passe parfaite 350 ms après sa sortie sur toi : but', c.r.resultat === 'but', c.r.resultat);
  c = await contre({defenseur: 'B', engage: 1000, feinte: true, bascule: 1320, fenetre: 400}, {passe: true, qualite: 1, temps: 1100});
  verif('feinte : il part d’abord sur toi (il ira sur ton partenaire) ; une passe à ce moment passe', c.r.resultat === 'but', c.r.resultat);
  c = await contre({defenseur: 'A', engage: 1000, feinte: true, bascule: 1320, fenetre: 400}, {passe: true, qualite: 1, temps: 1600});
  verif('feinte puis bascule sur toi : la passe juste après la bascule passe (fenêtre comptée depuis la bascule)', c.r.resultat === 'but', c.r.resultat);
  let inter = 0;
  for (let i = 0; i < 12; i++) { c = await contre({defenseur: 'A', engage: 1000, feinte: true, bascule: 1320, fenetre: 400}, {passe: true, qualite: 1, temps: 1100}); if (c.r.resultat === 'interception') inter++; }
  verif(`feinte vers ton partenaire, passe trop tôt : souvent interceptée (${inter}/12)`, inter >= 4, inter);

  // ── jeu : la fatigue affichée suit la seconde racontée
  const b = await chromium.launch(); const ctx = await b.newContext({viewport: {width: 390, height: 844}}); await sb.brancher(ctx);
  const p = await ctx.newPage(); const erreurs = []; p.on('pageerror', x => erreurs.push(x.message));
  await p.goto(web.url); await p.waitForSelector('form[data-form=connexion]');
  const v = await p.evaluate(() => { MD.vue = {nous: {ft: [300, 600]}}; const x = {f: .3, f0: .1, rf: .05, rf0: .15};
    MD.h = 450; const a = [fatigueVue(x, 'f'), fatigueVue(x, 'rf')]; MD.h = 600; a.push(fatigueVue(x, 'f'));
    MD.vue = {nous: {ft: [1500, 1800]}}; MD.h = 1650; a.push(fatigueVue({f: .05, f0: .2, f1: .4}, 'f')); MD.h = 1800; a.push(fatigueVue({f: .05, f0: .2, f1: .4}, 'f'));
    MD.vue = null; return a.map(n => Math.round(n * 1000) / 1000); });
  verif('fatigue à la seconde racontée : à mi-tranche la moitié du chemin, à la fin celle du serveur, à la mi-temps la récupération seulement à 30\'', JSON.stringify(v) === '[0.2,0.1,0.3,0.3,0.05]', v);
  verif('aucune erreur de page', !erreurs.length, erreurs);
  await b.close(); await web.fermer();
  process.exit(bilan() ? 1 : 0);
})();
