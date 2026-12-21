/* PLAN DU 20/12, POINT 4.b : CLÔTURER UNE SUGGESTION DE RÉSERVE TRAITÉE EN PARTIE.
 * Constat (copie plaque, SR-RAY-7VJ3Q et SR-RES-261208-192600) : une suggestion EN_COURS qui a des lignes traitées ne
 * peut ni être supprimée (refus voulu : elle porte des mouvements réels) ni être terminée (retirer les lignes restantes
 * la laisse EN_COURS ; « Traiter » répond « Aucune ligne à traiter » ; les lignes en échec échouent à chaque essai).
 * Attendu : bouton « Clôturer » dans la fenêtre de traitement, confirmation dans le bouton, mouvements gardés, lignes
 * non traitées retirées avec le motif « Clôturée avec N lignes non traitées », statut TRAITEE avec date et utilisateur
 * de clôture ; retirer la dernière ligne restante d'une suggestion traitée en partie la termine aussi.
 *
 * Jeu d'essai (retiré à la fin, produits remis à l'identique) : 9 produits hors réserve passés « en réserve ».
 *  S1 (manuelle, RAYON, à traiter) : P0 réserve 10 proposé 4 (→ traitée) ; P1 réserve 8 proposé 3 (→ traitée) ; P2 réserve
 *     0 proposé 5 (→ sans objet) ; P3 réserve 2 proposé 6 (→ échec) ; P4 retenue 0, modifiée (→ ignorée) ; P5 déjà retirée.
 *  S2 (manuelle, RAYON, en cours) : P6 déjà traitée, P7 proposée (2) : on retire P7 par la saisie (0 + Entrée).
 *  S3 (manuelle, RAYON, en cours) : P8 proposée, aucune ligne traitée : pas de « Clôturer », refus du serveur.
 * Parcours réel (Gestion des réserves, onglet SUGGESTIONS, double-clic, boutons de la fenêtre) :
 *  1. S1 à traiter : pas de « Clôturer » ; « Traiter la suggestion » (Oui) : 2 traitées, 2 en échec, S1 EN_COURS ;
 *  2. « Clôturer » visible ; P4 retirée par la saisie (0 + Entrée) ; 1er clic : le bouton passe en « Confirmer : … 2 lignes
 *     non traitées ? » (compte fait au clic, P4 n'y est plus), rien ne change ; 2e clic : S1 TRAITEE, date et utilisateur de
 *     clôture, P2 P3 retirées avec le motif, P4 « Retiree par l'utilisateur », P0 P1 P5 inchangées ;
 *  3. rapprochement : fenêtre (en-tête, états, motifs), compte rendu, export Excel, PDF du compte rendu, liste = base ;
 *  4. bilan : stocks et mouvements identiques avant / après la clôture ; une seconde clôture est refusée sans rien écrire ;
 *     contre-vérification du 21/12 : sur S1 clôturée, « traiter » (autre onglet resté ouvert) et une saisie de quantité
 *     arrivée en retard sont refusés, sans rien écrire (avant : date et auteur de clôture réécrits, ligne retirée remise
 *     « modifiée ») ;
 *  5. S2 : 0 + Entrée sur P7 : S2 TRAITEE (date, utilisateur), verrou rendu, fenêtre relue (« Deja traitee ») ; aucun stock
 *     bougé ;
 *  6. S3 : pas de « Clôturer », PUT …/cloturer refusé, rien d'écrit ; ergonomie de la fenêtre aux trois tailles.
 * Lancement seul : node src/test/e2e/reserve/test-suggestion-cloturer-2112.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const { connexion, cliquer, ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });
const droits = [privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_TRAITER_RESERVE'), privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_RESERVE')];

const SUF = String(Date.now()).slice(-6);
const S = [1, 2, 3].map((k) => ({ id: `ZZE2E-CL${k}-${SUF}`, ref: `SR-RAY-ZC${k}${SUF.slice(-4)}` }));
const U1 = q(`SELECT CONCAT_WS('|', lg_USER_ID, str_LOGIN, TRIM(CONCAT(IFNULL(str_FIRST_NAME, ''), ' ', IFNULL(str_LAST_NAME, '')))) FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`).split('|');
const NOM_U1 = U1[2] || U1[1];
const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
const P = q("SELECT s.lg_FAMILLE_ID FROM t_famille_stock s JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '1'"
  + " JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' AND f.str_STATUT = 'enable' AND COALESCE(f.bool_RESERVE, 0) = 0"
  + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille v WHERE v.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND v.lg_TYPE_STOCK_ID = '2')"
  + " AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = s.lg_FAMILLE_ID)"
  + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_FAMILLE_ID = s.lg_FAMILLE_ID)"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " ORDER BY s.lg_FAMILLE_ID LIMIT 9 OFFSET 31").split('\n').filter(Boolean);
const LISTE = P.map((x) => `'${x}'`).join(',') || "''";
const CIP = P.map((f) => q(`SELECT IFNULL(int_CIP, '') FROM t_famille WHERE lg_FAMILLE_ID = '${f}'`));
const SAUVE = ['t_famille', 't_famille_stock', 't_type_stock_famille'];
const MOTIF = 'Clôturée avec 2 lignes non traitées';
const RETIREE_MAIN = 'Retiree par l\'utilisateur';

/* [suggestion, rang du produit, rayon, reserve, proposee, retenue, etat, deplacee, motif] */
const LIGNES = [
  [0, 0, 0, 10, 4, 4, 'PROPOSEE', 0, null], [0, 1, 1, 8, 3, 3, 'PROPOSEE', 0, null], [0, 2, 1, 0, 5, 5, 'PROPOSEE', 0, null],
  [0, 3, 0, 2, 6, 6, 'PROPOSEE', 0, null], [0, 4, 2, 9, 2, 0, 'MODIFIEE', 0, null], [0, 5, 3, 7, 3, 0, 'SUPPRIMEE', 0, 'ZZE2E retiree avant'],
  [1, 6, 5, 4, 3, 3, 'TRAITEE', 3, null], [1, 7, 2, 6, 2, 2, 'PROPOSEE', 0, null],
  [2, 8, 1, 5, 4, 4, 'PROPOSEE', 0, null]
];
const STATUTS = ['A_TRAITER', 'EN_COURS', 'EN_COURS'];

