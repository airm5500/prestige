/* Outils communs des tests « produits sous seuil non suggeres » (09/12, copie clementine).
 * Base : ENV_E2E.BASE (DB_TEST) ; serveur : BASE (URL). Connexion par l'ecran, puis ecrans ouverts comme par le menu.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const URL = process.env.BASE || 'http://localhost:8080/prestige';
const DB = ENV_E2E.BASE;
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '--raw', '-e', s], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });
const liste = (a) => a.map((x) => `'${x}'`).join(',') || "''";
function bilan() {
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  return ko;
}

/* produits sans suggestion ni commande ouverte, stock simple au rayon, sans reserve ni peremption obligatoire */
function produitsLibres(n, decalage) {
  return q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.lg_GROSSISTE_ID, s.int_NUMBER_AVAILABLE) FROM t_famille f"
    + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
    + " JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_RESERVE, 0) = 0 AND f.int_PRICE > 0 AND f.int_PAF > 0"
    + " AND s.int_NUMBER_AVAILABLE BETWEEN 3 AND 40 AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0"
    + " AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_SUGGERABLE, 1) = 1 AND f.int_CIP REGEXP '^[0-9]{6,13}$'"
    + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
    + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')"
    + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID)"
    + " AND NOT EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND o.recu = 0)"
    + ` ORDER BY f.lg_FAMILLE_ID LIMIT ${n} OFFSET ${decalage || 0}`).split(/\r?\n/).filter(Boolean)
    .map((l) => { const [id, cip, grossiste, stock] = l.split('|'); return { id, cip, grossiste, stock: Number(stock) }; });
}

/* sauvegarde / remise a l'identique des lignes des produits (fiche, stock, prix grossiste) */
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];
function sauver(prefixe, ids) {
  SAUVE.forEach((t) => exec(`DROP TABLE IF EXISTS ${prefixe}_${t}; CREATE TABLE ${prefixe}_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${liste(ids)});`));
}
/*
 * Remise a l'identique, puis controle : chaque ligne sauvegardee doit se retrouver telle quelle, colonne par colonne
 * (comparaison <=>, NULL compris), hors dt_UPDATED que le declencheur de t_famille reecrit a chaque mise a jour.
 * ecartRemise() rend le nombre de lignes qui different (0 attendu) ; -1 tant que rien n'a ete remis.
 */
let ECART_REMISE = -1;
function remettre(prefixe) {
  if (q(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${prefixe}_t_famille'`) !== '1') { return; }
  ECART_REMISE = 0;
  SAUVE.forEach((t) => {
    /*
     * UPDATE ... JOIN et non INSERT ... ON DUPLICATE KEY UPDATE : ce dernier passe par les declencheurs BEFORE INSERT,
     * qui remplacent dt_LAST_MOUVEMENT (t_famille) et dt_CREATED (t_famille_stock) par l'heure courante.
     */
    const cle = q(`SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND CONSTRAINT_NAME = 'PRIMARY' LIMIT 1`);
    const cols = q(`SELECT GROUP_CONCAT(CONCAT('x.\`', COLUMN_NAME, '\` = s.\`', COLUMN_NAME, '\`')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND COLUMN_NAME <> '${cle}'`);
    const egal = q(`SELECT GROUP_CONCAT(CONCAT('x.\`', COLUMN_NAME, '\` <=> s.\`', COLUMN_NAME, '\`') SEPARATOR ' AND ') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND COLUMN_NAME <> 'dt_UPDATED'`);
    exec(`UPDATE ${t} x JOIN ${prefixe}_${t} s ON s.\`${cle}\` = x.\`${cle}\` SET ${cols};`
      + `INSERT INTO ${t} SELECT s.* FROM ${prefixe}_${t} s WHERE NOT EXISTS (SELECT 1 FROM ${t} x WHERE x.\`${cle}\` = s.\`${cle}\`);`);
    const ecart = Number(q(`SELECT COUNT(*) FROM ${prefixe}_${t} s WHERE NOT EXISTS (SELECT 1 FROM ${t} x WHERE ${egal})`));
    if (ecart > 0) {
      /* colonnes qui different, pour le compte rendu (cle : premiere colonne de la table) */
      const noms = q(`SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION SEPARATOR ',') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND COLUMN_NAME <> 'dt_UPDATED'`).split(',');
      const diff = noms.filter((c) => q(`SELECT COUNT(*) FROM ${prefixe}_${t} s JOIN ${t} x ON x.\`${noms[0]}\` = s.\`${noms[0]}\` WHERE NOT (x.\`${c}\` <=> s.\`${c}\`)`) !== '0')
        .map((c) => c + ' : ' + q(`SELECT GROUP_CONCAT(CONCAT(IFNULL(s.\`${c}\`, 'NULL'), ' -> ', IFNULL(x.\`${c}\`, 'NULL'))) FROM ${prefixe}_${t} s JOIN ${t} x ON x.\`${noms[0]}\` = s.\`${noms[0]}\` WHERE NOT (x.\`${c}\` <=> s.\`${c}\`)`));
      console.log(`Remise de ${t} : ${ecart} ligne(s) differente(s) : ${diff.join(' | ')}`);
    }
    ECART_REMISE += ecart;
    exec(`DROP TABLE ${prefixe}_${t};`);
  });
}
const ecartRemise = () => ECART_REMISE;
const etat = (id) => q(`SELECT CONCAT(IFNULL(int_ORERSTATUS, 'NULL'), '/', IFNULL(b_CODEINDICATEUR, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const stock = (id) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${id}' AND lg_EMPLACEMENT_ID = '1'`));
/* lignes de suggestion ouvertes du produit : suggestion|statut|quantite */
const enSuggestion = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', o.lg_SUGGESTION_ORDER_ID, o.str_STATUT, d.int_NUMBER) ORDER BY o.dt_CREATED), '')`
  + ` FROM t_suggestion_order_details d JOIN t_suggestion_order o ON o.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID`
  + ` WHERE d.lg_FAMILLE_ID = '${id}' AND o.str_STATUT IN ('auto', 'pending', 'is_Process')`).split(',').filter(Boolean);

