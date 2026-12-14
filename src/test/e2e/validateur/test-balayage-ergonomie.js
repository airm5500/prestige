/* VALIDATEUR : BALAYAGE D'ERGONOMIE DE TOUS LES MENUS (retours du 14/12).
 *
 * Le validateur jugeait l'argent, le stock et la caisse, presque pas l'aspect des ecrans, et sous Chromium seulement
 * (sans fenetre, Chromium cache les barres de defilement : elles ne prennent aucune place). Les officines travaillent
 * sous Firefox. Defauts reels du 14/12 que la campagne n'avait pas vus :
 *   - Retours fournisseurs : bouton d'impression cache par la barre de defilement ;
 *   - Emplacements : icones de la colonne d'action rognees ;
 *   - Ajustement : defilement horizontal non voulu ;
 *   - Tableau de bord commande : etroite bande au milieu de l'image d'accueil au premier affichage.
 *
 * Parcours : connexion au formulaire (frappe), puis CHAQUE entree de l'arbre de navigation tel que l'utilisateur le
 * voit (menus de la base, droits du compte, entrees masquees ou remplacees par correctifs-affichage.js deja retirees),
 * ouverte par le vrai menu : volet deplie d'un clic, rubrique cliquee, entree cliquee dans le volet flottant.
 * Pour chaque navigateur (NAVS, defaut firefox ; « firefox,chromium » pour les deux) et chaque taille (TAILLES, defaut
 * 1280x600 et 1366x768), un passage complet, chaque ecran juge a son premier affichage :
 *   1. boutons et icones : chaque bouton visible de l'ecran (barres d'outils, pagination, onglets) et chaque icone des
 *      colonnes d'action de la premiere ligne de chaque grille est ENTIER dans la partie visible (fenetre, parents qui
 *      masquent leur debordement, barres de defilement deduites) et c'est lui que designe document.elementFromPoint en
 *      son centre ; controle refait souris posee sur chaque grille (Firefox fait alors paraitre sa barre superposee) ;
 *   2. defilement horizontal : ni la page, ni la zone de contenu, ni un panneau de l'ecran, ni une barre d'outils ne
 *      defile en largeur (les grilles plus larges que l'ecran ont la barre flottante voulue le 25/10 : famille a part,
 *      signalee comme suspectee seulement) ;
 *   3. premier affichage : l'ecran ouvert occupe sa zone (ecran « colle » : 95 % de la largeur et de la hauteur ; autre
 *      ecran, centre par l'application : il ne doit pas etre plus petit que la zone ET couper son propre contenu, ni
 *      faire moins de 120 px) ; aussi pour l'ecran ouvert d'office a la connexion, avec le compte du test puis avec un
 *      compte d'essai au profil de charge de commande (bulle de l'accueil) ;
 *   4. aucune erreur JavaScript, aucune reponse serveur 500.
 * RIEN N'EST ECRIT EN BASE par les ecrans : les ecritures sont interceptees (regle de recette-ecrans.js). Seul le compte
 * d'essai du point 3 est cree (identifiant ZZE2E-ERGO) puis retire avec ses roles, sessions, journaux et preferences.
 *
 * Resultat :
 *   - une ligne PASS / FAIL par menu, navigateur et taille, avec le detail des defauts ; bilan final ;
 *   - SORTIE_ERGO (defaut docs/validateur/<date>/ergonomie) : ergonomie.json (tout) et RAPPORT_ERGONOMIE.md (defauts par
 *     famille, defauts du 14/12 retrouves, suspectes pour decision, exceptions appliquees) ;
 *   - captures des ecrans en defaut, defauts encadres de rouge, dans CAPTURES_ERGO (defaut
 *     D:/projet/p3/validateur-journaux/<date>/ergonomie, HORS DU DEPOT : elles peuvent montrer des donnees de la base).
 * Variables : NAVS, TAILLES (« 1280x600,1366x768 »), MENUS (filtre : expression reguliere sur « RUBRIQUE > entree »),
 *   BARRES (superposees, defaut, comme Windows 11 ; classiques), PROFIL_COMMANDE=0 pour sauter le compte d'essai.
 * Lancement seul : node src/test/e2e/validateur/test-balayage-ergonomie.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const pw = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');

const AUJ = new Date().toISOString().slice(0, 10);
const RACINE = path.resolve(__dirname, '../../../..');
const SORTIE = process.env.SORTIE_ERGO || path.join(RACINE, 'docs/validateur', AUJ, 'ergonomie');
const CAPTURES = process.env.CAPTURES_ERGO || path.join('D:/projet/p3/validateur-journaux', AUJ, 'ergonomie');
const NAVS = (process.env.NAVS || 'firefox').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
const TAILLES = (process.env.TAILLES || '1280x600,1366x768').split(',').map((x) => x.split('x').map(Number));
const FILTRE = process.env.MENUS ? new RegExp(process.env.MENUS, 'i') : null;
const BARRES = (process.env.BARRES || 'superposees').toLowerCase();
const FIREFOX = process.env.FIREFOX || 'C:/Program Files/Mozilla Firefox/firefox.exe';
/* largeur d'une barre de defilement superposee de Firefox quand la souris la survole (Windows 11 : 6 px au repos,
   elargie a pres de 12 px au survol) : la bande ainsi recouverte est deduite de la partie visible */
const BARRE_SUPERPOSEE = 12;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();

