/* DEMANDE DU 13/12 (ferke) : MISE EN PLACE DE LA RÉSERVE, recherche du produit principal élargie, et choix du
 * principal au clavier (« Choisir le produit… » : la liste ne s'affichait pas en tapant).
 *
 * 42 fiches « RV » sur 379 restaient « Sans principal ». La recherche essaie désormais, après les règles existantes :
 * même CIP que la fiche, CIP sans zéro de tête, CIP voisin (dernier chiffre), nom proche (même premier mot, mêmes
 * nombres, ressemblance ≥ 70 %). Ces quatre règles sont toujours « à confirmer ». Jamais un autre dosage.
 *
 * Parcours à la souris et au clavier, onglet MAJ RAPIDES de la réserve, à 1280×600 :
 *  1. « Mise en place (import) » d'un CSV de 6 fiches RV (une par cas) ; lignes en base = attendu (principal,
 *     correspondance, fiabilité) ; écran = base ;
 *  2. sur la fiche sans principal : clic sur « Choisir le produit… », frappe d'un NOM au clavier (avec espace), la liste
 *     s'affiche, entière dans la fenêtre, aux trois tailles d'écran (1280×600, 1366×768, 1920×1080) ; choix à la souris :
 *     ligne en base (principal, « choisie ») et cellule à l'écran ;
 *  3. « Abandonner » (question dans le bouton) : la mise en place est supprimée, aucune fiche touchée (bilan).
 * Le test retire tout ce qu'il a créé (produits ZZAUDIT-MEPP-*, mise en place).
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const privilegeEssai = require('../support/privilege-essai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ok, q, exec } = C;

const EMPL = '1';
/* principaux : cle, cip, nom ; fiches RV : cle, cip, nom, stock, principal attendu (cle ou null), correspondance, fiabilite */
const PR = [
  { k: 'GENC', cip: '9797901', nom: 'ZZAUDIT GENC 1G INJ F/1' },
  { k: 'IPEP', cip: '9797902', nom: 'ZZAUDIT IPEP 20MG B/14' },
  { k: 'DOLV', cip: '9797913', nom: 'ZZAUDIT DOLV 500MG EFFV BT/16' },
  { k: 'NOVA', cip: '9797920', nom: 'ZZAUDIT NOVA 500MG CPR BT/20' },
  { k: 'CERE', cip: '9797930', nom: 'ZZAUDIT CERE SACHET DET' },
];
const FR = [
  { k: 1, cip: '9797901', nom: 'RV ZZAUDIT GENC 1G PDRE INJ F/1', stock: 3, pr: 'GENC', corr: 'Même CIP que la fiche', fiab: 'A_CONFIRMER' },
  { k: 2, cip: '09797902', nom: 'RV ZZAUDIT IPEP 20MG CP B/14', stock: 4, pr: 'IPEP', corr: 'CIP sans le zéro de tête', fiab: 'A_CONFIRMER' },
  { k: 3, cip: '9797914', nom: 'RV ZZAUDIT DOLV 500MG CPR EFFV', stock: 5, pr: 'DOLV', corr: 'CIP voisin (dernier chiffre différent)', fiab: 'A_CONFIRMER' },
  { k: 4, cip: '99979790', nom: 'RV ZZAUDIT NOVA 500 MG COMP B/20 RESERVE', stock: 6, pr: 'NOVA', corr: 'Nom proche', fiab: 'A_CONFIRMER' },
  { k: 5, cip: '99979795', nom: 'RV ZZAUDIT NOVA 300 MG COMP B/20', stock: 7, pr: null, corr: 'Aucun produit principal trouvé', fiab: 'SANS_PRINCIPAL' },
  { k: 6, cip: 'R99979796', nom: 'RV ZZAUDIF FERV SACHET AD RESERVE', stock: 8, pr: null, corr: 'Aucun produit principal trouvé', fiab: 'SANS_PRINCIPAL' },
];
const IDP = (k) => 'ZZAUDIT-MEPP-P' + k;
const IDR = (k) => 'ZZAUDIT-MEPP-R' + k;
const TOUS = PR.map((x) => IDP(x.k)).concat(FR.map((x) => IDR(x.k)));
const IDS = TOUS.map((x) => "'" + x + "'").join(',');
const LOGIN = ENV_E2E.LOGIN;
const droitMaj = privilegeEssai(q, exec, LOGIN, 'P_RESERVE_MAJ_RAPIDE');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const lignesQ = (sql) => q(sql).split('\n').filter(Boolean).map((l) => l.replace(/\r/g, '').split('\t'));

