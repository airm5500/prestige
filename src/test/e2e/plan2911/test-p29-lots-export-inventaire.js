/* DEMANDE DU 29/11, POINT 3 : Gestion des commandes > Liste des lots, boutons « Exporter » (CSV / Excel) et « Créer un
 * inventaire » sur la ligne des autres boutons. Par le vrai écran (recherche, origine, Rechercher, pagination, menu
 * Exporter, bouton d'inventaire).
 *  - jeu d'essai varié, daté d'aujourd'hui : 25 lots de BL « E2EP29-… » (plus d'une page de 20) sur 9 produits (un
 *    produit dans plusieurs lots), quantités et gratuits différents (dont 0), numéros de lot piégés pour le CSV (« ; »,
 *    guillemets, accents), dates de péremption vides ou non ; 2 lots hors résultat (BL d'un autre nom, lot d'hier) sur
 *    2 autres produits ;
 *  - rapprochement : grille (toutes les pages) = CSV = Excel = base, lot par lot, dans l'ordre de la grille, colonne par
 *    colonne ; les lots hors résultat absents ; titre / filtre de l'export ;
 *  - inventaire : 1er clic = « Confirmer : 25 lot(s) », rien de créé ; un rechargement
 *    désarme le bouton ; 2e clic = « Inventaire créé : 9 produit(s) » ;
 *  - bilan : un seul inventaire de plus, décrit d'après le filtre, exactement les 9 produits (une ligne chacun, aucun
 *    produit hors résultat), aucun stock ni lot touché ;
 *  - ergonomie 1280×600 : « Exporter » et « Créer un inventaire » sur la ligne de Rechercher / Imprimer, visibles dans
 *    la barre (pas dans le menu « >> ») ; aucune fenêtre surgissante, aucune erreur JavaScript ; jeu d'essai et
 *    inventaire retirés.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
function lireExcel(f) {
  return JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `import sys,json,openpyxl
ws=openpyxl.load_workbook(sys.argv[1]).active
print(json.dumps([[('' if c is None else (str(int(c)) if isinstance(c,(int,float)) and c==int(c) else str(c))) for c in r] for r in ws.iter_rows(values_only=True)]))`, f], { encoding: 'utf8', maxBuffer: 1 << 26 }));
}
function lireCsv(f) {
  return JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `import sys,json,csv
with open(sys.argv[1], encoding='utf-8-sig', newline='') as h:
    print(json.dumps([r for r in csv.reader(h, delimiter=';')]))`, f], { encoding: 'utf8', maxBuffer: 1 << 26 }));
}
const MOI = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${MOI}'`);
const P = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID
  WHERE f.str_STATUT = 'enable' ORDER BY f.lg_FAMILLE_ID LIMIT 11`).split('\n');
const COLONNES = ['Code CIP', 'Etiquette', 'Libellé', 'Numero BL', 'Num.Lot', 'Grossiste', 'Qté', 'Qté Gratuite', 'Date Entrée', 'Date Péremption'];
const NUMS = ['E2EP29-01;A', 'E2EP29-02 "bis"', 'E2EP29-03 Élément', 'E2EP29-04'];
/* lots du resultat : [suffixe, n° de lot, produit, quantite, gratuits, peremption (null = vide)] */
const LOTS = [];
for (let i = 0; i < 25; i++) {
  LOTS.push(['R' + i, i < NUMS.length ? NUMS[i] : 'E2EP29-' + String(i).padStart(2, '0'), P[[0, 1, 2, 0, 3, 4, 5, 1, 6, 7, 8, 0][i % 12]], 1 + (i * 7) % 23, [0, 0, 2, 5][i % 4], i % 5 === 0 ? null : 'CURDATE() + INTERVAL ' + (6 + i) + ' MONTH']);
}
const hors = [['H1', 'E2EP29-H1', P[9], 3, 0, "'X29AUTRE'", 'NOW()'], ['H2', 'E2EP29-H2', P[10], 4, 1, "'E2EP29-BLH'", 'NOW() - INTERVAL 1 DAY']];
const nettoyer = () => q("DELETE FROM t_lot WHERE lg_LOT_ID LIKE 'E2EP29-%'");
const STOCK = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '${EMPL}' AND lg_FAMILLE_ID IN (${P.map((x) => "'" + x + "'").join(',')})`);
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

(async () => {
  let b = null, invId = null;
  const err = [];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'p29-'));
  try {
    nettoyer();
    /* dates d'entree distinctes (ordre de la grille : la plus recente d'abord) */
    q(LOTS.map((x, i) => `INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, int_NUMBER_GRATUIT, dt_CREATED, dt_UPDATED,
      str_REF_LIVRAISON, str_REF_ORDER, dt_PEREMPTION, str_STATUT, current_stock, int_QTY_VENDUE)
      VALUES ('E2EP29-${x[0]}', '${MOI}', '${x[2]}', '${esc(x[1])}', ${x[3]}, ${x[4]}, GREATEST(CURDATE(), NOW() - INTERVAL ${i * 7} SECOND), NOW(), 'E2EP29-BL${i % 3}', NULL, ${x[5] || 'NULL'}, 'enable', 0, 0);`).join('')
      + hors.map((x) => `INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, int_NUMBER_GRATUIT, dt_CREATED, dt_UPDATED,
      str_REF_LIVRAISON, str_REF_ORDER, dt_PEREMPTION, str_STATUT, current_stock, int_QTY_VENDUE)
      VALUES ('E2EP29-${x[0]}', '${MOI}', '${x[2]}', '${x[1]}', ${x[3]}, ${x[4]}, ${x[6]}, NOW(), ${x[5]}, NULL, NULL, 'enable', 0, 0);`).join(''));
    const lotsAvant = q('SELECT COUNT(*) FROM t_lot'), stockAvant = STOCK(), invAvant = q('SELECT COUNT(*) FROM t_inventaire');
    const PRODUITS = [...new Set(LOTS.map((x) => x[2]))].sort();
    ok(`Jeu d'essai : 25 lots sur ${PRODUITS.length} produits, 2 lots hors résultat sur 2 autres produits`, PRODUITS.length === 9 && !PRODUITS.includes(P[9]) && !PRODUITS.includes(P[10]));

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'LotStockManager', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    await V.ouvrirEcran(p, menu ? menu[0] : '', menu ? menu[1] : '', 'LotStockManager');
    await p.waitForFunction(() => Ext.getCmp('LotGrid') && !Ext.getCmp('LotGrid').getStore().isLoading(), null, { timeout: 30000 });
    const attendre = () => p.waitForFunction(() => !Ext.getCmp('LotGrid').getStore().isLoading(), null, { timeout: 30000 });

    /* ergonomie : une seule ligne de boutons */
    const barre = await p.evaluate(() => { const m = Ext.getCmp('LotStockManagerID'), ex = m.down('#btnExporterLots'), inv = m.down('#btnInventaireLots'), imp = m.down('button[text=Imprimer]');
      if (!ex || !inv) { return { absents: true }; }
      const t = imp.ownerCt, bt = t.el.getBox(), dans = (x) => x.isVisible(true) && x.el.getBox().right <= bt.right + 1 && x.el.getBox().left >= bt.left - 1;
      return { memeBarre: ex.ownerCt === t && inv.ownerCt === t, visibles: dans(ex) && dans(inv) && dans(imp) && dans(Ext.getCmp('origine_lot')),
        uneLigne: Math.abs(ex.el.getBox().top - imp.el.getBox().top) < 12 && Math.abs(inv.el.getBox().top - imp.el.getBox().top) < 12,
        barres: m.getDockedItems('toolbar[dock="top"]').length, texte: inv.getText(), menu: ex.menu ? ex.menu.items.items.map((x) => x.text) : [] }; });
    ok('Ergonomie 1280×600 : « Exporter » et « Créer un inventaire » sur la ligne de « Imprimer », visibles dans la barre',
      !barre.absents && barre.memeBarre && barre.visibles && barre.uneLigne && barre.barres === 1 && barre.texte === 'Créer un inventaire', JSON.stringify(barre));
    ok('« Exporter » propose CSV et Excel', JSON.stringify(barre.menu) === JSON.stringify(['Fichier CSV', 'Fichier Excel']), JSON.stringify(barre.menu));
    if (barre.absents) { throw new Error('boutons absents'); }

    /* resultat : recherche E2EP29-BL, origine BL */
    await V.saisir(p, '#rechlot', 'E2EP29-BL');
    await V.choisir(p, '#origine_lot', 'BL');
    await attendre();
    await V.cliquer(p, 'LotStockManager button[text=Rechercher]');
    await attendre();
    const lirePage = () => p.evaluate(() => { const s = Ext.getCmp('LotGrid').getStore(); return { total: s.getTotalCount(), page: s.currentPage, lignes: s.getRange().map((r) => Object.assign({}, r.data)) }; });
    let pg = await lirePage();
    const grille = [...pg.lignes];
    ok(`Grille : ${pg.total} lots dans le résultat (25 attendus, plus d'une page)`, pg.total === 25, pg.total);
    for (let n = 2; n <= Math.ceil(pg.total / 20) && n <= 5; n++) {
      await p.click('#' + await p.evaluate(() => Ext.getCmp('LotGrid').down('pagingtoolbar').down('#next').getId()));
      await attendre();
      const x = await lirePage();
      grille.push(...x.lignes);
    }
    const vueGrille = grille.map((l) => [l.CIP, l.ETIQUETTE, l.LIBELLE, l.REFBL, l.NUMLOT, l.GROSSISTE, String(l.NUMBER), String(l.NUMBERGT), l.DATESORTIE, l.DATEPEREMPTION].map((v) => (v == null ? '' : String(v))));
    ok('Grille : les 25 lots d\'essai, aucun lot hors résultat', grille.length === 25 && LOTS.every((x) => grille.some((l) => l.lg_LOT_ID === 'E2EP29-' + x[0])) && !grille.some((l) => /E2EP29-H/.test(l.lg_LOT_ID)),
      grille.map((l) => l.lg_LOT_ID).join(','));
    /* base, dans l'ordre de la grille (dt_CREATED decroissant) */
    const base = q(`SELECT CONCAT_WS('|', l.lg_LOT_ID, l.int_NUM_LOT, l.int_NUMBER - l.int_NUMBER_GRATUIT, l.int_NUMBER_GRATUIT, CAST(f.int_CIP AS CHAR), COALESCE(DATE_FORMAT(l.dt_PEREMPTION, '%d/%m/%Y'), ''))
      FROM t_lot l JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID WHERE l.lg_LOT_ID LIKE 'E2EP29-R%' ORDER BY l.dt_CREATED DESC`).split('\n');
    const grilleBase = grille.map((l) => [l.lg_LOT_ID, l.NUMLOT, l.NUMBER, l.NUMBERGT, l.CIP, l.DATEPEREMPTION || ''].join('|'));
    ok('Rapprochement grille / base : n° de lot, quantité (qté − gratuits), gratuits, CIP, péremption, dans l\'ordre', JSON.stringify(grilleBase) === JSON.stringify(base),
      grilleBase.filter((x, i) => x !== base[i]).slice(0, 2).join(' / ') + ' <> ' + base.filter((x, i) => x !== grilleBase[i]).slice(0, 2).join(' / '));

    /* exports */
    const exporter = async (item, ext) => {
      const ouvert = () => p.waitForFunction((i) => Ext.ComponentQuery.query('menuitem#' + i).some((x) => x.isVisible(true)), item, { timeout: 4000 }).then(() => true).catch(() => false);
      await V.cliquer(p, 'LotStockManager #btnExporterLots');
      if (!await ouvert()) { await p.waitForTimeout(500); await V.cliquer(p, 'LotStockManager #btnExporterLots'); await ouvert(); }
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), V.cliquer(p, 'menuitem#' + item + '{isVisible(true)}')]);
      const f = path.join(dossier, 'lots.' + ext);
      await dl.saveAs(f);
      return { f, nom: dl.suggestedFilename() };
    };
    const csv = await exporter('exporterLotsCsv', 'csv');
    const lc = lireCsv(csv.f);
    ok('CSV : nom « liste_lots_aaaammjj_hhmm.csv »', /^liste_lots_\d{8}_\d{4}\.csv$/.test(csv.nom), csv.nom);
    ok('CSV : titre d\'après le filtre (dates du jour, origine BL, recherche)', /^Liste des lots : lots entrés du \d{2}\/\d{2}\/\d{4} au \d{2}\/\d{2}\/\d{4}, origine BL, « E2EP29-BL »$/.test(lc[0][0]), lc[0][0]);
    ok('CSV : en-tête = colonnes de la grille', JSON.stringify(lc[1]) === JSON.stringify(COLONNES), JSON.stringify(lc[1]));
    const lignesCsv = lc.slice(2).filter((r) => r.length > 1);
    let ecart = lignesCsv.length !== vueGrille.length ? lignesCsv.length + ' lignes / ' + vueGrille.length : '';
    for (let i = 0; !ecart && i < vueGrille.length; i++) { for (let k = 0; k < COLONNES.length; k++) { if (lignesCsv[i][k] !== vueGrille[i][k]) { ecart = 'ligne ' + (i + 1) + ' ' + COLONNES[k] + ' : « ' + lignesCsv[i][k] + ' » / « ' + vueGrille[i][k] + ' »'; break; } } }
    ok('Rapprochement CSV / grille (toutes les pages) : lot par lot, colonne par colonne, dans l\'ordre (« ; », guillemets, accents compris)', !ecart, ecart);
    const xl = await exporter('exporterLotsExcel', 'xlsx');
    const lx = lireExcel(xl.f);
    const e = lx.findIndex((r) => r[0] === 'Code CIP');
    ok('Excel : nom, titre « LISTE DES LOTS » et filtre', /^liste_lots_\d{8}_\d{4}\.xlsx$/.test(xl.nom) && lx[0][0] === 'LISTE DES LOTS' && lx.slice(0, e).map((r) => r.join(' ')).join(' | ').indexOf('origine BL, « E2EP29-BL »') >= 0,
      xl.nom + ' ' + lx.slice(0, e).map((r) => r.join(' ')).join(' | '));
    const lignesXl = lx.slice(e + 1).filter((r) => r.some((c) => c !== '')).map((r) => r.slice(0, COLONNES.length));
    ok('Rapprochement Excel / CSV : cellule par cellule', e >= 0 && JSON.stringify(lx[e].slice(0, COLONNES.length)) === JSON.stringify(COLONNES) && JSON.stringify(lignesXl) === JSON.stringify(lignesCsv),
      lignesXl.length + ' / ' + lignesCsv.length + ' ' + JSON.stringify(lignesXl.find((r, i) => JSON.stringify(r) !== JSON.stringify(lignesCsv[i])) || ''));
    ok('Exports : aucun lot hors résultat', !lignesCsv.some((r) => /E2EP29-H/.test(r[4])));

    /* inventaire */
    const texteInv = () => p.evaluate(() => Ext.getCmp('LotStockManagerID').down('#btnInventaireLots').getText());
    await V.cliquer(p, 'LotStockManager #btnInventaireLots');
    let t = await texteInv();
    const arme = await p.evaluate(() => { const m = Ext.getCmp('LotStockManagerID'), b = m.down('#btnInventaireLots'), t = b.ownerCt.el.getBox(), x = b.el.getBox();
      return { visible: b.isVisible(true), dedans: x.right <= t.right + 1 && x.left >= t.left - 1, largeur: x.width }; });
    ok('Bouton armé : toujours visible dans la barre (pas dans le menu « >> »)', arme.visible && arme.dedans, JSON.stringify(arme));
    ok('1er clic : « Confirmer : 25 lot(s) », rien de créé', t === 'Confirmer : 25 lot(s)' && q('SELECT COUNT(*) FROM t_inventaire') === invAvant, t);
    await V.cliquer(p, 'LotStockManager button[text=Rechercher]');
    await attendre();
    t = await texteInv();
    ok('Rechargement de la liste : le bouton est désarmé', t === 'Créer un inventaire', t);
    await V.cliquer(p, 'LotStockManager #btnInventaireLots');
    await V.cliquer(p, 'LotStockManager #btnInventaireLots');
    await p.waitForFunction(() => /Inventaire créé|refus|Échec|Aucun/.test(Ext.getCmp('LotStockManagerID').down('#btnInventaireLots').getText()), null, { timeout: 120000 });
    t = await texteInv();
    ok('2e clic : « Inventaire créé : 9 produit(s) » dans le bouton', t === 'Inventaire créé : 9 produit(s)', t);
    const nouveaux = q(`SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE lg_USER_ID = '${MOI}' AND dt_CREATED >= NOW() - INTERVAL 5 MINUTE AND str_DESCRIPTION LIKE 'Inventaire issu de la liste des lots%'`).split('\n').filter(Boolean);
    invId = nouveaux[0] || null;
    ok('Bilan : un seul inventaire de plus, décrit d\'après le filtre', nouveaux.length === 1 && Number(q('SELECT COUNT(*) FROM t_inventaire')) === Number(invAvant) + 1
      && /origine BL, « E2EP29-BL »/.test(q(`SELECT str_DESCRIPTION FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${invId}'`)), nouveaux.join(','));
    const lignes = invId ? q(`SELECT lg_FAMILLE_ID FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${invId}' ORDER BY lg_FAMILLE_ID`).split('\n') : [];
    ok('Bilan : exactement les 9 produits des lots, une ligne chacun, aucun produit hors résultat', JSON.stringify(lignes) === JSON.stringify(PRODUITS), JSON.stringify(lignes));
    ok('Bilan : aucun stock touché, aucun lot ajouté ni retiré', STOCK() === stockAvant && q('SELECT COUNT(*) FROM t_lot') === lotsAvant);
    await p.waitForTimeout(4500);
    ok('Le bouton reprend « Créer un inventaire »', await texteInv() === 'Créer un inventaire');

    ok('Aucune fenêtre surgissante', await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    try {
      if (invId) { q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${invId}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${invId}'`); }
      nettoyer();
    } catch (x) { ok('Nettoyage', false, x.message); }
    ok('Jeu d\'essai et inventaire retirés', q("SELECT COUNT(*) FROM t_lot WHERE lg_LOT_ID LIKE 'E2EP29-%'") === '0' && (!invId || q(`SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${invId}'`) === '0'));
    if (b) { await b.close(); }
    fs.rmSync(dossier, { recursive: true, force: true });
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
