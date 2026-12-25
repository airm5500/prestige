/* PLAN DU 24/12, POINT 5 : ETAT DE CONTROLE DES ACHATS, COLONNES DE BOUTONS SANS EN-TETE.
 * Demande : « les boutons d'actions n'ont pas besoin d'entete de colonne ».
 * Par le menu, a 1280×600, bons des 60 derniers jours (lecture seule) :
 *  - Detail, edition de controle, inventaire, avoirs : en-tete vide, icone sur la ligne, infobulle qui dit l'action ;
 *  - les autres en-tetes (donnees) sont gardes ; toutes les icones de la ligne sont visibles sans defilement ;
 *  - chaque icone garde son action : fenetre Detail, PDF de controle, bandeau d'inventaire (annule, rien n'est cree), fenetre des avoirs.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const { execFileSync } = require('child_process');
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const BOUTONS = { detailControleBon: /detail du controle/i, editionControleBon: /Édition de contrôle/, inventaireDuBon: /inventaire/i, avoirsDuBon: /avoir/i };

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    const err = []; p.on('pageerror', (e) => err.push(e.message));
    const inventaires = q('SELECT COUNT(*) FROM t_inventaire');
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'etatscontrolemanager', true); }, null, { timeout: 60000 });
    const m = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'etatscontrolemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, m[0], m[1]);
    await p.waitForFunction(() => Ext.getCmp('gridID') && Ext.getCmp('datedebut'), null, { timeout: 90000 });
    await p.evaluate(() => { Ext.getCmp('datedebut').setValue(Ext.Date.add(new Date(), Ext.Date.DAY, -60)); Ext.getCmp('datefin').setValue(new Date()); Ext.ComponentQuery.query('etatscontrolemanager')[0].onRechClick(); });
    await p.waitForFunction(() => { const s = Ext.ComponentQuery.query('etatscontrolemanager')[0].getStore(); return !s.isLoading() && s.getCount() > 0; }, null, { timeout: 90000 });
    await p.waitForTimeout(800);
    const vu = await p.evaluate(() => {
      const g = Ext.ComponentQuery.query('etatscontrolemanager')[0], nu = (t) => String(t || '').replace(/&#160;|&nbsp;|\u00a0/g, '').trim();
      const ligne = g.getView().getNode(0), cols = g.headerCt.getGridColumns().filter((c) => !c.isHidden());
      return cols.map((c, i) => { const td = ligne.querySelectorAll('td')[i], img = td.querySelector('.x-action-col-icon'), r = td.getBoundingClientRect();
        return { id: c.getItemId(), action: c.xtype === 'actioncolumn', texte: nu(c.el.dom.innerText), largeur: Math.round(r.width), droite: Math.round(r.right), bulle: img ? img.getAttribute('data-qtip') : null }; });
    });
    const actions = vu.filter((c) => c.action);
    ok('Aucune colonne de boutons n\'a d\'en-tête affiché', actions.length >= 4 && actions.every((c) => c.texte === ''), actions.map((c) => c.id + '=' + c.texte).join(', '));
    ok('Aucun des mots DETAIL, CONTR., INVENT., AVOIRS dans les en-têtes', !vu.some((c) => /^(DETAIL|CONTR\.|INVENT\.|AVOIRS)$/i.test(c.texte)), vu.map((c) => c.texte).filter(Boolean).join(' | '));
    ok('Les colonnes de données gardent leur en-tête', vu.filter((c) => !c.action && c.texte).length >= 5);
    for (const [id, re] of Object.entries(BOUTONS)) {
      const c = vu.find((x) => x.id === id);
      ok('Icône « ' + id + ' » : présente, infobulle qui dit l\'action', c && re.test(c.bulle || ''), JSON.stringify(c));
    }
    ok('Ergonomie 1280×600 : toutes les icônes de la ligne sont visibles sans défilement, 24 px au moins chacune', actions.every((c) => c.droite <= 1280 && c.largeur >= 24), actions.map((c) => c.largeur + '@' + c.droite).join(' '));
    const clic = async (id) => { const h = await p.evaluateHandle((x) => { const g = Ext.ComponentQuery.query('etatscontrolemanager')[0]; const i = g.headerCt.getGridColumns().filter((c) => !c.isHidden()).findIndex((c) => c.getItemId() === x);
      return i < 0 ? null : g.getView().getNode(0).querySelectorAll('td')[i].querySelector('.x-action-col-icon'); }, id); if (!h.asElement()) { throw new Error('icône absente : ' + id); } await h.asElement().click(); };
    await clic('detailControleBon');
    ok('Clic : fenêtre Détail du contrôle', await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#fenetreDetailControle')[0]; return w && w.isVisible(); }, null, { timeout: 20000 }).then(() => true, () => false));
    await p.keyboard.press('Escape'); await p.evaluate(() => Ext.ComponentQuery.query('#fenetreDetailControle').forEach((w) => w.close())); await p.waitForTimeout(400);
    const rep = p.context().waitForEvent('response', { predicate: (r) => /etat-control-bon\/controle\/pdf/.test(r.url()), timeout: 30000 }).catch(() => null), t0 = Date.now();
    await clic('editionControleBon');
    const pdf = await rep, ms = Date.now() - t0;
    ok('Clic : édition de contrôle en PDF, en moins de 15 s', pdf && pdf.status() === 200 && /pdf/.test(pdf.headers()['content-type'] || '') && ms < 15000, ms + ' ms');
    for (const g of p.context().pages()) { if (g !== p) { await g.close(); } }
    await clic('inventaireDuBon');
    ok('Clic : bandeau d\'inventaire, sans fenêtre surgissante', await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('etatscontrolemanager #bandeInventaire')[0]; return w && w.isVisible(); }, null, { timeout: 20000 }).then(() => true, () => false));
    await p.locator('.x-btn:visible').filter({ hasText: /^\s*Annuler\s*$/ }).first().click(); await p.waitForTimeout(400);
    await clic('avoirsDuBon');
    ok('Clic : fenêtre des produits en avoir du bon', await p.waitForFunction(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0, null, { timeout: 20000 }).then(() => true, () => false));
    ok('Bilan : aucun inventaire créé', q('SELECT COUNT(*) FROM t_inventaire') === inventaires);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.message); } finally {
    await b.close(); const n = res.filter((r) => r.c).length; console.log(n + '/' + res.length + ' OK'); process.exit(n === res.length ? 0 : 1);
  }
})();
