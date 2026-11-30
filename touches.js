// Touches et combos du match 7 contre 7 (demande de Maël, 30 nov. 2026 : « 2 boutons rouge et vert ainsi que le joystick, à
// l'instar de Street Fighter » ; il a gardé les 21 combos proposés, « roulette » renommée « demi-tour contact »).
// Une seule liste pour la page « Touches » et, plus tard, pour le moteur du match (match7.js lira les mêmes séquences).
// Séquence : une suite de jetons. Joystick : h, b, g, d (haut = vers le but qu'on attaque, bas = vers son camp), tour, demi, quart,
// cote (gauche ou droite maintenu), vers (vers le porteur ou la passe). Boutons : V (vert), R (rouge), V2 (vert tapé deux fois),
// Vm et Rm (maintenu). « ou » sépare deux façons de faire le même geste.
// etat : 'ok' = déjà dans le match ; 'bientot' = arrive avec ses animations. stat : la stat des cartes qui comptera (proposition).
const Touches = (() => {
  const LISTE = [
    {groupe: 'Les bases', mouvements: [
      {nom: 'Courir', seq: ['joy'], effet: 'Tu diriges le joueur à l’anneau doré : le porteur en attaque, le défenseur le plus proche en défense.', etat: 'ok'},
      {nom: 'Sauter', seq: ['Vm'], effet: 'Maintiens pour charger, relâche pour sauter : plus tu charges, plus tu montes.', stat: 'PHY', etat: 'ok'},
      {nom: 'Tirer', seq: ['air', 'V'], effet: 'En l’air, le joystick vise. Anneau doré au sommet du saut : tir parfait.', stat: 'TIR', etat: 'ok'},
      {nom: 'Passer', seq: ['joy', 'R'], effet: 'Vers le coéquipier dans la direction du joystick (anneau blanc). Ou dessine la passe au doigt depuis ton porteur.', stat: 'PAS', etat: 'ok'},
      {nom: 'Contrer', seq: ['V'], effet: 'En défense : saute bras levés devant le tireur.', stat: 'DÉF', etat: 'ok'},
      {nom: 'Changer de joueur', seq: ['R'], effet: 'En défense : passe au défenseur le plus proche du ballon.', etat: 'ok'},
    ]},
    {groupe: 'En attaque, au sol', mouvements: [
      {nom: 'Débordement', seq: ['b', 'g', 'd', 'ou', 'b', 'd', 'g'], effet: 'Feinte d’un côté, départ de l’autre : le défenseur en face est pris à contre-pied.', stat: 'VIT'},
      {nom: 'Demi-tour contact', seq: ['demi'], effet: 'Pivot dos au défenseur, tu ressors de l’autre côté en protégeant le ballon.', stat: 'PHY'},
      {nom: 'Feinte de tir', seq: ['V2'], effet: 'Le défenseur et le gardien réagissent, tu gardes le ballon.', stat: 'MEN'},
      {nom: 'Feinte de passe', seq: ['R', 'opp'], effet: 'Le défenseur le plus proche part sur la fausse passe.', stat: 'PAS'},
      {nom: 'Tir en appui', seq: ['h', 'h', 'V'], effet: 'Tir sans saut, très rapide, moins précis : pour surprendre à 9 m.', stat: 'TIR'},
      {nom: 'Tir à la hanche', seq: ['b', 'V'], effet: 'Au contact d’un défenseur : tir sous son bras, impossible à contrer, moins puissant.', stat: 'TIR'},
      {nom: 'Passe dans le dos', seq: ['quart', 'R'], effet: 'Le défenseur ne peut pas l’intercepter ; elle est moins précise.', stat: 'PAS'},
      {nom: 'Passe au pivot', seq: ['b', 'h', 'R'], effet: 'Passe à rebond au pivot, qui enchaîne son tir.', stat: 'PAS'},
      {nom: 'Croisé', seq: ['g', 'd', 'R', 'ou', 'd', 'g', 'R'], effet: 'Course croisée avec ton voisin et remise : le défenseur doit choisir.', stat: 'MEN'},
      {nom: 'Passe longue', seq: ['Rm'], effet: 'Maintiens puis relâche : passe de contre-attaque vers le joueur le plus avancé.', stat: 'PAS'},
    ]},
    {groupe: 'En l’air, après un saut', mouvements: [
      {nom: 'Roucoulette', seq: ['tour', 'V'], effet: 'Tir en vrille : le ballon tourne au rebond et contourne le gardien. Surtout à l’aile.', stat: 'PAS'},
      {nom: 'Lob', seq: ['b', 'V'], effet: 'Par-dessus un gardien sorti. Raté s’il est resté sur sa ligne.', stat: 'MEN'},
      {nom: 'Tir désaxé', seq: ['cote', 'V'], effet: 'Tu te penches hors du contre : le ballon passe à côté des bras, avec moins de précision.', stat: 'PHY'},
      {nom: 'Chabala', seq: ['V', 'b', 'V'], effet: 'Feinte de tir en l’air, puis lob : punit un gardien qui plonge trop tôt.', stat: 'MEN'},
      {nom: 'Kung-fu', seq: ['joy', 'R'], effet: 'Passe en suspension vers un partenaire qui saute dans la zone : il reprend avec le bouton vert.', stat: 'PAS'},
      {nom: 'Tir en plongeant', seq: ['hm', 'V'], effet: 'Ailier ou pivot : tu gagnes de l’angle en plongeant vers la zone.', stat: 'VIT'},
    ]},
    {groupe: 'En défense', mouvements: [
      {nom: 'Stopper le porteur', seq: ['vers', 'vers', 'R'], effet: 'Contact franc : coup franc. Mal placé, tu risques 2 minutes.', stat: 'PHY'},
      {nom: 'Interception', seq: ['vers', 'V'], effet: 'Bras tendu dans la ligne de passe. Ratée, tu sors de ta position.', stat: 'DÉF'},
      {nom: 'Voler le ballon', seq: ['b', 'R'], effet: 'Près d’un dribbleur : main sur le ballon pendant le rebond. Raté, c’est une faute.', stat: 'DÉF'},
      {nom: 'Contre à un bras', seq: ['cote', 'V'], effet: 'Contre décalé : la réponse au tir désaxé.', stat: 'DÉF'},
      {nom: 'Dissuasion', seq: ['Rm'], effet: 'Bras écartés, tu fermes les passes au pivot ; tu te déplaces moins vite.', stat: 'DÉF'},
    ]},
  ];
  // dessins : une flèche (tournée selon la direction), des arcs pour les tours de joystick
  const FLECHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l7 8.2h-4.4V20h-5.2v-8.3H5z"/></svg>';
  const arc = d => `<svg viewBox="0 0 24 24" aria-hidden="true" class="arc"><path d="${d}"/></svg>`;
  const JETONS = {
    h: ['tj fl', FLECHE, 'haut'], b: ['tj fl bas', FLECHE, 'bas'], g: ['tj fl gau', FLECHE, 'gauche'], d: ['tj fl dro', FLECHE, 'droite'],
    hm: ['tj fl tenu', FLECHE + '<small>tenu</small>', 'haut maintenu'],
    tour: ['tj', arc('M12 4.5a7.5 7.5 0 1 1-6.9 4.6M5.1 4.6v4.6h4.6') + '<small>tour</small>', 'tour complet du joystick'],
    demi: ['tj', arc('M4.5 13a7.5 7.5 0 0 1 15 0M19.5 8.4V13h-4.6') + '<small>demi</small>', 'demi-tour du joystick'],
    quart: ['tj', arc('M5 17A9 9 0 0 1 14 8M14 3.4V8H9.4') + '<small>quart</small>', 'quart de tour du joystick'],
    cote: ['tj mot', '<span>◀ ▶</span><small>tenu</small>', 'gauche ou droite maintenu'],
    vers: ['tj mot', '<span>➜</span><small>vers lui</small>', 'vers le porteur ou la passe'],
    opp: ['tj mot', '<span>↩</span><small>opposé</small>', 'direction opposée'],
    joy: ['tj mot', '<span>◉</span><small>joystick</small>', 'joystick'],
    air: ['tj mot', '<span>⤴</span><small>en l’air</small>', 'en l’air'],
    V: ['tb vert', 'V', 'bouton vert'], R: ['tb rouge', 'R', 'bouton rouge'],
    V2: ['tb vert', 'V<small>×2</small>', 'bouton vert tapé deux fois'], Vm: ['tb vert', 'V<small>tenu</small>', 'bouton vert maintenu'], Rm: ['tb rouge', 'R<small>tenu</small>', 'bouton rouge maintenu'],
  };
  const jeton = j => j === 'ou' ? '<em class="t-ou">ou</em>' : `<i class="${JETONS[j][0]}" role="img" aria-label="${JETONS[j][2]}">${JETONS[j][1]}</i>`;
  const mouvement = m => `<li class="tc${m.etat === 'ok' ? '' : ' bientot'}"><div class="tc-t"><b>${m.nom}</b>${m.stat ? `<span class="tc-stat">${m.stat}</span>` : ''}${m.etat === 'ok' ? '' : '<em class="tc-etat">Bientôt</em>'}</div>
    <div class="tc-s">${m.seq.map(jeton).join('')}</div><p>${m.effet}</p></li>`;
  const html = () => LISTE.map(g => `<section class="t-groupe"><h2>${g.groupe} <small>${g.mouvements.length}</small></h2><ul>${g.mouvements.map(mouvement).join('')}</ul></section>`).join('');
  return {LISTE, html};
})();
if (typeof module !== 'undefined') module.exports = Touches;
