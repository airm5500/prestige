/* SUIVI DU 16/12, POINT 2 : ASSOCIATION SURE ET « DEFAIRE » DANS LA RECONCILIATION D'UN BL.
 *
 * Demande de l'utilisateur : « si on s'est trompé d'associer, on peut modifier » ; « tout ensemble sans régression ».
 * Vrais clics dans deux onglets (A : ouvert par l'import ; B : icône « Réconcilier les produits non reconnus » de la
 * liste des commandes). P et Q créés par la réconciliation d'un BL Ubipharm ; BL Ubipharm 2 : P reconnu (3 boîtes) et
 * quatre codes inconnus U1 (5 à 610), U2 (7 à 600), U3 (4 à 620), U4 (6 à 605).
 *  (1) association en double : U3 associé dans A puis dans B : le second refusé, P = 7 ;
 *  (2) mauvais produit : U1 associé à Q par erreur ;
 *  (3) « Défaire » U1 dans A (confirmation dans le bouton) pendant que B associe U2 à P, la commande tenue 4 s par une
 *      autre connexion : Q revient exactement à ses codes d'avant, sa ligne disparaît, P = 14, U1 de nouveau à associer ;
 *  (4) bon produit : U1 associé à P, P = 19 ;
 *  (5) réouverture : les lignes associées reviennent avec « Défaire » ;
 *  (6) rapprochement traces / commande, bilan de la commande ;
 *  (7) BL créé depuis la commande : rapprochement ligne par ligne ;
 *  (8) « Défaire » refusé une fois le BL créé ; bilan du stock.
 * Tout est retiré à la fin (produits, commandes, BL, traces, numéro de commande).
 * Lancement seul : node src/test/e2e/import-bl/test-association-defaire-1612.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-assoc-defaire-1612';
const gros = (lib) => q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = '${lib}' AND str_STATUT = 'enable' LIMIT 1`);
const G = { DPCI: gros('DPCI'), UBI: gros('LABOREX-CI YOP') };
const TABLES = q("SELECT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME"
  + " WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID' AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY 1").split(/\r?\n/).filter(Boolean);

const codesPris = new Set();
function codeLibre(longueur) {
  for (;;) {
    const c = (longueur === 8 ? '989' : '99') + String(10000 + Math.floor(Math.random() * 89999));
    if (codesPris.has(c)) { continue; }
    const n = q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')`);
    if (n === '0') { codesPris.add(c); return c; }
  }
}
const ids = () => q(`SELECT IFNULL(GROUP_CONCAT(DISTINCT f.lg_FAMILLE_ID), '') FROM t_famille f LEFT JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID
  WHERE f.str_NAME LIKE '${MARQUE} CONC %' OR f.int_CIP IN (${[...codesPris].map((c) => "'" + c + "'").join(',') || "''"})`).split(',').filter(Boolean);
const commandes = [];
let parametre = null;

function retirer() {
  const l = ids().map((x) => "'" + x + "'").join(',');
  if (l) {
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

const csvUbi = (L) => 'Etab;Facture;Ligne;Code;Designation;Cmde;UG;Livree;PA;PV;NCmd;TVA\r\n'
  + L.map((l, i) => ['E', 'F' + MARQUE, i + 1, l.code, l.des, l.qte, 0, l.qte, l.pa + '.0', l.pv + '.0', 'C1', '18.0'].join(';')).join('\r\n') + '\r\n';
const csvDpci = (L, bl) => L.map((l, i) => [i + 1, l.des, l.code, l.pa.toFixed(1), l.pv.toFixed(1), '18.0', l.qte, l.qte, bl, ''].join(';')).join('\r\n') + '\r\n';
/* fiche et codes du produit : CIP | EAN13 | code Ubipharm (statut) | code DPCI (statut) | nb lignes produit-grossiste */
const fiche = (id) => q(`SELECT CONCAT_WS('|', f.int_CIP, IFNULL(f.int_EAN13, ''), f.str_NAME,
  IFNULL((SELECT GROUP_CONCAT(CONCAT(str_CODE_ARTICLE, ':', str_STATUT)) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = f.lg_FAMILLE_ID AND lg_GROSSISTE_ID = '${G.UBI}'), '-'),
  IFNULL((SELECT GROUP_CONCAT(CONCAT(str_CODE_ARTICLE, ':', str_STATUT)) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = f.lg_FAMILLE_ID AND lg_GROSSISTE_ID = '${G.DPCI}'), '-'),
  (SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = f.lg_FAMILLE_ID)) FROM t_famille f WHERE f.lg_FAMILLE_ID = '${id}'`).split('|');

