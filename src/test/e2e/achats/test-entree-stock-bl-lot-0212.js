/* ENTREE EN STOCK DE PLUSIEURS BL EN UNE FOIS (demande du 02/12).
 *
 * Mots de l'utilisateur : « Ajoute des boutons de coche pour sélectionner des BL ou tout sélectionner pour les faire
 * entrer en une fois et suit le privilège des boutons de commande en cours qui sont par défaut au super admin ».
 *
 * Vrai chemin : menu > Gestion des entrées ; cases de la liste ; « ENTRER EN STOCK (n BL) » ; second clic sur
 * « Confirmer : entrer n BL en stock ? » (pas de fenetre surgissante).
 *
 * Quatre BL d'essai (produits hors reserve, sans peremption obligatoire, hors prix tableau, sans avoir en attente) :
 *   BL1 : P0 commande 4 UG 1, lots 3 et 2 (dont 1 gratuite) ; P1 commande 2 sans lot ; P2 commande 3, lot de 3
 *   BL2 : P1 commande 5, lot de 5 (meme produit que BL1 : le stock s'enchaine) ; P3 commande 1, lot de 1
 *   BL3 : P4 commande 6, lot de 2 seulement -> refuse (« Produits non saisis »), rien n'est entre, BL reste ouvert
 *   BL4 : P5 commande 10 UG 2, lot de 12 dont 2 gratuites
 * Controles :
 *  - droit : le compte Administrateur (sans P_ENTREE_STOCK_BL_LOT) ne voit ni cases ni bouton, et le serveur refuse
 *    (403) ; le super administrateur les voit ;
 *  - « tout sélectionner » (case d'en-tete) coche toutes les lignes, puis les decoche ;
 *  - confirmation dans le bouton, aucune fenetre ; un seul envoi malgre un double clic ;
 *  - bilan a l'ecran = reponse = base (3 entres, 0 ignore, 1 en echec), raison de BL3 dans la colonne « Entrée en lot »,
 *    BL entres sortis de la liste, BL3 reste ;
 *  - stock par produit = avant + entrees (UG comprises), un mouvement par ligne qui s'enchaine (qteDebut = stock
 *    courant), une transaction par BL entre, aucune pour BL3 ; lots ; bilan avant / apres exact (ni plus ni moins) ;
 *  - un second envoi des memes BL (autre poste) n'entre rien de plus : 3 ignores, BL3 toujours refuse ;
 *  - delai : du clic de confirmation au bilan affiche, plafond PLAFOND_MS.
 * Tout est retire a la fin, produits et stocks remis a l'identique.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });
const PLAFOND_MS = Number(process.env.PLAFOND_MS || 20000);

const SUF = String(Date.now()).slice(-6);
const MARQUE = 'ZZLOT' + SUF; // identifiants de 20 caracteres au plus
const debut = q('SELECT NOW()');
const CANDIDATS = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND f.int_PRICE > 100 AND f.int_PAF > 0 AND s.int_NUMBER_AVAILABLE BETWEEN 1 AND 500"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (f.int_T IS NULL OR f.int_T = '')"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_preenregistrement_detail a WHERE a.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND a.b_IS_AVOIR = 1"
  + " AND a.str_STATUT = 'is_Closed' AND a.int_QUANTITY <> a.int_QUANTITY_SERVED AND a.int_QUANTITY > 0)";
const G = q('SELECT f.lg_GROSSISTE_ID' + CANDIDATS + ' AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY f.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1');
const P = q(`SELECT f.lg_FAMILLE_ID${CANDIDATS} AND f.lg_GROSSISTE_ID = '${G}' ORDER BY f.lg_FAMILLE_ID LIMIT 6 OFFSET 13`).split('\n').filter(Boolean);
const LISTE = P.map((x) => `'${x}'`).join(',') || "''";
/* BL : numero, lignes [id, produit (indice), commande, UG, lots [quantite, gratuites]] */
const BLS = [
  { n: 1, lignes: [['D1', 0, 4, 1, [[3, 0], [2, 1]]], ['D2', 1, 2, 0, []], ['D3', 2, 3, 0, [[3, 0]]]] },
  { n: 2, lignes: [['D1', 1, 5, 0, [[5, 0]]], ['D2', 3, 1, 0, [[1, 0]]]] },
  { n: 3, lignes: [['D1', 4, 6, 0, [[2, 0]]]], refuse: true },
  { n: 4, lignes: [['D1', 5, 10, 2, [[12, 2]]]] },
].map((b) => Object.assign(b, { id: `${MARQUE}B${b.n}`, ord: `${MARQUE}O${b.n}`, ref: `ZZL${SUF}${b.n}` }));
const IDS = BLS.map((b) => `'${b.id}'`).join(','), REFS = BLS.map((b) => `'${b.ref}'`).join(','), ORDS = BLS.map((b) => `'${b.ord}'`).join(',');
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];
const TABLES = { HMvtProduit: `pkey LIKE '${MARQUE}%'`, MvtTransaction: `pkey LIKE '${MARQUE}%'`, t_lot: `str_REF_LIVRAISON IN (${REFS})`,
  t_warehouse: `str_REF_LIVRAISON IN (${REFS})`, notification: `entity_ref LIKE '${MARQUE}%'`, t_bon_livraison: `lg_BON_LIVRAISON_ID IN (${IDS}) AND str_STATUT = 'is_Closed'` };