/* familles de defauts, dans l'ordre du rapport */
const FAMILLES = {
  'bouton-cache': 'Bouton cache, rogne ou recouvert',
  'icone-rognee': 'Icone d\'action rognee ou recouverte (premiere ligne des grilles)',
  'defilement-horizontal': 'Defilement horizontal (page, zone, panneau, barre d\'outils)',
  'premier-affichage': 'Premier affichage : l\'ecran ne remplit pas sa zone',
  'erreur-js': 'Erreur JavaScript ou serveur',
  'ouverture': 'Ecran qui ne s\'ouvre pas par son menu',
  'grille-large': 'Grille plus large que l\'ecran (barre flottante) : suspectee seulement',
};

/* Defauts reels signales le 14/12 (WAR 7fe0dc961) : preuve que le balayage echoue avant correction. */
const CONNUS_1412 = [
  /* le « bouton » imprimer est l'icone « Imprimer le retour » de la colonne d'action, coupee au bord droit de la grille */
  { menu: /> Retours? fournisseurs?$/i, familles: ['bouton-cache', 'icone-rognee'], element: /imprim/i, libelle: 'Retours fournisseurs : bouton imprimer cache par la barre de defilement' },
  { menu: /> Emplacements?$/i, familles: ['icone-rognee'], libelle: 'Emplacements : icones rognees' },
  { menu: /> Ajustement du Stock$/i, familles: ['defilement-horizontal'], libelle: 'Ajustement : defilement horizontal' },
  { menu: /Tableau de bord commande/i, familles: ['premier-affichage'], libelle: 'Tableau de bord commande : bande etroite au premier affichage' },
];
const reconnu = (c, r, d) => c.menu.test(r.menu) && c.familles.includes(d.famille) && (!c.element || c.element.test(d.element)) && !d.exception;

/* EXCEPTIONS EXPLICITES : ecrans ou un defilement (ou une presentation) est VOULU. Chaque ligne dit pourquoi ; un
   defaut de cette famille sur cet ecran est alors note « exception » et ne fait pas echouer le balayage. Toute autre
   famille reste jugee. Retirer une ligne remet le controle. */
const EXCEPTIONS = [
  /* Forme d'une ligne : { menu: /RUBRIQUE > entree$/, famille: 'defilement-horizontal', raison: 'pourquoi c'est voulu' }
     (ou { xtype: 'composant', ... }).
   * Regle de famille, sans ligne : les grilles plus larges que l'ecran ont la barre horizontale flottante voulue (demande
     du 25/10, barre-horizontale.js, DEFILEMENT_EXCLUS de correctifs-affichage.js) ; la famille « grille-large » n'est
     jamais bloquante, elle est listee pour decision.
   * Revue du 14/12 sur 7fe0dc961 (22 ecrans avec defilement horizontal) : aucun defilement voulu ; ce sont des barres
     d'outils plus larges que l'ecran (comme Ajustement) ou une zone de contenu debordee (tableau de bord commande,
     modeles de notification, workflow remise). Aucune exception n'est donc posee : toute ligne ajoutee ici doit venir
     d'une decision de l'utilisateur. */
];

/* entrees du menu qui pointent vers des vues retirees (decision du 06/12, meme liste que recette-ecrans.js) */
const MENUS_PLUS_UTILISES = new Set(['vendeurcaissiermanager', 'ventemanagerbis', 'corbeillevente', 'journalventemanager', 'ventecaissemanager',
  'mvtcaissebismanager', 'commandemanager', 'traitementcommandemanager', 'registerordermanager', 'historiquemanager', 'clientaccountmanager',
  'suivistockvente', 'articlevendu', 'journalmanager', 'statistiquefamillearticlemanager', 'facturepaidmanager', 'recaptableaupharma',
  'reportdynamiquemanager', 'venteproduitmanager', 'journalrecettemanager', 'tablemanager', 'productitemmanager', 'tvamanager',
  'typedepensemanager', 'typerecettemanager', 'typecontenancemanager', 'produitcontenancemanager']);