const { spawn } = require('child_process');
const ENV = require('../outils/poste');
require('../outils/controle-tva-coupe'); /* TVA quelconque : hors sujet ici */
const { ouvrirMenu, cliquer, attendreMessage, repondre } = require('../outils/vues');
const blCrees = [];
function retirerBl() {
  for (const c of commandes) {
    const bls = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS(':', lg_BON_LIVRAISON_ID, str_REF_LIVRAISON)), '') FROM t_bon_livraison WHERE lg_ORDER_ID = '${c}'`).split(',').filter(Boolean);
    for (const x of bls) {
      const [id, ref] = x.split(':');
      exec(`DELETE FROM HMvtProduit WHERE pkey LIKE '${id}%'; DELETE FROM MvtTransaction WHERE pkey = '${id}';`
        + ` DELETE FROM t_warehouse WHERE str_REF_LIVRAISON = '${ref}'; DELETE FROM t_lot WHERE str_REF_LIVRAISON = '${ref}';`
        + ` DELETE FROM notification WHERE entity_ref = '${id}'; DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${id}';`
        + ` DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${id}';`);
    }
  }
}
/* connexion a part qui tient une ligne quelques secondes */
const tenir = (sql) => new Promise((resolve, reject) => {
  const c = spawn('mariadb', [...ENV.MARIADB, ENV.BASE, '-sN', '-e', sql]);
  c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('connexion de blocage : code ' + code)))); c.on('error', reject);
});

