/* VALIDATEUR DE PRODUCTION : DELAIS D'AFFICHAGE, AVEC PLAFONDS, PAR LES VRAIS CLICS (ecran 1366 x 768).
 *
 * Gestes mesures, chacun deux fois : le premier passage chauffe les caches (serveur, base, navigateur), le second est
 * juge ; les deux temps sont donnes dans la preuve.
 *   - connexion : du clic sur « login » jusqu'a la navigation chargee (arbre du menu rempli, son magasin au repos) ;
 *     le temps jusqu'au repos complet de la page (tableau de bord compris) est donne pour information ;
 *   - deconnexion : du clic sur « Se deconnecter » (confirmation de la boite ouverte par le bouton rond de l'en-tete)
 *     jusqu'a la page de connexion affichee ;
 *   - ouverture par le menu de 10 ecrans cles : volet de gauche deplie, rubrique cliquee, puis le chrono part au clic
 *     sur l'entree et s'arrete au chargement complet (plus aucune requete en cours depuis 400 ms, plus de masque) ;
 *     « Ventes » est suivi du clic sur « Nouvelle vente » (ecran de saisie) ;
 *   - recherche sur 1 jour, 3 mois et 1 an dans Ventes terminees, Ticket Z, Suivi mouvement article (un article) et
 *     Liste des articles vendus : periode saisie au clavier dans les champs, chrono au clic sur le bouton de recherche,
 *     arret au chargement complet ; nombre de lignes affichees.
 * Plafonds : connexion 8 s, deconnexion 3 s, ouverture 5 s, recherche courte 5 s, 3 mois 15 s, 1 an 30 s.
 * Aucune erreur JavaScript ni reponse HTTP >= 500 pendant tout le parcours.
 *
 * LECTURE SEULE : toute ecriture partie de la page apres la connexion (methode autre que GET, ou GET d'ecriture des
 * anciennes JSP) est interceptee et rendue en echec sans atteindre le serveur, sauf la connexion et la deconnexion ; leur
 * nombre est donne. La base n'est lue que pour choisir le jour de fin des periodes et l'article suivi.
 *
 * Variables : BASE (url de Prestige), DB_TEST et E2E_BASE_LIBRE (outils/poste.js), DATE_FIN (jj/mm/aaaa, defaut :
 * dernier jour d'au moins 100 ventes terminees).
 * Lancement seul (jamais en meme temps qu'un autre test d'ecran : mesures faussees) :
 *   node src/test/e2e/validateur/test-delais-affichage.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');

const MDP = 'e2etest';
const PLAFOND = { connexion: 8000, deconnexion: 3000, menu: 5000, court: 5000, long: 15000, an: 30000 };
const q = (sql) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', sql],
  { encoding: 'utf8' }).replace(/\r/g, '').trim();

const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); };

/* ---------- periodes : jour de fin = dernier jour d'activite reelle de la copie ---------- */
const jj = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
function jourFin() {
  if (process.env.DATE_FIN) { return process.env.DATE_FIN; }
  const iso = q("SELECT DATE(dt_UPDATED) d FROM t_preenregistrement WHERE str_STATUT='is_Closed' AND dt_UPDATED >= NOW() - INTERVAL 60 DAY"
    + ' GROUP BY d HAVING COUNT(*) >= 100 ORDER BY d DESC LIMIT 1');
  if (!iso) { throw new Error('Aucun jour d\'au moins 100 ventes terminees dans les 60 derniers jours : poser DATE_FIN'); }
  const [a, m, j] = iso.split('-');
  return j + '/' + m + '/' + a;
}
const FIN = jourFin();
const finDate = (() => { const [j, m, a] = FIN.split('/').map(Number); return new Date(a, m - 1, j, 12); })();
const debutAvant = (mois, ans) => { const d = new Date(finDate); d.setMonth(d.getMonth() - mois); d.setFullYear(d.getFullYear() - ans); d.setDate(d.getDate() + 1); return jj(d); };
const PERIODES = [
  { lib: '1 jour', du: FIN, plafond: PLAFOND.court },
  { lib: '3 mois', du: debutAvant(3, 0), plafond: PLAFOND.long },
  { lib: '1 an', du: debutAvant(0, 1), plafond: PLAFOND.an }
];
/* article suivi : l'ecran « Suivi mouvement article » lit t_mouvement (table journaliere ancienne) ; on prend l'article
   le plus present dans cette table sur l'annee mesuree, pour que la recherche d'un an ramene de vraies lignes (CIP du
   produit, aucune donnee de patient) */