/* ecritures interceptees (meme regle que recette-ecrans.js) */
const ecriture = (req) => {
  if (req.method() !== 'GET') { return true; }
  const u = req.url().replace(/^.*\/prestige\//, '');
  if (!/^(api\/|webservices\/|.*\.jsp)/.test(u)) { return false; }
  return /transaction|[?&]mode=(create|update|delete)|create|update|delete|merge|ponction|recalcul|valider|clotur|import|envoy|annul|supprim|generer|maintenance|correction|suggerer|synchroniser/i
    .test(u.replace(/[?].*$/, '') + (u.includes('mode=') ? u.replace(/^[^?]*/, '') : ''));
};

/* ---------- controle d'un ecran, dans la page ---------- */
/* o : { overlay (px deduits des barres superposees), survol (requete : seulement la grille survolee et ses barres) } */
function controlerDansLaPage(o) {
  const defauts = [];
  const cp = Ext.getCmp('content-panel');
  const ecran = cp && cp.items && cp.items.getAt(0);
  if (!ecran || !ecran.el) { return { defauts: [{ famille: 'ouverture', element: 'ecran', detail: 'zone de contenu vide' }], mesure: null }; }
  document.querySelectorAll('[data-ergo]').forEach((e) => e.removeAttribute('data-ergo'));
  const marquer = (el) => { if (el && el.setAttribute) { el.setAttribute('data-ergo', '1'); } };
  const txt = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  /* partie visible d'un element : fenetre et parents qui masquent leur debordement, barres de defilement deduites */
  const visibleDe = (el) => {
    const r = el.getBoundingClientRect();
    let g = r.left, h = r.top, d = r.right, b = r.bottom;
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') { continue; }
      const ar = a.getBoundingClientRect();
      let ad = ar.left + a.clientLeft + a.clientWidth, ab = ar.top + a.clientTop + a.clientHeight;
      /* barre superposee (elle ne prend pas de place) : bande du bord recouverte au survol */
      const vDefile = /(auto|scroll)/.test(s.overflowY) && a.scrollHeight > a.clientHeight + 1;
      const hDefile = /(auto|scroll)/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1;
      if (o.overlay && vDefile && a.offsetWidth - a.clientWidth - a.clientLeft * 2 < 2) { ad -= o.overlay; }
      if (o.overlay && hDefile && a.offsetHeight - a.clientHeight - a.clientTop * 2 < 2) { ab -= o.overlay; }
      g = Math.max(g, ar.left + a.clientLeft); h = Math.max(h, ar.top + a.clientTop); d = Math.min(d, ad); b = Math.min(b, ab);
    }
    g = Math.max(g, 0); h = Math.max(h, 0); d = Math.min(d, document.documentElement.clientWidth); b = Math.min(b, document.documentElement.clientHeight);
    return { r, l: Math.max(0, d - g), ht: Math.max(0, b - h) };
  };
  const flottant = (e) => e && e.closest && e.closest('.x-tip, .prestige-toast, .x-boundlist, .x-mask-msg');
  /* masque d'une zone desactivee (ex. historique des points tant qu'aucun client n'est choisi) : rien a juger dessous */
  const masque = (e) => e && e.classList && e.classList.contains('x-mask');
  /* entier et designe en son centre */
  const juger = (el, famille, nom) => {
    const v = visibleDe(el);
    if (v.r.width < 2 || v.r.height < 2) { return; }
    const entier = v.l >= v.r.width - 1.5 && v.ht >= v.r.height - 1.5;
    const cx = v.r.left + v.r.width / 2, cy = v.r.top + v.r.height / 2;
    const e = document.elementFromPoint(cx, cy);
    if (masque(e)) { return; }
    const libre = !!e && (el === e || el.contains(e) || !!flottant(e));
    if (!entier || !libre) {
      marquer(el);
      defauts.push({ famille, element: nom, detail: (entier ? '' : 'visible ' + Math.round(v.l) + 'x' + Math.round(v.ht) + ' sur ' + Math.round(v.r.width) + 'x' + Math.round(v.r.height))
        + (libre ? '' : (entier ? '' : ', ') + 'centre designe : ' + (e ? (e.id || String(e.className || e.tagName).slice(0, 60)) : 'hors fenetre')) });
    }
  };
  const visibles = (req) => (req === null ? [] : ecran.query(req)).filter((c) => c.rendered && c.el && c.isVisible(true) && !c.isHidden());
  /* l'ecran peut etre lui-meme une grille (ex. Emplacement, zonegeographiquemanager) */
  const grilles = (ecran.isXType('tablepanel') ? [ecran] : []).concat(visibles('tablepanel'))
    .filter((g) => !(g.isXType('treepanel') && g.up('navigation')) && (!o.survol || g.getId() === o.survol));
  /* 1. boutons (tous ceux de l'ecran, ou ceux de la grille survolee et de ses barres) */
  const boutons = o.survol ? [].concat(...grilles.map((g) => g.query('button'))) : visibles('button');
  /* boutons desactives (ou dans une zone desactivee) : voulus inactifs, non juges */
  const desactive = (c) => c.isDisabled() || !!c.up('[disabled=true]');
  boutons.filter((c) => c.rendered && c.el && c.isVisible(true) && !c.up('menu') && !desactive(c)).forEach((c) => {
    const nom = (c.isXType('tab') ? 'onglet' : 'bouton') + ' « ' + (txt(c.text) || txt(c.tooltip) || c.itemId || c.iconCls || c.getId()) + ' »';
    juger(c.el.dom, 'bouton-cache', nom);
  });
  /* icones des colonnes d'action, premiere ligne de chaque grille */
  grilles.forEach((g) => {
    const vue = g.getView && g.getView();
    const ligne = vue && vue.rendered && vue.getNode && vue.getNode(0);
    if (!ligne) { return; }
    const titreGrille = txt(g.title) || g.itemId || g.xtype;
    ligne.querySelectorAll('.x-action-col-icon, .x-action-col-cell img, .x-action-col-cell i').forEach((ic) => {
      if (ic.offsetWidth === 0 || ic.offsetHeight === 0 || getComputedStyle(ic).visibility === 'hidden' || /x-hide-display/.test(ic.className)) { return; }
      const cellule = ic.closest('td');
      const col = cellule && g.headerCt && g.headerCt.getGridColumns().find((c) => cellule.className.indexOf(c.getCellId ? c.getCellId() : '_') >= 0);
      juger(ic, 'icone-rognee', 'icone « ' + (ic.getAttribute('data-qtip') || ic.title || (ic.className.match(/\b(fa-[a-z-]+|icon-[a-z-]+)\b/) || [])[1] || 'action') + ' »'
        + (col ? ' de la colonne « ' + (txt(col.text) || col.dataIndex || '') + ' »' : '') + ' (grille ' + titreGrille + ')');
    });
  });
  if (o.survol) { return { defauts }; }
  /* 2. defilement horizontal */
  const se = document.scrollingElement || document.documentElement;
  if (se.scrollWidth > se.clientWidth + 1) { defauts.push({ famille: 'defilement-horizontal', element: 'page', detail: 'largeur ' + se.scrollWidth + ' pour ' + se.clientWidth }); }
  /* ecran qui depasse le bas de la fenetre : sa pagination ou ses boutons du bas en sortent. Mesure sur l'ecran et non sur
     la hauteur de la page : un element flottant laisse par un ecran precedent allonge la page sans rien cacher (constate
     au premier balayage : 621 px reportes sur les treize ecrans suivants). */
  const basFenetre = document.documentElement.clientHeight, re = ecran.el.dom.getBoundingClientRect();
  if (!ecran.floating && re.bottom > basFenetre + 1) {
    marquer(ecran.el.dom);
    defauts.push({ famille: 'premier-affichage', element: 'ecran ' + ecran.xtype, detail: 'depasse le bas de la fenetre de ' + Math.round(re.bottom - basFenetre) + ' px' });
  }
  const cpb = cp.body.dom;
  if (cpb.scrollWidth > cpb.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(cpb).overflowX)) {
    marquer(cpb); defauts.push({ famille: 'defilement-horizontal', element: 'zone de contenu', detail: 'largeur ' + cpb.scrollWidth + ' pour ' + cpb.clientWidth });
  }
  const vus = new Set();
  [ecran].concat(ecran.query('*')).filter((c) => c.rendered && c.el && c.isVisible(true)).forEach((c) => {
    const els = [c.el.dom, c.body && c.body.dom, c.getTargetEl && c.getTargetEl() && c.getTargetEl().dom].filter(Boolean);
    els.forEach((el) => {
      if (vus.has(el)) { return; }
      vus.add(el);
      const s = getComputedStyle(el);
      if (!/(auto|scroll)/.test(s.overflowX) || el.scrollWidth <= el.clientWidth + 1) { return; }
      const grille = el.classList.contains('x-grid-view') || (c.isXType && c.isXType('tableview'));
      marquer(el);
      defauts.push({ famille: grille ? 'grille-large' : 'defilement-horizontal', element: (grille ? 'grille ' : 'panneau ') + (txt(c.title) || c.itemId || c.xtype),
        detail: 'largeur ' + el.scrollWidth + ' pour ' + el.clientWidth });
    });
  });
  visibles('toolbar').forEach((tb) => {
    const lay = tb.getLayout && tb.getLayout();
    const inner = lay && lay.innerCt && lay.innerCt.dom, cible = lay && lay.targetEl && lay.targetEl.dom;
    const scroller = tb.el.dom.querySelector('.x-box-scroller-left, .x-box-scroller-right, .x-toolbar-scroll-left, .x-toolbar-scroll-right');
    const fleches = scroller && scroller.offsetWidth > 0 && getComputedStyle(scroller).display !== 'none';
    const deborde = inner && cible && inner.scrollWidth > cible.clientWidth + 2 && !(lay.overflowHandler && lay.overflowHandler.menuTrigger && lay.overflowHandler.menuTrigger.isVisible());
    if (fleches || deborde) {
      marquer(tb.el.dom);
      defauts.push({ famille: 'defilement-horizontal', element: 'barre d\'outils ' + (tb.itemId || tb.dock || tb.xtype), detail: fleches ? 'fleches de defilement' : 'contenu ' + inner.scrollWidth + ' pour ' + cible.clientWidth });
    }
  });
  /* 3. premier affichage */
  const z = cpb.getBoundingClientRect(), r = ecran.el.dom.getBoundingClientRect();
  const colle = (window.PrestigeAffichage && window.PrestigeAffichage.ECRANS_COLLES || []).some((x) => ecran.isXType(x));
  const corps = ecran.body ? ecran.body.dom : ecran.el.dom;
  const coupe = corps.scrollHeight > corps.clientHeight + 4 && !/(auto|scroll)/.test(getComputedStyle(corps).overflowY) ? 'contenu coupe'
    : corps.scrollHeight > corps.clientHeight + 4 ? 'contenu qui defile' : '';
  const mesure = { zone: [Math.round(z.width), Math.round(z.height)], ecran: [Math.round(r.width), Math.round(r.height)], colle, contenu: [corps.scrollWidth, corps.scrollHeight], coupe };
  const rl = r.width / z.width, rh = r.height / Math.min(z.height, document.documentElement.clientHeight - z.top);
  let pb = '';
  if (colle && (rl < 0.95 || rh < 0.95)) { pb = 'ecran colle qui ne remplit pas sa zone'; }
  else if (!ecran.floating && r.height < 120) { pb = 'ecran presque vide (' + Math.round(r.height) + ' px de haut)'; }
  else if (!colle && coupe && (rl < 0.9 || rh < 0.9)) { pb = 'ecran plus petit que sa zone alors que son contenu ne tient pas (' + coupe + ')'; }
  if (pb) {
    marquer(ecran.el.dom);
    defauts.push({ famille: 'premier-affichage', element: 'ecran ' + ecran.xtype, detail: pb + ' : ' + mesure.ecran.join('x') + ' dans une zone de ' + mesure.zone.join('x') });
  }
  return { defauts, mesure, xtype: ecran.xtype, grilles: grilles.map((g) => g.getId()) };
}

