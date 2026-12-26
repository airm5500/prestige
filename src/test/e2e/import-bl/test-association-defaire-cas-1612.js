/* SUIVI DU 16/12, POINT 2, CONTRE-VERIFICATION CODEX : CAS LIMITES DE L'ASSOCIATION SURE ET DE « DEFAIRE ».
 *
 * Vrais clics (deux onglets). P, Q, R crees par la reconciliation d'un BL Ubipharm. Commande 1 : ALPHA (5 a 610) et
 * BRAVO (2 a 625) de meme code A1, CHARLIE (A2, 4 a 600), DELTA (A3, 3 a 620) ; P absent de la commande.
 *  (3) deux lignes de meme code associees a P : « Defaire » de la plus ancienne refuse ; dans l'ordre inverse, tout
 *      revient (ligne de P retiree, codes d'avant) ;
 *  (4) « Defaire » confirme dans un onglet perime (l'association affichee a ete defaite puis refaite vers Q) : refuse ;
 *  (2) fenetre perimee qui enregistre sa vue : une ligne defaite ailleurs reste a traiter, avec ses valeurs d'origine ;
 *  (1) toutes les lignes associees : la reconciliation se rouvre et « Defaire » reste accessible ;
 *  (6) « Defaire » refuse s'il rendait a P un code repris depuis par un autre produit (R, commande 2) ;
 *  (5) association refusee apres la creation du BL (onglet reste ouvert) ;
 *  (7) ajout avec la trace d'une autre commande (requete forgee, pas de chemin d'ecran) : refuse ;
 *  (8) fenetre perimee qui vide le fichier : « Creer les BL importes » voit encore la ligne defaite a traiter ;
 *  (9) meme code retenu pour P par deux commandes : « Defaire » de la plus ancienne refuse.
 * Tout est retire a la fin. Lancement seul : node src/test/e2e/import-bl/test-association-defaire-cas-1612.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-assoc-cas-1612';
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
  const R = { des: MARQUE + ' CONC SPASFON LYOC 80MG B10', x: codeLibre(7), pa: 1680, pv: 2100 };
  const A1 = codeLibre(7), A2 = codeLibre(7), A3 = codeLibre(7), A4 = codeLibre(7), A5 = codeLibre(7), A6 = codeLibre(7);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-cas-'));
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
  const ligneDeAncien = (cmd, id) => q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(int_NUMBER), 0), IFNULL(SUM(int_PRICE), 0)) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${id}'`);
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
    if (rang < 0) { throw new Error('commande absente de la liste : ' + q(`SELECT CONCAT_WS('|', str_STATUT, (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}'), (SELECT GROUP_CONCAT(CONCAT_WS(':', IFNULL(lg_FAMILLE_ID, '-'), IF(association IS NULL, 's', 'a'))) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${cmd}')) FROM t_order WHERE lg_ORDER_ID = '${cmd}'`)); }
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

  const boutonIgnorer = async (pg, fen, lib) => { await pg.locator('#' + fen + ' .x-grid-row').filter({ hasText: lib }).first().locator('a[data-action=ignorer]').first().click(); await pg.waitForTimeout(800); };
  const parLib = (pg, fen, lib) => pg.evaluate(([id, l]) => { const s = Ext.getCmp(id).getGrid().getStore(); const r = s.getAt(s.findBy((x) => x.get('libelle') === l)); return r ? r.get('statut') : '(absente)'; }, [fen, lib]);
  const attendreStatut = (pg, fen, lib, st) => pg.waitForFunction(([id, l, s]) => { const st0 = Ext.getCmp(id).getGrid().getStore(); const r = st0.getAt(st0.findBy((x) => x.get('libelle') === l)); return r && r.get('statut') === s; }, [fen, lib, st], { timeout: 20000 }).then(() => true, () => false);
  const rapport = (pg, fen) => pg.evaluate((id) => { const r = Ext.getCmp(id).down('#rapport'); return r && r.isVisible() ? r.getEl().dom.innerText : ''; }, fen);
  const fermerMsg = async (pg) => { if (await pg.evaluate(() => Ext.Msg.isVisible())) { const t = await pg.evaluate(() => Ext.Msg.msg.getEl().dom.innerText); await pg.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click().catch(() => {}); await pg.waitForTimeout(300); return t; } return ''; };
  const fermerAssocier = async (pg) => { for (let k = 0; k < 2; k++) { const c = pg.locator('.x-window').filter({ hasText: /^Associer/ }).locator('.x-tool-close').filter({ visible: true }); if (await c.count()) { await c.last().click().catch(() => {}); await pg.waitForTimeout(300); } } };
  /* association complete d'une ligne (designee par son libelle) au produit cherche par son code */
  const associer = async (pg, fen, lib, recherche) => { const a = await armer(pg, fen, lib, recherche); await a.bt.click().catch(() => {}); await pg.waitForTimeout(1500); const m = await fermerMsg(pg); await fermerAssocier(pg); return m; };
  /* « Defaire » : deux clics (le premier arme le bouton) */
  const defaire = async (pg, fen, lib) => { await boutonDefaire(pg, fen, lib).first().click().catch(() => {}); await pg.waitForTimeout(400); await boutonDefaire(pg, fen, lib).first().click().catch(() => {}); await pg.waitForTimeout(1800); };
  /* remise d'une ligne a traiter quel que soit l'etat laisse par le point precedent (le test continue) */
  const remettre = async (pg, fen, lib) => { for (let k = 0; k < 3 && await parLib(pg, fen, lib) === 'associe'; k++) { await defaire(pg, fen, lib); } };
  const ligneDe = (cmd, id) => q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(int_NUMBER), 0), IFNULL(SUM(int_PRICE), 0), IFNULL(MAX(int_PAF_DETAIL), 0)) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${id}'`);
  const ubiDe = (id) => q(`SELECT IFNULL(GROUP_CONCAT(str_CODE_ARTICLE ORDER BY str_CODE_ARTICLE), '-') FROM t_famille_grossiste WHERE lg_FAMILLE_ID = '${id}' AND lg_GROSSISTE_ID = '${G.UBI}'`);
  const porteurs = (code) => q(`SELECT COUNT(DISTINCT lg_FAMILLE_ID) FROM t_famille_grossiste WHERE lg_GROSSISTE_ID = '${G.UBI}' AND str_CODE_ARTICLE = '${code}'`);
  const nouvelOnglet = async () => {
    const pg = await p.context().newPage();
    pg.on('pageerror', (e) => erreurs.push('autre onglet : ' + e.message));
    await pg.setViewportSize({ width: 1366, height: 768 });
    await pg.goto(p.url(), { waitUntil: 'domcontentloaded' });
    await pg.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    return pg;
  };
  const creerBl = async (cmd) => {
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
    const ht = q(`SELECT IFNULL(SUM(int_PRICE), 0) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}'`);
    const jour = (() => { const j = new Date(); return String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear(); })();
    const saisir = async (id, v) => { await p.locator('#' + id + '-inputEl').click(); await p.locator('#' + id + '-inputEl').fill(''); await p.keyboard.type(v, { delay: 10 }); };
    await saisir('str_REF_LIVRAISON', 'ZZE2ECAS' + String(Date.now()).slice(-6)); await saisir('dt_DATE_LIVRAISON', jour); await saisir('int_MHT', ht); await saisir('int_TVA', '0');
    const repBl = p.waitForResponse((r) => r.url().includes('commande/creerbl'), { timeout: 60000 });
    await p.locator('#' + await p.evaluate(() => Ext.getCmp('fenetreCreerBl').down('#btnEnregistrerBl').btnEl.dom.id)).click();
    if (await p.waitForFunction(() => Ext.Msg.isVisible() && /diff[ée]rent/.test(Ext.Msg.msg.getEl().dom.innerText), null, { timeout: 2500 }).then(() => true, () => false)) {
      await p.evaluate(() => Ext.Msg.down('button[itemId=yes]').btnEl.dom.click());
    }
    await repBl;
    return q(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_ORDER_ID = '${cmd}'`);
  };

  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    /* ---------- P, Q, R crees par la reconciliation d'un BL Ubipharm ---------- */
    await importer(ecrire('ubi', csvUbi([P, Q, R].map((x) => ({ code: x.x, des: x.des, qte: 2, pa: x.pa, pv: x.pv })))), 'UBIPHARM', 'LABOREX-CI YOP');
    let fa = await fenetreDe(p);
    const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();
    await bouton('Vérifier les similarités').click();
    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fa, { timeout: 60000 });
    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
    await bouton('Créer les produits cochés (3)').click(); await p.waitForTimeout(600);
    await bouton('Confirmer : créer 3 produits ?').click();
    await p.waitForFunction((id) => { const r = Ext.getCmp(id).down('#rapport'); return r.isVisible() && /Création en masse/.test(r.getEl().dom.innerText); }, fa, { timeout: 120000 });
    await fermer(p);
    for (const x of [P, Q, R]) { x.id = q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_CIP = '${x.x}'`); }
    ok('Produits P, Q, R créés', !!P.id && !!Q.id && !!R.id);
    const codesP0 = codes(P.id);

    /* ---------- commande 1 : R reconnu, ALPHA et BRAVO (meme code A1), CHARLIE (A2), DELTA (A3) ; P absent ---------- */
    /* R reconnu (1 boite) : la liste des commandes en cours ne montre pas une commande sans ligne (comportement
       d'avant) ; il garde la commande 1 visible quand toutes ses lignes inconnues sont defaites */
    const L1 = [{ code: R.x, des: R.des, qte: 1, pa: R.pa }, { code: A1, des: 'LIGNE ALPHA', qte: 5, pa: 610 }, { code: A1, des: 'LIGNE BRAVO', qte: 2, pa: 625 },
      { code: A2, des: 'LIGNE CHARLIE', qte: 4, pa: 600 }, { code: A3, des: 'LIGNE DELTA', qte: 3, pa: 620 }].map((l) => Object.assign({ pv: 900 }, l));
    const c1 = (await importer(ecrire('c1', csvUbi(L1)), 'UBIPHARM', 'LABOREX-CI YOP')).orderId;
    fa = await fenetreDe(p);
    ok('Commande 1 : quatre lignes inconnues (deux de même code)', await p.evaluate((id) => Ext.getCmp(id).getGrid().getStore().getCount(), fa) === 4);

    /* (3) deux lignes de meme code associees a P, puis « Defaire » de la premiere */
    await associer(p, fa, 'LIGNE ALPHA', P.x);
    await associer(p, fa, 'LIGNE BRAVO', P.x);
    ok('(3) ALPHA et BRAVO associées à P : 7 boîtes, 5 × 610 + 2 × 625, prix d\'achat 610', ligneDe(c1, P.id) === `1|7|${5 * 610 + 2 * 625}|610`, ligneDe(c1, P.id));
    await defaire(p, fa, 'LIGNE ALPHA');
    ok('(3) « Défaire » de ALPHA (la plus ancienne) refusé tant que BRAVO est associée : commande et codes de P inchangés',
      ligneDe(c1, P.id) === `1|7|${5 * 610 + 2 * 625}|610` && await parLib(p, fa, 'LIGNE ALPHA') === 'associe' && ubiDe(P.id) === A1,
      JSON.stringify({ ligne: ligneDe(c1, P.id), statut: await parLib(p, fa, 'LIGNE ALPHA'), ubi: ubiDe(P.id), rapport: await rapport(p, fa) }));
    await defaire(p, fa, 'LIGNE BRAVO');
    await defaire(p, fa, 'LIGNE ALPHA');
    ok('(3) BRAVO puis ALPHA défaites : P n\'est plus dans la commande, ses codes sont ceux d\'avant',
      ligneDe(c1, P.id) === '0|0|0|0' && codes(P.id) === codesP0, JSON.stringify({ ligne: ligneDe(c1, P.id), avant: codesP0, apres: codes(P.id) }));

    for (const lib of ['LIGNE BRAVO', 'LIGNE ALPHA']) { await remettre(p, fa, lib); }
    /* (4) onglet perime : B voit CHARLIE associee a P ; A la defait et l'associe a Q ; B confirme « Defaire » */
    await associer(p, fa, 'LIGNE CHARLIE', P.x);
    const p2 = await nouvelOnglet();
    let fb = await ouvrirReconciliation(p2, c1);
    ok('(4) Onglet B : CHARLIE « Associé » avec « Défaire »', await parLib(p2, fb, 'LIGNE CHARLIE') === 'associe' && await texteDefaire(p2, fb, 'LIGNE CHARLIE') === 'Défaire');
    await defaire(p, fa, 'LIGNE CHARLIE');
    await associer(p, fa, 'LIGNE CHARLIE', Q.x);
    const qAvant = ligneDe(c1, Q.id), codesQ1 = codes(Q.id);
    await defaire(p2, fb, 'LIGNE CHARLIE');
    ok('(4) « Défaire » d\'un onglet périmé (affichait l\'association à P) refusé : l\'association à Q reste',
      qAvant === `1|4|2400|600` && ligneDe(c1, Q.id) === qAvant && codes(Q.id) === codesQ1,
      JSON.stringify({ qAvant, Q: ligneDe(c1, Q.id), rapportB: await rapport(p2, fb) }));

    /* (2) fenetre perimee : A defait CHARLIE ; B (qui la voit encore associee) enregistre sa vue en ignorant DELTA */
    fb = await (async () => { await fermer(p2).catch(() => {}); return ouvrirReconciliation(p2, c1); })();
    await defaire(p, fa, 'LIGNE CHARLIE');
    await boutonIgnorer(p2, fb, 'LIGNE DELTA');
    await p2.waitForTimeout(1500);
    await fermer(p);
    fa = await ouvrirReconciliation(p, c1);
    const vues2 = await p.evaluate((id) => Ext.getCmp(id).getGrid().getStore().getRange().map((r) => r.get('libelle') + ':' + r.get('statut')).sort().join(','), fa);
    ok('(2) Fenêtre périmée : CHARLIE (défaite dans A) reste à traiter à la réouverture, avec ses prix d\'origine',
      /LIGNE CHARLIE:pending/.test(vues2) && await p.evaluate((id) => { const s = Ext.getCmp(id).getGrid().getStore(); const r = s.getAt(s.findBy((x) => x.get('libelle') === 'LIGNE CHARLIE')); return r && r.get('prixUn') === 900 && r.get('prixAchat') === 600 && r.get('cmde') === 4; }, fa),
      vues2);

    /* (1) toutes les lignes associees, fenetre fermee puis rouverte : « Defaire » reste accessible */
    for (const lib of ['LIGNE ALPHA', 'LIGNE BRAVO', 'LIGNE CHARLIE']) { if (await parLib(p, fa, lib) === 'pending') { await associer(p, fa, lib, P.x); } }
    if (await parLib(p, fa, 'LIGNE DELTA') === 'ignore') { await boutonIgnorer(p, fa, 'LIGNE DELTA'); }
    await associer(p, fa, 'LIGNE DELTA', P.x);
    ok('(1) Commande 1 : les quatre lignes associées à P (14 boîtes)', ligneDe(c1, P.id).split('|')[1] === '14', ligneDe(c1, P.id));
    await fermer(p);
    const ouvert = await ouvrirReconciliation(p, c1).catch(async () => { await fermerMsg(p); return null; });
    ok('(1) Dernière ligne associée : la réconciliation se rouvre, les quatre lignes « Associé » avec « Défaire »',
      !!ouvert && await p.evaluate((id) => Ext.getCmp(id).getGrid().getStore().getRange().every((r) => r.get('statut') === 'associe'), ouvert) && await texteDefaire(p, ouvert, 'LIGNE DELTA') === 'Défaire',
      String(!!ouvert));
    if (ouvert) { await fermer(p); }

    /* ---------- commande 2 ---------- */
    /* (6) avant DELTA, P portait A2 chez Ubipharm (CHARLIE) ; DELTA l'a remplace par A3. Une ligne A2 d'un autre BL est
       associee a R, qui prend A2 */
    const L2 = [{ code: A2, des: 'LIGNE ECHO', qte: 6, pa: 640 }, { code: A4, des: 'LIGNE FOX', qte: 2, pa: 650 }].map((l) => Object.assign(l, { pv: 900 }));
    const c2 = (await importer(ecrire('c2', csvUbi(L2)), 'UBIPHARM', 'LABOREX-CI YOP')).orderId;
    let f2 = await fenetreDe(p);
    await associer(p, f2, 'LIGNE ECHO', R.x);
    ok('(6) ECHO (code A2) associée à R : R porte A2 chez Ubipharm', ubiDe(R.id) === A2, ubiDe(R.id));
    /* onglet B ouvert sur la commande 2, FOX en attente */
    await fermer(p2).catch(() => {});
    const fb2 = await ouvrirReconciliation(p2, c2);
    await fermer(p);
    fa = await ouvrirReconciliation(p, c1).catch(async () => { await fermerMsg(p); return null; });
    if (!fa) {
      ok('(6) « Défaire » DELTA : la réconciliation de la commande 1 ne se rouvre pas (voir (1))', false);
    } else {
      const avant6 = ligneDe(c1, P.id);
      await defaire(p, fa, 'LIGNE DELTA');
      ok('(6) « Défaire » DELTA refusé : il rendrait à P le code A2, repris depuis par R (jamais deux produits pour un code)',
        porteurs(A2) === '1' && ubiDe(R.id) === A2 && ligneDe(c1, P.id) === avant6,
        JSON.stringify({ porteurs: porteurs(A2), P: ubiDe(P.id), R: ubiDe(R.id), ligne: ligneDe(c1, P.id), rapport: await rapport(p, fa) }));
      await fermer(p);
    }

    /* (5) BL de la commande 2 cree dans A ; B associe ensuite FOX */
    const bl2 = await creerBl(c2);
    ok('BL de la commande 2 créé', !!bl2, bl2);
    const avant5 = q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(int_NUMBER), 0)) FROM t_order_detail WHERE lg_ORDER_ID = '${c2}'`);
    const m5 = await associer(p2, fb2, 'LIGNE FOX', P.x);
    const apres5 = q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(int_NUMBER), 0)) FROM t_order_detail WHERE lg_ORDER_ID = '${c2}'`);
    ok('(5) Association après création du BL refusée : commande 2 et codes de P inchangés', apres5 === avant5 && /bon de livraison/i.test(m5), JSON.stringify({ avant5, apres5, m5 }));
    await p2.close();

    /* (7) « Creer » avec la trace d'une autre commande (requete forgee) : refuse */
    const tr1 = q(`SELECT id FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c1}' ORDER BY id LIMIT 1`);
    const avant7 = q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_order_detail WHERE lg_ORDER_ID = '${c2}'`);
    const r7 = await p.evaluate(async ([o, f, t]) => (await fetch('../api/v1/commande/reconcilier-ligne', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: o, familleId: f, qty: 3, prixAchat: 500, ug: 0, traceId: Number(t) }) })).text(), [c2, Q.id, tr1]);
    ok('(7) Ajout avec une trace d\'une autre commande : refusé, rien n\'est ajouté', /"success":false/.test(r7) && q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_order_detail WHERE lg_ORDER_ID = '${c2}'`) === avant7, r7);

    /* ---------- commandes 3 et 4, importees avant toute association : R reconnu + inconnues ---------- */
    const c3 = (await importer(ecrire('c3', csvUbi([{ code: R.x, des: R.des, qte: 1, pa: R.pa, pv: R.pv }, { code: A5, des: 'LIGNE GOLF', qte: 3, pa: 700, pv: 900 },
      { code: A6, des: 'LIGNE HOTEL', qte: 5, pa: 710, pv: 900 }])), 'UBIPHARM', 'LABOREX-CI YOP')).orderId;
    await fermer(p);
    const c4 = (await importer(ecrire('c4', csvUbi([{ code: R.x, des: R.des, qte: 1, pa: R.pa, pv: R.pv }, { code: A6, des: 'LIGNE INDIA', qte: 2, pa: 720, pv: 900 }])), 'UBIPHARM', 'LABOREX-CI YOP')).orderId;
    await fermer(p);
    /* (8) A associe GOLF ; B ouvre (GOLF associee, HOTEL en attente) ; A defait GOLF ; B associe HOTEL sans rouvrir
       (sa sauvegarde ne contient plus aucune ligne) ; la creation des BL en lot doit voir GOLF a traiter */
    let f3 = await ouvrirReconciliation(p, c3);
    await associer(p, f3, 'LIGNE GOLF', P.x);
    const p3 = await nouvelOnglet();
    const fb3 = await ouvrirReconciliation(p3, c3);
    await defaire(p, f3, 'LIGNE GOLF');
    await associer(p3, fb3, 'LIGNE HOTEL', P.x);
    await p3.waitForTimeout(1500);
    await fermer(p3).catch(() => {});
    await fermer(p).catch(() => {});
    ok('(8) Précondition : GOLF défaite (trace libre), HOTEL associée', trace(c3, A5) === '-|-|sans' && trace(c3, A6).endsWith('|avec'), trace(c3, A5) + ' / ' + trace(c3, A6));
    /* sans rouvrir la reconciliation (la relecture remettrait GOLF dans le fichier) */
    /* « Créer les BL importés » : droit de l'import en masse, porte par le compte support */
    const sa = await C.connecter(ENV.LOGIN_SUPPORT);
    const ps = sa.p;
    await ps.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await ps.waitForFunction(() => Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
    await ps.waitForTimeout(1500); /* reponse de import-bl/autorisation, qui montre le bouton */
    await ps.locator('#OderGrid').getByText('CRÉER LES BL IMPORTÉS', { exact: true }).click({ timeout: 30000 });
    await ps.waitForFunction(() => { const w = Ext.getCmp('fenetreCreationBlImportes'); return w && w.isVisible(true) && !w.down('#grilleBlImportes').getStore().isLoading(); }, null, { timeout: 30000 });
    await ps.waitForTimeout(800);
    const etat3 = await ps.evaluate((o) => { const s = Ext.getCmp('fenetreCreationBlImportes').down('#grilleBlImportes').getStore(); const r = s.getAt(s.findExact('orderId', o)); return r ? r.get('etat') + '|' + r.get('coche') : '(absente)'; }, c3);
    ok('(8) « Créer les BL importés » : la commande 3 reste « à réconcilier » (GOLF défaite ailleurs), non cochée', /^A_RECONCILIER\|false$/.test(etat3), etat3);
    await sa.b.close();
    await p3.close();

    /* (9) la commande 4 retient aussi A6 comme code de P (INDIA) ; « Defaire » HOTEL (commande 3) ne doit pas rendre a P
       son code d'avant tant que la commande 4 s'appuie sur A6 */
    const f4 = await ouvrirReconciliation(p, c4);
    await associer(p, f4, 'LIGNE INDIA', P.x);
    await fermer(p);
    ok('(9) INDIA (commande 4) associée à P, qui porte A6 chez Ubipharm', ubiDe(P.id) === A6 && trace(c4, A6).endsWith('|avec'), ubiDe(P.id));
    f3 = await ouvrirReconciliation(p, c3);
    const avant9 = ligneDe(c3, P.id);
    await defaire(p, f3, 'LIGNE HOTEL');
    ok('(9) « Défaire » HOTEL refusé : une association plus récente d\'une autre commande (INDIA) s\'appuie sur le même code de P',
      ubiDe(P.id) === A6 && ligneDe(c3, P.id) === avant9 && trace(c3, A6).endsWith('|avec'),
      JSON.stringify({ ubi: ubiDe(P.id), ligne: ligneDe(c3, P.id), avant9, rapport: await rapport(p, f3) }));
    await fermer(p);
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
