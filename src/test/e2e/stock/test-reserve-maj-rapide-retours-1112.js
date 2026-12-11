/* RETOURS DU 11/12 : réserve, onglet MAJ RAPIDES (points A1 à A10) et filtre « MAJ rapides » de l'HISTORIQUE (point B).
 *
 * Demandes de l'utilisateur, après essai de la version complète :
 *  A1  l'onglet MAJ RAPIDES ne doit pas avoir la couleur d'un onglet sélectionné ; pas de bord coloré ;
 *  A2  à l'ouverture de l'onglet, le curseur est dans la recherche du produit ;
 *  A3  « Nouvelle réserve » avant « Nouveau rayon » ; recherche → choix du produit → la saisie « Nouvelle réserve » a
 *      le curseur ;
 *  A4  « Nouveau rayon » suit à chaque frappe dans « Nouvelle réserve », et inversement ;
 *  A5  saisies contrôlées : pas de négatif, pas de décimale, pas plus que le stock total ;
 *  A6  après Entrée (et après la validation), le curseur revient dans la recherche du produit ; le produit ajouté reste
 *      en tête ; en-têtes lisibles ;
 *  A7  un code scanné (EAN13 ou CIP) suivi d'Entrée ajoute le produit, le curseur passe à « Nouvelle réserve » ;
 *  A8  bouton Valider vert ;
 *  A9  bouton Annuler : panier non vide → « Vider la liste et sortir ? » dans le bouton ; Non → on reste ; Oui → panier
 *      vidé et onglet SUGGESTIONS ; aucune fenêtre ;
 *  A10 liste des motifs assez large pour ses libellés ;
 *  B   HISTORIQUE : filtre « MAJ RAPIDES » = exactement les mouvements de MAJ rapide (écran, Excel et base).
 *
 * Jeu d'essai (retiré à la fin) : 4 produits clonés suivis en réserve, CIP ZZMJS1 à ZZMJS4, compteurs de ventes 7, 5, 9, 4 :
 *   P1 rayon 4 / réserve 10 ; P2 rayon 12 / réserve 3 (EAN13 d'essai, ajouté par scan) ; P3 rayon 6 / réserve 0 ;
 *   P4 rayon 2 / réserve 2 (témoin, puis un mouvement ordinaire de réserve pour le filtre B).
 * Tout se fait à 1280 × 600, au clavier et à la souris.
 * Bilan avant / après : P1 réserve 0 → rayon 14 ; P2 rayon 5 → réserve 10 ; P3 et P4 intacts par la MAJ rapide ; deux
 * mouvements exactement (sens, quantité, avant / après, utilisateur, motif) ; compteurs de ventes inchangés ; rien
 * d'autre touché.
 * Lancement seul : node src/test/e2e/stock/test-reserve-maj-rapide-retours-1112.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const privilegeEssai = require('../support/privilege-essai');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ok, q, exec } = C;

const EMPL = '1';
const DROIT = 'P_RESERVE_MAJ_RAPIDE';
const P = [
  { k: 1, rayon: 4, reserve: 10, ventes: 7 },
  { k: 2, rayon: 12, reserve: 3, ventes: 5 },
  { k: 3, rayon: 6, reserve: 0, ventes: 9 },
  { k: 4, rayon: 2, reserve: 2, ventes: 4 },
];
const ID = (k) => 'ZZAUDIT-MJS-' + k;
const IDS = P.map((x) => "'" + ID(x.k) + "'").join(',');
/* EAN13 d'essai (préfixe 2 : usage interne), absent de la base */
let EAN = '2991112000017';
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const droitBrut = privilegeEssai(q, exec, ENV_E2E.LOGIN, DROIT);
const lireXlsx = (f) => JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `import json,sys
try:
    import openpyxl
    wb=openpyxl.load_workbook(sys.argv[1])
    print(json.dumps([[c.value for c in r] for r in wb.worksheets[0].iter_rows()],ensure_ascii=False,default=str))
except Exception:
    import xlrd
    sh=xlrd.open_workbook(sys.argv[1]).sheet_by_index(0)
    print(json.dumps([sh.row_values(i) for i in range(sh.nrows)],ensure_ascii=False,default=str))`, f], { encoding: 'utf8', maxBuffer: 1 << 28 }));

function retirer() {
  exec(`DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS});`);
}
/* demande du 11/12 : MAJ enregistrees du jeu d'essai (lignes sur ses produits, ou MAJ vides de l'utilisateur d'essai
   creees pendant le test) */
const tableMaj = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'maj_rapide_reserve'") === '1';
const MAJ_DEPART = tableMaj() ? Number(q('SELECT IFNULL(MAX(id), 0) FROM maj_rapide_reserve')) : 0;
function retirerMaj() {
  if (!tableMaj()) { return; }
  exec(`DELETE FROM maj_rapide_reserve WHERE id IN (SELECT maj_id FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID IN (${IDS}));`
    + ` DELETE FROM maj_rapide_reserve WHERE id > ${MAJ_DEPART} AND lg_USER_ID = '${USER}' AND id NOT IN (SELECT maj_id FROM maj_rapide_reserve_ligne);`);
}
const lignesQ = (sql) => q(sql).split('\n').filter(Boolean).map((l) => l.replace(/\r/g, '').split('\t'));
/* stocks : id -> rayon dispo|rayon|type rayon|reserve|compteur de ventes */
const stocks = () => Object.fromEntries(lignesQ(`SELECT f.lg_FAMILLE_ID, CONCAT_WS('|', s.int_NUMBER_AVAILABLE, s.int_NUMBER,`
  + ` (SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '1' AND t.lg_EMPLACEMENT_ID = '${EMPL}'),`
  + ` (SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '${EMPL}'),`
  + ` IFNULL(f.int_NOMBRE_VENTES, 'N'))`
  + ` FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${EMPL}' WHERE f.lg_FAMILLE_ID IN (${IDS})`));
