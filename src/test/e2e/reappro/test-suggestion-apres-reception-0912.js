/* PRODUITS SOUS SEUIL NON SUGGERES (09/12, copie clementine), POINTS 2 ET 4.
 *
 * Point 2 : la cloture d'une reception ne recalculait pas la suggestion. Un produit livre en quantite insuffisante
 * restait sous son seuil sans etre suggere jusqu'a sa prochaine vente (CIP 8482872 : stock 7, seuil 9 apres reception).
 * Point 4 : l'etat de commande de la fiche (t_famille.int_ORERSTATUS / b_CODEINDICATEUR) suit le cycle :
 *   commande en cours 2/1 -> BL cree, a entrer 4/3 -> apres l'entree : 1/1 si le produit est resuggere, sinon 0/0.
 *
 * Jeu d'essai : deux produits sans suggestion ni commande ouverte. P recoit 2 boites et reste sous son seuil
 * (seuil = stock + 2 + 4) ; Q recoit 3 boites et reste au-dessus (seuil 1). Commande en cours posee en base comme la
 * saisie la cree (deux lignes is_Process).
 * Vrai chemin : « Commandes » > recherche > icone « Créer le bon de livraisson » > champs > « Enregistrer » ;
 * « Bon de livraison » > « Detail livraison » > « Entrée en stock » et ses questions ; « Suggestions » > recherche du
 * CIP > « Voir le contenu » ; « Diagnostic produit ». 1280 x 600.
 * Rapprochement : quantite et stock de la suggestion = base = ecran « Voir le contenu » ; diagnostic = base.
 * Bilan : stocks P + 2 et Q + 3, une seule ligne de suggestion de plus (P), aucune pour Q, etats de fiche attendus.
 * Lancement : BASE=http://localhost:12080/prestige DB_TEST=clementine_sugg E2E_BASE_LIBRE=1 node src/test/e2e/reappro/test-suggestion-apres-reception-0912.js
 */
const C = require('./commun-sous-seuil-0912');
require('../outils/controle-tva-coupe'); /* TVA quelconque : hors sujet ici */
const { ok, q, exec, liste } = C;

const M = 'E2E-SSR-';
const SUF = String(Date.now()).slice(-5);
const REF_CDE = 'E2ESSR' + SUF, REF_BL = 'E2ESSRBL' + SUF;
const ORDRE = M + 'O';
const debut = q('SELECT NOW()');
const [P, Q] = C.produitsLibres(2, 7);
const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${C.ENV_E2E.LOGIN}'`);
const RECU = { P: 2, Q: 3 };
// une ligne par suggestion (pas de GROUP_CONCAT : coupe a 1024 caracteres)
const SUGG_AVANT = q("SELECT CONCAT(lg_SUGGESTION_ORDER_ID, '=', str_STATUT) FROM t_suggestion_order WHERE str_STATUT IN ('auto', 'pending', 'is_Process')").split(/\r?\n/).filter(Boolean);

