/* RETOURS DU 07/12, POINTS 2 ET 3 : RECONCILIATION D'UN BL DPCI (LIGNES D'UG, FILTRE « TOUS »).
 *
 * Par le vrai chemin (compte d'essai, vrais clics), un BL DPCI de 9 lignes, 5 produits inconnus, valeurs differentes
 * d'une ligne a l'autre :
 *  - A : 10 payees a 1506 / 2305 puis 1 UG (cas DICLO SUPPO de l'officine) ;
 *  - B : 2 UG d'abord, puis 3 payees ;
 *  - C : 4 payees, sans UG ;
 *  - D : 5 UG seules (aucune ligne payee) ;
 *  - E : 2 payees, puis deux lignes d'UG (1 et 2).
 * Point 3 : chaque produit ne sort qu'une fois dans la liste a creer (reponse de l'import = ecran = fichier de
 * reconciliation rouvert), la quantite gratuite est dans la colonne UG, jamais dans « Qte liv. » ; apres la creation
 * en masse, chaque ligne de commande porte les boites payees et les UG (UG jamais facturees : montant = payees x PA).
 * Point 2 : filtres « Produits avec « ! » », « Produits corrects », « Tous », cliques dans tous les ordres, avant et
 * apres la creation en masse : les lignes AFFICHEES (et non seulement celles du magasin de donnees) sont comparees.
 * Bilan : exactement 4 produits (A, B, C, E), aucun pour D ; 4 lignes de commande ; reouverture : D seule, une fois.
 * Tout est retire a la fin (produits, commande, traces d'import, numero de commande, fichiers de verification).
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-ug-filtre-0712';
const DPCI = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'DPCI' AND str_STATUT = 'enable' LIMIT 1");
const TABLES = q("SELECT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME"
  + " WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID' AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY 1").split(/\r?\n/).filter(Boolean);

const codesPris = new Set();
function codeLibre() {
  for (;;) {
    const c = '99' + String(10000 + Math.floor(Math.random() * 89999));
    if (codesPris.has(c)) { continue; }
    const n = q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')`);
    if (n === '0') { codesPris.add(c); return c; }
  }
}
const produitsDesCodes = (codes) => q(`SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE int_CIP IN (${codes.map((c) => "'" + c + "'").join(',')})`).split(',').filter(Boolean);
const commandes = [];
let parametre = null;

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
const dpci = (L, bl) => L.map((l, i) => [i + 1, l.des, l.code, l.pa.toFixed(1), l.pv.toFixed(1), l.tva, l.qte, l.qte, bl, ''].join(';')).join('\r\n') + '\r\n';

(async () => {
  ok('Préconditions : grossiste DPCI, famille par défaut', !!DPCI && q("SELECT COUNT(*) FROM t_famillearticle WHERE str_LIBELLE = 'SPECIALITES PUBLIQUES'") !== '0', DPCI);
  parametre = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  /* produits attendus : payees, UG, prix ; inc = point d'exclamation (D : prix absents) */
  const P = {
    A: { des: MARQUE + ' UG DICLO SUPPO 100MG BT10', code: codeLibre(), pa: 1506, pv: 2305, tva: '0.0', payees: 10, ug: 1, inc: false },
    B: { des: MARQUE + ' UG BRAVO SIROP 125ML', code: codeLibre(), pa: 800, pv: 1100, tva: '18.0', payees: 3, ug: 2, inc: false },
    C: { des: MARQUE + ' UG CHARLIE CPR B30', code: codeLibre(), pa: 505, pv: 705, tva: '9.0', payees: 4, ug: 0, inc: false },
    D: { des: MARQUE + ' UG DELTA GEL 50G', code: codeLibre(), pa: 0, pv: 0, tva: '0.0', payees: 0, ug: 5, inc: true },
    E: { des: MARQUE + ' UG ECHO GOUTTES', code: codeLibre(), pa: 1200, pv: 1540, tva: '18.0', payees: 2, ug: 3, inc: false },
  };
  const payee = (k) => ({ des: P[k].des, code: P[k].code, pa: P[k].pa, pv: P[k].pv, tva: P[k].tva, qte: P[k].payees });
  const gratuite = (k, n) => ({ des: P[k].des, code: P[k].code, pa: 0, pv: 0, tva: P[k].tva, qte: n });
  const LIGNES = [payee('A'), gratuite('A', 1), gratuite('B', 2), payee('B'), payee('C'), gratuite('D', 5), payee('E'), gratuite('E', 1), gratuite('E', 2)];
  const ORDRE = ['A', 'B', 'C', 'D', 'E'];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-ug-'));
  const fichier = path.join(dossier, NOM + '-dpci.csv');
  fs.writeFileSync(fichier, dpci(LIGNES, 'BLZZE2E0712'));

  const { b, p, erreurs } = await C.connecter();
  const fenetre = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /Réconciliation/.test(x.title || '') && x.isVisible())[0]; return w ? w.id : null; });
  const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();
  let lien = null;
  const importer = async () => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
    await p.locator('text=IMPORTER UNE COMMANDE').first().click({ timeout: 30000 });
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('formImport') && Ext.getCmp('formImport').rendered, null, { timeout: 15000 });
    await p.setInputFiles('#xlsxdialog input[type=file]', fichier);
    const champ = (n) => p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').inputEl.id, n);
    await p.click('#' + await champ('modeBL'));
    await p.keyboard.type('DPCI');
    await p.locator('.x-boundlist-item:visible', { hasText: /^DPCI$/ }).first().click();
    await p.click('#' + await champ('lg_GROSSISTE_ID'));
    await p.keyboard.type('DPCI');
    await p.locator('.x-boundlist-item:visible', { hasText: /^DPCI$/ }).first().click({ timeout: 20000 });
    const id = await p.evaluate(() => Ext.getCmp('formImport').down('button[text=Importer]').id);
    const [reponse] = await Promise.all([
      p.waitForResponse((r) => r.url().includes('/commande?action=import'), { timeout: 120000 }),
      p.click('#' + id),
    ]);
    const corps = JSON.parse(await reponse.text());
    if (corps.orderId) { commandes.push(corps.orderId); }
    /* message affiche apres l'import : texte et adresse du lien « produits non pris en compte » */
    await p.waitForFunction(() => Ext.MessageBox.isVisible() && Ext.MessageBox.msg.getEl().dom.querySelector('a'), null, { timeout: 20000 }).catch(() => {});
    lien = await p.evaluate(() => { const a = Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.querySelector('a') : null; return a ? { texte: a.innerText.trim(), href: a.href } : null; });
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 20000 });
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 20000 });
    await p.waitForLoadState('networkidle').catch(() => {});
    await p.waitForTimeout(1200);
    return corps;
  };
  /* lignes AFFICHEES par la grille (noeuds du DOM), dans l'ordre : code, qte livree, UG, statut, badges */
  const affichees = () => p.evaluate((id) => {
    const g = Ext.getCmp(id).getGrid(), v = g.getView(), cols = g.columns.filter((c) => !c.hidden);
    const idx = (d) => cols.findIndex((c) => c.dataIndex === d);
    return Array.from(v.getEl().dom.querySelectorAll('.x-grid-row')).filter((n) => n.offsetHeight > 0).map((n) => {
      const td = n.querySelectorAll('td.x-grid-cell'), t = (d) => (td[idx(d)] ? td[idx(d)].innerText.trim() : null);
      return { cip: t('cip'), qte: t('cmdeL'), ug: t('ug'), statut: t('statut'),
        inc: !!n.querySelector('.reconcile-badge-incomplet'), vert: !!n.querySelector('.reconcile-badge-vert') };
    });
  }, fenetre_id);
  const codesAffiches = async () => (await affichees()).map((x) => x.cip);
  const attendus = (ks) => ks.map((k) => P[k].code);
  const nomFiltre = (t) => (t instanceof RegExp ? 'Tous' : t);
  const filtre = async (texte) => { await bouton(texte).click(); await p.waitForTimeout(400); return codesAffiches(); };
  let fenetre_id = null;

  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    const corps = await importer();
    const commande = corps.orderId;
    fenetre_id = await fenetre();

    /* ---------- point 3 : un seul produit par code, UG dans la colonne UG ---------- */
    const nr = corps.nonReconnus || [];
    ok('Import : 9 lignes, 5 produits inconnus, chacun une seule fois dans la liste', nr.length === 5
      && JSON.stringify(nr.map((x) => x.cip)) === JSON.stringify(attendus(ORDRE)), JSON.stringify(nr.map((x) => [x.cip, x.cmdeL, x.ug])));
    for (const k of ORDRE) {
      const r = nr.filter((x) => x.cip === P[k].code);
      ok(`Réponse de l'import, ${k} (${P[k].des}) : ${P[k].payees} payées, ${P[k].ug} UG, PA ${P[k].pa}`,
        r.length === 1 && Number(r[0].cmdeL) === P[k].payees && Number(r[0].ug) === P[k].ug && Number(r[0].prixAchat) === P[k].pa && Number(r[0].prixUn) === P[k].pv,
        JSON.stringify(r));
    }
    /* contre-verification Codex du 07/12, point 5 : le lien annonce autant de produits que la grille ; le fichier qu'il
       ouvre garde les lignes du BL (la ligne d'UG a prix nuls reste une ligne, comme dans le fichier DPCI) */
    let g = await affichees();
    ok(`Lien « produits non pris en compte » : ${ORDRE.length} produits, comme la grille (${g.length} lignes), et ${LIGNES.length} lignes du BL`,
      !!lien && new RegExp(`les ${ORDRE.length} produits non pris en compte [(]${LIGNES.length} lignes du BL[)]`).test(lien.texte) && g.length === ORDRE.length, JSON.stringify({ lien, grille: g.length }));
    const contenu = lien ? await p.evaluate(async (h) => (await fetch(h)).text(), lien.href) : '';
    const rangs = contenu.split(/\r?\n/).filter(Boolean).map((x) => x.split(';'));
    ok(`Fichier du lien : les ${LIGNES.length} lignes du BL, dans l'ordre (code, PA, PV, quantité), UG à prix nuls comprises`,
      rangs.length === LIGNES.length && LIGNES.every((l, i) => rangs[i][2] === l.code && Number(rangs[i][3]) === l.pa && Number(rangs[i][4]) === l.pv && Number(rangs[i][6]) === l.qte),
      JSON.stringify(rangs.map((r) => [r[2], r[3], r[4], r[6]])));
    /* contre-verification Codex du 07/12 (lien, point 2) : designation, TVA et numero de BL de chaque ligne aussi */
    ok('Fichier du lien : désignation, TVA et numéro de BL de chaque ligne = BL importé',
      rangs.length === LIGNES.length && LIGNES.every((l, i) => rangs[i][1] === l.des && Number(rangs[i][5]) === Number(l.tva) && rangs[i][8] === 'BLZZE2E0712'),
      JSON.stringify(rangs.map((r) => [r[1], r[5], r[8]])));
    for (const k of ORDRE) {
      const r = g.filter((x) => x.cip === P[k].code);
      ok(`Écran à l'ouverture, ${k} : une ligne, « Qté liv. » ${P[k].payees}, UG ${P[k].ug}, « En attente »${P[k].inc ? ', « ! »' : ''}`,
        r.length === 1 && r[0].qte === String(P[k].payees) && r[0].ug === String(P[k].ug) && /En attente/.test(r[0].statut) && r[0].inc === P[k].inc, JSON.stringify(r));
    }

    /* ---------- retours du 07/12 : similarites verifiees d'office a l'ouverture, sans clic ---------- */
    const t0 = Date.now();
    const verifieSeul = await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 5000 }).then(() => true).catch(() => false);
    ok(`Ouverture : similarités vérifiées sans clic, en moins de 5 s (${Date.now() - t0} ms après l'affichage)`, verifieSeul);
    await p.waitForTimeout(500);
    g = await affichees();
    for (const k of ['A', 'B', 'C', 'E']) {
      const r = g.find((x) => x.cip === P[k].code) || {};
      ok(`Ouverture sans clic, ${k} : badge vert affiché`, r.vert === true, JSON.stringify(r));
    }
    ok('Ouverture sans clic : « Cocher les conformes » actif', await p.evaluate((id) => !Ext.getCmp(id).down('#btnCocher').isDisabled(), fenetre_id));

    /* ---------- point 2 : filtres, lignes affichees ---------- */
    /* contre-verification Codex du 07/12, point 5 : plus de clic sur « Vérifier les similarités » ; filtres, « Cocher
       les conformes » et creation en masse partent du seul resultat de la verification d'office */
    const corrects = ['A', 'B', 'C', 'E'];
    const sequences = [
      ['Produits avec « ! »', ['D']], ['Produits corrects', corrects], [/^\s*Tous\s*$/, ORDRE],
      ['Produits corrects', corrects], [/^\s*Tous\s*$/, ORDRE],
      ['Produits avec « ! »', ['D']], [/^\s*Tous\s*$/, ORDRE],
      ['Produits corrects', corrects], ['Produits avec « ! »', ['D']], [/^\s*Tous\s*$/, ORDRE], [/^\s*Tous\s*$/, ORDRE],
    ];
    for (const [i, [texte, ks]] of sequences.entries()) {
      const vus = await filtre(texte);
      ok(`Filtre, clic ${i + 1} « ${String(texte).replace(/[/^$\\s*]/g, '')} » : lignes affichées ${ks.join(', ')}`, JSON.stringify(vus) === JSON.stringify(attendus(ks)), JSON.stringify(vus));
    }

    /* creation en masse des 4 produits corrects */
    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
    await bouton('Créer les produits cochés (4)').click(); await p.waitForTimeout(600);
    await bouton('Confirmer : créer 4 produits ?').click();
    await p.waitForFunction((id) => { const r = Ext.getCmp(id).down('#rapport'); return r.isVisible() && /Création en masse/.test(r.getEl().dom.innerText); }, fenetre_id, { timeout: 120000 });
    const rapport = await p.evaluate((id) => Ext.getCmp(id).down('#rapport').getEl().dom.innerText, fenetre_id);
    ok('Création en masse : 4 réussies, 0 échec', /4 réussies, 0 échec\./.test(rapport), rapport);

    /* filtres apres la creation en masse (cas signale) */
    const apres = [['Produits corrects', corrects], ['Produits avec « ! »', ['D']], [/^\s*Tous\s*$/, ORDRE], ['Produits corrects', corrects], [/^\s*Tous\s*$/, ORDRE]];
    for (const [i, [texte, ks]] of apres.entries()) {
      const vus = await filtre(texte);
      ok(`Après la création en masse, clic ${i + 1} « ${String(texte).replace(/[/^$\\s*]/g, '')} » : lignes affichées ${ks.join(', ')}`, JSON.stringify(vus) === JSON.stringify(attendus(ks)), JSON.stringify(vus));
    }
    g = await affichees();
    ok('Après la création : A, B, C, E « Créé », D « En attente »', corrects.every((k) => /Créé/.test((g.find((x) => x.cip === P[k].code) || {}).statut || ''))
      && /En attente/.test((g.find((x) => x.cip === P.D.code) || {}).statut || ''), JSON.stringify(g.map((x) => [x.cip, x.statut])));

    /* ---------- bilan : produits, lignes de commande (payees, UG, montant) ---------- */
    ok('Bilan : un seul produit par code créé (A, B, C, E), aucun pour D', corrects.every((k) => produitsDesCodes([P[k].code]).length === 1) && produitsDesCodes([P.D.code]).length === 0);
    ok('Bilan : 4 lignes de commande, rien d\'autre', q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`) === '4');
    for (const k of corrects) {
      const d = q(`SELECT CONCAT_WS('|', COUNT(*), SUM(d.int_NUMBER), SUM(d.ug), SUM(d.int_PAF_DETAIL), SUM(d.int_PRICE)) FROM t_order_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
        WHERE d.lg_ORDER_ID = '${commande}' AND f.int_CIP = '${P[k].code}'`).split('|').map(Number);
      ok(`Ligne de commande ${k} : ${P[k].payees} payées, ${P[k].ug} UG, PA ${P[k].pa}, montant ${P[k].payees * P[k].pa} (UG non facturées)`,
        d[0] === 1 && d[1] === P[k].payees && d[2] === P[k].ug && d[3] === P[k].pa && d[4] === P[k].payees * P[k].pa, d.join('|'));
    }

    /* reouverture : le fichier de reconciliation ne garde que D, une fois */
    const relu = await p.evaluate(async (id) => (await fetch('../commande?action=reconciliation&orderId=' + id)).json(), commande);
    const restants = (relu.nonReconnus || []).map((x) => [x.cip, Number(x.cmdeL), Number(x.ug)]);
    ok('Réconciliation rouverte : D seule, une fois, 0 payée et 5 UG', JSON.stringify(restants) === JSON.stringify([[P.D.code, 0, 5]]), JSON.stringify(restants));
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
