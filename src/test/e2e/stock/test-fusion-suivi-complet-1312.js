/* FUSION DE PRODUITS ET SUIVI MOUVEMENT ARTICLE COMPLET (13/12/2026), points 9 et 10 de la contre-verification.
 *  9. le suivi complet montre la fusion : colonnes Fusion + / Fusion - de la grille, du detail jour par jour (et le
 *     calcul du stock de fin au survol), de l'export Excel, du PDF de la liste et de la fiche PDF de l'article ;
 * 10. la reserve transferee par la fusion est dans l'historique de reserve (t_mouvement_reserve) : reserve de debut et
 *     de fin de journee justes dans le detail, pour la fiche gardee comme pour la fiche absorbee, puis apres annulation.
 * Fusion faite et annulee par l'ecran. Marque ZZE2E-FSC, base d'essai seulement.
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const { ENV_E2E, ok, q, exec } = A;
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const M = 'ZZE2E-FSC';
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const BASE = Number(q(`SELECT COALESCE(MAX(CAST(int_CIP AS UNSIGNED)), 99872000) FROM t_famille WHERE int_CIP LIKE '99872%'`)) + 10;
const C = { id: `${M}-C`, cip: String(BASE), rayon: 2, reserve: 1 };
const S = { id: `${M}-S`, cip: String(BASE + 1), rayon: 3, reserve: 4 };
const FICHES = [C.id, S.id];
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'fsc-'));

function retirer() {
  exec(`DELETE l FROM t_fusion_produit_ligne l JOIN t_fusion_produit f ON f.id = l.fusion_id WHERE f.source_id IN (${ids(FICHES)}) OR f.cible_id IN (${ids(FICHES)});`
    + `DELETE FROM t_fusion_produit WHERE source_id IN (${ids(FICHES)}) OR cible_id IN (${ids(FICHES)});`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${ids(FICHES)});`
    + `DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`);
}

/* fiche d'essai ; sa reserve est posee par un ajustement de la veille, comme le ferait l'ecran des reserves */
function fiche(f, nom, cree) {
  exec(`CREATE TEMPORARY TABLE zf AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `UPDATE zf SET lg_FAMILLE_ID = '${f.id}', int_CIP = '${f.cip}', str_NAME = '${nom}', str_DESCRIPTION = '${nom}', int_PRICE = 1000, int_PAF = 700,`
    + ` dt_CREATED = '${cree}', int_CIP2 = NULL, int_EAN13 = NULL, str_STATUT = 'enable';`
    + `INSERT INTO t_famille SELECT * FROM zf; DROP TEMPORARY TABLE zf;`
    + `INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION)`
    + ` VALUES ('${f.id}-S', '${f.id}', ${f.rayon}, ${f.rayon}, NOW(), NOW(), '1', 'enable', 0, 0);`
    + `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${f.id}-R', '${f.id}', '2', '1', 'ZZE2E', 'ZZE2E', NOW(), NOW(), 'enable', ${f.reserve});`
    + `INSERT INTO t_mouvement_reserve (lg_MOUVEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, lg_EMPLACEMENT_ID, str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT,`
    + ` int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES, dt_CREATED, str_ORIGINE) VALUES ('${f.id}-MR', '${f.id}', '${USER}', '1', 'AJUSTEMENT', ${f.reserve}, ${f.rayon}, 0, ${f.rayon}, ${f.reserve},`
    + ` NOW() - INTERVAL 1 DAY, 'MANUEL');`);
}

