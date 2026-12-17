/* PLAN DU 15/12 (SUITE, 16/12) : RISQUES DE CONCURRENCE SIGNALÉS PAR CODEX SUR LES SUGGESTIONS DE RÉSERVE.
 * Chaque risque est forcé de façon sûre : deux onglets du même poste (seul cas encore permis depuis le verrou par
 * poste) agissent sur la même suggestion pendant qu'une connexion à part tient quelques secondes le stock du produit
 * (SELECT ... FOR UPDATE), ce qui fige le premier traitement au milieu de sa transaction.
 *  R1a. Modifier la quantité d'une ligne pendant son traitement : attendu, la ligne reste « Traitée » (quantité et
 *       mouvement du traitement), la modification est refusée.
 *  R1b. Retirer (quantité 0) une ligne pendant son traitement : même attendu.
 *  R2.  Suggestion supprimée (autre onglet) pendant qu'on lance son traitement : la suggestion était tenue ; la
 *       suppression part la première, puis « Traiter ». Attendu : elle reste supprimée, rien n'est déplacé.
 *  R2b. Même chose quand l'autre onglet ferme sa fenêtre (libération du verrou) ; R2c. quand il l'ouvre.
 *  R4.  Deux annulations simultanées de la même ligne traitée : attendu, un seul mouvement inverse, le stock rendu
 *       une seule fois, la ligne « Annulée » ; l'autre annulation est refusée.
 * Parcours réel : saisie dans la grille (clic sur la quantité retenue, Entrée), « Traiter la suggestion » / « Oui »,
 * icône « Annuler le mouvement » de la liste des suggestions, confirmée par un second clic sur l'icône.
 * Jeu d'essai (ZZE2E, retiré ; produits remis) : une suggestion par cas, quantités 2, 3 et 4, réserves 7, 6 et 9 ; pour R4, 5 boîtes au rayon au départ, de quoi permettre deux mouvements inverses.
 * Lancement seul : node src/test/e2e/reserve/test-suggestion-concurrence-1612.js
 */
const { chromium } = require('playwright-core');
const { execFileSync, spawn } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });
const droits = ['P_TRAITER_RESERVE', 'P_SM_RESERVE', 'P_ANNULER_MOUVEMENT_RESERVE'].map((x) => privilegeEssai(q, exec, ENV_E2E.LOGIN, x));

const SUF = String(Date.now()).slice(-8);
const POSTE = 'ZZE2E-POSTE-CC-' + SUF;
const U1 = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
const P = q("SELECT s.lg_FAMILLE_ID FROM t_famille_stock s JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '1'"
  + " JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' AND f.str_STATUT = 'enable' AND COALESCE(f.bool_RESERVE, 0) = 0"
  + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille v WHERE v.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND v.lg_TYPE_STOCK_ID = '2')"
  + " AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = s.lg_FAMILLE_ID)"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " ORDER BY s.lg_FAMILLE_ID LIMIT 7 OFFSET 51").split('\n').filter(Boolean);
const LISTE = P.map((x) => `'${x}'`).join(',') || "''";
const SAUVE = ['t_famille', 't_famille_stock', 't_type_stock_famille'];
const SV = (tb) => `zze2e_cc_${SUF}_${tb}`, TS = (i) => `ZZE2E-CC-${SUF}-T${i}`;
/* un cas par produit : [nom, rayon, reserve, quantite] */
const CAS = [['R1a', 1, 7, 2], ['R1b', 2, 6, 3], ['R4', 5, 9, 4], ['R2', 1, 8, 3], ['R2b', 3, 5, 1], ['R2c', 0, 4, 2], ['R4b', 4, 8, 3]];
const SID = (i) => `ZZE2E-CC-S${i}-${SUF}`, REF = (i) => `SR-RAY-ZC${i}${SUF.slice(-3)}`, DID = (i) => `${SID(i)}-D0`;