const bilanTables = () => Object.fromEntries(Object.entries(TABLES).map(([t, w]) => [t, Number(q(`SELECT COUNT(*) FROM ${t} WHERE ${w}`))]));

function retirer() {
  exec(`DELETE FROM HMvtProduit WHERE pkey LIKE '${MARQUE}%'; DELETE FROM MvtTransaction WHERE pkey LIKE '${MARQUE}%';`
    + `DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID`
    + ` AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON IN (${REFS});`
    + `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON IN (${REFS}); DELETE FROM t_lot WHERE str_REF_LIVRAISON IN (${REFS});`
    + `DELETE FROM notification WHERE entity_ref LIKE '${MARQUE}%';`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND (${BLS.map((b) => `str_DESCRIPTION LIKE '%${b.ref}%'`).join(' OR ')});`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${IDS}); DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${IDS});`
    + `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${ORDS}); DELETE FROM t_order WHERE lg_ORDER_ID IN (${ORDS});`);
}
function remettre() {
  retirer();
  if (P.length !== 6) { return; }
  exec(`DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}';`);
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e2e_lot_t_famille'") === '1') {
    SAUVE.forEach((t) => {
      const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
      exec(`INSERT INTO ${t} SELECT * FROM e2e_lot_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE e2e_lot_${t};`);
    });
  }
  exec(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}';`);
}
function creer() {
  SAUVE.forEach((t) => exec(`DROP TABLE IF EXISTS e2e_lot_${t}; CREATE TABLE e2e_lot_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${LISTE});`));
  let sql = '';
  BLS.forEach((b, k) => {
    sql += `INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
      + ` SELECT '${b.ord}', '${b.ref}', ${b.lignes.length}, '${G}', u.lg_USER_ID, 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
      + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
      + ` SELECT '${b.id}', '${b.ref}', NOW() - INTERVAL ${k} MINUTE, 1000, 0, 1000, '${b.ord}', 'enable', NOW(), NOW(), u.lg_USER_ID FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`;
    b.lignes.forEach(([d, i, cmde, ug], j) => {
      sql += `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE,`
        + ` int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)`
        + ` SELECT '${b.id}-${d}', '${G}', f.lg_FAMILLE_ID, '${b.id}', ${cmde}, ${ug}, 0, f.int_PRICE, f.int_PRICE, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable',`
        + ` NOW() + INTERVAL ${j} SECOND, NOW(), 0, 0, s.int_NUMBER_AVAILABLE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.lg_FAMILLE_ID = '${P[i]}';`
        /* le declencheur remet int_QTE_UG a 0 ; a l'ecran, la saisie d'un lot avec gratuites l'ecrit (meme ecriture) */
        + `UPDATE t_bon_livraison_detail SET int_QTE_UG = ${ug} WHERE lg_BON_LIVRAISON_DETAIL = '${b.id}-${d}';`;
    });
    b.lignes.forEach(([d, i, , , lots]) => lots.forEach(([n, gr], j) => {
      sql += `INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUM_LOT, int_NUMBER, int_NUMBER_GRATUIT,`
        + ` str_REF_LIVRAISON, str_STATUT, dt_CREATED, dt_UPDATED, dt_PEREMPTION, int_QTY_VENDUE, current_stock) SELECT '${MARQUE}-${b.n}${d}-${j}', u.lg_USER_ID, '${P[i]}', '${G}', 'L${b.n}${d}${j}', ${n}, ${gr},`
        + ` '${b.ref}', 'enable', NOW(), NOW(), CURDATE() + INTERVAL 2 YEAR, 0, NULL FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`;
    }));
  });
  exec(sql);
}
const stock = (f) => q(`SELECT CONCAT_WS('|', s.int_NUMBER_AVAILABLE, s.int_NUMBER, IFNULL(s.int_UG, 0)) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = '${f}' AND s.lg_EMPLACEMENT_ID = '1'`).split('|').map(Number);
const lignesBl = (b) => q(`SELECT GROUP_CONCAT(CONCAT_WS(':', lg_BON_LIVRAISON_DETAIL, str_STATUT, int_QTE_RECUE, int_QTE_UG, int_QTE_MANQUANT) ORDER BY lg_BON_LIVRAISON_DETAIL) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${b.id}'`);
const lotsBl = (b) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS(':', lg_FAMILLE_ID, int_NUMBER, int_NUMBER_GRATUIT, IFNULL(current_stock, 'NULL'), str_STATUT) ORDER BY lg_FAMILLE_ID, int_NUMBER), '') FROM t_lot WHERE str_REF_LIVRAISON = '${b.ref}'`);

async function ecranEntrees(p) {
  const lib = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'bonlivraisonmanager', true); return [n.parentNode.get('text'), n.get('text')]; });
  await ouvrirMenu(p, lib[0], lib[1]);
  await p.waitForFunction((ids) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && ids.every((id) => g.getStore().findExact('lg_BON_LIVRAISON_ID', id) >= 0); }, BLS.map((b) => b.id), { timeout: 120000 });
  await p.waitForTimeout(1500); // reponse du droit
}
const etatEcran = (p) => p.evaluate(() => {
  const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], hd = g.headerCt.child('gridcolumn[isCheckerHd]'), b = g.down('#btnEntreeStockLot');
  const t = g.down('#bilanEntreeLot');
  return { cases: !!hd && hd.isVisible(), bouton: !!b && b.isVisible(), texte: b ? b.getText() : '', grise: b ? b.isDisabled() : true, coches: g.getSelectionModel().getCount(), lignes: g.getStore().getCount(),
    bilan: t && t.el ? t.el.dom.textContent : '', fenetres: Ext.ComponentQuery.query('messagebox{isVisible()}, window[modal=true]{isVisible()}').length };
});
async function cocher(p, id) {
  const sel = await p.evaluate((i) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], n = g.getView().getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', i));
    n.scrollIntoView(); const c = n.querySelector('.x-grid-row-checker'); c.id = c.id || ('e2e-case-' + Math.random().toString(36).slice(2)); return c.id; }, id);
  await p.click('#' + sel);
  await p.waitForTimeout(150);
}

(async () => {
  ok('Précondition : 6 produits candidats d\'un même grossiste', P.length === 6, P.length + ' ' + G);
  if (P.length !== 6) { process.exit(1); }
  try { creer(); } catch (err) { ok('Création des BL d’essai', false, String(err.stderr || err.message).slice(0, 300)); remettre(); process.exit(1); }
  const avant = {};
  P.forEach((f) => { avant[f] = stock(f); });
  const lignesAvant3 = lignesBl(BLS[2]), lotsAvant3 = lotsBl(BLS[2]);
  const tablesAvant = bilanTables();
  const b = await ENV_E2E.lancer(chromium);
  try {
    /* ---- 1. sans le droit : ni cases ni bouton, refus du serveur ---- */
    const pa = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    await connexion(pa, ENV_E2E.LOGIN, 'e2etest');
    await ecranEntrees(pa);
    const ea = await etatEcran(pa);
    ok('Administrateur (sans le droit) : ni cases ni bouton « ENTRER EN STOCK »', !ea.cases && !ea.bouton, JSON.stringify(ea));
    const refus = await pa.evaluate(async (ids) => { const r = await fetch('../api/v1/commande/bons/entree-stock-lot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) }); return r.status; }, [BLS[0].id]);
    ok('Administrateur : le serveur refuse l\'entrée en lot (403), rien n\'est entré', refus === 403 && JSON.stringify(bilanTables()) === JSON.stringify(tablesAvant), refus);
    await pa.close();

    /* ---- 2. super administrateur, 1280 x 600 ---- */
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
    let envois = 0; p.on('request', (r) => { if (r.url().includes('bons/entree-stock-lot') && r.method() === 'POST') { envois++; } });
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await ecranEntrees(p);
    let e = await etatEcran(p);
    ok('Super administrateur : cases et bouton visibles, bouton grisé à 0 BL', e.cases && e.bouton && e.grise && e.texte === 'ENTRER EN STOCK (0 BL)', JSON.stringify(e));
    /* « tout selectionner » : case d'en-tete */
    const hd = await p.evaluate(() => { const h = Ext.ComponentQuery.query('bonlivraisonmanager')[0].headerCt.child('gridcolumn[isCheckerHd]'); return h.el.id; });
    await p.click('#' + hd); await p.waitForTimeout(300);
    e = await etatEcran(p);
    ok('« Tout sélectionner » coche toutes les lignes, le bouton les compte', e.coches === e.lignes && e.lignes >= 4 && e.texte === `ENTRER EN STOCK (${e.lignes} BL)` && !e.grise, JSON.stringify(e));
    await p.click('#' + hd); await p.waitForTimeout(300);
    e = await etatEcran(p);
    ok('Second clic sur l\'en-tête : tout décoché', e.coches === 0 && e.grise, JSON.stringify(e));
    for (const bl of BLS) { await cocher(p, bl.id); }
    e = await etatEcran(p);
    ok('Les 4 BL d\'essai cochés : « ENTRER EN STOCK (4 BL) »', e.coches === 4 && e.texte === 'ENTRER EN STOCK (4 BL)', JSON.stringify(e));

    /* confirmation dans le bouton */
    const btn = await p.evaluate(() => Ext.ComponentQuery.query('bonlivraisonmanager')[0].down('#btnEntreeStockLot').el.id);
    await p.click('#' + btn); await p.waitForTimeout(700);
    e = await etatEcran(p);
    ok('Premier clic : le bouton demande « Confirmer : entrer 4 BL en stock ? », aucune fenêtre, rien envoyé', e.texte === 'Confirmer : entrer 4 BL en stock ?' && e.fenetres === 0 && envois === 0, JSON.stringify(e));
    const rep = p.waitForResponse((r) => r.url().includes('bons/entree-stock-lot') && r.request().method() === 'POST', { timeout: 600000 });
    const t0 = Date.now();
    await p.click('#' + btn);
    await p.click('#' + btn, { force: true, timeout: 2000 }).catch(() => {}); // double clic : le bouton est grise
    const o = await (await rep).json();
    await p.waitForFunction(() => /Bilan/.test(Ext.ComponentQuery.query('bonlivraisonmanager')[0].down('#bilanEntreeLot').el.dom.textContent)
      && !Ext.ComponentQuery.query('bonlivraisonmanager')[0].getStore().isLoading(), null, { timeout: 600000 });
    const duree = Date.now() - t0;
    await p.waitForTimeout(800);
    e = await etatEcran(p);
    ok('Un seul envoi malgré le double clic', envois === 1, envois);
    ok(`Délai : du clic de confirmation au bilan ≤ ${PLAFOND_MS} ms (mesuré ${duree} ms)`, duree <= PLAFOND_MS, duree);
    const parBl = {}; (o.bilan || []).forEach((r) => { parBl[r.blId] = r; });
    ok('Réponse : 3 entrés, 0 ignoré, 1 en échec ; BL3 « Produits non saisis »', o.entres === 3 && o.ignores === 0 && o.echecs === 1 && parBl[BLS[2].id] && parBl[BLS[2].id].resultat === 'ECHEC'
      && /Produits non saisis/.test(parBl[BLS[2].id].raison), JSON.stringify(o).slice(0, 400));
    ok('Écran : bilan « 3 BL entré(s) en stock, 0 ignoré(s), 1 en échec »', /3 BL entré\(s\) en stock, 0 ignoré\(s\), 1 en échec/.test(e.bilan), e.bilan);
    const liste = await p.evaluate((ids) => { const s = Ext.ComponentQuery.query('bonlivraisonmanager')[0].getStore(); return ids.map((id) => { const r = s.getAt(s.findExact('lg_BON_LIVRAISON_ID', id)); return r ? (r.get('resultatLot') || 'present') + ':' + (r.get('raisonLot') || '') : 'absent'; }); }, BLS.map((x) => x.id));
    const colonne = await p.evaluate(() => { const c = Ext.ComponentQuery.query('bonlivraisonmanager')[0].down('#colEntreeLot'); return c.isVisible(); });
    ok('Liste = base : BL1, BL2, BL4 sortis (clos) ; BL3 reste, « En échec » et sa raison dans la colonne « Entrée en lot »', liste[0] === 'absent' && liste[1] === 'absent' && liste[3] === 'absent'
      && /^ECHEC:Produits non saisis/.test(liste[2]) && colonne, liste.join(' | '));
    const statuts = BLS.map((x) => q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${x.id}'`));
    ok('Base : BL1, BL2, BL4 clos ; BL3 ouvert', statuts.join(',') === 'is_Closed,is_Closed,enable,is_Closed', statuts.join(','));
    ok('Bouton revenu à « ENTRER EN STOCK (0 BL) », cases décochées', e.texte === 'ENTRER EN STOCK (0 BL)' && e.coches === 0 && e.grise, JSON.stringify(e));

    /* ---- stock, mouvements, lots, transactions ---- */
    const entrees = {}; const ug = {};
    const parLigne = [];
    BLS.filter((x) => !x.refuse).forEach((x) => x.lignes.forEach(([d, i, cmde, , lots]) => {
      const total = lots.length ? Math.min(lots.reduce((s, l) => s + l[0], 0), cmde + x.lignes.find((l) => l[0] === d)[3]) : cmde;
      const gr = lots.reduce((s, l) => s + l[1], 0);
      entrees[P[i]] = (entrees[P[i]] || 0) + total; ug[P[i]] = (ug[P[i]] || 0) + gr;
      parLigne.push({ pkey: `${x.id}-${d}`, f: P[i], total });
    }));
    for (const f of P) {
      const ap = stock(f), av = avant[f], en = entrees[f] || 0, u = ug[f] || 0;
      ok(`Stock ${f} : disponible et total = avant + ${en}, UG + ${u}`, ap[0] === av[0] + en && ap[1] === av[0] + en && ap[2] === av[2] + u, av.join('/') + ' -> ' + ap.join('/'));
    }
    const courant = {}; P.forEach((f) => { courant[f] = avant[f][0]; });
    for (const l of parLigne) {
      const m = q(`SELECT CONCAT_WS('|', COUNT(*), MAX(qteMvt), MAX(qteDebut), MAX(qteFinale)) FROM HMvtProduit WHERE pkey = '${l.pkey}'`).split('|').map(Number);
      ok(`Mouvement ${l.pkey.replace(MARQUE, '')} : un seul, qteMvt ${l.total}, qteDebut = stock courant (${courant[l.f]}), qteFinale = qteDebut + qteMvt`,
        m[0] === 1 && m[1] === l.total && m[2] === courant[l.f] && m[3] === courant[l.f] + l.total, m.join('|'));
      courant[l.f] += l.total;
    }
    ok('Une transaction par BL entré, aucune pour BL3', BLS.map((x) => q(`SELECT COUNT(*) FROM MvtTransaction WHERE pkey = '${x.id}'`)).join(',') === '1,1,0,1');
    ok('BL3 : lignes et lots inchangés', lignesBl(BLS[2]) === lignesAvant3 && lotsBl(BLS[2]) === lotsAvant3, lignesBl(BLS[2]));
    ok('BL1 : un lot créé pour la ligne sans lot (P1, 2)', lotsBl(BLS[0]).split(',').filter((x) => x.startsWith(P[1] + ':')).join(',') === `${P[1]}:2:0:2:enable`, lotsBl(BLS[0]));
    const apres = bilanTables();
    const attendu = { HMvtProduit: tablesAvant.HMvtProduit + 6, MvtTransaction: tablesAvant.MvtTransaction + 3, t_lot: tablesAvant.t_lot + 1,
      /* entree en rayon (t_warehouse) : creee avec le lot fabrique pour une ligne sans lot (CommandeServiceImpl.createLot) ;
         un lot saisi a la sienne des sa saisie (ici, lots poses en base, comme le test de bilan de l'entree d'un BL) */
      t_warehouse: tablesAvant.t_warehouse + 1,
      /* notifications : une « entrée en stock » par BL entre (3) et une « Entrée quantité UG » par BL avec UG (BL1, BL4) */
      notification: tablesAvant.notification + 5, t_bon_livraison: tablesAvant.t_bon_livraison + 3 };
    ok('Bilan avant / après : 6 mouvements, 3 transactions, 1 lot créé et son entrée en rayon, 5 notifications, 3 BL clos ; rien d\'autre',
      JSON.stringify(apres) === JSON.stringify(attendu), JSON.stringify(tablesAvant) + ' -> ' + JSON.stringify(apres));
    const notifs = q(`SELECT GROUP_CONCAT(CONCAT(entity_ref, ':', type_notification) ORDER BY entity_ref, type_notification) FROM notification WHERE entity_ref LIKE '${MARQUE}%'`);
    ok('Notifications : une entrée en stock par BL entré, une UG pour BL1 et BL4, aucune pour BL3', !notifs.includes(BLS[2].id)
      && [0, 1, 3].every((k) => notifs.split(',').filter((x) => x.startsWith(BLS[k].id + ':')).length === (k === 1 ? 1 : 2)), notifs);

    /* ---- second envoi des memes BL (un autre poste) : rien de plus ---- */
    const avant2 = bilanTables(); const stock2 = P.map(stock).join(';');
    const o2 = await p.evaluate(async (ids) => (await fetch('../api/v1/commande/bons/entree-stock-lot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) })).json(), BLS.map((x) => x.id));
    ok('Second envoi : 3 ignorés (« déjà entré »), BL3 toujours refusé, aucune trace ni stock en plus', o2.entres === 0 && o2.ignores === 3 && o2.echecs === 1
      && (o2.bilan || []).filter((r) => r.raison === 'Bon déjà entré en stock').length === 3 && JSON.stringify(bilanTables()) === JSON.stringify(avant2) && P.map(stock).join(';') === stock2, JSON.stringify(o2).slice(0, 300));
    ok('Aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));
  } catch (err) {
    ok('Le test va jusqu\'au bout', false, String(err && err.stack).slice(0, 600));
  } finally {
    await b.close();
    remettre();
    ok('Données d\'essai retirées, produits remis', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM HMvtProduit WHERE pkey LIKE '${MARQUE}%'`) === '0' && q(`SELECT COUNT(*) FROM t_lot WHERE str_REF_LIVRAISON IN (${REFS})`) === '0'
      && P.every((f) => stock(f).join('|') === avant[f].join('|')));
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
