/* DEMANDE DU 01/12/2026 : ANALYSE DE L'IMPORT DE BL EN MASSE PLUS RAPIDE QUAND LE FICHIER A DES PRODUITS INCONNUS.
 *
 * Defaut : chaque code inconnu coutait environ 75 ms (recherche CIP / EAN / code article en OR sur deux tables, sans
 * index utilisable : 14 000 lignes parcourues), soit 18 s pour le fichier de 38 BL du test principal.
 *
 * Parcours par l'ecran (Commandes > « IMPORTER DES BL » > Analyser), compte e2e-sa, grossiste DPCI. Un fichier de
 * N codes varies, chacun seul dans son BL : la colonne « Non reconnus » de chaque BL vaut 1 si le code n'est pas
 * reconnu, 0 sinon.
 *  - rapprochement : pour chaque code, ecran = verite calculee en base avec la requete d'avant (CIP, EAN ou code
 *    article commencant par le code, fiche et lien grossiste actifs, non deconditionne ; ou correspondance validee) ;
 *  - jeux varies (graine fixe) : CIP, EAN et codes article exacts, leurs debuts (3 a 6 caracteres), en minuscules,
 *    avec un « _ » (joker du LIKE), codes au hasard de 7 et 13 chiffres, codes de produits deconditionnes ou
 *    desactives, zeros en tete ;
 *  - delai : analyse sous le plafond (mesure avant la correction : environ 75 ms par code inconnu) ;
 *  - bilan : l'analyse n'ecrit rien.
 * Creation (meme fenetre, « Importer les N BL » confirme dans le bouton) : 30 BL de 20 lignes prises dans les memes
 * codes (connus et inconnus melanges) :
 *  - delai : creation sous le plafond ;
 *  - rapprochement : pour chaque commande, traces (une par ligne du fichier) = 20, traces sans produit = codes
 *    inconnus de son BL = « Non reconnus » de l'analyse = bilan de creation ; lignes de commande = produits distincts
 *    reconnus ;
 *  - bilan avant / apres : 30 commandes, leurs lignes et traces, aucun BL ; tout est retire a la fin (commandes,
 *    lignes, traces, fichiers de reconciliation par la route de l'ecran, compteur de commandes).
 * Import d'une commande simple (« IMPORTER UNE COMMANDE ») : un fichier DPCI de 300 lignes (createOrderDetailViaCsv)
 * et un fichier CIP-QTE de 300 lignes (createTOrderDetailViaCsv, qui cherche aussi la fiche seule) :
 *  - delai sous le plafond ;
 *  - rapprochement : une trace par ligne, produit retenu = celui de la recherche d'avant, code par code.
 * Lancement seul : node src/test/e2e/import-bl/test-analyse-codes-inconnus-0112.js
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
const lignes = (s) => { const t = q(s); return t ? t.split('\n') : []; };
/* requetes nombreuses : par l'entree standard (la ligne de commande de Windows est limitee) */
const lignesParEntree = (s) => { const t = execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/\r\n/g, '\n').trim(); return t ? t.split('\n') : []; };
const sqlTexte = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";

const PLAFOND_MS = 6000;
const PLAFOND_CREATION_MS = 20000;
const PLAFOND_SIMPLE_MS = 6000;
const BL_C = 30;
const LIGNES_C = 20;
const N = 800;
const T = String(Date.now()).slice(-6);
const DPCI = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'DPCI' AND str_STATUT = 'enable' LIMIT 1");

/* generateur a graine fixe */
let graine = 20261201;
const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const entier = (n) => Math.floor(alea() * n);
const choix = (l) => l[entier(l.length)];
const chiffres = (n) => { let s = ''; for (let i = 0; i < n; i++) { s += String(entier(10)); } return s; };

