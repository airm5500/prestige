/* PLAN DU 27/12, POINT 5 : CREATION D'UN PRODUIT A LA RECONCILIATION D'UN BL UBIPHARM, CIP ET EAN 13 A LEUR PLACE.
 *
 * Fichier FABRIQUE dans la disposition du grossiste (15 colonnes, codes « CIP/EAN13 » a droite), import par l'ecran :
 *  - L0 principal EAN 13, CIP en colonne K ;            - L1 principal CIP, EAN 13 en colonne K ;
 *  - L2 principal EAN 13 sans autre code ;              - L3 principal CIP, EAN 13 en colonne L (K vide) ;
 *  - L4 principal CIP sans autre code.
 * Formulaire « Créer » de L0, L1, L2 : CIP et EAN 13 proposes = regle ; L0 cree par le formulaire, L1, L3 et L4 en
 * masse : fiche en base = fichier (CIP, EAN 13, nom, prix) ; une ligne de commande par produit cree, quantite exacte.
 * Produits et commande retires (codes 99xxxxx et 299xxxxxxxxxx libres, noms ZZE2E).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../audits/commun');
const { ok, q, exec } = C;
const G = q("SELECT CONCAT(lg_GROSSISTE_ID, '|', str_LIBELLE) FROM t_grossiste WHERE str_STATUT = 'enable' AND (str_LIBELLE LIKE 'LABOREX%' OR str_LIBELLE LIKE 'UBIPHARM%') ORDER BY str_LIBELLE LIMIT 1").split('|');
const TABLES = q("SELECT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID' AND t.TABLE_TYPE = 'BASE TABLE'").split(/\r?\n/).filter(Boolean);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const libre = (prefixe, n) => { for (;;) { let c = prefixe; while (c.length < n) { c += Math.floor(Math.random() * 10); } if (q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')`) === '0') { return c; } } };
const T = String(Date.now()).slice(-6);
const cip = [0, 1, 2, 3, 4].map(() => libre('99', 7)), ean = [0, 1, 2, 3].map(() => libre('299', 13));
/* code principal, colonnes de droite, CIP et EAN attendus */
const L = [{ p: ean[0], k: [cip[0]], c: cip[0], e: ean[0] }, { p: cip[1], k: [ean[1]], c: cip[1], e: ean[1] }, { p: ean[2], k: [], c: ean[2], e: ean[2] }, { p: cip[3], k: ['', ean[3]], c: cip[3], e: ean[3] }, { p: cip[4], k: [], c: cip[4], e: '' }]
  .map((l, i) => Object.assign(l, { des: `ZZE2E CODES ${'ABCDE'[i].repeat(4)} ${T}`, q: i + 2, pa: 1000 + i * 137, pv: 1400 + i * 211 }));
