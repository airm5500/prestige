/* DEMANDE 81 (Prestige Mobile V3 5.10.0, 15/12) : quantites vendue et entree par ligne du pointage BL et du controle
 * de la reserve ; « Total vente » sur le ticket de prevente assurance.
 *
 * Par les vraies routes, avec une session (compte d'essai), sur six produits du banc dont les stocks, fiches et
 * mouvements sont remis a l'identique a la fin :
 *  A. GET v1/commande/bon/{blId}/mouvements?reference=THEORIQUE|MACHINE[&depuis][&detailId]
 *     BL d'essai de trois lignes (PA, PB, PC), Stock_Init fige a la creation des lignes, puis :
 *       PA : vente comptant de 3, vente de 2 annulee, vente assurance de 2, prevente de 4 NON cloturee, ajustements
 *            +6 et -2 ;
 *       PB : vente de 2 FAITE AVANT la creation de la ligne, annulee pendant (retour : entree, vendue a 0) ;
 *       PC : rien (0 / 0) ;
 *       puis entree du BL (validerbl) : exclue en THEORIQUE, comptee en MACHINE si elle est dans la periode.
 *     Rapprochements : THEORIQUE, Stock_Init + recu + entree - vendue - autres = stock en base ; MACHINE, ecart de
 *     stock en base depuis l'instant donne ; suivi mouvement article complet (monitoring-complet) du jour, par produit.
 *     Bornes et refus : depuis absent ou futur = 0 / 0, detailId, BL inconnu, reference invalide, 401 sans session.
 *     Capacite mouvementsPointageBl dans v1/reception/parametres.
 *  B. GET v1/suggestion-reserve/{id}/mouvements?depuis[&detailId] ; entete du pointage : mouvements, dt_LECTURE.
 *     PR1 « reserve -> rayon » (destination rayon) : vente de 2, reassort de 3, assort de 1 apres la lecture ;
 *     PR2 « rayon -> reserve » (destination reserve) : vente de 2 (non comptee), assort de 4, reassort de 1.
 *     Rapprochements : stock theorique du pointage + entree - vendue - autres = stock de la destination en base ; suivi
 *     complet du jour (vers rayon, vers reserve, vente). Une fois controlee : mouvements faux, plus de dt_LECTURE.
 *  C. Ticket de prevente assurance (image du serveur, 58 et 80 mm) : « Total vente » = montant de la vente en base ;
 *     prevente comptant sans « Total vente » ; capacite ticketPreventeTotal dans v1/app-vente/capacites.
 *  Bilan : avant / apres, rien ne reste (ventes, BL, lots, ajustements, mouvements, suggestions, fiches, stocks).
 */
const C = require('../audits/commun');
const { ok, q, exec, ADMIN, DEBUT } = C;
const ENV_E2E = C.ENV_E2E;

const SUF = Date.now().toString(36).slice(-6);
const M81 = 'E2E-D81-' + SUF;
const BL = M81 + '-BL', ORD = M81 + '-ORD', REF = 'E2ED81' + SUF;
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste', 't_type_stock_famille'];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/* les dates des mouvements sont a la seconde : on change de seconde avant et apres chaque borne */
const seconde = () => pause(1300);
const utc = () => q("SELECT DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%sZ')");

const CANDIDATS = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_PRICE BETWEEN 500 AND 5000 AND f.int_PAF > 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0"
  + " AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = '' AND f.bool_ACCOUNT = 1 AND COALESCE(f.bool_RESERVE, 0) = 0"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND (f.int_T IS NULL OR f.int_T = '') AND f.lg_GROSSISTE_ID IS NOT NULL"
  + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille v WHERE v.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND v.lg_TYPE_STOCK_ID = '2')"
  + " AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = f.lg_FAMILLE_ID)"
  + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID)"
  + " AND NOT EXISTS (SELECT 1 FROM t_inventaire_famille i WHERE i.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND i.str_STATUT = 'enable')"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " AND (SELECT COUNT(*) FROM t_type_stock_famille x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM hmvtproduit h WHERE h.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND h.mvtdate = CURDATE())"
  /* dates de mise a jour renseignees : la remise a l'identique les reecrit telles quelles (voir retirer) */
  + " AND f.dt_UPDATED IS NOT NULL AND s.dt_UPDATED IS NOT NULL";
const G = q('SELECT f.lg_GROSSISTE_ID' + CANDIDATS + ' GROUP BY f.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1');
const PRODUITS = q("SELECT f.lg_FAMILLE_ID" + CANDIDATS + " AND f.lg_GROSSISTE_ID = '" + G + "' ORDER BY f.lg_FAMILLE_ID LIMIT 6 OFFSET 17").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const [PA, PB, PC, PR1, PR2, PV] = PRODUITS;
const LISTE = PRODUITS.map((x) => "'" + x + "'").join(',') || "'-'";
const PRIX = (f) => Number(q("SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '" + f + "'"));
const CIP = (f) => q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + f + "'");
const RAYON = (f) => Number(q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + f + "' AND lg_EMPLACEMENT_ID = '1'"));
const RESERVE = (f) => Number(q("SELECT IFNULL(MAX(int_NUMBER), -1) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '" + f + "' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '2'"));

/* empreinte : lignes des produits de l'essai dans les tables de mouvements et de stock, fiches entieres, et nombre de
   lignes des tables d'en-tete que l'essai ecrit */
