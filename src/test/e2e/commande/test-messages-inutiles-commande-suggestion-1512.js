/* PLAN DU 15/12, POINT 3 : commande et suggestion, plus de message « opération effectuée avec succès ».
 *
 * Demande : la suppression d'un produit ne doit plus afficher « opération effectuée avec succès ». Plus aucun message
 * de ce genre : en cas d'erreur, dire pourquoi ; sinon faire l'opération (ajout, suppression...) sans message.
 *
 * Parcours réel, souris et clavier, à 1366 × 768 :
 *  1. menu « Commande en cours », « NOUVELLE COMMANDE », grossiste ; trois produits ajoutés (quantités 2, 3 et 1) ;
 *  2. suppression du 2e produit par l'icône de la ligne (confirmation dans l'icône) ;
 *  3. suggestion d'essai (deux lignes), ouverte depuis la liste : ajout d'un produit (quantité 2), quantité d'une
 *     ligne passée à 5, puis suppression d'une ligne (quantité 0 + Entrée) ;
 *  4. erreur : suppression d'une ligne de commande déjà retirée en base : le pourquoi (« déjà retiré »), liste rechargée ;
 *  5. suggestion : changement de grossiste, sans message (avant : « Operation effectuée avec succes ») ;
 *  6. liste des suggestions : suppression de la suggestion par son icône, sans message (avant : « Opération terminée ») ;
 *  7. liste des commandes : suppression de la commande par son icône, sans message (avant : « Commande supprimée »).
 * Pendant chaque opération, un observateur relève tout message visible (boîte, toast) : aucun message de réussite.
 * Rapprochement et bilan : lignes de la grille = base (t_order_detail, t_suggestion_order_details), ni plus ni moins.
 * Lancement seul : node src/test/e2e/commande/test-messages-inutiles-commande-suggestion-1512.js
 */
const L = require('../ligne-comptant/commun');
const { A, ok, q, exec } = L;

/* observateur : textes des boites de message et toasts visibles pendant l'operation */
const poserObservateur = (p) => p.evaluate(() => {
  window.__msg = [];
  const regarder = () => {
    document.querySelectorAll('.x-message-box, .prestige-toast, .x-window').forEach((x) => {
      if (x.offsetParent === null || getComputedStyle(x).visibility === 'hidden') { return; }
      if (x.classList.contains('x-window') && !x.classList.contains('x-message-box') && !/succ|effectu|réussi|reussi|erreur|impossible/i.test(x.innerText)) { return; }
      const t = x.innerText.replace(/\s+/g, ' ').trim();
      if (t && !window.__msg.includes(t)) { window.__msg.push(t); }
    });
  };
  if (window.__obsMsg) { window.__obsMsg.disconnect(); }
  window.__obsMsg = new MutationObserver(regarder);
  window.__obsMsg.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
  regarder();
});
const relever = async (p) => { await p.waitForTimeout(1500); return p.evaluate(() => window.__msg.slice()); };
/* contre-verification de Codex : « mis à jour » compte aussi (« Code EAN mis a jour ») */
const reussite = (m) => m.filter((t) => /succ[eè]s|effectu[ée]e|réussi|mis [aà] jour/i.test(t));
const fermerBoites = (p) => p.evaluate(() => { Ext.WindowManager.each((w) => { if (w.isVisible() && w.isXType && w.isXType('messagebox')) { w.hide(); } }); });

async function ajouter(p, produit, qte, url) {
  const b = await p.evaluate(() => { const c = Ext.ComponentQuery.query('#str_NAME').filter((x) => x.isVisible(true)).pop();
    const r = c.inputEl.dom.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await p.mouse.click(b[0], b[1]);
  await p.waitForTimeout(400);
  if (!(await p.evaluate(() => document.activeElement && /str_NAME/.test(document.activeElement.id)))) {
    await p.mouse.click(b[0], b[1]);
    await p.waitForTimeout(300);
  }
  await p.keyboard.press('Control+A');
  await p.keyboard.type(L.cip(produit), { delay: 20 });
  await p.locator('.x-boundlist-item:visible').first().waitFor({ timeout: 20000 });
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.activeElement && /int_QUANTITE/.test(document.activeElement.id), null, { timeout: 15000 }).catch(() => {});
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte));
  await poserObservateur(p);
  const rep = p.waitForResponse((r) => r.url().includes(url), { timeout: 30000 });
  await p.keyboard.press('Enter');
  await rep;
  return relever(p);
}

