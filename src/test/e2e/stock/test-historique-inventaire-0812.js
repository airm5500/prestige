/* PLAN DU 08/12, POINT 1 : « j'ai fait un inventaire, je ne vois pas dans la liste » ; « mettre les valeurs changées
 * en gras ». Décisions : pas de reprise des inventaires passés ; rien d'écrit pendant la clôture (écriture différée,
 * après) ; ligne = stock théorique → compté, écart, n° d'inventaire ; gras sur avant ET après.
 *
 * Jeu d'essai (marque E2EINV, retiré à la fin) : six fiches copiées d'une vraie fiche, avec leur propre CIP.
 *  Inventaire rayon E2EINV-R : F1 10 → 13 (+3), F2 8 → 6 (-2), F3 5 → 5 (aucun écart), F4 0 → 4 (depuis zéro),
 *                              F5 1 200 → 970 (-230, milliers), F6 7 → 9 NON retenue (bool_INVENTAIRE = 0).
 *  Inventaire réserve E2EINV-S : F1 4 → 6 (+2), F2 3 → 0 (-3).
 * Parcours (1280×600, clics) : « Travaux d'Inventaire », icône « Ouvrir l'inventaire », « Cloturer l'inventaire »,
 * confirmation, récapitulatif, OK ; puis la réserve ; puis « Fiche Article », recherche du CIP, icône « Historique ».
 * Contrôles :
 *  - la clôture répond comme avant (stocks posés, en-tête clôturé), dans le même délai plafond ;
 *  - après la clôture, exactement 7 lignes de journal (une par ligne retenue), aucune pour F6, ni pour une autre fiche ;
 *  - rapprochement base (t_inventaire_famille) = journal = écran = Excel = PDF, ligne par ligne : action « Inventaire »,
 *    description (rayon / réserve, n°, nom, écart signé), champ « Stock rayon » / « Stock réserve » théorique → compté ;
 *  - F1 et F2 : deux lignes, la réserve (plus récente) d'abord ; F6 : aucune ligne d'inventaire ;
 *  - gras : avant et après en gras, libellé du champ sans gras ; ergonomie : détail lisible sans défilement horizontal ;
 *  - bilan : stocks après clôture = comptés ; journal +7 exactement ; données d'essai retirées.
 * Lancement seul : node src/test/e2e/stock/test-historique-inventaire-0812.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').replace(/\n$/, '');
const PLAFOND_MS = 15000;

const TYPES = (() => {
  const src = fs.readFileSync(path.join(__dirname, '../../../main/java/dal/enumeration/TypeLog.java'), 'utf8');
  const corps = src.slice(src.indexOf('{') + 1);
  return [...corps.matchAll(/\b([A-Z][A-Z0-9_]+)\s*\(/g)].map((m) => m[1]);
})();
const T_INV = TYPES.indexOf('IVENTAIRE');

const M = 'E2EINV';
const INV_R = M + '-R', INV_S = M + '-S';
const NOM_R = 'E2E historique rayon', NOM_S = 'E2E historique reserve';
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND IFNULL(f.bool_DECONDITIONNE_EXIST, 0) = 0
  AND (f.lg_FAMILLE_PARENT_ID IS NULL OR f.lg_FAMILLE_PARENT_ID = '') AND f.int_PRICE > 0 AND f.lg_FAMILLEARTICLE_ID IS NOT NULL
  AND f.lg_ZONE_GEO_ID IS NOT NULL AND f.lg_CODE_TVA_ID IS NOT NULL AND f.lg_GROSSISTE_ID IS NOT NULL
  AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  AND EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable')
  ORDER BY f.dt_UPDATED DESC LIMIT 1`);
function cipLibre(prefixe, n, pris) {
  for (let i = 0; i < 400; i++) {
    let c = prefixe;
    while (c.length < n) { c += Math.floor(Math.random() * 10); }
    if (!pris.includes(c) && q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP = '${c}' OR int_EAN13 = '${c}') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE = '${c}') + (SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = '${c}')`) === '0') { return c; }
  }
  throw new Error('aucun code libre');
}
/* [cle, theorique rayon, compte rayon, retenue, theorique reserve, compte reserve] */
const JEU = [['1', 10, 13, 1, 4, 6], ['2', 8, 6, 1, 3, 0], ['3', 5, 5, 1, null, null], ['4', 0, 4, 1, null, null], ['5', 1200, 970, 1, null, null], ['6', 7, 9, 0, null, null]];
const pris = [];
const FICHES = JEU.map(([k, tr, cr, ret, ts, cs]) => { const cip = cipLibre('93', 7, pris); pris.push(cip); return { k, id: M + '-' + k, cip, nom: 'E2E HISTO INVENTAIRE ' + k, tr, cr, ret, ts, cs }; });
const TABLES = q(`SELECT GROUP_CONCAT(c.TABLE_NAME) FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
  WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID'`).split(',').filter((t) => t && t !== 't_famille');
