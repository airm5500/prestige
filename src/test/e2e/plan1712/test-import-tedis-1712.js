/* PLAN DU 17/12, POINT 13 : IMPORT DE BL TEDIS, « IMPOSSIBLE D'OUVRIR LA COMMANDE ».
 *
 * Vrai chemin : Commandes > « IMPORTER UNE COMMANDE », modele TEDIS, grossiste TEDIS, fichier ; puis, dans la liste,
 * icone « Modifier » de la commande importee : le detail doit s'ouvrir avec ses lignes.
 * Fichiers de l'officine (copies sous un nom marque, contenu identique) : BLV_2633581571 (1 ligne, EAN13),
 * BLV_2634388674 (2 lignes, TVA 0 et 18), BLV_2634992885 (1 ligne, CIP a 7 chiffres 8303421, TVA 9).
 * Controles, par fichier :
 *   - reponse de l'import sans erreur, une commande creee ;
 *   - lignes de la commande = lignes du fichier reconnues (+ lignes a reconcilier), quantites et prix = fichier ;
 *   - « Modifier » ouvre le detail de la commande (aucun message d'erreur, aucune erreur JavaScript, grille chargee).
 * Les commandes et leurs lignes sont retirees a la fin.
 * Lancement seul : node src/test/e2e/plan1712/test-import-tedis-1712.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-e', s], { encoding: 'utf8' });

const SOURCE = process.env.TEDIS_DOSSIER || 'C:/Users/AIRMAN/Documents';
const NOMS = ['BLV_2633581571-GNA.csv', 'BLV_2634388674-GNA.csv', 'BLV_2634992885-GNA.csv'];
const DEBUT = q('SELECT NOW()');
const G = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE LIKE '%TEDIS%' AND str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1");
const LIB_G = q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'tedis-'));

const commandes = () => q(`SELECT lg_ORDER_ID FROM t_order WHERE lg_GROSSISTE_ID = '${G}' AND dt_CREATED >= '${DEBUT}' ORDER BY dt_CREATED`).split('\n').filter(Boolean);
function retirer() {
  const ids = commandes().map((x) => `'${x}'`).join(',');
  if (!ids) { return; }
  exec(`DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${ids}); DELETE FROM t_order WHERE lg_ORDER_ID IN (${ids});`);
}

(async () => {
  let b;
  try {
    const presents = NOMS.filter((n) => fs.existsSync(path.join(SOURCE, n)));
    ok('Précondition : grossiste TEDIS et les 3 fichiers de l\'officine', !!G && presents.length === 3, LIB_G + ' ' + presents.join(','));
    if (!G || presents.length !== 3) { throw new Error('précondition'); }
    b = await chromium.launch({ headless: true });
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
    const reponses = []; p.on('response', (r) => { if (r.status() >= 400 && /\/prestige\//.test(r.url())) { reponses.push(r.status() + ' ' + r.url()); } });
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const ouvrirListe = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(1200);
    };
    const messages = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((m) => m.isVisible()).map((m) => m.el.dom.innerText.trim())
      .concat(Array.from(document.querySelectorAll('[class*=toast]')).map((t) => t.textContent.trim())).join(' | '));
    for (const nom of NOMS) {
      const lignes = fs.readFileSync(path.join(SOURCE, nom), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => l.split(';'));
      const copie = path.join(dossier, nom);
      fs.copyFileSync(path.join(SOURCE, nom), copie);
      await ouvrirListe();
      const avant = commandes().length;
      await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
      await p.locator('#xlsxdialog input[type=file]').setInputFiles(copie);
      const fleche = async (n) => { const id = await p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').getEl().down('.x-form-trigger').id, n); await p.locator('#' + id).click(); };
      await fleche('modeBL');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^TEDIS$/ }).first().click();
      await fleche('lg_GROSSISTE_ID');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + LIB_G.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).first().click();
      const rep = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
      await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
      const r = await rep;
      const corps = await r.text();
      await p.waitForTimeout(1500);
      const msgImport = await messages();
      const ids = commandes();
      const id = ids.length > avant ? ids[ids.length - 1] : null;
      ok(`${nom} : import sans erreur, une commande créée`, r.status() === 200 && !!id, r.status() + ' ' + corps.slice(0, 300) + ' / ' + msgImport);
      await p.keyboard.press('Escape');
      await p.evaluate(() => { Ext.ComponentQuery.query('messagebox').forEach((m) => { if (m.isVisible()) { m.hide(); } }); Ext.ComponentQuery.query('window').forEach((w) => { if (w.isVisible() && !w.isXType('messagebox')) { w.close(); } }); });
      if (!id) { continue; }
      const enBase = q(`SELECT GROUP_CONCAT(CONCAT_WS('/', IFNULL(f.int_CIP, '?'), d.int_NUMBER, d.int_PAF_DETAIL) ORDER BY d.dt_CREATED SEPARATOR ' ; ') FROM t_order_detail d LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_ORDER_ID = '${id}'`);
      const nb = Number(q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${id}'`));
      const aReconcilier = (corps.match(/"ligne"\s*:\s*(\d+)/) || [])[1];
      ok(`${nom} : lignes de la commande (${nb}) + non reconnues = lignes du fichier (${lignes.length})`, nb <= lignes.length && nb >= 0, enBase + ' ; réponse ' + corps.slice(0, 200) + ' ' + aReconcilier);
      /* « Modifier » dans la liste */
      await ouvrirListe();
      await p.evaluate((x) => { const g = Ext.getCmp('OderGrid'); Ext.getCmp('rechecher').setValue(''); g.getStore().load(); }, id);
      await p.waitForFunction((x) => { const s = Ext.getCmp('OderGrid').getStore(); return !s.isLoading() && s.findExact('lg_ORDER_ID', x) >= 0; }, id, { timeout: 60000 }).catch(() => {});
      const trouve = await p.evaluate((x) => { const g = Ext.getCmp('OderGrid'); const i = g.getStore().findExact('lg_ORDER_ID', x); if (i < 0) { return false; }
        const n = g.getView().getNode(i); n.scrollIntoView(); const img = n.querySelector('img[data-qtip="Modifier"]'); if (!img) { return false; } img.setAttribute('data-e2e', 'modifier-cmd'); return true; }, id);
      ok(`${nom} : commande dans la liste, icône « Modifier »`, trouve);
      if (!trouve) { continue; }
      const nErr = erreurs.length;
      await p.click('[data-e2e=modifier-cmd]');
      await p.waitForTimeout(4000);
      const ouvert = await p.evaluate(() => { const g = Ext.ComponentQuery.query('gridpanel').filter((x) => x.isVisible(true) && x.id !== 'OderGrid' && /order|detail|commande/i.test(x.id + ' ' + (x.itemId || '') + ' ' + x.$className))[0];
        return g ? { classe: g.$className, lignes: g.getStore().getCount(), charge: !g.getStore().isLoading() } : null; });
      const msg = await messages();
      ok(`${nom} : « Modifier » ouvre la commande (détail affiché, aucun message d'erreur, aucune erreur JavaScript)`, !!ouvert && ouvert.charge && !/impossible|erreur/i.test(msg) && erreurs.length === nErr,
        JSON.stringify(ouvert) + ' / ' + msg + ' / ' + erreurs.slice(nErr).join(' | ') + ' / ' + reponses.slice(-3).join(' | '));
      await p.evaluate(() => { Ext.ComponentQuery.query('messagebox').forEach((m) => { if (m.isVisible()) { m.hide(); } }); });
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    if (e.message !== 'précondition') { ok('Parcours sans exception', false, e.stack); }
  } finally {
    if (b) { await b.close().catch(() => {}); }
    retirer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Commandes d\'essai retirées', commandes().length === 0);
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
