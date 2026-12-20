/* PRECISION DU 10/12, POINT 1 : le résumé de la balance vente caisse montre le différé laissé par les clients sur les
 * ventes à crédit (« je ne vois que les règlements différés sur le PDF »).
 * RETOUR DU 20/12 : « j'ai fait une vente différée mais le montant différé = 0, retirer « ventes à crédit » devant
 * différé clients » : une vente au comptant laissée en différé (reste dû) compte aussi ; libellé « Différé clients ».
 * Aucune base du poste n'a de vente à crédit avec un reste dû : le test pose son jeu (marque ZZE2E-DF), sur un jour sans
 * aucune vente (avant la plus ancienne de la base), comme une vente close l'enregistre (net = part des organismes +
 * réglé + reste dû ; une ligne de règlement par mode encaissé, aucune pour le reste dû) :
 *   A crédit 10 000 : organisme 7 000, client 2 000 en espèces + 1 000 en différé ;
 *   B crédit  6 000 : organisme 4 800, client 1 200 en différé (rien encaissé) ;
 *   C crédit  5 000 : organisme 5 000 (100 %) ;
 *   D crédit  4 000 : organisme 3 200, client 800 en mobile money (WAVE) ;
 *   E comptant 3 000 : espèces ;
 *   F comptant 2 500 : 1 000 en espèces + 1 500 en différé ;
 *   G comptant 1 210 : rien encaissé, tout en différé (cas du 20/12).
 *   => CA 31 710 ; CRÉDIT 20 000 ; part client 5 000 ; différé clients 4 910 (crédit 2 200 + comptant 2 710) ;
 *      total caisse 6 800 (espèces 6 000 + mobile 800).
 * Vrai chemin : écran « Balance Vente/Caisse2 » (période, « rechercher »), « Imprimer » -> PDF.
 * Rapprochement : écran (tuile « Différé clients ») = réponse = PDF = base (somme des restes dus des ventes, au comptant
 * et à crédit). Bilan : le jeu ajoute exactement 2 200 de différé à crédit et 2 710 au comptant ; tout est retiré.
 * Lancement seul : node src/test/e2e/balance/test-balance-differe-client-1012.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const n = (s) => Number(String(s === undefined || s === null ? '' : s).replace(/[^\d-]/g, '')) || 0;
const fmt = (x) => (x < 0 ? '-' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const MARQUE = 'ZZE2E-DF';
const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const E = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");
/* un jour sans aucune vente : 20 jours avant la plus ancienne vente de la base (hors jeux d'essai) */
const D = q("SELECT DATE(DATE_SUB(MIN(dt_UPDATED), INTERVAL 20 DAY)) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID NOT LIKE 'E2E-%' AND lg_PREENREGISTREMENT_ID NOT LIKE 'ZZE2E-%'");
const JJ = D.split('-').reverse().join('/');
const VENTES = [
  { id: 'A', credit: true, net: 10000, tp: 7000, regle: [['1', 2000]], reste: 1000 },
  { id: 'B', credit: true, net: 6000, tp: 4800, regle: [], reste: 1200 },
  { id: 'C', credit: true, net: 5000, tp: 5000, regle: [], reste: 0 },
  { id: 'D', credit: true, net: 4000, tp: 3200, regle: [['10', 800]], reste: 0 },
  { id: 'E', credit: false, net: 3000, tp: 0, regle: [['1', 3000]], reste: 0 },
  { id: 'F', credit: false, net: 2500, tp: 0, regle: [['1', 1000]], reste: 1500 },
  { id: 'G', credit: false, net: 1210, tp: 0, regle: [['1', 0]], reste: 1210 }
];

