/* Retour fournisseur du 10/12, relecture : deux postes engagent EN MEME TEMPS deux retours de la meme ligne de BL
 * (3 boites chacun, 3 recues). Un seul doit passer : sans verrou pris avant toute lecture, le second ne voyait pas le
 * premier (lecture figee, REPEATABLE READ) et les deux passaient le plafond.
 * Deux sessions de navigateur, la meme demande que le bouton « Mettre en attente » de l'ecran, envoyee ensemble ;
 * 12 tours. La simultaneite ne se clique pas : c'est le seul test de ce lot qui envoie la demande sans le bouton.
 * Donnees d'essai (prefixe E2E-RS-) retirees a la fin ; rien n'est valide, le stock ne bouge pas.
 * Lancement seul : node src/test/e2e/retours/test-retour-plafond-simultane-1012.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const M = 'E2E-RS-';
const RECU = 3, TOURS = 12;
const [P, G1] = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.lg_GROSSISTE_ID) FROM t_famille f"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_PAF > 0 AND f.int_PRICE > 0 AND s.int_NUMBER_AVAILABLE BETWEEN 10 AND 50"
  + " AND f.lg_GROSSISTE_ID IS NOT NULL AND LENGTH(f.int_CIP) >= 6 ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET 11").split('|');
const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MOTIF = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1');
const BL = M + 'BL', LIGNE = BL + '-D', ORDRE = M + 'O', A = M + 'A', B = M + 'B';

function retirer() {
  exec(`DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID LIKE '${M}%';`
    + `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID LIKE '${M}%'; DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID LIKE '${M}%';`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}';`
    + `DELETE FROM t_order WHERE lg_ORDER_ID = '${ORDRE}';`);
}
function poser() {
  const [paf, prix, zone] = q(`SELECT CONCAT_WS('|', int_PAF, int_PRICE, IFNULL(lg_ZONE_GEO_ID, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${P}'`).split('|');
  const quand = 'NOW() - INTERVAL 2 HOUR';
  let s = `INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` VALUES ('${ORDRE}', '${ORDRE}', 1, '${G1}', '${ADMIN}', 'is_Closed', ${quand}, ${quand}, 0, 0, 0);`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${BL}', 'E2ERS${String(Date.now()).slice(-5)}', ${quand}, ${RECU * paf}, 0, ${RECU * paf}, '${ORDRE}', 'is_Closed', ${quand}, ${quand}, '${ADMIN}');`
    + `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT)`
    + ` VALUES ('${LIGNE}', '${G1}', '${P}', '${BL}', ${RECU}, 0, ${RECU}, ${prix}, ${prix}, ${paf}, ${paf}, ${zone ? `'${zone}'` : 'NULL'}, 'is_Closed', ${quand}, ${quand}, 0);`;
  for (const id of [A, B]) {
    s += `INSERT INTO t_retour_fournisseur (lg_RETOUR_FRS_ID, str_REF_RETOUR_FRS, lg_BON_LIVRAISON_ID, lg_GROSSISTE_ID, lg_USER_ID, dt_DATE, str_REPONSE_FRS, str_COMMENTAIRE, str_STATUT, dt_CREATED, dt_UPDATED, dl_AMOUNT)`
      + ` VALUES ('${id}', '${id.slice(-12)}', '${BL}', '${G1}', '${ADMIN}', NOW(), '', '', 'is_Process', NOW(), NOW(), 0);`
      + `INSERT INTO t_retour_fournisseur_detail (lg_RETOUR_FRS_DETAIL, lg_RETOUR_FRS_ID, lg_FAMILLE_ID, lg_MOTIF_RETOUR, int_NUMBER_RETURN, int_STOCK, str_STATUT, dt_CREATED, dt_UPDATED, int_NUMBER_ANSWER, int_PAF, bonLivraisonDetail_id)`
      + ` VALUES ('${id}-D', '${id}', '${P}', '${MOTIF}', ${RECU}, 0, 'is_Process', NOW(), NOW(), 0, 0, '${LIGNE}');`;
  }
  exec(s);
}
const remettreEnSaisie = () => exec(`UPDATE t_retour_fournisseur SET str_STATUT = 'is_Process', dt_ATTENTE = NULL, lg_USER_ATTENTE = NULL WHERE lg_RETOUR_FRS_ID LIKE '${M}%';`
  + `DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID LIKE '${M}%';`);
const enAttente = () => Number(q(`SELECT COUNT(*) FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID LIKE '${M}%' AND str_STATUT = 'is_Waiting'`));

(async () => {
  retirer();
  ok('Précondition : un produit en stock, un motif de retour', !!P && !!G1 && !!MOTIF, P);
  poser();
  const b = await ENV_E2E.lancer(chromium);
  try {
    const session = async () => {
      const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
      await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
      await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
      await p.waitForURL('**/general/**', { timeout: 60000 });
      await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
      return p;
    };
    const p1 = await session(), p2 = await session();
    const envoi = (p, id) => p.evaluate((ref) => fetch('../api/v1/retourfournisseur/mettre-en-attente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref }) }).then((r) => r.json()).catch((e) => ({ success: false, msg: String(e) })), id);
    let deux = 0, aucun = 0; const detail = [];
    for (let i = 0; i < TOURS; i++) {
      remettreEnSaisie();
      const [ra, rb] = await Promise.all([envoi(p1, A), envoi(p2, B)]);
      const n = enAttente();
      if (n === 2) { deux++; }
      if (n === 0) { aucun++; detail.push(String(ra.msg).slice(0, 80) + ' / ' + String(rb.msg).slice(0, 80)); }
    }
    ok(`Deux mises en attente simultanées sur la même ligne de BL (${TOURS} tours) : jamais les deux ensemble`, deux === 0, deux + ' tour(s) où les deux retours sont passés (6 boîtes pour 3 reçues)');
    ok('À chaque tour, un des deux retours passe', aucun === 0, aucun + ' tour(s) sans aucun retour passé ; ' + detail.slice(0, 2).join(' | '));
    remettreEnSaisie();
    const seul = await envoi(p1, A), second = await envoi(p2, B);
    ok('L\'un après l\'autre : le premier passe, le second est refusé avec le message du plafond', seul.success === true && second.success === false && /en attente de validation/.test(String(second.msg)), JSON.stringify(second).slice(0, 300));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    await b.close();
    retirer();
    ok('Données d\'essai retirées', q(`SELECT COUNT(*) FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID LIKE '${M}%'`) === '0' && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
