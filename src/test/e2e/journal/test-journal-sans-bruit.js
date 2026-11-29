/* J28-7 (journaux du 28/11, capitale) : LE JOURNAL DU SERVEUR NE DOIT PLUS SE REMPLIR DE LIGNES SANS VALEUR.
 *
 * Deux bruits relevés à la capitale du 24 au 27/11 :
 *  - « Ignoring unrecognized query hint [eclipselink.*] » (5 512 lignes) : le fournisseur JPA est Hibernate, qui
 *    ignore les indications EclipseLink et le signale à chaque requête (inventaire, suggestion de réserve, vente,
 *    facture) ;
 *  - des dates imprimées sur la sortie standard, trois lignes par appel (« 23:59:00 », « 2026-11-24 », « Tue Nov 24
 *    23:59:00 UTC 2026 ») par toolkits.utils.date.getDate(jour, heure), appelé par les anciennes JSP et le vieux code.
 *
 * Parcours, un à la fois, comme l'utilisateur :
 *  1. menus « Ventes différées » et « Retrait des périmés » (anciennes JSP, chacune passe par getDate) ;
 *  2. un inventaire d'essai (E2E-J28-7, 3 produits, emplacement 1) ouvert depuis la liste des inventaires, puis
 *     retiré ; le stock des produits est relu avant / après : inchangé ;
 *  3. une suggestion de réserve lue, ouverte, traitée et relancée (test reserve/test-code-geo-reserve-demande74.js,
 *     lancé seul après les autres, qui crée puis retire son jeu).
 * Puis, dans la partie du server.log écrite pendant le test : aucune ligne « unrecognized query hint » et aucune date
 * imprimée seule. Les parcours doivent avoir réussi : sinon le journal vide ne prouverait rien.
 * Sur l'ancien code, le test échoue (indications et dates présentes).
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { spawnSync, execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 400) + ']' : '')); }

const JOURNAL = ENV_E2E.JOURNAL_SERVEUR;
const q = (sql) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: sql, encoding: 'utf8' }).replace(/\r/g, '').trim();
const INV = 'E2E-J28-7';
const PRODUITS = q("SELECT f.lg_FAMILLE_ID, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
  + " AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 1 ORDER BY f.lg_FAMILLE_ID LIMIT 3")
  .split('\n').filter(Boolean).map((l) => l.split('\t'));
const nettoyer = () => q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${INV}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${INV}';`);
const stocks = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, ':', int_NUMBER_AVAILABLE, ':', int_NUMBER) ORDER BY 1) FROM t_famille_stock`
  + ` WHERE lg_FAMILLE_STOCK_ID IN ('${PRODUITS.map((x) => x[2]).join("','")}')`);

const taille = () => { try { return fs.statSync(JOURNAL).size; } catch (e) { return -1; } };

/* texte écrit dans server.log depuis la position donnée (si le fichier a tourné, tout le nouveau fichier) */
function ecritDepuis(pos) {
  const t = taille();
  if (t < 0) { return ''; }
  const debut = t >= pos ? pos : 0;
  const fd = fs.openSync(JOURNAL, 'r');
  try {
    const buf = Buffer.alloc(t - debut);
    fs.readSync(fd, buf, 0, buf.length, debut);
    return buf.toString('latin1');
  } finally { fs.closeSync(fd); }
}

