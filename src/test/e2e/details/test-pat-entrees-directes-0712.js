/* GESTION DES DETAILS, 07/12 : PAT = PAF SUR LES DEUX ENTREES DIRECTES DE CREATION D'UN DETAIL.
 *
 * Decision de l'utilisateur (07/12) : PAF et PAT ne sont pas independants. La creation individuelle (create-detail) et la
 * serie posent PAT = PAF depuis aeae95be5 ; Codex (contre-verification de aeae95be5) signale deux entrees sans ecran
 * qui ecrivaient encore le PAT recu :
 *  J1. ws_transaction.jsp?mode=decondition (ancienne creation du detail) : boite A, contenance 4, PAF 250, PAT 999 ;
 *      attendu : fiche detail CIP A + « D », PAF 250, PAT 250 ; codes grossistes du detail au PAF ;
 *  R1. POST v1/produit/create, fiche marquee detail (boolDeconditionne 1, parent boite B), PAF 130, PAT 777 : PAT 130 ;
 *      (cette route echoue aujourd'hui pour tout article : identifiant de 36 caracteres, t_famille_history en a 30 ;
 *      R1 a R3 exigent alors qu'aucune fiche ne soit ecrite et que la reponse ne soit pas un succes)
 *  R2. meme route, detail sans PAT envoye, PAF 95 : PAT 95 ;
 *  R3. meme route, article ordinaire (non detail, sans parent), PAF 400, PAT 450 : PAT 450 garde (la regle ne vise que
 *      les details : pas de regression sur la creation d'un article).
 * Session du compte de test (meme cookie que l'ecran). Bilan : toutes les tables a colonne lg_FAMILLE_ID relues pour
 * les fiches creees ; tout est retire et les boites sont remises a l'identique.
 * Lancement seul : node src/test/e2e/details/test-pat-entrees-directes-0712.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const liste = (ids) => "('" + ids.join("','") + "')";
const LIBRE = " f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0"
  + " AND f.int_CIP REGEXP '^[0-9]{7}$' AND f.int_PAF > 0 AND f.int_PRICE > f.int_PAF AND CHAR_LENGTH(f.str_NAME) <= 50 AND f.lg_GROSSISTE_ID IS NOT NULL"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille x WHERE x.int_CIP = CONCAT(f.int_CIP, 'D'))"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.str_CODE_ARTICLE = CONCAT(f.int_CIP, 'D'))"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille d WHERE d.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID)"
  + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')";
const B = q("SELECT GROUP_CONCAT(CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.lg_GROSSISTE_ID, f.str_NAME) ORDER BY f.int_CIP SEPARATOR '#') FROM (SELECT f.* FROM t_famille f WHERE"
  + LIBRE + ' ORDER BY f.int_CIP LIMIT 3 OFFSET 11) f').split('#').map((l) => { const c = l.split('|'); return { id: c[0], cip: c[1], gros: c[2], nom: c[3] }; });
const [BA, BB, BC] = B;
const BOITES = B.map((b) => b.id);
const ETAT_BOITE = "CONCAT_WS('|', lg_FAMILLE_ID, str_NAME, int_CIP, int_PRICE, int_PAF, int_PAT, IFNULL(int_NUMBERDETAIL, 'NULL'), IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), IFNULL(bool_DECONDITIONNE, 'NULL'), str_STATUT)";
const etatBoites = () => q('SELECT GROUP_CONCAT(' + ETAT_BOITE + " ORDER BY lg_FAMILLE_ID SEPARATOR '#') FROM t_famille WHERE lg_FAMILLE_ID IN " + liste(BOITES));
/* code CIP libre de 7 chiffres, pour les creations par produit/create */
const cipLibre = (graine) => {
  for (let n = graine; n < graine + 500; n++) {
    const c = String(n);
    if (q("SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '" + c + "%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '" + c + "%')") === '0') { return c; }
  }
  return null;
};
/* fiches creees par le test : enfants des boites, ou CIP d'essai */
const cips = [];
const creees = () => q("SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE dt_CREATED >= '" + DEBUT + "' AND (lg_FAMILLE_PARENT_ID IN " + liste(BOITES)
  + (cips.length ? ' OR int_CIP IN ' + liste(cips) + ' OR ' + cips.map((c) => "int_CIP LIKE '" + c + "%'").join(' OR ') : '') + ')').split(',').filter(Boolean);
/* toutes les tables qui portent une colonne lg_FAMILLE_ID (sauf t_famille) */
const TABLES = q("SELECT GROUP_CONCAT(TABLE_NAME) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'lg_FAMILLE_ID' AND TABLE_NAME <> 't_famille'"
  + " AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE')").split(',').filter(Boolean);
