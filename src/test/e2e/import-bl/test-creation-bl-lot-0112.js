/* DEMANDE DU 01/12/2026 (LOT C) : CREATION DES BONS DE LIVRAISON EN LOT DEPUIS LES COMMANDES IMPORTEES.
 *
 * Avant : chaque BL se creait un par un (Commandes > recherche > « Créer BL » > saisie du HT et de la TVA >
 * Enregistrer, puis retour a la liste). Apres : Commandes > « CRÉER LES BL IMPORTÉS », on coche, on cree en une fois.
 *
 * Parcours par l'ecran, compte e2e-sa (super administrateur), fenetre 1280 x 600, grossiste DPCI :
 *  - import en masse d'un fichier de 4 BL : A (3 lignes, taux 9, 0 et 18, quantites > 1, une ligne d'UG),
 *    B (1 ligne, date de la facture dans la liste des BL DPCI de l'extranet), C (un produit inconnu : a reconcilier),
 *    D (2 lignes, commande modifiee ensuite : ecart), E (taux illisible : montants inconnus) ; import d'une commande
 *    d'un seul BL G par « IMPORTER UNE COMMANDE » (lot A) ;
 *  - rapprochement : HT, TVA, TTC du tableau = calcul du test depuis le fichier = base ; montant de la commande = base ;
 *    date proposee (extranet pour B, jour sinon) ; etats et cases cochees d'office (A, B, G ; pas D ; C et E ne se
 *    cochent pas, meme au clic) ;
 *  - date de A changee dans le tableau, D coche a la main, « Créer les 4 BL » confirme dans le bouton ;
 *  - bilan : 4 crees (reference = numero), C et E intacts ; chaque BL en base = tableau (reference, HT, TVA, TTC,
 *    date, commande) ; lignes du BL = lignes de la commande ; commandes closes, sorties de la liste des commandes en
 *    cours ; fenetre rouverte sans A, B, D, G ;
 *  - bilan avant / apres : 4 BL, autant de lignes que les commandes, aucun mouvement de stock ni de caisse ;
 *  - relance : la meme demande ne cree rien (« déjà créé ») ;
 *  - droit : un administrateur ne voit pas le bouton et recoit 403 sur les deux routes ;
 *  - ergonomie a 1280 x 600 : fenetre dans l'ecran, bouton visible et non recouvert ; delais d'affichage plafonnes.
 * Tout est retire a la fin. Lancement seul : node src/test/e2e/import-bl/test-creation-bl-lot-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/\r\n/g, '\n').trim();
const PLAFOND_FENETRE_MS = 2500;
const PLAFOND_BILAN_MS = 1500;

const T = String(Date.now()).slice(-6);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
require('../outils/grossistes-essai'); /* noms DPCI et COPHARMED, le temps du test */
const DPCI = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'DPCI' AND str_STATUT = 'enable' LIMIT 1");
const DPCI_EXTRANET = q(`SELECT COUNT(*) FROM extranet_grossiste WHERE lg_GROSSISTE_ID = '${DPCI}' AND source = 'DPCI'`) === '1';
const COLLECTE_BL = q("SELECT IFNULL(MAX(id), '') FROM extranet_collecte WHERE source = 'DPCI' AND module = 'LISTE_DPCI_BL' AND statut = 'COMPLETE'");
const PRODUITS = q("SELECT f.int_CIP, f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable' AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_CIP REGEXP '^[0-9]{7}$' GROUP BY f.int_CIP ORDER BY f.int_CIP LIMIT 12").split('\n').filter(Boolean).map((l) => l.split('\t'));
const P = (i) => PRODUITS[i][0];
const IDS = PRODUITS.map((p) => `'${p[1]}'`).join(',') || "''";
const N = { A: 'RL' + T + 'A', B: 'RL' + T + 'B', C: 'RL' + T + 'C', D: 'RL' + T + 'D', E: 'RL' + T + 'E', G: 'RL' + T + 'G' };
/* lignes : [code, prix d'achat, prix public, taux, quantite] ; une ligne a prix 0 = unites gratuites DPCI */
const LIGNES = {
  A: [[P(0), 1150, 1370, '9.0', 10], [P(1), 1323, 1995, '0.0', 6], [P(1), 0, 0, '0.0', 1], [P(2), 13749, 18030, '18.0', 3]],
  B: [[P(3), 2575, 3500, '18.0', 1]],
  C: [[P(4), 800, 1100, '9.0', 2], ['98' + T + '77', 450, 600, '18.0', 4]],
  D: [[P(5), 3333, 4200, '18.0', 2], [P(6), 1001, 1500, '9.0', 7]],
  E: [[P(7), 500, 700, 'abc', 2]],
  G: [[P(8), 7777, 9900, '18.0', 3], [P(9), 125, 200, '9.0', 11]]
};
const ht = (l) => l.reduce((s, [, pa, pv, , n]) => s + (pa === 0 && pv === 0 ? 0 : n * pa), 0);
const tva = (l) => { const b = {}; for (const [, pa, pv, t, n] of l) { if (!/^[0-9.]+$/.test(t)) { return null; } const d = Math.round(Number(t) * 10); b[d] = (b[d] || 0) + (pa === 0 && pv === 0 ? 0 : n * pa); } return Object.entries(b).reduce((s, [d, x]) => s + Math.floor((x * Number(d) + 500) / 1000), 0); };
const csv = (cles) => cles.flatMap((k) => LIGNES[k].map(([c, pa, pv, t, n]) => [c, pa, pv, t, n, k])).map(([c, pa, pv, t, n, k], i) => [i + 1, 'PRODUIT ' + k, c, pa + '.0', pv + '.0', t, n, 0, N[k]].join(';') + ';').join('\r\n') + '\r\n';
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-bl-lot-'));
const FICHIER = path.join(DOSSIER, 'masse.csv');
const FICHIER_G = path.join(DOSSIER, 'un-bl.csv');
fs.writeFileSync(FICHIER, csv(['A', 'B', 'C', 'D', 'E']), 'latin1');
fs.writeFileSync(FICHIER_G, csv(['G']), 'latin1');
const AUJ = q('SELECT CURDATE()');
const HIER = q('SELECT CURDATE() - INTERVAL 1 DAY');
const DATE_B = q('SELECT CURDATE() - INTERVAL 6 DAY');
const fr = (iso) => iso.split('-').reverse().join('/');

