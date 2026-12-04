/* PLAN DU 03/12, POINTS 8 ET 17 : QUESTION « NETTOYER LA SUGGESTION ? » DE LA SUGGESTION DE REAPPRO.
 *
 * Attendu :
 *  - la question ne s'affiche que pour une suggestion automatique (statut « auto »), jamais pour une suggestion creee
 *    par l'utilisateur (« is_Process »), meme si des produits sont repasses au-dessus du seuil ;
 *  - elle ne s'affiche qu'une fois, a l'ouverture : retirer un produit en saisissant 0 (puis Entree) ne la fait plus
 *    revenir (defaut du 03/12 : le chargement de l'ouverture etait rejoue par le rechargement de la grille) ;
 *  - « Non, garder » : le curseur va dans la quantite du premier produit.
 * Jeu d'essai (retire a la fin) : deux suggestions de 6 produits, l'une automatique (A), l'autre de l'utilisateur (U) ;
 * dans chacune, 2 produits au-dessus du seuil (S) et 4 en dessous (K). Parametre KEY_NETTOYER_SUGGESTION_OUVERTURE a 0.
 * Vrai chemin : liste des suggestions > recherche de la reference > « Modifier » ; clavier dans la grille. 1280 x 600.
 * Rapprochement : nombre de la fenetre = regle appliquee aux stocks en base ; grille = base apres chaque retrait.
 * Bilan : deux lignes retirees (une trace chacune dans « Produits retires »), une quantite changee, rien d'autre ;
 * suggestion U intacte ; stocks inchanges.
 * Lancement seul : node src/test/e2e/reappro/test-suggestion-nettoyage-0312.js
 */
const C = require('../prix-reference/commun');
const { ok, q, A } = C;

const MARQUE = 'E2E-LC-SN-';
const SA = MARQUE + 'A', SU = MARQUE + 'U', REF_A = 'E2ELCSNA', REF_U = 'E2ELCSNU';
const PARAM = 'KEY_NETTOYER_SUGGESTION_OUVERTURE';
const PARAM_AVANT = q(`SELECT IFNULL(MAX(str_VALUE), 'ABSENT') FROM t_parameters WHERE str_KEY = '${PARAM}'`);
const ORIGINE = {};
let L = [];

function produits(n) {
  return q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, s.int_NUMBER_AVAILABLE) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE BETWEEN 10 AND 400 AND f.int_CIP REGEXP '^[0-9]{6,13}$'"
    + " AND (SELECT COUNT(*) FROM t_famille_stock y WHERE y.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND y.lg_EMPLACEMENT_ID = '1') = 1"
    + " AND COALESCE(f.bool_RESERVE, 0) = 0"
    + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')"
    + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND so.str_STATUT <> 'is_Closed')"
    + " AND f.str_NAME LIKE 'C%' ORDER BY f.str_NAME LIMIT " + n).split(/\r?\n/).filter(Boolean).map((l) => { const [id, r] = l.split('|'); return { id, r: Number(r) }; });
}
function parametre(v) {
  if (v === 'ABSENT') { C.exec(`DELETE FROM t_parameters WHERE str_KEY = '${PARAM}'`); } else { C.exec(`UPDATE t_parameters SET str_VALUE = '${v}' WHERE str_KEY = '${PARAM}'`); }
}
function nettoyer() {
  C.exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN ('${SA}', '${SU}');`
    + `DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN ('${SA}', '${SU}'); DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${SA}', '${SU}');`);
  Object.keys(ORIGINE).forEach((id) => C.exec(`UPDATE t_famille SET int_SEUIL_MIN = ${ORIGINE[id]} WHERE lg_FAMILLE_ID = '${id}'`));
  if (PARAM_AVANT !== 'ABSENT') { parametre(PARAM_AVANT); }
}
function poser() {
  L = produits(12);
  if (L.length !== 12) { return 'produits insuffisants'; }
  L.forEach((x) => { ORIGINE[x.id] = q(`SELECT IFNULL(int_SEUIL_MIN, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`); });
  const grossiste = q('SELECT lg_GROSSISTE_ID FROM t_grossiste LIMIT 1');
  [[SA, REF_A, 'auto', L.slice(0, 6)], [SU, REF_U, 'is_Process', L.slice(6)]].forEach(([s, ref, statut, lp]) => {
    C.exec(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${s}', '${ref}', '${grossiste}', '${statut}', NOW(), NOW())`);
    lp.forEach((x, i) => {
      C.exec(`UPDATE t_famille SET int_SEUIL_MIN = ${i < 4 ? 100000 : x.r - 1 - i} WHERE lg_FAMILLE_ID = '${x.id}'`);
      C.exec('INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE,'
        + ` int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg) VALUES ('${s}-L${i}', '${s}', '${grossiste}', '${x.id}', ${i + 2}, 100, 150, 100, NOW(), NOW(), 'is_Process', 0)`);
    });
  });
  return null;
}
const lignes = (s) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID), '') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${s}'`).split(',').filter(Boolean);
const journal = (s) => q(`SELECT COUNT(*) FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID = '${s}'`);
const aSortir = (s) => q(`SELECT COUNT(*) FROM t_suggestion_order_details d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
  JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
  WHERE d.lg_SUGGESTION_ORDER_ID = '${s}' AND f.int_SEUIL_MIN IS NOT NULL AND s.int_NUMBER_AVAILABLE > f.int_SEUIL_MIN`.replace(/\n\s*/g, ' '));
