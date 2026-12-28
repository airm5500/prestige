/* DEMANDE DU 28/12 : UNE BOITE CHANGE DE CODE CIP, SON PRODUIT AU DETAIL SUIT (code de la boite + « D »).
 *
 * Vrais ecrans, sur une boite et son detail de la base, remis comme avant a la fin :
 *  1. fiche article, « Modifier » : nouveau CIP ;
 *  2. fiche article, « Gérer grossiste » : nouveau code chez le grossiste principal ;
 *  3. BL importe (code inconnu de 13 chiffres), reconciliation, « Associer », « Remplacer le code CIP » ;
 *  4. « Défaire » : la boite et son detail reviennent ensemble ; bouton visible a 1280 x 600 ;
 *  5. chaque fois : rapprochement fiche du detail = code chez son grossiste = recherche de la fiche article, et bilan
 *     (stocks, prix, mouvements, autres codes de la boite : inchanges).
 */
const fs = require('fs'), os = require('os'), path = require('path');
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;
const GNOM = 'LABOREX-CI YOP', DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const TABLES = [['t_famille', 'e2e_cip2812_f', 'lg_FAMILLE_ID'], ['t_famille_grossiste', 'e2e_cip2812_g', 'lg_FAMILLE_GROSSISTE_ID']];
const existe = (t) => q(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`) === '1';
/* remise de toutes les colonnes ; repare aussi un essai interrompu */
function remettre() {
  if (!existe(TABLES[0][1])) { return; }
  exec(`DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (SELECT lg_FAMILLE_ID FROM ${TABLES[0][1]}) AND lg_FAMILLE_GROSSISTE_ID NOT IN (SELECT lg_FAMILLE_GROSSISTE_ID FROM ${TABLES[1][1]})`);
  for (const [t, copie, cle] of TABLES) {
    const cols = q(`SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND COLUMN_NAME <> '${cle}' AND EXTRA NOT LIKE '%GENERATED%'`).split(/\r?\n/);
    exec(`UPDATE ${t} x JOIN ${copie} c ON c.${cle} = x.${cle} SET ${cols.map((k) => `x.\`${k}\` = c.\`${k}\``).join(', ')}`);
  }
  exec(TABLES.map(([, c]) => `DROP TABLE ${c};`).join(' '));
}
remettre();
const [ID, CIP0, DET] = q(`SELECT CONCAT_WS('|', p.lg_FAMILLE_ID, p.int_CIP, d.lg_FAMILLE_ID) FROM t_famille d JOIN t_famille p ON p.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID JOIN t_grossiste g ON g.lg_GROSSISTE_ID = p.lg_GROSSISTE_ID
  WHERE g.str_LIBELLE = '${GNOM}' AND d.lg_FAMILLE_ID <> p.lg_FAMILLE_ID AND d.int_CIP = CONCAT(p.int_CIP, 'D') AND LENGTH(p.int_CIP) = 7 AND d.str_STATUT = 'enable' AND p.str_STATUT = 'enable' AND p.int_PAF > 500
  AND EXISTS (SELECT 1 FROM t_famille_grossiste x WHERE x.lg_FAMILLE_ID = p.lg_FAMILLE_ID AND x.lg_GROSSISTE_ID = p.lg_GROSSISTE_ID AND x.str_CODE_ARTICLE = p.int_CIP)
  AND EXISTS (SELECT 1 FROM t_famille_grossiste x WHERE x.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND x.str_CODE_ARTICLE = d.int_CIP) ORDER BY p.lg_FAMILLE_ID DESC LIMIT 1`).split('|');
const libre = (n) => { for (;;) { const c = '99' + String(Math.floor(Math.random() * 10 ** (n - 2))).padStart(n - 2, '0');
  if (q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')`) === '0') { return c; } } };