const mouvements = () => lignesQ(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT, int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES,`
  + ` lg_USER_ID, DATE(dt_CREATED) = CURDATE(), IFNULL(str_ORIGINE, '-'), IFNULL(str_MOTIF_MAJ, '-'))`
  + ` FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS}) ORDER BY dt_CREATED, lg_FAMILLE_ID`).map((l) => l[0]);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/* luminance relative et contraste (WCAG) */
const rgb = (s) => (String(s).match(/[\d.]+/g) || [0, 0, 0]).slice(0, 4).map(Number);
const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contraste = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const distance = (a, b) => { const x = rgb(a), y = rgb(b); return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2); };

(async () => {
  retirerMaj();
  retirer();
  droitBrut.remettre();
  droitBrut.reprendre();
  droitBrut.accorder();
  while (q(`SELECT COUNT(*) FROM t_famille WHERE int_EAN13 = '${EAN}'`) !== '0') { EAN = String(Number(EAN) + 10); }
  const modeles = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 4").split(/\r?\n/);
  P.forEach((x, i) => {
    exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modeles[i]}';`
      + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${ID(x.k)}', int_CIP = 'ZZMJS${x.k}', int_EAN13 = ${x.k === 2 ? "'" + EAN + "'" : 'NULL'}, str_NAME = 'ZZAUDIT MJS ${x.k}', str_DESCRIPTION = 'ZZAUDIT MJS ${x.k} PRODUIT ESSAI',`
      + ` bool_RESERVE = 1, int_SEUIL_RESERVE = 20, int_SEUIL_MINI_RAYON = 3, int_NOMBRE_VENTES = ${x.ventes}, lg_FAMILLE_PARENT_ID = '${ID(x.k)}', str_STATUT = 'enable';`
      + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
      + ` UPDATE t_famille SET int_NOMBRE_VENTES = ${x.ventes} WHERE lg_FAMILLE_ID = '${ID(x.k)}';`
      + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modeles[i]}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
      + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${ID(x.k)}-S', lg_FAMILLE_ID = '${ID(x.k)}', int_NUMBER = ${x.rayon}, int_NUMBER_AVAILABLE = ${x.rayon}, str_STATUT = 'enable';`
      + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
      + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
      + ` VALUES ('${ID(x.k)}-Y', '${ID(x.k)}', '1', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${x.rayon}),`
      + ` ('${ID(x.k)}-R', '${ID(x.k)}', '2', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${x.reserve});`);
  });
  const avant = stocks();
  const autresMvt = q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const autresStock = q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER)) FROM t_type_stock_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  ok('Jeu d\'essai : 4 produits suivis en réserve', JSON.stringify(avant) === JSON.stringify({ [ID(1)]: '4|4|4|10|7', [ID(2)]: '12|12|12|3|5', [ID(3)]: '6|6|6|0|9', [ID(4)]: '2|2|2|2|4' }), JSON.stringify(avant));
  const motifDefaut = q('SELECT libelle FROM motif_maj_rapide_reserve WHERE actif = 1 ORDER BY ordre, libelle LIMIT 1');

  const sess = await C.connecter();
  const { b, p, api, erreurs } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'reserve-maj-rapide-1112-'));
  const G = '#reservemanagerID #ongletMajRapide #mrPanier';
  const fenetres = [];
  const ouvrirGestion = async (pg) => {
    await pg.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await pg.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(pg, menu[0], menu[1]);
    await pg.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await pause(1500);
  };
  /* composant qui a le curseur : itemId du champ (ou de son conteneur) */
  const focus = () => p.evaluate(() => { const a = document.activeElement; if (!a || !a.id) { return ''; }
    const c = Ext.getCmp(a.id.replace(/-(inputEl|btnEl)$/, '')); return c ? (c.itemId || c.xtype || c.id) : a.id; });
  /* panier : cellules par dataIndex de colonne, dans l'ordre d'affichage */
  const panier = () => p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier'), cols = g.headerCt.getGridColumns();
    return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r), td = tr ? Array.from(tr.querySelectorAll('td')) : [];
      const c = {}; cols.forEach((col, i) => { c[col.dataIndex || ('#' + i)] = td[i] ? td[i].innerText.trim() : ''; }); return { id: r.get('id'), c }; }); });
  const ligne = async (k) => (await panier()).find((l) => l.id === ID(k));
  const tabId = (itemId) => p.evaluate((i) => { const g = Ext.getCmp('reservemanagerID').down('#' + i); return g ? g.tab.getId() : null; }, itemId);
  const ongletActif = () => p.evaluate(() => Ext.getCmp('reservemanagerID').getActiveTab().itemId || Ext.getCmp('reservemanagerID').getActiveTab().baseTitle);
  /* recherche du produit, au clavier, puis clic sur sa ligne dans la liste */
  const chercherEtChoisir = async (texte, cip) => {
    if (await focus() !== 'mrProduit') { await V.cliquer(p, G + ' #mrProduit'); }
    await p.keyboard.press('Control+A');
    await p.keyboard.type(texte, { delay: 30 });
    await p.waitForFunction((x) => { const c = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrProduit'); return c.isExpanded && c.getStore().findExact('cip', x) >= 0 && !c.getStore().isLoading(); }, cip, { timeout: 30000 });
    await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: cip }).first().click();
    await pause(400);
  };
  const cliquerCellule = async (k, dataIndex) => {
    const i = await p.evaluate((d) => Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier').headerCt.getGridColumns().findIndex((c) => c.dataIndex === d), dataIndex);
    const vue = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier').getView().getEl().id);
    await p.locator('#' + vue + ' .x-grid-row').filter({ hasText: 'ZZMJS' + k }).first().locator('td').nth(i).click();
    await pause(250);
  };
  try {
    await ouvrirGestion(p);
    p.on('dialog', (d) => { fenetres.push('dialog ' + d.message()); d.dismiss().catch(() => {}); });

    /* ---- A1. couleur de l'onglet ---- */
    const couleurs = await p.evaluate(async () => {
      const tp = Ext.getCmp('reservemanagerID'), mr = tp.down('#ongletMajRapide');
      const fond = (el) => { let e = el; while (e) { const c = getComputedStyle(e).backgroundColor; if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') { return c; } e = e.parentElement; } return 'rgb(255, 255, 255)'; };
      const bords = (el) => { const s = getComputedStyle(el); return ['Top', 'Right', 'Bottom', 'Left'].map((c) => ({ w: parseFloat(s['border' + c + 'Width']) || 0, c: s['border' + c + 'Color'] })); };
      const actifs = [];
      const depart = tp.getActiveTab();
      for (const card of tp.items.getRange()) {
        if (card === mr) { continue; }
        tp.setActiveTab(card);
        await new Promise((r) => setTimeout(r, 120));
        actifs.push({ onglet: card.baseTitle, fond: fond(card.tab.el.dom) });
      }
      tp.setActiveTab(depart);
      await new Promise((r) => setTimeout(r, 120));
      const inner = mr.tab.el.down('.x-tab-inner') || mr.tab.el;
      /* couleur au repos de chaque onglet (l'onglet actif au depart est TOUT) */
      const repos = tp.items.getRange().filter((c) => c !== depart).map((c) => ({ onglet: c.baseTitle, fond: fond(c.tab.el.dom) }));
      return { maj: fond(mr.tab.el.dom), texte: getComputedStyle(inner.dom).color, bords: bords(mr.tab.el.dom), actifs, repos };
    });
    const plusProche = couleurs.actifs.map((a) => ({ onglet: a.onglet, d: Math.round(distance(a.fond, couleurs.maj)) })).sort((x, y) => x.d - y.d)[0];
    const neutre = (c, fondOnglet) => { const x = rgb(c); return x.length > 3 && x[3] === 0 || distance(c, fondOnglet) < 40 || (Math.max(x[0], x[1], x[2]) - Math.min(x[0], x[1], x[2]) < 24); };
    /* brun d'origine (#6d4c41) : c'est lui que l'utilisateur confondait */
    ok('A1. Onglet MAJ RAPIDES : nouvelle couleur (plus le brun d\'origine), loin de tout onglet sélectionné (écart > 60)', distance(couleurs.maj, 'rgb(109, 76, 65)') > 60 && plusProche.d > 60, JSON.stringify({ maj: couleurs.maj, plusProche }));
    const confondus = couleurs.repos.filter((r) => couleurs.actifs.some((a) => distance(a.fond, r.fond) <= 60));
    ok('A1. Aucun onglet au repos n\'a la couleur d\'un onglet sélectionné (écart > 60)', confondus.length === 0, JSON.stringify({ confondus, actifs: couleurs.actifs }));
    ok('A1. Onglet MAJ RAPIDES : aucun bord coloré (bords transparents, gris ou de la couleur du fond)', couleurs.bords.every((x) => x.w === 0 || neutre(x.c, couleurs.maj)), JSON.stringify(couleurs.bords));
    ok('A1. Onglet MAJ RAPIDES : libellé lisible (contraste ≥ 4,5)', contraste(couleurs.texte, couleurs.maj) >= 4.5, couleurs.texte + ' sur ' + couleurs.maj);

    /* ---- A2. ouverture de l'onglet ---- */
    await p.click('#' + await tabId('ongletMajRapide'));
    /* demande du 11/12 : l'onglet s'ouvre sur la liste des MAJ ; « Nouvelle MAJ » ouvre la saisie */
    await V.cliquer(p, '#reservemanagerID #ongletMajRapide #mlNouvelle');
    await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier'); return g && g.majId && g.motifsCharges && g.isVisible(true); }, null, { timeout: 30000 });
    await pause(500);
    ok('A2. Nouvelle MAJ ouverte : le curseur est dans la recherche du produit', await focus() === 'mrProduit', await focus());

    /* ---- A3. ordre des colonnes, parcours recherche -> choix -> nouvelle reserve ---- */
    const entetes = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier').headerCt.getGridColumns().map((c) => c.dataIndex || ''));
    ok('A3. « Nouvelle réserve » avant « Nouveau rayon »', entetes.indexOf('reserve') >= 0 && entetes.indexOf('reserve') < entetes.indexOf('rayon'), entetes.join(','));
    await chercherEtChoisir('ZZMJS1', 'ZZMJS1');
    ok('A3. Produit choisi : le curseur est dans « Nouvelle réserve »', await focus() === 'mrSaisie-reserve', await focus());

    /* ---- A4 / A5. saisie en direct et controles, au clavier ---- */
    if (await focus() !== 'mrSaisie-reserve') { await cliquerCellule(1, 'reserve'); }
    /* contre-verification Codex : un collage passe outre le masque de frappe ; « 1.5 » ne doit pas devenir 2 */
    await p.keyboard.press('Control+A');
    await p.keyboard.insertText('1.5');
    await pause(250);
    const colle = await p.evaluate(() => { const a = document.activeElement, c = a && Ext.getCmp(a.id.replace(/-inputEl$/, ''));
      const e = (c && c.getActiveError && c.getActiveError()) || ''; return { erreur: e, fermable: c ? c.isValid() : null }; });
    const lc = await ligne(1);
    ok('A5. « 1.5 » collé : signalé (nombre entier), rien de calculé, et la cellule refuse de garder une valeur arrondie', /entier/i.test(colle.erreur) && lc.c.rayon === '' && colle.fermable === false, JSON.stringify(colle) + ' ' + JSON.stringify(lc.c));
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    await pause(150);
    await p.keyboard.type('-');
    await p.keyboard.type('1.5');
    await pause(200);
    const brut = await p.evaluate(() => { const a = document.activeElement; return a ? a.value : null; });
    ok('A5. Ni signe moins ni décimale acceptés à la frappe (« -1.5 » donne « 15 »)', brut === '15', JSON.stringify(brut));
    await pause(150);
    let l1 = await ligne(1);
    const invalide = await p.evaluate(() => { const a = document.activeElement, c = a && Ext.getCmp(a.id.replace(/-inputEl$/, '')); return c ? { erreur: (c.getActiveError && c.getActiveError()) || '', marque: !!(c.inputEl && c.inputEl.hasCls('x-form-invalid-field')) } : null; });
    ok('A5. Réserve 15 > total 14 : signalée pendant la saisie, rayon non calculé', invalide && invalide.marque && /14/.test(invalide.erreur) && l1.c.rayon === '', JSON.stringify(invalide) + ' ' + JSON.stringify(l1.c));
    await p.keyboard.press('Control+A');
    await p.keyboard.type('0');
    await pause(200);
    l1 = await ligne(1);
    ok('A4. Réserve 0 tapée (curseur encore dans la saisie) : rayon 14 affiché aussitôt', await focus() === 'mrSaisie-reserve' && l1.c.rayon === '14', await focus() + ' ' + JSON.stringify(l1.c));
    await p.keyboard.press('Tab');
    await pause(300);
    const apresTab = await focus();
    l1 = await ligne(1);
    ok('A4. Tab : saisie « Nouveau rayon » ouverte, réserve 0 et rayon 14 gardés', apresTab === 'mrSaisie-rayon' && l1.c.reserve === '0', apresTab + ' ' + JSON.stringify(l1.c));
    if (apresTab === 'mrSaisie-rayon') {
      await p.keyboard.press('Control+A');
      await p.keyboard.type('9');
      await pause(200);
      const l1b = await ligne(1);
      ok('A4. Rayon 9 tapé dans « Nouveau rayon » : réserve 5 affichée aussitôt', l1b.c.reserve === '5', JSON.stringify(l1b.c));
      await p.keyboard.press('Control+A');
      await p.keyboard.type('14');
      await pause(150);
    }
    await p.keyboard.press('Enter');
    await pause(400);
    l1 = await ligne(1);
    ok('A6. Entrée : le curseur revient dans la recherche du produit', await focus() === 'mrProduit', await focus());
    ok('A4. P1 : nouvelle réserve 0, nouveau rayon 14 retenus', l1.c.reserve === '0' && l1.c.rayon === '14', JSON.stringify(l1.c));

    /* ---- A7. scan d'un EAN13 ---- */
    if (await focus() !== 'mrProduit') { await V.cliquer(p, G + ' #mrProduit'); }
    await p.keyboard.type(EAN, { delay: 8 });
    await p.keyboard.press('Enter');
    await p.waitForFunction((id) => Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier').getStore().findExact('id', id) >= 0, ID(2), { timeout: 8000 }).catch(() => {});
    await pause(500);
    let L = await panier();
    ok('A7. Code EAN13 scanné + Entrée : P2 ajouté au panier', L.some((l) => l.id === ID(2)), JSON.stringify(L.map((l) => l.id)));
    ok('A6. Le produit ajouté vient en tête du panier', L.length && L[0].id === ID(2), JSON.stringify(L.map((l) => l.id)));
    ok('A7. Après le scan, le curseur est dans « Nouvelle réserve »', await focus() === 'mrSaisie-reserve', await focus());
    if (L.some((l) => l.id === ID(2))) {
      if (await focus() !== 'mrSaisie-reserve') { await cliquerCellule(2, 'reserve'); }
      await p.keyboard.press('Tab');
      await pause(300);
      if (await focus() !== 'mrSaisie-rayon') { await cliquerCellule(2, 'rayon'); }
      await p.keyboard.press('Control+A');
      await p.keyboard.type('5');
      await p.keyboard.press('Enter');
      await pause(400);
    } else {
      await p.keyboard.press('Escape');
      await chercherEtChoisir('ZZMJS2', 'ZZMJS2');
      await cliquerCellule(2, 'rayon');
      await p.keyboard.press('Control+A');
      await p.keyboard.type('5');
      await p.keyboard.press('Enter');
      await pause(400);
    }
    const l2 = await ligne(2);
    ok('A4. P2 : nouveau rayon 5 tapé, nouvelle réserve 10 calculée', l2 && l2.c.rayon === '5' && l2.c.reserve === '10', JSON.stringify(l2 && l2.c));
    /* code inconnu : rien d'ajouté, message dans le bandeau */
    if (await focus() !== 'mrProduit') { await V.cliquer(p, G + ' #mrProduit'); }
    await p.keyboard.press('Control+A');
    await p.keyboard.type('2991112999999', { delay: 8 });
    await p.keyboard.press('Enter');
    await pause(1200);
    const inconnu = await p.evaluate(() => ({ n: Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier').getStore().getCount(), t: Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrCompteur').el.dom.innerText }));
    ok('A7. Code inconnu scanné : rien ajouté, « aucun produit » signalé dans le bandeau', inconnu.n === 2 && /aucun produit/i.test(inconnu.t), JSON.stringify(inconnu));
    /* scan d'un CIP : P3 */
    await p.keyboard.press('Control+A');
    await p.keyboard.type('ZZMJS3', { delay: 8 });
    await p.keyboard.press('Enter');
    await pause(1200);
    L = await panier();
    ok('A7. CIP tapé d\'un trait + Entrée : P3 ajouté en tête, curseur dans « Nouvelle réserve »', L.length === 3 && L[0].id === ID(3) && await focus() === 'mrSaisie-reserve', JSON.stringify(L.map((l) => l.id)) + ' ' + await focus());
    if (await focus() === 'mrSaisie-reserve') { await p.keyboard.press('Escape'); await pause(300); }
    if (!L.some((l) => l.id === ID(3))) { await chercherEtChoisir('ZZMJS3', 'ZZMJS3'); await p.keyboard.press('Escape'); await pause(300); }
    ok('A6. Échap : le curseur revient dans la recherche, la ligne P3 reste sans saisie', await focus() === 'mrProduit' && (await ligne(3) || { c: {} }).c.reserve === '', await focus());

    /* ---- A6. en-tetes lisibles ; A8 bouton vert ; A10 liste des motifs ; ergonomie 1280 x 600 ---- */
    const vu = await p.evaluate((s) => { const g = Ext.ComponentQuery.query(s)[0];
      const fond = (el) => { let e = el; while (e) { const c = getComputedStyle(e).backgroundColor; if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') { return c; } e = e.parentElement; } return 'rgb(255, 255, 255)'; };
      const entetes = g.headerCt.getGridColumns().filter((c) => c.text && c.text !== '&#160;').map((c) => { const t = c.el.down('.x-column-header-text').dom; return { t: c.text, couleur: getComputedStyle(t).color, fond: fond(t), poids: getComputedStyle(t).fontWeight,
        coupe: t.getBoundingClientRect().width > c.el.down('.x-column-header-inner').dom.clientWidth }; });
      const bouton = (id) => { const x = g.down(id), r = x.getEl().dom.getBoundingClientRect(), d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { fond: getComputedStyle(x.getEl().dom).backgroundColor, texte: getComputedStyle(x.getEl().down('.x-btn-inner').dom).color, visible: r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, cliquable: !!d && x.getEl().dom.contains(d), libelle: x.getText() }; };
      const v = g.getView().getEl().dom;
      return { entetes, valider: bouton('#mrValider'), annuler: bouton('#mrAnnuler'), horizontal: v.scrollWidth > v.clientWidth + 1 }; }, G);
    const entetesKo = vu.entetes.filter((e) => contraste(e.couleur, e.fond) < 7 || Number(e.poids) < 600 || e.coupe);
    ok('A6. En-têtes du panier lisibles : contraste ≥ 7, gras, aucun coupé', entetesKo.length === 0, JSON.stringify(entetesKo.length ? entetesKo : vu.entetes[0]));
    const vert = rgb(vu.valider.fond);
    ok('A8. « Valider » est vert, texte lisible (contraste ≥ 4,5)', vert[1] > vert[0] + 40 && vert[1] > vert[2] + 40 && contraste(vu.valider.texte, vu.valider.fond) >= 4.5, JSON.stringify(vu.valider));
    ok('A9. « Annuler » présent, visible et cliquable à 1280 × 600 ; « Valider » aussi ; pas de défilement horizontal', vu.annuler.visible && vu.annuler.cliquable && vu.valider.visible && vu.valider.cliquable && !vu.horizontal, JSON.stringify({ a: vu.annuler, v: vu.valider.visible, h: vu.horizontal }));
    /* A10 : liste du motif propose, ouverte a la souris */
    const ouvrirListe = async (requete) => {
      const ids = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; if (!c) { return null; }
        const t = c.triggerEl && (c.triggerEl.first ? c.triggerEl.first() : c.triggerEl.item(0)); return { trigger: t && t.dom.id, input: c.inputEl.dom.id, picker: c.getPicker().getId() }; }, requete);
      await p.click('#' + (ids.trigger || ids.input));
      await p.locator('#' + ids.picker + ' .x-boundlist-item').first().waitFor({ timeout: 10000 });
      await pause(200);
      return p.evaluate((pid) => Array.from(document.querySelectorAll('#' + pid + ' .x-boundlist-item')).map((e) => ({ t: e.textContent.trim(), coupe: e.scrollWidth > e.clientWidth + 1 })), ids.picker);
    };
    const motifsHaut = await ouvrirListe(G + ' #mrMotifDefaut');
    await p.keyboard.press('Escape');
    ok('A10. Liste « Motif proposé » : aucun libellé coupé', motifsHaut.length > 0 && motifsHaut.every((m) => !m.coupe), JSON.stringify(motifsHaut));
    await cliquerCellule(3, 'motifId');
    const motifsLigne = await p.evaluate(() => { const ed = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier').getPlugin('mrEdition'); const f = ed.getActiveEditor && ed.getActiveEditor() ? ed.getActiveEditor().field : null;
      return f ? f.getId() : null; });
    let motifsCellule = [];
    if (motifsLigne) {
      motifsCellule = await ouvrirListe('#' + motifsLigne);
      await p.keyboard.press('Escape');
      await pause(150);
      await p.keyboard.press('Escape');
    }
    ok('A10. Liste du motif d\'une ligne : aucun libellé coupé', motifsCellule.length > 0 && motifsCellule.every((m) => !m.coupe), JSON.stringify(motifsCellule));
    await pause(300);

    /* ---- validation du panier : P1 et P2 ; P3 sans saisie reste ---- */
    await V.cliquer(p, G + ' #mrValider');
    await p.waitForFunction((s) => /validé|Échec/.test(Ext.ComponentQuery.query(s)[0].down('#mrValider').getText()), G, { timeout: 30000 });
    await pause(400);
    const finTexte = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].down('#mrValider').getText(), G);
    L = await panier();
    ok('Validation : « 2 validés, 1 refus » (P3 sans saisie) ; P1 et P2 quittent le panier', /2 validés, 1 refus/.test(finTexte) && L.length === 1 && L[0].id === ID(3), finTexte + ' ' + JSON.stringify(L.map((l) => l.id)));
    ok('A6. Après la validation, le curseur est dans la recherche du produit', await focus() === 'mrProduit', await focus());
    const vertApres = await p.evaluate((s) => { const x = Ext.ComponentQuery.query(s)[0].down('#mrValider'); return { fond: getComputedStyle(x.getEl().dom).backgroundColor, texte: getComputedStyle(x.getEl().down('.x-btn-inner').dom).color }; }, G);
    ok('A8. Après la validation, « Valider » reste vert et lisible', contraste(vertApres.texte, vertApres.fond) >= 4.5 && rgb(vertApres.fond)[1] > rgb(vertApres.fond)[0] + 40, JSON.stringify(vertApres));

    /* ---- bilan avant / apres ---- */
    const apres = stocks();
    ok('Bilan : P1 14 / 0, P2 5 / 10 (rayon dispo, rayon, type rayon, réserve), P3 et P4 intacts, compteurs de ventes inchangés',
      JSON.stringify(apres) === JSON.stringify({ [ID(1)]: '14|14|14|0|7', [ID(2)]: '5|5|5|10|5', [ID(3)]: '6|6|6|0|9', [ID(4)]: '2|2|2|2|4' }), JSON.stringify(apres));
    let M = mouvements();
    const m1 = `${ID(1)}|REASSORT|10|4|10|14|0|${USER}|1|MAJ_RAPIDE|${motifDefaut}`;
    const m2 = `${ID(2)}|ASSORT|7|12|3|5|10|${USER}|1|MAJ_RAPIDE|${motifDefaut}`;
    ok('Bilan : deux mouvements exactement (sens, quantité, avant / après, utilisateur, date, MAJ rapide, motif)', M.length === 2 && M.includes(m1) && M.includes(m2), JSON.stringify(M));
    /* demande du 11/12 : la MAJ enregistree porte, par ligne, l'operateur, la date et le mouvement */
    const majId = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].majId, G);
    const lignesMaj = lignesQ(`SELECT l.lg_FAMILLE_ID, l.statut, IFNULL(l.lg_USER_VALIDATION, '-'), IFNULL(DATE(l.dt_VALIDATION) = CURDATE(), 0),`
      + ` IFNULL(CONCAT(mv.str_TYPE, '|', mv.int_QTE), '-'), IFNULL(l.str_ETAT, '-') <> '-'`
      + ` FROM maj_rapide_reserve_ligne l LEFT JOIN t_mouvement_reserve mv ON mv.lg_MOUVEMENT_ID = l.lg_MOUVEMENT_ID WHERE l.maj_id = ${Number(majId) || 0} ORDER BY l.lg_FAMILLE_ID`).map((l) => l.join('|'));
    ok('MAJ enregistrée : P1 et P2 validées (opérateur, date du jour, mouvement rattaché = celui de l\'historique), P3 à valider avec son refus',
      JSON.stringify(lignesMaj) === JSON.stringify([`${ID(1)}|VALIDEE|${USER}|1|REASSORT|10|0`, `${ID(2)}|VALIDEE|${USER}|1|ASSORT|7|0`, `${ID(3)}|A_VALIDER|-|0|-|1`])
      && q(`SELECT CONCAT(statut, '|', lg_USER_ID) FROM maj_rapide_reserve WHERE id = ${Number(majId) || 0}`) === `EN_COURS|${USER}`, majId + ' ' + JSON.stringify(lignesMaj));
    ok('Bilan : aucun autre mouvement ni stock réserve touché', q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresMvt
      && q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER)) FROM t_type_stock_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresStock);

    /* ---- A9. Annuler ---- */
    await V.cliquer(p, G + ' #mrAnnuler');
    await pause(300);
    const demande = await p.evaluate((s) => { const g = Ext.ComponentQuery.query(s)[0]; return { texte: g.down('#mrAnnuler').getText(), non: g.down('#mrAnnulerNon').isVisible(), n: g.getStore().getCount(),
      fenetres: Ext.ComponentQuery.query('window{isVisible()}').length }; }, G);
    ok('A9. Panier non vide, 1er clic sur « Annuler » : le bouton demande « Vider la liste et sortir ? », « Non » à côté, aucune fenêtre, rien vidé',
      /vider la liste et sortir/i.test(demande.texte) && demande.non && demande.n === 1 && demande.fenetres === 0, JSON.stringify(demande));
    if (demande.non) { await V.cliquer(p, G + ' #mrAnnulerNon'); }
    await pause(300);
    const non = await p.evaluate((s) => { const g = Ext.ComponentQuery.query(s)[0]; return { texte: g.down('#mrAnnuler').getText(), n: g.getStore().getCount(), actif: Ext.getCmp('reservemanagerID').getActiveTab() === g.up('#ongletMajRapide') && g.isVisible(true) }; }, G);
    ok('A9. « Non » : on reste sur MAJ RAPIDES, le panier est intact, le bouton redevient « Annuler »', non.actif && non.n === 1 && non.texte === 'Annuler', JSON.stringify(non));
    await V.cliquer(p, G + ' #mrAnnuler');
    await pause(300);
    await V.cliquer(p, G + ' #mrAnnuler');
    await pause(800);
    const oui = { onglet: await ongletActif(), n: await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getStore().getCount(), G) };
    ok('A9. 2e clic (Oui) : panier vidé, retour à l\'onglet SUGGESTIONS', oui.onglet === 'ongletSuggestions' && oui.n === 0, JSON.stringify(oui));
    ok('Annuler (Oui) : la ligne non validée de P3 est retirée, la MAJ (2 produits validés) est fermée « VALIDEE »',
      q(`SELECT CONCAT(m.statut, '|', COUNT(l.id), '|', SUM(l.statut = 'VALIDEE')) FROM maj_rapide_reserve m JOIN maj_rapide_reserve_ligne l ON l.maj_id = m.id WHERE m.id = ${majId}`) === 'VALIDEE|2|2',
      q(`SELECT CONCAT(m.statut, '|', COUNT(l.id), '|', SUM(l.statut = 'VALIDEE')) FROM maj_rapide_reserve m LEFT JOIN maj_rapide_reserve_ligne l ON l.maj_id = m.id WHERE m.id = ${majId}`));
    await p.click('#' + await tabId('ongletMajRapide'));
    await pause(600);
    const surListe = await p.evaluate(() => { const o = Ext.getCmp('reservemanagerID').down('#ongletMajRapide'); return o.getLayout().getActiveItem().itemId; });
    ok('Retour sur l\'onglet après « Annuler » : la liste des MAJ s\'affiche', surListe === 'mlListe', surListe);
    await V.cliquer(p, '#reservemanagerID #ongletMajRapide #mlNouvelle');
    await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier'); return g && g.majId && g.isVisible(true); }, null, { timeout: 30000 });
    await pause(400);
    const majVide = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier').majId);
    ok('A2. Nouvelle MAJ : le curseur est de nouveau dans la recherche du produit', await focus() === 'mrProduit', await focus());
    await V.cliquer(p, G + ' #mrAnnuler');
    await pause(800);
    ok('A9. Panier vide : « Annuler » ramène directement aux SUGGESTIONS', await ongletActif() === 'ongletSuggestions', await ongletActif());
    await pause(500);
    ok('A9. MAJ vide abandonnée : supprimée de la base (aucune MAJ vide laissée)', q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id = ${Number(majVide) || 0}`) === '0', majVide);
    ok('Bilan après Annuler : rien d\'écrit en base (stocks et mouvements inchangés)', JSON.stringify(stocks()) === JSON.stringify(apres) && mouvements().length === 2);

    /* ---- B. historique : filtre « MAJ RAPIDES » ---- */
    const ordinaire = await api('POST', '../api/v1/reserve/assort', { lg_FAMILLE_ID: ID(4), int_NUMBER: 1 });
    M = mouvements();
    ok('B. Préparation : un mouvement ordinaire de réserve sur P4 (REAPPRO RESERVE de 1)', ordinaire.success !== false && M.length === 3 && M.some((m) => m.startsWith(ID(4) + '|ASSORT|1|') && /\|-\|-$/.test(m)), JSON.stringify(ordinaire).slice(0, 200) + ' ' + JSON.stringify(M));
    await p.click('#' + await tabId('ongletHistorique'));
    await pause(1000);
    const libelle = await V.choisir(p, '#reservemanagerID #ongletHistorique #hType', 'MAJ RAPIDES').catch((e) => 'absent : ' + e.message.slice(0, 80));
    ok('B. Le filtre des mouvements propose « MAJ RAPIDES » (choisi à la souris)', /^MAJ RAPIDES$/.test(libelle), libelle);
    await V.cliquer(p, '#reservemanagerID #ongletHistorique #hSearch');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('ZZAUDIT MJS', { delay: 20 });
    await p.keyboard.press('Enter');
    await pause(1500);
    await p.waitForFunction(() => !Ext.getCmp('reservemanagerID').down('#ongletHistorique').getStore().isLoading(), null, { timeout: 30000 });
    const H = await p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletHistorique'), cols = g.headerCt.getGridColumns();
      return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r), td = tr ? Array.from(tr.querySelectorAll('td')) : []; const c = {}; cols.forEach((col, i) => { c[col.dataIndex] = td[i] ? td[i].innerText.trim() : ''; }); return c; }); });
    const he = H.map((c) => [c.int_CIP, c.str_MOUVEMENT, c.int_QTE, c.int_STOCK_RAYON_AVANT.replace(/\s/g, ''), c.int_STOCK_RESERVE_AVANT.replace(/\s/g, '')].join('|')).sort();
    const hb = M.filter((m) => /\|MAJ_RAPIDE\|/.test(m)).map((m) => { const x = m.split('|');
      return ['ZZMJS' + x[0].slice(-1), (x[1] === 'ASSORT' ? 'REAPPRO RESERVE' : 'REAPPRO RAYON') + ' (MAJ rapide)', x[2], x[3] + '→' + x[5], x[4] + '→' + x[6]].join('|'); }).sort();
    ok('B. Filtre « MAJ RAPIDES » : exactement les 2 MAJ rapides de la base, ligne par ligne ; le mouvement ordinaire de P4 absent', JSON.stringify(he) === JSON.stringify(hb) && hb.length === 2, JSON.stringify(he) + ' / ' + JSON.stringify(hb));
    const tele = p.waitForEvent('download', { timeout: 60000 });
    await V.cliquer(p, '#reservemanagerID #ongletHistorique button[text="Exporter (Excel)"]');
    const dl = await tele;
    const fichier = path.join(dossier, dl.suggestedFilename());
    await dl.saveAs(fichier);
    const X = lireXlsx(fichier);
    const iEntete = X.findIndex((l) => l.includes('Mouvement'));
    const ex = iEntete < 0 ? [] : X.slice(iEntete + 1).filter((l) => /ZZMJS/.test(String(l[1]))).map((l) => { const e = X[iEntete], c = (n) => String(l[e.indexOf(n)] === undefined ? '' : l[e.indexOf(n)]).replace(/\.0$/, '');
      return ['ZZMJS' + String(l[1]).slice(-1), c('Mouvement'), c('Quantite'), c('Rayon avant') + '→' + c('Rayon apres'), c('Reserve avant') + '→' + c('Reserve apres')].join('|'); }).sort();
    ok('B. Excel avec le filtre « MAJ RAPIDES » = les mêmes 2 lignes que l\'écran et la base', JSON.stringify(ex) === JSON.stringify(hb), JSON.stringify(ex));
    await V.choisir(p, '#reservemanagerID #ongletHistorique #hType', 'Tous les mouvements');
    await pause(1500);
    await p.waitForFunction(() => !Ext.getCmp('reservemanagerID').down('#ongletHistorique').getStore().isLoading(), null, { timeout: 30000 });
    const tous = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletHistorique').getStore().getRange().filter((r) => /ZZMJS/.test(r.get('int_CIP'))).length);
    ok('B. « Tous les mouvements » : les 3 mouvements du jeu d\'essai (2 MAJ rapides + 1 ordinaire)', tous === 3, tous);
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', fenetres.length === 0 && erreurs.length === 0, fenetres.concat(erreurs).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    retirerMaj();
    retirer();
    droitBrut.reprendre();
    droitBrut.remettre();
    ok('Nettoyage : produits d\'essai et leurs mouvements retirés, droit remis', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS})`) === '0');
    fs.rmSync(dossier, { recursive: true, force: true });
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
