/* FUSION DE PRODUITS REMISE A JOUR SUR LA VERSION DU 30/12 (rattrapage d'UG, livre non facture, reserve), par l'ecran.
 *  1. types de mouvement : le 15 reste « UG RATTRAPEE » ; une fusion ecrit 16 (sortie, source) et 17 (entree, cible),
 *     son annulation 18 (cible) et 19 (source) ; libelles de typemvtproduit justes ;
 *  2. fiche a absorber avec un rattrapage d'UG non annule : fusion refusee ; rattrapage annule : acceptee ;
 *  3. fiche a absorber avec des boites livrees non facturees en attente : refusee ; facturees : acceptee ;
 *  4. fiche a absorber dans une mise a jour rapide de la reserve a valider : refusee ; validee : acceptee ;
 *  5. fiche a absorber dans une suggestion de reserve a traiter : refusee ; traitee : acceptee ;
 *  6. rattrapage d'UG sur la fiche gardee : fusion acceptee, le rattrapage reste sur elle, intact, et le prix moyen de la
 *     fiche gardee ne bouge pas (le rejeu du prix moyen a l'annulation du rattrapage reste juste) ;
 * Retour de Codex 4 :
 *  7. (point 2) livre non facture : seules les boites entrees comptent ; toutes regularisees : fusion acceptee ;
 *  8. (point 3) ligne de suggestion deja traitee dans une suggestion encore ouverte : fusion acceptee ;
 *  9. (point 1) rattrapage d'UG sur un ancien BL d'une fiche absorbee : refuse, aucun stock recree sur elle ;
 * 10. (point 4) annulation d'une facture de regularisation d'une fiche absorbee : refusee, rien n'est rouvert.
 * Marque ZZE2E-FTB, base d'essai seulement.
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const { ENV_E2E, ok, q, exec } = A;

const M = 'ZZE2E-FTB';
const MARQUE_DATE = '2001-01-01 01:01:01';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const BLD = q('SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail ORDER BY dt_CREATED DESC LIMIT 1');
/* codes libres : 8 chiffres commencant par 99874 */
const BASE = Number(q(`SELECT COALESCE(MAX(CAST(int_CIP AS UNSIGNED)), 99874000) FROM t_famille WHERE int_CIP LIKE '99874%'`)) + 10;
const F = {};
['C1', 'S1', 'X', 'U', 'L', 'J', 'G', 'L2', 'G2', 'O'].forEach((k, i) => { F[k] = { id: `${M}-${k}`, cip: String(BASE + i) }; });
const FICHES = Object.values(F).map((f) => f.id);
const DROITS = ['P_SM_RATTRAPAGE_UG', 'P_SM_LIVRE_NON_FACTURE'];

function retirer() {
  exec(`DELETE l FROM t_fusion_produit_ligne l JOIN t_fusion_produit f ON f.id = l.fusion_id WHERE f.source_id IN (${ids(FICHES)}) OR f.cible_id IN (${ids(FICHES)});`
    + `DELETE FROM t_fusion_produit WHERE source_id IN (${ids(FICHES)}) OR cible_id IN (${ids(FICHES)});`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${ids(FICHES)});`
    + `DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_ug_rattrapage WHERE id LIKE '${M}%' OR famille_id IN (${ids(FICHES)});`
    + `DELETE FROM t_bl_non_facture_operation WHERE id LIKE '${M}%'; DELETE FROM t_bl_non_facture WHERE id LIKE '${M}%';`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL LIKE '${M}%'; DELETE FROM t_lot WHERE str_REF_LIVRAISON LIKE '${M}%';`
    + `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}%';`
    + `DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${M}-%';`
    + `DELETE FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE m FROM maj_rapide_reserve m WHERE m.dt_CREATED = '${MARQUE_DATE}' AND m.lg_USER_ID = '${USER}'`
    + ` AND NOT EXISTS (SELECT 1 FROM maj_rapide_reserve_ligne l WHERE l.maj_id = m.id);`
    + `DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID LIKE '${M}%'; DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID LIKE '${M}%';`
    + `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`);
}

