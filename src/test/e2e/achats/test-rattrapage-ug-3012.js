/* RATTRAPAGE D'UNITES GRATUITES oubliees a l'entree en stock (demande du 30/12 ; menu GESTION DU STOCK, V9.2.3).
 * Deux bons d'essai entres en stock par « Gestion des entrées », puis, dans le nouvel ecran :
 *  P1 : 2 UG ajoutees au stock (lot du BL) ;  P2 : inventaire depuis l'entree, 3 UG « Déjà comptées » ;
 *  P3 : ajustement depuis l'entree, 1 UG « À ajouter » avec un autre lot ;  P4 : temoin, rien ne bouge.
 * Rapprochement : ecran, base, suivi des mouvements, etat de controle, fiche de reappro (PDF). Bilan : stock, int_UG, ligne
 * du BL, lot, mouvement, prix moyen. Puis refus (double envoi, droit, BL non entre, valeurs), retour fournisseur des UG,
 * annulations, annulation complete du second BL. Tout est retire a la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, saisir, texteMessage, repondre } = require('../outils/vues');
const { fichierEdition } = require('../support/editions');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-e', s], { encoding: 'utf8' });
const liste = (a) => (a.length ? a : ['-']).map((x) => "'" + x + "'").join(',');
const lireListe = (s) => q(s).split('\n').filter(Boolean);

const PFX = 'E2E-RUG-', STAMP = String(Date.now()).slice(-6);
const BONS = { A: { qte: [4, 5, 7, 6] }, B: { qte: [3, 2, 4, 5] }, C: { qte: [1, 1, 1, 1] } };
Object.keys(BONS).forEach((k) => { Object.assign(BONS[k], { ref: 'E2ERUG' + STAMP + k, id: PFX + k, ord: PFX + 'O' + k }); });
const REFS = liste(Object.keys(BONS).map((k) => BONS[k].ref)), IDS = liste(Object.keys(BONS).map((k) => BONS[k].id)), ORDS = liste(Object.keys(BONS).map((k) => BONS[k].ord));
const debut = q('SELECT NOW()');
const DROIT = 'P_SM_RATTRAPAGE_UG', DROITS = [DROIT, 'ACTION_RETURN_FULL_BL', 'P_VALIDER_RETOUR_FRS', 'P_SM_RETOUR_FRS', 'P_ANNULER_RETOUR_FRS'];
const PRODUITS = lireListe("SELECT f.lg_FAMILLE_ID FROM t_famille f"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_RESERVE, 0) = 0 AND IFNULL(f.bool_CHECKEXPIRATIONDATE, 0) = 0"
  + " AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND f.int_PRICE > 500 AND f.int_PAF > 400 AND f.int_CIP <> '' AND f.dbl_PRIX_MOYEN_PONDERE > 300"
  + " AND s.int_NUMBER_AVAILABLE BETWEEN 5 AND 40 AND IFNULL(s.int_UG, 0) = 0 AND f.lg_GROSSISTE_ID IS NOT NULL"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM hmvtproduit h WHERE h.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND h.mvtdate >= CURDATE() - INTERVAL 2 DAY)"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 4 OFFSET 31");
const [P1, P2, P3, P4] = PRODUITS;
const G = P1 ? q(`SELECT lg_GROSSISTE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${P1}'`) : '';
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste', 't_suggestion_order_details'];
const det = (k, i) => BONS[k].id + '-' + (i + 1);
const tousDetails = () => [].concat(...Object.keys(BONS).map((k) => PRODUITS.map((x, i) => det(k, i))));

function remettre() {
  if (!P4) { return; }
  const rug = lireListe(`SELECT id FROM t_ug_rattrapage WHERE bl_id IN (${IDS})`);
  const ret = lireListe(`SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN (${IDS})`);
  const refsRet = lireListe(`SELECT str_REF_RETOUR_FRS FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${liste(ret)})`);
  const retDet = lireListe(`SELECT lg_RETOUR_FRS_DETAIL FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${liste(ret)})`);
  const cp = lireListe(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_ORDER_ID IN (${ORDS}) AND lg_BON_LIVRAISON_ID NOT IN (${IDS})`);
  const cles = liste(tousDetails().concat(retDet, retDet.map((x) => 'ANNUL-' + x), rug, rug.map((x) => 'ANNUL-' + x), PRODUITS.map((x) => PFX + 'M' + x), [PFX + 'M2' + P4]));
  const entites = liste(Object.keys(BONS).map((k) => BONS[k].id).concat(ret, cp));
  exec(refsRet.map((x) => `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${x}%';`).join('')
    + `DELETE FROM hmvtproduit WHERE pkey IN (${cles});DELETE FROM t_ug_rattrapage WHERE bl_id IN (${IDS});`
    + `DELETE FROM mvttransaction WHERE pkey IN (${entites});DELETE FROM notification WHERE entity_ref IN (${entites});`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND (str_DESCRIPTION LIKE '%E2ERUG${STAMP}%' OR str_TABLE_CONCERN IN (${entites}));`
    + `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${liste(ret)});DELETE FROM t_annulation_stock WHERE operation_id IN (${liste(ret)});`
    + `DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${liste(ret)});DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${liste(ret)});`
    + `DELETE FROM t_etiquette WHERE lg_FAMILLE_ID IN (${liste(PRODUITS)}) AND dt_CREATED >= '${debut}';`
    + `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON IN (${REFS});DELETE FROM t_lot WHERE str_REF_LIVRAISON IN (${REFS});`
    + `DELETE d FROM t_bon_livraison_detail d JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID WHERE b.lg_ORDER_ID IN (${ORDS});`
    + `DELETE FROM t_bon_livraison WHERE lg_ORDER_ID IN (${ORDS});DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${ORDS});DELETE FROM t_order WHERE lg_ORDER_ID IN (${ORDS});`
    + `DELETE FROM t_user WHERE lg_USER_ID = '${PFX}USR';DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${PFX}EMP';`);
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e2e_rug_t_famille'") === '1') {
    exec(`DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (${liste(PRODUITS)}) AND lg_SUGGESTION_ORDER_DETAILS_ID NOT IN (SELECT lg_SUGGESTION_ORDER_DETAILS_ID FROM e2e_rug_t_suggestion_order_details);`
      + `DELETE s FROM t_suggestion_order s WHERE s.dt_CREATED >= '${debut}' AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = s.lg_SUGGESTION_ORDER_ID);`);
    SAUVE.forEach((t) => {
      const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
      exec(`INSERT INTO ${t} SELECT * FROM e2e_rug_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE e2e_rug_${t};`);
    });
  }
}

/* commande et bon « a receptionner » */
function poserBon(k) {
  const b = BONS[k], cas = PRODUITS.map((x, i) => `WHEN '${x}' THEN ${b.qte[i]}`).join(' ');
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${b.ord}', '${b.ref}', 4, '${G}', u.lg_USER_ID, 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` SELECT '${b.id}', '${b.ref}', CURDATE(), SUM(f.int_PAF * CASE f.lg_FAMILLE_ID ${cas} END), 0, SUM(f.int_PAF * CASE f.lg_FAMILLE_ID ${cas} END), '${b.ord}', 'enable', NOW(), NOW(), MAX(u.lg_USER_ID)`
    + ` FROM t_famille f, t_user u WHERE f.lg_FAMILLE_ID IN (${liste(PRODUITS)}) AND u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + PRODUITS.map((x, i) => `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)`
      + ` SELECT '${det(k, i)}', '${G}', f.lg_FAMILLE_ID, '${b.id}', ${b.qte[i]}, 0, 0, f.int_PRICE, f.int_PRICE, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable', NOW(), NOW(), 0, 0, 0 FROM t_famille f WHERE f.lg_FAMILLE_ID = '${x}';`).join(''));
}