function nettoyer() {
  const bls = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID = '${ORDRE}'`);
  const dets = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_DETAIL, "'")), "''") FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${bls})`);
  const ids = [P, Q].filter(Boolean).map((x) => x.id);
  exec(`DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${liste(ids)}) AND dt_CREATED >= '${debut}';`
    + `DELETE FROM t_suggestion_reserve WHERE dt_CREATED >= '${debut}' AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_SUGGESTION_RESERVE_ID = t_suggestion_reserve.lg_SUGGESTION_RESERVE_ID);`
    + `DELETE FROM HMvtProduit WHERE pkey IN (${dets}); DELETE FROM MvtTransaction WHERE pkey IN (${bls});`
    + `DELETE FROM notification WHERE entity_ref IN (${bls});`
    + `DELETE FROM t_etiquette WHERE lg_FAMILLE_ID IN (${liste(ids)}) AND dt_CREATED >= '${debut}';`
    + `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON = '${REF_BL}'; DELETE FROM t_lot WHERE str_REF_LIVRAISON = '${REF_BL}';`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND (str_DESCRIPTION LIKE '%${REF_BL}%' OR str_DESCRIPTION LIKE '%${REF_CDE}%');`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${bls}); DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bls});`
    + `DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${ORDRE}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${ORDRE}';`
    + `DELETE FROM t_suggestion_ligne_retiree WHERE lg_FAMILLE_ID IN (${liste(ids)}) AND dt_RETRAIT >= '${debut}';`
    + `DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (${liste(ids)}) AND dt_CREATED >= '${debut}';`
    + `DELETE FROM t_suggestion_order WHERE dt_CREATED >= '${debut}' AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = t_suggestion_order.lg_SUGGESTION_ORDER_ID);`);
  /* une suggestion deja ouverte avant le test, passee en « pending » par l'ecran, reprend son statut */
  SUGG_AVANT.forEach((x) => { const [id, s] = x.split('='); exec(`UPDATE t_suggestion_order SET str_STATUT = '${s}' WHERE lg_SUGGESTION_ORDER_ID = '${id}' AND str_STATUT <> '${s}'`); });
  C.remettre('e2e_ssr');
}

