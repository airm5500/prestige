/* PLAN DU 15/12, POINT 5 (SUITE) : UNE VENTE NE PROPOSE JAMAIS DE RANGER EN RESERVE.
 * Constat (base plaque, CIP 8096086) : l'entree d'un BL fait deborder le rayon ; la suggestion du BL propose « ranger 9 ».
 * Une vente suivante reevalue le produit, voit le meme excedent et l'ajoute AUSSI a une suggestion automatique
 * « rayon -> reserve » (« ranger 8 ») : le meme rangement est propose deux fois, le rayon finit sous son seuil mini.
 * Decision de l'utilisateur (15/12) : « la vente ne gere pas les surplus » ; l'excedent n'est range que par la
 * suggestion du BL (ou une suggestion creee a la main). La vente garde le sens « reserve -> rayon » (rayon sous le
 * seuil mini).
 *
 * Jeu d'essai (remis a la fin) : trois produits vendables passes « en reserve » (seuil mini rayon 5, seuil reserve 20) :
 *  - PX : rayon 30 (excedent de 10), reserve 40 ;
 *  - PW : rayon 25 (excedent de 5), reserve 40, quantite vendue 2 (reste 23, toujours en excedent) ;
 *  - PY : rayon 6, reserve 40 (la vente le fait tomber au seuil mini).
 * Parcours : ventes au comptant de PX (1), PW (2), PY (1). Attendu :
 *  1. PX et PW : aucune ligne « rayon -> reserve » creee par la vente (avant : une ligne, « ranger 9 » / « ranger 3 ») ;
 *  2. PY : une ligne « reserve -> rayon » dans une suggestion automatique (non-regression) ;
 *  3. stocks : rayon PX 29, PW 23, PY 5 ; reserve inchangee (40) ;
 *  4. bilan : une seule ligne creee pendant le test (PY), ni plus ni moins.
 * Lancement seul : node src/test/e2e/reserve/test-vente-sans-excedent-1512.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;

const DEBUT_S = q('SELECT NOW() - INTERVAL 1 SECOND');
const SANS_RESERVE = " AND COALESCE(f.bool_RESERVE, 0) = 0 AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')";
let P = [], fiches = [];

/* lignes de suggestion creees pendant le test pour un produit : sens:quantite proposee:etat */
const lignes = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(s.str_CATEGORIE, ':', d.int_QTE_PROPOSEE, ':', d.str_ETAT) ORDER BY d.dt_CREATED), '')"
  + " FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID"
  + " WHERE d.lg_FAMILLE_ID = '" + id + "' AND d.dt_CREATED >= '" + DEBUT_S + "' AND d.lg_SUGGESTION_RESERVE_DETAIL_ID <> 'ZZE2E-P5B-BL-L'");
const reserve = (id) => q("SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '" + id + "' AND lg_TYPE_STOCK_ID = '2'");

function remettre() {
  const ids = P.map((p) => "'" + p.id + "'").join(',') || "''";
  const suggs = q("SELECT IFNULL(GROUP_CONCAT(DISTINCT s.lg_SUGGESTION_RESERVE_ID), '') FROM t_suggestion_reserve s JOIN t_suggestion_reserve_detail d"
    + " ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID WHERE s.dt_CREATED >= '" + DEBUT_S + "' AND s.str_ORIGINE = 'AUTOMATIQUE' AND d.lg_FAMILLE_ID IN (" + ids + ")")
    .split(',').filter(Boolean).map((x) => "'" + x + "'").join(',') || "''";
  exec("DELETE d FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID"
    + " WHERE d.dt_CREATED >= '" + DEBUT_S + "' AND s.str_ORIGINE = 'AUTOMATIQUE' AND d.lg_FAMILLE_ID IN (" + ids + ");"
    + " DELETE s FROM t_suggestion_reserve s WHERE s.lg_SUGGESTION_RESERVE_ID IN (" + suggs + ")"
    + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID);"
    + " DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-P5B-%';"
    + " DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = 'ZZE2E-P5B-BL-L';"
    + " DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = 'ZZE2E-P5B-BL';");
  fiches.forEach((f) => exec("UPDATE t_famille SET bool_RESERVE = " + f.res + ", int_SEUIL_MINI_RAYON = " + f.mini + ", int_SEUIL_RESERVE = " + f.max
    + " WHERE lg_FAMILLE_ID = '" + f.id + "'"));
}

