/* Inventaire de reserve du 11/12 (Leana, AERIUS CP BT30 : reserve passee de 0 a 15 sans aucune ligne dans le suivi).
 * La cloture d'un inventaire de reserve remplacait la quantite de reserve sans ecrire de mouvement : le suivi
 * mouvement article complet n'en disait rien. Elle doit laisser un mouvement de reserve (ajustement, avant / apres),
 * que le suivi complet montre dans « Ajust.réserve ».
 * Par l'ecran : liste des inventaires, recherche, icone « Ouvrir l'inventaire », « Cloturer », confirmation,
 * recapitulatif ; puis suivi mouvement article complet, recherche du produit.
 * Deux lignes : une hausse (+7) et une ligne sans ecart (aucun mouvement attendu). Le rayon ne bouge pas.
 * Tout ce qui est pose porte la marque ZZE2E-INV-RES-1112 et est retire ; la reserve est remise a l'identique.
 * Lancement seul : node src/test/e2e/inventaire/test-inventaire-reserve-mouvement-1112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const ID = 'ZZE2E-INV-RES-1112', NOM = 'ZZE2E-INV-RES-1112 reserve';
const HAUSSE = 7;
const T0 = q('SELECT NOW()');
/* deux produits de l'officine avec un stock de reserve actif, sans mouvement de reserve aujourd'hui */
const produits = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, t.int_NUMBER, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID, t.lg_TYPE_STOCK_FAMILLE_ID, DATE_FORMAT(t.dt_UPDATED, '%Y-%m-%d %H:%i:%s'))"
  + " FROM t_type_stock_famille t JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND f.str_STATUT = 'enable'"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '1' AND t.str_STATUT = 'enable' AND t.int_NUMBER BETWEEN 0 AND 200 AND LENGTH(f.int_CIP) >= 6"
  + " AND (SELECT COUNT(*) FROM t_type_stock_famille x WHERE x.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND x.lg_TYPE_STOCK_ID = '2' AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND m.dt_CREATED >= CURDATE())"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 2").split(/\r?\n/).filter(Boolean).map((l) => { const x = l.split('|'); return { id: x[0], cip: x[1], reserve: Number(x[2]), rayon: Number(x[3]), stockId: x[4], typeId: x[5], maj: x[6] }; });
const [A, B] = produits;

function retirer() {
  let s = `DELETE FROM t_mouvement_reserve WHERE str_COMMENTAIRE LIKE '%${ID}%';`
    + `DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}';`;
  for (const x of produits) {
    s += `DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${x.id}' AND dt_CREATED >= '${T0}' AND str_TYPE = 'AJUSTEMENT' AND lg_USER_ID = (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}');`
      + `UPDATE t_type_stock_famille SET int_NUMBER = ${x.reserve}, dt_UPDATED = '${x.maj}' WHERE lg_TYPE_STOCK_FAMILLE_ID = '${x.typeId}';`;
  }
  exec(s);
}
function poser() {
  exec(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)`
    + ` SELECT '${ID}', '${NOM}', '${NOM}', 'reserve', 'enable', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID) VALUES`
    + ` ('${ID}', '${A.id}', ${A.reserve + HAUSSE}, ${A.reserve}, 'enable', NOW(), NOW(), 1, '', '${A.stockId}'),`
    + ` ('${ID}', '${B.id}', ${B.reserve}, ${B.reserve}, 'enable', NOW(), NOW(), 1, '', '${B.stockId}');`);
}
const mouvements = (x) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT, int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES, IFNULL(str_ORIGINE, ''), IFNULL(str_COMMENTAIRE, '')) SEPARATOR ' ; '), '')`
  + ` FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${x.id}' AND dt_CREATED >= '${T0}'`);
const stocks = (x) => q(`SELECT CONCAT(s.int_NUMBER_AVAILABLE, '/', t.int_NUMBER) FROM t_famille_stock s JOIN t_type_stock_famille t ON t.lg_TYPE_STOCK_FAMILLE_ID = '${x.typeId}' WHERE s.lg_FAMILLE_STOCK_ID = '${x.stockId}'`);

