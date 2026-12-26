/* SUIVI DU 16/12, POINT 2 : L'ASSOCIATION ORDINAIRE D'UNE LIGNE DE BL NE VERROUILLE PAS LA LIGNE DE COMMANDE.
 *
 * CORRIGE le 16/12 (association sure, voir test-association-defaire-1612.js) : sur l'ancien code, (b) 7 -> 11 boites
 * et (a) une association perdue (16 ou 18 au lieu de 23) ; sur le nouveau, les deux passent.
 *
 * Deux onglets du même poste (même session) ont la même réconciliation ouverte : l'onglet A par l'import, l'onglet B
 * par l'icône « Réconcilier les produits non reconnus » de la liste des commandes. Vrais clics (« Associer »,
 * recherche, sélection, « Confirmer : ajouter le code … ? »). Produit P créé par la réconciliation d'un BL Ubipharm ;
 * BL Ubipharm (sans lot, comme les fichiers Laborex) : P par son code (3 boîtes, reconnu), puis trois codes inconnus U1 (5), U2 (7), U3 (4), associés à P.
 *  (b) même ligne associée deux fois : A associe U3, puis B (fenêtre restée ouverte) associe U3 à son tour ;
 *      attendu : 3 + 4 = 7 boîtes, le second ajout refusé ou sans effet.
 *  (a) deux lignes associées en même temps : une connexion à part tient la ligne de commande de P (SELECT ... FOR
 *      UPDATE, 6 s) ; A confirme U1 et B confirme U2 pendant ce temps ; attendu : 7 + 5 + 7 = 19 boîtes, montant au
 *      prix de chaque ligne.
 * Puis le BL est créé depuis la commande (sa ligne reprend la quantité fausse) et son entrée en stock est demandée
 * (vrais écrans) : les lignes associées n'ont pas de lot, l'entrée est refusée (« Produits non saisis ») tant que
 * l'utilisateur n'a pas saisi ce qu'il a compté ; le stock ne prend donc pas la quantité fausse en silence.
 * Tout est retiré à la fin (produit, commandes, BL, mouvements, traces, numéro de commande).
 * Lancement seul : node src/test/e2e/import-bl/test-association-concurrente-1612.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-assoc-conc-1612';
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

    /* ---------- BL Ubipharm (sans lot dans le fichier) : P reconnu (3), U1, U2, U3 inconnus ---------- */
    const L = [{ code: P.x, des: P.des, qte: 3, pa: P.pa, pv: P.pv }].concat(U.map((u) => ({ code: u.code, des: 'DOLIPRANE 500MG CPR B16 ' + u.n, qte: u.qte, pa: u.pa, pv: P.pv })));
    const corps = await importer(ecrire('bl2', csvUbi(L)), 'UBIPHARM', 'LABOREX-CI YOP');
    const cmd = corps.orderId;
    fa = await fenetreDe(p);
    ok('BL Ubipharm : P reconnu (3 boîtes), trois lignes inconnues', ligneP(cmd) === `1|3|${3 * P.pa}` && (corps.nonReconnus || []).length === 3, ligneP(cmd) + ' ' + JSON.stringify((corps.nonReconnus || []).map((x) => x.cip)));

    /* onglet B : meme reconciliation, ouverte depuis la liste des commandes */
    const p2 = await p.context().newPage();
    p2.on('pageerror', (e) => erreurs.push('onglet B : ' + e.message));
    await p2.setViewportSize({ width: 1366, height: 768 });
    await p2.goto(p.url(), { waitUntil: 'domcontentloaded' });
    await p2.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p2.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p2.waitForFunction(() => Ext.getCmp('OderGrid') && !Ext.getCmp('OderGrid').getStore().isLoading() && Ext.getCmp('OderGrid').getStore().getCount() > 0, null, { timeout: 60000 });
    const rang = await p2.evaluate((id) => Ext.getCmp('OderGrid').getStore().findExact('lg_ORDER_ID', id), cmd);
    ok('Onglet B : la commande est dans la liste', rang >= 0, rang);
    /* icone « Reconcilier les produits non reconnus » de la ligne (colonne d'actions, a droite) */
    const icone = await p2.evaluate((r) => {
      const g = Ext.getCmp('OderGrid'); const n = g.getView().getNode(r);
      const im = [...n.querySelectorAll('img')].filter((x) => /coches/.test(x.getAttribute('src') || '') || /Réconcilier/.test(x.getAttribute('data-qtip') || ''));
      if (!im.length) { return { erreur: [...n.querySelectorAll('img')].map((x) => (x.getAttribute('src') || '') + '/' + (x.getAttribute('data-qtip') || '')).join(' ') }; }
      im[0].id = im[0].id || 'zze2e-reconcilier'; return { id: im[0].id };
    }, rang);
    if (icone.erreur !== undefined) { throw new Error('icone absente : ' + icone.erreur); }
    await p2.locator('#' + icone.id).scrollIntoViewIfNeeded();
    await p2.locator('#' + icone.id).click();
    await p2.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 20000 });
    await p2.waitForTimeout(1200);
    const fb = await fenetreDe(p2);
    ok('Onglet B : la réconciliation s\'ouvre, trois lignes à traiter', !!fb && await p2.evaluate((id) => Ext.getCmp(id).getGrid().getStore().getCount(), fb) === 3);

    /* ---------- (b) meme ligne U3, associee dans A puis dans B ---------- */
    const a3 = await armer(p, fa, U[2].code, P.x);
    ok('A, U3 : « Confirmer : ajouter le code … ? » dans le bouton', /^Confirmer/.test(a3.texte), a3.texte);
    await a3.bt.click();
    ok('A, U3 : ligne « Associé »', await associe(p, fa, U[2].code), await statut(p, fa, U[2].code));
    const apresA3 = ligneP(cmd);
    ok('Commande après A : P = 3 + 4 = 7 boîtes, montant 3 × 615 + 4 × 620', apresA3 === `1|7|${3 * 615 + 4 * 620}`, apresA3);
    const b3 = await armer(p2, fb, U[2].code, P.x);
    await b3.bt.click().catch(() => {});
    await p2.waitForTimeout(2500);
    const apresB3 = ligneP(cmd);
    /* association sure (16/12) : le refus s'affiche dans B ; on le ferme */
    if (await p2.evaluate(() => Ext.Msg.isVisible())) { await p2.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click().catch(() => {}); await p2.waitForTimeout(300); }
    ok('(b) Même ligne U3 associée une seconde fois dans B : refusée, P reste à 7 boîtes', apresB3 === apresA3, JSON.stringify({ apresA3, apresB3, ecranB: await statut(p2, fb, U[2].code) }));
    /* fenetre d'association de B eventuellement restee ouverte */
    for (let k = 0; k < 2; k++) {
      const croix = p2.locator('.x-window').filter({ hasText: /^Associer/ }).locator('.x-tool-close').filter({ visible: true });
      if (await croix.count()) { await croix.last().click().catch(() => {}); await p2.waitForTimeout(400); }
    }
    const base = ligneP(cmd).split('|').map(Number);

    /* ---------- (a) U1 dans A et U2 dans B, en meme temps, ligne de P tenue 6 s ---------- */
    const a1 = await armer(p, fa, U[0].code, P.x);
    const b2 = await armer(p2, fb, U[1].code, P.x);
    const detail = q(`SELECT lg_ORDERDETAIL_ID FROM t_order_detail WHERE lg_ORDER_ID = '${cmd}' AND lg_FAMILLE_ID = '${P.id}'`);
    const tenue = tenir(`START TRANSACTION; SELECT int_NUMBER FROM t_order_detail WHERE lg_ORDERDETAIL_ID = '${detail}' FOR UPDATE; SELECT SLEEP(6); COMMIT;`);
    await p.waitForTimeout(800);
    await Promise.all([a1.bt.click(), b2.bt.click()]);
    await tenue;
    const okA = await associe(p, fa, U[0].code), okB = await associe(p2, fb, U[1].code);
    const final = ligneP(cmd);
    const attendu = `1|${base[1] + 5 + 7}|${base[2] + 5 * 610 + 7 * 600}`;
    ok(`(a) U1 (A) et U2 (B) associées en même temps : P = ${base[1]} + 5 + 7 = ${base[1] + 12} boîtes, montant ${base[2] + 5 * 610 + 7 * 600}`,
      okA && okB && final === attendu, JSON.stringify({ okA, okB, final, attendu }));
    await fermer(p).catch(() => {});
    await fermer(p2).catch(() => {});
    await p2.close();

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
    /* entree en stock : les lignes associees n'ont pas de lot ; l'entree doit refuser tant que l'utilisateur n'a pas saisi
       ce qu'il a compte (la quantite fausse de la commande ne doit pas entrer en silence) */
    await cliquer(p, '#btn_enterstock');
    if (await attendreMessage(p, 'UNITÉS GRATUITES', 5000)) { await repondre(p, 'yes'); }
    if (await attendreMessage(p, "Confirmer l'entrée en stock", 8000)) { await repondre(p, 'yes'); }
    const refus = await attendreMessage(p, 'Produits non saisis', 30000);
    const texteRefus = await p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((m) => m.isVisible()).map((m) => m.el.dom.textContent.slice(0, 200)).join(' | '));
    if (refus) { await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click().catch(() => {}); }
    const stock1 = Number(q(`SELECT IFNULL(SUM(int_NUMBER_AVAILABLE), 0) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P.id}'`));
    const mvt = q(`SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID = '${P.id}'`);
    ok(`Entrée en stock refusée tant que les lots ne sont pas saisis (« Produits non saisis … ${qteCmd} ») : stock de P inchangé (${stock0}), aucun mouvement`,
      refus && new RegExp('/' + qteCmd + '\\)').test(texteRefus) && stock1 === stock0 && mvt === '0', JSON.stringify({ texteRefus, stock0, stock1, mvt }));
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
