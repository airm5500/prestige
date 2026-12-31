/* FUSION DE PRODUITS : fusion validee pendant l'annulation complete d'un BL (retour de Codex, lot fusion du 31/12).
 * BL clos de deux produits, C puis A. Une session externe tient la ligne de stock de C ; l'annulation du BL part, passe
 * ses controles et attend C ; pendant ce temps, A est fusionnee dans B ; C est relache. Jamais les deux operations
 * reussies, jamais de stock negatif ; un echec n'ecrit rien et donne un message comprehensible.
 * Marque ZZE2E-FBC, base d'essai seulement.
 */
const A = require('../audits/commun');
const { ENV_E2E, ok, q, exec } = A;

const M = 'ZZE2E-FBC';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const EMP_USER = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${USER}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = '' AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const BLD = q('SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail ORDER BY dt_CREATED DESC LIMIT 1');
const MOTIF = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1');
const BASE = Number(q(`SELECT COALESCE(MAX(CAST(int_CIP AS UNSIGNED)), 99876000) FROM t_famille WHERE int_CIP LIKE '99876%'`)) + 10;
const F = {};
['A', 'B', 'C'].forEach((k, i) => { F[k] = { id: `${M}-${k}`, cip: String(BASE + i) }; });
const FICHES = Object.values(F).map((f) => f.id);
const DROITS = ['P_VALIDER_RETOUR_FRS', 'ACTION_RETURN_FULL_BL', 'P_SM_RETOUR_FRS', 'P_SM_AJUSTEMENT'];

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

const { spawn } = require('child_process');
/* session externe qui tient la ligne de stock de C pendant `s` secondes */
const tenir = (s) => spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-e',
  `SET autocommit=0; SELECT lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_ID = '${F.C.id}' FOR UPDATE; SELECT SLEEP(${s}); COMMIT;`], { stdio: 'ignore' });