/* etat d'un produit : stock, UG, prix moyen, ligne du BL (UG, recu) */
function etat(k, i) {
  const [stock, ug, pmp, ugLigne, recu, paf] = q(`SELECT CONCAT_WS('|', s.int_NUMBER_AVAILABLE, s.int_UG, f.dbl_PRIX_MOYEN_PONDERE, d.int_QTE_UG, d.int_QTE_RECUE, d.int_PAF) FROM t_famille f`
    + ` JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = '${det(k, i)}' WHERE f.lg_FAMILLE_ID = '${PRODUITS[i]}'`).split('|').map(Number);
  return { stock, ug, pmp, ugLigne, recu, paf };
}
const texte = (e) => [e.stock, e.ug, e.pmp, e.ugLigne, e.recu].join('/');
const lots = (k, i) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS(':', IFNULL(int_NUM_LOT, ''), IFNULL(DATE(dt_PEREMPTION), ''), int_NUMBER, int_NUMBER_GRATUIT, current_stock, str_STATUT) ORDER BY dt_CREATED, int_NUM_LOT SEPARATOR ' ; '), '') FROM t_lot WHERE str_REF_LIVRAISON = '${BONS[k].ref}' AND lg_FAMILLE_ID = '${PRODUITS[i]}'`);
const mouvement = (type, prod, avant, apres, qte) => exec(`INSERT INTO hmvtproduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)`
  + ` SELECT UUID(), 1, NOW(), CURDATE(), '${PFX}M${prod}', 0, 0, ${avant}, ${apres}, ${qte}, 0, '1', '${prod}', lg_USER_ID, '${type}', 0 FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);