const traces = (ids) => (ids.length ? TABLES.map((t) => [t, Number(q('SELECT COUNT(*) FROM `' + t + '` WHERE lg_FAMILLE_ID IN ' + liste(ids)))]).filter((x) => x[1] > 0) : []);
const autresTraces = (ids) => (ids.length ? Number(q('SELECT (SELECT COUNT(*) FROM notification WHERE entity_ref IN ' + liste(ids) + ') + (SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG IN ' + liste(ids)
  + " OR (dt_CREATED >= '" + DEBUT + "' AND str_TYPE_LOG IN " + liste(cips.concat(B.map((b) => b.cip + 'D'))) + '))')) : 0);

function nettoyer(avant) {
  const ids = creees();
  if (ids.length) {
    for (const [t] of traces(ids)) { exec('DELETE FROM `' + t + '` WHERE lg_FAMILLE_ID IN ' + liste(ids)); }
    exec('DELETE FROM notification WHERE entity_ref IN ' + liste(ids) + '; DELETE FROM t_event_log WHERE str_TYPE_LOG IN ' + liste(ids) + ';'
      + ' DELETE FROM t_famille WHERE lg_FAMILLE_ID IN ' + liste(ids) + ';');
  }
  exec("DELETE FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND str_TYPE_LOG IN " + liste(cips.concat(B.map((b) => b.cip + 'D'))) + ';');
  for (const [id, v] of Object.entries(avant)) {
    if (!/^(0|1|NULL)$/.test(v.exist) || !/^(-?[0-9]+|NULL)$/.test(v.nb)) { continue; }
    exec('UPDATE t_famille SET bool_DECONDITIONNE_EXIST = ' + v.exist + ', int_NUMBERDETAIL = ' + v.nb + " WHERE lg_FAMILLE_ID = '" + id + "'"
      + ' AND (bool_DECONDITIONNE_EXIST <=> ' + v.exist + ' AND int_NUMBERDETAIL <=> ' + v.nb + ') = 0;');
  }
  /* Codex (07/12) : l'historique des boites est retire APRES leur remise (la remise elle-meme en ecrit une ligne) */
  exec('DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN ' + liste(BOITES) + " AND dt_CREATED >= '" + DEBUT + "';");
}
const historiqueBoites = () => q('SELECT COUNT(*) FROM t_famille_history WHERE lg_FAMILLE_ID IN ' + liste(BOITES) + " AND dt_CREATED >= '" + DEBUT + "'");
/* reponse de succes de produit/create : la route rend success « 1 » (chaine) ; une erreur doit avoir un statut HTTP d'erreur */
const echec = (r) => r.success !== true && r.success !== '1' && r.success !== 1 && r.http >= 400;