(async () => {
  retirer();
  ok('Préparation', MODELE && BLD && MOTIF && USER, [MODELE, BLD, MOTIF, USER].join(' '));
  fiche('C', 4); fiche('A', 10); fiche('B', 5);
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${M}-O', '${M}-BLA', 2, lg_GROSSISTE_ID, '${USER}', 'is_Closed', NOW(), NOW(), 0, 1, 0 FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${M}-BLA', '${M}-BLA', CURDATE() - INTERVAL 1 DAY, 9800, 0, 9800, '${M}-O', 'is_Closed', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY, '${USER}');`
    + ['C', 'A'].map((k, i) => `CREATE TEMPORARY TABLE zb AS SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${BLD}';`
      + `UPDATE zb SET lg_BON_LIVRAISON_DETAIL = '${M}-BLD${i}${k}', lg_BON_LIVRAISON_ID = '${M}-BLA', lg_FAMILLE_ID = '${F[k].id}', int_QTE_CMDE = ${k === 'C' ? 4 : 10}, int_QTE_RECUE = ${k === 'C' ? 4 : 10},`
      + ` int_QTE_UG = 0, int_PAF = 700, int_PRIX_VENTE = 1000, int_QTE_MANQUANT = 0, str_STATUT = 'is_Closed', dt_CREATED = NOW() - INTERVAL ${10 - i} MINUTE;`
      + `INSERT INTO t_bon_livraison_detail SELECT * FROM zb; DROP TEMPORARY TABLE zb;`).join('')
    + `CREATE TEMPORARY TABLE zm AS SELECT m.* FROM mvttransaction m JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = m.pkey LIMIT 1;`
    + `UPDATE zm SET uuid = '${M}-MVT', pkey = '${M}-BLA', reference = '${M}-BLA', createdAt = NOW() - INTERVAL 1 DAY, mvtdate = CURDATE() - INTERVAL 1 DAY, lg_USER_ID = '${USER}';`
    + `INSERT INTO mvttransaction SELECT * FROM zm; DROP TEMPORARY TABLE zm;`);
  exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, str_CREATED_BY)
     SELECT CONCAT('${M}-', LEFT(MD5(CONCAT(ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID)), 20)), ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), 'e2e'
     FROM (SELECT DISTINCT x.lg_ROLE_ID FROM t_role_user x WHERE x.lg_USER_ID = '${USER}') ru
     JOIN t_privilege p ON p.str_NAME IN (${ids(DROITS)})
     WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege d WHERE d.lg_ROLE_ID = ru.lg_ROLE_ID AND d.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID)`);
  const s = await A.connecter();
  const p = s.p;
  const appel = (methode, url, corps) => p.evaluate(async ([m, u, c]) => {
    const r = await fetch(u, { method: m, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: c });
    const t = await r.text();
    try { return JSON.parse(t); } catch (e) { return { http: r.status, texte: t.slice(0, 200) }; }
  }, [methode, url, corps === undefined ? undefined : JSON.stringify(corps)]);

  const tient = tenir(8);
  const finTenue = new Promise((r) => { tient.on('exit', r); tient.on('error', r); });
  await p.waitForTimeout(1500);
  const annul = appel('PUT', `../api/v1/retourfournisseur/full-bl/${M}-BLA`, { lgMOTIFRETOUR: MOTIF });
  await p.waitForTimeout(2000);
  /* condition de l'essai : l'annulation est bien en attente d'un verrou (la ligne de stock de C) */
  const attente = q("SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE trx_state = 'LOCK WAIT'");
  ok('Condition : l\'annulation attend un verrou pendant la fusion', Number(attente) >= 1, 'transactions en attente : ' + attente);
  const t0 = Date.now();
  const ap = await appel('POST', '../api/v1/fusion-produit/apercu', { sourceId: F.A.id, cibleId: F.B.id });
  const fu = ap.success ? await appel('POST', '../api/v1/fusion-produit/executer', { sourceId: F.A.id, cibleId: F.B.id }) : { success: false, apercu: ap };
  const dureeFusion = Date.now() - t0;
  const ra = await annul;
  await finTenue;
  const st = ['A', 'B', 'C'].map((k) => k + '=' + stock(k)).join(' ');
  console.log('INFO  fusion ' + JSON.stringify(fu).slice(0, 160) + ' en ' + dureeFusion + ' ms ; annulation ' + JSON.stringify(ra).slice(0, 200) + ' ; ' + st);
  const blStatut = q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${M}-BLA'`);
  ok('Aucun stock négatif', !/=-/.test(st), st);
  /* bilan : 4 + 10 + 5 = 19 boites ; une annulation reussie en rend 14 au grossiste, ni plus ni moins */
  const total = ['A', 'B', 'C'].reduce((t, k) => t + Number(stock(k)), 0);
  ok('Bilan du stock : 19 − 14 rendues si l\'annulation réussit, 19 sinon', total === (ra.success === true ? 5 : 19), `total ${total} ; fusion ${fu.success} ; annulation ${ra.success} ; ${st}`);
  ok('Fusion après une annulation réussie : rien à transférer de A (ses boîtes sont parties au grossiste)', !(ra.success === true && fu.success === true) || /\(0 unit/.test(fu.msg || ''), JSON.stringify(fu).slice(0, 200));
  ok('Si l\'annulation échoue : rien n\'est écrit (C 4, BL clos) et message compréhensible', ra.success === true
    || (stock('C') === '4' && blStatut === 'is_Closed' && typeof ra.msg === 'string' && !/erreur interne/i.test(ra.msg)), JSON.stringify(ra).slice(0, 200) + ' BL ' + blStatut);
  ok('Si la fusion échoue : message compréhensible', fu.success === true || (fu.msg && !/erreur interne/i.test(fu.msg)) || fu.apercu, JSON.stringify(fu).slice(0, 200));
  await s.b.close();
  retirer();
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