/* ---------- parcours ---------- */
const resultats = [];
let erreursCourantes = [];
function exception(menu, d) {
  return EXCEPTIONS.find((x) => x.famille === d.famille && ((x.menu && x.menu.test(menu)) || (x.xtype && x.xtype === d.xtype)));
}

async function lancerNavigateur(nav) {
  if (nav === 'chromium') { return ENV_E2E.lancer(pw.chromium); }
  /* Firefox des officines ; barres superposees comme Windows 11 (« Afficher toujours les barres de defilement » coche :
     BARRES=classiques) */
  const prefs = { 'ui.prefersReducedMotion': 0 };
  if (BARRES === 'superposees') { prefs['ui.useOverlayScrollbars'] = 1; } else { prefs['ui.useOverlayScrollbars'] = 0; }
  return ENV_E2E.lancer(pw.firefox, { channel: 'moz-firefox', executablePath: FIREFOX, firefoxUserPrefs: prefs });
}

async function connecter(b, w, h, login, mdp) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => erreursCourantes.push('JS : ' + String(e.message).slice(0, 200)));
  p.on('response', (r) => { if (r.status() >= 500) { erreursCourantes.push('serveur ' + r.status() + ' ' + r.url().replace(/^.*\/prestige\//, '').replace(/[?].*$/, '').slice(0, 100)); } });
  p.enVol = 0;
  p.on('request', () => { p.enVol++; });
  p.on('requestfinished', () => { p.enVol--; }); p.on('requestfailed', () => { p.enVol--; });
  await p.goto(V.BASE + '/security/index.html', { waitUntil: 'domcontentloaded' });
  await p.click('#str_login'); await p.keyboard.type(login, { delay: 10 });
  await p.click('#str_password'); await p.keyboard.type(mdp, { delay: 10 });
  await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 60000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && Ext.getCmp('content-panel'), null, { timeout: 240000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  return { ctx, p };
}

async function calme(p, max) {
  const debut = Date.now();
  while (Date.now() - debut < (max || 15000)) { await p.waitForTimeout(250); if (p.enVol <= 0) { await p.waitForTimeout(350); if (p.enVol <= 0) { break; } } }
  /* mises en page differees d'ExtJS (Ext.defer, barres flottantes) */
  await p.waitForTimeout(250);
}

async function capturer(p, nom) {
  fs.mkdirSync(CAPTURES, { recursive: true });
  const f = path.join(CAPTURES, nom.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 150) + '.png');
  await p.addStyleTag({ content: '[data-ergo]{outline:3px solid #e00 !important;outline-offset:-2px !important}' }).catch(() => {});
  await p.screenshot({ path: f }).catch(() => {});
  return f;
}

/* Grille vide a l'ouverture (periode du jour) : comme l'utilisateur, la periode est elargie a 12 mois et « rechercher »
   est clique, pour que la premiere ligne et ses icones existent. Lecture seule (GET). */
async function elargirPeriode(p) {
  const c = await p.evaluate(() => {
    const ec = Ext.getCmp('content-panel').items.getAt(0);
    const vis = (x) => x.rendered && x.isVisible(true);
    const grilles = (ec.isXType('tablepanel') ? [ec] : []).concat(ec.query('tablepanel')).filter(vis);
    if (!grilles.length || grilles.some((g) => g.getStore().getCount() > 0)) { return null; }
    const bouton = ec.query('button').filter(vis).find((b) => /recherch/i.test(String(b.text || b.tooltip || '')));
    if (!bouton) { return null; }
    const dates = ec.query('datefield').filter((d) => vis(d) || (d.champPeriode && vis(d.champPeriode)));
    const fin = dates.find((d) => d.champPeriode && d.rolePeriode === 'fin');
    const visibles = dates.filter(vis);
    return { bouton: bouton.getId(), fin: fin ? fin.getId() : null, debut: !fin && visibles.length >= 2 ? visibles[0].getId() : null };
  });
  if (!c || (!c.fin && !c.debut)) { return false; }
  const f = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  const auj = new Date(), du = new Date(auj.getTime() - 365 * 86400000);
  if (c.fin) { await V.saisirPeriode(p, '#' + c.fin, f(du), f(auj)); } else { await V.saisir(p, '#' + c.debut, f(du)); }
  await p.click('#' + c.bouton);
  await calme(p);
  return true;
}

/* juge l'ecran affiche : au repos, puis souris sur chaque grille */
async function jugerEcran(p) {
  const o = { overlay: p.overlay };
  /* l'utilisateur n'a pas fait defiler la page : un defilement provoque par l'ouverture (scrollIntoView du volet) est
     remis a zero ; une page plus haute que la fenetre est jugee a part */
  await p.evaluate(() => { const se = document.scrollingElement || document.documentElement; se.scrollTop = 0; se.scrollLeft = 0; });
  /* masques de chargement (« Chargement... ») : attendus jusqu'a 10 s */
  await p.waitForFunction(() => !Array.from(document.querySelectorAll('.x-mask-msg')).some((m) => m.offsetWidth > 0), null, { timeout: 10000 }).catch(() => {});
  const r = await p.evaluate(controlerDansLaPage, o);
  for (const id of (r.grilles || [])) {
    const c = await p.evaluate((i) => { const g = Ext.getCmp(i); const v = g && g.getView && g.getView(); const e = v && v.el && v.el.dom;
      if (!e) { return null; } const b = e.getBoundingClientRect(); if (b.width < 20 || b.height < 20) { return null; }
      /* point de survol ramene dans la fenetre (grille en partie hors de la fenetre) */
      const x = Math.min(Math.max(b.left + b.width / 2, 1), innerWidth - 2), y = Math.min(Math.max(b.top + Math.min(b.height / 2, 60), 1), innerHeight - 2);
      return { x, y }; }, id);
    if (!c) { continue; }
    await p.mouse.move(c.x, c.y);
    await p.waitForTimeout(250);
    const s = await p.evaluate(controlerDansLaPage, Object.assign({ survol: id }, o));
    s.defauts.forEach((d) => { if (!r.defauts.some((x) => x.famille === d.famille && x.element === d.element)) { d.detail += ' (souris sur la grille)'; r.defauts.push(d); } });
  }
  await p.mouse.move(1, 1);
  return r;
}

function noter(contexte, menu, comp, r, capture) {
  const defauts = (r.defauts || []).map((d) => Object.assign(d, { xtype: comp }));
  defauts.forEach((d) => { const e = exception(menu, d); if (e) { d.exception = e.raison; } });
  const bloquants = defauts.filter((d) => !d.exception && d.famille !== 'grille-large');
  const res = Object.assign({ menu, comp, defauts, mesure: r.mesure, capture: capture || null, ok: bloquants.length === 0 }, contexte);
  resultats.push(res);
  const etiquette = '[' + contexte.nav + ' ' + contexte.taille + '] ' + menu;
  console.log((res.ok ? 'PASS' : 'FAIL') + '  ' + etiquette + (bloquants.length ? '  [' + bloquants.map((d) => FAMILLES[d.famille].split(' ')[0] + ' ' + d.famille + ' : ' + d.element + (d.detail ? ' (' + d.detail + ')' : '')).join(' ; ').slice(0, 900) + ']' : ''));
  return res;
}

async function balayer(b, nav, w, h) {
  const contexte = { nav, taille: w + 'x' + h };
  erreursCourantes = [];
  const { ctx, p } = await connecter(b, w, h, ENV_E2E.LOGIN, 'e2etest');
  p.overlay = nav === 'firefox' && BARRES === 'superposees' ? BARRE_SUPERPOSEE : 0;
  await calme(p, 20000);
  /* ecran ouvert d'office a la connexion */
  let r = await jugerEcran(p);
  r.defauts.push(...erreursCourantes.map((e) => ({ famille: 'erreur-js', element: 'connexion', detail: e })));
  noter(contexte, 'ACCUEIL (ouvert a la connexion, compte du test)', r.xtype, r, r.defauts.length ? await capturer(p, nav + '-' + w + 'x' + h + '-accueil') : null);
  await p.route('**/*', (route) => {
    if (!ecriture(route.request())) { return route.continue(); }
    p.ecritures = (p.ecritures || 0) + 1;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: false, msg: 'balayage : rien n\'est enregistre' }) });
  });
  const menus = await p.evaluate(() => {
    const l = [];
    Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().eachChild((m) => m.eachChild((s) => {
      /* libelles bruts pour le clic (« Rapport  de Gestion » a deux espaces), espaces reduits pour le rapport */
      l.push({ parent: String(m.get('text')).replace(/\s+/g, ' ').trim(), entree: String(s.get('text')).replace(/\s+/g, ' ').trim(),
        parentBrut: String(m.get('text')).trim(), entreeBrute: String(s.get('text')).trim(), comp: s.get('id'), feuille: !s.hasChildNodes() });
    }));
    return l;
  });
  for (const m of menus) {
    const menu = m.parent + ' > ' + m.entree;
    if (FILTRE && !FILTRE.test(menu)) { continue; }
    if (/^d[ée]connexion$/i.test(m.entree) || MENUS_PLUS_UTILISES.has(String(m.comp).toLowerCase())) { continue; }
    erreursCourantes = [];
    let res = { defauts: [] };
    try {
      await V.ouvrirMenu(p, m.parentBrut, m.entreeBrute);
      await p.waitForFunction(() => { const cp = Ext.getCmp('content-panel'); return cp.items.getCount() > 0 && cp.items.getAt(0).rendered; }, null, { timeout: 30000 });
      await calme(p);
      /* boites de message ouvertes par l'ecran (ex. « Nettoyer la suggestion ? ») : notees, puis fermees */
      const boites = await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').map((x) => x.el.dom.textContent.replace(/\s+/g, ' ').trim().slice(0, 120)));
      if (boites.length) {
        await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').forEach((x) => x.hide()));
        await p.waitForTimeout(200);
      }
      const elargie = await elargirPeriode(p).catch(() => false);
      res = await jugerEcran(p);
      if (elargie) { res.periodeElargie = true; }
      if (boites.length) { res.boites = boites; }
    } catch (e) {
      res.defauts.push({ famille: 'ouverture', element: 'menu', detail: String(e.message).split(/\r?\n/)[0].slice(0, 200) });
      await p.keyboard.press('Escape').catch(() => {});
    }
    res.defauts.push(...erreursCourantes.map((e) => ({ famille: 'erreur-js', element: 'ouverture', detail: e })));
    const bloquant = res.defauts.some((d) => d.famille !== 'grille-large' && !exception(menu, Object.assign({ xtype: m.comp }, d)));
    noter(contexte, menu, m.comp, res, bloquant || process.env.CAPTURES_TOUTES === '1' ? await capturer(p, nav + '-' + w + 'x' + h + '-' + menu) : null);
    /* fenetres laissees ouvertes : fermees pour l'ecran suivant */
    await p.evaluate(() => Ext.ComponentQuery.query('window{isVisible()}').forEach((x) => { if (x.xtype === 'messagebox') { x.hide(); } else { x.close(); } })).catch(() => {});
  }
  await ctx.close();
}