const ARTICLE = (() => {
  const [j, m, a] = FIN.split('/');
  return q('SELECT f.int_CIP FROM t_mouvement t JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID'
    + ` WHERE t.dt_DAY > '${a}-${m}-${j}' - INTERVAL 1 YEAR AND t.dt_DAY <= '${a}-${m}-${j}' AND f.int_CIP REGEXP '^[0-9]{7}$'`
    + ' GROUP BY f.lg_FAMILLE_ID ORDER BY COUNT(*) DESC LIMIT 1');
})();

/* ---------- ecritures interceptees (meme regle que recette/recette-ecrans.js) ---------- */
const ecriture = (req) => {
  const u = req.url().replace(/^.*\/prestige\//, '');
  if (/user\/(auth|logout)\b|security\/|action=logout|caisse\/fetch-tickez/i.test(u)) { return false; }
  if (req.method() !== 'GET') { return true; }
  if (!/^(api\/|webservices\/|.*\.jsp)/.test(u)) { return false; }
  return /transaction|[?&]mode=(create|update|delete)|create|update|delete|merge|ponction|recalcul|valider|clotur|import|envoy|annul|supprim|generer|maintenance|correction|suggerer|synchroniser/i
    .test(u.replace(/[?].*$/, '') + (u.includes('mode=') ? u.replace(/^[^?]*/, '') : ''));
};

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);

  /* ---------- reseau : requetes en vol, erreurs ---------- */
  /* requetes en vol, avec leur heure de depart : une requete restee ouverte plus de LONGUE ms (attente longue, flux
     continu) ne retient pas le repos ; son adresse est notee (information, pas une lenteur d'affichage) */
  const LONGUE = 15000;
  const vol = new Map();
  const longues = new Set();
  let derniere = Date.now();
  const nbEnVol = () => { let n = 0; const t = Date.now();
    vol.forEach((t0, r) => { if (t - t0 < LONGUE) { n++; } else { longues.add(r.method() + ' ' + r.url().replace(/^.*\/prestige\//, '').replace(/[?].*$/, '').slice(0, 100)); } });
    return n; };
  const erreursJs = [], erreursHttp = [], interceptees = [];
  const suivi = (r) => ['xhr', 'fetch', 'document', 'script'].indexOf(r.resourceType()) >= 0;
  p.on('request', (r) => { if (suivi(r)) { vol.set(r, Date.now()); derniere = Date.now(); } });
  const fin = (r) => { if (vol.delete(r)) { derniere = Date.now(); } };
  p.on('requestfinished', fin);
  p.on('requestfailed', fin);
  p.on('pageerror', (e) => erreursJs.push(String(e.message).split('\n')[0].slice(0, 200)));
  p.on('response', (r) => { if (r.status() >= 500) { erreursHttp.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^.*\/prestige\//, '').slice(0, 140)); } });
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  await ctx.route('**/*', (route) => {
    const req = route.request();
    if (!ecriture(req)) { return route.continue(); }
    interceptees.push(req.method() + ' ' + req.url().replace(/^.*\/prestige\//, '').slice(0, 120));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: false, msg: 'test des delais : rien n\'est enregistre' }) });
  });

  /* repos : aucune requete en vol depuis 400 ms et aucun masque de chargement visible ; rend l'instant de la derniere
     requete achevee (le temps du geste s'arrete la, pas a la fin de l'attente de 400 ms) */
  async function repos(limite) {
    const finAttente = Date.now() + (limite || 120000);
    while (Date.now() < finAttente) {
      const masque = await p.evaluate(() => !!(window.Ext && Ext.ComponentQuery && (Ext.ComponentQuery.query('loadmask{isVisible()}').length
        || Array.prototype.some.call(document.querySelectorAll('.x-mask-msg'), (e) => e.offsetParent !== null)
        || Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /patienter|chargement|cours de/i.test(m.el.dom.textContent))))).catch(() => false);
      if (!masque && nbEnVol() === 0 && Date.now() - derniere >= 400) { return derniere; }
      await p.waitForTimeout(50);
    }
    throw new Error('pas de repos apres ' + (limite || 120000) + ' ms (' + nbEnVol() + ' requete(s) en cours)');
  }
  const duree = (t0, tFin) => Math.max(0, tFin - t0);
  /* cause d'un echec : la ligne de Playwright qui dit ce qui bloque le clic, et une capture de l'ecran */
  const cause = async (e, nom) => {
    const m = String(e.message).split('\n');
    const bloque = m.filter((l) => /intercepts|not visible|not stable|outside of the viewport/i.test(l)).slice(-2).map((l) => l.trim()).join(' / ');
    const img = require('path').join(require('os').tmpdir(), 'delais-' + nom.replace(/[^a-z0-9]+/gi, '-').slice(0, 50) + '.png');
    await p.screenshot({ path: img }).catch(() => {});
    return m[0] + (bloque ? ' ; ' + bloque : '') + ' ; capture ' + img;
  };
  const s = (ms) => ms === null || ms === undefined ? '—' : (ms / 1000).toFixed(2) + ' s';

  /* ---------- connexion et deconnexion par le formulaire et le bouton de l'en-tete ---------- */
  const navigationChargee = () => p.waitForFunction(() => { const n = window.Ext && Ext.ComponentQuery && Ext.ComponentQuery.query('navigation')[0];
    return !!n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000, polling: 50 });
  async function connexion() {
    await p.goto(vues.BASE + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.locator('#str_login').waitFor({ state: 'visible' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', MDP);
    await p.waitForTimeout(500);
    const t0 = Date.now();
    await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await navigationChargee();
    const nav = Date.now() - t0;
    const toutes = duree(t0, await repos(180000));
    return { ms: nav, repos: toutes };
  }
  async function deconnexion() {
    await p.locator('#hdr-logout-btn .hdr-logout').first().click();
    const oui = p.locator('.deco-boite .x-btn').filter({ hasText: 'Se déconnecter' }).first();
    await oui.waitFor({ state: 'visible', timeout: 10000 });
    await p.waitForTimeout(300);
    const t0 = Date.now();
    await oui.click();
    await p.waitForURL(/\/security\/index\.(html|jsp)/, { timeout: 60000 });
    await p.locator('#str_login').waitFor({ state: 'visible', timeout: 60000 });
    return { ms: Date.now() - t0 };
  }

  /* ---------- menu : libelles lus dans l'arbre de l'utilisateur, par l'ecran vise ---------- */
  const fermerEcrans = async () => {
    await p.evaluate(() => { Ext.ComponentQuery.query('messagebox{isVisible()}').forEach((m) => m.hide());
      try { prestigeShowMetro(); } catch (e) { /* ancien en-tete */ } }).catch(() => {});
    await p.waitForTimeout(800);
    await repos();
  };
  let entreeMenu = null, libelleMenu = null;
  async function versLeMenu(xtype) {
    const lib = await p.evaluate((x) => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()
      .cascadeBy((n) => { if (!r && n.get('id') === x && n.parentNode) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; }, xtype);
    if (!lib) { throw new Error('ecran ' + xtype + ' absent du menu de ' + ENV_E2E.LOGIN); }
    const [parent, entree] = lib.map((t) => String(t).replace(/<[^>]*>/g, '').trim());
    libelleMenu = parent + ' > ' + entree;
    const visible = (sel) => p.locator(sel).filter({ visible: true });
    if (await visible('.prestige-nav .x-grid-row').count() === 0) {
      const id = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n.placeholder ? n.placeholder.getId() : null; });
      if (!id) { throw new Error('volet du menu introuvable'); }
      await p.click('#' + id);
      await visible('.prestige-nav .x-grid-row').first().waitFor({ timeout: 10000 });
    }
    const exact = (t) => new RegExp('^\\s*' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');
    await visible('.prestige-nav .x-grid-row').filter({ has: p.getByText(exact(parent)) }).first().click();
    await visible('.prestige-flyout-menu').first().waitFor({ timeout: 10000 });
    entreeMenu = visible('.prestige-flyout-menu').first().locator('.x-menu-item').filter({ has: p.getByText(exact(entree)) }).first();
    await entreeMenu.waitFor({ state: 'attached', timeout: 10000 });
    await entreeMenu.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
  }
  /* le volet du menu reste deplie apres l'ouverture : il est replie comme l'utilisateur (clic dans l'en-tete), sinon
     il couvre les champs de l'ecran */
  async function replierMenu() {
    if (await p.locator('.prestige-nav .x-grid-row').filter({ visible: true }).count() > 0) {
      /* zone vide de l'en-tete, entre le nom de l'officine et le panier (en 1000 x 33, la cloche ouvrait le centre des
         notifications, qui couvrait ensuite les champs) */
      const zone = await p.evaluate(() => { const t = document.querySelector('.hdr-bell'); const r = t ? t.getBoundingClientRect() : null;
        return r ? { x: Math.max(10, r.left - 90), y: r.top + r.height / 2 } : { x: 920, y: 33 }; });
      await p.mouse.click(zone.x, zone.y);
      await p.locator('.prestige-nav .x-grid-row').filter({ visible: true }).first().waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
    }
  }
  const ecranVisible = (xtype) => p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true) && c.getEl() && c.getHeight() > 100),
    xtype, { timeout: 60000, polling: 50 });
  /* lignes de la grille principale : la plus grande grille visible de l'ecran */
  const lignesGrille = (xtype) => p.evaluate((x) => { const v = Ext.ComponentQuery.query(x).filter((c) => c.isVisible(true))[0];
    const g = (v ? v.query('tablepanel') : []).concat(v && v.isXType && v.isXType('tablepanel') ? [v] : []).filter((t) => t.isVisible(true) && t.getEl())
      .sort((a, c) => c.getWidth() * c.getHeight() - a.getWidth() * a.getHeight())[0];
    if (!g) { return null; }
    const st = g.getStore();
    return { total: st.getTotalCount() || st.getCount(), affichees: g.getView().getNodes().length };
  }, xtype);
  const texteLignes = (l) => (l === null || l === undefined ? 'lignes : —' : typeof l === 'string' ? l : l.total + ' ligne(s), ' + l.affichees + ' affichée(s) sur la page');

  /* un geste mesure deux fois ; `preparer` hors chrono, `action` declenche, `attendre` (facultatif) attend l'ecran */
  async function deuxPassages(preparer, action, attendre) {
    const t = [];
    let lignes = null;
    for (let i = 0; i < 2; i++) {
      await preparer(i);
      const n0 = interceptees.length;
      const t0 = Date.now();
      await action(i);
      if (attendre) { await attendre(); }
      const tFin = await repos();
      t.push({ ms: duree(t0, tFin), ecritures: interceptees.length - n0 });
      if (i === 1 && attendre && attendre.lignes) { lignes = await attendre.lignes(); }
    }
    return { premier: t[0].ms, second: t[1].ms, ecritures: t[0].ecritures + t[1].ecritures, lignes };
  }

  try {
    console.log('Base ' + ENV_E2E.BASE + ' sur ' + vues.BASE + ', compte ' + ENV_E2E.LOGIN + ', écran 1366 x 768 ; périodes finissant le ' + FIN
      + ' ; article suivi : CIP ' + ARTICLE);

    /* ---------- 1. connexion et deconnexion, deux passages ---------- */
    const c1 = await connexion();
    const d1 = await deconnexion();
    const c2 = await connexion();
    ok(`Connexion : du clic sur « login » à la navigation chargée ≤ ${PLAFOND.connexion / 1000} s`, c2.ms <= PLAFOND.connexion,
      `2e passage ${s(c2.ms)} (1er ${s(c1.ms)}) ; repos complet de la page, tableau de bord compris : ${s(c2.repos)} (1er ${s(c1.repos)})`);

    /* ---------- 2. ouverture des ecrans par le menu ---------- */
    const MENUS = [
      ['cloturerventemanager', 'Ventes'],
      ['ventemanager', 'Ventes terminées'],
      ['famillemanager', 'Fiche Article'],
      ['i_order_manager', 'Commande en cours'],
      ['bonlivraisonmanager', 'Bons de livraison / entrée en stock'],
      ['retourfrsmanager', 'Retours fournisseurs'],
      ['saisieperime', 'Saisie des périmés'],
      ['ajustementmanager', 'Ajustement'],
      ['ticketzmanager', 'Ticket Z'],
      ['suivientreevente', 'Suivi mouvement article']
    ];
    for (const [xtype, nom] of MENUS) {
      try {
        const attendre = async () => { await ecranVisible(xtype); };
        attendre.lignes = () => lignesGrille(xtype);
        const m = await deuxPassages(async () => { await fermerEcrans(); await versLeMenu(xtype); }, () => entreeMenu.click(), attendre);
        await replierMenu();
        ok(`Ouverture par le menu : ${nom} (${libelleMenu}) ≤ ${PLAFOND.menu / 1000} s`, m.second <= PLAFOND.menu,
          `2e passage ${s(m.second)} (1er ${s(m.premier)}) ; ${texteLignes(m.lignes)}` + (m.ecritures ? ` ; ${m.ecritures} écriture(s) interceptée(s)` : ''));
      } catch (e) {
        ok(`Ouverture par le menu : ${nom}`, false, 'parcours interrompu : ' + await cause(e, 'menu-' + nom));
        await p.keyboard.press('Escape').catch(() => {});
      }
    }

    /* « Ventes » puis « Nouvelle vente » : l'ecran de saisie (la vente n'existe en base qu'au premier produit) */
    try {
      const m = await deuxPassages(async () => {
        await fermerEcrans();
        await versLeMenu('cloturerventemanager');
        await entreeMenu.click();
        await replierMenu();
        /* fenetre « Quitter la vente en cours ? » : on revient a la liste sans rien garder (aucun produit saisi) */
        const sortie = p.locator('#psv-choix-attente');
        if (await sortie.waitFor({ state: 'visible', timeout: 1500 }).then(() => true).catch(() => false)) {
          throw new Error('fenêtre « Quitter la vente en cours ? » inattendue : une vente était en saisie');
        }
        await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((c) => c.isVisible(true)), null, { timeout: 60000, polling: 50 });
        await repos();
      }, () => vues.cliquer(p, 'cloturerventemanager #addBtn'), async () => { await ecranVisible('doventemanager'); });
      ok(`Ouverture par le menu : Ventes > Nouvelle vente (écran de saisie) ≤ ${PLAFOND.menu / 1000} s`, m.second <= PLAFOND.menu,
        `2e passage ${s(m.second)} (1er ${s(m.premier)})` + (m.ecritures ? ` ; ${m.ecritures} écriture(s) interceptée(s)` : ''));
    } catch (e) {
      ok('Ouverture par le menu : Ventes > Nouvelle vente', false, 'parcours interrompu : ' + await cause(e, 'nouvelle-vente'));
    }

    /* ---------- 3. recherches sur 1 jour, 3 mois, 1 an ---------- */
    /* periode saisie au clavier : selecteur unique « du → au » s'il est pose sur le champ de fin, sinon les deux champs */
    async function periode(requeteDebut, requeteFin, du, au) {
      const unique = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r)[0]; return !!(c && c.champPeriode && c.champPeriode.isVisible(true)); }, requeteFin);
      if (unique) { await vues.saisirPeriode(p, requeteFin, du, au); } else { await vues.saisir(p, requeteDebut, du); await vues.saisir(p, requeteFin, au); }
      await p.waitForTimeout(300);
      await repos();
    }
    const RECHERCHES = [
      { nom: 'Ventes terminées', xtype: 'ventemanager', du: 'ventemanager #dtStart', au: 'ventemanager #dtEnd',
        lancer: () => vues.cliquer(p, 'ventemanager #rechercher'), lignes: () => lignesGrille('ventemanager') },
      { nom: 'Ticket Z', xtype: 'ticketzmanager', du: 'ticketzmanager #dtStart', au: 'ticketzmanager #dtEnd',
        lancer: () => vues.cliquer(p, 'ticketzmanager #afficher'),
        lignes: () => p.evaluate(() => { const v = Ext.ComponentQuery.query('ticketzmanager')[0].getEl().dom;
          return v.querySelectorAll('.ticketz-carte').length + ' carte(s) de récapitulatif, ' + v.querySelectorAll('.ticketz-carte tr').length + ' ligne(s)'; }) },
      { nom: 'Suivi mouvement article (CIP ' + ARTICLE + ')', xtype: 'suivientreevente', du: '#datedebut', au: '#datefin',
        avant: async () => { await vues.saisir(p, 'suivientreevente #rechecher', ARTICLE); await repos(); },
        lancer: () => vues.cliquer(p, 'suivientreevente button[text=rechercher]'), lignes: () => lignesGrille('suivientreevente') },
      { nom: 'Liste des articles vendus', xtype: 'articlevendumanager', du: '#dt_Date_Debut', au: '#dt_Date_Fin',
        lancer: () => vues.cliquer(p, 'articlevendumanager #btnRechercherArticlesVendus'), lignes: () => lignesGrille('articlevendumanager') }
    ];
    for (const r of RECHERCHES) {
      try {
        await fermerEcrans();
        await versLeMenu(r.xtype);
        await entreeMenu.click();
        await ecranVisible(r.xtype);
        await repos();
        await replierMenu();
        if (r.avant) { await r.avant(); }
      } catch (e) {
        ok(`Recherche : ${r.nom}`, false, 'ouverture interrompue : ' + await cause(e, 'ouverture-' + r.nom));
        continue;
      }
      for (const per of PERIODES) {
        try {
          const attendre = async () => {};
          attendre.lignes = r.lignes;
          const m = await deuxPassages(() => periode(r.du, r.au, per.du, FIN), r.lancer, attendre);
          /* la recherche d'un an doit ramener de vraies lignes : un delai mesure sur un resultat vide ne prouve rien */
          const garnie = per.lib !== '1 an' || (m.lignes && (typeof m.lignes === 'string' ? /^[1-9]/.test(m.lignes) : m.lignes.total > 0));
          ok(`Recherche ${per.lib} : ${r.nom} ≤ ${per.plafond / 1000} s` + (per.lib === '1 an' ? ', avec des lignes' : ''), m.second <= per.plafond && garnie,
            `${per.du} → ${FIN} ; 2e passage ${s(m.second)} (1er ${s(m.premier)}) ; ${texteLignes(m.lignes)}` + (m.ecritures ? ` ; ${m.ecritures} écriture(s) interceptée(s)` : ''));
        } catch (e) {
          ok(`Recherche ${per.lib} : ${r.nom}`, false, 'parcours interrompu : ' + await cause(e, 'recherche-' + per.lib + '-' + r.nom));
          await p.keyboard.press('Escape').catch(() => {});
        }
      }
    }

    /* ---------- 4. deconnexion (second passage) ---------- */
    await fermerEcrans();
    const d2 = await deconnexion();
    ok(`Déconnexion : du clic sur « Se déconnecter » à la page de connexion ≤ ${PLAFOND.deconnexion / 1000} s`, d2.ms <= PLAFOND.deconnexion,
      `2e passage ${s(d2.ms)} (1er ${s(d1.ms)})`);
  } catch (e) {
    ok('Parcours sans exception', false, String(e.stack || e.message).slice(0, 500));
  } finally {
    ok('Aucune erreur JavaScript pendant le parcours', erreursJs.length === 0, erreursJs.length + ' erreur(s) ' + erreursJs.slice(0, 5).join(' | '));
    ok('Aucune réponse HTTP ≥ 500 pendant le parcours', erreursHttp.length === 0, erreursHttp.length + ' réponse(s) ' + erreursHttp.slice(0, 5).join(' | '));
    console.log('Écritures interceptées (rien n\'est parti vers le serveur) : ' + interceptees.length
      + (interceptees.length ? ' — ' + [...new Set(interceptees)].slice(0, 8).join(' | ') : ''));
    console.log('Requêtes restées ouvertes plus de ' + (LONGUE / 1000) + ' s (hors mesure) : ' + (longues.size ? [...longues].join(' | ') : 'aucune'));
    await b.close().catch(() => {});
    const ko = res.filter((x) => !x).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
