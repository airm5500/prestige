/* PLAN DU 15/12 (SUITE, 16/12) : DOUBLE TRAITEMENT SIMULTANÉ D'UNE SUGGESTION DE RÉSERVE.
 * Défaut (contre-vérification Codex, reproduit ici) : la ligne était lue AVANT le verrou de la suggestion (lecture
 * figée en REPEATABLE READ) et son état n'était pas revérifié après : de deux traitements lancés en même temps (deux
 * onglets du même opérateur), le second voyait la ligne encore « proposée ». Constaté : la ligne 2 (réserve juste
 * suffisante) déjà traitée repassait en « Échec », 0 déplacée, sans mouvement, alors que ses 3 boîtes étaient
 * bien parties (ECHEC|0|- avec un mouvement en base).
 * Parcours réel : la même suggestion ouverte dans deux onglets ; « Traiter la suggestion » puis « Oui » cliqués dans
 * les deux onglets au même instant.
 * Attendu (bilan avant / après) : pour chaque ligne, un seul mouvement de réserve, stock rayon + quantité et réserve −
 * quantité UNE fois, une seule tentative réussie ; les comptes rendus des deux onglets ne comptent aucun échec en
 * double ; la ligne reste « Traitée ».
 * Jeu d'essai varié (retiré à la fin, produits remis) : 3 lignes RAYON, quantités 1, 3 et 4, réserves 10, 3 et 9.
 * Lancement seul : node src/test/e2e/reserve/test-suggestion-traitement-simultane-1612.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });
const droits = [privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_TRAITER_RESERVE'), privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_RESERVE')];

const SUF = String(Date.now()).slice(-6);
const SID = 'ZZE2E-SIM-S-' + SUF, REF_S = 'SR-RAY-ZS' + SUF.slice(-4);
const U1 = q(`SELECT CONCAT(lg_USER_ID, '|', str_LOGIN) FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`).split('|');
const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
const P = q("SELECT s.lg_FAMILLE_ID FROM t_famille_stock s JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '1'"
  + " JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' AND f.str_STATUT = 'enable' AND COALESCE(f.bool_RESERVE, 0) = 0"
  + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille v WHERE v.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND v.lg_TYPE_STOCK_ID = '2')"
  + " AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = s.lg_FAMILLE_ID)"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " ORDER BY s.lg_FAMILLE_ID LIMIT 3 OFFSET 31").split('\n').filter(Boolean);
const LISTE = P.map((x) => `'${x}'`).join(',') || "''";
const SAUVE = ['t_famille', 't_famille_stock', 't_type_stock_famille'];
const SV = (tb) => `zze2e_sim_${SUF}_${tb}`, TS = (i) => `ZZE2E-SIM-${SUF}-T${i}`;
/* rayon, reserve, quantite retenue */
const CAS = [[2, 10, 1], [0, 3, 3], [5, 9, 4]];