/* profil de charge de commande : l'accueil et le tableau de bord ouvert par sa bulle (defaut du 14/12) */
const COMPTE = { id: 'ZZE2E-ERGO', login: 'zze2e-ergo', mdp: 'Zze2e-Ergo-14' };
const nettoyerCompte = () => q(`DELETE FROM t_role_user WHERE lg_USER_ID = '${COMPTE.id}'; DELETE FROM t_event_log WHERE lg_USER_ID = '${COMPTE.id}';
  DELETE FROM t_session_utilisateur WHERE lg_USER_ID = '${COMPTE.id}'; DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '${COMPTE.id}';
  DELETE FROM t_user WHERE lg_USER_ID = '${COMPTE.id}'`);
async function profilCommande(b, nav, w, h) {
  const contexte = { nav, taille: w + 'x' + h };
  erreursCourantes = [];
  const { ctx, p } = await connecter(b, w, h, COMPTE.login, COMPTE.mdp);
  p.overlay = nav === 'firefox' && BARRES === 'superposees' ? BARRE_SUPERPOSEE : 0;
  await calme(p, 20000);
  let r = await jugerEcran(p);
  noter(contexte, 'ACCUEIL (profil charge de commande)', r.xtype, r, r.defauts.length ? await capturer(p, nav + '-' + w + 'x' + h + '-accueil-commande') : null);
  const bulle = await p.evaluate(() => { const x = document.querySelector('.prestige-metro .mt-bulle'); if (!x) { return null; }
    const b = x.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, comp: x.getAttribute('data-composant') }; });
  if (bulle) {
    erreursCourantes = [];
    await p.mouse.click(bulle.x, bulle.y);
    await p.waitForFunction(() => { const cp = Ext.getCmp('content-panel'); return cp.items.getCount() > 0 && cp.items.getAt(0).rendered && cp.items.getAt(0).xtype !== 'mainmenumanager'; }, null, { timeout: 30000 }).catch(() => {});
    await calme(p);
    r = await jugerEcran(p);
    r.defauts.push(...erreursCourantes.map((e) => ({ famille: 'erreur-js', element: 'bulle', detail: e })));
    const nom = 'BULLE DE L\'ACCUEIL > Tableau de bord commande (profil charge de commande, ' + (bulle.comp || '?') + ')';
    noter(contexte, nom, r.xtype, r, r.defauts.length ? await capturer(p, nav + '-' + w + 'x' + h + '-bulle-commande') : null);
  }
  await ctx.close();
}

