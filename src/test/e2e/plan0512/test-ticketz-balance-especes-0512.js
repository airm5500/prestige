/* DEMANDE DU 04/12 (CAPITALE), POINTS 3 ET 4 : balance vente caisse (total especes) et ticket Z (chiffre d'affaires
 * total global, point caissiere reel distinct du solde du ticket monnaie, monnaies dues et remboursees, libelles).
 * Vrai chemin : ecran « Ticket Z » (periode, « Afficher »), ecran « Balance Vente/Caisse » (periode, « rechercher »,
 * « Imprimer » -> PDF). Jour d'essai : un jour passe charge de la base d'essai (plusieurs caissiers, comptant et credit).
 * Jeu pose pour la caisse d'essai ce jour-la (marque ZZE2E-ZB-), varie : deux monnaies gardees (450, 300), un
 * remboursement (-200), une sortie de caisse (-1 000), une entree (700), un reglement tiers payant en especes (2 500) et
 * un en cheque (7 000, hors especes).
 *  A. lecture « avant » (Z, balance) ; B. jeu pose ; C. lecture « apres ».
 *  Bilan : Z total especes +2 750 (= 450 + 300 - 200 - 1 000 + 700 + 2 500) ; TOTAL CH +7 000 ; balance total especes
 *  +2 750 ; chiffre d'affaires global inchange ; autres caissiers inchanges.
 *  Caisse d'essai : especes hors ticket monnaie, solde ticket monnaie (550), point caissiere reel = somme ; ancien
 *  « Total espèce » = point reel.
 *  Rapprochements : CA global du Z = base (net des ventes pointees du jour) ; TOTAL ESP du Z = somme des points des
 *  caissiers ; balance TOTAL ESPECES : ecran = reponse = PDF = especes des ventes + especes des mouvements (base) ;
 *  meme variation au Z et a la balance.
 *  Retour du 05/12 (« oui, les mêmes valeurs ») : le Z et la balance donnent le MEME chiffre d'affaires et le MEME total
 *  especes. Seule cause d'ecart mesuree (09/10, et capitale) : les produits « hors chiffre d'affaires »
 *  (bool_ACCOUNT = 0). Regle commune : le chiffre d'affaires les exclut (Z comme balance) ; le total especes les compte,
 *  car leur argent est dans le tiroir (balance comme Z). Controles : CA du Z = CA de la balance ; ligne « VENTES HORS
 *  CHIFFRE D'AFFAIRES » du Z = base [menus par paire du 18/12 : ligne retiree, controle inverse] ; TOTAL ESP du Z =
 *  TOTAL ESPECES de la balance ; retour du 18/12 : PAS de
 *  ligne « dont especes hors chiffre d'affaires » a la balance (ecran, PDF), le total especes garde ces especes ;
 *  monnaies dues 750 / remboursees 200 = base.
 *  Libelles : « Espèce(COMPT/CRED) », « Crédit(ASS/CARN) », plus de « (vno/vo) » sur ces lignes.
 *  Ergonomie : cartes du Z sans debordement a 1 280 x 600 ; balance et Z affiches sous 15 s.
 *  Menus par paire du 18/12 : « Ticket Z » et « Balance Vente/Caisse2 » donnent desormais le chiffre tout compris ; ce
 *  test, qui porte sur le chiffre sans les produits hors CA, passe par les copies « … sans produits cochés ».
 * Tout ce qui est pose est retire.
 * Lancement seul : node src/test/e2e/plan0512/test-ticketz-balance-especes-0512.js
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
const MARQUE = 'ZZE2E-ZB-' + String(Date.now()).slice(-6);
const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const E = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");
const NOM_U = q("SELECT CONCAT(UPPER(LEFT(str_FIRST_NAME, 1)), '.', UPPER(str_LAST_NAME)) FROM t_user WHERE lg_USER_ID = '" + U + "'");
const D = q("SELECT mvtdate FROM mvttransaction WHERE typeTransaction IN (0,1) AND checked = 1 AND lg_EMPLACEMENT_ID = '" + E + "'"
  + " AND mvtdate BETWEEN CURDATE() - INTERVAL 120 DAY AND CURDATE() - INTERVAL 1 DAY GROUP BY mvtdate"
  + " HAVING SUM(typeTransaction = 1) > 0 ORDER BY COUNT(DISTINCT caisse) DESC, COUNT(*) DESC LIMIT 1");
const JJ = D.split('-').reverse().join('/');
const n = (s) => Number(String(s === undefined || s === null ? '' : s).replace(/[^\d-]/g, '')) || 0;
const SEMIS = [['3', '11', '1', 450], ['3', '11', '1', 300], ['4', '12', '1', -200], ['4', '4', '1', -1000], ['3', '5', '1', 700],
  ['3', '3', '1', 2500], ['3', '3', '2', 7000]];

function poserSemis() {
  SEMIS.forEach(([tt, tm, rg, mt], i) => {
    const id = MARQUE + '-' + i;
    q("INSERT INTO mvttransaction (uuid, categorie, checked, createdAt, montant, montantNet, montantRegle, mvtdate, pkey, reference, typeTransaction,"
      + " caisse, lg_EMPLACEMENT_ID, typeReglementId, typeMvtCaisseId, lg_USER_ID) VALUES ('" + id + "', " + (tt === '3' ? 1 : 0) + ", 1, '" + D + " 10:0" + i + ":00', "
      + mt + ", " + mt + ", " + mt + ", '" + D + "', '" + id + "', '" + id + "', " + tt + ", '" + U + "', '" + E + "', '" + rg + "', '" + tm + "', '" + U + "')");
  });
}
const retirerSemis = () => q("DELETE FROM mvttransaction WHERE uuid LIKE '" + MARQUE + "%'");

/* base : chiffre d'affaires du jour (memes regles que le Z : ventes pointees du jour, avec lignes) et especes des mouvements */
const ventesZ = " FROM mvttransaction o WHERE o.createdAt BETWEEN '" + D + " 00:00:00' AND '" + D + " 23:59:59'"
  + " AND o.checked = 1 AND o.lg_EMPLACEMENT_ID = '" + E + "' AND o.typeTransaction IN (0, 1)";
