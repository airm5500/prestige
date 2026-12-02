/* DEMANDE DU 02/12/2026 : FIN DE L'IMPORT DE BL EN MASSE.
 *
 * Mots de l'utilisateur : « apres integration de masse la vue reste et les BL sont a l'arriere plan ; elle doit marquer
 * un message pour dire que c'est fini ainsi on revient aux bl au clic sur ok et eviter qu'on ne clic encore pour
 * revalider ».
 *
 * Parcours par les ecrans (Commandes en cours > « IMPORTER DES BL »), compte e2e-sa, fichier DPCI de trois BL de
 * contenus differents (1, 2 et 3 lignes, quantites > 1, taux 0, 9 et 18). La base ne sert qu'a preparer et a controler.
 *  1. analyse puis import (confirmation dans le bouton) : trois commandes ;
 *  2. message de fin DANS la fenetre (« Import terminé », bilan 3 importé(s)), aucune fenetre surgissante ;
 *  3. plus rien pour revalider : pas de bouton « Importer », « Analyser », fichier, modele et grossiste inactifs, coches
 *     bloquees ; un clic a la place de l'ancien bouton n'envoie rien ;
 *  4. « OK » ferme la fenetre et revient a la liste des commandes, rechargee : les trois commandes y sont (reference,
 *     numero de BL), comme en base ;
 *  5. delais : message de fin affiche moins de 1 s apres la reponse du serveur ; liste revenue moins de 3 s apres « OK » ;
 *  6. bilan avant / apres : 3 commandes, 6 lignes, aucun BL, aucun lot, aucun mouvement, stock intact.
 * Donnees retirees a la fin. Lancement seul : node src/test/e2e/import-bl/test-fin-import-bl-0212.js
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
const DPCI = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'DPCI' AND str_STATUT = 'enable' LIMIT 1");
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${ID_SA}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const PLAFOND_MESSAGE_MS = 1000, PLAFOND_RETOUR_MS = 3000;
/* produits reconnus sans ambiguite, en stock a l'emplacement du compte */
const PRODUITS = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, REPLACE(f.str_NAME, ';', ' '), f.int_PAF, f.int_PRICE) FROM t_famille f"
  + " JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'"
  + ` JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable' AND s.lg_EMPLACEMENT_ID = '${EMPL}'`
  + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_PAF > 0 AND f.int_PRICE > 0"
  + " AND (SELECT COUNT(*) FROM t_famille y WHERE y.int_CIP LIKE CONCAT(f.int_CIP, '%') OR y.int_EAN13 LIKE CONCAT(f.int_CIP, '%')) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste z WHERE z.str_CODE_ARTICLE LIKE CONCAT(f.int_CIP, '%') AND z.lg_FAMILLE_ID <> f.lg_FAMILLE_ID)"
  + " AND LENGTH(f.int_CIP) = 7 AND f.str_NAME NOT LIKE '%\"%'"
  + " GROUP BY f.lg_FAMILLE_ID ORDER BY f.lg_FAMILLE_ID LIMIT 6").split('\n').filter(Boolean)
  .map((l) => { const [id, cip, nom, paf, prix] = l.split('|'); return { id, cip, nom, paf: Number(paf), prix: Number(prix) }; });
const IDS = PRODUITS.map((p) => "'" + p.id + "'").join(',') || "''";
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-fin-import-bl-'));
const fichier = (nom, texte) => { const f = path.join(DOSSIER, nom); fs.writeFileSync(f, texte, 'latin1'); return f; };
const TABLES = ['t_order', 't_order_detail', 't_bon_livraison', 't_bon_livraison_detail', 't_lot', 't_warehouse', 'hmvtproduit', 'mvttransaction'];
const compter = () => { const o = {}; q(TABLES.map((t) => `SELECT '${t}', COUNT(*) FROM ${t}`).join(' UNION ALL ')).split('\n').forEach((l) => { const [t, n] = l.split('\t'); o[t] = Number(n); }); return o; };
const stock = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID), '') FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS})`);

const [P1, P2, P3, P4, P5, P6] = PRODUITS;
const A = 'R8' + T + '1', B = 'R8' + T + '2', C = 'R8' + T + '3';
/* ligne DPCI : [produit, quantite, pa, pv, tva, numero] */
const dpciTexte = (lignes) => lignes.map(([p, n, a, v, tva, num], i) => [i + 1, p.nom, p.cip, Number(a).toFixed(1), Number(v).toFixed(1), Number(tva).toFixed(1), n, 0, num].join(';') + ';').join('\r\n') + '\r\n';
const LIGNES = PRODUITS.length >= 6 ? [[P1, 2, P1.paf + 3, P1.prix, 9, A],
  [P2, 3, P2.paf + 5, P2.prix, 0, B], [P3, 1, P3.paf + 1, P3.prix, 18, B],
  [P4, 4, P4.paf + 7, P4.prix, 18, C], [P5, 6, P5.paf, P5.prix, 9, C], [P6, 2, P6.paf + 2, P6.prix, 0, C]] : [];
const attendu = (num) => LIGNES.filter((l) => l[5] === num).map(([p, n, a]) => p.id + ':' + n + ':' + n * a).sort().join(',');

const commandesDuTest = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
const parNumero = (num) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', lg_ORDER_ID, str_REF_ORDER, str_STATUT) SEPARATOR ';'), '') FROM t_order WHERE str_REF_BL_IMPORT = '${num}' AND lg_ORDER_ID IN (${commandesDuTest()})`)
  .split(';').filter(Boolean).map((x) => { const [id, ref, statut] = x.split('|'); return { id, ref, statut }; });
