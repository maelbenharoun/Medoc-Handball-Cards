// Graphismes des scènes 3D (demande de Maël, 2 déc. 2026) : trois niveaux, Faible (les modèles actuels, pour les vieux téléphones),
// Moyen et Haut (téléphone récent, par exemple un Samsung S23), chacun avec ses réglages de rendu et son pack de modèles
// (modeles/packs/<niveau>/, voir docs/GRAPHISMES.md). Le jeu regarde le téléphone (puce graphique, mémoire, processeur, écran) et
// conseille un niveau ; le joueur peut en choisir un autre dans la fenêtre du compte. Comme dans les jeux du genre : un niveau
// conseillé au premier lancement, un choix du joueur jamais changé à sa place, et, en « Auto » seulement, un cran de moins si les
// images arrivent trop lentement pendant un match (jeux3d.js le mesure).
// Script classique, sans affichage : utilisable dans Node pour les tests (tests/test_graphismes.js).
const Graphismes = (() => {
  const NIVEAUX = ['faible', 'moyen', 'haut'], NOMS = {auto: 'Auto', faible: 'Faible', moyen: 'Moyen', haut: 'Haut'};
  // Réglages de rendu de chaque niveau (lus par la salle de jeux3d.js). ratio : résolution du dessin, au plus celle de l'écran
  // (1 = un point par point CSS, comme avant) ; ombres : taille de la carte d'ombres et bords doux ; anisotropie : netteté des
  // textures vues de biais ; pack : le dossier de modeles/packs/ où chercher les modèles et textures du niveau.
  const REGLAGES = {
    faible: {pack: null, ratio: 1, lissage: true, ombres: 1024, ombresDouces: false, anisotropie: 4, public: true},
    moyen: {pack: 'moyen', ratio: 1.5, lissage: true, ombres: 2048, ombresDouces: true, anisotropie: 8, public: true},
    haut: {pack: 'haut', ratio: 2, lissage: true, ombres: 2048, ombresDouces: true, anisotropie: 16, public: true},
  };
  const CLE = 'mhc-gfx', CLE_PLAFOND = 'mhc-gfx-plafond', CLE_LEGER = 'mhc-3d';
  const lire = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const ecrire = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
  const rang = n => Math.max(0, NIVEAUX.indexOf(n)), plusBas = (a, b) => NIVEAUX[Math.min(rang(a), rang(b))];

  // Le niveau conseillé d'après ce que le navigateur dit de l'appareil. gpu : le nom de la puce graphique (extension
  // WEBGL_debug_renderer_info ; parfois masqué : « Apple GPU », ou rien). Règles prudentes : dans le doute, le niveau du dessous.
  function classer(a = {}) {
    const gpu = String(a.gpu || ''), g = gpu.toLowerCase(), raisons = [];
    let n = 'moyen';
    const num = re => { const m = g.match(re); return m ? +m[1] : 0; };
    if (!gpu) { n = 'moyen'; raisons.push('puce graphique inconnue'); }
    else if (/swiftshader|llvmpipe|software|microsoft basic/.test(g)) { n = 'faible'; raisons.push('pas de carte graphique'); }
    else if (/adreno/.test(g)) { const v = num(/adreno[^0-9]*(\d{3})/); n = v >= 730 ? 'haut' : v >= 640 ? 'moyen' : 'faible'; raisons.push('Adreno ' + (v || '?')); }   // S23 : Adreno 740
    else if (/immortalis/.test(g)) { n = 'haut'; raisons.push('Mali Immortalis'); }
    else if (/mali-g/.test(g)) { const v = num(/mali-g(\d{2,3})/); n = v >= 710 ? 'haut' : [76, 77, 78, 610, 615, 620].includes(v) ? 'moyen' : 'faible'; raisons.push('Mali-G' + (v || '?')); }
    else if (/mali|powervr|vivante|videocore/.test(g)) { n = 'faible'; raisons.push('puce graphique ancienne'); }
    else if (/xclipse/.test(g)) { const v = num(/xclipse[^0-9]*(\d{3})/); n = v >= 920 ? 'haut' : 'moyen'; raisons.push('Xclipse ' + (v || '?')); }
    else if (/apple/.test(g)) {
      // iPhone et iPad ne disent pas quelle puce : on se fie à l'écran (grands écrans très denses = modèles récents) ; un Mac à puce Apple : haut
      if (!a.mobile) { n = 'haut'; raisons.push('puce Apple'); }
      else { n = Math.max(a.ecranL || 0, a.ecranH || 0) >= 844 && (a.dpr || 1) >= 3 ? 'haut' : 'moyen'; raisons.push('appareil Apple'); }
    }
    else if (/nvidia|geforce|rtx|gtx|radeon|amd/.test(g)) { n = 'haut'; raisons.push('carte graphique dédiée'); }
    else if (/intel/.test(g)) { n = /iris|arc/.test(g) ? 'haut' : 'moyen'; raisons.push('carte graphique intégrée'); }
    else raisons.push('puce graphique non reconnue');
    // peu de mémoire ou peu de cœurs : un cran de moins, quelle que soit la puce
    if (a.memoire && a.memoire <= 2) { n = 'faible'; raisons.push(a.memoire + ' Go de mémoire'); }
    else if (a.memoire && a.memoire <= 4 && n === 'haut') { n = 'moyen'; raisons.push(a.memoire + ' Go de mémoire'); }
    if (a.coeurs && a.coeurs <= 4 && a.mobile && n !== 'faible') { n = NIVEAUX[rang(n) - 1]; raisons.push(a.coeurs + ' cœurs'); }
    return {niveau: n, raisons};
  }
  // ce que le navigateur dit de l'appareil (rien n'est envoyé nulle part : lu et utilisé sur le téléphone)
  function appareil() {
    const a = {gpu: '', memoire: 0, coeurs: 0, mobile: false, dpr: 1, ecranL: 0, ecranH: 0};
    if (typeof navigator === 'undefined' || typeof document === 'undefined') return a;
    try {
      a.memoire = navigator.deviceMemory || 0; a.coeurs = navigator.hardwareConcurrency || 0; a.dpr = globalThis.devicePixelRatio || 1;
      a.ecranL = screen.width; a.ecranH = screen.height;
      a.mobile = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /mac/i.test(navigator.platform || ''));
      const gl = document.createElement('canvas').getContext('webgl');
      if (gl) { const x = gl.getExtension('WEBGL_debug_renderer_info'); a.gpu = String((x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    } catch (e) {}
    return a;
  }
  let vu = null;
  const conseil = () => vu ||= (() => { const a = appareil(); return {...classer(a), appareil: a}; })();
  const choix = () => { const c = lire(CLE); return NIVEAUX.includes(c) ? c : 'auto'; };
  function regler(c) { ecrire(CLE, NIVEAUX.includes(c) ? c : null); if (c === 'auto' || !NIVEAUX.includes(c)) ecrire(CLE_PLAFOND, null); }   // revenir à Auto oublie le plafond mesuré
  // le niveau joué : le choix du joueur ; en Auto, le niveau conseillé, sans dépasser ce que les mesures en match ont montré
  function niveau() {
    const c = choix(); if (c !== 'auto') return c;
    let n = conseil().niveau; const p = lire(CLE_PLAFOND);
    if (NIVEAUX.includes(p)) n = plusBas(n, p);
    if (lire(CLE_LEGER) === 'leger') n = 'faible';   // un téléphone déjà passé en mode léger (avant les niveaux)
    return n;
  }
  const reglages = (n = niveau()) => REGLAGES[n] || REGLAGES.faible;
  // Images trop lentes en match au niveau n : en Auto, les prochaines parties se jouent un cran en dessous (renvoie ce niveau) ;
  // avec un niveau choisi par le joueur, on n'y touche pas (renvoie null : le jeu peut seulement le lui conseiller).
  function tropLent(n = niveau()) {
    if (choix() !== 'auto' || rang(n) === 0) return null;
    const bas = NIVEAUX[rang(n) - 1]; ecrire(CLE_PLAFOND, bas); return bas;
  }
  // Où lire un fichier de modeles/ au niveau n. index = modeles/packs/index.json : {moyen: [fichiers], haut: [fichiers]}. Un pack ne
  // contient que ce qu'il change : un fichier absent du pack « haut » est pris dans « moyen », sinon dans les modèles de base
  // (= Faible). Jamais les animations ni leurs repères : même squelette et mêmes clips à tous les niveaux.
  const COMMUN = f => /(^|\/)anims\//.test(f) || /\.(json|js)$/.test(f);
  function chemin(f, n, index) {
    if (!index || COMMUN(f)) return f;
    for (let i = rang(n); i > 0; i--) if (index[NIVEAUX[i]]?.includes(f)) return `packs/${NIVEAUX[i]}/${f}`;
    return f;
  }
  const present = (f, n, index) => chemin(f, n, index) !== f;   // un fichier propre aux packs (texture en plus), absent de la base
  return {NIVEAUX, NOMS, REGLAGES, classer, appareil, conseil, choix, regler, niveau, reglages, tropLent, chemin, present};
})();
if (typeof module !== 'undefined') module.exports = Graphismes;