(async () => {
  C.ouvrirCaisse && C.ouvrirCaisse();
  /* PX, PW, PY, PZ : rayon 30, 25, 6, 6 */
  const RAYONS = [30, 25, 6, 6];
  P = RAYONS.map((r, i) => C.produit(40 + i, r, SANS_RESERVE));
  fiches = P.map((p) => { const l = q("SELECT CONCAT_WS('|', IFNULL(bool_RESERVE, 'NULL'), IFNULL(int_SEUIL_MINI_RAYON, 'NULL'), IFNULL(int_SEUIL_RESERVE, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + p.id + "'").split('|');
    return { id: p.id, res: l[0], mini: l[1], max: l[2] }; });
  P.forEach((p, i) => exec("UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_MINI_RAYON = 5, int_SEUIL_RESERVE = 20 WHERE lg_FAMILLE_ID = '" + p.id + "';"
    + " INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)"
    + " VALUES ('ZZE2E-P5B-" + i + "', '" + p.id + "', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', 40)"));
  const [PX, PW, PY, PZ] = P;
  /* suggestion d'un BL deja creee pour PX (« ranger 10 »), telle que l'entree du BL la laisse */
  exec("INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, dt_UPDATED)"
    + " VALUES ('ZZE2E-P5B-BL', 'ZZE2E-P5B-BL', 'RESERVE', 'AUTOMATIQUE', 'A_TRAITER', '1', NOW(), NOW());"
    + " INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_DEPLACEE, str_ETAT, dt_CREATED, dt_UPDATED)"
    + " VALUES ('ZZE2E-P5B-BL-L', 'ZZE2E-P5B-BL', '" + PX.id + "', 10, 0, 'PROPOSEE', NOW(), NOW())");
  const ligneBl = () => q("SELECT CONCAT_WS(':', lg_SUGGESTION_RESERVE_ID, int_QTE_PROPOSEE, str_ETAT, IFNULL(str_MOTIF_LIGNE, '')) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = 'ZZE2E-P5B-BL-L'");
  const blAvant = ligneBl();
  ok('Jeu d\'essai : quatre produits en réserve (seuil mini 5, seuil réserve 20), rayon 30 / 25 / 6 / 6, réserve 40 ; ligne de BL « ranger 10 » sur PX', P.length === 4 && blAvant === 'ZZE2E-P5B-BL:10:PROPOSEE:' && P.every((p, i) => C.stock(p) === RAYONS[i] && reserve(p.id) === '40'),
    P.map((p) => C.stock(p) + '/' + reserve(p.id)).join(' '));

  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  const vente = C.venteComptant(api);
  try {
    const vX = await vente.vendre(PX, 1), vW = await vente.vendre(PW, 2), vY = await vente.vendre(PY, 1);
    ok('Ventes au comptant clôturées : PX 1, PW 2, PY 1', !!vX && !!vW && !!vY);
    /* l'evaluation des suggestions tourne apres la validation de la vente : on attend la ligne de PY (temoin) */
    for (let k = 0; k < 20 && !lignes(PY.id); k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(1500);

    ok('1. PX (rayon 30 → 29, excédent 9) : la vente ne crée aucune ligne « rayon → réserve »', lignes(PX.id) === '', lignes(PX.id));
    ok('1. PW (rayon 25 → 23, excédent 3, quantité 2) : la vente ne crée aucune ligne « rayon → réserve »', lignes(PW.id) === '', lignes(PW.id));
    ok('1. PX : la ligne du BL est intacte (même suggestion, « ranger 10 », proposée)', ligneBl() === blAvant, ligneBl());
    ok('2. PY (rayon 6 → 5, seuil mini) : une ligne « réserve → rayon » de 15 (rayon remis au seuil réserve 20)', lignes(PY.id) === 'RAYON:15:PROPOSEE', lignes(PY.id));

    /* contre-verification de Codex : une ligne « reserve -> rayon » devenue inutile (le rayon est remonte au-dessus du
       seuil reserve, ici par une annulation) est retiree a la vente suivante, comme avant ; sans rien proposer en retour */
    const vZ1 = await vente.vendre(PZ, 1);
    for (let k = 0; k < 20 && !lignes(PZ.id); k++) { await p.waitForTimeout(500); }
    const z1 = lignes(PZ.id);
    exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 25, int_NUMBER = 25 WHERE lg_FAMILLE_ID = '" + PZ.id + "' AND lg_EMPLACEMENT_ID = '1'");
    const vZ2 = await vente.vendre(PZ, 1);
    for (let k = 0; k < 20 && !/SUPPRIMEE/.test(lignes(PZ.id)); k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(1000);
    ok('5. PZ : vente au seuil mini → ligne « réserve → rayon » de 15 ; rayon remonté à 25, nouvelle vente → la ligne est retirée, aucune ligne « rayon → réserve »',
      !!vZ1 && !!vZ2 && z1 === 'RAYON:15:PROPOSEE' && lignes(PZ.id) === 'RAYON:15:SUPPRIMEE' && C.stock(PZ) === 24, z1 + ' → ' + lignes(PZ.id) + ' rayon ' + C.stock(PZ));
    ok('3. Stocks : rayon PX 29, PW 23, PY 5 ; réserve inchangée (40)', C.stock(PX) === 29 && C.stock(PW) === 23 && C.stock(PY) === 5 && P.slice(0, 3).every((x) => reserve(x.id) === '40'),
      P.map((x) => C.stock(x) + '/' + reserve(x.id)).join(' '));
    const ids = P.map((x) => "'" + x.id + "'").join(',');
    const toutes = q("SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE dt_CREATED >= '" + DEBUT_S + "' AND lg_FAMILLE_ID IN (" + ids + ") AND lg_SUGGESTION_RESERVE_DETAIL_ID <> 'ZZE2E-P5B-BL-L'");
    ok('4. Bilan : deux lignes créées pendant le test (PY, PZ), hors ligne du BL préparée, ni plus ni moins', toutes === '2', toutes);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    remettre();
    C.nettoyer();
    ok('Nettoyage : suggestions du test et lignes de stock réserve retirées, fiches remises',
      q("SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE dt_CREATED >= '" + DEBUT_S + "' AND lg_FAMILLE_ID IN (" + (P.map((x) => "'" + x.id + "'").join(',') || "''") + ")") === '0'
      && q("SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-P5B-%'") === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
