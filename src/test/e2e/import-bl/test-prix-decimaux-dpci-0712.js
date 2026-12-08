/* CONTRE-VERIFICATION DU 07/12 : PRIX DECIMAUX D'UN BL DPCI (0,5) PRIS POUR UNE LIGNE D'UG.
 *
 * Une ligne DPCI est une ligne d'unites gratuites si son prix d'achat ET son prix de vente valent 0. La lecture du
 * fichier classait bien la ligne sur les prix decimaux (0.5 : payante), mais la liste des produits non reconnus,
 * aux prix tronques en entiers (0), etait reclassee : une ligne payante a 0,5 devenait une ligne d'UG (boites payees
 * passees en UG, ligne fusionnee a une autre).
 * Par le vrai chemin (compte d'essai, vrais clics), un BL DPCI de 5 lignes, 3 produits inconnus :
 *  - F : 4 payees a 0.5 / 0.5, puis 2 UG (0 / 0) ;
 *  - G : 3 payees a 0.5 / 0.9 ;
 *  - H : 6 payees a 1250 / 1700, puis 1 UG.
 * Rapprochement reponse de l'import = ecran (« Qte liv. », UG) = fichier de reconciliation rouvert ; bilan : aucune
 * ligne de commande pour ces produits inconnus. Tout est retire a la fin.
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-prix-decimaux-0712';
const DPCI = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'DPCI' AND str_STATUT = 'enable' LIMIT 1");
const TABLES = q("SELECT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME"
  + " WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID' AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY 1").split(/\r?\n/).filter(Boolean);

const codesPris = new Set();
function codeLibre() {
  for (;;) {
    const c = '99' + String(10000 + Math.floor(Math.random() * 89999));
    if (codesPris.has(c)) { continue; }
    const n = q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')`);
    if (n === '0') { codesPris.add(c); return c; }
  }
}
const produitsDesCodes = (codes) => q(`SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE int_CIP IN (${codes.map((c) => "'" + c + "'").join(',')})`).split(',').filter(Boolean);
const commandes = [];
let parametre = null;

function retirer() {
  const ids = produitsDesCodes([...codesPris]);
  if (ids.length) {
    const l = ids.map((x) => "'" + x + "'").join(',');
    for (const t of TABLES.filter((x) => x !== 't_famille')) { exec(`DELETE FROM \`${t}\` WHERE lg_FAMILLE_ID IN (${l})`); }
    exec(`DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${l})`);
  }
  for (const c of commandes) {
    exec(`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${c}';`);
  }
  if (parametre !== null) {
    exec("UPDATE t_parameters SET str_VALUE = '" + parametre.replace(/'/g, "''") + "' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  }
  try {
    for (const f of fs.readdirSync(WEB_INF).filter((x) => x.startsWith(NOM))) { fs.unlinkSync(path.join(WEB_INF, f)); }
  } catch (e) { /* dossier absent */ }
}

/* lignes DPCI : [0] ligne ; [1] designation ; [2] code ; [3] PA ; [4] PV ; [5] TVA ; [6] qte ; [7] cmdee ; [8] n° BL */
const dpci = (L, bl) => L.map((l, i) => [i + 1, l.des, l.code, l.pa.toFixed(1), l.pv.toFixed(1), l.tva, l.qte, l.qte, bl, ''].join(';')).join('\r\n') + '\r\n';