const commandesDuTest = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
const commandeDe = (k) => q(`SELECT IFNULL(MAX(lg_ORDER_ID), '') FROM t_order WHERE str_REF_BL_IMPORT = '${N[k]}' AND dt_CREATED >= '${DEBUT}'`);
const TABLES = ['t_order', 't_order_detail', 't_bon_livraison', 't_bon_livraison_detail', 'mvttransaction', 'hmvtproduit', 't_mvt_caisse'];
const compter = () => Object.fromEntries(TABLES.map((t) => { try { return [t, Number(q(`SELECT COUNT(*) FROM ${t}`))]; } catch (e) { return [t, -1]; } }));
const STOCK = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID), '') FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS}) AND lg_EMPLACEMENT_ID = '1'`);
let ligneExtranet = '';

function retirer() {
  const cmd = commandesDuTest();
  const bls = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID IN (${cmd})`);
  const refs = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", str_REF_LIVRAISON, "'")), "''") FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bls})`);
  for (const o of [
    `DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE WHERE e.dt_CREATED >= '${DEBUT}' AND w.str_REF_LIVRAISON IN (${refs})`,
    `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON IN (${refs}) AND dt_CREATED >= '${DEBUT}'`,
    `DELETE FROM t_lot WHERE str_REF_LIVRAISON IN (${refs}) AND dt_CREATED >= '${DEBUT}'`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${bls})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bls})`,
    `DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`,
    `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND (entity_ref IN (${cmd}) OR entity_ref IN (${bls}))`,
    `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
    `DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${IDS}) AND dt_CREATED >= '${DEBUT}'`,
    ligneExtranet ? `DELETE FROM extranet_liste_ligne WHERE id = ${Number(ligneExtranet)}` : '',
    `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`].filter(Boolean)) {
    try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  try { fs.rmSync(DOSSIER, { recursive: true, force: true }); } catch (e) { /* */ }
}