const cle = (t) => q(`SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND CONSTRAINT_NAME = 'PRIMARY'`);
const milliers = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const ecart = (a, b) => (b === a ? 'aucun écart' : 'écart ' + (b > a ? '+' : '-') + milliers(Math.abs(b - a)));
const descr = (reserve, a, b) => 'Inventaire ' + (reserve ? 'réserve' : 'rayon') + ' n° ' + (reserve ? INV_S : INV_R) + ' « ' + (reserve ? NOM_S : NOM_R) + ' » : ' + ecart(a, b);
const champ = (reserve, a, b) => (reserve ? 'Stock réserve' : 'Stock rayon') + ' : ' + milliers(a) + ' → ' + milliers(b);

function nettoyer() {
  q(`SET FOREIGN_KEY_CHECKS = 0;
     DELETE FROM t_event_log WHERE str_MODULE_CONCERN IN ('${INV_R}', '${INV_S}') OR str_TYPE_LOG LIKE '${M}-%' OR str_TYPE_LOG IN (${FICHES.map((f) => `'${f.cip}'`).join(', ')});
     ${TABLES.map((t) => `DELETE FROM ${t} WHERE lg_FAMILLE_ID LIKE '${M}-%';`).join('\n')}
     DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN ('${INV_R}', '${INV_S}');
     DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID IN ('${INV_R}', '${INV_S}');
     DELETE FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}-%';
     SET FOREIGN_KEY_CHECKS = 1;`);
}
const restes = () => q(`SELECT CONCAT((SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}-%'), '/', ${TABLES.map((x) => `(SELECT COUNT(*) FROM ${x} WHERE lg_FAMILLE_ID LIKE '${M}-%')`).join(' + ')}, '/',
  (SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID IN ('${INV_R}', '${INV_S}')), '/',
  (SELECT COUNT(*) FROM t_event_log WHERE str_MODULE_CONCERN IN ('${INV_R}', '${INV_S}') OR str_TYPE_LOG LIKE '${M}-%'))`);

