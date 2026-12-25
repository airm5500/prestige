/* PLAN DU 03/12, POINTS 3b ET 4 : TVA A L'IMPORT DES BL ET RECONCILIATION (SIMILARITES, CREATION EN MASSE).
 *
 * Par le vrai chemin (compte d'essai, vrais clics), un fichier par grossiste :
 *  - DPCI (18.0 / 0.0 / 9.0, valeur inconnue 5.5) : 8 lignes inconnues, valeurs differentes d'une ligne a l'autre,
 *    quantite > 1, ligne d'unites gratuites (prix nuls), CIP semblable a un produit existant (zeros de tete), nom
 *    semblable a un produit existant, meme code repete dans le BL ;
 *  - Ubipharm/Laborex (18.0, 9.0, « abc ») ; Tedis (18, 0, 9) ; Copharmed (colonne M, depuis le plan du 15/12 : « 18% », 18, vide).
 * Rapprochement fichier / reponse de l'import / colonne TVA de l'ecran, ligne par ligne.
 * Ecran DPCI :
 *  - a l'ouverture : point d'exclamation sur les lignes incompletes (TVA inconnue, prix nuls) ;
 *  - similarites verifiees d'office a l'ouverture (07/12), puis « Vérifier les similarités » : vert / « À vérifier » ;
 *  - filtre « Produits corrects » / « Produits avec « ! » » ;
 *  - « Créer » d'une ligne : la TVA du fichier est proposee (TVA 9), le produit est cree (reference) ;
 *  - TVA choisie dans la ligne (liste) : le point d'exclamation disparait, la case apparait ;
 *  - « Cocher les conformes » ne coche que les vertes sans « ! » ; une ligne « ! » n'a pas de case ;
 *  - « Créer les produits cochés (3) » : confirmation dans le bouton, puis rapport « 3 réussies, 0 échec » ;
 *  - bilan : exactement les 4 produits attendus (1 + 3), aucun pour les autres codes du fichier ; chaque produit cree
 *    en masse laisse les memes traces (tables, nombres de lignes) que le produit cree par « Créer » ; fiche = fichier
 *    (nom, prix, TVA, grossiste du BL) ; une ligne de commande par produit (quantite, prix d'achat).
 * Ergonomie : 45 lignes, reouverture par la liste des commandes, a 1280 x 600, 1366 x 768 et 1920 x 1080 : aucun
 * defilement horizontal, molette jusqu'a la derniere ligne, boutons du haut et du bas visibles et non recouverts.
 * Tout est retire a la fin (produits, commandes, traces d'import, numero de commande, fichiers de verification).
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-recon-sim-0312';
const gros = (lib) => q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = '${lib}' AND str_STATUT = 'enable' LIMIT 1`);
const G = { DPCI: gros('DPCI'), LABOREX: gros('LABOREX-CI YOP'), TEDIS: gros('TEDIS PHARMA'), COPHARMED: gros('COPHARMED') };
const TVA = { 0: q("SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 0 AND str_STATUT = 'enable' ORDER BY lg_CODE_TVA_ID LIMIT 1"),
  9: q("SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 9 AND str_STATUT = 'enable' ORDER BY lg_CODE_TVA_ID LIMIT 1"),
  18: q("SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 18 AND str_STATUT = 'enable' ORDER BY lg_CODE_TVA_ID LIMIT 1") };
const TABLES = q("SELECT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME"
  + " WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID' AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY 1").split(/\r?\n/).filter(Boolean);

/* codes libres : 99xxxxx, inconnus comme CIP, EAN13 et code article */
const codesPris = new Set();
function codeLibre() {
  for (;;) {
    const c = '99' + String(10000 + Math.floor(Math.random() * 89999));
    if (codesPris.has(c)) { continue; }
    const n = q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')`);
    if (n === '0') { codesPris.add(c); return c; }
  }
}
/* produit existant au CIP de 7 chiffres (le CIP precede de zeros n'est pas reconnu a l'import, mais semblable) */
const P1 = q(`SELECT f.int_CIP, f.str_DESCRIPTION FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[1-9][0-9]{6}$'
  AND NOT EXISTS (SELECT 1 FROM t_famille x WHERE x.int_CIP LIKE CONCAT('00', f.int_CIP, '%')) ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET 300`).split('\t');
