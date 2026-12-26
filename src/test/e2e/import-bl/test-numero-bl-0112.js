/* DEMANDE DU 01/12/2026 : REGLE DU NUMERO DE BL (UNICITE A LA CREATION DU BL, PLUS A L'IMPORT).
 *
 * Mots de l'utilisateur : « on doit pouvoir importer le même BL parce que ce n'est pas définitif […] le numéro de BL
 * dans commande en cours est juste une information ; c'est à partir de création de BL que l'unicité est demise ».
 *
 * Parcours par les ecrans (Commandes en cours), compte e2e-sa. La base ne sert qu'a preparer et a controler.
 *  1. « IMPORTER DES BL » d'un fichier DPCI de deux BL (N : 2 lignes, taux 9 et 0 ; M : 1 ligne, taux 18) : deux
 *     commandes ;
 *  2. meme fichier : N et M « Déjà en commande en cours : <réf.> », decoches ; N se coche a la main et s'importe :
 *     deux commandes en cours au numero N (lignes = fichier) ;
 *  3. la premiere commande N est supprimee (icone, confirmation dans l'icone) ; N se reimporte ; le libelle ne cite
 *     plus que la commande restante ;
 *  4. « CRÉER LES BL IMPORTÉS » : la premiere commande N est cochee, la seconde signalee « même numéro » et decochee ;
 *     on coche les deux : la premiere devient un BL, la seconde est refusee avec un message precis ;
 *  5. « Créer BL » de la seconde commande N : refus (meme numero), fenetre gardee. Numero semblable R7/… (regle du
 *     01/12 : R7-123 n'est pas R7123) : la question « Créer quand même ? » s'affiche dans la fenetre et dans le bouton,
 *     rien n'est cree ; changer le numero l'efface ; second clic : BL cree. « Créer BL » de M avec N en minuscules
 *     (meme numero) : refus ; avec M : BL cree ;
 *  6. N n'est plus importable (« Déjà saisi », la coche ne prend pas). Fichier du numero semblable R7-… : « Numéro
 *     semblable déjà saisi », decoche, se coche et s'importe ; « CRÉER LES BL IMPORTÉS » le signale, decoche ; coche,
 *     il est cree ;
 *  7. « IMPORTER UNE COMMANDE » d'un fichier du seul BL N : rien ne bloque, la commande porte N ;
 *  8. bilan avant / apres : commandes, BL et lignes attendus, ni plus ni moins ; aucun mouvement, aucun lot, stock
 *     intact ; rapprochement fichier / tableau / commande / BL.
 * Donnees retirees a la fin. Lancement seul : node src/test/e2e/import-bl/test-numero-bl-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
require('../outils/controle-tva-coupe'); /* TVA quelconque : hors sujet ici */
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
/* produits reconnus sans ambiguite, en stock a l'emplacement du compte (« Créer BL » ne reprend que ceux-la) */
const PRODUITS = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, REPLACE(f.str_NAME, ';', ' '), f.int_PAF, f.int_PRICE) FROM t_famille f"
  + " JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'"
  + ` JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable' AND s.lg_EMPLACEMENT_ID = '${EMPL}'`
  + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_PAF > 0 AND f.int_PRICE > 0"
  + " AND (SELECT COUNT(*) FROM t_famille y WHERE y.int_CIP LIKE CONCAT(f.int_CIP, '%') OR y.int_EAN13 LIKE CONCAT(f.int_CIP, '%')) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste z WHERE z.str_CODE_ARTICLE LIKE CONCAT(f.int_CIP, '%') AND z.lg_FAMILLE_ID <> f.lg_FAMILLE_ID)"
  + " AND LENGTH(f.int_CIP) = 7 AND f.str_NAME NOT LIKE '%\"%'"
  + " GROUP BY f.lg_FAMILLE_ID ORDER BY f.lg_FAMILLE_ID LIMIT 4").split('\n').filter(Boolean)
  .map((l) => { const [id, cip, nom, paf, prix] = l.split('|'); return { id, cip, nom, paf: Number(paf), prix: Number(prix) }; });