(async () => {
  ok('Préconditions : grossiste DPCI', !!DPCI, DPCI);
  parametre = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  const P = {
    F: { des: MARQUE + ' DEC FOXTROT CPR B10', code: codeLibre(), pa: 0.5, pv: 0.5, tva: '18.0', payees: 4, ug: 2 },
    G: { des: MARQUE + ' DEC GOLF SACHET', code: codeLibre(), pa: 0.5, pv: 0.9, tva: '0.0', payees: 3, ug: 0 },
    H: { des: MARQUE + ' DEC HOTEL SIROP 100ML', code: codeLibre(), pa: 1250, pv: 1700, tva: '9.0', payees: 6, ug: 1 },
  };
  const payee = (k) => ({ des: P[k].des, code: P[k].code, pa: P[k].pa, pv: P[k].pv, tva: P[k].tva, qte: P[k].payees });
  const gratuite = (k, n) => ({ des: P[k].des, code: P[k].code, pa: 0, pv: 0, tva: P[k].tva, qte: n });
  const LIGNES = [payee('F'), gratuite('F', 2), payee('G'), payee('H'), gratuite('H', 1)];
  const ORDRE = ['F', 'G', 'H'];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-dec-'));
  const fichier = path.join(dossier, NOM + '-dpci.csv');
  fs.writeFileSync(fichier, dpci(LIGNES, 'BLZZE2EDEC0712'));

  const { b, p, erreurs } = await C.connecter();
  const fenetre = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /Réconciliation/.test(x.title || '') && x.isVisible())[0]; return w ? w.id : null; });
  const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();
  let lien = null;
  const importer = async () => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
    await p.locator('text=IMPORTER UNE COMMANDE').first().click({ timeout: 30000 });
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('formImport') && Ext.getCmp('formImport').rendered, null, { timeout: 15000 });
    await p.setInputFiles('#xlsxdialog input[type=file]', fichier);
    const champ = (n) => p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').inputEl.id, n);
    await p.click('#' + await champ('modeBL'));
    await p.keyboard.type('DPCI');
    await p.locator('.x-boundlist-item:visible', { hasText: /^DPCI$/ }).first().click();
    await p.click('#' + await champ('lg_GROSSISTE_ID'));
    await p.keyboard.type('DPCI');
    await p.locator('.x-boundlist-item:visible', { hasText: /^DPCI$/ }).first().click({ timeout: 20000 });
    const id = await p.evaluate(() => Ext.getCmp('formImport').down('button[text=Importer]').id);
    const [reponse] = await Promise.all([
      p.waitForResponse((r) => r.url().includes('/commande?action=import'), { timeout: 120000 }),
      p.click('#' + id),
    ]);
    const corps = JSON.parse(await reponse.text());
    if (corps.orderId) { commandes.push(corps.orderId); }
    /* message affiche apres l'import : texte et adresse du lien « produits non pris en compte » */
    await p.waitForFunction(() => Ext.MessageBox.isVisible() && Ext.MessageBox.msg.getEl().dom.querySelector('a'), null, { timeout: 20000 }).catch(() => {});
    lien = await p.evaluate(() => { const a = Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.querySelector('a') : null; return a ? { texte: a.innerText.trim(), href: a.href } : null; });
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 20000 });
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 20000 });
    await p.waitForLoadState('networkidle').catch(() => {});
    await p.waitForTimeout(1200);
    return corps;
  };
  /* lignes AFFICHEES par la grille (noeuds du DOM), dans l'ordre : code, qte livree, UG, statut, badges */
  const affichees = () => p.evaluate((id) => {
    const g = Ext.getCmp(id).getGrid(), v = g.getView(), cols = g.columns.filter((c) => !c.hidden);
    const idx = (d) => cols.findIndex((c) => c.dataIndex === d);
    return Array.from(v.getEl().dom.querySelectorAll('.x-grid-row')).filter((n) => n.offsetHeight > 0).map((n) => {
      const td = n.querySelectorAll('td.x-grid-cell'), t = (d) => (td[idx(d)] ? td[idx(d)].innerText.trim() : null);
      return { cip: t('cip'), qte: t('cmdeL'), ug: t('ug'), statut: t('statut'),
        inc: !!n.querySelector('.reconcile-badge-incomplet'), vert: !!n.querySelector('.reconcile-badge-vert') };
    });
  }, fenetre_id);
  const codesAffiches = async () => (await affichees()).map((x) => x.cip);
  const attendus = (ks) => ks.map((k) => P[k].code);
  const nomFiltre = (t) => (t instanceof RegExp ? 'Tous' : t);
  const filtre = async (texte) => { await bouton(texte).click(); await p.waitForTimeout(400); return codesAffiches(); };
  let fenetre_id = null;

  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    const corps = await importer();
    const commande = corps.orderId;
    fenetre_id = await fenetre();
    const nr = (corps.nonReconnus || []).map((x) => [x.cip, Number(x.cmdeL), Number(x.ug)]);
    const attendu = ORDRE.map((k) => [P[k].code, P[k].payees, P[k].ug]);
    ok("Réponse de l'import : 3 produits, F 4 payées + 2 UG, G 3 payées, H 6 payées + 1 UG (prix à 0,5 = ligne payée)",
      JSON.stringify(nr) === JSON.stringify(attendu), JSON.stringify(nr));
    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 10000 }).catch(() => {});
    const g = await affichees();
    for (const k of ORDRE) {
      const r = g.filter((x) => x.cip === P[k].code);
      ok(`Écran, ${k} (PA ${P[k].pa}, PV ${P[k].pv}) : une ligne, « Qté liv. » ${P[k].payees}, UG ${P[k].ug}`,
        r.length === 1 && r[0].qte === String(P[k].payees) && r[0].ug === String(P[k].ug), JSON.stringify(r));
    }
    ok("Écran : 3 lignes, rien d'autre", g.length === 3, JSON.stringify(g.map((x) => x.cip)));
    const relu = await p.evaluate(async (id) => (await fetch('../commande?action=reconciliation&orderId=' + id)).json(), commande);
    const restants = (relu.nonReconnus || []).map((x) => [x.cip, Number(x.cmdeL), Number(x.ug)]);
    ok("Réconciliation rouverte = réponse de l'import", JSON.stringify(restants) === JSON.stringify(attendu), JSON.stringify(restants));
    ok('Bilan : aucune ligne de commande pour ces produits inconnus', q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`) === '0');
    await p.locator('.x-window .x-btn').filter({ visible: true, hasText: /^\s*Terminer\s*$/ }).last().click().catch(() => {});
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    retirer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Remise en état : produits, commandes, traces d\'import, numéro de commande',
      produitsDesCodes([...codesPris]).length === 0
      && commandes.every((c) => q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c}')`) === '0')
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === parametre);
  }
  process.exit(C.bilan() ? 1 : 0);
})();