/* ventes du Z : lignes des produits « hors chiffre d'affaires » (bool_ACCOUNT = 0) */
const horsCaBase = () => n(q("SELECT IFNULL(SUM(d.int_PRICE), 0) FROM t_preenregistrement_detail d WHERE d.bool_ACCOUNT = 0"
  + " AND d.lg_PREENREGISTREMENT_ID IN (SELECT o.pkey" + ventesZ + ")"));
const caBase = () => n(q("SELECT IFNULL(SUM(o.montantNet), 0)" + ventesZ
  + " AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = o.pkey)")) - horsCaBase();
/* especes des produits hors chiffre d'affaires (reglements des ventes de la balance) */
const espHorsCaBase = () => n(q("SELECT IFNULL(SUM(vr.amount_non_ca), 0) FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id"
  + " JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID WHERE p.dt_UPDATED >= '" + D + "' AND p.dt_UPDATED < DATE_ADD('" + D + "', INTERVAL 1 DAY)"
  + " AND p.str_STATUT = 'is_Closed' AND p.lg_TYPE_VENTE_ID <> '5' AND m.lg_EMPLACEMENT_ID = '" + E + "' AND p.imported = 0 AND vr.type_regelement = '1'"));
const espMvtsBase = () => n(q("SELECT IFNULL(SUM(montant), 0) FROM mvttransaction WHERE mvtdate = '" + D + "' AND typeTransaction > 2"
  + " AND lg_EMPLACEMENT_ID = '" + E + "' AND typeReglementId = '1'"));