const IDS = PRODUITS.map((p) => "'" + p.id + "'").join(',') || "''";
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-numero-bl-'));
const fichier = (nom, texte) => { const f = path.join(DOSSIER, nom); fs.writeFileSync(f, texte, 'latin1'); return f; };
const TABLES = ['t_order', 't_order_detail', 't_bon_livraison', 't_bon_livraison_detail', 't_lot', 't_warehouse', 'hmvtproduit', 'mvttransaction'];
const compter = () => { const o = {}; q(TABLES.map((t) => `SELECT '${t}', COUNT(*) FROM ${t}`).join(' UNION ALL ')).split('\n').forEach((l) => { const [t, n] = l.split('\t'); o[t] = Number(n); }); return o; };
const stock = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID), '') FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS})`);

const [P1, P2, P3, P4] = PRODUITS;
const N = 'R7' + T + '1', M = 'R7' + T + '2';
/* ligne DPCI : [produit, quantite, pa, pv, tva, numero] */
const dpciTexte = (lignes) => lignes.map(([p, n, a, v, tva, num], i) => [i + 1, p.nom, p.cip, Number(a).toFixed(1), Number(v).toFixed(1), Number(tva).toFixed(1), n, 0, num].join(';') + ';').join('\r\n') + '\r\n';
const LIGNES = PRODUITS.length >= 4 ? [[P1, 2, P1.paf + 3, P1.prix, 9, N], [P2, 3, P2.paf + 5, P2.prix, 0, N], [P3, 4, P3.paf + 7, P3.prix, 18, M]] : [];
const ht = (num) => LIGNES.filter((l) => l[5] === num).reduce((s, [, n, a]) => s + n * a, 0);
const attendu = (num) => LIGNES.filter((l) => l[5] === num).map(([p, n, a]) => p.id + ':' + n + ':' + n * a).sort().join(',');

const commandesDuTest = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
/* commandes du test au numero donne : {id, ref, statut} dans l'ordre de creation */
const parNumero = (num) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', lg_ORDER_ID, str_REF_ORDER, str_STATUT) ORDER BY dt_CREATED, lg_ORDER_ID SEPARATOR ';'), '') FROM t_order WHERE str_REF_BL_IMPORT = '${num}' AND lg_ORDER_ID IN (${commandesDuTest()})`)
  .split(';').filter(Boolean).map((x) => { const [id, ref, statut] = x.split('|'); return { id, ref, statut }; });
const lignesCommande = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER, ':', int_PRICE) ORDER BY lg_FAMILLE_ID), '') FROM t_order_detail WHERE lg_ORDER_ID = '${id}'`);
const blsDe = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, str_STATUT) SEPARATOR ';'), '') FROM t_bon_livraison WHERE lg_ORDER_ID = '${id}'`).split(';').filter(Boolean);
const enCours = (num) => parNumero(num).filter((c) => c.statut !== 'delete' && c.statut !== 'is_Closed');

function retirer() {
  const cmd = commandesDuTest();
  const bls = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID IN (${cmd})`);
  const refs = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", str_REF_LIVRAISON, "'")), "''") FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bls})`);
  const ordres = [`DELETE FROM t_etiquette WHERE dt_CREATED >= '${DEBUT}' AND lg_FAMILLE_ID IN (${IDS})`,
    `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON IN (${refs}) AND dt_CREATED >= '${DEBUT}'`, `DELETE FROM t_lot WHERE str_REF_LIVRAISON IN (${refs}) AND dt_CREATED >= '${DEBUT}'`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${bls})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bls})`,
    `DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
    `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND (entity_ref IN (${bls}) OR entity_ref IN (${cmd}))`,
    `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`];
  for (const o of ordres) { try { exec(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); } }
  try { fs.rmSync(DOSSIER, { recursive: true, force: true }); } catch (e) { /* */ }
}

/* une attente encore ouverte quand le navigateur se ferme ne doit pas arreter le test avant le nettoyage */
process.on('unhandledRejection', (e) => console.log('attente abandonnée : ' + String(e && e.message).slice(0, 120)));

