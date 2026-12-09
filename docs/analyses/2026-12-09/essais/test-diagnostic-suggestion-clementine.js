/* ESSAI A L'ECRAN DU DIAGNOSTIC DES SUGGESTIONS, SUR LA COPIE clementine (domain4, tete de l'integration).
 *
 * Vrai chemin : Suggestions > « Diagnostic produit » > recherche du CIP 8482872 > case cochee > « Creer suggestion » >
 * « Oui » ; puis « Produits au seuil non suggeres » ; puis « Creer suggestion » sans rien cocher (ESSAI_TOUT=1).
 * Chaque valeur lue a l'ecran est rapprochee de la base. L'essai ne retire rien : il sert a voir ce que fait le
 * rattrapage sur une copie. Lancement (un seul test d'ecran a la fois) :
 *   BASE=http://localhost:11090/prestige DB_TEST=clementine E2E_BASE_LIBRE=1 node test-diagnostic-suggestion-clementine.js
 */
const A = require(process.env.COMMUN || 'D:/projet/p3/prestige-integration/src/test/e2e/audits/commun.js');
const { ok, q } = A;
const CIP = '8482872';
const sousSeuilNullePart = () => q("SELECT COUNT(*) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID=f.lg_FAMILLE_ID AND s.str_STATUT='enable' AND s.lg_EMPLACEMENT_ID='1'"
  + " WHERE f.str_STATUT='enable' AND f.bool_DECONDITIONNE=0 AND IFNULL(f.bool_SUGGERABLE,1)=1 AND f.int_SEUIL_MIN IS NOT NULL AND s.int_NUMBER_AVAILABLE<f.int_SEUIL_MIN"
  + " AND NOT EXISTS(SELECT 1 FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID=d.lg_SUGGESTION_ORDER_ID WHERE d.lg_FAMILLE_ID=f.lg_FAMILLE_ID AND so.str_STATUT='auto')");
const ligneAuto = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(d.int_NUMBER,'|',so.str_STATUT,'|',g.str_LIBELLE)),'') FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID=d.lg_SUGGESTION_ORDER_ID"
  + " JOIN t_grossiste g ON g.lg_GROSSISTE_ID=so.lg_GROSSISTE_ID JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID WHERE f.int_CIP='" + CIP + "' AND so.str_STATUT='auto'");
const lignesAuto = () => q("SELECT COUNT(*) FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID=d.lg_SUGGESTION_ORDER_ID WHERE so.str_STATUT='auto'");