function retirer() {
  const sids = CAS.map((c, i) => `'${SID(i)}'`).join(',');
  exec(`DELETE FROM t_mouvement_reserve WHERE lg_MOUVEMENT_SOURCE_ID IN (SELECT lg_MOUVEMENT_ID FROM (SELECT lg_MOUVEMENT_ID FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID LIKE 'ZZE2E-CC-S%-${SUF}-D0' AND lg_MOUVEMENT_ID IS NOT NULL) x);`
    + ` DELETE FROM t_mouvement_reserve WHERE lg_MOUVEMENT_ID IN (SELECT lg_MOUVEMENT_ID FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID LIKE 'ZZE2E-CC-S%-${SUF}-D0' AND lg_MOUVEMENT_ID IS NOT NULL);`
    + ` DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID IN (${sids}); DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID IN (${sids});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-CC-${SUF}-%';`);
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
  CAS.forEach(([nom, rayon, reserve, qte], i) => {
    const f = P[i];
    exec(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, lg_EMPLACEMENT_ID, lg_USER_CREATEUR_ID, dt_CREATED, dt_UPDATED)`
      + ` VALUES ('${SID(i)}', '${REF(i)}', 'RAYON', '${/^R2/.test(nom) ? 'MANUELLE' : 'AUTOMATIQUE'}', 'A_TRAITER', 'ZZE2E', '1', '${U1}', NOW() - INTERVAL 1 HOUR, NOW() - INTERVAL 1 HOUR);`
      + ` UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_MINI_RAYON = 5, int_SEUIL_RESERVE = ${rayon + qte} WHERE lg_FAMILLE_ID = '${f}';`
      + ` UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${rayon}, int_NUMBER = ${rayon} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1';`
      + ` UPDATE t_type_stock_famille SET int_NUMBER = ${rayon} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1';`
      + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
      + ` VALUES ('${TS(i)}', '${f}', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', ${reserve});`
      + ` INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE,`
      + ` int_STOCK_RAYON, int_STOCK_RESERVE, int_SEUIL_DECLENCHEUR, int_CIBLE, int_DISPONIBLE, str_FORMULE, str_ETAT, dt_CREATED, dt_UPDATED) VALUES ('${DID(i)}', '${SID(i)}', '${f}',`
      + ` ${qte}, ${qte}, 0, ${rayon}, ${reserve}, 5, ${rayon + qte}, ${reserve}, 'ZZE2E', 'PROPOSEE', NOW() - INTERVAL 1 HOUR, NOW() - INTERVAL 1 HOUR);`);
  });
}
const stock = (i) => q(`SELECT CONCAT_WS('/', s.int_NUMBER_AVAILABLE, t.int_NUMBER, r.int_NUMBER) FROM t_famille_stock s JOIN t_type_stock_famille r ON r.lg_TYPE_STOCK_FAMILLE_ID = '${TS(i)}'`
  + ` JOIN t_type_stock_famille t ON t.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND t.lg_EMPLACEMENT_ID = '1' AND t.lg_TYPE_STOCK_ID = '1' WHERE s.lg_FAMILLE_ID = '${P[i]}' AND s.lg_EMPLACEMENT_ID = '1'`);
const ligne = (i) => q(`SELECT CONCAT_WS('|', str_ETAT, int_QTE_RETENUE, int_QTE_DEPLACEE, IF(lg_MOUVEMENT_ID IS NULL, 'sans mvt', 'mvt')) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${DID(i)}'`);
const nbMvt = (i) => q(`SELECT CONCAT(SUM(lg_MOUVEMENT_SOURCE_ID IS NULL), '+', SUM(lg_MOUVEMENT_SOURCE_ID IS NOT NULL)) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${P[i]}' AND dt_CREATED >= '${debut}'`);