async function page(b, largeur, hauteur) {
  const ctx = await b.newContext({ viewport: { width: largeur || 1280, height: hauteur || 600 } });
  const p = await ctx.newPage();
  ctx.on('page', (pop) => { if (pop !== p) { pop.close().catch(() => {}); } });
  p.erreurs = [];
  p.on('pageerror', (e) => p.erreurs.push(e.message));
  await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 60000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await p.waitForTimeout(1500);
  const m = p.locator('text=Masquer').filter({ visible: true }).first();
  if (await m.count()) { await m.click().catch(() => {}); }
  return p;
}
async function repondre(p, motif, bouton) {
  await p.waitForFunction((m) => Ext.Msg.isVisible() && new RegExp(m).test(Ext.Msg.msg.getEl().dom.innerText), motif, { timeout: 60000 });
  await p.evaluate((x) => { Ext.Msg.down('button[itemId=' + x + ']').btnEl.dom.click(); }, bouton);
  await p.waitForTimeout(300);
}

/* ---------- ecran « Suggestions » ---------- */
async function ouvrirSuggestions(p) {
  await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
  await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
  await p.waitForTimeout(1200);
}
async function chercherSuggestion(p, texte) {
  await p.click('#rechecher-inputEl');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(texte, { delay: 20 });
  await p.waitForTimeout(300);
  /* bouton « rechercher » : avec Entree juste apres la frappe, la valeur du champ n'est pas encore lue (query vide) */
  const rep = p.waitForResponse((r) => /api\/v1\/suggestion\/list/.test(r.url()) && !/items/.test(r.url()) && r.url().includes('query=' + encodeURIComponent(texte)), { timeout: 30000 });
  const clic = p.locator('.x-btn').filter({ visible: true, hasText: /^\s*rechercher\s*$/i }).first().click();
  const [r] = await Promise.all([rep, clic]);
  await p.waitForTimeout(800);
  return r.url() + ' ' + (await r.text()).slice(0, 300);
}
/* lignes visibles de la liste des suggestions : [{id, ref, statut}] */
const lignesListe = (p) => p.evaluate(() => Ext.ComponentQuery.query('gridpanel').filter((g) => g.isVisible(true) && g.getStore().getProxy && /suggestion\/list$/.test(String(g.getStore().getProxy().url || '')))[0]
  .getStore().getRange().map((r) => ({ id: r.get('lg_SUGGESTION_ORDER_ID'), ref: r.get('str_REF'), statut: r.get('str_STATUT') })));

/* icone « Voir le contenu » (consultation seule) d'une suggestion de la liste : lignes {cip, stock, seuil, qte} */
async function voirContenu(p, suggestionId) {
  const i = await p.evaluate((x) => Ext.ComponentQuery.query('gridpanel').filter((g) => g.isVisible(true) && g.getStore().getProxy && /suggestion\/list$/.test(String(g.getStore().getProxy().url || '')))[0]
    .getStore().findExact('lg_SUGGESTION_ORDER_ID', x), suggestionId);
  if (i < 0) { return null; }
  const rep = p.waitForResponse((r) => /suggestion\/list\/items/.test(r.url()), { timeout: 30000 });
  await p.locator('.x-grid-row').filter({ visible: true }).nth(i).locator('img[data-qtip^="Voir le contenu"]').click();
  await rep;
  await p.waitForTimeout(800);
  const lignes = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && x.down('grid') && /list\/items/.test(String(x.down('grid').getStore().getProxy().url)))[0];
    const r = w.down('grid').getStore().getRange().map((x) => ({ cip: x.get('str_FAMILLE_CIP'), stock: x.get('int_STOCK'), seuil: x.get('int_SEUIL'), qte: x.get('int_NUMBER') }));
    w.close(); return r; });
  await p.waitForTimeout(300);
  return lignes;
}

/* « Diagnostic produit » : texte du diagnostic du produit (recherche par CIP) */
async function diagnostic(p, cip) {
  await p.locator('.x-btn').filter({ visible: true, hasText: 'Diagnostic produit' }).first().click();
  await p.waitForFunction(() => Ext.getCmp('diagProduitSearch') && Ext.getCmp('diagProduitSearch').isVisible(true), null, { timeout: 20000 });
  await p.click('#diagProduitSearch-inputEl');
  await p.keyboard.type(cip, { delay: 20 });
  const rep = p.waitForResponse((r) => /suggestion\/diagnostic\?/.test(r.url()), { timeout: 30000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(800);
  const lignes = await p.evaluate((c) => { const w = Ext.getCmp('diagProduitSearch').up('window'); const g = w.down('grid');
    return g.getStore().getRange().filter((r) => r.get('int_CIP') === c).map((r) => ({ stock: r.get('int_STOCK'), seuil: r.get('int_SEUIL_MIN'), texte: r.get('str_DIAGNOSTIC') })); }, cip);
  await p.evaluate(() => Ext.getCmp('diagProduitSearch').up('window').close());
  await p.waitForTimeout(300);
  return lignes[0] || null;
}

module.exports = { chromium, ENV_E2E, URL, DB, ok, q, exec, liste, bilan, produitsLibres, sauver, remettre, ecartRemise, etat, stock, enSuggestion,
  page, repondre, ouvrirSuggestions, chercherSuggestion, lignesListe, voirContenu, diagnostic };
