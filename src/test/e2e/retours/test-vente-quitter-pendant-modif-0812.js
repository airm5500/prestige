/* SUPPORT D'APPAUL DU 08/12, POINT 2 : « Uncaught TypeError: Cannot read properties of undefined (reading 'getValue') »
 * a VenteCtr.js:2743 (refresh), appele par le retour de vente/update/item/vno. Fil d'Ariane du poste CAISSE33 :
 * 12:38:12 POST vente/update/item/vno puis, la meme seconde, ECRAN mainmenumanager : la caissiere a quitte la vente
 * pendant que la modification de la ligne partait ; la reponse arrive ecran ferme et rafraichit une grille disparue.
 *
 * Parcours a la souris et au clavier (1366 x 768), une vente au comptant, deux cas :
 *  1. quantite d'une ligne tapee dans la grille (QD), Entree, puis clic sur « Accueil » avant la reponse du serveur ;
 *  2. nouvelle vente (« Ventes », « Nouvelle vente »), un article, puis un second tape (CIP, Entree) et clic sur
 *     « Accueil » avant la reponse de l'ajout.
 * A « Quitter la vente en cours ? » (fenetre voulue), la vente est mise en attente. La reponse est retenue par le test
 * jusqu'a ce que l'accueil soit affiche, puis relachee.
 * Attendu : aucune erreur JavaScript ; l'operation est bien enregistree en base (quantite 3 pour le cas 1, deuxieme
 * ligne pour le cas 2).
 * Bilan : la vente reste en cours (non cloturee), aucun mouvement de stock ; le test retire sa vente.
 * Lancement seul : node src/test/e2e/retours/test-vente-quitter-pendant-modif-0812.js
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q } = L;

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const [p1, p2, p3, p4, p5, p6] = [90, 91, 92, 93, 94, 95].map((r) => L.produitSimple(r));
    const stocks = () => q("SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '1' AND lg_FAMILLE_ID IN ('"
      + [p1, p2, p3, p4, p5, p6].map((x) => x.id).join("', '") + "')");
    const stocksAvant = stocks();
    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    await p.setViewportSize({ width: 1366, height: 768 });
    const err = []; p.on('pageerror', (e) => err.push(String(e.message) + ' @ ' + String(e.stack || '').split('\n')[1]));

    /* reponse retenue jusqu'au signal du test */
    let relacher = null, retenue = null;
    const retenir = async (motif) => {
      await p.route(motif, async (route) => {
        await new Promise((ok2) => { relacher = ok2; retenue && retenue(); });
        await route.continue();
      });
    };
    const accueil = async () => {
      await p.click('.hdr-metro');
      /* fenetre voulue « Quitter la vente en cours ? » : la vente est mise en attente, comme a la caisse */
      const sortie = p.locator('#psv-choix-attente');
      if (await sortie.waitFor({ state: 'visible', timeout: 3000 }).then(() => true).catch(() => false)) { await sortie.click(); }
      await p.waitForFunction(() => Ext.ComponentQuery.query('mainmenumanager, dashboard').some((x) => x.isVisible(true))
        && !Ext.ComponentQuery.query('doventemanager').some((x) => !x.isDestroyed && x.isVisible(true)), null, { timeout: 20000 });
    };

    /* 1. modification de la quantite puis Accueil */
    await L.taperArticle(p, L.cip(p1));
    const vente = await L.venteCourante(p);
    L.noterVente(vente);
    await retenir('**/api/v1/vente/update/item/vno');
    const partie = new Promise((ok2) => { retenue = ok2; });
    const id = await p.evaluate(() => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
      const col = g.columns.filter((c) => c.dataIndex === 'intQUANTITY')[0]; const cell = g.getView().getCell(g.getStore().getAt(0), col);
      cell.dom.id = cell.dom.id || 'e2e-qd'; return cell.dom.id; });
    await p.click('#' + id);
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('3', { delay: 40 });
    await p.keyboard.press('Enter');
    await partie;
    await accueil();
    const reponse = p.waitForResponse((r) => /vente\/update\/item\/vno/.test(r.url()), { timeout: 30000 });
    relacher();
    await reponse;
    await p.waitForTimeout(2500);
    await p.unroute('**/api/v1/vente/update/item/vno');
    const qte = q("SELECT GROUP_CONCAT(int_QUANTITY) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + vente + "'");
    ok('Cas 1, quantité modifiée puis « Accueil » avant la réponse : aucune erreur JavaScript', err.length === 0, err.join(' | '));
    ok('Cas 1 : la modification est enregistrée (quantité 3 en base)', qte === '3', qte);
    const erreurs1 = err.length;

    /* 2. ajout d'un article puis Accueil */
    await L.nouvelleVente(p);
    await L.taperArticle(p, L.cip(p2));
    const vente2 = await L.venteCourante(p);
    L.noterVente(vente2);
    await retenir('**/api/v1/vente/add/**');
    const partie2 = new Promise((ok2) => { retenue = ok2; });
    await vues.cliquer(p, L.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(L.cip(p3), { delay: 15 });
    await p.keyboard.press('Enter');
    await partie2;
    await accueil();
    const reponse2 = p.waitForResponse((r) => /\/vente\/add\//.test(r.url()), { timeout: 30000 });
    relacher();
    await reponse2;
    await p.waitForTimeout(2500);
    await p.unroute('**/api/v1/vente/add/**');
    const lignes = q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + vente2 + "'");
    ok('Cas 2, article tapé puis « Accueil » avant la réponse : aucune erreur JavaScript', err.length === erreurs1, err.slice(erreurs1).join(' | '));
    ok('Cas 2 : l\'article est ajouté (2 lignes en base)', lignes === '2', lignes);

    /* 3. retour de Codex : suppression d'une ligne puis Accueil */
    const erreurs2 = err.length;
    await L.nouvelleVente(p);
    await L.taperArticle(p, L.cip(p4));
    const vente3 = await L.venteCourante(p);
    L.noterVente(vente3);
    await L.taperArticle(p, L.cip(p5));
    await retenir('**/api/v1/vente/remove/vno/item/**');
    const partie3 = new Promise((ok2) => { retenue = ok2; });
    const icone = await p.evaluate(() => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
      const i = g.getView().getEl().dom.querySelector('.x-grid-row .x-action-col-icon'); i.id = i.id || 'e2e-suppr'; return i.id; });
    await p.click('#' + icone);
    await partie3;
    await accueil();
    const reponse3 = p.waitForResponse((r) => /vente\/remove\/vno\/item/.test(r.url()), { timeout: 30000 });
    relacher();
    await reponse3;
    await p.waitForTimeout(2500);
    await p.unroute('**/api/v1/vente/remove/vno/item/**');
    const restantes = q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + vente3 + "'");
    ok('Cas 3, ligne supprimée puis « Accueil » avant la réponse : aucune erreur JavaScript', err.length === erreurs2, err.slice(erreurs2).join(' | '));
    ok('Cas 3 : la ligne est retirée (1 ligne en base sur 2)', restantes === '1', restantes);

    /* 4. retour de Codex : la reponse tardive d'une vente quittee ne doit pas prendre la place de la nouvelle vente */
    const erreurs3 = err.length;
    await L.nouvelleVente(p);
    await L.taperArticle(p, L.cip(p6));
    const vente4 = await L.venteCourante(p);
    L.noterVente(vente4);
    await retenir('**/api/v1/vente/update/item/vno');
    const partie4 = new Promise((ok2) => { retenue = ok2; });
    const id4 = await p.evaluate(() => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
      const col = g.columns.filter((c) => c.dataIndex === 'intQUANTITY')[0]; const cell = g.getView().getCell(g.getStore().getAt(0), col);
      cell.dom.id = 'e2e-qd4'; return cell.dom.id; });
    await p.click('#' + id4);
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('2', { delay: 40 });
    await p.keyboard.press('Enter');
    await partie4;
    await accueil();
    await L.nouvelleVente(p);
    await L.taperArticle(p, L.cip(p1));
    const vente5 = await L.venteCourante(p);
    L.noterVente(vente5);
    const reponse4 = p.waitForResponse((r) => /vente\/update\/item\/vno/.test(r.url()), { timeout: 30000 });
    relacher();
    await reponse4;
    await p.waitForTimeout(2500);
    await p.unroute('**/api/v1/vente/update/item/vno');
    const courante = await L.venteCourante(p);
    ok('Cas 4, réponse tardive de la vente quittée : la nouvelle vente reste la vente courante', courante === vente5, JSON.stringify({ courante, vente4, vente5 }));
    await L.taperArticle(p, L.cip(p2));
    const repartition = q("SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + vente4 + "'), '/',"
      + " (SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + vente5 + "'), '/',"
      + " (SELECT GROUP_CONCAT(int_QUANTITY) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + vente4 + "'))");
    ok('Cas 4 : l\'article suivant va dans la nouvelle vente (ancienne : 1 ligne, quantité 2 ; nouvelle : 2 lignes)', repartition === '1/2/2', repartition);
    const grilleNouvelle = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0].getStore().getTotalCount());
    ok('Cas 4 : la grille montre la nouvelle vente (2 lignes), sans erreur JavaScript', grilleNouvelle === 2 && err.length === erreurs3, grilleNouvelle + ' ' + err.slice(erreurs3).join(' | '));

    /* 5. retour de Codex (2e passage) : « Attente » dans la meme vue, puis reponse tardive de la vente mise en attente */
    const erreurs4 = err.length;
    await L.nouvelleVente(p);
    await L.taperArticle(p, L.cip(p3));
    const vente6 = await L.venteCourante(p);
    L.noterVente(vente6);
    await retenir('**/api/v1/vente/update/item/vno');
    const partie5 = new Promise((ok2) => { retenue = ok2; });
    const id5 = await p.evaluate(() => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
      const col = g.columns.filter((c) => c.dataIndex === 'intQUANTITY')[0]; const cell = g.getView().getCell(g.getStore().getAt(0), col);
      cell.dom.id = 'e2e-qd5'; return cell.dom.id; });
    await p.click('#' + id5);
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('2', { delay: 40 });
    await p.keyboard.press('Enter');
    await partie5;
    const vueAvant = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager')[0].id);
    await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnStandBy');
    await p.waitForTimeout(2500);
    if (await vues.texteMessage(p)) { await vues.repondre(p, 'yes').catch(() => vues.repondre(p, 'ok').catch(() => {})); }
    await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('doventemanager')[0]; return !!c; }, null, { timeout: 10000 });
    const apresAttente = await L.venteCourante(p);
    const vueApres = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager')[0].id);
    const reponse5 = p.waitForResponse((r) => /vente\/update\/item\/vno/.test(r.url()), { timeout: 30000 });
    relacher();
    await reponse5;
    await p.waitForTimeout(2500);
    await p.unroute('**/api/v1/vente/update/item/vno');
    const courante5 = await L.venteCourante(p);
    const grille5 = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0].getStore().getCount());
    ok('Cas 5, préalable : « Attente » dans la même vue, plus de vente courante', apresAttente === null && vueAvant === vueApres, JSON.stringify({ apresAttente, vueAvant, vueApres }));
    ok('Cas 5 : la réponse tardive ne remet pas la vente mise en attente à l\'écran (aucune vente courante, grille vide)', courante5 === null && grille5 === 0, JSON.stringify({ courante5, grille5, vente6 }));
    const qte5 = q("SELECT GROUP_CONCAT(int_QUANTITY) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + vente6 + "'");
    ok('Cas 5 : la modification est enregistrée (quantité 2 en base), sans erreur JavaScript', qte5 === '2' && err.length === erreurs4, qte5 + ' ' + err.slice(erreurs4).join(' | '));

    /* bilan */
    const statut = q("SELECT GROUP_CONCAT(str_STATUT) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('" + [vente, vente2, vente3, vente4, vente5, vente6].join("', '") + "')");
    ok('Bilan : les six ventes restent en cours (non clôturées), stocks inchangés', !/is_Closed/.test(statut) && stocks() === stocksAvant, statut + ' ' + stocksAvant + ' -> ' + stocks());
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