const ENTETE = 'N° Facture;N° ligne;CIP/EAN13;Libellé du produit;Qté commandée;Qté livrée;Prix de cession;Prix public;N° commande;Tva;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13';
const csv = [ENTETE, ...L.map((l, i) => ['9' + T, i + 1, l.p, l.des, l.q, l.q, l.pa + '.0', l.pv + '.0', '16949', '18.0', ...[0, 1, 2, 3, 4].map((j) => l.k[j] || '')].join(';'))].join('\r\n') + '\r\n';
let commande = null;
function retirer() {
  const ids = q("SELECT IFNULL(GROUP_CONCAT(QUOTE(lg_FAMILLE_ID)), '') FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E CODES %" + T + "' OR str_NAME LIKE 'ZZE2E CODES %" + T + "'");
  if (commande) { exec(`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${commande}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${commande}'; DELETE FROM notification WHERE entity_ref = '${commande}';`); }
  if (ids) { for (const t of TABLES.filter((x) => x !== 't_famille')) { exec(`DELETE FROM \`${t}\` WHERE lg_FAMILLE_ID IN (${ids})`); } exec(`DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids})`); }
  exec(`UPDATE t_parameters SET str_VALUE = '${COMPTEUR}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`);
}
(async () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-codes-'));
  const f = path.join(dossier, `BL BKE e2e-codes-${T}.csv`);
  fs.writeFileSync(f, csv, 'latin1');
  const { b, p, erreurs } = await C.connecter();
  const fen = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /Réconciliation/.test(x.title || '') && x.isVisible())[0]; return w ? w.id : null; });
  const bouton = (t) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: t }).first();
  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
    await p.locator('text=IMPORTER UNE COMMANDE').first().click({ timeout: 30000 });
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('formImport') && Ext.getCmp('formImport').rendered, null, { timeout: 15000 });
    await p.setInputFiles('#xlsxdialog input[type=file]', f);
    for (const [n, v] of [['modeBL', 'UBIPHARM'], ['lg_GROSSISTE_ID', G[1]]]) {
      await p.click('#' + await p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').inputEl.id, n));
      await p.keyboard.type(v.slice(0, n === 'modeBL' ? 4 : 40));
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: v }).first().click({ timeout: 20000 });
    }
    const [rep] = await Promise.all([p.waitForResponse((r) => r.url().includes('/commande?action=import'), { timeout: 120000 }), p.click('#' + await p.evaluate(() => Ext.getCmp('formImport').down('button[text=Importer]').id))]);
    const corps = JSON.parse(await rep.text()); commande = corps.orderId;
    ok('Import : 5 lignes non reconnues', (corps.nonReconnus || []).length === 5, JSON.stringify(corps).slice(0, 300));
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 20000 });
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /Réconciliation/.test(x.title || '') && x.isVisible())[0]; return w && w.verifie === true; }, null, { timeout: 30000 });
    await p.waitForTimeout(600);
    const ouvrirCreer = async (l) => {
      await p.locator('.x-grid-row').filter({ visible: true, hasText: l.des }).first().locator('text=Créer').first().click();
      await p.waitForFunction(() => Ext.ComponentQuery.query('#createForm').some((x) => x.isVisible(true)), null, { timeout: 10000 });
      await p.waitForTimeout(1500);
      return p.evaluate(() => { const x = Ext.ComponentQuery.query('#createForm').filter((y) => y.isVisible(true))[0], v = (n) => { const c = x.down('[name=' + n + ']'); return c ? String(c.getValue() || '') : null; }; return { c: v('int_CIP'), e: v('int_EAN13') }; });
    };
    for (const i of [1, 2, 0]) {
      const v = await ouvrirCreer(L[i]);
      ok(`« Créer », ligne ${i} (code ${L[i].p.length} chiffres, autres : ${L[i].k.filter(Boolean).map((x) => x.length).join(',') || 'aucun'}) : CIP et EAN 13 à leur place`, v.c === L[i].c && v.e === L[i].e, JSON.stringify(v) + ' / ' + L[i].c + ' ' + L[i].e);
      if (i) { await p.evaluate(() => Ext.ComponentQuery.query('#createForm').filter((y) => y.isVisible(true))[0].up('window').close()); await p.waitForTimeout(400); }
    }
    await bouton('Créer le produit').click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('#createForm').length === 0, null, { timeout: 30000 });
    await p.waitForTimeout(1000);
    const id = await fen();
    for (const i of [1, 3, 4]) {
      await p.locator('#' + id + ' .x-grid-row').filter({ visible: true, hasText: L[i].des }).first().locator('.reconcile-coche').click();
    }
    await bouton('Créer les produits cochés (3)').click(); await p.waitForTimeout(600);
    await bouton('Confirmer : créer 3 produits ?').click();
    await p.waitForFunction((x) => { const r = Ext.getCmp(x).down('#rapport'); return r.isVisible() && /Création en masse/.test(r.getEl().dom.innerText); }, id, { timeout: 120000 });
    ok('Création en masse : 3 réussies, 0 échec', /3 réussies, 0 échec/.test(await p.evaluate((x) => Ext.getCmp(x).down('#rapport').getEl().dom.innerText, id)));
    for (const i of [0, 1, 3, 4]) {
      const l = L[i];
      const v = q(`SELECT CONCAT_WS('|', f.int_CIP, IFNULL(f.int_EAN13, ''), f.int_PAF, f.int_PRICE, (SELECT CONCAT(SUM(int_NUMBER), '/', COUNT(*)) FROM t_order_detail d WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND d.lg_ORDER_ID = '${commande}')) FROM t_famille f WHERE f.str_NAME = '${l.des}'`);
      ok(`Base = fichier, ligne ${i} : CIP ${l.c}, EAN « ${l.e} », prix, une ligne de commande de ${l.q}`, v === [l.c, l.e, l.pa, l.pv, l.q + '/1'].join('|'), v);
    }
    ok('Bilan : rien pour la ligne non créée ; 4 lignes de commande', q(`SELECT COUNT(*) FROM t_famille WHERE str_NAME = '${L[2].des}'`) === '0' && q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`) === '4');
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: path.join(os.tmpdir(), 'codes-2712-echec.png') }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close(); retirer(); fs.rmSync(dossier, { recursive: true, force: true });
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_famille WHERE str_NAME LIKE 'ZZE2E CODES %${T}'`) === '0');
  }
  process.exit(C.bilan() ? 1 : 0);
})();
