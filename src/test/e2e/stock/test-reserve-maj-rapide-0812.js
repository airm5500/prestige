/* PLAN DU 08/12, POINT 4 : MAJ RAPIDES de la réserve (onglet de la gestion des réserves).
 *
 * Décisions : un panier de produits ; on saisit le nouveau rayon OU la nouvelle réserve, l'autre se recalcule (le total
 * est toujours atteint, jamais dépassé) ; valeurs actuelles rappelées ; validation produit par produit, refus ligne
 * par ligne ; motif obligatoire (motifs paramétrables, valeur par défaut), commentaire facultatif ; tout est tracé ;
 * pas d'annulation depuis l'historique ; le compteur de ventes n'est jamais touché ; un seul clic, roue de chargement ;
 * tout visible sans barre de défilement à 1280 × 600 ; onglet et routes réservés au droit P_RESERVE_MAJ_RAPIDE.
 *
 * Jeu d'essai (retiré à la fin) : 4 produits clonés suivis en réserve (CIP ZZMJR1 à ZZMJR4), compteurs de ventes 7, 5,
 * 9 et 4 :
 *   P1 rayon 4 / réserve 10 ; P2 rayon 12 / réserve 3 ; P3 rayon 6 / réserve 0 ; P4 rayon 2 / réserve 2 (témoin).
 * Parcours à la souris : menu Gestion des réserves, onglet MAJ RAPIDES, recherche du produit, saisies dans les cellules,
 * « Valider le panier », ✓ d'une ligne, onglet HISTORIQUE, Excel de l'historique.
 *  1. ajout au panier : rayon et réserve actuels = base (rapprochement) ;
 *  2. P1 nouveau rayon 9 -> réserve 5 calculée ; P2 nouvelle réserve 10 -> rayon 5, commentaire ; P3 rayon 9 > total 6
 *     -> signalé sur la ligne ; P3 rayon 2 -> réserve 4, puis une vente passe (rayon 6 -> 5 en base) ;
 *  3. un seul clic sur « Valider le panier » : roue, P1 et P2 validés et retirés du panier, P3 refusé « le stock a
 *     changé », valeurs actuelles rappelées (5 / 0) ;
 *  4. bilan en base : stocks P1 9 / 5, P2 5 / 10, P3 et P4 intacts ; deux mouvements exactement (sens, quantité, avant /
 *     après, MAJ rapide, motif par défaut, commentaire, utilisateur, date) ; compteurs de ventes inchangés ;
 *  5. P3 rayon 2 -> réserve 3 validé par son ✓ seul ;
 *  6. historique : 3 lignes « (MAJ rapide) » = base ligne par ligne, motif et commentaire ; Excel = base ;
 *  7. motif absent ou total dépassé envoyés au serveur : refusés, rien écrit ;
 *  8. sans le droit : pas d'onglet MAJ RAPIDES, routes refusées ;
 *  9. ergonomie à 1280 × 600 : bouton visible et cliquable, aucune barre de défilement horizontale ; aucune erreur JS.
 * Retours du 11/12 : « Nouvelle réserve » (colonne 5) passe avant « Nouveau rayon » (colonne 6).
 * Lancement seul : node src/test/e2e/stock/test-reserve-maj-rapide-0812.js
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
const ID = (k) => 'ZZAUDIT-MJR-' + k;
const IDS = P.map((x) => "'" + ID(x.k) + "'").join(',');
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const droitBrut = privilegeEssai(q, exec, ENV_E2E.LOGIN, DROIT);
/* sur l'ancien code le droit n'existe pas : rien a accorder ni a retirer, le test echoue sur le comportement */
const droitExiste = () => q("SELECT COUNT(*) FROM t_privilege WHERE str_NAME = '" + DROIT + "'") !== '0';
const colonnes = () => q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_mouvement_reserve' AND COLUMN_NAME = 'str_ORIGINE'") === '1';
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
/* mouvements du jeu d'essai, dans l'ordre */
const mouvements = () => lignesQ(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT, int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES,`
  + ` lg_USER_ID, DATE(dt_CREATED) = CURDATE()` + (colonnes() ? `, IFNULL(str_ORIGINE, '-'), IFNULL(str_MOTIF_MAJ, '-'), IFNULL(str_COMMENTAIRE, '-')` : '')
  + `) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS}) ORDER BY dt_CREATED, lg_FAMILLE_ID`).map((l) => l[0]);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  retirerMaj();
  retirer();
  droitBrut.remettre();
  droitBrut.reprendre();
  if (droitExiste()) { droitBrut.accorder(); }
  const modeles = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 4").split(/\r?\n/);
  P.forEach((x, i) => {
    exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modeles[i]}';`
      + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${ID(x.k)}', int_CIP = 'ZZMJR${x.k}', int_EAN13 = NULL, str_NAME = 'ZZAUDIT MJR ${x.k}', str_DESCRIPTION = 'ZZAUDIT MJR ${x.k} PRODUIT ESSAI',`
      + ` bool_RESERVE = 1, int_SEUIL_RESERVE = 20, int_SEUIL_MINI_RAYON = 3, int_NOMBRE_VENTES = ${x.ventes}, lg_FAMILLE_PARENT_ID = '${ID(x.k)}', str_STATUT = 'enable';`
      + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
      /* le declencheur d'insertion remet le compteur de ventes a 0 : il est pose apres */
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
  const motifDefaut = droitExiste() ? q('SELECT libelle FROM motif_maj_rapide_reserve WHERE actif = 1 ORDER BY ordre, libelle LIMIT 1') : '';

  const sess = await C.connecter();
  const { b, p, api, erreurs } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'reserve-maj-rapide-'));
  const G = '#reservemanagerID #ongletMajRapide #mrPanier';
  const ouvrirGestion = async (pg) => {
    await pg.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await pg.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(pg, menu[0], menu[1]);
    await pg.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await pause(1500);
  };
  const panier = () => p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier');
    return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r); return { id: r.get('id'), d: r.data, cellules: tr ? Array.from(tr.querySelectorAll('td')).map((td) => td.innerText.trim()) : [] }; }); });
  const ligne = async (k) => (await panier()).find((l) => l.id === ID(k));
  const vue = () => p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier').getView().getEl().id);
  const ajouter = async (k) => {
    await V.cliquer(p, G + ' #mrProduit');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('ZZMJR' + k, { delay: 30 });
    await p.waitForFunction((cip) => { const c = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrProduit'); return c.isExpanded && c.getStore().findExact('cip', cip) >= 0 && !c.getStore().isLoading(); }, 'ZZMJR' + k, { timeout: 30000 })
      .catch(async (e) => { const etat = await p.evaluate(() => { const c = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrProduit'), a = document.activeElement;
        return { brut: c.getRawValue(), ouvert: c.isExpanded, n: c.getStore().getCount(), cips: c.getStore().getRange().map((r) => r.get('cip')), focus: a && a.id, visible: c.isVisible(true) }; });
        throw new Error('recherche de ZZMJR' + k + ' : ' + JSON.stringify(etat) + ' ' + e.message.slice(0, 80)); });
    const item = p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: 'ZZMJR' + k }).first();
    await item.click();
    await p.waitForTimeout(300);
  };
  const saisir = async (k, col, valeur) => {
    const td = p.locator('#' + await vue() + ' .x-grid-row').filter({ hasText: 'ZZMJR' + k }).first().locator('td').nth(col);
    await td.click();
    await p.waitForTimeout(250);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(valeur));
    await p.keyboard.press('Tab');
    await p.waitForTimeout(300);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
  };
  try {
    await ouvrirGestion(p);
    const onglet = await p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletMajRapide'); return g ? g.tab.getId() : null; });
    ok('Onglet « MAJ RAPIDES » présent avec le droit', !!onglet);
    if (!onglet) { throw new Error('onglet MAJ RAPIDES absent'); }
    await p.click('#' + onglet);
    /* demande du 11/12 : l'onglet s'ouvre sur la liste des MAJ ; « Nouvelle MAJ » ouvre la saisie */
    await V.cliquer(p, '#reservemanagerID #ongletMajRapide #mlNouvelle');
    await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mrPanier'); return g && g.majId && g.motifsCharges && g.isVisible(true); }, null, { timeout: 30000 });
    await p.waitForFunction(() => { const a = document.activeElement; const c = a && a.id && Ext.getCmp(a.id.replace(/-inputEl$/, '')); return c && c.itemId === 'mrProduit'; }, null, { timeout: 8000 }).catch(() => {});
    await pause(300);

    /* ---- 1. ajout au panier, valeurs actuelles = base ---- */
    for (const k of [1, 2, 3]) { await ajouter(k); }
    let L = await panier();
    const vus = Object.fromEntries(L.map((l) => [l.id, l.cellules[2] + '|' + l.cellules[3] + '|' + l.cellules[4]]));
    ok('1. Panier : P1, P2, P3 ; rayon, réserve et total affichés = base, ligne par ligne', L.length === 3
      && [1, 2, 3].every((k) => { const s = avant[ID(k)].split('|'); return vus[ID(k)] === s[0] + '|' + s[3] + '|' + (Number(s[0]) + Number(s[3])); }), JSON.stringify(vus));
    ok('1. Motif proposé par défaut sur chaque ligne', L.every((l) => l.cellules[7] === motifDefaut), L.map((l) => l.cellules[7]).join(' / ') + ' / ' + motifDefaut);

    /* ---- 2. saisies ---- */
    await saisir(1, 6, 9);
    await saisir(2, 5, 10);
    await saisir(2, 8, 'Erreur de rangement ZZ');
    await saisir(3, 6, 9);
    L = await panier();
    const l1 = L.find((l) => l.id === ID(1)), l2 = L.find((l) => l.id === ID(2)), l3 = L.find((l) => l.id === ID(3));
    ok('2. P1 nouveau rayon 9 : réserve 5 calculée (total 14 atteint)', l1.cellules[6] === '9' && l1.cellules[5] === '5', l1.cellules.join('|'));
    ok('2. P2 nouvelle réserve 10 : rayon 5 calculé (total 15 atteint)', l2.cellules[6] === '5' && l2.cellules[5] === '10', l2.cellules.join('|'));
    ok('2. P3 rayon 9 > total 6 : signalé sur la ligne, réserve non calculée', /entre 0 et 6/.test(l3.cellules[9]) && l3.cellules[5] === '', l3.cellules.join('|'));
    await saisir(3, 6, 2);
    const l3b = await ligne(3);
    ok('2. P3 rayon 2 : réserve 4 calculée, signalement effacé', l3b.cellules[5] === '4' && l3b.cellules[9] === '', l3b.cellules.join('|'));
    /* une vente passe sur P3 pendant la saisie */
    exec(`UPDATE t_famille_stock SET int_NUMBER = 5, int_NUMBER_AVAILABLE = 5 WHERE lg_FAMILLE_STOCK_ID = '${ID(3)}-S'; UPDATE t_type_stock_famille SET int_NUMBER = 5 WHERE lg_TYPE_STOCK_FAMILLE_ID = '${ID(3)}-Y';`);

    /* ---- 9. ergonomie avant validation ---- */
    const ergo = await p.evaluate((s) => { const g = Ext.ComponentQuery.query(s)[0], b = g.down('#mrValider'), r = b.getEl().dom.getBoundingClientRect();
      const d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), v = g.getView().getEl().dom;
      const cols = g.headerCt.getGridColumns().map((c) => { const e = c.getEl().dom.getBoundingClientRect(); return e.right <= window.innerWidth + 1 && e.width > 20; });
      return { visible: r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, cliquable: !!d && b.getEl().dom.contains(d),
        horizontal: v.scrollWidth > v.clientWidth + 1, vertical: v.scrollHeight > v.clientHeight + 1, colonnes: cols.every(Boolean), texte: b.getText() }; }, G);
    ok('9. À 1280 × 600 : « Valider le panier » visible et cliquable, toutes les colonnes visibles, aucune barre de défilement', ergo.visible && ergo.cliquable && ergo.colonnes && !ergo.horizontal && !ergo.vertical, JSON.stringify(ergo));

    /* ---- 3. un seul clic ---- */
    const reqs = [];
    p.on('request', (r) => { if (/reserve\/maj-rapides\/\d+\/valider$/.test(r.url()) && r.method() === 'POST') { reqs.push(r.url()); } });
    await V.cliquer(p, G + ' #mrValider');
    const roue = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].down('#mrValider').getText(), G);
    await p.waitForFunction((s) => /validé|Échec/.test(Ext.ComponentQuery.query(s)[0].down('#mrValider').getText()), G, { timeout: 30000 });
    const fin = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].down('#mrValider').getText(), G);
    ok('3. Un seul clic : roue de chargement, puis « 2 validés, 1 refus » ; une seule requête', /pr-roue|Validation/.test(roue) && /2 validés, 1 refus/.test(fin) && reqs.length === 1, roue.slice(0, 80) + ' / ' + fin + ' / ' + reqs.length);
    L = await panier();
    const r3 = L.find((l) => l.id === ID(3));
    ok('3. P1 et P2 quittent le panier ; P3 reste, refusé « le stock a changé », valeurs actuelles rappelées (5 / 0)', L.length === 1 && r3 && /a changé/.test(r3.cellules[9]) && r3.cellules[2] === '5' && r3.cellules[3] === '0' && r3.cellules[6] === '', r3 ? r3.cellules.join('|') : JSON.stringify(L));

    /* ---- 4. bilan en base ---- */
    const apres = stocks();
    ok('4. Stocks : P1 9 / 5, P2 5 / 10 (rayon dispo, rayon, type rayon et réserve), P3 et P4 intacts, compteurs de ventes inchangés',
      JSON.stringify(apres) === JSON.stringify({ [ID(1)]: '9|9|9|5|7', [ID(2)]: '5|5|5|10|5', [ID(3)]: '5|5|5|0|9', [ID(4)]: '2|2|2|2|4' }), JSON.stringify(apres));
    let M = mouvements();
    const m1 = `${ID(1)}|REASSORT|5|4|10|9|5|${USER}|1|MAJ_RAPIDE|${motifDefaut}|-`;
    const m2 = `${ID(2)}|ASSORT|7|12|3|5|10|${USER}|1|MAJ_RAPIDE|${motifDefaut}|Erreur de rangement ZZ`;
    ok('4. Deux mouvements exactement : sens, quantité, avant / après, utilisateur, date, MAJ rapide, motif, commentaire', M.length === 2 && M.includes(m1) && M.includes(m2), JSON.stringify(M));
    ok('4. Aucun autre mouvement ni stock touché', q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresMvt
      && q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER)) FROM t_type_stock_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresStock);

    /* ---- 5. P3 par son ✓ ---- */
    await saisir(3, 6, 2);
    const l3c = await ligne(3);
    ok('5. P3 rayon 2 : réserve 3 calculée sur les valeurs actuelles', l3c && l3c.cellules[5] === '3', l3c ? l3c.cellules.join('|') : '');
    await p.locator('#' + await vue() + ' .x-grid-row').filter({ hasText: 'ZZMJR3' }).first().locator('.mr-valider-ligne').click();
    await p.waitForFunction((s) => Ext.ComponentQuery.query(s)[0].getStore().getCount() === 0 || /refus|Refus|changé/.test(JSON.stringify(Ext.ComponentQuery.query(s)[0].getStore().getAt(0).data)), G, { timeout: 30000 });
    await pause(300);
    M = mouvements();
    const m3 = `${ID(3)}|ASSORT|3|5|0|2|3|${USER}|1|MAJ_RAPIDE|${motifDefaut}|-`;
    ok('5. ✓ : P3 validé seul, panier vide ; base 2 / 3, un mouvement de plus', (await panier()).length === 0 && stocks()[ID(3)] === '2|2|2|3|9' && M.length === 3 && M.includes(m3), JSON.stringify(M));

    /* ---- 7. gardes serveur ---- */
    const sansMotif = await api('POST', '../api/v1/reserve/maj-rapide', { lignes: [{ lg_FAMILLE_ID: ID(4), rayonVu: 2, reserveVu: 2, rayon: 3, reserve: 1, motifId: 0 }] });
    const depasse = await api('POST', '../api/v1/reserve/maj-rapide', { lignes: [{ lg_FAMILLE_ID: ID(4), rayonVu: 2, reserveVu: 2, rayon: 3, reserve: 2, motifId: 1 }] });
    /* contre-verification Codex, point 3 : sans les valeurs vues, refus (le controle du stock bouge ne se contourne pas) */
    const sansVu = await api('POST', '../api/v1/reserve/maj-rapide', { lignes: [{ lg_FAMILLE_ID: ID(4), rayon: 3, reserve: 1, motifId: 1 }] });
    ok('7. Serveur : sans motif refusé, rayon + réserve au-delà du total refusé, valeurs vues absentes refusées ; P4 intact, aucun mouvement', sansMotif.traites === 0 && /motif/i.test(JSON.stringify(sansMotif.details))
      && depasse.traites === 0 && /doit faire 4/.test(JSON.stringify(depasse.details)) && sansVu.traites === 0 && /manquantes/.test(JSON.stringify(sansVu.details))
      && stocks()[ID(4)] === '2|2|2|2|4' && mouvements().length === 3, JSON.stringify(sansMotif).slice(0, 200) + ' ' + JSON.stringify(depasse).slice(0, 200) + ' ' + JSON.stringify(sansVu).slice(0, 200));
    /* contre-verification Codex, point 4 : une entree mal formee est refusee seule, la ligne valide passe */
    const malForme = await api('POST', '../api/v1/reserve/maj-rapide', { lignes: [null, { lg_FAMILLE_ID: ID(4), rayonVu: 2, reserveVu: 2, rayon: 3, motifId: 1 }] });
    ok('7. Panier avec une entrée mal formée : elle seule est refusée, P4 passe à 3 / 1 (un mouvement de plus)', malForme.http === 200 && malForme.traites === 1 && malForme.total === 2
      && stocks()[ID(4)] === '3|3|3|1|4' && mouvements().length === 4, JSON.stringify(malForme).slice(0, 300));
    M = mouvements();

    /* ---- 6. historique et Excel ---- */
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletHistorique').tab.getId()));
    await pause(800);
    await V.cliquer(p, '#reservemanagerID #ongletHistorique #hSearch');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('ZZAUDIT MJR', { delay: 20 });
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletHistorique'); return !g.getStore().isLoading() && g.getStore().getCount() >= 4; }, null, { timeout: 30000 });
    const H = await p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletHistorique');
      return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r); return tr ? Array.from(tr.querySelectorAll('td')).map((td) => td.innerText.trim()) : []; }); });
    /* ecran : CIP|Mouvement|Qte|rayon avant -> apres|reserve avant -> apres|Motif */
    const he = H.map((c) => [c[1], c[3], c[5], c[6].replace(/\s/g, ''), c[7].replace(/\s/g, ''), c[9]].join('|')).sort();
    const hb = M.map((m) => { const x = m.split('|');
      return ['ZZMJR' + x[0].slice(-1), (x[1] === 'ASSORT' ? 'REAPPRO RESERVE' : 'REAPPRO RAYON') + ' (MAJ rapide)', x[2], x[3] + '→' + x[5], x[4] + '→' + x[6], x[10] + (x[11] !== '-' ? ' — ' + x[11] : '')].join('|'); }).sort();
    ok('6. Historique = base, ligne par ligne : « (MAJ rapide) », quantité, avant → après, motif et commentaire', JSON.stringify(he) === JSON.stringify(hb), JSON.stringify(he) + ' / ' + JSON.stringify(hb));
    const tele = p.waitForEvent('download', { timeout: 60000 });
    await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletHistorique').onExportExcel());
    const dl = await tele;
    const fichier = path.join(dossier, dl.suggestedFilename());
    await dl.saveAs(fichier);
    const X = lireXlsx(fichier);
    const iEntete = X.findIndex((l) => l.includes('Motif MAJ rapide'));
    const ex = iEntete < 0 ? [] : X.slice(iEntete + 1).filter((l) => /ZZMJR/.test(String(l[1]))).map((l) => {
      const e = X[iEntete], c = (n) => String(l[e.indexOf(n)] === undefined ? '' : l[e.indexOf(n)]).replace(/\.0$/, '');
      return ['ZZMJR' + String(l[1]).slice(-1), c('Mouvement'), c('Quantite'), c('Rayon avant') + '→' + c('Rayon apres'), c('Reserve avant') + '→' + c('Reserve apres'),
        c('Motif MAJ rapide') + (c('Commentaire') ? ' — ' + c('Commentaire') : '')].join('|'); }).sort();
    ok('6. Excel de l\'historique = base : colonnes « Motif MAJ rapide » et « Commentaire »', JSON.stringify(ex) === JSON.stringify(hb), JSON.stringify(ex) + ' / ' + (X[iEntete] || X[0] || []).join(','));

    /* ---- 8. droits non lus (requete en echec) : pas d'onglet, meme avec le droit (contre-verification Codex, point 5) ---- */
    const ctxE = await b.newContext({ viewport: { width: 1280, height: 600 } });
    await ctxE.route('**/api/v1/reserve/droits*', (r) => r.fulfill({ status: 500, body: 'essai' }));
    const E = await ctxE.newPage();
    await E.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await E.fill('#str_login', ENV_E2E.LOGIN); await E.fill('#str_password', 'e2etest'); await E.click('#login');
    await E.waitForURL('**/general/**', { timeout: 40000 });
    await E.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await ouvrirGestion(E);
    await pause(1500);
    const sansDroitsLus = await E.evaluate(() => ({ onglet: !!Ext.getCmp('reservemanagerID').down('#ongletMajRapide'), onglets: Ext.getCmp('reservemanagerID').items.getCount() }));
    ok('8. Droits non lus (requête en échec) : pas d\'onglet MAJ RAPIDES, les autres restent', !sansDroitsLus.onglet && sansDroitsLus.onglets >= 5, JSON.stringify(sansDroitsLus));
    await ctxE.close();

    /* ---- 8. sans le droit ---- */
    droitBrut.reprendre();
    if (droitExiste()) { droitBrut.retirer(); }
    const ctxD = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const D = await ctxD.newPage();
    D.on('pageerror', (e) => erreurs.push('D: ' + String(e.message)));
    await D.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await D.fill('#str_login', ENV_E2E.LOGIN); await D.fill('#str_password', 'e2etest'); await D.click('#login');
    await D.waitForURL('**/general/**', { timeout: 40000 });
    await D.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await ouvrirGestion(D);
    await pause(1500);
    const sans = await D.evaluate(async () => {
      const r = await fetch('../api/v1/reserve/maj-rapide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lignes: [] }) });
      const m = await fetch('../api/v1/reserve/maj-rapide/motifs');
      return { onglet: !!Ext.getCmp('reservemanagerID').down('#ongletMajRapide'), post: r.status, motifs: m.status,
        onglets: Ext.getCmp('reservemanagerID').items.getCount() };
    });
    ok('8. Sans le droit : pas d\'onglet MAJ RAPIDES (les autres restent), routes refusées (403)', !sans.onglet && sans.onglets >= 5 && sans.post === 403 && sans.motifs === 403, JSON.stringify(sans));
    await ctxD.close();
    ok('Bilan final : 4 mouvements, P4 à 3 / 1, compteurs de ventes inchangés', mouvements().length === 4 && stocks()[ID(4)] === '3|3|3|1|4'
      && Object.values(stocks()).map((v) => v.split('|')[4]).join() === '7,5,9,4');
    ok('9. Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    retirerMaj();
    retirer();
    droitBrut.remettre();
    droitBrut.reprendre();
    ok('Nettoyage : produits d\'essai et leurs mouvements retirés, droit remis', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS})`) === '0');
    fs.rmSync(dossier, { recursive: true, force: true });
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
