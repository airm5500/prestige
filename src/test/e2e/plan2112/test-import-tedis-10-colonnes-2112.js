/* PLAN DU 21/12, POINT 4 : BL TEDIS AU NOUVEAU MODELE (10 colonnes : + designation, + indicateur 0/1).
 *
 * Vrai chemin : Commandes > « IMPORTER UNE COMMANDE », modele TEDIS, grossiste TEDIS, vrais fichiers de l'officine
 * (TEDIS_NOUVEAUX, defaut Downloads). Les fiches de la base sont prises telles quelles.
 * Controles, par fichier : import sans erreur ; quantite totale de la commande + lignes non reconnues = fichier ;
 * chaque ligne tracee avec le code et la designation du fichier ; lots des lignes reconnues = fichier (numero, quantite),
 * y compris un produit en deux lots ; lignes a reconcilier avec leur designation ; fichier de verification avec lot et
 * designation. Commandes, lignes et traces retirees.
 */
const fs = require('fs'), path = require('path');
const C = require('../audits/commun');
const { ok, q, exec } = C;
const SOURCE = process.env.TEDIS_NOUVEAUX || 'C:/Users/AIRMAN/Downloads';
const NOMS = ['BLV_26000504-FC-GNA.csv', 'BLV_2634287954-GNA.csv', 'BLV_26000124-FC-GNA.csv'];
const [G, LIB] = q("SELECT CONCAT(lg_GROSSISTE_ID, '|', str_LIBELLE) FROM t_grossiste WHERE str_LIBELLE LIKE '%TEDIS%' AND str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1").split('|');
const liste = (s) => q(s).split(/\r?\n/).filter(Boolean);
/* commandes creees par ce test : identifiants rendus par le serveur a chaque import, jamais deduits de la date */
const CREES = [];
const commandes = () => (CREES.length ? liste(`SELECT lg_ORDER_ID FROM t_order WHERE lg_ORDER_ID IN (${CREES.map((x) => `'${x}'`).join(',')}) ORDER BY dt_CREATED`) : []);
function retirer() {
  const l = commandes().map((x) => `'${x}'`).join(','); if (!l) { return; }
  exec(`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${l}); DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${l}); DELETE FROM t_order WHERE lg_ORDER_ID IN (${l});`);
}
const par = (l, cle, val) => l.reduce((m, x) => { m[cle(x)] = (m[cle(x)] || 0) + val(x); return m; }, {});
const tri = (o) => JSON.stringify(Object.entries(o).sort());