const colonnes = (t) => q("SELECT GROUP_CONCAT(CONCAT('IFNULL(`', COLUMN_NAME, '`, ''<N>'')') ORDER BY ORDINAL_POSITION) FROM information_schema.COLUMNS"
  + " WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "'");
const TABLES_PRODUIT = ['hmvtproduit', 't_mouvement_reserve', 't_lot', 't_preenregistrement_detail', 't_bon_livraison_detail', 't_suggestion_reserve_detail',
  't_ajustement_detail', 't_suggestion_order_details', 't_warehouse', 't_inventaire_famille', 't_famille_history', 'maj_rapide_reserve_ligne'];
const TABLES_GLOBALES = ['t_bon_livraison', 't_order', 't_order_detail', 't_suggestion_reserve', 't_ajustement', 't_preenregistrement', 't_client', 't_tiers_payant',
  'mvttransaction', 'notification', 't_recettes', 't_resume_caisse'];
/* historique des fiches : les lignes ecrites pendant l'essai (ventes, BL, remise a l'identique) sont retirees */
const HIST0 = q('SELECT IFNULL(MAX(lg_ID), 0) FROM t_famille_history');
const existe = (t) => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "'") === '1';
const EMPREINTE = () => [
  /* lignes triees sur leur propre texte, sans limite de longueur (GROUP_CONCAT coupe a 1 024 octets par defaut) */
  ...SAUVE.map((t) => t + '=' + q('SET SESSION group_concat_max_len = 100000000; SELECT IFNULL(MD5(GROUP_CONCAT(x ORDER BY x SEPARATOR \';\')), \'vide\') FROM (SELECT CONCAT_WS(\'|\', ' + colonnes(t) + ') x FROM ' + t
    + ' WHERE lg_FAMILLE_ID IN (' + LISTE + ')) e')),
  ...TABLES_PRODUIT.filter(existe).map((t) => t + '=' + q('SELECT COUNT(*) FROM `' + t + '` WHERE lg_FAMILLE_ID IN (' + LISTE + ')')),
  ...TABLES_GLOBALES.filter(existe).map((t) => t + '=' + q('SELECT COUNT(*) FROM `' + t + '`')),
].join(' ');