/* produit existant au nom de lettres et d'espaces : la ligne garde ce nom, en minuscules, les espaces remplaces par des tirets */
const P2 = q(`SELECT f.int_CIP, f.str_DESCRIPTION FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.str_DESCRIPTION REGEXP '^[A-Z]{4,}( [A-Z0-9]+){2,}$'
  ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET 400`).split('\t');

const commandes = [];
let parametre = null;

function produitsDesCodes(codes) {
  return q(`SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE int_CIP IN (${codes.map((c) => "'" + c + "'").join(',')})`).split(',').filter(Boolean);
}
/* traces d'un produit : nombre de lignes par table */
function traces(id) {
  const r = {};
  for (const t of TABLES) {
    const n = Number(q(`SELECT COUNT(*) FROM \`${t}\` WHERE lg_FAMILLE_ID = '${id}'`));
    if (n) { r[t] = n; }
  }
  return r;
}

function retirer() {
  const ids = produitsDesCodes([...codesPris]);
  if (ids.length) {
    const l = ids.map((x) => "'" + x + "'").join(',');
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

/* lignes DPCI : [0] ligne ; [1] designation ; [2] code ; [3] PA ; [4] PV ; [5] TVA ; [6] qte ; [7] cmdee ; [8] n° BL */
function dpci(L, bl) {
  return L.map((l, i) => [i + 1, l.des, l.code, l.pa.toFixed(1), l.pv.toFixed(1), l.tva, l.qte, l.qte, bl, ''].join(';')).join('\r\n') + '\r\n';
}

(async () => {
  ok('Préconditions : grossistes, codes TVA 0 / 9 / 18, produits de référence, famille par défaut',
    Object.values(G).every(Boolean) && TVA[0] && TVA[9] && TVA[18] && P1.length === 2 && P2.length === 2
    && q("SELECT COUNT(*) FROM t_famillearticle WHERE str_LIBELLE = 'SPECIALITES PUBLIQUES'") !== '0', JSON.stringify({ G, TVA, P1, P2 }));
  parametre = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");

  /* cas attendus : sim = vert / rouge ; inc = point d'exclamation */
  const L = [
    { des: MARQUE + ' RECON ALPHA', code: codeLibre(), pa: 1150, pv: 1500, tva: '18.0', qte: 2, sim: 'vert', inc: false, tvaId: TVA[18] },
    { des: MARQUE + ' RECON BRAVO', code: codeLibre(), pa: 2040, pv: 2600, tva: '0.0', qte: 1, sim: 'vert', inc: false, tvaId: TVA[0] },
    { des: MARQUE + ' RECON CHARLIE', code: codeLibre(), pa: 505, pv: 705, tva: '9.0', qte: 3, sim: 'vert', inc: false, tvaId: TVA[9] },
    { des: MARQUE + ' RECON DELTA', code: codeLibre(), pa: 830, pv: 1010, tva: '5.5', qte: 4, sim: 'vert', inc: true, tvaId: null },
    { des: P2[1].toLowerCase().replace(/ /g, '-'), code: codeLibre(), pa: 1200, pv: 1540, tva: '18.0', qte: 1, sim: 'rouge', inc: false, tvaId: TVA[18] },
    { des: MARQUE + ' RECON FOXTROT', code: '00' + P1[0], pa: 300, pv: 410, tva: '18.0', qte: 6, sim: 'rouge', inc: false, tvaId: TVA[18] },
    { des: MARQUE + ' RECON GOLF', code: codeLibre(), pa: 0, pv: 0, tva: '0.0', qte: 2, sim: 'vert', inc: true, tvaId: TVA[0] },
  ];
  /* meme code que la premiere ligne, plus loin dans le BL */
  L.push({ des: MARQUE + ' RECON HOTEL', code: L[0].code, pa: 990, pv: 1300, tva: '18.0', qte: 1, sim: 'rouge', inc: false, tvaId: TVA[18] });
  codesPris.add(L[5].code);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-recsim-'));
  const ecrire = (nom, texte) => { const f = path.join(dossier, NOM + '-' + nom + '.csv'); fs.writeFileSync(f, texte); return f; };

  const { b, p, erreurs } = await C.connecter();
  const fenetre = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /Réconciliation/.test(x.title || '') && x.isVisible())[0]; return w ? w.id : null; });
  const ouvrirImport = async () => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
    await p.locator('text=IMPORTER UNE COMMANDE').first().click({ timeout: 30000 });
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('formImport') && Ext.getCmp('formImport').rendered, null, { timeout: 15000 });
  };
  /* import par l'ecran ; renvoie la reponse, la reconciliation est ouverte */
  const importer = async (fichier, modele, grossiste) => {
    await ouvrirImport();
    await p.setInputFiles('#xlsxdialog input[type=file]', fichier);
    const champ = (n) => p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').inputEl.id, n);
    await p.click('#' + await champ('modeBL'));
    await p.keyboard.type(modele.slice(0, 4));
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + modele + '$') }).first().click();
    await p.click('#' + await champ('lg_GROSSISTE_ID'));
    await p.keyboard.type(grossiste);
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + grossiste + '$') }).first().click({ timeout: 20000 });
    const bouton = await p.evaluate(() => Ext.getCmp('formImport').down('button[text=Importer]').id);
    const [reponse] = await Promise.all([
      p.waitForResponse((r) => r.url().includes('/commande?action=import'), { timeout: 120000 }),
      p.click('#' + bouton),
    ]);
    const corps = JSON.parse(await reponse.text());
    if (corps.orderId) { commandes.push(corps.orderId); }
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 20000 });
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 20000 });
    await p.waitForLoadState('networkidle').catch(() => {});
    await p.waitForTimeout(1200);
    return corps;
  };
  const etatGrille = async () => p.evaluate((id) => {
    const w = Ext.getCmp(id), g = w.getGrid(), v = g.getView();
    return g.getStore().getRange().map((r) => {
      const n = v.getNode(r), td = n ? n.querySelector('.reconcile-tva') : null;
      return { rang: r.get('rang'), cip: r.get('cip'), libelle: r.get('libelle'), pa: r.get('prixAchat'), pv: r.get('prixUn'), statut: r.get('statut'),
        tvaId: r.get('codeTvaId'), tvaTexte: td ? td.innerText.trim() : '',
        vert: !!(n && n.querySelector('.reconcile-badge-vert')), rouge: !!(n && n.querySelector('.reconcile-badge-rouge')),
        inc: !!(n && n.querySelector('.reconcile-badge-incomplet')), caseVisible: !!(n && n.querySelector('.reconcile-coche')),
        coche: !!(n && n.querySelector('.reconcile-coche') && n.querySelector('.reconcile-coche').checked) };
    });
  }, await fenetre());
  const fermer = async () => {
    await p.locator('.x-window .x-btn').filter({ visible: true, hasText: /^\s*Terminer\s*$/ }).last().click();
    await p.waitForFunction(() => !Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 10000 });
  };
  const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();

  try {
    await p.setViewportSize({ width: 1366, height: 768 });

    /* ---------- point 4 : Ubipharm/Laborex, Tedis, Copharmed ---------- */
    const U = [{ code: codeLibre(), des: MARQUE + ' UBI UN', tva: '18.0', id: TVA[18], inc: false }, { code: codeLibre(), des: MARQUE + ' UBI DEUX', tva: '9.0', id: TVA[9], inc: false },
      { code: codeLibre(), des: MARQUE + ' UBI TROIS', tva: 'abc', id: null, inc: true }];
    const csvU = 'Etab;Facture;Ligne;Code;Designation;Cmde;UG;Livree;PA;PV;NCmd;TVA\r\n'
      + U.map((l, i) => ['E', 'F' + MARQUE, i + 1, l.code, l.des, 2 + i, 0, 2 + i, (700 + i * 13) + '.0', (950 + i * 17) + '.0', 'C1', l.tva].join(';')).join('\r\n') + '\r\n';
    /* le fichier Tedis ne donne pas de designation : « ! » (designation absente) sur chaque ligne */
    const T = [{ code: codeLibre(), tva: '18', id: TVA[18], inc: true }, { code: codeLibre(), tva: '0', id: TVA[0], inc: true }, { code: codeLibre(), tva: '9', id: TVA[9], inc: true }];
    /* Tedis : [0] ligne ; [1] code ; [2] PA ; [3] qte ; [4] TVA ; [5] PV ; [6] lot ; [7] peremption aaaammjj */
    const csvT = T.map((l, i) => [i + 1, l.code, 400 + i * 7, 1 + i, l.tva, 600 + i * 9, 'LOT' + i, '20281231'].join(';')).join('\r\n') + '\r\n';
    const K = [{ code: codeLibre(), des: MARQUE + ' COPH UN', tva: '18', id: TVA[18], inc: false }, { code: codeLibre(), des: MARQUE + ' COPH DEUX', tva: '0%', id: TVA[0], inc: false },
      { code: codeLibre(), des: MARQUE + ' COPH TROIS', tva: '', id: null, inc: true }];
    const csvK = 'Date;Facture;Ligne;Rubrique;Code;Ref;Designation;Lot;Commandee;Livree;UG;PrixHT;Taxe;PrixPublic\r\n'
      + K.map((l, i) => ['03/12/2026', 'E2E-K', i + 1, '', l.code, '', l.des, '', 2, 2, 0, '800.0', l.tva, 1100].join(';')).join('\r\n') + '\r\n';
    const tvaNom = { [TVA[0]]: 'TVA 0', [TVA[9]]: 'TVA 9', [TVA[18]]: 'TVA 18' };
    for (const [nom, csv, modele, grossiste, lignes] of [['ubi', csvU, 'UBIPHARM', 'LABOREX-CI YOP', U], ['tedis', csvT, 'TEDIS', 'TEDIS PHARMA', T], ['coph', csvK, 'COPHARMED', 'COPHARMED', K]]) {
      const corps = await importer(ecrire(nom, csv), modele, grossiste);
      const g = await etatGrille();
      for (const l of lignes) {
        const r = (corps.nonReconnus || []).find((x) => x.cip === l.code) || {};
        const e = g.find((x) => x.cip === l.code) || {};
        const attendu = l.id === undefined ? null : l.id;
        ok(`${modele} ${l.code} : fichier « ${l.tva === undefined ? '(pas de TVA)' : l.tva} » → réponse ${attendu || 'TVA vide'} = écran « ${attendu ? tvaNom[attendu] : '?'} »${l.inc ? ', « ! »' : ''}`,
          (r.codeTvaId || null) === attendu && (e.tvaId || null) === attendu && e.tvaTexte === (attendu ? tvaNom[attendu] : '?') && e.inc === l.inc,
          JSON.stringify({ r, e }));
      }
      await fermer();
    }

    /* ---------- point 3b : DPCI ---------- */
    const corps = await importer(ecrire('dpci', dpci(L, 'BLZZE2E0312')), 'DPCI', 'DPCI');
    const commande = corps.orderId;
    ok('Import DPCI : 8 lignes non reconnues', (corps.nonReconnus || []).length === 8, JSON.stringify(corps).slice(0, 300));
    /* retours du 07/12 : les similarites sont verifiees d'office a l'ouverture, sans clic */
    ok('Ouverture : similarités vérifiées sans clic (moins de 5 s)',
      await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, await fenetre(), { timeout: 5000 }).then(() => true).catch(() => false));
    await p.waitForTimeout(500);
    let g = await etatGrille();
    for (const [i, l] of L.entries()) {
      const e = g[i] || {};
      ok(`Ouverture, ligne ${i + 1} (${l.code}) : fichier = écran (code, prix, TVA « ${l.tva} »), « ! » ${l.inc ? 'affiché' : 'absent'}, ${l.sim === 'vert' ? 'badge vert' : 'badge « À vérifier »'} sans clic`,
        e.cip === l.code && Number(e.pa) === l.pa && Number(e.pv) === l.pv && (e.tvaId || null) === l.tvaId && e.inc === l.inc
          && e.vert === (l.sim === 'vert') && e.rouge === (l.sim === 'rouge') && e.caseVisible === !l.inc && !e.coche,
        JSON.stringify(e));
    }
    ok('Ouverture : « Cocher les conformes » actif, « Créer les produits cochés » inactif (rien de coché)',
      await p.evaluate((id) => !Ext.getCmp(id).down('#btnCocher').isDisabled() && Ext.getCmp(id).down('#btnCreerMasse').isDisabled(), await fenetre()));

    /* bouton « Vérifier les similarites » */
    await bouton('Vérifier les similarités').click();
    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, await fenetre(), { timeout: 60000 });
    await p.waitForTimeout(500);
    g = await etatGrille();
    for (const [i, l] of L.entries()) {
      const e = g[i] || {};
      ok(`Similarités, ligne ${i + 1} (${l.des}) : ${l.sim === 'vert' ? 'badge vert' : 'badge « À vérifier »'}${l.inc ? ' + « ! »' : ''}`,
        e.vert === (l.sim === 'vert') && e.rouge === (l.sim === 'rouge') && e.inc === l.inc && e.caseVisible === !l.inc, JSON.stringify(e));
    }
    const qtip = await p.evaluate((id) => Array.from(Ext.getCmp(id).getEl().dom.querySelectorAll('.reconcile-badge-rouge')).map((x) => x.getAttribute('data-qtip')).join(' || '), await fenetre());
    ok('Info-bulle « À vérifier » : nomme le produit de même nom, celui de CIP semblable et la ligne 1 du BL',
      qtip.includes(P2[1].replace(/&/g, '&amp;')) && qtip.includes(P1[1].replace(/&/g, '&amp;').split(' ')[0]) && /ligne 1 du BL/.test(qtip), qtip.slice(0, 400));

    /* filtre */
    const visibles = () => p.evaluate((id) => Ext.getCmp(id).getGrid().getStore().getRange().map((r) => r.get('cip')), fenetre_id);
    let fenetre_id = await fenetre();
    await bouton('Produits avec « ! »').click(); await p.waitForTimeout(300);
    const fIncomplets = await visibles();
    await bouton('Produits corrects').click(); await p.waitForTimeout(300);
    const fCorrects = await visibles();
    await bouton(/^\s*Tous\s*$/).click(); await p.waitForTimeout(300);
    const fTous = await visibles();
    ok('Filtre « Produits avec « ! » » : lignes 4 et 7', JSON.stringify(fIncomplets) === JSON.stringify([L[3].code, L[6].code]), JSON.stringify(fIncomplets));
    ok('Filtre « Produits corrects » : les 6 autres', JSON.stringify(fCorrects) === JSON.stringify(L.filter((l) => !l.inc).map((l) => l.code)), JSON.stringify(fCorrects));
    ok('Filtre « Tous » : les 8 lignes', fTous.length === 8);

    /* « Créer » de la ligne 3 : TVA 9 proposee (reference des traces) */
    await p.locator('.x-grid-row').filter({ visible: true, hasText: L[2].des }).first().locator('text=Créer').first().click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('#createForm').some((f) => f.isVisible(true)), null, { timeout: 10000 });
    await p.waitForTimeout(1500);
    const dialogueTva = await p.evaluate(() => { const c = Ext.ComponentQuery.query('#createForm')[0].down('[name=lg_CODE_TVA_ID]'); return { v: c.getValue(), t: c.getRawValue(), editable: c.editable }; });
    ok('« Créer » : la TVA du fichier (9.0) est proposée, choisie dans la liste (pas de saisie)', dialogueTva.v === TVA[9] && dialogueTva.t === 'TVA 9' && dialogueTva.editable === false, JSON.stringify(dialogueTva));
    await p.locator('.x-window .x-btn').filter({ visible: true, hasText: 'Créer le produit' }).first().click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('#createForm').length === 0, null, { timeout: 30000 });
    await p.waitForTimeout(1000);
    const ref = produitsDesCodes([L[2].code]);
    ok('Produit de référence créé par « Créer »', ref.length === 1, ref.join(','));
    const tracesRef = ref.length ? traces(ref[0]) : {};

    /* TVA choisie dans la ligne 4 (TVA 9) : le « ! » disparait, la case apparait */
    const n4 = await p.evaluate(([id, code]) => { const g = Ext.getCmp(id).getGrid(); return g.getStore().findExact('cip', code); }, [fenetre_id, L[3].code]);
    await p.locator('#' + fenetre_id + ' .x-grid-row').nth(n4).locator('td.reconcile-tva').click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('combobox').some((c) => c.isVisible(true) && c.up('editor')), null, { timeout: 10000 });
    const editeur = await p.evaluate(() => Ext.ComponentQuery.query('combobox').filter((c) => c.isVisible(true) && c.up('editor'))[0].id);
    await p.click('#' + editeur + ' .x-form-trigger');
    /* le choix dans la liste suffit : l'edition se termine d'elle-meme */
    await p.locator('.x-boundlist-item:visible', { hasText: /^TVA 9$/ }).first().click();
    await p.waitForTimeout(1500);
    g = await etatGrille();
    const l4 = g.find((x) => x.cip === L[3].code) || {};
    ok('TVA choisie dans la ligne 4 : TVA 9, plus de « ! », case à cocher', l4.tvaId === TVA[9] && l4.tvaTexte === 'TVA 9' && !l4.inc && l4.caseVisible, JSON.stringify(l4));
    L[3].tvaId = TVA[9];

    /* « Cocher les conformes » : lignes vertes sans « ! » encore en attente (1, 2, 4) */
    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
    g = await etatGrille();
    const coches = g.filter((x) => x.coche).map((x) => x.cip);
    ok('« Cocher les conformes » : lignes 1, 2 et 4 (vertes, sans « ! », en attente)', JSON.stringify(coches) === JSON.stringify([L[0].code, L[1].code, L[3].code]), JSON.stringify(coches));
    ok('Ligne 7 (« ! ») : pas de case', !(g.find((x) => x.cip === L[6].code) || {}).caseVisible);

    /* creation en masse : confirmation dans le bouton, rien n'est ecrit au premier clic */
    await bouton('Créer les produits cochés (3)').click(); await p.waitForTimeout(500);
    const arme = await p.evaluate((id) => { const x = Ext.getCmp(id).down('#btnCreerMasse'); return { t: x.getText(), boite: Ext.MessageBox.isVisible() }; }, fenetre_id);
    ok('Premier clic : « Confirmer : créer 3 produits ? » dans le bouton, sans fenêtre, rien d\'écrit',
      arme.t === 'Confirmer : créer 3 produits ?' && !arme.boite && produitsDesCodes([L[0].code, L[1].code, L[3].code]).length === 0, JSON.stringify(arme));
    await bouton('Confirmer : créer 3 produits ?').click();
    await p.waitForFunction((id) => { const r = Ext.getCmp(id).down('#rapport'); return r.isVisible() && /Création en masse/.test(r.getEl().dom.innerText); }, fenetre_id, { timeout: 120000 });
    const rapport = await p.evaluate((id) => Ext.getCmp(id).down('#rapport').getEl().dom.innerText, fenetre_id);
    ok('Rapport : 3 réussies, 0 échec', /3 réussies, 0 échec\./.test(rapport), rapport);
    g = await etatGrille();
    ok('Lignes 1, 2, 3 et 4 : statut « Créé »', [0, 1, 2, 3].every((i) => (g.find((x) => x.cip === L[i].code && x.libelle === L[i].des) || {}).statut === 'cree'), JSON.stringify(g.map((x) => x.statut)));

    /* bilan : exactement les 4 produits attendus, rien pour les autres codes */
    const autres = [L[4].code, L[6].code].concat(U.map((x) => x.code), T.map((x) => x.code), K.map((x) => x.code));
    ok('Bilan : aucun produit pour les lignes non cochées et les autres fichiers', produitsDesCodes(autres).length === 0 && q(`SELECT COUNT(*) FROM t_famille WHERE int_CIP = '${L[5].code}'`) === '0');
    ok('Bilan : un seul produit au code de la ligne 1 (la ligne 8, même code, non créée)', produitsDesCodes([L[0].code]).length === 1);
    for (const i of [0, 1, 2, 3]) {
      const l = L[i];
      const f = q(`SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.str_NAME, f.int_PAF, f.int_PRICE, f.lg_CODE_TVA_ID, f.lg_GROSSISTE_ID, f.str_STATUT,
        (SELECT COUNT(*) FROM t_famille_grossiste x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_GROSSISTE_ID = '${G.DPCI}'),
        (SELECT CONCAT(int_NUMBER, '/', int_PAF_DETAIL, '/', COUNT(*)) FROM t_order_detail d WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND d.lg_ORDER_ID = '${commande}'))
        FROM t_famille f WHERE f.int_CIP = '${l.code}'`).split('|');
      ok(`Rapprochement fichier / écran / base, ligne ${i + 1} : ${l.des}, PA ${l.pa}, PV ${l.pv}, ${tvaNom[l.tvaId]}, grossiste DPCI, ligne de commande ${l.qte} × ${l.pa}`,
        f[1] === l.des && Number(f[2]) === l.pa && Number(f[3]) === l.pv && f[4] === l.tvaId && f[5] === G.DPCI && f[6] === 'enable' && f[7] === '1' && f[8] === `${l.qte}/${l.pa}/1`, f.join('|'));
      if (i !== 2 && f[0]) {
        const t = traces(f[0]);
        ok(`Traces du produit créé en masse (ligne ${i + 1}) = traces du produit créé par « Créer »`, JSON.stringify(t) === JSON.stringify(tracesRef), JSON.stringify({ t, tracesRef }));
      }
    }
    ok('Commande DPCI : 4 lignes (une par produit créé), rien d\'autre', q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`) === '4');
    await fermer();

    /* ---------- ergonomie : 45 lignes, trois tailles d'ecran ---------- */
    const E = [];
    for (let i = 0; i < 45; i++) {
      E.push({ des: MARQUE + ' ERGO ' + String(i + 1).padStart(2, '0') + ' PRODUIT AU NOM ASSEZ LONG POUR LA COLONNE', code: codeLibre(),
        pa: 100 + i * 11, pv: 160 + i * 13, tva: ['18.0', '0.0', '9.0', 'x'][i % 4], qte: 1 + (i % 3) });
    }
    /* une ligne reconnue (produit ZZE2E cree plus haut) : comme un vrai BL ; la liste « Commandes en cours » ne montre que
       les commandes ayant au moins une ligne reconnue (jointure sur t_order_detail) */
    const reconnue = { des: L[1].des, code: L[1].code, pa: L[1].pa, pv: L[1].pv, tva: '18.0', qte: 1 };
    const corpsE = await importer(ecrire('ergo', dpci(E.concat([reconnue]), 'BLZZE2E0312E')), 'DPCI', 'DPCI');
    ok('Import de 46 lignes : 45 non reconnues, 1 reconnue', (corpsE.nonReconnus || []).length === 45
      && q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${corpsE.orderId}'`) === '1', JSON.stringify({ n: (corpsE.nonReconnus || []).length }));
    const refE = q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${corpsE.orderId}'`);
    await fermer();
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(500);
      /* reouverture par la liste des commandes (bouton « Réconcilier les produits non reconnus » de la ligne) */
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
      /* la commande est cherchee par sa reference, comme le fait l'utilisateur (champ « Recherche » puis Entree) */
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').rendered, null, { timeout: 30000 });
      await p.fill('#' + await p.evaluate(() => Ext.getCmp('rechecher').inputEl.id), refE);
      await p.keyboard.press('Enter');
      await p.waitForFunction((id) => Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').getStore().findExact('lg_ORDER_ID', id) >= 0, corpsE.orderId, { timeout: 30000 });
      const rang = await p.evaluate((id) => Ext.getCmp('OderGrid').getStore().findExact('lg_ORDER_ID', id), corpsE.orderId);
      await p.locator('#OderGrid .x-grid-row').nth(rang).locator('img[data-qtip="Réconcilier les produits non reconnus"], img[data-qtip="Réconcilier les produits non reconnus "]').first().click();
      await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((x) => /Réconciliation/.test(x.title || '') && x.isVisible()), null, { timeout: 20000 });
      await p.waitForTimeout(1500);
      fenetre_id = await fenetre();
      /* contre-verification Codex du 07/12, point 5 : la reouverture verifie aussi d'office les similarites (45 lignes) */
      const reverifie = await p.waitForFunction((id) => Ext.getCmp(id).verifie === true && !(Ext.getCmp(id).getGrid().loadMask && Ext.getCmp(id).getGrid().loadMask.isVisible()),
        fenetre_id, { timeout: 5000 }).then(() => true).catch(() => false);
      const badges = await p.evaluate((id) => Ext.getCmp(id).getEl().dom.querySelectorAll('.reconcile-badge-vert, .reconcile-badge-rouge').length, fenetre_id);
      ok(`Réouverture par la liste des commandes (${w} x ${h}) : 45 lignes vérifiées sans clic, en moins de 5 s, badges affichés`, reverifie && badges > 0, JSON.stringify({ reverifie, badges }));
      await p.waitForTimeout(500);
      const mesure = await p.evaluate((id) => {
        const win = Ext.getCmp(id), g = win.getGrid(), v = g.getView().getEl().dom, r = win.getEl().dom.getBoundingClientRect();
        const dessus = (sel) => Array.from(win.getEl().dom.querySelectorAll(sel)).filter((x) => x.offsetWidth > 0).every((x) => {
          const b = x.getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return b.bottom <= window.innerHeight && b.right <= window.innerWidth && e && (x === e || x.contains(e));
        });
        return { horiz: v.scrollWidth - v.clientWidth, dansEcran: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
          hauts: dessus('.x-toolbar .x-btn'), bas: dessus('.x-window-body ~ div .x-btn, .x-toolbar-footer .x-btn'), lignes: g.getStore().getCount() };
      }, fenetre_id);
      /* molette jusqu'a la derniere ligne */
      const vue = '#' + fenetre_id + ' .x-grid-view';
      const bv = await p.locator(vue).first().boundingBox();
      await p.mouse.move(bv.x + bv.width / 2, bv.y + bv.height / 2);
      for (let k = 0; k < 40; k++) { await p.mouse.wheel(0, 300); }
      await p.waitForTimeout(500);
      const derniere = await p.evaluate((id) => {
        const g = Ext.getCmp(id).getGrid(), v = g.getView(), n = v.getNode(g.getStore().getCount() - 1), c = v.getEl().dom.getBoundingClientRect();
        const b = n.getBoundingClientRect();
        return b.top >= c.top - 1 && b.bottom <= c.bottom + 1 ? n.innerText.replace(/\s+/g, ' ').slice(0, 200) : null;
      }, fenetre_id);
      ok(`Ergonomie ${w} × ${h} : aucun défilement horizontal, fenêtre dans l'écran, boutons du haut et du bas visibles et non recouverts`,
        mesure.horiz <= 0 && mesure.dansEcran && mesure.hauts && mesure.bas && mesure.lignes === 45, JSON.stringify(mesure));
      ok(`Ergonomie ${w} × ${h} : molette jusqu'à la dernière ligne (45)`, !!derniere && /ERGO 45/.test(derniere), String(derniere));
      await fermer();
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    retirer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Remise en état : produits, commandes, traces d\'import, numéro de commande',
      produitsDesCodes([...codesPris]).length === 0
      && commandes.every((c) => q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c}')`) === '0')
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === parametre);
  }
  process.exit(C.bilan() ? 1 : 0);
})();