/* fiche d'essai : stock sur l'officine, prix identiques partout (pas de choix a faire), prix moyen donne */
function fiche(k, nom, stock, pmp, cree) {
  const f = F[k];
  exec(`CREATE TEMPORARY TABLE zf AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `UPDATE zf SET lg_FAMILLE_ID = '${f.id}', int_CIP = '${f.cip}', str_NAME = '${nom}', str_DESCRIPTION = '${nom}', int_PRICE = 1000, int_PAF = 700,`
    + ` dt_CREATED = '${cree}', int_CIP2 = NULL, int_EAN13 = NULL, str_STATUT = 'enable', dbl_PRIX_MOYEN_PONDERE = ${pmp};`
    + `INSERT INTO t_famille SELECT * FROM zf; DROP TEMPORARY TABLE zf;`
    /* le declencheur d'insertion de t_famille remet le prix moyen a 0 : pose apres */
    + `UPDATE t_famille SET dbl_PRIX_MOYEN_PONDERE = ${pmp} WHERE lg_FAMILLE_ID = '${f.id}';`
    + `UPDATE t_famille SET lg_CODE_TVA_ID = (SELECT lg_CODE_TVA_ID FROM t_famille WHERE lg_FAMILLE_ID = '${F.C1.id}') WHERE lg_FAMILLE_ID = '${f.id}' AND '${k}' <> 'C1';`
    + `INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION)`
    + ` VALUES ('${f.id}-S', '${f.id}', ${stock}, ${stock}, NOW(), NOW(), '1', 'enable', 0, 0);`
    + `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${f.id}-R', '${f.id}', '2', '1', 'ZZE2E', 'ZZE2E', NOW(), NOW(), 'enable', 0);`);
}
const rattrapage = (id, k, n) => exec(`INSERT INTO t_ug_rattrapage (id, bl_id, detail_id, famille_id, emplacement_id, quantite, avec_stock, stock_avant, stock_apres,`
  + ` ug_avant, ug_apres, pmp_avant, pmp_apres, user_id, created_at) VALUES ('${M}-${id}', '${M}-BL', '${M}-BLD${id}', '${F[k].id}', '1', ${n}, 1, 4, ${4 + n}, 0, ${n},`
  + ` 700, 622.222, '${USER}', NOW() - INTERVAL 1 DAY);`);