/* tient la suggestion (son en-tete) pendant n secondes, depuis une connexion a part */
function tenirSuggestion(i, secondes) {
  const sql = `START TRANSACTION; SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID(i)}' FOR UPDATE; SELECT SLEEP(${secondes}); COMMIT;`;
  return lancerTenue(sql);
}
/* connexion a part ; rend une promesse qui echoue si la connexion de blocage echoue */
function lancerTenue(sql) {
  return new Promise((resolve, reject) => { const c = spawn('mariadb', [...ENV_E2E.MARIADB, DB, '-sN', '-e', sql]);
    c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('connexion de blocage : code ' + code)))); c.on('error', reject); });
}
/* duree d'une reponse depuis maintenant (preuve qu'elle a attendu le verrou tenu) */
const chrono = (r) => { const t0 = Date.now(); return r.then((x) => ({ x, ms: Date.now() - t0 })); };
/* liste des suggestions : icone de suppression (suggestion manuelle), confirmee par un second clic ; rend la reponse */
async function supprimerDepuisListe(p, sid, ref) {
  await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load());
  await p.waitForFunction(() => !Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().isLoading(), null, { timeout: 30000 });
  await p.waitForTimeout(800);
  const icone = () => p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first().locator('.sugg-suppr');
  await icone().click();
  await p.waitForTimeout(700);
  const r = p.waitForResponse((x) => x.url().indexOf('/suggestion-reserve/' + encodeURIComponent(sid)) >= 0 && x.request().method() === 'DELETE', { timeout: 120000 });
  await icone().click();
  return r;
}
/* tient le stock du produit (rayon et reserve) pendant n secondes, depuis une connexion a part */
function tenirStock(i, secondes) {
  const sql = `START TRANSACTION; SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${P[i]}' AND lg_EMPLACEMENT_ID = '1' FOR UPDATE;`
    + ` SELECT COUNT(*) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P[i]}' AND lg_EMPLACEMENT_ID = '1' FOR UPDATE; SELECT SLEEP(${secondes}); COMMIT;`;
  return lancerTenue(sql);
}

async function onglet(ctx) {
  const p = await ctx.newPage();
  p.erreurs = []; p.on('pageerror', (e) => p.erreurs.push(String(e.message)));
  return p;
}
async function ouvrirMenuReserve(p) {
  const libR = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
    if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
  const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
  await ouvrirMenu(p, texte(libR[0]), texte(libR[1]));
  await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
  await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
}
async function ouvrirSuggestion(p, ref) {
  await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load());
  await p.waitForFunction(() => !Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().isLoading(), null, { timeout: 30000 });
  await p.waitForTimeout(600);
  await p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first().dblclick();
  /* le bouton dit « Traiter la suggestion », ou « Deja traitee » une fois la suggestion traitee */
  const T = /^(Traiter la suggestion|Deja traitee|Annulee)$/;
  await p.waitForFunction((src) => Ext.ComponentManager.all.getArray().some((x) => x.isXType && x.isXType('button') && new RegExp(src).test(x.text || '') && x.rendered && x.isVisible(true)), T.source, { timeout: 30000 });
  await p.waitForTimeout(1500);
  return p.evaluate(() => { const w = Ext.ComponentQuery.query('window{isVisible()}').filter((x) => x.down('gridpanel') && x.query('button').some((bt) => /^(Traiter la suggestion|Deja traitee|Annulee)$/.test(bt.text || '')))[0];
    return { fen: w.getId(), grille: w.down('gridpanel').getId() }; });
}
/* ferme, par leurs boutons, les messages puis toutes les fenetres ouvertes (compte rendu, suggestion) */
async function fermer(p) {
  for (let k = 0; k < 8; k++) {
    const msg = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*(OK|Fermer|Non)\s*$/ }).first();
    if (await msg.isVisible().catch(() => false)) { await msg.click().catch(() => {}); await p.waitForTimeout(400); continue; }
    const fermerBtn = p.locator('.x-window:not(.x-message-box) .x-btn').filter({ visible: true, hasText: /^\s*Fermer\s*$/ }).last();
    if (await fermerBtn.isVisible().catch(() => false)) { await fermerBtn.click().catch(() => {}); await p.waitForTimeout(600); continue; }
    const croix = p.locator('.x-window:not(.x-message-box) .x-tool-close').filter({ visible: true }).last();
    if (await croix.isVisible().catch(() => false)) { await croix.click().catch(() => {}); await p.waitForTimeout(600); continue; }
    break;
  }
}
/* « Traiter la suggestion » puis « Oui » ; rend la promesse de la reponse */
async function traiter(p, sid) {
  await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*Traiter la suggestion\s*$/ }).last().click();
  await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*Oui\s*$/ }).first().waitFor({ state: 'visible', timeout: 10000 });
  const r = p.waitForResponse((x) => x.url().indexOf('/suggestion-reserve/' + encodeURIComponent(sid) + '/traiter') >= 0, { timeout: 120000 });
  await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*Oui\s*$/ }).first().click();
  return r;
}
/* saisie de la quantite retenue de la premiere ligne (clic, valeur, Entree) ; rend la promesse de la reponse */
async function saisirQuantite(p, e, valeur) {
  const col = await p.evaluate((g) => Ext.getCmp(g).headerCt.getGridColumns().find((c) => /retenue/i.test(c.text || '')).getId(), e.grille);
  const champ = p.locator('.x-editor input').filter({ visible: true }).first();
  /* a l'ouverture, la saisie de la premiere quantite est deja ouverte (voulu) : sinon on clique la cellule */
  if (!(await champ.isVisible().catch(() => false))) {
    await p.locator('#' + e.grille + ' .x-grid-row').first().locator('td.x-grid-cell-' + col).click();
  }
  await champ.waitFor({ state: 'visible', timeout: 10000 });
  await champ.fill(String(valeur));
  const r = p.waitForResponse((x) => /\/ligne\/[^/]+\/(quantite|supprimer)|\/ligne\/[^/]+$/.test(x.url()) && x.request().method() !== 'GET', { timeout: 120000 });
  await champ.press('Enter');
  return r;
}
/* liste des suggestions : icone « Annuler le mouvement » de la ligne, puis second clic sur l'icone (confirmation dans
   l'icone) ; rend la promesse de la reponse */
