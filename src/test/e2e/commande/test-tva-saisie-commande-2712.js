/* COMMANDE EN COURS, demande du 27/12 : colonne TVA sur l'ecran de saisie, pour reperer un taux errone.
 *
 * Parcours reel : « Commande en cours », « NOUVELLE COMMANDE », grossiste, quatre produits ajoutes au clavier : TVA 0, 9,
 * 18, et un produit sans taux sur sa fiche (taux retire pour l'essai, puis remis).
 *  - ajout : le taux est la des que la ligne apparait ; rapprochement grille = fiche du produit en base, ligne par ligne ;
 *  - fiche sans taux : « ? » visible, jamais « 0 % » ; taux corrige sur la fiche : la colonne suit au rechargement ;
 *  - correction : clic sur le taux, choix, confirmation dans la ligne ; rien en base avant la confirmation ; fiche, grille et
 *    historique de la fiche concordent, une seule trace ; sans confirmation, rien ne change ; taux change ailleurs : refus ;
 *    sans le droit de modifier un article : taux non cliquable, serveur refuse ;
 *  - tri par la colonne ; 1280x600 : colonne entiere a l'ecran, designation d'au moins 120 points ;
 *  - bilan : quatre lignes, prix et quantites inchanges, taux des fiches inchanges.
 */
const L = require('../ligne-comptant/commun');
const { A, ok, q, exec } = L;
const taux = (id) => q(`SELECT IFNULL(t.int_VALUE, 'aucun') FROM t_famille f LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID WHERE f.lg_FAMILLE_ID = '${id}'`);

async function ajouter(p, produit, qte) {
  for (let i = 0; i < 2; i++) { await p.click('#str_NAME-inputEl'); await p.waitForTimeout(300); if (await p.evaluate(() => /str_NAME/.test(document.activeElement.id))) { break; } }
  await p.keyboard.press('Control+A'); await p.keyboard.type(produit.cip, { delay: 20 });
  await p.locator('.x-boundlist-item:visible').first().waitFor({ timeout: 20000 }); await p.keyboard.press('Enter');
  await p.waitForFunction(() => /int_QUANTITE/.test(document.activeElement.id), null, { timeout: 15000 });
  await p.keyboard.press('Control+A'); await p.keyboard.type(String(qte));
  const rep = p.waitForResponse((r) => r.url().includes('/commande/item/add'), { timeout: 30000 }); await p.keyboard.press('Enter'); await rep; await p.waitForTimeout(1500);
}