function retirer() {
  exec(`DELETE FROM maj_rapide_reserve WHERE id IN (SELECT maj_id FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID IN (${IDS}) OR lg_FAMILLE_SOURCE_ID IN (${IDS}));`
    + ` DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${IDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS});`);
}

function creerProduit(modele, id, cip, nom, rayon) {
  exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modele}';`
    + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${id}', int_CIP = '${cip}', int_EAN13 = NULL, str_NAME = '${nom}', str_DESCRIPTION = '${nom}',`
    + ` bool_RESERVE = 0, lg_FAMILLE_PARENT_ID = '${id}', str_STATUT = 'enable', int_PAF = 100, int_PRICE = 150;`
    + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
    + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modele}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
    + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${id}-S', lg_FAMILLE_ID = '${id}', int_NUMBER = ${rayon}, int_NUMBER_AVAILABLE = ${rayon}, str_STATUT = 'enable';`
    + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
    + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${id}-Y', '${id}', '1', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${rayon});`);
}
const etat = (id) => q(`SELECT CONCAT_WS('|', s.int_NUMBER_AVAILABLE, f.str_STATUT, IFNULL((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID`
  + ` AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '${EMPL}'), '-')) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID`
  + ` AND s.lg_EMPLACEMENT_ID = '${EMPL}' WHERE f.lg_FAMILLE_ID = '${id}'`);
/* lignes : source|principal|fiabilite|correspondance */
const lignesMep = (id) => lignesQ(`SELECT CONCAT_WS('|', lg_FAMILLE_SOURCE_ID, lg_FAMILLE_ID, str_FIABILITE, str_CORRESPONDANCE)`
  + ` FROM maj_rapide_reserve_ligne WHERE maj_id = ${Number(id) || 0} ORDER BY lg_FAMILLE_SOURCE_ID`).map((l) => l[0]);

