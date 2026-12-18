/* PLAN DU 17/12, POINT 7 : FRAIS D'EXPEDITION DU GROSSISTE (« AJOUT FRAIS D'EXPÉDITION »).
 *
 * Constat (factures ABJ 651498 et 651579) : la ligne « Frais expedition » (CIP 9905512) du fichier UBIPHARM partait
 * en produit inconnu, a reconcilier ; le HT du bon (facture) comprend ces frais, la commande non : le BL etait en
 * ecart, de la valeur des frais. Reponses : Q7 les frais vont dans le seul montant du bon ; Q8 la ligne se reconnait
 * par son code, reglable sur la fiche grossiste (9905512 par defaut).
 *
 * Parcours reel, compte e2e-sa (super administrateur), grossiste LABOREX-CI (modele UBIPHARM) :
 *  1. fiche grossiste (« Modifier ») : la case « Ajout frais d'expédition » et le code (9905512) ; cocher, enregistrer
 *     : en base, case 1 et code 9905512 ; ergonomie de la fiche a 1280x600, 1366x768, 1920x1080 (case, code et
 *     « Enregistrer » visibles et non recouverts, apres molette) ;
 *  2. import en masse d'un fichier de 3 BL : F1 (3 produits, quantites 4, 2, 7, une ligne de frais 1 x 17 760), F2 (2
 *     produits, DEUX lignes de frais 1 x 5 000 et 2 x 1 200), F3 (2 produits, aucun frais) ; analyse : aucune ligne
 *     non reconnue, montant HT = produits + frais, bulle « dont frais d'expédition » ;
 *  3. import d'une commande d'un seul BL (G : 2 produits + frais 45 388) ;
 *  - rapprochement import : lignes de commande = produits seuls (aucune ligne 9905512), frais gardes sur la commande,
 *    HT garde = produits + frais (calcul du test depuis le fichier) ;
 *  4. « Créer les BL importés » : F1, F2, F3, G « Prêt » (ils seraient en ecart sans la regle), cellule « commande +
 *     frais » ; creation confirmee dans le bouton ; BL en base : HT = produits + frais, frais = calcul ;
 *  5. liste « Bon de livraison » : montant des lignes en vert (lignes + frais = HT), bulle « + frais d'expédition » ;
 *     detail du BL : « dont frais d'expédition 17 760 » ;
 *  6. pointage BL, recherche par numero : montant HT = base, bulle « dont frais d'expédition » ;
 *  7. case decochee (parametre a 0) : import d'une commande H avec une ligne de frais : comme avant (ligne non
 *     reconnue, aucun frais garde) ;
 *  - bilan : 4 BL crees, aucun mouvement de stock ; tout est retire et la fiche grossiste remise a la fin.
 * Lancement seul : node src/test/e2e/plan1712/test-frais-expedition-1712.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/\r\n/g, '\n').trim();

const T = String(Date.now()).slice(-4);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const G = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE LIKE 'LABOREX%' AND str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1");
const LIB_G = q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const REGLAGE0 = q(`SELECT CONCAT_WS('|', bool_FRAIS_EXPEDITION, str_CODE_FRAIS_EXPEDITION) FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const PRODUITS = q("SELECT f.int_CIP, f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable' AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_CIP REGEXP '^[0-9]{7}$' GROUP BY f.int_CIP ORDER BY MD5(CONCAT(f.int_CIP, 'frais1712')) LIMIT 12")
  .split('\n').filter(Boolean).map((l) => l.split('\t'));
const P = (i) => PRODUITS[i][0];
const IDS = PRODUITS.map((p) => `'${p[1]}'`).join(',') || "''";
const FRAIS = '9905512';
const ETAB = 'ZF' + T;
const N = { F1: ETAB + '-1', F2: ETAB + '-2', F3: ETAB + '-3', G: ETAB + '-7', H: ETAB + '-8' };
/* lignes : [code, prix de cession, prix public, quantite] */
const LIGNES = {
  F1: [[P(0), 2005, 2800, 4], [P(1), 1350, 1900, 2], [FRAIS, 17760, 0, 1], [P(2), 13749, 18030, 7]],
  F2: [[FRAIS, 5000, 0, 1], [P(3), 2575, 3500, 3], [P(4), 800, 1100, 5], [FRAIS, 1200, 0, 2]],
  F3: [[P(5), 3333, 4200, 2], [P(6), 1001, 1500, 6]],
  G: [[P(7), 7777, 9900, 3], [FRAIS, 45388, 0, 1], [P(8), 125, 200, 11]],
  H: [[P(9), 640, 900, 2], [FRAIS, 9000, 0, 1]]
};
const produits = (k) => LIGNES[k].filter(([c]) => c !== FRAIS).reduce((s, [, pa, , n]) => s + pa * n, 0);
const frais = (k) => LIGNES[k].filter(([c]) => c === FRAIS).reduce((s, [, pa, , n]) => s + pa * n, 0);
const ENTETE = 'Etablissement;N° Facture;N° ligne;CIP/EAN13;Libellé du produit;Qté commandée;Qté UG;Qté livrée;Prix de cession;Prix public;N° commande;Tva;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13';
const csv = (cles) => [ENTETE].concat(cles.flatMap((k) => LIGNES[k].map(([c, pa, pv, n], i) => [ETAB, N[k].split('-')[1], i + 1, c,
  c === FRAIS ? 'Frais expedition ANS' : 'PRODUIT ' + k, n, 0, n, pa + '.0', pv + '.0', '5' + T, '0.0', '', '', '', '', ''].join(';')))).join('\r\n') + '\r\n';
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-frais-'));
const FICHIER = path.join(DOSSIER, 'masse.csv');
const FICHIER_G = path.join(DOSSIER, 'un-bl.csv');
const FICHIER_H = path.join(DOSSIER, 'sans-reglage.csv');
fs.writeFileSync(FICHIER, csv(['F1', 'F2', 'F3']), 'latin1');
fs.writeFileSync(FICHIER_G, csv(['G']), 'latin1');
fs.writeFileSync(FICHIER_H, csv(['H']), 'latin1');

