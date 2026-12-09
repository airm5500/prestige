/* PRODUITS SOUS SEUIL NON SUGGERES (09/12, copie clementine), POINTS 3 ET 4.
 *
 * Point 3 (precise le 09/12 : « l'utilisateur qui supprime un produit d'une suggestion auto ou supprime une
 * suggestion auto doit etre trace ») : retirer un produit ou supprimer une suggestion ne laissait aucune trace dans
 * le journal (t_event_log) : sur clementine, les
 * suggestions automatiques du 08/12 ont disparu entre 19:30 et 19:45 sans qu'on puisse dire qui l'a fait. Attendu :
 * une ligne par suggestion supprimee (icone « Supprimer » ou bouton « Supprimer suggestion » sur les coches), avec
 * l'utilisateur, la date, la reference, le grossiste et les produits (CIP, nom, quantite), lue par l'ecran « Fichier
 * Journal ».
 * Point 4 : retirer un produit d'une suggestion (0 + Entree) ou supprimer la suggestion laissait la fiche « en
 * suggestion » (int_ORERSTATUS 1) pour toujours. Attendu : etat recalcule (0/0 : plus rien en cours).
 *
 * Jeu d'essai (retire a la fin) : suggestion S (3 produits, quantites 2, 5, 7) et suggestion T (2 produits, 1 et 4),
 * statut « auto », creees en base comme les cree la vente.
 * Vrai chemin : « Suggestions » > recherche > « Modifier » > 0 + Entree ; liste > icone « Supprimer » et sa
 * confirmation dans la ligne ; coche + « Supprimer suggestion » et sa question ; « Fichier Journal » > recherche.
 * 1280 x 600.
 * Rapprochement : ligne du journal a l'ecran = base (utilisateur, reference, produits, quantites).
 * Bilan : exactement trois lignes de journal « Suggestions de commande » (un retrait, deux suppressions), une ligne retiree, deux suggestions
 * supprimees, etats de fiche recalcules, stocks et autres suggestions inchanges.
 * Lancement : BASE=http://localhost:12080/prestige DB_TEST=clementine_sugg E2E_BASE_LIBRE=1 node src/test/e2e/reappro/test-suppression-suggestion-trace-0912.js
 */
const C = require('./commun-sous-seuil-0912');
const { ok, q, exec, liste } = C;

const SUF = String(Date.now()).slice(-5);
const S = 'E2E-SST-S' + SUF, T = 'E2E-SST-T' + SUF, REF_S = 'E2ESSTS' + SUF, REF_T = 'E2ESSTT' + SUF;
const debut = q('SELECT NOW()');
const L = C.produitsLibres(5, 20);
const QTE = [2, 5, 7, 1, 4];
const ADMIN = q(`SELECT CONCAT_WS('|', lg_USER_ID, str_FIRST_NAME, str_LAST_NAME) FROM t_user WHERE str_LOGIN = '${C.ENV_E2E.LOGIN}'`).split('|');
const PARAM = 'KEY_NETTOYER_SUGGESTION_OUVERTURE';
const PARAM_AVANT = q(`SELECT IFNULL(MAX(str_VALUE), 'ABSENT') FROM t_parameters WHERE str_KEY = '${PARAM}'`);

// une ligne par trace (pas de GROUP_CONCAT : coupe a 1024 caracteres), S avant T
const journal = () => q(`SELECT CONCAT_WS('|', lg_USER_ID, typeLog, str_DESCRIPTION) FROM t_event_log`
  + ` WHERE dt_CREATED >= '${debut}' AND (str_DESCRIPTION LIKE '%${REF_S}%' OR str_DESCRIPTION LIKE '%${REF_T}%')`
  + ` ORDER BY dt_CREATED, str_DESCRIPTION LIKE '%${REF_T}%'`).split(/\r?\n/).filter(Boolean);
