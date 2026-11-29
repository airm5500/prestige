/* Demande 74 des applications (29/11) : emplacement de la RESERVE (code geographique de la fiche article,
 * t_famille.str_CODE_GEO_ARTICLE_RESERVE, V6.9.78) dans les routes du mobile, a cote de la zone du rayon.
 *
 * Routes appelees comme le fait le mobile, avec la session d'un navigateur connecte par le formulaire :
 *  - GET v1/reserve/articles, ses deux chemins : liste (buildArticleJson) et REASSORT (requete lignesSuggestions) ;
 *  - lignes de suggestion : GET {id}, PUT {id}/ouvrir, GET {id}/compte-rendu, PUT {id}/traiter, PUT {id}/reessayer.
 * Jeu d'essai varie, quatre produits geres en reserve le temps du test :
 *  - P1 : code « E2E-R-03 » entoure d'espaces, zone du rayon ;
 *  - P2 : code accentue « Étagère B-12 », zone du rayon ;
 *  - P3 : code vide (''), SANS zone du rayon ;
 *  - P4 : code absent (NULL), zone du rayon.
 * Rapprochement, produit par produit et route par route : str_CODE_GEO_ARTICLE_RESERVE = fiche en base (espaces
 * retires, '' si vide ou absent) ; lg_ZONE_GEO_ID = libelle de la zone du rayon en base ('' sans zone) ; CIP, nom et
 * quantite proposee = base (rien d'autre ne change).
 * Traitement sans mouvement : les produits sont sortis de la reserve juste avant « traiter » ; chaque ligne echoue
 * (« plus gere en reserve ») et le compte rendu porte quand meme les deux champs ; « reessayer » de meme.
 * Bilan : stocks du rayon et de la reserve inchanges, aucun mouvement de stock ; fiches, stocks de reserve et suggestion
 * d'essai remis ou retires a la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion } = require('../outils/vues');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' });
const q = (s) => sql(s).replace(/\r/g, '').replace(/\n$/, '');
const M = 'E2E-D74-';
const SR = M + 'SR';
const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const EMPL = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + ADMIN + "'");
const CODES = [' E2E-R-03 ', 'Étagère B-12', '', null];
const AVEC_ZONE = [true, true, false, true];
const lit = (v) => (v === null ? 'NULL' : "'" + v.replace(/'/g, "''") + "'");

/* produits du rayon de l'emplacement, sans reserve ni suggestion, CIP unique, zone du rayon renseignee */
const PRODUITS = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fs.lg_EMPLACEMENT_ID = '" + EMPL + "' AND fs.str_STATUT = 'enable'"
  + " JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
  + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_RESERVE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND fs.int_NUMBER_AVAILABLE BETWEEN 1 AND 50"
  + " AND f.int_CIP REGEXP '^[0-9]{6,8}$' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')"
  + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID)"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 4 OFFSET 11").split('\n').filter(Boolean);
const AVANT = PRODUITS.map((id) => q("SELECT CONCAT_WS('|', IFNULL(bool_RESERVE, 'NULL'), IFNULL(int_SEUIL_RESERVE, 'NULL'), IFNULL(int_SEUIL_MINI_RAYON, 'NULL'),"
  + " IFNULL(str_CODE_GEO_ARTICLE_RESERVE, 'NULL'), IFNULL(lg_ZONE_GEO_ID, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'").split('|'));
const stocks = () => q("SELECT GROUP_CONCAT(CONCAT_WS('/', fs.lg_FAMILLE_ID, fs.int_NUMBER_AVAILABLE, fs.int_NUMBER, IFNULL(t.int_NUMBER, '-')) ORDER BY fs.lg_FAMILLE_ID)"
  + " FROM t_famille_stock fs LEFT JOIN t_type_stock_famille t ON t.lg_FAMILLE_ID = fs.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = fs.lg_EMPLACEMENT_ID"
  + " WHERE fs.lg_EMPLACEMENT_ID = '" + EMPL + "' AND fs.lg_FAMILLE_ID IN (" + PRODUITS.map(lit).join(',') + ")");
const mouvements = () => q("SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (" + PRODUITS.map(lit).join(',') + ")");
const DEBUT = q('SELECT NOW()');