const N1 = libre(7), N2 = libre(7), N3 = libre(13);
const code = (id) => q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`), gros = (id) => q(`SELECT GROUP_CONCAT(str_CODE_ARTICLE ORDER BY lg_FAMILLE_GROSSISTE_ID) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = '${id}'`);
const BILAN = () => q(`SELECT CONCAT_WS('#', (SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, '=', int_NUMBER_AVAILABLE) ORDER BY 1) FROM t_famille_stock WHERE lg_FAMILLE_ID IN ('${ID}', '${DET}')),
  (SELECT GROUP_CONCAT(CONCAT_WS('/', int_PAF, int_PRICE, int_PAT, lg_CODE_TVA_ID, str_NAME) ORDER BY lg_FAMILLE_ID) FROM t_famille WHERE lg_FAMILLE_ID IN ('${ID}', '${DET}')), (SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID IN ('${ID}', '${DET}')),
  (SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ('${ID}', '${DET}')))`);
const commandes = [], COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-cip2812-'));

(async () => {
  ok('Précondition : une boîte et son détail au même code', !!ID && !!DET, [CIP0, N1, N2, N3].join(' '));
  if (!DET) { process.exit(A.bilan() ? 1 : 1); }
  exec(`CREATE TABLE ${TABLES[0][1]} AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID IN ('${ID}', '${DET}'); CREATE TABLE ${TABLES[1][1]} AS SELECT * FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ('${ID}', '${DET}');`);
  const bilan0 = BILAN(), grosDet0 = gros(DET), { b, p, erreurs } = await A.connecter();
  try {
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    const messages = async () => { for (let i = 0; i < 3; i++) { const m = p.locator('.x-message-box .x-btn').filter({ visible: true }).first(); if (!await m.count()) { return; } await m.click(); await p.waitForTimeout(400); } };
    const chercher = async (cip, id) => {
      await p.click('#rechecher-inputEl'); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.type(cip, { delay: 15 });
      const tape = await p.inputValue('#rechecher-inputEl'); if (tape !== cip) { console.log('INFO  recherche tapee « ' + tape + ' » au lieu de « ' + cip + ' »'); } await p.keyboard.press('Enter');
      return p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('famillemanager')[0], n = g.getStore().findExact('lg_FAMILLE_ID', x); if (g.getStore().isLoading() || n < 0) { return false; } document.querySelectorAll('[data-e2e]').forEach((e) => e.removeAttribute('data-e2e')); g.getView().getNode(n).setAttribute('data-e2e', 'ligne'); return true; }, id, { timeout: 15000 }).then(() => true, () => false);
    };
    const verifier = async (etape, attendu) => {
      ok(`${etape} : la boîte porte ${attendu}, son détail ${attendu}D`, code(ID) === attendu && code(DET) === attendu + 'D', code(ID) + ' / ' + code(DET));
      ok(`${etape} : le code du détail chez son grossiste suit`, gros(DET) === grosDet0.split(CIP0 + 'D').join(attendu + 'D'), gros(DET));
      ok(`${etape} : stocks, prix, mouvements et nombre de codes inchangés`, BILAN() === bilan0, BILAN().slice(0, 200));
    };
    const fiches = async () => { await C.ouvrirEcran(p, 'famillemanager'); await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 }); };
    /* 1. fiche */
    await fiches(); if (!await chercher(CIP0, ID)) { throw new Error('boîte introuvable'); }
    await p.locator('[data-e2e=ligne] img[data-qtip^="Modifier"]').first().click();
    await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.isVisible() && w.down('#int_CIP') && w.down('#int_CIP').getValue(); }, null, { timeout: 30000 }); await p.waitForTimeout(1500);
    await p.click('#' + await p.evaluate(() => window.winModifArticleOuverte.down('#int_CIP').inputEl.dom.id)); await p.waitForTimeout(300); /* ExtJS selectionne le contenu 30 ms apres le clic : sinon le 1er chiffre est efface */ await p.keyboard.press('Control+A'); await p.keyboard.type(N1, { delay: 15 });
    const saisi = await p.evaluate(() => window.winModifArticleOuverte.down('#int_CIP').getValue()); if (saisi !== N1) { throw new Error('code saisi ' + saisi + ' au lieu de ' + N1); }
    for (let i = 0; i < 2; i++) {
      const id = await p.evaluate(() => { const w = window.winModifArticleOuverte; return !w || w.isDestroyed || !w.isVisible() ? null : (w.down('#btnEnregistrerFiche') || w.query('button').filter((x) => /Enregistrer|quand même/.test(x.text))[0]).btnEl.dom.id; });
      if (!id) { break; } await p.click('#' + id); await p.waitForTimeout(2500);
    }
    await messages(); await verifier('1. Fiche', N1);
    ok('1. Fiche : le détail se retrouve par son nouveau code', await chercher(N1 + 'D', DET));
    /* 2. grossistes de la fiche */
    if (!await chercher(N1, ID)) { throw new Error('boîte introuvable au nouveau code ' + N1 + ' ; liste : ' + await p.evaluate(() => { const st = Ext.ComponentQuery.query('famillemanager')[0].getStore(); return st.getCount() + ' ligne(s), chargement ' + st.isLoading() + ', ' + st.getRange(0, 4).map((r) => r.get('int_CIP') + '/' + r.get('lg_FAMILLE_ID')).join(' '); })); }
    const icone = p.locator('[data-e2e=ligne] img[data-qtip="Gérer grossiste"]');
    if (await icone.count()) { await icone.first().click(); } else { await p.locator('[data-e2e=ligne] img[data-qtip="Autres actions"]').first().click(); await p.locator('.x-menu-item').filter({ visible: true, hasText: 'Gérer grossiste' }).first().click(); }
    await p.waitForFunction(() => Ext.getCmp('gridpanelGrossisteID') && Ext.getCmp('gridpanelGrossisteID').getStore().getCount() > 0, null, { timeout: 30000 }); await p.waitForTimeout(600);
    const lg = p.locator('#gridpanelGrossisteID .x-grid-row').filter({ hasText: N1 }).first(); await lg.locator('img').first().click();
    await p.waitForFunction(() => Ext.getCmp('str_CODE_ARTICLE') && Ext.getCmp('str_CODE_ARTICLE').isVisible(true)); await p.waitForTimeout(500);
    await p.click('#str_CODE_ARTICLE-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type(N2, { delay: 15 });
    const rep = p.waitForResponse((r) => r.url().includes('famille-grossiste/update')); await p.locator('.x-window .x-btn').filter({ visible: true, hasText: /^\s*Enregistrer\s*$/ }).last().click(); await rep; await p.waitForTimeout(1000);
    await messages(); await verifier('2. Gérer grossiste', N2);
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && w.down('#gridpanelGrossisteID')).forEach((w) => w.close()));
    /* 3. BL et reconciliation */
    const f = path.join(dossier, 'zze2e-cip.csv'), paf = q(`SELECT int_PAF FROM t_famille WHERE lg_FAMILLE_ID = '${ID}'`);
    fs.writeFileSync(f, `Etab;Facture;Ligne;Code;Designation;Cmde;UG;Livree;PA;PV;NCmd;TVA\r\nE;FZZE2E;1;${N3};ZZE2E PRODUIT;3;0;3;${paf}.0;${paf * 2}.0;C1;18.0\r\n`);
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
    await p.locator('text=IMPORTER UNE COMMANDE').first().click({ timeout: 30000 }); await p.waitForFunction(() => Ext.getCmp('formImport') && Ext.getCmp('formImport').rendered);
    await p.setInputFiles('#xlsxdialog input[type=file]', f);
    for (const [n, v] of [['modeBL', 'UBIPHARM'], ['lg_GROSSISTE_ID', GNOM]]) { await p.click('#' + await p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').inputEl.id, n)); await p.keyboard.type(n === 'modeBL' ? 'UBIP' : v); await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + v + '$') }).first().click({ timeout: 20000 }); }
    const imp = p.waitForResponse((r) => r.url().includes('/commande?action=import'), { timeout: 120000 }); await p.click('#' + await p.evaluate(() => Ext.getCmp('formImport').down('button[text=Importer]').id)); commandes.push(JSON.parse(await (await imp).text()).orderId);
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 20000 });
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible())); await p.waitForTimeout(1200);
    const lb = p.locator('.x-grid-row').filter({ visible: true, hasText: N3 }).first(); await lb.locator('text=Associer').first().click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /^Associer/.test(w.title || '') && w.isVisible())); await p.waitForTimeout(700);
    const dlg = await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => /^Associer/.test(w.title || '') && w.isVisible())[0].id);
    await p.click('#' + await p.evaluate((d) => Ext.getCmp(d).down('#searchField').inputEl.id, dlg)); await p.keyboard.type(N2, { delay: 30 });
    await p.waitForFunction(([d, x]) => Ext.getCmp(d).down('#resultGrid').getStore().findExact('lgFAMILLEID', x) >= 0, [dlg, ID], { timeout: 20000 }); await p.waitForTimeout(400);
    const ligneId = await p.evaluate(([d, x]) => { const g = Ext.getCmp(d).down('#resultGrid'), n = g.getView().getNode(g.getStore().findExact('lgFAMILLEID', x)); n.id = n.id || 'e2e-produit'; return n.id; }, [dlg, ID]); await p.click('#' + ligneId);
    await p.locator('#' + dlg + ' .x-btn').filter({ hasText: 'Associer le produit' }).first().click(); await p.locator('.x-btn').filter({ visible: true, hasText: 'Remplacer le code CIP' }).first().click(); await p.waitForTimeout(2500);
    await messages(); await verifier('3. Réconciliation', N3);
    /* 4. defaire */
    const defaire = p.locator('.x-grid-row').filter({ visible: true, hasText: N3 }).first().locator('a[data-action=defaire]');
    ok('4. « Défaire » entier à 1280 × 600', await defaire.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom <= innerHeight && r.right <= innerWidth; }).catch(() => false));
    await defaire.click(); await p.waitForTimeout(500); await defaire.click(); await p.waitForTimeout(2500);
    await verifier('4. Défaire', N2);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, String(e.stack).slice(0, 500)); await p.screenshot({ path: path.join(process.env.CAPTURES || os.tmpdir(), 'detail-suit-cip-2812.png') }).catch(() => {}); } finally {
    await b.close().catch(() => {});
    commandes.filter(Boolean).forEach((c) => exec(`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${c}';`));
    exec(`UPDATE t_parameters SET str_VALUE = '${COMPTEUR}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'; DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND str_TYPE_LOG IN ('${ID}', '${DET}');`);
    remettre(); fs.rmSync(dossier, { recursive: true, force: true });
    ok('Boîte, détail et données remis comme avant', code(ID) === CIP0 && code(DET) === CIP0 + 'D' && gros(DET) === grosDet0 && BILAN() === bilan0);
  }
  process.exit(A.bilan() ? 1 : 0);
})();