(async () => {
  if (B.length < 3 || B.some((b) => !b.id || !b.gros)) {
    ok('Préparation : trois boîtes sans détail', false, JSON.stringify(B));
    process.exit(1);
  }
  const avant = {};
  for (const id of BOITES) {
    const r = q("SELECT CONCAT_WS('|', IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
    avant[id] = { exist: r[0], nb: r[1] };
  }
  const boitesAvant = etatBoites();
  ok('Préparation : boîtes A ' + BA.cip + ', B ' + BB.cip + ', C ' + BC.cip + ' relevées', !!boitesAvant);
  let sess;
  try {
    sess = await A.connecter();
    const fiche = (where) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', int_CIP, int_PAF, int_PAT, IFNULL(bool_DECONDITIONNE, 'NULL'), IFNULL(lg_FAMILLE_PARENT_ID, 'NULL')) SEPARATOR '#'), '') FROM t_famille WHERE dt_CREATED >= '" + DEBUT + "' AND " + where);

    /* J1 : ancienne creation du detail (JSP), formulaire comme l'ancien ecran */
    const j1 = await sess.p.evaluate(async (corps) => {
      const r = await fetch('../webservices/sm_user/famille/ws_transaction.jsp?mode=decondition', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(corps).toString() });
      return { http: r.status, texte: (await r.text()).slice(0, 300) };
    }, { lg_FAMILLE_ID: BA.id, str_DESCRIPTION: BA.nom, str_NAME: BA.nom, int_PRICE: '400', int_PRICE_TIPS: '400', int_TAUX_MARQUE: '0', int_PAF: '250', int_PAT: '999', int_S: '0',
      int_CIP: BA.cip, lg_GROSSISTE_ID: BA.gros, int_QTEDETAIL: '4', bool_DECONDITIONNE: '1', int_QUANTITY_STOCK: '0' });
    const fj1 = fiche("lg_FAMILLE_PARENT_ID = '" + BA.id + "'");
    const gj1 = q("SELECT IFNULL(GROUP_CONCAT(DISTINCT int_PAF), '') FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_PARENT_ID = '" + BA.id + "' AND dt_CREATED >= '" + DEBUT + "')");
    ok('J1. JSP mode=decondition, PAF 250, PAT envoyé 999 : fiche détail ' + BA.cip + 'D, PAT = PAF = 250, codes grossistes à 250',
      /success:"1"/.test(j1.texte) && fj1 === [BA.cip + 'D', 250, 250, 1, BA.id].join('|') && gj1 === '250', 'HTTP ' + j1.http + ' / fiche ' + fj1 + ' / codes ' + gj1 + ' / ' + j1.texte.replace(/\s+/g, ' ').slice(0, 160));

    /* R1, R2, R3 : v1/produit/create */
    const creer = (corps) => sess.api('POST', '../api/v1/produit/create', corps);
    const base = (cip, nom) => ({ intCip: cip, strName: nom, strDescription: nom, intPrice: 500, intPriceTips: 500, intTauxMarque: 0, intS: 0, lgGrossisteId: BB.gros,
      intQteDetail: 1, boolReserve: false, intSeuilReserve: 0, intStockReaprovisonement: 0, intQteReapprovisionnement: 0, intQuantityStock: 0 });
    const c1 = cipLibre(9971100), c2 = cipLibre(9972200), c3 = cipLibre(9973300);
    cips.push(c1, c2, c3);
    ok('Préparation : trois CIP libres', !!(c1 && c2 && c3), [c1, c2, c3].join(' '));
    const r1 = await creer(Object.assign(base(c1, 'ZZE2E PAT R1 DET'), { intPaf: 130, intPat: 777, boolDeconditionne: 1, lgFamilleParentId: BB.id }));
    const f1 = fiche("int_CIP LIKE '" + c1 + "%'");
    /* route en echec pour tout article sur cette base (identifiant de 36 caracteres, t_famille_history.lg_FAMILLE_ID en
       a 30) : l'exigence porte sur toute fiche detail qu'elle ecrirait */
    const etat = (r) => (r.http === 500 ? 'route en échec (500, préexistant), aucune fiche' : 'réponse ' + r.http);
    console.log('produit/create : ' + etat(r1));
    ok('R1. produit/create, détail (parent ' + BB.cip + '), PAF 130, PAT envoyé 777 : aucune fiche détail à PAT ≠ PAF (PAT = PAF = 130 si créée)', f1 === '' ? echec(r1) : /\|130\|130\|1\|/.test(f1) && f1.split('#').length === 1, JSON.stringify(r1).slice(0, 120) + ' / ' + f1);
    const r2 = await creer(Object.assign(base(c2, 'ZZE2E PAT R2 DET'), { intPaf: 95, boolDeconditionne: 1, lgFamilleParentId: BC.id }));
    const f2 = fiche("int_CIP LIKE '" + c2 + "%'");
    ok('R2. produit/create, détail (parent ' + BC.cip + '), PAF 95, sans PAT : aucune fiche détail à PAT ≠ PAF (PAT = PAF = 95 si créée)', f2 === '' ? echec(r2) : /\|95\|95\|1\|/.test(f2) && f2.split('#').length === 1, JSON.stringify(r2).slice(0, 120) + ' / ' + f2);
    const r3 = await creer(Object.assign(base(c3, 'ZZE2E PAT R3'), { intPaf: 400, intPat: 450, boolDeconditionne: 0 }));
    const f3 = fiche("int_CIP LIKE '" + c3 + "%'");
    ok('R3. produit/create, article ordinaire, PAF 400, PAT 450 : PAT 450 gardé si créé (la règle ne vise que les détails)', f3 === '' ? echec(r3) : /\|400\|450\|0\|NULL$/.test(f3) && f3.split('#').length === 1, JSON.stringify(r3).slice(0, 120) + ' / ' + f3);

    /* bilan : rien en dehors des fiches creees et de leurs dependances */
    const ids = creees();
    const attenduFiches = 1 + [f1, f2, f3].filter(Boolean).length;
    ok('Bilan : fiches créées = J1 + celles de produit/create (' + attenduFiches + ')', ids.length === attenduFiches, ids.join(','));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    if (sess) { await require('./commun-deconditionnement').fermer(sess.b); }
    const faites = creees();
    try { nettoyer(avant); } catch (e) { ok('Nettoyage sans erreur', false, e.message); }
    const reste = creees();
    const restes = traces(faites), autres = autresTraces(faites);
    ok('Nettoyage : fiches et dépendances retirées (toutes les tables à lg_FAMILLE_ID, notifications, journal), boîtes remises à l\'identique',
      reste.length === 0 && restes.length === 0 && autres === 0 && etatBoites() === boitesAvant && historiqueBoites() === '0', 'fiches ' + reste.join(',') + ' / ' + JSON.stringify(restes) + ' / autres ' + autres + ' / historique boîtes ' + historiqueBoites());
    A.bilan();
  }
})();
