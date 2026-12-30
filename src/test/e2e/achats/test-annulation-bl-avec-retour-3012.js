/* UN BL DONT DES BOITES SONT EN RETOUR FOURNISSEUR NE S'ANNULE PLUS EN ENTIER (demande du 30/12).
 * L'annulation (« RETOUR COMPLET DU BL », Etat de contrôle Achats) ressort toute la quantite recue : les boites deja
 * retournees sortaient deux fois du stock. Par l'ecran, sur six bons d'essai entres en stock :
 *  C1 retour partiel valide : refus (ecran deja ouvert, liste relue, appel direct), icone palie avec la raison ;
 *  C2 retour en saisie : annulation permise ;  C3 retour en attente : refus, puis permis une fois le retour refuse ;
 *  C4 retour valide puis annule : permis ;     C5, C6 validation et annulation en meme temps (les deux ordres) : une seule passe.
 * Bilan apres chaque cas : stock, mouvements, ligne de caisse, contre-passation, statut du bon. Tout est retire a la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync, spawn } = require('child_process');
const { connexion, ouvrirMenu, cliquer, choisir, saisir, texteMessage, repondre } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-e', s], { encoding: 'utf8' });
const liste = (a) => a.map((x) => "'" + x + "'").join(',');

const PFX = 'E2E-ABR-';
const STAMP = String(Date.now()).slice(-6);
const num = (k) => 'E2EABR' + STAMP + k;
/* bons : quantites recues [P1, P2] */
const BONS = { C1: { qte: [4, 5] }, C2: { qte: [3, 2] }, C3: { qte: [2, 6] }, C4: { qte: [5, 3] }, C5: { qte: [3, 4] }, C6: { qte: [4, 2] } };
Object.keys(BONS).forEach((k) => { BONS[k].ref = num(k); });
Object.keys(BONS).forEach((k) => { BONS[k].id = PFX + k; BONS[k].ord = PFX + 'O' + k; });
const debut = q('SELECT NOW()');

/* produits : stock rayon modeste, une seule ligne de stock (emplacement 1), ni reserve ni date de peremption exigee */
const PRODUITS = q("SELECT GROUP_CONCAT(x.id ORDER BY x.id SEPARATOR ',') FROM (SELECT f.lg_FAMILLE_ID id FROM t_famille f"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_RESERVE, 0) = 0 AND IFNULL(f.bool_CHECKEXPIRATIONDATE, 0) = 0"
  + " AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND f.int_PRICE > 0 AND f.int_PAF > 0 AND f.int_CIP <> ''"
  + " AND s.int_NUMBER_AVAILABLE BETWEEN 1 AND 40 AND f.lg_GROSSISTE_ID IS NOT NULL"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM hmvtproduit h WHERE h.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND h.mvtdate >= CURDATE() - INTERVAL 2 DAY)"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 2 OFFSET 11) x").split(',');
const [P1, P2] = PRODUITS;
const G = P1 ? q(`SELECT lg_GROSSISTE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${P1}'`) : '';
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste', 't_suggestion_order_details'];
const stock = (p) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${p}' AND lg_EMPLACEMENT_ID = '1'`));
const details = (k) => [BONS[k].id + '-1', BONS[k].id + '-2'];
const tousDetails = () => [].concat(...Object.keys(BONS).map(details));
const tousBons = () => Object.keys(BONS).map((k) => BONS[k].id);
const contrePassations = (k) => q(`SELECT IFNULL(GROUP_CONCAT(lg_BON_LIVRAISON_ID), '') FROM t_bon_livraison WHERE lg_ORDER_ID = '${BONS[k].ord}'`
  + ` AND lg_BON_LIVRAISON_ID <> '${BONS[k].id}'`).split(',').filter(Boolean);
const retours = () => q(`SELECT IFNULL(GROUP_CONCAT(lg_RETOUR_FRS_ID), '') FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN (${liste(tousBons())})`).split(',').filter(Boolean);