async function chargerListe(p) {
  await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load());
  await p.waitForFunction(() => !Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().isLoading(), null, { timeout: 30000 });
  await p.waitForTimeout(800);
}
/* comme annulerDepuisListe, sans recharger la liste : l'ecran du poste n'a pas encore vu l'annulation faite ailleurs */
async function annulerSansRecharger(p, sid, ref) {
  const icone = () => p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first().locator('.sugg-annuler');
  await icone().click();
  await p.waitForTimeout(700);
  const r = p.waitForResponse((x) => x.url().indexOf('/suggestion-reserve/' + encodeURIComponent(sid) + '/annuler') >= 0, { timeout: 120000 });
  await icone().click();
  return r;
}
async function annulerDepuisListe(p, sid, ref) {
  await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load());
  await p.waitForFunction(() => !Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().isLoading(), null, { timeout: 30000 });
  await p.waitForTimeout(800);
  const champ = await p.evaluate(() => { const c = Ext.getCmp('reservemanagerID').down('#fMotifSuppression'); return c && c.inputEl ? c.inputEl.dom.id : null; });
  if (champ) { await p.locator('#' + champ).fill('ZZE2E concurrence'); }
  const icone = () => p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first().locator('.sugg-annuler');
  await icone().click();
  await p.waitForTimeout(700);
  const r = p.waitForResponse((x) => x.url().indexOf('/suggestion-reserve/' + encodeURIComponent(sid) + '/annuler') >= 0, { timeout: 120000 });
  await icone().click();
  return r;
}
const corps = async (r) => { const x = await r; let j = null; try { j = await x.json(); } catch (e) { j = null; } return { statut: x.status(), j }; };

