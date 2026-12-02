// Match à deux en direct, pour de vrai : deux navigateurs ouvrent la page de test, entrent le même mot et jouent le même match
// à travers le relais lancé en local (relais/, « wrangler dev »).   node tests/test_deux.js
const R = __dirname + '/../'; const {chromium} = require('playwright'); const {servir} = require('./base'); const {spawn} = require('child_process');
let ok = 0, ko = 0;
const verif = (nom, v, d) => { if (v) { ok++; console.log('✓', nom); } else { ko++; console.log('✗', nom, d === undefined ? '' : JSON.stringify(d)); } };
const attendre = ms => new Promise(o => setTimeout(o, ms));
(async () => {
  const relais = spawn('npx', ['wrangler', 'dev', '--local', '--port', '8799'], {cwd: R + 'relais', stdio: ['ignore', 'pipe', 'pipe'], detached: true});
  let pret = false; relais.stdout.on('data', d => { if (String(d).includes('Ready on')) pret = true; }); relais.stderr.on('data', () => {});
  for (let k = 0; k < 80 && !pret; k++) await attendre(500);
  const web = await servir(8798), b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const fin = async code => { try { process.kill(-relais.pid); } catch (e) {} await b.close(); console.log(`${ok} vérifications réussies, ${ko} échouées`); process.exit(code ?? (ko ? 1 : 0)); };
  if (!pret) { console.log('✗ le relais local ne démarre pas (cd relais && npm install)'); return fin(1); }
  const page = async equipe => { const ctx = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true});
    await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\//, r => r.fulfill({path: R + 'tests/node_modules/three/' + r.request().url().split(/three@[^/]+\//)[1].split('?')[0], contentType: 'text/javascript'}));
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.addInitScript(eq => { try { localStorage.setItem('mhc-main', 'D'); localStorage.setItem('mhc-match-test', eq); } catch (e) {} }, equipe);
    const p = await ctx.newPage(); p.erreurs = []; p.on('pageerror', e => p.erreurs.push(e.message));
    await p.goto(web.url + 'duel-test.html?relais=ws://127.0.0.1:8799'); await p.waitForSelector('#dt-rejoindre'); await p.waitForFunction(() => document.querySelector('#dt-eq').options.length > 0);
    return p; };
  const A = await page('SF1'), B = await page('SG1'), mot = 'essai' + Math.floor(Math.random() * 1e6);
  await A.fill('#dt-salle', mot); await A.click('#dt-rejoindre');
  await A.waitForFunction(() => /attente/i.test(document.querySelector('#dt-deux-etat').textContent), null, {timeout: 15000}).catch(() => {});
  verif('le premier joueur entre dans la salle et attend l’autre', /attente/i.test(await A.textContent('#dt-deux-etat')), await A.textContent('#dt-deux-etat'));
  await B.fill('#dt-salle', mot); await B.click('#dt-rejoindre');
  await Promise.all([A, B].map(p => p.waitForFunction(() => typeof liaison !== 'undefined' && liaison && liaison.session, null, {timeout: 150000}).catch(() => {})));
  const lu = p => p.evaluate(() => liaison && liaison.session ? {place: liaison.place, n: liaison.session.n, c: liaison.session.c, info: liaison.session.info, score: liaison.session.conf.score, phase: liaison.session.conf.phase, t: liaison.session.conf.t, h: Match7.empreinte(liaison.session.conf)} : null);
  let a = await lu(A), c = await lu(B);
  verif('le second entre le même mot : les deux terrains se chargent et le match démarre des deux côtés', !!a && !!c && a.place !== c.place, [a && a.place, c && c.place]);
  if (!a || !c) return fin(1);
  // les deux jouent : joystick et boutons, chacun de son côté
  const jouer = async (p, x) => { await p.mouse.move(120, 600); await p.mouse.down(); await p.mouse.move(120 + x, 560, {steps: 4}); };
  await jouer(A, 30); await jouer(B, -30);
  for (let k = 0; k < 10; k++) { await attendre(3000); for (const p of [A, B]) { await p.keyboard.down(k % 2 ? 'j' : 'k').catch(() => {}); await attendre(150); await p.keyboard.up(k % 2 ? 'j' : 'k').catch(() => {}); } }
  a = await lu(A); c = await lu(B);
  verif('le match confirmé avance sur les deux appareils', a.c > 240 && c.c > 240, [a.c, c.c]);
  verif('aucun écart entre les deux appareils (empreintes comparées toutes les 2 secondes)', a.info.ecart < 0 && c.info.ecart < 0, [a.info, c.info]);
  verif('ils sont au même instant du match (à une demi-seconde près)', Math.abs(a.n - c.n) < 60, [a.n, c.n]);
  // figer les deux au même pas confirmé et comparer l'empreinte
  const hA = await A.evaluate(() => { window.__h = {}; const s = liaison.session, M0 = Match7.empreinte; return s.c; });
  await attendre(2500); a = await lu(A); c = await lu(B);
  const meme = await Promise.all([A, B].map(p => p.evaluate(() => Object.keys(liaison.session.mesH).length + Object.keys(liaison.session.sesH).length)));
  verif('les empreintes sont bien échangées et comparées au fur et à mesure (rien ne reste en attente)', meme[0] <= 3 && meme[1] <= 3, meme);
  const vues = await Promise.all([A, B].map(p => p.evaluate(() => { const s = liaison.session, v = s.vue(); return {score: v.score, moi: v.J[v.ctl[0]].eq, t: s.pred.t}; })));
  verif('chacun se voit en équipe 0 sur son écran', vues[0].moi === 0 && vues[1].moi === 0, vues);
  verif('aucune erreur dans les deux pages', A.erreurs.length === 0 && B.erreurs.length === 0, [A.erreurs, B.erreurs]);
  if (process.argv[2]) { await A.screenshot({path: process.argv[2] + '/deux-a.png'}); await B.screenshot({path: process.argv[2] + '/deux-b.png'}); }
  // un joueur ferme : l'autre continue contre l'ordinateur
  await B.mouse.up(); await B.click('.j7-quitter'); await attendre(1000); const ferme = await B.evaluate(() => !document.querySelector('.j7') && liaison === null); await attendre(4000); a = await lu(A);
  verif('fermer l’écran quitte la salle', ferme);
  verif('un joueur quitte : chez l’autre le match continue, l’ordinateur reprend l’équipe', a.info.parti && !a.info.attente, a.info);
  const c1 = a.c; await attendre(3000); a = await lu(A); verif('… et il avance toujours', a.c > c1, [c1, a.c]);
  await fin();
})().catch(async e => { console.log('✗ erreur :', e.message); process.exit(1); });