(async () => {
  remettre();
  q("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE 'ZZE2E-RUG-%'");
  ok('Précondition : quatre produits sans mouvement récent, avec grossiste', !!P4 && !!G, PRODUITS.join(', '));
  if (!P4) { process.exit(1); }
  SAUVE.forEach((t) => exec(`CREATE TABLE e2e_rug_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${liste(PRODUITS)});`));
  const b = await ENV_E2E.lancer(chromium);
  exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, str_CREATED_BY)
     SELECT CONCAT('ZZE2E-RUG-', LEFT(MD5(CONCAT(ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID)), 20)), ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), 'e2e'
     FROM (SELECT DISTINCT x.lg_ROLE_ID FROM t_role_user x JOIN t_user u ON u.lg_USER_ID = x.lg_USER_ID WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}') ru
     JOIN t_privilege p ON p.str_NAME IN (${liste(DROITS)})
     WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege d WHERE d.lg_ROLE_ID = ru.lg_ROLE_ID AND d.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID)`);
  const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  const attendreListe = (xtype) => p.waitForFunction((x) => { const g = Ext.ComponentQuery.query(x).filter((c) => c.isVisible(true))[0];
    return g && !g.getStore().isLoading(); }, xtype, { timeout: 120000 });
  /* icone d'action de la ligne du bon, cliquee a la souris */
  const cliquerIcone = async (xtype, champId, id, infobulle) => {
    const rang = await p.evaluate(([x, c, i]) => { const g = Ext.ComponentQuery.query(x).filter((v) => v.isVisible(true))[0];
      return g.getStore().findExact(c, i); }, [xtype, champId, id]);
    if (rang < 0) { throw new Error('Bon ' + id + ' absent de la liste ' + xtype); }
    const vue = await p.evaluate((x) => Ext.ComponentQuery.query(x).filter((v) => v.isVisible(true))[0].getView().getId(), xtype);
    await p.locator('#' + vue + ' .x-grid-row').nth(rang).locator(`img[data-qtip="${infobulle}"]`).click();
  };
  /* reponses successives aux boites de message ; rend le texte de la boite d'erreur s'il y en a une */
  const repondreJusqua = async (attendus) => {
    for (const [motif, bouton] of attendus) {
      const fin = Date.now() + 120000;
      let t = '';
      while (Date.now() < fin) {
        t = await texteMessage(p);
        if (new RegExp(motif).test(t)) { break; }
        if (/erreur|Produits non saisis|n'a pas ete faite|Echec|Impossible/i.test(t)) { return t; }
        t = ''; await p.waitForTimeout(250);
      }
      if (!t) { return 'boîte « ' + motif + ' » non affichée'; }
      await repondre(p, bouton);
      await p.waitForTimeout(400);
    }
    return null;
  };

  /* avis « Tâche en attente » de la base, poses 45 s sur la barre du haut : fermes par leur croix, comme l'utilisateur */
  const fermerAvis = async () => { for (let n = 0; n < 12; n++) { const x = p.locator('.pmt-fermer').first(); if (!(await x.count())) { break; } await x.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(150); } };
  /* ENTREE EN STOCK par « Gestion des entrées » */
  const entrer = async (k) => {
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Gestion des entrées');
    await fermerAvis();
    await attendreListe('bonlivraisonmanager');
    await saisir(p, 'bonlivraisonmanager #rechecher', BONS[k].ref);
    await cliquer(p, 'bonlivraisonmanager button[text=rechercher]');
    await p.waitForTimeout(800);
    await attendreListe('bonlivraisonmanager');
    await cliquerIcone('bonlivraisonmanager', 'lg_BON_LIVRAISON_ID', BONS[k].id, 'Detail livraison');
    await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible() && !Ext.getCmp('btn_enterstock').isDisabled(), null, { timeout: 60000 });
    await p.waitForTimeout(1000);
    await cliquer(p, '#btn_enterstock');
    const erreur = await repondreJusqua([['UNITÉS GRATUITES', 'yes'], ["Confirmer l'entrée en stock", 'yes'], ['impression des entrées', 'no'], ['imprimer les étiquettes', 'no']]);
    /* fenetres de fin eventuelles (avoirs, reserve) : fermees comme l'utilisateur */
    await p.waitForTimeout(1500);
    for (let i = 0; i < 3; i++) {
      const fen = await p.evaluate(() => Ext.ComponentQuery.query('window{isVisible()}').filter((w) => w.xtype !== 'messagebox').map((w) => w.getId()));
      if (!fen.length) { break; }
      await p.click('#' + fen[0] + ' .x-tool-close').catch(() => {});
      await p.waitForTimeout(500);
    }
    if (erreur) { await repondre(p, 'ok').catch(() => {}); }
    return erreur;
  };


  const api = (methode, url, corps) => p.evaluate(async ([m, u, c]) => {
    const r = await fetch('../api/v1/' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c === undefined || c === null ? undefined : JSON.stringify(c) });
    const j = await r.json().catch(() => ({})); j.statut = r.status; return j;
  }, [methode, url, corps]);
  const retour = () => p.evaluate(() => Ext.ComponentQuery.query('#rugRetour')[0].el.dom.textContent.trim());
  const pret = () => p.waitForFunction(() => { const e = Ext.ComponentQuery.query('rattrapageug')[0];
    return e && !e.envoi && !e.bons.isLoading() && !e.faits.isLoading() && !document.querySelector('.x-mask-msg:not([style*="display: none"])'); }, null, { timeout: 60000 });
  const ouvrirRattrapage = async () => { await ouvrirMenu(p, 'GESTION DU STOCK', 'Rattrapage d\'unités gratuites'); await p.waitForFunction(() => Ext.ComponentQuery.query('rattrapageug').length === 1, null, { timeout: 60000 }); await fermerAvis(); await pret(); };
  const chercher = async (t) => { await cliquer(p, '#rugRecherche'); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.type(t, { delay: 15 }); await p.keyboard.press('Enter'); await p.waitForTimeout(700); await pret(); };
  const lignesEcran = () => p.evaluate(() => Ext.ComponentQuery.query('rattrapageug')[0].lignes.getRange().map((r) => r.data));
  const cellule = async (produit, champ) => {
    const x = await p.evaluate(([f, c]) => { const g = Ext.ComponentQuery.query('#rugLignes')[0], i = g.getStore().findExact('produitId', f);
      const col = g.down('gridcolumn[dataIndex=' + c + ']'), td = g.getView().getCell(g.getStore().getAt(i), col); td.dom.scrollIntoView({ block: 'nearest' }); td.dom.id = 'rug-' + c + '-' + f; return td.dom.id; }, [produit, champ]);
    return '#' + x;
  };
  const taper = async (produit, champ, t) => { await p.click(await cellule(produit, champ)); await p.waitForFunction(() => document.activeElement.tagName === 'INPUT' && document.activeElement.closest('.x-grid-editor'), null, { timeout: 5000 }); await p.waitForTimeout(350); await p.keyboard.press('Control+A'); await p.keyboard.type(t, { delay: 15 }); await p.keyboard.press('Tab'); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(100); };
  const boites = async (produit, libelle) => { const c = await cellule(produit, 'avecStock'); await p.locator(c).locator('button', { hasText: libelle }).click(); await p.waitForTimeout(150); };
  const confirmer = async (bouton) => { await cliquer(p, bouton); await p.waitForTimeout(900); const t = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getText(), bouton); await cliquer(p, bouton); await p.waitForTimeout(500); await pret(); return t; };
  const suivi = async (prod) => { const j = q('SELECT CURDATE()'), cip = q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${prod}'`);
    const r = await api('GET', `produit/monitoring?start=0&limit=20&dtStart=${j}&dtEnd=${j}&search=${encodeURIComponent(cip)}`); return (r.data || []).find((x) => x.cip === cip || x.produitId === prod || x.id === prod); };

  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const S0 = PRODUITS.map((x) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${x}'`)));
    for (const k of ['A', 'B']) { poserBon(k); const e = await entrer(k); if (e) { throw new Error('entrée en stock ' + k + ' : ' + e); } }
    poserBon('C');
    await p.waitForTimeout(1200);
    /* depuis l'entree : inventaire de P2 (compte juste), ajustement de +2 sur P3 */
    const s2 = etat('A', 1).stock, s3 = etat('A', 2).stock;
    mouvement('04', P2, s2, s2, s2);
    mouvement('08', P3, s3, s3 + 2, -2);
    exec(`UPDATE t_famille_stock SET int_NUMBER = int_NUMBER + 2, int_NUMBER_AVAILABLE = int_NUMBER_AVAILABLE + 2 WHERE lg_FAMILLE_ID = '${P3}'`);
    const avant = PRODUITS.map((x, i) => etat('A', i));
    ok('Précondition : bons entrés, aucune UG', avant.every((e, i) => e.ug === 0 && e.ugLigne === 0 && e.recu === BONS.A.qte[i] && e.stock === S0[i] + BONS.A.qte[i] + BONS.B.qte[i] + (i === 2 ? 2 : 0)), avant.map(texte).join(' '));

    /* ecran : recherche par produit puis par BL */
    await ouvrirRattrapage();
    ok('Liste des BL entrés affichée à l\'ouverture', await p.evaluate(() => Ext.ComponentQuery.query('rattrapageug')[0].bons.getCount()) > 1);
    await chercher(q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${P1}'`));
    const parProduit = await p.evaluate(() => Ext.ComponentQuery.query('rattrapageug')[0].bons.getRange().map((r) => r.get('reference')));
    ok('Recherche par produit : ses derniers BL entrés, pas celui qui attend', parProduit.includes(BONS.A.ref) && parProduit.includes(BONS.B.ref) && !parProduit.includes(BONS.C.ref), parProduit.slice(0, 6).join(', '));
    await chercher(BONS.A.ref);
    await p.waitForFunction(() => Ext.ComponentQuery.query('rattrapageug')[0].lignes.getCount() === 4, null, { timeout: 20000 });
    let l = await lignesEcran();
    ok('Recherche par BL : ouvert d\'office, quantités = base', PRODUITS.every((x, i) => { const r = l.find((y) => y.produitId === x); return r && r.recu === BONS.A.qte[i] && r.ug === 0 && r.stock === avant[i].stock; }), JSON.stringify(l.map((r) => [r.cip, r.recu, r.ug, r.stock])));
    const dit = (x) => l.find((y) => y.produitId === x).dejaComptees;
    ok('Déjà comptés signalés : inventaire (P2) et ajustement (P3) seulement', /^Inventaire du .*\(\d+ comptées\)$/.test(dit(P2)) && /^Ajustement de \+2 le /.test(dit(P3)) && !dit(P1) && !dit(P4), [dit(P2), dit(P3)].join(' | '));

    /* derniere cellule de la grille : Tab n'a pas de suivante, la date est validee quand meme */
    const der = l[l.length - 1], lireDer = async () => (await lignesEcran()).find((y) => y.produitId === der.produitId).peremption;
    await taper(der.produitId, 'peremption', q("SELECT DATE_FORMAT(CURDATE() + INTERVAL 300 DAY, '%d/%m/%Y')"));
    const vuDer = await lireDer();
    ok('Dernière ligne : péremption tapée puis Tab, conservée', vuDer === q('SELECT CURDATE() + INTERVAL 300 DAY'), vuDer);
    await p.evaluate(([f, v]) => { const st = Ext.ComponentQuery.query('rattrapageug')[0].lignes; st.getAt(st.findExact('produitId', f)).set('peremption', v); }, [der.produitId, der.peremption]);

    /* saisie a la souris et au clavier */
    await taper(P1, 'oubliees', '2'); await taper(P2, 'oubliees', '3'); await taper(P3, 'oubliees', '1');
    await cliquer(p, '#rugEnregistrer'); await p.waitForTimeout(400);
    const refusChoix = await retour();
    ok('Produit déjà compté sans choix : refus expliqué, rien d\'envoyé', /Choisissez « À ajouter » ou « Déjà comptées »/.test(refusChoix) && q(`SELECT COUNT(*) FROM t_ug_rattrapage WHERE bl_id = '${BONS.A.id}'`) === '0', refusChoix);
    await boites(P2, 'Déjà comptées'); await boites(P3, 'À ajouter');
    const per = q("SELECT DATE_FORMAT(CURDATE() + INTERVAL 400 DAY, '%d/%m/%Y')"), perIso = q('SELECT CURDATE() + INTERVAL 400 DAY');
    await taper(P3, 'lot', 'LUG' + STAMP); await taper(P3, 'peremption', per);
    await p.click(await cellule(P3, 'peremption')); await p.waitForTimeout(350); await p.keyboard.press('Tab'); await p.waitForTimeout(250); await p.keyboard.press('Escape');
    ok('Péremption relue puis quittée sans rien changer : conservée', (await lignesEcran()).find((y) => y.produitId === P3).peremption === perIso, (await lignesEcran()).find((y) => y.produitId === P3).peremption);
    const resume = await p.evaluate(() => Ext.ComponentQuery.query('#rugResume')[0].el.dom.textContent);
    ok('Résumé avant l\'enregistrement juste', /^6 UG sur 3 produit\(s\), dont 3 à ajouter au stock$/.test(resume), resume);
    if (process.env.CAPTURES) { await p.screenshot({ path: process.env.CAPTURES + '/rattrapage-ug-saisie.png' }); }
    const coupes = () => p.evaluate(() => [].filter.call(document.querySelectorAll('.rug-choix'), (x) => { const r = x.getBoundingClientRect(), t = x.closest('td').getBoundingClientRect(); return r.right > t.right || !r.width; }).length);
    ok('Les deux choix « À ajouter » et « Déjà comptées » s\'affichent en entier', await coupes() === 0 && await p.locator('.rug-choix').count() === 6, await coupes());
    const lot1 = lots('A', 0), corps = await p.evaluate(() => { const e = Ext.ComponentQuery.query('rattrapageug')[0]; return { blId: e.bon.get('id'), lignes: e.saisies().map((r) => ({ detailId: r.get('detailId'), ugVues: r.get('ug'), quantite: r.get('oubliees'), avecStock: e.avecStock(r), lot: r.get('lot'), peremption: r.get('peremption') })) }; });
    const lib = await confirmer('#rugEnregistrer');
    ok('Confirmation dans le bouton, avec le nombre d\'UG', /Confirmer : 6 UG/.test(lib), lib);
    ok('Message de fin affiché', /6 UG enregistrée\(s\) sur 3 produit/.test(await retour()), await retour());

    /* bilan */
    const apres = PRODUITS.map((x, i) => etat('A', i));
    const attendu = (e, n, stock, ap) => ap.stock === e.stock + stock && ap.ug === e.ug + n && ap.ugLigne === n && ap.recu === e.recu + n;
    ok('P1 : stock +2, UG +2, ligne du BL +2', attendu(avant[0], 2, 2, apres[0]), texte(avant[0]) + ' -> ' + texte(apres[0]));
    ok('P2 déjà comptées : stock inchangé, UG +3', attendu(avant[1], 3, 0, apres[1]), texte(avant[1]) + ' -> ' + texte(apres[1]));
    ok('P3 : stock +1, UG +1', attendu(avant[2], 1, 1, apres[2]), texte(avant[2]) + ' -> ' + texte(apres[2]));
    ok('P4 témoin : rien n\'a bougé', texte(avant[3]) === texte(apres[3]), texte(apres[3]));
    const pmp = (e, n, comptees) => Math.round((e.stock - (comptees ? n : 0)) * e.pmp / (e.stock + (comptees ? 0 : n)));
    ok('Prix moyens : UG à coût nul', apres[0].pmp === pmp(avant[0], 2) && apres[1].pmp === pmp(avant[1], 3, true) && apres[2].pmp === pmp(avant[2], 1), [0, 1, 2].map((i) => avant[i].pmp + '->' + apres[i].pmp).join(' '));
    const mv = lireListe(`SELECT CONCAT_WS('|', h.lg_FAMILLE_ID, h.typeMvt, h.qteMvt, h.qteDebut, h.qteFinale, h.lg_EMPLACEMENT_ID, u.str_LOGIN, h.mvtdate = CURDATE()) FROM hmvtproduit h JOIN t_ug_rattrapage r ON r.id = h.pkey JOIN t_user u ON u.lg_USER_ID = h.lg_USER_ID WHERE r.bl_id = '${BONS.A.id}'`).sort();
    ok('Un seul mouvement « UG rattrapée » par produit ajouté, aucun pour P2', mv.join(' ') === [[P1, 2, avant[0].stock], [P3, 1, avant[2].stock]].map(([f, n, s]) => [f, '15', n, s, s + n, 1, ENV_E2E.LOGIN, 1].join('|')).sort().join(' '), mv.join(' '));
    const c1 = lot1.split(':'); c1[2] = +c1[2] + 2; c1[3] = +c1[3] + 2; c1[4] = +c1[4] + 2;
    ok('P1 : le lot du BL porte les 2 UG', lots('A', 0) === c1.join(':'), lot1 + ' -> ' + lots('A', 0));
    ok('P3 : nouveau lot saisi, avec sa péremption', lots('A', 2).includes(`LUG${STAMP}:${perIso}:1:1:1:enable`), lots('A', 2));
    ok('Trace au journal : utilisateur, BL, quantité', q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE 'RATTRAPAGE UG Num BL : ${BONS.A.ref}%'`) === '3');

    /* rapprochement : les autres ecrans */
    l = await lignesEcran();
    ok('Écran relu : UG et stock = base', PRODUITS.every((x, i) => { const r = l.find((y) => y.produitId === x); return r.ug === apres[i].ugLigne && r.stock === apres[i].stock && r.stockUg === apres[i].ug && r.recu === BONS.A.qte[i]; }));
    const s = await suivi(P1);
    ok('Suivi mouvement article : l\'entrée compte les UG rattrapées', !!s && s.qtyEntree === BONS.A.qte[0] + BONS.B.qte[0] + 2 && s.currentStock === apres[0].stock, s ? JSON.stringify([s.qtyEntree, s.currentStock]) : 'absent');
    const jour = q('SELECT CURDATE()');
    const eclate = await api('GET', `produit/monitoringproduct?start=0&limit=50&dtStart=${jour}&dtEnd=${jour}&produitId=${P1}`);
    ok('Suivi par jour : même entrée', eclate.data.reduce((t, x) => t + (x.qtyEntree || 0), 0) === BONS.A.qte[0] + BONS.B.qte[0] + 2 && eclate.metaData.qtyEntree === BONS.A.qte[0] + BONS.B.qte[0] + 2 && eclate.data.every((x) => x.stockInit + x.qtyEntree === x.stockFinal && x.stockFinal === apres[0].stock), JSON.stringify(eclate.data).slice(0, 200));
    const ugs = await api('GET', 'produit/suivi-ug?start=0&limit=0&query=' + encodeURIComponent(l.find((y) => y.produitId === P2).cip));
    ok('Suivi des unités gratuites : P2 avec ses 3 UG', (ugs.data || []).some((x) => x.id === P2 && x.stockUg === 3), JSON.stringify(ugs.data || ugs).slice(0, 200));
    const ec = await api('GET', `etat-control-bon/list?start=0&limit=20&search=${BONS.A.ref}&grossisteId=&dtStart=${jour}&dtEnd=${jour}&dateType=UPDATED`);
    ok('État de contrôle des achats : 6 UG sur le BL, montant inchangé', JSON.stringify(ec).includes('Unité gratuite: (2)') && JSON.stringify(ec).includes('Unité gratuite: (3)') && (ec.data || [])[0].intHTTC === Number(q(`SELECT int_HTTC FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BONS.A.id}'`)), JSON.stringify(ec).slice(0, 200));
    const pdf = await p.evaluate(async (u) => { const r = await fetch(u); return { statut: r.status, url: r.url, type: r.headers.get('content-type'), corps: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null }; }, `../api/v1/editions/entree-stock/${BONS.A.id}?tri=alphabetique`);
    const fic = fichierEdition(pdf.corps && pdf.corps.url ? pdf.corps.url : pdf.url);
    const t = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', fic, '-'], { encoding: 'utf8' });
    ok('Fiche de réappro : les UG rattrapées y sont, le total du BL ne change pas', PRODUITS.every((x, i) => { const cip = l.find((y) => y.produitId === x).cip, li = t.split('\n').find((y) => y.includes(cip)); return li && (apres[i].ugLigne === 0 || new RegExp(BONS.A.qte[i] + '\\s*/\\s*' + BONS.A.qte[i] + '\\s+\\+?\\s*' + apres[i].ugLigne + '\\b').test(li)); }), t.split('\n').filter((y) => /\d+ ?\/ ?\d+/.test(y)).join(' || '));

    /* refus : rien ne bouge */
    const photo = () => PRODUITS.map((x, i) => texte(etat('A', i))).join(' ') + q(`SELECT COUNT(*) FROM t_ug_rattrapage WHERE bl_id IN (${IDS})`);
    const fige = photo();
    const rejoue = await api('POST', 'rattrapage-ug', corps);
    ok('Même envoi reçu deux fois : refusé', rejoue.success === false && /ont changé entre-temps/.test(rejoue.msg), rejoue.msg);
    const ligneA = (o) => ({ blId: BONS.A.id, lignes: [Object.assign({ detailId: det('A', 3), ugVues: 0, quantite: 1, avecStock: true, lot: '', peremption: '' }, o)] });
    for (const [nom, c, motif] of [['quantité 0', ligneA({ quantite: 0 }), 'entre 1 et'], ['quantité négative', ligneA({ quantite: -3 }), 'entre 1 et'], ['quantité à virgule', ligneA({ quantite: 1.5 }), 'entre 1 et'], ['quantité illisible', ligneA({ quantite: 'x' }), 'entre 1 et'],
      ['péremption passée', ligneA({ peremption: '2020-01-01' }), 'passée'], ['péremption illisible', ligneA({ peremption: '31/31' }), 'illisible'], ['ligne d\'un autre BL', ligneA({ detailId: det('B', 0) }), 'introuvable'],
      ['déjà comptées au-delà du stock', ligneA({ quantite: 9000, avecStock: false }), 'ne peut pas déjà contenir'], ['deux fois la même ligne', { blId: BONS.A.id, lignes: [ligneA({}).lignes[0], ligneA({}).lignes[0]] }, 'introuvable'],
      ['une bonne ligne et une mauvaise', { blId: BONS.A.id, lignes: [ligneA({}).lignes[0], { detailId: det('A', 0), ugVues: 0, quantite: 1, avecStock: true }] }, 'ont changé'], ['aucune ligne', { blId: BONS.A.id, lignes: [] }, 'au moins une'],
      ['déjà compté sans choix', { blId: BONS.B.id, lignes: [{ detailId: det('B', 1), ugVues: 0, quantite: 1, dejaComptees: dit(P2), comptages: 1 }] }, 'choisissez'],
      ['BL pas encore entré', { blId: BONS.C.id, lignes: [{ detailId: det('C', 0), ugVues: 0, quantite: 1, avecStock: true }] }, 'pas encore entré'], ['BL inconnu', { blId: 'rien', lignes: [] }, 'introuvable']]) {
      const r = await api('POST', 'rattrapage-ug', c);
      ok('Refus : ' + nom, r.success === false && r.statut === 200 && (r.msg || '').includes(motif), r.statut + ' ' + r.msg);
    }
    ok('Après tous les refus : rien n\'a bougé', photo() === fige, photo());

    /* 1280 x 600 : tout reste a l'ecran, Entree passe au produit suivant */
    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(800); await fermerAvis();
    const vus = await p.evaluate(() => ['#rugRecherche', '#rugChercher', '#rugEnregistrer', '#rugVider', '#rugRetour'].map((s) => { const e = Ext.ComponentQuery.query(s)[0].el.dom.getBoundingClientRect(); return s + (e.width > 0 && e.left >= 0 && e.right <= innerWidth && e.bottom <= innerHeight ? '' : ' COUPÉ'); }).concat((() => { const g = Ext.ComponentQuery.query('#rugLignes')[0], d = g.getView().el.dom; return ['défilement horizontal ' + (d.scrollWidth > d.clientWidth + 1 ? 'COUPÉ' : 'non'), 'produit ' + g.down('gridcolumn[dataIndex=nom]').getWidth()]; })()));
    ok('1280×600 : champs, boutons et colonnes visibles', !vus.join().includes('COUPÉ'), vus.join(', '));
    const ordre = (await lignesEcran()).map((r) => r.produitId);
    await p.click(await cellule(ordre[0], 'oubliees')); await p.waitForTimeout(350); await p.keyboard.type('1'); await p.keyboard.press('Enter'); await p.waitForTimeout(400); await p.keyboard.type('4'); await p.keyboard.press('Enter'); await p.waitForTimeout(400); await p.keyboard.press('Escape');
    const cl = await lignesEcran();
    ok('Au clavier : Entrée passe au produit suivant', cl[0].oubliees === 1 && cl[1].oubliees === 4 && !cl[2].oubliees, cl.map((r) => r.oubliees).join(','));
    if (process.env.CAPTURES) { await p.screenshot({ path: process.env.CAPTURES + '/rattrapage-ug-1280.png' }); }
    ok('1280×600 : les deux choix en entier', await coupes() === 0, await coupes());
    await chercher(BONS.B.ref);
    ok('Saisie en cours : une autre recherche ne l\'efface pas, l\'écran le dit', /Saisie non enregistrée/.test(await retour()) && (await lignesEcran())[1].oubliees === 4, await retour());
    await cliquer(p, '#rugVider');
    ok('« Vider la saisie » : plus rien à enregistrer', await p.evaluate(() => Ext.ComponentQuery.query('#rugEnregistrer')[0].isDisabled()));
    await p.setViewportSize({ width: 1600, height: 950 }); await p.waitForTimeout(500);

    /* retour fournisseur de toute la ligne P1, UG comprises */
    const MOTIF = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1');
    const n1 = BONS.A.qte[0] + 2;
    const cr = await api('POST', 'retourfournisseur/new', { blId: BONS.A.id, lgBONLIVRAISONID: BONS.A.ref, strCOMMENTAIRE: 'E2E-RUG', items: [{ produitId: P1, lgMOTIFRETOUR: MOTIF, intNUMBERRETURN: n1 }] });
    const vr = cr.data ? await api('POST', 'produit/validerretourfour', { ref: cr.data.lgRETOURFRSID }) : cr;
    ok('Retour fournisseur : les UG rattrapées peuvent repartir avec le BL', vr.success === true && etat('A', 0).stock === apres[0].stock - n1, JSON.stringify([cr, vr]).slice(0, 300));

    /* historique et annulations */
    await p.evaluate(() => { const t = Ext.ComponentQuery.query('#rugOnglets')[0]; document.getElementById(t.tabBar.items.getAt(1).id).setAttribute('data-e2e', 'histo'); });
    await p.click('[data-e2e=histo]'); await p.waitForTimeout(400); await chercher(BONS.A.ref);
    const h = await p.evaluate(() => Ext.ComponentQuery.query('rattrapageug')[0].faits.getRange().map((r) => r.data));
    ok('Historique : trois lignes, avant et après = base', h.length === 3 && [0, 1, 2].every((i) => { const r = h.find((y) => y.cip === l.find((z) => z.produitId === PRODUITS[i]).cip); return r && r.stockAvant === avant[i].stock && r.stockApres === apres[i].stock && r.ugAvant === 0 && r.ugApres === apres[i].ug && r.auteur && r.refBl === BONS.A.ref; }), JSON.stringify(h.map((r) => [r.cip, r.quantite, r.stockAvant, r.stockApres, r.ugApres])));
    if (process.env.CAPTURES) { await p.screenshot({ path: process.env.CAPTURES + '/rattrapage-ug-historique.png' }); }
    const annuler = async (i) => { const cip = l.find((z) => z.produitId === PRODUITS[i]).cip;
      await p.locator('.x-grid-row').filter({ visible: true }).filter({ hasText: cip }).first().click(); await p.waitForTimeout(200); await confirmer('#rugAnnuler'); await p.waitForTimeout(300); await pret(); return retour(); };
    let m = await annuler(0);
    ok('Annulation refusée : ces boîtes sont en retour fournisseur', /retour fournisseur|ne contient plus/.test(m) && etat('A', 0).ugLigne === 2, m);
    m = await annuler(1);
    ok('P2 : annulé, stock inchangé, UG, ligne et prix moyen rendus', /Rattrapage annulé : 3 UG/.test(m) && texte(etat('A', 1)) === texte(avant[1]), m + ' ' + texte(etat('A', 1)));
    m = await annuler(2);
    ok('P3 : annulé, tout revient, lot hors service', /annulé : 1 UG/.test(m) && texte(etat('A', 2)) === texte(avant[2]) && lots('A', 2).includes(`LUG${STAMP}:${perIso}:0:0:0:delete`), m + ' ' + texte(etat('A', 2)) + ' ' + lots('A', 2));
    const id3 = h.find((y) => y.cip === l.find((z) => z.produitId === P3).cip).id;
    const deux = await api('POST', 'rattrapage-ug/' + id3 + '/annuler', {});
    ok('Annuler deux fois : refusé', deux.success === false && /déjà annulé/.test(deux.msg), deux.msg);
    const s3b = await suivi(P3);
    ok('Suivi de P3 : rattrapage et annulation se compensent', s3b.qtyEntree === BONS.A.qte[2] + BONS.B.qte[2], JSON.stringify([s3b.qtyEntree]));

    /* ajustement negatif de P4 depuis l'entree ; comptage arrive pendant la saisie */
    const s4 = etat('B', 3).stock;
    mouvement('07', P4, s4, s4 - 1, 1);
    exec(`UPDATE t_famille_stock SET int_NUMBER = int_NUMBER - 1, int_NUMBER_AVAILABLE = int_NUMBER_AVAILABLE - 1 WHERE lg_FAMILLE_ID = '${P4}'`);
    const vu4 = (await api('GET', `rattrapage-ug/bons/${BONS.B.id}/lignes`)).data.find((x) => x.produitId === P4).dejaComptees;
    ok('Ajustement négatif depuis l\'entrée : signalé', /^Ajustement de -1 le /.test(vu4), vu4);
    const tard = await api('POST', 'rattrapage-ug', { blId: BONS.B.id, lignes: [{ detailId: det('B', 3), ugVues: 0, quantite: 5, avecStock: true, dejaComptees: '', lot: '', peremption: '' }] });
    ok('Comptage arrivé pendant la saisie : refusé, à revoir', tard.success === false && /n'était pas affiché/.test(tard.msg), tard.msg || JSON.stringify(tard));
    /* deuxieme ajustement identique, le meme jour : le texte ne change pas, le nombre si */
    exec(`INSERT INTO hmvtproduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)`
      + ` SELECT UUID(), 1, NOW(), CURDATE(), '${PFX}M2${P4}', 0, 0, ${s4 - 1}, ${s4 - 2}, 1, 0, '1', '${P4}', lg_USER_ID, '07', 0 FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'; UPDATE t_famille_stock SET int_NUMBER = int_NUMBER - 1, int_NUMBER_AVAILABLE = int_NUMBER_AVAILABLE - 1 WHERE lg_FAMILLE_ID = '${P4}'`);
    const encore = await api('POST', 'rattrapage-ug', { blId: BONS.B.id, lignes: [{ detailId: det('B', 3), ugVues: 0, quantite: 5, avecStock: true, dejaComptees: vu4, comptages: 1, lot: '', peremption: '' }] });
    ok('Second ajustement identique pendant la saisie : refusé, à revoir', encore.success === false && /n'était pas affiché/.test(encore.msg), encore.msg || JSON.stringify(encore));
    /* BL d'un autre emplacement */
    const auteur = q(`SELECT lg_USER_ID FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BONS.B.id}'`);
    exec(`CREATE TEMPORARY TABLE zz1 AS SELECT * FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '1'; UPDATE zz1 SET lg_EMPLACEMENT_ID = '${PFX}EMP'; INSERT INTO t_emplacement SELECT * FROM zz1;`
      + `CREATE TEMPORARY TABLE zz2 AS SELECT * FROM t_user WHERE lg_USER_ID = '${auteur}'; UPDATE zz2 SET lg_USER_ID = '${PFX}USR', str_LOGIN = '${PFX}usr', str_PASSWORD = 'inutilisable', str_STATUT = 'delete', lg_EMPLACEMENT_ID = '${PFX}EMP'; INSERT INTO t_user SELECT * FROM zz2;`
      + `UPDATE t_bon_livraison SET lg_USER_ID = '${PFX}USR' WHERE lg_BON_LIVRAISON_ID = '${BONS.B.id}'`);
    const lu = await api('GET', `rattrapage-ug/bons/${BONS.B.id}/lignes`), ecrit = await api('POST', 'rattrapage-ug', { blId: BONS.B.id, lignes: [{ detailId: det('B', 0), ugVues: 0, quantite: 1, avecStock: true, lot: '', peremption: '' }] });
    exec(`UPDATE t_bon_livraison SET lg_USER_ID = '${auteur}' WHERE lg_BON_LIVRAISON_ID = '${BONS.B.id}'`);
    ok('BL d\'un autre emplacement : ni lu ni modifié', lu.success === false && ecrit.success === false && /autre emplacement/.test(ecrit.msg), JSON.stringify([lu.msg, ecrit]));

    /* UG deja vendues */
    const rb = await api('POST', 'rattrapage-ug', { blId: BONS.B.id, lignes: [0, 3].map((i) => ({ detailId: det('B', i), ugVues: 0, quantite: 5, avecStock: true, dejaComptees: i === 3 ? vu4 : '', comptages: i === 3 ? 2 : 0, lot: '', peremption: '' })) });
    const idb = q(`SELECT id FROM t_ug_rattrapage WHERE detail_id = '${det('B', 3)}'`);
    exec(`UPDATE t_famille_stock SET int_UG = 2 WHERE lg_FAMILLE_ID = '${P4}'`);
    const dv = await api('POST', 'rattrapage-ug/' + idb + '/annuler', {});
    ok('Annulation refusée quand des UG ont été vendues', rb.success && dv.success === false && /il ne reste que 2 UG/.test(dv.msg), dv.msg);

    /* annulation complete du BL B : les UG rattrapees ressortent avec lui, une seule fois */
    const av = [0, 1, 2, 3].map((i) => etat('B', i).stock), ugAv = [0, 1, 2, 3].map((i) => etat('B', i).ug), ugL = [0, 1, 2, 3].map((i) => etat('B', i).ugLigne);
    const full = await api('PUT', 'retourfournisseur/full-bl/' + BONS.B.id, { lgMOTIFRETOUR: MOTIF });
    const ap = [0, 1, 2, 3].map((i) => etat('B', i).stock);
    ok('BL annulé en entier : reçu + UG rattrapées ressortent', [0, 1, 2, 3].every((i) => av[i] - ap[i] === BONS.B.qte[i] + (i === 0 || i === 3 ? 5 : 0)), JSON.stringify([full.success, av, ap]));
    const ugAp = [0, 1, 2, 3].map((i) => etat('B', i).ug);
    ok('BL annulé en entier : ses UG quittent aussi le stock UG', ugAv[0] >= 5 && ugAv[3] === 2 && ugAp.every((u, i) => u === Math.max(0, ugAv[i] - ugL[i])), JSON.stringify([ugAv, ugL, ugAp]));
    const apresBl = await api('POST', 'rattrapage-ug/' + idb + '/annuler', {});
    ok('Rattrapage d\'un BL annulé : ne s\'annule plus', apresBl.success === false && /BL a été annulé/.test(apresBl.msg), apresBl.msg);

    /* droit */
    exec("CREATE TABLE IF NOT EXISTS e2e_rug_droits AS SELECT * FROM t_role_privelege WHERE 1 = 0; INSERT INTO e2e_rug_droits SELECT rp.* FROM t_role_privelege rp JOIN t_privilege x ON x.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE x.str_NAME = '" + DROIT + "' AND rp.lg_ROLE_ID IN (SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.str_LOGIN = '" + ENV_E2E.LOGIN + "'); DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN (SELECT lg_ROLE_PRIVILEGE FROM e2e_rug_droits);");
    const c2 = await b.newContext(), p2 = await c2.newPage();
    await connexion(p2, ENV_E2E.LOGIN, 'e2etest');
    const sans = await p2.evaluate(async (bl) => { const f = async (m, u) => (await fetch('../api/v1/rattrapage-ug' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: m === 'POST' ? '{}' : undefined })).status; let menu = false;
      Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { menu = menu || n.get('id') === 'rattrapageug'; });
      return [menu, await f('GET', '/bons'), await f('GET', '/bons/' + bl + '/lignes'), await f('GET', '/historique'), await f('POST', ''), await f('POST', '/x/annuler')]; }, BONS.A.id);
    ok('Sans le droit : menu absent, toutes les routes refusées (403)', sans.join() === 'false,403,403,403,403,403', sans.join());
    await c2.close();
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Déroulé sans exception', false, x.stack);
    if (process.env.CAPTURES) { await p.screenshot({ path: process.env.CAPTURES + '/rattrapage-ug-erreur.png' }).catch(() => {}); }
  } finally {
    await b.close();
    if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e2e_rug_droits'") === '1') { exec('INSERT IGNORE INTO t_role_privelege SELECT * FROM e2e_rug_droits; DROP TABLE e2e_rug_droits;'); }
    remettre();
    q("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE 'ZZE2E-RUG-%'");
    ok('Données d\'essai retirées', q(`SELECT (SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID LIKE '${PFX}%') + (SELECT COUNT(*) FROM t_lot WHERE str_REF_LIVRAISON LIKE 'E2ERUG${STAMP}%') + (SELECT COUNT(*) FROM t_ug_rattrapage WHERE bl_id LIKE '${PFX}%') + (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'e2e\\_rug\\_%')`) === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
