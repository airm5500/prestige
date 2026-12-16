/* PLAN DU 15/12/2026, POINT 6 : IMPORT DES BL COPHARMED, COMME UBIPHARM ET DPCI.
 *
 * Demande : appliquer a Copharmed ce qui a ete fait pour Ubipharm et DPCI ; numero de BL = colonne B, UG = colonne K,
 * TVA = colonne M (« 0% », « 18% ») ; colonne F : codes CIP alternatifs (« "8004720;8004724;" »).
 *
 * Parcours par les ecrans (Commandes > « IMPORTER UNE COMMANDE », modele COPHARMED, grossiste Copharmed), compte e2e.
 * Fichier FABRIQUE (jamais un vrai BL) de 6 lignes : 15 colonnes, en-tete, separateur ;, fins de ligne CRLF :
 *   P1 x2 TVA 0 %, P2 x3 + 1 UG TVA 18 % prix public decimal « 1234.00 », P3 x1 TVA 0 % designation avec « ; »,
 *   P4 x4 + 2 UG TVA 18 % ; une ligne dont le CIP est inconnu mais dont un code alternatif est celui de P5 (x5) ;
 *   un produit inconnu partout (TVA 18 %, alternatifs inconnus) ; un produit au CIP inconnu dont le seul alternatif est
 *   le debut commun des EAN de plusieurs fiches (contre-verification de Codex : jamais le premier produit venu).
 * Controles :
 *  1. import : commande creee, numero de BL de la colonne B retenu (reponse et base) ;
 *  2. rapprochement fichier = commande (base) = ecran de la commande, ligne par ligne : produit, quantite, UG ;
 *  3. le code alternatif retrouve P5 ; le produit inconnu est seul dans les non reconnus, avec TVA 18 et code TVA 18 ;
 *  4. montants du BL (HT, TVA) lus dans le fichier : HT = somme quantite x prix de cession, TVA = arrondi par taux ;
 *  5. bilan avant / apres : 1 commande, 5 lignes, aucun BL, lot ni mouvement, stock intact.
 * Donnees retirees a la fin. Lancement seul : node src/test/e2e/import-bl/test-import-bl-copharmed-1512.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/\r\n/g, '\n').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const T = String(Date.now()).slice(-6);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const COPHARMED = q("SELECT CONCAT(lg_GROSSISTE_ID, '|', str_LIBELLE) FROM t_grossiste WHERE str_LIBELLE LIKE 'COPHARMED%' AND str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1").split('|');
const ID_USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${ID_USER}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
/* produits reconnus sans ambiguite par leur CIP, en stock a l'emplacement du compte */
const PRODUITS = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.int_PAF, f.int_PRICE) FROM t_famille f"
  + " JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'"
  + ` JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable' AND s.lg_EMPLACEMENT_ID = '${EMPL}'`
  + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_PAF > 0 AND f.int_PRICE > 0"
  + " AND (SELECT COUNT(*) FROM t_famille y WHERE y.int_CIP LIKE CONCAT(f.int_CIP, '%') OR y.int_EAN13 LIKE CONCAT(f.int_CIP, '%')) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste z WHERE z.str_CODE_ARTICLE LIKE CONCAT(f.int_CIP, '%') AND z.lg_FAMILLE_ID <> f.lg_FAMILLE_ID)"
  + " AND LENGTH(f.int_CIP) = 7 GROUP BY f.lg_FAMILLE_ID ORDER BY f.lg_FAMILLE_ID LIMIT 5").split('\n').filter(Boolean)
  .map((l) => { const [id, cip, paf, prix] = l.split('|'); return { id, cip, paf: Number(paf), prix: Number(prix) }; });
const [P1, P2, P3, P4, P5] = PRODUITS;
const IDS = PRODUITS.map((p) => "'" + p.id + "'").join(',') || "''";
/* codes inconnus : 7 chiffres, ni CIP, ni EAN, ni code article (marque du test : 98 + horodatage) */
const inconnu = (k) => '98' + T.slice(-4) + k;
const libre = (c) => q(`SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%'`) === '0'
  && q(`SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%'`) === '0';