function sauver() {
  SAUVE.forEach((t) => exec(`DROP TABLE IF EXISTS e2e_abr_${t}; CREATE TABLE e2e_abr_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${liste(PRODUITS)});`));
}
function remettre() {
  if (!P1) { return; }
  const ret = retours();
  const cp = [].concat(...Object.keys(BONS).map(contrePassations));
  const cpDet = cp.length ? q(`SELECT IFNULL(GROUP_CONCAT(lg_BON_LIVRAISON_DETAIL), '') FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${liste(cp)})`).split(',').filter(Boolean) : [];
  const retDet = ret.length ? q(`SELECT IFNULL(GROUP_CONCAT(lg_RETOUR_FRS_DETAIL), '') FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${liste(ret)})`).split(',').filter(Boolean) : [];
  const refsRetour = ret.length ? q(`SELECT IFNULL(GROUP_CONCAT(str_REF_RETOUR_FRS), '') FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${liste(ret)})`).split(',').filter(Boolean) : [];
  exec(refsRetour.map((x) => `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${x}%';`).join('') || 'SELECT 1');
  const cles = tousDetails().concat(retDet, retDet.map((x) => 'ANNUL-' + x), ['-']);
  const entites = tousBons().concat(ret, cp, ['-']);
  const refs = liste(Object.keys(BONS).map((k) => BONS[k].ref));
  exec(`DELETE FROM hmvtproduit WHERE pkey IN (${liste(cles)});`
    + `DELETE FROM mvttransaction WHERE pkey IN (${liste(entites)});`
    + `DELETE FROM notification WHERE entity_ref IN (${liste(entites)});`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND (str_DESCRIPTION LIKE '%E2EABR${STAMP}%' OR str_TABLE_CONCERN IN (${liste(entites)}));`
    + (retDet.length ? `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_DETAIL IN (${liste(retDet)});` : '')
    + (ret.length ? `DELETE FROM t_annulation_stock WHERE operation_id IN (${liste(ret)});DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${liste(ret)});` : '')
    + (ret.length ? `DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${liste(ret)});` : '')
    + `DELETE FROM t_etiquette WHERE lg_FAMILLE_ID IN (${liste(PRODUITS)}) AND dt_CREATED >= '${debut}';`
    + `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON IN (${refs});`
    + `DELETE FROM t_lot WHERE str_REF_LIVRAISON IN (${refs});`
    + (cpDet.length ? `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL IN (${liste(cpDet)});` : '')
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${liste(tousBons())});`
    + (cp.length ? `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${liste(cp)});` : '')
    + `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${liste(tousBons())});`
    + `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${liste(Object.keys(BONS).map((k) => BONS[k].ord))});`
    + `DELETE FROM t_order WHERE lg_ORDER_ID IN (${liste(Object.keys(BONS).map((k) => BONS[k].ord))});`);
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e2e_abr_t_famille'") === '1') {
    /* suggestions : lignes creees pendant le test retirees, lignes d'avant remises */
    exec(`DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (${liste(PRODUITS)}) AND lg_SUGGESTION_ORDER_DETAILS_ID NOT IN (SELECT lg_SUGGESTION_ORDER_DETAILS_ID FROM e2e_abr_t_suggestion_order_details);`
      + `DELETE s FROM t_suggestion_order s WHERE s.dt_CREATED >= '${debut}' AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = s.lg_SUGGESTION_ORDER_ID);`);
    SAUVE.forEach((t) => {
      const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
      exec(`INSERT INTO ${t} SELECT * FROM e2e_abr_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE e2e_abr_${t};`);
    });
  }
}

