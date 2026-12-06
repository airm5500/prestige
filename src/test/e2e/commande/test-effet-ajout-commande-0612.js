/* COMMANDE EN COURS ET TRAITEMENT D'UNE SUGGESTION, retour du 06/12/2026 : « ajout de produit a une commande,
 * traitement suggestion : appliquer le meme effet d'ajout qu'a la vente, sans en cours de chargement quand il n'y a pas
 * de probleme ».
 * Avant : chaque ajout ouvrait la boite « Veuillez patienter / En cours de traitement ! » puis le voile « Chargement »
 * de la grille.
 *
 * Parcours reel : menu « Commande en cours », « NOUVELLE COMMANDE », grossiste, produit cherche par son nom, quantite,
 * Entree ; deux produits (quantites 2 et 3). Puis menu de la suggestion, meme ajout.
 * Pendant chaque ajout (observateur pose dans la page, de la frappe d'Entree au retour) : aucune boite de message
 * visible, aucun voile sur la grille ; la ligne ajoutee clignote ; curseur rendu dans la recherche du produit.
 * Parametre VENTE_EFFET_CHARGEMENT = actuel : la boite d'avant revient (pas de regression pour qui l'a choisie).
 * Rapprochement : lignes de la grille (produit, quantite) = base (t_order_detail / t_suggestion_order_details).
 * Bilan : une ligne par ajout, ni plus ni moins. Jeu d'essai retire (commande et lignes de la suggestion du test).
 *   BASE=http://localhost:17090/prestige node src/test/e2e/commande/test-effet-ajout-commande-0612.js
 */
const L = require('../ligne-comptant/commun');
const { A, ok, q, exec, vues } = L;

/* observateur : boite de message ou voile de grille visibles pendant l'ajout */
const poserObservateur = (p) => p.evaluate(() => {
  window.__vus = { boite: 0, voile: 0, clignote: 0 };
  const regarder = () => {
    if (Array.from(document.querySelectorAll('.x-message-box')).some((x) => x.offsetParent !== null)) { window.__vus.boite++; }
    if (Array.from(document.querySelectorAll('.x-grid .x-mask, .x-panel .x-mask-msg')).some((x) => x.offsetParent !== null && getComputedStyle(x).display !== 'none')) { window.__vus.voile++; }
    if (document.querySelector('.vp-ligne-ajoutee')) { window.__vus.clignote++; }
  };
  if (window.__obs) { window.__obs.disconnect(); }
  window.__obs = new MutationObserver(regarder);
  window.__obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
});
const vus = (p) => p.evaluate(() => window.__vus);

async function ajouter(p, produit, qte, url) {
  /* le champ visible (la commande et la suggestion portent le meme identifiant) : clic en son centre */
  const b = await p.evaluate(() => { const c = Ext.ComponentQuery.query('#str_NAME').filter((x) => x.isVisible(true)).pop();
    const r = c.inputEl.dom.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await p.mouse.click(b[0], b[1]);
  await p.waitForTimeout(400);
  if (!(await p.evaluate(() => document.activeElement && /str_NAME/.test(document.activeElement.id)))) {
    /* a l'ouverture d'une suggestion, le premier clic est repris par la ligne de la grille (comportement existant) :
       l'utilisateur reclique */
    console.log('INFO  premier clic dans « Produit » repris par la grille : second clic');
    await p.mouse.click(b[0], b[1]);
    await p.waitForTimeout(300);
  }
  await p.keyboard.press('Control+A');
  await p.keyboard.type(L.cip(produit), { delay: 20 });
  const item = p.locator('.x-boundlist-item:visible').first();
  await item.waitFor({ timeout: 20000 });
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.activeElement && /int_QUANTITE/.test(document.activeElement.id), null, { timeout: 15000 }).catch(() => {});
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte));
  await poserObservateur(p);
  const rep = p.waitForResponse((r) => r.url().includes(url), { timeout: 30000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1800);
  return vus(p);
}

