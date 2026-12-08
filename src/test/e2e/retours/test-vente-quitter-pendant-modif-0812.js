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
    const p1 = L.produitSimple(90), p2 = L.produitSimple(91), p3 = L.produitSimple(92);
    const stocks = () => q("SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '1' AND lg_FAMILLE_ID IN ('" + p1.id + "', '" + p2.id + "', '" + p3.id + "')");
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

    /* bilan */
    const statut = q("SELECT GROUP_CONCAT(str_STATUT) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('" + vente + "', '" + vente2 + "')");
    ok('Bilan : les deux ventes restent en cours (non clôturées), stocks inchangés', !/is_Closed/.test(statut) && stocks() === stocksAvant, statut + ' ' + stocksAvant + ' -> ' + stocks());
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