function retirer() {
  q("DELETE FROM vente_reglement WHERE id LIKE '" + MARQUE + "-%'; DELETE FROM mvttransaction WHERE uuid LIKE '" + MARQUE + "-%';"
    + " DELETE FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%';"
    + " DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%';"
    + " DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%'");
}
function poser() {
  retirer();
  const caisse = U;
  const produit = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' AND lg_FAMILLEARTICLE_ID IS NOT NULL ORDER BY str_NAME LIMIT 1");
  VENTES.forEach((v, i) => {
    const id = MARQUE + '-' + v.id, quand = D + ' 10:1' + i + ':00';
    const regle = v.regle.reduce((s, r) => s + r[1], 0);
    q("INSERT INTO t_preenregistrement (lg_PREENREGISTREMENT_ID, str_REF, str_REF_TICKET, int_PRICE, int_PRICE_REMISE, str_STATUT, dt_CREATED, dt_UPDATED,"
      + " lg_TYPE_VENTE_ID, lg_USER_VENDEUR_ID, lg_USER_CAISSIER_ID, lg_USER_ID, b_IS_CANCEL, b_IS_AVOIR, b_WITHOUT_BON, int_PRICE_OTHER, int_ACCOUNT,"
      + " int_REMISE_PARA, montantTva, checked, copy, imported, margeug, montantttcug, montantnetug, int_SENDTOSUGGESTION)"
      + " VALUES ('" + id + "','" + id + "','0'," + v.net + ",0,'is_Closed','" + quand + "','" + quand + "','" + (v.credit ? '2' : '1') + "','" + U + "','" + U + "','" + U
      + "',0,0,0,0," + v.tp + ",0,0,1,0,0,0,0,0,0)");
    q("INSERT INTO t_preenregistrement_detail (lg_PREENREGISTREMENT_DETAIL_ID, lg_PREENREGISTREMENT_ID, lg_FAMILLE_ID, int_QUANTITY, int_QUANTITY_SERVED, int_AVOIR,"
      + " int_AVOIR_SERVED, int_PRICE, int_PRICE_UNITAIR, int_NUMBER, dt_CREATED, dt_UPDATED, int_PRICE_REMISE, b_IS_AVOIR, int_FREE_PACK_NUMBER, int_PRICE_OTHER,"
      + " int_PRICE_DETAIL_OTHER, int_UG, bool_ACCOUNT, montantTva, valeurTva, prixAchat, montanttvaug, int_AVOIR_INITIAL)"
      + " VALUES ('" + id + "-L','" + id + "','" + produit + "',1,0,0,0," + v.net + "," + v.net + ",0,'" + quand + "','" + quand + "',0,0,0,0,0,0,1,0,0,0,0,0)");
    q("INSERT INTO mvttransaction (uuid, categorie, checked, createdAt, mvtdate, pkey, reference, typeTransaction, caisse, lg_EMPLACEMENT_ID, lg_USER_ID, montant,"
      + " vente_id, montantRestant, montantNet, montantTva, montantCredit, montantRegle, montantPaye, montantRemise, montantAcc, typeMvtCaisseId, typeReglementId)"
      + " VALUES ('" + id + "-M',1,1,'" + quand + "','" + D + "','" + id + "','" + id + "'," + (v.credit ? 1 : 0) + ",'" + caisse + "','" + E + "','" + U + "'," + v.net
      + ",'" + id + "'," + v.reste + "," + v.net + ",0," + v.tp + "," + regle + "," + regle + ",0,0,'" + (v.credit ? '8' : '9') + "','" + (v.regle[0] ? v.regle[0][0] : '4') + "')");
    v.regle.forEach((r, k) => q("INSERT INTO vente_reglement (id, flaged_amount, montant, montant_attentu, mvtDate, vente_id, type_regelement, ug_amount, ug_amount_net,"
      + " amount_non_ca, montant_verse) VALUES ('" + MARQUE + '-' + v.id + '-' + k + "',0," + r[1] + "," + r[1] + ",'" + quand + "','" + id + "','" + r[0] + "',0,0,0," + r[1] + ")"));
  });
}
const differeBase = (type) => n(q("SELECT IFNULL(SUM(m.montantRestant), 0) FROM mvttransaction m JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = m.pkey"
  + " WHERE p.dt_UPDATED >= '" + D + "' AND p.dt_UPDATED < DATE_ADD('" + D + "', INTERVAL 1 DAY) AND p.str_STATUT = 'is_Closed' AND p.imported = 0"
  + " AND m.lg_EMPLACEMENT_ID = '" + E + "'" + (type === undefined ? '' : ' AND m.typeTransaction = ' + type)));