function retirer() {
  const ids = S.map((s) => `'${s.id}'`).join(',');
  /* contre-vérification du 21/12 : seuls les mouvements des lignes du test (référencés par elles ou par leurs tentatives) */
  const lignesTest = `SELECT lg_SUGGESTION_RESERVE_DETAIL_ID FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID IN (${ids})`;
  exec(`DELETE FROM t_mouvement_reserve WHERE lg_MOUVEMENT_ID IN (SELECT lg_MOUVEMENT_ID FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID IN (${lignesTest}) AND lg_MOUVEMENT_ID IS NOT NULL)`
    + ` OR lg_MOUVEMENT_ID IN (SELECT lg_MOUVEMENT_ID FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID IN (${ids}) AND lg_MOUVEMENT_ID IS NOT NULL);`
    + ` DELETE FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID IN (${lignesTest});`
    + ` DELETE FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${LISTE}) AND createdAt >= '${debut}' AND lg_USER_ID = '${U1[0]}';`
    + ` DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID IN (${ids}); DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID IN (${ids});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-CL-%';`);
}
function remettre() {
  retirer();
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'zze2e_cl_t_famille'") === '1') {
    SAUVE.forEach((tb) => {
      const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${tb}'`);
      exec(`INSERT INTO ${tb} SELECT * FROM zze2e_cl_${tb} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE zze2e_cl_${tb};`);
    });
  }
  exec(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}';`);
}
function creer() {
  SAUVE.forEach((tb) => exec(`DROP TABLE IF EXISTS zze2e_cl_${tb}; CREATE TABLE zze2e_cl_${tb} AS SELECT * FROM ${tb} WHERE lg_FAMILLE_ID IN (${LISTE});`));
  S.forEach((s, k) => exec(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, lg_EMPLACEMENT_ID, lg_USER_CREATEUR_ID,`
    + ` lg_USER_TRAITANT_ID, dt_CREATED, dt_UPDATED, dt_TRAITEE) VALUES ('${s.id}', '${s.ref}', 'RAYON', 'MANUELLE', '${STATUTS[k]}', 'ZZE2E', '1', '${U1[0]}',`
    + ` ${k === 1 ? `'${U1[0]}'` : 'NULL'}, NOW() - INTERVAL ${k + 1} MINUTE, NOW() - INTERVAL ${k + 1} MINUTE, ${k === 1 ? 'NOW() - INTERVAL 30 MINUTE' : 'NULL'})`));
  LIGNES.forEach(([k, i, rayon, reserve, prop, ret, etat, dep, motif]) => {
    const f = P[i];
    exec(`UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_MINI_RAYON = 5, int_SEUIL_RESERVE = 20 WHERE lg_FAMILLE_ID = '${f}';`
      + ` UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${rayon}, int_NUMBER = ${rayon} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1';`
      + ` UPDATE t_type_stock_famille SET int_NUMBER = ${rayon} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1';`
      + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
      + ` VALUES ('ZZE2E-CL-${i}', '${f}', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', ${reserve});`
      + ` INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE,`
      + ` int_STOCK_RAYON, int_STOCK_RESERVE, int_SEUIL_DECLENCHEUR, int_CIBLE, int_DISPONIBLE, str_FORMULE, str_ETAT, str_MOTIF_LIGNE, dt_CREATED, dt_UPDATED) VALUES ('${S[k].id}-D${i}', '${S[k].id}', '${f}',`
      + ` ${prop}, ${ret}, ${dep}, ${rayon}, ${reserve}, 5, 20, ${reserve}, 'ZZE2E', '${etat}', ${motif ? `'${motif}'` : 'NULL'}, NOW() - INTERVAL 1 HOUR, NOW() - INTERVAL 1 HOUR);`);
  });
}

const entete = (s) => q(`SELECT CONCAT_WS('|', str_STATUT, IFNULL(lg_USER_CLOTURE_ID, '-'), dt_CLOTURE IS NOT NULL, dt_TRAITEE IS NOT NULL, IFNULL(lg_USER_VERROU_ID, '-'),`
  + ` IFNULL(dt_VERROU, '-'), IFNULL(str_POSTE_VERROU, '-'), IFNULL(str_POSTE_VERROU_NOM, '-')) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${s.id}'`);