(async () => {
  retirer();
  ok('Préparation : modèle, ligne de BL de référence, compte', MODELE && BLD && USER, [MODELE, BLD, USER].join(' '));
  fiche('C1', 'ZZE2E FTB GARDEE', 2, 700, '2026-11-16 10:00:00');
  fiche('S1', 'ZZE2E FTB ABSORBEE', 3, 700, '2026-05-29 10:00:00');
  fiche('X', 'ZZE2E FTB CIBLE', 4, 712.5, '2026-11-01 10:00:00');
  fiche('U', 'ZZE2E FTB RATTRAPAGE', 5, 700, '2026-04-01 10:00:00');
  fiche('L', 'ZZE2E FTB LIVRE NON FACTURE', 6, 700, '2026-04-02 10:00:00');
  fiche('J', 'ZZE2E FTB MAJ RESERVE', 7, 700, '2026-04-03 10:00:00');
  fiche('G', 'ZZE2E FTB SUGGESTION', 8, 700, '2026-04-04 10:00:00');
  fiche('L2', 'ZZE2E FTB LNF REGULARISE', 2, 700, '2026-04-05 10:00:00');
  fiche('G2', 'ZZE2E FTB SUGGESTION TRAITEE', 2, 700, '2026-04-06 10:00:00');
  fiche('O', 'ZZE2E FTB SUGGESTION PROPOSEE', 2, 700, '2026-04-07 10:00:00');
  /* jeux d'essai des tables nouvelles, sur les fiches a absorber */
  rattrapage('UGU', 'U', 2);
  exec(`CREATE TEMPORARY TABLE zb AS SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${BLD}';`
    + `UPDATE zb SET lg_BON_LIVRAISON_DETAIL = '${M}-BLDL', lg_FAMILLE_ID = '${F.L.id}';`
    + `INSERT INTO t_bon_livraison_detail SELECT * FROM zb; DROP TEMPORARY TABLE zb;`
    + `INSERT INTO t_bl_non_facture (id, detail_id, bl_id, quantite, quantite_entree, prix_prevu, user_id, created_at, updated_at)`
    + ` VALUES ('${M}-NF', '${M}-BLDL', '${M}-BL', 3, 3, 700, '${USER}', NOW(), NOW());`
    + `INSERT INTO t_bl_non_facture_operation (id, ligne_id, type, quantite, prix_prevu, prix, user_id, created_at)`
    + ` VALUES ('${M}-OP1', '${M}-NF', 'FACTURE', 1, 700, 650, '${USER}', NOW());`);
  exec(`INSERT INTO maj_rapide_reserve (lg_EMPLACEMENT_ID, lg_USER_ID, dt_CREATED, dt_UPDATED, statut) VALUES ('1', '${USER}', '${MARQUE_DATE}', NOW(), 'EN_COURS');`
    + `INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, int_RAYON_VU, int_RESERVE_VU, int_RAYON, int_RESERVE, dt_CREATED, dt_UPDATED, statut)`
    + ` VALUES (LAST_INSERT_ID(), '${F.J.id}', 7, 0, 5, 2, NOW(), NOW(), 'A_VALIDER');`);
  exec(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${M}-SR', '${M}', 'ZZE2E', 'ZZE2E', 'A_TRAITER', '1', NOW(), NOW());`
    + `INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, str_ETAT, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${M}-SRD', '${M}-SR', '${F.G.id}', 3, 'PROPOSEE', NOW(), NOW());`);

  /* 7 : 10 boites declarees, 6 entrees, les 6 regularisees */
  exec(`CREATE TEMPORARY TABLE zb AS SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${BLD}';`
    + `UPDATE zb SET lg_BON_LIVRAISON_DETAIL = '${M}-BLDL2', lg_FAMILLE_ID = '${F.L2.id}';`
    + `INSERT INTO t_bon_livraison_detail SELECT * FROM zb; DROP TEMPORARY TABLE zb;`
    + `INSERT INTO t_bl_non_facture (id, detail_id, bl_id, quantite, quantite_entree, prix_prevu, user_id, created_at, updated_at)`
    + ` VALUES ('${M}-NF2', '${M}-BLDL2', '${M}-BL', 10, 6, 700, '${USER}', NOW(), NOW());`
    + `INSERT INTO t_bl_non_facture_operation (id, ligne_id, type, quantite, prix_prevu, prix, user_id, created_at)`
    + ` VALUES ('${M}-OP3', '${M}-NF2', 'FACTURE', 6, 700, 650, '${USER}', NOW());`);
  /* 8 : suggestion ouverte, ligne de G2 traitee, ligne de O encore proposee */
  exec(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${M}-SR2', '${M}2', 'ZZE2E', 'ZZE2E', 'EN_COURS', '1', NOW(), NOW());`
    + `INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, str_ETAT, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${M}-SRD2', '${M}-SR2', '${F.G2.id}', 3, 'TRAITEE', NOW(), NOW()), ('${M}-SRD3', '${M}-SR2', '${F.O.id}', 2, 'PROPOSEE', NOW(), NOW());`);
  /* 9 : BL clos de U, entre en stock hier, sans UG ; 10 : facture de regularisation de la ligne de L */
  const bon = (id) => `INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${id}-O', '${id}', 1, lg_GROSSISTE_ID, '${USER}', 'is_Closed', NOW(), NOW(), 0, 1, 0 FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${id}', '${id}', CURDATE() - INTERVAL 1 DAY, 2100, 0, 2100, '${id}-O', 'is_Closed', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY, '${USER}');`;
  exec(bon(`${M}-BLU`)
    + `CREATE TEMPORARY TABLE zb AS SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${BLD}';`
    + `UPDATE zb SET lg_BON_LIVRAISON_DETAIL = '${M}-BLDU', lg_BON_LIVRAISON_ID = '${M}-BLU', lg_FAMILLE_ID = '${F.U.id}', int_QTE_CMDE = 3, int_QTE_RECUE = 3, int_QTE_UG = 0, int_PAF = 700, int_PRIX_VENTE = 1000;`
    + `INSERT INTO t_bon_livraison_detail SELECT * FROM zb; DROP TEMPORARY TABLE zb;`
    + `INSERT INTO hmvtproduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)`
    + ` VALUES (UUID(), 1, NOW() - INTERVAL 1 DAY, CURDATE() - INTERVAL 1 DAY, '${M}-BLDU', 700, 1000, 2, 5, 3, 0, '1', '${F.U.id}', '${USER}', '01', 0);`
    + bon(`${M}-BLF`) + `UPDATE t_bl_non_facture_operation SET bl_facture_id = '${M}-BLF' WHERE id = '${M}-OP1';`);
  exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, str_CREATED_BY)
     SELECT CONCAT('${M}-', LEFT(MD5(CONCAT(ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID)), 20)), ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), 'e2e'
     FROM (SELECT DISTINCT x.lg_ROLE_ID FROM t_role_user x WHERE x.lg_USER_ID = '${USER}') ru
     JOIN t_privilege p ON p.str_NAME IN (${ids(DROITS)})
     WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege d WHERE d.lg_ROLE_ID = ru.lg_ROLE_ID AND d.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID)`);
  const s = await A.connecter();
  const { p, erreurs } = s;
  const texte = (sel) => p.evaluate((x) => { const c = Ext.ComponentQuery.query('fusionproduits ' + x)[0]; return c && c.getEl() ? c.getEl().dom.innerText : ''; }, sel);
  const actif = (sel) => p.evaluate((x) => { const b = Ext.ComponentQuery.query('fusionproduits ' + x)[0]; return !!b && !b.isDisabled(); }, sel);
  await vues.ouvrirMenu(p, 'GESTION DU STOCK', 'Fusion de produits');
  await p.waitForFunction(() => Ext.ComponentQuery.query('fusionproduits').length > 0, null, { timeout: 30000 });
  const choisir = async (cote, k) => {
    await p.click('#' + await p.evaluate((c) => Ext.ComponentQuery.query('fusionproduits #fpRecherche_' + c)[0].inputEl.dom.id, cote));
    await p.keyboard.press('Control+A');
    await p.keyboard.type(F[k].cip, { delay: 30 });
    const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: '[' + F[k].cip + ']' }).first();
    await item.waitFor({ timeout: 20000 });
    await item.click();
    await p.waitForFunction(([c, l]) => { const f = Ext.ComponentQuery.query('fusionproduits #fpFiche_' + c)[0]; return f && f.getEl() && f.getEl().dom.innerText.indexOf(l) >= 0; }, [cote, '[' + F[k].cip + ']'], { timeout: 20000 });
  };
  const apercu = async (cible, source) => {
    await choisir('cible', cible);
    await choisir('source', source);
    await p.waitForTimeout(600);
    const rep = p.waitForResponse((r) => /fusion-produit\/apercu/.test(r.url()));
    await vues.cliquer(p, 'fusionproduits #fpApercu');
    await rep;
    await p.waitForTimeout(400);
    return texte('#fpApercuZone');
  };
  const fusionner = async (cible, source) => {
    await apercu(cible, source);
    if (!(await actif('#fpFusionner'))) { return { success: false, msg: 'Fusionner grisé : ' + (await texte('#fpApercuZone')).slice(0, 200) }; }
    await vues.cliquer(p, 'fusionproduits #fpFusionner');
    await p.waitForTimeout(500);
    const rep = p.waitForResponse((r) => /fusion-produit\/executer/.test(r.url()));
    await vues.cliquer(p, 'fusionproduits #fpFusionner');
    return (await rep).json();
  };
  const annuler = async () => {
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0]; return g.getStore().getCount() > 0 && !g.getStore().isLoading(); }, null, { timeout: 20000 });
    await p.waitForTimeout(800);
    const rang = await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getStore().findBy((x) => x.get('etat') === 'FAITE'));
    const noeud = await p.evaluate((i) => Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getView().getNode(Math.max(0, i)).id, rang);
    await p.click('#' + noeud);
    await p.waitForTimeout(300);
    if (!(await actif('#fpAnnuler'))) { return { success: false, grise: true }; }
    await vues.cliquer(p, 'fusionproduits #fpAnnuler');
    await p.waitForTimeout(500);
    const rep = p.waitForResponse((r) => /fusion-produit\/annuler/.test(r.url()));
    await vues.cliquer(p, 'fusionproduits #fpAnnuler');
    return (await rep).json();
  };
  const types = (l) => lignes(q(`SELECT CONCAT_WS(':', lg_FAMILLE_ID, typeMvt, qteMvt, CONCAT(qteDebut, '>', qteFinale)) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(l)}) ORDER BY typeMvt, lg_FAMILLE_ID`)).join(',');

  /* 1. types de mouvement */
  const libelles = lignes(q("SELECT CONCAT(ID, '=', description) FROM typemvtproduit WHERE ID IN ('15','16','17','18','19') ORDER BY ID")).join(',');
  ok('1. Libellés : 15 UG RATTRAPEE, 16 à 19 les mouvements de fusion', libelles === '15=UG RATTRAPEE,16=FUSION SORTIE,17=FUSION ENTREE,18=ANNULATION FUSION ENTREE,19=ANNULATION FUSION SORTIE', libelles);
  let r = await fusionner('C1', 'S1');
  ok('1. Fusion C1 ← S1 par l\'écran', r.success === true, JSON.stringify(r));
  let mv = types([F.C1.id, F.S1.id]);
  ok('1. Mouvements : 16 sur la fiche absorbée (3 → 0), 17 sur la gardée (2 → 5), aucun type 15', mv === `${F.S1.id}:16:3:3>0,${F.C1.id}:17:3:2>5`, mv);
  await choisir('cible', 'C1');
  r = await annuler();
  ok('1. Annulation par l\'écran', r.success === true, JSON.stringify(r));
  mv = types([F.C1.id, F.S1.id]);
  ok('1. Annulation : 18 sur la gardée (5 → 2), 19 sur l\'absorbée (0 → 3)', mv === `${F.S1.id}:16:3:3>0,${F.C1.id}:17:3:2>5,${F.C1.id}:18:3:5>2,${F.S1.id}:19:3:0>3`, mv);

  /* 2 a 5 : refus puis acceptation une fois la tache terminee */
  const CAS = [
    ['2', 'U', /rattrapage/i, () => exec(`UPDATE t_ug_rattrapage SET annule_le = NOW(), annule_par = '${USER}' WHERE id = '${M}-UGU'`), 'rattrapage annulé'],
    ['3', 'L', /livr[ée]es non factur/i, () => exec(`INSERT INTO t_bl_non_facture_operation (id, ligne_id, type, quantite, prix_prevu, prix, user_id, created_at) VALUES ('${M}-OP2', '${M}-NF', 'REPRISE', 2, 700, 0, '${USER}', NOW())`), 'boîtes facturées ou reprises'],
    ['4', 'J', /mise à jour rapide/i, () => exec(`UPDATE maj_rapide_reserve_ligne SET statut = 'VALIDEE' WHERE lg_FAMILLE_ID = '${F.J.id}'`), 'ligne validée'],
    ['5', 'G', /suggestion de r[ée]serve/i, () => exec(`UPDATE t_suggestion_reserve SET str_STATUT = 'TRAITEE' WHERE lg_SUGGESTION_RESERVE_ID = '${M}-SR'`), 'suggestion traitée'],
  ];
  for (const [n, k, motif, lever, quoi] of CAS) {
    let t = await apercu('X', k);
    ok(`${n}. Fiche à absorber ${F[k].cip} : fusion refusée, motif affiché, « Fusionner » grisé`, motif.test(t) && !(await actif('#fpFusionner')), t.replace(/\s+/g, ' ').slice(0, 300));
    lever();
    t = await apercu('X', k);
    ok(`${n}. ${quoi} : plus de refus, « Fusionner » actif`, !motif.test(t) && (await actif('#fpFusionner')), t.replace(/\s+/g, ' ').slice(0, 300));
  }
  ok('2 à 5. Aucune fusion enregistrée par les aperçus', q(`SELECT COUNT(*) FROM t_fusion_produit WHERE cible_id = '${F.X.id}'`) === '0');

  /* 6. rattrapage sur la fiche gardee */
  rattrapage('UGX', 'X', 2);
  const avant = q(`SELECT CONCAT_WS('|', famille_id, quantite, stock_avant, stock_apres, pmp_avant, pmp_apres, IFNULL(annule_le, '-')) FROM t_ug_rattrapage WHERE id = '${M}-UGX'`);
  r = await fusionner('X', 'U');
  ok('6. Rattrapage sur la fiche gardée : fusion acceptée', r.success === true, JSON.stringify(r));
  ok('6. Rattrapage resté sur la fiche gardée, intact', q(`SELECT CONCAT_WS('|', famille_id, quantite, stock_avant, stock_apres, pmp_avant, pmp_apres, IFNULL(annule_le, '-')) FROM t_ug_rattrapage WHERE id = '${M}-UGX'`) === avant, avant);
  const pmp = q(`SELECT ROUND(dbl_PRIX_MOYEN_PONDERE, 3) FROM t_famille WHERE lg_FAMILLE_ID = '${F.X.id}'`);
  const stock = q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${F.X.id}' AND lg_EMPLACEMENT_ID = '1'`);
  ok('6. Prix moyen de la fiche gardée inchangé (712,5), stock 4 + 5 = 9', pmp === '712.500' && stock === '9', pmp + ' / ' + stock);

  /* 7 et 8 : plus de faux refus */
  let t = await apercu('X', 'L2');
  ok('7. Livré non facturé : 6 boîtes entrées sur 10 déclarées, les 6 régularisées : fusion acceptée', !/livr[ée]es non factur/i.test(t) && (await actif('#fpFusionner')), t.replace(/\s+/g, ' ').slice(0, 300));
  t = await apercu('X', 'G2');
  ok('8. Ligne de suggestion déjà traitée (suggestion encore en cours) : fusion acceptée', !/suggestion de r[ée]serve/i.test(t) && (await actif('#fpFusionner')), t.replace(/\s+/g, ' ').slice(0, 300));
  t = await apercu('X', 'O');
  ok('8. Ligne encore proposée de la même suggestion : toujours refusée', /suggestion de r[ée]serve/i.test(t) && !(await actif('#fpFusionner')), t.replace(/\s+/g, ' ').slice(0, 300));

  /* 9 : U est absorbee par X (cas 6) ; rattrapage sur son ancien BL */
  const api = (url, corps) => p.evaluate(async ([u, c]) => { const r = await fetch(u, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: c });
    return r.json().catch(() => ({ http: r.status })); }, [url, corps]);
  const stockU = () => q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '/', IFNULL(int_UG, 0)) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${F.U.id}' AND lg_EMPLACEMENT_ID = '1'`);
  const avantU = stockU();
  const rr = await api('../api/v1/rattrapage-ug', JSON.stringify({ blId: `${M}-BLU`, lignes: [{ detailId: `${M}-BLDU`, ugVues: 0, quantite: 2, comptages: 0, avecStock: true, lot: '' }] }));
  ok('9. Rattrapage d\'UG sur un BL de la fiche absorbée : refusé, motif « fusionnée »', rr.success === false && /fusionn/i.test(JSON.stringify(rr)), JSON.stringify(rr));
  ok('9. Aucun stock recréé sur la fiche absorbée, aucun rattrapage écrit', stockU() === avantU && q(`SELECT COUNT(*) FROM t_ug_rattrapage WHERE detail_id = '${M}-BLDU'`) === '0', avantU + ' -> ' + stockU());

  /* 10 : L (livre non facture regularise) absorbee par X, puis annulation de sa facture */
  r = await fusionner('X', 'L');
  ok('10. Fiche au livré non facturé régularisé : fusion acceptée', r.success === true, JSON.stringify(r));
  const ra = await api(`../api/v1/livre-non-facture/factures/${M}-BLF/annuler`, '{}');
  ok('10. Annulation de la facture de la fiche absorbée : refusée, motif « fusionnée »', ra.success === false && /fusionn/i.test(JSON.stringify(ra)), JSON.stringify(ra));
  ok('10. Rien n\'est rouvert : opération de facture toujours active', q(`SELECT IFNULL(annule_le, '-') FROM t_bl_non_facture_operation WHERE id = '${M}-OP1'`) === '-');

  ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  await s.b.close();
  retirer();
  ok('Nettoyage', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '0'
    && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE dt_CREATED = '${MARQUE_DATE}'`) === '0');
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