(async () => {
  let sess = null;
  const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
  let commande = null;
  const SUGG = 'ZZE2EFX' + Date.now().toString(36).toUpperCase();
  try {
    A.parametre('VENTE_EFFET_CHARGEMENT', 'mieux');
    const P = [L.produitSimple(91), L.produitSimple(92), L.produitSimple(93), L.produitSimple(94)];
    sess = await A.connecter();
    const p = sess.p;
    /* la question « Nettoyer la suggestion ? » recoit « Non, garder », comme l'utilisateur qui ne nettoie pas */
    await require('../support/question-nettoyage-suggestion').garder(p);
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await L.ouvrirEcran(p, 'i_order_manager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_order_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.locator('.x-btn-inner:visible').filter({ hasText: 'NOUVELLE COMMANDE' }).first().click();
    await p.waitForFunction(() => Ext.getCmp('str_NAME') && Ext.getCmp('str_NAME').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    if (await p.evaluate(() => !Ext.getCmp('lgGROSSISTEID').getValue())) {
      await p.locator('#lgGROSSISTEID .x-form-trigger').first().click();
      await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 });
      await p.waitForTimeout(400);
    }
    const v1 = await ajouter(p, P[0], 2, '/commande/item/add');
    commande = await p.evaluate(() => Me_Window.getNameintern());
    ok('Commande : ajout 1 sans boite « Veuillez patienter » ni voile « Chargement »', v1.boite === 0 && v1.voile === 0, JSON.stringify(v1));
    ok('Commande : la ligne ajoutée clignote', v1.clignote > 0, JSON.stringify(v1));
    const v2 = await ajouter(p, P[1], 3, '/commande/item/add');
    ok('Commande : ajout 2 sans boite ni voile, ligne qui clignote', v2.boite === 0 && v2.voile === 0 && v2.clignote > 0, JSON.stringify(v2));
    const focus = await p.evaluate(() => document.activeElement && document.activeElement.id);
    ok('Commande : curseur rendu dans la recherche du produit', /str_NAME/.test(focus || ''), focus);
    const grille = await p.evaluate(() => Ext.getCmp('gridpanelID').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') + 'x' + r.get('int_NUMBER')).sort());
    const base = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_NUMBER) ORDER BY CONCAT(lg_FAMILLE_ID, 'x', int_NUMBER) SEPARATOR ',') FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`).split(',');
    ok('Rapprochement et bilan : grille = base, 2 lignes (quantités 2 et 3), ni plus ni moins', JSON.stringify(grille) === JSON.stringify(base) && base.length === 2
      && base.includes(P[0].id + 'x2') && base.includes(P[1].id + 'x3'), JSON.stringify(grille) + ' / ' + JSON.stringify(base));

    /* traitement d'une suggestion : suggestion d'essai (une ligne), ouverte depuis la liste, ajout d'un produit */
    const G = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 1");
    exec(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${SUGG}', '${SUGG}', '${G}', 'is_Process', NOW(), NOW());
      INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL,
        int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg) VALUES ('${SUGG}L0', '${SUGG}', '${G}', '${P[2].id}', 4, 400, 150, 100, NOW(), NOW(), 'is_Process', 0)`);
    await L.ouvrirEcran(p, 'i_sugg_manager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; if (g.down('#filtreStatut')) { g.down('#filtreStatut').setValue(''); }
      Ext.getCmp('rechecher').setValue(r); g.onRechClick(); }, SUGG);
    await p.waitForFunction((r) => { const st = Ext.ComponentQuery.query('i_sugg_manager')[0].getStore(); return !st.isLoading() && st.findExact('str_REF', r) >= 0; }, SUGG, { timeout: 30000 });
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; g.onManageDetailsClick(g, g.getStore().findExact('str_REF', r)); }, SUGG);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && !g.getStore().isLoading() && g.getStore().getCount() > 0 && Ext.getCmp('str_NAME'); }, null, { timeout: 60000 });
    /* le produit deja la est au-dessus de son seuil : la question « Nettoyer la suggestion ? » vient ; on l'attend
       et on repond « Non, garder » avant de taper (le clavier ne declenche pas l'aide posee plus haut) */
    await p.locator('.sugg-fenetre-nettoyage').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    await require('../support/question-nettoyage-suggestion').repondre(p);
    await p.waitForTimeout(800);
    const v4 = await ajouter(p, P[3], 2, '/suggestion/item/add');
    ok('Suggestion : ajout sans boite « Veuillez patienter » ni voile « Chargement »', v4.boite === 0 && v4.voile === 0, JSON.stringify(v4));
    ok('Suggestion : la ligne ajoutée clignote', v4.clignote > 0, JSON.stringify(v4));
    const grilleS = await p.evaluate(() => Ext.getCmp('gridpanelSuggestionID').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') + 'x' + Number(r.get('int_NUMBER'))).sort());
    const baseS = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_NUMBER) ORDER BY CONCAT(lg_FAMILLE_ID, 'x', int_NUMBER) SEPARATOR ',') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'`).split(',');
    ok('Suggestion, rapprochement et bilan : grille = base, 2 lignes (quantité 4 déjà là, 2 ajoutée), ni plus ni moins', JSON.stringify(grilleS) === JSON.stringify(baseS) && baseS.length === 2
      && baseS.includes(P[2].id + 'x4') && baseS.includes(P[3].id + 'x2'), JSON.stringify(grilleS) + ' / ' + JSON.stringify(baseS));

    /* parametre a « actuel » : la boite d'avant */
    A.parametre('VENTE_EFFET_CHARGEMENT', 'actuel');
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await L.ouvrirEcran(p, 'i_order_manager');
    await p.waitForTimeout(1500);
    /* recherche de la commande par sa reference, puis icone « Modifier » de sa ligne */
    const ref = q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${commande}'`);
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_order_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    const champ = await p.evaluate(() => { const c = Ext.ComponentQuery.query('i_order_manager #rechecher, i_order_manager textfield[id=rechecher]').filter((x) => x.isVisible(true)).pop()
      || Ext.ComponentQuery.query('#rechecher').filter((x) => x.isVisible(true)).pop();
      const r = c.inputEl.dom.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.mouse.click(champ[0], champ[1]);
    await p.keyboard.type(ref, { delay: 15 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1500);
    /* la colonne des actions est au bout : fleche droite de la barre horizontale jusqu'a l'icone « Modifier » */
    const icone = p.locator('.x-grid-row:visible').filter({ hasText: ref }).first().locator('.act-modifier, img[src*="page_white_edit"]').first();
    for (let i = 0; i < 6 && !(await icone.isVisible().catch(() => false)); i++) {
      await p.locator('.pbh-fl:visible').last().click().catch(() => {});
      await p.waitForTimeout(400);
    }
    await icone.click({ timeout: 15000 }).catch(() => {});
    await p.waitForFunction(() => Ext.getCmp('str_NAME') && Ext.getCmp('str_NAME').isVisible(true), null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1500);
    if (await p.evaluate(() => !!(Ext.getCmp('str_NAME') && Ext.getCmp('str_NAME').isVisible(true)))) {
      const v3 = await ajouter(p, P[2], 1, '/commande/item/add');
      ok('Paramètre « actuel » : la boîte « Veuillez patienter » d\'avant revient (aucune régression)', v3.boite > 0, JSON.stringify(v3));
    } else {
      ok('Paramètre « actuel » : commande rouverte depuis la liste', false, 'commande non rouverte');
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e && e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try {
      if (commande) { exec(`DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${commande}'`); }
      /* contre-verification de Codex : seulement les en-tetes vides crees par le compte du test pendant le test */
      exec(`DELETE FROM t_order WHERE dt_CREATED >= '${debut}' AND lg_USER_ID = (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${require('../outils/poste').LOGIN}') AND lg_ORDER_ID NOT IN (SELECT lg_ORDER_ID FROM t_order_detail)`);
      exec(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'`);
      A.nettoyer();
    } catch (e) { console.log('nettoyage : ' + e.message); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
