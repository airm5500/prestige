/* RETOURS FOURNISSEUR : BOUTONS DE LA BARRE VISIBLES EN ENTIER, SANS DEFILEMENT HORIZONTAL (retour du 04/12/2026).
 *
 * Constat : dans le menu « Retours fournisseur », le bouton « Imprimer » etait tronque et cache a droite de la barre ;
 * l'utilisateur ne veut pas de defilement horizontal.
 * Attendu, aux tailles 1280x600, 1366x768 et 1920x1080, sur l'onglet de la liste et sur l'onglet du tableau :
 *  - chaque bouton et chaque champ de la barre est entierement dans la largeur de l'ecran, texte non coupe ;
 *  - aucun defilement horizontal (page, ecran, barre) ;
 *  - les boutons restent utilisables : « Imprimer » de la liste demande le PDF de la liste (rapprochement : memes
 *    criteres que les filtres de la barre), « rechercher » recharge la liste.
 * Vrai chemin (admin) : menu de navigation, entree des retours fournisseur, onglets par clic. Lecture seule.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }

/* mesure des elements visibles d'une barre : dans l'ecran, non coupes, sans defilement */
const mesurer = (p, requete) => p.evaluate((rq) => {
  const vw = document.documentElement.clientWidth;
  const out = { coupes: [], hors: [], barres: [], pageDefile: document.documentElement.scrollWidth > vw + 1 };
  Ext.ComponentQuery.query(rq).filter((t) => t.isVisible(true)).forEach((t) => {
    const te = t.getEl().dom, tr = te.getBoundingClientRect();
    if (te.scrollWidth > te.clientWidth + 1) { out.barres.push((t.itemId || t.id) + ' ' + te.scrollWidth + '>' + te.clientWidth); }
    const tgt = t.layout && t.layout.innerCt ? t.layout.innerCt.dom.getBoundingClientRect() : tr;
    t.items.each((c) => {
      if (!c.isVisible || !c.getEl() || c.isXType('tbseparator') || c.isXType('tbfill') || c.isXType('tbspacer') || c.isXType('tbitem') && !c.isXType('button') && !c.isXType('field')) { return; }
      if (c.hidden) { return; }
      const r = c.getEl().dom.getBoundingClientRect();
      const nom = c.text || c.emptyText || c.fieldLabel || c.itemId || c.id;
      if (r.width < 4 || r.right > Math.min(vw, tr.right) + 1 || r.left < tr.left - 1 || r.right > tgt.right + 1 && c.isXType('button')) {
        out.hors.push(nom + ' ' + Math.round(r.left) + '-' + Math.round(r.right) + ' / barre ' + Math.round(tr.left) + '-' + Math.round(tr.right));
        return;
      }
      if (c.isXType('button') && c.btnInnerEl) {
        const d = c.btnInnerEl.dom;
        if (d.scrollWidth > d.clientWidth + 1) { out.coupes.push(nom + ' ' + d.scrollWidth + '>' + d.clientWidth); }
      }
      if (c.isXType('field') && c.inputEl && c.inputEl.dom.clientWidth < 40) { out.coupes.push(nom + ' champ ' + c.inputEl.dom.clientWidth + ' px'); }
    });
  });
  return out;
}, requete);

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  try {
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h } });
      const p = await ctx.newPage();
      const erreurs = [];
      p.on('pageerror', (e) => erreurs.push(e.message));
      p.on('dialog', (d) => { erreurs.push('dialogue ' + d.message()); d.dismiss().catch(() => {}); });
      await connexion(p, ENV_E2E.LOGIN, 'e2etest');
      const lib = await p.evaluate(() => {
        let t = null;
        Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
          if (!t && n.isLeaf() && /retour/i.test(n.get('text')) && /fourn/i.test(n.get('text'))) { t = [n.parentNode.get('text'), n.get('text')]; }
        });
        return t;
      });
      if (!lib) { throw new Error('menu des retours fournisseur absent'); }
      await ouvrirMenu(p, lib[0], lib[1]);
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      await p.waitForTimeout(1500);

      const m1 = await mesurer(p, 'retourfrsmanager toolbar[dock=top]');
      ok(`${w}x${h}, liste : boutons et champs de la barre entiers, dans l'écran`, m1.hors.length === 0 && m1.coupes.length === 0, JSON.stringify(m1));
      ok(`${w}x${h}, liste : aucun défilement horizontal`, !m1.pageDefile && m1.barres.length === 0, JSON.stringify({ page: m1.pageDefile, barres: m1.barres }));

      /* Imprimer de la liste : le PDF part avec les criteres des filtres */
      const imp = await p.evaluate(() => { const bt = Ext.ComponentQuery.query('retourfrsmanager button[text=Imprimer]')[0]; const r = bt.getEl().dom.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, dans: r.right <= document.documentElement.clientWidth }; });
      if (imp.dans) {
        const ouvert = ctx.waitForEvent('page', { timeout: 15000 }).catch(() => null);
        const req = ctx.waitForEvent('request', { predicate: (r) => /DataReportingServlet.*mode=RETOUR_FOURNISSEUR/.test(r.url()), timeout: 15000 }).catch(() => null);
        await p.mouse.click(imp.x, imp.y);
        const [nv, rq] = await Promise.all([ouvert, req]);
        const url = rq ? rq.url() : '';
        const deb = await p.evaluate(() => Ext.getCmp('datedebut').getSubmitValue());
        ok(`${w}x${h}, liste : « Imprimer » demande le PDF de la liste avec la période des filtres`, url !== '' && url.indexOf(deb) >= 0, url);
        if (nv) { await nv.close().catch(() => {}); }
      } else {
        ok(`${w}x${h}, liste : « Imprimer » cliquable`, false, 'hors de l\'écran');
      }
      /* rechercher recharge la liste */
      const rech = p.waitForResponse((r) => /retour/i.test(r.url()) && r.request().method() === 'GET', { timeout: 15000 }).catch(() => null);
      await p.evaluate(() => Ext.ComponentQuery.query('retourfrsmanager button[text=rechercher]')[0].getEl().dom.scrollIntoView());
      await p.locator('#' + await p.evaluate(() => Ext.ComponentQuery.query('retourfrsmanager button[text=rechercher]')[0].getEl().dom.id)).click();
      ok(`${w}x${h}, liste : « rechercher » recharge la liste`, !!(await rech));

      /* onglet du tableau */
      const ong = await p.evaluate(() => { const o = Ext.ComponentQuery.query('retoursfournisseur toolbar#ongletsRf button').filter((x) => !x.pressed)[0]; return o ? o.getEl().dom.id : null; });
      if (ong) {
        await p.locator('#' + ong).click();
        await p.waitForFunction(() => { const t = Ext.ComponentQuery.query('#tableauRetours')[0]; return t && t.isVisible(true); }, null, { timeout: 30000 });
        await p.waitForTimeout(2500);
        const m2 = await mesurer(p, '#tableauRetours toolbar[dock=top]');
        ok(`${w}x${h}, tableau : boutons et champs de la barre entiers, dans l'écran`, m2.hors.length === 0 && m2.coupes.length === 0, JSON.stringify(m2));
        ok(`${w}x${h}, tableau : aucun défilement horizontal`, !m2.pageDefile && m2.barres.length === 0, JSON.stringify({ page: m2.pageDefile, barres: m2.barres }));
      }
      ok(`${w}x${h} : aucune erreur JavaScript, aucune fenêtre du navigateur`, erreurs.length === 0, erreurs.join(' | '));
      await ctx.close();
    }
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
  }
  const n = res.filter((r) => r.c).length;
  console.log('===== ' + n + '/' + res.length + (n === res.length ? ' PASS' : ' ECHEC') + ' =====');
  process.exit(n === res.length ? 0 : 1);
})();