function installer() {
  nettoyer();
  let s = 'SET FOREIGN_KEY_CHECKS = 0;\n';
  for (const f of FICHES) {
    s += `DROP TEMPORARY TABLE IF EXISTS e2e_f; CREATE TEMPORARY TABLE e2e_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';
      UPDATE e2e_f SET lg_FAMILLE_ID = '${f.id}', int_CIP = '${f.cip}', int_EAN13 = NULL, str_NAME = '${f.nom}', str_DESCRIPTION = '${f.nom}',
        str_STATUT = 'enable', dt_CREATED = NOW() - INTERVAL 90 DAY, dt_UPDATED = NOW(), bool_DECONDITIONNE_EXIST = 0, bool_RESERVE = ${f.ts === null ? 0 : 1};
      INSERT INTO t_famille SELECT * FROM e2e_f;\n`;
    for (const t of ['t_famille_stock', 't_famille_grossiste', 't_famille_zonegeo']) {
      const k = cle(t);
      s += `DROP TEMPORARY TABLE IF EXISTS e2e_t; CREATE TEMPORARY TABLE e2e_t AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID = '${MODELE}'${t === 't_famille_stock' ? " AND lg_EMPLACEMENT_ID = '1' LIMIT 1" : ''};
        UPDATE e2e_t SET ${k} = CONCAT('${f.id}-', RIGHT(${k}, 20)), lg_FAMILLE_ID = '${f.id}'${t === 't_famille_grossiste' ? `, str_CODE_ARTICLE = '${f.cip}'` : ''};
        INSERT INTO ${t} SELECT * FROM e2e_t;\n`;
    }
    s += `UPDATE t_famille_stock SET int_NUMBER = ${f.tr}, int_NUMBER_AVAILABLE = ${f.tr} WHERE lg_FAMILLE_ID = '${f.id}';
      INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)
        VALUES ('${f.id}-T1', '${f.id}', '1', '1', '', '', NOW(), NOW(), 'enable', ${f.tr})${f.ts === null ? '' : `, ('${f.id}-T2', '${f.id}', '2', '1', '', '', NOW(), NOW(), 'enable', ${f.ts})`};\n`;
  }
  s += `INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID) VALUES
      ('${INV_R}', '${NOM_R}', '${NOM_R}', 'emplacement', 'enable', NOW(), NOW(), '${USER}', '1'),
      ('${INV_S}', '${NOM_S}', '${NOM_S}', 'reserve', 'enable', NOW() - INTERVAL 1 MINUTE, NOW(), '${USER}', '1');\n`;
  for (const f of FICHES) {
    s += `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
      SELECT '${INV_R}', '${f.id}', ${f.cr}, ${f.tr}, 'enable', NOW(), NOW(), ${f.ret}, '', lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f.id}';\n`;
    if (f.ts !== null) {
      s += `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
        SELECT '${INV_S}', '${f.id}', ${f.cs}, ${f.ts}, 'enable', NOW(), NOW(), 1, '', lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f.id}';\n`;
    }
  }
  q(s + 'SET FOREIGN_KEY_CHECKS = 1;');
}