const stocks = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '1' AND lg_FAMILLE_ID IN (${L.map((x) => `'${x.id}'`).join(',') || "''"})`);

(async () => {
  try { nettoyer(); } catch (e) { /* rien */ }
  let erreur;
  try { erreur = poser(); } catch (e) { erreur = String(e.message).split('\n')[0]; }
  if (erreur) { console.log('FATAL : ' + erreur); nettoyer(); process.exit(1); }
  parametre('0');
  const sess = await C.connecterEtOuvrirVente();
  const { p } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  /* chaque affichage de la question est compte, meme bref */
  await p.evaluate(() => { window.e2eQuestions = 0; Ext.util.Observable.observe(Ext.window.Window, { show: (w) => { if (/Nettoyer la suggestion/.test(w.title || '')) { window.e2eQuestions++; } } }); });
  const questions = () => p.evaluate(() => window.e2eQuestions);
  const fenetre = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /Nettoyer la suggestion/.test(x.title || ''))[0];
    return w ? { texte: w.down('#texteNettoyageSugg').getEl().dom.textContent, non: w.down('#btnNettoyerNon').getEl().dom.id } : null; });
  let reponseOuverture = null;
  const ouvrir = async (ref) => {
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.click('#rechecher-inputEl');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(ref, { delay: 20 });
    await p.keyboard.press('Enter');
    const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
    await rangee.waitFor({ timeout: 30000 });
    const ouverture = p.waitForResponse((r) => /suggestion\/ouverture/.test(r.url()), { timeout: 30000 });
    await rangee.locator('img[data-qtip="Modifier"], .x-action-col-icon[data-qtip="Modifier"]').first().click({ timeout: 10000 });
    reponseOuverture = await (await ouverture).json();
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(2000);
  };
  /* editeur de quantite actif : ligne, colonne, curseur dedans, visible dans l'ecran */
  const saisieQte = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelSuggestionID'), pl = g.getPlugin('cellplugin'), ed = pl.activeEditor;
    if (!ed) { return null; }
    const ctx = pl.context || {}, champ = ed.field, r = champ.inputEl.dom.getBoundingClientRect();
    return { ligne: g.getStore().indexOf(ctx.record), col: ctx.column && ctx.column.dataIndex, famille: ctx.record && ctx.record.get('lg_FAMILLE_ID'),
      curseur: document.activeElement === champ.inputEl.dom, visible: r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0 }; });
  const grille = () => p.evaluate(() => { const s = Ext.getCmp('gridpanelSuggestionID').getStore(); return { total: s.getTotalCount(), ids: s.getRange().map((r) => r.get('lg_FAMILLE_ID') + ':' + r.get('int_NUMBER')).sort() }; });
  try {
    const stocks0 = stocks(), u0 = lignes(SU);
    ok('Jeu d\'essai : dans chaque suggestion, la règle en base retire 2 produits sur 6', aSortir(SA) === '2' && aSortir(SU) === '2' && lignes(SA).length === 6 && u0.length === 6);

    /* ----- suggestion de l'utilisateur : jamais la question ----- */
    await ouvrir(REF_U);
    ok('Suggestion créée par l\'utilisateur (2 produits au-dessus du seuil) : aucune question à l\'ouverture', await fenetre() === null && await questions() === 0
      && reponseOuverture && reponseOuverture.aNettoyer === 0, JSON.stringify(reponseOuverture));
    ok('Suggestion de l\'utilisateur : rien n\'est retiré', lignes(SU).join() === u0.join() && journal(SU) === '0');

    /* ----- suggestion automatique : la question, une fois ----- */
    await ouvrir(REF_A);
    const f1 = await fenetre();
    ok('Suggestion automatique : la question s\'affiche à l\'ouverture, « 2 produits »', !!f1 && /2 produits sont repassés au-dessus du seuil/.test(f1.texte) && await questions() === 1,
      (f1 && f1.texte) + ' statut en base : ' + q(`SELECT CONCAT_WS(' ', str_STATUT, lg_GROSSISTE_ID, (SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${SA}')) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${SA}'`) + ' / ' + q(`SELECT COUNT(*) FROM t_suggestion_order WHERE str_REF = '${REF_A}'`));
    ok('Rapprochement : nombre de la question = règle en base = réponse de l\'ouverture', !!f1 && reponseOuverture.aNettoyer === Number(aSortir(SA)), JSON.stringify(reponseOuverture));

    /* ----- « Non, garder » : curseur dans la quantite du premier produit ----- */
    await p.click('#' + f1.non);
    await p.waitForTimeout(1000);
    const s1 = await saisieQte();
    const premier = await p.evaluate(() => Ext.getCmp('gridpanelSuggestionID').getStore().getAt(0).get('lg_FAMILLE_ID'));
    ok('« Non » : le curseur est dans la quantité du premier produit, visible à 1280×600', !!s1 && s1.ligne === 0 && s1.col === 'int_NUMBER' && s1.curseur && s1.visible && s1.famille === premier, JSON.stringify(s1));
    ok('« Non » : fenêtre fermée, rien n\'est retiré', await fenetre() === null && lignes(SA).length === 6 && journal(SA) === '0');

    /* ----- retrait par 0 + Entree, deux fois : la question ne revient pas ----- */
    const retires = [];
    for (let k = 0; k < 2; k++) {
      const s = (await saisieQte()) || {};
      retires.push(s.famille);
      await p.keyboard.type('0', { delay: 20 });
      const del = p.waitForResponse((r) => /suggestion\/item\//.test(r.url()) && r.request().method() === 'DELETE', { timeout: 20000 });
      await p.keyboard.press('Enter');
      await del;
      await p.waitForFunction(() => !Ext.getCmp('gridpanelSuggestionID').getStore().isLoading(), null, { timeout: 20000 });
      await p.waitForTimeout(2500);
      ok(`Retrait n° ${k + 1} par 0 + Entrée : la question ne revient pas`, await fenetre() === null && await questions() === 1, (await questions()) + ' affichage(s)');
      const g = await grille(), base = lignes(SA);
      ok(`Retrait n° ${k + 1} : ligne retirée en base, grille = base (${6 - k - 1} lignes)`, base.length === 5 - k && !base.some((x) => x.startsWith(s.famille + ':'))
        && g.total === base.length && JSON.stringify(g.ids) === JSON.stringify(base.slice().sort()), JSON.stringify(g) + ' / ' + base.join());
    }
    /* ----- une quantite changee (3) : pas de question non plus ----- */
    const s3 = (await saisieQte()) || {};
    await p.keyboard.type('3', { delay: 20 });
    const maj = p.waitForResponse((r) => /update-qte-cmde/.test(r.url()), { timeout: 20000 });
    await p.keyboard.press('Enter');
    await maj;
    await p.waitForTimeout(1500);
    ok('Quantité changée (3) : enregistrée, pas de question', !!s3 && lignes(SA).includes(s3.famille + ':3') && await fenetre() === null && await questions() === 1);

    /* ----- bilan ----- */
    const fin = lignes(SA);
    const attendu = L.slice(0, 6).filter((x) => !retires.includes(x.id)).map((x, i) => x.id + ':' + (x.id === s3.famille ? 3 : (L.slice(0, 6).findIndex((y) => y.id === x.id) + 2))).sort();
    ok('Bilan : 2 lignes retirées, une quantité changée, le reste intact', JSON.stringify(fin) === JSON.stringify(attendu), fin.join() + ' / ' + attendu.join());
    ok('Bilan : une trace par ligne retirée dans « Produits retirés » (2)', journal(SA) === '2' && retires.every((id) => q(`SELECT COUNT(*) FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID = '${SA}' AND lg_FAMILLE_ID = '${id}'`) === '1'));
    ok('Bilan : suggestion de l\'utilisateur intacte, stocks inchangés', lignes(SU).join() === u0.join() && journal(SU) === '0' && stocks() === stocks0);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/suggestion-nettoyage-0312-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    await sess.b.close().catch(() => {});
    nettoyer();
    C.nettoyer();
    ok('Jeu d\'essai retiré, seuils et paramètre remis', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${SA}', '${SU}')`) === '0'
      && q(`SELECT IFNULL(MAX(str_VALUE), 'ABSENT') FROM t_parameters WHERE str_KEY = '${PARAM}'`) === PARAM_AVANT
      && Object.keys(ORIGINE).every((id) => q(`SELECT IFNULL(int_SEUIL_MIN, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`) === ORIGINE[id]));
    process.exit(A.bilan() ? 1 : 0);
  }
})();