function retirer() {
  /* ajustements, BL, mouvements de reserve et suggestions de cet essai seulement (marque, produits de l'essai) */
  exec("CREATE TEMPORARY TABLE e2e_d81_aj AS SELECT lg_AJUSTEMENT_ID id FROM t_ajustement WHERE str_COMMENTAIRE LIKE '" + M81 + "%' OR (lg_USER_ID = '" + ADMIN + "'"
    + " AND dt_CREATED >= '" + DEBUT + "' AND lg_AJUSTEMENT_ID IN (SELECT lg_AJUSTEMENT_ID FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (" + LISTE + ")));"
    + "DELETE FROM hmvtproduit WHERE pkey IN (SELECT lg_AJUSTEMENTDETAIL_ID FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID IN (SELECT id FROM e2e_d81_aj));"
    + "DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE entity_ref IN (SELECT id FROM e2e_d81_aj));"
    + "DELETE FROM notification WHERE entity_ref IN (SELECT id FROM e2e_d81_aj);"
    + "DELETE FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID IN (SELECT id FROM e2e_d81_aj);"
    + "DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (SELECT id FROM e2e_d81_aj); DROP TEMPORARY TABLE e2e_d81_aj;"
    + "DELETE FROM hmvtproduit WHERE pkey LIKE '" + BL + "-%'; DELETE FROM mvttransaction WHERE pkey = '" + BL + "';"
    + "DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID"
    + " AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON = '" + REF + "';"
    + "DELETE FROM t_warehouse WHERE str_REF_LIVRAISON = '" + REF + "'; DELETE FROM t_lot WHERE str_REF_LIVRAISON = '" + REF + "';"
    + "DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE entity_ref = '" + BL + "');"
    + "DELETE FROM notification WHERE entity_ref = '" + BL + "';"
    + "DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '" + BL + "'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '" + BL + "';"
    + "DELETE FROM t_order_detail WHERE lg_ORDER_ID = '" + ORD + "'; DELETE FROM t_order WHERE lg_ORDER_ID = '" + ORD + "';"
    + "DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (" + LISTE + ") AND dt_CREATED >= '" + DEBUT + "';"
    + "DELETE d FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID WHERE s.str_COMMENTAIRE LIKE '" + M81 + "%';"
    + "DELETE FROM t_suggestion_reserve WHERE str_COMMENTAIRE LIKE '" + M81 + "%';"
    + "DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (" + LISTE + ") AND dt_CREATED >= '" + DEBUT + "';"
    + "DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE '" + M81 + "%';");
  /* fiches et stocks remis a l'identique : les declencheurs de t_famille et t_famille_stock posent dt_UPDATED = NOW() a
     chaque ecriture (et une ligne d'historique) ; chaque ligne est donc reecrite a l'heure de sa derniere mise a jour
     d'origine (SET TIMESTAMP), puis l'historique ecrit pendant l'essai est retire. Par UPDATE, jamais par INSERT ... ON
     DUPLICATE KEY UPDATE : celui-ci passe aussi par le declencheur d'insertion, qui remet le prix moyen pondere a 0 et
     change dt_LAST_MOUVEMENT et dt_CREATED */
  if (existe('e2e_d81_' + SUF + '_t_famille')) {
    const etapes = [];
    SAUVE.forEach((t) => {
      const bk = 'e2e_d81_' + SUF + '_' + t;
      const pk = q("SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "' AND CONSTRAINT_NAME = 'PRIMARY' LIMIT 1");
      const cols = q("SELECT GROUP_CONCAT(CONCAT('a.`', COLUMN_NAME, '` = b.`', COLUMN_NAME, '`')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "'");
      const date = q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "' AND COLUMN_NAME = 'dt_UPDATED'") === '1';
      etapes.push('DELETE FROM ' + t + ' WHERE lg_FAMILLE_ID IN (' + LISTE + ') AND `' + pk + '` NOT IN (SELECT `' + pk + '` FROM ' + bk + ')');
      q('SELECT `' + pk + '` FROM ' + bk).split(/\r?\n/).map((x) => x.trim()).filter(Boolean).forEach((id) => {
        if (date) { etapes.push('SET TIMESTAMP = IFNULL((SELECT UNIX_TIMESTAMP(dt_UPDATED) FROM ' + bk + ' WHERE `' + pk + "` = '" + id + "'), UNIX_TIMESTAMP())"); }
        /* ligne disparue pendant l'essai : recreee, puis remise a l'identique comme les autres */
        etapes.push('INSERT INTO ' + t + ' SELECT * FROM ' + bk + ' WHERE `' + pk + "` = '" + id + "' AND NOT EXISTS (SELECT 1 FROM " + t + ' x WHERE x.`' + pk + "` = '" + id + "')");
        etapes.push('UPDATE ' + t + ' a JOIN ' + bk + ' b ON b.`' + pk + '` = a.`' + pk + '` SET ' + cols + ' WHERE b.`' + pk + "` = '" + id + "'");
        if (date) { etapes.push('SET TIMESTAMP = DEFAULT'); }
      });
    });
    exec(etapes.join(';\n') + ';');
    /* controle de la remise : colonnes encore differentes de la sauvegarde, par table */
    SAUVE.forEach((t) => {
      const bk = 'e2e_d81_' + SUF + '_' + t;
      const pk = q("SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "' AND CONSTRAINT_NAME = 'PRIMARY' LIMIT 1");
      const cols = q("SELECT GROUP_CONCAT(COLUMN_NAME) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "'").split(',');
      const ecarts = q('SELECT CONCAT_WS(\',\', ' + cols.map((c) => "IF(SUM(NOT (a.`" + c + "` <=> b.`" + c + "`)) > 0, '" + c + "', NULL)").join(', ') + ') FROM ' + t + ' a JOIN ' + bk + ' b ON a.`' + pk + '` = b.`' + pk + '`');
      if (ecarts && ecarts !== 'NULL') { console.log('  (remise) ' + t + ' : colonnes encore differentes : ' + ecarts); }
      exec('DROP TABLE ' + bk);
    });
  }
  exec('DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (' + LISTE + ') AND lg_ID > ' + HIST0);
}

(async () => {
  if (PRODUITS.length !== 6) { console.log('FAIL  Précondition : six produits du banc sans mouvement du jour  [' + PRODUITS.join(',') + ']'); process.exit(1); }
  const avant = EMPREINTE();
  SAUVE.forEach((t) => exec('CREATE TABLE e2e_d81_' + SUF + '_' + t + ' AS SELECT * FROM ' + t + ' WHERE lg_FAMILLE_ID IN (' + LISTE + ')'));
  C.ouvrirCaisse();
  let sess = null;
  try {
    /* stocks de depart (rayon | reserve) ; PR1 et PR2 geres en reserve */
    const DEPART = { [PA]: [40, null], [PB]: [30, null], [PC]: [20, null], [PR1]: [10, 30], [PR2]: [25, 5], [PV]: [50, null] };
    PRODUITS.forEach((f) => {
      const [ray, res] = DEPART[f];
      exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + ray + ", int_NUMBER = " + ray + " WHERE lg_FAMILLE_ID = '" + f + "' AND lg_EMPLACEMENT_ID = '1';"
        + "UPDATE t_type_stock_famille SET int_NUMBER = " + ray + " WHERE lg_FAMILLE_ID = '" + f + "' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1'");
      if (res !== null) {
        exec("UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_RESERVE = 0, int_SEUIL_MINI_RAYON = 0 WHERE lg_FAMILLE_ID = '" + f + "';"
          + "INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)"
          + " VALUES ('" + M81 + '-' + f.slice(-6) + "', '" + f + "', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', " + res + ")");
      }
    });
    sess = await C.connecter();
    const { api } = sess;
    const V = C.venteComptant(api);
    const VA = C.venteAssurance(api);
    const tp = C.tiersPayant('D81', '1');
    const cl = await C.clientAssure(api, 'D81', [{ tp, taux: 70 }]);
    const tps = [{ lien: cl.lien(tp), taux: 70, bon: 'B' + SUF }];
    const mvts = (bl, params) => api('GET', '../api/v1/commande/bon/' + bl + '/mouvements?' + params);
    const parLigne = (r) => { const o = {}; ((r && r.lignes) || []).forEach((l) => { o[l.lg_BON_LIVRAISON_DETAIL || l.lg_SUGGESTION_RESERVE_DETAIL_ID] = l; }); return o; };
    const vea = (l) => (l ? [l.qteVendue, l.qteEntree, l.qteAutresSorties].join('/') : 'absente');
    const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)$/;

    /* ---- capacites ---- */
    const par = await api('GET', '../api/v1/reception/parametres');
    ok('A. Capacité : mouvementsPointageBl = true dans v1/reception/parametres (comparaison inchangée)', par.mouvementsPointageBl === true && /^(THEORIQUE|MACHINE)$/.test(par.comparaisonStockBl), JSON.stringify(par));
    const cap = await api('GET', '../api/v1/app-vente/capacites');
    ok('C. Capacité : ticketPreventeTotal = true dans v1/app-vente/capacites', cap.ticketPreventeTotal === true, JSON.stringify(cap).slice(0, 300));

    /* ---- A. BL : vente de PB AVANT la creation des lignes ---- */
    const D0 = utc();
    const stock0 = { [PA]: RAYON(PA), [PB]: RAYON(PB), [PC]: RAYON(PC) };
    await seconde();
    const v0b = await V.vendre({ id: PB, pu: PRIX(PB) }, 2);
    await seconde();
    const LIGNES = [['L1', PA, 5, 0], ['L2', PB, 3, 1], ['L3', PC, 2, 0]];
    exec("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
      + " VALUES ('" + ORD + "', '" + REF + "', 3, '" + G + "', '" + ADMIN + "', 'is_Process', NOW(), NOW(), 0, 0, 0);"
      + "INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)"
      + " VALUES ('" + BL + "', '" + REF + "', NOW(), 1000, 0, 1000, '" + ORD + "', 'enable', NOW(), NOW(), '" + ADMIN + "');"
      + LIGNES.map(([d, f, cmde, ug]) => "INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE,"
        + " int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)"
        + " SELECT '" + BL + '-' + d + "', '" + G + "', f.lg_FAMILLE_ID, '" + BL + "', " + cmde + ", " + ug + ", 0, f.int_PRICE, f.int_PRICE, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable',"
        + " NOW(), NOW(), 0, 0, s.int_NUMBER_AVAILABLE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.lg_FAMILLE_ID = '" + f + "';"
        /* le declencheur t_bon_livraison_detail_before_insert remet int_QTE_UG a 0 ; a l'ecran, la saisie d'un lot avec des
           gratuites ecrit les UG de la ligne : meme ecriture ici (comme test-entree-stock-bilan-1311) */
        + "UPDATE t_bon_livraison_detail SET int_QTE_UG = " + ug + " WHERE lg_BON_LIVRAISON_DETAIL = '" + BL + '-' + d + "';").join(''));
    const L = (d) => BL + '-' + d;
    const init = {}; LIGNES.forEach(([d]) => { init[d] = Number(q("SELECT int_INITSTOCK FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '" + L(d) + "'")); });
    const creeLe = (d) => q("SELECT DATE_FORMAT(dt_CREATED - INTERVAL TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), NOW()) SECOND, '%Y-%m-%dT%H:%i:%s') FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '" + L(d) + "'");
    await seconde();

    /* ---- A. mouvements pendant le pointage ---- */
    const v1 = await V.vendre({ id: PA, pu: PRIX(PA) }, 3);
    await seconde();
    const D1 = utc();
    const stock1 = { [PA]: RAYON(PA), [PB]: RAYON(PB), [PC]: RAYON(PC) };
    await seconde();
    const v2 = await V.vendre({ id: PA, pu: PRIX(PA) }, 2);
    const a2 = await api('GET', '../api/v1/vente/annulation/' + v2);
    const a0 = await api('GET', '../api/v1/vente/annulation/' + v0b);
    const pv = await api('POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: PA, itemPu: PRIX(PA), qte: 4, qteServie: 4, devis: false,
      prevente: true, remiseId: '', userVendeurId: ADMIN, venteId: null });
    const preventeComptant = pv.data ? pv.data.lgPREENREGISTREMENTID : null;
    if (preventeComptant) { C.etat.ventes.push(preventeComptant); }
    const va = await VA.vendre(cl, tps, { id: PA, pu: PRIX(PA) }, 2);
    const ajuster = async (f, n) => {
      const c = await api('POST', '../api/v1/ajustement/creeation', { refParent: null, value: n, description: M81, refTwo: f, valueTwo: RAYON(f), valueFour: '1', zone: 'RAYON' });
      const id = c.data && c.data.lgAJUSTEMENTID;
      if (id) { exec("UPDATE t_ajustement SET str_COMMENTAIRE = '" + M81 + "' WHERE lg_AJUSTEMENT_ID = '" + id + "'"); }
      return api('PUT', '../api/v1/ajustement/' + id, { description: M81 });
    };
    const aj1 = await ajuster(PA, 6);
    const aj2 = await ajuster(PA, -2);
    ok('A. Jeu d\'essai : ventes (3, 2 annulée, assurance 2), retour de PB, prévente de 4 en attente, ajustements +6 / -2',
      !!v0b && !!v1 && !!v2 && a2.success === true && a0.success === true && !!preventeComptant && !!va.v && aj1.success === true && aj2.success === true
      && q("SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + preventeComptant + "'") === 'pending'
      && RAYON(PA) === stock0[PA] - 3 - 2 + 6 - 2 && RAYON(PB) === stock0[PB],
      'PA ' + stock0[PA] + ' -> ' + RAYON(PA) + ' ; PB ' + stock0[PB] + ' -> ' + RAYON(PB) + ' ; ' + JSON.stringify([a2.success, a0.success, aj1.success, aj2.success, va.c && va.c.success]));
    await seconde();

    /* THEORIQUE avant l'entree du BL */
    const t1 = await mvts(BL, 'reference=THEORIQUE&depuis=' + encodeURIComponent(D1));
    const T1 = parLigne(t1);
    ok('A. THEORIQUE : une ligne par ligne du BL, jusqua et depuis (création de la ligne) en ISO avec fuseau',
      t1.success === true && t1.reference === 'THEORIQUE' && t1.lignes.length === 3 && iso.test(t1.jusqua)
      && LIGNES.every(([d, f]) => T1[L(d)] && T1[L(d)].lg_FAMILLE_ID === f && iso.test(T1[L(d)].depuis) && T1[L(d)].depuis.startsWith(creeLe(d))),
      JSON.stringify(t1).slice(0, 500));
    ok('A. THEORIQUE (depuis ignoré) : PA vendue 5 (3 + 2 - 2 + 2 assurance, prévente exclue), entrée 6, autres 2 ; PB 0/2/0 (retour) ; PC 0/0/0',
      vea(T1[L('L1')]) === '5/6/2' && vea(T1[L('L2')]) === '0/2/0' && vea(T1[L('L3')]) === '0/0/0',
      LIGNES.map(([d]) => d + ' ' + vea(T1[L(d)])).join(' ; '));

    /* entree du BL pendant le pointage (vrai chemin : lots saisis, puis validerbl) */
    const D2 = utc();
    const stock2 = { [PA]: RAYON(PA), [PB]: RAYON(PB), [PC]: RAYON(PC) };
    await seconde();
    let n = 0;
    for (const [d, , cmde, ug] of LIGNES) {
      await api('POST', '../api/v1/commande/add-lot', { idBonDetail: L(d), qty: cmde + ug, freeQty: ug, numLot: REF + 'L' + (++n), datePeremption: q('SELECT CURDATE() + INTERVAL 2 YEAR') });
    }
    const vbl = await api('PUT', '../api/v1/commande/validerbl/' + BL);
    const recu = {}; LIGNES.forEach(([d]) => { recu[d] = Number(q("SELECT IFNULL(SUM(qteMvt), 0) FROM hmvtproduit WHERE pkey = '" + L(d) + "' AND typeMvt = '01'")); });
    /* L2 porte 1 UG : la quantite entree est celle que la validation du BL ecrit (int_QTE_RECUE), lue en base */
    const recueL2 = Number(q("SELECT int_QTE_RECUE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '" + L('L2') + "'"));
    ok('A. Entrée du BL pendant le pointage : un mouvement d\'entrée par ligne (5, reçu de la ligne avec UG, 2)',
      vbl.success !== false && recu.L1 === 5 && recu.L2 >= 3 && recu.L2 === recueL2 && recu.L3 === 2 && RAYON(PC) === stock2[PC] + 2, JSON.stringify(vbl).slice(0, 200) + ' ' + JSON.stringify(recu));
    await seconde();

    /* THEORIQUE apres l'entree : inchange (entree de CE BL exclue) ; rapprochement avec la base */
    const t2 = await mvts(BL, 'reference=THEORIQUE');
    const T2 = parLigne(t2);
    ok('A. THEORIQUE après l\'entrée du BL : inchangé, l\'entrée de ce BL est exclue (déjà dans le théorique)',
      LIGNES.every(([d]) => vea(T2[L(d)]) === vea(T1[L(d)])), LIGNES.map(([d]) => d + ' ' + vea(T2[L(d)])).join(' ; '));
    ok('A. Rapprochement base (THEORIQUE) : Stock_Init + reçu + entrée - vendue - autres = stock actuel, ligne par ligne',
      LIGNES.every(([d, f]) => { const l = T2[L(d)]; return l && init[d] + recu[d] + l.qteEntree - l.qteVendue - l.qteAutresSorties === RAYON(f); }),
      LIGNES.map(([d, f]) => d + ' ' + init[d] + '+' + recu[d] + '+' + vea(T2[L(d)]) + ' vs ' + RAYON(f)).join(' ; '));

    /* MACHINE */
    const m1 = await mvts(BL, 'reference=MACHINE&depuis=' + encodeURIComponent(D1));
    const M1 = parLigne(m1);
    ok('A. MACHINE depuis D1 : PA 2/11/2 (vente 3 avant D1 exclue, entrée du BL 5 comptée) ; PB 0/(2 + reçu)/0 ; PC 0/2/0 ; depuis rendu = D1',
      m1.success === true && m1.reference === 'MACHINE' && m1.depuis === D1 && vea(M1[L('L1')]) === '2/11/2' && vea(M1[L('L2')]) === '0/' + (2 + recu.L2) + '/0' && vea(M1[L('L3')]) === '0/2/0'
      && LIGNES.every(([d]) => M1[L(d)] && M1[L(d)].depuis === D1),
      m1.depuis + ' ' + LIGNES.map(([d]) => d + ' ' + vea(M1[L(d)])).join(' ; '));
    const m2 = await mvts(BL, 'reference=MACHINE&depuis=' + encodeURIComponent(D2));
    const M2 = parLigne(m2);
    ok('A. MACHINE depuis D2 (juste avant l\'entrée) : seule l\'entrée du BL, 0/5/0, 0/reçu/0, 0/2/0',
      vea(M2[L('L1')]) === '0/5/0' && vea(M2[L('L2')]) === '0/' + recu.L2 + '/0' && vea(M2[L('L3')]) === '0/2/0', LIGNES.map(([d]) => d + ' ' + vea(M2[L(d)])).join(' ; '));
    ok('A. Rapprochement base (MACHINE) : entrée - vendue - autres = stock actuel - stock à D1 et à D2, ligne par ligne',
      LIGNES.every(([d, f]) => { const a = M1[L(d)], b = M2[L(d)]; return a && b && a.qteEntree - a.qteVendue - a.qteAutresSorties === RAYON(f) - stock1[f]
        && b.qteEntree - b.qteVendue - b.qteAutresSorties === RAYON(f) - stock2[f]; }),
      LIGNES.map(([d, f]) => d + ' ' + stock1[f] + '/' + stock2[f] + ' -> ' + RAYON(f)).join(' ; '));
    const m0 = await mvts(BL, 'reference=MACHINE&depuis=' + encodeURIComponent(D0));
    const M0 = parLigne(m0);
    ok('A. Rapprochement base depuis D0 (avant tout) : PA 5/11/2, PB 0/reçu/0 (vente 2 puis annulation 2), PC 0/2/0 ; écart = stock actuel - stock de départ',
      vea(M0[L('L1')]) === '5/11/2' && vea(M0[L('L2')]) === '0/' + recu.L2 + '/0' && vea(M0[L('L3')]) === '0/2/0'
      && LIGNES.every(([d, f]) => { const a = M0[L(d)]; return a && a.qteEntree - a.qteVendue - a.qteAutresSorties === RAYON(f) - stock0[f]; }),
      LIGNES.map(([d]) => d + ' ' + vea(M0[L(d)])).join(' ; '));

    /* rapprochement avec le suivi mouvement article complet du jour (produits sans autre mouvement aujourd'hui) */
    const jour = q('SELECT CURDATE()');
    const suivi = async (f) => {
      const r = await api('GET', '../api/v1/produit/monitoring-complet?start=0&limit=10&dtStart=' + jour + '&dtEnd=' + jour + '&search=' + CIP(f));
      return ((r && r.data) || []).find((x) => x.produitId === f || x.cip === CIP(f)) || null;
    };
    const versSuivi = (s) => {
      const vente = s.qtyVente - Math.abs(s.qtyAnnulation);
      return [Math.max(0, vente), s.qtyEntree + s.qtyAjust + s.qtyDeconEntrant + s.qtyVersRayon + Math.max(0, -vente),
        [s.qtyAjustSortie, s.qtyDecondSortant, s.qtyPerime, s.qtyRetour, s.qtyVersReserve].reduce((a, x) => a + Math.abs(x), 0)].join('/');
    };
    const sA = await suivi(PA), sB = await suivi(PB), sC = await suivi(PC);
    ok('A. Rapprochement suivi mouvement article complet (jour) = MACHINE depuis D0, pour PA, PB et PC',
      !!sA && !!sB && !!sC && versSuivi(sA) === vea(M0[L('L1')]) && versSuivi(sB) === vea(M0[L('L2')]) && versSuivi(sC) === vea(M0[L('L3')]),
      [sA, sB, sC].map((s) => (s ? versSuivi(s) + ' (vente ' + s.qtyVente + ', annul ' + s.qtyAnnulation + ', entrée ' + s.qtyEntree + ', ajust ' + s.qtyAjust + '/' + s.qtyAjustSortie + ')' : 'absent')).join(' ; '));

    /* bornes et refus */
    const un = await mvts(BL, 'reference=THEORIQUE&detailId=' + encodeURIComponent(L('L1')));
    ok('A. detailId : la seule ligne demandée', un.success === true && un.lignes.length === 1 && un.lignes[0].lg_BON_LIVRAISON_DETAIL === L('L1') && vea(un.lignes[0]) === '5/6/2', JSON.stringify(un).slice(0, 300));
    const sansDepuis = await mvts(BL, 'reference=MACHINE');
    const futur = await mvts(BL, 'reference=MACHINE&depuis=2099-01-01T00:00:00Z');
    ok('A. MACHINE sans depuis ou depuis futur : 0 / 0 sur toutes les lignes (même à 0, une ligne par ligne)',
      sansDepuis.success === true && futur.success === true && sansDepuis.lignes.length === 3 && futur.lignes.length === 3
      && sansDepuis.lignes.concat(futur.lignes).every((l) => l.qteVendue === 0 && l.qteEntree === 0 && l.qteAutresSorties === 0),
      JSON.stringify([sansDepuis.lignes, futur.lignes]).slice(0, 300));
    const inconnu = await mvts('E2E-D81-INCONNU', 'reference=THEORIQUE');
    const mauvaiseRef = await mvts(BL, 'reference=REEL');
    const autreLigne = await mvts(BL, 'reference=THEORIQUE&detailId=ligne-inconnue');
    ok('A. Refus : BL inconnu, référence invalide, ligne hors du BL : {success:false, msg}',
      inconnu.success === false && !!inconnu.msg && mauvaiseRef.success === false && !!mauvaiseRef.msg && autreLigne.success === false && !!autreLigne.msg,
      JSON.stringify([inconnu, mauvaiseRef, autreLigne]).slice(0, 300));
    const brut = await fetch((process.env.BASE || 'http://localhost:8080/prestige') + '/api/v1/commande/bon/' + BL + '/mouvements?reference=MACHINE');
    ok('A. Sans session : 401', brut.status === 401, brut.status);
    ok('A. Jamais négatif (toutes les réponses)', [t1, t2, m0, m1, m2, un].every((r) => (r.lignes || []).every((l) => l.qteVendue >= 0 && l.qteEntree >= 0 && l.qteAutresSorties >= 0)));

    /* ---- B. controle de la reserve ---- */
    const sr = (u) => '../api/v1/suggestion-reserve/' + u;
    const motifs = await api('GET', sr('motifs'));
    const lm = motifs.liste || motifs.data || [];
    const motif = (cat) => ((lm.find((m) => (m.categorie || '').toUpperCase() === cat) || lm[0]) || {}).id;
    const creer = async (categorie, items) => (await api('POST', sr('creer'), { categorie, motifId: motif(categorie), commentaire: M81 + ' ' + categorie,
      items: items.map(([f, x]) => ({ lg_FAMILLE_ID: f, int_QTE: x })) })).lg_SUGGESTION_RESERVE_ID;
    const traiter = async (s) => { await api('PUT', sr(s + '/ouvrir')); const r = await api('PUT', sr(s + '/traiter')); await api('PUT', sr(s + '/liberer')); return r; };
    const R0 = utc();
    const debutR = { [PR1]: [RAYON(PR1), RESERVE(PR1)], [PR2]: [RAYON(PR2), RESERVE(PR2)] };
    await seconde();
    const S1 = await creer('RAYON', [[PR1, 4]]);
    const S2 = await creer('RESERVE', [[PR2, 3]]);
    const tr1 = await traiter(S1), tr2 = await traiter(S2);
    ok('B. Jeu d\'essai : S1 (réserve -> rayon, PR1 x 4) et S2 (rayon -> réserve, PR2 x 3) traitées',
      !!S1 && !!S2 && RAYON(PR1) === 14 && RESERVE(PR1) === 26 && RAYON(PR2) === 22 && RESERVE(PR2) === 8,
      JSON.stringify([tr1, tr2]).slice(0, 200) + ' ' + [RAYON(PR1), RESERVE(PR1), RAYON(PR2), RESERVE(PR2)].join('|'));
    await seconde();
    const p1 = await api('GET', sr(S1 + '/pointage')), p2 = await api('GET', sr(S2 + '/pointage'));
    const ligneP = (p) => ((p && p.lignes) || [])[0] || {};
    ok('B. Entête du pointage : mouvements = true et dt_LECTURE (ISO avec fuseau) ; théorique = stock de la destination en base',
      p1.entete && p1.entete.mouvements === true && iso.test(p1.entete.dt_LECTURE || '') && p2.entete && p2.entete.mouvements === true && iso.test(p2.entete.dt_LECTURE || '')
      && ligneP(p1).int_STOCK_THEORIQUE === RAYON(PR1) && ligneP(p2).int_STOCK_THEORIQUE === RESERVE(PR2),
      JSON.stringify([p1.entete, p2.entete, ligneP(p1).int_STOCK_THEORIQUE, ligneP(p2).int_STOCK_THEORIQUE]).slice(0, 400));
    await seconde();
    const w1 = await V.vendre({ id: PR1, pu: PRIX(PR1) }, 2);
    const re1 = await api('POST', '../api/v1/reserve/reassort', { lg_FAMILLE_ID: PR1, int_NUMBER: 3 });
    const as1 = await api('POST', '../api/v1/reserve/assort', { lg_FAMILLE_ID: PR1, int_NUMBER: 1 });
    const w2 = await V.vendre({ id: PR2, pu: PRIX(PR2) }, 2);
    const as2 = await api('POST', '../api/v1/reserve/assort', { lg_FAMILLE_ID: PR2, int_NUMBER: 4 });
    const re2 = await api('POST', '../api/v1/reserve/reassort', { lg_FAMILLE_ID: PR2, int_NUMBER: 1 });
    ok('B. Mouvements pendant le comptage : ventes 2 et 2, reassort 3, assort 1 (PR1), assort 4, reassort 1 (PR2)',
      !!w1 && !!w2 && [re1, as1, as2, re2].every((r) => r.success !== false), JSON.stringify([re1, as1, as2, re2]).slice(0, 300));
    await seconde();
    const b1 = await api('GET', sr(S1 + '/mouvements?depuis=' + encodeURIComponent(p1.entete.dt_LECTURE)));
    const b2 = await api('GET', sr(S2 + '/mouvements?depuis=' + encodeURIComponent(p2.entete.dt_LECTURE)));
    const B1 = parLigne(b1)[ligneP(p1).lg_SUGGESTION_RESERVE_DETAIL_ID], B2 = parLigne(b2)[ligneP(p2).lg_SUGGESTION_RESERVE_DETAIL_ID];
    ok('B. Destination rayon (PR1) : vendue 2, entrée 3 (réserve -> rayon), autres 1 (rayon -> réserve)', b1.success === true && vea(B1) === '2/3/1' && b1.depuis === p1.entete.dt_LECTURE, JSON.stringify(b1).slice(0, 300));
    ok('B. Destination réserve (PR2) : vendue 0 (la vente sort du rayon), entrée 4 (assort), autres 1 (reassort)', b2.success === true && vea(B2) === '0/4/1', JSON.stringify(b2).slice(0, 300));
    ok('B. Rapprochement base : théorique du pointage + entrée - vendue - autres = stock de la destination en base',
      B1 && B2 && ligneP(p1).int_STOCK_THEORIQUE + B1.qteEntree - B1.qteVendue - B1.qteAutresSorties === RAYON(PR1)
      && ligneP(p2).int_STOCK_THEORIQUE + B2.qteEntree - B2.qteVendue - B2.qteAutresSorties === RESERVE(PR2),
      [ligneP(p1).int_STOCK_THEORIQUE, vea(B1), RAYON(PR1), ligneP(p2).int_STOCK_THEORIQUE, vea(B2), RESERVE(PR2)].join(' | '));
    /* depuis R0 (avant les suggestions) : tout le jour, rapproche du suivi complet */
    const c1 = parLigne(await api('GET', sr(S1 + '/mouvements?depuis=' + encodeURIComponent(R0))))[ligneP(p1).lg_SUGGESTION_RESERVE_DETAIL_ID];
    const c2 = parLigne(await api('GET', sr(S2 + '/mouvements?depuis=' + encodeURIComponent(R0))))[ligneP(p2).lg_SUGGESTION_RESERVE_DETAIL_ID];
    const s1 = await suivi(PR1), s2 = await suivi(PR2);
    ok('B. Rapprochement suivi complet (jour) : PR1 rayon = vente / vers rayon / vers réserve ; PR2 réserve = vers réserve / vers rayon',
      !!s1 && !!s2 && c1 && c2 && vea(c1) === s1.qtyVente + '/' + s1.qtyVersRayon + '/' + s1.qtyVersReserve && vea(c2) === '0/' + s2.qtyVersReserve + '/' + s2.qtyVersRayon
      && c1.qteEntree - c1.qteVendue - c1.qteAutresSorties === RAYON(PR1) - debutR[PR1][0] && c2.qteEntree - c2.qteAutresSorties === RESERVE(PR2) - debutR[PR2][1],
      vea(c1) + ' vs ' + (s1 && [s1.qtyVente, s1.qtyVersRayon, s1.qtyVersReserve].join('/')) + ' ; ' + vea(c2) + ' vs ' + (s2 && [s2.qtyVersReserve, s2.qtyVersRayon].join('/')));
    const bUn = await api('GET', sr(S1 + '/mouvements?depuis=' + encodeURIComponent(p1.entete.dt_LECTURE) + '&detailId=' + ligneP(p1).lg_SUGGESTION_RESERVE_DETAIL_ID));
    const bAutre = await api('GET', sr(S1 + '/mouvements?depuis=' + encodeURIComponent(p1.entete.dt_LECTURE) + '&detailId=inconnue'));
    const bVide = await api('GET', sr(S1 + '/mouvements'));
    const bInconnue = await api('GET', sr('E2E-D81-INCONNUE/mouvements?depuis=' + encodeURIComponent(R0)));
    ok('B. detailId, ligne inconnue, depuis absent (0/0/0), suggestion inconnue',
      bUn.success === true && bUn.lignes.length === 1 && vea(bUn.lignes[0]) === '2/3/1' && bAutre.success === false && bVide.success === true
      && vea(bVide.lignes[0]) === '0/0/0' && bInconnue.success === false, JSON.stringify([bUn, bAutre, bVide, bInconnue]).slice(0, 400));
    const ctl = await api('PUT', sr(S2 + '/controler'), { observation: M81 });
    const p2c = await api('GET', sr(S2 + '/pointage'));
    ok('B. Suggestion contrôlée : théorique figé, mouvements = false, plus de dt_LECTURE', ctl.success !== false && p2c.entete && p2c.entete.mouvements === false && !('dt_LECTURE' in p2c.entete),
      JSON.stringify(p2c.entete).slice(0, 300));

    /* ---- C. ticket de prevente assurance ---- */
    const pa = await api('POST', '../api/v1/vente/add/assurance', { typeVenteId: '2', natureVenteId: '1', produitId: PV, itemPu: PRIX(PV), qte: 3, qteServie: 3, devis: false,
      remiseId: null, venteId: null, userVendeurId: ADMIN, tierspayants: VA.params(tps), clientId: cl.clientId, ayantDroitId: cl.ayantDroitId, prevente: true });
    const pva = pa.data ? pa.data.lgPREENREGISTREMENTID : null;
    if (pva) { C.etat.ventes.push(pva); }
    const total = Number(q("SELECT IFNULL(int_PRICE, 0) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + pva + "'"));
    ok('C. Jeu d\'essai : prévente assurance de 3 (en attente), total en base = 3 x prix', !!pva && total === 3 * PRIX(PV)
      && q("SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + pva + "'") === 'pending', JSON.stringify(pa).slice(0, 200) + ' total ' + total);
    const chiffres = (s) => String(s).replace(/[^0-9]/g, '');
    for (const mm of [58, 80]) {
      const t = await api('GET', '../api/v1/vente/ticket/prevente/' + pva + '/image/texte?largeur=' + mm);
      const texte = JSON.stringify(t);
      const m = texte.match(/Total vente[^0-9]{0,40}([0-9][0-9 .\u00a0\u202f]*)/);
      ok('C. ' + mm + ' mm : « Total vente » sur le ticket de prévente assurance = total de la vente en base', !!m && chiffres(m[1]) === String(total)
        && texte.indexOf('Total vente') < texte.search(/NET/), (m ? m[0] : texte.slice(0, 300)));
      const img = await api('GET', '../api/v1/vente/ticket/prevente/' + pva + '/image?largeur=' + mm + '&dpi=203');
      const tk = (img.tickets || [])[0];
      ok('C. ' + mm + ' mm : image PNG servie à la bonne largeur', img.success === true && !!tk && tk.largeurPoints === (mm === 58 ? 384 : 576) && !!tk.png, JSON.stringify(img).slice(0, 160));
      const tc = await api('GET', '../api/v1/vente/ticket/prevente/' + preventeComptant + '/image/texte?largeur=' + mm);
      ok('C. ' + mm + ' mm : prévente comptant sans « Total vente » (le net est le total)', tc.success !== false && !JSON.stringify(tc).includes('Total vente') && /NET/.test(JSON.stringify(tc)), JSON.stringify(tc).slice(0, 200));
    }
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    retirer();
    const apres = EMPREINTE();
    ok('Bilan : base identique avant / après (fiches, stocks, mouvements, lots, BL, ventes, ajustements, suggestions, en-têtes)', apres === avant,
      avant.split(' ').filter((x, i) => x !== apres.split(' ')[i]).join(' ') + ' => ' + apres.split(' ').filter((x, i) => x !== avant.split(' ')[i]).join(' '));
    process.exit(C.bilan() ? 1 : 0);
  }
})();
