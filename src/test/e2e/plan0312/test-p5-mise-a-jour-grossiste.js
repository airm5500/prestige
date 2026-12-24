/* PLAN DU 03/12, POINT 5 : menu Grossiste, onglet « Mise à jour grossiste » (changement en masse du grossiste principal).
 *
 * Jeu d'essai (marque ZZE2E, une famille d'articles et un grossiste « ZZE2E UBIPHARM » propres au test) :
 *   A1 LABOREX, fiche chez LABOREX seulement        -> DPCI, fiche créée avec le même code (CIP)
 *   A2 UBIPHARM, fiche DPCI désactivée               -> DPCI, fiche réactivée
 *   A3 LABOREX, fiche DPCI active (autre code)       -> DPCI, fiche existante gardée (son code)
 *   A4 déjà DPCI                                     -> ignoré, rien n'est touché
 *   A5 LABOREX, son CIP est le code DPCI de B1       -> échec « code déjà utilisé »
 *   A6 LABOREX + produit détail A6D                  -> DPCI tous les deux, deux fiches créées
 *   A7 LABOREX, décoché dans « Tout le résultat »    -> non touché
 *   A8 TEDIS (autre emplacement)                     -> 2e passage : filtre « grossiste actuel » TEDIS, coché seul,
 *                                                      vers ZZE2E UBIPHARM
 *   A9 LABOREX (autre emplacement)                   -> hors filtre emplacement, non touché
 *   B1 DPCI (autre emplacement), porteur du code DPCI de A5
 * Parcours par l'écran : menu « Grossiste », onglet, filtres choisis dans les listes, cases, confirmation dans le
 * bouton (deux clics, aucune fenêtre), rapport.
 * Rapprochement : grossiste principal identique dans le rapport, la liste de l'onglet, la base, la fiche article
 * (formulaire « Modifier »), l'historique de la fiche, le diagnostic de suggestion, la suggestion créée (et son export),
 * la commande issue de la suggestion (et son export CSV).
 * Bilan : exactement les produits attendus changent (t_famille, t_famille_history), exactement 4 fiches créées et 1
 * réactivée, une trace par produit changé ; aucune autre ligne existante de t_famille / t_famille_grossiste touchée.
 * Ergonomie : 1280×600, 1366×768, 1920×1080 : molette jusqu'à la dernière ligne, page suivante / précédente, boutons
 * visibles et non recouverts. Aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/plan0312/test-p5-mise-a-jour-grossiste.js
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV = require('../outils/poste');
const { connexion, cliquer, choisir } = require('../outils/vues');
const { ouvrirParMenu } = require('./commun');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV.MARIADB, '--default-character-set=utf8mb4', ENV.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r/g, '').trim();
const t = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const PID = String(process.pid).slice(-5).padStart(5, '0');
const MARQUE = 'ZZE2E-' + PID;
const FA = 'ZZE2E-FA-' + PID, UBI = 'ZZE2E-UBI-' + PID;
const id = (k) => MARQUE + '-' + k;
const cip = (n) => '98' + PID + String(n).padStart(2, '0');
const CODES = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A6D', 'A7', 'A8', 'A9', 'B1'];
const IDS = CODES.map(id);
const liste = IDS.map(t).join(',');
const DOWNLOADS = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-p5-'));
let debut = null, suggestionsAvant = '', commandes = [];

const G = {}, N = {};
/* libelle exact (« DPCI ») ; sinon l'agence principale du meme grossiste, comme sur plaque (« DPCI YOP », « TEDIS PHARMA
   ABIDJAN ») : les controles utilisent ensuite le libelle trouve (N), jamais un nom ecrit en dur */