(async () => {
  const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
  const choisir = (v, n) => q(`SELECT CONCAT(f.lg_FAMILLE_ID, '\t', f.int_CIP) FROM t_famille f JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID WHERE f.str_STATUT = 'enable' AND t.int_VALUE = ${v} AND f.int_CIP REGEXP '^[0-9]{7}$' AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1 AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable') ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET ${n}`).split(/\\t|\t/);
  const P = [[0, 40], [9, 3], [18, 40], [18, 41]].map(([v, n]) => { const c = choisir(v, n); return { id: c[0], cip: c[1], tva: v }; });
  const codes = P.map((x) => q(`SELECT lg_CODE_TVA_ID FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`)); let sess = null, commande = null, droit = false;
  const traces = (id) => q(`SELECT COUNT(*), IFNULL(MAX(str_DETAIL), '') FROM t_event_log WHERE str_TYPE_LOG = '${id}' AND dt_CREATED >= '${debut}'`).split(/\\t|\t/);
  const lignes = () => q(`SELECT GROUP_CONCAT(CONCAT_WS('/', lg_FAMILLE_ID, int_NUMBER, int_PAF_DETAIL, int_PRICE_DETAIL) ORDER BY lg_FAMILLE_ID) FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`);
  try {
    exec(`UPDATE t_famille SET lg_CODE_TVA_ID = NULL WHERE lg_FAMILLE_ID = '${P[3].id}'`);
    sess = await A.connecter(); const p = sess.p; await p.setViewportSize({ width: 1366, height: 768 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await L.ouvrirEcran(p, 'i_order_manager'); await p.waitForFunction(() => Ext.ComponentQuery.query('i_order_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.locator('.x-btn-inner:visible').filter({ hasText: 'NOUVELLE COMMANDE' }).first().click();
    await p.waitForFunction(() => Ext.getCmp('str_NAME') && Ext.getCmp('str_NAME').isVisible(true), null, { timeout: 30000 }); await p.waitForTimeout(800);
    if (await p.evaluate(() => !Ext.getCmp('lgGROSSISTEID').getValue())) { await p.locator('#lgGROSSISTEID .x-form-trigger').first().click(); await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 }); await p.waitForTimeout(400); }
    for (let i = 0; i < 4; i++) { await ajouter(p, P[i], i + 1); }
    commande = await p.evaluate(() => Me_Window.getNameintern());
    const lire = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelID'), c = g.down('#colTva'); if (!c) { return null; } const v = g.getView();
      return g.getStore().getRange().map((r) => [r.get('lg_FAMILLE_ID'), v.getCell(r, c).dom.innerText.trim(), Number(r.get('int_NUMBER'))]); });
    const g = await lire(); ok('Colonne TVA présente sur la saisie', !!g);
    if (g) {
      const mauvais = g.filter(([id, t]) => { const b = taux(id); return t !== (b === 'aucun' ? '?' : b + ' %'); });
      ok('Rapprochement : 0, 9, 18 % et « ? » = fiche de chaque produit', g.length === 4 && mauvais.length === 0 && P.every((x, i) => g.some(([id, t, n]) => id === x.id && n === i + 1 && t === (i === 3 ? '?' : x.tva + ' %'))), JSON.stringify(g));
      await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(800);
      const e = await p.evaluate(() => { const gr = Ext.getCmp('gridpanelID'), r = gr.down('#colTva').getEl().dom.getBoundingClientRect(), d = gr.down('gridcolumn[dataIndex=lg_FAMILLE_NAME]').getWidth(), q2 = gr.down('gridcolumn[dataIndex=int_NUMBER]').getEl().dom.getBoundingClientRect(); return [r.left >= 0 && r.right <= innerWidth && r.width >= 45, d, q2.right <= innerWidth, gr.down('#colTva').el.dom.innerText.trim()]; });
      ok('1280x600 : colonne entière, désignation d\'au moins 120 points, quantité visible', e[0] && e[1] >= 120 && e[2] && /TVA/.test(e[3]), e.join()); await p.setViewportSize({ width: 1366, height: 768 }); await p.waitForTimeout(500);
      await p.locator('.x-column-header:visible').filter({ hasText: /^TVA$/ }).first().click(); await p.waitForTimeout(800);
      const tri = await p.evaluate(() => Ext.getCmp('gridpanelID').getStore().getRange().map((r) => r.get('int_TVA'))); ok('Tri par TVA', JSON.stringify(tri.filter((x) => x !== null)) === '[0,9,18]', JSON.stringify(tri));
    }
    const l0 = lignes(); const celluleTva = (id) => p.evaluate((x) => { const gr = Ext.getCmp('gridpanelID'), r = gr.getStore().findRecord('lg_FAMILLE_ID', x, 0, false, true, true), s = gr.getView().getCell(r, gr.down('#colTva')).dom.querySelector('[data-corriger-tva]'); if (!s) { return null; } const b = s.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, id);
    const choisirTaux = async (id, v) => { const c = await celluleTva(id); if (!c) { return null; } await p.mouse.click(c[0], c[1]); const mn = p.locator('.x-menu:visible .x-menu-item-text'); await mn.first().waitFor({ timeout: 10000 }); const t = (await mn.allInnerTexts()).map((s) => s.trim()); await mn.filter({ hasText: new RegExp('^\\s*' + v + ' %') }).first().click(); await p.locator('.prestige-confirmer-icone').waitFor({ timeout: 5000 }); return t; };
    const affiche = async (id) => ((await lire()) || []).filter((x) => x[0] === id).map((x) => x[1])[0];
    const t1 = await choisirTaux(P[2].id, 9);
    ok('Clic sur 18 % : les autres taux proposés ; rien en base avant la confirmation', !!t1 && t1.join() === '0 %,9 %' && taux(P[2].id) === '18' && traces(P[2].id)[0] === '0', String(t1));
    if (t1) {
      await p.waitForTimeout(500); await p.locator('.prestige-confirmer-icone').dblclick(); await p.waitForTimeout(1800); const tr = traces(P[2].id);
      ok('Confirmé : fiche = grille = 9 %, une seule trace « 18 % » → « 9 % »', taux(P[2].id) === '9' && (await affiche(P[2].id)) === '9 %' && tr[0] === '1' && /18 %/.test(tr[1]) && /9 %/.test(tr[1]), JSON.stringify([taux(P[2].id), await affiche(P[2].id), tr]));
      ok('Curseur rendu à la recherche du produit', await p.evaluate(() => /str_NAME/.test(document.activeElement.id)));
      const h = await sess.api('GET', '../api/v1/fichearticle/historique/' + P[2].id + '?dtStart=' + debut.slice(0, 10) + '&dtEnd=' + debut.slice(0, 10)); ok('Historique de la fiche : la correction y est lue', /TVA/.test(JSON.stringify(h)) && /18 %/.test(JSON.stringify(h)), JSON.stringify(h).slice(0, 200));
      await choisirTaux(P[1].id, 18); await p.waitForTimeout(6000); ok('Sans confirmation : rien ne change, le bouton rouge disparaît', taux(P[1].id) === '9' && await p.locator('.prestige-confirmer-icone').count() === 0 && traces(P[1].id)[0] === '0');
      await choisirTaux(P[1].id, 18); await p.evaluate(() => Ext.getCmp('gridpanelID').getStore().reload()); await p.waitForTimeout(1500); ok('Liste rechargée pendant la confirmation : bouton retiré, rien ne change', await p.locator('.prestige-confirmer-icone').count() === 0 && taux(P[1].id) === '9');
      await choisirTaux(P[3].id, 0); await p.waitForTimeout(500); await p.locator('.prestige-confirmer-icone').click(); await p.waitForTimeout(1800); ok('Fiche sans taux : « ? » devient « 0 % »', taux(P[3].id) === '0' && (await affiche(P[3].id)) === '0 %', [taux(P[3].id), await affiche(P[3].id)].join());
      const c18 = q("SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 18 AND str_STATUT = 'enable' LIMIT 1"); const vieux = await sess.api('POST', '../api/v1/fichearticle/' + P[2].id + '/tva', { codeTvaId: c18, affiche: 18 }), faux = await sess.api('POST', '../api/v1/fichearticle/' + P[2].id + '/tva', { codeTvaId: 'ZZ', affiche: 9 });
      ok('Taux changé par un autre poste, ou taux inexistant : refus en clair', vieux.success === false && /entre-temps/.test(vieux.msg) && faux.success === false && taux(P[2].id) === '9', JSON.stringify([vieux, faux]));
      ok('Bilan : lignes de la commande (quantités, prix) inchangées', lignes() === l0, l0 + ' → ' + lignes());
      const role = q(`SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${A.ADMIN}' LIMIT 1`);
      exec(`DROP TABLE IF EXISTS zze2e_tva_rp; CREATE TABLE zze2e_tva_rp AS SELECT rp.* FROM t_role_privelege rp JOIN t_privilege v ON v.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE v.str_NAME = 'P_BT_UPDATE' AND rp.lg_ROLE_ID = '${role}'; DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN (SELECT lg_ROLE_PRIVILEGE FROM zze2e_tva_rp)`); droit = true;
      const s2 = await A.connecter(); try { const li = await s2.api('GET', `../api/v1/commande/commande-en-cours-items?orderId=${commande}&start=0&limit=10`), r = await s2.api('POST', '../api/v1/fichearticle/' + P[2].id + '/tva', { codeTvaId: c18, affiche: 9 });
        ok('Sans le droit « modifier un article » : taux lisible, non corrigeable, serveur refuse', li.tvaModifiable === false && li.data.length === 4 && li.data.every((x) => 'int_TVA' in x) && r.success !== true && taux(P[2].id) === '9', JSON.stringify([li.tvaModifiable, r]).slice(0, 200)); } finally { await s2.b.close(); }
    }
    if (g) {
      /* deux clics rapproches, premiere reponse en retard : un seul menu, celui du dernier produit */
      await p.evaluate(() => Ext.menu.Manager.hideAll()); await p.locator('.x-column-header:visible').filter({ hasText: /^TVA$/ }).first().hover(); await p.waitForTimeout(700);
      let nTvas = 0; await p.route('**/common/tvas*', async (r) => { if (nTvas++ === 0) { await new Promise((s) => setTimeout(s, 1500)); } await r.continue(); });
      const cA = await celluleTva(P[0].id), cB = await celluleTva(P[1].id); await p.mouse.click(cA[0], cA[1]); await p.waitForTimeout(150); await p.mouse.click(cB[0], cB[1]); await p.waitForTimeout(2600); await p.unroute('**/common/tvas*');
      const menus = (await p.locator('.x-menu:visible .x-menu-item-text').allInnerTexts()).map((x) => x.trim()).join();
      ok('Deux clics rapprochés : un seul menu, celui du dernier produit', nTvas === 2 && menus === [0, 9, 18].filter((x) => String(x) !== taux(P[1].id)).map((x) => x + ' %').join(), nTvas + ' ' + menus); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
      /* ecran quitte avant la reponse du serveur : fiche corrigee, message affiche, aucune erreur */
      const n0 = sess.erreurs.length;
      await p.route('**/fichearticle/' + P[1].id + '/tva', async (r) => { await new Promise((s) => setTimeout(s, 2500)); await r.continue(); });
      await choisirTaux(P[1].id, 18); await p.waitForTimeout(500); await p.locator('.prestige-confirmer-icone').click(); await p.waitForTimeout(300);
      const vieil = await p.evaluate(() => { window.zzVieil = Ext.getCmp('gridpanelID'); return !!window.zzVieil; });
      await L.ouvrirEcran(p, 'i_order_manager'); await p.waitForTimeout(700); const ferme = vieil && await p.evaluate(() => !!window.zzVieil.isDestroyed); await p.waitForTimeout(4500); await p.unroute('**/fichearticle/' + P[1].id + '/tva');
      ok('Écran quitté avant la réponse : fiche corrigée, une trace, aucune erreur JavaScript', ferme && taux(P[1].id) === '18' && traces(P[1].id)[0] === '1' && sess.erreurs.length === n0, [taux(P[1].id), traces(P[1].id)[0], sess.erreurs.slice(n0).join('|')].join(' '));
    }
    ok('Bilan : quatre lignes, quantités 1 à 4', q(`SELECT GROUP_CONCAT(int_NUMBER ORDER BY int_NUMBER) FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`) === '1,2,3,4');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) { if (sess) { await sess.p.screenshot({ path: (process.env.TEMP || '.') + '/tva-commande-echec.png' }).catch(() => {}); } ok('Parcours sans exception', false, e.stack); } finally {
    if (droit) { exec('INSERT IGNORE INTO t_role_privelege SELECT * FROM zze2e_tva_rp; DROP TABLE zze2e_tva_rp'); }
    P.forEach((x, i) => exec(`UPDATE t_famille SET lg_CODE_TVA_ID = '${codes[i]}' WHERE lg_FAMILLE_ID = '${x.id}'; DELETE FROM t_event_log WHERE str_TYPE_LOG = '${x.id}' AND dt_CREATED >= '${debut}'`));
    if (commande) { exec(`DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${commande}'`); }
    exec(`DELETE FROM t_order WHERE dt_CREATED >= '${debut}' AND lg_USER_ID = '${A.ADMIN}' AND lg_ORDER_ID NOT IN (SELECT lg_ORDER_ID FROM t_order_detail)`);
    exec(`DELETE FROM t_famille_grossiste WHERE dt_CREATED >= '${debut}' AND lg_FAMILLE_ID IN (${P.map((x) => `'${x.id}'`).join()})`);
    if (sess) { await sess.b.close(); } A.nettoyer();
  }
  process.exit(A.bilan() ? 1 : 0);
})();
