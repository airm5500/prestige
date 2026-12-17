/* DEMANDE DU 16/12 : ERGONOMIE DE L'ECRAN COMPLET « Vente terminées » avec la nouvelle icone « Annuler à la date de la
 * vente » (13e emplacement de la colonne d'actions, 424 px), a 1280 × 600, 1366 × 768 et 1920 × 1080.
 * Le compte d'essai recoit le droit P_BT_ANNULER_VENTE_DATEE le temps du test. Aucune vente n'est annulee : le menu est
 * ouvert puis ferme par Echap.
 * Pour chaque resolution, comme l'utilisateur : menu SERVICE CLIENT > Vente terminées, periode = J-2 (jour de ventes
 * reelles de la base, plusieurs pages), Entree ;
 *  - l'icone est affichee sur les lignes de J-2, entiere, atteinte par la souris (au besoin apres defilement horizontal
 *    de la grille, comme le ferait l'utilisateur) ; les autres icones de la colonne aussi ;
 *  - clic sur l'icone : menu des motifs et avis entierement dans l'ecran ; Echap le ferme sans rien annuler ;
 *  - molette jusqu'a la derniere ligne de la page, visible et entiere ;
 *  - « page suivante » puis « page précédente » visibles, non recouverts, et qui changent de page.
 * Lancement : node src/test/e2e/vente/test-annulation-datee-ergonomie-1612.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec, ADMIN } = C;

const d = new Date(); d.setDate(d.getDate() - 2);
const J2 = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
const DROIT = 'P_BT_ANNULER_VENTE_DATEE';
const INFOBULLE = 'Annuler à la date de la vente';

(async () => {
  const droitId = q(`SELECT IFNULL(MAX(lg_PRIVELEGE_ID), '') FROM t_privilege WHERE str_NAME = '${DROIT}'`);
  const ajoutes = [];
  /* Codex 17/12 : droit retire meme si le test s'arrete avant son bloc protege (connexion en echec, exception) */
  process.on('exit', () => { if (ajoutes.length) { try { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('${ajoutes.join("','")}')`); } catch (e) { /* deja retire */ } } });
  for (const r of q(`SELECT GROUP_CONCAT(lg_ROLE_ID) FROM t_role_user WHERE lg_USER_ID = '${ADMIN}'`).split(',').filter(Boolean)) {
    if (droitId && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '${r}' AND lg_PRIVILEGE_ID = '${droitId}'`) === '0') {
      const id = 'ZZAUDIT-E-' + Date.now() + '-' + r.slice(0, 8);
      exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('${id}', '${r}', '${droitId}', NOW(), NOW())`);
      ajoutes.push(id);
    }
  }
  const annulees0 = q('SELECT COUNT(*) FROM t_annulation_datee');
  const sess = await C.connecter();
  const { p } = sess;
  const attendre = () => p.waitForFunction(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 90000 });
  const etat = () => p.evaluate(() => {
    const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0], v = g.getView(), s = g.getStore(), pt = g.down('pagingtoolbar');
    const nodes = v.getNodes(), dern = nodes[nodes.length - 1], rv = v.getEl().dom.getBoundingClientRect(), rd = dern ? dern.getBoundingClientRect() : null;
    const bouton = (id) => { const b = pt.down('#' + id), r = b.getEl().dom.getBoundingClientRect(), cible = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { id: b.getId(), visible: r.width > 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, atteint: !!cible && b.getEl().dom.contains(cible), actif: !b.disabled }; };
    return { page: s.currentPage, total: s.getTotalCount(), lignes: nodes.length, ids: s.getRange().map((r) => r.get('lgPREENREGISTREMENTID')),
      derniereVisible: !!rd && rd.height > 0 && rd.top >= rv.top - 1 && rd.bottom <= rv.bottom + 1 && rd.bottom <= window.innerHeight,
      vue: { haut: Math.round(rv.top), bas: Math.round(rv.bottom), gauche: Math.round(rv.left), droite: Math.round(rv.right) },
      defilementHorizontal: v.getEl().dom.scrollWidth > v.getEl().dom.clientWidth + 1,
      suivant: bouton('next'), precedent: bouton('prev') };
  });
  /* icone d'une ligne : amenee a l'ecran (defilement horizontal de la grille, comme la barre de defilement), puis atteinte ? */
  const icone = (rang) => p.evaluate(([i, info]) => {
    const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0], n = g.getView().getNodes()[i];
    const img = n ? Array.from(n.querySelectorAll('img[data-qtip="' + info + '"]')).find((x) => x.offsetWidth > 0) : null;
    if (!img) { return null; }
    img.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = img.getBoundingClientRect(), c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const toutes = Array.from(img.parentNode.querySelectorAll('img')).filter((x) => x.offsetWidth > 0).map((x) => { const q = x.getBoundingClientRect(); return q.right <= window.innerWidth && q.left >= 0; });
    return { entiere: r.width >= 14 && r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight, atteinte: c === img,
      toutesDansEcran: toutes.every(Boolean), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  }, [rang, INFOBULLE]);
  try {
    ok('Précondition : droit dédié déclaré en base', !!droitId);
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(600);
      await V.ouvrirMenu(p, 'SERVICE CLIENT', 'Vente terminées');
      await attendre();
      await p.waitForTimeout(1200);
      await V.saisirPeriode(p, 'ventemanager #dtEnd', J2, J2);
      await V.cliquer(p, 'ventemanager #query');
      await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.keyboard.press('Enter');
      await p.waitForTimeout(800); await attendre(); await p.waitForTimeout(1200);
      const e0 = await etat();
      ok(`${l}×${h} : ventes de J-2 affichées sur plusieurs pages`, e0.lignes > 0 && e0.total > e0.lignes, JSON.stringify({ total: e0.total, lignes: e0.lignes }));
      const rang = await p.evaluate((info) => { const n = Ext.ComponentQuery.query('ventemanager gridpanel')[0].getView().getNodes();
        return n.findIndex((x) => Array.from(x.querySelectorAll('img[data-qtip="' + info + '"]')).some((i) => i.offsetWidth > 0)); }, INFOBULLE);
      const ic = rang >= 0 ? await icone(rang) : null;
      ok(`${l}×${h} : icône « ${INFOBULLE} » affichée, entière et atteinte par la souris`, !!ic && ic.entiere && ic.atteinte, JSON.stringify(ic) + (e0.defilementHorizontal ? ' (défilement horizontal)' : ''));
      ok(`${l}×${h} : toutes les icônes de la ligne dans l'écran`, !!ic && ic.toutesDansEcran, JSON.stringify(ic));
      if (ic && ic.atteinte) {
        await p.mouse.click(ic.x, ic.y);
        const menu = p.locator('.prestige-motif-vente').filter({ visible: true }).first();
        await menu.waitFor({ timeout: 10000 }).catch(() => {});
        const r = await menu.boundingBox().catch(() => null);
        const avis = await p.locator('.prestige-motif-vente .prestige-motif-avis').filter({ visible: true }).count();
        ok(`${l}×${h} : menu des motifs et avis entièrement dans l'écran`, !!r && avis === 1 && r.x >= 0 && r.y >= 0 && r.x + r.width <= l && r.y + r.height <= h, JSON.stringify(r));
        await p.keyboard.press('Escape');
        await p.waitForTimeout(500);
        ok(`${l}×${h} : Échap ferme le menu, rien n'est annulé`, await p.locator('.prestige-motif-vente').filter({ visible: true }).count() === 0
          && q('SELECT COUNT(*) FROM t_annulation_datee') === annulees0);
      }
      await p.evaluate(() => { const v = Ext.ComponentQuery.query('ventemanager gridpanel')[0].getView().getEl().dom; v.scrollLeft = 0; });
      const vue = (await etat()).vue;
      await p.mouse.move(Math.round((vue.gauche + vue.droite) / 2), Math.round((vue.haut + Math.min(vue.bas, h)) / 2));
      for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(150); }
      await p.waitForTimeout(400);
      const e1 = await etat();
      ok(`${l}×${h} : molette : dernière ligne de la page visible et entière`, e1.derniereVisible, JSON.stringify(e1.vue));
      ok(`${l}×${h} : « page suivante » visible et non recouvert`, e1.suivant.visible && e1.suivant.atteint && e1.suivant.actif, JSON.stringify(e1.suivant));
      if (e1.suivant.atteint) { await p.click('#' + e1.suivant.id); await p.waitForTimeout(300); await attendre(); await p.waitForTimeout(600); }
      const e2 = await etat();
      ok(`${l}×${h} : « page suivante » : page 2, autres ventes`, e2.page === 2 && e2.ids.every((x) => !e1.ids.includes(x)), e2.page);
      if (e2.precedent.atteint) { await p.click('#' + e2.precedent.id); await p.waitForTimeout(300); await attendre(); await p.waitForTimeout(600); }
      const e3 = await etat();
      ok(`${l}×${h} : « page précédente » visible, non recouvert, revient à la page 1`, e2.precedent.visible && e2.precedent.atteint && e3.page === 1, JSON.stringify(e2.precedent));
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    if (ajoutes.length) { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('${ajoutes.join("','")}')`); }
    ok('Rien d\'annulé par le test d\'ergonomie', q('SELECT COUNT(*) FROM t_annulation_datee') === annulees0);
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
