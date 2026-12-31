/* FUSION DE PRODUITS : retour de Codex 5 (lot fusion du 31/12), par les appels de l'ecran et de l'application mobile.
 *  A. (point 6) BL clos dont une ligne porte une fiche absorbee : l'etat de controle des achats refuse l'annulation
 *     complete avant le clic (motif avec le CIP) ; l'appel direct est refuse, rien n'est ecrit (stocks, retour, BL) ;
 *     un retour fournisseur partiel du meme BL sur la fiche absorbee est refuse lui aussi ;
 *  B. (point 9) cloture d'un ajustement v2 (mobile) : le stock final est recalcule sur le stock courant, comme v1 :
 *     sans fusion (vente entre saisie et cloture : +2 sur 10 devenu 7 donne 9 ; -8 sur 10 devenu 5 est refuse) et
 *     avec fusion (+2 saisi sur 10, fusion de 5 boites, cloture : 17) ; un ajustement de la reserve (cree en v1) n'est
 *     pas applique au rayon par v2 (Codex 6) ;
 *  C. (point 18) index unique sur hmvtproduit.pkey (pose le temps du test) : fusion et annulation passent, une
 *     reference differente par mouvement, prefixee par l'identifiant de la fusion ;
 *  D. (point 14) utilisateur d'un autre emplacement : apercu, execution et annulation refuses, rien n'est ecrit ;
 * Marque ZZE2E-FC5, base d'essai seulement.
 */
const A = require('../audits/commun');
const { ENV_E2E, ok, q, exec } = A;

const M = 'ZZE2E-FC5';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const EMP_USER = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${USER}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = '' AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const BLD = q('SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail ORDER BY dt_CREATED DESC LIMIT 1');
const MOTIF = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1');
const BASE = Number(q(`SELECT COALESCE(MAX(CAST(int_CIP AS UNSIGNED)), 99875000) FROM t_famille WHERE int_CIP LIKE '99875%'`)) + 10;
const F = {};
['SA', 'CA', 'B1', 'B2', 'B3', 'B4', 'B5', 'SB', 'CB', 'SC', 'CC', 'SD', 'CD', 'DX', 'DY'].forEach((k, i) => { F[k] = { id: `${M}-${k}`, cip: String(BASE + i) }; });
const FICHES = Object.values(F).map((f) => f.id);
const DROITS = ['P_VALIDER_RETOUR_FRS', 'ACTION_RETURN_FULL_BL', 'P_SM_RETOUR_FRS', 'P_SM_AJUSTEMENT'];
const INDEX = 'zze2e_fc5_pkey_unq';

function retirer() {
  exec(`UPDATE t_user SET lg_EMPLACEMENT_ID = '${EMP_USER}' WHERE lg_USER_ID = '${USER}';`
    + `DELETE l FROM t_fusion_produit_ligne l JOIN t_fusion_produit f ON f.id = l.fusion_id WHERE f.source_id IN (${ids(FICHES)}) OR f.cible_id IN (${ids(FICHES)});`
    + `DELETE FROM t_fusion_produit WHERE source_id IN (${ids(FICHES)}) OR cible_id IN (${ids(FICHES)});`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${ids(FICHES)});`
    + `DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE d FROM t_retour_fournisseur_detail d WHERE d.lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE r FROM t_retour_fournisseur r WHERE r.lg_BON_LIVRAISON_ID IN (SELECT b.lg_BON_LIVRAISON_ID FROM t_bon_livraison b WHERE b.str_REF_LIVRAISON LIKE '${M}%')`
    + ` AND NOT EXISTS (SELECT 1 FROM t_retour_fournisseur_detail x WHERE x.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID);`
    + `DELETE FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE a FROM t_ajustement a WHERE a.str_COMMENTAIRE LIKE '${M}%' AND NOT EXISTS (SELECT 1 FROM t_ajustement_detail x WHERE x.lg_AJUSTEMENT_ID = a.lg_AJUSTEMENT_ID);`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${M}%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}%';`
    + `DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${M}-%';`
    + `DELETE FROM mvttransaction WHERE uuid = '${M}-MVT' OR pkey LIKE '${M}%';`
    + `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${M}-EMP';`);
  if (q(`SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hmvtproduit' AND INDEX_NAME = '${INDEX}'`) !== '0') {
    exec(`DROP INDEX ${INDEX} ON hmvtproduit`);
  }
}

