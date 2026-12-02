// Relais des matchs à deux joueurs de Médoc Hand Cards (mode joueur, décision de Maël du 2 déc. 2026).
// Chaque téléphone calcule le match lui-même (match7.js) ; ce relais ne fait que passer les commandes d'un joueur à l'autre, sans rien calculer.
// Une salle par match (un « Durable Object »), deux places : 0 et 1. Les adresses IP des joueurs ne sont jamais montrées à l'autre.
//
// Adresse : wss://<relais>/salle/<identifiant>?place=0|1   (identifiant : 8 à 64 lettres, chiffres, tirets)
// Messages (texte JSON) :
//   relais → joueur  {t: 'salle', place, present: [bool, bool]}            à l'arrivée
//                    {t: 'depart', graine, dans}                           les deux sont là : même graine pour les deux, départ dans « dans » ms
//                    {t: 'parti', place}                                   l'autre a quitté la salle
//                    {t: 'pong', id, h}                                    réponse à un ping (h : heure du relais, ms)
//   joueur → relais  {t: 'ping', id}                                       pour mesurer le délai
//   tout autre message est passé tel quel à l'autre joueur (équipe {t: 'eq'}, prêt {t: 'pret'}, départ {t: 'go'}, commandes {t: 'c', …}, empreintes {t: 'h', …}), 6 000 caractères au plus.
// À faire ensuite : entrée réservée aux deux joueurs que la file d'attente du jeu a réunis (jeton signé), commandes gardées pour rejouer le
// match et vérifier le score avant de l'écrire dans le jeu.
import { DurableObject } from 'cloudflare:workers';

const ORIGINES = ['https://maelbenharoun.github.io', 'http://localhost', 'http://127.0.0.1'];   // le site du jeu, et les essais en local
const origineOk = o => !o || ORIGINES.some(x => o === x || o.startsWith(x + ':')) || /^https:\/\/[a-z0-9-]+\.claudeusercontent\.com$/.test(o);   // la page de test privée

export default {
  async fetch(req, env) {
    const u = new URL(req.url), m = u.pathname.match(/^\/salle\/([A-Za-z0-9-]{8,64})$/);
    if (u.pathname === '/') return new Response('Relais des matchs de Médoc Hand Cards.', {headers: {'content-type': 'text/plain; charset=utf-8'}});
    if (!m) return new Response('Adresse inconnue', {status: 404});
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Connexion WebSocket attendue', {status: 426});
    // (phase d'essai : toutes les pages sont acceptées, l'adresse de la page de test privée n'étant pas connue d'avance ; origineOk servira
    //  quand l'entrée d'une salle sera réservée aux deux joueurs réunis par la file d'attente du jeu)
    if (!/^[01]$/.test(u.searchParams.get('place') || '')) return new Response('Place 0 ou 1 attendue', {status: 400});
    return env.SALLES.get(env.SALLES.idFromName(m[1])).fetch(req);
  },
};

export class Salle extends DurableObject {
  async fetch(req) {
    const place = +new URL(req.url).searchParams.get('place');
    if (this.ctx.getWebSockets(String(place)).length) return new Response('Place déjà prise', {status: 409});
    const paire = new WebSocketPair();
    this.ctx.acceptWebSocket(paire[1], [String(place)]);
    const present = [0, 1].map(p => p === place || this.ctx.getWebSockets(String(p)).length > 0);
    paire[1].send(JSON.stringify({t: 'salle', place, present}));
    if (present[0] && present[1]) {   // les deux sont là : la même graine pour les deux, et un départ commun
      const graine = (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483646) + 1;
      await this.ctx.storage.put('depart', {graine, le: Date.now()});
      for (const ws of this.ctx.getWebSockets()) ws.send(JSON.stringify({t: 'depart', graine, dans: 3000}));
    }
    return new Response(null, {status: 101, webSocket: paire[0]});
  }
  webSocketMessage(ws, texte) {
    if (typeof texte !== 'string' || texte.length > 6000) return;
    if (texte.startsWith('{"t":"ping"')) { let id = 0; try { id = JSON.parse(texte).id; } catch (e) {} ws.send(JSON.stringify({t: 'pong', id, h: Date.now()})); return; }
    const place = +this.ctx.getTags(ws)[0];
    for (const autre of this.ctx.getWebSockets(String(1 - place))) autre.send(texte);
  }
  webSocketClose(ws) { this.depart(ws); }
  webSocketError(ws) { this.depart(ws); }
  depart(ws) {
    const place = +this.ctx.getTags(ws)[0];
    try { ws.close(1000, 'fin'); } catch (e) {}
    for (const autre of this.ctx.getWebSockets(String(1 - place))) { try { autre.send(JSON.stringify({t: 'parti', place})); } catch (e) {} }
  }
}
