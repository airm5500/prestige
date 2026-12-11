/* RETOURS DU 11/12, POINT C : en-têtes coupés de « Suivi mouvement article 2 » et « Suivi mouvement article complet ».
 *
 * Constat de l'utilisateur : « QTÉ.PÉRIMÉE », « QTÉ.DÉCON », « VERS RÉSERVE », « STOCK RAYON »… se lisent coupés
 * (« QTÉ.PÉRIMI », « VERS RÉSE », « STOCK RA »). Les libellés sont mis en majuscules et espacés par le thème, les
 * largeurs avaient été prévues pour l'écriture en minuscules.
 * Parcours : menu de navigation → écran → « rechercher » (souris), à 1280 × 600 puis à 1920 × 1080.
 * Contrôles, pour chaque colonne affichée (largeur > 0, hors colonne d'icône) :
 *  - l'en-tête tient en entier dans sa colonne (texte non coupé) ;
 *  - les valeurs des lignes affichées ne sont pas coupées ;
 *  - les en-têtes de groupe (Mouvements sortie / entrée / internes réserve) tiennent aussi ;
 *  - aucune erreur JavaScript.
 * Lecture seule : rien n'est écrit en base.
 * Lancement seul : node src/test/e2e/stock/test-suivi-mvt-entetes-1112.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok } = C;

const ECRANS = [
  { id: 'monitoringproduct', nom: 'Suivi mouvement article 2' },
  { id: 'monitoringarticlecomplet', nom: 'Suivi mouvement article complet' },
];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const sess = await C.connecter();
  const { b, p, erreurs } = sess;
  try {
    for (const taille of [{ width: 1280, height: 600 }, { width: 1920, height: 1080 }]) {
      await p.setViewportSize(taille);
      for (const e of ECRANS) {
        await p.waitForFunction((x) => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', x, true); }, e.id, { timeout: 60000 });
        const menu = await p.evaluate((x) => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', x, true); return [r.parentNode.get('text'), r.get('text')]; }, e.id);
        await V.ouvrirMenu(p, menu[0], menu[1]);
        await p.waitForFunction((x) => Ext.ComponentQuery.query(x).filter((c) => c.isVisible(true)).length, e.id, { timeout: 30000 });
        await pause(800);
        const ecran = await p.evaluate((x) => Ext.ComponentQuery.query(x).filter((c) => c.isVisible(true))[0].getId(), e.id);
        await p.locator('#' + ecran + ' .x-btn').filter({ hasText: /rechercher/i }).first().click();
        await p.waitForFunction((id) => { const g = Ext.getCmp(id).down('gridpanel'); return g && !g.getStore().isLoading(); }, ecran, { timeout: 60000 });
        await pause(1200);
        const r = await p.evaluate((id) => {
          const g = Ext.getCmp(id).down('gridpanel');
          const coupe = (c) => { const titre = c.el.down('.x-column-header-inner').dom, texte = c.el.down('.x-column-header-text').dom;
            const st = getComputedStyle(titre), place = titre.clientWidth - (parseFloat(st.paddingLeft) || 0) - (parseFloat(st.paddingRight) || 0);
            return { t: texte.innerText.trim(), texte: Math.round(texte.getBoundingClientRect().width), place: Math.round(place), coupe: texte.getBoundingClientRect().width > place + 0.5 }; };
          const feuilles = g.headerCt.getGridColumns().filter((c) => !c.hidden && c.getWidth() > 0 && c.xtype !== 'actioncolumn');
          const groupes = g.headerCt.query('gridcolumn').filter((c) => c.isGroupHeader && !c.hidden);
          const entetes = feuilles.concat(groupes).map(coupe);
          /* valeurs des lignes affichees */
          const cellules = [];
          g.getStore().getRange().slice(0, 25).forEach((rec) => { const tr = g.getView().getNode(rec); if (!tr) { return; }
            feuilles.forEach((c, i) => { const td = tr.querySelectorAll('td')[g.headerCt.getGridColumns().indexOf(c)]; const d = td && td.querySelector('.x-grid-cell-inner');
              if (d && d.scrollWidth > d.clientWidth + 1 && c.dataIndex !== 'produitName') { cellules.push(c.text + ' : ' + d.innerText); } }); });
          return { entetes, lignes: g.getStore().getCount(), cellules };
        }, ecran);
        const coupes = r.entetes.filter((x) => x.coupe);
        ok(`${e.nom} à ${taille.width} × ${taille.height} : aucun en-tête coupé (${r.entetes.length} en-têtes)`, r.entetes.length > 10 && coupes.length === 0, JSON.stringify(coupes));
        ok(`${e.nom} à ${taille.width} × ${taille.height} : ${r.lignes} lignes, aucune valeur coupée`, r.lignes > 0 && r.cellules.length === 0, r.cellules.slice(0, 5).join(' | '));
        /* fermeture de l'onglet de l'ecran */
        await p.evaluate((id) => { const c = Ext.getCmp(id); const t = c.up('tabpanel'); if (t && c.ownerCt === t) { t.remove(c); } else { c.destroy(); } }, ecran);
        await pause(300);
      }
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    process.exit(C.bilan() ? 1 : 0);
  }
})();