const lignesCommande = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER, ':', int_PRICE) ORDER BY lg_FAMILLE_ID), '') FROM t_order_detail WHERE lg_ORDER_ID = '${id}'`);

function retirer() {
  const cmd = commandesDuTest();
  const ordres = [`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
    `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN (${cmd})`,
    `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`];
  for (const o of ordres) { try { exec(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); } }
  try { fs.rmSync(DOSSIER, { recursive: true, force: true }); } catch (e) { /* */ }
}

process.on('unhandledRejection', (e) => console.log('attente abandonnée : ' + String(e && e.message).slice(0, 120)));

(async () => {
  ok('Précondition : DPCI, 6 produits en stock à l\'emplacement du compte', DPCI && PRODUITS.length >= 6, [DPCI, EMPL, PRODUITS.length].join(' '));
  if (!(DPCI && PRODUITS.length >= 6)) { process.exit(1); }
  const AVANT = compter();
  const STOCK_AVANT = stock();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  let envoisCreation = 0;
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('request', (r) => { if (r.url().includes('import-bl/creation')) { envoisCreation++; } });
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1200);
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }

    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await p.locator('#OderGrid').getByText('IMPORTER DES BL', { exact: true }).click();
    await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
    const choisir = async (itemId, texte) => {
      const id = await p.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#' + i).getEl().down('.x-form-trigger').id, itemId);
      await p.locator('#' + id).click();
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + texte + '$') }).first().click();
    };

    /* 1. analyse et import */
    await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(fichier('trois-bl.csv', dpciTexte(LIGNES)));
    await choisir('modeleBl', 'DPCI');
    await choisir('grossisteBl', 'DPCI');
    const repA = p.waitForResponse((r) => r.url().includes('import-bl/analyse'), { timeout: 120000 });
    await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
    await repA;
    await p.waitForTimeout(500);
    const bouton = () => p.evaluate(() => { const x = Ext.getCmp('fenetreImportBlMasse').down('#btnImporterBl'); return { texte: x.getText(), actif: !x.isDisabled(), visible: x.isVisible(true) }; });
    ok('1. Analyse : « Importer les 3 BL »', (await bouton()).texte === 'Importer les 3 BL' && (await bouton()).actif, JSON.stringify(await bouton()));
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /Importer les/ }).first().click();
    await p.waitForTimeout(700);
    const repC = p.waitForResponse((r) => r.url().includes('import-bl/creation'), { timeout: 300000 });
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
    const o = await (await repC).json();
    const tReponse = Date.now();
    const cmd = [A, B, C].map((n) => parNumero(n));
    ok('1. Import : une commande par BL, lignes = fichier', o.importes === 3 && cmd.every((l) => l.length === 1) && [A, B, C].every((n, i) => lignesCommande(cmd[i][0].id) === attendu(n)),
      JSON.stringify(o).slice(0, 200) + ' / ' + JSON.stringify(cmd));

    /* 2. message de fin dans la fenetre */
    await p.waitForFunction(() => { const w = Ext.getCmp('fenetreImportBlMasse'); return w && /Import terminé/.test(w.getEl().dom.innerText); }, null, { timeout: 10000 }).catch(() => {});
    const dMessage = Date.now() - tReponse;
    const fin = await p.evaluate(() => {
      const w = Ext.getCmp('fenetreImportBlMasse');
      if (!w) { return null; }
      const okB = w.query('button').filter((x) => x.getText() === 'OK' && x.isVisible(true))[0];
      return { texte: w.down('#resumeBl').getEl().dom.innerText.replace(/\s+/g, ' ').trim(), surgie: Ext.Msg.isVisible(), ok: !!okB,
        boutonsVisibles: w.query('button').filter((x) => x.isVisible(true)).map((x) => x.getText()) };
    });
    ok('2. Message de fin dans la fenêtre : « Import terminé », 3 importé(s), « OK » ; aucune fenêtre surgissante',
      fin && /Import terminé/.test(fin.texte) && /3 importé\(s\)/.test(fin.texte) && fin.ok && !fin.surgie, JSON.stringify(fin));
    ok('2. Délai : message de fin ≤ ' + PLAFOND_MESSAGE_MS + ' ms après la réponse du serveur (mesuré ' + dMessage + ' ms)', dMessage <= PLAFOND_MESSAGE_MS, dMessage);

    /* 3. plus rien pour revalider */
    const verrou = await p.evaluate(() => {
      const w = Ext.getCmp('fenetreImportBlMasse');
      const imp = w.down('#btnImporterBl');
      return { importer: imp.isVisible(true) && !imp.isDisabled(), analyser: !w.down('#btnAnalyserBl').isDisabled(),
        fichier: !w.down('#fichierBl').isDisabled(), modele: !w.down('#modeleBl').isDisabled(), grossiste: !w.down('#grossisteBl').isDisabled() };
    });
    ok('3. Plus rien pour revalider : « Importer » absent, « Analyser », fichier, modèle et grossiste inactifs',
      Object.values(verrou).every((v) => v === false), JSON.stringify(verrou));
    const avantClic = envoisCreation;
    await p.locator('#fenetreImportBlMasse .x-grid-row').first().locator('.x-grid-cell').first().click().catch(() => {});
    const coches = await p.evaluate(() => Ext.getCmp('fenetreImportBlMasse').coches().length);
    const btnImp = p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /Importer les|Confirmer/ });
    if (await btnImp.filter({ visible: true }).count()) { await btnImp.filter({ visible: true }).first().click({ force: true }).catch(() => {}); await p.waitForTimeout(400); }
    if (await btnImp.filter({ visible: true }).count()) { await btnImp.filter({ visible: true }).first().click({ force: true }).catch(() => {}); }
    await p.waitForTimeout(1500);
    ok('3. Coche et clics sur l\'emplacement du bouton : aucune coche, aucun nouvel envoi, toujours 3 commandes',
      coches === 0 && envoisCreation === avantClic && [A, B, C].every((n) => parNumero(n).length === 1), coches + ' / ' + (envoisCreation - avantClic));

    /* 4. « OK » : retour a la liste rechargee */
    const repListe = p.waitForResponse((r) => /commande|order/i.test(r.url()) && r.request().method() === 'GET' && !r.url().includes('import-bl'), { timeout: 15000 }).catch(() => null);
    const t0 = Date.now();
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /^OK$/ }).first().click({ timeout: 5000 }).catch(() => {});
    await p.waitForFunction(() => !Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 15000 }).catch(() => {});
    const dRetour = Date.now() - t0;
    await repListe;
    const liste = await p.evaluate(() => {
      const g = Ext.getCmp('OderGrid');
      return { fenetre: !!Ext.getCmp('fenetreImportBlMasse'), lignes: g ? g.getStore().getRange().map((r) => [r.get('str_REF_ORDER'), r.get('str_REF_BL_IMPORT') || r.get('str_REF_BL') || '']) : [] };
    });
    const refs = cmd.map((l) => l[0] && l[0].ref);
    const vues = refs.filter((r) => liste.lignes.some((l) => l[0] === r));
    ok('4. « OK » : fenêtre fermée, liste des commandes affichée et rechargée, les 3 commandes du fichier y sont (réf. de la base)',
      !liste.fenetre && vues.length === 3, JSON.stringify(refs) + ' / ' + JSON.stringify(liste.lignes.slice(0, 5)) + ' / fenêtre ' + liste.fenetre);
    ok('4. Délai : liste revenue ≤ ' + PLAFOND_RETOUR_MS + ' ms après « OK » (mesuré ' + dRetour + ' ms)', !liste.fenetre && dRetour <= PLAFOND_RETOUR_MS, dRetour);

    /* 6. bilan avant / apres */
    const APRES = compter();
    const d = Object.fromEntries(TABLES.map((x) => [x, APRES[x] - AVANT[x]]));
    const attenduD = { t_order: 3, t_order_detail: 6, t_bon_livraison: 0, t_bon_livraison_detail: 0, t_lot: 0, t_warehouse: 0, hmvtproduit: 0, mvttransaction: 0 };
    ok('6. Bilan : 3 commandes, 6 lignes, aucun BL, lot ni mouvement', TABLES.every((x) => d[x] === attenduD[x]), JSON.stringify(d));
    ok('6. Stock intact', stock() === STOCK_AVANT);
    ok('Aucune erreur JavaScript', err.length === 0, JSON.stringify(err.slice(0, 3)));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || e.message);
  } finally {
    await b.close().catch(() => {});
    retirer();
    const restes = q(`SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
    ok('Données d\'essai retirées, compteur de commandes rendu', restes === '0' && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === COMPTEUR, restes);
    const n = res.filter((r) => r.c).length;
    console.log(n + '/' + res.length + ' contrôles réussis');
    process.exit(n === res.length ? 0 : 1);
  }
})();