function fiche(k, stock) {
  const f = F[k];
  exec(`CREATE TEMPORARY TABLE zf AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `UPDATE zf SET lg_FAMILLE_ID = '${f.id}', int_CIP = '${f.cip}', str_NAME = 'ZZE2E FC5 ${k}', str_DESCRIPTION = 'ZZE2E FC5 ${k}', int_PRICE = 1000, int_PAF = 700,`
    + ` dt_CREATED = '2026-06-01 10:00:00', int_CIP2 = NULL, int_EAN13 = NULL, str_STATUT = 'enable', bool_CALCUL_SEUIL = 1;`
    + `INSERT INTO t_famille SELECT * FROM zf; DROP TEMPORARY TABLE zf;`
    + `UPDATE t_famille SET dbl_PRIX_MOYEN_PONDERE = 700 WHERE lg_FAMILLE_ID = '${f.id}';`
    + `INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION)`
    + ` VALUES ('${f.id}-S', '${f.id}', ${stock}, ${stock}, NOW(), NOW(), '1', 'enable', 0, 0);`
    + `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${f.id}-R', '${f.id}', '2', '1', 'ZZE2E', 'ZZE2E', NOW(), NOW(), 'enable', 0);`);
}
const stock = (k) => q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${F[k].id}' AND lg_EMPLACEMENT_ID = '1'`);
(async () => {
  retirer();
  ok('Préparation : modèle, BL, motif, compte', MODELE && BLD && MOTIF && USER, [MODELE, BLD, MOTIF, USER].join(' '));
  fiche('SA', 10); fiche('CA', 5);
  fiche('B1', 10); fiche('B2', 10); fiche('B3', 10); fiche('B4', 10); fiche('B5', 1); fiche('SB', 5); fiche('CB', 10);
  fiche('SC', 3); fiche('CC', 2);
  fiche('SD', 3); fiche('CD', 2);
  fiche('DX', 2); fiche('DY', 1);
  /* A : BL clos de SA (10 boites), entre en stock */
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${M}-O', '${M}-BLA', 1, lg_GROSSISTE_ID, '${USER}', 'is_Closed', NOW(), NOW(), 0, 1, 0 FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${M}-BLA', '${M}-BLA', CURDATE() - INTERVAL 1 DAY, 7000, 0, 7000, '${M}-O', 'is_Closed', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY, '${USER}');`
    + `CREATE TEMPORARY TABLE zb AS SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${BLD}';`
    + `UPDATE zb SET lg_BON_LIVRAISON_DETAIL = '${M}-BLDA', lg_BON_LIVRAISON_ID = '${M}-BLA', lg_FAMILLE_ID = '${F.SA.id}', int_QTE_CMDE = 10, int_QTE_RECUE = 10, int_QTE_UG = 0,`
    + ` int_PAF = 700, int_PRIX_VENTE = 1000, int_QTE_MANQUANT = 0, str_STATUT = 'is_Closed';`
    + `INSERT INTO t_bon_livraison_detail SELECT * FROM zb; DROP TEMPORARY TABLE zb;`
    + `INSERT INTO hmvtproduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)`
    + ` VALUES (UUID(), 1, NOW() - INTERVAL 1 DAY, CURDATE() - INTERVAL 1 DAY, '${M}-BLDA', 700, 1000, 0, 10, 10, 0, '1', '${F.SA.id}', '${USER}', '01', 0);`
    /* mouvement de l'entree du BL, comme a la cloture (l'annulation le retire) */
    + `CREATE TEMPORARY TABLE zm AS SELECT m.* FROM mvttransaction m JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = m.pkey LIMIT 1;`
    + `UPDATE zm SET uuid = '${M}-MVT', pkey = '${M}-BLA', reference = '${M}-BLA', createdAt = NOW() - INTERVAL 1 DAY, mvtdate = CURDATE() - INTERVAL 1 DAY, lg_USER_ID = '${USER}';`
    + `INSERT INTO mvttransaction SELECT * FROM zm; DROP TEMPORARY TABLE zm;`);
  exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, str_CREATED_BY)
     SELECT CONCAT('${M}-', LEFT(MD5(CONCAT(ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID)), 20)), ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), 'e2e'
     FROM (SELECT DISTINCT x.lg_ROLE_ID FROM t_role_user x WHERE x.lg_USER_ID = '${USER}') ru
     JOIN t_privilege p ON p.str_NAME IN (${ids(DROITS)})
     WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege d WHERE d.lg_ROLE_ID = ru.lg_ROLE_ID AND d.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID)`);

  let s = await A.connecter();
  let p = s.p;
  const appel = (methode, url, corps) => p.evaluate(async ([m, u, c]) => {
    const r = await fetch(u, { method: m, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: c });
    const t = await r.text();
    try { return JSON.parse(t); } catch (e) { return { http: r.status, texte: t.slice(0, 200) }; }
  }, [methode, url, corps === undefined ? undefined : JSON.stringify(corps)]);
  const fusionner = async (source, cible) => {
    const a = await appel('POST', '../api/v1/fusion-produit/apercu', { sourceId: F[source].id, cibleId: F[cible].id });
    if (a.success !== true) { return { success: false, apercu: a }; }
    return appel('POST', '../api/v1/fusion-produit/executer', { sourceId: F[source].id, cibleId: F[cible].id });
  };

  /* ---------------- C (en premier : aucune reference en double dans la base) */
  exec(`CREATE UNIQUE INDEX ${INDEX} ON hmvtproduit (pkey)`);
  let r = await fusionner('SC', 'CC');
  ok('C. Index unique sur hmvtproduit.pkey : fusion faite', r.success === true && stock('CC') === '5', JSON.stringify(r).slice(0, 250));
  const fid = r.fusionId || q(`SELECT id FROM t_fusion_produit WHERE source_id = '${F.SC.id}'`);
  const an = await appel('POST', `../api/v1/fusion-produit/annuler/${fid}`);
  ok('C. Index unique : annulation faite', an.success === true && stock('CC') === '2' && stock('SC') === '3', JSON.stringify(an).slice(0, 250));
  const pk = lignes(q(`SELECT pkey FROM hmvtproduit WHERE lg_FAMILLE_ID IN ('${F.SC.id}', '${F.CC.id}')`));
  ok('C. Quatre mouvements, références distinctes, toutes préfixées par la fusion', pk.length === 4 && new Set(pk).size === 4 && pk.every((x) => x.startsWith(fid + '-')), pk.join(' '));
  exec(`DROP INDEX ${INDEX} ON hmvtproduit`);

  /* ---------------- A */
  r = await fusionner('SA', 'CA');
  ok('A. Fusion de la fiche du BL (10 boîtes) dans la gardée (5)', r.success === true && stock('SA') === '0' && stock('CA') === '15', JSON.stringify(r).slice(0, 200));
  const etat = await appel('GET', `../api/v1/etat-control-bon/list?start=0&limit=20&search=${M}-BLA&lignes=0&dtStart=2000-01-01&dtEnd=2099-12-31&dateType=CREATION`);
  const ligne = ((etat && etat.data) || (Array.isArray(etat) ? etat : [])).find((b) => b.lgBONLIVRAISONID === `${M}-BLA`) || {};
  ok('A. État de contrôle : annulation complète refusée avant le clic, motif avec le CIP', ligne.returnFullBl === false && new RegExp(F.SA.cip).test(ligne.refusAnnulation || ''),
    JSON.stringify({ returnFullBl: ligne.returnFullBl, refus: ligne.refusAnnulation, trouve: !!ligne.lgBONLIVRAISONID }));
  const gros = q(`SELECT lg_GROSSISTE_ID FROM t_order WHERE lg_ORDER_ID = '${M}-O'`);
  const eca = await appel('GET', `../api/v1/grossistes/${gros}/etat-controle-achat?datedebut=2000-01-01&datefin=2099-12-31&search_value=${M}-BLA&start=0&limit=20`);
  const lgr = ((eca && (eca.data || eca.results)) || []).find((b) => b.lg_BON_LIVRAISON_ID === `${M}-BLA`) || {};
  ok('A. État de contrôle par grossiste : retour complet refusé, même motif que l\'état de contrôle', lgr.RETURN_FULL_BL === false && lgr.refusAnnulation === ligne.refusAnnulation,
    JSON.stringify({ RETURN_FULL_BL: lgr.RETURN_FULL_BL, refus: lgr.refusAnnulation, trouve: !!lgr.lg_BON_LIVRAISON_ID }).slice(0, 250));
  const partiel = await appel('POST', '../api/v1/retourfournisseur/new', { blId: `${M}-BLA`, strCOMMENTAIRE: M, items: [{ produitId: F.SA.id, intNUMBERRETURN: 2, lgMOTIFRETOUR: MOTIF }] });
  ok('A. Retour partiel de 2 boîtes de la fiche absorbée sur ce BL : refusé', partiel.success === false, JSON.stringify(partiel).slice(0, 250));
  ok('A. Retour partiel : aucune ligne de retour écrite, stock absorbée 0', q(`SELECT COUNT(*) FROM t_retour_fournisseur_detail WHERE lg_FAMILLE_ID = '${F.SA.id}'`) === '0' && stock('SA') === '0');
  const complet = await appel('PUT', `../api/v1/retourfournisseur/full-bl/${M}-BLA`, { lgMOTIFRETOUR: MOTIF });
  ok('A. Annulation complète par appel direct : refusée, message avec le CIP', complet.success === false && new RegExp(F.SA.cip).test(JSON.stringify(complet)), JSON.stringify(complet).slice(0, 250));
  ok('A. Le refus du serveur est celui affiché avant le clic', complet.msg === ligne.refusAnnulation && complet.msg === lgr.refusAnnulation);
  /* Codex 3 (lot fusion) : fiche absorbee sans code CIP, la fusion existe quand meme */
  exec(`UPDATE t_fusion_produit SET source_cip = NULL WHERE source_id = '${F.SA.id}'`);
  const sansCip = await appel('PUT', `../api/v1/retourfournisseur/full-bl/${M}-BLA`, { lgMOTIFRETOUR: MOTIF });
  ok('A. Fiche absorbée sans code CIP : annulation complète refusée, produit nommé', sansCip.success === false && /ZZE2E FC5 SA/.test(sansCip.msg || '') && !/null/.test(sansCip.msg || ''), JSON.stringify(sansCip).slice(0, 250));
  exec(`UPDATE t_fusion_produit SET source_cip = '${F.SA.cip}' WHERE source_id = '${F.SA.id}'`);
  ok('A. Rien n\'est écrit : absorbée 0, gardée 15, BL clos, aucun retour, aucun mouvement de retour',
    stock('SA') === '0' && stock('CA') === '15' && q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${M}-BLA'`) === 'is_Closed'
    && q(`SELECT COUNT(*) FROM t_retour_fournisseur r JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = r.lg_BON_LIVRAISON_ID WHERE b.str_REF_LIVRAISON = '${M}-BLA'`) === '0'
    && q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${F.SA.id}' AND typeMvt NOT IN ('01', '16')`) === '0',
    [stock('SA'), stock('CA'), q(`SELECT GROUP_CONCAT(str_STATUT) FROM t_bon_livraison WHERE str_REF_LIVRAISON = '${M}-BLA'`)].join(' / '));

  /* ---------------- B */
  const ajuster = async (k, n) => {
    const c = await appel('POST', '../api/v2/ajustement/creeation', { refTwo: F[k].id, value: n, description: `${M} ${k}` });
    return c && c.data ? c.data.lgAJUSTEMENTID : null;
  };
  const clore = (id) => appel('PUT', `../api/v2/ajustement/${id}`, { description: `${M} cloture` });
  const aj1 = await ajuster('B1', 2);
  const aj2 = await ajuster('B2', -8);
  const aj3 = await ajuster('CB', 2);
  ok('B. Trois ajustements v2 saisis (+2 sur 10, -8 sur 10, +2 sur 10)', aj1 && aj2 && aj3
    && q(`SELECT GROUP_CONCAT(int_NUMBER_AFTER_STOCK ORDER BY lg_FAMILLE_ID) FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN ('${F.B1.id}', '${F.B2.id}', '${F.CB.id}')`) === '12,2,12');
  /* ventes entre la saisie et la cloture (3 boites de B1, 5 de B2), puis fusion de SB (5) dans CB */
  exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 7, int_NUMBER = 7 WHERE lg_FAMILLE_ID = '${F.B1.id}';`
    + `UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 5, int_NUMBER = 5 WHERE lg_FAMILLE_ID = '${F.B2.id}';`);
  r = await fusionner('SB', 'CB');
  ok('B. Fusion de 5 boîtes dans la fiche à l\'ajustement ouvert : 15', r.success === true && stock('CB') === '15', JSON.stringify(r).slice(0, 200));
  let c = await clore(aj1);
  ok('B. Sans fusion, +2 après une vente (10 → 7) : stock 9, recalculé sur le stock courant', c.success === true && stock('B1') === '9', JSON.stringify(c).slice(0, 200) + ' stock ' + stock('B1'));
  ok('B. Mouvement d\'ajustement 7 → 9', q(`SELECT CONCAT(qteDebut, '>', qteFinale, ':', qteMvt) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${F.B1.id}'`) === '7>9:2');
  c = await clore(aj2);
  ok('B. Sans fusion, -8 après une vente (10 → 5), seule ligne : échec nommé, stock 5, aucun mouvement, ajustement resté ouvert',
    c.success === false && c.code === 'REFUS' && c.avecRefus === true && q(`SELECT a.str_STATUT FROM t_ajustement a JOIN t_ajustement_detail d ON d.lg_AJUSTEMENT_ID = a.lg_AJUSTEMENT_ID WHERE d.lg_FAMILLE_ID = '${F.B2.id}'`) === 'is_Process' && c.nbRefus === 1 && new RegExp(F.B2.cip).test(c.msg || '') && stock('B2') === '5'
    && q(`SELECT str_STATUT FROM t_ajustement_detail WHERE lg_FAMILLE_ID = '${F.B2.id}'`) === 'is_Process'
    && q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${F.B2.id}'`) === '0', JSON.stringify(c).slice(0, 250) + ' stock ' + stock('B2'));
  c = await clore(aj3);
  ok('B. Avec fusion, +2 saisi sur 10 puis 5 boîtes reçues : stock 17, aucune boîte perdue', c.success === true && stock('CB') === '17', JSON.stringify(c).slice(0, 200) + ' stock ' + stock('CB'));
  ok('B. Format de réponse inchangé (success, msg non vide)', typeof c.msg === 'string' && c.msg.length > 0 && 'success' in c);
  /* lot fusion : refus partiel, une ligne appliquee (+1 sur B4), une refusee (-3 sur B5 a 1) */
  const aj5 = await ajuster('B4', 1);
  await appel('POST', '../api/v2/ajustement/add/item', { refParent: aj5, refTwo: F.B5.id, value: -3 });
  c = await clore(aj5);
  ok('B. Refus partiel : succès annoncé avec la ligne refusée, ligne acceptée appliquée (11), refusée intacte (1), ajustement clôturé',
    c.success === true && c.avecRefus === true && c.nbRefus === 1 && stock('B4') === '11' && stock('B5') === '1'
    && q(`SELECT str_STATUT FROM t_ajustement WHERE lg_AJUSTEMENT_ID = '${aj5}'`) === 'enable', JSON.stringify(c).slice(0, 250));
  /* Codex 6 : ajustement de la reserve (zone posee comme le fait la saisie v1) cloture par v2 */
  const aj4 = await ajuster('B3', -5);
  exec(`UPDATE t_ajustement SET str_ZONE = 'RESERVE' WHERE lg_AJUSTEMENT_ID = '${aj4}'`);
  c = await clore(aj4);
  ok('B. Ajustement de la réserve clôturé par v2 : refusé, rayon intact (10), ajustement toujours ouvert',
    c.success === false && typeof c.msg === 'string' && c.msg.length > 0 && stock('B3') === '10'
    && q(`SELECT str_STATUT FROM t_ajustement WHERE lg_AJUSTEMENT_ID = '${aj4}'`) === 'is_Process'
    && q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${F.B3.id}'`) === '0', JSON.stringify(c).slice(0, 200) + ' stock ' + stock('B3'));

  /* ---------------- D : fusion SD -> CD faite par l'officine, puis le compte passe dans un depot */
  r = await fusionner('SD', 'CD');
  ok('D. Fusion SD → CD faite depuis l\'officine', r.success === true, JSON.stringify(r).slice(0, 200));
  const fidD = r.fusionId;
  await s.b.close();
  exec(`CREATE TEMPORARY TABLE ze AS SELECT * FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '1';`
    + `UPDATE ze SET lg_EMPLACEMENT_ID = '${M}-EMP', str_NAME = 'ZZE2E DEPOT FC5', str_DESCRIPTION = 'ZZE2E DEPOT FC5';`
    + `INSERT INTO t_emplacement SELECT * FROM ze; DROP TEMPORARY TABLE ze;`
    + `UPDATE t_user SET lg_EMPLACEMENT_ID = '${M}-EMP' WHERE lg_USER_ID = '${USER}';`);
  s = await A.connecter();
  p = s.p;
  const photoD = () => [stock('SD'), stock('CD'), stock('DX'), stock('DY'), q('SELECT COUNT(*) FROM t_fusion_produit'), q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN ('${F.SD.id}', '${F.CD.id}', '${F.DX.id}', '${F.DY.id}')`)].join('|');
  const avantD = photoD();
  const ap = await appel('POST', '../api/v1/fusion-produit/apercu', { sourceId: F.DX.id, cibleId: F.DY.id });
  ok('D. Utilisateur d\'un dépôt : aperçu refusé (officine exigée)', ap.success === false && /officine/i.test(JSON.stringify(ap)), JSON.stringify(ap).slice(0, 250));
  const ex = await appel('POST', '../api/v1/fusion-produit/executer', { sourceId: F.DX.id, cibleId: F.DY.id });
  ok('D. Exécution refusée', ex.success === false && /officine/i.test(JSON.stringify(ex)), JSON.stringify(ex).slice(0, 250));
  const anD = await appel('POST', `../api/v1/fusion-produit/annuler/${fidD}`);
  ok('D. Annulation refusée', anD.success === false && /officine/i.test(JSON.stringify(anD)), JSON.stringify(anD).slice(0, 250));
  const apresD = photoD();
  ok('D. Rien n\'est écrit (stocks, fusions, mouvements)', apresD === avantD && q(`SELECT etat FROM t_fusion_produit WHERE id = '${fidD}'`) === 'FAITE', avantD + ' -> ' + apresD);

  ok('Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  await s.b.close();
  retirer();
  ok('Nettoyage : fiches, index, emplacement du compte', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '0'
    && q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${USER}'`) === EMP_USER
    && q(`SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND INDEX_NAME = '${INDEX}'`) === '0');
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
