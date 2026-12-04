/* Aides communes aux tests du plan du 03/12 (lot D). */
const { ouvrirMenu } = require('../outils/vues');

/* ouvre l'ecran par son menu, tel qu'il est affiche (libelles lus dans le volet : correctifs-affichage.js peut les
   renommer) ; un ecran absent du menu de l'utilisateur fait echouer le test */
async function ouvrirParMenu(p, xtype) {
  const l = await p.evaluate((x) => {
    let r = null;
    const txt = (n) => String(n.get('text') || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
    Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!r && n.get('id') === x) { r = [txt(n.parentNode), txt(n)]; } });
    return r;
  }, xtype);
  if (!l) { throw new Error('Menu absent pour ' + xtype); }
  await ouvrirMenu(p, l[0], l[1]);
  return l;
}

/* composant visible et non recouvert (c'est lui qui recoit le clic) */
function visibiliteDans(p, requete) {
  return p.evaluate((q) => {
    const c = Ext.ComponentQuery.query(q).filter((x) => x.isVisible(true))[0];
    if (!c) { return 'masqué'; }
    const b = c.getEl().dom.getBoundingClientRect();
    if (b.width < 4 || b.height < 4 || b.right > window.innerWidth + 1 || b.bottom > window.innerHeight + 1 || b.left < -1 || b.top < -1) {
      return 'hors écran ' + JSON.stringify([Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]);
    }
    const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return c.getEl().dom.contains(e) ? 'ok' : 'recouvert par ' + (e && (e.id || e.className));
  }, requete);
}

/* molette sur la grille jusqu'a la derniere ligne chargee : 'ok' si elle est entierement visible */
async function moletteJusquAuBout(p, requeteGrille) {
  const box = await p.evaluate((q) => { const v = Ext.ComponentQuery.query(q)[0].getView().getEl().dom.getBoundingClientRect(); return [v.left + v.width / 2, v.top + v.height / 2]; }, requeteGrille);
  await p.mouse.move(box[0], box[1]);
  for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 400); }
  await p.waitForTimeout(400);
  return p.evaluate((q) => {
    const g = Ext.ComponentQuery.query(q)[0], v = g.getView(), n = v.getNode(g.getStore().getCount() - 1);
    if (!n) { return 'aucune ligne'; }
    const b = n.getBoundingClientRect(), z = v.getEl().dom.getBoundingClientRect();
    return b.bottom <= z.bottom + 1 && b.top >= z.top - 1 && b.bottom <= window.innerHeight ? 'ok' : JSON.stringify([b.top, b.bottom, z.top, z.bottom]);
  }, requeteGrille);
}

module.exports = { ouvrirParMenu, visibiliteDans, moletteJusquAuBout };