(async () => {
  ok('Précondition : DPCI, 4 produits en stock à l\'emplacement du compte', DPCI && PRODUITS.length >= 4, [DPCI, EMPL, PRODUITS.length].join(' '));
  if (!(DPCI && PRODUITS.length >= 4)) { process.exit(1); }
  const AVANT = compter();
  const STOCK_AVANT = stock();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1200);
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }

    const commandes = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(1500);
    };
    const fermerMsg = async () => {
      for (let i = 0; i < 3; i++) {
        if (!(await p.evaluate(() => Ext.Msg.isVisible()))) { return; }
        await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } });
        await p.waitForTimeout(400);
      }
    };
    const chercherLigne = async (texte) => {
      await p.locator('#rechecher-inputEl').fill('');
      await p.locator('#rechecher-inputEl').type(texte, { delay: 15 });
      await p.keyboard.press('Enter');
      const l = p.locator('#OderGrid .x-grid-row').filter({ visible: true, hasText: texte }).first();
      await l.waitFor({ timeout: 30000 });
      await p.waitForTimeout(500);
      return l;
    };
    /* ---------- « IMPORTER DES BL » ---------- */
    const ouvrirImportBl = async () => {
      await commandes();
      await p.locator('#OderGrid').getByText('IMPORTER DES BL', { exact: true }).click();
      await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
    };
    const choisir = async (itemId, texte) => {
      const id = await p.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#' + i).getEl().down('.x-form-trigger').id, itemId);
      await p.locator('#' + id).click();
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + texte + '$') }).first().click();
    };
    const tableauImport = () => p.evaluate(() => { const o = {}; Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().each((r, i) => { o[r.get('numero')] = { i, etat: r.get('etat'), libelle: r.get('libelleEtat'), coche: !!r.get('coche'), lignes: r.get('lignes'), ht: r.get('montantHt'), resultat: r.get('resultat') || '', raison: r.get('raison') || '' }; }); return o; });
    const boutonImport = () => p.evaluate(() => { const x = Ext.getCmp('fenetreImportBlMasse').down('#btnImporterBl'); return { texte: x.getText(), actif: !x.isDisabled() }; });
    const analyser = async (f) => {
      await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(f);
      await choisir('modeleBl', 'DPCI');
      await choisir('grossisteBl', 'DPCI');
      const rep = p.waitForResponse((r) => r.url().includes('import-bl/analyse'), { timeout: 120000 });
      await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
      await rep;
      await p.waitForTimeout(500);
      return tableauImport();
    };
    const basculer = async (num) => {
      const t = await tableauImport();
      await p.locator('#fenetreImportBlMasse .x-grid-row').nth(t[num].i).locator('.x-grid-cell').first().click();
      await p.waitForTimeout(300);
      return (await tableauImport())[num].coche;
    };
    /* import confirme dans le bouton ; rien n'est envoye si le bouton est grise (ancien code : 0 BL) */
    const importer = async () => {
      const etat = await boutonImport();
      if (!etat.actif) { return { refuse: etat.texte }; }
      await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /Importer les/ }).first().click();
      await p.waitForTimeout(700);
      const rep = p.waitForResponse((r) => r.url().includes('import-bl/creation'), { timeout: 300000 });
      await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
      const o = await (await rep).json();
      await p.waitForTimeout(800);
      return o;
    };
    const fermerImportBl = async () => { await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /^(Fermer|OK)$/ }).click(); await p.waitForTimeout(500); };

    const F = fichier('deux-bl.csv', dpciTexte(LIGNES));

    /* 1. premier import : deux commandes */
    await ouvrirImportBl();
    let t = await analyser(F);
    ok('1. Analyse : N et M « À importer », cochés ; lignes et HT = fichier', t[N] && t[N].etat === 'A_IMPORTER' && t[N].coche && t[N].lignes === 2 && t[N].ht === ht(N)
      && t[M] && t[M].etat === 'A_IMPORTER' && t[M].coche && t[M].lignes === 1 && t[M].ht === ht(M), JSON.stringify(t));
    let o = await importer();
    const O1 = parNumero(N)[0], OM = parNumero(M)[0];
    ok('1. Import : une commande N, une commande M, lignes = fichier', o.importes === 2 && O1 && OM && lignesCommande(O1.id) === attendu(N) && lignesCommande(OM.id) === attendu(M),
      JSON.stringify(o).slice(0, 300) + ' / ' + (O1 && lignesCommande(O1.id)) + ' / ' + attendu(N));
    await fermerImportBl();

    /* 2. meme fichier : information, decoche, cochable a la main */
    await ouvrirImportBl();
    t = await analyser(F);
    ok('2. Relance : N « Déjà en commande en cours : <réf.> », décoché', t[N] && t[N].etat === 'DEJA_IMPORTE' && !t[N].coche && t[N].libelle === 'Déjà en commande en cours : ' + (O1 && O1.ref), JSON.stringify(t[N]));
    ok('2. Relance : M aussi, décoché ; bouton « Importer les 0 BL » grisé', t[M] && t[M].etat === 'DEJA_IMPORTE' && !t[M].coche && (await boutonImport()).texte === 'Importer les 0 BL' && !(await boutonImport()).actif, JSON.stringify(await boutonImport()));
    const coche = await basculer(N);
    ok('2. N se coche à la main ; bouton « Importer les 1 BL »', coche && (await boutonImport()).texte === 'Importer les 1 BL', JSON.stringify(await boutonImport()));
    o = await importer();
    let nCours = enCours(N);
    ok('2. N importé une seconde fois : deux commandes en cours au numéro N, lignes = fichier', !o.refuse && o.importes === 1 && nCours.length === 2 && nCours.every((c) => lignesCommande(c.id) === attendu(N)),
      JSON.stringify(o).slice(0, 200) + ' / ' + JSON.stringify(nCours));
    ok('2. M n\'est pas réimporté (décoché)', parNumero(M).length === 1, JSON.stringify(parNumero(M)));
    await fermerImportBl();

    /* 3. suppression de la premiere commande N, puis N se reimporte */
    await commandes();
    if (O1) {
      const l = await chercherLigne(O1.ref);
      await l.locator('img[data-qtip="Supprimer"]').click();
      const confirmer = p.locator('.prestige-confirmer-icone');
      await confirmer.waitFor({ timeout: 5000 });
      ok('3. Suppression confirmée dans l\'icône, sans fenêtre', /Confirmer/.test(await confirmer.textContent()) && !(await p.evaluate(() => Ext.Msg.isVisible())));
      await p.waitForTimeout(500);
      await confirmer.click();
      await p.waitForFunction((r) => Array.from(document.querySelectorAll('.prestige-toast')).some((x) => x.textContent.indexOf('Commande supprimée : ' + r) >= 0), O1.ref, { timeout: 30000 }).catch(() => {});
    }
    const O1apres = q(`SELECT IFNULL(MAX(str_STATUT), 'absente') FROM t_order WHERE lg_ORDER_ID = '${O1 && O1.id}'`);
    ok('3. Première commande N supprimée', O1apres === 'delete' || O1apres === 'absente', O1apres);
    const O2 = enCours(N).find((c) => c.id !== (O1 && O1.id));
    await ouvrirImportBl();
    t = await analyser(F);
    ok('3. Analyse : N ne cite plus que la commande restante', t[N] && t[N].etat === 'DEJA_IMPORTE' && t[N].libelle === 'Déjà en commande en cours : ' + (O2 && O2.ref), JSON.stringify(t[N]));
    await basculer(N);
    o = await importer();
    nCours = enCours(N);
    const O3 = nCours.find((c) => c.id !== (O2 && O2.id));
    ok('3. N réimporté : deux commandes en cours (O2, O3), lignes = fichier', !o.refuse && o.importes === 1 && nCours.length === 2 && !!O3 && lignesCommande(O3.id) === attendu(N), JSON.stringify(nCours));
    await fermerImportBl();

    /* 4. creation en lot : la premiere passe, la seconde est refusee */
    await commandes();
    await p.locator('#OderGrid').getByText('CRÉER LES BL IMPORTÉS', { exact: true }).click();
    await p.waitForFunction(() => { const w = Ext.getCmp('fenetreCreationBlImportes'); return w && w.isVisible(true) && w.down('#grilleBlImportes').getStore().getCount() > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(500);
    const lot = () => p.evaluate(() => { const m = {}; Ext.getCmp('fenetreCreationBlImportes').down('#grilleBlImportes').getStore().each((r, i) => { m[r.get('orderId')] = { i, numero: r.get('numero'), etat: r.get('etat'), libelle: r.get('libelleEtat'), coche: !!r.get('coche'), creable: !!r.get('creable'), resultat: r.get('resultat') || '', raison: r.get('raison') || '', reference: r.get('reference') || '' }; }); return m; });
    let g = await lot();
    const g2 = O2 && g[O2.id], g3 = O3 && g[O3.id];
    ok('4. Lot : la première commande N cochée ; la seconde signalée « même numéro », décochée', g2 && g3 && g2.coche && !g3.coche && g3.creable
      && g3.libelle.indexOf('même numéro que la commande ' + O2.ref) >= 0, JSON.stringify([g2, g3]));
    /* M : on la laisse a « Créer BL » (etape 5) */
    if (OM && g[OM.id] && g[OM.id].coche) { await p.locator('#fenetreCreationBlImportes .x-grid-row').nth(g[OM.id].i).locator('.x-grid-cell').first().click(); await p.waitForTimeout(300); }
    if (g3) { await p.locator('#fenetreCreationBlImportes .x-grid-row').nth(g3.i).locator('.x-grid-cell').first().click(); await p.waitForTimeout(300); }
    g = await lot();
    ok('4. Les deux commandes N cochées, M décochée', g2 && g[O2.id].coche && g3 && g[O3.id].coche && !(OM && g[OM.id] && g[OM.id].coche), JSON.stringify(g));
    /* rien n'est envoye si le bouton est grise (ancien code : aucune commande N a creer) */
    let ol = {};
    if (await p.evaluate(() => !Ext.getCmp('fenetreCreationBlImportes').down('#btnCreerBlImportes').isDisabled())) {
      await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: /Créer les/ }).first().click();
      await p.waitForTimeout(700);
      const repLot = p.waitForResponse((r) => r.url().includes('import-bl/bl-creation'), { timeout: 300000 });
      await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
      ol = await (await repLot).json();
    }
    await p.waitForTimeout(1000);
    g = await lot();
    const bl2 = O2 ? blsDe(O2.id) : [], bl3 = O3 ? blsDe(O3.id) : [];
    ok('4. Création en lot : 1 créé, 1 en échec', ol.crees === 1 && ol.echecs === 1, JSON.stringify(ol).slice(0, 500));
    ok('4. Première commande N : BL N créé (tableau = base)', O2 && g[O2.id] && g[O2.id].resultat === 'CREE' && g[O2.id].reference === N && bl2.length === 1 && bl2[0].split('|')[1] === N
      && q(`SELECT str_STATUT FROM t_order WHERE lg_ORDER_ID = '${O2.id}'`) === 'is_Closed', JSON.stringify(O2 && g[O2.id]) + ' / ' + bl2);
    ok('4. Seconde commande N : refusée, message précis (numéro, BL, commande), aucun BL, commande restée en cours', O3 && g[O3.id] && g[O3.id].resultat === 'ECHEC'
      && g[O3.id].raison.indexOf('déjà été utilisé') >= 0 && g[O3.id].raison.indexOf(N) >= 0 && g[O3.id].raison.indexOf(O2.ref) >= 0 && bl3.length === 0
      && q(`SELECT str_STATUT FROM t_order WHERE lg_ORDER_ID = '${O3.id}'`) !== 'is_Closed', JSON.stringify(O3 && g[O3.id]));
    await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: /^Fermer$/ }).click().catch(() => {});
    await p.waitForTimeout(500);

    /* 5. « Créer BL » : refus sur la seconde commande N ; M avec N ecrit autrement : refus ; M avec M : cree */
    const ouvrirCreerBl = async (refCmd) => {
      await commandes();
      const l = await chercherLigne(refCmd);
      await l.locator('img[data-qtip="Créer le bon de livraisson"]').click();
      await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true), null, { timeout: 30000 });
      await p.waitForTimeout(1000);
      return p.evaluate(() => Ext.getCmp('str_REF_LIVRAISON').getValue() || '');
    };
    const enregistrerBl = async (ref, montant) => {
      const saisir = async (id, v) => { await p.locator('#' + id + '-inputEl').click(); await p.locator('#' + id + '-inputEl').fill(''); await p.keyboard.type(v, { delay: 10 }); };
      if (ref !== null) { await saisir('str_REF_LIVRAISON', ref); }
      /* plan du 03/12, point 9c : la date du BL est vide a l'ouverture, elle se saisit */ { const j = new Date(), jour = String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear(); await saisir('dt_DATE_LIVRAISON', jour); }
      await saisir('int_MHT', String(montant)); await saisir('int_TVA', '0');
      const rep = p.waitForResponse((r) => r.url().includes('commande/creerbl'), { timeout: 60000 });
      await p.locator('#fenetreCreerBl').getByText('Enregistrer', { exact: true }).click();
      if (await p.waitForFunction(() => Ext.Msg.isVisible() && /diff[ée]rent/.test(Ext.Msg.msg.getEl().dom.innerText), null, { timeout: 3000 }).then(() => true, () => false)) {
        await p.evaluate(() => Ext.Msg.down('button[itemId=yes]').btnEl.dom.click());
      }
      const r = await (await rep).json();
      await p.waitForTimeout(1500);
      const msg = await p.evaluate(() => (Ext.Msg.isVisible() ? Ext.Msg.msg.getEl().dom.innerText : ''));
      await fermerMsg();
      const fenetre = await p.evaluate(() => !!Ext.getCmp('fenetreCreerBl') && Ext.getCmp('fenetreCreerBl').isVisible(true));
      return { r, msg, fenetre };
    };
    const fermerCreerBl = async () => { await p.locator('#fenetreCreerBl').getByText('Annuler', { exact: true }).click().catch(() => {}); await p.waitForTimeout(400); };
    if (O3) {
      const propose = await ouvrirCreerBl(O3.ref);
      ok('5. « Créer BL » de la seconde commande N propose N', propose === N, propose);
      const e = await enregistrerBl(null, ht(N));
      ok('5. « Créer BL » : refus précis, fenêtre gardée, aucun BL', !e.r.success && /déjà été utilisé/.test(e.r.msg) && e.r.msg.indexOf(O2.ref) >= 0 && e.fenetre && blsDe(O3.id).length === 0,
        JSON.stringify(e).slice(0, 400));
      /* numero semblable (barre) : question dans la fenetre et dans le bouton, rien n'est cree */
      const NS = 'R7/' + N.slice(2);
      const saisirRef = async (v) => { await p.locator('#str_REF_LIVRAISON-inputEl').click(); await p.locator('#str_REF_LIVRAISON-inputEl').fill(''); await p.keyboard.type(v, { delay: 10 }); };
      const cliquer = async (texte) => {
        const rep = p.waitForResponse((r) => r.url().includes('commande/creerbl'), { timeout: 60000 });
        await p.locator('#fenetreCreerBl').locator('.x-btn').filter({ hasText: texte }).first().click();
        if (await p.waitForFunction(() => Ext.Msg.isVisible() && /diff[ée]rent/.test(Ext.Msg.msg.getEl().dom.innerText), null, { timeout: 3000 }).then(() => true, () => false)) {
          await p.evaluate(() => Ext.Msg.down('button[itemId=yes]').btnEl.dom.click());
        }
        const r = await (await rep).json();
        await p.waitForTimeout(1200);
        return r;
      };
      const ecran = () => p.evaluate(() => { const w = Ext.getCmp('fenetreCreerBl'), i = Ext.getCmp('infoNumeroSemblable'); return w && w.isVisible(true)
        ? { info: i && !i.isHidden() ? i.getEl().dom.innerText : '', bouton: w.down('#btnEnregistrerBl').getText(), fenetreSurgie: Ext.Msg.isVisible(), haut: !i || i.isHidden() || Math.round(i.getEl().dom.getBoundingClientRect().bottom) <= Math.round(w.getEl().dom.getBoundingClientRect().bottom) } : null; });
      await saisirRef(NS);
      const r1 = await cliquer('Enregistrer');
      const v1 = await ecran();
      ok('5. Numéro semblable ' + NS + ' : question dans la fenêtre (BL ' + N + ', commande) et dans le bouton, pas de fenêtre surgissante, rien de créé',
        r1.code === 'NUMERO_BL_SEMBLABLE' && v1 && v1.info.indexOf(N) >= 0 && v1.info.indexOf(O2.ref) >= 0 && /Créer quand même/.test(v1.info)
          && v1.bouton === 'Créer quand même ?' && !v1.fenetreSurgie && v1.haut && blsDe(O3.id).length === 0, JSON.stringify([r1, v1]));
      await p.locator('#str_REF_LIVRAISON-inputEl').click();
      await p.keyboard.press('End');
      await p.keyboard.type('9', { delay: 10 });
      await p.waitForTimeout(300);
      const v2 = await ecran();
      ok('5. Le numéro change : la question disparaît, le bouton redevient « Enregistrer »', v2 && v2.info === '' && v2.bouton === 'Enregistrer', JSON.stringify(v2));
      await saisirRef(NS);
      await cliquer('Enregistrer');
      await p.waitForTimeout(600);
      const r3 = await cliquer('Créer quand même');
      const bl3s = blsDe(O3.id);
      ok('5. « Créer quand même ? » : BL ' + NS + ' créé, fenêtre fermée', r3.success && bl3s.length === 1 && bl3s[0].split('|')[1] === NS && !(await ecran()), JSON.stringify(r3) + ' / ' + bl3s);
      if (await ecran()) { await fermerCreerBl(); }
    }
    if (OM) {
      await ouvrirCreerBl(OM.ref);
      const autre = N.toLowerCase();
      const e1 = await enregistrerBl(autre, ht(M));
      ok('5. « Créer BL » de M avec N en minuscules (' + autre + ', même numéro) : refus', !e1.r.success && e1.r.code === 'NUMERO_BL_PRIS' && /déjà été utilisé/.test(e1.r.msg) && blsDe(OM.id).length === 0, JSON.stringify(e1.r));
      const e2 = await enregistrerBl(M, ht(M));
      const blm = blsDe(OM.id);
      ok('5. « Créer BL » de M avec M : BL créé, lignes = commande', e2.r.success && blm.length === 1 && blm[0].split('|')[1] === M
        && q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_QTE_CMDE) ORDER BY lg_FAMILLE_ID), '') FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${blm[0] && blm[0].split('|')[0]}'`)
          === attendu(M).split(',').map((x) => x.split(':').slice(0, 2).join(':')).join(','), JSON.stringify(e2.r) + ' / ' + blm);
      await fermerMsg();
      if (await p.evaluate(() => !!Ext.getCmp('fenetreCreerBl') && Ext.getCmp('fenetreCreerBl').isVisible(true))) { await fermerCreerBl(); }
    }

    /* 6. N n'est plus importable */
    await ouvrirImportBl();
    t = await analyser(F);
    const reste = await basculer(N);
    ok('6. N « Déjà saisi », la coche ne prend pas ; M aussi', t[N] && t[N].etat === 'DEJA_SAISI' && !reste && t[M] && t[M].etat === 'DEJA_SAISI', JSON.stringify(t));
    await fermerImportBl();
    /* numero semblable R7-… : signale, decoche ; coche a la main, importe ; puis cree en lot */
    const NT = 'R7-' + N.slice(2);
    const FT = fichier('semblable.csv', dpciTexte(LIGNES.filter((l) => l[5] === N).map((l) => [...l.slice(0, 5), NT])));
    await ouvrirImportBl();
    t = await analyser(FT);
    ok('6. ' + NT + ' : « Numéro semblable déjà saisi : ' + N + ', R7/… », décoché', t[NT] && t[NT].etat === 'SEMBLABLE_SAISI' && !t[NT].coche
      && t[NT].libelle === 'Numéro semblable déjà saisi : ' + [N, 'R7/' + N.slice(2)].sort().join(', '), JSON.stringify(t));
    await basculer(NT);
    o = await importer();
    const O5 = parNumero(NT)[0];
    ok('6. ' + NT + ' coché à la main et importé, lignes = fichier', !o.refuse && o.importes === 1 && !!O5 && lignesCommande(O5.id) === attendu(N), JSON.stringify(o).slice(0, 300));
    await fermerImportBl();
    await commandes();
    await p.locator('#OderGrid').getByText('CRÉER LES BL IMPORTÉS', { exact: true }).click();
    await p.waitForFunction(() => { const w = Ext.getCmp('fenetreCreationBlImportes'); return w && w.isVisible(true) && w.down('#grilleBlImportes').getStore().getCount() > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(500);
    g = await lot();
    const g5 = O5 && g[O5.id];
    ok('6. Lot : ' + NT + ' signalé « numéro semblable déjà saisi », décoché', g5 && g5.creable && !g5.coche && g5.libelle.indexOf('numéro semblable déjà saisi : ') >= 0, JSON.stringify(g5));
    for (const [id, x] of Object.entries(g)) {
      if ((id === (O5 && O5.id)) !== x.coche) { await p.locator('#fenetreCreationBlImportes .x-grid-row').nth(x.i).locator('.x-grid-cell').first().click(); await p.waitForTimeout(300); }
    }
    let o5 = {};
    if (await p.evaluate(() => !Ext.getCmp('fenetreCreationBlImportes').down('#btnCreerBlImportes').isDisabled())) {
      await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: /Créer les/ }).first().click();
      await p.waitForTimeout(700);
      const rep5 = p.waitForResponse((r) => r.url().includes('import-bl/bl-creation'), { timeout: 300000 });
      await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
      o5 = await (await rep5).json();
      await p.waitForTimeout(800);
    }
    const bl5 = O5 ? blsDe(O5.id) : [];
    ok('6. Coché et confirmé : BL ' + NT + ' créé (seul)', o5.crees === 1 && o5.echecs === 0 && bl5.length === 1 && bl5[0].split('|')[1] === NT, JSON.stringify(o5).slice(0, 300) + ' / ' + bl5);
    await p.locator('#fenetreCreationBlImportes').locator('.x-btn').filter({ hasText: /^Fermer$/ }).click().catch(() => {});
    await p.waitForTimeout(500);

    /* 7. « IMPORTER UNE COMMANDE » : rien ne bloque */
    await commandes();
    const FA = fichier('un-bl.csv', dpciTexte([[P4, 5, P4.paf + 2, P4.prix, 9, N]]));
    await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
    await p.locator('#xlsxdialog input[type=file]').setInputFiles(FA);
    const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
    await fleche('modeBL');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^DPCI$/ }).first().click();
    await fleche('lg_GROSSISTE_ID');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^DPCI$/ }).first().click();
    const repA = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
    await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
    const corps = await (await repA).text();
    await p.waitForTimeout(1200);
    await fermerMsg();
    const panneau = p.locator('.x-window').filter({ visible: true }).filter({ hasText: 'Fermer' });
    if (await panneau.count()) { await panneau.first().getByText('Fermer', { exact: true }).first().click().catch(() => {}); }
    const idA = (corps.match(/"orderId":"([^"]+)"/) || [])[1];
    ok('7. Import d\'une commande du BL N : commande créée, elle porte N', !!idA && q(`SELECT IFNULL(str_REF_BL_IMPORT, '') FROM t_order WHERE lg_ORDER_ID = '${idA}'`) === N
      && lignesCommande(idA) === `${P4.id}:5:${5 * (P4.paf + 2)}`, corps.slice(0, 300));

    /* 8. bilan avant / apres */
    const APRES = compter();
    const d = Object.fromEntries(TABLES.map((x) => [x, APRES[x] - AVANT[x]]));
    const supprimeeGardee = O1apres === 'delete' ? 1 : 0;
    /* commandes O2, O3, M, import simple, R7-… ; BL N, R7/…, M, R7-… */
    const attenduD = { t_order: 5 + supprimeeGardee, t_order_detail: 2 + 2 + 1 + 1 + 2 + (supprimeeGardee ? q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${O1.id}'`) * 1 : 0),
      /* « Créer BL » cree un lot et une ligne d'entrepot par ligne du BL (comportement existant), sans entree en stock */
      t_bon_livraison: 4, t_bon_livraison_detail: 7, t_lot: 7, t_warehouse: 7, hmvtproduit: 0, mvttransaction: 0 };
    ok('8. Bilan : commandes, BL, lignes et lots attendus, ni plus ni moins ; aucun mouvement', TABLES.every((x) => d[x] === attenduD[x]), JSON.stringify(d) + ' attendu ' + JSON.stringify(attenduD));
    const NB = 'R7/' + N.slice(2), NC = 'R7-' + N.slice(2);
    const lotsAttendus = [...LIGNES.map(([pr, , , , , num]) => num + ':' + pr.id), ...LIGNES.filter((l) => l[5] === N).flatMap(([pr]) => [NB + ':' + pr.id, NC + ':' + pr.id])].sort().join(',');
    const lotsLus = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(str_REF_LIVRAISON, ':', lg_FAMILLE_ID) ORDER BY str_REF_LIVRAISON, lg_FAMILLE_ID), '') FROM t_lot WHERE str_REF_LIVRAISON IN ('${N}', '${M}', '${NB}', '${NC}') AND dt_CREATED >= '${DEBUT}'`);
    ok('8. Lots : un par ligne des quatre BL créés (N, R7/…, M, R7-…), aucun pour les refus', lotsLus.split(',').sort().join(',') === lotsAttendus, lotsLus + ' / ' + lotsAttendus);
    ok('8. Stock intact', stock() === STOCK_AVANT);
    ok('8. Un seul BL non annulé au numéro N chez DPCI', q(`SELECT COUNT(*) FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE o.lg_GROSSISTE_ID = '${DPCI}' AND b.str_STATUT <> 'delete' AND UPPER(TRIM(b.str_REF_LIVRAISON)) = '${N}'`) === '1');
    ok('Aucune erreur JavaScript', err.length === 0, JSON.stringify(err.slice(0, 3)));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || e.message);
  } finally {
    await b.close().catch(() => {});
    retirer();
    const restes = q(`SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
    const lotsRestes = q(`SELECT COUNT(*) FROM t_lot WHERE str_REF_LIVRAISON IN ('${N}', '${M}', 'R7/${N.slice(2)}', 'R7-${N.slice(2)}') AND dt_CREATED >= '${DEBUT}'`);
    ok('Données d\'essai retirées (commandes, BL, lots), compteur de commandes rendu', restes === '0' && lotsRestes === '0' && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === COMPTEUR, restes);
    const n = res.filter((r) => r.c).length;
    console.log(n + '/' + res.length + ' contrôles réussis');
    process.exit(n === res.length ? 0 : 1);
  }
})();