const X1 = inconnu(1), X2 = inconnu(2), X3 = inconnu(3), X4 = inconnu(4);
const NUM = '10-9' + T + '-00';
/* debut de code (7 chiffres) commun a plusieurs fiches importables : ambigu, il ne doit designer aucune fiche */
const AMBIGU = q("SELECT LEFT(f.int_EAN13, 7) p FROM t_famille f JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND LENGTH(f.int_EAN13) = 13 AND f.int_EAN13 REGEXP '^[0-9]+$'"
  + " GROUP BY p HAVING COUNT(DISTINCT f.lg_FAMILLE_ID) > 1 ORDER BY p LIMIT 1");
const X5 = inconnu(5);
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-copharmed-'));
const ENTETE = 'Date;Numero Facture;Numero Ligne;Code Interne;Code Cip;Code CIP Alternatif;Description;Laboratoire;Quantite Demandee;Quantitee livree;Unite Gratuite;Prix de Cession Hors Taxe;Taux Taxe;Prix public;Prix TTC';
const j = new Date();
const DATE = String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear();
/* [code, alternatifs, designation, demande, livree, ug, pa, taux, pv] */
const LIGNES = PRODUITS.length >= 5 ? [
  [P1.cip, '', 'ZZE2E COPH UN', 2, 2, 0, P1.paf + 3, '0%', String(P1.prix)],
  [P2.cip, '"' + X3 + ';"', 'ZZE2E COPH DEUX', 3, 3, 1, P2.paf + 5, '18%', P2.prix + '.00'],
  [P3.cip, '', '"ZZE2E COPH; TROIS"', 2, 1, 0, P3.paf, '0%', String(P3.prix)],
  [P4.cip, '', 'ZZE2E COPH QUATRE', 4, 4, 2, P4.paf + 7, '18%', String(P4.prix)],
  [X1, '"' + X4 + ';' + P5.cip + ';"', 'ZZE2E COPH ALTERNATIF', 5, 5, 0, P5.paf + 1, '0%', String(P5.prix)],
  [X2, '"' + X3 + ';9;"', 'ZZE2E COPH INCONNU', 2, 2, 0, 1500, '18%', '2100'],
  [X5, '"' + AMBIGU + ';"', 'ZZE2E COPH AMBIGU', 1, 1, 0, 900, '0%', '1300']] : [];
