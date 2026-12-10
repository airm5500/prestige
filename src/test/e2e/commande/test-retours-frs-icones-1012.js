/* RETOURS FOURNISSEURS : TOUTES LES ICONES D'ACTION VISIBLES (retours du 10/12, point 3).
 *
 * Constat de l'utilisateur (capture) : dans la liste des retours fournisseurs, la colonne d'icones apres
 * « OPEARATEUR » est coupee au bord droit ; l'icone « Imprimer » n'apparait qu'a moitie, ou pas du tout.
 *
 * Par les vues (menu du retour fournisseur, dates tapees, « rechercher » clique), a 1280 x 600, 1366 x 768 et
 * 1920 x 1080 : sur chaque ligne, chaque icone affichee (ouvrir, reponse, supprimer, imprimer) est entiere dans sa
 * cellule, dans la liste et dans l'ecran, et recoit le clic en son milieu (rien ne la recouvre) ; la liste n'a pas de
 * defilement horizontal ; toutes les colonnes gardent un libelle lisible (largeur minimale).
 * Lecture seule : aucun jeu d'essai, rien n'est ecrit (controle avant / apres).
 *   BASE=http://localhost:12080/prestige DB_TEST=moaye E2E_BASE_LIBRE=1 node src/test/e2e/commande/test-retours-frs-icones-1012.js
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q } = L;

const empreinte = () => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_retour_fournisseur), (SELECT COUNT(*) FROM t_retour_fournisseur_detail),"
  + " (SELECT IFNULL(MAX(dt_UPDATED), '-') FROM t_retour_fournisseur))");

(async () => {
  let sess = null;
  try {
    const avant = empreinte();
    const debut = q("SELECT DATE_FORMAT(IFNULL(MIN(dt_CREATED), CURDATE()), '%d/%m/%Y') FROM t_retour_fournisseur WHERE dt_CREATED >= CURDATE() - INTERVAL 60 DAY");
    sess = await A.connecter();
    const p = sess.p;
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await L.ouvrirEcran(p, 'retourfrsmanager');
    await L.visible(p, 'retourfrsmanager');
    await p.waitForTimeout(1500);
    await vues.saisir(p, 'retourfrsmanager #datedebut', debut);
    const rep = p.waitForResponse((r) => /retours-data/.test(r.url()), { timeout: 120000 });
    await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*rechercher\s*$/i }).first().click();
    await rep;
    await p.waitForTimeout(1500);
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(1500);
      const m = await p.evaluate(() => {
        const g = Ext.ComponentQuery.query('retourfrsmanager')[0], vue = g.getView().el.dom, vb = vue.getBoundingClientRect();
        const lignes = Array.from(vue.querySelectorAll('tr.x-grid-row')).filter((tr) => tr.getBoundingClientRect().bottom <= vb.bottom);
        const coupees = [], recouvertes = [];
        let icones = 0, imprimer = 0;
        lignes.forEach((tr, i) => {
          const cellule = tr.querySelector('td:last-child'), cb = cellule.getBoundingClientRect();
          Array.from(cellule.querySelectorAll('img.x-action-col-icon')).forEach((img) => {
            const cs = getComputedStyle(img);
            /* icone affichee : ni masquee, ni separateur (« - » de la colonne : image vide) */
            const vide = /(s\.gif|^data:image\/gif)/.test(img.getAttribute('src') || '') && !/act-/.test(img.className);
            if (img.classList.contains('x-hide-display') || cs.visibility === 'hidden' || cs.display === 'none' || vide) { return; }
            const r = img.getBoundingClientRect();
            icones++;
            if (/act-imprimer/.test(img.className)) { imprimer++; }
            if (r.right > cb.right + 0.5 || r.right > vb.right + 0.5 || r.right > innerWidth || r.left < cb.left - 0.5) { coupees.push(i + ':' + img.className.replace(/x-action-col-icon\s*/, '').trim() + '@' + Math.round(r.right) + '>' + Math.round(Math.min(cb.right, vb.right))); return; }
            const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (r.bottom <= innerHeight && e !== img) { recouvertes.push(i + ':' + img.className); }
          });
        });
        const cols = g.headerCt.getGridColumns().filter((c) => !c.hidden && c.text && c.text !== '&#160;' && c.xtype !== 'rownumberer');
        return { lignes: lignes.length, icones, imprimer, coupees, recouvertes, horizontal: vue.scrollWidth > vue.clientWidth + 1,
          etroites: cols.filter((c) => c.getWidth() < 60).map((c) => c.text + ':' + c.getWidth()) };
      });
      ok(`[${w}x${h}] Précondition : des retours validés à l'écran (icônes « Imprimer » présentes)`, m.lignes > 0 && m.imprimer > 0, JSON.stringify({ lignes: m.lignes, icones: m.icones, imprimer: m.imprimer }));
      ok(`[${w}x${h}] Toutes les icônes d'action entières dans leur cellule, dans la liste et dans l'écran`, m.coupees.length === 0, m.coupees.slice(0, 6).join(' ; '));
      ok(`[${w}x${h}] Chaque icône reçoit le clic en son milieu (rien ne la recouvre)`, m.recouvertes.length === 0, m.recouvertes.slice(0, 6).join(' ; '));
      ok(`[${w}x${h}] Pas de défilement horizontal, colonnes de texte d'au moins 60 px`, !m.horizontal && m.etroites.length === 0, JSON.stringify({ horizontal: m.horizontal, etroites: m.etroites }));
    }
    ok('Bilan : rien d\'écrit (retours, lignes, dates de mise à jour)', empreinte() === avant, avant + ' -> ' + empreinte());
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await Promise.race([sess.b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]); }
    process.exitCode = A.bilan() ? 1 : 0;
  }
})();