(async () => {
  let s = null;
  try {
    ok('Précondition : grossiste TEDIS et les 3 fichiers', !!G && NOMS.every((n) => fs.existsSync(path.join(SOURCE, n))), LIB);
    s = await C.connecter();
    const { p, erreurs } = s;
    /* importe un fichier par l'ecran ; rend la reponse du serveur */
    const importer = async (nom) => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(1000);
      await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
      await p.locator('#xlsxdialog input[type=file]').setInputFiles(path.join(SOURCE, nom));
      const fleche = async (n) => { await p.locator('#' + await p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').getEl().down('.x-form-trigger').id, n)).click(); };
      await fleche('modeBL'); await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^TEDIS$/ }).first().click();
      await fleche('lg_GROSSISTE_ID'); await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + LIB.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).first().click();
      const rep = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
      await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
      const r = await rep; const m = (await r.text()).match(/"orderId"\s*:\s*"([^"]+)"/); if (m) { CREES.push(m[1]); } await p.waitForTimeout(1200); return r;
    };
    const fermer = () => p.evaluate(() => { Ext.ComponentQuery.query('messagebox').forEach((m) => { if (m.isVisible()) { m.hide(); } }); Ext.ComponentQuery.query('window').forEach((w) => { if (w.isVisible() && !w.isXType('messagebox')) { w.close(); } }); });
    /* avoirs (AV-…) : refuses, avec la raison a l'ecran ; aucune trace en base */
    const empreinte = () => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_order), (SELECT COUNT(*) FROM t_order_detail), (SELECT COUNT(*) FROM ligne_import_grossiste))");
    for (const nom of ['BLV_AV-2634489176-GNA.csv', 'BLV_AV-2634489161-GNA.csv']) {
      const e0 = empreinte(); await importer(nom);
      const m = await p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible()).map((x) => x.el.dom.innerText.replace(/\s+/g, ' ')).join(' | '));
      ok(`${nom} : avoir refusé, raison affichée`, /avoir Tedis/.test(m) && /pas été importé/.test(m), m);
      ok(`${nom} : aucune commande, ligne ni trace créée`, empreinte() === e0, e0 + ' -> ' + empreinte());
      await fermer();
    }
    for (const nom of NOMS) {
      const L = fs.readFileSync(path.join(SOURCE, nom), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => l.split(';'));
      ok(`${nom} : nouveau modèle, 10 colonnes sur chaque ligne`, L.every((l) => l.length === 10 && /^[01]$/.test(l[9])), L.length + ' lignes');
      const avant = commandes().length;
      const r = await importer(nom), corps = await r.text(); let j = {}; try { j = JSON.parse(corps); } catch (e) { /* lu plus bas */ }
      await p.waitForTimeout(1200);
      const ids = commandes(), id = ids.length > avant ? ids[ids.length - 1] : null, non = j.nonReconnus || [];
      ok(`${nom} : import sans erreur`, r.status() === 200 && j.statut === 1 && (!!id || non.length === L.length), corps.slice(0, 200));
      if (id) {
        const total = Number(q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_order_detail WHERE lg_ORDER_ID = '${id}'`));
        ok(`${nom} : quantités commande + non reconnues = fichier`, total + non.reduce((a, x) => a + x.cmdeL, 0) === L.reduce((a, l) => a + Number(l[3]), 0), total + ' + ' + non.length + ' ligne(s) non reconnue(s)');
        const traces = liste(`SELECT CONCAT_WS('|', code_brut, IFNULL(designation_brute, ''), quantite) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${id}'`).sort();
        ok(`${nom} : chaque ligne tracée avec sa désignation`, JSON.stringify(traces) === JSON.stringify(L.map((l) => [l[1], l[8].trim(), Number(l[3])].join('|')).sort()), traces.slice(0, 3).join(' ; '));
        const nonLignes = new Set(non.map((x) => x.ligne));
        const lots = liste(`SELECT lots FROM t_order_detail WHERE lg_ORDER_ID = '${id}' AND lots IS NOT NULL`).flatMap((x) => JSON.parse(x));
        const attendu = par(L.filter((l) => !nonLignes.has(Number(l[0]))), (l) => l[6], (l) => Number(l[3]));
        ok(`${nom} : lots des lignes reconnues = fichier (numéro, quantité)`, tri(par(lots, (x) => x.numeroLot, (x) => x.quantity)) === tri(attendu), lots.length + ' lot(s) ; ' + JSON.stringify(lots[0] || null));
        const doubles = L.filter((l, i) => !nonLignes.has(Number(l[0])) && L.findIndex((m) => m[1] === l[1]) !== i).map((l) => l[1]);
        if (doubles.length) { console.log('INFO  produit en plusieurs lots : ' + doubles.join(',')); }
      }
      ok(`${nom} : lignes à réconcilier avec leur désignation (${non.length})`, non.every((x) => { const l = L.find((m) => Number(m[0]) === x.ligne); return l && x.libelle === l[8].trim() && x.cip === l[1]; }), JSON.stringify(non.slice(0, 2)));
      if (non.length && j.csvFile) {
        const f = await p.evaluate(async (n) => (await (await fetch('../VericationCommande?fileName=' + encodeURIComponent(n))).text()), j.csvFile);
        ok(`${nom} : fichier de vérification avec lot et désignation`, non.every((x) => { const l = L.find((m) => Number(m[0]) === x.ligne); return f.includes(l[6]) && f.includes(l[8].trim()); }), f.slice(0, 220));
      }
      await p.evaluate(() => { Ext.ComponentQuery.query('messagebox').forEach((m) => { if (m.isVisible()) { m.hide(); } }); Ext.ComponentQuery.query('window').forEach((w) => { if (w.isVisible() && !w.isXType('messagebox')) { w.close(); } }); });
    }
    ok('Aucune erreur JavaScript', !erreurs.length, erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); }
  finally { if (s) { await s.b.close().catch(() => {}); } retirer(); C.nettoyer(); }
  ok('Commandes d\'essai retirées', commandes().length === 0);
  process.exit(C.bilan() ? 1 : 0);
})();
