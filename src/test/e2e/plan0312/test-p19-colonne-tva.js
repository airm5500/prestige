/* PLAN DU 03/12, POINT 19 : fiche article, colonne « TVA » (la valeur, par exemple 18) dans la liste des articles.
 *
 * Jeu d'essai (marque ZZE2E) : quatre produits, TVA 18, 0, 9 et sans TVA, stock de quantité différente.
 * Parcours par l'écran : menu « Fiche Article », recherche tapée puis Entrée.
 * Rapprochement : la cellule affichée de la colonne TVA = t_code_tva.int_VALUE du produit en base, ligne par ligne,
 * pour le jeu d'essai et pour deux pages entières de la liste sans filtre.
 * Ergonomie : 1280×600, 1366×768, 1920×1080 : en-tête « TVA » visible et lisible, molette jusqu'à la dernière ligne,
 * page suivante / précédente, boutons du bas visibles et non recouverts. Aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/plan0312/test-p19-colonne-tva.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV = require('../outils/poste');
const { connexion, cliquer } = require('../outils/vues');
const { ouvrirParMenu, visibiliteDans, moletteJusquAuBout } = require('./commun');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV.MARIADB, '--default-character-set=utf8mb4', ENV.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const t = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const PID = String(process.pid).slice(-5).padStart(5, '0');
const NOM = 'ZZE2E TVA ' + PID;
const P = [['T18', '2', 7], ['T0', '1', 0], ['T9', '3', 25], ['TNUL', null, 3]];
const id = (k) => 'ZZE2E-TVA-' + PID + '-' + k;
const liste = P.map((x) => t(id(x[0]))).join(',');
const GRILLE = 'famillemanager';

function nettoyer() {
  sql("DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (" + liste + "); DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (" + liste + ");"
    + "DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (" + liste + "); DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (" + liste + ");");
}
function poser() {
  const empl = sql("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = " + t(ENV.LOGIN));
  const modele = sql("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = " + t(empl)
    + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  let s = "CREATE TEMPORARY TABLE zz_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = " + t(modele) + ";";
  P.forEach(([k, tva, stock], i) => {
    s += "UPDATE zz_f SET lg_FAMILLE_ID = " + t(id(k)) + ", int_CIP = " + t('97' + PID + i) + ", int_EAN13 = NULL, str_NAME = " + t(NOM + ' ' + k) + ", str_DESCRIPTION = " + t(NOM + ' ' + k)
      + ", lg_CODE_TVA_ID = " + (tva ? t(tva) : 'NULL') + ", str_STATUT = 'enable', bool_DECONDITIONNE = 0, lg_FAMILLE_PARENT_ID = '', int_PRICE = " + (1500 + i * 250) + ";"
      + "INSERT INTO t_famille SELECT * FROM zz_f;"
      + "INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, lg_EMPLACEMENT_ID, str_STATUT, dt_UPDATED) VALUES ("
      + t(id(k) + '-S') + ", " + t(id(k)) + ", " + stock + ", " + stock + ", " + t(empl) + ", 'enable', NOW());";
    /* l'ecran ne liste que les articles qui ont au moins une fiche chez un grossiste */
    s += "INSERT INTO t_famille_grossiste (lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, str_CODE_ARTICLE, int_PRICE, int_PAF, str_STATUT, dt_CREATED, dt_UPDATED) SELECT "
      + t(id(k) + '-FG') + ", " + t(id(k)) + ", lg_GROSSISTE_ID, " + t('97' + PID + i) + ", 1000, 700, 'enable', NOW(), NOW() FROM t_famille WHERE lg_FAMILLE_ID = " + t(modele) + ";";
  });
  sql(s);
}
const tvaEnBase = (ids) => {
  if (!ids.length) { return {}; }
  const o = {};
  sql("SELECT f.lg_FAMILLE_ID, IFNULL(c.int_VALUE, '~') FROM t_famille f LEFT JOIN t_code_tva c ON c.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID WHERE f.lg_FAMILLE_ID IN (" + ids.map(t).join(',') + ")")
    .split('\n').filter(Boolean).forEach((l) => { const [a, b] = l.split('\t'); o[a] = b === '~' ? '' : b; });
  return o;
};