const texte = [ENTETE].concat(LIGNES.map(([c, alt, d, dem, liv, ug, pa, tx, pv], i) => [DATE, NUM, i + 1, '1000' + i, c, alt, d, 'ZZE2E LABO', dem, liv, ug, pa, tx, pv, pv].join(';'))).join('\r\n') + '\r\n';
const FICHIER = path.join(DOSSIER, NUM + '.csv');
const TABLES = ['t_order', 't_order_detail', 't_bon_livraison', 't_bon_livraison_detail', 't_lot', 't_warehouse', 'hmvtproduit', 'mvttransaction'];
const compter = () => { const o = {}; q(TABLES.map((t) => `SELECT '${t}', COUNT(*) FROM ${t}`).join(' UNION ALL ')).split('\n').forEach((l) => { const [t, n] = l.split('\t'); o[t] = Number(n); }); return o; };
const stock = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID), '') FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS})`);
let orderId = null;

function retirer() {
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(lg_ORDER_ID), '') FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_USER}' AND (str_REF_BL_IMPORT = '${NUM}' OR lg_ORDER_ID = '${orderId || ''}')`).split(',').filter(Boolean);
  const cmd = ids.map((x) => "'" + x + "'").join(',') || "''";
  const ordres = [`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
    `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN (${cmd})`,
    `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`];
  for (const o of ordres) { try { exec(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); } }
  try { fs.rmSync(DOSSIER, { recursive: true, force: true }); } catch (e) { /* */ }
}

(async () => {
  const pret = COPHARMED[0] && PRODUITS.length >= 5 && [X1, X2, X3, X4, X5].every(libre) && /^[0-9]{7}$/.test(AMBIGU) && libre(AMBIGU) === false;
  ok('Précondition : grossiste Copharmed, 5 produits reconnus, 5 codes inconnus, un début de code ambigu', pret, [COPHARMED.join(' '), PRODUITS.length, AMBIGU].join(' / '));
  if (!pret) { process.exit(1); }
  fs.writeFileSync(FICHIER, texte, 'utf8');
  const AVANT = compter();
  const STOCK_AVANT = stock();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  let corps = '';
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    const m = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await m.count()) { await m.click().catch(() => {}); }

    /* 1. import par l'ecran */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
    await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
    await p.locator('#xlsxdialog input[type=file]').setInputFiles(FICHIER);
    const fleche = async (nom) => {
      const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom);
      await p.locator('#' + id).click();
    };
    await fleche('modeBL');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^COPHARMED$/ }).first().click();
    await fleche('lg_GROSSISTE_ID');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: COPHARMED[1] }).first().click();
    const rep = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
    await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
    corps = await (await rep).text();
    const o = JSON.parse(corps);
    orderId = o.orderId;
    const enBase = q(`SELECT CONCAT_WS('|', IFNULL(str_REF_BL_IMPORT, ''), IFNULL(int_MHT_BL_IMPORT, ''), IFNULL(int_TVA_BL_IMPORT, ''), lg_GROSSISTE_ID) FROM t_order WHERE lg_ORDER_ID = '${orderId}'`).split('|');
    ok('1. Import accepté, commande créée chez Copharmed', !!orderId && enBase[3] === COPHARMED[0], corps.slice(0, 300));
    ok('1. Numéro de BL de la colonne B retenu : réponse = base', o.numeroBl === NUM && enBase[0] === NUM, o.numeroBl + ' / ' + enBase[0]);

    /* 2. rapprochement fichier = base = ecran */
    const attendu = [[P1, 2, 0], [P2, 3, 1], [P3, 1, 0], [P4, 4, 2], [P5, 5, 0]].map(([pr, n, ug]) => pr.id + ':' + n + ':' + ug).sort();
    const base = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER, ':', IFNULL(ug, 0)) ORDER BY lg_FAMILLE_ID), '') FROM t_order_detail WHERE lg_ORDER_ID = '${orderId}'`).split(',').filter(Boolean).sort();
    ok('2. Commande en base = fichier : 5 produits, quantités livrées, UG (colonne K)', JSON.stringify(base) === JSON.stringify(attendu), JSON.stringify(base) + ' / ' + JSON.stringify(attendu));
    const fermer = async () => { for (let i = 0; i < 4; i++) { const vu = await p.evaluate(() => Ext.WindowManager.getActive() && Ext.WindowManager.getActive().isVisible() ? Ext.WindowManager.getActive().getId() : ''); if (!vu) { return; } await p.keyboard.press('Escape'); await p.waitForTimeout(500); } };
    await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.hide(); } });
    await fermer();
    const ref = q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${orderId}'`);
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
    await p.click('#rechecher input, input#rechecher-inputEl');
    await p.keyboard.type(ref, { delay: 20 });
    await p.keyboard.press('Enter');
    const l = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
    await l.waitFor({ timeout: 30000 });
    const ligneListe = (await l.innerText()).replace(/\s+/g, ' ');
    ok('2. Liste des commandes : la commande porte le numéro de BL', ligneListe.includes(NUM), ligneListe);
    /* ouverture comme l'utilisateur : icone « Modifier » de la ligne */
    await l.locator('img[data-qtip="Modifier"]').first().click();
    await p.waitForFunction(() => Ext.getCmp('gridpanelID') && Ext.getCmp('gridpanelID').isVisible(true) && !Ext.getCmp('gridpanelID').getStore().isLoading() && Ext.getCmp('gridpanelID').getStore().getCount() > 0, null, { timeout: 30000 });
    /* l'ecran de la commande n'affiche pas d'UG (aucun modele) : produit et quantite ; l'UG est comparee base = fichier */
    const ecran = await p.evaluate(() => Ext.getCmp('gridpanelID').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') + ':' + r.get('int_NUMBER')).sort());
    const baseSansUg = base.map((x) => x.split(':').slice(0, 2).join(':')).sort();
    ok('2. Écran de la commande = base, ligne par ligne (produit, quantité)', JSON.stringify(ecran) === JSON.stringify(baseSansUg), JSON.stringify(ecran) + ' / ' + JSON.stringify(baseSansUg));

    /* 3. code alternatif et produit inconnu */
    const trace = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(code_brut, '>', IFNULL(lg_FAMILLE_ID, '-')) ORDER BY rang), '') FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${orderId}'`);
    ok('3. Code alternatif : la ligne au CIP inconnu retrouve P5 par la colonne F', base.some((x) => x.startsWith(P5.id + ':5:')), trace);
    const nr = o.nonReconnus || [];
    const nrX2 = nr.find((x) => x.cip === X2);
    ok('3. Non reconnus : le produit inconnu partout, avec TVA 18 et le code TVA 18', !!nrX2 && Number(nrX2.tva) === 18
      && !!nrX2.codeTvaId && q(`SELECT int_VALUE FROM t_code_tva WHERE lg_CODE_TVA_ID = '${nrX2.codeTvaId}'`) === '18', JSON.stringify(nr));
    ok('3. Alternatif ambigu (début d\'EAN de plusieurs fiches) : aucune fiche prise au hasard, la ligne est non reconnue', nr.length === 2 && nr.some((x) => x.cip === X5), JSON.stringify(nr));
    ok('3. Trace de correspondance : le CIP du fichier (colonne E) est gardé, pas le code alternatif', /(^|,)/.test(trace) && trace.includes(X1 + '>' + P5.id) && !trace.includes(P5.cip + '>'), trace);

    /* 4. montants du BL lus dans le fichier */
    const ht = LIGNES.reduce((s, [, , , , liv, , pa]) => s + liv * Math.trunc(pa), 0);
    const base18 = LIGNES.filter((x) => x[7] === '18%').reduce((s, [, , , , liv, , pa]) => s + liv * Math.trunc(pa), 0);
    const tva = Math.round(base18 * 18 / 100);
    ok('4. Montants du BL : HT = Σ quantité × prix de cession, TVA = arrondi(base 18 % × 18 %)', Number(enBase[1]) === ht && Number(enBase[2]) === tva, enBase.slice(1, 3).join(' / ') + ' attendu ' + ht + ' / ' + tva);

    /* 5. bilan */
    const APRES = compter();
    const d = Object.fromEntries(TABLES.map((x) => [x, APRES[x] - AVANT[x]]));
    const attenduD = { t_order: 1, t_order_detail: 5, t_bon_livraison: 0, t_bon_livraison_detail: 0, t_lot: 0, t_warehouse: 0, hmvtproduit: 0, mvttransaction: 0 };
    ok('5. Bilan : 1 commande, 5 lignes, aucun BL, lot ni mouvement', TABLES.every((x) => d[x] === attenduD[x]), JSON.stringify(d));
    ok('5. Stock intact', stock() === STOCK_AVANT);
    ok('Aucune erreur JavaScript', err.length === 0, JSON.stringify(err.slice(0, 3)));
  } catch (e) {
    ok('Parcours sans exception', false, (e.stack || e.message) + ' ' + corps.slice(0, 300));
  } finally {
    await b.close().catch(() => {});
    retirer();
    const restes = q(`SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_USER}' AND str_REF_BL_IMPORT = '${NUM}'`);
    ok('Données d\'essai retirées, compteur de commandes rendu', restes === '0' && (!orderId || q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${orderId}'`) === '0')
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === COMPTEUR, restes);
    const n = res.filter((r) => r.c).length;
    console.log(n + '/' + res.length + ' contrôles réussis');
    process.exit(n === res.length ? 0 : 1);
  }
})();
