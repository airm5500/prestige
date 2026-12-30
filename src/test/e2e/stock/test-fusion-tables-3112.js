/* FUSION DE PRODUITS REMISE A JOUR SUR LA VERSION DU 30/12 (rattrapage d'UG, livre non facture, reserve), par l'ecran.
 *  1. types de mouvement : le 15 reste « UG RATTRAPEE » ; une fusion ecrit 16 (sortie, source) et 17 (entree, cible),
 *     son annulation 18 (cible) et 19 (source) ; libelles de typemvtproduit justes ;
 *  2. fiche a absorber avec un rattrapage d'UG non annule : fusion refusee ; rattrapage annule : acceptee ;
 *  3. fiche a absorber avec des boites livrees non facturees en attente : refusee ; facturees : acceptee ;
 *  4. fiche a absorber dans une mise a jour rapide de la reserve a valider : refusee ; validee : acceptee ;
 *  5. fiche a absorber dans une suggestion de reserve a traiter : refusee ; traitee : acceptee ;
 *  6. rattrapage d'UG sur la fiche gardee : fusion acceptee, le rattrapage reste sur elle, intact, et le prix moyen de la
 *     fiche gardee ne bouge pas (le rejeu du prix moyen a l'annulation du rattrapage reste juste).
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
['C1', 'S1', 'X', 'U', 'L', 'J', 'G'].forEach((k, i) => { F[k] = { id: `${M}-${k}`, cip: String(BASE + i) }; });
const FICHES = Object.values(F).map((f) => f.id);

function retirer() {
  exec(`DELETE l FROM t_fusion_produit_ligne l JOIN t_fusion_produit f ON f.id = l.fusion_id WHERE f.source_id IN (${ids(FICHES)}) OR f.cible_id IN (${ids(FICHES)});`
    + `DELETE FROM t_fusion_produit WHERE source_id IN (${ids(FICHES)}) OR cible_id IN (${ids(FICHES)});`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${ids(FICHES)});`
    + `DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_ug_rattrapage WHERE id LIKE '${M}%';`
    + `DELETE FROM t_bl_non_facture_operation WHERE id LIKE '${M}%'; DELETE FROM t_bl_non_facture WHERE id LIKE '${M}%';`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL LIKE '${M}%';`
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
    + ` VALUES ('${M}-SRD', '${M}-SR', '${F.G.id}', 3, 'A_TRAITER', NOW(), NOW());`);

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

  ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  await s.b.close();
  retirer();
  ok('Nettoyage', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '0'
    && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE dt_CREATED = '${MARQUE_DATE}'`) === '0');
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
