/* RETOURS DU 07/12, POINT 1 : ASSOCIATION D'UNE LIGNE DE BL A UN PRODUIT CONNU D'UN AUTRE GROSSISTE.
 *
 * Cas de l'officine : produit connu chez Ubipharm (LABOREX) par son code (3232018), BL DPCI au code 37373701 : a
 * l'association, le code DPCI remplacait le code du produit. Il doit s'AJOUTER comme code du grossiste du BL.
 * Par le vrai chemin (compte d'essai, vrais clics) :
 *  - deux produits crees par la reconciliation d'un BL Ubipharm (codes X1 et X2 de 7 chiffres) ;
 *  - BL DPCI : Y1 (7 chiffres, meme longueur qu'un CIP) associe au produit 1 ; Z2 (8 chiffres) associe au produit 2
 *    par le premier choix de la fenetre « Type de code détecté » ;
 *  - confirmation dans le bouton « Associer le produit sélectionné », sans fenetre (Y1) ;
 * Rapprochement ecran / base / imports suivants :
 *  - fiche (base) : CIP et EAN13 inchanges ; code Ubipharm inchange ; code DPCI = code du BL ; recherche de
 *    l'ecran « Associer » : le CIP affiche reste celui d'Ubipharm ;
 *  - un nouveau BL DPCI (Y1, Z2) et un nouveau BL Ubipharm (X1, X2) reconnaissent tous les deux les produits ;
 * Bilan avant / apres de l'association : exactement une ligne produit-grossiste DPCI de plus par produit, une ligne de
 * commande (quantite, prix d'achat), rien d'autre sur la fiche.
 * Tout est retire a la fin (produits, commandes, traces d'import, numero de commande, fichiers de verification).
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-assoc-0712';
const gros = (lib) => q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = '${lib}' AND str_STATUT = 'enable' LIMIT 1`);
const G = { DPCI: gros('DPCI'), UBI: gros('LABOREX-CI YOP') };
const TABLES = q("SELECT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME"
  + " WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID' AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY 1").split(/\r?\n/).filter(Boolean);

const codesPris = new Set();
function codeLibre(longueur) {
  for (;;) {
    const c = (longueur === 8 ? '989' : '99') + String(10000 + Math.floor(Math.random() * 89999));
    if (codesPris.has(c)) { continue; }
    const n = q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')`);
    if (n === '0') { codesPris.add(c); return c; }
  }
}
const ids = () => q(`SELECT IFNULL(GROUP_CONCAT(DISTINCT f.lg_FAMILLE_ID), '') FROM t_famille f LEFT JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID
  WHERE f.str_NAME LIKE '${MARQUE} ASSOC %' OR f.int_CIP IN (${[...codesPris].map((c) => "'" + c + "'").join(',') || "''"})`).split(',').filter(Boolean);
const commandes = [];
let parametre = null;

function retirer() {
  const l = ids().map((x) => "'" + x + "'").join(',');
  if (l) {
    for (const t of TABLES.filter((x) => x !== 't_famille')) { exec(`DELETE FROM \`${t}\` WHERE lg_FAMILLE_ID IN (${l})`); }
    exec(`DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${l})`);
  }
  for (const c of commandes) {
    exec(`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${c}';`);
  }
  if (parametre !== null) {
    exec("UPDATE t_parameters SET str_VALUE = '" + parametre.replace(/'/g, "''") + "' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  }
  try {
    for (const f of fs.readdirSync(WEB_INF).filter((x) => x.startsWith(NOM))) { fs.unlinkSync(path.join(WEB_INF, f)); }
  } catch (e) { /* dossier absent */ }
}

const csvUbi = (L) => 'Etab;Facture;Ligne;Code;Designation;Cmde;UG;Livree;PA;PV;NCmd;TVA\r\n'
  + L.map((l, i) => ['E', 'F' + MARQUE, i + 1, l.code, l.des, l.qte, 0, l.qte, l.pa + '.0', l.pv + '.0', 'C1', '18.0'].join(';')).join('\r\n') + '\r\n';
