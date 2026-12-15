/* PLAN DU 08/12, POINT 5 : LISTE RÉSERVE, voir les refus.
 *
 * Constat : « 33 refus (voir la colonne État) » ; les refus ne vivaient que dans l'écran (perdus au rechargement) et
 * aucun filtre ne les montrait. Décisions : les refus sont conservés en base, un filtre « Refusés » s'ajoute à
 * Tous / En réserve / Hors réserve…, les exports Excel et PDF suivent ce filtre. Un refus disparaît quand le produit
 * est enregistré sans refus.
 *
 * Jeu d'essai (retiré à la fin) : 4 produits clonés (CIP ZZLRF1 à ZZLRF4), stocks et VMJ différents :
 *   P1 en réserve 8 / 3 ; P2 hors réserve, VMJ 6 ; P3 en réserve 7 / 3 ; P4 hors réserve (témoin, jamais touché).
 * Parcours à la souris : menu Gestion des réserves, onglet LISTE RÉSERVE, recherche, saisies dans les cellules,
 * « Enregistrer » confirmé dans le bouton, filtre « Refusés », Excel, PDF.
 *  1. P1 seuil 20 (> capacité 8) et P2 coché avec capacité 3 / seuil 5 : refusés ; P3 capacité 9 : enregistré ;
 *  2. bilan en base : deux refus (motif, opérateur, date), P1 et P2 inchangés, P3 réglé, P4 intact, rien d'autre ;
 *  3. page rechargée : filtre « Refusés » = P1 et P2, motif dans la colonne État = base (rapprochement) ;
 *  4. Excel et PDF avec le filtre : les deux refus seulement, motif dans l'Excel, « Refusés » en tête ;
 *  5. P1 corrigé (seuil 2) : enregistré, son refus disparaît en base et du filtre ; P2 reste refusé ;
 *  6. ergonomie à 1280 × 600 : le bouton « Refusés » est visible et cliquable ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/stock/test-liste-reserve-refus-0812.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ok, q, exec } = C;
const { fichierEdition } = require('../support/editions');

const EMPL = '1';
const P = [
  { k: 1, prevu: 240, res: 1, cap: 8, seuil: 3 },
  { k: 2, prevu: 180, res: 0, cap: null, seuil: null },
  { k: 3, prevu: 90, res: 1, cap: 7, seuil: 3 },
  { k: 4, prevu: 60, res: 0, cap: null, seuil: null },
];
const ID = (k) => 'ZZAUDIT-LRF-' + k;
const IDS = P.map((x) => "'" + ID(x.k) + "'").join(',');
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const lireXlsx = (f) => JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `import json,sys,openpyxl
wb=openpyxl.load_workbook(sys.argv[1])
print(json.dumps({ws.title:[[c.value for c in r] for r in ws.iter_rows()] for ws in wb.worksheets},ensure_ascii=False,default=str))`, f], { encoding: 'utf8', maxBuffer: 1 << 28 }));
const texte = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
const tableExiste = () => q("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 't_liste_reserve_refus'") === '1';

function retirer() {
  exec((tableExiste() ? `DELETE FROM t_liste_reserve_refus WHERE lg_FAMILLE_ID IN (${IDS});` : '')
    + ` DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_prevision_produit WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS});`);
}
const base = () => Object.fromEntries(q(`SELECT f.lg_FAMILLE_ID, CONCAT_WS('|', COALESCE(f.bool_RESERVE, 0), IFNULL(f.int_SEUIL_RESERVE, 'N'), IFNULL(f.int_SEUIL_MINI_RAYON, 'N'),`
  + ` (SELECT COUNT(*) FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '${EMPL}'))`
  + ` FROM t_famille f WHERE f.lg_FAMILLE_ID IN (${IDS})`).split('\n').filter(Boolean).map((l) => l.replace(/\r/g, '').split('\t')));
/* refus en base : id -> motif|operateur|du jour */
const refusBase = () => (tableExiste() ? Object.fromEntries(q(`SELECT lg_FAMILLE_ID, CONCAT_WS('|', motif, lg_USER_ID, DATE(dt_CREATED) = CURDATE()) FROM t_liste_reserve_refus`
  + ` WHERE lg_EMPLACEMENT_ID = '${EMPL}' AND lg_FAMILLE_ID IN (${IDS})`).split('\n').filter(Boolean).map((l) => l.replace(/\r/g, '').split('\t'))) : {});

