/* LIVRE NON FACTURE : ordre des verrous de la reprise face a une vente (soupcon de relecture du 31/12).
 * La vente d'un detail tient le stock de la boite (sans sa fiche), puis demande la fiche du produit suivant. Une session
 * externe rejoue cet ordre pendant une reprise de deux produits : personne ne doit etre interrompu par un interblocage
 * (erreur 1213), sinon c'est peut-etre la vente qui echoue. La facture recue et son annulation, qui ne prennent pas le
 * stock, sont verifiees aussi.
 * Marque ZZE2E-LVV, base d'essai seulement.
 */
const A = require('../audits/commun');
const { ENV_E2E, ok, q, exec } = A;

const M = 'ZZE2E-LVV';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = '' AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const BLD = q('SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail ORDER BY dt_CREATED DESC LIMIT 1');
const BASE = Number(q(`SELECT COALESCE(MAX(CAST(int_CIP AS UNSIGNED)), 99874000) FROM t_famille WHERE int_CIP LIKE '99874%'`)) + 10;
const F = {};
['A', 'C'].forEach((k, i) => { F[k] = { id: `${M}-${k}`, cip: String(BASE + i) }; });
const FICHES = Object.values(F).map((f) => f.id);
const DROITS = ['P_SM_LIVRE_NON_FACTURE', 'P_VALIDER_RETOUR_FRS'];