/* en-tête complet (toutes les dates et tous les acteurs) : un refus ne doit rien réécrire */
const enteteComplet = (s) => q(`SELECT CONCAT_WS('|', str_STATUT, IFNULL(lg_USER_CLOTURE_ID, '-'), IFNULL(lg_USER_TRAITANT_ID, '-'), IFNULL(dt_CLOTURE, '-'), IFNULL(dt_TRAITEE, '-'),`
  + ` IFNULL(dt_UPDATED, '-'), IFNULL(lg_USER_VERROU_ID, '-'), IFNULL(dt_VERROU, '-'), IFNULL(str_POSTE_VERROU, '-')) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${s.id}'`);
const api = (p, methode, url, corps) => p.evaluate(async ([m, u, c]) => { const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c ? JSON.stringify(c) : undefined });
  return { http: r.status, t: await r.text() }; }, [methode, url, corps || null]);
const lignes = (s) => q(`SELECT CONCAT_WS('|', lg_SUGGESTION_RESERVE_DETAIL_ID, str_ETAT, IFNULL(str_CODE_ECHEC, '-'), int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE, IFNULL(str_MOTIF_LIGNE, '')) FROM t_suggestion_reserve_detail`
  + ` WHERE lg_SUGGESTION_RESERVE_ID = '${s.id}' ORDER BY lg_SUGGESTION_RESERVE_DETAIL_ID`).split('\n').filter(Boolean).map((l) => l.split('|'));
const ligne = (s, i) => lignes(s).find((l) => l[0] === `${s.id}-D${i}`) || [];
/* stock rayon / reserve de chaque produit, mouvements de reserve, ventes et tentatives : la cloture n'en ajoute aucun */
const stocks = () => P.map((f, i) => q(`SELECT CONCAT(s.int_NUMBER_AVAILABLE, '/', IFNULL(r.int_NUMBER, '-')) FROM t_famille_stock s LEFT JOIN t_type_stock_famille r ON r.lg_TYPE_STOCK_FAMILLE_ID = 'ZZE2E-CL-${i}'`
  + ` WHERE s.lg_FAMILLE_ID = '${f}' AND s.lg_EMPLACEMENT_ID = '1'`)).join(' ');
const traces = () => q(`SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${LISTE})), (SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${LISTE})),`
  + ` (SELECT COUNT(*) FROM t_suggestion_reserve_tentative t JOIN t_suggestion_reserve_detail d ON d.lg_SUGGESTION_RESERVE_DETAIL_ID = t.lg_SUGGESTION_RESERVE_DETAIL_ID WHERE d.lg_FAMILLE_ID IN (${LISTE})),`
  + ` (SELECT COUNT(*) FROM t_suggestion_reserve WHERE dt_CREATED >= '${debut}'), (SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE})))`);