(async () => {
  retirer();
  const autresRefus = tableExiste() ? q(`SELECT COUNT(*) FROM t_liste_reserve_refus WHERE lg_FAMILLE_ID NOT IN (${IDS})`) : '0';
  const modeles = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_RESERVE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 4").split(/\r?\n/);
  P.forEach((x, i) => {
    exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modeles[i]}';`
      + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${ID(x.k)}', int_CIP = 'ZZLRF${x.k}', int_EAN13 = NULL, str_NAME = 'ZZAUDIT LRF ${x.k}', str_DESCRIPTION = 'ZZAUDIT LRF ${x.k} PRODUIT ESSAI',`
      + ` bool_RESERVE = ${x.res}, int_SEUIL_RESERVE = ${x.cap === null ? 'NULL' : x.cap}, int_SEUIL_MINI_RAYON = ${x.seuil === null ? 'NULL' : x.seuil}, lg_FAMILLE_PARENT_ID = '${ID(x.k)}';`
      + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
      + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modeles[i]}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
      + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${ID(x.k)}-S', lg_FAMILLE_ID = '${ID(x.k)}', int_NUMBER = ${12 + 5 * x.k}, int_NUMBER_AVAILABLE = ${12 + 5 * x.k};`
      + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
      + ` INSERT INTO t_prevision_produit (lg_FAMILLE_ID, lg_EMPLACEMENT_ID, methode, prevu_mois, dt_CALCUL) VALUES ('${ID(x.k)}', '${EMPL}', 'ESSAI', ${x.prevu}, NOW());`
      + (x.res ? ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
        + ` VALUES ('${ID(x.k)}-R', '${ID(x.k)}', '2', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', 0)` : ''));
  });
  const avant = base();
  const autresAvant = q(`SELECT CONCAT(COUNT(*), '|', SUM(COALESCE(bool_RESERVE, 0)), '|', SUM(COALESCE(int_SEUIL_RESERVE, 0)), '|', SUM(COALESCE(int_SEUIL_MINI_RAYON, 0))) FROM t_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  ok('Jeu d\'essai : 4 produits (2 en réserve, 2 hors réserve)', Object.keys(avant).length === 4 && avant[ID(1)] === '1|8|3|1' && avant[ID(2)] === '0|N|N|0', JSON.stringify(avant));

  const sess = await C.connecter();
  const { p, erreurs } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'liste-reserve-refus-'));
  const G = '#reservemanagerID #ongletListe';
  const charge = () => p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletListe'); return g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  const ouvrir = async () => {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').tab.getId()));
    await charge();
    await V.cliquer(p, G + ' #lrRecherche');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('ZZAUDIT LRF', { delay: 20 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    await charge();
  };
  const lignes = () => p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletListe');
    return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r); return { id: r.get('id'), d: r.data, cellules: tr ? Array.from(tr.querySelectorAll('td')).map((td) => td.innerText.trim()) : [] }; }); });
  const vueLR = async () => p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').getView().getEl().id);
  const saisirCellule = async (k, col, valeur) => {
    const td = p.locator('#' + await vueLR() + ' .x-grid-row').filter({ hasText: 'ZZLRF' + k }).first().locator('td').nth(col);
    /* plan du 15/12, point 1 : apres Entree dans la capacite, l'editeur du seuil s'ouvre et recouvre la cellule ;
       le clic tombe dans l'editeur, comme celui d'un utilisateur (force : pas d'attente d'une cellule decouverte) */
    await td.click({ force: true });
    await p.waitForTimeout(250);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(valeur));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(250);
  };
  const enregistrer = async () => {
    await V.cliquer(p, G + ' #lrEnregistrer');
    await p.waitForTimeout(600);
    await V.cliquer(p, G + ' #lrEnregistrer');
    await p.waitForFunction(() => /refus|enregistré|Échec/.test(Ext.getCmp('reservemanagerID').down('#ongletListe #lrEnregistrer').getText()), null, { timeout: 30000 });
    const t = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe #lrEnregistrer').getText());
    await charge();
    await p.waitForTimeout(500);
    return t;
  };
  const filtre = async (valeur) => {
    const sel = G + ' #lrEtat button[valeur=' + valeur + ']';
    const existe = await p.evaluate((s) => Ext.ComponentQuery.query(s).length > 0, sel);
    if (!existe) { return false; }
    await V.cliquer(p, sel);
    await p.waitForTimeout(300);
    await charge();
    return true;
  };
  const cellule = (l, n) => (l && l.cellules[n]) || '';
  try {
    await ouvrir();
    let L = await lignes();
    ok('Recherche « ZZAUDIT LRF » : les 4 produits d\'essai', L.length === 4, L.map((l) => l.id).join(','));

    /* ---- 1. deux refus, un enregistrement ---- */
    await saisirCellule(1, 10, 20);
    const caseP2 = p.locator('#' + await vueLR() + ' .x-grid-row').filter({ hasText: 'ZZLRF2' }).first().locator('.lr-case');
    await caseP2.click();
    await p.waitForTimeout(200);
    await saisirCellule(2, 9, 3);
    await saisirCellule(2, 10, 5);
    await saisirCellule(3, 9, 9);
    const t1 = await enregistrer();
    ok('1. Enregistrer : 1 produit enregistré, 2 refus', /1 produit\(s\) enregistré\(s\), 2 refus/.test(t1), t1);

    /* ---- 2. bilan en base ---- */
    const apres = base(), rb = refusBase();
    const attendu = { ...avant };
    attendu[ID(3)] = '1|9|3|1';
    ok('2. Bilan : P1 et P2 inchangés, P3 réglé à 9 / 3, P4 intact', JSON.stringify(apres) === JSON.stringify(attendu), JSON.stringify(apres));
    ok('2. Bilan : aucun autre produit modifié', q(`SELECT CONCAT(COUNT(*), '|', SUM(COALESCE(bool_RESERVE, 0)), '|', SUM(COALESCE(int_SEUIL_RESERVE, 0)), '|', SUM(COALESCE(int_SEUIL_MINI_RAYON, 0))) FROM t_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresAvant);
    ok('2. Les deux refus sont conservés en base (motif, opérateur, date du jour), rien pour P3 et P4', Object.keys(rb).sort().join() === [ID(1), ID(2)].join()
      && /Le seuil mini rayon \(20\) dépasse la capacité maxi rayon \(8\)/.test(rb[ID(1)]) && /\(5\).*\(3\)/.test(rb[ID(2)] || '')
      && Object.values(rb).every((v) => v.endsWith('|' + USER + '|1')), JSON.stringify(rb));

    /* ---- 3. page rechargée, filtre « Refusés » ---- */
    await p.reload();
    await ouvrir();
    const bouton = await p.evaluate((s) => { const b = Ext.ComponentQuery.query(s)[0]; if (!b || !b.getEl()) { return null; }
      const r = b.getEl().dom.getBoundingClientRect(), d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { texte: b.getText ? b.getText() : '', visible: r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, cliquable: !!d && b.getEl().dom.contains(d) }; }, G + ' #lrEtat button[valeur=REFUSES]');
    ok('3. Bouton « Refusés » parmi les filtres, visible et cliquable à 1280 × 600', bouton && /Refusés/.test(bouton.texte) && bouton.visible && bouton.cliquable, JSON.stringify(bouton));
    const filtreOk = await filtre('REFUSES');
    L = await lignes();
    const etats = Object.fromEntries(L.map((l) => [l.id, cellule(l, 11)]));
    ok('3. Filtre « Refusés » après rechargement : P1 et P2 seulement', filtreOk && L.map((l) => l.id).sort().join() === [ID(1), ID(2)].join(), JSON.stringify(etats));
    ok('3. Rapprochement : motif de la colonne État = motif en base, ligne par ligne', filtreOk && [ID(1), ID(2)].every((id) => rb[id] && etats[id] && etats[id].includes(rb[id].split('|')[0])), JSON.stringify(etats) + ' / ' + JSON.stringify(rb));

    /* ---- 4. Excel et PDF avec le filtre ---- */
    if (filtreOk) {
      const tele = p.waitForEvent('download', { timeout: 60000 });
      await V.cliquer(p, G + ' #lrExcel');
      const dl = await tele;
      const fichier = path.join(dossier, dl.suggestedFilename());
      await dl.saveAs(fichier);
      const X = lireXlsx(fichier)['Liste réserve'];
      const iRefus = X[3].indexOf('Refus');
      const lx = X.slice(4).map((l) => l[0] + '|' + (iRefus >= 0 ? l[iRefus] : '')).sort();
      const lb = [ID(1), ID(2)].map((id) => 'ZZLRF' + id.slice(-1) + '|' + (rb[id] || '').split('|')[0]).sort();
      ok('4. Excel avec le filtre : les deux refus seulement, motif dans la colonne « Refus », « Refusés » en tête', JSON.stringify(lx) === JSON.stringify(lb) && /Refusés/.test(X[1][0]), JSON.stringify(lx) + ' / ' + JSON.stringify(lb) + ' / ' + X[1][0]);
      const rep = p.waitForResponse((r) => /reserve\/liste\/pdf/.test(r.url()), { timeout: 180000 });
      const pop = p.waitForEvent('popup', { timeout: 180000 }).catch(() => null);
      await V.cliquer(p, G + ' #lrPdf');
      const o = await (await rep).json();
      const w = await pop;
      if (w) { await w.close().catch(() => {}); }
      const octets = Buffer.from(await p.evaluate(async (u) => Array.from(new Uint8Array(await (await fetch(u)).arrayBuffer())), o.url));
      let f = path.join(dossier, 'liste.pdf');
      if (octets.slice(0, 4).toString() === '%PDF') { fs.writeFileSync(f, octets); } else { f = fichierEdition(o.url); }
      const t = texte(f);
      ok('4. PDF avec le filtre : les deux refus seulement, « Refusés » en tête', o.lignes === 2 && /ZZLRF1/.test(t) && /ZZLRF2/.test(t) && !/ZZLRF3|ZZLRF4/.test(t) && /Refusés/.test(t), o.lignes + ' | ' + t.slice(0, 400));
    } else {
      ok('4. Excel et PDF avec le filtre « Refusés »', false, 'filtre absent');
    }

    /* ---- 5. P1 corrige ---- */
    await saisirCellule(1, 10, 2);
    const t5 = await enregistrer();
    const rb5 = refusBase();
    ok('5. P1 corrigé (seuil 2) : enregistré, son refus disparaît en base ; P2 reste refusé', /1 produit\(s\) enregistré\(s\)/.test(t5) && base()[ID(1)] === '1|8|2|1'
      && Object.keys(rb5).join() === ID(2), t5 + ' ' + JSON.stringify(rb5));
    if (filtreOk) {
      await filtre('TOUS');
      await filtre('REFUSES');
      L = await lignes();
      ok('5. Filtre « Refusés » relu : P2 seulement', L.map((l) => l.id).join() === ID(2), L.map((l) => l.id).join());
    }
    ok('Bilan : aucun refus écrit pour un autre produit', (tableExiste() ? q(`SELECT COUNT(*) FROM t_liste_reserve_refus WHERE lg_FAMILLE_ID NOT IN (${IDS})`) : '0') === autresRefus);
    ok('6. Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    retirer();
    ok('Nettoyage : produits d\'essai et leurs refus retirés', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0' && Object.keys(refusBase()).length === 0);
    fs.rmSync(dossier, { recursive: true, force: true });
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
