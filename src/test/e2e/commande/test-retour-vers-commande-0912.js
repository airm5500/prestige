/* RETOUR FOURNISSEUR TRANSFORME EN COMMANDE : NUMERO ET LIGNES (ANCIEN CODE, orderManagement.createOrder)
 *
 * Demande du 09/12 : l'ancienne creation de commande (orderManagement.createOrder) tire desormais son numero sous verrou,
 * dans une transaction qu'elle ouvre elle-meme. Seul chemin encore servi : retourfournisseur/ws_transaction.jsp,
 * mode passeretourfournisseur (colonne « Commander » de la liste des retours, masquee a l'ecran mais route active).
 * Jeu d'essai : un retour marque ZZE2E de 3 produits, quantites 1, 2 et 5. Attendu :
 *  - une commande, statut « passee », grossiste du retour, numero du jour (date de creation) et compteur = ce numero ;
 *  - ses 3 lignes, quantites du retour, ligne par ligne ;
 *  - le retour et ses lignes clos ;
 *  - bilan : une seule commande creee, rien d'autre.
 * Tout est retire a la fin (commande, lignes, retour, compteur rendu).
 * Lancement seul : node src/test/e2e/commande/test-retour-vers-commande-0912.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const lignes = (s) => { const t = q(s); return t ? t.split('\n') : []; };

const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const GROSSISTE = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1");
const PRODUITS = lignes("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' AND bool_DECONDITIONNE = 0 ORDER BY RAND(912) LIMIT 3");
const QTES = [1, 2, 5];
const RETOUR = 'ZZE2E-RET-' + Date.now();
const nbCommandes = () => Number(q(`SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`));
const compteur = () => q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");

(async () => {
  ok('Précondition : grossiste et produits', !!ID_SA && !!GROSSISTE && PRODUITS.length === 3);
  q(`INSERT INTO t_retour_fournisseur (lg_RETOUR_FRS_ID, str_REF_RETOUR_FRS, lg_GROSSISTE_ID, lg_USER_ID, dt_DATE, str_STATUT, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${RETOUR}', 'ZZE2E', '${GROSSISTE}', '${ID_SA}', NOW(), 'is_Process', NOW(), NOW())`);
  PRODUITS.forEach((p, i) => q(`INSERT INTO t_retour_fournisseur_detail (lg_RETOUR_FRS_DETAIL, lg_RETOUR_FRS_ID, lg_FAMILLE_ID, int_NUMBER_RETURN, str_STATUT, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${RETOUR}-${i}', '${RETOUR}', '${p}', ${QTES[i]}, 'is_Process', NOW(), NOW())`));
  const b = await ENV_E2E.lancer(chromium);
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    const avant = nbCommandes();
    const rep = await p.evaluate(async (id) => (await fetch('../webservices/commandemanagement/retourfournisseur/ws_transaction.jsp',
      { method: 'POST', body: new URLSearchParams({ mode: 'passeretourfournisseur', lg_RETOUR_FRS_ID: id, str_STATUT: 'is_Process' }) })).text(), RETOUR);
    ok('Réponse de succès', /success\s*:\s*"1"/.test(rep), rep.slice(0, 200));
    ok('Bilan : une seule commande créée', nbCommandes() - avant === 1, `${nbCommandes() - avant}`);
    const [id, ref, statut, gros, date] = q(`SELECT lg_ORDER_ID, IFNULL(str_REF_ORDER,''), str_STATUT, lg_GROSSISTE_ID, CONCAT(DAY(dt_CREATED), DATE_FORMAT(dt_CREATED, '%m%Y')) FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}' LIMIT 1`).split('\t');
    ok('Commande passée (plus « en cours »), grossiste du retour', !!statut && statut !== 'is_Process' && gros === GROSSISTE, `${statut} / ${gros === GROSSISTE}`);
    ok('Numéro du jour (date de création de la commande)', !!ref && ref.split('_')[0].replace(/^0/, '') === date, `${ref} pour ${date}`);
    ok('Compteur = ce numéro', !!ref && Number(JSON.parse(compteur())[0].int_last_code) === Number(ref.split('_').pop()), compteur());
    ok('Numéro porté par cette seule commande', Number(q(`SELECT COUNT(*) FROM t_order WHERE str_REF_ORDER = '${ref}'`)) === 1);
    const det = lignes(`SELECT CONCAT(lg_FAMILLE_ID, ':', int_NUMBER) FROM t_order_detail WHERE lg_ORDER_ID = '${id}' ORDER BY lg_FAMILLE_ID`);
    const att = PRODUITS.map((x, i) => x + ':' + QTES[i]).sort();
    ok('Lignes de la commande = lignes du retour (produit, quantité)', JSON.stringify(det) === JSON.stringify(att), det.join(' ') + ' / ' + att.join(' '));
    ok('Retour et lignes clos', q(`SELECT CONCAT(str_STATUT, '/', (SELECT GROUP_CONCAT(DISTINCT str_STATUT) FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID = '${RETOUR}')) FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${RETOUR}'`) !== 'is_Process/is_Process', q(`SELECT str_STATUT FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${RETOUR}'`));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    const cmd = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
    for (const o of [`DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
      `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID = '${RETOUR}'`, `DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${RETOUR}'`,
      `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`]) {
      try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
    }
    ok('Données retirées', nbCommandes() === 0 && compteur() === COMPTEUR && q(`SELECT COUNT(*) FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${RETOUR}'`) === '0');
    const nOk = res.filter((r) => r.c).length;
    console.log(`\n${nOk}/${res.length} contrôles réussis`);
    process.exit(nOk === res.length ? 0 : 1);
  }
})();