/* ---------- rapport ---------- */
function rapport(debut) {
  fs.mkdirSync(SORTIE, { recursive: true });
  const duree = Math.round((Date.now() - debut) / 1000);
  fs.writeFileSync(path.join(SORTIE, 'ergonomie.json'), JSON.stringify({ date: new Date().toISOString(), duree, navs: NAVS, tailles: TAILLES, barres: BARRES, resultats }, null, 1));
  const md = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const L = ['# Balayage d\'ergonomie de tous les menus', '',
    `Date : ${new Date().toISOString().slice(0, 16).replace('T', ' ')} ; duree : ${Math.floor(duree / 60)} min ${duree % 60} s ; navigateurs : ${NAVS.join(', ')}`
      + ` (barres de defilement ${BARRES} sous Firefox) ; tailles : ${TAILLES.map((t) => t.join('x')).join(', ')}.`,
    `Ecrans juges : ${resultats.length} (menu x navigateur x taille), dont ${resultats.filter((r) => !r.ok).length} en defaut.`, '',
    'Captures (hors du depot, defauts encadres de rouge) : `' + CAPTURES + '`', '', '## Defauts du 14/12 retrouves', '',
    '| Defaut signale | Retrouve | Ou |', '|---|---|---|'];
  CONNUS_1412.forEach((c) => {
    const vus = resultats.filter((r) => r.defauts.some((d) => reconnu(c, r, d)));
    L.push(`| ${c.libelle} | ${vus.length ? 'OUI' : 'non'} | ${md(vus.map((r) => r.nav + ' ' + r.taille + ' ' + r.menu).join(' ; '))} |`);
  });
  L.push('', '## Defauts par famille', '');
  const estConnu = (r, d) => CONNUS_1412.some((c) => reconnu(c, r, d));
  Object.entries(FAMILLES).forEach(([f, libelle]) => {
    const lignes = [];
    resultats.forEach((r) => r.defauts.filter((d) => d.famille === f && !d.exception).forEach((d) => lignes.push({ r, d })));
    if (!lignes.length) { return; }
    /* regroupe par menu : un defaut vu a plusieurs tailles tient en une ligne */
    const parMenu = {};
    lignes.forEach(({ r, d }) => { const k = r.menu + '|' + d.element; (parMenu[k] = parMenu[k] || { r, d, ou: [] }).ou.push(r.nav + ' ' + r.taille); });
    L.push('### ' + libelle + ' (' + Object.keys(parMenu).length + ')', '', '| Menu | Element | Detail | Ou | Statut |', '|---|---|---|---|---|');
    Object.values(parMenu).forEach(({ r, d, ou }) => L.push(`| ${md(r.menu)} | ${md(d.element)} | ${md(d.detail || '')} | ${[...new Set(ou)].join(', ')} | ${estConnu(r, d) ? 'connu du 14/12' : (f === 'grille-large' ? 'information' : 'suspecte, a decider')} |`));
    L.push('');
  });
  const exc = [];
  resultats.forEach((r) => r.defauts.filter((d) => d.exception).forEach((d) => exc.push(`| ${md(r.menu)} | ${d.famille} | ${md(d.element)} | ${md(d.exception)} |`)));
  if (exc.length) { L.push('## Exceptions appliquees (liste EXCEPTIONS du test)', '', '| Menu | Famille | Element | Raison |', '|---|---|---|---|', ...[...new Set(exc)], ''); }
  L.push('## Resultat par menu et par taille', '', '| Menu | Navigateur | Taille | Resultat | Defauts |', '|---|---|---|---|---|');
  resultats.forEach((r) => L.push(`| ${md(r.menu)} | ${r.nav} | ${r.taille} | ${r.ok ? 'OK' : 'DEFAUT'} | ${md(r.defauts.filter((d) => !d.exception).map((d) => d.famille + ' : ' + d.element).join(' ; '))} |`));
  fs.writeFileSync(path.join(SORTIE, 'RAPPORT_ERGONOMIE.md'), L.join('\n') + '\n');
  return duree;
}

