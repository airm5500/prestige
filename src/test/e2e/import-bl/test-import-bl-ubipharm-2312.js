/* PLAN DU 23/12, POINT 3 : IMPORT D'UN BL UBIPHARM DONT LE FICHIER N'A PLUS LES COLONNES « ETABLISSEMENT » ET « QTE UG ».
 *
 * Defaut de la pharmacie : NumberFormatException « 2315.0 » (le prix public lu a la place de la quantite), rien n'est
 * importe. Fichier FABRIQUE dans la disposition recue le 23/12 (15 colonnes), nomme comme celui du grossiste.
 * Vrai ecran (« IMPORTER UNE COMMANDE », modele UBIPHARM) :
 *  1. commande creee ; numero de BL = etablissement du nom du fichier + facture (BKE-…), dans la reponse et en base ;
 *  2. rapprochement fichier = base = ecran de la commande, ligne par ligne (produit, quantite, prix) ;
 *  3. meme contenu dans l'ANCIENNE disposition (Etablissement, UG) : memes lignes ; les UG du fichier sont gardees ;
 *  4. fichier renomme sans l'etablissement : importe, mais aucun numero de BL invente ;
 *  5. import en masse (analyse, sans ecriture) : numero, lignes et unites = fichier ; renomme : refus explique ;
 *  bilan : une commande et ses lignes par import, ni BL, ni lot, ni mouvement, stock intact.
 * Lancement seul : node src/test/e2e/import-bl/test-import-bl-ubipharm-2312.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, ouvrirEcran, cliquer } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const base = (s, plus) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, ...plus, '-e', s], { encoding: 'utf8', maxBuffer: 1 << 27 }).replace(/\r/g, '').replace(/\n$/, '');
const q = (s) => base(s, ['-sN', '--raw']);
const exec = (s) => base(s, []);
const finir = () => { const ko = res.filter((x) => !x.c).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0); };
const fs = require('fs');
const os = require('os');
const path = require('path');
const privilegeEssai = require('../support/privilege-essai');
const T = String(Date.now()).slice(-6);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const GROSSISTE = q("SELECT CONCAT(lg_GROSSISTE_ID, '|', str_LIBELLE) FROM t_grossiste WHERE str_STATUT = 'enable' AND (str_LIBELLE LIKE 'LABOREX%' OR str_LIBELLE LIKE 'UBIPHARM%') ORDER BY str_LIBELLE LIMIT 1").split('|');
const P = q(`SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.int_PAF, f.int_PRICE) FROM t_famille f
  JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'
  WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_PAF > 0 AND f.int_PRICE > 0 AND LENGTH(f.int_CIP) = 7
  AND (SELECT COUNT(*) FROM t_famille y WHERE y.int_CIP LIKE CONCAT(f.int_CIP, '%') OR y.int_EAN13 LIKE CONCAT(f.int_CIP, '%')) = 1
  AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste z WHERE z.str_CODE_ARTICLE LIKE CONCAT(f.int_CIP, '%') AND z.lg_FAMILLE_ID <> f.lg_FAMILLE_ID)
  GROUP BY f.lg_FAMILLE_ID ORDER BY f.lg_FAMILLE_ID DESC LIMIT 4`).split('\n').filter(Boolean).map((l) => { const [id, cip, paf, prix] = l.split('|'); return { id, cip, paf: +paf, prix: +prix }; });
/* quantites, UG (ancienne disposition seulement), taux : varies d'une ligne a l'autre */
const LIGNES = P.map((p, i) => ({ p, cde: i + 2, liv: i === 2 ? 1 : i + 2, ug: i % 2, tva: i % 2 ? '18.0' : '0.0' }));
const NOUVEAU = 'N° Facture;N° ligne;CIP/EAN13;Libellé du produit;Qté commandée;Qté livrée;Prix de cession;Prix public;N° commande;Tva;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13';
const ANCIEN = 'Etablissement;N° Facture;N° ligne;CIP/EAN13;Libellé du produit;Qté commandée;Qte UG;Qté livrée;Prix de cession;Prix public;N° commande;Tva;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13';
const neuf = (num) => [NOUVEAU, ...LIGNES.map((l, i) => [num, i + 1, l.p.cip, 'ZZE2E UBI ' + i, l.cde, l.liv, l.p.paf + '.0', l.p.prix + '.0', '16949', l.tva, '', '', '', '', ''].join(';'))].join('\r\n') + '\r\n';
const vieux = (num) => [ANCIEN, ...LIGNES.map((l, i) => ['BKE', num, i + 1, l.p.cip, 'ZZE2E UBI ' + i, l.cde, l.ug, l.liv, l.p.paf + '.0', l.p.prix + '.0', '16949', l.tva, '', '', '', '', ''].join(';'))].join('\r\n') + '\r\n';
/* demande du 23/12 : la colonne UG revient seule, sans l'etablissement, a la fin des quantites ou en derniere place */
const UG_SEULE = NOUVEAU.replace('Qté livrée;', 'Qté livrée;Qté UG;');
const ugSeule = (num) => [UG_SEULE, ...LIGNES.map((l, i) => [num, i + 1, l.p.cip, 'ZZE2E UBI ' + i, l.cde, l.liv, l.ug || '', l.p.paf + '.0', l.p.prix + '.0', '16949', l.tva, '', '', '', '', ''].join(';'))].join('\r\n') + '\r\n';
const ugFin = (num) => [NOUVEAU + ';Unités gratuites', ...LIGNES.map((l, i) => [num, i + 1, l.p.cip, 'ZZE2E UBI ' + i, l.cde, l.liv, l.p.paf + '.0', l.p.prix + '.0', '16949', l.tva, '', '', '', '', '', l.ug].join(';'))].join('\r\n') + '\r\n';
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-ubi2312-'));
const fichier = (nom, texte) => { const f = path.join(DOSSIER, nom); fs.writeFileSync(f, texte, 'latin1'); return f; };
const N1 = '9' + T + '1', N2 = '9' + T + '2', N3 = '9' + T + '3', N4 = '9' + T + '4', N5 = '9' + T + '5', N6 = '9' + T + '6';
const TABLES = ['t_order', 't_order_detail', 't_bon_livraison', 't_bon_livraison_detail', 't_lot', 'hmvtproduit', 'mvttransaction'];
const compter = () => Object.fromEntries(TABLES.map((t) => [t, Number(q('SELECT COUNT(*) FROM ' + t))]));
const stock = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_STOCK_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${P.map((p) => "'" + p.id + "'").join(',')})`);
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_IMPORT_BL_MASSE');
const crees = [];
function retirer() {
  const ids = crees.map((x) => "'" + x + "'").join(',') || "''";
  for (const o of [`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${ids})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${ids})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${ids})`,
    `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN (${ids})`, `UPDATE t_parameters SET str_VALUE = '${COMPTEUR}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`]) {
    try { exec(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  droit.reprendre();
  fs.rmSync(DOSSIER, { recursive: true, force: true });
}

(async () => {
  ok('Précondition : 4 produits reconnus sans ambiguïté, un grossiste Laborex / Ubipharm', P.length === 4 && !!GROSSISTE[0], P.length + ' ' + GROSSISTE[1]);
  droit.accorder();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const commandes = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
    };
    const importer = async (f) => {
      await commandes();
      await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
      await p.locator('#xlsxdialog input[type=file]').setInputFiles(f);
      const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
      await fleche('modeBL');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^UBIPHARM$/ }).first().click();
      await fleche('lg_GROSSISTE_ID');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: GROSSISTE[1] }).first().click();
      const rep = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
      await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
      const r = await rep;
      const corps = await r.text();
      let o = {}; try { o = JSON.parse(corps); } catch (e) { /* page d'erreur */ }
      if (o.orderId) { crees.push(o.orderId); }
      await p.waitForTimeout(1000);
      await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.hide(); } });
      for (let i = 0; i < 4; i++) { const vu = await p.evaluate(() => { const w = Ext.WindowManager.getActive(); return !!(w && w.isVisible()); }); if (!vu) { break; } await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
      return Object.assign(o, { corps, http: r.status() });
    };
    const enBase = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS(':', lg_FAMILLE_ID, int_NUMBER, IFNULL(ug, 0), int_PAF_DETAIL) ORDER BY lg_FAMILLE_ID SEPARATOR ' '), '') FROM t_order_detail WHERE lg_ORDER_ID = '${id}'`);
    const attendu = (avecUg) => LIGNES.map((l) => [l.p.id, l.liv, avecUg ? l.ug : 0, l.p.paf].join(':')).sort().join(' ');
    const trie = (s) => s.split(' ').sort().join(' ');
    const numero = (id) => q(`SELECT IFNULL(str_REF_BL_IMPORT, '') FROM t_order WHERE lg_ORDER_ID = '${id}'`);

    const avant = compter(), s0 = stock();
    const i1 = await importer(fichier('FACTURE-BKE-' + N1 + '.csv', neuf(N1)));
    ok('1. Fichier du 23/12 importé, commande créée', !!i1.orderId, i1.http + ' ' + i1.corps.slice(0, 200));
    ok('1. Numéro de BL = établissement du nom du fichier + facture (réponse = base)', i1.numeroBl === 'BKE-' + N1 && numero(i1.orderId) === 'BKE-' + N1, i1.numeroBl + ' / ' + numero(i1.orderId));
    ok('2. Commande en base = fichier : produit, quantité livrée, UG à 0, prix de cession', trie(enBase(i1.orderId)) === attendu(false), enBase(i1.orderId) + ' / ' + attendu(false));
    const a1 = compter();
    ok('Bilan : 1 commande et 4 lignes, ni BL, ni lot, ni mouvement ; stock intact', a1.t_order - avant.t_order === 1 && a1.t_order_detail - avant.t_order_detail === 4
      && TABLES.slice(2).every((t) => a1[t] === avant[t]) && stock() === s0, JSON.stringify(TABLES.map((t) => a1[t] - avant[t])));
    if (i1.orderId) {
      const ref = q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${i1.orderId}'`);
      await commandes();
      await p.click('#rechecher input, input#rechecher-inputEl'); await p.keyboard.type(ref, { delay: 20 }); await p.keyboard.press('Enter');
      const l = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
      await l.waitFor({ timeout: 30000 });
      ok('2. Liste des commandes : le numéro de BL est affiché', (await l.innerText()).includes('BKE-' + N1), (await l.innerText()).replace(/\s+/g, ' '));
      await l.locator('img[data-qtip="Modifier"]').first().click();
      await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
      const ecran = await p.evaluate(() => Ext.getCmp('gridpanelID').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') + ':' + r.get('int_NUMBER')).sort().join(' '));
      ok('2. Écran de la commande = fichier, ligne par ligne', ecran === LIGNES.map((x) => x.p.id + ':' + x.liv).sort().join(' '), ecran);
    }
    const i2 = await importer(fichier('ancien.csv', vieux(N2)));
    ok('3. Ancienne disposition toujours lue : même commande, UG du fichier gardées', !!i2.orderId && trie(enBase(i2.orderId)) === attendu(true) && numero(i2.orderId) === 'BKE-' + N2, i2.http + ' ' + enBase(i2.orderId) + ' / ' + numero(i2.orderId));
    const i3 = await importer(fichier('bl du jour.csv', neuf(N3)));
    ok('4. Fichier renommé : importé avec les mêmes lignes', !!i3.orderId && trie(enBase(i3.orderId)) === attendu(false), i3.http + ' ' + i3.corps.slice(0, 200));
    ok('4. Fichier renommé : aucun numéro de BL inventé', !!i3.orderId && numero(i3.orderId) === '', numero(i3.orderId));

    const i5 = await importer(fichier('FACTURE-BKE-' + N5 + '.csv', ugSeule(N5)));
    ok('6. Colonne UG revenue seule : UG, quantités et prix du fichier en base, numéro de BL', !!i5.orderId && trie(enBase(i5.orderId)) === attendu(true) && numero(i5.orderId) === 'BKE-' + N5, i5.http + ' ' + enBase(i5.orderId) + ' / ' + numero(i5.orderId));
    const i6 = await importer(fichier('FACTURE-BKE-' + N6 + '.csv', ugFin(N6)));
    ok('6. Colonne UG en dernière place : lue aussi', !!i6.orderId && trie(enBase(i6.orderId)) === attendu(true) && numero(i6.orderId) === 'BKE-' + N6, i6.http + ' ' + enBase(i6.orderId));

    const analyser = (nom, texte) => p.evaluate(async ([n, t, g]) => { const f = new FormData(); f.append('fichier', new Blob([t], { type: 'text/csv' }), n); f.append('modele', 'LABOREX'); f.append('grossiste', g);
      const r = await fetch('../api/v1/commande/import-bl/analyse', { method: 'POST', body: f }); return { http: r.status, texte: await r.text() }; }, [nom, texte, GROSSISTE[0]]);
    const am = compter();
    const m1 = await analyser('FACTURE-BKE-' + N4 + '.csv', neuf(N4));
    const t1 = m1.texte;
    let l1 = {}; try { const o = JSON.parse(t1); l1 = (o.lignes || o.bls || o.data || [])[0] || {}; } catch (e) { /* */ }
    const unites = LIGNES.reduce((s, l) => s + l.liv, 0);
    ok('5. Import en masse, analyse : numéro BKE-…, unités = fichier (' + unites + ')', l1.numero === 'BKE-' + N4 && l1.unites === unites, m1.http + ' ' + t1.slice(0, 300));
    const m2 = await analyser('bl du jour.csv', neuf(N4));
    ok('5. Import en masse, fichier renommé : le message demande le nom d\'origine', /nom d.origine/.test(m2.texte), m2.http + ' ' + m2.texte.slice(0, 300));
    const m3 = await analyser('FACTURE-BKE-' + N4 + '.csv', ugSeule(N4));
    const l3 = ((o) => (o.lignes || o.bls || o.data || [])[0] || {})((() => { try { return JSON.parse(m3.texte); } catch (e) { return {}; } })());
    ok('6. Import en masse, UG revenue seule : numéro et unités (gratuites comprises) = fichier', l3.numero === 'BKE-' + N4 && l3.unites === unites + LIGNES.reduce((s, l) => s + l.ug, 0), m3.http + ' ' + m3.texte.slice(0, 300));
    ok('5. L\'analyse n\'écrit rien', JSON.stringify(compter()) === JSON.stringify(am));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally { await b.close().catch(() => {}); retirer(); }
  ok('Données d\'essai retirées', q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (${crees.map((x) => "'" + x + "'").join(',') || "''"})`) === '0');
  finir();
})();
