/* FUSION DE PRODUITS : ordre des verrous face a une vente (retour de Codex 3, lot fusion du 31/12).
 * La vente d'un detail tient le stock de la boite (sans sa fiche), puis demande la fiche du produit suivant. Une session
 * externe rejoue cet ordre pendant l'annulation complete d'un BL, une fusion, puis l'annulation de cette fusion :
 * personne ne doit etre interrompu par un interblocage (erreur 1213), sinon c'est peut-etre la vente qui echoue.
 * Marque ZZE2E-FVV, base d'essai seulement.
 */
const A = require('../audits/commun');
const { ENV_E2E, ok, q, exec } = A;

const M = 'ZZE2E-FVV';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const EMP_USER = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${USER}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = '' AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const BLD = q('SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail ORDER BY dt_CREATED DESC LIMIT 1');
const MOTIF = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1');
const BASE = Number(q(`SELECT COALESCE(MAX(CAST(int_CIP AS UNSIGNED)), 99874000) FROM t_famille WHERE int_CIP LIKE '99874%'`)) + 10;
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
/* la vente : stock de X (boite, sans sa fiche), un temps, puis fiche de Y ; code 0 = pas interrompue */
const vente = (x, y) => new Promise((r) => {
  const c = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-e',
    `SET autocommit=0; SELECT lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_ID = '${F[x].id}' FOR UPDATE; SELECT SLEEP(4);`
    + ` SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${F[y].id}' FOR UPDATE; COMMIT;`]);
  let err = '';
  c.stderr.on('data', (d) => { err += d; });
  c.on('exit', (code) => r({ code, err: err.trim().slice(0, 160) }));
});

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

  /* X est le premier par identifiant : c'est l'ordre de la vente (par produit) */
  const essai = async (nom, x, y, action) => {
    const v = vente(x, y);
    await p.waitForTimeout(1200);
    const a = action();
    await p.waitForTimeout(1200);
    const attente = Number(q("SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE trx_state = 'LOCK WAIT'"));
    const rv = await v, ra = await a;
    ok(nom + ' : attend la vente en cours', attente >= 1, 'transactions en attente : ' + attente);
    ok(nom + ' : la vente n\'est pas interrompue', rv.code === 0, JSON.stringify(rv));
    ok(nom + ' : réussit après la vente', ra.success === true, JSON.stringify(ra).slice(0, 220));
  };
  await essai('Annulation complète du BL', 'A', 'C', () => appel('PUT', `../api/v1/retourfournisseur/full-bl/${M}-BLA`, { lgMOTIFRETOUR: MOTIF }));
  ok('Bilan : BL rendu (A 0, C 0), B inchangé', stock('A') === '0' && stock('C') === '0' && stock('B') === '5', ['A', 'B', 'C'].map((k) => k + '=' + stock(k)).join(' '));
  exec(`UPDATE t_famille_stock SET int_NUMBER = 7, int_NUMBER_AVAILABLE = 7 WHERE lg_FAMILLE_ID = '${F.A.id}'`);
  await essai('Fusion', 'A', 'B', () => appel('POST', '../api/v1/fusion-produit/executer', { sourceId: F.A.id, cibleId: F.B.id }));
  ok('Bilan : fusion de 7 boîtes (A 0, B 12)', stock('A') === '0' && stock('B') === '12', `A=${stock('A')} B=${stock('B')}`);
  const fid = q(`SELECT id FROM t_fusion_produit WHERE source_id = '${F.A.id}' ORDER BY date_fusion DESC LIMIT 1`);
  await essai('Annulation de la fusion', 'A', 'B', () => appel('POST', `../api/v1/fusion-produit/annuler/${fid}`));
  ok('Bilan : fusion annulée (A 7, B 5)', stock('A') === '7' && stock('B') === '5', `A=${stock('A')} B=${stock('B')}`);
  await s.b.close();
  retirer();
  ok('Nettoyage : aucune fiche d\'essai', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}%'`) === '0');
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
