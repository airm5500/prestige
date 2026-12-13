/* DEMANDE DU 12/12 (ferke) : menu Emplacements, export des produits d'un emplacement en CSV ou en Excel, une ligne par
 * produit (repris par l'import de la mise en place de la réserve).
 *
 * Parcours à la souris : menu Emplacements, recherche de l'emplacement d'essai, clic sur l'icône CSV puis sur l'icône
 * Excel de sa ligne. Rapprochement fichier = base, ligne par ligne, et CSV = Excel :
 *  - seuls les produits actifs de l'emplacement (le produit désactivé n'y est pas) ;
 *  - colonnes ID, CIP (sans tabulation), Désignation, code et libellé de l'emplacement, stock rayon, stock réserve,
 *    prix de vente ; une désignation avec « ; » et des guillemets reste une seule cellule.
 * Jeu varié : stocks différents, réserve 0 / absente / positive, CIP avec tabulation, désignation piégée.
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ok, q, exec } = C;

const ZONE = 'ZZE2E-EMP-ZONE';
const ID = (k) => 'ZZAUDIT-EXE-' + k;
const IDS = [1, 2, 3, 4].map((k) => "'" + ID(k) + "'").join(',');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function retirer() {
  exec(`DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_zone_geographique WHERE lg_ZONE_GEO_ID = '${ZONE}';`);
}
function lireCsv(t) {
  const r = []; let l = [], v = '', g = false;
  t = t.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (g) { if (c === '"' && t[i + 1] === '"') { v += '"'; i++; } else if (c === '"') { g = false; } else { v += c; } }
    else if (c === '"') { g = true; } else if (c === ';') { l.push(v); v = ''; } else if (c === '\r' && t[i + 1] === '\n') { l.push(v); v = ''; r.push(l); l = []; i++; } else { v += c; }
  }
  if (v || l.length) { l.push(v); r.push(l); }
  return r;
}

(async () => {
  retirer();
  exec(`INSERT INTO t_zone_geographique (lg_ZONE_GEO_ID, str_LIBELLEE, str_CODE, dt_CREATED, dt_UPDATED, str_STATUT, lg_EMPLACEMENT_ID, bool_ACCOUNT)`
    + ` VALUES ('${ZONE}', 'ZZE2E RESERVE ESSAI', 'ZZEMP', NOW(), NOW(), 'enable', '1', 1);`);
  const modele = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  /* k, cip, nom, statut, rayon, reserve (null : pas de ligne), prix */
  const jeu = [[1, 'RZZEXE1', 'RV ZZAUDIT EXE 1', 'enable', 7, null, 1500], [2, 'RZZEXE2\\t', 'ZZAUDIT EXE 2 ; "PIEGE"', 'enable', 0, 0, 250],
    [3, 'ZZEXE3', 'ZZAUDIT EXE 3', 'enable', 12, 5, 990], [4, 'ZZEXE4', 'ZZAUDIT EXE 4 DESACTIVE', 'disable', 3, null, 100]];
  for (const [k, cip, nom, statut, rayon, reserve, prix] of jeu) {
    exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modele}';`
      + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${ID(k)}', int_CIP = '${cip}', int_EAN13 = NULL, str_NAME = '${nom.replace(/'/g, "''")}', str_DESCRIPTION = 'ZZAUDIT EXE',`
      + ` lg_FAMILLE_PARENT_ID = '${ID(k)}', str_STATUT = '${statut}', int_PRICE = ${prix}, lg_ZONE_GEO_ID = '${ZONE}';`
      + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
      + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modele}' AND lg_EMPLACEMENT_ID = '1' LIMIT 1;`
      + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${ID(k)}-S', lg_FAMILLE_ID = '${ID(k)}', int_NUMBER = ${rayon}, int_NUMBER_AVAILABLE = ${rayon}, str_STATUT = 'enable';`
      + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
      + (reserve === null ? '' : ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
        + ` VALUES ('${ID(k)}-R', '${ID(k)}', '2', '1', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${reserve});`));
  }
  /* base : produits actifs de la zone, tries par nom */
  const base = q(`SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, TRIM(REPLACE(f.int_CIP, CHAR(9), '')), f.str_NAME, z.str_CODE, z.str_LIBELLEE,`
    + ` (SELECT SUM(s.int_NUMBER_AVAILABLE) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'),`
    + ` IFNULL((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '1'), 0), f.int_PRICE)`
    + ` FROM t_famille f JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID WHERE f.lg_ZONE_GEO_ID = '${ZONE}' AND f.str_STATUT = 'enable' ORDER BY f.str_NAME`)
    .split('\n').filter(Boolean).map((l) => l.replace(/\r/g, ''));
  ok('Jeu d\'essai : 3 produits actifs dans l\'emplacement d\'essai (le désactivé exclu de la base attendue)', base.length === 3, JSON.stringify(base));

  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'export-emplacement-'));
  let s = null;
  try {
    s = await C.connecter(ENV_E2E.LOGIN);
    const p = s.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'zonegeographiquemanager', true); }, null, { timeout: 60000 });
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'zonegeographiquemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.getCmp('zonegeographiquegridID') && !Ext.getCmp('zonegeographiquegridID').getStore().isLoading(), null, { timeout: 30000 });
    await p.click('#rechecher-inputEl');
    await p.keyboard.type('ZZEMP');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => { const st = Ext.getCmp('zonegeographiquegridID').getStore(); return !st.isLoading() && st.findExact('lg_ZONE_GEO_ID', 'ZZE2E-EMP-ZONE') >= 0; }, null, { timeout: 30000 });
    await pause(500);
    const telecharger = async (icone) => {
      const sel = await p.evaluate(([z, i]) => { const g = Ext.getCmp('zonegeographiquegridID'), r = g.getStore().getAt(g.getStore().findExact('lg_ZONE_GEO_ID', z));
        const img = g.getView().getNode(r).querySelector('.' + i); img.id = img.id || 'zz-' + i; return img.id; }, [ZONE, icone]);
      const attente = p.waitForEvent('download', { timeout: 60000 });
      await p.click('#' + sel);
      const d = await attente;
      const f = path.join(dossier, d.suggestedFilename());
      await d.saveAs(f);
      return { f, nom: d.suggestedFilename() };
    };
    /* ergonomie : deux icones differentes (CSV, Excel), entieres dans leur cellule, chacune recoit le clic */
    const icones = await p.evaluate((z) => { const g = Ext.getCmp('zonegeographiquegridID'), r = g.getStore().getAt(g.getStore().findExact('lg_ZONE_GEO_ID', z));
      const tr = g.getView().getNode(r);
      return ['act-csv', 'act-excel'].map((c) => { const e = tr.querySelector('.' + c); if (!e) { return null; } const b = e.getBoundingClientRect(), td = e.closest('td').getBoundingClientRect();
        const dessus = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { image: getComputedStyle(e).backgroundImage.slice(0, 400), entiere: b.left >= td.left - 0.5 && b.right <= td.right + 0.5 && b.width >= 20, clic: dessus === e, bulle: e.getAttribute('data-qtip') }; }); }, ZONE);
    ok('Ergonomie (1280×600) : icônes CSV et Excel différentes, entières dans la cellule, chacune reçoit le clic, infobulle explicite',
      icones[0] && icones[1] && icones[0].image !== icones[1].image && icones.every((x) => x.entiere && x.clic) && /CSV/.test(icones[0].bulle) && /Excel/.test(icones[1].bulle), JSON.stringify(icones).slice(0, 600));
    const csv = await telecharger('act-csv');
    const lignesCsv = lireCsv(fs.readFileSync(csv.f, 'utf8'));
    ok('CSV : nom du fichier et en-tête', /^produits-emplacement-ZZEMP.*\.csv$/.test(csv.nom)
      && lignesCsv[0].join('|') === 'ID|CIP|Désignation|Code emplacement|Emplacement|Stock rayon|Stock réserve|Prix de vente', csv.nom + ' ' + JSON.stringify(lignesCsv[0]));
    const corpsCsv = lignesCsv.slice(1).filter((l) => l.length > 1).map((l) => l.join('|'));
    ok('CSV = base, ligne par ligne (produits actifs seulement, CIP sans tabulation, désignation piégée en une cellule)', JSON.stringify(corpsCsv) === JSON.stringify(base),
      JSON.stringify(corpsCsv) + ' / ' + JSON.stringify(base));
    const xl = await telecharger('act-excel');
    const py = 'import json,sys,openpyxl\nw=openpyxl.load_workbook(sys.argv[1])\nf=w.worksheets[0]\n'
      + 'print(json.dumps([[("" if c is None else (int(c) if isinstance(c,float) and c==int(c) else c)) for c in r] for r in f.iter_rows(values_only=True)],ensure_ascii=False,default=str))';
    const classeur = JSON.parse(execFileSync('python', ['-X', 'utf8', '-W', 'ignore', '-I', '-c', py, xl.f], { encoding: 'utf8' }));
    const i0 = classeur.findIndex((l) => l[0] === 'ID');
    const corpsXl = classeur.slice(i0 + 1).filter((l) => l[0]).map((l) => l.slice(0, 8).join('|'));
    ok('Excel : nom du fichier, et Excel = base = CSV, ligne par ligne', /^produits-emplacement-ZZEMP.*\.xlsx$/.test(xl.nom) && JSON.stringify(corpsXl) === JSON.stringify(base),
      xl.nom + ' ' + JSON.stringify(corpsXl));
    ok('Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (s) { await s.b.close().catch(() => {}); }
    retirer();
    ok('Nettoyage : emplacement et produits d\'essai retirés', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM t_zone_geographique WHERE lg_ZONE_GEO_ID = '${ZONE}'`) === '0');
    fs.rmSync(dossier, { recursive: true, force: true });
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