const lignes = (s) => q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${s}'`);
const stocks = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '1' AND lg_FAMILLE_ID IN (${liste(L.map((x) => x.id))})`);
const autres = () => q(`SELECT CONCAT(COUNT(*), '/', COALESCE(SUM(d.int_NUMBER), 0)) FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID NOT IN ('${S}', '${T}')`);

function nettoyer() {
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN ('${S}', '${T}');`
    + `DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN ('${S}', '${T}'); DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${S}', '${T}');`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND (str_DESCRIPTION LIKE '%${REF_S}%' OR str_DESCRIPTION LIKE '%${REF_T}%');`);
  if (PARAM_AVANT === 'ABSENT') { exec(`DELETE FROM t_parameters WHERE str_KEY = '${PARAM}'`); } else { exec(`UPDATE t_parameters SET str_VALUE = '${PARAM_AVANT}' WHERE str_KEY = '${PARAM}'`); }
  C.remettre('e2e_sst');
}
function poser() {
  const g = L[0].grossiste;
  [[S, REF_S, L.slice(0, 3), QTE.slice(0, 3)], [T, REF_T, L.slice(3), QTE.slice(3)]].forEach(([s, ref, lp, qte]) => {
    exec(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED, str_ORIGINE) VALUES ('${s}', '${ref}', '${g}', 'auto', NOW(), NOW(), 'AUTO')`);
    lp.forEach((x, i) => exec('INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE,'
      + ` int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg) VALUES ('${s}-L${i}', '${s}', '${g}', '${x.id}', ${qte[i]}, 100, 150, 100, NOW(), NOW(), 'is_Process', 0)`));
  });
}
/* ligne de journal attendue : utilisateur, reference, chaque produit avec sa quantite */
const suppressions = () => journal().filter((l) => /^[^|]*\|[^|]*\|Suppression de la suggestion /.test(l));
const retraits = () => journal().filter((l) => /^[^|]*\|[^|]*\|Retrait de /.test(l));
const ligneAttendue = (l, ref, lp, qte) => !!l && l.startsWith(ADMIN[0] + '|') && l.includes(ref)
  && lp.every((x, i) => new RegExp(x.cip + '[^;]*x\\s?' + qte[i] + '\\b').test(l));

