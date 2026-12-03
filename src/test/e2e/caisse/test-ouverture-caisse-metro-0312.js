/* RETOUR DU 03/12, POINT 3 : « Ouverture de Caisse » ouverte depuis le metro (tuiles du tableau de bord).
 * Constat : l'ecran (largeur 420 dans sa classe) etait centre puis etire a toute la largeur du panneau par la veille de
 * geometrie (resources/js/veille-geometrie.js) : bord gauche au milieu, bord droit hors de l'ecran, bouton « Ouvrir
 * caisse » hors de vue (mesure au WAR du 03/12 a 1366 x 768 : 1 319 px de large a partir de x = 490).
 *
 * Par l'ecran, a 1280 x 600, 1366 x 768 et 1920 x 1080 :
 *  - le metro est affiche ; la tuile « Ouverture de Caisse » est cliquee (le compte d'essai a le menu de remplacement
 *    « Ouverture / cloture de caisse », qui masque l'ancien : la tuile manque alors, et l'ecran est ouvert par la
 *    fonction que la tuile appelle, getSousMenuView, depuis le metro affiche - c'est le meme chemin) ;
 *  - l'ecran garde sa largeur (420), tient entier dans le panneau central ; le bouton « Ouvrir caisse » est visible et
 *    c'est lui qui recoit le clic en son centre ;
 *  - non-regression : un ecran en pourcentage (Gerer vente) prend toujours au moins 90 % du panneau.
 * Bilan : le test n'ouvre pas la caisse ; aucun resume ni mouvement de caisse n'est ecrit. La caisse ouverte du compte
 * d'essai est mise de cote le temps du test (pour que le bouton s'affiche), puis rendue.
 * Lancement seul : node src/test/e2e/caisse/test-ouverture-caisse-metro-0312.js
 * (E2E_SOURCES=<src/main/webapp> pour jouer les scripts d'une copie de travail sans redeployer : voir outils/poste.js)
 */
const C = require('../audits/commun');
const { ok, q } = C;
const ENV_E2E = require('../outils/poste');

const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const deCote = q("SELECT IFNULL(GROUP_CONCAT(ld_CAISSE_ID), '') FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "' AND str_STATUT = 'is_Using'").split(',').filter(Boolean);
const rendre = () => { if (deCote.length) { q("UPDATE t_resume_caisse SET str_STATUT = 'is_Using' WHERE ld_CAISSE_ID IN ('" + deCote.join("','") + "')"); } };

const mesurer = (p) => p.evaluate(() => {
  const v = Ext.getCmp('ouverturecaissemangerID'), corps = Ext.getCmp('content-panel').body.dom.getBoundingClientRect();
  const r = v.getEl().dom.getBoundingClientRect(), b = Ext.getCmp('btnValidate'), rb = b && b.isVisible(true) ? b.getEl().dom.getBoundingClientRect() : null;
  const cible = rb ? document.elementFromPoint(rb.left + rb.width / 2, rb.top + rb.height / 2) : null;
  return { largeur: Math.round(r.width), gauche: Math.round(r.left), droite: Math.round(r.right), bas: Math.round(r.bottom),
    corps: [Math.round(corps.left), Math.round(corps.top), Math.round(corps.right), Math.round(corps.bottom)],
    bouton: rb ? [Math.round(rb.left), Math.round(rb.top), Math.round(rb.right), Math.round(rb.bottom)] : null,
    clic: !!(cible && b.getEl().dom.contains(cible)) };
});

(async () => {
  if (deCote.length) { q("UPDATE t_resume_caisse SET str_STATUT = 'E2E0312' WHERE ld_CAISSE_ID IN ('" + deCote.join("','") + "')"); }
  let sess = null;
  const erreurs = [];
  try {
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      if (sess) { erreurs.push(...sess.erreurs); await sess.b.close().catch(() => {}); }
      sess = await C.connecter();
      const p = sess.p, t = l + '×' + h + ' : ';
      await p.setViewportSize({ width: l, height: h });
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('mainmenumanager', '', ''));
      await p.waitForSelector('.prestige-metro .mt-tuile', { timeout: 30000 });
      await p.waitForTimeout(1200);
      const tuile = p.locator('.mt-tuile[data-composant="ouverturecaissemanger"]');
      if (await tuile.count()) {
        await tuile.first().click();
      } else {
        await p.evaluate(() => getSousMenuView('ouverturecaissemanger', 'Ouverture de Caisse'));
      }
      await p.waitForFunction(() => { const v = Ext.getCmp('ouverturecaissemangerID'); return v && v.isVisible(true); }, null, { timeout: 30000 });
      await p.waitForFunction(() => { const b = Ext.getCmp('btnValidate'); return b && b.isVisible(true); }, null, { timeout: 15000 }).catch(() => {});
      /* la veille de geometrie agit 600 ms apres l'ouverture, puis apres chaque echange avec le serveur */
      await p.waitForTimeout(2500);
      const m = await mesurer(p);
      ok(t + 'l\'écran garde sa largeur (420) et tient dans le panneau central', m.largeur <= 440 && m.gauche >= m.corps[0] && m.droite <= m.corps[2] && m.bas <= m.corps[3], JSON.stringify(m));
      ok(t + 'bouton « Ouvrir caisse » visible, dans le panneau, et c\'est lui qui reçoit le clic', !!m.bouton && m.bouton[2] <= m.corps[2] && m.bouton[3] <= m.corps[3] && m.clic, JSON.stringify(m));
      /* redimensionnement : la veille se reveille, l'ecran ne doit toujours pas s'etirer */
      await p.setViewportSize({ width: l - 60, height: h });
      await p.waitForTimeout(1500);
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(1500);
      const m2 = await mesurer(p);
      ok(t + 'après redimensionnement de la fenêtre : toujours 420 et dans le panneau', m2.largeur <= 440 && m2.droite <= m2.corps[2], JSON.stringify(m2));
      /* non-regression : un ecran en pourcentage se recale toujours */
      await p.evaluate(() => getSousMenuView('ventemanager', 'Gerer vente'));
      await p.waitForTimeout(3000);
      const v = await p.evaluate(() => { const cp = Ext.getCmp('content-panel'), e = cp.items.getAt(0); return { xtype: e.xtype, largeur: e.getWidth(), corps: cp.body.getWidth(true) }; });
      ok(t + 'écran en pourcentage (' + v.xtype + ') : au moins 90 % du panneau', v.largeur >= v.corps * 0.9, JSON.stringify(v));
    }
    const resumes = q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + DEBUT + "'");
    const mvts = q("SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + DEBUT + "'");
    ok('Bilan : aucun résumé ni mouvement de caisse écrit', resumes === '0' && mvts === '0', 'resumes ' + resumes + ', mouvements ' + mvts);
    ok('Aucune erreur JavaScript', erreurs.length === 0 && sess.erreurs.length === 0, erreurs.concat(sess.erreurs).join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    rendre();
    ok('Caisse du compte d\'essai rendue', q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "' AND str_STATUT = 'is_Using'") === String(deCote.length));
    process.exit(C.bilan() ? 1 : 0);
  }
})();
