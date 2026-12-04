// Match à deux joueurs en direct (mode joueur, décisions de Maël du 2 déc. 2026) : la logique d'une partie en ligne, sans affichage ni réseau.
// Chaque appareil calcule le match lui-même (match7.js) et n'échange que ses commandes, numérotées par pas (120 pas par seconde).
//  - mes commandes s'appliquent tout de suite (à RETARD pas près : le temps qu'elles arrivent chez l'autre) ;
//  - celles de l'adversaire sont devinées (ses dernières connues) ; quand les vraies arrivent, le match « confirmé » avance avec elles, et
//    l'image montrée est recalculée depuis ce match confirmé : c'est le retour en arrière des jeux de combat ;
//  - toutes les 2 secondes, les deux appareils comparent l'empreinte de leur match confirmé : s'ils diffèrent, c'est signalé (ecart).
// Le joueur de la place 1 voit le match retourné (vue) : sur son écran aussi, son équipe est l'équipe 0 et attaque vers le haut.
// Utilisable dans Node (tests) : const s = NetJeu.creer({M: Match7, cfg, place, envoyer}) ; s.recevoir(message) ; s.image(dt, commandes).
const NetJeu = (() => {
  const RETARD = 3, GROUPE = 2, ATTENTE = 90, CONTROLE = 240;   // pas : retard de mes commandes (25 ms), envoi par 2 pas, arrêt à 0,75 s sans nouvelles, empreinte toutes les 2 s
  const autre = i => i < 0 ? i : (i + 7) % 14;
  // ce qui reste d'une commande quand on la devine : le joystick et les boutons tenus, pas les gestes d'un instant (tir dessiné, course)
  const tenue = c => c ? {mx: c.mx, mz: c.mz, a: c.a, b: c.b, ax: c.ax, ay: c.ay, gardien: c.gardien, main: c.main, dessin: c.dessin} : c;
  // mes commandes, de mon écran (où je suis toujours l'équipe 0) vers le vrai match : pour la place 1, le terrain est retourné
  function versMatch(c, place) {
    if (!place || !c) return c;
    const r = {...c, mx: -(c.mx || 0), mz: -(c.mz || 0)};
    if (c.main) r.main = {x: -c.main.x, y: c.main.y};
    const course = k => ({i: autre(k.i), pts: k.pts.map(p => ({x: -p.x, z: 40 - p.z}))});
    if (c.course) r.course = course(c.course);
    if (c.courses) r.courses = c.courses.map(course);   // un schéma : plusieurs courses (les changements, eux, se disent par poste : rien à retourner)
    return r;
  }
  // le match vu de la place 1 : équipes échangées, terrain retourné (x → −x, z → 40 − z). Les valeurs données « du point de vue de l'équipe
  // qui attaque » (le tir, la parade) ne changent pas : seule leur équipe change.
  function vue(M, e, place) {
    if (!place) return e;
    const v = M.copier(e), eq = x => x === 0 ? 1 : x === 1 ? 0 : x, pt = p => { if (p) { p.x = -p.x; p.z = 40 - p.z; } };
    v.J = [...v.J.slice(7), ...v.J.slice(0, 7)];
    v.J.forEach((j, i) => { j.i = i; j.eq = eq(j.eq); j.x = -j.x; j.z = 40 - j.z; j.vx = -j.vx; j.vz = -j.vz; j.cap = (j.cap || 0) + Math.PI;
      if (j.plonge && j.plonge.f !== undefined) j.plonge.f = eq(j.plonge.f);
      const m = j.m || {}; if (m.unBras) m.unBras.w = -m.unBras.w; if (m.gene != null) m.gene = autre(m.gene); if (m.dissu) m.dissu.a = autre(m.dissu.a); if (m.guet != null) m.guet = autre(m.guet);
      if (m.course) m.course.pts.forEach(pt); if (m.appel) pt(m.appel); });
    const b = v.b; b.x = -b.x; b.z = 40 - b.z; b.porteur = autre(b.porteur);
    if (b.vol) { if (b.vol.de !== undefined) b.vol.de = autre(b.vol.de); if (b.vol.a !== undefined) b.vol.a = autre(b.vol.a); if (b.vol.x0 !== undefined) { b.vol.x0 = -b.vol.x0; b.vol.z0 = 40 - b.vol.z0; } if (b.vol.pts) b.vol.pts.forEach(pt); }
    if (b.libre && b.libre.f !== undefined) b.libre.f = eq(b.libre.f);
    if (v.tir) { v.tir.f = eq(v.tir.f); v.tir.de = autre(v.tir.de); }
    v.ctl = [autre(v.ctl[1]), autre(v.ctl[0])]; v.score = [v.score[1], v.score[0]]; v.poss = eq(v.poss); if (v.stats) v.stats = [v.stats[1], v.stats[0]];
    if (v.but) { v.but.f = eq(v.but.f); v.but.de = autre(v.but.de); }
    if (v.cele) { v.cele.f = eq(v.cele.f); v.cele.de = autre(v.cele.de); v.cele.v = [v.cele.v[1], v.cele.v[0]]; }
    if (v.banc) v.banc = [v.banc[1], v.banc[0]]; if (v.chg) v.chg = [v.chg[1], v.chg[0]]; if (v.appelT) v.appelT = [v.appelT[1], v.appelT[0]];
    v.ev = [];
    return v;
  }
  // un événement du match, vu de la place 1 : « geste:nom:joueur » et « course:joueur » parlent d'un joueur, les autres d'une équipe
  function evVue(x, place) {
    if (!place) return x;
    const p = x.split(':'), d = p[p.length - 1];
    if (p.length < 2 || !/^\d+$/.test(d)) return x;
    p[p.length - 1] = String(p[0] === 'geste' || p[0] === 'course' || p[0] === 'changement' || p[0] === 'appel' ? autre(+d) : 1 - +d);
    return p.join(':');
  }

  function creer({M, cfg, place, envoyer}) {
    const s = {place, n: 0, c: 0, conf: M.creer(cfg), pred: null, loc: [], dist: [], finDist: Infinity, connu: -1, acc: 0, aEnvoyer: [], ev: [],
      mesH: {}, sesH: {}, info: {retard: 0, attente: false, parti: false, ecart: -1, corrections: 0, avance: 0}, monD: 0, sonD: null, vitesse: 1, derniere: null};
    for (let k = 0; k < RETARD; k++) s.loc[k] = s.dist[k] = {};   // les tout premiers pas : aucune commande, des deux côtés
    const paire = (l, d) => place === 0 ? [l, d] : [d, l];
    const deSon = k => k >= s.finDist ? undefined : s.dist[k] !== undefined ? s.dist[k] : tenue(s.derniere) || {};   // sa commande au pas k : la vraie, sinon devinée
    // le match confirmé avance tant que les commandes des deux joueurs sont connues
    function confirmer() {
      while (s.c < s.n && s.loc[s.c] !== undefined && (s.dist[s.c] !== undefined || s.c >= s.finDist)) {
        M.avancer(s.conf, paire(s.loc[s.c], s.c >= s.finDist ? undefined : s.dist[s.c]));
        for (const x of s.conf.ev.splice(0)) s.ev.push(evVue(x, place));
        s.loc[s.c] = s.dist[s.c] = undefined; s.c++;   // (les tableaux gardent leur longueur : seuls les pas à venir sont lus)
        if (s.c % CONTROLE === 0) { const h = M.empreinte(s.conf); s.mesH[s.c] = h; envoyer({t: 'h', n: s.c, h}); comparer(s.c); }
        if (s.conf.phase === 'fin') break;
      }
    }
    function comparer(k) { if (s.mesH[k] !== undefined && s.sesH[k] !== undefined) { if (s.mesH[k] !== s.sesH[k] && s.info.ecart < 0) s.info.ecart = k; delete s.mesH[k]; delete s.sesH[k]; } }
    s.recevoir = m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'c' && Array.isArray(m.l)) {
        for (let i = 0; i < m.l.length && i < 64; i++) { const k = m.n + i; if (k >= s.c && s.dist[k] === undefined) { s.dist[k] = m.l[i] || {}; if (k > s.connu) { s.connu = k; s.derniere = s.dist[k]; } if (k < s.n) s.info.corrections++; } }
        if (typeof m.a === 'number') s.monD = s.n - m.a;          // de combien je suis en avance sur ce qu'il m'envoie (délai + écart d'horloge)
        if (typeof m.d === 'number') s.sonD = m.d;                // la même mesure, faite chez lui
        if (s.sonD !== null) { const av = (s.monD - s.sonD) / 2; s.info.avance = av; s.vitesse = av > 2 ? .97 : av < -2 ? 1.03 : 1; }   // l'appareil en avance ralentit un peu
      } else if (m.t === 'h') { s.sesH[m.n] = m.h; comparer(m.n); }
      else if (m.t === 'parti') { s.info.parti = true; s.finDist = Math.max(s.connu + 1, RETARD); }   // l'adversaire est parti : l'ordinateur joue son équipe après sa dernière commande reçue (la même règle que le relais)
    };
    // une image : dt secondes de temps réel, mes commandes du moment (vues de mon écran). Renvoie le match à montrer.
    s.image = (dt, cmd) => {
      const mienne = M.propre(versMatch(cmd, place));
      s.acc = Math.min(s.acc + dt * s.vitesse, M.TICK * 12);
      let premier = true;
      while (s.acc >= M.TICK) {
        s.acc -= M.TICK;
        if (s.conf.phase === 'fin') break;
        if (s.n - s.c > ATTENTE && s.c < s.finDist) { s.info.attente = true; s.acc = 0; break; }   // plus de nouvelles de l'adversaire : on attend
        s.info.attente = false;
        const k = s.n + RETARD, c = premier ? mienne : tenue(mienne); premier = false;   // un geste d'un instant (tir, course) ne part qu'une fois
        s.loc[k] = c; s.aEnvoyer.push(c);
        if (s.aEnvoyer.length >= GROUPE) { envoyer({t: 'c', n: k - s.aEnvoyer.length + 1, l: s.aEnvoyer, a: s.n, d: s.monD}); s.aEnvoyer = []; }
        s.n++;
      }
      confirmer();
      // l'image montrée : le match confirmé, avancé jusqu'à maintenant avec mes commandes et celles que je lui devine
      const p = M.copier(s.conf);
      for (let k = s.c; k < s.n && p.phase !== 'fin'; k++) { M.avancer(p, paire(s.loc[k] || {}, deSon(k))); p.ev.length = 0; }
      s.pred = p; s.info.retard = s.n - s.c;
      const v = vue(M, p, place); v.ev = s.ev.splice(0);
      return v;
    };
    s.vue = () => { const v = vue(M, s.pred || s.conf, place); v.ev = s.ev.splice(0); return v; };
    return s;
  }
  // Une partie seul contre l'ordinateur, vérifiée par le relais : le match se joue ici sans attendre personne ; mes commandes partent au
  // relais par paquets d'une demi-seconde (0 = la même qu'au pas d'avant), il rejoue le match et donne le score au serveur du jeu.
  function solo({M, cfg, envoyer}) {
    const LOT = 60, s = {place: 0, solo: true, n: 0, c: 0, conf: M.creer(cfg), pred: null, acc: 0, lot: [], lotN: 0, der: '', info: {retard: 0, attente: false, parti: false, ecart: -1, corrections: 0, avance: 0}};
    const partir = () => { if (!s.lot.length) return; envoyer({t: 'c', n: s.lotN, l: s.lot}); s.lotN += s.lot.length; s.lot = []; };
    s.recevoir = () => {};
    s.image = (dt, cmd) => {
      const mienne = M.propre(cmd); let premier = true;
      s.acc = Math.min(s.acc + dt, M.TICK * 12); s.conf.ev.length = 0;
      while (s.acc >= M.TICK && s.conf.phase !== 'fin') {
        s.acc -= M.TICK;
        const c = premier ? mienne : tenue(mienne), j = JSON.stringify(c); premier = false;
        M.avancer(s.conf, [c, undefined]);
        s.lot.push(j === s.der ? 0 : c); s.der = j; s.n++; s.c = s.n;
        if (s.lot.length >= LOT || s.conf.phase === 'fin') partir();
        if (s.conf.phase === 'fin') envoyer({t: 'h', n: s.n, h: M.empreinte(s.conf)});
      }
      s.pred = s.conf;
      return s.conf;
    };
    s.vue = () => s.conf;
    return s;
  }
  // L'équipe reçue de l'adversaire est une donnée venue d'un autre appareil : on n'en garde que ce que le match attend (6 joueurs de champ
  // et un gardien : rôle, prénom sans balise, numéro, main, stats de 1 à 99).
  const CHAMP = ['tir', 'pas', 'vit', 'def', 'phy', 'men'], GB = ['ref', 'pla', 'rel', 'men', 'phy', 'vit'];
  function equipeSure(E, roles) {
    const texte = (x, d) => (typeof x === 'string' ? x.replace(/[<>&"'`]/g, '').trim().slice(0, 24) : '') || d;
    const stats = (s, cles) => { const r = {}; for (const k of cles) { const v = Math.round(+(s && s[k])); r[k] = v >= 1 ? Math.min(99, v) : 60; } return r; };
    const un = (j, cles, d) => { const n = Math.round(+(j && j.num)); return {nom: texte(j && j.nom, d), num: n >= 1 && n <= 99 ? n : undefined, gaucher: !!(j && j.gaucher), s: stats(j && j.s, cles)}; };
    const l = E && Array.isArray(E.joueurs) ? E.joueurs : [];
    const banc = E && Array.isArray(E.banc) ? roles.map(role => E.banc.find(x => x && x.role === role)).filter(Boolean).map(j => ({role: j.role, ...un(j, CHAMP, 'Joueur')})) : [];
    return {joueurs: roles.map((role, i) => ({role, ...un(l.find(x => x && x.role === role) || l[i], CHAMP, 'Joueur')})), gb: un(E && E.gb, GB, 'Gardien'), ...(banc.length ? {banc} : {})};
  }
  // La liaison d'un match à deux : j'entre dans la salle du relais (relais/relais.js), nous échangeons nos équipes (o.moi = {e, g, nom}),
  // ou o.lui les donne d'avance (défi du jeu : le serveur donne les deux équipes) ; o.ouvrir(L) ouvre le terrain (L.lui = l'équipe adverse, L.net = à donner à match7 : cfg.net), et la partie commence quand les deux
  // terrains sont chargés (la place 0 donne le départ). o.solo : un match seul contre l'ordinateur, vérifié par le relais ; o.seul : si l'adversaire ne vient pas ou part avant le
  // coup d'envoi, le match se joue quand même contre l'ordinateur (salles vérifiées) ; o.fin(m) : le relais
  // a fini de rejouer le match (m.score), ou la liaison est coupée (m.coupe). o.places : les places à essayer ([0, 1] : la première libre). o.dire(texte) : où
  // en est la liaison ; o.abandon() : l'adversaire n'est pas venu, ou la liaison est perdue avant le match. L.fermer() quitte la salle.
  function liaison(o) {
    const dire = o.dire || (() => {}), WS = o.WS || WebSocket; let cours = null, ferme = false;
    const essayer = k => { const place = o.places[k]; dire('Connexion au relais…');
      const ws = new WS(`${o.url}/salle/${o.salle}?place=${place}`), envoyer = m => { try { ws.send(JSON.stringify(m)); } catch (e) {} };
      const L = cours = {ws, place, ouvert: false, graine: 0, lui: null, pretMoi: false, pretLui: false, go: false, session: null, attente: [], lance: null, essai: null,
        fermer: () => { ferme = true; try { ws.close(); } catch (e) {} }};
      const rate = t => { dire(t); if (L.lance) L.lance(null); if (o.abandon) o.abandon(t); };
      L.net = {pret: () => new Promise(ok => { L.lance = ok;
        if (o.solo) { L.session = solo({M: o.M, cfg: {equipes: [o.moi.e, L.lui.e], duree: o.duree, graine: L.graine}, envoyer}); dire('Match en cours.'); return ok(L.session); }
        // l'adversaire n'est jamais venu, ou il est parti pendant le chargement (salle vérifiée) : je joue quand même, l'ordinateur tient son équipe
        L.debuter = () => { if (L.session || ferme) return; L.session = creer({M: o.M, cfg: {equipes: place === 0 ? [o.moi.e, L.lui.e] : [L.lui.e, o.moi.e], duree: o.duree, graine: L.graine}, place, envoyer});
          L.session.recevoir({t: 'parti', place: 1 - place}); dire('Match en cours.'); ok(L.session); };
        if (L.seul) return L.debuter();
        envoyer({t: 'pret'}); L.pretMoi = true;
        const partir = () => { if (L.session || ferme) return;
          L.session = creer({M: o.M, cfg: {equipes: place === 0 ? [o.moi.e, L.lui.e] : [L.lui.e, o.moi.e], duree: o.duree, graine: L.graine}, place, envoyer});   // le vrai match : la place 0 est l'équipe 0
          for (const m of L.attente.splice(0)) L.session.recevoir(m); dire('Match en cours.'); ok(L.session); };
        L.essai = () => { if (L.session || !L.pretMoi || !L.pretLui) return; if (place === 0) { if (!L.go) { L.go = true; envoyer({t: 'go'}); setTimeout(partir, 60); } } else if (L.go) partir(); };
        L.essai(); })};
      ws.onopen = () => { L.ouvert = true; };
      ws.onerror = () => {};
      ws.onclose = () => { if (ferme || cours !== L) return;
        if (!L.ouvert && k + 1 < o.places.length) return essayer(k + 1);   // la place est prise : la suivante
        if (L.session) { L.session.recevoir({t: 'parti', place: 1 - place}); if (o.fin && !L.finie) { L.finie = true; o.fin({coupe: true}); } }   // liaison coupée : le relais finit le match avec l'ordinateur
        else rate(L.ouvert ? 'Connexion perdue.' : 'Salle pleine ou relais injoignable.'); };
      ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (ferme || !m) return;
        if (m.t === 'salle') dire(m.present && m.present[1 - place] ? 'Adversaire trouvé…' : (o.attente || 'En attente de l’autre joueur…'));
        else if (m.t === 'depart') { L.graine = m.graine; if (m.seul) L.seul = true; if (o.lui) { if (!L.lui) { L.lui = o.lui; dire('Adversaire trouvé : chargement du terrain…'); o.ouvrir(L); } } else envoyer({t: 'eq', ...o.moi}); }   // o.lui : l'équipe adverse est déjà connue (donnée par le serveur du jeu), rien à échanger
        else if (m.t === 'eq') { if (!L.lui && !o.lui) { L.lui = {e: equipeSure(m.e, o.M.ROLES), g: m.g === 'F' ? 'F' : 'M', nom: typeof m.nom === 'string' ? m.nom.replace(/[<>&"'`]/g, '').slice(0, 24) : ''}; dire('Adversaire trouvé : chargement du terrain…'); o.ouvrir(L); } }
        else if (m.t === 'fin') { if (o.fin && !L.finie) { L.finie = true; o.fin(m); } }   // le relais a rejoué le match jusqu'au bout et donné le score au serveur du jeu
        else if (m.t === 'pret') { L.pretLui = true; if (L.essai) L.essai(); }
        else if (m.t === 'go') { L.go = true; if (L.essai) L.essai(); }
        else if (m.t === 'parti' && !L.session) { if (o.seul && L.lui) { L.seul = true; if (L.debuter) L.debuter(); } else rate('L’autre joueur est parti.'); }
        else if (L.session) L.session.recevoir(m); else L.attente.push(m); };
      return L; };
    essayer(0);
    return {fermer: () => { if (cours) cours.fermer(); }, get place() { return cours.place; }, get session() { return cours.session; }};
  }
  return {creer, solo, vue, evVue, versMatch, equipeSure, liaison, RETARD, GROUPE, ATTENTE, CONTROLE};
})();
if (typeof module !== 'undefined') module.exports = NetJeu;
