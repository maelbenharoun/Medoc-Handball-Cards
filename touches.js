// Touches et combos du match 7 contre 7 (demande de Maël, 30 nov. 2026 : « 2 boutons rouge et vert ainsi que le joystick, à
// l'instar de Street Fighter » ; il a gardé les 21 combos proposés, « roulette » renommée « demi-tour contact »).
// Une seule liste pour la page « Touches » et, plus tard, pour le moteur du match (match7.js lira les mêmes séquences).
// Séquence : une suite de jetons. Joystick : h, b, g, d (haut = vers le but qu'on attaque, bas = vers son camp), tour, demi, quart,
// cote (gauche ou droite maintenu), vers (vers le porteur ou la passe). Boutons : V (vert), R (rouge), V2 (vert tapé deux fois),
// Vm et Rm (maintenu). « ou » sépare deux façons de faire le même geste.
// id : le nom du geste dans le moteur (événement « geste:<id>:<joueur> » de match7.js). tuto : la situation de son tuto ('att' : j'ai le
// ballon, 'def' : l'adversaire l'a) et role : le poste que j'y joue. pieces : la récompense du tuto réussi (une seule fois ; la même
// valeur est écrite dans supabase/schema.sql, paramètre tutos : les garder identiques). stat : la stat des cartes qui compte.
// avec : qui est sur le terrain pendant le tuto, en plus de mon joueur (demande de Maël, 1er déc. 2026 : « pas un match complet, une
// situation d'entraînement, avec un défenseur ou un gardien que si c'est nécessaire ») : n = mes coéquipiers, a = les adversaires, par
// poste ; 'GB' = le gardien ; 'D' = un défenseur placé juste en face de moi.
const Touches = (() => {
  const LISTE = [
    {groupe: 'Les bases', mouvements: [
      {id: 'courir', avec: {}, nom: 'Courir', tuto: 'att', role: 'DC', pieces: 20, seq: ['joy'], effet: 'Tu diriges le joueur à l’anneau doré : le porteur en attaque, le défenseur du porteur en défense. Près du but, face à un défenseur, tu as 3 pas balle en main (les pastilles) ; ensuite tu dribbles tout seul, et le défenseur peut te prendre le ballon : passe ou tire avant. Seul en contre-attaque, tu dribbles librement.'},
      {id: 'sauter', avec: {}, nom: 'Sauter', tuto: 'att', role: 'DC', pieces: 20, seq: ['V'], effet: 'A : un appui suffit. Maintiens pour charger : plus tu charges, plus tu montes.', stat: 'PHY'},
      {id: 'tirer', avec: {a: ['GB']}, nom: 'Tirer', tuto: 'att', role: 'DC', pieces: 20, seq: ['air', 'tr'], effet: 'En l’air, tu vois par les yeux du tireur, au ralenti : dessine ton tir au doigt, jusqu’au but. Le ballon va où finit le trait ; trait vert au sommet du saut : tir parfait. Prends de l’élan : un tir sans courir part bien moins fort. Un ailier ou un pivot tire en plongeant vers la zone, avec plus d’angle.', stat: 'TIR'},
      {id: 'passer', avec: {n: ['ARG']}, nom: 'Passer', tuto: 'att', role: 'DC', pieces: 20, seq: ['joy', 'R'], effet: 'Stick vers un coéquipier (anneau blanc), puis B.', stat: 'PAS'},
      {id: 'contrer', avec: {n: ['GB'], a: ['DC']}, nom: 'Contrer', tuto: 'def', role: 'DC', pieces: 20, seq: ['V'], effet: 'En défense, le A protège ton but. Quand il arme son tir ou saute : saute bras levés devant lui. Tu es toujours le défenseur du porteur.', stat: 'DÉF'},
    ]},
    {groupe: 'En attaque, au sol', mouvements: [
      {id: 'debordement', avec: {a: ['D']}, nom: 'Débordement', tuto: 'att', role: 'ARG', pieces: 50, seq: ['g', 'd', 'ou', 'd', 'g'], effet: 'Avance, arrête-toi, puis gauche et droite (ou l’inverse) : feinte d’un côté, départ de l’autre, le défenseur en face est pris à contre-pied.', stat: 'VIT'},
      {id: 'demi-tour-contact', avec: {a: ['D']}, nom: 'Demi-tour contact', tuto: 'att', role: 'DC', pieces: 50, seq: ['demi'], effet: 'Près du défenseur, un demi-tour du stick : pivot dos à lui, tu ressors de l’autre côté en protégeant le ballon.', stat: 'PHY'},
      {id: 'feinte-tir', avec: {a: ['D', 'GB']}, nom: 'Feinte de tir', tuto: 'att', role: 'DC', pieces: 50, seq: ['Vm', 'R'], effet: 'Arme ton saut (A tenu) puis annule avec le B : le défenseur saute, le gardien réagit, tu gardes le ballon.', stat: 'MEN'},
      {id: 'feinte-passe', avec: {n: ['ARG'], a: ['D']}, nom: 'Feinte de passe', tuto: 'att', role: 'DC', pieces: 50, seq: ['R', 'opp'], effet: 'B, puis le stick de l’autre côté avant de relâcher : le défenseur le plus proche part sur la fausse passe.', stat: 'PAS'},
      {id: 'tir-appui', avec: {a: ['GB']}, nom: 'Tir en appui', tuto: 'att', role: 'ARG', pieces: 50, seq: ['b', 'b', 'V'], effet: 'Deux coups vers l’arrière puis A : tir sans saut et sans élan, très rapide, moins précis, pour surprendre à 9 m. C’est le seul tir qui ne perd pas de force à l’arrêt.', stat: 'TIR'},
      {id: 'tir-hanche', avec: {a: ['D', 'GB']}, nom: 'Tir à la hanche', tuto: 'att', role: 'DC', pieces: 50, seq: ['air', 'depbas'], effet: 'Commence ton trait en bas, à la hanche de ton joueur : tir sous le bras du contre, impossible à contrer, moins puissant.', stat: 'TIR'},
      {id: 'passe-dos', avec: {n: ['ARG'], a: ['D']}, nom: 'Passe dans le dos', tuto: 'att', role: 'DC', pieces: 50, seq: ['quart', 'R'], effet: 'Un quart de tour du stick, puis B : le défenseur ne peut pas l’intercepter ; elle est plus lente.', stat: 'PAS'},
      {id: 'passe-pivot', avec: {n: ['PIV']}, nom: 'Passe au pivot', tuto: 'att', role: 'DC', pieces: 50, seq: ['b', 'h', 'R'], effet: 'Recule puis avance, et B : passe à rebond au pivot, qui s’engage vers le but.', stat: 'PAS'},
      {id: 'croise', avec: {n: ['ARG', 'ARD']}, nom: 'Croisé', tuto: 'att', role: 'DC', pieces: 50, seq: ['g', 'g', 'R', 'ou', 'd', 'd', 'R'], effet: 'Deux coups vers ton voisin, puis B : tu t’engages vers lui, il passe dans ton dos, remise, et vous échangez vos places. Le défenseur doit choisir.', stat: 'MEN'},
      {id: 'passe-longue', avec: {n: ['AG']}, nom: 'Passe longue', tuto: 'att', role: 'DC', pieces: 50, seq: ['Rm'], effet: 'Maintiens puis relâche : passe de contre-attaque vers le joueur le plus avancé.', stat: 'PAS'},
      {id: 'course', avec: {n: ['PIV']}, nom: 'Lancer un partenaire', tuto: 'att', role: 'DC', pieces: 50, seq: ['depj'], effet: 'Pose ton doigt sur un partenaire sans ballon et dessine sa course : il la suit en sprintant, puis attend au bout. Pour lancer un enclenchement : il arrive lancé, tu lui passes le ballon.', stat: 'VIT'},
    ]},
    {groupe: 'En l’air, après un saut', mouvements: [
      {id: 'roucoulette', avec: {a: ['GB']}, nom: 'Roucoulette', tuto: 'att', role: 'AD', pieces: 50, seq: ['air', 'angle'], effet: 'Dessine un angle droit posé au sol, dans la zone. Tir en vrille : le ballon tourne au rebond et contourne le gardien. Surtout à l’aile.', stat: 'PAS'},
      {id: 'lob', avec: {a: ['GB']}, nom: 'Lob', tuto: 'att', role: 'DC', pieces: 50, seq: ['air', 'courbe'], effet: 'Dessine une courbe qui passe au-dessus de la barre et retombe dans le but. Par-dessus un gardien sorti. Raté s’il est resté sur sa ligne.', stat: 'MEN'},
      {id: 'tir-desaxe', avec: {a: ['D', 'GB']}, nom: 'Tir désaxé', tuto: 'att', role: 'ARD', pieces: 50, seq: ['air', 'crochet'], effet: 'Commence ton trait à côté de ton joueur, du côté libre : le ballon part de là. Tu te penches hors du contre : le ballon passe à côté des bras, avec moins de précision.', stat: 'PHY'},
      {id: 'chabala', avec: {a: ['GB']}, nom: 'Chabala', tuto: 'att', role: 'DC', pieces: 50, seq: ['air', 'tete'], effet: 'Finis ton trait juste au-dessus de la tête du gardien. Tu feintes un tir fort, il se baisse, et le ballon flotte au-dessus de lui : punit un gardien qui plonge trop tôt.', stat: 'MEN'},
      {id: 'kung-fu', avec: {n: ['PIV'], a: ['GB']}, nom: 'Kung-fu', tuto: 'att', role: 'ARG', pieces: 50, seq: ['air', 'R', 'tr'], effet: 'Passe en suspension vers un partenaire qui saute tout seul dans la zone, puis dessine son tir avant qu’il retombe : c’est son tir qui fait le kung-fu.', stat: 'PAS'},
    ]},
    {groupe: 'En défense', mouvements: [
      {id: 'stopper', avec: {a: ['DC']}, nom: 'Neutraliser', tuto: 'def', role: 'DC', pieces: 50, seq: ['pres', 'V'], effet: 'A près du porteur qui dribble (ou fonce-lui dessus) : il arrête son dribble et ne peut plus avancer. Il a 3 secondes pour passer ou tirer. Par-derrière, tu risques 2 minutes. Après un A, tes coéquipiers restent bas, prêts à t’aider.', stat: 'PHY'},
      {id: 'vol-ballon', avec: {a: ['DC']}, nom: 'Harceler', tuto: 'def', role: 'DC', pieces: 50, seq: ['R'], effet: 'Le B sert à récupérer le ballon. B bref près d’un joueur qui dribble : main sur le ballon. Le geste dure presque une seconde : pas de nouvelle tentative avant qu’il soit fini. Une chance sur deux à niveau égal de le récupérer (ta DÉF contre sa PAS) ; raté, il arrête quand même son dribble. Trop loin, ton joueur reste sur place un instant ; s’il ne dribble pas, c’est une faute. Après un B, tes coéquipiers passent en homme à homme.', stat: 'DÉF'},
      {id: 'gener', avec: {a: ['DC']}, nom: 'Gêner', tuto: 'def', role: 'DC', pieces: 50, seq: ['Rm'], effet: 'B tenu devant le porteur : bras écartés, tu interceptes mieux ses passes. Pendant ce temps tes coéquipiers collent les attaquants proches (on ne leur passe plus le ballon) et guettent la passe vers les plus éloignés.', stat: 'DÉF'},
      {id: 'pieger', avec: {n: ['ARG'], a: ['DC']}, nom: 'Piéger', tuto: 'def', role: 'DC', pieces: 50, seq: ['cote', 'R'], effet: 'Côté + B : ton coéquipier le plus proche vient prendre le porteur à deux. S’il arrive pendant que tu le tiens, le ballon est à toi ; sinon son attaquant est libre.', stat: 'MEN'},
      {id: 'interception', avec: {a: ['DC', 'ARG']}, nom: 'Interception', tuto: 'def', role: 'DC', pieces: 50, seq: ['pdt', 'R'], effet: 'Pendant leur passe, pousse le stick vers le ballon et appuie sur B : bras tendu dans la ligne de passe. Il faut récupérer le ballon ; ratée, tu sors de ta position.', stat: 'DÉF'},
      {id: 'contre-un-bras', avec: {a: ['DC']}, nom: 'Contre à un bras', tuto: 'def', role: 'DC', pieces: 50, seq: ['cote', 'V'], effet: 'Côté tenu + A : contre décalé de ce côté, la réponse au tir désaxé.', stat: 'DÉF'},
      {id: 'arreter', avec: {n: ['GB'], a: ['DC'], seul: true}, nom: 'Arrêter (gardien)', tuto: 'def', role: 'DC', pieces: 50, seq: ['parade'], effet: 'Quand ils tirent, tu passes derrière ton but, au ralenti : déplace sa parade au stick (pouce en bas de l’écran), ou dessine-la, de ton gardien jusqu’au ballon. Sa parade (main, bras ou jambe) suit à la vitesse de ses stats.', stat: 'RÉF'},
    ]},
  ];
  const TOUS = LISTE.flatMap(g => g.mouvements), par = id => TOUS.find(m => m.id === id);
  // dessins : une flèche (tournée selon la direction), des arcs pour les tours de joystick
  const FLECHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l7 8.2h-4.4V20h-5.2v-8.3H5z"/></svg>';
  const arc = d => `<svg viewBox="0 0 24 24" aria-hidden="true" class="arc"><path d="${d}"/></svg>`;
  const JETONS = {
    h: ['tj fl', FLECHE, 'haut'], b: ['tj fl bas', FLECHE, 'bas'], g: ['tj fl gau', FLECHE, 'gauche'], d: ['tj fl dro', FLECHE, 'droite'],
    demi: ['tj', arc('M4.5 13a7.5 7.5 0 0 1 15 0M19.5 8.4V13h-4.6') + '<small>demi</small>', 'demi-tour du stick'],
    quart: ['tj', arc('M5 17A9 9 0 0 1 14 8M14 3.4V8H9.4') + '<small>quart</small>', 'quart de tour du stick'],
    cote: ['tj mot', '<span>◀ ▶</span><small>tenu</small>', 'gauche ou droite maintenu'],
    pres: ['tj mot', '<span>⇥</span><small>près de lui</small>', 'tout près du porteur'],
    pdt: ['tj mot', '<span>⤳</span><small>leur passe</small>', 'pendant leur passe, stick vers le ballon'],
    vers: ['tj mot', '<span>➜</span><small>vers lui</small>', 'vers le porteur ou la passe'],
    opp: ['tj mot', '<span>⇄</span><small>autre côté</small>', 'bascule du côté opposé'],
    joy: ['tj mot', '<span>◉</span><small>stick</small>', 'stick'],
    air: ['tj mot', '<span>⤴</span><small>en l’air</small>', 'en l’air'],
    depj: ['tj mot', '<span>●╱</span><small>depuis un partenaire</small>', 'un trait dessiné au doigt depuis un partenaire sans ballon'],
    tr: ['tj mot', '<span>╱</span><small>trait</small>', 'un trait dessiné au doigt jusqu’au but'],
    courbe: ['tj mot', '<span>⌒</span><small>courbe</small>', 'une courbe dessinée par-dessus la barre'],
    angle: ['tj mot', '<span>∟</span><small>angle au sol</small>', 'un angle droit dessiné au sol, dans la zone'],
    depbas: ['tj mot', '<span>╱•</span><small>départ en bas</small>', 'un trait qui commence à la hanche du joueur'],
    crochet: ['tj mot', '<span>•╱</span><small>départ à côté</small>', 'un trait qui commence à côté du joueur'],
    tete: ['tj mot', '<span>╱◠</span><small>au-dessus de sa tête</small>', 'un trait qui finit juste au-dessus de la tête du gardien'],
    parade: ['tj mot', '<span>✋╱</span><small>gardien ➜ ballon</small>', 'un trait dessiné du gardien jusqu’au ballon'],
    // les deux boutons s'appellent A (le vert) et B (le rouge) partout dans le jeu (demande de Maël, 2 déc. 2026) : ni « saut », ni « passe »
    V: ['tb vert', 'A', 'bouton A'], R: ['tb rouge', 'B', 'bouton B'],
    Vm: ['tb vert', 'A<small>tenu</small>', 'bouton A maintenu'], Rm: ['tb rouge', 'B<small>tenu</small>', 'bouton B maintenu'],
  };
  const jeton = j => j === 'ou' ? '<em class="t-ou">ou</em>' : `<i class="${JETONS[j][0]}" role="img" aria-label="${JETONS[j][2]}">${JETONS[j][1]}</i>`;
  const sequence = m => m.seq.map(jeton).join('');
  // faits : les identifiants des tutos déjà réussis ; chaque geste a un bouton qui lance son tuto (data-geste)
  // les tutos se débloquent l'un après l'autre (demande de Maël, 1er déc. 2026), dans l'ordre de la liste : ouvert = déjà réussi, ou le précédent l'est
  const ouvert = (id, faits) => { const i = TOUS.findIndex(m => m.id === id); return i <= 0 || !!faits?.includes(id) || !!faits?.includes(TOUS[i - 1].id); };
  const avant = id => TOUS[TOUS.findIndex(m => m.id === id) - 1];
  const mouvement = (m, faits) => !ouvert(m.id, faits) ? `<li class="tc verrou"><div class="tc-t"><b>${m.nom}</b>${m.stat ? `<span class="tc-stat">${m.stat}</span>` : ''}</div>
    <button type="button" class="tc-jouer" data-geste="${m.id}" disabled>🔒 Réussis d’abord « ${avant(m.id).nom} »</button></li>` : `<li class="tc${faits?.includes(m.id) ? ' fait' : ''}"><div class="tc-t"><b>${m.nom}</b>${m.stat ? `<span class="tc-stat">${m.stat}</span>` : ''}</div>
    <div class="tc-s">${sequence(m)}</div><p>${m.effet}</p>
    <button type="button" class="tc-jouer" data-geste="${m.id}">${faits?.includes(m.id) ? '✓ Réussi · rejouer' : `Faire le tuto · +${m.pieces} pièces`}</button></li>`;
  const html = faits => LISTE.map(g => `<section class="t-groupe"><h2>${g.groupe} <small>${g.mouvements.filter(m => faits?.includes(m.id)).length}/${g.mouvements.length}</small></h2><ul>${g.mouvements.map(m => mouvement(m, faits)).join('')}</ul></section>`).join('');
  // Droitier ou gaucher (demande de Maël, 1er déc. 2026 : « demander si un joueur est droitier ou gaucher pour inverser les commandes ») : gardé sur
  // l'appareil (« mhc-main » : 'D' ou 'G') ; pour un gaucher, les deux boutons passent à gauche (classe main-g sur la page), le joystick à droite.
  const main = () => { try { const v = localStorage.getItem('mhc-main'); return v === 'D' || v === 'G' ? v : null; } catch (e) { return null; } };
  const appliquerMain = () => { if (typeof document !== 'undefined') document.body?.classList.toggle('main-g', main() === 'G'); };
  const reglerMain = v => { try { localStorage.setItem('mhc-main', v === 'G' ? 'G' : 'D'); } catch (e) {} appliquerMain(); };
  // la question, posée une fois avant le premier match ou tuto : renvoie une promesse tenue quand le choix est fait (tout de suite s'il l'est déjà)
  const demanderMain = (toujours = false) => new Promise(ok => {
    if (main() && !toujours) { appliquerMain(); return ok(main()); }
    document.querySelector('.dmd')?.remove();
    const el = document.createElement('div'); el.className = 'dmd dmd-main'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="dmd-b"><p><b>Tu es droitier ou gaucher ?</b><br>Les boutons seront sous ton pouce le plus habile, le stick de l’autre côté. Tu pourras changer plus tard.</p><div class="ed-btns"><button class="btn gold" data-main="G">🤚 Gaucher</button><button class="btn gold" data-main="D">Droitier ✋</button></div></div>';
    el.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('[data-main]'); if (!b) return; reglerMain(b.dataset.main); el.remove(); ok(b.dataset.main); });
    document.body.appendChild(el);
  });
  if (typeof document !== 'undefined') { if (document.body) appliquerMain(); else document.addEventListener('DOMContentLoaded', appliquerMain); }
  // ── Schémas d'attaque (demande de Maël, 4 déc. 2026 : « créer tes propres enchaînements sur 4 raccourcis prédéfinis, comme le croisé ») :
  // 4 raccourcis à l'écran pendant un match, en attaque ; chacun lance d'un toucher les courses de 1 à 4 partenaires (la commande courses
  // de match7.js). Une course = {role, pts: [[x, z], …]} dans le repère d'attaque (x : de −10 à 10, z : distance au but attaqué). Les 4
  // schémas par défaut se modifient dans l'éditeur (editerSchemas) ; ils sont gardés sur l'appareil (« mhc-schemas »).
  const PLACES = {AG: [-8.7, 2.3], ARG: [-5.2, 10.2], DC: [0, 11.3], ARD: [5.2, 10.2], AD: [8.7, 2.3], PIV: [.9, 6.7]};   // = Match7.ATT
  const SCHEMAS = [
    {nom: 'Croisé des arrières', courses: [{role: 'ARG', pts: [[-1.5, 10.6], [1.6, 8.6]]}, {role: 'DC', pts: [[-2.6, 10.8], [-4.6, 8.8]]}]},
    {nom: 'Rentrée de l’ailier', courses: [{role: 'AG', pts: [[-6.3, 5.4], [-3.2, 7]]}, {role: 'ARG', pts: [[-6.6, 8.4]]}]},
    {nom: 'Écran du pivot', courses: [{role: 'PIV', pts: [[3.3, 7.3]]}, {role: 'ARD', pts: [[3.6, 9.4], [1.3, 7.7]]}]},
    {nom: 'Double engagement', courses: [{role: 'ARG', pts: [[-3.8, 7.7]]}, {role: 'ARD', pts: [[3.8, 7.7]]}]}];
  const schemaSur = (x, d) => { const nb = (v, a, b) => Math.max(a, Math.min(b, +v || 0));
    const courses = (x && Array.isArray(x.courses) ? x.courses : []).filter(c => c && PLACES[c.role] && Array.isArray(c.pts) && c.pts.length).slice(0, 4).map(c => ({role: c.role, pts: c.pts.slice(0, 8).map(q => [nb(q && q[0], -9.6, 9.6), nb(q && q[1], 0, 14)])}));
    return {nom: (typeof (x && x.nom) === 'string' ? x.nom.replace(/[<>&"'`]/g, '').trim().slice(0, 22) : '') || d.nom, courses}; };
  const schemas = () => { let l = null; try { l = JSON.parse(localStorage.getItem('mhc-schemas')); } catch (e) {} return SCHEMAS.map((d, i) => Array.isArray(l) && l[i] ? schemaSur(l[i], d) : schemaSur(d, d)); };
  const sauverSchemas = l => { try { localStorage.setItem('mhc-schemas', JSON.stringify(l.map((x, i) => schemaSur(x, SCHEMAS[i])))); } catch (e) {} };
  // l'éditeur : un demi-terrain vu de dessus (le but en haut) ; on pose le doigt sur un joueur et on trace sa course ; un toucher sur un joueur efface la sienne
  function editerSchemas() {
    document.querySelector('.dmd')?.remove();
    const el = document.createElement('div'); el.className = 'dmd sch-ed'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    let L = schemas(), k = 0, trace = null;
    const dessin = () => { const X = L[k];
      el.querySelector('.sch-tabs').innerHTML = L.map((x, i) => `<button type="button" data-sch-tab="${i}"${i === k ? ' class="on"' : ''}>${i + 1}</button>`).join('');
      const nom = el.querySelector('.sch-nom'); if (nom.value !== X.nom) nom.value = X.nom;
      el.querySelector('.sch-courses').innerHTML = X.courses.map(c => `<polyline points="${[PLACES[c.role], ...c.pts].map(q => q.join(',')).join(' ')}"/><circle class="fin" cx="${c.pts[c.pts.length - 1][0]}" cy="${c.pts[c.pts.length - 1][1]}" r=".28"/>`).join('') + (trace ? `<polyline class="cours" points="${[PLACES[trace.role], ...trace.pts].map(q => q.join(',')).join(' ')}"/>` : '');
      el.querySelector('.sch-info').textContent = X.courses.length ? `${X.courses.length} course${X.courses.length > 1 ? 's' : ''} sur 4 · touche un joueur pour effacer la sienne` : 'Pose le doigt sur un joueur et trace sa course'; };
    el.innerHTML = `<div class="dmd-b"><h3>Schémas d’attaque</h3><p>En match, quand tu attaques, les boutons 1 à 4 lancent ces courses d’un toucher. À toi de servir le bon joueur.</p>
      <div class="sch-tabs"></div><input class="sch-nom" maxlength="22" aria-label="Nom du schéma">
      <svg class="sch-terrain" viewBox="-10 -0.6 20 15" aria-label="Demi-terrain : le but est en haut"><rect x="-10" y="0" width="20" height="14.4" class="sol"/><path class="zone" d="M -7.5 0 A 6 6 0 0 0 -1.5 6 L 1.5 6 A 6 6 0 0 0 7.5 0 Z"/><path class="neuf" d="M -9.9 2.9 A 9 9 0 0 0 -1.5 9 L 1.5 9 A 9 9 0 0 0 9.9 2.9"/><rect x="-1.5" y="-.5" width="3" height=".5" class="but"/>
        <g class="sch-courses"></g>${Object.entries(PLACES).map(([r, q]) => `<g class="sch-j" data-role="${r}"><circle cx="${q[0]}" cy="${q[1]}" r=".75"/><text x="${q[0]}" y="${q[1] + .26}">${r}</text></g>`).join('')}</svg>
      <p class="sch-info"></p>
      <div class="ed-btns"><button type="button" class="btn ghost" data-sch-defaut>Par défaut</button><button type="button" class="btn ghost" data-sch-vider>Effacer</button><button type="button" class="btn gold" data-sch-ok>Enregistrer</button></div></div>`;
    const svg = el.querySelector('.sch-terrain'), pt = e => { const r = svg.getBoundingClientRect(); return [Math.round((-10 + (e.clientX - r.left) / r.width * 20) * 10) / 10, Math.round((-.6 + (e.clientY - r.top) / r.height * 15) * 10) / 10]; };
    svg.addEventListener('pointerdown', e => { const p = pt(e); let role = null, dm = 1.6; for (const [r, q] of Object.entries(PLACES)) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < dm) { dm = d; role = r; } }
      if (!role) return; trace = {role, pts: [], id: e.pointerId}; try { svg.setPointerCapture(e.pointerId); } catch (er) {} e.preventDefault(); });
    svg.addEventListener('pointermove', e => { if (!trace || e.pointerId !== trace.id) return; const p = pt(e), d = trace.pts[trace.pts.length - 1] || PLACES[trace.role]; if (Math.hypot(p[0] - d[0], p[1] - d[1]) >= .6) { trace.pts.push([Math.max(-9.6, Math.min(9.6, p[0])), Math.max(0, Math.min(14, p[1]))]); dessin(); } });
    const leve = e => { if (!trace || e.pointerId !== trace.id) return; const X = L[k], T = trace; trace = null; X.courses = X.courses.filter(c => c.role !== T.role);
      if (T.pts.length) { const n = Math.min(6, T.pts.length), pts = []; for (let i = 1; i <= n; i++) pts.push(T.pts[Math.round(i * T.pts.length / n) - 1]); if (X.courses.length < 4) X.courses.push({role: T.role, pts}); }
      dessin(); };
    svg.addEventListener('pointerup', leve); svg.addEventListener('pointercancel', leve);
    el.querySelector('.sch-nom').addEventListener('input', e => { L[k].nom = e.target.value; });
    return new Promise(ok => { el.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.schTab) { k = +b.dataset.schTab; dessin(); } else if ('schDefaut' in b.dataset) { L[k] = schemaSur(SCHEMAS[k], SCHEMAS[k]); dessin(); } else if ('schVider' in b.dataset) { L[k].courses = []; dessin(); }
      else if ('schOk' in b.dataset) { sauverSchemas(L); el.remove(); ok(schemas()); } });
      document.body.appendChild(el); dessin(); });
  }
  // ── Moments (demande de Maël, 4 déc. 2026) : des fins de match à jouer en mode joueur, contre l'ordinateur. cfg = l'état de départ donné à
  // Match7.creer (score, secondes restantes, qui a le ballon, joueurs exclus) ; ok(score) = le moment est réussi ; plus = de combien l'adversaire
  // est plus fort que mon équipe. pieces : la récompense, une seule fois (les mêmes valeurs dans moment_liste(), supabase/schema.sql).
  const MOMENTS = [
    {id: 'derniere-attaque', nom: 'Dernière attaque', but: 'Égalité, 20 secondes, ballon à toi : gagne', pieces: 60, cfg: {score: [6, 6], reste: 20, poss: 0}, ok: s => s[0] > s[1]},
    {id: 'tenir', nom: 'Tenir le score', but: 'Tu mènes d’un but, 30 secondes, ballon à eux : garde la victoire', pieces: 60, cfg: {score: [7, 6], reste: 30, poss: 1}, ok: s => s[0] > s[1]},
    {id: 'hold-up', nom: 'Le hold-up', but: 'Mené d’un but, 30 secondes, ballon à eux : arrache au moins le nul', pieces: 80, cfg: {score: [5, 6], reste: 30, poss: 1}, ok: s => s[0] >= s[1]},
    {id: 'remontada', nom: 'Remontada', but: 'Mené de deux buts, 1 minute, ballon à toi : reviens au moins à égalité', pieces: 80, cfg: {score: [4, 6], reste: 60, poss: 0}, ok: s => s[0] >= s[1]},
    {id: 'inferiorite', nom: 'À six contre sept', but: 'Égalité, 40 secondes, un de tes joueurs est exclu : ne perds pas', pieces: 100, cfg: {score: [6, 6], reste: 40, poss: 1, exclu: [[3, 25]]}, ok: s => s[0] >= s[1]},
    {id: 'finale', nom: 'La finale', but: '0 – 0, 1 minute, contre plus fort que toi : gagne', pieces: 120, plus: 6, cfg: {score: [0, 0], reste: 60, poss: 0}, ok: s => s[0] > s[1]}];
  const momentsHtml = faits => `<ul class="mo-liste">${MOMENTS.map(m => `<li class="mo${faits?.includes(m.id) ? ' fait' : ''}"><b>${m.nom}</b><p>${m.but}</p><button type="button" class="tc-jouer" data-moment="${m.id}">${faits?.includes(m.id) ? '✓ Réussi · rejouer' : `Jouer · +${m.pieces} pièces`}</button></li>`).join('')}</ul>`;
  return {LISTE, TOUS, par, html, sequence, ouvert, main, reglerMain, demanderMain, appliquerMain, SCHEMAS, schemas, sauverSchemas, editerSchemas, MOMENTS, momentsHtml};
})();
if (typeof module !== 'undefined') module.exports = Touches;
