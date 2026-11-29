/* LENTEURS DU 29/11 : « Vente hebdo » de l'impression detaillee de la feuille de match (fmVenteHebdo).
 *
 * Avant : les ventes des 28 derniers jours etaient relues pour chaque lot de 900 produits, dans une table derivee que
 * MariaDB fusionnait (ordre des tables perdu) : 3 s par lot, 15 a 35 s pour l'impression. Apres : une seule lecture,
 * ventes d'abord par leur date, regroupement dans la requete meme ; seuls les produits de la feuille sont gardes.
 *
 * Controles (base seule, lecture) :
 *  - rapprochement : pour chaque liste, valeur par produit = ANCIENNE requete par lots de 900 (meme ordre des lots,
 *    une valeur ecrasant la precedente comme avant), produit par produit ; produits absents des deux cotes identiques ;
 *  - coherence : valeurs >= 0 ; somme des valeurs <= quantite totale des 28 jours / 4 ; un produit sans vente n'a pas
 *    de valeur ;
 *  - delai : nouvelle lecture < 1 s quelle que soit la taille de la liste.
 * Listes variees : classification d'un trimestre (plusieurs lots), d'un mois filtre grossiste (un lot), produits
 * deconditionnes avec leur parent dans la meme liste, liste d'un seul produit, liste de produits sans vente.
 *
 * Lancement (CODE=ancien pour mesurer l'ancienne lecture) : DB_TEST=appaul E2E_BASE_LIBRE=1 node src/test/e2e/lenteurs-2911/test-vente-hebdo-feuille.js
 */
const C = require('./commun');
const { ok, q, lignes, decaler, nombre } = C;

const EFF = "CASE WHEN f.bool_DECONDITIONNE=1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID<>'' THEN f.lg_FAMILLE_PARENT_ID ELSE f.lg_FAMILLE_ID END";
const QTE = "CASE WHEN f.bool_DECONDITIONNE=1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID<>'' THEN pd.int_QUANTITY/COALESCE(NULLIF(parent.int_NUMBERDETAIL,0),1) ELSE pd.int_QUANTITY END";
const JOINTS = "FROM t_preenregistrement p JOIN t_user u ON p.lg_USER_ID=u.lg_USER_ID JOIN t_preenregistrement_detail pd ON pd.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID"
  + " JOIN t_famille f ON pd.lg_FAMILLE_ID=f.lg_FAMILLE_ID LEFT JOIN t_famille parent ON parent.lg_FAMILLE_ID=f.lg_FAMILLE_PARENT_ID";
const OU = (empl) => `WHERE p.str_STATUT='is_Closed' AND p.b_IS_CANCEL=0 AND p.int_PRICE>0 AND p.lg_TYPE_VENTE_ID<>'5' AND u.lg_EMPLACEMENT_ID='${empl}' AND p.dt_UPDATED >= DATE_SUB(CURDATE(), INTERVAL 28 DAY)`;
const liste = (ids) => "'" + ids.join("','") + "'";

/* ancienne requete (avant le 29/11) : lots de 900, valeur ecrasee par le lot suivant */
function ancienne(ids, empl) {
  const m = new Map();
  for (let i = 0; i < ids.length; i += 900) {
    const lot = liste(ids.slice(i, i + 900));
    lignes(`SELECT t.eff_id, SUM(t.qty_equiv) FROM (SELECT ${EFF} AS eff_id, ${QTE} AS qty_equiv ${JOINTS} ${OU(empl)}`
      + ` AND pd.lg_FAMILLE_ID IN (SELECT cf.lg_FAMILLE_ID FROM t_famille cf WHERE cf.lg_FAMILLE_ID IN (${lot}) OR cf.lg_FAMILLE_PARENT_ID IN (${lot}))) t GROUP BY t.eff_id`)
      .forEach((r) => m.set(r[0], nombre(r[1]) / 4));
  }
  return m;
}
/* nouvelle requete (fmVenteHebdo) */
function nouvelle(ids, empl) {
  const demandes = new Set(ids);
  const m = new Map();
  lignes(`SELECT STRAIGHT_JOIN ${EFF} AS eff_id, SUM(${QTE}) ${JOINTS} ${OU(empl)} GROUP BY eff_id`)
    .forEach((r) => { if (demandes.has(r[0])) { m.set(r[0], nombre(r[1]) / 4); } });
  return m;
}

const derniere = C.derniereVente();
const empl = C.emplacementLogin();
C.installerAnciennes();
try {
  const grossiste = q("SELECT f.lg_GROSSISTE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID=f.lg_FAMILLE_ID WHERE f.lg_GROSSISTE_ID IS NOT NULL GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1");
  const LISTES = [
    ['classification d\'un trimestre (plusieurs lots)', C.appelAncien('abc_par_quantite', decaler(derniere, -91), derniere, empl).map((r) => r[15])],
    ['mois filtré grossiste (un lot)', C.appelAncien('abc_par_quantite', decaler(derniere, -30), derniere, empl, '', '', grossiste).map((r) => r[15])],
    ['déconditionnés et leur parent', lignes("SELECT f.lg_FAMILLE_ID, f.lg_FAMILLE_PARENT_ID FROM t_famille f WHERE f.bool_DECONDITIONNE=1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID<>'' ORDER BY f.lg_FAMILLE_ID LIMIT 600").flat()],
    ['un seul produit', C.appelAncien('abc_par_quantite', decaler(derniere, -30), derniere, empl).slice(0, 1).map((r) => r[15])],
    ['produits sans vente', lignes("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT='disable' ORDER BY lg_FAMILLE_ID LIMIT 50").map((r) => r[0])]
  ];
  const total = nombre(q(`SELECT STRAIGHT_JOIN SUM(${QTE}) ${JOINTS} ${OU(empl)}`)) / 4;
  ok(`Précondition : ventes des 28 derniers jours (${total} boîtes / 4), listes non vides`, LISTES.every((l) => l[1].length > 0), LISTES.map((l) => l[1].length).join(' / '));
  let pire = 0;
  for (const [nom, ids0] of LISTES) {
    const ids = [...new Set(ids0.filter(Boolean))];
    const a = ancienne(ids, empl);
    const t0 = Date.now();
    /* CODE=ancien : l'ancienne lecture a la place de la nouvelle (le test doit alors echouer sur le delai) */
    const n = process.env.CODE === 'ancien' ? ancienne(ids, empl) : nouvelle(ids, empl);
    pire = Math.max(pire, Date.now() - t0);
    const ecarts = [];
    for (const id of ids) {
      const x = a.has(id) ? a.get(id) : null, y = n.has(id) ? n.get(id) : null;
      if (x === null && y === null) { continue; }
      if (x === null || y === null || Math.abs(x - y) > 1e-6) { ecarts.push(`${id} : ancien ${x} / nouveau ${y}`); }
    }
    ok(`${nom} (${ids.length} produits, ${n.size} vendus) : vente hebdo = ancienne requête, produit par produit`, ecarts.length === 0, ecarts.slice(0, 4).join(' ; '));
    const somme = [...n.values()].reduce((s, v) => s + v, 0);
    ok(`${nom} : valeurs >= 0, somme (${somme.toFixed(2)}) <= total des 28 jours / 4`, [...n.values()].every((v) => v >= 0) && somme <= total + 1e-6, '');
  }
  ok(`Délai de la nouvelle lecture < 1 000 ms`, pire < 1000, pire + ' ms');
} catch (x) {
  ok('Déroulement', false, x.stack);
} finally {
  C.retirerAnciennes();
  process.exit(C.bilan() ? 0 : 1);
}
