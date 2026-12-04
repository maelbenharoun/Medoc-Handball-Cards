// Relais des matchs à deux joueurs de Médoc Hand Cards (mode joueur, décision de Maël du 2 déc. 2026).
// Chaque téléphone calcule le match lui-même (match7.js) ; ce relais passe les commandes d'un joueur à l'autre.
// Une salle par match (un « Durable Object »), deux places : 0 et 1. Les adresses IP des joueurs ne sont jamais montrées à l'autre.
//
// Adresse : wss://<relais>/salle/<identifiant>?place=0|1   (identifiant : 8 à 64 lettres, chiffres, tirets)
// Messages (texte JSON) :
//   relais → joueur  {t: 'salle', place, present: [bool, bool]}            à l'arrivée
//                    {t: 'depart', graine, dans}                           les deux sont là : même graine pour les deux, départ dans « dans » ms
//                    {t: 'parti', place}                                   l'autre a quitté la salle
//                    {t: 'pong', id, h}                                    réponse à un ping (h : heure du relais, ms)
//                    {t: 'fin', score, ok}                                 salle vérifiée : le match est rejoué jusqu'au bout, score donné au jeu
//   joueur → relais  {t: 'ping', id}                                       pour mesurer le délai
//   tout autre message est passé tel quel à l'autre joueur (équipe {t: 'eq'}, prêt {t: 'pret'}, départ {t: 'go'}, commandes {t: 'c', …}, empreintes {t: 'h', …}), 6 000 caractères au plus.
//
// Salles vérifiées (identifiant « m-<identifiant du match> », les matchs du jeu : championnat, amical, Classé, défis) : le relais demande au
// serveur du jeu les deux équipes, la graine et la durée (relais_config), rejoue le match avec les commandes qu'il reçoit (les mêmes règles
// que les téléphones : ../match7.js) et donne lui-même le score au serveur du jeu (relais_resultat). Les téléphones n'envoient jamais de
// score. Un joueur qui part, ou qui n'envoie plus rien pendant 20 s, est remplacé par l'ordinateur jusqu'à la fin : quitter ne change pas
// le résultat en sa faveur. Réglages (wrangler.toml, [vars]) : SUPABASE_URL et SUPABASE_CLE (l'adresse et la clé publique du jeu, celles
// de config.js) ; secret : CLE_JEU (la même valeur que la ligne de la table relais_cle du jeu ; jamais dans le dépôt).
import { DurableObject } from 'cloudflare:workers';
import Match7 from '../match7.js';

const DEBUT_DUO = 3;         // à deux, les commandes commencent au pas 3 (RETARD de netjeu.js) ; avant : aucune commande
const SILENCE = 20000;       // ms sans commande d'un joueur : l'ordinateur le remplace (90 s tant qu'il n'a rien envoyé : son terrain charge)
const ABSENT = 25000;        // ms : à deux, un joueur seul dans la salle joue contre l'ordinateur si l'autre n'est pas venu
const tenue = c => c ? {mx: c.mx, mz: c.mz, a: c.a, b: c.b, ax: c.ax, ay: c.ay, gardien: c.gardien, main: c.main, dessin: c.dessin} : c;