const commandesDuTest = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
const commandeDe = (k) => q(`SELECT IFNULL(MAX(lg_ORDER_ID), '') FROM t_order WHERE str_REF_BL_IMPORT = '${N[k]}' AND dt_CREATED >= '${DEBUT}'`);
const STOCK = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID), '') FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS}) AND lg_EMPLACEMENT_ID = '1'`);
const MVTS = () => q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${IDS}) AND createdAt >= '${DEBUT}'`);

function reglage(actif, code) { q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ${actif}, str_CODE_FRAIS_EXPEDITION = '${code}' WHERE lg_GROSSISTE_ID = '${G}'`); }
function retirer() {
  const cmd = commandesDuTest();
  const bls = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID IN (${cmd})`);
  for (const o of [`DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${bls})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bls})`,
    `DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`,
    `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND (entity_ref IN (${cmd}) OR entity_ref IN (${bls}))`,
    `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
    `DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${IDS}) AND dt_CREATED >= '${DEBUT}'`,
    `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`]) {
    try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  if (REGLAGE0) { const [a, c] = REGLAGE0.split('|'); reglage(a, c); }
  try { fs.rmSync(DOSSIER, { recursive: true, force: true }); } catch (e) { /* */ }
}

(async () => {
  ok('Précondition : grossiste LABOREX, colonnes des frais (V8.8.4), 10 produits avec stock', !!G && !!REGLAGE0 && PRODUITS.length >= 10, [LIB_G, REGLAGE0, PRODUITS.length].join(' '));
  reglage(0, FRAIS);
  const STOCK_AVANT = STOCK();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && Ext.ComponentQuery.query('navigation')[0] && !Ext.ComponentQuery.query('navigation')[0].getStore().isLoading(), null, { timeout: 90000 });
    await p.waitForTimeout(1200);
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }
    const menu = async (composant) => {
      const lib = await p.evaluate((c) => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', c, true); return n ? [n.parentNode.get('text'), n.get('text')] : null; }, composant);
      if (!lib) { throw new Error('menu absent : ' + composant); }
      await vues.ouvrirMenu(p, lib[0], lib[1]);
    };
    const fermerMsg = async () => {
      for (let i = 0; i < 3; i++) {
        if (!(await p.evaluate(() => Ext.Msg.isVisible()))) { return; }
        await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } });
        await p.waitForTimeout(400);
      }
    };
    const fermerFenetres = async () => {
      for (let i = 0; i < 4; i++) { const w = p.locator('.x-window').filter({ visible: true }).locator('.x-tool-close'); if (await w.count()) { await w.last().click().catch(() => {}); await p.waitForTimeout(300); } }
    };

    /* 1. fiche grossiste : cocher la case, code par defaut, enregistrer */
    await menu('grossistemanager');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('grossistemanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    const ouvrirFiche = async () => {
      await p.evaluate((lib) => { const g = Ext.ComponentQuery.query('grossistemanager')[0]; const i = g.getStore().findExact('str_LIBELLE', lib);
        const n = g.getView().getNode(i); n.scrollIntoView(); const img = n.querySelector('img[data-qtip="Modifier"]') || n.querySelectorAll('img.x-action-col-icon')[1]; img.setAttribute('data-e2e', 'modifier'); }, LIB_G);
      await p.click('[data-e2e=modifier]');
      await p.waitForFunction(() => Ext.getCmp('bool_FRAIS_EXPEDITION') && Ext.getCmp('bool_FRAIS_EXPEDITION').isVisible(true), null, { timeout: 20000 });
      await p.waitForTimeout(600);
    };
    await ouvrirFiche();
    const fiche0 = await p.evaluate(() => ({ coche: Ext.getCmp('bool_FRAIS_EXPEDITION').getValue(), code: Ext.getCmp('str_CODE_FRAIS_EXPEDITION').getValue(), actif: !Ext.getCmp('bool_FRAIS_EXPEDITION').isDisabled() }));
    ok('1. Fiche : case « Ajout frais d\'expédition » non cochée, code 9905512 (= base)', fiche0.coche === false && fiche0.code === FRAIS && fiche0.actif, JSON.stringify(fiche0));
    /* ergonomie de la fiche, ouverte a chaque taille d'ecran (sa hauteur se regle a l'ouverture) : molette jusqu'en
       bas, puis case, code et Enregistrer visibles et non recouverts */
    for (const [w, h] of [[1280, 600], [1920, 1080], [1366, 768]]) {
      await fermerFenetres();
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(800);
      await ouvrirFiche();
      const fen = await p.evaluate(() => Ext.getCmp('bool_FRAIS_EXPEDITION').up('window').getEl().dom.getBoundingClientRect().toJSON());
      await p.mouse.move(fen.left + fen.width / 2, fen.top + fen.height / 2);
      for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(120); }
      await p.waitForTimeout(300);
      const e = await p.evaluate(() => {
        const vis = (c) => { const r = c.getEl().dom.getBoundingClientRect(); const x = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2);
          return r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && !!x && c.getEl().dom.contains(x); };
        const fen = Ext.getCmp('bool_FRAIS_EXPEDITION').up('window');
        return { caseFrais: vis(Ext.getCmp('bool_FRAIS_EXPEDITION')), code: vis(Ext.getCmp('str_CODE_FRAIS_EXPEDITION')), enregistrer: vis(fen.down('button[text=Enregistrer]')) };
      });
      ok(`1. Ergonomie fiche ${w}x${h} : case, code et « Enregistrer » visibles et non recouverts`, e.caseFrais && e.code && e.enregistrer, JSON.stringify(e));
    }
    await p.locator('#bool_FRAIS_EXPEDITION').getByText("Ajout frais d'expédition").click();
    const sauve = p.waitForResponse((r) => r.url().includes('grossistes/frais-expedition'), { timeout: 30000 });
    await p.evaluate(() => Ext.getCmp('bool_FRAIS_EXPEDITION').up('window').down('button[text=Enregistrer]').getEl().dom.scrollIntoView());
    await p.locator('.x-window').filter({ visible: true }).locator('.x-btn').filter({ hasText: /^Enregistrer$/ }).last().click();
    const rs = await (await sauve).json();
    await p.waitForTimeout(800);
    await fermerMsg();
    ok('1. Enregistrer : en base, case cochée et code 9905512', rs.success === true && q(`SELECT CONCAT_WS('|', bool_FRAIS_EXPEDITION, str_CODE_FRAIS_EXPEDITION) FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`) === '1|' + FRAIS, JSON.stringify(rs));
    await p.waitForFunction(() => !Ext.ComponentQuery.query('grossistemanager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(600);
    await ouvrirFiche();
    const fiche1 = await p.evaluate(() => ({ coche: Ext.getCmp('bool_FRAIS_EXPEDITION').getValue(), code: Ext.getCmp('str_CODE_FRAIS_EXPEDITION').getValue() }));
    ok('1. Fiche rouverte : case cochée, code 9905512 (relu)', fiche1.coche === true && fiche1.code === FRAIS, JSON.stringify(fiche1));
    await fermerFenetres();

    /* 2. import en masse F1, F2, F3 */
    const commandes = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(1500);
    };
    await commandes();
    await p.locator('#OderGrid').getByText('IMPORTER DES BL', { exact: true }).click();
    await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
    const choisir = async (itemId, texte) => {
      const id = await p.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#' + i).getEl().down('.x-form-trigger').id, itemId);
      await p.locator('#' + id).click();
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + texte + '$') }).first().click();
    };
    await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(FICHIER);
    await choisir('modeleBl', 'UBIPHARM'); await choisir('grossisteBl', LIB_G);
    await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
    await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().getCount() === 3, null, { timeout: 60000 });
    const analyse = await p.evaluate(() => { const g = Ext.getCmp('fenetreImportBlMasse').down('#grilleBl'); const m = {};
      g.getStore().each((r, i) => { const td = g.getView().getNode(i).querySelector('.x-grid-cell[data-qtip], td[data-qtip]');
        m[r.get('numero')] = { ht: r.get('montantHt'), nr: r.get('nonReconnus'), frais: r.get('fraisExpedition'), bulle: td ? td.getAttribute('data-qtip') : '' }; }); return m; });
    const ecA = ['F1', 'F2', 'F3'].filter((k) => { const a = analyse[N[k]]; return !a || a.ht !== produits(k) + frais(k) || a.nr !== 0 || a.frais !== frais(k)
      || (frais(k) ? !/dont frais d'expédition/.test(a.bulle) : !!a.bulle); });
    ok('2. Analyse : aucune ligne non reconnue, HT = produits + frais, frais par BL, bulle « dont frais d\'expédition » (F2 : deux lignes de frais)', ecA.length === 0, JSON.stringify(analyse));
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /Importer les/ }).first().click();
    await p.waitForTimeout(700);
    const repImport = p.waitForResponse((r) => r.url().includes('import-bl/creation'), { timeout: 120000 });
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
    const oi = await (await repImport).json();
    ok('2. Import en masse : 3 commandes', oi.importes === 3, JSON.stringify(oi).slice(0, 300));
    await p.waitForTimeout(800);
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /^(Fermer|OK)$/ }).click().catch(() => {});
    await p.waitForTimeout(500);
    await fermerMsg();
    await fermerFenetres();

    /* 3. et 7. import d'une commande d'un seul BL : G (case cochee), puis H (case decochee) */
    const importerUne = async (fichier) => {
      await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
      await p.locator('#xlsxdialog input[type=file]').setInputFiles(fichier);
      const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
      await fleche('modeBL');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^UBIPHARM$/ }).first().click();
      await fleche('lg_GROSSISTE_ID');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + LIB_G + '$') }).first().click();
      const rep = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
      await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
      const o = await (await rep).json().catch(() => ({}));
      await p.waitForTimeout(1200);
      await fermerMsg();
      await fermerFenetres();
      return o;
    };
    await importerUne(FICHIER_G);

    const ID = Object.fromEntries(['F1', 'F2', 'F3', 'G'].map((k) => [k, commandeDe(k)]));
    ok('Commandes créées : F1, F2, F3 (en masse) et G (une commande)', Object.values(ID).every(Boolean), JSON.stringify(ID));
    const ecI = [];
    for (const k of Object.keys(ID)) {
      const lignes = q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${ID[k]}'`);
      const ligneFrais = q(`SELECT COUNT(*) FROM t_order_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_ORDER_ID = '${ID[k]}' AND f.int_CIP = '${FRAIS}'`);
      const montant = Number(q(`SELECT IFNULL(SUM(int_PRICE), 0) FROM t_order_detail WHERE lg_ORDER_ID = '${ID[k]}'`));
      const garde = q(`SELECT CONCAT_WS('|', IFNULL(int_MHT_BL_IMPORT, 'null'), IFNULL(int_FRAIS_EXPEDITION_IMPORT, 'null')) FROM t_order WHERE lg_ORDER_ID = '${ID[k]}'`);
      const nbProduits = LIGNES[k].filter(([c]) => c !== FRAIS).length;
      const attendu = (produits(k) + frais(k)) + '|' + (frais(k) ? frais(k) : 'null');
      if (Number(lignes) !== nbProduits || ligneFrais !== '0' || montant !== produits(k) || garde !== attendu) { ecI.push(k + ' ' + JSON.stringify({ lignes, ligneFrais, montant, garde, attendu })); }
    }
    ok('Rapprochement import : lignes = produits seuls (aucune ligne 9905512), montant commande = produits, HT gardé = produits + frais, frais gardés', ecI.length === 0, ecI.join(' | '));

    /* 4. creer les BL importes */
    await commandes();
    await p.locator('#OderGrid').getByText('CRÉER LES BL IMPORTÉS', { exact: true }).click();
    await p.waitForFunction(() => { const w = Ext.getCmp('fenetreCreationBlImportes'); return w && w.isVisible(true) && w.down('#grilleBlImportes').getStore().getCount() > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const tableau = () => p.evaluate(() => { const g = Ext.getCmp('fenetreCreationBlImportes').down('#grilleBlImportes'); const m = {};
      g.getStore().each((r, i) => { const n = g.getView().getNode(i); m[r.get('numero')] = { i, ht: r.get('ht'), mc: r.get('montantCommande'), frais: r.get('frais'), etat: r.get('etat'), coche: r.get('coche'),
        texte: n ? n.innerText.replace(/\s+/g, ' ') : '', bulle: n ? Array.from(n.querySelectorAll('[data-qtip]')).map((x) => x.getAttribute('data-qtip')).join(' ') : '' }; }); return m; });
    let t = await tableau();
    const ecT = ['F1', 'F2', 'F3', 'G'].filter((k) => { const r = t[N[k]]; return !r || r.etat !== 'PRET' || !r.coche || r.ht !== produits(k) + frais(k) || r.mc !== produits(k) || r.frais !== frais(k)
      || (frais(k) && !/frais d'expédition/.test(r.bulle)); });
    ok('4. Créer les BL importés : F1, F2, F3, G « Prêt » et cochés ; HT = commande + frais ; bulle « commande + frais »', ecT.length === 0, JSON.stringify(ecT.map((k) => [k, t[N[k]]])));
    /* sans la regle, F1, F2, G seraient en ecart : HT different du montant de la commande */
    ok('4. Sans la règle, F1, F2 et G seraient en écart (HT ≠ commande)', ['F1', 'F2', 'G'].every((k) => t[N[k]] && t[N[k]].ht !== t[N[k]].mc));
    /* on ne cree que les 4 BL du test : decocher les autres lignes cochees d'office */
    for (const [num, r] of Object.entries(t)) {
      if (r.coche && !Object.values(N).includes(num)) { await p.locator('#fenetreCreationBlImportes .x-grid-row').nth(r.i).locator('.x-grid-cell').first().click(); await p.waitForTimeout(150); }
    }
    t = await tableau();
    const btnTexte = await p.evaluate(() => Ext.getCmp('fenetreCreationBlImportes').down('#btnCreerBlImportes').getText());
    ok('4. Bouton « Créer les 4 BL »', btnTexte === 'Créer les 4 BL', btnTexte);
    const btn = p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: /Créer les/ }).first();
    await btn.click();
    await p.waitForTimeout(700);
    const rep = p.waitForResponse((r) => r.url().includes('import-bl/bl-creation'), { timeout: 300000 });
    await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
    const oc = await (await rep).json();
    ok('4. Création : 4 BL créés', oc.crees === 4 && oc.echecs === 0, JSON.stringify(oc).slice(0, 300));
    await p.waitForTimeout(800);
    await fermerFenetres();
    const blDe = (k) => q(`SELECT CONCAT_WS('|', lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, int_MHT, int_FRAIS_EXPEDITION, int_HTTC) FROM t_bon_livraison WHERE lg_ORDER_ID = '${ID[k]}' AND str_STATUT <> 'delete'`).split('|');
    const BL = Object.fromEntries(Object.keys(ID).map((k) => [k, blDe(k)]));
    const ecB = Object.keys(ID).filter((k) => BL[k][1] !== N[k] || Number(BL[k][2]) !== produits(k) + frais(k) || Number(BL[k][3]) !== frais(k) || Number(BL[k][4]) !== produits(k) + frais(k));
    ok('4. BL en base : référence, HT = produits + frais, frais, TTC (TVA 0)', ecB.length === 0, JSON.stringify(BL));

    /* 5. liste des BL et detail */
    await menu('bonlivraisonmanager');
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', id) >= 0; }, BL.F1[0], { timeout: 120000 });
    const liste = await p.evaluate((ids) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; const col = g.query('gridcolumn[dataIndex=PRIX_ACHAT_TOTAL]')[0];
      return ids.map((id) => { const i = g.getStore().findExact('lg_BON_LIVRAISON_ID', id); if (i < 0) { return null; } const r = g.getStore().getAt(i); const td = g.getView().getNode(i).querySelector('.x-grid-cell-' + col.getId());
        return { lignes: Number(r.get('PRIX_ACHAT_TOTAL')), frais: r.get('int_FRAIS_EXPEDITION'), ht: r.get('int_MHT'), rouge: !!td.querySelector('span[style*="red"]'), bulle: td.getAttribute('data-qtip') || '' }; }); }, Object.values(BL).map((x) => x[0]));
    const ecL = Object.keys(BL).filter((k, i) => { const l = liste[i]; return !l || l.lignes !== produits(k) || l.frais !== frais(k) || Number(l.ht) !== produits(k) + frais(k) || l.rouge
      || (frais(k) ? !/frais d'expédition/.test(l.bulle) : !!l.bulle); });
    ok('5. Liste des BL : lignes = produits, frais, HT = base ; montant en vert (lignes + frais = HT), bulle des frais', ecL.length === 0, JSON.stringify(liste));
    await p.evaluate((id) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; const n = g.getView().getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', id)); n.scrollIntoView();
      n.querySelector('img.x-action-col-0').setAttribute('data-e2e', 'detail-bl'); }, BL.F1[0]);
    await p.click('[data-e2e=detail-bl]');
    await p.waitForFunction(() => document.getElementById('ig_mht') && document.getElementById('ig_mht').textContent.trim() !== '', null, { timeout: 60000 });
    await p.waitForTimeout(400);
    const detail = await p.evaluate(() => ({ ht: document.getElementById('ig_mht').textContent.replace(/\D/g, ''), frais: document.getElementById('ig_frais').textContent.trim() }));
    ok('5. Détail du BL F1 : « Montant HT » = base et « dont frais d\'expédition 17 760 »', Number(detail.ht) === produits('F1') + frais('F1') && /^dont frais d'expédition 17\D?760$/.test(detail.frais), JSON.stringify(detail));

    /* 6. pointage BL, recherche par numero */
    await menu('pointagebl');
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('pointagebl')[0]; return e && e.isVisible(true) && e.down('#grossiste').getStore().getCount() > 0; }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await vues.cliquer(p, 'pointagebl #numeroBl');
    await p.keyboard.type(ETAB, { delay: 20 });
    const rp = p.waitForResponse((r) => /api\/v1\/pointage-bl\?/.test(r.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    await rp;
    await p.waitForFunction(() => !Ext.ComponentQuery.query('pointagebl')[0].pieces.isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const pointage = await p.evaluate(() => { const e = Ext.ComponentQuery.query('pointagebl')[0]; const g = e.down('grid[store]') && e.query('grid').filter((x) => x.getStore() === e.pieces)[0];
      const m = {}; e.pieces.each((r, i) => { const n = g ? g.getView().getNode(i) : null; const td = n ? n.querySelector('td.pb-frais') : null;
        m[r.get('reference')] = { ht: Math.round(r.get('montantHt')), frais: r.get('fraisExpedition'), bulle: td ? td.getAttribute('data-qtip') : '' }; }); return m; });
    const ecP = Object.keys(BL).filter((k) => { const x = pointage[N[k]]; return !x || x.ht !== produits(k) + frais(k) || x.frais !== frais(k) || (frais(k) ? !/dont frais d'expédition/.test(x.bulle) : !!x.bulle); });
    ok('6. Pointage BL : montant HT = base (frais compris), frais, bulle « dont frais d\'expédition »', ecP.length === 0, JSON.stringify(pointage));

    /* 7. case decochee : comme avant */
    reglage(0, FRAIS);
    await commandes();
    const oh = await importerUne(FICHIER_H);
    ID.H = commandeDe('H');
    const h = { lignes: q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${ID.H}'`), frais: q(`SELECT IFNULL(int_FRAIS_EXPEDITION_IMPORT, 'null') FROM t_order WHERE lg_ORDER_ID = '${ID.H}'`),
      inconnus: JSON.stringify(oh).includes(FRAIS) };
    ok('7. Case décochée : la ligne 9905512 reste une ligne inconnue (à réconcilier), aucun frais gardé (comme avant)', !!ID.H && h.lignes === '1' && h.frais === 'null' && h.inconnus, JSON.stringify(h) + ' ' + JSON.stringify(oh).slice(0, 300));

    /* bilan */
    ok('Bilan : 4 BL créés, aucun mouvement ni stock changé (les BL ne sont pas entrés en stock)', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID IN (${commandesDuTest()})`) === '4' && MVTS() === '0' && STOCK() === STOCK_AVANT);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    retirer();
    ok('Jeu d\'essai retiré, fiche grossiste remise', q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (${commandesDuTest()})`) === '0'
      && q(`SELECT CONCAT_WS('|', bool_FRAIS_EXPEDITION, str_CODE_FRAIS_EXPEDITION) FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`) === REGLAGE0);
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