(async () => {
  ok('Préconditions : grossistes DPCI et Ubipharm (LABOREX-CI YOP)', G.DPCI && G.UBI, JSON.stringify(G));
  parametre = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  const P = { des: MARQUE + ' CONC DOLIPRANE 500MG CPR B16', x: codeLibre(7), pa: 615, pv: 820 };
  const Q = { des: MARQUE + ' CONC IBUPROFENE 400MG CPR B30', x: codeLibre(7), pa: 1150, pv: 1500 };
  /* quatre lignes inconnues, valeurs differentes ; U4 reste en attente jusqu'au bout */
  const U = [{ n: 'U1', code: codeLibre(7), qte: 5, pa: 610 }, { n: 'U2', code: codeLibre(7), qte: 7, pa: 600 },
    { n: 'U3', code: codeLibre(7), qte: 4, pa: 620 }, { n: 'U4', code: codeLibre(7), qte: 6, pa: 605 }];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-defaire-'));
  const ecrire = (nom, texte) => { const f = path.join(dossier, NOM + '-' + nom + '.csv'); fs.writeFileSync(f, texte); return f; };
  const { b, p, erreurs } = await C.connecter();
  const fenetreDe = (pg) => pg.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /Réconciliation/.test(x.title || '') && x.isVisible())[0]; return w ? w.id : null; });
  const importer = async (fichier, modele, grossiste) => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
    await p.locator('text=IMPORTER UNE COMMANDE').first().click({ timeout: 30000 });
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('formImport') && Ext.getCmp('formImport').rendered, null, { timeout: 15000 });
    await p.setInputFiles('#xlsxdialog input[type=file]', fichier);
    const champ = (n) => p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').inputEl.id, n);
    await p.click('#' + await champ('modeBL'));
    await p.keyboard.type(modele.slice(0, 4));
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + modele + '$') }).first().click();
    await p.click('#' + await champ('lg_GROSSISTE_ID'));
    await p.keyboard.type(grossiste);
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + grossiste + '$') }).first().click({ timeout: 20000 });
    const id = await p.evaluate(() => Ext.getCmp('formImport').down('button[text=Importer]').id);
    const [reponse] = await Promise.all([p.waitForResponse((r) => r.url().includes('/commande?action=import'), { timeout: 120000 }), p.click('#' + id)]);
    const corps = JSON.parse(await reponse.text());
    if (corps.orderId) { commandes.push(corps.orderId); }
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 20000 });
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 20000 });
    await p.waitForLoadState('networkidle').catch(() => {});
    await p.waitForTimeout(1200);
    return corps;
  };
  const fermer = async (pg) => {
    await pg.locator('.x-window .x-btn').filter({ visible: true, hasText: /^\s*Terminer\s*$/ }).last().click();
    await pg.waitForFunction(() => !Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 10000 });
  };
  /* « Associer » d'une ligne jusqu'au bouton arme (« Confirmer : ajouter le code … ? ») ; rend le bouton */
  const armer = async (pg, fen, code, recherche) => {
    await pg.locator('#' + fen + ' .x-grid-row').filter({ hasText: code }).first().locator('text=Associer').first().click();
    await pg.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /^Associer/.test(w.title || '') && w.isVisible()), null, { timeout: 10000 });
    const dlg = await pg.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => /^Associer/.test(w.title || '') && w.isVisible())[0].id);
    await pg.waitForTimeout(700);
    await pg.click('#' + await pg.evaluate((d) => Ext.getCmp(d).down('#searchField').inputEl.id, dlg));
    await pg.keyboard.type(recherche, { delay: 30 });
    await pg.waitForFunction((d) => Ext.getCmp(d).down('#resultGrid').getStore().getCount() > 0, dlg, { timeout: 20000 });
    await pg.waitForTimeout(400);
    await pg.locator('#' + dlg + ' .x-grid-row').first().click();
    const bt = pg.locator('#' + dlg + ' .x-btn').filter({ hasText: /Associer le produit|Confirmer/ }).first();
    await bt.click();
    await pg.waitForTimeout(600);
    const texte = await pg.evaluate((d) => { const x = Ext.getCmp(d).down('#btnAssocier'); return x ? x.getText() : ''; }, dlg);
    return { bt, texte };
  };
  const statut = (pg, fen, code) => pg.evaluate(([id, c]) => { const s = Ext.getCmp(id).getGrid().getStore(); const r = s.getAt(s.findExact('cip', c)); return r ? r.get('statut') : null; }, [fen, code]);
  const associe = (pg, fen, code) => pg.waitForFunction(([id, c]) => { const s = Ext.getCmp(id).getGrid().getStore(); const r = s.getAt(s.findExact('cip', c)); return r && r.get('statut') === 'associe'; }, [fen, code], { timeout: 30000 }).then(() => true, () => false);
  const ligneDe = (cmd, id) => q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(int_NUMBER), 0), IFNULL(SUM(int_PRICE), 0)) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${id}'`);
  /* bouton « Defaire » de la ligne : premier clic (arme), rend le texte du bouton */
  const boutonDefaire = (pg, fen, code) => pg.locator('#' + fen + ' .x-grid-row').filter({ hasText: code }).first().locator('a[data-action=defaire]');
  const texteDefaire = async (pg, fen, code) => { const l = boutonDefaire(pg, fen, code); return (await l.count()) ? (await l.first().innerText()).trim() : '(absent)'; };
  const COL_ASSOC = q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ligne_import_grossiste' AND COLUMN_NAME = 'association'") === '1';
  /* trace d'import de la ligne : fiche | ligne de commande | association enregistree ou non */
  const trace = (cmd, code) => q(`SELECT CONCAT_WS('|', IFNULL(lg_FAMILLE_ID, '-'), IFNULL(lg_ORDERDETAIL_ID, '-'), ${COL_ASSOC ? "IF(association IS NULL, 'sans', 'avec')" : "'sans'"}) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${cmd}' AND code_brut = '${code}'`);
  const ligneP = (cmd) => q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(int_NUMBER), 0), IFNULL(SUM(int_PRICE), 0)) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${P.id}'`);

  /* onglet ou page : liste des commandes, icone « Reconcilier les produits non reconnus » de la commande */
  const ouvrirReconciliation = async (pg, cmd, essai = 0) => {
    await pg.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await pg.waitForFunction(() => Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading() && Ext.getCmp('OderGrid').getStore().getCount() > 0, null, { timeout: 60000 });
    /* la liste peut se recharger juste apres l'ouverture (deuxieme ouverture dans le meme onglet) */
    await pg.waitForFunction((id) => { const st = Ext.getCmp('OderGrid').getStore(); return !st.isLoading() && st.findExact('lg_ORDER_ID', id) >= 0; }, cmd, { timeout: 30000 }).catch(() => {});
    const rang = await pg.evaluate((id) => Ext.getCmp('OderGrid').getStore().findExact('lg_ORDER_ID', id), cmd);
    if (rang < 0 && essai === 0) {
      /* liste restee sur un ancien chargement : la page est rechargee (F5), puis la liste rouverte */
      await pg.reload({ waitUntil: 'domcontentloaded' });
      await pg.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
      return ouvrirReconciliation(pg, cmd, 1);
    }
    if (rang < 0) { throw new Error('commande absente de la liste'); }
    const icone = await pg.evaluate((r) => {
      const n = Ext.getCmp('OderGrid').getView().getNode(r);
      const im = [...n.querySelectorAll('img')].filter((x) => /coches/.test(x.getAttribute('src') || '') || /Réconcilier/.test(x.getAttribute('data-qtip') || ''));
      if (!im.length) { return null; }
      im[0].id = im[0].id || 'zze2e-reconcilier-' + r; return im[0].id;
    }, rang);
    if (!icone) { throw new Error('icône de réconciliation absente'); }
    await pg.locator('#' + icone).scrollIntoViewIfNeeded();
    await pg.locator('#' + icone).click();
    await pg.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 20000 });
    await pg.waitForTimeout(1200);
    return fenetreDe(pg);
  };
  /* codes de la fiche, pour le bilan : CIP, EAN13, lignes produit-grossiste (id, code, statut, PAF, prix) */
  const codes = (id) => q(`SELECT CONCAT_WS('#', IFNULL(f.int_CIP, ''), IFNULL(f.int_EAN13, ''), IFNULL((SELECT GROUP_CONCAT(CONCAT_WS(':', g.lg_FAMILLE_GROSSISTE_ID, g.lg_GROSSISTE_ID, IFNULL(g.str_CODE_ARTICLE, ''), g.str_STATUT, IFNULL(g.int_PAF, ''), IFNULL(g.int_PRICE, '')) ORDER BY g.lg_FAMILLE_GROSSISTE_ID) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID), '')) FROM t_famille f WHERE f.lg_FAMILLE_ID = '${id}'`);
  const stockDe = (id) => q(`SELECT CONCAT_WS('|', IFNULL(SUM(int_NUMBER_AVAILABLE), 0), (SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID = '${id}')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${id}'`);

  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    /* ---------- P et Q crees par la reconciliation d'un BL Ubipharm ---------- */
    await importer(ecrire('ubi', csvUbi([{ code: P.x, des: P.des, qte: 2, pa: P.pa, pv: P.pv }, { code: Q.x, des: Q.des, qte: 2, pa: Q.pa, pv: Q.pv }])), 'UBIPHARM', 'LABOREX-CI YOP');
    let fa = await fenetreDe(p);
    const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();
    await bouton('Vérifier les similarités').click();
    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fa, { timeout: 60000 });
    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
    await bouton('Créer les produits cochés (2)').click(); await p.waitForTimeout(600);
    await bouton('Confirmer : créer 2 produits ?').click();
    await p.waitForFunction((id) => { const r = Ext.getCmp(id).down('#rapport'); return r.isVisible() && /Création en masse/.test(r.getEl().dom.innerText); }, fa, { timeout: 120000 });
    await fermer(p);
    P.id = q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_CIP = '${P.x}'`);
    Q.id = q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_CIP = '${Q.x}'`);
    ok('Produits P et Q créés', !!P.id && !!Q.id, P.id + ' ' + Q.id);
    const codesQ0 = codes(Q.id), stockP0 = stockDe(P.id), stockQ0 = stockDe(Q.id);

    /* ---------- BL Ubipharm : P reconnu (3), U1 a U4 inconnus ---------- */
    const L = [{ code: P.x, des: P.des, qte: 3, pa: P.pa, pv: P.pv }].concat(U.map((u) => ({ code: u.code, des: 'DOLIPRANE 500MG CPR B16 ' + u.n, qte: u.qte, pa: u.pa, pv: P.pv })));
    const corps = await importer(ecrire('bl2', csvUbi(L)), 'UBIPHARM', 'LABOREX-CI YOP');
    const cmd = corps.orderId;
    fa = await fenetreDe(p);
    const nbTraces0 = q(`SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${cmd}'`);
    ok('BL Ubipharm : P reconnu (3 boîtes), quatre lignes inconnues, chacune avec sa trace d\'import',
      ligneP(cmd) === `1|3|${3 * P.pa}` && (corps.nonReconnus || []).length === 4 && (corps.nonReconnus || []).every((x) => x.traceId > 0),
      ligneP(cmd) + ' ' + JSON.stringify((corps.nonReconnus || []).map((x) => [x.cip, x.traceId])));

    /* onglet B : meme reconciliation, ouverte depuis la liste des commandes */
    const p2 = await p.context().newPage();
    p2.on('pageerror', (e) => erreurs.push('onglet B : ' + e.message));
    await p2.setViewportSize({ width: 1366, height: 768 });
    await p2.goto(p.url(), { waitUntil: 'domcontentloaded' });
    await p2.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    let fb = await ouvrirReconciliation(p2, cmd);
    ok('Onglet B : la réconciliation s\'ouvre, quatre lignes à traiter', !!fb && await p2.evaluate((id) => Ext.getCmp(id).getGrid().getStore().getCount(), fb) === 4);

    /* ---------- (1) association en double : U3 dans A, puis dans B ---------- */
    const a3 = await armer(p, fa, U[2].code, P.x);
    ok('A, U3 : « Confirmer : ajouter le code … ? » dans le bouton (choix « Type de code » inchangé)', /^Confirmer : ajouter le code/.test(a3.texte), a3.texte);
    await a3.bt.click();
    ok('A, U3 : ligne « Associé »', await associe(p, fa, U[2].code), await statut(p, fa, U[2].code));
    const apresA3 = ligneP(cmd);
    ok('Commande après A : P = 3 + 4 = 7 boîtes, montant 3 × 615 + 4 × 620', apresA3 === `1|7|${3 * 615 + 4 * 620}`, apresA3);
    ok('Règle du 07/12 : le code U3 remplace le code de P chez Ubipharm, P garde son CIP', fiche(P.id)[0] === P.x && fiche(P.id)[3] === U[2].code + ':enable', fiche(P.id).join('|'));
    ok('Trace de U3 : produit, ligne de commande et association enregistrés', trace(cmd, U[2].code) === `${P.id}|${q(`SELECT lg_ORDERDETAIL_ID FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${P.id}'`)}|avec`, trace(cmd, U[2].code));
    const b3 = await armer(p2, fb, U[2].code, P.x);
    await b3.bt.click().catch(() => {});
    await p2.waitForTimeout(2500);
    const refusB = await p2.evaluate(() => Ext.Msg.isVisible() ? Ext.Msg.msg.getEl().dom.innerText : '');
    ok('(1) Même ligne U3 associée une seconde fois dans B : refusée avec un message, P reste à 7 boîtes',
      ligneP(cmd) === apresA3 && /déjà été traitée/.test(refusB), JSON.stringify({ apresA3, apres: ligneP(cmd), refusB }));
    if (refusB) { await p2.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click().catch(() => {}); }
    for (let k = 0; k < 2; k++) {
      const croix = p2.locator('.x-window').filter({ hasText: /^Associer/ }).locator('.x-tool-close').filter({ visible: true });
      if (await croix.count()) { await croix.last().click().catch(() => {}); await p2.waitForTimeout(400); }
    }

    /* ---------- (2) mauvais produit : U1 associe a Q par erreur dans A ---------- */
    const a1q = await armer(p, fa, U[0].code, Q.x);
    await a1q.bt.click();
    ok('A, U1 associé à Q (erreur) : ligne « Associé », Q a une ligne de 5 boîtes', await associe(p, fa, U[0].code) && ligneDe(cmd, Q.id) === `1|5|${5 * 610}`, ligneDe(cmd, Q.id));
    ok('Après l\'erreur, les codes de Q ont changé (code U1 chez Ubipharm)', codes(Q.id) !== codesQ0 && fiche(Q.id)[3] === U[0].code + ':enable', codes(Q.id));
    const tD = await texteDefaire(p, fa, U[0].code);
    ok('Ligne associée : bouton « Défaire » proposé', tD === 'Défaire', tD);

    /* ---------- (3) Defaire U1 dans A pendant que B associe U2 a P (commande tenue 4 s) ---------- */
    await boutonDefaire(p, fa, U[0].code).first().click().catch(() => {});
    await p.waitForTimeout(500);
    const tD2 = await texteDefaire(p, fa, U[0].code);
    ok('Défaire, premier clic : confirmation dans le bouton (« Confirmer : défaire ? »), rien n\'est encore défait', tD2 === 'Confirmer : défaire ?' && ligneDe(cmd, Q.id) === `1|5|${5 * 610}`, tD2);
    const b2 = await armer(p2, fb, U[1].code, P.x);
    const tenue = tenir(`START TRANSACTION; SELECT lg_ORDER_ID FROM t_order WHERE lg_ORDER_ID = '${cmd}' FOR UPDATE; SELECT SLEEP(4); COMMIT;`);
    await p.waitForTimeout(800);
    await Promise.all([boutonDefaire(p, fa, U[0].code).first().click().catch(() => {}), b2.bt.click()]);
    await tenue;
    const okB2 = await associe(p2, fb, U[1].code);
    const enAttente = await p.waitForFunction(([id, c]) => { const s = Ext.getCmp(id).getGrid().getStore(); const r = s.getAt(s.findExact('cip', c)); return r && r.get('statut') === 'pending'; }, [fa, U[0].code], { timeout: 30000 }).then(() => true, () => false);
    ok('(3) Défaire U1 (A) et associer U2 (B) en même temps : U1 « En attente », Q n\'a plus de ligne, P = 7 + 7 = 14 boîtes',
      enAttente && okB2 && ligneDe(cmd, Q.id) === '0|0|0' && ligneP(cmd) === `1|14|${3 * 615 + 4 * 620 + 7 * 600}`,
      JSON.stringify({ enAttente, okB2, Q: ligneDe(cmd, Q.id), P: ligneP(cmd) }));
    ok('Bilan de Q après « Défaire » : CIP, EAN13 et codes chez les grossistes identiques à avant l\'erreur', codes(Q.id) === codesQ0, JSON.stringify({ avant: codesQ0, apres: codes(Q.id) }));
    ok('Trace de U1 remise à zéro (ligne de nouveau associable)', trace(cmd, U[0].code) === '-|-|sans', trace(cmd, U[0].code));

    /* ---------- (4) bon produit : U1 associe a P ---------- */
    const a1p = await armer(p, fa, U[0].code, P.x);
    await a1p.bt.click();
    ok('A, U1 associé au bon produit P : P = 14 + 5 = 19 boîtes', await associe(p, fa, U[0].code) && ligneP(cmd) === `1|19|${3 * 615 + 4 * 620 + 7 * 600 + 5 * 610}`, ligneP(cmd));

    /* ---------- (5) reouverture : les associations reviennent, avec « Defaire » ---------- */
    await fermer(p);
    fa = await ouvrirReconciliation(p, cmd);
    const vues = await p.evaluate((id) => Ext.getCmp(id).getGrid().getStore().getRange().map((r) => r.get('cip') + ':' + r.get('statut')).sort().join(','), fa);
    const attenduVues = [U[0].code + ':associe', U[1].code + ':associe', U[2].code + ':associe', U[3].code + ':pending'].sort().join(',');
    ok('Réouverture : U1, U2, U3 « Associé » (avec « Défaire »), U4 en attente', vues === attenduVues && await texteDefaire(p, fa, U[1].code) === 'Défaire', JSON.stringify({ vues, attenduVues }));
    await fermer(p);

    /* ---------- ergonomie : fenetre entiere a 1280x600, 1366x768, 1920x1080 ---------- */
    const atteint = (pg, sel) => pg.evaluate((x) => { const e = document.querySelector(x); if (!e) { return 'absent'; }
      const r = e.getBoundingClientRect(); if (r.width === 0 || r.bottom > innerHeight || r.right > innerWidth || r.top < 0 || r.left < 0) { return 'hors écran ' + JSON.stringify([r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]); }
      const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h === e || e.contains(h) ? 'ok' : 'recouvert par ' + (h ? h.className : '?'); }, sel);
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(500);
      const fe = await ouvrirReconciliation(p, cmd);
      const grille = await p.evaluate((id) => Ext.getCmp(id).getGrid().getView().getEl().id, fe);
      await p.mouse.move(...await p.evaluate((g) => { const r = document.getElementById(g).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, grille));
      await p.mouse.wheel(0, 2000); await p.waitForTimeout(400);
      const ligne = await p.evaluate(([id, c]) => { const g = Ext.getCmp(id).getGrid(); const n = g.getView().getNode(g.getStore().findExact('cip', c)); n.scrollIntoView({ block: 'nearest' });
        const a = n.querySelector('a[data-action=defaire]'); a.id = a.id || 'e2e-defaire-' + c; return a.id; }, [fe, U[1].code]);
      const terminer = await p.evaluate((id) => { const b = Ext.getCmp(id).query('button').filter((x) => /Terminer/.test(x.getText ? x.getText() || '' : ''))[0]; return b ? b.getEl().id : null; }, fe);
      const rD = await atteint(p, '#' + ligne), rT = terminer ? await atteint(p, '#' + terminer) : 'absent';
      const largeur = await p.evaluate((id) => { const g = Ext.getCmp(id).getGrid().getView().getEl().dom; return g.scrollWidth <= g.clientWidth + 1; }, fe);
      ok(`Ergonomie ${w}×${h} : « Défaire » et « Terminer » visibles et cliquables, pas de défilement horizontal`, rD === 'ok' && rT === 'ok' && largeur, JSON.stringify({ rD, rT, largeur }));
      await fermer(p);
    }
    await p.setViewportSize({ width: 1366, height: 768 });

    /* ---------- (6) rapprochement ligne par ligne : traces / commande ---------- */
    const parTrace = q(`SELECT IFNULL(SUM(JSON_VALUE(association, '$.quantite')), 0) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${P.id}'${COL_ASSOC ? '' : ' AND 0'}`);
    ok('Rapprochement : commande de P = reconnu (3) + associations enregistrées sur les traces (4 + 7 + 5)', Number(parTrace) === 16 && ligneP(cmd).split('|')[1] === '19', JSON.stringify({ parTrace, P: ligneP(cmd) }));
    ok('Bilan de la commande : une seule ligne (P), autant de traces qu\'à l\'import, U4 sans produit',
      q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}'`) === '1' && q(`SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${cmd}'`) === nbTraces0 && trace(cmd, U[3].code) === '-|-|sans',
      JSON.stringify({ lignes: q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}'`), traces: q(`SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${cmd}'`), nbTraces0 }));

    /* ---------- (7) BL cree depuis la commande (vrais ecrans) ---------- */
    const qteCmd = Number(ligneP(cmd).split('|')[1]);
    const refCmd = q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${cmd}'`);
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Commande en cours');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_order_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const champ = p.locator('#rechecher-inputEl');
    await champ.click(); await champ.fill(''); await p.keyboard.type(refCmd, { delay: 15 }); await p.keyboard.press('Enter');
    const ligneCmd = p.locator('.x-grid-row').filter({ visible: true, hasText: refCmd }).first();
    await ligneCmd.waitFor({ timeout: 30000 });
    await ligneCmd.locator('img[data-qtip="Modifier"]').click();
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelID'); return g && g.isVisible() && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.locator('#' + await p.evaluate(() => Ext.getCmp('btn_creerbl').btnEl.dom.id)).click();
    await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true), null, { timeout: 20000 });
    await p.waitForTimeout(1200);
    const refBl = 'ZZE2EDEF' + String(Date.now()).slice(-6);
    const ht = Number(ligneP(cmd).split('|')[2]);
    const jour = (() => { const j = new Date(); return String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear(); })();
    const saisir = async (id, v) => { await p.locator('#' + id + '-inputEl').click(); await p.locator('#' + id + '-inputEl').fill(''); await p.keyboard.type(v, { delay: 10 }); };
    await saisir('str_REF_LIVRAISON', refBl); await saisir('dt_DATE_LIVRAISON', jour); await saisir('int_MHT', String(ht)); await saisir('int_TVA', '0');
    const repBl = p.waitForResponse((r) => r.url().includes('commande/creerbl'), { timeout: 60000 });
    await p.locator('#' + await p.evaluate(() => Ext.getCmp('fenetreCreerBl').down('#btnEnregistrerBl').btnEl.dom.id)).click();
    if (await p.waitForFunction(() => Ext.Msg.isVisible() && /diff[ée]rent/.test(Ext.Msg.msg.getEl().dom.innerText), null, { timeout: 2500 }).then(() => true, () => false)) {
      await p.evaluate(() => Ext.Msg.down('button[itemId=yes]').btnEl.dom.click());
    }
    await repBl;
    const bl = q(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_ORDER_ID = '${cmd}'`);
    const ligneBl = q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(int_QTE_CMDE), 0)) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${bl}' AND lg_FAMILLE_ID = '${P.id}'`);
    ok(`Rapprochement commande / BL créé : une ligne P de ${qteCmd} boîtes, aucune ligne Q`,
      !!bl && ligneBl === `1|${qteCmd}` && q(`SELECT COUNT(*) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${bl}' AND lg_FAMILLE_ID = '${Q.id}'`) === '0',
      JSON.stringify({ bl, ligneBl, qteCmd }));

    /* ---------- (8) « Defaire » refuse une fois le BL cree (onglet B, reste ouvert) ---------- */
    const avantRefus = ligneP(cmd), codesPAvant = codes(P.id);
    await boutonDefaire(p2, fb, U[1].code).first().click().catch(() => {});
    await p2.waitForTimeout(400);
    await boutonDefaire(p2, fb, U[1].code).first().click().catch(() => {});
    const rapportB = await p2.waitForFunction((id) => { const r = Ext.getCmp(id).down('#rapport'); return r && r.isVisible() && /déjà créé/.test(r.getEl().dom.innerText) ? r.getEl().dom.innerText : false; }, fb, { timeout: 15000 }).then((h) => h.jsonValue(), () => '');
    ok('(8) BL créé : « Défaire » refusé avec un message, commande, codes de P et trace inchangés',
      /déjà créé/.test(rapportB) && ligneP(cmd) === avantRefus && codes(P.id) === codesPAvant && trace(cmd, U[1].code).endsWith('|avec')
      && q(`SELECT COUNT(*) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${bl}' AND lg_FAMILLE_ID = '${P.id}' AND int_QTE_CMDE = ${qteCmd}`) === '1',
      JSON.stringify({ rapportB, avantRefus, apres: ligneP(cmd) }));
    await p2.close();
    ok('Bilan stock : P et Q inchangés (aucune entrée en stock tant que le BL n\'est pas validé)', stockDe(P.id) === stockP0 && stockDe(Q.id) === stockQ0, JSON.stringify({ stockP0, P: stockDe(P.id), stockQ0, Q: stockDe(Q.id) }));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    retirerBl();
    retirer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Remise en état : produits, commandes, BL, traces d\'import, numéro de commande',
      ids().length === 0
      && commandes.every((c) => q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID = '${c}')`) === '0')
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === parametre);
  }
  process.exit(C.bilan() ? 1 : 0);
})();
