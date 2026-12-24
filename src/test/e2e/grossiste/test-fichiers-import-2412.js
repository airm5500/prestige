/* DEMANDE DU 23/12 : MENU GROSSISTE, « CONFIGURER LES FICHIERS » (IMPORTATION).
 *
 * Par les ecrans, en 1280 x 600, avec un fichier FABRIQUE qu'aucun modele fixe ne lit (colonnes dans un autre ordre,
 * separateur « | », prix a virgule, lots, UG) :
 *  1. liste des grossistes, icone « Configurer les fichiers » : onglet ouvert sur ce grossiste ;
 *  2. fichier d'exemple : separateur, titres, decimale et colonnes proposes ; « Essayer » = fichier, rien n'est ecrit ;
 *  3. enregistrement (confirmation dans le bouton) ; modele en base, relu par l'ecran ;
 *  4. « IMPORTER UNE COMMANDE » : modele pris tout seul au choix du grossiste ; commande en base = fichier, ligne par
 *     ligne (produit, quantite, UG, prix, lot, peremption), numero de BL ; produit inconnu : a reconcilier ;
 *  5. « IMPORTER DES BL » : modele propose ; analyse = fichier ; deux commandes creees = fichier ;
 *  6. fichier sans la colonne « Qté livrée » : refuse avec la raison, aucune commande ; l'ecran du menu Grossiste nomme
 *     la colonne perdue ;
 *  7. suppression : plus propose nulle part ; appel direct avec l'ancien modele refuse ; les six modeles fixes intacts ;
 *  bilan : trois commandes, leurs lignes, ni BL, ni lot en stock, ni mouvement ; stock intact. Delais plafonnes.
 * Lancement seul : node src/test/e2e/grossiste/test-fichiers-import-2412.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ENV = require('../outils/poste');
const { connexion } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const base = (s, plus) => execFileSync('mariadb', [...ENV.MARIADB, '--default-character-set=utf8mb4', ENV.BASE, ...plus, '-e', s], { encoding: 'utf8', maxBuffer: 1 << 27 }).replace(/\r/g, '').replace(/\n$/, '');
const q = (s) => base(s, ['-sN', '--raw']);
const exec = (s) => base(s, []);
const T = String(Date.now()).slice(-6);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const [GID, GNOM] = q(`SELECT CONCAT(g.lg_GROSSISTE_ID, '|', g.str_LIBELLE) FROM t_grossiste g WHERE g.str_STATUT = 'enable'
  AND NOT EXISTS (SELECT 1 FROM modele_fichier_grossiste m WHERE m.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID AND m.statut = 'enable')
  AND (g.str_LIBELLE LIKE 'LABOREX%' OR g.str_LIBELLE LIKE 'UBIPHARM%') ORDER BY g.str_LIBELLE LIMIT 1`).split('|');
const P = q(`SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP) FROM t_famille f
  JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'
  WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_PAF > 0 AND f.int_PRICE > 0 AND LENGTH(f.int_CIP) = 7
  AND (SELECT COUNT(*) FROM t_famille y WHERE y.int_CIP LIKE CONCAT(f.int_CIP, '%') OR y.int_EAN13 LIKE CONCAT(f.int_CIP, '%')) = 1
  AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste z WHERE z.str_CODE_ARTICLE LIKE CONCAT(f.int_CIP, '%') AND z.lg_FAMILLE_ID <> f.lg_FAMILLE_ID)
  GROUP BY f.lg_FAMILLE_ID ORDER BY f.lg_FAMILLE_ID DESC LIMIT 5`).split('\n').filter(Boolean).map((l) => { const [id, cip] = l.split('|'); return { id, cip }; });
const L = P.map((p, i) => ({ id: p.id, cip: p.cip, nom: 'ZZE2E FICHIER ' + i, qte: i + 1, ug: i % 3, pa: 1200 + i * 137, pv: 1700 + i * 211, tva: i % 2 ? 18 : 0, lot: i === 1 ? '' : 'ZL' + T + i, per: i === 1 ? '' : '3' + (i % 2) + '/12/2028' }));
const TITRES = ['Prix achat', 'Réf. BL', 'Désignation', 'Unités gratuites', 'Code CIP', 'Taux', 'Qté livrée', 'Prix public', 'N° lot', 'Péremption'];
const ligne = (l, bl) => [l.pa + ',00', bl, l.nom, l.ug, l.cip, l.tva, l.qte, l.pv + ',00', l.lot, l.per];
const fichierDe = (lignes, sans) => [TITRES, ...lignes].map((x) => x.filter((_, k) => k !== sans).join('|')).join('\r\n') + '\r\n';
const BL1 = 'ZC' + T + 'A', BL2 = 'ZC' + T + 'B', BL3 = 'ZC' + T + 'C';
/* code absent de toutes les fiches et de tous les codes grossiste (sur plaque, un code tire au hasard existait) */
const CIP_INCONNU = Array.from({ length: 50 }, (_, i) => String(9900000 + (Number(T) * 7 + i * 131) % 99999)).find((c) => q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '%${c}%' OR int_EAN13 LIKE '%${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '%${c}%')`) === '0');
const INCONNU = { id: null, cip: CIP_INCONNU, nom: 'ZZE2E INCONNU', qte: 7, ug: 0, pa: 500, pv: 700, tva: 0, lot: 'ZLX', per: '31/01/2029' };
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-fic2412-'));
const ecrire = (nom, t) => { const f = path.join(DOSSIER, nom); fs.writeFileSync(f, t, 'latin1'); return f; };
const F1 = ecrire('bl.exemple.csv', fichierDe([...L.map((l) => ligne(l, BL1)), ligne(INCONNU, BL1)]));
const F2 = ecrire('masse.csv', fichierDe([...L.slice(0, 3).map((l) => ligne(l, BL2)), ...L.slice(2).map((l) => ligne(l, BL3))]));
const F3 = ecrire('sans-quantite.csv', fichierDe(L.map((l) => ligne(l, BL1)), 6));
const F4 = ecrire('gros.csv', fichierDe(Array.from({ length: 5000 }, (_, i) => ligne(L[i % L.length], 'ZG' + (i % 40)))));
const TABLES = ['t_order', 't_order_detail', 't_bon_livraison', 't_bon_livraison_detail', 't_lot', 'hmvtproduit', 'mvttransaction', 'modele_fichier_grossiste'];
const compter = () => Object.fromEntries(TABLES.map((t) => [t, Number(q('SELECT COUNT(*) FROM ' + t))]));
const stock = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_STOCK_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${P.map((p) => "'" + p.id + "'").join(',')})`);
const droit = privilegeEssai(q, exec, ENV.LOGIN, 'P_IMPORT_BL_MASSE');
const commandesDuTest = () => q(`SELECT DISTINCT o.lg_ORDER_ID FROM t_order o WHERE o.dt_CREATED >= '${DEBUT}' AND (o.str_REF_BL_IMPORT IN ('${BL1}','${BL2}','${BL3}'))`).split('\n').filter(Boolean);
function retirer() {
  const ids = commandesDuTest().map((x) => "'" + x + "'").join(',') || "''";
  for (const o of [`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${ids})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${ids})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${ids})`,
    `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN (${ids})`, `DELETE FROM modele_fichier_grossiste WHERE nom LIKE 'ZZE2E ${T}%'`,
    `UPDATE t_parameters SET str_VALUE = '${COMPTEUR}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`]) {
    try { exec(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  droit.reprendre();
  fs.rmSync(DOSSIER, { recursive: true, force: true });
}
/* lignes d'une commande : produit:quantite:UG:prix:lot:peremption */
const enBase = (id) => q(`SELECT CONCAT_WS('~', lg_FAMILLE_ID, int_NUMBER, IFNULL(ug, 0), int_PAF_DETAIL, int_PRICE_DETAIL, IFNULL(lots, '[]')) FROM t_order_detail WHERE lg_ORDER_ID = '${id}'`).split('\n').filter(Boolean).map((l) => {
  const [f, n, ug, pa, pv, lots] = l.split('~'); const o = (JSON.parse(lots) || [])[0] || {};
  return [f, n, ug, pa, pv, o.numeroLot || '', o.datePeremption || ''].join(':') + (JSON.parse(lots) || []).slice(1).map((y) => '+' + y.numeroLot).join('');
}).sort().join(' ');
const attendu = (l) => l.map((x) => [x.id, x.qte, x.ug, x.pa, x.pv, x.lot, x.per].join(':')).sort().join(' ');

(async () => {
  ok('Précondition : 5 produits sans ambiguïté, un grossiste sans modèle réglé', P.length === 5 && !!GID, P.length + ' ' + GNOM);
  droit.accorder();
  const b = await ENV.lancer(chromium);
  const err = [];
  const s0 = stock(), avant = compter();
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await connexion(p, ENV.LOGIN, 'e2etest');
    const O = 'grossistefichiersimport';
    const val = (id) => p.evaluate(([o, i]) => { const c = Ext.ComponentQuery.query(o)[0].down('#' + i); return c.getValue ? c.getRawValue ? [c.getValue(), c.getRawValue()] : c.getValue() : null; }, [O, id]);
    const etat = () => p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#fiEtat').getEl().dom.innerText, O);
    const attendreEtat = async (re, ms) => { const f = Date.now() + (ms || 20000); let t = ''; while (Date.now() < f) { t = await etat(); if (re.test(t)) { return t; } await p.waitForTimeout(100); } return 'ABSENT : ' + t; };
    const bouton = async (id) => { const i = await p.evaluate(([o, x]) => Ext.ComponentQuery.query(o)[0].down('#' + x).getId(), [O, id]); await p.locator('#' + i).click(); };
    const deposer = (f) => p.locator('[id^=grossistefichiersimport] input[type=file]').first().setInputFiles(f);
    const ouvrirGrossistes = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('grossistemanager', 'Grossiste', ''));
      await p.waitForFunction(() => { const g = Ext.getCmp('gridPrincipalID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 40000 });
      const r = p.locator('.x-grid-row').filter({ visible: true, hasText: GNOM }).first();
      if (!await r.count()) {
        await p.locator('input[name=grossiste]').filter({ visible: true }).first().fill(GNOM); await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
      }
      await r.locator('img[data-qtip="Configurer les fichiers"]').click();
      await p.waitForFunction((o) => { const c = Ext.ComponentQuery.query(o)[0]; return c && c.isVisible(true) && c.rubriques && !c.down('#fiNouveau').isDisabled(); }, O, { timeout: 20000 });
    };

    /* 1 et 2 */
    await ouvrirGrossistes();
    ok('1. « Configurer les fichiers » ouvre l\'onglet sur ce grossiste', (await val('fiGrossiste'))[1] === GNOM && /Nouveau modèle/.test(await etat()), (await val('fiGrossiste'))[1] + ' / ' + await etat());
    let t0 = Date.now();
    await deposer(F1);
    const e1 = await attendreEtat(/Colonnes proposées|ABSENT|lu/);
    const dPro = Date.now() - t0;
    const proposes = {}; for (const r of ['CODE', 'QUANTITE', 'UG', 'PRIX_ACHAT', 'PRIX_PUBLIC', 'NUMERO_BL', 'DESIGNATION', 'TVA', 'LOT', 'PEREMPTION']) { proposes[r] = ((await val('col-' + r))[1] || '').replace(/^\w+ : /, ''); }
    ok('2. Colonnes proposées par leur titre, séparateur et décimale reconnus', JSON.stringify(proposes) === JSON.stringify({ CODE: 'Code CIP', QUANTITE: 'Qté livrée', UG: 'Unités gratuites', PRIX_ACHAT: 'Prix achat', PRIX_PUBLIC: 'Prix public', NUMERO_BL: 'Réf. BL', DESIGNATION: 'Désignation', TVA: 'Taux', LOT: 'N° lot', PEREMPTION: 'Péremption' })
      && (await val('fiSeparateur'))[0] === '|' && (await val('fiDecimale'))[0] === ',', e1 + ' ' + JSON.stringify(proposes));
    const visibles = await p.evaluate((o) => ['fiEssayer', 'fiEnregistrer', 'fiNom', 'fiFichier', 'col-CODE'].filter((i) => { const c = Ext.ComponentQuery.query(o)[0].down('#' + i), r = c.getEl().dom.getBoundingClientRect(); const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(r.bottom <= innerHeight && r.right <= innerWidth && x && c.getEl().dom.contains(x)); }), O);
    ok('Ergonomie 1280×600 : boutons et champs visibles, non recouverts', visibles.length === 0, visibles.join(','));
    await p.evaluate((o) => { const c = Ext.ComponentQuery.query(o)[0].down('#fiPrixNuls'); c.getEl().dom.scrollIntoView({ block: 'nearest' }); }, O);
    ok('Ergonomie : la dernière option du réglage s\'atteint par défilement', await p.evaluate((o) => { const f = Ext.ComponentQuery.query(o)[0].down('#fiReglage').body.dom.getBoundingClientRect(), r = Ext.ComponentQuery.query(o)[0].down('#fiPrixNuls').getEl().dom.getBoundingClientRect(); return r.bottom <= f.bottom + 1 && r.top >= f.top; }, O));
    if (process.env.E2E_CAPTURES) { await p.screenshot({ path: path.join(process.env.E2E_CAPTURES, 'fichiers-2412-proposition.png') }); }
    t0 = Date.now();
    await bouton('fiEssayer');
    const e2 = await attendreEtat(/Fichier lu|refusé/);
    const essai = await p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#fiResultat').getStore().getRange().map((r) => [r.get('bl'), r.get('code'), r.get('designation'), r.get('quantite'), r.get('ug'), r.get('prixAchat'), r.get('prixPublic'), r.get('lot'), r.get('peremption'), r.get('reconnu')].join(':')), O);
    ok('2. « Essayer » = fichier, ligne par ligne ; seul le produit inconnu est « Non reconnu »', JSON.stringify(essai) === JSON.stringify([...L, INCONNU].map((l) => [BL1, l.cip, l.nom, l.qte, l.ug, l.pa, l.pv, l.lot, l.per, !!l.id].join(':'))), e2 + ' ' + essai.join(' '));
    ok('2. Le lot d\'un produit non reconnu est annoncé comme à saisir', /lot sera à saisir/.test(e2), e2);
    const haut = await p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#fiReglage').body.dom.clientHeight, O);
    ok('Ergonomie 1280×600 : au moins 180 px pour le réglage, message affiché', haut >= 180, haut);
    const ht = [...L, INCONNU].reduce((s, l) => s + l.qte * l.pa, 0);
    ok('2. Totaux de l\'essai = fichier', e2.replace(/[\s\u00a0\u202f,.]/g, '').includes(String(ht)) && e2.includes(' ' + [...L, INCONNU].reduce((s, l) => s + l.qte, 0) + ' unités'), ht + ' / ' + e2);
    if (process.env.E2E_CAPTURES) { await p.screenshot({ path: path.join(process.env.E2E_CAPTURES, 'fichiers-2412-essai.png') }); }
    ok('2. Proposer et essayer n\'écrivent rien', JSON.stringify(compter()) === JSON.stringify(avant));

    /* 3 */
    await bouton('fiEnregistrer');
    ok('3. Sans nom : refus dit à l\'écran, sans fenêtre', /nom au modèle/.test(await etat()) && await p.evaluate(() => !Ext.Msg.isVisible()), await etat());
    const nomId = await p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#fiNom').inputEl.dom.id, O);
    await p.fill('#' + nomId, 'ZZE2E ' + T + ' <b>x</b>');
    await bouton('fiEnregistrer'); await p.waitForTimeout(700); await bouton('fiEnregistrer');
    ok('3. Nom avec du HTML : refusé', /ne peut pas contenir/.test(await attendreEtat(/ne peut pas/)) && q(`SELECT COUNT(*) FROM modele_fichier_grossiste WHERE nom LIKE 'ZZE2E ${T}%'`) === '0', await etat());
    await p.fill('#' + nomId, 'ZZE2E ' + T);
    await p.waitForTimeout(400);
    await bouton('fiEnregistrer'); await p.waitForTimeout(700);
    ok('3. Premier clic : rien d\'enregistré', q(`SELECT COUNT(*) FROM modele_fichier_grossiste WHERE nom LIKE 'ZZE2E ${T}%'`) === '0');
    await bouton('fiEnregistrer');
    const e3 = await attendreEtat(/créé\./);
    const MID = q(`SELECT id FROM modele_fichier_grossiste WHERE nom LIKE 'ZZE2E ${T}%' AND statut = 'enable' AND lg_GROSSISTE_ID = '${GID}'`);
    ok('3. Modèle enregistré pour ce grossiste, relu par l\'écran', !!MID && (await val('fiModele'))[0] === MID && /Qté livrée/.test((await val('col-QUANTITE'))[1]), e3 + ' ' + MID);

    /* 4 */
    const commandes = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
      await p.waitForFunction(() => Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
    };
    const fleche = async (racine, sel) => { const id = await p.evaluate(([r, s]) => Ext.getCmp(r).down(s).getEl().down('.x-form-trigger').id, [racine, sel]); await p.locator('#' + id).click(); };
    const liste = (racine, sel) => p.evaluate(([r, s]) => Ext.getCmp(r).down(s).getStore().getRange().map((x) => x.get('name')), [racine, sel]);
    const importer = async (f, verifier) => {
      await commandes();
      await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
      const fixes = await liste('xlsxdialog', '[name=modeBL]');
      await p.locator('#xlsxdialog input[type=file]').setInputFiles(f);
      await fleche('xlsxdialog', '[name=lg_GROSSISTE_ID]');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: GNOM }).first().click();
      if (verifier) { await p.waitForFunction(() => /^PERSO:/.test(Ext.getCmp('xlsxdialog').down('[name=modeBL]').getValue() || ''), null, { timeout: 10000 }).catch(() => {}); } else { await p.waitForTimeout(1500); }
      const choisi = await p.evaluate(() => { const c = Ext.getCmp('xlsxdialog').down('[name=modeBL]'); return [c.getValue(), c.getRawValue()]; });
      const apres = await liste('xlsxdialog', '[name=modeBL]');
      let o = {};
      if (f && verifier) {
        const rep = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
        await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
        const corps = await (await rep).text();
        try { o = JSON.parse(corps); } catch (e) { o = { corps }; }
        await p.waitForFunction(() => Ext.Msg.isVisible(), null, { timeout: 15000 }).catch(() => {});
        o.message = await p.evaluate(() => Ext.Msg.isVisible() ? Ext.Msg.getEl().dom.innerText : '');
        await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.hide(); } });
      }
      await p.waitForTimeout(500);
      await p.evaluate(() => { const w = Ext.getCmp('xlsxdialog'); if (w) { w.close(); } });
      return Object.assign(o, { fixes, apres, choisi });
    };
    const i1 = await importer(F1, true);
    ok('4. Grossiste choisi : son modèle est pris, les six modèles fixes restent', i1.choisi[0] === 'PERSO:' + MID && i1.fixes.length === 6 && JSON.stringify(i1.apres) === JSON.stringify(['PERSO:' + MID, ...i1.fixes]), JSON.stringify([i1.choisi, i1.apres]));
    ok('4. Commande en base = fichier : produit, quantité, UG, prix, lot, péremption', !!i1.orderId && enBase(i1.orderId) === attendu(L), enBase(i1.orderId || '') + ' / ' + attendu(L));
    ok('4. Numéro de BL : réponse = base = fichier', i1.numeroBl === BL1 && q(`SELECT str_REF_BL_IMPORT FROM t_order WHERE lg_ORDER_ID = '${i1.orderId}'`) === BL1, i1.numeroBl);
    const nr = (i1.nonReconnus || [])[0] || {};
    ok('4. Produit inconnu proposé à la réconciliation avec les valeurs du fichier', (i1.nonReconnus || []).length === 1 && nr.cip === INCONNU.cip && nr.cmdeL === 7 && nr.prixAchat === 500 && nr.prixUn === 700 && nr.facture === BL1, JSON.stringify(nr));

    /* Codex 6 et 15 : deux postes */
    const poster = (route, champs) => p.evaluate(async ([r, c]) => { const f = new FormData(); Object.keys(c).forEach((k) => (k === 'fichier' ? f.append(k, new Blob([c[k]]), 'x.csv') : f.append(k, c[k]))); return (await fetch('../api/v1/commande/import-bl/' + r, { method: 'POST', body: f })).json(); }, [route, champs]);
    const enreg = (o) => p.evaluate(async (c) => (await fetch('../api/v1/grossiste-fichiers/enregistrer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json(), o);
    const lire = () => p.evaluate(async (g) => (await (await fetch('../api/v1/grossiste-fichiers?grossisteId=' + g)).json()).data[0], GID);
    const m0 = await lire(), champsM = { fichier: fs.readFileSync(F2, 'latin1'), modele: 'PERSO:' + MID, grossiste: GID };
    const an = await poster('analyse', champsM);
    const r2 = JSON.parse(JSON.stringify(m0.reglage)); r2.ignorerSansCode = true;
    const p1 = await enreg({ id: MID, version: m0.version, grossisteId: GID, nom: m0.nom, reglage: r2 });
    const p2 = await enreg({ id: MID, version: m0.version, grossisteId: GID, nom: m0.nom, reglage: m0.reglage });
    ok('Deux postes : le second enregistrement, sur un réglage dépassé, est refusé', p1.success && !p2.success && /autre poste/.test(p2.msg) && (await lire()).reglage.ignorerSansCode === true, JSON.stringify([p1, p2]));
    const cr = await poster('creation', Object.assign({ numeros: JSON.stringify([BL2]), versionModele: an.versionModele }, champsM));
    ok('Modèle modifié entre l\'analyse et la création : rien n\'est créé, nouvelle analyse demandée', !!an.versionModele && !cr.success && /Analyser/.test(JSON.stringify(cr)) && q(`SELECT COUNT(*) FROM t_order WHERE str_REF_BL_IMPORT = '${BL2}'`) === '0', JSON.stringify(cr));
    const m1 = await lire();
    const n1 = await enreg({ id: MID, version: m1.version, grossisteId: GID, nom: m0.nom + ' bis', reglage: m1.reglage });
    const n2 = await enreg({ id: MID, version: m1.version, grossisteId: GID, nom: m0.nom, reglage: m1.reglage });
    ok('Deux postes : un changement de nom n\'est pas écrasé non plus', n1.success && !n2.success && (await lire()).nom === m0.nom + ' bis', JSON.stringify([n1, n2]));
    await enreg({ id: MID, version: (await lire()).version, grossisteId: GID, nom: m0.nom, reglage: m0.reglage });

    /* 5 */
    await commandes();
    await p.getByText('IMPORTER DES BL', { exact: true }).first().click();
    await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
    await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(F2);
    await fleche('fenetreImportBlMasse', '#grossisteBl');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: GNOM }).first().click();
    await p.waitForFunction(() => /^PERSO:/.test(Ext.getCmp('fenetreImportBlMasse').down('#modeleBl').getValue() || ''), null, { timeout: 10000 }).catch(() => {});
    const rm = p.waitForResponse((r) => r.url().includes('import-bl/analyse'), { timeout: 60000 }).catch(() => null);
    await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
    await rm; await p.waitForTimeout(1200);
    const bls = await p.evaluate(() => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().getRange().map((r) => r.get('numero') + ':' + r.get('unites')).join(' '));
    const u = (l) => l.reduce((s, x) => s + x.qte + x.ug, 0);
    ok('5. Import en masse, analyse = fichier (deux BL, unités gratuites comprises)', bls === `${BL2}:${u(L.slice(0, 3))} ${BL3}:${u(L.slice(2))}`, bls);
    const rc = p.waitForResponse((r) => r.url().includes('import-bl/creation'), { timeout: 60000 });
    await p.locator('#fenetreImportBlMasse .x-btn').filter({ hasText: /Importer les/ }).first().click(); await p.waitForTimeout(700);
    await p.locator('#fenetreImportBlMasse .x-btn').filter({ hasText: 'Confirmer' }).first().click();
    const tc = await (await rc).text(); await p.waitForTimeout(800);
    const idDe = (n) => q(`SELECT lg_ORDER_ID FROM t_order WHERE str_REF_BL_IMPORT = '${n}'`);
    ok('5. Deux commandes en base = fichier, lots compris', enBase(idDe(BL2)) === attendu(L.slice(0, 3)) && enBase(idDe(BL3)) === attendu(L.slice(2)), tc.slice(0, 200) + ' ' + enBase(idDe(BL2)));
    await p.evaluate(() => { const w = Ext.getCmp('fenetreImportBlMasse'); if (w) { w.close(); } });
    const a5 = compter();
    ok('Bilan : 3 commandes, 11 lignes, 1 modèle ; ni BL, ni lot, ni mouvement ; stock intact', a5.t_order - avant.t_order === 3 && a5.t_order_detail - avant.t_order_detail === 11 && a5.modele_fichier_grossiste - avant.modele_fichier_grossiste === 1
      && TABLES.slice(2, 7).every((t) => a5[t] === avant[t]) && stock() === s0, JSON.stringify(TABLES.map((t) => a5[t] - avant[t])));

    /* 6 */
    const i3 = await importer(F3, true);
    ok('6. Colonne disparue : import refusé avec la raison, à l\'écran', i3.success === false && /Qté livrée|qte livree/i.test(i3.message) && /absente/.test(i3.message), i3.message);
    ok('6. Rien n\'est écrit', JSON.stringify(compter()) === JSON.stringify(a5));
    await ouvrirGrossistes();
    await p.waitForFunction((o) => !!Ext.ComponentQuery.query(o)[0].modeleId, O, { timeout: 10000 });
    await deposer(F3);
    const e6 = await attendreEtat(/n'a plus|sont dans ce fichier/);
    ok('6. Le menu Grossiste nomme la colonne perdue ; les autres choix sont gardés', /Qté livrée/.test(e6) && /Code CIP/.test((await val('col-CODE'))[1]) && !(await val('col-QUANTITE'))[0], e6);
    t0 = Date.now();
    await deposer(F4);
    await attendreEtat(/sont dans ce fichier/);
    ok('Réglage conservé après un fichier incomplet (rien enregistré)', q(`SELECT reglage LIKE '%"QUANTITE":%' FROM modele_fichier_grossiste WHERE id = '${MID}'`) === '1');

    const F5 = ecrire('html.csv', fichierDe([ligne(Object.assign({}, L[0], { qte: '<img src=x onerror=alert(1)>' }), BL1)]));
    const i5 = await importer(F5, true);
    ok('6. Valeur HTML dans le fichier : refus affiché en texte', i5.success === false && i5.message.includes('<img src=x'), i5.message);

    /* 7 */
    await ouvrirGrossistes();
    await p.waitForFunction((o) => !!Ext.ComponentQuery.query(o)[0].modeleId, O, { timeout: 10000 });
    await deposer(F4); await attendreEtat(/sont dans ce fichier/);
    t0 = Date.now(); await bouton('fiEssayer'); const e7 = await attendreEtat(/Fichier lu|refusé/, 30000); const dEssai = Date.now() - t0;
    ok('Délais : proposition < 5 s, essai de 5 000 lignes < 8 s', dPro < 5000 && dEssai < 8000 && /5.?000 lignes/.test(e7), dPro + ' ms, ' + dEssai + ' ms, ' + e7);
    await bouton('fiSupprimer'); await p.waitForTimeout(700); await bouton('fiSupprimer');
    await attendreEtat(/Nouveau modèle/);
    ok('7. Modèle supprimé (ligne gardée, inactive)', q(`SELECT statut FROM modele_fichier_grossiste WHERE id = '${MID}'`) === 'delete');
    const i7 = await importer(F1, false);
    ok('7. Sans modèle réglé : les six modèles fixes, rien d\'autre, rien de choisi d\'office', JSON.stringify(i7.apres) === JSON.stringify(i7.fixes) && i7.fixes.length === 6 && !i7.choisi[0], JSON.stringify(i7.apres));
    const direct = await p.evaluate(async ([m, g]) => { const f = new FormData(); f.append('fichier', new Blob(['a|b']), 'x.csv'); f.append('modeBL', m); f.append('lg_GROSSISTE_ID', g); return (await fetch('../commande?action=import', { method: 'POST', body: f })).text(); }, ['PERSO:' + MID, GID]);
    ok('7. Appel direct avec le modèle supprimé : refusé', /n'existe plus/.test(direct) && JSON.stringify(compter()) === JSON.stringify(a5), direct);
    const sans = await fetch(ENV.BASE_URL || (process.env.BASE || 'http://localhost:8080/prestige') + '/api/v1/grossiste-fichiers?grossisteId=' + GID).then((r) => r.text()).catch((e) => e.message);
    ok('Sans connexion : aucun modèle donné', !sans.includes('"reglage"'), sans.slice(0, 160));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally { await b.close().catch(() => {}); retirer(); }
  ok('Données d\'essai retirées', commandesDuTest().length === 0 && q(`SELECT COUNT(*) FROM modele_fichier_grossiste WHERE nom LIKE 'ZZE2E ${T}%'`) === '0' && stock() === s0);
  const ko = res.filter((x) => !x).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0);
})();