/* reserves de codes lus en base (codes produits seulement, aucune colonne nominative) */
const CIP = lignes("SELECT int_CIP FROM t_famille WHERE int_CIP REGEXP '^[0-9A-Za-z]{4,20}$' ORDER BY RAND(7) LIMIT 400");
const EAN = lignes("SELECT int_EAN13 FROM t_famille WHERE int_EAN13 REGEXP '^[0-9]{8,14}$' ORDER BY RAND(7) LIMIT 200");
const ARTICLE = lignes("SELECT str_CODE_ARTICLE FROM t_famille_grossiste WHERE str_CODE_ARTICLE REGEXP '^[0-9A-Za-z]{4,20}$' ORDER BY RAND(7) LIMIT 300");
const DECOND = lignes("SELECT int_CIP FROM t_famille WHERE bool_DECONDITIONNE = 1 AND int_CIP REGEXP '^[0-9A-Za-z]{4,20}$' ORDER BY RAND(7) LIMIT 50");
const INACTIF = lignes("SELECT int_CIP FROM t_famille WHERE str_STATUT <> 'enable' AND int_CIP REGEXP '^[0-9A-Za-z]{4,20}$' ORDER BY RAND(7) LIMIT 50");
const SORTES = [
  ['CIP exact', () => choix(CIP)], ['EAN exact', () => choix(EAN)], ['code article exact', () => choix(ARTICLE)],
  ['debut de CIP', () => { const c = choix(CIP); return c.slice(0, 3 + entier(Math.min(4, c.length - 2))); }],
  ['debut d\'EAN', () => { const c = choix(EAN); return c.slice(0, 4 + entier(3)); }],
  ['debut de code article', () => { const c = choix(ARTICLE); return c.slice(0, 3 + entier(Math.min(4, c.length - 2))); }],
  ['minuscules', () => choix(ARTICLE.concat(CIP)).toLowerCase()],
  ['joker _', () => { const c = choix(CIP); const i = entier(c.length); return c.slice(0, i) + '_' + c.slice(i + 1); }],
  ['7 chiffres au hasard', () => chiffres(7)], ['13 chiffres au hasard', () => '9' + chiffres(12)],
  ['zeros en tete', () => '00' + chiffres(6)], ['deconditionne', () => choix(DECOND.length ? DECOND : CIP)],
  ['desactive', () => choix(INACTIF.length ? INACTIF : CIP)],
];
const codes = [];
const sorteDe = new Map();
while (codes.length < N) {
  const [nom, f] = choix(SORTES);
  const c = f();
  if (!c || c.length > 20 || /[\s;%]/.test(c) || sorteDe.has(c.toUpperCase())) { continue; }
  sorteDe.set(c.toUpperCase(), nom);
  codes.push(c);
}
/* verite : la requete d'avant (OR sur CIP, EAN, code article), ou une correspondance validee */
const verite = new Map();
for (let i = 0; i < codes.length; i += 200) {
  const lot = codes.slice(i, i + 200);
  const derivee = lot.map((c, k) => `SELECT ${k} k, ${sqlTexte(c)} c`).join(' UNION ALL ');
  lignes(`SELECT t.k, (EXISTS (SELECT 1 FROM t_famille_grossiste fg JOIN t_famille f ON f.lg_FAMILLE_ID = fg.lg_FAMILLE_ID`
    + ` WHERE (f.int_CIP LIKE CONCAT(t.c, '%') OR f.int_EAN13 LIKE CONCAT(t.c, '%') OR fg.str_CODE_ARTICLE LIKE CONCAT(t.c, '%'))`
    + ` AND f.bool_DECONDITIONNE = 0 AND fg.str_STATUT = 'enable' AND f.str_STATUT = 'enable')`
    + ` OR EXISTS (SELECT 1 FROM correspondance_grossiste x JOIN t_famille f ON f.lg_FAMILLE_ID = x.lg_FAMILLE_ID`
    + ` WHERE x.cle_grossiste = '${DPCI}' AND x.code_grossiste = UPPER(t.c) AND x.etat = 'VALIDEE' AND f.str_STATUT = 'enable'`
    + ` AND COALESCE(f.bool_DECONDITIONNE, 0) = 0)) r FROM (${derivee}) t`).forEach((l) => {
    const [k, r] = l.split('\t');
    verite.set(lot[Number(k)], r === '1');
  });
}
/* lien grossiste retenu par la requete d'avant, telle quelle (une requete par code), pour les codes de la creation */
const lienAvant = new Map();
{
  const lot = codes.slice(0, 600);
  const sql = lot.map((c, k) => `SELECT ${k}, fg.lg_FAMILLE_ID, IFNULL(fg.int_PRICE, -1) FROM t_famille_grossiste fg JOIN t_famille f ON f.lg_FAMILLE_ID = fg.lg_FAMILLE_ID`
    + ` WHERE (f.int_CIP LIKE ${sqlTexte(c + '%')} OR f.int_EAN13 LIKE ${sqlTexte(c + '%')} OR fg.str_CODE_ARTICLE LIKE ${sqlTexte(c + '%')})`
    /* suivi du 16/12 : la requete d'avant n'avait pas d'ordre (lien retenu selon le plan de la base, qui change avec les
       index) ; la regle fixee le 01/12 est le plus petit lg_FAMILLE_GROSSISTE_ID (LignesCommandeImport.CHOIX_LIEN) */
    + ` AND f.bool_DECONDITIONNE = 0 AND fg.str_STATUT = 'enable' AND f.str_STATUT = 'enable' ORDER BY fg.lg_FAMILLE_GROSSISTE_ID LIMIT 1`).join(';\n');
  lignesParEntree(sql + ';').forEach((l) => { const [k, famille, prix] = l.split('\t'); lienAvant.set(lot[Number(k)], { famille, prix: Number(prix) }); });
}
/* fiche seule, comme findByCodeCipOrEan (CIP-QTE, quand aucun lien grossiste ne repond), pour les codes 300 a 599 */
const ficheAvant = new Map();
{
  const lot = codes.slice(300, 600);
  lignesParEntree(lot.map((c, k) => `SELECT ${k}, lg_FAMILLE_ID FROM t_famille WHERE int_CIP LIKE ${sqlTexte(c + '%')} OR int_EAN13 LIKE ${sqlTexte(c + '%')} LIMIT 1`).join(';\n') + ';')
    .forEach((l) => { const [k, famille] = l.split('\t'); ficheAvant.set(lot[Number(k)], famille); });
}
const numero = (i) => 'RQ' + T + String(i).padStart(4, '0');
const numeroC = (i) => 'RC' + T + String(i).padStart(2, '0');
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const autresCommandes = []; // commandes des imports simples (CIP-QTE : sans numero de BL)
const commandesDuTest = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`
  + ` AND (str_REF_BL_IMPORT LIKE 'RC${T}%' OR lg_ORDER_ID IN ('${autresCommandes.join("','")}'))`);
/* BL de creation : le BL i prend les codes i*20 .. i*20+19 */
const codesDuBl = (i) => codes.slice(i * LIGNES_C, (i + 1) * LIGNES_C);
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-codes-inconnus-'));
const FICHIER = path.join(DOSSIER, 'codes.csv');
const FICHIER_S1 = path.join(DOSSIER, 'simple-dpci.csv');
fs.writeFileSync(FICHIER_S1, codes.slice(0, 300).map((c, i) => [i + 1, 'SONDE', c, '100.0', (i % 2 === 0 ? 0 : 150).toFixed(1), '0.0', 1 + (i % 3), 0, 'RC' + T + 'S1'].join(';') + ';').join('\r\n') + '\r\n', 'latin1');
const FICHIER_S2 = path.join(DOSSIER, 'simple-cipqte.csv');
fs.writeFileSync(FICHIER_S2, 'CIP;QTE\r\n' + codes.slice(300, 600).map((c, i) => c + ';' + (1 + (i % 4))).join('\r\n') + '\r\n', 'latin1');
const FICHIER_C = path.join(DOSSIER, 'creation.csv');
/* prix de vente 0 une ligne sur deux : la ligne prend alors le prix public du lien grossiste retenu */
const pvDe = (i) => (i % 2 === 0 ? 0 : 150);
const pvDuCode = new Map(codes.slice(0, BL_C * LIGNES_C).map((c, i) => [c, pvDe(i)]));
fs.writeFileSync(FICHIER_C, codes.slice(0, BL_C * LIGNES_C).map((c, i) => [i + 1, 'SONDE', c, '100.0', pvDe(i).toFixed(1), '0.0', 1 + (i % 3), 0, numeroC(Math.floor(i / LIGNES_C))].join(';') + ';').join('\r\n') + '\r\n', 'latin1');
fs.writeFileSync(FICHIER, codes.map((c, i) => [i + 1, 'SONDE', c, '100.0', '150.0', '0.0', 1 + (i % 3), 0, numero(i)].join(';') + ';').join('\r\n') + '\r\n', 'latin1');
const TABLES = ['t_order', 't_order_detail', 'ligne_import_grossiste', 't_bon_livraison', 'correspondance_grossiste'];
const compter = () => Object.fromEntries(TABLES.map((t) => [t, Number(q(`SELECT COUNT(*) FROM ${t}`))]));

(async () => {
  const inconnus = codes.filter((c) => !verite.get(c)).length;
  ok('Précondition : grossiste DPCI, codes variés connus et inconnus', !!DPCI && verite.size === N && inconnus > 100 && N - inconnus > 100,
    `${N} codes, ${inconnus} inconnus ; ` + [...new Set(sorteDe.values())].length + ' sortes');
  const AVANT = compter();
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
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
    await p.waitForFunction(() => { const x = Ext.getCmp('OderGrid').down('#btnImporterDesBl'); return x && x.isVisible(true); }, null, { timeout: 20000 });
    await p.locator('#OderGrid').getByText('IMPORTER DES BL', { exact: true }).click();
    await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
    const choisir = async (itemId, texte) => {
      const id = await p.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#' + i).getEl().down('.x-form-trigger').id, itemId);
      await p.locator('#' + id).click();
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + texte + '$') }).first().click();
    };
    await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(FICHIER);
    await choisir('modeleBl', 'DPCI');
    await choisir('grossisteBl', 'DPCI');
    const t0 = Date.now();
    const rep = p.waitForResponse((r) => r.url().includes('import-bl/analyse'), { timeout: 600000 });
    await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
    const o = await (await rep).json();
    const msServeur = Date.now() - t0;
    await p.waitForFunction((n) => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().getCount() === n, N, { timeout: 60000 });
    const ms = Date.now() - t0;
    const grille = await p.evaluate(() => { const l = []; Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().each((r) => { l.push([r.get('numero'), r.get('nonReconnus')]); }); return l; });
    ok(`Délai : analyse de ${N} codes (${inconnus} inconnus) sous ${PLAFOND_MS} ms`, ms < PLAFOND_MS, `${ms} ms`);
    const ecart = [];
    const parSorte = {};
    codes.forEach((c, i) => {
      const ligne = grille.find((g) => g[0] === numero(i));
      const attendu = verite.get(c) ? 0 : 1;
      const s = sorteDe.get(c.toUpperCase());
      parSorte[s] = parSorte[s] || [0, 0];
      parSorte[s][attendu]++;
      if (!ligne || ligne[1] !== attendu) { ecart.push(`${c} (${s}) : écran ${ligne ? ligne[1] : 'absent'}, attendu ${attendu}`); }
    });
    ok(`Rapprochement écran = base, code par code (${N} BL)`, o.success && grille.length === N && ecart.length === 0, ecart.slice(0, 10).join(' | ') || JSON.stringify(parSorte));
    ok('Jeux variés : chaque sorte de code est présente', Object.keys(parSorte).length === SORTES.length, JSON.stringify(parSorte));
    const apresAnalyse = compter();
    ok('Bilan : l\'analyse n\'écrit rien', TABLES.every((t) => apresAnalyse[t] === AVANT[t]), JSON.stringify(TABLES.filter((t) => apresAnalyse[t] !== AVANT[t])));

    /* ================= CREATION : 30 BL de 20 lignes, codes connus et inconnus ================= */
    await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(FICHIER_C);
    const repA = p.waitForResponse((r) => r.url().includes('import-bl/analyse'), { timeout: 600000 });
    await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
    await repA;
    await p.waitForFunction((n) => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().getCount() === n, BL_C, { timeout: 60000 });
    const inconnusDuBl = (i) => codesDuBl(i).filter((c) => !verite.get(c)).length;
    const analyseC = await p.evaluate(() => { const m = {}; Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().each((r) => { m[r.get('numero')] = r.get('nonReconnus'); }); return m; });
    ok(`Création, analyse : « Non reconnus » de chaque BL = base (${BL_C} BL)`, [...Array(BL_C).keys()].every((i) => analyseC[numeroC(i)] === inconnusDuBl(i)),
      JSON.stringify([...Array(BL_C).keys()].map((i) => [analyseC[numeroC(i)], inconnusDuBl(i)])));
    const btn = p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /Importer les/ }).first();
    await btn.click();
    await p.waitForTimeout(700); // garde de 400 ms : un double clic ne vaut pas confirmation
    const t1 = Date.now();
    const repC = p.waitForResponse((r) => r.url().includes('import-bl/creation'), { timeout: 900000 });
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
    const oc = await (await repC).json();
    const msC = Date.now() - t1;
    ok(`Délai : création de ${BL_C} BL (${BL_C * LIGNES_C} lignes, ${[...Array(BL_C).keys()].reduce((a, i) => a + inconnusDuBl(i), 0)} inconnues) sous ${PLAFOND_CREATION_MS} ms`, msC < PLAFOND_CREATION_MS, `${msC} ms`);
    ok(`Création : ${BL_C} importés, aucun ignoré, aucun en échec`, oc.importes === BL_C && oc.ignores === 0 && oc.echecs === 0, JSON.stringify(oc).slice(0, 300));
    const ecartC = [];
    for (let i = 0; i < BL_C; i++) {
      const bilan = (oc.bilan || []).find((x) => x.numero === numeroC(i)) || {};
      const [id, nbTraces, sansProduit, distincts, lignesCmd] = q(`SELECT o.lg_ORDER_ID, (SELECT COUNT(*) FROM ligne_import_grossiste t WHERE t.lg_ORDER_ID = o.lg_ORDER_ID),`
        + ` (SELECT COUNT(*) FROM ligne_import_grossiste t WHERE t.lg_ORDER_ID = o.lg_ORDER_ID AND t.lg_FAMILLE_ID IS NULL),`
        + ` (SELECT COUNT(DISTINCT t.lg_FAMILLE_ID) FROM ligne_import_grossiste t WHERE t.lg_ORDER_ID = o.lg_ORDER_ID AND t.lg_FAMILLE_ID IS NOT NULL),`
        + ` (SELECT COUNT(*) FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID)`
        + ` FROM t_order o WHERE o.str_REF_BL_IMPORT = '${numeroC(i)}' AND o.lg_ORDER_ID IN (${commandesDuTest()})`).split('\t');
      const attendu = inconnusDuBl(i);
      if (!id || Number(nbTraces) !== LIGNES_C || Number(sansProduit) !== attendu || bilan.nonReconnus !== attendu
        || bilan.lignesReconnues !== LIGNES_C - attendu || Number(lignesCmd) !== Number(distincts)) {
        ecartC.push(`${numeroC(i)} : traces ${nbTraces}, sans produit ${sansProduit}, bilan ${bilan.nonReconnus}/${bilan.lignesReconnues}, attendu ${attendu} ; lignes ${lignesCmd} / produits ${distincts}`);
      }
    }
    ok('Rapprochement création : traces, lignes sans produit, bilan et lignes de commande = fichier et base, BL par BL', ecartC.length === 0, ecartC.slice(0, 5).join(' | '));
    /* produit et prix public retenus = ceux de la recherche d'avant, code par code (correspondances validees : aucune) */
    const cmdC = commandesDuTest();
    const traces = lignes(`SELECT t.lg_ORDER_ID, t.code_brut, IFNULL(t.lg_FAMILLE_ID, ''), IFNULL(d.int_PRICE_DETAIL, -1),`
      + ` (SELECT COUNT(*) FROM ligne_import_grossiste u WHERE u.lg_ORDER_ID = t.lg_ORDER_ID AND u.lg_FAMILLE_ID = t.lg_FAMILLE_ID)`
      + ` FROM ligne_import_grossiste t LEFT JOIN t_order_detail d ON d.lg_ORDER_ID = t.lg_ORDER_ID AND d.lg_FAMILLE_ID = t.lg_FAMILLE_ID WHERE t.lg_ORDER_ID IN (${cmdC})`);
    const ecartP = [];
    let comparesPrix = 0;
    traces.forEach((l) => {
      const [, code, famille, prix, fois] = l.split('\t');
      const avant = lienAvant.get(code) || { famille: '', prix: -1 };
      if (famille !== avant.famille) { ecartP.push(`${code} : produit ${famille || 'aucun'}, avant ${avant.famille || 'aucun'}`); }
      const attenduPrix = pvDuCode.get(code) === 0 ? avant.prix : 150;
      if (famille && fois === '1') { comparesPrix++; if (Number(prix) !== attenduPrix) { ecartP.push(`${code} : prix ${prix}, attendu ${attenduPrix} (fichier ${pvDuCode.get(code)}, lien d'avant ${avant.prix})`); } }
    });
    const prixDuLien = traces.filter((l) => { const [, code, famille, , fois] = l.split('\t'); return famille && fois === '1' && pvDuCode.get(code) === 0; }).length;
    ok(`Même produit et même prix public qu'avant, code par code (${traces.length} lignes, ${comparesPrix} prix comparés dont ${prixDuLien} pris au lien grossiste)`, traces.length === BL_C * LIGNES_C && ecartP.length === 0 && prixDuLien > 50, ecartP.slice(0, 8).join(' | '));
    const apresC = compter();
    const nbCmd = Number(q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (${commandesDuTest()})`));
    ok(`Bilan avant / après la création : ${BL_C} commandes, ${BL_C * LIGNES_C} traces, aucun BL`, nbCmd === BL_C && apresC.t_order - AVANT.t_order === BL_C
      && apresC.ligne_import_grossiste - AVANT.ligne_import_grossiste === BL_C * LIGNES_C && apresC.t_bon_livraison === AVANT.t_bon_livraison
      && apresC.correspondance_grossiste === AVANT.correspondance_grossiste, JSON.stringify(Object.fromEntries(TABLES.map((t) => [t, apresC[t] - AVANT[t]]))));
    console.log(`Mesures : analyse de ${N} codes ${ms} ms (réponse du serveur ${msServeur} ms) ; création de ${BL_C} BL ${msC} ms`);
    /* fichiers de reconciliation des commandes creees (hors base) : retires par la route de l'ecran */
    const ids = commandesDuTest().split(',').map((x) => x.replace(/'/g, '')).filter(Boolean);
    await p.evaluate(async (l) => { for (const id of l) { await fetch('../commande?action=reconciliation-save&orderId=' + id, { method: 'POST', body: '{"nonReconnus":[]}' }); } }, ids);

    /* ================= IMPORT D'UNE COMMANDE SIMPLE : DPCI puis CIP-QTE, 300 lignes chacun ================= */
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /^(Fermer|OK)$/ }).click();
    await p.waitForTimeout(500);
    const fermerMsg = async () => {
      for (let k = 0; k < 3; k++) {
        if (!(await p.evaluate(() => Ext.Msg.isVisible()))) { return; }
        await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } });
        await p.waitForTimeout(400);
      }
    };
    const importSimple = async (f, modele) => {
      await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
      await p.locator('#xlsxdialog input[type=file]').setInputFiles(f);
      const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
      await fleche('modeBL');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + modele + '$') }).first().click();
      await fleche('lg_GROSSISTE_ID');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^DPCI$/ }).first().click();
      const t = Date.now();
      const r = p.waitForResponse((x) => x.url().includes('commande?action=import'), { timeout: 600000 });
      await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
      const corps = await (await r).text();
      const duree = Date.now() - t;
      await p.waitForTimeout(1200);
      await fermerMsg();
      /* fenetres ouvertes par l'import (reconciliation des produits inconnus...) : fermees par leur croix */
      for (let k = 0; k < 5; k++) {
        const croix = p.locator('.x-window .x-tool-close').filter({ visible: true });
        if (!(await croix.count())) { break; }
        await croix.last().click().catch(() => {});
        await p.waitForTimeout(500);
        await fermerMsg();
      }
      const id = (corps.match(/"orderId":"([^"]+)"/) || [])[1];
      if (id) { autresCommandes.push(id); }
      return { id, duree, corps };
    };
    const produitsDe = (id) => new Map(lignes(`SELECT code_brut, IFNULL(lg_FAMILLE_ID, '') FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${id}'`).map((l) => { const [c, f] = l.split('\t'); return [c, f || '']; })); // la sortie est rognee : derniere colonne vide perdue
    const s1 = await importSimple(FICHIER_S1, 'DPCI');
    ok(`Délai : import simple DPCI de 300 lignes (${codes.slice(0, 300).filter((c) => !verite.get(c)).length} inconnues) sous ${PLAFOND_SIMPLE_MS} ms`, !!s1.id && s1.duree < PLAFOND_SIMPLE_MS, `${s1.duree} ms ${s1.id ? '' : s1.corps.slice(0, 200)}`);
    const p1 = s1.id ? produitsDe(s1.id) : new Map();
    const e1 = codes.slice(0, 300).filter((c) => p1.get(c) !== (lienAvant.get(c) || { famille: '' }).famille);
    ok('Rapprochement import simple DPCI : une trace par ligne, produit = recherche d\'avant, code par code', p1.size === 300 && e1.length === 0,
      `${p1.size} traces, ${e1.length} écarts ; ` + e1.slice(0, 5).map((c) => `${c} : ${p1.get(c)} / ${(lienAvant.get(c) || {}).famille}`).join(' | ')
      + ' ; traces hors fichier : ' + [...p1.keys()].filter((k) => !codes.slice(0, 300).includes(k)).slice(0, 5).join(', '));
    const s2 = await importSimple(FICHIER_S2, 'MODEL CIP-QTE');
    ok(`Délai : import simple CIP-QTE de 300 lignes sous ${PLAFOND_SIMPLE_MS} ms`, !!s2.id && s2.duree < PLAFOND_SIMPLE_MS, `${s2.duree} ms ${s2.id ? '' : s2.corps.slice(0, 200)}`);
    const p2 = s2.id ? produitsDe(s2.id) : new Map();
    const attendu2 = (c) => (lienAvant.get(c) || {}).famille || ficheAvant.get(c) || '';
    const e2 = codes.slice(300, 600).filter((c) => p2.get(c) !== attendu2(c));
    ok('Rapprochement import simple CIP-QTE : une trace par ligne, produit = recherche d\'avant (lien grossiste, sinon fiche), code par code', p2.size === 300 && e2.length === 0,
      `${p2.size} traces ; ` + e2.slice(0, 5).map((c) => `${c} : ${p2.get(c)} / ${attendu2(c)}`).join(' | '));
    console.log(`Mesures : import simple DPCI ${s1.duree} ms ; CIP-QTE ${s2.duree} ms`);
    const ids2 = autresCommandes.slice();
    await p.evaluate(async (l) => { for (const id of l) { await fetch('../commande?action=reconciliation-save&orderId=' + id, { method: 'POST', body: '{"nonReconnus":[]}' }); } }, ids2);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    fs.rmSync(DOSSIER, { recursive: true, force: true });
    const cmd = commandesDuTest();
    for (const o of [`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`,
      `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN (${cmd})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
      `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`]) {
      try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
    }
    const APRES = compter();
    ok('Données retirées : mêmes nombres de lignes qu\'avant, compteur rendu', TABLES.every((t) => APRES[t] === AVANT[t])
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === COMPTEUR, JSON.stringify(TABLES.filter((t) => APRES[t] !== AVANT[t])));
    const nOk = res.filter((r) => r.c).length;
    console.log(`\n${nOk}/${res.length} contrôles réussis`);
    process.exit(nOk === res.length ? 0 : 1);
  }
})();
