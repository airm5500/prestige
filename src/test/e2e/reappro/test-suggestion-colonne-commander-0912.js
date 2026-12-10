/* SUPPORT DU 09/12 (RETOUR DE CODEX, POINT 9) : LA COLONNE « COMMANDER » DE LA LISTE DES SUGGESTIONS S'AFFICHE-T-ELLE
 * PAR LE MENU DES COLONNES ?
 *
 * Demande du 28/10 : le bouton « Commander » de chaque ligne est cache par defaut, et « reste affichable par le menu
 * des colonnes ». Codex n'a pas reussi a l'afficher ainsi. Parcours de l'utilisateur, a 1280 x 600 : liste des
 * suggestions, menu de l'en-tete « DATE », sous-menu « Colonnes », case « Commander » ; la colonne apparait, et sur
 * la premiere ligne l'icone est visible et recoit le clic (elle n'est PAS cliquee : ce serait commander).
 * Lecture seule : rien n'est ecrit en base.
 * Lancement seul : node src/test/e2e/reappro/test-suggestion-colonne-commander-0912.js
 */
const L = require('../ligne-comptant/commun');
const { A, ok } = L;

(async () => {
  let sess = null;
  try {
    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const etat = () => p.evaluate(() => { const c = Ext.ComponentQuery.query('i_sugg_manager #colCommanderLigne')[0]; return { cache: c.isHidden(), lignes: c.up('grid').getStore().getCount() }; });
    const avant = await etat();
    ok('Au départ, la colonne « Commander » est cachée (demande du 28/10)', avant.cache === true, JSON.stringify(avant));

    /* geste de l'utilisateur : survol de l'en-tete DATE, flèche du menu, « Colonnes », « Commander » */
    const entete = p.locator('.x-column-header').filter({ hasText: /^DATE$/ }).filter({ visible: true }).first();
    await entete.hover();
    await p.waitForTimeout(300);
    await entete.locator('.x-column-header-trigger').click({ timeout: 5000 });
    await p.waitForTimeout(500);
    const colonnes = p.locator('.x-menu-item').filter({ hasText: /^Colonnes$|^Columns$/ }).filter({ visible: true }).first();
    const menuColonnes = await colonnes.count() > 0;
    ok('Le menu de l\'en-tête propose « Colonnes »', menuColonnes,
      (await p.locator('.x-menu-item').filter({ visible: true }).allTextContents()).join(' | '));
    if (menuColonnes) {
      await colonnes.hover();
      await p.waitForTimeout(600);
      const caseCommander = p.locator('.x-menu-item').filter({ hasText: /^Commander$/ }).filter({ visible: true }).first();
      ok('Le sous-menu « Colonnes » propose « Commander »', await caseCommander.count() > 0,
        (await p.locator('.x-menu-item').filter({ visible: true }).allTextContents()).join(' | '));
      if (await caseCommander.count() > 0) {
        await caseCommander.click();
        await p.waitForTimeout(600);
        await p.keyboard.press('Escape');
        await p.waitForTimeout(300);
      }
    }
    const apres = await etat();
    ok('Après la case « Commander », la colonne est affichée', apres.cache === false, JSON.stringify(apres));
    if (apres.lignes > 0 && apres.cache === false) {
      const icone = await p.evaluate(() => {
        const g = Ext.ComponentQuery.query('i_sugg_manager')[0];
        /* les icones sont redessinees par le style de Prestige (classe act-*, image vide) : on prend l'icone de la
           premiere ligne placee sous l'en-tete « Commander » */
        const col = g.down('#colCommanderLigne');
        const h = col.getEl().dom.getBoundingClientRect();
        const row = g.getView().getEl().dom.querySelector('.x-grid-row');
        const el = row ? Array.from(row.querySelectorAll('img.x-action-col-icon')).find((i) => { const b = i.getBoundingClientRect(); const cx = b.left + b.width / 2; return cx >= h.left && cx <= h.right; }) : null;
        if (!el) { return { trouvee: false, entete: [h.left, h.right] }; }
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        return { trouvee: true, classe: el.className, infobulle: el.getAttribute('data-qtip'), visible: r.width > 0 && y > 0 && y < window.innerHeight && x > 0 && x < window.innerWidth, recoit: document.elementFromPoint(x, y) === el };
      });
      ok('Première ligne : l\'icône « Commander » est visible et reçoit le clic (non cliquée)', icone.trouvee && icone.visible && icone.recoit, JSON.stringify(icone));
    } else {
      ok('Au moins une suggestion dans la liste pour vérifier l\'icône', apres.lignes > 0, apres.lignes + ' ligne(s)');
    }
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
