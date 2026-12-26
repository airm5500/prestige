/* SUIVI DU 16/12, POINT 3 : UN PRODUIT RECU A DEUX PRIX D'ACHAT DANS LE MEME BL.
 *
 * Le BL Ubipharm porte deux fois le même produit P : 3 boîtes à 327 F, puis 200 boîtes à 320 F (cas réel du 16/12).
 * L'import cumule une seule ligne de commande : 203 boîtes, montant 3 × 327 + 200 × 320 = 64 981 F, prix d'achat de la
 * première ligne (327). Le BL est créé depuis la commande (HT saisi 64 981), puis entré en stock (vrais écrans).
 * Rapprochement du montant d'achat partout où il apparaît : commande, ligne de BL (quantité × prix d'achat, base de
 * l'écran de contrôle et des avoirs), mouvement d'entrée (quantité × prix d'achat), valeur du stock au PMP. Attendu :
 * 64 981 partout.
 * NON REPRODUIT EN PRODUCTION (vérifié le 16/12, lecture seule) : aucune des 11 bases du poste (appaul, capitale,
 * clementine, ferke, laborex_v1_db, leana, moaye, ndk, plaque, pontmain, providence) n'a, dans ses traces d'import, un
 * même produit à deux prix d'achat non nuls dans un même BL. Les répétitions réelles sont DPCI (ligne d'unités
 * gratuites à 0 F, traitée en UG) ou un même prix répété. Le cas 3 × 327 + 200 × 320 est construit (le vrai BL BKE
 * 784055 porte une seule ligne PELADOL EXTRA, 200 × 327). Règle du « défaut constaté en production avant correction » :
 * non corrigé ; ce test reste un constat, ses trois contrôles de montant échouent tant que rien n'est décidé.
 * Tout est retiré à la fin. Lancement seul : node src/test/e2e/import-bl/test-paf-multiples-1612.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-paf-mult-1612';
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
  WHERE f.str_NAME LIKE '${MARQUE} PAFM %' OR f.int_CIP IN (${[...codesPris].map((c) => "'" + c + "'").join(',') || "''"})`).split(',').filter(Boolean);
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
  const P = { des: MARQUE + ' PAFM PELADOL EXTRA CPR B10', x: codeLibre(7), pa: 615, pv: 820 };
  const U = [{ n: 'U1', code: codeLibre(7), qte: 5, pa: 610 }, { n: 'U2', code: codeLibre(7), qte: 7, pa: 600 }, { n: 'U3', code: codeLibre(7), qte: 4, pa: 620 }];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-conc-'));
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
  const ligneP = (cmd) => q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(int_NUMBER), 0), IFNULL(SUM(int_PRICE), 0)) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${P.id}'`);

  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    /* ---------- P cree par la reconciliation d'un BL Ubipharm ---------- */
    await importer(ecrire('ubi', csvUbi([{ code: P.x, des: P.des, qte: 2, pa: P.pa, pv: P.pv }])), 'UBIPHARM', 'LABOREX-CI YOP');
    let fa = await fenetreDe(p);
    const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();
    await bouton('Vérifier les similarités').click();
    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fa, { timeout: 60000 });
    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
    await bouton('Créer les produits cochés (1)').click(); await p.waitForTimeout(600);
    await bouton('Confirmer : créer 1 produit ?').click();
    await p.waitForFunction((id) => { const r = Ext.getCmp(id).down('#rapport'); return r.isVisible() && /Création en masse/.test(r.getEl().dom.innerText); }, fa, { timeout: 120000 });
    await fermer(p);
    P.id = q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_CIP = '${P.x}'`);
    ok('Produit P créé', !!P.id, P.id);

    /* ---------- BL Ubipharm : P deux fois, a deux prix ---------- */
    const L = [{ code: P.x, des: P.des, qte: 3, pa: 327, pv: P.pv }, { code: P.x, des: P.des, qte: 200, pa: 320, pv: P.pv }];
    await importer(ecrire('bl2', csvUbi(L)), 'UBIPHARM', 'LABOREX-CI YOP').catch(() => {});
    await fermer(p).catch(() => {});
    const cmd = commandes[commandes.length - 1];
    const MONTANT = 3 * 327 + 200 * 320;
    ok(`Commande : une ligne de 203 boîtes, montant ${MONTANT} (chaque ligne à son prix), prix d'achat 327`,
      q(`SELECT CONCAT_WS('|', COUNT(*), SUM(int_NUMBER), SUM(int_PRICE), MAX(int_PAF_DETAIL)) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${P.id}'`) === `1|203|${MONTANT}|327`,
      q(`SELECT CONCAT_WS('|', COUNT(*), SUM(int_NUMBER), SUM(int_PRICE), MAX(int_PAF_DETAIL)) FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${P.id}'`));
    /* ---------- BL cree depuis la commande, puis entree en stock (vrais ecrans) ---------- */
    const qteCmd = Number(ligneP(cmd).split('|')[1]);
    const stock0 = Number(q(`SELECT IFNULL(SUM(int_NUMBER_AVAILABLE), 0) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P.id}'`));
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
    const refBl = 'ZZE2ECONC' + String(Date.now()).slice(-6);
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
    const ligneBl = q(`SELECT IFNULL(SUM(int_QTE_CMDE), 0) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${bl}' AND lg_FAMILLE_ID = '${P.id}'`);
    ok(`BL créé depuis la commande : la ligne de P reprend la quantité de la commande (${qteCmd})`, !!bl && Number(ligneBl) === qteCmd, JSON.stringify({ bl, ligneBl, qteCmd }));
    const lib = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'bonlivraisonmanager', true); return [n.parentNode.get('text'), n.get('text')]; });
    await ouvrirMenu(p, lib[0], lib[1]);
    await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', x) >= 0; }, bl, { timeout: 120000 });
    const iconeBl = await p.evaluate((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], v = g.getView();
      const n = v.getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', x)); n.scrollIntoView();
      const img = n.querySelector('img.x-action-col-0'); img.id = img.id || 'e2e-detail-bl'; return img.id; }, bl);
    await p.click('#' + iconeBl);
    await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true), null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    await cliquer(p, '#btn_enterstock');
    if (await attendreMessage(p, 'UNITÉS GRATUITES', 5000)) { await repondre(p, 'yes'); }
    if (!await attendreMessage(p, "Confirmer l'entrée en stock", 20000)) {
      throw new Error('confirmation de l\'entrée absente : ' + JSON.stringify(await p.evaluate(() => Ext.ComponentQuery.query('messagebox,window').filter((m) => m.isVisible()).map((m) => (m.title || '') + ' ' + m.el.dom.textContent.slice(0, 300)))));
    }
    await repondre(p, 'yes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0
      || Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /impression des entrées/.test(m.el.dom.textContent)), null, { timeout: 120000 }).catch(() => {});
    if (await p.evaluate(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0)) {
      await p.waitForFunction(() => /vc-tableau|vc-vide/.test(Ext.ComponentQuery.query('avoirsbonfenetre')[0].getEl().dom.innerHTML), null, { timeout: 60000 });
      await p.click('.vc-pied [data-action=fermer]');
    }
    if (await attendreMessage(p, 'impression des entrées', 60000)) { await repondre(p, 'no'); }
    if (await attendreMessage(p, 'imprimer les étiquettes', 10000)) { await repondre(p, 'no'); }
    await p.waitForTimeout(1500);
    const ligneBlM = q(`SELECT CONCAT_WS('|', int_QTE_CMDE, int_PAF, int_QTE_CMDE * int_PAF) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${bl}' AND lg_FAMILLE_ID = '${P.id}'`).split('|');
    const enteteBl = q(`SELECT int_MHT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${bl}'`);
    ok(`BL : en-tête HT = ${MONTANT} (saisi, montant de la facture)`, Number(enteteBl) === MONTANT, enteteBl);
    ok(`Ligne de BL : 203 × prix d'achat = ${MONTANT} (écran de contrôle, avoir d'un retour complet)`, Number(ligneBlM[2]) === MONTANT, ligneBlM.join('|'));
    const mvtM = q(`SELECT CONCAT_WS('|', SUM(qteMvt), MAX(prixAchat), SUM(qteMvt * prixAchat)) FROM HMvtProduit WHERE lg_FAMILLE_ID = '${P.id}'`).split('|');
    ok(`Mouvement d'entrée : 203 boîtes, valeur quantité × prix d'achat = ${MONTANT}`, mvtM[0] === '203' && Number(mvtM[2]) === MONTANT, mvtM.join('|'));
    const pmp = q(`SELECT CONCAT_WS('|', int_PAF, dbl_PRIX_MOYEN_PONDERE) FROM t_famille WHERE lg_FAMILLE_ID = '${P.id}'`).split('|');
    const valeur = Math.round(203 * Number(pmp[1]));
    ok(`Valeur du stock de P au PMP (stock vide avant l'entrée) : 203 × PMP = ${MONTANT} (à l'arrondi du franc)`, Math.abs(valeur - MONTANT) <= 1, JSON.stringify({ paf: pmp[0], pmp: pmp[1], valeur }));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    retirerBl();
    retirer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Remise en état : produit, commandes, traces d\'import, numéro de commande',
      ids().length === 0
      && commandes.every((c) => q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c}')`) === '0')
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === parametre);
  }
  process.exit(C.bilan() ? 1 : 0);
})();