(async () => {
  ok('Précondition : deux produits avec un stock de réserve', produits.length === 2, JSON.stringify(produits.map((x) => x.cip)));
  if (produits.length < 2) { process.exit(1); }
  retirer();
  poser();
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);

    /* liste des inventaires : recherche du nom, icone « Ouvrir l'inventaire » */
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('inventaire', {}));
    await p.waitForFunction(() => Ext.ComponentQuery.query('inventaire').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2500);
    const champ = p.locator('input[placeholder^="Rechercher (libelle"]');
    await champ.click(); await champ.fill(ID); await p.keyboard.press('Enter');
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('inventaire')[0], st = g.getStore(); return !st.isLoading() && st.findExact('lg_INVENTAIRE_ID', id) >= 0; }, ID, { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.evaluate((id) => { const g = Ext.ComponentQuery.query('inventaire')[0], r = g.getStore().getAt(g.getStore().findExact('lg_INVENTAIRE_ID', id));
      g.getView().getNode(r).querySelector('[data-qtip^="Ouvrir l"]').id = 'e2e-ouvrir'; }, ID);
    await p.click('#e2e-ouvrir');
    await p.waitForFunction(() => Ext.ComponentQuery.query('editinventaireManager').length > 0 && !!Ext.getCmp('btn_loturer') && Ext.getCmp('btn_loturer').isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(2500);

    /* cloture : clic reel, confirmation, recapitulatif */
    await p.evaluate(() => { Ext.getCmp('btn_loturer').getEl().dom.scrollIntoView({ block: 'center' }); });
    await p.click('#' + await p.evaluate(() => Ext.getCmp('btn_loturer').getEl().dom.id));
    await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 10000 });
    await p.click('#' + await p.evaluate(() => Ext.MessageBox.down('button[itemId=yes]').getEl().dom.id));
    await p.waitForFunction(() => { const r = Ext.ComponentQuery.query('window#recapCloture')[0]; return r && r.isVisible(); }, null, { timeout: 60000 });
    const pied = await p.evaluate(() => String(Ext.ComponentQuery.query('window#recapCloture')[0].getEl().dom.querySelector('.rc-pied').textContent));
    ok('Clôture par l\u2019écran : récapitulatif affiché, il dit que seul le stock de réserve est concerné', /réserve/i.test(pied), pied);
    await p.evaluate(() => { const w = Ext.ComponentQuery.query('window#recapCloture')[0]; if (w) { w.close(); } });

    ok('La réserve prend la quantité comptée, le rayon ne bouge pas', stocks(A) === A.rayon + '/' + (A.reserve + HAUSSE) && stocks(B) === B.rayon + '/' + B.reserve, stocks(A) + ' ; ' + stocks(B));
    const mA = mouvements(A), mB = mouvements(B);
    ok('Un mouvement de réserve est écrit pour la ligne en écart : ajustement de 7, réserve avant / après, rayon inchangé',
      mA.split(' ; ').length === 1 && mA.startsWith(['AJUSTEMENT', HAUSSE, A.rayon, A.reserve, A.rayon, A.reserve + HAUSSE].join('/') + '/'), mA || 'aucun mouvement');
    ok('Le mouvement dit d\u2019où il vient : origine inventaire, nom de l\u2019inventaire en commentaire', /\/INVENTAIRE\//.test(mA) && mA.includes(NOM), mA || 'aucun mouvement');
    ok('Aucun mouvement pour la ligne sans écart', mB === '', mB);
    ok('Inventaire clos', q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === 'is_Closed');

    /* suivi mouvement article complet : la ligne du produit montre l'ajustement de reserve */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('monitoringarticlecomplet', 'Suivi mouvement article complet', ''));
    await p.waitForFunction(() => Ext.ComponentQuery.query('monitoringarticlecomplet #query').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2000);
    const idChamp = await p.evaluate(() => Ext.ComponentQuery.query('monitoringarticlecomplet #query')[0].inputEl.dom.id);
    await p.click('#' + idChamp); await p.fill('#' + idChamp, A.cip);
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('monitoringarticlecomplet #rechercher')[0].getEl().dom.id));
    await p.waitForFunction((cip) => { const g = Ext.ComponentQuery.query('monitoringarticlecomplet gridpanel')[0], st = g.getStore(); return !st.isLoading() && st.getCount() > 0 && st.findBy((r) => String(r.get('cip')) === cip) >= 0; }, A.cip, { timeout: 60000 })
      .catch(() => null);
    const suivi = await p.evaluate((cip) => { const g = Ext.ComponentQuery.query('monitoringarticlecomplet gridpanel')[0], st = g.getStore(), i = st.findBy((r) => String(r.get('cip')) === cip);
      if (i < 0) { return { lignes: st.getCount() }; }
      const r = st.getAt(i), n = g.getView().getNode(r);
      return { lignes: st.getCount(), ajust: r.get('qtyAjustReserve'), reserve: r.get('currentStockReserve'), rayon: r.get('currentStock'), texte: n ? n.textContent.replace(/\s+/g, ' ').slice(0, 200) : '' }; }, A.cip);
    ok('Suivi mouvement article complet : la colonne « Ajust.réserve » montre +7 pour le produit', Number(suivi.ajust) === HAUSSE, JSON.stringify(suivi));
    ok('Suivi complet : stock de réserve et stock de rayon affichés = base', Number(suivi.reserve) === A.reserve + HAUSSE && Number(suivi.rayon) === A.rayon, JSON.stringify(suivi));

    /* historique des mouvements de reserve : libelle « (inventaire) », commentaire sans tiret devant */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('reservemanager', 'Gestion des reserves', ''));
    await p.waitForFunction(() => Ext.ComponentQuery.query('reservehistoriquegrid').length > 0, null, { timeout: 30000 });
    await p.waitForFunction(() => !!Ext.getCmp('reservemanagerID') && !!Ext.getCmp('reservemanagerID').down('#ongletHistorique').tab, null, { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletHistorique').tab.getId()));
    await p.waitForTimeout(2000);
    const idRech = await p.evaluate(() => Ext.ComponentQuery.query('reservehistoriquegrid #hSearch')[0].inputEl.dom.id);
    await p.click('#' + idRech); await p.fill('#' + idRech, A.cip);
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('reservehistoriquegrid button').filter((x) => x.text === 'Rechercher')[0].getEl().dom.id));
    await p.waitForFunction(() => { const st = Ext.ComponentQuery.query('reservehistoriquegrid')[0].getStore(); return !st.isLoading() && st.getCount() > 0; }, null, { timeout: 30000 }).catch(() => null);
    await p.waitForTimeout(800);
    const hist = await p.evaluate(() => { const g = Ext.ComponentQuery.query('reservehistoriquegrid')[0], st = g.getStore(), i = st.findBy((r) => /inventaire/.test(r.get('str_MOUVEMENT') || ''));
      if (i < 0) { return { lignes: st.getCount() }; }
      const r = st.getAt(i), n = g.getView().getNode(r), cols = g.headerCt.getGridColumns(), k = cols.findIndex((c) => c.dataIndex === 'str_MOTIF_MAJ');
      return { mouvement: r.get('str_MOUVEMENT'), motif: r.get('str_MOTIF_MAJ'), commentaire: r.get('str_COMMENTAIRE'), cellule: n && k >= 0 ? n.querySelectorAll('td')[k].textContent.trim() : '' }; });
    ok('Historique de la réserve : « AJUSTEMENT RESERVE (inventaire) », colonne Motif = nom de l\u2019inventaire, sans tiret devant', hist.mouvement === 'AJUSTEMENT RESERVE (inventaire)' && String(hist.cellule).startsWith('Inventaire de réserve clos, ' + NOM) && !hist.motif, JSON.stringify(hist));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    await b.close();
    retirer();
    ok('Données retirées, réserves remises à l\u2019identique', q(`SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === '0' && stocks(A) === A.rayon + '/' + A.reserve && stocks(B) === B.rayon + '/' + B.reserve
      && mouvements(A) === '', stocks(A) + ' ; ' + stocks(B));
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