/* cellules affichees de la colonne TVA, page courante */
const cellules = (p) => p.evaluate((q) => {
  const g = Ext.ComponentQuery.query(q)[0], col = g.down('#colonneTva'), v = g.getView();
  return g.getStore().getRange().map((r, i) => { const n = v.getNode(i); /* cellule de la colonne : classe propre a la colonne (ExtJS 4.2 : x-grid-cell-<id> ou x-grid-cell-headerId-<id>) */
    const c = n && n.querySelector(['.x-grid-cell-' + col.id, '.x-grid-cell-headerId-' + col.id, '.x-grid-cell-' + col.getItemId()].join(', '));
    return { id: r.get('lg_FAMILLE_ID'), nom: r.get('str_NAME'), texte: c ? c.textContent.replace(/ /g, ' ').trim() : '(absente)' }; });
}, GRILLE);
async function attendre(p) {
  await p.waitForFunction((q) => { const g = Ext.ComponentQuery.query(q)[0]; return g && !g.getStore().isLoading(); }, GRILLE, { timeout: 120000 });
  await p.waitForTimeout(400);
}
async function rechercher(p, texte) {
  const idc = await p.evaluate((q) => Ext.ComponentQuery.query(q)[0].fmField('rechecher').inputEl.dom.id, GRILLE);
  await p.click('#' + idc);
  await p.keyboard.press('Control+A');
  if (texte) { await p.keyboard.type(texte, { delay: 10 }); } else { await p.keyboard.press('Delete'); }
  await p.keyboard.press('Enter');
  await p.waitForTimeout(600);
  await attendre(p);
}
function comparer(nom, vus) {
  const base = tvaEnBase(vus.map((x) => x.id));
  const ecarts = vus.filter((x) => x.texte !== base[x.id]);
  ok(nom + ' : colonne TVA = base, ligne par ligne (' + vus.length + ' lignes)', vus.length > 0 && ecarts.length === 0,
    ecarts.slice(0, 5).map((x) => x.nom + ' écran « ' + x.texte + ' » base « ' + base[x.id] + ' »').join(' | ') || vus.length);
}