(async () => {
  ok('Précondition : DPCI lié à l\'extranet, collecte de la liste des BL, 10 produits avec stock', DPCI && DPCI_EXTRANET && COLLECTE_BL && PRODUITS.length >= 10, [DPCI, DPCI_EXTRANET, COLLECTE_BL, PRODUITS.length].join(' '));
  ok('Précondition : aucune commande importée en attente de BL', q("SELECT COUNT(*) FROM t_order WHERE str_REF_BL_IMPORT IS NOT NULL AND str_STATUT NOT IN ('is_Closed', 'delete')") === '0');
  /* date de la facture B dans la liste des BL DPCI de l'extranet (colonne « N° facture ») */
  q(`INSERT INTO extranet_liste_ligne (collecte_id, liste, position, cellules) SELECT ${Number(COLLECTE_BL)}, 'DPCI_BL', IFNULL(MAX(position), 0) + 1, '${JSON.stringify([DATE_B, '0143' + T, '0134' + T, N.B, 'Agence ABIDJAN Repartition'])}' FROM extranet_liste_ligne WHERE collecte_id = ${Number(COLLECTE_BL)}`);
  ligneExtranet = q(`SELECT MAX(id) FROM extranet_liste_ligne WHERE liste = 'DPCI_BL' AND cellules LIKE '%${N.B}%'`);
  const AVANT = compter();
  const STOCK_AVANT = STOCK();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const connecter = async (login) => {
      const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
      p.on('pageerror', (e) => err.push(login + ' : ' + e.message));
      await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
      await p.fill('#str_login', login); await p.fill('#str_password', 'e2etest'); await p.click('#login');
      await p.waitForURL('**/general/**', { timeout: 60000 });
      await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
      await p.waitForTimeout(1200);
      const m = p.locator('text=Masquer').filter({ visible: true }).first();
      if (await m.count()) { await m.click().catch(() => {}); }
      return p;
    };
    const commandes = async (p) => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(1500); // reponse de import-bl/autorisation
    };
    const fermerMsg = async (p) => {
      for (let i = 0; i < 3; i++) {
        if (!(await p.evaluate(() => Ext.Msg.isVisible()))) { return; }
        await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } });
        await p.waitForTimeout(400);
      }
    };
    const p = await connecter(ENV_E2E.LOGIN_SUPPORT);
    await commandes(p);

    /* 1. import en masse (lot B) de A, B, C, D, E */
    await p.locator('#OderGrid').getByText('IMPORTER DES BL', { exact: true }).click();
    await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
    const choisir = async (itemId, texte) => {
      const id = await p.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#' + i).getEl().down('.x-form-trigger').id, itemId);
      await p.locator('#' + id).click();
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + texte + '$') }).first().click();
    };
    await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(FICHIER);
    await choisir('modeleBl', 'DPCI'); await choisir('grossisteBl', 'DPCI');
    await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
    await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().getCount() === 5, null, { timeout: 60000 });
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /Importer les/ }).first().click();
    await p.waitForTimeout(700);
    const repImport = p.waitForResponse((r) => r.url().includes('import-bl/creation'), { timeout: 120000 });
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
    const oi = await (await repImport).json();
    ok('Import en masse : 5 commandes', oi.importes === 5, JSON.stringify(oi).slice(0, 200));
    await p.waitForTimeout(800);
    const recon = p.locator('.x-window').filter({ visible: true }).locator('.x-tool-close');
    for (let i = 0; i < 3 && (await recon.count()) > 1; i++) { await recon.last().click().catch(() => {}); await p.waitForTimeout(400); }
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /^(Fermer|OK)$/ }).click();
    await p.waitForTimeout(500);
    await fermerMsg(p);
    for (let i = 0; i < 3; i++) { const w = p.locator('.x-window').filter({ visible: true }).locator('.x-tool-close'); if (await w.count()) { await w.last().click().catch(() => {}); await p.waitForTimeout(300); } }

    /* 2. import d'une commande d'un seul BL (lot A) : G */
    await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
    await p.locator('#xlsxdialog input[type=file]').setInputFiles(FICHIER_G);
    const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
    await fleche('modeBL');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^DPCI$/ }).first().click();
    await fleche('lg_GROSSISTE_ID');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^DPCI$/ }).first().click();
    const repG = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
    await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
    await repG;
    await p.waitForTimeout(1200);
    await fermerMsg(p);
    const panneau = p.locator('.x-window').filter({ visible: true }).filter({ hasText: 'Fermer' });
    if (await panneau.count()) { await panneau.first().getByText('Fermer', { exact: true }).first().click().catch(() => {}); }

    const ID = Object.fromEntries(Object.keys(N).map((k) => [k, commandeDe(k)]));
    ok('Commandes créées : A, B, C, D, E (en masse) et G (import d\'une commande)', Object.values(ID).every(Boolean), JSON.stringify(ID));
    /* montants gardes a l'import = calcul du test depuis le fichier */
    const enBase = Object.fromEntries(Object.keys(N).map((k) => [k, q(`SELECT CONCAT_WS('|', IFNULL(int_MHT_BL_IMPORT, 'null'), IFNULL(int_TVA_BL_IMPORT, 'null')) FROM t_order WHERE lg_ORDER_ID = '${ID[k]}'`)]));
    const attendus = Object.fromEntries(Object.keys(N).map((k) => [k, ht(LIGNES[k]) + '|' + (tva(LIGNES[k]) === null ? 'null' : tva(LIGNES[k]))]));
    ok('Rapprochement import : HT et TVA gardés sur la commande = calcul depuis le fichier (A : 9/0/18 et UG ; E : TVA inconnue ; G : import d\'une commande)',
      Object.keys(N).every((k) => enBase[k] === attendus[k]), JSON.stringify({ enBase, attendus }));
    /* D : la commande est modifiee apres l'import (une unite de plus) : ecart avec la facture */
    q(`UPDATE t_order_detail SET int_NUMBER = int_NUMBER + 1, int_PRICE = (int_NUMBER) * int_PAF_DETAIL WHERE lg_ORDER_ID = '${ID.D}' ORDER BY lg_ORDERDETAIL_ID LIMIT 1`);

    /* 3. fenetre « Créer les BL importés » */
    await commandes(p);
    const t0 = Date.now();
    await p.locator('#OderGrid').getByText('CRÉER LES BL IMPORTÉS', { exact: true }).click();
    await p.waitForFunction(() => { const w = Ext.getCmp('fenetreCreationBlImportes'); return w && w.isVisible(true) && w.down('#grilleBlImportes').getStore().getCount() > 0 && w.down('#grilleBlImportes').getView().getNodes().length > 0; }, null, { timeout: 30000 });
    const dFenetre = Date.now() - t0;
    ok(`Délai : fenêtre ouverte et tableau affiché sous ${PLAFOND_FENETRE_MS} ms`, dFenetre < PLAFOND_FENETRE_MS, `${dFenetre} ms`);
    const tableau = async () => p.evaluate(() => { const m = {}; Ext.getCmp('fenetreCreationBlImportes').down('#grilleBlImportes').getStore().each((r, i) => { m[r.get('numero')] = { i, orderId: r.get('orderId'), ht: r.get('ht'), tva: r.get('tva'), mc: r.get('montantCommande'), date: Ext.Date.format(r.get('date'), 'Y-m-d'), src: r.get('sourceDate'), etat: r.get('etat'), coche: r.get('coche'), resultat: r.get('resultat') || '', reference: r.get('reference') || '', raison: r.get('raison') || '' }; }); return m; });
    let g = await tableau();
    const etatsAttendus = { A: 'PRET', B: 'PRET', C: 'A_RECONCILIER', D: 'ECART', E: 'MONTANTS_INCONNUS', G: 'PRET' };
    const montantCommande = (k) => Number(q(`SELECT IFNULL(SUM(int_PRICE), 0) FROM t_order_detail WHERE lg_ORDER_ID = '${ID[k]}'`));
    const ecarts = [];
    for (const k of Object.keys(N)) {
      const r = g[N[k]];
      if (!r) { ecarts.push(k + ' absent'); continue; }
      const t = tva(LIGNES[k]);
      if (r.orderId !== ID[k] || r.ht !== ht(LIGNES[k]) || r.tva !== t || r.mc !== montantCommande(k) || r.etat !== etatsAttendus[k]) { ecarts.push(k + ' ' + JSON.stringify(r)); }
      if (r.date !== (k === 'B' ? DATE_B : AUJ) || r.src !== (k === 'B' ? 'extranet' : 'jour')) { ecarts.push(k + ' date ' + r.date + ' ' + r.src); }
      if (r.coche !== ['A', 'B', 'G'].includes(k)) { ecarts.push(k + ' coche ' + r.coche); }
    }
    ok('Rapprochement fenêtre : HT, TVA, montant de la commande, état, date proposée (extranet pour B), cases cochées d\'office', ecarts.length === 0 && Object.keys(g).length === 6, ecarts.join(' | ') + ' / ' + Object.keys(g).length);
    const texteLigne = async (k) => p.locator('#fenetreCreationBlImportes .x-grid-row').nth(g[N[k]].i).innerText();
    const ttcA = await texteLigne('A');
    const chiffres = ttcA.replace(/[^0-9]+/g, ' ');
    ok('Écran : ligne A = HT, TVA, TTC, état et date affichés', [ht(LIGNES.A), tva(LIGNES.A), ht(LIGNES.A) + tva(LIGNES.A)].every((x) => chiffres.replace(/ (?=\d{3})/g, '').includes(String(x)) || ttcA.replace(/[^0-9]/g, '').includes(String(x)))
      && /Prêt/.test(ttcA) && ttcA.includes(fr(AUJ)), ttcA.replace(/\s+/g, ' '));
    const ligneB = await texteLigne('B');
    ok('Écran : B montre la date de l\'extranet', ligneB.includes(fr(DATE_B)) && ligneB.includes('extranet'), ligneB.replace(/\s+/g, ' '));
    const bouton = () => p.evaluate(() => { const x = Ext.getCmp('fenetreCreationBlImportes').down('#btnCreerBlImportes'); return [x.getText(), x.isDisabled()]; });
    ok('Bouton : « Créer les 3 BL » (A, B, G)', (await bouton())[0] === 'Créer les 3 BL', (await bouton()).join(' '));

    /* ergonomie 1280 x 600 */
    const geo = await p.evaluate(() => { const w = Ext.getCmp('fenetreCreationBlImportes'); const b = w.down('#btnCreerBlImportes').getEl().dom.getBoundingClientRect(); const x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); const r = w.getEl().dom.getBoundingClientRect(); return { dans: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, visible: b.bottom <= innerHeight && b.top >= 0, libre: !!x && w.down('#btnCreerBlImportes').getEl().dom.contains(x) }; });
    ok('Ergonomie 1280 × 600 : fenêtre dans l\'écran, bouton visible et non recouvert', geo.dans && geo.visible && geo.libre, JSON.stringify(geo));

    /* C (a reconcilier) et E (montants inconnus) ne se cochent pas */
    for (const k of ['C', 'E']) {
      await p.locator('#fenetreCreationBlImportes .x-grid-row').nth(g[N[k]].i).locator('.x-grid-cell').first().click();
    }
    /* D (ecart) se coche a la main */
    await p.locator('#fenetreCreationBlImportes .x-grid-row').nth(g[N.D].i).locator('.x-grid-cell').first().click();
    g = await tableau();
    ok('C et E ne se cochent pas ; D se coche à la main ; bouton « Créer les 4 BL »', !g[N.C].coche && !g[N.E].coche && g[N.D].coche && (await bouton())[0] === 'Créer les 4 BL', JSON.stringify([g[N.C].coche, g[N.E].coche, g[N.D].coche, (await bouton())[0]]));

    /* date de A : hier, saisie dans le tableau */
    await p.locator('#fenetreCreationBlImportes .x-grid-row').nth(g[N.A].i).locator('.x-grid-cell').nth(9).click();
    const champDate = p.locator('#fenetreCreationBlImportes input').filter({ visible: true }).last();
    await champDate.waitFor({ timeout: 5000 });
    await champDate.fill(fr(HIER));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    g = await tableau();
    ok('Date de A changée dans le tableau (hier)', g[N.A].date === HIER, g[N.A].date);

    /* creation, confirmee dans le bouton */
    const btn = p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: /Créer les/ }).first();
    await btn.click();
    const arme = await p.evaluate(() => Ext.getCmp('fenetreCreationBlImportes').down('#btnCreerBlImportes').getText());
    ok('Confirmation dans le bouton, pas de fenêtre surgissante', /Confirmer : créer 4 BL/.test(arme) && !(await p.evaluate(() => Ext.Msg.isVisible())), arme);
    await p.waitForTimeout(700);
    const guetter = () => p.evaluate(() => { window.__fin = undefined; performance.setResourceTimingBufferSize(5000); performance.clearResourceTimings(); const v = () => { const w = Ext.getCmp('fenetreCreationBlImportes'); if (/Bilan/.test(w.down('#resumeBlImportes').getEl().dom.innerText)) { window.__fin = performance.now(); } else { requestAnimationFrame(v); } }; requestAnimationFrame(v); });
    await guetter();
    const rep = p.waitForResponse((r) => r.url().includes('import-bl/bl-creation'), { timeout: 300000 });
    await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
    const o = await (await rep).json();
    await p.waitForFunction(() => window.__fin !== undefined, null, { timeout: 60000 });
    const dBilan = await p.evaluate(() => { const e = performance.getEntriesByType('resource').filter((x) => x.name.includes('bl-creation')).pop(); return Math.round(window.__fin - e.responseEnd); });
    ok(`Délai : bilan affiché sous ${PLAFOND_BILAN_MS} ms après la réponse`, dBilan < PLAFOND_BILAN_MS, `${dBilan} ms`);
    ok('Création : 4 créés, 0 ignoré, 0 en échec', o.crees === 4 && o.ignores === 0 && o.echecs === 0, JSON.stringify(o).slice(0, 400));

    /* rapprochement tableau = bilan = base */
    g = await tableau();
    const bilan = Object.fromEntries((o.bilan || []).map((x) => [x.numero, x]));
    const ecartsBl = [];
    const dateAttendue = { A: HIER, B: DATE_B, D: AUJ, G: AUJ };
    for (const k of ['A', 'B', 'D', 'G']) {
      const r = g[N[k]];
      const bl = q(`SELECT CONCAT_WS('|', lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, int_MHT, int_TVA, int_HTTC, DATE(dt_DATE_LIVRAISON), lg_USER_ID) FROM t_bon_livraison WHERE lg_ORDER_ID = '${ID[k]}' AND str_STATUT <> 'delete'`).split('|');
      const [blId, ref, mht, mtva, httc, dbl, user] = bl;
      const t = tva(LIGNES[k]);
      const det = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_QTE_CMDE) ORDER BY lg_FAMILLE_ID), '') FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${blId}'`);
      const cmd = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID), '') FROM t_order_detail WHERE lg_ORDER_ID = '${ID[k]}'`);
      const statut = q(`SELECT str_STATUT FROM t_order WHERE lg_ORDER_ID = '${ID[k]}'`);
      if (r.resultat !== 'CREE' || r.reference !== N[k] || ref !== N[k] || Number(mht) !== ht(LIGNES[k]) || Number(mtva) !== t || Number(httc) !== ht(LIGNES[k]) + t
        || dbl !== dateAttendue[k] || user !== ID_SA || det !== cmd || !det || statut !== 'is_Closed' || !bilan[N[k]] || bilan[N[k]].blId !== blId || r.coche) {
        ecartsBl.push(k + ' : ' + JSON.stringify({ r, bl, det, cmd, statut }));
      }
    }
    for (const k of ['C', 'E']) {
      if (g[N[k]].resultat || q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID = '${ID[k]}'`) !== '0') { ecartsBl.push(k + ' touché'); }
    }
    ok('Rapprochement BL par BL : tableau = bilan = base (référence, HT, TVA, TTC, date, utilisateur, lignes = commande, commande close) ; C et E intacts', ecartsBl.length === 0, ecartsBl.join(' | '));
    const resume = await p.evaluate(() => Ext.getCmp('fenetreCreationBlImportes').down('#resumeBlImportes').getEl().dom.innerText);
    ok('Résumé = nombres du bilan', resume.includes('4 BL créé(s), 0 ignoré(s)') && resume.includes('0 en échec'), resume);

    /* bilan avant / apres */
    const apres = compter();
    const nbLignes = ['A', 'B', 'D', 'G'].reduce((s, k) => s + Number(q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${ID[k]}'`)), 0);
    const delta = Object.fromEntries(TABLES.map((t) => [t, apres[t] - AVANT[t]]));
    ok('Bilan avant / après : 6 commandes, 4 BL, lignes de BL = lignes des commandes, aucun mouvement de stock ni de caisse, stock inchangé',
      delta.t_order === 6 && delta.t_bon_livraison === 4 && delta.t_bon_livraison_detail === nbLignes && delta.mvttransaction === 0 && delta.hmvtproduit === 0 && delta.t_mvt_caisse <= 0 && STOCK() === STOCK_AVANT,
      JSON.stringify(delta) + ' lignes ' + nbLignes);

    /* relance : rien de plus */
    const relance = await p.evaluate(async (ids) => (await fetch('../api/v1/commande/import-bl/bl-creation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bls: ids.map((id) => ({ orderId: id, date: new Date().toISOString().slice(0, 10) })) }) })).json(), [ID.A, ID.C]);
    ok('Relance : déjà créé et à réconcilier ignorés, aucun BL de plus', relance.crees === 0 && relance.ignores === 2 && Number(q('SELECT COUNT(*) FROM t_bon_livraison')) === apres.t_bon_livraison, JSON.stringify(relance).slice(0, 300));

    /* fermeture : liste des commandes rechargee, A, B, D, G sortis ; fenetre rouverte : C et E seuls */
    await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: /^Fermer$/ }).click();
    await p.waitForFunction(() => !Ext.getCmp('fenetreCreationBlImportes') && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const refsListe = await p.evaluate(() => { const l = []; Ext.getCmp('OderGrid').getStore().each((r) => { l.push(r.get('lg_ORDER_ID')); }); return l; });
    ok('Liste des commandes rechargée : A, B, D, G n\'y sont plus', ['A', 'B', 'D', 'G'].every((k) => !refsListe.includes(ID[k])), refsListe.length);
    await p.locator('#OderGrid').getByText('CRÉER LES BL IMPORTÉS', { exact: true }).click();
    await p.waitForFunction(() => { const w = Ext.getCmp('fenetreCreationBlImportes'); return w && w.isVisible(true) && w.down('#grilleBlImportes').getStore().getCount() > 0; }, null, { timeout: 30000 });
    const reste = Object.keys(await tableau()).sort();
    ok('Fenêtre rouverte : seuls C et E restent', JSON.stringify(reste) === JSON.stringify([N.C, N.E]), reste.join(' '));
    await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: /^Fermer$/ }).click();

    /* droit : un administrateur ne voit pas le bouton, 403 sur les deux routes */
    const pa = await connecter(ENV_E2E.LOGIN);
    await commandes(pa);
    const vu = await pa.evaluate(() => { const x = Ext.getCmp('OderGrid').down('#btnCreerBlImportes'); return !!(x && x.isVisible(true)); });
    const codes = await pa.evaluate(async (id) => [(await fetch('../api/v1/commande/import-bl/bl-a-creer')).status,
      (await fetch('../api/v1/commande/import-bl/bl-creation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bls: [{ orderId: id, date: '2026-12-01' }] }) })).status], ID.C);
    ok('Droit : un administrateur ne voit pas le bouton et reçoit 403 sur les deux routes', !vu && codes[0] === 403 && codes[1] === 403, JSON.stringify({ vu, codes }));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    const ids = commandesDuTest().split(',').map((x) => x.replace(/'/g, '')).filter(Boolean);
    /* fichiers de reconciliation : retires par la route de l'ecran */
    try {
      const b2 = await ENV_E2E.lancer(chromium);
      const p2 = await (await b2.newContext()).newPage();
      await p2.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
      await p2.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p2.fill('#str_password', 'e2etest'); await p2.click('#login');
      await p2.waitForURL('**/general/**', { timeout: 60000 });
      await p2.evaluate(async (l) => { for (const id of l) { await fetch('../commande?action=reconciliation-save&orderId=' + id, { method: 'POST', body: '{"nonReconnus":[]}' }); } }, ids);
      await b2.close();
    } catch (e) { console.log('reconciliation : ' + e.message); }
    retirer();
    const fin = compter();
    ok('Données retirées : mêmes nombres de lignes qu\'avant, ligne de l\'extranet retirée, compteur rendu', TABLES.every((t) => fin[t] === AVANT[t])
      && q(`SELECT COUNT(*) FROM extranet_liste_ligne WHERE cellules LIKE '%${N.B}%'`) === '0'
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === COMPTEUR, JSON.stringify(TABLES.filter((t) => fin[t] !== AVANT[t])));
    const nOk = res.filter((r) => r.c).length;
    console.log(`\n${nOk}/${res.length} contrôles réussis`);
    process.exit(nOk === res.length ? 0 : 1);
  }
})();