/* commande et bon « a receptionner », comme apres « Passer la commande » puis la creation du BL */
function poserBon(k) {
  const b = BONS[k];
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${b.ord}', '${b.ref}', 2, '${G}', u.lg_USER_ID, 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` SELECT '${b.id}', '${b.ref}', CURDATE(), SUM(f.int_PAF * CASE f.lg_FAMILLE_ID WHEN '${P1}' THEN ${b.qte[0]} ELSE ${b.qte[1]} END), 0,`
    + ` SUM(f.int_PAF * CASE f.lg_FAMILLE_ID WHEN '${P1}' THEN ${b.qte[0]} ELSE ${b.qte[1]} END), '${b.ord}', 'enable', NOW(), NOW(), MAX(u.lg_USER_ID)`
    + ` FROM t_famille f, t_user u WHERE f.lg_FAMILLE_ID IN ('${P1}', '${P2}') AND u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + [P1, P2].map((p, i) => `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)`
      + ` SELECT '${details(k)[i]}', '${G}', f.lg_FAMILLE_ID, '${b.id}', ${b.qte[i]}, 0, 0, f.int_PRICE, f.int_PRICE, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable', NOW(), NOW(), 0, 0, s.int_NUMBER_AVAILABLE`
      + ` FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.lg_FAMILLE_ID = '${p}';`).join(''));
}

/* mouvements du produit poses par ce test (lignes des bons et des retours), dans l'ordre */
function mouvements(p) {
  const ret = retours();
  const retDet = ret.length ? q(`SELECT IFNULL(GROUP_CONCAT(lg_RETOUR_FRS_DETAIL), '') FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${liste(ret)})`).split(',').filter(Boolean) : [];
  const l = q(`SELECT CONCAT_WS('|', typeMvt, qteMvt, qteDebut, qteFinale, pkey, lg_EMPLACEMENT_ID) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${p}'`
    + ` AND pkey IN (${liste(tousDetails().concat(retDet, retDet.map((x) => 'ANNUL-' + x), ['-']))}) ORDER BY createdAt`);
  return l ? l.split('\n').map((x) => { const [type, qte, deb, fin, pkey, empl] = x.split('|'); return { type, qte: +qte, deb: +deb, fin: +fin, pkey, empl }; }) : [];
}