function retirer() {
  /* seulement ce que ce test a cree : les mouvements de ses lignes (ligne et tentatives), sa suggestion (tentatives
     par cascade), ses lignes de stock reserve */
  exec(`DELETE FROM t_mouvement_reserve WHERE lg_MOUVEMENT_ID IN (SELECT lg_MOUVEMENT_ID FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID LIKE '${SID}-D%' AND lg_MOUVEMENT_ID IS NOT NULL`
    + ` UNION SELECT lg_MOUVEMENT_ID FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '${SID}' AND lg_MOUVEMENT_ID IS NOT NULL);`
    + ` DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'; DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}';`
    + ` DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-SIM-${SUF}-%';`);
}
function remettre() {
  retirer();
  if (q(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${SV('t_famille')}'`) === '1') {
    SAUVE.forEach((tb) => {
      const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${tb}'`);
      exec(`INSERT INTO ${tb} SELECT * FROM ${SV(tb)} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE ${SV(tb)};`);
    });
  }
}
function creer() {
  SAUVE.forEach((tb) => exec(`CREATE TABLE ${SV(tb)} AS SELECT * FROM ${tb} WHERE lg_FAMILLE_ID IN (${LISTE});`));
  exec(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, lg_EMPLACEMENT_ID, lg_USER_CREATEUR_ID, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${SID}', '${REF_S}', 'RAYON', 'AUTOMATIQUE', 'A_TRAITER', 'ZZE2E', '1', '${U1[0]}', NOW() - INTERVAL 1 HOUR, NOW() - INTERVAL 1 HOUR)`);
  CAS.forEach(([rayon, reserve, qte], i) => {
    const f = P[i];
    exec(`UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_MINI_RAYON = 5, int_SEUIL_RESERVE = ${rayon + qte} WHERE lg_FAMILLE_ID = '${f}';`
      + ` UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${rayon}, int_NUMBER = ${rayon} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1';`
      + ` UPDATE t_type_stock_famille SET int_NUMBER = ${rayon} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1';`
      + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
      + ` VALUES ('${TS(i)}', '${f}', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', ${reserve});`
      + ` INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE,`
      + ` int_STOCK_RAYON, int_STOCK_RESERVE, int_SEUIL_DECLENCHEUR, int_CIBLE, int_DISPONIBLE, str_FORMULE, str_ETAT, dt_CREATED, dt_UPDATED) VALUES ('${SID}-D${i}', '${SID}', '${f}',`
      + ` ${qte}, ${qte}, 0, ${rayon}, ${reserve}, 5, ${rayon + qte}, ${reserve}, 'ZZE2E', 'PROPOSEE', NOW() - INTERVAL 1 HOUR, NOW() - INTERVAL 1 HOUR);`);
  });
}
/* rayon disponible, rayon total, rayon (type de stock 1), reserve */
const stock = (i) => q(`SELECT CONCAT_WS('/', s.int_NUMBER_AVAILABLE, s.int_NUMBER, t.int_NUMBER, r.int_NUMBER) FROM t_famille_stock s JOIN t_type_stock_famille r ON r.lg_TYPE_STOCK_FAMILLE_ID = '${TS(i)}'`
  + ` JOIN t_type_stock_famille t ON t.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND t.lg_EMPLACEMENT_ID = '1' AND t.lg_TYPE_STOCK_ID = '1' WHERE s.lg_FAMILLE_ID = '${P[i]}' AND s.lg_EMPLACEMENT_ID = '1'`);

async function ouvrir(p) {
  const libR = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
    if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
  const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
  await ouvrirMenu(p, texte(libR[0]), texte(libR[1]));
  await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
  await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  await p.waitForTimeout(800);
  await p.locator('.x-grid-row').filter({ visible: true, hasText: REF_S }).first().dblclick();
  await p.waitForFunction(() => Ext.ComponentManager.all.getArray().some((x) => x.isXType && x.isXType('button') && x.text === 'Traiter la suggestion' && x.rendered && x.isVisible(true) && !x.isDisabled()), null, { timeout: 30000 });
  await p.waitForTimeout(1500);
}

(async () => {
  ok('Précondition : 3 produits hors réserve, sans mouvement de réserve', P.length === 3, P.length);
  if (P.length !== 3) { process.exit(1); }
  let b = null, origine = [];
  try {
    droits.forEach((d) => d.accorder());
    retirer();
    origine = CAS.map((c, i) => q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '/', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P[i]}' AND lg_EMPLACEMENT_ID = '1'`));
    creer();
    const avant = CAS.map((c, i) => stock(i));
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p1 = await ctx.newPage();
    const erreurs = []; p1.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p1, ENV_E2E.LOGIN, 'e2etest');
    const p2 = await ctx.newPage();
    p2.on('pageerror', (e) => erreurs.push(String(e.message)));
    await p2.goto(p1.url());
    await p2.waitForFunction(() => window.Ext && Ext.ComponentQuery.query('navigation').length > 0, null, { timeout: 60000 });
    await ouvrir(p1);
    await ouvrir(p2);
    ok('Les deux onglets ont la suggestion ouverte, bouton « Traiter la suggestion » actif', true);

    /* les deux onglets : clic sur « Traiter la suggestion », la confirmation s'affiche, puis « Oui » au meme instant */
    for (const p of [p1, p2]) {
      await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*Traiter la suggestion\s*$/ }).last().click();
      await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*Oui\s*$/ }).first().waitFor({ state: 'visible', timeout: 10000 });
    }
    /* les deux reponses du serveur sont attendues et relues (pas seulement la base) */
    const reponses = [p1, p2].map((p) => p.waitForResponse((r) => r.url().indexOf('/suggestion-reserve/' + encodeURIComponent(SID) + '/traiter') >= 0 && r.request().method() === 'PUT', { timeout: 120000 }));
    await Promise.all([p1, p2].map((p) => p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*Oui\s*$/ }).first().click()));
    const rep = await Promise.all(reponses.map(async (r) => { const x = await r; let j = null; try { j = await x.json(); } catch (e) { j = null; } return { statut: x.status(), j }; }));
    ok('Les deux traitements ont répondu (HTTP 200, succès)', rep.every((r) => r.statut === 200 && r.j && r.j.success === true), JSON.stringify(rep.map((r) => [r.statut, r.j && r.j.success, r.j && r.j.message])));
    const cr = (r) => (r.j && (r.j.data || r.j)) || {};
    ok('Comptes rendus du serveur, deux onglets : 3 demandées, 3 réussies, 0 échec, 0 sans objet, rien à relancer', rep.every((r) => { const c = cr(r);
      return c.total_demande === 3 && c.total_reussi === 3 && c.total_echoue === 0 && (c.total_sans_objet || 0) === 0 && c.relancable === false; }),
      JSON.stringify(rep.map((r) => { const c = cr(r); return [c.total_demande, c.total_reussi, c.total_echoue, c.total_sans_objet, c.relancable]; })));
    await p1.waitForTimeout(1500);

    /* bilan avant / apres : un seul deplacement par ligne */
    for (let i = 0; i < CAS.length; i++) {
      const [rayon, reserve, qte] = CAS[i];
      const mv = q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${P[i]}' AND dt_CREATED >= '${debut}'`);
      const tent = q(`SELECT GROUP_CONCAT(str_ETAT ORDER BY dt_CREATED) FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D${i}'`);
      const ligne = q(`SELECT CONCAT_WS('|', str_ETAT, int_QTE_DEPLACEE, IFNULL(lg_MOUVEMENT_ID, '-')) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D${i}'`);
      const apres = `${rayon + qte}/${rayon + qte}/${rayon + qte}/${reserve - qte}`;
      ok(`Ligne ${i + 1} (quantité ${qte}, réserve ${reserve}) : stock ${avant[i]} → ${apres} (disponible, total, rayon, réserve), une seule fois`, stock(i) === apres, stock(i));
      const m = q(`SELECT CONCAT_WS('|', str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RAYON_APRES, int_STOCK_RESERVE_AVANT, int_STOCK_RESERVE_APRES) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${P[i]}' AND dt_CREATED >= '${debut}'`);
      ok(`Ligne ${i + 1} : mouvement réserve → rayon de ${qte}, stocks avant / après justes`, m === `REASSORT|${qte}|${rayon}|${rayon + qte}|${reserve}|${reserve - qte}`, m);
      const t1 = q(`SELECT CONCAT_WS('|', str_ETAT, IFNULL(str_CODE_ECHEC, '-'), int_QTE_DEMANDEE, int_QTE_DEPLACEE, lg_MOUVEMENT_ID = (SELECT lg_MOUVEMENT_ID FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D${i}')) FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D${i}'`);
      ok(`Ligne ${i + 1} : la tentative porte la quantité et le mouvement de la ligne`, t1 === `TRAITEE|-|${qte}|${qte}|1`, t1);
      ok(`Ligne ${i + 1} : un seul mouvement de réserve et une seule tentative réussie`, mv === '1' && tent === 'TRAITEE', mv + ' mouvement(s) / ' + tent);
      const code = q(`SELECT CONCAT(IFNULL(str_CODE_ECHEC, '-'), '|', IFNULL(str_MOTIF_LIGNE, '-')) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D${i}'`);
      ok(`Ligne ${i + 1} : ni code d'échec ni motif d'échec`, code === '-|-', code);
      ok(`Ligne ${i + 1} : traitée, ${qte} déplacée(s), mouvement = celui de la base`, ligne.startsWith(`TRAITEE|${qte}|`) && ligne.split('|')[2] === q(`SELECT lg_MOUVEMENT_ID FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${P[i]}' AND dt_CREATED >= '${debut}' LIMIT 1`), ligne);
    }
    ok('Suggestion « traitée » en base', q(`SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`) === 'TRAITEE');
    /* chaque onglet AFFICHE son compte rendu, avec les memes chiffres */
    const crs = [];
    for (const p of [p1, p2]) {
      crs.push(await p.evaluate(() => Ext.ComponentQuery.query('window{isVisible()}').map((w) => w.getEl().dom.innerText).join(' || ')));
    }
    ok('Compte rendu affiché dans les deux onglets : 3 demandées, 3 réussies, 0 échoué, aucun sans objet (compteur masqué à 0)', crs.every((c) => /Demand[ée]s\s*:\s*3\b/.test(c) && /R[ée]ussis\s*:\s*3\b/.test(c) && /[EÉ]chou[ée]s\s*:\s*0\b/.test(c) && !/Sans objet\s*:\s*[1-9]/.test(c)),
      crs.map((c) => (c.match(/Demand[^|]*(\|[^|]*){0,4}/) || [''])[0]).join(' // '));
    ok('Aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));
  } catch (e) {
    ok('Le test va jusqu\'au bout', false, String(e && e.stack).slice(0, 700));
  } finally {
    if (b) { await b.close().catch(() => {}); }
    const avantNettoyage = CAS.map((c, i) => q(`SELECT GROUP_CONCAT(lg_MOUVEMENT_ID) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${P[i]}' AND dt_CREATED >= '${debut}'`)).join(',').split(',').filter(Boolean);
    try { remettre(); } catch (e) { ok('Remise des produits', false, String(e && e.message).slice(0, 300)); }
    droits.forEach((d) => { try { d.reprendre(); } catch (e) { ok('Reprise des droits d\'essai', false, String(e && e.message).slice(0, 300)); } });
    const restes = avantNettoyage.length ? q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_MOUVEMENT_ID IN (${avantNettoyage.map((x) => `'${x}'`).join(',')})`) : '0';
    ok('Nettoyage : suggestion, tentatives, mouvements, stocks et sauvegardes d\'essai retirés, produits remis', q(`SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`) === '0'
      && q(`SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-SIM-${SUF}-%'`) === '0' && restes === '0'
      && q(`SELECT COUNT(*) FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID LIKE '${SID}%'`) === '0'
      && q(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'zze2e_sim_${SUF}_%'`) === '0'
      && CAS.every((c, i) => q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '/', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P[i]}' AND lg_EMPLACEMENT_ID = '1'`) === origine[i]),
      'mouvements restants ' + restes);
  }
  const ko = res.filter((r) => !r.c).length;
  console.log(`\n${res.length - ko}/${res.length} ${ko ? 'ECHEC' : 'OK'}`);
  process.exit(ko ? 1 : 0);
})();