(async () => {
  retirer();
  fiche(C, 'ZZE2E FSC GARDEE', '2026-11-16 10:00:00');
  fiche(S, 'ZZE2E FSC ABSORBEE', '2026-05-29 10:00:00');
  ok('Préparation : deux fiches (rayon 2 et 3, réserve 1 et 4)', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '2');
  const s = await A.connecter();
  const { p, erreurs } = s;
  const fp = (sel) => p.evaluate((x) => { const c = Ext.ComponentQuery.query('fusionproduits ' + x)[0]; return c && c.getEl() ? c.getEl().dom.innerText : ''; }, sel);
  const actif = (sel) => p.evaluate((x) => { const b = Ext.ComponentQuery.query('fusionproduits ' + x)[0]; return !!b && !b.isDisabled(); }, sel);

  /* fusion par l'ecran : garder C, absorber S */
  await vues.ouvrirMenu(p, 'GESTION DU STOCK', 'Fusion de produits');
  await p.waitForFunction(() => Ext.ComponentQuery.query('fusionproduits').length > 0, null, { timeout: 30000 });
  const choisir = async (cote, f) => {
    await p.click('#' + await p.evaluate((c) => Ext.ComponentQuery.query('fusionproduits #fpRecherche_' + c)[0].inputEl.dom.id, cote));
    await p.keyboard.press('Control+A');
    await p.keyboard.type(f.cip, { delay: 30 });
    const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: '[' + f.cip + ']' }).first();
    await item.waitFor({ timeout: 20000 });
    await item.click();
    await p.waitForFunction(([c, l]) => { const x = Ext.ComponentQuery.query('fusionproduits #fpFiche_' + c)[0]; return x && x.getEl() && x.getEl().dom.innerText.indexOf(l) >= 0; }, [cote, '[' + f.cip + ']'], { timeout: 20000 });
  };
  await choisir('cible', C);
  await choisir('source', S);
  await p.waitForTimeout(600);
  let rep = p.waitForResponse((r) => /fusion-produit\/apercu/.test(r.url()));
  await vues.cliquer(p, 'fusionproduits #fpApercu');
  await rep;
  await p.waitForTimeout(400);
  ok('Aperçu : 3 au rayon et 4 en réserve transférés', /OFFICINE\s+3/.test(await fp('#fpApercuZone')) && /Réserve/.test(await fp('#fpApercuZone')) && await actif('#fpFusionner'), (await fp('#fpApercuZone')).replace(/\s+/g, ' ').slice(0, 300));
  await vues.cliquer(p, 'fusionproduits #fpFusionner');
  await p.waitForTimeout(500);
  rep = p.waitForResponse((r) => /fusion-produit\/executer/.test(r.url()));
  await vues.cliquer(p, 'fusionproduits #fpFusionner');
  const rf = await (await rep).json();
  ok('Fusion faite par l\'écran', rf.success === true, JSON.stringify(rf));

  /* point 10 : trace de reserve */
  const mr = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', str_TYPE, ':', int_STOCK_RESERVE_AVANT, '>', int_STOCK_RESERVE_APRES, ':', int_STOCK_RAYON_AVANT, '>', int_STOCK_RAYON_APRES, ':', str_ORIGINE) ORDER BY lg_FAMILLE_ID)
    FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)}) AND dt_CREATED >= CURDATE()`);
  ok('10. Historique de réserve : un mouvement par fiche (gardée 1 → 5, absorbée 4 → 0), origine FUSION',
    mr === `${C.id}:AJUSTEMENT:1>5:5>5:FUSION,${S.id}:AJUSTEMENT:4>0:0>0:FUSION`, mr);

  /* suivi mouvement article complet, par l'ecran */
  await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('monitoringarticlecomplet', 'Suivi mouvement article complet', ''));
  await p.waitForFunction(() => Ext.ComponentQuery.query('monitoringarticlecomplet #query').length > 0, null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  const chercher = async (f) => {
    const champ = await p.evaluate(() => Ext.ComponentQuery.query('monitoringarticlecomplet #query')[0].inputEl.dom.id);
    await p.click('#' + champ); await p.fill('#' + champ, f.cip);
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('monitoringarticlecomplet #rechercher')[0].getEl().dom.id));
    await p.waitForFunction((cip) => { const st = Ext.ComponentQuery.query('monitoringarticlecomplet gridpanel')[0].getStore(); return !st.isLoading() && st.findBy((r) => String(r.get('cip')) === cip) >= 0; }, f.cip, { timeout: 60000 }).catch(() => null);
    return p.evaluate((cip) => {
      const g = Ext.ComponentQuery.query('monitoringarticlecomplet gridpanel')[0], st = g.getStore(), i = st.findBy((r) => String(r.get('cip')) === cip);
      if (i < 0) { return { lignes: st.getCount() }; }
      const r = st.getAt(i), n = g.getView().getNode(r), cols = g.headerCt.getGridColumns();
      const cell = (di) => { const k = cols.findIndex((c) => c.dataIndex === di && c.isVisible()); return k < 0 || !n ? null : n.querySelectorAll('td')[k].textContent.trim(); };
      return { entree: cell('qtyFusionEntree'), sortie: cell('qtyFusionSortie'), rayon: r.get('currentStock'), reserve: r.get('currentStockReserve') };
    }, f.cip);
  };
  const lc = await chercher(C);
  ok('9. Grille du suivi complet, fiche gardée : Fusion + = 3, Fusion − = 0 ; rayon 5, réserve 5', lc.entree === '3' && lc.sortie === '0' && lc.rayon === 5 && lc.reserve === 5, JSON.stringify(lc));
  const ls = await chercher(S);
  ok('9. Grille du suivi complet, fiche absorbée : Fusion − = 3', ls.sortie === '3' && ls.entree === '0', JSON.stringify(ls));


  /* ergonomie : en-tetes (dont Fusion + / Fusion - et le groupe Fusion) non coupes, colonnes Fusion atteintes par
     le defilement horizontal, a 1280 x 600, 1366 x 768 et 1920 x 1080 */
  const mesurer = (quoi) => p.evaluate((x) => {
    const g = x === 'liste' ? Ext.ComponentQuery.query('monitoringarticlecomplet gridpanel')[0]
      : Ext.ComponentQuery.query('window gridpanel').find((y) => y.isVisible(true) && y.getStore().getCount() > 0);
    const coupe = (c) => { const titre = c.el.down('.x-column-header-inner').dom, texte = c.el.down('.x-column-header-text').dom;
      const st = getComputedStyle(titre), place = titre.clientWidth - (parseFloat(st.paddingLeft) || 0) - (parseFloat(st.paddingRight) || 0);
      return { t: texte.innerText.trim(), coupe: texte.getBoundingClientRect().width > place + 0.5 }; };
    const feuilles = g.headerCt.getGridColumns().filter((c) => !c.hidden && c.getWidth() > 0 && c.xtype !== 'actioncolumn');
    const groupes = g.headerCt.query('gridcolumn').filter((c) => c.isGroupHeader && !c.hidden);
    const entetes = feuilles.concat(groupes).map(coupe);
    const fusion = feuilles.filter((c) => /^qtyFusion/.test(c.dataIndex));
    /* defilement horizontal jusqu'a la colonne Fusion - : elle doit entrer dans la partie visible de la grille */
    const corps = g.getView().getEl().dom, col = fusion[fusion.length - 1];
    let visible = false;
    if (col) {
      corps.scrollLeft = 0;
      corps.scrollLeft = Math.max(0, col.getEl().dom.getBoundingClientRect().left - corps.getBoundingClientRect().left - 50);
      g.headerCt.getEl().dom.scrollLeft = corps.scrollLeft;
      const rg = corps.getBoundingClientRect(), rc = col.getEl().dom.getBoundingClientRect();
      visible = rc.left >= rg.left - 1 && rc.right <= rg.right + 1;
    }
    corps.scrollLeft = 0;
    const coupes = entetes.filter((e) => e.coupe).map((e) => e.t);
    return { n: entetes.length, coupes, coupesFusion: coupes.filter((t) => /fusion/i.test(t)), fusion: fusion.map((c) => c.text), visible };
  }, quoi);
  const TAILLES = [{ width: 1280, height: 600 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }];
  for (const t of TAILLES) {
    await p.setViewportSize(t);
    await p.waitForTimeout(900);
    const m = await mesurer('liste');
    ok(`Ergonomie, suivi complet à ${t.width} × ${t.height} : colonnes Fusion présentes, aucun en-tête coupé, Fusion − atteinte au défilement`,
      m.fusion.length === 2 && m.coupes.length === 0 && m.visible, JSON.stringify(m));
  }
  await p.setViewportSize({ width: 1366, height: 768 });
  /* exports de la liste (Excel et PDF), memes adresses que les boutons */
  const telecharger = async (suffixe, nom) => {
    const url = await p.evaluate((x) => testextjs.app.getController('MvtArticleCompletCtr').buildExportUrl(x), suffixe);
    const r = await p.request.get(new URL(url, p.url()).toString());
    const f = path.join(DOSSIER, nom);
    fs.writeFileSync(f, await r.body());
    return f;
  };
  const xl = await telecharger('excel', 'liste.xls');
  const lignesXl = JSON.parse(execFileSync('python', ['-X', 'utf8', path.join(__dirname, '..', 'outils', 'lire_xls.py'), xl], { encoding: 'utf8' }))[0].lignes;
  const ent = lignesXl.find((r) => r.includes('CIP')) || [];
  const ligneS = lignesXl.find((r) => String(r[0]) === S.cip) || [];
  const kE = ent.indexOf('Fusion +'), kS = ent.indexOf('Fusion -');
  ok('9. Excel du suivi complet : colonnes Fusion + et Fusion −, fiche absorbée Fusion − = 3', kE > 0 && kS > 0 && Number(ligneS[kS]) === 3 && Number(ligneS[kE]) === 0, JSON.stringify([ent, ligneS]));
  const pdfTexte = (f) => execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
  const tl = pdfTexte(await telecharger('pdf', 'liste.pdf'));
  ok('9. PDF de la liste : colonnes Fusion', /Fusion \+/.test(tl) && /Fusion -/.test(tl), tl.split('\n').filter((x) => /Fusion|Vente/.test(x)).join(' // ').slice(0, 600));

  /* detail jour par jour de la fiche gardee : action de la ligne */
  await chercher(C);
  const idIcone = await p.evaluate((cip) => { const g = Ext.ComponentQuery.query('monitoringarticlecomplet gridpanel')[0], st = g.getStore(), n = g.getView().getNode(st.getAt(st.findBy((r) => String(r.get('cip')) === cip)));
    const i = n.querySelector('.x-action-col-icon'); i.id = 'e2e-detail-fsc'; return i.id; }, C.cip);
  await p.click('#' + idIcone);
  await p.waitForFunction(() => Ext.ComponentQuery.query('window gridpanel').some((g) => g.getStore().getCount() > 0 && !g.getStore().isLoading()), null, { timeout: 30000 });
  await p.waitForTimeout(800);
  const detail = await p.evaluate(() => {
    const g = Ext.ComponentQuery.query('window gridpanel').find((x) => x.getStore().getCount() > 0), st = g.getStore(), r = st.getAt(st.getCount() - 1), n = g.getView().getNode(r), cols = g.headerCt.getGridColumns();
    const k = (di) => cols.findIndex((c) => c.dataIndex === di && c.isVisible());
    const td = (di) => (k(di) < 0 ? null : n.querySelectorAll('td')[k(di)]);
    const fin = td('stockFinal');
    return { entree: td('qtyFusionEntree') ? td('qtyFusionEntree').textContent.trim() : null, init: r.get('stockInit'), final: r.get('stockFinal'),
      resInit: r.get('stockReserveInit'), resFinal: r.get('stockReserveFinal'), qtip: fin ? (fin.getAttribute('data-qtip') || (fin.firstChild && fin.firstChild.getAttribute && fin.firstChild.getAttribute('data-qtip')) || '') : '' };
  });
  for (const t of TAILLES) {
    await p.setViewportSize(t);
    await p.waitForTimeout(900);
    const m = await mesurer('detail');
    if (process.env.FSC_CAPTURES) { await p.screenshot({ path: path.join(process.env.FSC_CAPTURES, `detail-${t.width}.png`) }); }
    ok(`Ergonomie, détail jour par jour à ${t.width} × ${t.height} : colonnes Fusion, leurs en-têtes et celui du groupe non coupés, Fusion − atteinte (autres en-têtes coupés : préexistant, signalé à part)`,
      m.fusion.length === 2 && m.coupesFusion.length === 0 && m.visible, JSON.stringify(m));
  }
  await p.setViewportSize({ width: 1366, height: 768 });
  ok('9. Détail du jour, fiche gardée : colonne Fusion + = 3, rayon 2 → 5', detail.entree === '3' && detail.init === 2 && detail.final === 5, JSON.stringify(detail));
  ok('9. Détail du jour : le calcul au survol compte la fusion et tombe sur 5', /fusion/i.test(detail.qtip) && /= 5</.test(detail.qtip), detail.qtip);
  ok('10. Détail du jour, fiche gardée : réserve 1 → 5', detail.resInit === 1 && detail.resFinal === 5, JSON.stringify(detail));
  const reponseFiche = await p.request.get(new URL(`../api/v1/produit/monitoringproduct-complet/pdf?dtStart=${q('SELECT CURDATE()')}&dtEnd=${q('SELECT CURDATE()')}&produitId=${C.id}`, p.url()).toString());
  const fPdf = path.join(DOSSIER, 'fiche.pdf');
  fs.writeFileSync(fPdf, await reponseFiche.body());
  const tf = pdfTexte(fPdf);
  ok('9. Fiche PDF de l\'article : colonnes Fusion', /Fusion \+/.test(tf) && /Fusion -/.test(tf), tf.slice(0, 400));
  await p.keyboard.press('Escape');
  await p.evaluate(() => Ext.ComponentQuery.query('window').forEach((w) => { if (w.isVisible() && w.down('gridpanel')) { w.close(); } }));

  /* annulation par l'ecran, puis la reserve revient dans l'historique */
  await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('fusionproduits', {}));
  await p.waitForFunction(() => Ext.ComponentQuery.query('fusionproduits').some((x) => x.isVisible()), null, { timeout: 30000 });
  await choisir('cible', C);
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0]; return g.getStore().getCount() > 0; }, null, { timeout: 20000 });
  await p.waitForTimeout(800);
  const noeud = await p.evaluate(() => { const g = Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0]; return g.getView().getNode(0).id; });
  await p.click('#' + noeud);
  await vues.cliquer(p, 'fusionproduits #fpAnnuler');
  await p.waitForTimeout(500);
  rep = p.waitForResponse((r) => /fusion-produit\/annuler/.test(r.url()));
  await vues.cliquer(p, 'fusionproduits #fpAnnuler');
  ok('Annulation par l\'écran', (await (await rep).json()).success === true);
  const res = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID) FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`);
  const derniers = q(`SELECT GROUP_CONCAT(x ORDER BY x) FROM (SELECT CONCAT(m.lg_FAMILLE_ID, ':', m.int_STOCK_RESERVE_APRES) x FROM t_mouvement_reserve m
    WHERE m.lg_FAMILLE_ID IN (${ids(FICHES)}) AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve o WHERE o.lg_FAMILLE_ID = m.lg_FAMILLE_ID AND (o.dt_CREATED > m.dt_CREATED OR (o.dt_CREATED = m.dt_CREATED AND o.int_STOCK_RESERVE_AVANT = m.int_STOCK_RESERVE_APRES AND o.lg_MOUVEMENT_ID <> m.lg_MOUVEMENT_ID)))) t`);
  ok('10. Après annulation : réserves 1 et 4, et le dernier mouvement de réserve de chaque fiche dit 1 et 4', res === `${C.id}:1,${S.id}:4` && derniers === `${C.id}:1,${S.id}:4`, res + ' / ' + derniers);
  const nbAnnul = q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)}) AND str_ORIGINE = 'FUSION'`);
  ok('10. Bilan : 4 mouvements de réserve de fusion (2 à la fusion, 2 à l\'annulation), pas plus', nbAnnul === '4', nbAnnul);

  ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  await s.b.close();
  retirer();
  ok('Nettoyage', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '0'
    && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '0');
  fs.rmSync(DOSSIER, { recursive: true, force: true });
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