/* lignes de la fenetre d'historique, telles qu'affichees */
const lignesEcran = (p) => p.evaluate(() => {
  const w = Ext.ComponentQuery.query('#historiqueFicheFenetre')[0];
  return Array.from(w.down('#historiqueFiche').getEl().dom.querySelectorAll('.x-grid-row')).map((r) => {
    const c = Array.from(r.querySelectorAll('td'));
    const t = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
    const quoi = c[3].querySelector('.histo-quoi');
    const champs = Array.from(c[3].querySelectorAll('.histo-champ'));
    const gras = (e) => (e ? Number(getComputedStyle(e).fontWeight) >= 600 : false);
    const cellule = c[3].querySelector('.x-grid-cell-inner');
    return { le: t(c[0]), action: t(c[1]), par: t(c[2]), quoi: t(quoi), champs: champs.map(t), fiche: t(c[4]),
      avant: champs.map((d) => t(d.querySelector('.histo-avant'))), apres: champs.map((d) => t(d.querySelector('.histo-apres'))),
      grasValeurs: champs.every((d) => gras(d.querySelector('.histo-avant')) && gras(d.querySelector('.histo-apres'))),
      libelleNormal: champs.every((d) => Number(getComputedStyle(d).fontWeight) < 600),
      deborde: cellule ? cellule.scrollWidth > cellule.clientWidth + 1 : false,
      detail: champs.length ? (quoi ? [t(quoi)] : []).concat(champs.map(t)).join(' ; ') : t(c[3]) };
  });
});
const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let etape = '';
(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  const dossier = fs.mkdtempSync(path.join(ENV_E2E.TMP || os.tmpdir(), 'historique-inventaire-'));
  try {
    ok('Jeu d\'essai : type IVENTAIRE connu, utilisateur et fiche modèle', T_INV >= 0 && USER && MODELE, [T_INV, USER, MODELE].join(' / '));
    installer();
    const lignesBase = q(`SELECT CONCAT_WS('|', lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER_INIT, int_NUMBER, bool_INVENTAIRE) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN ('${INV_R}', '${INV_S}') ORDER BY lg_INVENTAIRE_ID, lg_FAMILLE_ID`).split('\n');
    ok('Jeu d\'essai : 6 fiches, inventaire rayon de 6 lignes (une non retenue), inventaire réserve de 2 lignes', lignesBase.length === 8
      && q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}-%'`) === '6', lignesBase.join(', '));
    const journal0 = Number(q(`SELECT COUNT(*) FROM t_event_log WHERE typeLog = ${T_INV}`));

    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* 1. clotures par l'ecran */
    const cloturer = async (inv) => {
      etape = 'cloture ' + inv;
      await ouvrirMenu(p, 'GESTION DU STOCK', "Travaux d'Inventaire");
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('inventaire')[0]; return g && g.getStore().getCount() > 0 && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      await p.waitForTimeout(800);
      const icone = await p.evaluate((id) => {
        const g = Ext.ComponentQuery.query('inventaire')[0], i = g.getStore().findBy((r) => r.get('lg_INVENTAIRE_ID') === id);
        if (i < 0) { return null; }
        const row = g.getView().getNode(i), img = [...row.querySelectorAll('.x-action-col-icon')].find((x) => /Ouvrir l/.test(x.getAttribute('data-qtip') || ''));
        if (img && !img.id) { img.id = 'e2e-ouvrir-' + id; }
        return img ? img.id : null;
      }, inv);
      if (!icone) { throw new Error('inventaire ' + inv + ' absent de la liste'); }
      await p.click('#' + icone);
      await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('editinventaireManager')[0]; return c && c.rendered && Ext.ComponentQuery.query('editinventaireManager button').some((x) => /clotur/i.test(x.text || '') && x.isVisible(true)); }, null, { timeout: 60000 });
      await p.waitForTimeout(1000);
      const btn = await p.evaluate(() => Ext.ComponentQuery.query('editinventaireManager button').filter((x) => /clotur/i.test(x.text || '') && x.isVisible(true))[0].id);
      await p.click('#' + btn);
      await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 5000 });
      const t0 = Date.now();
      await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.yes.id));
      await p.waitForFunction(() => { const r = Ext.ComponentQuery.query('window#recapCloture')[0]; return r && r.isVisible(); }, null, { timeout: 60000 });
      const duree = Date.now() - t0;
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('window#recapCloture #okRecapCloture')[0].id));
      await p.waitForTimeout(1500);
      return duree;
    };
    const dR = await cloturer(INV_R);
    ok('1. Clôture rayon par l\'écran : récapitulatif affiché en moins de ' + PLAFOND_MS / 1000 + ' s, en-tête clôturé', dR < PLAFOND_MS && q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${INV_R}'`) === 'is_Closed', dR + ' ms');
    const dS = await cloturer(INV_S);
    ok('1. Clôture réserve par l\'écran : récapitulatif en moins de ' + PLAFOND_MS / 1000 + ' s, en-tête clôturé', dS < PLAFOND_MS && q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${INV_S}'`) === 'is_Closed', dS + ' ms');
    const stocks = q(`SELECT GROUP_CONCAT(CONCAT_WS(':', f.lg_FAMILLE_ID, s.int_NUMBER_AVAILABLE, IFNULL(t2.int_NUMBER, '-')) ORDER BY f.lg_FAMILLE_ID) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID
      LEFT JOIN t_type_stock_famille t2 ON t2.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t2.lg_TYPE_STOCK_ID = '2' WHERE f.lg_FAMILLE_ID LIKE '${M}-%'`);
    const stocksAttendus = FICHES.map((f) => f.id + ':' + (f.ret ? f.cr : f.tr) + ':' + (f.ts === null ? '-' : f.cs)).join(',');
    ok('1. Clôture inchangée : stock rayon = compté (sauf ligne non retenue), stock réserve = compté', stocks === stocksAttendus, stocks + ' / ' + stocksAttendus);

    /* 2. journal ecrit apres la cloture */
    etape = 'journal';
    let n = 0;
    for (let i = 0; i < 60 && n < 7; i++) { n = Number(q(`SELECT COUNT(*) FROM t_event_log WHERE str_MODULE_CONCERN IN ('${INV_R}', '${INV_S}')`)); if (n < 7) { await p.waitForTimeout(500); } }
    const journal = q(`SELECT CONCAT_WS('|', str_MODULE_CONCERN, str_TYPE_LOG, typeLog, lg_USER_ID, str_DESCRIPTION, REPLACE(str_DETAIL, '\n', '¶')) FROM t_event_log WHERE str_MODULE_CONCERN IN ('${INV_R}', '${INV_S}') ORDER BY str_MODULE_CONCERN, str_TYPE_LOG`).split('\n').filter(Boolean);
    const attenduJournal = [];
    for (const f of FICHES) { if (f.ret) { attenduJournal.push([INV_R, f.id, T_INV, USER, descr(false, f.tr, f.cr), (f.tr === f.cr ? '' : '') + 'Stock rayon : avant ' + milliers(f.tr) + ' → après ' + milliers(f.cr)].join('|')); } }
    for (const f of FICHES) { if (f.ts !== null) { attenduJournal.push([INV_S, f.id, T_INV, USER, descr(true, f.ts, f.cs), 'Stock réserve : avant ' + milliers(f.ts) + ' → après ' + milliers(f.cs)].join('|')); } }
    ok('2. Après la clôture : 7 lignes de journal (une par ligne retenue), rapprochement base = journal ligne par ligne', memes(journal, attenduJournal), JSON.stringify(journal) + ' // ' + JSON.stringify(attenduJournal));
    ok('2. Bilan : journal « Inventaire » +7 exactement, rien pour F6 (ligne non retenue)', Number(q(`SELECT COUNT(*) FROM t_event_log WHERE typeLog = ${T_INV}`)) === journal0 + 7
      && q(`SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = '${M}-6'`) === '0', journal0 + ' → ' + q(`SELECT COUNT(*) FROM t_event_log WHERE typeLog = ${T_INV}`));

    /* 3. historique de chaque fiche, a l'ecran */
    etape = 'fiche article';
    await ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager')[0] && Ext.ComponentQuery.query('famillemanager')[0].rendered, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    const historique = async (f) => {
      etape = 'historique ' + f.k;
      const champRech = p.locator('input[placeholder="Recherche"]').filter({ visible: true }).first();
      await champRech.click(); await p.keyboard.press('Control+A'); await p.keyboard.type(f.cip); await p.keyboard.press('Enter');
      await p.waitForFunction((c) => { const s = Ext.ComponentQuery.query('famillemanager')[0].getStore(); return !s.isLoading() && s.getCount() > 0 && s.getAt(0).get('int_CIP') === c; }, f.cip, { timeout: 60000 });
      await p.waitForTimeout(600);
      await p.locator('.x-grid-row:visible').filter({ hasText: f.cip }).first().locator('.fa-action-historique').first().click();
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#historiqueFicheFenetre')[0]; return w && w.isVisible() && !w.down('#historiqueFiche').getStore().isLoading() && w.down('#historiqueFiche').getStore().getCount() > 0; }, null, { timeout: 30000 });
      await p.waitForTimeout(500);
      return lignesEcran(p);
    };
    const fermer = async () => {
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !Ext.ComponentQuery.query('#historiqueFicheFenetre').some((w) => w.isVisible()), null, { timeout: 10000 });
    };
    const ecrans = {};
    for (const f of FICHES) {
      const l = await historique(f);
      ecrans[f.k] = l;
      const inv = l.filter((x) => x.action === 'Inventaire');
      const att = [];
      if (f.ts !== null) { att.push({ quoi: descr(true, f.ts, f.cs), champs: [champ(true, f.ts, f.cs)], avant: [milliers(f.ts)], apres: [milliers(f.cs)] }); }
      if (f.ret) { att.push({ quoi: descr(false, f.tr, f.cr), champs: [champ(false, f.tr, f.cr)], avant: [milliers(f.tr)], apres: [milliers(f.cr)] }); }
      const vu = inv.map((x) => ({ quoi: x.quoi, champs: x.champs, avant: x.avant, apres: x.apres }));
      ok('3. F' + f.k + ' : ' + att.length + ' ligne(s) « Inventaire » à l\'écran = base, ' + (att.length > 1 ? 'la réserve (plus récente) d\'abord' : 'théorique → compté, écart, n°'), memes(vu, att), JSON.stringify(vu));
      if (inv.length) {
        ok('3. F' + f.k + ' : avant et après en gras, libellé du champ sans gras ; détail lisible sans défilement', inv.every((x) => x.grasValeurs && x.libelleNormal && !x.deborde), JSON.stringify(inv.map((x) => [x.grasValeurs, x.libelleNormal, x.deborde])));
        ok('3. F' + f.k + ' : auteur = l\'utilisateur qui a clôturé ; ligne de « cette fiche »', inv.every((x) => x.par && x.par !== 'inconnu' && x.fiche === 'cette fiche'), JSON.stringify(inv.map((x) => [x.par, x.fiche])));
      }
      await fermer();
    }

    /* 4. exports de F1, fenetre rouverte : Excel et PDF = ecran */
    etape = 'excel';
    const f1 = FICHES[0];
    const l1 = await historique(f1);
    const dl = p.waitForEvent('download', { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('#historiqueFicheFenetre #btnExcelHistorique')[0].getId()));
    const fx = path.join(dossier, 'historique.xlsx');
    await (await dl).saveAs(fx);
    const lu = JSON.parse(execFileSync('python', ['-I', '-X', 'utf8', '-c', [
      'import json,sys,openpyxl', 'ws=openpyxl.load_workbook(sys.argv[1]).active', 'rows=list(ws.iter_rows(values_only=True))',
      'i=[k for k,r in enumerate(rows) if r and r[0]=="Date"][0]',
      'out=[[c.strftime("%d/%m/%Y %H:%M") if hasattr(c,"strftime") else ("" if c is None else str(c)) for c in r[:5]] for r in rows[i+1:] if r and r[0] is not None and not str(r[0]).startswith("Aucune")]',
      'print(json.dumps(out,ensure_ascii=False))'].join('\n'), fx], { encoding: 'utf8' }));
    const ecranCellules = l1.map((x) => [x.le, x.action, x.par, x.detail, x.fiche]);
    ok('4. Rapprochement Excel = écran, cellule par cellule (description et champ de l\'inventaire compris)', memes(lu, ecranCellules), JSON.stringify(lu) + ' // ' + JSON.stringify(ecranCellules));
    etape = 'pdf';
    const pop = p.waitForEvent('popup', { timeout: 20000 }); pop.catch(() => {});
    const t1 = Date.now();
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('#historiqueFicheFenetre #btnImprimerHistorique')[0].getId()));
    const fenPdf = await pop;
    const urlPdf = fenPdf.url();
    await fenPdf.close().catch(() => {});
    const pdf = await p.evaluate(async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return btoa(s); }, urlPdf);
    const dureePdf = Date.now() - t1;
    const fp = path.join(dossier, 'historique.pdf');
    fs.writeFileSync(fp, Buffer.from(pdf, 'base64'));
    const texte = execFileSync('pdftotext', ['-raw', '-enc', 'UTF-8', fp, '-'], { encoding: 'utf8' }).replace(/\s+/g, '');
    const sansBlanc = (s) => s.replace(/\s+/g, '');
    ok('4. Rapprochement PDF = écran : les deux inventaires de F1 (description et champ), en moins de ' + PLAFOND_MS / 1000 + ' s',
      dureePdf < PLAFOND_MS && l1.filter((x) => x.action === 'Inventaire').every((x) => texte.indexOf(sansBlanc(x.quoi)) >= 0 && x.champs.every((c) => texte.indexOf(sansBlanc(c)) >= 0)), dureePdf + ' ms');
    await fermer();
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
    await ctx.close();
  } catch (e) {
    ok('Parcours sans exception', false, etape + ' : ' + e.message);
  } finally {
    nettoyer();
    ok('Bilan : données d\'essai retirées (fiches, tables liées, inventaires, journal)', /^0\/0\/0\/0$/.test(restes()), restes());
    await b.close();
    const n = res.filter((r) => r.c).length;
    console.log(n + '/' + res.length + (n === res.length ? ' OK' : ' ECHEC'));
    process.exit(n === res.length ? 0 : 1);
  }
})();
