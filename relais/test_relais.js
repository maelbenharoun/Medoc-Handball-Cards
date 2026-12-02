// Essai du relais en local : deux joueurs entrent dans une salle, reçoivent la même graine, s'échangent des commandes.
//   npm run dev   (dans un autre terminal)   puis   node test_relais.js [adresse du relais, sinon ws://127.0.0.1:8799]
const BASE = process.argv[2] || 'ws://127.0.0.1:8799';
let ok = 0, ko = 0;
const verif = (nom, v, d) => { if (v) { ok++; console.log('✓', nom); } else { ko++; console.log('✗', nom, d === undefined ? '' : JSON.stringify(d)); } };
const joueur = (salle, place) => new Promise((oui, non) => { const ws = new WebSocket(`${BASE}/salle/${salle}?place=${place}`), recus = [], attente = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); const i = attente.findIndex(a => a.f(m)); if (i >= 0) attente.splice(i, 1)[0].ok(m); else recus.push(m); };
  ws.onerror = () => non(new Error('connexion refusée'));
  ws.onopen = () => oui({ws, recus, attendre: (f, ms = 3000) => new Promise((o2, n2) => { const i = recus.findIndex(f); if (i >= 0) return o2(recus.splice(i, 1)[0]); const a = {f, ok: o2}; attente.push(a); setTimeout(() => n2(new Error('rien reçu')), ms); })}); });
(async () => {
  const salle = 'essai-' + Math.random().toString(36).slice(2, 10);
  const a = await joueur(salle, 0), sa = await a.attendre(m => m.t === 'salle');
  verif('le premier joueur entre : il est seul dans la salle', sa.place === 0 && sa.present[0] && !sa.present[1], sa);
  const b = await joueur(salle, 1), sb = await b.attendre(m => m.t === 'salle');
  verif('le second entre : les deux sont là', sb.place === 1 && sb.present[0] && sb.present[1], sb);
  const da = await a.attendre(m => m.t === 'depart'), db = await b.attendre(m => m.t === 'depart');
  verif('les deux reçoivent le départ avec la même graine', da.graine === db.graine && da.graine > 0 && da.dans === db.dans, [da, db]);
  a.ws.send(JSON.stringify({t: 'c', n: 12, c: {mx: .5, mz: -1, a: true}}));
  const cb = await b.attendre(m => m.t === 'c');
  verif('une commande du joueur 0 arrive telle quelle au joueur 1', cb.n === 12 && cb.c.mx === .5 && cb.c.a === true, cb);
  b.ws.send(JSON.stringify({t: 'h', n: 120, h: 4215991970}));
  const ha = await a.attendre(m => m.t === 'h');
  verif('et dans l’autre sens (une empreinte)', ha.h === 4215991970, ha);
  verif('un joueur ne reçoit pas ses propres messages', !a.recus.some(m => m.t === 'c') && !b.recus.some(m => m.t === 'h'));
  const t0 = Date.now(); a.ws.send(JSON.stringify({t: 'ping', id: 7})); const pong = await a.attendre(m => m.t === 'pong');
  verif('ping : le relais répond', pong.id === 7 && Date.now() - t0 < 1000, Date.now() - t0);
  const N = 600, t1 = Date.now(); let recu = 0; const fini = new Promise(o => { b.ws.addEventListener('message', e => { if (JSON.parse(e.data).t === 'c' && ++recu === N) o(); }); });
  for (let k = 0; k < N; k++) a.ws.send(JSON.stringify({t: 'c', n: k, c: {mx: k / N}}));
  await Promise.race([fini, new Promise(o => setTimeout(o, 5000))]);
  verif('600 commandes d’affilée (10 secondes de match) : toutes arrivent', recu === N, {recu, ms: Date.now() - t1});
  const trois = await joueur(salle, 0).then(j => new Promise(o => { j.ws.onclose = () => o('fermé'); setTimeout(() => o('accepté'), 800); }), () => 'refusé');
  verif('une place déjà prise est refusée', trois !== 'accepté', trois);
  a.ws.close(); const parti = await b.attendre(m => m.t === 'parti');
  verif('quand un joueur part, l’autre est prévenu', parti.place === 0, parti);
  b.ws.close();
  console.log(`${ok} vérifications réussies, ${ko} échouées`); process.exit(ko ? 1 : 0);
})().catch(e => { console.log('✗ erreur :', e.message); process.exit(1); });