(async () => {
  ok('Précondition : deux produits sans suggestion ni commande ouverte', !!P && !!Q, JSON.stringify([P, Q]));
  if (!P || !Q) { process.exit(C.bilan() ? 1 : 0); }
  C.sauver('e2e_ssr', [P.id, Q.id]);
  exec(`UPDATE t_famille SET int_SEUIL_MIN = ${P.stock + RECU.P + 4}, int_QTE_REAPPROVISIONNEMENT = 5 WHERE lg_FAMILLE_ID = '${P.id}';`
    + `UPDATE t_famille SET int_SEUIL_MIN = 1 WHERE lg_FAMILLE_ID = '${Q.id}';`);
  /* commande en cours, comme la saisie la cree ; prix lus d'abord (le declencheur de t_order_detail modifie t_famille) */
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` VALUES ('${ORDRE}', '${REF_CDE}', 2, '${P.grossiste}', '${ADMIN}', 'is_Process', NOW(), NOW(), 0, 0, 0)`);
  [['P', P], ['Q', Q]].forEach(([k, x]) => {
    const [paf, prix] = q(`SELECT int_PAF, int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`).split('\t').map(Number);
    exec(`INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)`
      + ` VALUES ('${M}L${k}', '${ORDRE}', '${x.id}', '${P.grossiste}', ${RECU[k]}, ${RECU[k] * paf}, ${paf}, ${prix}, ${paf}, ${prix}, 'is_Process', NOW(), NOW())`);
  });
  ok('Commande en cours : état de fiche « commande en cours » (2/1) pour les deux produits', C.etat(P.id) === '2/1' && C.etat(Q.id) === '2/1', C.etat(P.id) + ' ' + C.etat(Q.id));
  const lignesSugg0 = Number(q('SELECT COUNT(*) FROM t_suggestion_order_details'));

  const b = await C.ENV_E2E.lancer(C.chromium);
  let p;
  try {
    p = await C.page(b, 1280, 600);
    /* ----- « Créer le bon de livraisson » depuis la liste des commandes ----- */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
    await p.click('#rechecher input, input#rechecher-inputEl');
    await p.keyboard.type(REF_CDE, { delay: 20 });
    await p.keyboard.press('Enter');
    const l = p.locator('.x-grid-row').filter({ visible: true, hasText: REF_CDE }).first();
    await l.waitFor({ timeout: 30000 });
    await l.locator('img[data-qtip="Créer le bon de livraisson"]').click();
    await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const saisir = async (id, v) => { const c = p.locator('#' + id + '-inputEl'); await c.click(); await c.fill(''); await p.keyboard.type(v, { delay: 20 }); };
    const j = new Date();
    await saisir('str_REF_LIVRAISON', REF_BL);
    await saisir('dt_DATE_LIVRAISON', String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear());
    await saisir('int_MHT', '1000');
    await saisir('int_TVA', '0');
    const rep = p.waitForResponse((r) => r.url().includes('commande/creerbl'), { timeout: 30000 });
    await p.locator('.x-window').filter({ visible: true }).getByText('Enregistrer', { exact: true }).click();
    if (await p.waitForFunction(() => Ext.Msg.isVisible() && /diff[ée]rent/.test(Ext.Msg.msg.getEl().dom.innerText), null, { timeout: 4000 }).then(() => true, () => false)) {
      await C.repondre(p, 'diff[ée]rent', 'yes');
    }
    const creation = await (await rep).json();
    const BL = q(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_ORDER_ID = '${ORDRE}'`);
    ok('« Créer le bon de livraison » : BL créé', creation.success !== false && !!BL, JSON.stringify(creation).slice(0, 200));
    ok('BL créé, à entrer : état de fiche « entrée en stock attendue » (4/3) pour les deux produits', C.etat(P.id) === '4/3' && C.etat(Q.id) === '4/3', C.etat(P.id) + ' ' + C.etat(Q.id));

    /* ----- « Entrée en stock » depuis la liste des BL ----- */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('bonlivraisonmanager', 'Bon de livraison', ''));
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForFunction((x) => Ext.ComponentQuery.query('bonlivraisonmanager')[0].getStore().findExact('lg_BON_LIVRAISON_ID', x) >= 0, BL, { timeout: 30000 });
    const i = await p.evaluate((x) => Ext.ComponentQuery.query('bonlivraisonmanager')[0].getStore().findExact('lg_BON_LIVRAISON_ID', x), BL);
    await p.locator('.x-grid-row').filter({ visible: true }).nth(i).locator('img[data-qtip="Detail livraison"]').click();
    await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.locator('#int_NUMBER_ETIQUETTE input, input#int_NUMBER_ETIQUETTE-inputEl').first().fill('1').catch(() => {});
    await p.click('#btn_enterstock');
    await C.repondre(p, 'UNITÉS GRATUITES', 'yes');
    await C.repondre(p, "Confirmer l'entrée en stock", 'yes');
    const fin = await p.waitForFunction(() => { const t = Ext.Msg.isVisible() && Ext.Msg.msg.getEl().dom.innerText; return t && !/patienter/i.test(t) ? t : false; }, null, { timeout: 180000 }).then((h) => h.jsonValue());
    if (/impression des entrées/.test(fin)) {
      await C.repondre(p, 'impression des entrées', 'no');
      await C.repondre(p, 'imprimer les étiquettes', 'no');
    } else {
      await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } });
    }
    await p.waitForTimeout(1500);
    ok('Entrée en stock : BL clos, stocks P + 2 et Q + 3', q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === 'is_Closed'
      && C.stock(P.id) === P.stock + RECU.P && C.stock(Q.id) === Q.stock + RECU.Q, fin + ' ; ' + C.stock(P.id) + '/' + (P.stock + RECU.P) + ' ' + C.stock(Q.id) + '/' + (Q.stock + RECU.Q));

    /* ----- point 2 : P resuggere, Q non ----- */
    const sp = C.enSuggestion(P.id), sq = C.enSuggestion(Q.id);
    const [suggP, statutP, qteP] = (sp[0] || '||').split('|');
    const grossisteSugg = suggP ? q(`SELECT lg_GROSSISTE_ID FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${suggP}'`) : '';
    ok('Point 2 : P, resté sous son seuil après réception, est dans une suggestion automatique de son grossiste', sp.length === 1 && statutP === 'auto' && Number(qteP) > 0 && grossisteSugg === P.grossiste,
      JSON.stringify(sp) + ' grossiste ' + grossisteSugg + '/' + P.grossiste + ' stock ' + C.stock(P.id) + ' seuil ' + q(`SELECT int_SEUIL_MIN FROM t_famille WHERE lg_FAMILLE_ID = '${P.id}'`));
    ok('Point 2 : Q, au-dessus de son seuil, n\'est dans aucune suggestion', sq.length === 0, JSON.stringify(sq));
    ok('Point 4 : après l\'entrée, état de fiche « en suggestion » (1/1) pour P, « rien en cours » (0/0) pour Q', C.etat(P.id) === '1/1' && C.etat(Q.id) === '0/0', C.etat(P.id) + ' ' + C.etat(Q.id));

    /* ----- rapprochement a l'ecran ----- */
    await C.ouvrirSuggestions(p);
    await C.chercherSuggestion(p, P.cip);
    const liste1 = await C.lignesListe(p);
    ok('Écran « Suggestions », recherche du CIP de P : la suggestion automatique est listée', !!suggP && liste1.some((x) => x.id === suggP), JSON.stringify(liste1));
    const contenu = suggP ? await C.voirContenu(p, suggP) : null;
    const ligneP = (contenu || []).find((x) => x.cip === P.cip);
    ok('Rapprochement « Voir le contenu » = base : quantité, stock et seuil de P', !!ligneP && Number(ligneP.qte) === Number(qteP) && Number(ligneP.stock) === C.stock(P.id)
      && Number(ligneP.seuil) === Number(q(`SELECT int_SEUIL_MIN FROM t_famille WHERE lg_FAMILLE_ID = '${P.id}'`)), JSON.stringify(ligneP) + ' base ' + qteP);
    await C.chercherSuggestion(p, Q.cip);
    ok('Écran « Suggestions », recherche du CIP de Q : aucune suggestion', (await C.lignesListe(p)).length === 0);
    const dP = await C.diagnostic(p, P.cip), dQ = await C.diagnostic(p, Q.cip);
    ok('« Diagnostic produit » de P : déjà dans une suggestion automatique', !!dP && /Déjà dans une suggestion auto/.test(dP.texte) && Number(dP.stock) === C.stock(P.id), JSON.stringify(dP));
    ok('« Diagnostic produit » de Q : seuil non atteint', !!dQ && /Seuil non atteint/.test(dQ.texte), JSON.stringify(dQ));

    /* ----- bilan ----- */
    ok('Bilan : une seule ligne de suggestion de plus (P)', Number(q('SELECT COUNT(*) FROM t_suggestion_order_details')) === lignesSugg0 + 1,
      lignesSugg0 + ' -> ' + q('SELECT COUNT(*) FROM t_suggestion_order_details'));
    ok('Bilan : commande reçue et close, ses lignes closes', q(`SELECT CONCAT(str_STATUT, '/', recu) FROM t_order WHERE lg_ORDER_ID = '${ORDRE}'`) === 'is_Closed/1'
      && q(`SELECT GROUP_CONCAT(DISTINCT str_STATUT) FROM t_order_detail WHERE lg_ORDER_ID = '${ORDRE}'`) === 'is_Closed');
    ok('Aucune erreur JavaScript', p.erreurs.length === 0, p.erreurs.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack + ' ' + (p ? p.erreurs.join(' | ') : ''));
    if (p) { await p.screenshot({ path: C.ENV_E2E.TMP + '/suggestion-apres-reception-0912-echec.png' }).catch(() => {}); }
  } finally {
    await b.close();
    nettoyer();
    ok('Jeu d\'essai retiré, produits remis à l\'identique', C.ecartRemise() === 0 && q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${ORDRE}'`) === '0'
      && C.stock(P.id) === P.stock && C.stock(Q.id) === Q.stock && C.enSuggestion(P.id).length === 0 && C.enSuggestion(Q.id).length === 0);
  }
  process.exit(C.bilan() ? 1 : 0);
})();
