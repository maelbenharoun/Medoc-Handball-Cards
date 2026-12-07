// Retours du 28 nov. 2026 (demandes de Maël, d'après Rémi et Guilhem) : revente doublée, demandes au club toutes les 4 h, vente expirée
// annoncée, trophées au classement, choix du coach au vrai mélange (jeu des gobelets), match amical (XP ×2, pièces ×0,5, sans blessure
// ni parcours), fusion d'une carte staff au palier choisi, onglet Fusions à gauche et « Masquer les joueurs déjà Ultime ».
// Serveur, puis le jeu à 390 px.   node tests/test_retours_28nov.js [dossier des captures]
const {chromium} = require('playwright');
const FS = require('./fauxsupabase');
const {rpc, rpcJoueur, lignesCatalogue, servir, verifs} = require('./base');
const {verif, bilan} = verifs();
const SP = process.argv[2];
const erreur = (r, motif) => !!r?.erreur && (!motif || r.erreur.includes(motif));

(async () => {
  const web = await servir(8797), sb = await FS.demarrer(), db = sb.db;
  const q = async (sql, p = []) => (await db.query(sql, p)).rows;
  const ad = await sb.creerUtilisateur('mael@test.fr', 'x-admin-123');
  await q("insert into profils (user_id, pseudo, pieces, role) values ($1, 'Mael', 1000, 'admin')", [ad.id]);
  await rpc(db, ad.id, 'admin_publier_cartes', [JSON.stringify(lignesCatalogue()), true]);
  await q(`update parametres set valeurs = valeurs || '{"blessure_chance": 0}'`);
  const al = (await sb.creerUtilisateur('alice@test.fr', 'motdepasse-alice')).id, bo = (await sb.creerUtilisateur('bob@test.fr', 'motdepasse-bob')).id;
  for (const [u, ps] of [[al, 'Alice'], [bo, 'Bob']]) { await rpc(db, u, 'creer_profil', [ps, true]); await rpc(db, u, 'ouvrir_depart'); }
  await q('update profils set pieces = 50000 where user_id in ($1, $2)', [al, bo]);
  const pieces = async u => (await q('select pieces from profils where user_id = $1', [u]))[0].pieces;
  const libres = (await q('select id from cartes c where actif and not legende and not exists (select 1 from exemplaires x where x.carte_id = c.id) order by id')).map(x => x.id);
  const donner = async (u, c, pal = 'bronze', note = 50) => (await q('insert into exemplaires (proprietaire, carte_id, palier, note) values ($1, $2, $3, $4) returning id', [u, c, pal, note]))[0].id;

  // ── 1. réglages
  const P = (await q('select valeurs from parametres'))[0].valeurs;
  verif('revente au jeu doublée (20, 80, 300, 1 200) et demandes au club toutes les 4 h',
    P.vente.bronze === 20 && P.vente.argent === 80 && P.vente.or === 300 && P.vente.ultime === 1200 && P.club_demande_heures === 4, {vente: P.vente, h: P.club_demande_heures});
  let p0 = await pieces(al);
  let r = await rpcJoueur(db, al, 'vendre', [await donner(al, libres[0])]);
  verif('vendre une Bronze au jeu : +20 pièces', !r.erreur && await pieces(al) === p0 + 20, r.erreur);

  // ── 2. vente expirée : la carte revient, le jeu le dit
  const exV = await donner(al, libres[1], 'argent', 66);
  r = await rpcJoueur(db, al, 'marche_vendre', [exV, 300]);
  await rpcJoueur(db, al, 'mes_echanges');   // transferts vus
  await q("update ventes set cree_le = now() - interval '4 days' where exemplaire = $1", [exV]);
  const et = await rpcJoueur(db, al, 'mon_etat');
  verif('mon_etat expire la vente : carte libre, « expirees » = 1, compté dans la pastille des transferts',
    !r.erreur && (await q('select verrou from exemplaires where id = $1', [exV]))[0].verrou === null && et.social.expirees === 1 && et.social.transferts >= 1, et.social);
  r = await rpcJoueur(db, al, 'mes_echanges');
  verif('historique : « Vente expirée », marquée nouvelle ; vue, la pastille s’efface',
    r.historique.some(h => h.type === 'expiree' && h.carte === libres[1] && h.nouveau) && (await rpcJoueur(db, al, 'mon_etat')).social.expirees === 0);

  // ── 3. classement : trophées, et aux Légendes on se départage aux trophées
  await q("update profils set trophees = 420 where user_id = $1", [al]); await q("update profils set trophees = 900 where user_id = $1", [bo]);
  const leg = (await q("select (select count(*) from jsonb_array_elements(valeurs -> 'parcours')) n from parametres"))[0].n;
  await q("update profils set parcours = jsonb_set(coalesce(parcours, '{}'), '{niveau}', to_jsonb($2::int)) where user_id in ($1, $3)", [al, +leg, bo]);
  r = await rpcJoueur(db, al, 'classement_poules');
  const cl = r.joueurs.filter(x => ['Alice', 'Bob'].includes(x.pseudo));
  verif('classement : trophées sur chaque ligne ; aux Légendes, Bob (900 🏆) devant Alice (420 🏆)',
    cl.length === 2 && cl[0].pseudo === 'Bob' && cl[0].trophees === 900 && cl[1].trophees === 420 && cl[0].groupe === 'Légendes', cl);
  await q("update profils set parcours = null, trophees = 0 where user_id in ($1, $2)", [al, bo]);
  await rpcJoueur(db, al, 'mon_etat'); await rpcJoueur(db, bo, 'mon_etat');

  // ── 4. choix du coach : le mélange montré est le vrai
  const suivre = (melange, k) => melange.reduce((pos, m) => m[pos], k);   // place finale de la carte montrée k
  let ok = 0, tours = 0, valides = true;
  for (let t = 0; t < 6; t++) {
    await q("delete from mouvements where user_id = $1 and quoi = 'choix-coach'", [al]);
    r = await rpcJoueur(db, al, 'choix_coach_preparer', ['DC']);
    if (r.erreur) { valides = false; break; }
    const m = r.melange, k = t % 3;
    valides = valides && Array.isArray(m) && m.length >= 14 && m.length <= 18 && m.every(x => JSON.stringify([...x].sort()) === '[0,1,2]' && JSON.stringify(x) !== '[0,1,2]')
      && m.every((x, i) => i === m.length - 1 || JSON.stringify(x) !== JSON.stringify(m[i + 1]) || i === m.length - 2);
    const c = await rpcJoueur(db, al, 'choix_coach_choisir', [suivre(m, k)]);
    tours++; if (!c.erreur && c.carte === k) ok++;
  }
  verif(`choix du coach : 14 à 18 mouvements (permutations des 3 places), et suivre la carte des yeux la donne à coup sûr (${ok}/${tours})`, valides && ok === tours && tours === 6);
  // un choix commencé avant (sans mélange enregistré) reçoit un mélange qui finit sur ses places
  await q("delete from mouvements where user_id = $1 and quoi = 'choix-coach'", [al]);
  await rpcJoueur(db, al, 'choix_coach_preparer', ['PIV']);
  await q("update choix_coach set melange = null, places = '{2,0,1}' where user_id = $1", [al]);
  r = await rpcJoueur(db, al, 'choix_coach_preparer', ['PIV']);
  verif('choix repris sans mélange : un mélange qui mène aux places tirées avant', [0, 1, 2].every(k => [2, 0, 1][suivre(r.melange, k)] === k), r.melange);
  await rpcJoueur(db, al, 'choix_coach_choisir', [0]);

  // ── 5. match amical
  await q(`update parametres set valeurs = valeurs || '{"blessure_chance": 5}'`);   // il y aurait des blessures en championnat
  await q('update profils set matchs = 10 where user_id = $1', [al]);
  const avant = (await q('select parcours, matchs, xp, niveau from profils where user_id = $1', [al]))[0];
  const nRenc = +(await q('select count(*) n from rencontres where user_id = $1', [al]))[0].n;
  p0 = await pieces(al);
  r = await rpcJoueur(db, al, 'match_commencer', ['amical', null, 'duels:06', 'normal', true]);
  const apres = (await q('select parcours, matchs from profils where user_id = $1', [al]))[0];
  const res = r.match?.resultat, g = 0.85 * P.championnat_gain;
  const xpAtt = Math.round(P.pve_xp[res] * g * 2), xpcAtt = Math.round(P.pve_xp_carte[res] * g * 2), pcAtt = Math.round(P.pve_pieces[res] * 1 * g * .5);
  verif(`amical simulé (${res}) : XP ×2 (${r.gains?.xp} = ${xpAtt}, cartes ${r.gains?.xpCarte} = ${xpcAtt}), pièces ×0,5 (${r.gains?.pieces} = ${pcAtt})`,
    !r.erreur && r.type === 'amical' && r.gains.xp === xpAtt && r.gains.xpCarte === xpcAtt && r.gains.pieces === pcAtt && await pieces(al) === p0 + pcAtt, r.erreur || r.gains);
  verif('amical : un match de la réserve, parcours et derniers matchs inchangés, aucune blessure',
    apres.matchs === avant.matchs - 1 && JSON.stringify(apres.parcours) === JSON.stringify(avant.parcours)
    && +(await q('select count(*) n from rencontres where user_id = $1', [al]))[0].n === nRenc
    && !(r.match.evenements || []).some(x => x.ty === 'blessure') && +(await q('select count(*) n from exemplaires where proprietaire = $1 and blessure > 0', [al]))[0].n === 0);
  const fa = (await q("select force_equipe(equipe, 'duels:06') f from profils where user_id = $1", [al]))[0].f;
  r = await rpcJoueur(db, al, 'match_commencer', ['amical', null, 'duels:06', 'normal', false]);
  verif('amical en direct : contre « Équipe d’entraînement » à la force de mon équipe', !r.erreur && r.vue.eux.nom === 'Équipe d’entraînement'
    && Math.abs((await q("select etat from matchs_direct where user_id = $1", [al]))[0].etat.b.note - (fa.att + fa.def) / 2) <= 1, r.erreur || r.vue?.eux);
  await rpcJoueur(db, al, 'match_simuler_fin');
  verif('« amical » sans match en réserve : refusé', (await q('update profils set matchs = 0 where user_id = $1', [al]), erreur(await rpcJoueur(db, al, 'match_commencer', ['amical', null, 'duels:06', 'normal', true]), 'Plus de match')));
  await q('update profils set matchs = 10 where user_id = $1', [al]);
  await q(`update parametres set valeurs = valeurs || '{"blessure_chance": 0}'`);

  // ── 6. staff : fusion au palier choisi
  const st = (await q('select id from staff_catalogue() limit 1'))[0].id;
  await q("insert into staff_cartes (user_id, staff, palier) select $1, $2, p from unnest(array['bronze', 'bronze', 'bronze', 'argent', 'argent', 'argent']) p", [al, st]);
  r = await rpcJoueur(db, al, 'fusionner_staff', [st, 'argent']);
  verif('3 Bronze et 3 Argent : la fusion Argent → Or sans passer par les Bronze', !r.erreur && r.palier === 'or'
    && +(await q("select count(*) n from staff_cartes where user_id = $1 and staff = $2 and palier = 'bronze'", [al, st]))[0].n === 3, r.erreur);
  await q("insert into staff_cartes (user_id, staff, palier) select $1, $2, 'argent' from generate_series(1, 3)", [al, st]);

  // ── 6 bis. échanges entre ami(e)s : une proposition annulée ou refusée ne compte plus dans les 3 du jour (Guilhem)
  await q("insert into amis (de, pour, statut) values ($1, $2, 'accepte')", [al, bo]);
  const libreDe = async u => (await q("select x.id from exemplaires x join cartes c on c.id = x.carte_id where x.proprietaire = $1 and x.verrou is null and not c.legende and x.id::text not in (select value from profils, jsonb_each_text(equipe) where user_id = $1) and x.id::text not in (select value from profils, jsonb_each_text(coalesce(remplacants, '{}')) where user_id = $1) limit 1", [u]))[0].id;
  const exA = await donner(al, libres[8]), exB = await donner(bo, libres[9]);
  for (let i = 0; i < 4; i++) {   // 4 propositions, chacune annulée ou refusée
    r = await rpcJoueur(db, al, 'proposer_echange', ['Bob', exA, exB]);
    if (r.erreur) break;
    const id = r.envoyees?.[0]?.id ?? (await q("select id from echanges where de = $1 and statut = 'ouvert'", [al]))[0].id;
    if (i % 2) await rpcJoueur(db, bo, 'repondre_echange', [id, false]); else await rpcJoueur(db, al, 'annuler_echange', [id]);
  }
  r = await rpcJoueur(db, al, 'mes_amis');
  verif('4 propositions annulées ou refusées : toujours 3 échanges possibles aujourd’hui', !r.erreur && r.restants === 3, r.erreur || r.restants);
  await q("update echanges set statut = 'accepte' where de = $1 and cree_le >= now() - interval '1 hour' and id in (select id from echanges where de = $1 limit 3)", [al]);
  verif('3 acceptées : la 4e est refusée', erreur(await rpcJoueur(db, al, 'proposer_echange', ['Bob', exA, exB]), 'aujourd’hui'));
  await q("delete from echanges where de = $1", [al]);

  // ── 7. le jeu à 390 px
  const b = await chromium.launch();
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: SP ? 2 : 1}); await sb.brancher(ctx);
  await ctx.addInitScript(() => { try { localStorage.setItem('mhc-intro', new Date().toISOString().slice(0, 10)); } catch (er) {} });
  const p = await ctx.newPage(); const erreurs = []; p.on('pageerror', x => erreurs.push(x.message));
  p.on('console', m => m.type() === 'error' && !/status of 40[0-6]/.test(m.text()) && erreurs.push(m.text()));
  await p.goto(web.url); await p.waitForSelector('form[data-form=connexion]');
  await p.fill('[name=email]', 'alice@test.fr'); await p.fill('[name=mdp]', 'motdepasse-alice'); await p.click('button[value=connexion]');
  await p.waitForSelector('.niveau');
  // staff : une fusion par palier possible
  await p.goto(web.url + '#staff'); await p.waitForSelector('.stf');
  const fus = await p.$$eval(`[data-staff-fusion^="${st}:"]`, l => l.map(x => x.dataset.staffFusion.split(':')[1]));
  verif('staff : un bouton de fusion par palier possible (Bronze → Argent et Argent → Or)', JSON.stringify(fus) === '["bronze","argent"]', fus);
  // club : Fusions juste après « Toutes », masquer les joueurs déjà Ultime
  const cU = libres[5], cB = libres[6];
  for (let i = 0; i < 3; i++) { await donner(al, cU, 'bronze'); await donner(al, cB, 'bronze'); }
  await donner(al, cU, 'ultime', 90);
  await p.evaluate(async () => { await Compte.rafraichir(); });
  await p.goto(web.url + '#club'); await p.waitForSelector('.filters [data-filtre]');
  verif('Club : « Fusions » juste après « Toutes »', await p.$$eval('.filters [data-filtre]', l => l.slice(0, 2).map(x => x.dataset.filtre).join()) === 'tous,fusion');
  await p.click('[data-filtre=fusion]'); await p.waitForSelector('[data-act=masquer-ultime]');
  const ids = () => p.$$eval('.grid .card', l => l.map(x => x.dataset.id));
  const avantU = await ids();
  await p.click('[data-act=masquer-ultime]'); await p.waitForTimeout(200);
  const apresU = await ids();
  verif('« Masquer les joueurs déjà Ultime » : le joueur qui a une Ultime disparaît, l’autre reste', avantU.includes(cU) && avantU.includes(cB) && !apresU.includes(cU) && apresU.includes(cB), {avantU, apresU});
  if (SP) await p.screenshot({path: SP + '/r28-fusions.png'});
  // match amical : le bloc du Championnat et la fin
  await p.goto(web.url + '#championnat'); await p.waitForSelector('[data-act=amical]');
  if (SP) { await p.evaluate(() => document.querySelector('.mode.amical').scrollIntoView({block: 'center'})); await p.screenshot({path: SP + '/r28-amical.png'}); }
  await p.click('[data-act=amical-sim]');
  await p.waitForSelector('[data-act=passer]'); await p.click('[data-act=passer]'); await p.waitForSelector('#fin-match .resultat');
  verif('amical simulé : la fin le dit (« Match amical : 2 fois plus d’XP… »)', /Match amical/.test(await p.textContent('#fin-match')));
  await p.click('[data-act=fin-match]');
  // choix du coach : suivre la carte 0 des yeux, la toucher, c'est elle
  await q("delete from mouvements where user_id = $1 and quoi = 'choix-coach'", [al]);
  await p.evaluate(async () => { await Compte.rafraichir(); }); await p.goto(web.url + '#accueil');
  await p.waitForSelector('[data-act=choix-coach]:not([disabled])'); await p.click('[data-act=choix-coach]');
  await p.waitForSelector('.cc.a-toi', {timeout: 30000});
  const i0 = await p.evaluate(() => { const pl = CC.data.melange.reduce((pos, m) => m[pos], 0); return {i: CC.pos.indexOf(pl), coherent: CC.pos[0] === pl}; });
  await p.click(`.cc-c[data-cc="${i0.i}"]`); await p.waitForSelector('.cc-fin:not([hidden])', {timeout: 10000});
  const vu = await p.evaluate(() => ({gagne: document.querySelector('.cc-c.choisi')?.dataset.cc, nom: document.querySelector('.cc-aide').textContent, attendu: PAR_ID[CC.data.cartes[0].carte]?.nom}));
  verif('choix du coach dans le jeu : l’animation suit le serveur, la carte suivie des yeux est celle qu’on gagne', i0.coherent && vu.gagne === '0' && vu.nom.includes(vu.attendu), {i0, vu});
  await p.click('.cc-fin'); await p.waitForFunction(() => !document.querySelector('.cc'), null, {timeout: 5000});
  // échange entre ami(e)s : une grille à la fois, cartes regroupées avec la quantité
  await donner(al, cB, 'bronze', 55);
  await p.evaluate(async () => { await Compte.rafraichir(); route(true); });
  await p.evaluate(() => { const x = document.createElement('button'); x.dataset.proposer = 'Bob'; x.id = 'prop-t'; document.body.appendChild(x); });
  await p.click('#prop-t'); await p.waitForSelector('.ech [data-ech-donne]');
  const e1 = await p.evaluate(id => ({grilles: document.querySelectorAll('.ech .pickgrid').length, titre: document.querySelector('.ech h4').textContent,
    qty: document.querySelector(`.ech [data-ech-donne] .card[data-id="${id}"] .qty`)?.textContent, n: document.querySelectorAll(`.ech [data-ech-donne] .card[data-id="${id}"]`).length}), cB);
  verif('échange, étape 1 : une seule grille (« 1. Choisis ta carte »), le joueur en 4 exemplaires Bronze montré une fois avec ×4', e1.grilles === 1 && /1\. Choisis ta carte/.test(e1.titre) && e1.n === 1 && e1.qty === '×4', e1);
  if (SP) await p.screenshot({path: SP + '/r28-echange-1.png'});
  const noteMin = (await q("select min(note)::int n from exemplaires where proprietaire = $1 and carte_id = $2 and palier = 'bronze'", [al, cB]))[0].n;
  await p.click(`.ech [data-ech-donne] .card[data-id="${cB}"]`);
  await p.waitForSelector('.ech .ech-choix'); await p.waitForSelector('.ech [data-ech-demande]', {timeout: 10000});
  const e2 = await p.evaluate(() => ({grilles: document.querySelectorAll('.ech .pickgrid').length, titre: document.querySelector('.ech h4').textContent, donne: SOC.echange.donne}));
  const noteDonne = (await q('select note from exemplaires where id = $1', [e2.donne]))[0]?.note;
  verif('étape 2 : « Tu donnes … » en haut, puis une seule grille, ses cartes ; la carte donnée est la moins entraînée du groupe', e2.grilles === 1 && /2\. Choisis sa carte/.test(e2.titre) && noteDonne === noteMin, {e2, noteDonne, noteMin});
  await p.click('.ech [data-ech-demande]'); await p.waitForSelector('.ech [data-act=envoyer-echange]:not([disabled])');
  if (SP) await p.screenshot({path: SP + '/r28-echange-2.png'});
  await p.click('.ech [data-act=envoyer-echange]'); await p.waitForFunction(() => !document.querySelector('.ech'), null, {timeout: 10000});
  verif('proposition envoyée avec la carte choisie', (await q("select donne from echanges where de = $1 and statut = 'ouvert'", [al]))[0]?.donne === e2.donne);
  // réponse coupée en route (capture de Rémi, 7 déc. 2026) : jamais le texte brut à l'écran
  { await p.route('**/rpc/mes_amis*', r => r.fulfill({status: 200, contentType: 'application/json', body: '{"amis": [{"id": "d2e46fc8", "xp": 0, "note": 50, "carte": "julie-valentin", ' + '"palier": "bronze", '.repeat(40)}));
    const m = await p.evaluate(() => Compte.mesAmis().then(() => 'ok', e => e.message)); await p.unroute('**/rpc/mes_amis*');
    verif('réponse incomplète : un message court, sans le texte brut', /incomplète/.test(m) && !m.includes('{') && m.length < 200, m.slice(0, 120));
    await p.evaluate(() => toast('x'.repeat(5000))); verif('un message trop long est coupé', (await p.evaluate(() => document.querySelector('#toast').textContent.length)) <= 260); }
  // vendre une carte : regroupées aussi
  await p.evaluate(() => { fermerOverlay(); fenetreVendre(); }); await p.waitForSelector('#mk-vliste [data-mk-choisir]');
  const v = await p.evaluate(id => [...document.querySelectorAll(`#mk-vliste .card[data-id="${id}"]`)].map(c => ({pal: c.className.match(/r-(\w+)/)?.[1], qty: c.querySelector('.qty')?.textContent || '×1'})), cU);
  const nb = (await q("select palier, count(*)::int n from exemplaires where proprietaire = $1 and carte_id = $2 and verrou is null group by palier", [al, cU]));
  verif('« Vendre une carte » : une carte par palier, avec la quantité', v.length === nb.length && nb.every(x => v.some(y => y.qty === (x.n > 1 ? '×' + x.n : '×1'))), {v, nb});
  verif('aucune erreur de page', !erreurs.length, erreurs);
  await b.close(); await web.fermer();
  process.exit(bilan() ? 1 : 0);
})();