(async () => {
  const sess = await A.connecter();
  const { p } = sess;
  const grille = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /Diagnostic suggestion/.test(x.title || ''))[0];
    if (!w) { return null; } const s = w.down('grid').getStore();
    return { charge: !s.isLoading(), total: s.getTotalCount(), lignes: s.getRange().map((r) => r.data) }; });
  const attendreGrille = async () => { await p.waitForTimeout(500); await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /Diagnostic suggestion/.test(x.title || ''))[0];
    return w && !w.down('grid').getStore().isLoading(); }, null, { timeout: 180000 }); return grille(); };
  const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();
  const message = async (delai) => { await p.waitForFunction(() => { const m = Ext.MessageBox; return m.isVisible() && !/Créer\/alimenter/.test(m.msg ? m.msg.getValue ? '' : '' : '') && /ajouté|échoué/.test(m.getEl().dom.textContent); }, null, { timeout: delai });
    const t = await p.evaluate(() => Ext.MessageBox.getEl().dom.textContent); await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click(); return t; };
  try {
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.locator('.x-btn').filter({ visible: true, hasText: 'Diagnostic produit' }).first().click();
    await p.waitForFunction(() => Ext.getCmp('diagProduitSearch') && Ext.getCmp('diagProduitSearch').isVisible(true), null, { timeout: 15000 });
    ok('La fenêtre du diagnostic s\'ouvre depuis l\'écran des suggestions', true);

    /* ----- 1. le produit cite ----- */
    const avant = ligneAuto();
    await p.click('#diagProduitSearch-inputEl'); await p.keyboard.type(CIP, { delay: 20 }); await p.keyboard.press('Enter');
    let g = await attendreGrille();
    const l = g.lignes.find((x) => x.int_CIP === CIP) || {};
    const base = q("SELECT CONCAT(s.int_NUMBER_AVAILABLE,'|',f.int_SEUIL_MIN) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID=f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID='1' WHERE f.int_CIP='" + CIP + "'");
    ok('Recherche du CIP ' + CIP + ' : une ligne, stock et seuil de la base', g.total === 1 && l.int_STOCK + '|' + l.int_SEUIL_MIN === base, 'écran ' + l.int_STOCK + '|' + l.int_SEUIL_MIN + ' base ' + base);
    ok('Le diagnostic annonce « aucun blocage », en vert', l.bool_OK === true && /Aucun blocage/.test(l.str_DIAGNOSTIC || ''), l.str_DIAGNOSTIC);
    ok('Avant : le produit n\'est dans aucune suggestion automatique', avant === '', avant);
    await p.locator('.x-window .x-grid-row .x-grid-checkheader, .x-window .x-grid-row .x-grid-checkcolumn').filter({ visible: true }).first().click();
    await bouton('Créer suggestion').click();
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'Oui' }).first().click();
    const t1 = await message(60000);
    const apres = ligneAuto();
    ok('Produit coché > « Créer suggestion » > « Oui » : 1 produit ajouté sur 1', /1 produit\(s\) ajouté\(s\) en suggestion sur 1 traité/.test(t1), t1);
    ok('En base : une ligne en suggestion automatique LABOREX-CI, quantité 15 (seuil 9 − stock 3 + réappro 9)', apres === '15|auto|LABOREX-CI', apres);
    g = await attendreGrille();
    const l2 = g.lignes.find((x) => x.int_CIP === CIP) || {};
    ok('Après : le diagnostic dit que le produit est déjà en suggestion', /Déjà dans une suggestion/.test(l2.str_DIAGNOSTIC || ''), l2.str_DIAGNOSTIC);

    /* ----- 2. la liste des manques ----- */
    const t0 = Date.now();
    await bouton('Produits au seuil non suggérés').click();
    g = await attendreGrille();
    const duree = Date.now() - t0, attendu = Number(sousSeuilNullePart());
    const causes = {}; g.lignes.forEach((x) => { const c = String(x.str_DIAGNOSTIC).replace(/\(.*$/, '').trim(); causes[c] = (causes[c] || 0) + 1; });
    ok('« Produits au seuil non suggérés » : la liste se charge', g.total > 0 && g.lignes.length === 20, g.total + ' produits, ' + duree + ' ms, 1re page : ' + JSON.stringify(causes));
    ok('Le total de la liste est celui des produits strictement sous leur seuil et hors suggestion automatique (option « < »)', g.total === attendu, 'écran ' + g.total + ' base ' + attendu);
    ok('La première page ne montre que des produits que la création ajoutera (« aucun blocage »)', g.lignes.every((x) => x.bool_OK === true), g.lignes.filter((x) => !x.bool_OK).length + ' ligne(s) sur 20 avec une autre cause');

    /* ----- 3. tout creer ----- */
    if (process.env.ESSAI_TOUT === '1') {
      const n0 = Number(lignesAuto()), t = Date.now();
      await bouton('Créer suggestion').click();
      const question = await p.evaluate(() => Ext.MessageBox.getEl().dom.textContent);
      await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'Oui' }).first().click();
      let t2; try { t2 = await message(900000); } catch (e) { t2 = 'aucun message en 15 min'; }
      const d = Date.now() - t, n1 = Number(lignesAuto()), reste = Number(sousSeuilNullePart());
      ok('Rien de coché : la question annonce « TOUS les produits au seuil non suggérés »', /TOUS les produits/.test(question), question.slice(0, 160));
      ok('Tout créer : message de réussite', /ajouté\(s\) en suggestion sur/.test(t2), t2 + ' ; ' + d + ' ms');
      ok('En base : les lignes automatiques ajoutées sont celles que la règle attend, et il ne reste aucun produit sous seuil hors suggestion', n1 - n0 === attendu && reste === 0, 'lignes ' + n0 + ' -> ' + n1 + ' (attendu +' + attendu + '), reste ' + reste);
    }
    ok('Aucune erreur JavaScript pendant l\'essai', sess.erreurs.length === 0, sess.erreurs.slice(0, 3).join(' / '));
  } catch (e) { ok('Essai mené jusqu\'au bout', false, String(e.message).split('\n')[0]); }
  await sess.b.close();
  process.exit(A.bilan() ? 1 : 0);
})();