function retirer() {
  const bls = `(SELECT b.lg_BON_LIVRAISON_ID FROM t_bon_livraison b LEFT JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE b.str_REF_LIVRAISON LIKE '${M}%')`;
  const rets = lignes(q(`SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN ${bls}`));
  const cmds = lignes(q(`SELECT lg_ORDER_ID FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${M}%' AND lg_ORDER_ID IS NOT NULL`));
  const pieces = lignes(q(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${M}%'`));
  const liste = ids([...rets, ...cmds, ...pieces, 'aucun']);
  exec(`DELETE p FROM t_bl_non_facture_operation p JOIN t_bl_non_facture n ON n.id = p.ligne_id WHERE n.id LIKE '${M}%'; DELETE FROM t_bl_non_facture WHERE id LIKE '${M}%';`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${liste}) OR str_TYPE_LOG IN (${ids(FICHES)}) OR (dt_CREATED >= CURDATE() - INTERVAL 1 DAY AND str_DESCRIPTION LIKE '%${M}%');`
    + `DELETE FROM notification WHERE entity_ref IN (${liste});`
    + `DELETE FROM mvttransaction WHERE pkey IN (${liste});`
    + `DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${liste});`
    + `DELETE FROM t_retour_fournisseur_detail WHERE lg_FAMILLE_ID IN (${ids(FICHES)}) OR lg_RETOUR_FRS_ID IN (${liste});`
    + `DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${liste});`
    + `DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${M}%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}%' OR lg_ORDER_ID IN (${liste});`
    + `DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${M}-%';`
    + `DELETE FROM mvttransaction WHERE uuid = '${M}-MVT' OR pkey LIKE '${M}%';`
    + `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`);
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
  ok('Préparation', MODELE && BLD && USER, [MODELE, BLD, USER].join(' '));
  fiche('A', 10); fiche('C', 8);
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${M}-O', '${M}-BLA', 2, lg_GROSSISTE_ID, '${USER}', 'is_Closed', NOW(), NOW(), 0, 1, 0 FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${M}-BLA', '${M}-BLA', CURDATE() - INTERVAL 1 DAY, 9800, 0, 9800, '${M}-O', 'is_Closed', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY, '${USER}');`
    + ['C', 'A'].map((k, i) => `CREATE TEMPORARY TABLE zb AS SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${BLD}';`
      + `UPDATE zb SET lg_BON_LIVRAISON_DETAIL = '${M}-BLD${i}${k}', lg_BON_LIVRAISON_ID = '${M}-BLA', lg_FAMILLE_ID = '${F[k].id}', int_QTE_CMDE = 8, int_QTE_RECUE = 8,`
      + ` int_QTE_UG = 0, int_PAF = 700, int_PRIX_VENTE = 1000, int_QTE_MANQUANT = 0, str_STATUT = 'is_Closed', dt_CREATED = NOW() - INTERVAL ${10 - i} MINUTE;`
      + `INSERT INTO t_bon_livraison_detail SELECT * FROM zb; DROP TEMPORARY TABLE zb;`).join('')
    + `CREATE TEMPORARY TABLE zm AS SELECT m.* FROM mvttransaction m JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = m.pkey LIMIT 1;`
    + `UPDATE zm SET uuid = '${M}-MVT', pkey = '${M}-BLA', reference = '${M}-BLA', createdAt = NOW() - INTERVAL 1 DAY, mvtdate = CURDATE() - INTERVAL 1 DAY, lg_USER_ID = '${USER}';`
    + `INSERT INTO mvttransaction SELECT * FROM zm; DROP TEMPORARY TABLE zm;`
    + `INSERT INTO t_bl_non_facture (id, detail_id, bl_id, quantite, quantite_entree, prix_prevu, user_id, created_at, updated_at)`
    + ` VALUES ('${M}-LC', '${M}-BLD0C', '${M}-BLA', 6, 6, 700, '${USER}', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY), ('${M}-LA', '${M}-BLD1A', '${M}-BLA', 6, 6, 700, '${USER}', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY);`);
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
  const reste = (k) => Number(q(`SELECT n.quantite_entree - IFNULL((SELECT SUM(p.quantite) FROM t_bl_non_facture_operation p WHERE p.ligne_id = n.id AND p.annule_le IS NULL), 0) FROM t_bl_non_facture n WHERE n.id = '${M}-L${k}'`));
  const lot = (n, prix) => ['C', 'A'].map((k) => ({ id: `${M}-L${k}`, reste: reste(k), quantite: n, ...(prix ? { prix } : {}) }));
  await essai('Reprise de deux produits', 'A', 'C', () => appel('POST', '../api/v1/livre-non-facture/reprises', { lignes: lot(2) }));
  ok('Bilan : 2 boîtes reprises de chaque produit, reste 4', stock('A') === '8' && stock('C') === '6' && reste('A') === 4 && reste('C') === 4, ['A', 'C'].map((k) => `${k}=${stock(k)} reste ${reste(k)}`).join(' '));
  ok('Bilan : un mouvement et une ligne de retour par produit', q(`SELECT CONCAT((SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)})), '/', (SELECT COUNT(*) FROM t_retour_fournisseur_detail WHERE lg_FAMILLE_ID IN (${ids(FICHES)})))`) === '2/2');
  /* la facture et son annulation ne demandent pas le stock : elles attendent la vente ou passent, sans l'interrompre */
  const sans = async (nom, action) => {
    const v = vente('A', 'C');
    await p.waitForTimeout(1200);
    const ra = await action(), rv = await v;
    ok(nom + ' : la vente n\'est pas interrompue', rv.code === 0, JSON.stringify(rv));
    ok(nom + ' : réussit', ra.success === true, JSON.stringify(ra).slice(0, 220));
  };
  await sans('Facture reçue', () => appel('POST', '../api/v1/livre-non-facture/factures', { reference: `${M}F`, date: q('SELECT CURDATE()'), tva: 0, lignes: lot(3, 700) }));
  const fac = q(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE str_REF_LIVRAISON = '${M}F'`);
  await sans('Annulation de la facture', () => appel('POST', `../api/v1/livre-non-facture/factures/${fac}/annuler`, {}));
  ok('Bilan : facture annulée, stock inchangé, reste 4', stock('A') === '8' && stock('C') === '6' && reste('A') === 4 && reste('C') === 4, ['A', 'C'].map((k) => `${k}=${stock(k)} reste ${reste(k)}`).join(' '));
  await s.b.close();
  retirer();
  const restes = q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}%') + (SELECT COUNT(*) FROM t_famille_stock WHERE lg_FAMILLE_ID LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${M}%') + (SELECT COUNT(*) FROM t_bon_livraison_detail WHERE lg_FAMILLE_ID LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID LIKE '${M}%' OR str_REF_ORDER LIKE '${M}%') + (SELECT COUNT(*) FROM t_bl_non_facture WHERE id LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_bl_non_facture_operation WHERE ligne_id LIKE '${M}%') + (SELECT COUNT(*) FROM t_retour_fournisseur_detail WHERE lg_FAMILLE_ID LIKE '${M}%')
    + (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID LIKE '${M}%') + (SELECT COUNT(*) FROM mvttransaction WHERE reference LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${M}%')`);
  ok('Nettoyage : aucune donnée d\'essai ne reste', restes === '0', restes);
  process.exitCode = A.bilan() ? 1 : 0;
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
