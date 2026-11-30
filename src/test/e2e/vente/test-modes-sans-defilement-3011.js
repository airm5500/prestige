/* ECRAN DE VENTE : FENETRES DU PAIEMENT EN DEUX MODES SANS DEFILEMENT (retour du 30/11).
 * « ecran vente, affichage mobile money je ne veux pas de scroll ; exemple : association de 2 modes je selectionne le
 * premier ensuite, la deuxieme liste s'affiche sans le premier selectionne je ne veux pas de scroll sur cette vue ».
 * Constat (1280×600 et 1366×768) : la liste « Ajoutez un autre mode de reglement » a une hauteur fixe (350 px) et
 * defile des qu'elle a plus de 6 modes ; la fenetre « Ajouter un client a la vente » avec la selection rapide mobile
 * money coupe sa barre de recherche (bouton « Nouveau » hors de la fenetre, barre a defilement horizontal).
 *
 * Par l'ecran, a 1280×600 puis 1366×768, vente au comptant d'un article :
 *  1. especes sous le net, Entree, « associer un autre mode » : Oui -> liste de tous les modes sauf especes : aucune
 *     barre de defilement, toutes les lignes visibles, fenetre dans l'ecran ; choix de WAVE : la part WAVE s'affiche ;
 *  2. nouvelle vente, mode ORANGE -> fenetre client avec la selection rapide : rien ne defile ni n'est coupe ; tuile
 *     ORANGE : client attache ; « Associer un autre paiement mobile » -> liste des modes mobiles sans ORANGE : aucune
 *     barre de defilement.
 * Ventes d'essai retirees a la fin (audits/commun.js). Lancement seul : node src/test/e2e/vente/test-modes-sans-defilement-3011.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const vues = require('../outils/vues');
const { ok, q } = C;

/* fenetres visibles (hors messages) : position, et tout element qui defile ou deborde */
const mesure = (p) => p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && !w.isXType('messagebox')).map((w) => {
  const r = w.getEl().dom.getBoundingClientRect(), defile = [];
  w.getEl().dom.querySelectorAll('*').forEach((e) => {
    const s = getComputedStyle(e);
    if ((e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(s.overflowY)) || (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(s.overflowX))) {
      defile.push((e.id || e.className) + ' ' + e.scrollWidth + 'x' + e.scrollHeight + '/' + e.clientWidth + 'x' + e.clientHeight);
    }
  });
  const coupes = Array.from(w.getEl().dom.querySelectorAll('.x-btn')).filter((b) => b.offsetParent !== null).filter((b) => {
    const x = b.getBoundingClientRect(); return x.right > r.right + 1 || x.left < r.left - 1;
  }).map((b) => b.textContent.trim());
  const g = w.down('gridpanel');
  return { x: w.xtype, haut: Math.round(r.top), bas: Math.round(r.bottom), ecran: window.innerHeight, defile, coupes,
    lignes: g ? g.getStore().getRange().map((x) => x.get('libelle') || x.get('strFIRSTNAME') || '') : [] };
}));

(async () => {
  C.ouvrirCaisse();
  const P = C.produit(9, 300);
  P.cip = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + P.id + "'");
  /* une session par parcours : une vente en cours ne se quitte que par la fenetre d'abandon */
  let sess = null, p = null;
  const erreurs = [];
  const session = async (l, h) => {
    if (sess) { erreurs.push(...sess.erreurs); await sess.b.close().catch(() => {}); }
    sess = await C.connecter();
    p = sess.p;
    p.on('pageerror', (x) => console.log('ERREUR JS  ' + String(x.stack).split(/\r?\n/).slice(0, 6).join(' / ')));
    await p.setViewportSize({ width: l, height: h });
    await p.waitForTimeout(600);
  };
  const nouvelle = async () => {
    await L.nouvelleVente(p);
    await L.taperArticle(p, P.cip);
    const v = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').getCurrent(); return c && c.lgPREENREGISTREMENTID; });
    if (v) { C.etat.ventes.push(v); }
    return v;
  };
  try {
    for (const [l, h] of [[1280, 600], [1366, 768]]) {
      await session(l, h);
      const t = l + '×' + h + ' : ';
      /* modes proposes par le serveur (tous sauf especes) : la liste doit tous les montrer */
      const modes = await p.evaluate(() => fetch('../api/v1/type-reglements/list/sans-espece?limit=100').then((r) => r.json()).then((j) => (j.data || []).length));

      /* 1. especes + autre mode */
      await nouvelle();
      const net = await p.evaluate(() => Number(testextjs.app.getController('VenteCtr').getNetAmountToPay().montantNet));
      await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(net - 1000), { delay: 40 });
      await p.keyboard.press('Enter');
      await vues.attendreMessage(p, 'associer un autre mode', 15000);
      await vues.repondre(p, 'yes');
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid')[0]; return w && w.isVisible() && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
      await p.waitForTimeout(800);
      let m = (await mesure(p)).find((x) => x.x === 'reglementGrid');
      ok(t + 'liste « autre mode de règlement » : ' + m.lignes.length + ' modes (base : ' + modes + '), aucune barre de défilement, dans l\'écran',
        m.lignes.length === modes && m.defile.length === 0 && m.haut >= 0 && m.bas <= m.ecran, JSON.stringify(m));
      await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /^\s*\d*\s*WAVE\s*$/ }).first().click();
      await p.waitForTimeout(1500);
      if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
        m = (await mesure(p)).find((x) => x.x === 'clientLambda');
        ok(t + 'fenêtre client du second mode : rien ne défile ni n\'est coupé, dans l\'écran', m.defile.length === 0 && m.coupes.length === 0 && m.bas <= m.ecran, JSON.stringify(m));
        await p.locator('.x-window:visible .x-btn').filter({ hasText: 'WAVE' }).first().click();
        await p.waitForTimeout(1500);
      }
      const extra = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'), e = c.getMontantExtra(); return { mode: c.extraModeReglementId, visible: !!e && e.isVisible(true) }; });
      ok(t + 'WAVE choisi : la part du second mode s\'affiche', extra.mode === '10' && extra.visible, JSON.stringify(extra));

      /* 2. mobile + mobile */
      await session(l, h);
      await nouvelle();
      await vues.choisir(p, 'doventemanager #typeReglement', 'ORANGE');
      await p.waitForFunction(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible() && w.items.getCount() > 1), null, { timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(1200);
      m = (await mesure(p)).find((x) => x.x === 'clientLambda');
      ok(t + 'fenêtre client avec la sélection rapide : rien ne défile ni n\'est coupé (bouton « Nouveau » compris), dans l\'écran',
        !!m && m.defile.length === 0 && m.coupes.length === 0 && m.bas <= m.ecran, JSON.stringify(m));
      await p.locator('.x-window:visible .x-btn').filter({ hasText: 'ORANGE MONEY' }).first().click();
      await p.waitForTimeout(1200);
      await vues.cliquer(p, 'doventemanager #btnExtraMode');
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid').filter((x) => x.isVisible())[0]; return w && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
      await p.waitForTimeout(800);
      m = (await mesure(p)).find((x) => x.x === 'reglementGrid');
      ok(t + 'liste des modes mobiles : sans ORANGE, aucune barre de défilement, dans l\'écran', !m.lignes.includes('ORANGE') && m.lignes.length > 0 && m.defile.length === 0 && m.bas <= m.ecran,
        JSON.stringify(m));
      await vues.cliquer(p, 'reglementGrid{isVisible()} #btnCancelModeReglement');
      await p.waitForTimeout(600);
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0 && sess.erreurs.length === 0, erreurs.concat(sess.erreurs).join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