async function lire(p, ctx) {
  await vues.saisir(p, 'balancesalecahs #dtStart', JJ);
  await vues.saisir(p, 'balancesalecahs #dtEnd', JJ);
  const rep = p.waitForResponse((r) => /balancesalecash/.test(r.url()) && !/pdf/.test(r.url()) && r.request().method() === 'GET', { timeout: 120000 });
  await vues.cliquer(p, 'balancesalecahs #rechercher');
  const j = await (await rep).json();
  await p.waitForTimeout(800);
  const ecran = await p.evaluate(() => {
    const v = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0].getEl().dom;
    const k = v.querySelector('[data-vb="differeClients"]'), t = v.querySelector('[data-vb="totalCaisse"]'), pc = v.querySelector('[data-vb="partClientCredit"]');
    const r = k ? k.getBoundingClientRect() : null;
    // retour du 20/12 : colonne « Différé » de l'ancienne balance (lignes et TOTAL), lue dans le tableau affiché
    const tab = v.querySelector('table.vb-table');
    const entetes = tab ? Array.from(tab.querySelectorAll('tr')[0].children).map((c) => c.textContent.trim()) : [];
    const col = entetes.indexOf('Différé');
    const colonne = {};
    if (tab && col >= 0) {
      Array.from(tab.querySelectorAll('tr')).slice(1).forEach((tr) => {
        const c = tr.children; if (c.length > col) { colonne[c[0].textContent.trim()] = c[col].textContent.trim(); }
      });
    }
    return { colonne, differe: k ? k.querySelector('.vb-kpi-val').textContent : null, libelle: k ? k.querySelector('.vb-kpi-lib').textContent : null,
      totalCaisse: t ? t.querySelector('.vb-kpi-val').textContent : null, partClient: pc ? pc.textContent : null,
      visible: !!r && r.width > 0 && r.height > 0, deborde: k ? k.scrollWidth > k.clientWidth + 1 : true };
  });
  const popup = ctx.waitForEvent('page', { timeout: 60000 });
  await vues.cliquer(p, 'balancesalecahs #imprimer');
  const fen = await popup;
  const url = fen.url();
  await fen.close().catch(() => {});
  const b = await p.evaluate(async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return btoa(s); }, url);
  const f = path.join(os.tmpdir(), MARQUE + '-' + Date.now() + '.pdf');
  fs.writeFileSync(f, Buffer.from(b, 'base64'));
  const pdf = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).replace(/\r/g, '');
  fs.unlinkSync(f);
  return { j, ecran, pdf };
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  try {
    ok('Précondition : jour vide trouvé (' + D + ')', !!D && q("SELECT COUNT(*) FROM t_preenregistrement WHERE DATE(dt_UPDATED) = '" + D + "'") === '0');
    const avantCredit = differeBase(1), avantComptant = differeBase(0);
    poser();
    ok('Bilan base : le jeu ajoute exactement 2 200 de différé à crédit et 2 710 au comptant', differeBase(1) - avantCredit === 2200 && differeBase(0) - avantComptant === 2710,
      avantCredit + ' -> ' + differeBase(1) + ' ; ' + avantComptant + ' -> ' + differeBase(0));
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    const erreurs = [];
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2');
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs #balanceGrid').length > 0, null, { timeout: 30000 });
    const r = await lire(p, ctx);
    const v = r.j.ventilation || {};
    const meta = r.j.metaData || {};
    const lignesDiff = (r.j.data || []).reduce((a, l) => a + (l.montantDiff || 0), 0);
    ok('Réponse : CA 31 710, CRÉDIT 20 000, part client 5 000', v.chiffreAffaires === 31710 && v.credit.montant === 20000 && (v.partClientCredit || {}).montant === 5000,
      JSON.stringify({ ca: v.chiffreAffaires, credit: v.credit && v.credit.montant, pc: v.partClientCredit }));
    ok('Réponse : total de la colonne Différé 4 910 = somme des lignes = base (crédit 2 200 + comptant 2 710)', meta.montantDiff === 4910 && lignesDiff === 4910 && meta.montantDiff === differeBase(),
      meta.montantDiff + ' / lignes ' + lignesDiff + ' / base ' + differeBase(1) + ' + ' + differeBase(0));
    ok('Réponse : un seul calcul du différé (aucune clé séparée dans la ventilation)', !('differeClients' in v) && !('differeClientCredit' in v), Object.keys(v).join(','));
    ok('Réponse : aucun différé compté dans la caisse (6 800)', (v.totalCaisse || {}).montant === 6800, JSON.stringify(v.totalCaisse));
    ok('Écran : colonne Différé de la balance — TOTAL 4 910, lignes comptant et part client = base, CRÉDIT 0', n(r.ecran.colonne.TOTAL) === 4910
      && n(r.ecran.colonne.COMPTANT) === differeBase(0) && n(r.ecran.colonne['Part client des ventes à crédit']) === differeBase(1) && n(r.ecran.colonne['CRÉDIT']) === 0, JSON.stringify(r.ecran.colonne));
    ok('Rapprochement : tuile « Différé clients » = TOTAL de la colonne Différé', n(r.ecran.differe) === n(r.ecran.colonne.TOTAL), r.ecran.differe + ' / ' + r.ecran.colonne.TOTAL);
    ok('Écran : tuile « Différé clients » = 4 910, sans « (ventes à crédit) »', n(r.ecran.differe) === 4910 && (r.ecran.libelle || '').trim() === 'Différé clients', JSON.stringify(r.ecran));
    ok('Écran : part client 5 000 et total caisse 6 800', n(r.ecran.partClient) === 5000 && n(r.ecran.totalCaisse) === 6800, JSON.stringify(r.ecran));
    ok('Ergonomie : tuile visible et sans débordement à 1 280 × 600', r.ecran.visible && !r.ecran.deborde, JSON.stringify(r.ecran));
    const lp = (re) => (r.pdf.split('\n').find((l) => re.test(l)) || '').trim();
    const lDiff = lp(/Différé clients/), lRegl = lp(/Règlements différés/);
    ok('PDF : « Différé clients » = 4 910, sans « (ventes à crédit) » (à côté des règlements différés)', lDiff.indexOf(fmt(4910)) >= 0 && !/ventes à crédit\)/.test(lDiff) && !!lRegl, lDiff + ' | ' + lRegl);
    ok('PDF : TOTAL CAISSE 6 800 et part client 5 000', lp(/^\s*TOTAL CAISSE\s+\d/).indexOf(fmt(6800)) >= 0 && lp(/Part client des ventes à crédit/).indexOf(fmt(5000)) >= 0,
      lp(/TOTAL CAISSE/) + ' | ' + lp(/Part client des ventes/));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await b.close().catch(() => {});
    retirer();
    ok('Jeu d\'essai retiré', q("SELECT (SELECT COUNT(*) FROM mvttransaction WHERE uuid LIKE '" + MARQUE + "-%') + (SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%')"
      + " + (SELECT COUNT(*) FROM vente_reglement WHERE id LIKE '" + MARQUE + "-%')") === '0');
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' en échec' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
