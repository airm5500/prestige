/* UNITES GRATUITES, 18/12 (constat fatima) : activer KEY_CHECK_UG ne doit pas changer les chiffres des ventes passees.
 * Avant : le rapport (Balance Vente/Caisse) recalculait la part UG depuis les lignes de vente (int_UG x prix) pour TOUTES
 * les ventes, meme celles faites avant l'activation ; le chiffre d'affaires d'une journee passee baissait donc le jour
 * ou l'on cochait le parametre. Regle : seule la part UG enregistree avec la vente (montantttcug, posee a la vente
 * quand le parametre est actif) est deduite.
 * Jeu (marque ZZE2E-UG), sur deux jours sans aucune vente :
 *   J1 (avant activation, aucune part UG enregistree) :
 *     A comptant : 3 x 1 000 dont 2 UG (TVA 0) + 1 x 2 500 sans UG (TVA 18)  -> 5 500, UG des lignes 2 000
 *     B comptant : 2 x 1 500 dont 1 UG                                         -> 3 000, UG des lignes 1 500
 *     C comptant : 1 x 4 200, aucune UG                                        -> 4 200
 *     D credit   : 1 x 2 000 dont 1 UG (les UG ne se deduisent jamais des ventes a credit)
 *   J2 (apres activation, part UG enregistree) :
 *     E comptant : 4 x 800 dont 2 UG, part UG enregistree 1 600               -> 3 200
 *     F comptant : 1 x 600, aucune UG                                          -> 600
 *     G comptant : 4 x 800 dont 2 UG sur les lignes, mais part UG enregistree 800 seulement (vente servie en partie,
 *                  contre-verification Codex du 18/12) : c'est la part ENREGISTREE qui est deduite, pas celle des lignes
 *     H comptant : 2 x 1 000 dont 1 UG (compte dans le CA) + 2 x 500 dont 1 UG (ligne HORS CA), part UG enregistree 1 000
 *                  (la part financiere ne porte que sur les lignes comptees ; contre-verification Codex, tour 3)
 * Attendu, parametre a 1 : CA comptant J1 = 12 700 (identique au parametre a 0) ;
 *   J2 = 7 000 - (1 600 + 800) + (2 000 - 1 000) = 5 600 ; la repartition par taux de TVA egale le net.
 * Vrai chemin : ecran « Balance Vente/Caisse2 » (periode, « rechercher »), « Imprimer » -> PDF.
 * Rapprochement : ecran (tableau visible « Balance vente / caisse » : brut comptant, ligne credit, net du TOTAL) = reponse
 *   = PDF (tuile CA NET, net du resume) = base, pour J1 (parametre 0 puis 1), J2 et J1..J2.
 * Bilan : parametre remis a sa valeur d'origine, jeu retire, aucune ligne restante.
 * Lancement seul : node src/test/e2e/balance/test-ug-a-partir-activation-1812.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const n = (s) => Number(String(s === undefined || s === null ? '' : s).replace(/[^\d-]/g, '')) || 0;
const fmt = (x) => (x < 0 ? '-' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const MARQUE = 'ZZE2E-UG';
const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const E = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");
const D1 = q("SELECT DATE(DATE_SUB(MIN(dt_UPDATED), INTERVAL 20 DAY)) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID NOT LIKE 'E2E-%' AND lg_PREENREGISTREMENT_ID NOT LIKE 'ZZE2E-%'");
const D2 = q("SELECT DATE(DATE_ADD('" + D1 + "', INTERVAL 1 DAY))");
/* J3 : cas de defense seul (contre-verification Codex, tour 4) */
const D3 = q("SELECT DATE(DATE_ADD('" + D1 + "', INTERVAL 2 DAY))");
const jj = (d) => d.split('-').reverse().join('/');
const PARAM_AVANT = q("SELECT IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CHECK_UG'), '__absent__')");
const parametre = (v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = 'KEY_CHECK_UG'");

/* lignes : [quantite, prix unitaire, UG, taux de TVA, compte dans le CA (1 par defaut, 0 = hors CA)] */
const VENTES = [
  { id: 'A', jour: D1, credit: false, lignes: [[3, 1000, 2, 0], [1, 2500, 0, 18]], partUg: 0 },
  { id: 'B', jour: D1, credit: false, lignes: [[2, 1500, 1, 0]], partUg: 0 },
  { id: 'C', jour: D1, credit: false, lignes: [[1, 4200, 0, 0]], partUg: 0 },
  { id: 'D', jour: D1, credit: true, lignes: [[1, 2000, 1, 0]], partUg: 0 },
  { id: 'E', jour: D2, credit: false, lignes: [[4, 800, 2, 0]], partUg: 1600 },
  { id: 'F', jour: D2, credit: false, lignes: [[1, 600, 0, 0]], partUg: 0 },
  { id: 'G', jour: D2, credit: false, lignes: [[4, 800, 2, 0]], partUg: 800 },
  { id: 'H', jour: D2, credit: false, lignes: [[2, 1000, 1, 0], [2, 500, 1, 0, 0]], partUg: 1000 },
  /* I : part UG enregistree mais UG des lignes sans valeur (prix 0), seule a son taux : le diviseur est nul */
  { id: 'I', jour: D3, credit: false, lignes: [[1, 1000, 0, 0], [1, 0, 1, 9]], partUg: 100 }
];

function retirer() {
  q("DELETE FROM vente_reglement WHERE id LIKE '" + MARQUE + "-%'; DELETE FROM mvttransaction WHERE uuid LIKE '" + MARQUE + "-%';"
    + " DELETE FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%';"
    + " DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%';"
    + " DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%'");
}
function poser() {
  retirer();
  const produits = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' AND lg_FAMILLEARTICLE_ID IS NOT NULL ORDER BY str_NAME LIMIT 2").split('\n');
  VENTES.forEach((v, i) => {
    const id = MARQUE + '-' + v.id, quand = v.jour + ' 10:1' + i + ':00';
    const net = v.lignes.reduce((s, l) => s + l[0] * l[1], 0);
    const tp = v.credit ? net : 0, regle = net - tp;
    q("INSERT INTO t_preenregistrement (lg_PREENREGISTREMENT_ID, str_REF, str_REF_TICKET, int_PRICE, int_PRICE_REMISE, str_STATUT, dt_CREATED, dt_UPDATED,"
      + " lg_TYPE_VENTE_ID, lg_USER_VENDEUR_ID, lg_USER_CAISSIER_ID, lg_USER_ID, b_IS_CANCEL, b_IS_AVOIR, b_WITHOUT_BON, int_PRICE_OTHER, int_ACCOUNT,"
      + " int_REMISE_PARA, montantTva, checked, copy, imported, margeug, montantttcug, montantnetug, int_SENDTOSUGGESTION)"
      + " VALUES ('" + id + "','" + id + "','0'," + net + ",0,'is_Closed','" + quand + "','" + quand + "','" + (v.credit ? '2' : '1') + "','" + U + "','" + U + "','" + U
      + "',0,0,0,0," + tp + ",0,0,1,0,0,0," + v.partUg + "," + v.partUg + ",0)");
    v.lignes.forEach((l, k) => {
      q("INSERT INTO t_preenregistrement_detail (lg_PREENREGISTREMENT_DETAIL_ID, lg_PREENREGISTREMENT_ID, lg_FAMILLE_ID, int_QUANTITY, int_QUANTITY_SERVED, int_AVOIR,"
        + " int_AVOIR_SERVED, int_PRICE, int_PRICE_UNITAIR, int_NUMBER, dt_CREATED, dt_UPDATED, int_PRICE_REMISE, b_IS_AVOIR, int_FREE_PACK_NUMBER, int_PRICE_OTHER,"
        + " int_PRICE_DETAIL_OTHER, int_UG, bool_ACCOUNT, montantTva, valeurTva, prixAchat, montanttvaug, int_AVOIR_INITIAL)"
        + " VALUES ('" + id + "-L" + k + "','" + id + "','" + produits[k % produits.length] + "'," + l[0] + "," + l[0] + ",0,0," + (l[0] * l[1]) + "," + l[1] + ",0,'" + quand + "','" + quand
        + "',0,0,0,0,0," + l[2] + "," + (l[4] === 0 ? 0 : 1) + ",0," + l[3] + ",0,0,0)");
    });
    q("INSERT INTO mvttransaction (uuid, categorie, checked, createdAt, mvtdate, pkey, reference, typeTransaction, caisse, lg_EMPLACEMENT_ID, lg_USER_ID, montant,"
      + " vente_id, montantRestant, montantNet, montantTva, montantCredit, montantRegle, montantPaye, montantRemise, montantAcc, typeMvtCaisseId, typeReglementId,"
      + " montantttcug, montantnetug)"
      + " VALUES ('" + id + "-M',1,1,'" + quand + "','" + v.jour + "','" + id + "','" + id + "'," + (v.credit ? 1 : 0) + ",'" + U + "','" + E + "','" + U + "'," + net
      + ",'" + id + "',0," + net + ",0," + tp + "," + regle + "," + regle + ",0,0,'" + (v.credit ? '8' : '9') + "','1'," + v.partUg + "," + v.partUg + ")");
    if (regle > 0) {
      q("INSERT INTO vente_reglement (id, flaged_amount, montant, montant_attentu, mvtDate, vente_id, type_regelement, ug_amount, ug_amount_net,"
        + " amount_non_ca, montant_verse) VALUES ('" + MARQUE + '-' + v.id + "-R',0," + regle + "," + regle + ",'" + quand + "','" + id + "','1'," + v.partUg + "," + v.partUg + ",0," + regle + ")");
    }
  });
}
/* CA comptant attendu, lu en base : TTC des lignes comptees - part UG ENREGISTREE (parametre actif seulement) */
const caBase = (du, au, actif) => n(q("SELECT IFNULL(SUM(d.int_PRICE), 0) - " + (actif ? "IFNULL((SELECT SUM(m2.montantttcug) FROM mvttransaction m2 JOIN t_preenregistrement p2 ON p2.lg_PREENREGISTREMENT_ID = m2.pkey"
  + " WHERE p2.lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%' AND p2.lg_TYPE_VENTE_ID = '1' AND DATE(p2.dt_UPDATED) BETWEEN '" + du + "' AND '" + au + "'), 0)" : '0')
  + " FROM t_preenregistrement_detail d JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID"
  + " WHERE p.lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%' AND p.lg_TYPE_VENTE_ID = '1' AND d.bool_ACCOUNT AND DATE(p.dt_UPDATED) BETWEEN '" + du + "' AND '" + au + "'"));

function caComptant(j) {
  const liste = (j && (j.data || j.balances || (j.data && j.data.balances))) || [];
  const l = (Array.isArray(liste) ? liste : []).find((x) => /VNO|COMPTANT/i.test(String(x.typeVente || x.balanceId || '')));
  return l ? n(l.montantTTC) : null;
}

async function lire(p, ctx, du, au) {
  /* fin d'abord, puis debut, puis fin : un debut posterieur a la fin en cours serait refuse par le champ */
  await vues.saisir(p, 'balancesalecahs #dtEnd', jj(au));
  await vues.saisir(p, 'balancesalecahs #dtStart', jj(du));
  await vues.saisir(p, 'balancesalecahs #dtEnd', jj(au));
  const periode = await p.evaluate(() => ['#dtStart', '#dtEnd'].map((s) => Ext.Date.format(Ext.ComponentQuery.query('balancesalecahs ' + s)[0].getValue(), 'Y-m-d')));
  if (periode[0] !== du || periode[1] !== au) { throw new Error('periode non prise par l\'ecran : ' + periode.join(' .. ') + ' au lieu de ' + du + ' .. ' + au); }
  const rep = p.waitForResponse((r) => /balancesalecash/.test(r.url()) && !/pdf|privileges|analyse|panier|carnet/.test(r.url()) && r.request().method() === 'GET', { timeout: 120000 });
  await vues.cliquer(p, 'balancesalecahs #rechercher');
  const j = await (await rep).json();
  await p.waitForTimeout(800);
  const ecran = await p.evaluate(() => {
    const v = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0].getEl().dom;
    const k = Array.from(v.querySelectorAll('.vb-kpi')).find((x) => /Montant vente/.test((x.querySelector('.vb-kpi-lib') || {}).textContent || ''));
    /* tableau VISIBLE « Balance vente / caisse » (la grille balanceGrid est masquee : elle ne porte que le magasin) */
    const t = v.querySelector('table.vb-table');
    const lignes = t ? Array.from(t.querySelectorAll('tr')).filter((tr) => tr.querySelector('td.vb-lib')).map((tr) => {
      const c = tr.querySelectorAll('td');
      return { lib: c[0].textContent.trim(), ventes: c[1].textContent.trim(), brut: c[2].textContent.trim(), net: c[4].textContent.trim(), visible: tr.offsetParent !== null };
    }) : [];
    /* tableau VISIBLE « Repartition par taux de TVA » : TTC de chaque taux */
    const tTva = Array.from(v.querySelectorAll('table.vb-table')).find((x) => /Taux/.test((x.querySelector('th') || {}).textContent || ''));
    const tva = tTva ? Array.from(tTva.querySelectorAll('tr')).filter((tr) => /%$/.test(((tr.querySelector('td.vb-lib') || {}).textContent || '').trim()))
      .map((tr) => ({ taux: tr.querySelector('td.vb-lib').textContent.trim(), ttc: tr.querySelectorAll('td')[3].textContent.trim() })) : null;
    return { montantVente: k ? k.querySelector('.vb-kpi-val').textContent : null, lignes, tva };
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

function controler(nom, r, attendu, netTotal) {
  const rep = caComptant(r.j);
  const lignesEcran = r.ecran.lignes || [];
  const ligneEcran = lignesEcran.find((x) => /^COMPTANT$/i.test(x.lib));
  const ligneCredit = lignesEcran.find((x) => /^CR[ÉE]DIT$/i.test(x.lib));
  const ligneTotal = lignesEcran.find((x) => /^TOTAL$/i.test(x.lib));
  ok(nom + ' : réponse, CA comptant = ' + fmt(attendu), rep === attendu, rep + ' / ' + JSON.stringify(Object.keys(r.j || {})));
  ok(nom + ' : écran visible, brut TTC de la ligne COMPTANT = ' + fmt(attendu), !!ligneEcran && ligneEcran.visible && n(ligneEcran.brut) === attendu, JSON.stringify(lignesEcran));
  /* tuile « CA NET » du PDF (montant net du resume, P_KPI_CA) : premiere valeur de la ligne sous l'en-tete */
  const lignes = r.pdf.split('\n');
  const i = lignes.findIndex((l) => /CA NET/.test(l));
  const suite = i >= 0 ? lignes.slice(i + 1).find((l) => l.trim()) : '';
  const caPdf = n((suite || '').trim().split(/\s{2,}/)[0]);
  const meta = (r.j && r.j.metaData) || {};
  const credit = (r.j.data || []).filter((x) => !/VNO|COMPTANT/i.test(String(x.typeVente || ''))).reduce((s, x) => s + n(x.montantTTC), 0);
  ok(nom + ' : PDF, CA NET = réponse (' + fmt(n(meta.montantNet)) + ')', caPdf === n(meta.montantNet), caPdf + ' | ' + (suite || '').trim());
  ok(nom + ' : écran visible, ligne CRÉDIT = ' + fmt(credit) + (credit ? '' : ' (absente)'), credit ? (!!ligneCredit && ligneCredit.visible && n(ligneCredit.brut) === credit) : !ligneCredit, JSON.stringify(ligneCredit || null));
  ok(nom + ' : écran = PDF, net TTC de la ligne TOTAL affichée = CA NET du PDF = ' + fmt(netTotal), !!ligneTotal && ligneTotal.visible && n(ligneTotal.net) === caPdf && caPdf === netTotal, (ligneTotal ? ligneTotal.net : 'pas de TOTAL') + ' / ' + caPdf);
  /* rapprochement avec la repartition TVA affichee (meme ecran, meme PDF) : sans remise, total TTC des taux = net du TOTAL */
  const ttcTva = (r.ecran.tva || []).reduce((t, x) => t + n(x.ttc), 0);
  ok(nom + ' : écran, total TTC de la répartition par taux de TVA = net du TOTAL (' + fmt(netTotal) + ')', !!r.ecran.tva && ttcTva === netTotal, JSON.stringify(r.ecran.tva) + ' = ' + ttcTva);
  return rep;
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  try {
    ok('Précondition : deux jours vides (' + D1 + ', ' + D2 + ')', q("SELECT COUNT(*) FROM t_preenregistrement WHERE DATE(dt_UPDATED) IN ('" + D1 + "','" + D2 + "')") === '0');
    ok('Précondition : paramètre KEY_CHECK_UG présent (' + PARAM_AVANT + ')', PARAM_AVANT !== '__absent__');
    poser();
    ok('Bilan base : jeu posé (9 ventes, 12 lignes dont 1 hors CA, part UG enregistrée 3 400 sur J2 et 100 sur J3)',
      q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%'") === '9'
      && q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%'") === '12'
      && q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%' AND NOT bool_ACCOUNT") === '1'
      && q("SELECT SUM(montantttcug) FROM mvttransaction WHERE uuid LIKE '" + MARQUE + "-%'") === '3500');
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    const erreurs = [];
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2');
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs #ventilationBalance').length > 0, null, { timeout: 30000 });

    parametre('0');
    const j1Avant = controler('J1, paramètre à 0', await lire(p, ctx, D1, D1), caBase(D1, D1, false), 14700);
    ok('J1, paramètre à 0 : CA comptant = 12 700 (TTC complet, aucune UG déduite)', j1Avant === 12700, j1Avant);

    parametre('1');
    const j1 = controler('J1, paramètre à 1', await lire(p, ctx, D1, D1), caBase(D1, D1, true), 14700);
    ok('Activation : le CA d\'un jour passé ne change pas (J1 à 1 = J1 à 0)', j1 === j1Avant, j1Avant + ' -> ' + j1);
    const j2 = controler('J2, paramètre à 1', await lire(p, ctx, D2, D2), caBase(D2, D2, true), 5600);
    ok('J2 (après activation) : la part UG ENREGISTRÉE est déduite, pas celle des lignes (7 000 - 2 400 + 2 000 - 1 000 = 5 600)', j2 === 5600, j2);
    const tout = controler('J1..J2, paramètre à 1', await lire(p, ctx, D1, D2), caBase(D1, D2, true), 20300);
    ok('Cohérence : CA de la période = CA de J1 + CA de J2', tout === j1 + j2, tout + ' / ' + (j1 + j2));
    /* J3 : un diviseur nul ne doit pas faire tomber la repartition TVA (taux 0 % et 9 % affiches) */
    const r3 = await lire(p, ctx, D3, D3);
    ok('J3, diviseur nul : la répartition par taux de TVA s\'affiche (0 % et 9 %)', !!r3.ecran.tva
      && r3.ecran.tva.some((t) => t.taux === '0 %') && r3.ecran.tva.some((t) => t.taux === '9 %'), JSON.stringify(r3.ecran.tva));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await b.close().catch(() => {});
    if (PARAM_AVANT !== '__absent__') { parametre(PARAM_AVANT); }
    retirer();
    ok('Bilan : paramètre remis à « ' + PARAM_AVANT + ' » et jeu d\'essai retiré',
      q("SELECT IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CHECK_UG'), '__absent__')") === PARAM_AVANT
      && q("SELECT (SELECT COUNT(*) FROM mvttransaction WHERE uuid LIKE '" + MARQUE + "-%') + (SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%')"
        + " + (SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID LIKE '" + MARQUE + "-%') + (SELECT COUNT(*) FROM vente_reglement WHERE id LIKE '" + MARQUE + "-%')") === '0');
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' en échec' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