const csvDpci = (L, bl) => L.map((l, i) => [i + 1, l.des, l.code, l.pa.toFixed(1), l.pv.toFixed(1), '18.0', l.qte, l.qte, bl, ''].join(';')).join('\r\n') + '\r\n';
/* fiche et codes du produit : CIP | EAN13 | code Ubipharm (statut) | code DPCI (statut) | nb lignes produit-grossiste */
const fiche = (id) => q(`SELECT CONCAT_WS('|', f.int_CIP, IFNULL(f.int_EAN13, ''), f.str_NAME,
  IFNULL((SELECT GROUP_CONCAT(CONCAT(str_CODE_ARTICLE, ':', str_STATUT)) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = f.lg_FAMILLE_ID AND lg_GROSSISTE_ID = '${G.UBI}'), '-'),
  IFNULL((SELECT GROUP_CONCAT(CONCAT(str_CODE_ARTICLE, ':', str_STATUT)) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = f.lg_FAMILLE_ID AND lg_GROSSISTE_ID = '${G.DPCI}'), '-'),
  (SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = f.lg_FAMILLE_ID)) FROM t_famille f WHERE f.lg_FAMILLE_ID = '${id}'`).split('|');

(async () => {
  ok('Préconditions : grossistes DPCI et Ubipharm (LABOREX-CI YOP)', G.DPCI && G.UBI, JSON.stringify(G));
  parametre = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  const P1 = { des: MARQUE + ' ASSOC DOLIPRANE 500MG CPR B16', x: codeLibre(7), y: codeLibre(7), pa: 615, pv: 820, qteUbi: 3, qteDpci: 6 };
  const P2 = { des: MARQUE + ' ASSOC AMOXICILLINE 1G B12', x: codeLibre(7), y: codeLibre(8), pa: 1430, pv: 1890, qteUbi: 2, qteDpci: 5 };
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-assoc-'));
  const ecrire = (nom, texte) => { const f = path.join(dossier, NOM + '-' + nom + '.csv'); fs.writeFileSync(f, texte); return f; };

  const { b, p, erreurs } = await C.connecter();
  const fenetre = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /Réconciliation/.test(x.title || '') && x.isVisible())[0]; return w ? w.id : null; });
  const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();
  const importer = async (fichier, modele, grossiste, reconciliation) => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
    await p.locator('text=IMPORTER UNE COMMANDE').first().click({ timeout: 30000 });
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('formImport') && Ext.getCmp('formImport').rendered, null, { timeout: 15000 });
    await p.setInputFiles('#xlsxdialog input[type=file]', fichier);
    const champ = (n) => p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').inputEl.id, n);
    await p.click('#' + await champ('modeBL'));
    await p.keyboard.type(modele.slice(0, 4));
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + modele + '$') }).first().click();
    await p.click('#' + await champ('lg_GROSSISTE_ID'));
    await p.keyboard.type(grossiste);
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + grossiste + '$') }).first().click({ timeout: 20000 });
    const id = await p.evaluate(() => Ext.getCmp('formImport').down('button[text=Importer]').id);
    const [reponse] = await Promise.all([
      p.waitForResponse((r) => r.url().includes('/commande?action=import'), { timeout: 120000 }),
      p.click('#' + id),
    ]);
    const corps = JSON.parse(await reponse.text());
    if (corps.orderId) { commandes.push(corps.orderId); }
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 20000 });
    if (reconciliation) {
      await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 20000 });
      await p.waitForLoadState('networkidle').catch(() => {});
      await p.waitForTimeout(1200);
    }
    return corps;
  };
  const fermer = async () => {
    await p.locator('.x-window .x-btn').filter({ visible: true, hasText: /^\s*Terminer\s*$/ }).last().click();
    await p.waitForFunction(() => !Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 10000 });
  };
  const statut = (code) => p.evaluate(([id, c]) => { const s = Ext.getCmp(id).getGrid().getStore(); const r = s.getAt(s.findExact('cip', c)); return r ? r.get('statut') : null; }, [fenetreId, code]);
  /* « Associer » d'une ligne, recherche du produit par son code, selection dans la liste */
  const ouvrirAssocier = async (ligne, recherche) => {
    await p.locator('#' + fenetreId + ' .x-grid-row').filter({ hasText: ligne.code }).first().locator('text=Associer').first().click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /^Associer/.test(w.title || '') && w.isVisible()), null, { timeout: 10000 });
    const dlg = await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => /^Associer/.test(w.title || '') && w.isVisible())[0].id);
    /* la fenetre met le curseur dans « Rechercher » apres son affichage (250 ms) en selectionnant le texte : on attend */
    await p.waitForTimeout(700);
    await p.click('#' + await p.evaluate((d) => Ext.getCmp(d).down('#searchField').inputEl.id, dlg));
    await p.keyboard.type(recherche, { delay: 30 });
    await p.waitForFunction((d) => Ext.getCmp(d).down('#resultGrid').getStore().getCount() > 0, dlg, { timeout: 20000 }).catch(async (x) => {
      const etat = await p.evaluate((d) => ({ valeur: Ext.getCmp(d).down('#searchField').getValue(), n: Ext.getCmp(d).down('#resultGrid').getStore().getCount() }), dlg);
      const api = await p.evaluate(async (t) => (await fetch('../api/v1/commande/produits-reconciliation?query=' + t)).text(), recherche);
      throw new Error('recherche sans résultat : ' + JSON.stringify(etat) + ' API ' + api.slice(0, 300) + ' stock ' + q(`SELECT CONCAT_WS(',', s.lg_EMPLACEMENT_ID, s.int_NUMBER_AVAILABLE) FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE f.int_CIP = '${recherche}'`)
        + ' emplacement du compte ' + q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${require('../outils/poste').LOGIN}'`));
    });
    await p.waitForTimeout(400);
    const vus = await p.evaluate((d) => Ext.getCmp(d).down('#resultGrid').getStore().getRange().map((r) => [r.get('intCIP'), r.get('strNAME')]), dlg);
    await p.locator('#' + dlg + ' .x-grid-row').first().click();
    return { dlg, vus };
  };
  const boutonAssocier = (dlg) => p.locator('#' + dlg + ' .x-btn').filter({ hasText: /Associer le produit|Confirmer/ }).first();
  const associe = (code) => p.waitForFunction(([id, c]) => { const s = Ext.getCmp(id).getGrid().getStore(); const r = s.getAt(s.findExact('cip', c)); return r && r.get('statut') === 'associe'; }, [fenetreId, code], { timeout: 30000 }).then(() => true, () => false);
  let fenetreId = null;

  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    /* ---------- deux produits connus chez Ubipharm (crees par la reconciliation) ---------- */
    const corpsU = await importer(ecrire('ubi', csvUbi([{ code: P1.x, des: P1.des, qte: P1.qteUbi, pa: P1.pa, pv: P1.pv }, { code: P2.x, des: P2.des, qte: P2.qteUbi, pa: P2.pa, pv: P2.pv }])), 'UBIPHARM', 'LABOREX-CI YOP', true);
    fenetreId = await fenetre();
    await bouton('Vérifier les similarités').click();
    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetreId, { timeout: 60000 });
    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
    await bouton('Créer les produits cochés (2)').click(); await p.waitForTimeout(600);
    await bouton('Confirmer : créer 2 produits ?').click();
    await p.waitForFunction((id) => { const r = Ext.getCmp(id).down('#rapport'); return r.isVisible() && /Création en masse/.test(r.getEl().dom.innerText); }, fenetreId, { timeout: 120000 });
    await fermer();
    P1.id = q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_CIP = '${P1.x}'`);
    P2.id = q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_CIP = '${P2.x}'`);
    const avant1 = fiche(P1.id), avant2 = fiche(P2.id);
    ok('Produits connus chez Ubipharm : CIP = code Ubipharm, ligne Ubipharm au même code, aucun code DPCI',
      avant1[0] === P1.x && avant1[3] === P1.x + ':enable' && avant1[4] === '-' && avant2[0] === P2.x && avant2[3] === P2.x + ':enable' && avant2[4] === '-',
      JSON.stringify({ avant1, avant2, corpsU: corpsU.orderId }));

    /* ---------- BL DPCI : codes inconnus, associes aux produits ---------- */
    const L = [{ code: P1.y, des: 'DOLIPRANE 500 MG CPR BT16 DPCI', qte: P1.qteDpci, pa: P1.pa + 5, pv: P1.pv }, { code: P2.y, des: 'AMOXICILLINE 1G CPR B/12 DPCI', qte: P2.qteDpci, pa: P2.pa - 10, pv: P2.pv }];
    const corpsD = await importer(ecrire('dpci', csvDpci(L, 'BLZZE2EASSOC')), 'DPCI', 'DPCI', true);
    const commande = corpsD.orderId;
    fenetreId = await fenetre();
    ok('BL DPCI : les deux codes DPCI sont inconnus', (corpsD.nonReconnus || []).length === 2, JSON.stringify((corpsD.nonReconnus || []).map((x) => x.cip)));

    /* Y1 (7 chiffres) : ajout du code, confirmation dans le bouton */
    const a1 = await ouvrirAssocier(L[0], P1.x);
    ok('Écran « Associer » : le produit Ubipharm est trouvé par son code, CIP affiché = code Ubipharm', a1.vus.some((v) => v[0] === P1.x && v[1] === P1.des), JSON.stringify(a1.vus));
    await boutonAssocier(a1.dlg).click();
    await p.waitForTimeout(600);
    const arme = await p.evaluate((d) => { const w = Ext.getCmp(d); const bt = w && w.down('#btnAssocier'); return { texte: bt ? bt.getText() : null, boite: Ext.MessageBox.isVisible(), msg: Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.innerText : '' }; }, a1.dlg);
    ok(`Code ${P1.y} (7 chiffres) : premier clic, « Confirmer : ajouter le code ${P1.y} ? » dans le bouton, sans fenêtre, rien d'écrit`,
      arme.texte === `Confirmer : ajouter le code ${P1.y} ?` && !arme.boite && fiche(P1.id).join('|') === avant1.join('|'), JSON.stringify(arme));
    if (arme.boite) {
      /* ancien ecran : fenetre « Mise a jour du code CIP » ; on confirme pour constater l'effet */
      await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /Oui|Yes/ }).first().click();
    } else {
      await boutonAssocier(a1.dlg).click();
    }
    ok(`Ligne ${P1.y} : statut « Associé »`, await associe(P1.y), await statut(P1.y));

    /* Z2 (8 chiffres) : fenetre « Type de code détecté », premier choix */
    const a2 = await ouvrirAssocier(L[1], P2.x);
    await boutonAssocier(a2.dlg).click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Type de code/.test(w.title || '') && w.isVisible()), null, { timeout: 10000 });
    const choix = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /Type de code/.test(x.title || '') && x.isVisible())[0]; return w.query('button').map((x) => x.getText()); });
    ok(`Code ${P2.y} (8 chiffres) : premier choix « Ajouter le code … » (code Ubipharm ${P2.x} conservé)`, /^Ajouter le code/.test(choix[0]) && choix[0].includes(P2.x), JSON.stringify(choix));
    await p.locator('.x-window .x-btn').filter({ visible: true, hasText: /Ajouter le code|Utiliser le code du produit/ }).first().click();
    ok(`Ligne ${P2.y} : statut « Associé »`, await associe(P2.y), await statut(P2.y));

    /* ---------- bilan et rapprochement ---------- */
    for (const [P, avant] of [[P1, avant1], [P2, avant2]]) {
      const f = fiche(P.id);
      ok(`${P.des} : CIP ${P.x} et EAN13 inchangés, code Ubipharm ${P.x} inchangé, code DPCI ${P.y} ajouté (une ligne produit-grossiste de plus)`,
        f[0] === avant[0] && f[1] === avant[1] && f[2] === avant[2] && f[3] === avant[3] && f[4] === P.y + ':enable' && Number(f[5]) === Number(avant[5]) + 1, JSON.stringify({ avant, apres: f }));
      const d = q(`SELECT CONCAT_WS('|', COUNT(*), SUM(int_NUMBER), SUM(ug)) FROM t_order_detail WHERE lg_ORDER_ID = '${commande}' AND lg_FAMILLE_ID = '${P.id}'`);
      ok(`${P.des} : une ligne de commande DPCI de ${P.qteDpci} boîtes`, d === `1|${P.qteDpci}|0`, d);
    }
    ok('Commande DPCI : 2 lignes, rien d\'autre', q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`) === '2');
    await fermer();

    /* nouveaux BL : DPCI puis Ubipharm, tous les codes reconnus */
    const d2 = await importer(ecrire('dpci2', csvDpci(L, 'BLZZE2EASSOC2')), 'DPCI', 'DPCI', false);
    const lu2 = q(`SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID), '') FROM t_order_detail WHERE lg_ORDER_ID = '${d2.orderId}'`);
    ok('Nouveau BL DPCI : les codes DPCI sont reconnus (0 inconnu), lignes sur les deux produits', (d2.nonReconnus || []).length === 0 && lu2 === [P1.id, P2.id].sort().join(','), JSON.stringify({ nr: d2.nonReconnus, lu2 }));
    const u2 = await importer(ecrire('ubi2', csvUbi([{ code: P1.x, des: P1.des, qte: 1, pa: P1.pa, pv: P1.pv }, { code: P2.x, des: P2.des, qte: 1, pa: P2.pa, pv: P2.pv }])), 'UBIPHARM', 'LABOREX-CI YOP', false);
    const lu3 = q(`SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID), '') FROM t_order_detail WHERE lg_ORDER_ID = '${u2.orderId}'`);
    ok('Nouveau BL Ubipharm : les codes Ubipharm sont toujours reconnus', (u2.nonReconnus || []).length === 0 && lu3 === [P1.id, P2.id].sort().join(','), JSON.stringify({ nr: u2.nonReconnus, lu3 }));
    /* contre-verification Codex, point 4 : le produit est deja dans la commande (ligne reconnue par son CIP) et une
       ligne inconnue du meme produit apporte des boites payees ET des UG (ligne d'UG DPCI fusionnee) : les UG
       s'ajoutent a la ligne de commande existante, les boites payees aussi. Code W : 8 chiffres, « Stocker comme
       EAN13 » (le code DPCI Y1 du produit reste en place). */
    const W = codeLibre(8);
    const L3 = [{ code: P1.x, des: P1.des, qte: 2, pa: P1.pa, pv: P1.pv }, { code: W, des: 'DOLIPRANE 500 MG CPR BT16 NOUVEAU CODE', qte: 3, pa: P1.pa + 7, pv: P1.pv },
      { code: W, des: 'DOLIPRANE 500 MG CPR BT16 NOUVEAU CODE', qte: 1, pa: 0, pv: 0 }];
    const d3 = await importer(ecrire('dpci3', csvDpci(L3, 'BLZZE2EASSOC3')), 'DPCI', 'DPCI', true);
    fenetreId = await fenetre();
    const nr3 = (d3.nonReconnus || []).map((x) => [x.cip, Number(x.cmdeL), Number(x.ug)]);
    ok('BL DPCI 3 : produit déjà dans la commande par son CIP ; le nouveau code sort une fois, 3 payées et 1 UG', JSON.stringify(nr3) === JSON.stringify([[W, 3, 1]]), JSON.stringify(nr3));
    const a3 = await ouvrirAssocier({ code: W }, P1.x);
    await boutonAssocier(a3.dlg).click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Type de code/.test(w.title || '') && w.isVisible()), null, { timeout: 10000 });
    await p.locator('.x-window .x-btn').filter({ visible: true, hasText: /Stocker comme EAN13/ }).first().click();
    ok(`Ligne ${W} : statut « Associé »`, await associe(W), await statut(W));
    const l3 = q(`SELECT CONCAT_WS('|', COUNT(*), SUM(int_NUMBER), SUM(ug), SUM(int_PRICE)) FROM t_order_detail WHERE lg_ORDER_ID = '${d3.orderId}' AND lg_FAMILLE_ID = '${P1.id}'`);
    /* contre-verification Codex du 16/12 : chaque ligne a son prix d'achat, comme a l'import (CumulLigneImport) ;
       avant : 5 x ${P1.pa}, les 3 boites a ${P1.pa + 7} etaient comptees au prix de la ligne existante */
    ok(`Ligne de commande existante de ${P1.des} : 2 + 3 = 5 payées, 1 UG (non facturée), montant 2 × ${P1.pa} + 3 × ${P1.pa + 7}`, l3 === `1|5|1|${2 * P1.pa + 3 * (P1.pa + 7)}`, l3);
    await fermer();
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    retirer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Remise en état : produits, commandes, traces d\'import, numéro de commande',
      ids().length === 0
      && commandes.every((c) => q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c}')`) === '0')
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === parametre);
  }
  process.exit(C.bilan() ? 1 : 0);
})();