(async () => {
  retirer();
  droitMaj.remettre(); droitMaj.reprendre(); droitMaj.accorder();
  const modele = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  PR.forEach((x, i) => creerProduit(modele, IDP(x.k), x.cip, x.nom, 2 + i));
  FR.forEach((x) => creerProduit(modele, IDR(x.k), x.cip, x.nom, x.stock));
  const avant = Object.fromEntries(TOUS.map((id) => [id, etat(id)]));
  const autres = q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER_AVAILABLE)) FROM t_famille_stock WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  ok('Jeu d\'essai : 5 principaux, 6 fiches RV (même CIP, zéro de tête, CIP voisin, nom proche, autre dosage, autre nom)',
    Object.values(avant).every(Boolean) && TOUS.length === 11, JSON.stringify(avant));
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-en-place-principal-'));
  const fichier = path.join(dossier, 'reserve-rv.csv');
  fs.writeFileSync(fichier, '﻿ID;CIP;Désignation;Stock rayon\r\n' + FR.map((x) => `${IDR(x.k)};${x.cip};${x.nom};${x.stock}`).join('\r\n') + '\r\n', 'utf8');

  const fenetres = [];
  let s = null, mep = 0;
  const O = '#reservemanagerID #ongletMajRapide';
  const M = O + ' #mpCarte';
  try {
    s = await C.connecter(LOGIN);
    const p = s.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    p.on('dialog', (d) => { fenetres.push('dialog ' + d.message()); d.dismiss().catch(() => {}); });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await pause(1500);
    const onglet = await p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletMajRapide'); return g ? g.tab.getId() : null; });
    await p.click('#' + onglet);
    await p.waitForFunction((o) => { const l = Ext.ComponentQuery.query(o + ' #mlListe')[0]; return l && l.isVisible(true) && !l.getStore().isLoading(); }, O, { timeout: 30000 });

    /* ---- 1. import ---- */
    const attente = p.waitForEvent('filechooser', { timeout: 30000 });
    attente.catch(() => {});
    await V.cliquer(p, O + ' #mlMiseEnPlace');
    await (await attente).setFiles(fichier);
    await p.waitForFunction((m) => { const g = Ext.ComponentQuery.query(m)[0]; return g && g.isVisible(true) && g.majId && g.donnees && g.donnees.id === g.majId; }, M, { timeout: 60000 });
    await pause(500);
    mep = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].majId, M);
    const attendu = FR.map((x) => `${IDR(x.k)}|${x.pr ? IDP(x.pr) : IDR(x.k)}|${x.fiab}|${x.corr}`);
    const lu = lignesMep(mep);
    FR.forEach((x, i) => ok(`1. ${x.nom} (${x.cip}) : ${x.pr ? 'principal ' + x.pr + ', « ' + x.corr + ' »' : 'sans principal'}, ${x.fiab}`,
      lu[i] === attendu[i], lu[i] + ' / attendu ' + attendu[i]));
    const ecran = await p.evaluate((m) => { const g = Ext.ComponentQuery.query(m)[0], cols = g.headerCt.getGridColumns();
      const ic = cols.findIndex((c) => c.dataIndex === 'correspondance');
      return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r); return r.get('sourceId') + '|' + (tr ? tr.querySelectorAll('td')[ic].innerText.trim() : ''); }); }, M);
    ok('1. Écran = base : la colonne « Correspondance » de chaque ligne', FR.every((x) => ecran.includes(IDR(x.k) + '|' + x.corr)), JSON.stringify(ecran));

    /* ---- 2. choix au clavier, par le nom, aux trois tailles ---- */
    const cellule = (sid) => p.evaluate(([m, id]) => { const g = Ext.ComponentQuery.query(m)[0], r = g.getStore().findRecord('sourceId', id, 0, false, true, true);
      const cols = g.headerCt.getGridColumns(), i = cols.findIndex((c) => c.dataIndex === 'principalId'), td = g.getView().getNode(r).querySelectorAll('td')[i];
      return td.id || (td.id = 'mpp-td-' + Math.random().toString(36).slice(2)); }, [M, sid]);
    const listeVisible = () => p.evaluate(() => { const b = Array.from(document.querySelectorAll('.x-boundlist')).find((x) => x.offsetParent && /ZZAUDIT CERE/.test(x.innerText));
      if (!b) { return null; } const r = b.getBoundingClientRect(); return { haut: Math.round(r.top), bas: Math.round(r.bottom), gauche: Math.round(r.left), droite: Math.round(r.right),
        h: window.innerHeight, l: window.innerWidth, texte: b.innerText.replace(/\s+/g, ' ').trim().slice(0, 120) }; });
    for (const [w, h] of [[1366, 768], [1920, 1080], [1280, 600]]) {
      await p.setViewportSize({ width: w, height: h });
      await pause(700);
      await p.click('#' + await cellule(IDR(6)));
      await pause(400);
      await p.keyboard.type('zzaudit cere', { delay: 40 });
      let l = null;
      try {
        await p.waitForFunction(() => Array.from(document.querySelectorAll('.x-boundlist')).some((b) => b.offsetParent && /ZZAUDIT CERE/.test(b.innerText)), null, { timeout: 15000 });
        l = await listeVisible();
      } catch (e) { l = null; }
      ok(`2. ${w}×${h} : « zzaudit cere » tapé au clavier dans « Choisir le produit… » : la liste s'affiche, entière dans la fenêtre`,
        l && l.haut >= 0 && l.bas <= l.h && l.gauche >= 0 && l.droite <= l.l, JSON.stringify(l));
      if (w !== 1280) {
        await p.keyboard.press('Escape');
        await pause(400);
      }
    }
    const avantChoix = await p.evaluate((m) => JSON.stringify(Ext.ComponentQuery.query(m)[0].toutes), M);
    await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: 'ZZAUDIT CERE' }).first().click();
    await p.waitForFunction(([m, a]) => JSON.stringify(Ext.ComponentQuery.query(m)[0].toutes) !== a, [M, avantChoix], { timeout: 15000 }).catch(() => {});
    await pause(500);
    const ligne6 = q(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, str_FIABILITE) FROM maj_rapide_reserve_ligne WHERE maj_id = ${Number(mep) || 0} AND lg_FAMILLE_SOURCE_ID = '${IDR(6)}'`);
    const texte6 = await p.evaluate(([m, id]) => { const g = Ext.ComponentQuery.query(m)[0], r = g.getStore().findRecord('sourceId', id, 0, false, true, true);
      const cols = g.headerCt.getGridColumns(), i = cols.findIndex((c) => c.dataIndex === 'principalId'); return g.getView().getNode(r).querySelectorAll('td')[i].innerText.trim(); }, [M, IDR(6)]);
    ok('2. Produit choisi dans la liste : base = CERE, « choisie » ; la cellule affiche « 9797930 · ZZAUDIT CERE SACHET DET »',
      ligne6 === `${IDP('CERE')}|MANUELLE` && texte6 === '9797930 · ZZAUDIT CERE SACHET DET', ligne6 + ' / ' + texte6);

    /* contre-verification Codex : meme frappe sur une autre ligne, la liste se remplit de nouveau */
    await p.click('#' + await cellule(IDR(5)));
    await pause(400);
    await p.keyboard.type('zzaudit cere', { delay: 40 });
    let l5 = null;
    try {
      await p.waitForFunction(() => Array.from(document.querySelectorAll('.x-boundlist')).some((b) => b.offsetParent && /ZZAUDIT CERE/.test(b.innerText)), null, { timeout: 15000 });
      l5 = await listeVisible();
    } catch (e) { l5 = null; }
    ok('2. Même frappe sur une autre ligne (RV ZZAUDIT NOVA 300) : la liste s\'affiche de nouveau, entière dans la fenêtre',
      l5 && l5.haut >= 0 && l5.bas <= l5.h, JSON.stringify(l5));
    await p.keyboard.press('Escape');
    await pause(400);

    /* ---- 3. abandon et bilan ---- */
    await V.cliquer(p, M + ' #mpAbandonner');
    await pause(300);
    const qAb = await p.evaluate((m) => Ext.ComponentQuery.query(m + ' #mpAbandonner')[0].getText(), M);
    await V.cliquer(p, M + ' #mpAbandonner');
    await p.waitForFunction((o) => { const l = Ext.ComponentQuery.query(o + ' #mlListe')[0]; return l.isVisible(true) && !l.getStore().isLoading(); }, O, { timeout: 30000 });
    await pause(500);
    ok('3. « Abandonner » (question dans le bouton) : mise en place supprimée ; bilan : aucune fiche ni aucun autre stock touché',
      qAb === 'Retirer les lignes non validées et sortir ? Oui' && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id = ${Number(mep) || 0}`) === '0'
      && TOUS.every((id) => etat(id) === avant[id])
      && q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER_AVAILABLE)) FROM t_famille_stock WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autres, qAb);
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', fenetres.length === 0 && s.erreurs.length === 0, fenetres.concat(s.erreurs).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (s) { await s.b.close().catch(() => {}); }
    retirer();
    droitMaj.reprendre(); droitMaj.remettre();
    ok('Nettoyage : produits et mise en place d\'essai retirés, droit remis',
      q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0' && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id = ${Number(mep) || 0}`) === '0');
    fs.rmSync(dossier, { recursive: true, force: true });
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