export default {
  async fetch(req, env) {
    const u = new URL(req.url), m = u.pathname.match(/^\/salle\/([A-Za-z0-9-]{8,64})$/);
    if (u.pathname === '/') return new Response('Relais des matchs de Médoc Hand Cards.', {headers: {'content-type': 'text/plain; charset=utf-8'}});
    // /etat : le relais joint-il le serveur du jeu, et sa clé est-elle la bonne ? (il demande un match qui n'existe pas : « Match inconnu »
    // = la clé est acceptée ; « Relais refusé » = mauvaise clé ou clé absente). Ne montre aucune valeur.
    if (u.pathname === '/etat') {
      if (!env.SUPABASE_URL || !env.CLE_JEU) return Response.json({jeu: false, cle: false, detail: 'secret CLE_JEU absent'});
      try {
        const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/relais_config`, {method: 'POST', headers: {'content-type': 'application/json', apikey: env.SUPABASE_CLE || '', authorization: 'Bearer ' + (env.SUPABASE_CLE || '')},
          body: JSON.stringify({p_cle: env.CLE_JEU, p_salle: '00000000-0000-4000-8000-000000000000'})});
        const j = await r.json().catch(() => null), t = String(j && j.message || '');
        return Response.json({jeu: /Relais refusé|Match inconnu/.test(t), cle: /Match inconnu/.test(t), detail: t.slice(0, 80) || 'réponse ' + r.status});
      } catch (e) { return Response.json({jeu: false, cle: false, detail: 'serveur du jeu injoignable'}); }
    }
    if (!m) return new Response('Adresse inconnue', {status: 404});
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Connexion WebSocket attendue', {status: 426});
    if (!/^[01]$/.test(u.searchParams.get('place') || '')) return new Response('Place 0 ou 1 attendue', {status: 400});
    return env.SALLES.get(env.SALLES.idFromName(m[1])).fetch(req);
  },
};

export class Salle extends DurableObject {
  // le serveur du jeu, appelé avec la clé secrète du relais
  async jeu(fonction, params) {
    const E = this.env; if (!E.SUPABASE_URL || !E.CLE_JEU) return {erreur: 'relais non réglé'};
    try {
      const r = await fetch(`${E.SUPABASE_URL}/rest/v1/rpc/${fonction}`, {method: 'POST', headers: {'content-type': 'application/json', apikey: E.SUPABASE_CLE || '', authorization: 'Bearer ' + (E.SUPABASE_CLE || '')},
        body: JSON.stringify({p_cle: E.CLE_JEU, ...params})});
      const j = await r.json().catch(() => null);
      return r.ok ? (j || {}) : {erreur: (j && j.message) || 'refus ' + r.status};
    } catch (e) { return {erreur: String(e && e.message || e)}; }
  }
  // la configuration d'une salle vérifiée : demandée une fois au serveur du jeu, gardée dans la salle
  async config(salle) {
    if (this.cfg !== undefined) return this.cfg;
    const m = /^m-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(salle);
    if (!m) return this.cfg = null;
    let c = await this.ctx.storage.get('cfg');
    if (!c) {
      c = await this.jeu('relais_config', {p_salle: m[1]});
      if (!c || c.erreur || !Array.isArray(c.equipes)) return this.cfg = false;
      c = {id: m[1], solo: !!c.solo, equipes: c.equipes, graine: c.graine, duree: c.duree};
      await this.ctx.storage.put('cfg', c);
    }
    return this.cfg = c;
  }
  async fetch(req) {
    const u = new URL(req.url), place = +u.searchParams.get('place'), cfg = await this.config(u.pathname.split('/').pop());
    if (cfg === false) return new Response('Match inconnu', {status: 403});
    if (cfg && (cfg.solo && place !== 0 || await this.ctx.storage.get('fini') || this.fini || await this.ctx.storage.get('lance'))) return new Response('Match fini ou commencé', {status: 403});
    if (this.ctx.getWebSockets(String(place)).length) return new Response('Place déjà prise', {status: 409});
    const paire = new WebSocketPair();
    this.ctx.acceptWebSocket(paire[1], [String(place)]);
    const present = [0, 1].map(p => p === place || this.ctx.getWebSockets(String(p)).length > 0);
    paire[1].send(JSON.stringify({t: 'salle', place, present}));
    if (cfg && cfg.solo) paire[1].send(JSON.stringify({t: 'depart', graine: cfg.graine, dans: 0}));
    else if (present[0] && present[1]) {   // les deux sont là : la même graine pour les deux, et un départ commun
      const graine = cfg ? cfg.graine : (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483646) + 1;
      for (const ws of this.ctx.getWebSockets()) ws.send(JSON.stringify({t: 'depart', graine, dans: 3000}));
      if (cfg) await this.ctx.storage.put('depart', true);
    } else if (cfg) await this.ctx.storage.setAlarm(Date.now() + ABSENT);   // à deux, seul dans la salle : on attend l'autre un moment
    return new Response(null, {status: 101, webSocket: paire[0]});
  }
  // à deux, l'autre joueur n'est pas venu : celui qui est là joue contre l'ordinateur (qui tient l'équipe de l'absent dès le début)
  async alarm() {
    const cfg = this.cfg === undefined ? await this.config('m-' + ((await this.ctx.storage.get('cfg')) || {}).id) : this.cfg;
    if (!cfg || cfg.solo || this.fini || await this.ctx.storage.get('depart')) return;
    const la = this.ctx.getWebSockets(); if (la.length !== 1) return;
    await this.ctx.storage.put('depart', true);
    const s = await this.match(); if (!s) return;
    s.fin[1 - +this.ctx.getTags(la[0])[0]] = DEBUT_DUO;
    la[0].send(JSON.stringify({t: 'depart', graine: cfg.graine, dans: 0, seul: true}));
  }
  // le match rejoué par le relais (salle vérifiée) : en mémoire tant que le match dure
  async match() {
    if (this.sim || this.fini) return this.sim || null;
    const cfg = this.cfg === undefined ? await this.config('m-' + ((await this.ctx.storage.get('cfg')) || {}).id) : this.cfg;
    if (!cfg) return null;
    if (await this.ctx.storage.get('lance')) return null;   // le match avait commencé et la salle a perdu sa mémoire : pas de score (le jeu a son secours)
    await this.ctx.storage.put('lance', true);
    const debut = cfg.solo ? 0 : DEBUT_DUO, vide = () => { const l = []; for (let k = 0; k < debut; k++) l.push({}); return l; };
    this.sim = {e: Match7.creer({equipes: cfg.equipes, duree: cfg.duree, graine: cfg.graine}), c: 0, cmd: [vide(), vide()], suite: [debut, debut],
      fin: [Infinity, cfg.solo ? 0 : Infinity], der: [null, null], vu: [Date.now(), Date.now()], venu: [false, false], h: null};
    // tant que le match dure, la salle reste en mémoire ; un joueur qui n'envoie plus rien est remplacé par l'ordinateur
    this.veille = setInterval(() => { const s = this.sim; if (!s || this.fini) return clearInterval(this.veille);
      const t = Date.now(); let change = false;
      for (const p of [0, 1]) if (s.fin[p] === Infinity && t - s.vu[p] > (s.venu[p] ? SILENCE : 90000)) { s.fin[p] = s.suite[p]; change = true; for (const ws of this.ctx.getWebSockets(String(p))) { try { ws.close(1000, 'silence'); } catch (e) {} } }
      if (change) this.avancer(); }, 5000);
    return this.sim;
  }
  // les commandes d'un joueur, à la suite de celles déjà reçues ; renvoie la liste nettoyée (celle que le match joue)
  recues(s, place, m) {
    if (s.fin[place] !== Infinity || m.n !== s.suite[place] || !Array.isArray(m.l) || m.l.length > 600) return null;
    const l = [];
    for (const x of m.l) { const c = x === 0 && s.der[place] ? tenue(s.der[place]) : Match7.propre(x); s.cmd[place][s.suite[place]++] = c; s.der[place] = c; l.push(c); }
    s.vu[place] = Date.now(); s.venu[place] = true;
    return l;
  }
  async avancer() {
    const s = this.sim; if (!s || this.fini) return;
    const pret = p => s.c >= s.fin[p] || s.cmd[p][s.c] !== undefined;
    while (s.e.phase !== 'fin' && pret(0) && pret(1)) {
      Match7.avancer(s.e, [s.c >= s.fin[0] ? undefined : s.cmd[0][s.c], s.c >= s.fin[1] ? undefined : s.cmd[1][s.c]]);
      s.e.ev.length = 0; s.cmd[0][s.c] = s.cmd[1][s.c] = undefined; s.c++;
    }
    if (s.e.phase === 'fin') await this.terminer();
  }
  async terminer() {
    if (this.fini) return; this.fini = true; clearInterval(this.veille);
    const s = this.sim, score = [s.e.score[0], s.e.score[1]];
    await this.ctx.storage.put('fini', true);
    // avec le score, ce qu'a fait chaque joueur (buts, tirs, passes décisives, ballons récupérés, arrêts), par carte : pour les évolutions des cartes
    const stats = Match7.bilan(s.e).map(l => l.filter(x => typeof x.c === 'string').map(x => ({c: x.c, b: x.b, t: x.t, p: x.p, i: x.i, a: x.a})));
    let r = await this.jeu('relais_resultat', {p_salle: this.cfg.id, p_a: score[0], p_b: score[1], p_stats: stats});
    if (r.erreur) r = await this.jeu('relais_resultat', {p_salle: this.cfg.id, p_a: score[0], p_b: score[1]});   // second essai sans le bilan : marche aussi avec un serveur qui n'a pas encore p_stats
    const texte = JSON.stringify({t: 'fin', score, ok: !r.erreur, n: s.c, h: Match7.empreinte(s.e), ecart: s.h != null && s.h !== Match7.empreinte(s.e)});
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(texte); } catch (e) {} }
    this.sim = null;
  }
  async webSocketMessage(ws, texte) {
    if (typeof texte !== 'string' || texte.length > 60000) return;
    if (texte.startsWith('{"t":"ping"')) { let id = 0; try { id = JSON.parse(texte).id; } catch (e) {} ws.send(JSON.stringify({t: 'pong', id, h: Date.now()})); return; }
    const place = +this.ctx.getTags(ws)[0];
    const cfg = this.cfg === undefined ? await this.config('m-' + ((await this.ctx.storage.get('cfg')) || {}).id) : this.cfg;
    if (cfg) {   // salle vérifiée : les commandes sont nettoyées, jouées ici, puis passées à l'autre joueur
      let m; try { m = JSON.parse(texte); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'c') {
        const s = await this.match(); if (!s) return;
        const l = this.recues(s, place, m); if (!l) return;
        if (!cfg.solo) { const t = JSON.stringify({t: 'c', n: m.n, l, a: m.a, d: m.d}); for (const autre of this.ctx.getWebSockets(String(1 - place))) autre.send(t); }
        return this.avancer();
      }
      if (m.t === 'h' && cfg.solo && this.sim) { this.sim.h = m.h; return; }
      if (m.t === 'fin' || m.t === 'depart' || m.t === 'salle' || m.t === 'parti' || m.t === 'eq') return;   // ces messages ne viennent que du relais
    } else if (texte.length > 6000) return;
    for (const autre of this.ctx.getWebSockets(String(1 - place))) autre.send(texte);
  }
  webSocketClose(ws) { return this.depart(ws); }
  webSocketError(ws) { return this.depart(ws); }
  async depart(ws) {
    const place = +this.ctx.getTags(ws)[0];
    try { ws.close(1000, 'fin'); } catch (e) {}
    for (const autre of this.ctx.getWebSockets(String(1 - place))) { try { autre.send(JSON.stringify({t: 'parti', place})); } catch (e) {} }
    // salle vérifiée : l'ordinateur reprend l'équipe de celui qui part, à partir de sa dernière commande reçue ; le match va au bout
    const cfg = this.cfg === undefined ? await this.config('m-' + ((await this.ctx.storage.get('cfg')) || {}).id) : this.cfg;
    if (!cfg || this.fini) return;
    const s = await this.match(); if (!s) return;
    if (s.fin[place] === Infinity) s.fin[place] = s.suite[place];
    return this.avancer();
  }
}