(async () => {
  ok('Précondition : cinq produits sans suggestion ni commande ouverte', L.length === 5, L.length);
  if (L.length !== 5) { process.exit(C.bilan() ? 1 : 0); }
  nettoyer();
  C.sauver('e2e_sst', L.map((x) => x.id));
  exec(`INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_STATUT) SELECT '${PARAM}', '0', 'e2e', 'enable' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = '${PARAM}');`
    + `UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = '${PARAM}'`);
  /* produits sous leur seuil, comme de vrais produits suggeres (sinon « Nettoyer la suggestion ? » a l'ouverture) */
  L.forEach((x) => exec(`UPDATE t_famille SET int_SEUIL_MIN = ${x.stock + 10} WHERE lg_FAMILLE_ID = '${x.id}'`));
  poser();
  ok('Suggestions posées : les cinq fiches sont « en suggestion » (int_ORERSTATUS 1)', L.every((x) => C.etat(x.id).startsWith('1/')), L.map((x) => C.etat(x.id)).join(' '));
  const stocks0 = stocks(), autres0 = autres();

  const b = await C.ENV_E2E.lancer(C.chromium);
  let p;
  try {
    p = await C.page(b, 1280, 600);
    /* ----- retrait d'un produit de S : « Modifier », 0 + Entree ----- */
    await C.ouvrirSuggestions(p);
    await C.chercherSuggestion(p, REF_S);
    const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: REF_S }).first();
    await rangee.waitFor({ timeout: 30000 });
    await rangee.locator('img[data-qtip="Modifier"]').first().click();
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(2000);
    const premier = await p.evaluate(() => { const g = Ext.getCmp('gridpanelSuggestionID'), pl = g.getPlugin('cellplugin');
      if (!pl.activeEditor) { pl.startEdit(0, g.columns.findIndex((c) => c.dataIndex === 'int_NUMBER')); }
      return g.getStore().getAt(0).get('lg_FAMILLE_ID'); });
    await p.waitForTimeout(500);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('0', { delay: 20 });
    const del = p.waitForResponse((r) => /suggestion\/item\//.test(r.url()) && r.request().method() === 'DELETE', { timeout: 20000 });
    await p.keyboard.press('Enter');
    await del;
    await p.waitForTimeout(2000);
    ok('Retrait par 0 + Entrée : la ligne quitte S (2 lignes restent)', lignes(S) === '2' && q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}' AND lg_FAMILLE_ID = '${premier}'`) === '0');
    ok('Point 4 : le produit retiré n\'est plus « en suggestion » (0/0)', C.etat(premier) === '0/0', C.etat(premier));
    const jr = retraits(), lPremier = L.find((x) => x.id === premier);
    ok('Point 3 : une ligne de journal pour le retrait du produit de la suggestion automatique S (utilisateur, référence, produit et quantité)',
      jr.length === 1 && jr[0].includes('Retrait de 1 produit de la suggestion ' + REF_S) && jr[0].includes(' par ' + ADMIN[1] + ' ' + ADMIN[2])
      && ligneAttendue(jr[0], REF_S, [lPremier], [QTE[L.indexOf(lPremier)]]), jr.join(' || '));

    /* ----- suppression de S : icone « Supprimer » et confirmation dans la ligne ----- */
    await C.ouvrirSuggestions(p);
    await C.chercherSuggestion(p, REF_S);
    const r2 = p.locator('.x-grid-row').filter({ visible: true, hasText: REF_S }).first();
    await r2.waitFor({ timeout: 30000 });
    await r2.locator('img[data-qtip="Supprimer"]').first().click();
    const confirmer = p.locator('.prestige-confirmer-icone').first();
    await confirmer.waitFor({ timeout: 10000 });
    await p.waitForTimeout(600);
    const supp = p.waitForResponse((r) => /suggestion\/suggestion\//.test(r.url()) && r.request().method() === 'DELETE', { timeout: 30000 });
    await confirmer.click();
    await supp;
    await p.waitForFunction(() => Ext.Msg.isVisible() && /Opération terminée/.test(Ext.Msg.msg.getEl().dom.innerText), null, { timeout: 30000 });
    await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } });
    const restantsS = L.slice(0, 3).filter((x) => x.id !== premier);
    ok('Suppression de S : suggestion et lignes supprimées', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}'`) === '0' && lignes(S) === '0');
    ok('Point 4 : les produits de S ne sont plus « en suggestion » (0/0)', restantsS.every((x) => C.etat(x.id) === '0/0'), restantsS.map((x) => C.etat(x.id)).join(' '));
    const j1 = suppressions();
    const qteRestantsS = restantsS.map((x) => QTE[L.indexOf(x)]);
    ok('Point 3 : une ligne de journal pour la suppression de S (utilisateur, référence, produits et quantités)', j1.length === 1 && ligneAttendue(j1[0], REF_S, restantsS, qteRestantsS), j1.join(' || '));

    /* ----- suppression de T par les coches et « Supprimer suggestion » ----- */
    const etatT = q(`SELECT CONCAT_WS('/', o.str_STATUT, o.str_REF, (SELECT COUNT(*) FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = o.lg_SUGGESTION_ORDER_ID)) FROM t_suggestion_order o WHERE o.lg_SUGGESTION_ORDER_ID = '${T}'`);
    const repT = await C.chercherSuggestion(p, REF_T);
    if (!(await C.lignesListe(p)).length) { console.log('T en base : ' + etatT + ' ; reponse ' + repT); }
    const r3 = p.locator('.x-grid-row').filter({ visible: true, hasText: REF_T }).first();
    await r3.waitFor({ timeout: 30000 });
    await r3.locator('.x-grid-checkcolumn').first().click();
    await p.waitForTimeout(400);
    await p.locator('.x-btn').filter({ visible: true, hasText: 'Supprimer suggestion' }).first().click();
    await C.repondre(p, 'Supprimer 1 suggestion', 'yes');
    await p.waitForFunction(() => Ext.Msg.isVisible() && /supprimée/.test(Ext.Msg.msg.getEl().dom.innerText), null, { timeout: 30000 });
    await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } });
    ok('Suppression de T par les coches : suggestion supprimée', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${T}'`) === '0');
    ok('Point 4 : les produits de T ne sont plus « en suggestion » (0/0)', L.slice(3).every((x) => C.etat(x.id) === '0/0'), L.slice(3).map((x) => C.etat(x.id)).join(' '));
    const j2 = suppressions();
    ok('Point 3 : une ligne de journal pour la suppression de T', j2.length === 2 && ligneAttendue(j2[1], REF_T, L.slice(3), QTE.slice(3)), j2.join(' || '));

    /* ----- rapprochement : « Fichier Journal » ----- */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('logfile', 'Fichier Journal', ''));
    await p.waitForFunction(() => Ext.getCmp('logfileGrid') && Ext.getCmp('rechlog') && Ext.getCmp('rechlog').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    const lireJournal = async (ref) => {
      await p.click('#rechlog-inputEl');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(ref, { delay: 20 });
      const rep = p.waitForResponse((r) => /common\/logs\?/.test(r.url()) && r.url().includes(encodeURIComponent(ref)), { timeout: 30000 });
      await p.keyboard.press('Enter');
      await rep;
      await p.waitForTimeout(800);
      return p.evaluate(() => Ext.getCmp('logfileGrid').getStore().getRange().map((r) => ({ action: r.get('typeLog'), qui: r.get('userFullName'), texte: r.get('strDESCRIPTION') })));
    };
    const e1 = await lireJournal(REF_S), e2 = await lireJournal(REF_T);
    /* chaque ligne de base de la suggestion a sa ligne a l'ecran (meme texte, utilisateur, action), ni plus ni moins */
    const affiche = (e, base) => e.length === base.length && base.every((l) => e.some((x) => /Suggestion/i.test(x.action)
      && x.qui.includes(ADMIN[1]) && l.split('|').slice(2).join('|') === x.texte));
    const baseS = journal().filter((l) => l.includes(REF_S)), baseT = journal().filter((l) => l.includes(REF_T));
    ok('Rapprochement « Fichier Journal » = base pour S : retrait du produit et suppression, même texte, utilisateur, action « Suggestions »', baseS.length === 2 && affiche(e1, baseS), JSON.stringify({ ecran: e1, base: baseS }));
    ok('Rapprochement « Fichier Journal » = base pour T : suppression', baseT.length === 1 && affiche(e2, baseT), JSON.stringify({ ecran: e2, base: baseT }));

    /* ----- bilan ----- */
    ok('Bilan : une ligne retirée tracée (« Produits retirés »), stocks et autres suggestions inchangés',
      q(`SELECT COUNT(*) FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID = '${S}' AND lg_FAMILLE_ID = '${premier}'`) === '1'
      && stocks() === stocks0 && autres() === autres0, autres0 + ' -> ' + autres());
    ok('Aucune erreur JavaScript', p.erreurs.length === 0, p.erreurs.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack + ' ' + (p ? p.erreurs.join(' | ') : ''));
    if (p) { await p.screenshot({ path: C.ENV_E2E.TMP + '/suppression-suggestion-trace-0912-echec.png' }).catch(() => {}); }
  } finally {
    await b.close();
    nettoyer();
    ok('Jeu d\'essai retiré, fiches et paramètre remis', C.ecartRemise() === 0 && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${S}', '${T}')`) === '0' && journal().length === 0
      && q(`SELECT IFNULL(MAX(str_VALUE), 'ABSENT') FROM t_parameters WHERE str_KEY = '${PARAM}'`) === PARAM_AVANT);
  }
  process.exit(C.bilan() ? 1 : 0);
})();