(async () => {
  ok('Précondition : 9 produits hors réserve, sans mouvement ni suggestion de réserve', P.length === 9, P.length);
  if (P.length !== 9) { process.exit(1); }
  let b = null;
  try {
    droits.forEach((d) => d.accorder());
    retirer();
    creer();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const libR = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
      if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
    const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
    await ouvrirMenu(p, texte(libR[0]), texte(libR[1]));
    await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
    const grilleListe = () => p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await grilleListe();
    /* ouvre la fenetre de traitement par double-clic sur la ligne de la liste */
    const ouvrir = async (s) => {
      await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load());
      await grilleListe();
      await p.waitForTimeout(700);
      await p.locator('.x-grid-row').filter({ visible: true, hasText: s.ref }).first().dblclick();
      await p.waitForFunction(() => Ext.ComponentManager.all.getArray().some((x) => x.isXType && x.isXType('button') && /Traiter la suggestion|Deja traitee/.test(x.text || '') && x.rendered && x.isVisible(true)), null, { timeout: 30000 });
      await p.waitForTimeout(1500);
      return p.evaluate(() => { const w = Ext.ComponentQuery.query('window{isVisible()}').filter((x) => x.down('gridpanel') && /Traitement de la suggestion/.test(x.title || ''))[0];
        return { fen: w.getId(), grille: w.down('gridpanel').getId() }; });
    };
    const fermer = async (f) => { await p.locator('#' + f.fen + ' .x-tool-close').first().click(); await p.waitForTimeout(1200); };
    const boutonCloturer = (f) => p.evaluate((fen) => { const b = Ext.getCmp(fen).down('#btnCloturerSuggestion');
      return b ? { id: b.getId(), visible: b.isVisible(true), texte: b.getText(), rouge: b.hasCls('prestige-confirmer-bouton') } : null; }, f.fen);
    const vueFenetre = (f) => p.evaluate((x) => { const w = Ext.getCmp(x.fen), g = Ext.getCmp(x.grille);
      return { entete: w.getEl().dom.innerText.replace(/\s+/g, ' '), traiter: (w.down('button[cls~=btn-suggestions-violet]') || w.query('button').find((bt) => /Traiter|Deja|Annulee/.test(bt.text || '')) || {}).text,
        lignes: g.getStore().getRange().map((r) => [r.get('lg_SUGGESTION_RESERVE_DETAIL_ID'), r.get('str_ETAT'), r.get('str_MOTIF_LIGNE') || '']),
        cellules: Array.from(g.getView().getEl().dom.querySelectorAll('.x-grid-row')).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => td.innerText.replace(/\s+/g, ' ').trim())) }; }, f);

    /* ---- 1. S1 a traiter, puis traitement par l'ecran ---- */
    let f1 = await ouvrir(S[0]);
    let bc = await boutonCloturer(f1);
    ok('1. S1 à traiter : pas de bouton « Clôturer »', !bc || !bc.visible, JSON.stringify(bc));
    await cliquer(p, 'button[text=Traiter la suggestion]');
    const oui = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*Oui\s*$/ }).first();
    await oui.waitFor({ state: 'visible', timeout: 10000 }).then(() => oui.click()).catch(() => {});
    for (let k = 0; k < 40 && q(`SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '${S[0].id}' AND str_ETAT = 'PROPOSEE'`) !== '0'; k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(2500);
    const crId = await p.evaluate((g) => { const ws = Ext.ComponentQuery.query('window{isVisible()}').filter((w) => !w.down('#' + g) && !w.isXType('messagebox'));
      return ws.length ? ws[ws.length - 1].getId() : null; }, f1.grille);
    if (crId) { await p.locator('#' + crId + ' .x-btn').filter({ visible: true, hasText: /^\s*Fermer\s*$/ }).last().click(); await p.waitForTimeout(800); }
    await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading(), f1.grille, { timeout: 30000 });
    await p.waitForTimeout(1000);
    const etats1 = lignes(S[0]).map((l) => l[1] + ':' + l[2]).join(' ');
    ok('1. Traitement : P0 et P1 traitées, P2 sans objet, P3 en échec, P4 ignorée, P5 déjà retirée ; S1 EN_COURS',
      etats1 === 'TRAITEE:- TRAITEE:- ECHEC:RIEN_A_ENVOYER ECHEC:STOCK_RESERVE_INSUFFISANT MODIFIEE:- SUPPRIMEE:-' && entete(S[0]).startsWith('EN_COURS|-|0'), etats1 + ' / ' + entete(S[0]));
    const stocksAvant = stocks(), tracesAvant = traces(), lignesAvant = lignes(S[0]);

    /* saisie de 0 + Entree dans la cellule « retenue » d'une ligne de la fenetre */
    const saisirZero = async (f, detailId) => {
      const rang = await p.evaluate(([g, id]) => Ext.getCmp(g).getStore().findExact('lg_SUGGESTION_RESERVE_DETAIL_ID', id), [f.grille, detailId]);
      const col = await p.evaluate((g) => Ext.getCmp(g).headerCt.getGridColumns().filter((c) => !c.isHidden()).findIndex((c) => c.dataIndex === 'int_QTE_RETENUE'), f.grille);
      /* un éditeur déjà ouvert (focus de la ligne suivante) couvre la cellule : un clic sur la désignation de la ligne
         le referme d'abord (Échap fermerait la fenêtre) */
      await p.locator('#' + f.grille + ' .x-grid-row').nth(rang).locator('td').nth(1).click();
      await p.waitForTimeout(400);
      await p.locator('#' + f.grille + ' .x-grid-row').nth(rang).locator('td').nth(col).click();
      await p.waitForTimeout(500);
      await p.keyboard.press('Control+A');
      await p.keyboard.type('0');
      await p.keyboard.press('Enter');
    };

    /* ---- 2. Cloturer : confirmation dans le bouton ---- */
    bc = await boutonCloturer(f1);
    ok('2. S1 en cours avec des lignes traitées : bouton « Clôturer » visible', !!bc && bc.visible && bc.texte === 'Clôturer', JSON.stringify(bc));
    /* contre-vérification du 21/12 : P4 retirée par la saisie avant la clôture ; le bouton doit annoncer 2 lignes, pas 3 */
    await saisirZero(f1, `${S[0].id}-D4`);
    for (let k = 0; k < 20 && ligne(S[0], 4)[1] !== 'SUPPRIMEE'; k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(800);
    ok('2. P4 retirée par 0 + Entrée (« Retiree par l\'utilisateur »), S1 toujours en cours', ligne(S[0], 4).slice(1).join('|') === `SUPPRIMEE|-|2|0|0|${RETIREE_MAIN}`
      && entete(S[0]).startsWith('EN_COURS|-|0'), ligne(S[0], 4).join('|') + ' / ' + entete(S[0]));
    const lignesAvantClic = lignes(S[0]);
    if (bc && bc.visible) {
      await p.locator('#' + bc.id).click();
      await p.waitForTimeout(700);
      const arme = await boutonCloturer(f1);
      ok('2. Premier clic : le bouton demande la confirmation (rouge, « Confirmer : clôturer et retirer 2 lignes non traitées ? », compte à jour après le retrait de P4), sans fenêtre', arme.rouge
        && arme.texte === 'Confirmer : clôturer et retirer 2 lignes non traitées ?' && await p.locator('.x-message-box').filter({ visible: true }).count() === 0, JSON.stringify(arme));
      ok('2. Premier clic : rien n\'a changé en base', entete(S[0]).startsWith('EN_COURS|-|0') && JSON.stringify(lignes(S[0])) === JSON.stringify(lignesAvantClic), entete(S[0]));
      await p.locator('#' + bc.id).click();
      for (let k = 0; k < 30 && !entete(S[0]).startsWith('TRAITEE'); k++) { await p.waitForTimeout(500); }
      await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading(), f1.grille, { timeout: 30000 });
      await p.waitForTimeout(1500);
    }
    const e1 = entete(S[0]).split('|');
    ok('2. Second clic : S1 TRAITEE, clôturée par l\'utilisateur, date de clôture et de traitement posées, verrou rendu',
      e1[0] === 'TRAITEE' && e1[1] === U1[0] && e1[2] === '1' && e1[3] === '1' && e1.slice(4).join('|') === '-|-|-|-', e1.join('|'));
    const L1 = lignes(S[0]);
    const attenduL = (i, etat, code, prop, ret, dep, motif) => { const l = L1.find((x) => x[0] === `${S[0].id}-D${i}`) || [];
      return l.slice(1).join('|') === [etat, code, prop, ret, dep, motif].join('|') ? '' : `P${i}: ${l.slice(1).join('|')}`; };
    const ecarts = [attenduL(0, 'TRAITEE', '-', 4, 4, 4, ''), attenduL(1, 'TRAITEE', '-', 3, 3, 3, ''),
      attenduL(2, 'SUPPRIMEE', 'RIEN_A_ENVOYER', 5, 0, 0, MOTIF), attenduL(3, 'SUPPRIMEE', 'STOCK_RESERVE_INSUFFISANT', 6, 0, 0, MOTIF),
      attenduL(4, 'SUPPRIMEE', '-', 2, 0, 0, RETIREE_MAIN), attenduL(5, 'SUPPRIMEE', '-', 3, 0, 0, 'ZZE2E retiree avant')].filter(Boolean);
    ok(`2. Lignes : P0 P1 traitées inchangées ; P2 P3 retirées avec « ${MOTIF} » (proposition et code d'échec gardés) ; P4 et P5 inchangées`, ecarts.length === 0, ecarts.join(' ; '));

    /* ---- 4. bilan (avant le rapprochement : rien ne doit bouger) ---- */
    ok('4. Bilan : stocks rayon / réserve des 9 produits identiques avant et après la clôture', stocks() === stocksAvant, stocksAvant + ' // ' + stocks());
    ok('4. Bilan : aucun mouvement de réserve, de stock, ni tentative, ni suggestion, ni ligne ajoutés par la clôture', traces() === tracesAvant, tracesAvant + ' // ' + traces());
    ok('4. Bilan : le traitement, lui, a fait exactement 2 mouvements de réserve (P0 : 4, P1 : 3)', q(`SELECT GROUP_CONCAT(CONCAT(str_TYPE, int_QTE) ORDER BY int_QTE) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}'`) === 'REASSORT3,REASSORT4'
      && stocks().split(' ').slice(0, 2).join(' ') === '4/6 4/5', stocks());

    /* ---- 3. rapprochement : fenetre ---- */
    const v1 = await vueFenetre(f1);
    const base1 = lignes(S[0]).map((l) => [l[0], l[1], l[6]]);
    const ecranLignes = JSON.stringify(v1.lignes.slice().sort()), baseLignes = JSON.stringify(base1.slice().sort());
    ok('3. Fenêtre relue : états et motifs de chaque ligne = base', ecranLignes === baseLignes, ecranLignes + ' // ' + baseLignes);
    /* motif affiché tel que le rendu de la cellule le compose : « [code d'échec] motif » */
    const motifsAttendus = [`[RIEN_A_ENVOYER] ${MOTIF}`, `[STOCK_RESERVE_INSUFFISANT] ${MOTIF}`, RETIREE_MAIN, 'ZZE2E retiree avant'];
    const motifsVus = motifsAttendus.map((m) => v1.cellules.filter((c) => c.includes('Retiree') && c.includes(m)).length);
    ok('3. Fenêtre : 4 lignes « Retiree », chacune avec son motif affiché (P2 et P3 : code d\'échec + motif de clôture ; P4 ; P5)', motifsVus.join(',') === '1,1,1,1',
      motifsVus.join(',') + ' ' + JSON.stringify(v1.cellules.map((c) => c.slice(-3))));
    ok('3. Fenêtre : en-tête « Statut : TRAITEE », « Cloturee par » l\'utilisateur ; bouton « Deja traitee »', /Statut : TRAITEE/.test(v1.entete) && v1.entete.indexOf('Cloturee par ' + NOM_U1) >= 0
      && v1.traiter === 'Deja traitee', v1.entete + ' / ' + v1.traiter);
    bc = await boutonCloturer(f1);
    ok('3. Fenêtre : « Clôturer » disparaît une fois la suggestion clôturée', !!bc && !bc.visible, JSON.stringify(bc));
    /* compte rendu relu depuis le serveur */
    await p.locator('#' + f1.fen + ' .x-btn').filter({ visible: true, hasText: /^\s*Voir le compte rendu\s*$/ }).first().click();
    await p.waitForTimeout(2000);
    const cr = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window{isVisible()}').filter((x) => /Compte rendu/.test(x.title || '')).pop(); return w ? { id: w.getId(), t: w.getEl().dom.innerText.replace(/\s+/g, ' ') } : null; });
    ok('3. Compte rendu : « Reussis : 2 », « Retires : 4 », statut TRAITEE, clôturée par l\'utilisateur, motif de clôture sur les 2 lignes', !!cr && /Reussis : 2\b/.test(cr.t) && /Retires : 4\b/.test(cr.t)
      && /Statut : TRAITEE/.test(cr.t) && cr.t.indexOf('par ' + NOM_U1) >= 0 && (cr.t.split(MOTIF).length - 1) >= 2, cr && cr.t.slice(0, 900));
    if (cr) { await p.locator('#' + cr.id + ' .x-btn').filter({ visible: true, hasText: /^\s*Fermer\s*$/ }).last().click(); await p.waitForTimeout(600); }
    /* export Excel du compte rendu */
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'zze2e-cl-'));
    let derniereUrl = '';
    const telecharger = async (url, nom) => { const rep = await p.evaluate(async (u) => { const r = await fetch(u, { credentials: 'same-origin' }); const a = new Uint8Array(await r.arrayBuffer());
      let s = ''; for (let i = 0; i < a.length; i += 8192) { s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); } return { b64: btoa(s), url: r.url }; }, url);
      derniereUrl = rep.url; const fic = path.join(dossier, nom); fs.writeFileSync(fic, Buffer.from(rep.b64, 'base64')); return fic; };
    /* poste local : le PDF est écrit dans le dossier du domaine de la configuration partagée (domain1), pas forcément
       celui du domaine d'essai ; il est alors relu là, sous le nom donné par la redirection */
    const pdfDuPoste = (fic) => { if (fs.readFileSync(fic).slice(0, 4).toString() === '%PDF') { return fic; }
      const nomPdf = decodeURIComponent(derniereUrl.split('/').pop() || ''); const racine = 'D:/payara5/payara5/glassfish/domains';
      for (const d of (fs.existsSync(racine) ? fs.readdirSync(racine) : [])) { const c = path.join(racine, d, 'applications/prestige/data/reports/pdf', nomPdf); if (nomPdf && fs.existsSync(c)) { return c; } }
      return fic; };
    /* contre-vérification du 21/12 : le serveur produit un vrai .xls (HSSF) : lu cellule par cellule avec xlrd */
    const xls = await telecharger('../api/v1/suggestion-reserve/' + encodeURIComponent(S[0].id) + '/compte-rendu/excel', 'cr.xls');
    let feuille = [];
    try {
      feuille = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', "import xlrd,sys,json; ws=xlrd.open_workbook(sys.argv[1]).sheet_by_index(0); print(json.dumps([ws.row_values(i) for i in range(ws.nrows)], default=str))", xls], { encoding: 'utf8' }));
    } catch (e) { feuille = [['lecture impossible', e.message]]; }
    const dateCl = q(`SELECT DATE_FORMAT(dt_CLOTURE, '%d/%m/%Y %H:%i') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${S[0].id}'`);
    const titreXl = feuille.length ? String(feuille[0][0]) : '';
    ok('3. Export Excel : titre « statut TRAITEE », « cloturee le <date de la base> par <utilisateur> »', titreXl.indexOf('statut TRAITEE') >= 0 && titreXl.indexOf('cloturee le ' + dateCl + ' par ' + NOM_U1) >= 0, titreXl);
    const iEnt = feuille.findIndex((r) => r.includes('Qte deplacee') && r.includes('Etat'));
    const xl = {};
    if (iEnt >= 0) {
      const e = feuille[iEnt], c = (n) => e.indexOf(n);
      feuille.slice(iEnt + 1).forEach((r) => { xl[String(r[c('CIP')])] = [r[c('Qte proposee')], r[c('Qte retenue')], r[c('Qte deplacee')]].map(Number).concat([r[c('Etat')], r[c('Code echec')], r[c('Motif / message')]]).join('|'); });
    }
    const ecartsXl = L1.map((l) => { const i = Number(l[0].split('-D').pop()); const attendu = [l[3], l[4], l[5], l[1], l[2] === '-' ? '' : l[2], l[6]].join('|');
      return xl[CIP[i]] === attendu ? '' : `P${i}: excel ${xl[CIP[i]]} / base ${attendu}`; }).filter(Boolean);
    ok('3. Export Excel = base, ligne par ligne (6 lignes) : proposée, retenue, déplacée, état, code d\'échec, motif', Object.keys(xl).length === 6 && ecartsXl.length === 0,
      ecartsXl.join(' ; ') + ' ' + JSON.stringify(feuille.slice(0, 3)).slice(0, 400));
    /* PDF du compte rendu (bouton « Imprimer le compte rendu ») */
    const pdf = await telecharger('../webservices/stockmanagement/reserve/ws_generate_pdf_suggestion.jsp?mode=compte_rendu&id=' + encodeURIComponent(S[0].id), 'cr.pdf');
    let txt = '';
    try { txt = execFileSync('pdftotext', ['-layout', pdfDuPoste(pdf), '-'], { encoding: 'utf8' }); } catch (e) { txt = 'pdftotext : ' + e.message; }
    ok('3. PDF du compte rendu : statut TRAITEE, « Cloturee le <date> » et « Validee par : <utilisateur> »', /TRAITEE/.test(txt) && txt.indexOf('Cloturee le ' + dateCl) >= 0 && txt.indexOf('Validee par : ' + NOM_U1) >= 0,
      txt.replace(/\s+/g, ' ').slice(0, 500));
    fs.rmSync(dossier, { recursive: true, force: true });
    /* liste des suggestions */
    await fermer(f1);
    await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load());
    await grilleListe();
    await p.waitForTimeout(700);
    const liste = await p.evaluate((ref) => { const st = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore(); const r = st.findRecord('str_REF', ref, 0, false, true, true);
      return r ? [r.get('str_STATUT'), r.get('str_USER_CLOTURE'), r.get('dt_CLOTURE')].join('|') : 'absente'; }, S[0].ref);
    ok('3. Liste des suggestions : S1 TRAITEE, clôturée par l\'utilisateur, à la date de la base', liste === ['TRAITEE', NOM_U1, dateCl].join('|'), liste + ' / ' + dateCl);

    /* ---- 4 (suite). seconde cloture refusee, rien d'ecrit ---- */
    const avant2 = entete(S[0]) + JSON.stringify(lignes(S[0])) + traces() + stocks();
    const r2 = await p.evaluate(async (id) => { const r = await fetch('../api/v1/suggestion-reserve/' + encodeURIComponent(id) + '/cloturer', { method: 'PUT', headers: { 'Content-Type': 'application/json' } });
      return { http: r.status, t: await r.text() }; }, S[0].id);
    ok('4. Seconde clôture refusée (« deja cloturee »), rien d\'écrit', r2.http === 200 && /"success":false/.test(r2.t) && /DEJA_CLOTUREE/.test(r2.t)
      && entete(S[0]) + JSON.stringify(lignes(S[0])) + traces() + stocks() === avant2, JSON.stringify(r2));

    /* ---- 4 (suite). contre-vérification du 21/12 : autre onglet resté ouvert sur S1 clôturée ---- */
    const avantT = enteteComplet(S[0]) + JSON.stringify(lignes(S[0])) + traces() + stocks();
    const rT = await api(p, 'PUT', '../api/v1/suggestion-reserve/' + encodeURIComponent(S[0].id) + '/traiter');
    ok('4. « Traiter » sur S1 clôturée refusé (« cloturee »), date et auteur de clôture, verrou et lignes inchangés', /"success":false/.test(rT.t) && /SUGGESTION_CLOTUREE/.test(rT.t)
      && enteteComplet(S[0]) + JSON.stringify(lignes(S[0])) + traces() + stocks() === avantT, JSON.stringify(rT).slice(0, 300) + ' / ' + avantT.slice(0, 160) + ' // ' + enteteComplet(S[0]));
    const avantQ = enteteComplet(S[0]) + JSON.stringify(lignes(S[0]));
    const rQ = await api(p, 'PUT', '../api/v1/suggestion-reserve/ligne/' + encodeURIComponent(`${S[0].id}-D3`) + '/quantite', { int_QTE: 5 });
    ok('4. Saisie de quantité arrivée après la clôture (P3 retirée → 5) refusée, ligne et en-tête inchangés', /"success":false/.test(rQ.t) && /SUGGESTION_CLOTUREE/.test(rQ.t)
      && enteteComplet(S[0]) + JSON.stringify(lignes(S[0])) === avantQ, JSON.stringify(rQ).slice(0, 300) + ' / ' + ligne(S[0], 3).join('|'));

    /* ---- 5. S2 : retrait de la derniere ligne restante ---- */
    const stocks2 = stocks(), traces2 = traces();
    const f2 = await ouvrir(S[1]);
    await saisirZero(f2, `${S[1].id}-D7`);
    for (let k = 0; k < 30 && !entete(S[1]).startsWith('TRAITEE'); k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(2500);
    const e2 = entete(S[1]).split('|');
    ok('5. 0 + Entrée sur la dernière ligne restante de S2 (déjà traitée en partie) : S2 TRAITEE, clôturée par l\'utilisateur, date de clôture posée, verrou rendu (4 champs vides)',
      e2[0] === 'TRAITEE' && e2[1] === U1[0] && e2[2] === '1' && e2.slice(4).join('|') === '-|-|-|-', e2.join('|'));
    ok('5. Lignes de S2 : P6 traitée inchangée, P7 retirée (« Retiree par l\'utilisateur »)', ligne(S[1], 6).slice(1).join('|') === 'TRAITEE|-|3|3|3|'
      && ligne(S[1], 7).slice(1).join('|') === `SUPPRIMEE|-|2|0|0|${RETIREE_MAIN}`, ligne(S[1], 6).join('|') + ' / ' + ligne(S[1], 7).join('|'));
    const v2 = await vueFenetre(f2);
    ok('5. Fenêtre relue sans action : « Statut : TRAITEE », « Cloturee par » l\'utilisateur, bouton « Deja traitee », pas de « Clôturer »', /Statut : TRAITEE/.test(v2.entete)
      && v2.entete.indexOf('Cloturee par ' + NOM_U1) >= 0 && v2.traiter === 'Deja traitee' && !(await boutonCloturer(f2)).visible, v2.entete + ' / ' + v2.traiter);
    ok('5. Bilan : aucun stock ni mouvement changé par le retrait', stocks() === stocks2 && traces() === traces2, traces2 + ' // ' + traces());
    await fermer(f2);

    /* ---- 6. S3 : aucune ligne traitee ---- */
    const avant3 = entete(S[2]) + JSON.stringify(lignes(S[2]));
    const f3 = await ouvrir(S[2]);
    bc = await boutonCloturer(f3);
    ok('6. S3 en cours sans ligne traitée : pas de « Clôturer »', !!bc && !bc.visible, JSON.stringify(bc));
    /* ergonomie de la fenetre (avec S1 deja vue : boutons de la barre aux trois tailles) */
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: '#' + f3.fen, grille: '#' + f3.grille, libelle: '6. Fenêtre de traitement de la suggestion', boutonsRequis: true,
      connus: [{ re: 'titre de colonne coupe', pourquoi: 'préexistant (titres tronqués de la fenêtre de traitement)' },
        { re: '(window « Traitement de la suggestion »|^grid) : coupee', tailles: ['1280x600'], pourquoi: 'préexistant (fenêtre plus grande que l\'écran de 1280 x 600)' }] });
    await fermer(f3);
    const r3 = await p.evaluate(async (id) => { const r = await fetch('../api/v1/suggestion-reserve/' + encodeURIComponent(id) + '/cloturer', { method: 'PUT', headers: { 'Content-Type': 'application/json' } });
      return { http: r.status, t: await r.text() }; }, S[2].id);
    ok('6. PUT …/cloturer sur S3 refusé (« Aucune ligne … traitee »), rien d\'écrit', /"success":false/.test(r3.t) && /NON_CLOTURABLE/.test(r3.t)
      && entete(S[2]) + JSON.stringify(lignes(S[2])) === avant3, JSON.stringify(r3) + ' / ' + entete(S[2]));
    /* ergonomie : S3 passee « traitee en partie » (une ligne traitee, une restante) : bouton « Clôturer » aux trois tailles */
    exec(`UPDATE t_suggestion_reserve SET str_STATUT = 'EN_COURS' WHERE lg_SUGGESTION_RESERVE_ID = '${S[2].id}'; UPDATE t_suggestion_reserve_detail SET str_ETAT = 'TRAITEE', int_QTE_DEPLACEE = 0 WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${S[2].id}-D8';`
      + ` INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE, int_STOCK_RAYON, int_STOCK_RESERVE, str_FORMULE, str_ETAT, dt_CREATED)`
      + ` SELECT '${S[2].id}-D9', '${S[2].id}', '${P[0]}', 1, 1, 0, 0, 0, 'ZZE2E', 'PROPOSEE', NOW()`);
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(600);
      const f = await ouvrir(S[2]);
      const m = await p.evaluate((fen) => { const bt = Ext.getCmp(fen).down('#btnCloturerSuggestion'); if (!bt || !bt.isVisible(true)) { return null; }
        const r = bt.getEl().dom.getBoundingClientRect(), wr = Ext.getCmp(fen).getEl().dom.getBoundingClientRect();
        return { g: Math.round(r.left), d: Math.round(r.right), h: Math.round(r.top), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, dansFenetre: r.left >= wr.left && r.right <= wr.right && r.bottom <= wr.bottom }; }, f.fen);
      ok(`[${w}x${h}] 6. Bouton « Clôturer » entier, dans la fenêtre et dans l'écran`, !!m && m.g >= 0 && m.d <= m.vw && m.b <= m.vh && m.dansFenetre, JSON.stringify(m));
      await fermer(f);
    }
    await p.setViewportSize({ width: 1366, height: 768 });
    ok('Aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));
  } catch (e) {
    ok('Le test va jusqu\'au bout', false, String(e && e.stack).slice(0, 700));
  } finally {
    if (b) { await b.close().catch(() => {}); }
    try { remettre(); } catch (e) { ok('Remise des données', false, String(e.message).slice(0, 300)); }
    /* contre-vérification du 21/12 : accorder() se défait par reprendre() (remettre() défait retirer()) */
    droits.forEach((d) => { try { d.reprendre(); } catch (e) { ok('Droits repris', false, String(e.message).slice(0, 300)); } });
    ok('Nettoyage : suggestions, lignes, stocks de réserve et mouvements du test retirés, produits remis', q(`SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID LIKE 'ZZE2E-CL%-${SUF}'`) === '0'
      && q("SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-CL-%'") === '0' && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}'`) === '0'
      && q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${LISTE}) AND COALESCE(bool_RESERVE, 0) = 1`) === '0'
      && q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('E2E-ACCORD-P_TRAITER_RESERVE', 'E2E-ACCORD-P_SM_RESERVE')") === '0');
    const echecs = res.filter((r) => !r.c).length;
    console.log(`\n${res.length - echecs} PASS / ${echecs} FAIL`);
    process.exit(echecs ? 1 : 0);
  }
})();