(async () => {
  try { nettoyer(); } catch (e) { /* */ }
  try { poser(); } catch (e) { nettoyer(); throw e; }
  const b = await ENV.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await connexion(p, ENV.LOGIN, 'e2etest');
    await ouvrirParMenu(p, 'famillemanager');
    await p.waitForFunction((q) => { const g = Ext.ComponentQuery.query(q)[0]; return g && g.rendered; }, GRILLE, { timeout: 60000 });
    await attendre(p);
    const entete = await p.evaluate((q) => { const c = Ext.ComponentQuery.query(q)[0].down('#colonneTva'); return c ? c.text + '|' + c.isVisible() : ''; }, GRILLE);
    ok('Colonne « TVA » dans la liste des articles', entete === 'TVA|true', entete);

    /* jeu d'essai : 18, 0, 9 et vide */
    await rechercher(p, NOM);
    const vus = await cellules(p);
    if (!vus.length) {
      /* diagnostic : parametres envoyes par l'ecran et reponse du serveur */
      console.log('DIAG  ' + JSON.stringify(await p.evaluate(async (q) => { const s = Ext.ComponentQuery.query(q)[0].getStore(), op = s.lastOptions || {};
        const prm = Ext.apply({}, op.params || {}, s.getProxy().extraParams); const r = await (await fetch('../api/v1/produit-search/fiche?' + Ext.Object.toQueryString(prm))).json();
        return { prm, total: r.total, n: (r.data || r.results || []).length }; }, GRILLE)).slice(0, 800));
      console.log('DIAG  base : ' + sql("SELECT COUNT(*), GROUP_CONCAT(DISTINCT s.lg_EMPLACEMENT_ID), GROUP_CONCAT(DISTINCT f.str_STATUT) FROM t_famille f JOIN t_famille_stock s USING (lg_FAMILLE_ID) WHERE f.lg_FAMILLE_ID IN (" + liste + ")")
        + ' / emplacement e2e ' + sql("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = " + t(ENV.LOGIN)));
    }
    comparer('Jeu d\'essai (TVA 18, 0, 9, sans TVA)', vus);
    const parNom = {}; vus.forEach((x) => { parNom[x.nom.replace(NOM + ' ', '')] = x.texte; });
    ok('Valeurs attendues : 18, 0, 9 et vide', parNom.T18 === '18' && parNom.T0 === '0' && parNom.T9 === '9' && parNom.TNUL === '' && vus.length === 4, JSON.stringify(parNom));

    /* liste sans filtre : deux pages entieres */
    await rechercher(p, '');
    comparer('Liste sans filtre, page 1', await cellules(p));
    await cliquer(p, GRILLE + ' pagingtoolbar #next'); await attendre(p);
    comparer('Liste sans filtre, page 2', await cellules(p));
    await cliquer(p, GRILLE + ' pagingtoolbar #prev'); await attendre(p);

    /* ergonomie */
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(800);
      /* en-tete TVA : amene a l'ecran par le defilement horizontal de la liste, comme l'utilisateur */
      await p.evaluate((q) => { const g = Ext.ComponentQuery.query(q)[0], c = g.down('#colonneTva'), v = g.getView().getEl().dom;
        const b = c.getEl().dom.getBoundingClientRect(), z = v.getBoundingClientRect(); if (b.right > z.right) { v.scrollLeft += b.right - z.right + 10; } }, GRILLE);
      await p.waitForTimeout(300);
      const lisible = await p.evaluate((q) => { const c = Ext.ComponentQuery.query(q)[0].down('#colonneTva'), t = c.getEl().down('.x-column-header-text').dom; return t.scrollWidth <= t.clientWidth + 1 ? 'ok' : 'coupé'; }, GRILLE);
      const vis = {
        entete: await visibiliteDans(p, GRILLE + ' #colonneTva'), lisible,
        suivante: await visibiliteDans(p, GRILLE + ' pagingtoolbar #next'), precedente: await visibiliteDans(p, GRILLE + ' pagingtoolbar #prev'),
        recherche: await visibiliteDans(p, GRILLE + ' #rechecher')
      };
      ok(l + '×' + h + ' : en-tête TVA lisible, recherche et pagination visibles et non recouvertes', Object.values(vis).every((x) => x === 'ok'), JSON.stringify(vis));
      await p.evaluate((q) => { Ext.ComponentQuery.query(q)[0].getView().getEl().dom.scrollLeft = 0; }, GRILLE);
      const der = await moletteJusquAuBout(p, GRILLE);
      ok(l + '×' + h + ' : la molette amène la dernière ligne de la page à l\'écran', der === 'ok', der);
      const page = () => p.evaluate((q) => Ext.ComponentQuery.query(q)[0].getStore().currentPage, GRILLE);
      const p0 = await page();
      await cliquer(p, GRILLE + ' pagingtoolbar #next'); await attendre(p);
      const p1 = await page();
      comparer(l + '×' + h + ', page ' + p1, await cellules(p));
      await cliquer(p, GRILLE + ' pagingtoolbar #prev'); await attendre(p);
      const p2 = await page();
      ok(l + '×' + h + ' : page suivante puis précédente', p1 === p0 + 1 && p2 === p0, [p0, p1, p2].join(' → '));
    }
    ok('Aucune erreur JavaScript', err.length === 0, JSON.stringify(err));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    nettoyer();
    ok('Nettoyage : rien ne reste du jeu d\'essai', sql("SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (" + liste + ")") === '0');
    const n = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - n) + '/' + res.length + ' contrôles réussis');
    process.exit(n ? 1 : 0);
  }
})();