/* bruit dans un morceau de journal : indications ignorées, et messages faits d'une seule heure / date / Date */
function bruit(texte) {
  const messages = texte.split(/\r?\n(?=\[\d{4}-\d{2}-\d{2}T)/);
  const indications = messages.filter((m) => /unrecognized query hint \[eclipselink\./i.test(m));
  const dates = messages.filter((m) => /\[\[\s*(\d{2}:\d{2}:00|\d{4}-\d{2}-\d{2}|\w{3} \w{3} \d{2} \d{2}:\d{2}:\d{2} \w{2,4} \d{4})\s*\]\]\s*$/.test(m));
  const fin = (m) => (m || '').slice(-110).replace(/\s+/g, ' ');
  return { indications: indications.length, dates: dates.length, exIndication: fin(indications[0]), exDate: fin(dates[0]) };
}

/* un autre test d'écran, lancé seul et attendu jusqu'au bout */
function lancerTest(relatif) {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', relatif)], { cwd: path.join(__dirname, '..'), env: process.env, encoding: 'utf8', timeout: 15 * 60000 });
  const sortie = (r.stdout || '') + (r.stderr || '');
  const bilan = (sortie.match(/(\d+)\/(\d+) OK\s*$/m) || []);
  return { code: r.status, bilan: bilan[0] || '', echecs: sortie.split('\n').filter((l) => /^FAIL/.test(l)).slice(0, 3).join(' | ') };
}

async function ouvrirEcran(p, xtype, titre, morceau) {
  const [rep] = await Promise.all([
    p.waitForResponse((r) => r.url().indexOf(morceau) >= 0, { timeout: 60000 }).catch(() => null),
    p.evaluate((a) => {
      Ext.each(Ext.ComponentQuery.query('[closable=true]'), (c) => { if (c.up && c.up('tabpanel') && c.close) { try { c.close(); } catch (e) {} } });
      testextjs.app.getController('App').onLoadNewComponent(a.x, a.t, '');
    }, { x: xtype, t: titre })
  ]);
  const corps = rep ? await rep.text().catch(() => '') : '';
  /* les anciennes JSP entourent le JSON de lignes vides, de commentaires HTML, parfois de parenthèses */
  const i = corps.search(/[[{]/), j = Math.max(corps.lastIndexOf(']'), corps.lastIndexOf('}'));
  let json = null; try { json = JSON.parse(i >= 0 && j > i ? corps.slice(i, j + 1) : ''); } catch (e) {}
  return { statut: rep ? rep.status() : 0, json, corps: corps.replace(/\s+/g, ' ') };
}

(async () => {
  const pos = taille();
  ok('Journal du serveur lisible', pos >= 0, JOURNAL);
  ok('Jeu d\'essai : 3 produits en stock (emplacement 1)', PRODUITS.length === 3, PRODUITS.length);
  nettoyer();
  q(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)
    SELECT '${INV}', 'E2E journal', 'E2E J28-7 journal sans bruit', 'emplacement', 'enable', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
    + PRODUITS.map((x, i) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
    VALUES ('${INV}', '${x[0]}', ${Number(x[1]) + i - 1}, ${x[1]}, 'enable', NOW(), NULL, 1, '', '${x[2]}');`).join(''));
  const stocksAvant = stocks();
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');

    const diff = await ouvrirEcran(p, 'diffmanager', 'Ventes différées', 'diffclient/ws_data.jsp');
    ok('Ventes différées : la liste répond', diff.statut === 200 && diff.json !== null, diff.statut + ' ' + diff.corps.slice(0, 160));
    const perimes = await ouvrirEcran(p, 'perimeremovetostock', 'Retrait des périmés', 'perime/ws_data_removetostock.jsp');
    ok('Retrait des périmés : la liste répond', perimes.statut === 200 && perimes.json !== null, perimes.statut + ' ' + perimes.corps.slice(0, 160));

    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'inventaire', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    ok('Menu des inventaires présent', !!menu, menu && menu.join(' > '));
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('inventaire')[0]; return g && !g.getStore().isLoading() && g.getStore().findExact('lg_INVENTAIRE_ID', id) >= 0; }, INV, { timeout: 60000 });
    const edit = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('inventaire')[0];
      const col = g.headerCt.getGridColumns().find((c) => Array.isArray(c.items) && c.items.some((x) => x.handler === g.onEditClick));
      const n = g.getView().getNode(g.getStore().findExact('lg_INVENTAIRE_ID', id)); const td = n && col && n.querySelector('.x-grid-cell-' + col.getId());
      const i = td && (td.querySelector('.x-action-col-icon') || td.querySelector('img')); if (!i) { return null; } i.id = i.id || 'e2e-edit-inv'; return '#' + i.id; }, INV);
    ok('Liste des inventaires : icône d\'ouverture de la fiche E2E', !!edit, edit);
    await p.click(edit);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    const nb = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().getCount());
    ok('Inventaire ouvert : ses 3 lignes affichées', nb === 3, nb + ' ligne(s)');
    ok('Aucune erreur JavaScript', err.length === 0, err.slice(0, 3).join(' | '));
  } catch (e) {
    ok('Parcours des écrans', false, e.stack);
  } finally {
    await b.close();
    ok('Stock des produits de l\'inventaire inchangé', stocks() === stocksAvant, stocksAvant);
    nettoyer();
    ok('Inventaire d\'essai retiré', q(`SELECT (SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${INV}') + (SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${INV}')`) === '0');
  }

  const r = lancerTest('reserve/test-code-geo-reserve-demande74.js');
  ok('Suggestion de réserve (reserve/test-code-geo-reserve-demande74.js) : parcours réussi', r.code === 0, r.bilan + (r.echecs ? ' ; ' + r.echecs : ''));

  const n = bruit(ecritDepuis(pos));
  ok('Aucune indication EclipseLink ignorée dans le journal', n.indications === 0, n.indications + ' ligne(s) ; ' + n.exIndication);
  ok('Aucune date imprimée seule dans le journal', n.dates === 0, n.dates + ' ligne(s) ; ' + n.exDate);

  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
  process.exit(ko ? 1 : 0);
})();