function remettre() {
  let s = "DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + SR + "'; DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + SR + "';"
    + " DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE '" + M + "TSF%';";
  PRODUITS.forEach((id, i) => {
    const a = AVANT[i]; const v = (x) => (x === 'NULL' ? 'NULL' : "'" + x.replace(/'/g, "''") + "'");
    s += " UPDATE t_famille SET bool_RESERVE = " + v(a[0]) + ", int_SEUIL_RESERVE = " + v(a[1]) + ", int_SEUIL_MINI_RAYON = " + v(a[2])
      + ", str_CODE_GEO_ARTICLE_RESERVE = " + v(a[3]) + ", lg_ZONE_GEO_ID = " + v(a[4]) + " WHERE lg_FAMILLE_ID = '" + id + "';";
  });
  sql(s);
}

/* attendu pour un produit, lu en base */
const attendu = (id) => {
  const [code, zone, cip, nom] = q("SELECT IFNULL(f.str_CODE_GEO_ARTICLE_RESERVE, ''), IFNULL(z.str_LIBELLEE, ''), f.int_CIP, f.str_NAME FROM t_famille f"
    + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID WHERE f.lg_FAMILLE_ID = '" + id + "'").split('\t');
  return { code: code.trim(), zone, cip, nom };
};
/* toutes les lignes de suggestion d'une reponse, ou qu'elles soient */
const lignesDe = (j) => { const l = []; const voir = (o) => { if (Array.isArray(o)) { o.forEach(voir); } else if (o && typeof o === 'object') {
  if (o.lg_SUGGESTION_RESERVE_DETAIL_ID) { l.push(o); } Object.values(o).forEach(voir); } }; voir(j); return l; };

(async () => {
  ok('Jeu d\'essai : 4 produits du rayon avec zone, hors réserve', PRODUITS.length === 4, PRODUITS.join(','));
  const stocks0 = stocks(), mvt0 = mouvements();
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  const appel = (m, url) => p.evaluate(async ([mm, u]) => { const r = await fetch(u, { method: mm, headers: { 'Content-Type': 'application/json' } });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* non JSON */ } return { s: r.status, j, t: t.slice(0, 300) }; }, [m, url]);
  try {
    /* produits geres en reserve : stock de reserve 5, seuil mini du rayon atteint (proposition de reassort > 0) */
    let s = '';
    PRODUITS.forEach((id, i) => {
      s += "INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)"
        + " VALUES ('" + M + 'TSF' + i + "', '" + id + "', '2', '" + EMPL + "', 'reserve', 'reserve', NOW(), NOW(), 'enable', " + (5 + i) + ");"
        + " UPDATE t_famille f JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fs.lg_EMPLACEMENT_ID = '" + EMPL + "'"
        + " SET f.bool_RESERVE = 1, f.int_SEUIL_MINI_RAYON = fs.int_NUMBER_AVAILABLE + 1, f.int_SEUIL_RESERVE = fs.int_NUMBER_AVAILABLE + " + (2 + i) + ","
        + " f.str_CODE_GEO_ARTICLE_RESERVE = " + lit(CODES[i]) + (AVEC_ZONE[i] ? '' : ', f.lg_ZONE_GEO_ID = NULL') + " WHERE f.lg_FAMILLE_ID = '" + id + "';";
    });
    sql(s);
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* ---- GET v1/reserve/articles : chemin de la liste, puis chemin REASSORT ---- */
    for (const type of ['', 'REASSORT']) {
      for (const [i, id] of PRODUITS.entries()) {
        const a = attendu(id);
        const r = await appel('GET', '../api/v1/reserve/articles?search_value=' + a.cip + '&str_TYPE_TRANSACTION=' + type + '&start=0&limit=20');
        const l = ((r.j && (r.j.results || r.j.data)) || []).find((x) => x.lg_FAMILLE_ID === id);
        const nomRoute = 'articles ' + (type || 'liste') + ' P' + (i + 1);
        ok(nomRoute + ' : str_CODE_GEO_ARTICLE_RESERVE = fiche (« ' + a.code + ' »), lg_ZONE_GEO_ID = zone du rayon (« ' + a.zone + ' »)',
          l && l.str_CODE_GEO_ARTICLE_RESERVE === a.code && l.lg_ZONE_GEO_ID === a.zone && String(l.int_CIP) === a.cip && l.str_NAME === a.nom,
          JSON.stringify(l ? { code: l.str_CODE_GEO_ARTICLE_RESERVE, zone: l.lg_ZONE_GEO_ID, cip: l.int_CIP } : r.t));
      }
    }

    /* ---- suggestion d'essai : une ligne par produit ---- */
    let s2 = "INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, lg_EMPLACEMENT_ID, lg_USER_CREATEUR_ID, dt_CREATED, dt_UPDATED, str_COMMENTAIRE)"
      + " VALUES ('" + SR + "', '" + SR + "', 'RAYON', 'MANUELLE', 'A_TRAITER', '" + EMPL + "', '" + ADMIN + "', NOW(), NOW(), 'E2E demande 74');";
    PRODUITS.forEach((id, i) => {
      s2 += "INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_DEPLACEE, str_ETAT, dt_CREATED, dt_UPDATED)"
        + " VALUES ('" + M + 'D' + i + "', '" + SR + "', '" + id + "', " + (i + 1) + ", 0, 'PROPOSEE', NOW(), NOW());";
    });
    sql(s2);
    const controlerLignes = (nomRoute, r) => {
      const l = lignesDe(r.j);
      const vues = new Map(l.map((x) => [x.lg_FAMILLE_ID, x]));
      const ecarts = PRODUITS.map((id, i) => { const a = attendu(id); const x = vues.get(id);
        return x && x.str_CODE_GEO_ARTICLE_RESERVE === a.code && x.lg_ZONE_GEO_ID === a.zone && String(x.int_CIP) === a.cip && x.int_QTE_PROPOSEE === i + 1
          ? null : 'P' + (i + 1) + '=' + JSON.stringify(x ? { code: x.str_CODE_GEO_ARTICLE_RESERVE, zone: x.lg_ZONE_GEO_ID, q: x.int_QTE_PROPOSEE } : null) + '/' + JSON.stringify(a); }).filter(Boolean);
      ok(nomRoute + ' : 4 lignes, code de la réserve et zone du rayon = fiches en base', r.s === 200 && ecarts.length === 0, r.s + ' ' + (ecarts.join(' ; ') || r.t));
      return l;
    };
    controlerLignes('GET {id}', await appel('GET', '../api/v1/suggestion-reserve/' + SR));
    controlerLignes('PUT {id}/ouvrir', await appel('PUT', '../api/v1/suggestion-reserve/' + SR + '/ouvrir'));
    controlerLignes('GET {id}/compte-rendu', await appel('GET', '../api/v1/suggestion-reserve/' + SR + '/compte-rendu'));
    /* traitement sans mouvement : produits sortis de la reserve, chaque ligne echoue */
    sql("UPDATE t_famille SET bool_RESERVE = 0 WHERE lg_FAMILLE_ID IN (" + PRODUITS.map(lit).join(',') + ")");
    const lt = controlerLignes('PUT {id}/traiter', await appel('PUT', '../api/v1/suggestion-reserve/' + SR + '/traiter'));
    ok('PUT {id}/traiter : chaque ligne en échec « hors réserve », aucun mouvement', lt.length === 4 && lt.every((x) => x.str_ETAT === 'ECHEC' && x.str_CODE_ECHEC === 'PRODUIT_HORS_RESERVE'),
      JSON.stringify(lt.map((x) => x.str_ETAT + '/' + x.str_CODE_ECHEC)));
    const lr = controlerLignes('PUT {id}/reessayer', await appel('PUT', '../api/v1/suggestion-reserve/' + SR + '/reessayer'));
    ok('PUT {id}/reessayer : lignes toujours en échec', lr.length === 4 && lr.every((x) => x.str_ETAT === 'ECHEC'), JSON.stringify(lr.map((x) => x.str_ETAT)));
    ok('Rapprochement : état des lignes en base = réponse', q("SELECT GROUP_CONCAT(str_ETAT ORDER BY lg_SUGGESTION_RESERVE_DETAIL_ID) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + SR + "'") === 'ECHEC,ECHEC,ECHEC,ECHEC');
    ok('Bilan : stocks du rayon et de la réserve inchangés (hors réserve d\'essai), aucun mouvement de stock',
      mouvements() === mvt0 && stocks().replace(/\/(\d+|-)(?=,|$)/g, '') === stocks0.replace(/\/(\d+|-)(?=,|$)/g, ''), stocks0 + ' -> ' + stocks() + ' ; mvt ' + mvt0 + ' -> ' + mouvements());
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    remettre();
    sql("DELETE FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND str_DESCRIPTION LIKE '%" + SR + "%'");
    ok('Nettoyage : suggestion, réserves d\'essai retirées, fiches remises', q("SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + SR + "'") === '0'
      && q("SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE '" + M + "TSF%'") === '0' && stocks() === stocks0
      && PRODUITS.every((id, i) => q("SELECT CONCAT_WS('|', IFNULL(bool_RESERVE, 'NULL'), IFNULL(int_SEUIL_RESERVE, 'NULL'), IFNULL(int_SEUIL_MINI_RAYON, 'NULL'), IFNULL(str_CODE_GEO_ARTICLE_RESERVE, 'NULL'), IFNULL(lg_ZONE_GEO_ID, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'") === AVANT[i].join('|')));
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