const cartes = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.ticketz-carte')).map((c) => ({
  titre: c.querySelector('h6').textContent.trim(),
  lignes: Array.from(c.querySelectorAll('tr')).map((tr) => [tr.children[0].textContent.trim(), tr.children[1].textContent.trim()]),
  deborde: c.scrollWidth > c.clientWidth + 1
})));
const val = (carte, libelle) => { const l = carte && carte.lignes.find((x) => x[0] === libelle); return l ? n(l[1]) : null; };

async function lireZ(p) {
  await vues.saisir(p, 'ticketzmanager #dtStart', JJ);
  await vues.saisir(p, 'ticketzmanager #dtEnd', JJ);
  const rep = p.waitForResponse((r) => /\/caisse\/fetch-tickez/.test(r.url()), { timeout: 60000 });
  const t0 = Date.now();
  await p.click('.ticketz .x-btn:has-text("Afficher")');
  const j = await (await rep).json();
  await p.waitForTimeout(800);
  return { j: j.data, c: await cartes(p), ms: Date.now() - t0 };
}
async function lireBalance(p, ctx, avecPdf) {
  await vues.saisir(p, 'balancesalecahs #dtStart', JJ);
  await vues.saisir(p, 'balancesalecahs #dtEnd', JJ);
  const rep = p.waitForResponse((r) => /balancesalecash/.test(r.url()) && !/pdf/.test(r.url()) && r.request().method() === 'GET', { timeout: 180000 });
  const t0 = Date.now();
  await vues.cliquer(p, 'balancesalecahs #rechercher');
  const j = await (await rep).json();
  await p.waitForFunction(() => { const v = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0]; return v && v.getEl() && v.getEl().dom.querySelector('[data-vb="totalEspeces"]'); }, null, { timeout: 60000 }).catch(() => {});
  const ms = Date.now() - t0;
  const ecran = await p.evaluate(() => { const v = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0].getEl().dom;
    const c = v.querySelector('[data-vb="totalEspeces"]');
    const kpi = Array.from(v.querySelectorAll('.vb-kpi')).find((k) => /^Total esp/i.test(k.querySelector('.vb-kpi-lib').textContent));
    const h = v.querySelector('[data-vb="espHorsCa"]');
    return { ligne: c ? c.textContent : null, libelle: c ? c.parentNode.querySelector('.vb-lib').textContent : null, kpi: kpi ? kpi.querySelector('.vb-kpi-val').textContent : null,
      horsCa: h ? h.textContent : null,
      /* retour du 18/12 : texte visible du bloc, espaces normalises (une ligne hors CA revenue sous un autre balisage) */
      texteHorsCa: /hors\s+chiffre\s+d.affaires/i.test(v.textContent.replace(/\s+/g, ' ')) }; });
  let pdf = null;
  if (avecPdf) {
    const popup = ctx.waitForEvent('page', { timeout: 60000 });
    await vues.cliquer(p, 'balancesalecahs #imprimer');
    const fen = await popup;
    await fen.waitForLoadState('domcontentloaded').catch(() => {});
    const url = fen.url();
    await fen.close().catch(() => {});
    const b = await p.evaluate(async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return btoa(s); }, url);
    const f = path.join(os.tmpdir(), MARQUE + '.pdf');
    fs.writeFileSync(f, Buffer.from(b, 'base64'));
    pdf = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).replace(/\r/g, '');
    fs.unlinkSync(f);
  }
  return { j, ecran, pdf, ms };
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  try {
    ok('Précondition : jour d\'essai passé avec ventes comptant et crédit (' + D + ')', !!D && !!U);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    const erreurs = [];
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Ticket Z sans produits cochés');
    await p.waitForSelector('.ticketz-carte, .ticketz-vide', { timeout: 60000 });
    const zA = await lireZ(p);
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2 sans produits cochés');
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs #balanceGrid').length > 0, null, { timeout: 30000 });
    const bA = await lireBalance(p, ctx, false);

    poserSemis();
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Ticket Z sans produits cochés');
    await p.waitForSelector('.ticketz-carte, .ticketz-vide', { timeout: 60000 });
    const zC = await lireZ(p);
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2 sans produits cochés');
    const bC = await lireBalance(p, ctx, true);

    const totA = zA.c.find((x) => x.titre === 'Total général'), totC = zC.c.find((x) => x.titre === 'Total général');
    const moi = zC.c.find((x) => x.titre === 'Récapitulatif de ' + NOM_U);
    const moiA = zA.c.find((x) => x.titre === 'Récapitulatif de ' + NOM_U);
    const CA = "CHIFFRE D'AFFAIRES TOTAL GLOBAL";
    /* libelles */
    const toutes = zC.c.reduce((a, x) => a.concat(x.lignes.map((l) => l[0])), []);
    ok('Z : libellés « Espèce(COMPT/CRED) » et « Crédit(ASS/CARN) », plus de « Espèce(vno/vo) » ni « Crédit(vno/vo) »',
      toutes.includes('Espèce(COMPT/CRED)') && toutes.includes('Crédit(ASS/CARN)') && !toutes.some((l) => /^(Espèce|Crédit)\(vno\/vo\)/.test(l)), toutes.filter((l) => /vno|COMPT|ASS/.test(l)).slice(0, 6).join(' ; '));
    /* CA global */
    const ca = caBase();
    ok('Z : « CHIFFRE D\'AFFAIRES TOTAL GLOBAL » en tête des totaux, = base (net TTC des ventes du jour, sans les produits hors CA)', totC && totC.lignes[0][0] === CA && val(totC, CA) === ca, JSON.stringify({ ecran: val(totC, CA), base: ca }));
    ok('Z : chiffre d\'affaires global inchangé par les mouvements de caisse (bilan)', val(totA, CA) === val(totC, CA), val(totA, CA) + ' / ' + val(totC, CA));
    /* Retour du 05/12 : memes valeurs au Z et a la balance */
    const hca = horsCaBase();
    ok('Jeu varié : le jour d\'essai a des ventes de produits hors chiffre d\'affaires (sinon le contrôle ne prouve rien)', hca > 0, hca);
    ok('Rapprochement : CA du Z = CA de la balance (même jour)', val(totC, CA) === Number(bC.j.metaData.montantNet), val(totC, CA) + ' / ' + bC.j.metaData.montantNet);
    /* menus par paire du 18/12 : la rubrique « VENTES HORS CHIFFRE D'AFFAIRES » (05/12, non demandee) est retiree du Z */
    ok('Z : plus de ligne « VENTES HORS CHIFFRE D\'AFFAIRES » (18/12), alors que le jour en a', val(totC, "VENTES HORS CHIFFRE D'AFFAIRES") === null
      && !totC.lignes.some((l) => /HORS CHIFFRE/i.test(l[0])) && hca > 0, JSON.stringify(totC.lignes.slice(0, 3)));
    /* caisse d'essai */
    const hors = val(moi, 'Total espèce hors ticket monnaie'), solde = val(moi, 'Solde ticket monnaie'), point = val(moi, 'POINT CAISSIÈRE RÉEL');
    const avantU = moiA ? (val(moiA, 'Total espèce') || 0) : 0;
    ok('Z caisse d\'essai : solde ticket monnaie = 450 + 300 - 200 = 550', solde === 550, JSON.stringify(moi && moi.lignes));
    ok('Z caisse d\'essai : point caissière réel = espèces hors ticket monnaie + solde', point !== null && point === hors + solde, hors + ' + ' + solde + ' = ' + point);
    ok('Z caisse d\'essai (bilan) : point réel = total espèce d\'avant + 2 750 ; hors ticket monnaie = avant + 2 200', point === avantU + 2750 && hors === avantU + 2200, avantU + ' -> ' + hors + ' / ' + point);
    ok('Z caisse d\'essai : lignes du ticket monnaie à part (gardée 750, remboursée -200)', val(moi, 'Monnaie conservée (ticket)') === 750 || moi.lignes.some((l) => n(l[1]) === 750),
      JSON.stringify(moi.lignes.filter((l) => /onnaie|ticket/i.test(l[0]))));
    /* autres caissiers inchanges */
    const autresA = JSON.stringify(zA.c.filter((x) => x.titre !== 'Total général' && x.titre !== 'Récapitulatif de ' + NOM_U).map((x) => [x.titre, x.lignes]));
    const autresC = JSON.stringify(zC.c.filter((x) => x.titre !== 'Total général' && x.titre !== 'Récapitulatif de ' + NOM_U).map((x) => [x.titre, x.lignes]));
    ok('Z (bilan) : cartes des autres caissiers inchangées', autresA === autresC && zC.c.length >= 3, (zC.c.length - 1) + ' caissier(s)');
    /* totaux */
    const pts = zC.c.filter((x) => x.titre !== 'Total général').reduce((s, x) => s + (val(x, 'POINT CAISSIÈRE RÉEL') !== null ? val(x, 'POINT CAISSIÈRE RÉEL') : (val(x, 'Total espèce') || 0)), 0);
    ok('Z : TOTAL ESP = somme des points caissière (ou total espèce) des caisses', val(totC, 'TOTAL ESP') === pts, val(totC, 'TOTAL ESP') + ' / ' + pts);
    ok('Z (bilan) : TOTAL ESP +2 750, TOTAL CH +7 000', val(totC, 'TOTAL ESP') - (val(totA, 'TOTAL ESP') || 0) === 2750 && val(totC, 'TOTAL CH') - (val(totA, 'TOTAL CH') || 0) === 7000,
      (val(totA, 'TOTAL ESP')) + ' -> ' + val(totC, 'TOTAL ESP') + ' ; CH ' + val(totA, 'TOTAL CH') + ' -> ' + val(totC, 'TOTAL CH'));
    const dues = n(q("SELECT IFNULL(SUM(montant), 0) FROM mvttransaction WHERE createdAt BETWEEN '" + D + " 00:00:00' AND '" + D + " 23:59:59' AND checked = 1 AND lg_EMPLACEMENT_ID = '" + E + "' AND typeMvtCaisseId = '11' AND typeReglementId = '1'"));
    const remb = -n(q("SELECT IFNULL(SUM(montant), 0) FROM mvttransaction WHERE createdAt BETWEEN '" + D + " 00:00:00' AND '" + D + " 23:59:59' AND checked = 1 AND lg_EMPLACEMENT_ID = '" + E + "' AND typeMvtCaisseId = '12' AND typeReglementId = '1'"));
    ok('Z : TOTAL MONNAIES DUES = base (750) et TOTAL MONNAIES REMBOURSÉES = base (200)', val(totC, 'TOTAL MONNAIES DUES (TICKET)') === dues && dues === 750
      && val(totC, 'TOTAL MONNAIES REMBOURSÉES') === remb && remb === 200, JSON.stringify({ dues, remb, lignes: totC.lignes.slice(-3) }));
    ok('Z : totaux sans ticket monnaie avant le jeu (pas de ligne de monnaies)', !totA.lignes.some((l) => /MONNAIES/.test(l[0])), JSON.stringify(totA.lignes.map((l) => l[0])));
    ok('Z : écran = réponse du serveur (totaux)', JSON.stringify(totC.lignes.map((l) => l[0])) === JSON.stringify(zC.j.totaux.map((l) => l.modeLibelle)), '');
    /* balance */
    const te = bC.j.ventilation.caisse.totalEspeces, teA = bA.j.ventilation.caisse.totalEspeces;
    const ehca = espHorsCaBase();
    ok('Balance : total espèces = espèces des ventes + espèces hors CA + espèces des mouvements (base)', te.montant === Number(bC.j.metaData.montantEsp) + ehca + espMvtsBase()
      && te.mouvements === espMvtsBase() && te.horsCa === ehca && ehca > 0, JSON.stringify(te) + ' base mvts ' + espMvtsBase() + ' hors CA ' + ehca);
    ok('Balance (bilan) : total espèces +2 750 (le chèque n\'y entre pas)', te.montant - teA.montant === 2750, teA.montant + ' -> ' + te.montant);
    ok('Balance écran : ligne « TOTAL ESPÈCES (ventes + mouvements) » et tuile « Total espèces » = réponse', n(bC.ecran.ligne) === te.montant && n(bC.ecran.kpi) === te.montant
      && /TOTAL ESP/.test(bC.ecran.libelle) && Number(bC.j.metaData.totalEspeces) === te.montant, JSON.stringify(bC.ecran));
    ok('Rapprochement : TOTAL ESP du Z = TOTAL ESPÈCES de la balance (même jour)', val(totC, 'TOTAL ESP') === te.montant, val(totC, 'TOTAL ESP') + ' / ' + te.montant);
    /* retour du 18/12 : la ligne « dont espèces hors chiffre d'affaires » n'avait pas été demandée ; retirée de l'écran et du PDF,
       le total espèces garde ces espèces (inchangé) */
    ok('Balance écran : pas de ligne « dont espèces hors chiffre d\'affaires » (retour du 18/12), alors que la période en a', bC.ecran.horsCa === null && bC.ecran.texteHorsCa === false && ehca > 0, JSON.stringify(bC.ecran) + ' ; hors CA en base ' + ehca);
    ok('Rapprochement : variation du total espèces identique au Z et à la balance (+2 750 des deux côtés)',
      te.montant - teA.montant === val(totC, 'TOTAL ESP') - val(totA, 'TOTAL ESP'), (te.montant - teA.montant) + ' / ' + (val(totC, 'TOTAL ESP') - val(totA, 'TOTAL ESP')));
    const fmt = (x) => (x < 0 ? '-' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const lPdf = (bC.pdf || '').split('\n').find((l) => /TOTAL ESP.CES \(ventes \+ mouvements\)/.test(l)) || '';
    const kPdf = (bC.pdf || '').split('\n').find((l) => /Total esp.ces/.test(l)) || '';
    ok('PDF de la balance : ligne « TOTAL ESPÈCES (ventes + mouvements) » et « Total espèces » du résumé = écran', lPdf.indexOf(fmt(te.montant)) >= 0 && kPdf.indexOf(fmt(te.montant)) >= 0,
      JSON.stringify({ lPdf: lPdf.trim(), kPdf: kPdf.trim(), attendu: fmt(te.montant) }));
    const textePdf = (bC.pdf || '').replace(/\s+/g, ' ').trim();
    const hPdf = /hors chiffre d.affaires/i.test(textePdf);
    ok('PDF de la balance : pas de ligne « dont espèces hors chiffre d\'affaires » (retour du 18/12, espaces et sauts de ligne normalisés)', ehca > 0 && !hPdf && textePdf.length > 0, hPdf ? 'présente' : 'absente');
    /* ergonomie */
    ok('Ergonomie 1 280 × 600 : aucune carte du Z ne déborde', zC.c.every((x) => !x.deborde), '');
    ok('Délais : Z et balance affichés sous 15 s', zC.ms < 15000 && bC.ms < 15000, zC.ms + ' / ' + bC.ms + ' ms');
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await b.close().catch(() => {});
    retirerSemis();
    ok('Jeu d\'essai retiré', q("SELECT COUNT(*) FROM mvttransaction WHERE uuid LIKE '" + MARQUE + "%'") === '0');
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' en échec' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