(async () => {
  remettre();
  q("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE 'ZZE2E-ABR-%'"); /* passage precedent interrompu */
  ok('Précondition : deux produits sans mouvement récent, avec grossiste', !!P1 && !!P2 && !!G, PRODUITS.join(', '));
  if (!P1 || !P2) { process.exit(1); }
  sauver();
  const S0 = [stock(P1), stock(P2)];
  const attendu = S0.slice();
  const b = await ENV_E2E.lancer(chromium);
  /* droits du compte d'essai manquants sur la copie d'une officine : poses sous la marque du test, retires a la fin */
  const DROITS = ['ACTION_RETURN_FULL_BL', 'P_VALIDER_RETOUR_FRS', 'P_SM_RETOUR_FRS', 'P_ANNULER_RETOUR_FRS'];
  exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, str_CREATED_BY)
     SELECT CONCAT('ZZE2E-ABR-', LEFT(MD5(CONCAT(ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID)), 20)), ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), 'e2e'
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

  /* « Etat de contrôle Achats » : recherche du bon, puis ce que montre l'icone d'annulation de sa ligne */
  const FEN = 'window[title=RETOUR COMPLET DE BON DE LIVRAISON]';
  const chercher = async (k) => {
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Etat de contrôle Achats');
    await fermerAvis();
    await attendreListe('etatscontrolemanager');
    await saisir(p, 'etatscontrolemanager #rechecher', BONS[k].ref);
    await cliquer(p, 'etatscontrolemanager button[text=Rechercher]');
    await p.waitForTimeout(800);
    await attendreListe('etatscontrolemanager');
    return icone(k);
  };
  const icone = (k) => p.evaluate((id) => {
    const g = Ext.ComponentQuery.query('etatscontrolemanager').filter((v) => v.isVisible(true))[0], i = g.getStore().findExact('lgBONLIVRAISONID', id);
    if (i < 0) { return { absent: true }; }
    const img = [...g.getView().getNode(i).querySelectorAll('img')].filter((x) => x.offsetWidth && /RETOUR COMPLET DU BL|ne peut pas être annulé/.test(x.getAttribute('data-qtip') || ''));
    if (!img.length) { return { visible: false, droit: g.getStore().getAt(i).get('returnFullBl'), icones: [...g.getView().getNode(i).querySelectorAll('img')].map((x) => x.getAttribute('src').split('/').pop() + ':' + x.offsetWidth).join(' ') }; }
    img[0].id = 'e2e-abr-' + id;
    return { visible: true, texte: img[0].getAttribute('data-qtip') || '', opacite: Number(getComputedStyle(img[0]).opacity) };
  }, BONS[k].id);
  const fenetre = () => p.evaluate((f) => Ext.ComponentQuery.query(f).some((w) => w.isVisible()), FEN);
  /* clic sur l'icone deja a l'ecran, motif, « Enregistrer » ; rend le message affiche, s'il y en a un */
  const annuler = async (k) => {
    await p.click('#e2e-abr-' + BONS[k].id);
    await p.waitForFunction((f) => Ext.ComponentQuery.query(f).some((w) => w.isVisible()), FEN, { timeout: 20000 });
    await choisir(p, FEN + ' combobox', 0);
    await cliquer(p, FEN + ' button[text=Enregistrer]');
    const fin = Date.now() + 60000;
    let t = '';
    while (Date.now() < fin) {
      t = await texteMessage(p);
      if (/patienter/i.test(t)) { t = ''; } else if (t || !(await fenetre())) { break; }
      await p.waitForTimeout(250);
    }
    if (t) { await repondre(p, 'ok').catch(() => {}); }
    if (await fenetre()) { await cliquer(p, FEN + ' button[text=Annuler]'); }
    await p.waitForTimeout(500);
    return t;
  };
  const api = (methode, url, corps) => p.evaluate(async ([m, u, c]) => {
    const r = await fetch('../api/v1/' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });
    return r.json().catch(() => ({ success: false, statut: r.status }));
  }, [methode, url, corps]);
  const MOTIF = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1');
  /* retour partiel du premier produit ; fin : 'saisie', 'attente' ou 'valide' */
  const retourner = async (k, n, fin) => {
    const c = await api('POST', 'retourfournisseur/new', { blId: BONS[k].id, lgBONLIVRAISONID: BONS[k].ref, strCOMMENTAIRE: 'E2E-ABR', items: [{ produitId: P1, lgMOTIFRETOUR: MOTIF, intNUMBERRETURN: n }] });
    const id = c.data && c.data.lgRETOURFRSID;
    let v = { success: !!id };
    if (id && fin === 'attente') { v = await api('POST', 'retourfournisseur/mettre-en-attente', { ref: id }); }
    if (id && fin === 'valide') { v = await api('POST', 'produit/validerretourfour', { ref: id }); if (v.success) { attendu[0] -= n; } }
    if (!v.success) { throw new Error('retour ' + k + ' : ' + JSON.stringify([c, v]).slice(0, 400)); }
    return id;
  };
  const etat = (k) => q(`SELECT CONCAT_WS('|', b.str_STATUT, (SELECT COUNT(*) FROM mvttransaction m WHERE m.pkey = b.lg_BON_LIVRAISON_ID),`
    + ` (SELECT COUNT(*) FROM t_retour_fournisseur r WHERE r.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID AND r.str_STATUT = 'enable'),`
    + ` (SELECT COUNT(*) FROM t_lot l WHERE l.str_REF_LIVRAISON = b.str_REF_LIVRAISON AND l.str_STATUT = 'delete')) FROM t_bon_livraison b WHERE b.lg_BON_LIVRAISON_ID = '${BONS[k].id}'`)
    + '|' + contrePassations(k).length;
  const stockJuste = (n) => { const st = [stock(P1), stock(P2)]; ok(n, st[0] === attendu[0] && st[1] === attendu[1], 'attendu ' + attendu.join('/') + ', base ' + st.join('/')); };
  const poser = async (k) => {
    poserBon(k);
    const e = await entrer(k);
    if (e) { throw new Error('entrée en stock ' + k + ' : ' + e); }
    BONS[k].qte.forEach((n, i) => { attendu[i] += n; });
  };
  const complet = (k) => { BONS[k].qte.forEach((n, i) => { attendu[i] -= n; }); };
  /* apres un refus : rien n'a bouge, le BL reste entre en stock avec sa ligne de caisse */
  const intact = (n, k, retours1) => { stockJuste(n + ' : stock inchangé'); const x = etat(k); ok(n + ' : BL toujours entré, caisse gardée, aucune contre-passation', x === `is_Closed|1|${retours1}|0|0`, x); };

  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* rapprochement sur les vrais BL des 60 derniers jours : bloque a l'ecran = BL entre qui a un retour engage en base */
    const du = q('SELECT CURDATE() - INTERVAL 60 DAY'), au = q('SELECT CURDATE()');
    const reels = await p.evaluate(async ([d, f]) => (await fetch(`../api/v1/etat-control-bon/list?start=0&limit=5000&search=&grossisteId=&dtStart=${d}&dtEnd=${f}&dateType=UPDATED&lignes=0`)).json(), [du, au]);
    const lus = (reels.data || []).filter((x) => x.strSTATUT === 'is_Closed' && x.intHTTC > 0), idsLus = lus.map((x) => x.lgBONLIVRAISONID);
    const avecRetour = new Set(idsLus.length ? q(`SELECT DISTINCT IFNULL(x.lg_BON_LIVRAISON_ID, r.lg_BON_LIVRAISON_ID) FROM t_retour_fournisseur r JOIN t_retour_fournisseur_detail d ON d.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID`
      + ` LEFT JOIN t_bon_livraison_detail x ON x.lg_BON_LIVRAISON_DETAIL = d.bonLivraisonDetail_id WHERE r.str_STATUT IN ('enable', 'is_Waiting') AND IFNULL(r.bool_SANS_SORTIE_STOCK, 0) = 0 AND d.int_NUMBER_RETURN > 0`).split('\n') : []);
    const ecarts = lus.filter((x) => avecRetour.has(x.lgBONLIVRAISONID) !== !!x.refusAnnulation || !!x.refusAnnulation === !!x.returnFullBl).map((x) => x.strREFLIVRAISON);
    ok('Vrais BL des 60 derniers jours : annulation bloquée si et seulement si un retour existe en base', lus.length > 0 && !ecarts.length,
      lus.length + ' BL lus, ' + lus.filter((x) => x.refusAnnulation).length + ' bloqués, écarts : ' + ecarts.slice(0, 5).join());

    /* C1 : retour partiel valide (2 boites sur 4) */
    await poser('C1');
    let i = await chercher('C1');
    ok('C1 sans retour : icône d\'annulation active', i.visible && i.texte === 'RETOUR COMPLET DU BL' && i.opacite === 1, JSON.stringify(i));
    /* ecran reste ouvert pendant qu'un autre poste valide le retour : l'icone est encore active */
    const r1 = await retourner('C1', 2, 'valide');
    const ref1 = q(`SELECT str_REF_RETOUR_FRS FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${r1}'`);
    let t = await annuler('C1');
    ok('C1, écran ouvert avant le retour : annulation refusée, message qui dit pourquoi et nomme le retour', /ne peut pas être annulé/.test(t) && /2 boîte\(s\) déjà retournée/.test(t) && t.includes(ref1), t || 'aucun message : annulé');
    intact('C1 refusé', 'C1', 1);
    i = await chercher('C1');
    ok('C1, liste relue : icône pâlie, raison dans l\'infobulle', i.visible && i.opacite < 0.6 && /2 boîte\(s\) déjà retournée/.test(i.texte) && i.texte.includes(ref1), JSON.stringify(i));
    if (i.visible && q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BONS.C1.id}'`) === 'is_Closed') {
      await p.hover('#e2e-abr-' + BONS.C1.id);
      const bulle = await p.waitForFunction(() => { const e = [...document.querySelectorAll('.x-tip')].find((x) => x.offsetWidth && /ne peut pas être annulé/.test(x.textContent)); if (!e) { return false; }
        const c = e.getBoundingClientRect(); return { texte: e.textContent.trim(), entier: c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight }; }, null, { timeout: 8000 }).then((h) => h.jsonValue()).catch(() => ({}));
      ok('C1 : au survol, la raison s\'affiche en entier', bulle.texte === i.texte && bulle.entier, JSON.stringify(bulle));
      if (process.env.CAPTURES) { await p.screenshot({ path: process.env.CAPTURES + '/annulation-bl-infobulle.png' }); }
      await p.click('#e2e-abr-' + BONS.C1.id);
      await p.waitForTimeout(700);
      const avis = await p.evaluate(() => [...document.querySelectorAll('.prestige-toast')].map((x) => x.textContent).join(' '));
      ok('C1 : le clic explique le refus, sans ouvrir la fenêtre d\'annulation', /ne peut pas être annulé/.test(avis) && !(await fenetre()), avis);
      if (process.env.CAPTURES) { await p.screenshot({ path: process.env.CAPTURES + '/annulation-bl-bloquee.png' }); }
      /* relu dans les autres lectures du meme etat */
      const l = await api('PUT', 'retourfournisseur/full-bl/' + BONS.C1.id, { lgMOTIFRETOUR: MOTIF });
      ok('C1 : appel direct (mobile) refusé avec le même message', l.success === false && l.msg === i.texte, JSON.stringify(l));
      const autre = await api('PUT', 'retourfournisseur/full-bl/' + BONS.C1.id.toLowerCase(), { lgMOTIFRETOUR: MOTIF });
      ok('C1 : identifiant envoyé en minuscules : refusé aussi, pour la même raison', autre.success === false && autre.msg === i.texte, JSON.stringify(autre));
      const jour = q('SELECT CURDATE()');
      const g = await p.evaluate(async ([u]) => (await fetch(u)).json(), [`../api/v1/grossistes/${G}/etat-controle-achat?datedebut=${jour}&datefin=${jour}&search_value=${BONS.C1.ref}&start=0&limit=20`]).catch(() => null);
      const lg = g && (g.results || []).find((x) => x.lg_BON_LIVRAISON_ID === BONS.C1.id);
      ok('C1 : l\'état de contrôle du grossiste ne propose plus l\'annulation', !!lg && lg.RETURN_FULL_BL === false, JSON.stringify(lg || g));
      intact('C1 après les trois essais', 'C1', 1);
    }

    /* C2 : retour seulement en saisie : n'engage rien, l'annulation reste permise */
    await poser('C2');
    await retourner('C2', 1, 'saisie');
    i = await chercher('C2');
    ok('C2, retour en saisie : icône active', i.visible && i.texte === 'RETOUR COMPLET DU BL', JSON.stringify(i));
    t = await annuler('C2'); complet('C2');
    ok('C2 : annulation enregistrée sans message', !t && /^delete\|0\|1\|\d+\|1$/.test(etat('C2')), t || etat('C2'));
    stockJuste('C2 annulé : tout le bon ressort une fois');

    /* C3 : retour en attente de validation, puis refuse */
    await poser('C3');
    const r3 = await retourner('C3', 1, 'attente');
    i = await chercher('C3');
    ok('C3, retour en attente : icône pâlie, « en attente de validation »', i.visible && i.opacite < 0.6 && /1 boîte\(s\) sur un retour en attente/.test(i.texte), JSON.stringify(i));
    const d3 = await api('PUT', 'retourfournisseur/full-bl/' + BONS.C3.id, { lgMOTIFRETOUR: MOTIF });
    ok('C3 : annulation refusée tant que le retour attend', d3.success === false && /en attente de validation/.test(d3.msg || ''), JSON.stringify(d3));
    intact('C3 refusé', 'C3', 0);
    const rf = await api('POST', 'retourfournisseur/refuser/' + r3, { motif: 'E2E' });
    i = await chercher('C3');
    ok('C3, retour refusé : l\'annulation redevient possible', rf.success && i.visible && i.texte === 'RETOUR COMPLET DU BL', JSON.stringify([rf, i]));
    if (i.texte === 'RETOUR COMPLET DU BL') {
      t = await annuler('C3'); complet('C3');
      ok('C3 : annulation enregistrée', !t && etat('C3').startsWith('delete|0|1|'), t || etat('C3'));
      stockJuste('C3 annulé : tout le bon ressort une fois');
    }

    /* C4 : retour valide puis annule (stock rendu) */
    await poser('C4');
    const r4 = await retourner('C4', 3, 'valide');
    const a4 = await api('POST', 'annulation-stock/retour/' + r4, { motifId: 'MAS_SAISIE' });
    if (a4.success) { attendu[0] += 3; }
    i = await chercher('C4');
    ok('C4, retour annulé (stock rendu) : icône active', a4.success && i.visible && i.texte === 'RETOUR COMPLET DU BL', JSON.stringify([a4, i]));
    t = await annuler('C4'); complet('C4');
    ok('C4 : annulation enregistrée', !t && etat('C4').startsWith('delete|0|1|'), t || etat('C4'));
    stockJuste('C4 annulé : stock revenu juste');

    /* C5 et C6 : validation d'un retour et annulation du BL en meme temps, dans les deux ordres. Une autre connexion tient
       trois secondes les lignes du bon (C5 : les deux attendent) ou celles du retour (C6 : la validation, deja partie ou
       non, attend pendant que l'annulation passe). */
    for (const [k, premier] of [['C5', 'validation'], ['C6', 'annulation']]) {
      await poser(k);
      const r = await retourner(k, 2, 'saisie');
      const verrou = premier === 'validation' ? `SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BONS[k].id}' FOR UPDATE`
        : `SELECT lg_RETOUR_FRS_DETAIL FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID = '${r}' FOR UPDATE`;
      const tenir = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-e', `START TRANSACTION; ${verrou}; SELECT SLEEP(3); COMMIT`]);
      const libre = new Promise((f) => tenir.on('close', f));
      await p.waitForTimeout(700);
      const debutAttente = Date.now();
      const valider = () => api('POST', 'produit/validerretourfour', { ref: r }), annulerBl = () => api('PUT', 'retourfournisseur/full-bl/' + BONS[k].id, { lgMOTIFRETOUR: MOTIF });
      const un = premier === 'validation' ? valider() : annulerBl();
      await p.waitForTimeout(700);
      const deux = premier === 'validation' ? annulerBl() : valider();
      const [a, z] = [await un, await deux];
      const attente = Date.now() - debutAttente;
      await libre;
      if (premier === 'validation' ? a.success : z.success) { attendu[0] -= 2; }
      if (premier === 'validation' ? z.success : a.success) { complet(k); }
      ok(`${k}, en même temps, ${premier} arrivée la première : elle passe, l'autre reçoit un refus expliqué`, attente > 1200 && a.success === true && z.success === false
        && /ne peut pas être annulé|supérieure à ce qui reste à retourner/.test(z.msg || ''), attente + ' ms ' + JSON.stringify([a, z]).slice(0, 380));
      stockJuste(k + ' : stock juste');
    }

    /* mouvements : chaine sans rupture sur les deux produits */
    [P1, P2].forEach((prod, n) => {
      const m = mouvements(prod);
      const juste = m.every((x) => x.fin === x.deb + (x.type === '01' ? x.qte : -x.qte)) && m.reduce((t2, x) => t2 + x.fin - x.deb, S0[n]) === stock(prod);
      ok(`Produit ${n + 1} : chaque mouvement est juste et leur somme donne le stock`, m.length >= 9 && juste, JSON.stringify(m.map((x) => x.type + ':' + x.deb + '>' + x.fin)));
    });
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Déroulé sans exception', false, x.stack);
  } finally {
    await b.close();
    remettre();
    q("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE 'ZZE2E-ABR-%'");
    ok('Données d\'essai retirées, produits remis', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID LIKE '${PFX}%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_lot WHERE str_REF_LIVRAISON LIKE 'E2EABR${STAMP}%'`) === '0' && q("SELECT COUNT(*) FROM t_retour_fournisseur WHERE str_COMMENTAIRE = 'E2E-ABR'") === '0'
      && stock(P1) === S0[0] && stock(P2) === S0[1]
      && q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE 'ZZE2E-ABR-%'") === '0'
      && q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'e2e\\_abr\\_%'") === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