(async () => {
  let sess = null;
  const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
  let commande = null;
  let eanAvant = [];
  const vuesPage = [];
  const SUGG = 'ZZE2EMSG' + Date.now().toString(36).toUpperCase();
  try {
    const P = [L.produitSimple(71), L.produitSimple(72), L.produitSimple(73), L.produitSimple(74), L.produitSimple(75), L.produitSimple(76)];
    sess = await A.connecter();
    const p = sess.p;
    const piles = [];
    p.on('pageerror', (e) => piles.push((e.stack || String(e)).split('\n').slice(0, 4).join(' / ')));
    /* contre-verification de Codex : le nettoyage ne retire que les commandes vues par CETTE page (jamais celles d'un autre poste) */
    p.on('response', (r) => { if (/\/api\/v1\/(commande|suggestion)\//.test(r.url()) && r.request().method() !== 'GET') { r.text().then((t) => { vuesPage.push(t); }).catch(() => {}); } });
    await require('../support/question-nettoyage-suggestion').garder(p);
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });

    /* ergonomie : defauts preexistants des ecrans de commande et de suggestion (disposition non touchee par le plan du
       15/12, qui ne retire que des messages ; constates sur capture le 15/12) : affiches « CONNU », a reprendre a part */
    const PRE = 'préexistant, disposition non touchée par le plan du 15/12';
    const CONNUS_CMD = [{ re: 'gridpanelID : titre de colonne coupe « (STOCK|PV\\.MACHINE|PA\\.MACHINE|DATE DE PEREMPTION) »', pourquoi: PRE + ' (titre tronqué)' },
      { re: '(gridpanel|Detail\\(s\\) Commandes ») : coupee', tailles: ['1280x600'], pourquoi: PRE + ' (l\'écran défile : bas atteint par défilement, vu sur capture)' }];
    const CONNUS_SUG = [{ re: 'gridpanelSuggestionID : titre de colonne coupe « (PRIX\\.VENTE|PRIX A\\. FACT) »', pourquoi: PRE + ' (titre tronqué)' },
      { re: '^bouton Retour hors', tailles: ['1280x600'], pourquoi: PRE + ' (barre du bas trop longue : « Retour » passe sous la barre de navigation)' }];
    const CONNUS_LSUG = [{ re: 'titre de colonne coupe « (NOMBRE\\.LIGNE|QTE\\.ARTICLES) »', pourquoi: PRE + ' (titre tronqué)' }];
    const CONNUS_LCMD = [{ re: 'OderGrid : titre de colonne coupe « Nbre\\.Produits »', pourquoi: PRE + ' (titre tronqué)' }];
    /* un ensemble de champs d'une seule ligne mesure 29 a 34 px : ce n'est pas une zone ecrasee */
    const ZONES = { corpsMin: 25 };
    /* ---- 1. commande : trois ajouts ---- */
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
    const m1 = [];
    for (const [i, qte] of [[0, 2], [1, 3], [2, 1]]) {
      m1.push(...await ajouter(p, P[i], qte, '/commande/item/add'));
      if (i === 0) { commande = await p.evaluate(() => Me_Window.getNameintern()); }
    }
    ok('1. Commande : trois ajouts sans message de réussite', reussite(m1).length === 0, JSON.stringify(m1));
    const lignesCmd = () => p.evaluate(() => Ext.getCmp('gridpanelID').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') + 'x' + r.get('int_NUMBER')).sort());
    const baseCmd = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_NUMBER) ORDER BY CONCAT(lg_FAMILLE_ID, 'x', int_NUMBER) SEPARATOR ','), '') FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`).split(',').filter(Boolean);
    let g = await lignesCmd(), b = baseCmd();
    ok('1. Rapprochement : grille = base, 3 lignes (2, 3, 1)', JSON.stringify(g) === JSON.stringify(b) && b.length === 3 && b.includes(P[1].id + 'x3'), JSON.stringify(g) + ' / ' + JSON.stringify(b));
    /* ergonomie de l'ecran complet de la commande (1280 x 600, 1366 x 768, 1920 x 1080) */
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: 'ordermanagerlist', grille: '#gridpanelID', libelle: 'Écran de la commande', zones: ZONES, connus: CONNUS_CMD });

    /* ---- 2. commande : suppression par l'icone de la ligne (confirmation dans l'icone) ---- */
    const cip1 = L.cip(P[1]);
    /* ligne de la grille de la commande retrouvee par son enregistrement (le CIP n'est pas toujours affiche tel quel) */
    const ligneCmd = async (famille) => p.locator('#' + await p.evaluate((f) => { const g = Ext.getCmp('gridpanelID'), st = g.getStore();
      return g.getView().getNode(st.getAt(st.findExact('lg_FAMILLE_ID', f))).id; }, famille));
    const iconeSuppr = async () => (await ligneCmd(P[1].id)).locator('img[data-qtip="Supprimer"]').first();
    await poserObservateur(p);
    await (await iconeSuppr()).click();
    await p.waitForTimeout(500);
    const rep2 = p.waitForResponse((r) => r.url().includes('/commande/item/') && r.request().method() === 'DELETE', { timeout: 30000 });
    await p.locator('.prestige-confirmer-icone:visible').first().click();
    await rep2;
    const m2 = await relever(p);
    ok('2. Commande : suppression d\'un produit sans message de réussite', reussite(m2).length === 0, JSON.stringify(m2));
    await fermerBoites(p);
    g = await lignesCmd(); b = baseCmd();
    ok('2. Rapprochement et bilan : grille = base, 2 lignes, le produit supprimé n\'y est plus', JSON.stringify(g) === JSON.stringify(b) && b.length === 2 && !b.some((x) => x.startsWith(P[1].id + 'x')),
      JSON.stringify(g) + ' / ' + JSON.stringify(b));

    /* ---- 2 bis. code EAN d'une ligne de la commande : enregistre sans message (avant : « Code EAN mis a jour ») ---- */
    const cip0 = L.cip(P[0]);
    eanAvant = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(f.lg_FAMILLE_ID, '|', IFNULL(f.int_EAN13, '~'), '|', IFNULL(f.dt_UPDATED, '~')) SEPARATOR ','), '') FROM t_famille f, (SELECT lg_FAMILLE_ID id, NULLIF(lg_FAMILLE_PARENT_ID, '') par FROM t_famille WHERE lg_FAMILLE_ID = '${P[0].id}') x
      WHERE f.lg_FAMILLE_ID IN (x.id, x.par) OR f.lg_FAMILLE_PARENT_ID IN (x.id, x.par)`).split(',').filter(Boolean).map((l) => l.split('|'));
    let ean = '';
    for (let k = 0; k < 20 && !ean; k++) { const e = '2990' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0'); if (q(`SELECT COUNT(*) FROM t_famille WHERE int_EAN13 = '${e}'`) === '0') { ean = e; } }
    await poserObservateur(p);
    await (await ligneCmd(P[0].id)).locator('.vp-icone-ean').first().click();
    const champEan = p.locator('.x-window:visible input[name="codeEan"]').first();
    await champEan.waitFor({ state: 'visible', timeout: 15000 });
    await champEan.fill(ean);
    const repE = p.waitForResponse((r) => r.url().includes('/fichearticle/code-ean/') && r.request().method() === 'PUT', { timeout: 30000 });
    await champEan.press('Enter');
    await repE;
    const m2b = await relever(p);
    ok('2 bis. Code EAN enregistré sans message de réussite (« Code EAN mis à jour »)', reussite(m2b).length === 0, JSON.stringify(m2b));
    ok('2 bis. Bilan : le code est en base sur le produit, la fenêtre est fermée', q(`SELECT IFNULL(int_EAN13, '') FROM t_famille WHERE lg_FAMILLE_ID = '${P[0].id}'`) === ean
      && !(await p.locator('.x-window:visible input[name="codeEan"]').count()), ean);
    await fermerBoites(p);

    /* ---- 4. erreur : ligne deja retiree en base, puis suppression a l'ecran : le pourquoi est affiche ---- */
    const cip2 = L.cip(P[2]);
    exec(`DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${commande}' AND lg_FAMILLE_ID = '${P[2].id}'`);
    await poserObservateur(p);
    await (await ligneCmd(P[2].id)).locator('img[data-qtip="Supprimer"]').first().click();
    await p.waitForTimeout(500);
    await p.locator('.prestige-confirmer-icone:visible').first().click();
    const m4 = await relever(p);
    ok('4. Erreur (ligne déjà retirée) : un message dit pourquoi (« déjà retiré »), sans « succès »', m4.some((t) => /déjà été retiré/.test(t)) && reussite(m4).length === 0, JSON.stringify(m4));
    await fermerBoites(p);
    await p.waitForTimeout(800);
    g = await lignesCmd(); b = baseCmd();
    ok('4. La liste est rechargée : grille = base (1 ligne)', JSON.stringify(g) === JSON.stringify(b) && b.length === 1, JSON.stringify(g) + ' / ' + JSON.stringify(b));
    /* contre-verification de Codex : les montants affiches sont recalcules apres le refus (ecran = serveur) */
    await p.waitForTimeout(800);
    const montants = await p.evaluate(async (id) => {
      const d = await (await fetch('../api/v1/commande/amount/' + id)).json();
      const n = (v) => String(v).replace(/\D/g, '');
      return { ecran: n(Ext.getCmp('int_ACHAT').getValue()) + '/' + n(Ext.getCmp('int_VENTE').getValue()), serveur: n(Math.round(d.prixAchat)) + '/' + n(Math.round(d.prixVente)) };
    }, commande);
    ok('4. Montants d\'achat et de vente affichés = ceux du serveur après le refus', montants.ecran === montants.serveur, JSON.stringify(montants));

    /* ---- 3. suggestion d'essai ---- */
    const G = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 1");
    exec(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${SUGG}', '${SUGG}', '${G}', 'is_Process', NOW(), NOW());
      INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL,
        int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg) VALUES ('${SUGG}L0', '${SUGG}', '${G}', '${P[3].id}', 4, 400, 150, 100, NOW(), NOW(), 'is_Process', 0),
        ('${SUGG}L1', '${SUGG}', '${G}', '${P[4].id}', 6, 500, 150, 100, NOW(), NOW(), 'is_Process', 0)`);
    await L.ouvrirEcran(p, 'i_sugg_manager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.evaluate((r) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; if (gr.down('#filtreStatut')) { gr.down('#filtreStatut').setValue(''); }
      Ext.getCmp('rechecher').setValue(r); gr.onRechClick(); }, SUGG);
    await p.waitForFunction((r) => { const st = Ext.ComponentQuery.query('i_sugg_manager')[0].getStore(); return !st.isLoading() && st.findExact('str_REF', r) >= 0; }, SUGG, { timeout: 30000 });
    await p.evaluate((r) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.onManageDetailsClick(gr, gr.getStore().findExact('str_REF', r)); }, SUGG);
    await p.waitForFunction(() => { const gr = Ext.getCmp('gridpanelSuggestionID'); return gr && !gr.getStore().isLoading() && gr.getStore().getCount() > 0 && Ext.getCmp('str_NAME'); }, null, { timeout: 60000 });
    await p.locator('.sugg-fenetre-nettoyage').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    await require('../support/question-nettoyage-suggestion').repondre(p);
    await p.waitForTimeout(800);
    const lignesSug = () => p.evaluate(() => Ext.getCmp('gridpanelSuggestionID').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') + 'x' + Number(r.get('int_NUMBER'))).sort());
    const baseSug = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_NUMBER) ORDER BY CONCAT(lg_FAMILLE_ID, 'x', int_NUMBER) SEPARATOR ','), '') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'`).split(',').filter(Boolean);
    const m3a = await ajouter(p, P[5], 2, '/suggestion/item/add');
    ok('3. Suggestion : ajout sans message de réussite', reussite(m3a).length === 0, JSON.stringify(m3a));
    /* quantite d'une ligne : clic dans la cellule QTE, 5, Entree ; puis 0 + Entree sur une autre ligne = suppression */
    /* cellule QTE de la ligne du produit, retrouvee par l'enregistrement et l'identifiant de colonne */
    const cellQte = async (famille) => {
      const ids = await p.evaluate((f) => { const g = Ext.getCmp('gridpanelSuggestionID'), st = g.getStore();
        const col = g.columns.filter((c) => c.dataIndex === 'int_NUMBER' && c.getEditor && c.getEditor())[0];
        return { ligne: g.getView().getNode(st.getAt(st.findExact('lg_FAMILLE_ID', f))).id, col: col.getId() }; }, famille);
      return p.locator('#' + ids.ligne + ' td.x-grid-cell-' + ids.col);
    };
    const saisirQte = async (famille, v, url, methode) => {
      const cq = await cellQte(famille);
      /* la grille se redessine (couleurs des lignes) : clic de souris au centre de la cellule, comme l'utilisateur */
      await p.waitForTimeout(600);
      const r = await cq.evaluate((td) => { const b = td.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
      await p.mouse.click(r.x, r.y);
      await p.waitForTimeout(400);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(v));
      await poserObservateur(p);
      const rep = p.waitForResponse((r) => r.url().includes(url) && (!methode || r.request().method() === methode), { timeout: 30000 }).catch(() => null);
      await p.keyboard.press('Enter');
      await rep;
      return relever(p);
    };
    const m3b = await saisirQte(P[3].id, 5, '/suggestion/');
    ok('3. Suggestion : quantité changée (4 → 5) sans message de réussite', reussite(m3b).length === 0, JSON.stringify(m3b));
    const m3c = await saisirQte(P[4].id, 0, '/suggestion/item/', 'DELETE');
    ok('3. Suggestion : suppression d\'une ligne (quantité 0) sans message de réussite', reussite(m3c).length === 0, JSON.stringify(m3c));
    await fermerBoites(p);
    await p.waitForTimeout(800);
    const gs = await lignesSug(), bs = baseSug();
    ok('3. Rapprochement et bilan : grille = base, 2 lignes (5 et 2), la ligne supprimée n\'y est plus', JSON.stringify(gs) === JSON.stringify(bs) && bs.length === 2
      && bs.includes(P[3].id + 'x5') && bs.includes(P[5].id + 'x2'), JSON.stringify(gs) + ' / ' + JSON.stringify(bs));

    /* ---- 5. suggestion : changement de grossiste (grossiste sans autre suggestion ouverte : pas de fusion) ---- */
    const G2 = q(`SELECT g.str_LIBELLE FROM t_grossiste g WHERE g.str_STATUT = 'enable' AND g.lg_GROSSISTE_ID <> '${G}' AND NOT EXISTS (SELECT 1 FROM t_suggestion_order o`
      + ` WHERE o.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID AND o.str_STATUT IN ('is_Process', 'auto', 'pending')) ORDER BY g.str_LIBELLE LIMIT 1`);
    await poserObservateur(p);
    await p.locator('#lg_GROSSISTE_ID .x-form-trigger').first().click();
    const repG = p.waitForResponse((r) => r.url().includes('/suggestion/change-grossiste'), { timeout: 30000 }).catch(() => null);
    await p.locator('.x-boundlist-item:visible').filter({ hasText: G2 }).first().click({ timeout: 15000 });
    await repG;
    const m5 = await relever(p);
    ok('5. Suggestion : grossiste changé sans message de réussite', reussite(m5).length === 0, JSON.stringify(m5));
    ok('5. En base : la suggestion porte le nouveau grossiste', q(`SELECT g.str_LIBELLE FROM t_suggestion_order o JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID WHERE o.lg_SUGGESTION_ORDER_ID = '${SUGG}'`) === G2, G2);
    await fermerBoites(p);
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: 'suggerercdemanager', grille: '#gridpanelSuggestionID', libelle: 'Écran de la suggestion', zones: ZONES, connus: CONNUS_SUG });

    /* ---- 6. liste des suggestions : suppression de la suggestion d'essai par son icone ---- */
    await L.ouvrirEcran(p, 'i_sugg_manager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await p.evaluate((r) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; if (gr.down('#filtreStatut')) { gr.down('#filtreStatut').setValue(''); }
      Ext.getCmp('rechecher').setValue(r); gr.onRechClick(); }, SUGG);
    await p.waitForFunction((r) => { const st = Ext.ComponentQuery.query('i_sugg_manager')[0].getStore(); return !st.isLoading() && st.findExact('str_REF', r) >= 0; }, SUGG, { timeout: 30000 });
    await p.waitForTimeout(600);
    await poserObservateur(p);
    await p.locator('.x-grid-row:visible').filter({ hasText: SUGG }).first().locator('img[data-qtip="Supprimer"]').first().click();
    await p.waitForTimeout(500);
    const repS = p.waitForResponse((r) => r.url().includes('/suggestion/suggestion/') && r.request().method() === 'DELETE', { timeout: 30000 });
    await p.locator('.prestige-confirmer-icone:visible').first().click();
    await repS;
    const m6 = await relever(p);
    ok('6. Suppression d\'une suggestion : aucun message de réussite (« Opération terminée »)', reussite(m6).length === 0 && !m6.some((t) => /termin/i.test(t)), JSON.stringify(m6));
    ok('6. Bilan : la suggestion d\'essai n\'est plus en cours', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}' AND str_STATUT IN ('is_Process', 'auto', 'pending')`) === '0');
    await fermerBoites(p);
    /* liste entiere (recherche videe) */
    await p.evaluate(() => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; Ext.getCmp('rechecher').setValue(''); gr.onRechClick(); });
    await p.waitForFunction(() => !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: 'i_sugg_manager', libelle: 'Liste des suggestions', zones: ZONES, connus: CONNUS_LSUG });

    /* ---- 7. liste des commandes : suppression de la commande d'essai par son icone ---- */
    const refCmd = q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${commande}'`);
    await L.ouvrirEcran(p, 'i_order_manager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_order_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await p.evaluate((r) => { const c = Ext.ComponentQuery.query('#rechecher').filter((x) => x.isVisible(true)).pop(); c.setValue(r); c.up('i_order_manager').onRechClick(); }, refCmd);
    await p.waitForTimeout(2000);
    const icone = p.locator('.x-grid-row:visible').filter({ hasText: refCmd }).first().locator('img[data-qtip="Supprimer"]').first();
    for (let i = 0; i < 6 && !(await icone.isVisible().catch(() => false)); i++) {
      await p.locator('.pbh-fl:visible').last().click().catch(() => {});
      await p.waitForTimeout(400);
    }
    await poserObservateur(p);
    await icone.click();
    await p.waitForTimeout(500);
    const repC = p.waitForResponse((r) => r.url().includes('/commande/order/') && r.request().method() === 'DELETE', { timeout: 30000 });
    await p.locator('.prestige-confirmer-icone:visible').first().click();
    await repC;
    const m7 = await relever(p);
    ok('7. Suppression d\'une commande : aucun message de réussite (« Commande supprimée »)', reussite(m7).length === 0 && !m7.some((t) => /supprim/i.test(t)), JSON.stringify(m7));
    ok('7. Bilan : la commande d\'essai n\'existe plus', q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${commande}'`) === '0');
    await fermerBoites(p);
    await p.evaluate(() => { const c = Ext.ComponentQuery.query('#rechecher').filter((x) => x.isVisible(true)).pop(); c.setValue(''); c.up('i_order_manager').onRechClick(); });
    await p.waitForTimeout(1500);
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: 'i_order_manager', libelle: 'Liste des commandes', zones: ZONES, connus: CONNUS_LCMD });
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | ') + ' ' + JSON.stringify(piles));
  } catch (e) {
    ok('Exécution sans exception', false, e && e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try {
      /* code EAN remis tel qu'il etait (produit et son groupe) */
      eanAvant.forEach(([id, e, d]) => exec(`UPDATE t_famille SET int_EAN13 = ${e === '~' ? 'NULL' : "'" + e + "'"}, dt_UPDATED = ${d === '~' ? 'NULL' : "'" + d + "'"} WHERE lg_FAMILLE_ID = '${id}'`));
      if (commande) { exec(`DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${commande}'`); }
      const vides = q(`SELECT IFNULL(GROUP_CONCAT(lg_ORDER_ID), '') FROM t_order WHERE dt_CREATED >= '${debut}' AND lg_USER_ID = (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${require('../outils/poste').LOGIN}') AND lg_ORDER_ID NOT IN (SELECT lg_ORDER_ID FROM t_order_detail)`)
        .split(',').filter((id) => id && vuesPage.some((t) => t.includes(id)));
      if (vides.length) { exec(`DELETE FROM t_order WHERE lg_ORDER_ID IN ('${vides.join("','")}') AND lg_ORDER_ID NOT IN (SELECT lg_ORDER_ID FROM t_order_detail)`); }
      exec(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'`);
      ok('Nettoyage : commande et suggestion d\'essai retirées', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'`) === '0'
        && (!commande || q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${commande}'`) === '0'));
      A.nettoyer();
    } catch (e) { console.log('nettoyage : ' + e.message); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