(async () => {
  ok('Précondition : 7 produits hors réserve, sans mouvement de réserve', P.length === 7, P.length);
  if (P.length !== 7) { process.exit(1); }
  let b = null;
  const origine = CAS.map((c, i) => q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '/', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P[i]}' AND lg_EMPLACEMENT_ID = '1'`));
  try {
    droits.forEach((d) => d.accorder());
    retirer();
    creer();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    await ctx.addInitScript((n) => { try { localStorage.setItem('prestige.poste', n); localStorage.setItem('prestige.poste.demande', '1'); } catch (e) { /* rien */ } }, POSTE);
    const p1 = await onglet(ctx);
    await connexion(p1, ENV_E2E.LOGIN, 'e2etest');
    const p2 = await onglet(ctx);
    await p2.goto(p1.url());
    await p2.waitForFunction(() => window.Ext && Ext.ComponentQuery.query('navigation').length > 0 && Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().childNodes.length > 0, null, { timeout: 120000 });
    await ouvrirMenuReserve(p1);
    await ouvrirMenuReserve(p2);

    /* R1a et R1b : le traitement de l'onglet 1 est fige sur le stock ; l'onglet 2 change la quantite (R1a) ou la
       met a 0 (R1b) pendant ce temps */
    for (const [i, valeur] of [[0, 1], [1, 0]]) {
      const [nom, rayon, reserve, qte] = CAS[i];
      const e1 = await ouvrirSuggestion(p1, REF(i));
      const e2 = await ouvrirSuggestion(p2, REF(i));
      const tenu = tenirStock(i, 8);
      await p1.waitForTimeout(1500);
      const rT = traiter(p1, SID(i));
      await p1.waitForTimeout(1500);
      const rQ = chrono(saisirQuantite(p2, e2, valeur));
      const [t, mq] = await Promise.all([corps(rT), rQ]);
      const m = await corps(Promise.resolve(mq.x));
      ok(`${nom}. Ordre forcé : la saisie de l'autre onglet a attendu le traitement figé (plus de 3 s)`, mq.ms > 3000, mq.ms + ' ms');
      ok(`${nom}. Le traitement a réussi (réponse 200, succès)`, t.statut === 200 && t.j && t.j.success === true, JSON.stringify([t.statut, t.j && t.j.success]));
      await tenu;
      await p1.waitForTimeout(1500);
      const l = ligne(i);
      ok(`${nom}. Ligne traitée pendant que l'autre onglet la ${valeur ? 'modifie' : 'retire'} : reste « Traitée », ${qte} déplacée(s), quantité retenue ${qte}, mouvement gardé`, l === `TRAITEE|${qte}|${qte}|mvt`, l);
      ok(`${nom}. La ${valeur ? 'modification' : 'suppression'} de l'autre onglet est refusée proprement (réponse du serveur, message « déjà traitée », pas d'erreur)`, m.statut === 200 && m.j && m.j.success === false && /trait/i.test(String(m.j.message)), JSON.stringify([m.statut, m.j && m.j.success, m.j && m.j.message]));
      ok(`${nom}. Stock déplacé une seule fois : ${rayon + qte}/${rayon + qte}/${reserve - qte}, un seul mouvement`, stock(i) === `${rayon + qte}/${rayon + qte}/${reserve - qte}` && nbMvt(i) === '1+0', stock(i) + ' ' + nbMvt(i) + ' traitement ' + JSON.stringify([t.statut, t.j && t.j.success]));
      await fermer(p2);
      await fermer(p1);
      /* et un nouveau traitement ne rejoue rien */
      const e1b = await ouvrirSuggestion(p1, REF(i));
      const btnActif = await p1.evaluate((f) => Ext.getCmp(f).query('button').filter((bt) => /^(Traiter la suggestion|Deja traitee)$/.test(bt.text || '')).some((bt) => !bt.isDisabled()), e1b.fen);
      ok(`${nom}. Après coup, la suggestion n'est plus à traiter`, !btnActif && q(`SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID(i)}'`) === 'TRAITEE', q(`SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID(i)}'`));
      await fermer(p1);
    }

    /* R4 : la ligne est traitee normalement, puis les deux onglets l'annulent en meme temps, le stock etant tenu */
    {
      const i = 2, [nom, rayon, reserve, qte] = CAS[i];
      const e1 = await ouvrirSuggestion(p1, REF(i));
      await corps(traiter(p1, SID(i)));
      await p1.waitForTimeout(2500);
      await fermer(p1);
      ok(`${nom}. Ligne traitée d'abord : ${rayon + qte}/${rayon + qte}/${reserve - qte}`, ligne(i) === `TRAITEE|${qte}|${qte}|mvt` && stock(i) === `${rayon + qte}/${rayon + qte}/${reserve - qte}`, ligne(i) + ' ' + stock(i));
      const tenu = tenirStock(i, 8);
      await p1.waitForTimeout(1500);
      const rA = annulerDepuisListe(p1, SID(i), REF(i));
      const rB = annulerDepuisListe(p2, SID(i), REF(i));
      const [a, c] = await Promise.all([corps(rA), corps(rB)]);
      await tenu;
      await p1.waitForTimeout(1500);
      const annules = [a, c].map((x) => (x.j && (x.j.total_annule || 0)) || 0);
      ok(`${nom}. Deux annulations simultanées : un seul mouvement inverse`, nbMvt(i) === '1+1', nbMvt(i));
      ok(`${nom}. Stock rendu une seule fois : ${rayon}/${rayon}/${reserve}`, stock(i) === `${rayon}/${rayon}/${reserve}`, stock(i));
      ok(`${nom}. Ligne « Annulée », une seule annulation comptée, l'autre refusée`, ligne(i).startsWith('ANNULEE|') && annules[0] + annules[1] === 1, ligne(i) + ' ' + JSON.stringify([a.j, c.j].map((x) => x && [x.total_annule, x.total_refuse, x.message, ((x.lignes_refusees || [])[0] || {}).code, ((x.lignes_refusees || [])[0] || {}).message, ((x.lignes_non_annulables || [])[0] || {}).motif_refus])));
      /* point 10 (17/12) : la seconde annulation dit « déjà annulée », jamais « Échec technique », à l'écran comme dans la réponse */
      await p1.waitForTimeout(800);
      const bilans = await Promise.all([p1, p2].map((p) => p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').dernierBilanAnnulation || '')));
      const perdante = [a, c].find((x) => !(x.j && x.j.total_annule > 0));
      const textePerdant = bilans[[a, c].indexOf(perdante)] || '';
      const codesPerdant = perdante && perdante.j ? (perdante.j.lignes_refusees || []).concat(perdante.j.lignes_non_annulables || []).map((l) => l.code || '') : [];
      ok(`${nom}. Seconde annulation : réponse « déjà annulée », sans erreur technique`, !!perdante && perdante.statut === 200 && /d[ée]j[aà] annul/i.test(String(perdante.j && perdante.j.message)) && !/technique/i.test(JSON.stringify(perdante.j)) && codesPerdant.indexOf('ERREUR_TECHNIQUE') < 0, JSON.stringify(perdante && [perdante.statut, perdante.j]));
      ok(`${nom}. Écran du second poste : « déjà annulée », sans « Échec technique » ni renvoi vers le détail des refus`, /d[ée]j[aà] annul/i.test(textePerdant) && !/technique|refus/i.test(textePerdant), JSON.stringify(bilans));
      ok(`${nom}. Écran du premier poste : une ligne annulée`, bilans.some((b) => /^1 ligne\(s\) annul/i.test(b)), JSON.stringify(bilans));
      const pj = (perdante && perdante.j) || {};
      ok(`${nom}. Seconde annulation : code « déjà annulée », aucun refus compté, ligne présentée parmi les lignes sans mouvement à annuler`,
        pj.success === false && pj.code === 'LIGNE_DEJA_ANNULEE' && pj.total_refuse === 0 && (pj.lignes_refusees || []).length === 0
        && (pj.lignes_non_annulables || []).some((l) => /d[ée]j[aà] annul/i.test(String(l.motif_refus)) && String((l.identite || l).str_NAME || '') !== ''), JSON.stringify(pj));
      ok(`${nom}. Suggestion « Annulée » à la fin`, q(`SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID(i)}'`) === 'ANNULEE', q(`SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID(i)}'`));
    }
    /* R4b : le second poste annule APRES la fin de la premiere annulation, depuis sa liste pas encore rechargee (icone
       encore affichee) : il doit lire « déjà annulée », et ce clic ne laisse aucune trace */
    {
      const i = 6, [nom, rayon, reserve, qte] = CAS[i];
      await ouvrirSuggestion(p1, REF(i));
      await corps(traiter(p1, SID(i)));
      await p1.waitForTimeout(2500);
      await fermer(p1);
      await chargerListe(p2);
      const cA = await corps(annulerDepuisListe(p1, SID(i), REF(i)));
      await p1.waitForTimeout(1500);
      const etatSugg = () => q(`SELECT CONCAT_WS('|', str_STATUT, dt_CLOTURE, lg_USER_CLOTURE_ID, lg_USER_TRAITANT_ID, dt_UPDATED) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID(i)}'`);
      const avant = { sugg: etatSugg(), ligne: ligne(i), stock: stock(i), mvt: nbMvt(i) };
      ok(`${nom}. Première annulation faite : ligne « Annulée », stock ${rayon}/${rayon}/${reserve}, 1+1 mouvements`, cA.j && cA.j.total_annule === 1 && avant.ligne.startsWith('ANNULEE|') && avant.stock === `${rayon}/${rayon}/${reserve}` && avant.mvt === '1+1', JSON.stringify([cA.j && cA.j.message, avant]));
      await p2.waitForTimeout(1200);
      const cB = await corps(annulerSansRecharger(p2, SID(i), REF(i)));
      await p2.waitForTimeout(1200);
      const bilanB = await p2.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').dernierBilanAnnulation || '');
      const apres = { sugg: etatSugg(), ligne: ligne(i), stock: stock(i), mvt: nbMvt(i) };
      const bj = cB.j || {};
      ok(`${nom}. Second clic après coup : réponse « déjà annulée » (code, aucun refus, aucune annulation)`, cB.statut === 200 && bj.success === false && bj.code === 'LIGNE_DEJA_ANNULEE' && bj.total_annule === 0 && bj.total_refuse === 0 && /d[ée]j[aà] annul/i.test(String(bj.message)), JSON.stringify([cB.statut, bj]));
      ok(`${nom}. Écran du second poste : « déjà annulée »`, /d[ée]j[aà] annul/i.test(bilanB) && !/technique|refus|0 ligne/i.test(bilanB), bilanB);
      ok(`${nom}. Bilan du second clic : rien n'a bougé (suggestion, clôture et auteur, ligne, stock, mouvements)`, JSON.stringify(apres) === JSON.stringify(avant), JSON.stringify([avant, apres]));
    }
    /* R2 : la suggestion est tenue ; l'onglet 2 la supprime (en attente), puis l'onglet 1 lance son traitement */
    {
      const i = 3, [nom, rayon, reserve] = CAS[i];
      const e1 = await ouvrirSuggestion(p1, REF(i));
      const tenu = tenirSuggestion(i, 8);
      await p1.waitForTimeout(1500);
      const rS = chrono(supprimerDepuisListe(p2, SID(i), REF(i)));
      await p1.waitForTimeout(2500);
      const rT = traiter(p1, SID(i));
      const [supc, t] = await Promise.all([rS, corps(rT)]);
      const sup = await corps(Promise.resolve(supc.x));
      ok(`${nom}. Ordre forcé : la suppression a attendu la suggestion tenue (plus de 3 s)`, supc.ms > 3000, supc.ms + ' ms');
      await tenu;
      await p1.waitForTimeout(2000);
      const statut = q(`SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID(i)}'`);
      ok(`${nom}. Suppression acceptée`, sup.j && sup.j.success === true, JSON.stringify([sup.statut, sup.j && sup.j.message]));
      ok(`${nom}. La suggestion reste supprimée après le traitement lancé de l'autre onglet`, statut === 'SUPPRIMEE', statut);
      ok(`${nom}. Rien n'est déplacé : ligne non traitée, aucun mouvement, stock ${rayon}/${rayon}/${reserve}`, !ligne(i).startsWith('TRAITEE') && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${P[i]}' AND dt_CREATED >= '${debut}'`) === '0', ligne(i) + ' ' + nbMvt(i) + ' ' + stock(i));
      ok(`${nom}. Stock inchangé`, stock(i) === `${rayon}/${rayon}/${reserve}`, stock(i));
      ok(`${nom}. Le traitement est refusé avec un message (suggestion supprimée)`, t.statut === 200 && t.j && t.j.success === false && /supprim/i.test(String(t.j.message)), JSON.stringify([t.statut, t.j && t.j.success, t.j && t.j.message, t.j && t.j.total_reussi]));
      await fermer(p1);
      await fermer(p2);
    }
    /* R2b : l'onglet 1 a la suggestion ouverte ; elle est tenue ; l'onglet 2 la supprime (en attente) ; l'onglet 1
       ferme sa fenetre (liberation du verrou, en attente). R2c : meme chose, l'onglet 1 l'ouvre au lieu de fermer. */
    for (const [i, action] of [[4, 'ferme'], [5, 'ouvre']]) {
      const nom = CAS[i][0];
      if (action === 'ferme') { await ouvrirSuggestion(p1, REF(i)); }
      else {
        await p1.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load());
        await p1.waitForFunction(() => !Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().isLoading(), null, { timeout: 30000 });
        await p1.waitForTimeout(800);
      }
      const tenu = tenirSuggestion(i, 8);
      await p1.waitForTimeout(1500);
      const rS = chrono(supprimerDepuisListe(p2, SID(i), REF(i)));
      await p1.waitForTimeout(2000);
      let rA;
      if (action === 'ferme') {
        rA = p1.waitForResponse((x) => /\/liberer/.test(x.url()), { timeout: 60000 });
        await p1.locator('.x-window:not(.x-message-box) .x-tool-close').filter({ visible: true }).last().click();
      } else {
        rA = p1.waitForResponse((x) => /\/ouvrir/.test(x.url()), { timeout: 60000 });
        await p1.locator('.x-grid-row').filter({ visible: true, hasText: REF(i) }).first().dblclick();
      }
      const [supc] = await Promise.all([rS, rA, tenu]);
      await p1.waitForTimeout(1500);
      const statut = q(`SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID(i)}'`);
      ok(`${nom}. Ordre forcé : la suppression a attendu (plus de 3 s)`, supc.ms > 3000, supc.ms + ' ms');
      ok(`${nom}. Suggestion supprimée pendant que l'autre onglet ${action === 'ferme' ? 'ferme sa fenêtre' : "l'ouvre"} : elle reste supprimée`, statut === 'SUPPRIMEE', statut);
      await fermer(p1);
      await fermer(p2);
    }
    ok('Aucune erreur JavaScript', [p1, p2].every((p) => p.erreurs.length === 0), JSON.stringify([p1, p2].map((p) => p.erreurs.slice(0, 2))));
  } catch (e) {
    ok('Le test va jusqu\'au bout', false, String(e && e.stack).slice(0, 700));
  } finally {
    if (b) { await b.close().catch(() => {}); }
    try { remettre(); } catch (e) { ok('Remise des produits', false, String(e && e.message).slice(0, 300)); }
    droits.forEach((d) => { try { d.reprendre(); } catch (e) { ok('Reprise des droits d\'essai', false, String(e && e.message).slice(0, 300)); } });
    ok('Nettoyage : suggestions, mouvements, stocks et sauvegardes d\'essai retirés, produits remis',
      q(`SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID LIKE 'ZZE2E-CC-S%-${SUF}'`) === '0'
      && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}'`) === '0'
      && q(`SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-CC-${SUF}-%'`) === '0'
      && q(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'zze2e_cc_${SUF}_%'`) === '0'
      && CAS.every((c, i) => q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '/', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P[i]}' AND lg_EMPLACEMENT_ID = '1'`) === origine[i]));
  }
  const ko = res.filter((r) => !r.c).length;
  console.log(`\n${res.length - ko}/${res.length} ${ko ? 'ECHEC' : 'OK'}`);
  process.exit(ko ? 1 : 0);
})();
