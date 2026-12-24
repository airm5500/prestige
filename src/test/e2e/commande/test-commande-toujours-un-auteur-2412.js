/* DEMANDE DU 24/12 : UNE COMMANDE A TOUJOURS UN UTILISATEUR.
 *
 * Sans utilisateur, une commande n'apparait dans aucune liste, et ses produits passent pour « deja commandes ».
 *  1. Poste connecte par en-tetes (KEY_ENTETES_X_USER_INFO = 1, vrai chemin des programmes externes, sans session) :
 *     commande creee, clonee, prix modifie ; l'auteur est l'utilisateur declare, la commande est a l'ecran ;
 *  2. Session normale : la meme route garde l'utilisateur connecte comme auteur ;
 *  3. Script outils/officine/commandes-sans-utilisateur.sql : apercu sans ecriture, doublon ecarte, commande a reprendre
 *     visible a l'ecran, historique garde, produits liberes, seconde execution sans effet, retour en arriere exact.
 * Les commandes creees sont retirees a la fin ; le parametre est remis.
 */
const fs = require('fs');
const path = require('path');
const { ENV_E2E, vues, ok, q, lignes, nombre, exec, ouvrir, chercher, jouer, section, finir } = require('../filtres/jsp-rest-2412-commun');
const { execFileSync } = require('child_process');
const URL_APP = process.env.BASE || 'http://localhost:8080/prestige';
const CLE = 'KEY_ENTETES_X_USER_INFO';
const MOI = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const parametre = q(`SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${CLE}'`);
const DEBUT = q('SELECT NOW()');
const avant = new Set(lignes('SELECT lg_ORDER_ID FROM t_order').map((x) => x[0]));
const nouvelles = () => lignes(`SELECT lg_ORDER_ID FROM t_order WHERE dt_CREATED >= '${DEBUT}' OR lg_ORDER_ID LIKE 'ZZE2EAUT%'`).map((x) => x[0]).filter((x) => !avant.has(x));
const auteur = (id) => q(`SELECT IFNULL(lg_USER_ID, 'AUCUN') FROM t_order WHERE lg_ORDER_ID = '${id}'`);
const table = () => nombre("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'zz_commandes_sans_utilisateur'");
const CMD = { route: /commande\/list\?/, grille: '#OderGrid', champ: '#OderGrid #rechecher', champs: ['lg_ORDER_ID'] };
const GROS = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 1");
const PR = lignes("SELECT f.lg_FAMILLE_ID, f.int_PRICE, f.int_PAF FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.int_PRICE > 0 AND f.int_PAF > 0 AND f.int_ORERSTATUS = 0 AND NOT EXISTS (SELECT 1 FROM t_order_detail d WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND d.dt_CREATED > NOW() - INTERVAL 5 DAY) ORDER BY f.lg_FAMILLE_ID LIMIT 6");
const etatProduits = () => q(`SELECT GROUP_CONCAT(lg_FAMILLE_ID, ':', int_ORERSTATUS, ':', IFNULL(b_CODEINDICATEUR, ''), ':', int_PRICE ORDER BY lg_FAMILLE_ID) FROM t_famille WHERE lg_FAMILLE_ID IN (${PR.map((x) => `'${x[0]}'`).join(',')})`);
const produitsAvant = etatProduits();
function nettoyer() {
  const ids = nouvelles();
  if (ids.length) { const l = ids.map((x) => `'${x}'`).join(','); exec(`DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${l}); DELETE FROM t_order WHERE lg_ORDER_ID IN (${l})`); }
  exec(`UPDATE t_parameters SET str_VALUE = '${parametre}' WHERE str_KEY = '${CLE}'; DELETE FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${PR[0][0]}' AND dt_CREATED >= '${DEBUT}'`);
  if (table() && !tableAvant) { exec('DROP TABLE zz_commandes_sans_utilisateur'); }
}
const tableAvant = table();
/* commande d'essai : lignes [indice du produit, quantite] */
function commande(id, user, statut, ligne, decalage) {
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${id}', '${id}', '${GROS}', ${user ? `'${user}'` : 'NULL'}, '${statut}', NOW() - INTERVAL ${decalage} MINUTE, NOW(), 0, ${statut === 'is_Closed' ? 1 : 0}, 0);
    INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, str_STATUT, dt_CREATED, dt_UPDATED, bool_BL, int_QTE_MANQUANT, int_QTE_REP_GROSSISTE)
    VALUES ${ligne.map(([p, n]) => `('${id}-${p}', '${id}', '${PR[p][0]}', '${GROS}', ${n}, ${n * PR[p][2]}, ${PR[p][2]}, ${PR[p][1]}, '${statut}', NOW(), NOW(), 0, ${n}, ${n})`).join(', ')}`);
}
const SCRIPT = fs.readFileSync(path.join(__dirname, '../../../../outils/officine/commandes-sans-utilisateur.sql'), 'utf8');
const lancer = (appliquer) => { if (!SCRIPT.includes('SET @APPLIQUER := 0;')) { throw new Error('ligne @APPLIQUER absente'); }
  return execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE], { input: SCRIPT.replace('SET @APPLIQUER := 0;', `SET @APPLIQUER := ${appliquer};`), encoding: 'utf8' }); };
const empreinte = () => q(`SET SESSION group_concat_max_len = 1000000000; SELECT CONCAT((SELECT MD5(GROUP_CONCAT(CONCAT_WS('|', lg_ORDER_ID, str_REF_ORDER, lg_GROSSISTE_ID, IFNULL(lg_USER_ID, '-'), str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu) ORDER BY lg_ORDER_ID)) FROM t_order), (SELECT MD5(GROUP_CONCAT(CONCAT_WS('|', lg_ORDERDETAIL_ID, int_NUMBER, int_PRICE, str_STATUT, dt_UPDATED) ORDER BY lg_ORDERDETAIL_ID)) FROM t_order_detail))`);

(async () => {
  if (PR.length < 6 || nombre("SELECT COUNT(*) FROM t_order WHERE lg_USER_ID IS NULL AND IFNULL(str_STATUT, '') <> 'delete'") > 0) { ok("Précondition : six produits libres, aucune commande sans utilisateur avant l'essai", false); finir(); }
  await jouer(async (p) => {
    await section('1. Connexion par en-têtes, sans session', async () => {
      exec(`UPDATE t_parameters SET str_VALUE = '1', str_STATUT = 'enable' WHERE str_KEY = '${CLE}'`);
      const entetes = { 'Content-Type': 'application/json', 'X-User-Info': JSON.stringify({ id: MOI }), 'X-Token-Exp': new Date(Date.now() + 3600e3).toISOString(), 'X-client': 'e2e' };
      const appel = async (methode, chemin, corps) => { const r = await fetch(URL_APP + '/api/v1/commande/' + chemin, { method: methode, headers: entetes, body: corps ? JSON.stringify(corps) : undefined }); return { s: r.status, t: await r.text() }; };
      /* reglage relu par le serveur dans la minute */
      for (let i = 0; i < 70 && (await appel('GET', 'list?start=0&limit=1')).s === 401; i++) { await p.waitForTimeout(1000); }
      const r = await appel('POST', 'item/add', { familleId: PR[0][0], grossisteId: GROS, statut: 'is_Process', qte: 2, orderId: '0' });
      const id = (JSON.parse(r.t || '{}').orderId) || '';
      ok('1. Commande créée : auteur = utilisateur déclaré', r.s === 200 && id && auteur(id) === MOI, r.s + ' ' + (id && auteur(id) === MOI));
      if (id) {
        const ref = q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${id}'`);
        await ouvrir(p, 'i_order_manager', '#OderGrid');
        const e = await chercher(p, CMD, ref);
        ok('1. Commande visible dans « Commande en cours »', e.total === 1 && e.l[0][0] === id, e.total);
        const ligne = q(`SELECT lg_ORDERDETAIL_ID FROM t_order_detail WHERE lg_ORDER_ID = '${id}' LIMIT 1`);
        const m2 = await appel('POST', 'orderitem-prix-vente', { id: ligne, prixVente: Number(PR[0][1]) });
        ok("1. Prix de vente modifié : l'auteur n'est pas effacé", m2.s === 200 && auteur(id) === MOI, m2.s + ' ' + (auteur(id) === MOI));
        const n = nouvelles().length; const c = await appel('PUT', 'clone-commande/' + id);
        const clone = nouvelles().find((x) => x !== id);
        ok('1. Commande clonée : auteur = utilisateur déclaré', c.s === 200 && nouvelles().length === n + 1 && auteur(clone) === MOI, c.s);
      }
    });
    await section('2. Session normale', async () => {
      commande('ZZE2EAUT0', MOI, 'is_Process', [[1, 3]], 0);
      await ouvrir(p, 'i_order_manager', '#OderGrid');
      await chercher(p, CMD, 'ZZE2EAUT0');
      const deja = new Set(nouvelles());
      const r = await p.evaluate(async () => (await fetch('../api/v1/commande/clone-commande/ZZE2EAUT0', { method: 'PUT' })).status);
      const id = nouvelles().find((x) => !deja.has(x));
      ok('2. Session normale, commande clonée : auteur = utilisateur connecté', r === 200 && id && auteur(id) === MOI, r);
    });
    await section('3. Script de correction', async () => {
      /* recue ; deux copies cachees ; quantite differente ; sans jumelle ; historique ; commande normale */
      commande('ZZE2EAUTR', MOI, 'is_Closed', [[2, 2], [3, 5]], 10);
      commande('ZZE2EAUTA', null, 'is_Process', [[2, 2], [3, 5]], 30);
      commande('ZZE2EAUTB', null, 'passed', [[3, 5], [2, 2]], 32);
      commande('ZZE2EAUTC', null, 'is_Process', [[2, 2], [3, 6]], 30);
      commande('ZZE2EAUTD', null, 'passed', [[4, 1]], 30);
      commande('ZZE2EAUTE', null, 'is_Closed', [[5, 7]], 30);
      const etat = (k) => q(`SELECT CONCAT(IFNULL(lg_USER_ID, '-'), '/', str_STATUT, '/', (SELECT GROUP_CONCAT(DISTINCT str_STATUT) FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID)) FROM t_order o WHERE lg_ORDER_ID = 'ZZE2EAUT${k}'`);
      const e0 = empreinte();
      let r = lancer(0);
      ok('3. Aperçu : rien écrit, aucune table créée', empreinte() === e0 && table() === tableAvant && r.includes('APERCU'), r.split('\n')[1]);
      const cache = await chercher(p, CMD, 'ZZE2EAUTC');
      ok('3. Avant correction : commande absente de l\'écran (défaut reproduit)', cache.total === 0, cache.total);
      r = lancer(1);
      ok('3. Doublons d\'une commande reçue : supprimés, au nom du système', etat('A') === '00/delete/delete' && etat('B') === '00/delete/delete', etat('A') + ' ' + etat('B'));
      ok('3. Quantité différente ou sans jumelle : gardées avec leur statut', etat('C') === '00/is_Process/is_Process' && etat('D') === '00/passed/passed', etat('C') + ' ' + etat('D'));
      ok('3. Historique : seul l\'utilisateur est posé', etat('E') === '00/is_Closed/is_Closed', etat('E'));
      ok('3. Commandes normales intactes', etat('R') === MOI + '/is_Closed/is_Closed' && etat('0') === MOI + '/is_Process/is_Process');
      ok('3. Plus aucune commande sans utilisateur', nombre("SELECT COUNT(*) FROM t_order WHERE lg_USER_ID IS NULL AND IFNULL(str_STATUT, '') <> 'delete'") === 0);
      const vu = await chercher(p, CMD, 'ZZE2EAUTC'), pasVu = await chercher(p, CMD, 'ZZE2EAUTA');
      ok('3. A l\'écran : la commande à reprendre est là, le doublon non', vu.total === 1 && pasVu.total === 0, vu.total + ' / ' + pasVu.total);
      const e1 = empreinte(); lancer(1);
      ok('3. Seconde exécution : aucun effet', empreinte() === e1);
      const retour = SCRIPT.split('RETOUR EN ARRIERE')[1].split('\n').slice(1).map((l) => l.replace(/^--/, '')).join('\n');
      exec(retour);
      ok('3. Retour en arrière : commandes et lignes exactement comme avant', empreinte() === e0 && table() === 0);
      /* un doublon seul en cours : ses produits sont liberes par la correction */
      exec("DELETE FROM t_order_detail WHERE lg_ORDER_ID = 'ZZE2EAUTC'; DELETE FROM t_order WHERE lg_ORDER_ID = 'ZZE2EAUTC'; UPDATE t_order_detail SET dt_UPDATED = NOW() WHERE lg_ORDER_ID = 'ZZE2EAUTA'");
      const statutProduit = () => nombre(`SELECT int_ORERSTATUS FROM t_famille WHERE lg_FAMILLE_ID = '${PR[2][0]}'`);
      const s0 = statutProduit(); lancer(1);
      ok('3. Produit du doublon : « déjà commandé » avant, libre après', s0 > 0 && statutProduit() === 0, s0 + ' -> ' + statutProduit());
    });
  }, nettoyer);
  ok('Bilan : commandes d\'essai retirées, produits et paramètre comme avant', nouvelles().length === 0 && etatProduits() === produitsAvant && q(`SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${CLE}'`) === parametre && table() === tableAvant);
  finir();
})();