function grossistes() {
  const l = (x) => sql("SELECT CONCAT(lg_GROSSISTE_ID, '|', str_LIBELLE) FROM t_grossiste WHERE str_STATUT = 'enable' AND (str_LIBELLE = " + t(x)
    + " OR str_LIBELLE LIKE " + t(x + ' %') + ") ORDER BY str_LIBELLE = " + t(x) + " DESC, (str_LIBELLE LIKE '% YOP' OR str_LIBELLE LIKE '% ABIDJAN') DESC, str_LIBELLE LIMIT 1");
  [['LABOREX', 'LABOREX-CI YOP'], ['DPCI', 'DPCI'], ['TEDIS', 'TEDIS PHARMA']].forEach(([k, x]) => { const [i, n] = (l(x) || '|').split('|'); G[k] = i; N[k] = n; });
  if (!G.LABOREX || !G.DPCI || !G.TEDIS) { throw new Error('Grossistes LABOREX-CI YOP, DPCI, TEDIS PHARMA attendus : ' + JSON.stringify(G)); }
}
const exact = (x) => new RegExp('^\\s*' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');

function nettoyer() {
  const cmds = sql("SELECT IFNULL(GROUP_CONCAT(DISTINCT CONCAT('''', d.lg_ORDER_ID, '''')), '') FROM t_order_detail d WHERE d.lg_FAMILLE_ID IN (" + liste + ")");
  const sugg = sql("SELECT IFNULL(GROUP_CONCAT(DISTINCT CONCAT('''', d.lg_SUGGESTION_ORDER_ID, '''')), '') FROM t_suggestion_order_details d WHERE d.lg_FAMILLE_ID IN (" + liste + ")");
  let s = '';
  if (cmds) {
    s += "DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (" + cmds + ") AND lg_FAMILLE_ID IN (" + liste + ");"
      + "DELETE FROM t_order WHERE lg_ORDER_ID IN (" + cmds + ") AND NOT EXISTS (SELECT 1 FROM t_order_detail x WHERE x.lg_ORDER_ID = t_order.lg_ORDER_ID);";
  }
  s += "DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (" + liste + ");";
  if (sugg) {
    s += "DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (" + sugg + ") AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details x WHERE x.lg_SUGGESTION_ORDER_ID = t_suggestion_order.lg_SUGGESTION_ORDER_ID);";
  }
  s += "DELETE FROM t_event_log WHERE str_TYPE_LOG IN (" + liste + ");"
    + "DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (" + liste + ");"
    + "DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (" + liste + ");"
    + "DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (" + liste + ");"
    + "DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (" + liste + ");"
    + "DELETE FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID = " + t(FA) + ";"
    + "DELETE FROM t_grossiste WHERE lg_GROSSISTE_ID = " + t(UBI) + ";";
  sql(s);
}

let R1, R2, EMPL;
function poser() {
  EMPL = sql("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = " + t(ENV.LOGIN));
  const modele = sql("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = " + t(EMPL)
    + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND f.lg_ZONE_GEO_ID IS NOT NULL AND f.lg_CODE_TVA_ID IS NOT NULL ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  R1 = sql("SELECT lg_ZONE_GEO_ID FROM t_famille WHERE lg_FAMILLE_ID = " + t(modele));
  R2 = sql("SELECT lg_ZONE_GEO_ID FROM t_zone_geographique WHERE lg_ZONE_GEO_ID <> " + t(R1) + " AND str_STATUT = 'enable' ORDER BY lg_ZONE_GEO_ID LIMIT 1");
  const fa = sql("SELECT lg_FAMILLEARTICLE_ID FROM t_famille WHERE lg_FAMILLE_ID = " + t(modele));
  let s = "CREATE TEMPORARY TABLE zz_fa AS SELECT * FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID = " + t(fa) + ";"
    + "UPDATE zz_fa SET lg_FAMILLEARTICLE_ID = " + t(FA) + ", str_LIBELLE = " + t('ZZE2E GROSSISTE ' + PID) + ", str_CODE_FAMILLE = 'ZZE2E', str_STATUT = 'enable';"
    + "INSERT INTO t_famillearticle SELECT * FROM zz_fa;"
    + "CREATE TEMPORARY TABLE zz_g AS SELECT * FROM t_grossiste WHERE lg_GROSSISTE_ID = " + t(G.DPCI) + ";"
    + "UPDATE zz_g SET lg_GROSSISTE_ID = " + t(UBI) + ", str_LIBELLE = 'ZZE2E UBIPHARM', str_CODE = 'ZZE2EUBI', str_STATUT = 'enable';"
    + "INSERT INTO t_grossiste SELECT * FROM zz_g;"
    + "CREATE TEMPORARY TABLE zz_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = " + t(modele) + ";";
  /* code, grossiste principal, emplacement, CIP, parent */
  const P = {
    A1: [G.LABOREX, R1, cip(1)], A2: [UBI, R1, cip(2)], A3: [G.LABOREX, R1, cip(3)], A4: [G.DPCI, R1, cip(4)],
    A5: [G.LABOREX, R1, cip(5)], A6: [G.LABOREX, R1, cip(6)], A6D: [G.LABOREX, R1, cip(6) + 'D', 'A6'], A7: [G.LABOREX, R1, cip(7)],
    A8: [G.TEDIS, R2, cip(8)], A9: [G.LABOREX, R2, cip(9)], B1: [G.DPCI, R2, cip(10)]
  };
  for (const k of CODES) {
    const [g, r, c, parent] = P[k];
    s += "UPDATE zz_f SET lg_FAMILLE_ID = " + t(id(k)) + ", int_CIP = " + t(c) + ", int_EAN13 = NULL, str_NAME = " + t('ZZE2E GRO ' + PID + ' ' + k)
      + ", str_DESCRIPTION = " + t('ZZE2E GRO ' + PID + ' ' + k) + ", lg_FAMILLEARTICLE_ID = " + t(FA) + ", lg_GROSSISTE_ID = " + t(g)
      + ", lg_ZONE_GEO_ID = " + t(r) + ", str_STATUT = 'enable', bool_DECONDITIONNE = " + (parent ? 1 : 0)
      + ", bool_DECONDITIONNE_EXIST = " + (k === 'A6' ? 1 : 0) + ", lg_FAMILLE_PARENT_ID = " + (parent ? t(id(parent)) : "''")
      + ", int_SEUIL_MIN = 5, int_STOCK_REAPROVISONEMENT = 5, int_QTE_REAPPROVISIONNEMENT = 3, bool_SUGGERABLE = 1, int_PRICE = " + (1000 + CODES.indexOf(k) * 100)
      + ", int_PAF = " + (700 + CODES.indexOf(k) * 70) + ";"
      + "INSERT INTO t_famille SELECT * FROM zz_f;"
      + "INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, lg_EMPLACEMENT_ID, str_STATUT, dt_UPDATED) VALUES ("
      + t(id(k) + '-S') + ", " + t(id(k)) + ", 0, 0, " + t(EMPL) + ", 'enable', NOW());";
  }
  const fg = (k, g, code, statut) => "INSERT INTO t_famille_grossiste (lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, str_CODE_ARTICLE, int_PRICE, int_PAF, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ("
    + t(id(k) + '-FG-' + g.slice(-6)) + ", " + t(id(k)) + ", " + t(g) + ", " + t(code) + ", 1000, 700, " + t(statut) + ", NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY);";
  for (const k of CODES) { s += fg(k, P[k][0], P[k][2], 'enable'); }
  s += fg('A2', G.DPCI, cip(2), 'disable');
  s += fg('A3', G.DPCI, 'ZZDPCI-A3-' + PID, 'enable');
  s += fg('B1', G.DPCI, cip(5), 'enable').replace(id('B1') + '-FG-' + G.DPCI.slice(-6), id('B1') + '-FG2');
  sql(s);
}

/* empreintes du bilan : lignes existantes hors jeu d'essai */
const empreinte = (requete) => sql("SET SESSION group_concat_max_len = 1000000000; " + requete);
const empFamilleAutres = () => empreinte("SELECT CONCAT(COUNT(*), ':', MD5(GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_ID, IFNULL(lg_GROSSISTE_ID, '~'), str_STATUT) ORDER BY lg_FAMILLE_ID))) FROM t_famille WHERE lg_FAMILLE_ID NOT IN (" + liste + ")");
let idsFgAvant;
const empFgAnciennes = () => empreinte("SELECT CONCAT(COUNT(*), ':', MD5(GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, IFNULL(str_CODE_ARTICLE, '~'), IFNULL(str_STATUT, '~'), IFNULL(dt_UPDATED, '~')) ORDER BY lg_FAMILLE_GROSSISTE_ID))) FROM t_famille_grossiste WHERE dt_CREATED < " + t(debut) + " AND lg_FAMILLE_ID NOT IN (" + liste + ")");
const histoParProduit = () => { const o = {}; CODES.forEach((k) => { o[k] = 0; });
  sql("SELECT lg_FAMILLE_ID, COUNT(*) FROM t_famille_history WHERE lg_FAMILLE_ID IN (" + liste + ") GROUP BY lg_FAMILLE_ID").split('\n').filter(Boolean)
    .forEach((l) => { const [a, n] = l.split('\t'); o[CODES[IDS.indexOf(a)]] = Number(n); }); return o; };
const grossisteDe = (k) => sql("SELECT g.str_LIBELLE FROM t_famille f JOIN t_grossiste g USING (lg_GROSSISTE_ID) WHERE f.lg_FAMILLE_ID = " + t(id(k)));
const fichesDe = (k) => sql("SELECT IFNULL(GROUP_CONCAT(CONCAT(g.str_LIBELLE, '=', IFNULL(fg.str_CODE_ARTICLE, ''), '/', fg.str_STATUT) ORDER BY g.str_LIBELLE, fg.str_STATUT SEPARATOR ' ; '), '') FROM t_famille_grossiste fg JOIN t_grossiste g USING (lg_GROSSISTE_ID) WHERE fg.lg_FAMILLE_ID = " + t(id(k)));

async function attendreProduits(p) {
  await p.waitForFunction(() => { const o = Ext.ComponentQuery.query('grossisteonglets')[0]; return o && !o.storeProduits.isLoading(); }, null, { timeout: 120000 });
  await p.waitForTimeout(300);
}
const lignesAffichees = (p) => p.evaluate(() => Ext.ComponentQuery.query('grossisteonglets')[0].storeProduits.getRange().map((r) => ({ id: r.get('id'), cip: r.get('cip'), grossiste: r.get('grossiste'), code: r.get('code') })));

/* onglet « Produits » de la zone du bas (le rapport s'affiche apres un changement) */
async function ongletProduits(p) {
  const id = await p.evaluate(() => { const d = Ext.ComponentQuery.query('grossisteonglets #detailsMajGrossiste')[0]; return d.getTabBar().items.getAt(0).getId(); });
  await p.click('#' + id);
  await p.waitForTimeout(300);
}

/* clic sur la case d'une ligne de la grille des produits (par son CIP) */
async function cocher(p, c) {
  const sel = await p.evaluate((c) => { const g = Ext.ComponentQuery.query('grossisteonglets #produitsMajGrossiste')[0]; const i = g.getStore().findExact('cip', c);
    const n = i >= 0 ? g.getView().getNode(i) : null; const ch = n && n.querySelector('.x-grid-row-checker'); if (ch) { ch.id = ch.id || ('e2e-case-' + c); } return ch ? ch.id : null; }, c);
  if (!sel) { throw new Error('Ligne absente : ' + c); }
  await p.click('#' + sel);
}

/* bouton avec confirmation dans le bouton : premier clic arme, second clic confirme */
async function changer(p) {
  await cliquer(p, 'grossisteonglets #appliquerMajGrossiste');
  await p.waitForTimeout(700);
  const arme = await p.evaluate(() => Ext.ComponentQuery.query('grossisteonglets #appliquerMajGrossiste')[0].getEl().dom.textContent);
  const rep = p.waitForResponse((r) => r.url().includes('/grossiste-mise-a-jour/appliquer'), { timeout: 600000 });
  await cliquer(p, 'grossisteonglets #appliquerMajGrossiste');
  const r = await (await rep).json();
  await p.waitForFunction(() => { const o = Ext.ComponentQuery.query('grossisteonglets')[0]; return !o.maj.loadMask || !o.maj.loadMask.isVisible(); }, null, { timeout: 60000 });
  await attendreProduits(p);
  return { arme, r };
}

/* ergonomie de l'onglet a une taille d'ecran donnee */
async function ergonomie(p, l, h) {
  await p.setViewportSize({ width: l, height: h });
  await p.waitForTimeout(800);
  const r = await p.evaluate(() => {
    const o = Ext.ComponentQuery.query('grossisteonglets')[0];
    const vis = (c) => { if (!c || !c.isVisible(true)) { return 'masqué'; } const b = c.getEl().dom.getBoundingClientRect();
      if (b.width < 4 || b.height < 4 || b.right > window.innerWidth + 1 || b.bottom > window.innerHeight + 1 || b.left < -1 || b.top < -1) { return 'hors écran ' + JSON.stringify([b.left, b.top, b.right, b.bottom]); }
      const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return c.getEl().dom.contains(e) ? 'ok' : 'recouvert par ' + (e && (e.id || e.className)); };
    const c = (q) => o.down(q);
    return { appliquer: vis(c('#appliquerMajGrossiste')), rechercher: vis(c('#rechercherMajGrossiste')), nouveau: vis(c('#nouveauGrossiste')),
      tout: vis(c('#toutResultat')), pages: vis(c('#pagesMajGrossiste')), suivante: vis(c('#pagesMajGrossiste').down('#next')),
      filtres: ['#filtreFamille', '#filtreGrossiste', '#filtreRayon', '#rechercheMajGrossiste'].map((q) => vis(c(q))),
      /* debordement horizontal VISIBLE : un element affiche qui depasse a droite (un masque ExtJS cache, deja present sur
         l'onglet « Liste », agrandit le document sans rien montrer ni barre de defilement : il n'est pas compte) */
      horizontal: [...document.querySelectorAll('body *')].some((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > window.innerWidth + 1 && getComputedStyle(e).visibility !== 'hidden' && e.offsetParent !== null; }),
      /* elements qui depassent a droite (le plus profond d'abord), pour le diagnostic */
      depassent: document.documentElement.scrollWidth > window.innerWidth + 1 ? [...document.querySelectorAll('body *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > window.innerWidth + 1; })
        .slice(-4).map((e) => { let c = null, x = e; while (x && !c) { c = x.id && Ext.getCmp(x.id); x = x.parentElement; }
          return e.tagName + '.' + String(e.className).slice(0, 50) + '#' + e.id + ' parent ' + (e.parentElement ? e.parentElement.tagName + '.' + String(e.parentElement.className).slice(0, 40) : '') + ' vis ' + getComputedStyle(e).visibility + '@' + Math.round(e.getBoundingClientRect().right) + (c ? ' <' + c.getXType() + (c.itemId ? '#' + c.itemId : '') + (c.ownerCt ? ' dans ' + c.ownerCt.getXType() + (c.ownerCt.itemId ? '#' + c.ownerCt.itemId : '') : '') + '>' : ''); }) : [] };
  });
  const tout = [r.appliquer, r.rechercher, r.nouveau, r.tout, r.pages, r.suivante].concat(r.filtres);
  ok(l + '×' + h + ' : boutons, filtres et pagination visibles et non recouverts, pas de défilement horizontal', tout.every((x) => x === 'ok') && !r.horizontal, JSON.stringify(r));
  /* molette jusqu'a la derniere ligne */
  const box = await p.evaluate(() => { const v = Ext.ComponentQuery.query('grossisteonglets #produitsMajGrossiste')[0].getView().getEl().dom.getBoundingClientRect(); return [v.left + v.width / 2, v.top + v.height / 2]; });
  await p.mouse.move(box[0], box[1]);
  for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 400); }
  await p.waitForTimeout(400);
  const derniere = await p.evaluate(() => { const g = Ext.ComponentQuery.query('grossisteonglets #produitsMajGrossiste')[0]; const v = g.getView(); const n = v.getNode(g.getStore().getCount() - 1);
    if (!n) { return 'aucune ligne'; } const b = n.getBoundingClientRect(), z = v.getEl().dom.getBoundingClientRect(); return b.bottom <= z.bottom + 1 && b.top >= z.top - 1 ? 'ok' : JSON.stringify([b.top, b.bottom, z.top, z.bottom]); });
  ok(l + '×' + h + ' : la molette amène la dernière ligne de la page à l\'écran', derniere === 'ok', derniere);
  const page = () => p.evaluate(() => Ext.ComponentQuery.query('grossisteonglets')[0].storeProduits.currentPage);
  const p0 = await page();
  await cliquer(p, 'grossisteonglets #pagesMajGrossiste #next'); await attendreProduits(p);
  const p1 = await page();
  await cliquer(p, 'grossisteonglets #pagesMajGrossiste #prev'); await attendreProduits(p);
  const p2 = await page();
  ok(l + '×' + h + ' : page suivante puis précédente', p1 === p0 + 1 && p2 === p0, [p0, p1, p2].join(' → '));
}

(async () => {
  grossistes();
  try { nettoyer(); } catch (e) { console.log('nettoyage initial : ' + e.message); }
  try { poser(); } catch (e) { nettoyer(); throw e; }
  debut = sql('SELECT NOW()');
  suggestionsAvant = sql("SELECT IFNULL(GROUP_CONCAT(lg_SUGGESTION_ORDER_ID), '') FROM t_suggestion_order WHERE lg_GROSSISTE_ID = " + t(G.DPCI));
  const famAvant = empFamilleAutres();
  const fgAvant = empFgAnciennes();
  const histAvant = histoParProduit();
  const b = await ENV.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await connexion(p, ENV.LOGIN, 'e2etest');
    /* menu Grossiste : le conteneur a onglets s'ouvre, la liste d'abord */
    await ouvrirParMenu(p, 'grossistemanager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('grossisteonglets').length > 0 && Ext.ComponentQuery.query('grossisteonglets grossistemanager').length > 0, null, { timeout: 60000 });
    const onglets = await p.evaluate(() => Ext.ComponentQuery.query('grossisteonglets #ongletsGrossiste button').map((x) => x.text));
    ok('Menu Grossiste : onglets « Liste », « Mise à jour grossiste », « Fichiers d\'importation » et « Fichiers d\'exportation », la liste des grossistes inchangée', JSON.stringify(onglets) === JSON.stringify(['Liste', 'Mise à jour grossiste', 'Fichiers d\'importation', 'Fichiers d\'exportation'])
      && await p.evaluate(() => Ext.ComponentQuery.query('grossisteonglets')[0].getLayout().getActiveItem().isXType('grossistemanager')), JSON.stringify(onglets));
    /* reference : l'onglet « Liste » (ecran deja present) a 1280 x 600 deborde-t-il deja a l'horizontale ? */
    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(800);
    const refListe = await p.evaluate(() => ({ deborde: document.documentElement.scrollWidth > window.innerWidth + 1, largeur: document.documentElement.scrollWidth }));
    console.log('INFO  Onglet « Liste » a 1280x600 : ' + JSON.stringify(refListe));
    await p.setViewportSize({ width: 1600, height: 950 }); await p.waitForTimeout(500);
    await cliquer(p, 'grossisteonglets #gro-maj');
    await attendreProduits(p);

    /* ergonomie, liste complete (plusieurs pages) */
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) { await ergonomie(p, l, h); }
    await p.setViewportSize({ width: 1280, height: 600 });

    /* 1er passage : famille ZZE2E, emplacement R1, tout le resultat sauf A7, vers DPCI */
    await choisir(p, 'grossisteonglets #filtreFamille', 'ZZE2E GROSSISTE ' + PID);
    const libR1 = sql("SELECT str_LIBELLEE FROM t_zone_geographique WHERE lg_ZONE_GEO_ID = " + t(R1));
    await choisir(p, 'grossisteonglets #filtreRayon', libR1);
    await cliquer(p, 'grossisteonglets #rechercherMajGrossiste');
    await attendreProduits(p);
    const vus1 = await lignesAffichees(p);
    const attendus1 = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'].map((k) => cip(Number(k.slice(1))));
    ok('Filtres famille + emplacement : les 7 produits attendus (le produit détail suit son parent, hors liste)', JSON.stringify(vus1.map((x) => x.cip).sort()) === JSON.stringify(attendus1.sort()), vus1.map((x) => x.cip).join(','));
    ok('Liste : grossiste principal et code chez lui = base', vus1.every((x) => x.grossiste === grossisteDe(CODES[IDS.indexOf(x.id)]) && x.code === sql("SELECT IFNULL(MIN(str_CODE_ARTICLE), '') FROM t_famille_grossiste fg JOIN t_famille f USING (lg_FAMILLE_ID) WHERE f.lg_FAMILLE_ID = " + t(x.id) + " AND fg.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND fg.str_STATUT = 'enable'")), JSON.stringify(vus1));
    await cliquer(p, 'grossisteonglets #toutResultat');
    await p.waitForTimeout(400);
    await cocher(p, cip(7));
    const compte = await p.evaluate(() => Ext.ComponentQuery.query('grossisteonglets #compteMajGrossiste')[0].getEl().dom.textContent);
    ok('« Tout le résultat » puis A7 décoché : 6 produits choisis', /6 produits choisis/.test(compte), compte);
    await choisir(p, 'grossisteonglets #nouveauGrossiste', exact(N.DPCI));
    const { arme, r: r1 } = await changer(p);
    ok('Confirmation dans le bouton (aucune fenêtre surgissante)', new RegExp('Confirmer : 6 produits vers ' + N.DPCI).test(arme) && await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length === 0 && Ext.ComponentQuery.query('window{isVisible()}').length === 0), arme);
    ok('Rapport du 1er passage : 6 demandés, 4 succès, 1 échec, 1 ignoré, 3 fiches créées, 1 réactivée, 1 détail',
      r1.success && r1.demandes === 6 && r1.succes === 4 && r1.echecs === 1 && r1.ignores === 1 && r1.fichesCreees === 3 && r1.fichesReactivees === 1 && r1.details === 1 && r1.produitsModifies === 5 && r1.traces === 5,
      JSON.stringify(Object.assign({}, r1, { lignes: undefined })));
    const parCip = {}; (r1.lignes || []).forEach((x) => { parCip[x.cip] = x; });
    ok('Rapport ligne par ligne : résultat et détail de chaque produit',
      parCip[cip(1)].resultat === 'Succès' && new RegExp('Fiche créée chez ' + N.DPCI + ' \\(code ').test(parCip[cip(1)].detail) && parCip[cip(1)].avant === N.LABOREX
      && parCip[cip(2)].resultat === 'Succès' && /réactivée/.test(parCip[cip(2)].detail) && parCip[cip(2)].avant === 'ZZE2E UBIPHARM'
      && parCip[cip(3)].resultat === 'Succès' && /existante.*ZZDPCI-A3/.test(parCip[cip(3)].detail)
      && parCip[cip(4)].resultat === 'Ignoré' && parCip[cip(5)].resultat === 'Échec' && new RegExp('Code ' + cip(5) + ' déjà utilisé chez DPCI par ' + cip(10)).test(parCip[cip(5)].detail)
      && parCip[cip(6)].resultat === 'Succès' && /1 produit\(s\) détail/.test(parCip[cip(6)].detail) && !parCip[cip(7)], JSON.stringify(r1.lignes));
    /* rapport affiche = reponse */
    const rapportEcran = await p.evaluate(() => { const o = Ext.ComponentQuery.query('grossisteonglets')[0]; const g = o.down('#rapportMajGrossiste');
      return { actif: o.down('#detailsMajGrossiste').getActiveTab() === g, titre: g.title, lignes: o.storeRapport.getProxy().data.map((x) => x.cip + ':' + x.resultat), etat: o.down('#etatMajGrossiste').getEl().dom.textContent }; });
    ok('Écran : onglet « Rapport » affiché, titre et lignes = réponse du serveur', rapportEcran.actif && /4 succès, 1 échec, 1 ignoré/.test(rapportEcran.titre)
      && JSON.stringify(rapportEcran.lignes.sort()) === JSON.stringify(r1.lignes.map((x) => x.cip + ':' + x.resultat).sort()) && /4 produits basculés vers DPCI, 3 fiches créées, 1 réactivée, 1 échec/.test(rapportEcran.etat), JSON.stringify(rapportEcran));

    /* base apres le 1er passage */
    const att = { A1: N.DPCI, A2: N.DPCI, A3: N.DPCI, A4: N.DPCI, A5: N.LABOREX, A6: N.DPCI, A6D: N.DPCI, A7: N.LABOREX, A8: N.TEDIS, A9: N.LABOREX, B1: N.DPCI };
    const base1 = {}; CODES.forEach((k) => { base1[k] = grossisteDe(k); });
    ok('Base : grossiste principal de chaque produit comme attendu', JSON.stringify(base1) === JSON.stringify(att), JSON.stringify(base1));
    ok('Base : fiches chez DPCI (créées avec le même code, réactivée, existante gardée), anciennes fiches gardées',
      fichesDe('A1') === N.DPCI + '=' + cip(1) + '/enable ; ' + N.LABOREX + '=' + cip(1) + '/enable'
      && fichesDe('A2') === 'DPCI=' + cip(2) + '/enable ; ZZE2E UBIPHARM=' + cip(2) + '/enable'
      && fichesDe('A3') === N.DPCI + '=ZZDPCI-A3-' + PID + '/enable ; ' + N.LABOREX + '=' + cip(3) + '/enable'
      && fichesDe('A5') === N.LABOREX + '=' + cip(5) + '/enable'
      && fichesDe('A6') === N.DPCI + '=' + cip(6) + '/enable ; ' + N.LABOREX + '=' + cip(6) + '/enable'
      && fichesDe('A6D') === N.DPCI + '=' + cip(6) + 'D/enable ; ' + N.LABOREX + '=' + cip(6) + 'D/enable',
      ['A1', 'A2', 'A3', 'A5', 'A6', 'A6D'].map((k) => k + ' ' + fichesDe(k)).join(' | '));
    /* liste de l'onglet rechargee = base */
    const vus2 = await lignesAffichees(p);
    ok('Liste rechargée : grossiste principal = base, ligne par ligne', vus2.length === 7 && vus2.every((x) => x.grossiste === att[CODES[IDS.indexOf(x.id)]]), JSON.stringify(vus2.map((x) => x.cip + '=' + x.grossiste)));

    /* 2e passage : filtre grossiste actuel TEDIS (famille ZZE2E, sans emplacement), produit coche seul, vers ZZE2E UBIPHARM */
    await ongletProduits(p);
    await choisir(p, 'grossisteonglets #filtreRayon', /^\s*Tous\s*$/);
    await choisir(p, 'grossisteonglets #filtreGrossiste', exact(N.TEDIS));
    await cliquer(p, 'grossisteonglets #rechercherMajGrossiste');
    await attendreProduits(p);
    const vus3 = await lignesAffichees(p);
    ok('Filtre « grossiste actuel » TEDIS : seul A8', vus3.length === 1 && vus3[0].cip === cip(8), JSON.stringify(vus3));
    await cliquer(p, 'grossisteonglets #toutResultat'); // decoche « Tout le résultat »
    await p.waitForTimeout(300);
    await cocher(p, cip(8));
    await choisir(p, 'grossisteonglets #nouveauGrossiste', 'ZZE2E UBIPHARM');
    const { r: r2 } = await changer(p);
    ok('2e passage (sélection d\'une ligne) : 1 succès, fiche créée chez ZZE2E UBIPHARM avec le même code', r2.success && r2.demandes === 1 && r2.succes === 1 && r2.fichesCreees === 1
      && grossisteDe('A8') === 'ZZE2E UBIPHARM' && fichesDe('A8') === N.TEDIS + '=' + cip(8) + '/enable ; ZZE2E UBIPHARM=' + cip(8) + '/enable', JSON.stringify(r2) + ' / ' + fichesDe('A8'));
    /* 3e passage : rien a faire (deja chez DPCI) */
    await ongletProduits(p);
    await choisir(p, 'grossisteonglets #filtreGrossiste', exact(N.DPCI));
    await choisir(p, 'grossisteonglets #filtreRayon', libR1);
    await cliquer(p, 'grossisteonglets #rechercherMajGrossiste');
    await attendreProduits(p);
    await cliquer(p, 'grossisteonglets #toutResultat');
    await choisir(p, 'grossisteonglets #nouveauGrossiste', exact(N.DPCI));
    const { r: r3 } = await changer(p);
    ok('Passage répété vers DPCI : tout est ignoré, rien n\'est modifié', r3.success && r3.succes === 0 && r3.echecs === 0 && r3.ignores === r3.demandes && r3.demandes === 5 && r3.produitsModifies === 0 && r3.traces === 0, JSON.stringify(Object.assign({}, r3, { lignes: undefined })));

    /* bilan de l'historique des prix et grossistes (declencheur de t_famille), mesure juste apres les passages :
       la suggestion et la commande qui suivent mettent aussi a jour les produits */
    const histApres = histoParProduit();
    const histDiff = {}; CODES.forEach((k) => { histDiff[k] = histApres[k] - histAvant[k]; });
    ok('Bilan : une ligne d\'historique de prix/grossiste par produit changé (A1, A2, A3, A6, A6D, A8), aucune pour les autres',
      CODES.every((k) => histDiff[k] === (['A1', 'A2', 'A3', 'A6', 'A6D', 'A8'].includes(k) ? 1 : 0)), JSON.stringify(histDiff));

    /* fiche article (formulaire « Modifier ») et historique de la fiche */
    const fiche = await p.evaluate(async (ids) => { const o = {}; for (const i of ids) { const r = await (await fetch('../api/v1/produit-search/produits/' + encodeURIComponent(i) + '?vue=modification')).json();
      const d = r.data || r.results || r; const x = Array.isArray(d) ? d[0] : d; o[i] = x ? (x.lg_GROSSISTE_ID || '') + '|' + (x.str_GROSSISTE || x.grossiste || '') : JSON.stringify(r).slice(0, 200); } return o; }, IDS);
    const idDe = (k) => sql("SELECT lg_GROSSISTE_ID FROM t_famille WHERE lg_FAMILLE_ID = " + t(id(k)));
    ok('Fiche article (formulaire « Modifier ») : grossiste principal = base pour chaque produit', CODES.every((k, n) => { const [a, b2] = fiche[IDS[n]].split('|'); const g = grossisteDe(k);
      return a === g || a === idDe(k) || b2 === g; }), JSON.stringify(fiche));
    const histo = await p.evaluate(async (i) => (await (await fetch('../api/v1/fichearticle/historique/' + encodeURIComponent(i))).json()), id('A1'));
    const lh = JSON.stringify(histo);
    ok('Historique de la fiche A1 : « Modification en lot », grossiste LABOREX-CI YOP → DPCI', /Modification en lot/.test(lh) && /Mise à jour grossiste/.test(lh) && lh.includes(N.LABOREX) && lh.includes(N.DPCI), lh.slice(0, 600));

    /* suggestion : diagnostic de la suggestion, produits coches, « Créer suggestion » (parcours de l'ecran) */
    await p.setViewportSize({ width: 1600, height: 950 });
    await ouvrirParMenu(p, 'i_sugg_manager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0, null, { timeout: 60000 });
    await cliquer(p, 'i_sugg_manager button[text=Diagnostic produit]');
    await p.waitForSelector('#diagProduitSearch-inputEl', { timeout: 30000 });
    await p.click('#diagProduitSearch-inputEl'); await p.keyboard.type('ZZE2E GRO ' + PID, { delay: 10 });
    const diag = p.waitForResponse((x) => x.url().includes('/suggestion/diagnostic?'), { timeout: 60000 });
    await p.keyboard.press('Enter'); await diag; await p.waitForTimeout(800);
    const lignesDiag = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window{isVisible()}').filter((x) => /Diagnostic suggestion/.test(x.title))[0]; const s = w.down('grid').getStore();
      return s.getRange().map((r) => ({ cip: r.get('int_CIP'), g: r.get('str_GROSSISTE') })); });
    ok('Diagnostic de suggestion : grossiste affiché = base', lignesDiag.length >= 9 && lignesDiag.every((x) => { const k = CODES.find((c) => cip(Number(c.slice(1, 2) === '6' && c === 'A6D' ? 6 : c.slice(1))) + (c === 'A6D' ? 'D' : '') === x.cip); return !k || x.g === grossisteDe(k); }), JSON.stringify(lignesDiag));
    for (const c of [cip(1), cip(3)]) {
      const cel = await p.evaluate((c) => { const w = Ext.ComponentQuery.query('window{isVisible()}').filter((x) => /Diagnostic suggestion/.test(x.title))[0]; const g = w.down('grid'); const i = g.getStore().findExact('int_CIP', c);
        const n = g.getView().getNode(i).querySelector('.x-grid-checkcolumn'); n.id = 'e2e-diag-' + c; return n.id; }, c);
      await p.click('#' + cel);
    }
    await cliquer(p, 'window button[text=Créer suggestion]');
    await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 15000 });
    const creee = p.waitForResponse((x) => x.url().includes('/suggestion/diagnostic/creer'), { timeout: 120000 });
    await cliquer(p, 'messagebox{isVisible()} button[itemId=yes]');
    const rc = await (await creee).json();
    await p.waitForTimeout(800);
    await p.evaluate(() => { Ext.MessageBox.hide(); Ext.ComponentQuery.query('window{isVisible()}').filter((x) => /Diagnostic suggestion/.test(x.title)).forEach((w) => w.close()); });
    const sugg = sql("SELECT CONCAT(s.lg_SUGGESTION_ORDER_ID, '|', g.str_LIBELLE, '|', GROUP_CONCAT(f.int_CIP ORDER BY f.int_CIP)) FROM t_suggestion_order_details d JOIN t_suggestion_order s USING (lg_SUGGESTION_ORDER_ID) JOIN t_grossiste g ON g.lg_GROSSISTE_ID = s.lg_GROSSISTE_ID JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_FAMILLE_ID IN (" + t(id('A1')) + ',' + t(id('A3')) + ") GROUP BY s.lg_SUGGESTION_ORDER_ID");
    const [sid, sg, scips] = sugg.split('|');
    ok('Suggestion créée depuis l\'écran chez le nouveau grossiste principal (DPCI), avec A1 et A3', rc.count === 2 && sg === N.DPCI && scips === [cip(1), cip(3)].sort().join(',') && sql("SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = " + t(sid) + " AND lg_GROSSISTE_ID <> " + t(G.DPCI)) === '0', sugg + ' / ' + JSON.stringify(rc));
    const exportSugg = await p.evaluate(async (i) => (await (await fetch('../api/v1/suggestion/csv?id=' + encodeURIComponent(i))).text()), sid);
    ok('Export de la suggestion : A1 avec son code (CIP) et A3 avec son code DPCI', /^CIP;QTE\r\n/.test(exportSugg) && exportSugg.includes(cip(1) + ';') && exportSugg.includes('ZZDPCI-A3-' + PID + ';'), JSON.stringify(exportSugg));

    /* commande : bouton « Commander » de la ligne de la suggestion */
    const ref = sql("SELECT str_REF FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = " + t(sid));
    await p.evaluate((ref) => { Ext.getCmp('rechecher').setValue(ref); Ext.ComponentQuery.query('i_sugg_manager')[0].onRechClick(); }, ref);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.evaluate((ref) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; g.onMakeOrderClick(g, g.getStore().findExact('str_REF', ref)); }, ref);
    /* plan du 15/12, point 3 : plus de message « Opération terminée » apres Commander ; on attend la commande en base,
       et aucune fenetre ne doit s'ouvrir */
    for (let k = 0; k < 120 && sql("SELECT COUNT(*) FROM t_order_detail WHERE lg_FAMILLE_ID IN (" + liste + ")") === '0'; k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(1000);
    const fenetreCommande = await p.evaluate(() => (Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.textContent : ''));
    ok('Commander : aucune fenêtre de réussite (plan du 15/12)', fenetreCommande === '', fenetreCommande);
    if (fenetreCommande) { await p.evaluate(() => Ext.MessageBox.hide()); }
    commandes = sql("SELECT IFNULL(GROUP_CONCAT(DISTINCT d.lg_ORDER_ID), '') FROM t_order_detail d WHERE d.lg_FAMILLE_ID IN (" + liste + ")").split(',').filter(Boolean);
    const cmd = commandes.length === 1 ? sql("SELECT CONCAT(g.str_LIBELLE, '|', (SELECT GROUP_CONCAT(DISTINCT g2.str_LIBELLE) FROM t_order_detail d JOIN t_grossiste g2 ON g2.lg_GROSSISTE_ID = d.lg_GROSSISTE_ID WHERE d.lg_ORDER_ID = o.lg_ORDER_ID), '|', (SELECT COUNT(*) FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID)) FROM t_order o JOIN t_grossiste g USING (lg_GROSSISTE_ID) WHERE o.lg_ORDER_ID = " + t(commandes[0])) : '';
    ok('Commande issue de la suggestion : grossiste DPCI, lignes chez DPCI, 2 lignes', cmd === N.DPCI + '|' + N.DPCI + '|2', commandes.join(',') + ' / ' + cmd);
    const exportCmd = commandes.length === 1 ? await p.evaluate(async (i) => (await (await fetch('../api/v1/commande/export-csv?id=' + encodeURIComponent(i))).text()), commandes[0]) : '';
    ok('Export CSV de la commande : codes DPCI des deux produits', exportCmd.includes(cip(1) + ';') && exportCmd.includes('ZZDPCI-A3-' + PID + ';'), JSON.stringify(exportCmd));

    /* bilan */
    ok('Bilan : aucun autre produit n\'a changé de grossiste ni de statut', empFamilleAutres() === famAvant);
    ok('Bilan : aucune fiche grossiste existante (hors jeu d\'essai) modifiée', empFgAnciennes() === fgAvant);
    const nouvellesFiches = sql("SELECT IFNULL(GROUP_CONCAT(CONCAT(f.str_NAME, '@', g.str_LIBELLE) ORDER BY f.str_NAME), '') FROM t_famille_grossiste fg JOIN t_famille f USING (lg_FAMILLE_ID) JOIN t_grossiste g ON g.lg_GROSSISTE_ID = fg.lg_GROSSISTE_ID WHERE fg.lg_FAMILLE_ID IN (" + liste + ") AND fg.dt_CREATED >= " + t(debut));
    ok('Bilan : exactement 4 fiches créées (A1, A6, A6D chez DPCI ; A8 chez ZZE2E UBIPHARM)', nouvellesFiches === ['A1@' + N.DPCI, 'A6@' + N.DPCI, 'A6D@' + N.DPCI, 'A8@ZZE2E UBIPHARM'].map((x) => 'ZZE2E GRO ' + PID + ' ' + x).join(','), nouvellesFiches);
    const reactivees = sql("SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (" + liste + ") AND dt_CREATED < " + t(debut) + " AND dt_UPDATED >= " + t(debut));
    ok('Bilan : exactement 1 fiche existante modifiée (A2 réactivée chez DPCI)', reactivees === '1' && sql("SELECT lg_FAMILLE_ID FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (" + liste + ") AND dt_CREATED < " + t(debut) + " AND dt_UPDATED >= " + t(debut)) === id('A2'), reactivees);
    const traces = sql("SELECT IFNULL(GROUP_CONCAT(f.str_NAME ORDER BY f.str_NAME), '') FROM t_event_log e JOIN t_famille f ON f.lg_FAMILLE_ID = e.str_TYPE_LOG WHERE e.str_TYPE_LOG IN (" + liste + ") AND e.dt_CREATED >= " + t(debut) + " AND e.str_DESCRIPTION LIKE 'Modification en lot (Mise à jour grossiste)%'");
    ok('Bilan : une trace par produit changé (6), lue par l\'historique de la fiche', traces === ['A1', 'A2', 'A3', 'A6', 'A6D', 'A8'].map((x) => 'ZZE2E GRO ' + PID + ' ' + x).join(','), traces);
    ok('Aucune erreur JavaScript', err.length === 0, JSON.stringify(err));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
    await p.screenshot({ path: path.join(DOWNLOADS, 'echec.png') }).catch(() => {});
    console.log('capture : ' + path.join(DOWNLOADS, 'echec.png'));
  } finally {
    await b.close();
    try { nettoyer(); } catch (e) { ok('Nettoyage', false, e.message); }
    const restes = sql("SELECT (SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (" + liste + ")) + (SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (" + liste + ")) + (SELECT COUNT(*) FROM t_grossiste WHERE lg_GROSSISTE_ID = " + t(UBI) + ")");
    ok('Nettoyage : rien ne reste du jeu d\'essai', restes === '0', restes);
    const n = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - n) + '/' + res.length + ' contrôles réussis');
    process.exit(n ? 1 : 0);
  }
})();