(async () => {
  const debut = Date.now();
  let b = null, compteCree = false, echecTechnique = null;
  try {
    for (const nav of NAVS) {
      b = await lancerNavigateur(nav);
      for (const [w, h] of TAILLES) { await balayer(b, nav, w, h); }
      if (process.env.PROFIL_COMMANDE !== '0' && !FILTRE) {
        const role = q(`SELECT r.lg_ROLE_ID FROM t_role r JOIN t_role_privelege rp ON rp.lg_ROLE_ID = r.lg_ROLE_ID JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
          WHERE p.str_NAME = 'P_CEC_TDB_COMMANDE' AND r.str_NAME IN ('Commande/Stock', 'Stock/Caisse') ORDER BY FIELD(r.str_NAME, 'Commande/Stock', 'Stock/Caisse') LIMIT 1`);
        if (role) {
          if (!compteCree) {
            nettoyerCompte();
            q(`INSERT INTO t_user (lg_USER_ID, str_LOGIN, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_FUNCTION, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, int_CONNEXION)
               VALUES ('${COMPTE.id}', '${COMPTE.login}', MD5('${COMPTE.mdp}'), 'ZZE2E', 'ERGO', 'Commande', 'enable', '1', NOW(), 0);
               INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('${COMPTE.id}', '${role}', '${COMPTE.id}', NOW())`);
            compteCree = true;
          }
          for (const [w, h] of TAILLES) { await profilCommande(b, nav, w, h); }
        } else { console.log('       profil charge de commande : aucun role « Commande/Stock » ou « Stock/Caisse » avec le droit P_CEC_TDB_COMMANDE sur cette base'); }
      }
      await b.close(); b = null;
    }
  } catch (e) {
    echecTechnique = e;
    console.log('FAIL  Execution du balayage sans exception  [' + String(e.stack).split(/\r?\n/).slice(0, 3).join(' ') + ']');
  } finally {
    if (b) { await b.close().catch(() => {}); }
    if (compteCree || process.env.PROFIL_COMMANDE !== '0') {
      nettoyerCompte();
      const reste = q(`SELECT (SELECT COUNT(*) FROM t_user WHERE lg_USER_ID = '${COMPTE.id}') + (SELECT COUNT(*) FROM t_role_user WHERE lg_USER_ID = '${COMPTE.id}')`);
      console.log((reste === '0' ? 'PASS' : 'FAIL') + '  Bilan : compte d\'essai ZZE2E-ERGO retire (utilisateur, role, sessions, journaux, preferences)  [' + reste + ' ligne(s) restante(s)]');
      resultats.bilanOk = reste === '0';
    }
  }
  const duree = rapport(debut);
  const ok = resultats.filter((r) => r.ok).length;
  const connus = CONNUS_1412.filter((c) => resultats.some((r) => r.defauts.some((d) => reconnu(c, r, d))));
  console.log('\nDefauts du 14/12 retrouves : ' + connus.length + '/' + CONNUS_1412.length + (connus.length < CONNUS_1412.length ? ' (manquent : ' + CONNUS_1412.filter((c) => !connus.includes(c)).map((c) => c.libelle).join(' ; ') + ')' : ''));
  console.log('Rapport : ' + path.join(SORTIE, 'RAPPORT_ERGONOMIE.md') + ' ; duree ' + Math.floor(duree / 60) + ' min ' + (duree % 60) + ' s');
  const total = resultats.length + (resultats.bilanOk === undefined ? 0 : 1);
  const passes = ok + (resultats.bilanOk ? 1 : 0);
  console.log(passes + '/' + total + (passes === total && !echecTechnique ? ' OK' : ' ECHEC'));
  process.exit(passes === total && !echecTechnique ? 0 : 1);
})();
