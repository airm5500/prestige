/* DEMANDE DU 10/12, POINT 1 : balance vente caisse (vue et PDF).
 *  - « CRÉDIT » (Clients et ventes) et « Ventes à crédit » (CAISSE) = part prise en charge par les organismes seule ;
 *  - la part du client des ventes à crédit (payée au comptoir ou laissée en différé) a sa propre ligne : elle ne
 *    disparaît pas ; TOTAL = chiffre d'affaires = comptant + crédit (organismes) + part client : chaque montant une fois ;
 *  - « Total caisse » en gras dans le résumé = espèces + mobile money + carte bancaire + chèques (ni fonds de caisse,
 *    ni entrées, ni sorties, ni virements).
 * Vrai chemin : écran « Balance Vente/Caisse2 » (période, « rechercher »), bouton « Imprimer » -> PDF.
 * Jour d'essai : un jour passé de la base d'essai qui a des ventes à crédit dont la part client est payée en espèces ET
 * en mobile money, et des ventes à crédit prises en charge à 100 % (jeu varié, plusieurs caisses).
 * Rapprochement ligne par ligne : écran = réponse du serveur = PDF = base.
 *  - base, part des organismes : somme des mouvements « montantCredit » des ventes à crédit de la balance, recoupée par
 *    la somme des parts des tiers payants des mêmes ventes ;
 *  - base, total caisse : règlements des ventes de la balance (espèces, chèques, carte, mobile money).
 * Ergonomie : « Total caisse » en gras et visible à 1 280 × 600, ligne « Part client » lisible ; délai d'affichage et
 * d'impression sous 15 s. Lecture seule : rien n'est écrit en base.
 * Lancement seul : node src/test/e2e/balance/test-balance-credit-tp-total-caisse-1012.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function okBase(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const n = (s) => Number(String(s === undefined || s === null ? '' : s).replace(/[^\d-]/g, '')) || 0;
const fmt = (x) => (x < 0 ? '-' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const MARQUE = 'ZZE2E-BC-' + String(Date.now()).slice(-6);
const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const E = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");
const MOBILE = "('7','8','9','10','19','70','80') OR vr.type_regelement IN (SELECT lg_TYPE_REGLEMENT_ID FROM t_type_reglement WHERE str_CATEGORIE = 'MOBILE_MONEY')";
/* jour d'essai : ventes a credit avec part client en especes et en mobile money, et ventes prises en charge a 100 % */
const JOUR_VARIE = process.env.JOUR_1012 || q("SELECT m.mvtdate FROM mvttransaction m WHERE m.typeTransaction = 1 AND m.checked = 1 AND m.montantCredit > 0"
  + " AND m.lg_EMPLACEMENT_ID = '" + E + "' AND m.mvtdate BETWEEN CURDATE() - INTERVAL 120 DAY AND CURDATE() - INTERVAL 1 DAY GROUP BY m.mvtdate"
  + " HAVING SUM(m.typeReglementId = '1' AND m.montantCredit < m.montantNet) > 0 AND SUM(m.typeReglementId IN ('7','8','9','10','19') AND m.montantCredit < m.montantNet) > 0"
  + " AND SUM(m.montantCredit = m.montantNet) > 0 ORDER BY COUNT(DISTINCT m.caisse) DESC, COUNT(*) DESC LIMIT 1");
/* retour Codex du 10/12 : jour avec annulations de ventes a credit (net et part des organismes contrepasses) */
const JOUR_ANNULATIONS = process.env.JOUR_ANNUL_1012 || q("SELECT m.mvtdate FROM mvttransaction m WHERE m.typeTransaction = 1 AND m.checked = 1"
  + " AND m.lg_EMPLACEMENT_ID = '" + E + "' AND m.mvtdate BETWEEN CURDATE() - INTERVAL 200 DAY AND CURDATE() - INTERVAL 1 DAY GROUP BY m.mvtdate"
  + " HAVING SUM(m.montantCredit < 0) > 0 ORDER BY SUM(m.montantCredit < 0) DESC LIMIT 1");
let D = '', JJ = '', ventes = '';

/* ventes retenues par la balance (memes filtres que BalanceServiceImpl) */
const choisirJour = (jour) => { D = jour; JJ = String(D).split('-').reverse().join('/'); ventes = " FROM mvttransaction m JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = m.pkey"
  + " WHERE p.dt_UPDATED >= '" + D + "' AND p.dt_UPDATED < DATE_ADD('" + D + "', INTERVAL 1 DAY) AND p.str_STATUT = 'is_Closed'"
  + " AND p.lg_TYPE_VENTE_ID <> '5' AND m.lg_EMPLACEMENT_ID = '" + E + "' AND p.imported = 0"
  + " AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)"; };
const base = () => {
  const tp = n(q("SELECT IFNULL(SUM(m.montantCredit), 0)" + ventes + " AND m.typeTransaction = 1"));
  const tpTiers = n(q("SELECT IFNULL(SUM(t.int_PRICE), 0) FROM t_preenregistrement_compte_client_tiers_payent t WHERE t.lg_PREENREGISTREMENT_ID IN (SELECT p.lg_PREENREGISTREMENT_ID"
    + ventes + " AND m.typeTransaction = 1)"));
  const r = (cond) => n(q("SELECT IFNULL(SUM(vr.montant_attentu - IFNULL(vr.amount_non_ca, 0)), 0) FROM vente_reglement vr WHERE (" + cond + ") AND vr.vente_id IN (SELECT p.lg_PREENREGISTREMENT_ID" + ventes + ")"));
  const especes = r("vr.type_regelement = '1'"), cheques = r("vr.type_regelement = '2'"), carte = r("vr.type_regelement = '3'"), mobile = r("vr.type_regelement IN " + MOBILE);
  const virements = r("vr.type_regelement = '6'");
  /* ventes a credit dont la part client est payee en especes / en mobile money ce jour-la */
  const vcEsp = n(q("SELECT COUNT(*)" + ventes + " AND m.typeTransaction = 1 AND m.montantCredit < m.montantNet AND m.typeReglementId = '1'"));
  const vcMob = n(q("SELECT COUNT(*)" + ventes + " AND m.typeTransaction = 1 AND m.montantCredit < m.montantNet AND m.typeReglementId IN ('7','8','9','10','19')"));
  const vc100 = n(q("SELECT COUNT(*)" + ventes + " AND m.typeTransaction = 1 AND m.montantCredit = m.montantNet"));
  const annul = n(q("SELECT COUNT(*)" + ventes + " AND m.typeTransaction = 1 AND m.montantCredit < 0"));
  return { tp, tpTiers, especes, cheques, carte, mobile, virements, vcEsp, vcMob, vc100, annul };
};

async function lireBalance(p, ctx) {
  await vues.saisir(p, 'balancesalecahs #dtStart', JJ);
  await vues.saisir(p, 'balancesalecahs #dtEnd', JJ);
  const rep = p.waitForResponse((r) => /balancesalecash/.test(r.url()) && !/pdf/.test(r.url()) && r.request().method() === 'GET', { timeout: 180000 });
  const t0 = Date.now();
  await vues.cliquer(p, 'balancesalecahs #rechercher');
  const j = await (await rep).json();
  await p.waitForFunction(() => { const v = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0]; return v && v.getEl() && v.getEl().dom.querySelector('[data-vb="totalCaisse"]'); }, null, { timeout: 60000 }).catch(() => {});
  const ms = Date.now() - t0;
  const ecran = await p.evaluate(() => {
    const v = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0].getEl().dom;
    const bloc = (titre) => { const c = Array.from(v.querySelectorAll('.vb-col')).find((x) => x.querySelector('.vb-titre') && x.querySelector('.vb-titre').textContent.trim() === titre); return c || v; };
    const ligne = (re, titre) => { const tr = Array.from(bloc(titre || 'Clients et ventes').querySelectorAll('tr')).find((x) => x.querySelector('.vb-lib') && re.test(x.querySelector('.vb-lib').textContent.trim())); return tr ? Array.from(tr.children).map((c) => c.textContent.trim()) : null; };
    const k = v.querySelector('[data-vb="totalCaisse"]');
    const val = k ? k.querySelector('.vb-kpi-val') : null, lib = k ? k.querySelector('.vb-kpi-lib') : null;
    const r = k ? k.getBoundingClientRect() : null;
    return { credit: ligne(/^CRÉDIT$/), partClient: ligne(/^Part client des ventes à crédit/), total: ligne(/^TOTAL$/), comptant: ligne(/^COMPTANT$/),
      ventesCredit: ligne(/^Ventes à crédit$/, 'Caisse'),
      /* retour du 15/12 : tableau du haut (Balance vente / caisse) */
      haut: { credit: ligne(/^CRÉDIT$/, 'Balance vente / caisse'), partClient: ligne(/^Part client des ventes à crédit/, 'Balance vente / caisse'),
        comptant: ligne(/^COMPTANT$/, 'Balance vente / caisse'), total: ligne(/^TOTAL$/, 'Balance vente / caisse'),
        mesure: (() => { const c = bloc('Balance vente / caisse'), t = c.querySelector('table'), l = c.querySelector('[data-vb="partClientHaut"]'); const m = () => Math.round(t.getBoundingClientRect().right) + '/' + Math.round(c.getBoundingClientRect().right) + '/' + window.innerWidth; const avec = m(); let sans = ''; if (l) { l.style.display = 'none'; sans = m(); l.style.display = ''; } return { avec, sans, defile: c.scrollWidth + '/' + c.clientWidth }; })(),
        deborde: (() => { const c = bloc('Balance vente / caisse'), t = c.querySelector('table'); const rc = c.getBoundingClientRect(), rt = t.getBoundingClientRect(); return rt.right > rc.right + 1 || rt.right > window.innerWidth + 1; })(),
        coupe: Array.from(bloc('Balance vente / caisse').querySelectorAll('.vb-lib')).some((x) => x.scrollWidth > x.clientWidth + 1) },
      kpi: val ? val.textContent : null, kpiLib: lib ? lib.textContent : null,
      grasVal: val ? Number(getComputedStyle(val).fontWeight) : 0, grasLib: lib ? Number(getComputedStyle(lib).fontWeight) : 0,
      titre: k ? k.getAttribute('title') : null, kpiVisible: !!r && r.width > 0 && r.height > 0,
      debordeKpi: k ? k.scrollWidth > k.clientWidth + 1 : true };
  });
  const popup = ctx.waitForEvent('page', { timeout: 60000 });
  await vues.cliquer(p, 'balancesalecahs #imprimer');
  const fen = await popup;
  const url = fen.url();
  await fen.close().catch(() => {});
  /* delai d'impression : une generation du PDF, celle que relit le test */
  const t1 = Date.now();
  const b = await p.evaluate(async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return btoa(s); }, url);
  const msPdf = Date.now() - t1;
  const f = path.join(os.tmpdir(), MARQUE + '.pdf');
  fs.writeFileSync(f, Buffer.from(b, 'base64'));
  const pdf = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).replace(/\r/g, '');
  fs.unlinkSync(f);
  if (process.env.PDF_1012) { fs.writeFileSync(process.env.PDF_1012, pdf); }
  return { j, ecran, pdf, ms, msPdf };
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  try {
    okBase('Précondition : jours d\'essai passés trouvés (varié ' + JOUR_VARIE + ', annulations ' + JOUR_ANNULATIONS + ')', !!JOUR_VARIE && !!JOUR_ANNULATIONS && JOUR_VARIE !== JOUR_ANNULATIONS && !!U);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    const erreurs = [];
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2');
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs #balanceGrid').length > 0, null, { timeout: 30000 });
    for (const [jour, nature] of [[JOUR_VARIE, 'varié'], [JOUR_ANNULATIONS, 'annulations']]) {
    choisirJour(jour);
    const ok = (nom, c, d) => okBase('[' + D + '] ' + nom, c, d);
    const bs = base();
    if (nature === 'varié') {
      ok('Jeu varié : ventes à crédit avec part client en espèces, en mobile money, et prises en charge à 100 %', bs.vcEsp > 0 && bs.vcMob > 0 && bs.vc100 > 0,
        JSON.stringify({ especes: bs.vcEsp, mobile: bs.vcMob, cent: bs.vc100 }));
    } else {
      ok('Jeu varié : ventes à crédit annulées ce jour-là (part des organismes contrepassée)', bs.annul > 0, bs.annul + ' annulation(s)');
    }
    const r = await lireBalance(p, ctx);
    const v = r.j.ventilation, md = r.j.metaData;
    const vo = (r.j.data || []).find((x) => x.typeVente === 'VO') || {};
    v.partClientCredit = v.partClientCredit || {};
    v.totalCaisse = v.totalCaisse || {};
    const tp = v.credit.montant, pc = v.partClientCredit.montant;

    /* regles (rapportees a la reponse) */
    ok('Réponse : CRÉDIT = part des organismes de la ligne CRÉDIT (signée, annulations comprises) = « Part tiers payant »', tp === Number(vo.montantTp) && tp === v.creditCa.montant
      && Math.abs(tp) <= Math.abs(Number(vo.montantNet)) && tp > 0, JSON.stringify({ credit: tp, montantTp: vo.montantTp, net: vo.montantNet, creditCa: v.creditCa.montant }));
    ok('Réponse : part client = net des ventes à crédit − part des organismes, > 0 (espèces et mobile money)', pc === Number(vo.montantNet) - tp && pc > 0, pc + ' = ' + vo.montantNet + ' − ' + tp);
    ok('Réponse : chaque montant une fois — comptant + crédit + part client = TOTAL (chiffre d\'affaires)', v.comptant.montant + tp + pc === v.chiffreAffaires,
      v.comptant.montant + ' + ' + tp + ' + ' + pc + ' / ' + v.chiffreAffaires);
    ok('Réponse : CAISSE « Ventes à crédit » = CRÉDIT', v.caisse.ventesCredit.montant === tp, v.caisse.ventesCredit.montant + ' / ' + tp);
    ok('Réponse : total caisse = espèces + mobile + carte + chèques du résumé', v.totalCaisse.montant === Number(md.montantEsp) + Number(md.montantMobilePayment) + Number(md.montantCB) + Number(md.montantCheque),
      JSON.stringify(v.totalCaisse));
    ok('Réponse : total caisse sans fonds de caisse, entrées, sorties ni virements (quatre modes seulement)',
      JSON.stringify(Object.keys(v.totalCaisse).sort()) === JSON.stringify(['carte', 'cheques', 'especes', 'mobile', 'montant']), JSON.stringify(Object.keys(v.totalCaisse)));

    /* base */
    ok('Rapprochement base : CRÉDIT = somme des parts des organismes des ventes à crédit (mouvements)', tp === bs.tp, tp + ' / ' + bs.tp);
    // arrondis de la base : au plus 1 F par vente a credit entre le mouvement et les parts enregistrees des tiers payants
    ok('Rapprochement base : recoupé par les parts des tiers payants enregistrées sur les ventes (arrondi ≤ 1 F par vente)',
      Math.abs(bs.tpTiers - bs.tp) <= Number(vo.nbreVente || 0), bs.tpTiers + ' / ' + bs.tp + ' (' + vo.nbreVente + ' ventes)');
    ok('Rapprochement base : total caisse = règlements espèces + mobile + carte + chèques des ventes', v.totalCaisse.montant === bs.especes + bs.mobile + bs.carte + bs.cheques
      && v.totalCaisse.especes === bs.especes && v.totalCaisse.mobile === bs.mobile && v.totalCaisse.carte === bs.carte && v.totalCaisse.cheques === bs.cheques,
      JSON.stringify({ reponse: v.totalCaisse, base: bs }));

    /* ecran */
    const e = r.ecran;
    ['credit', 'partClient', 'total', 'comptant', 'ventesCredit'].forEach((k) => { e[k] = e[k] || []; });
    ok('Écran : ligne CRÉDIT, colonne « Montant net » = réponse', e.credit && n(e.credit[3]) === tp, JSON.stringify(e.credit));
    ok('Écran : ligne « Part client des ventes à crédit (comptant ou différé) » = réponse', e.partClient && n(e.partClient[3]) === pc, JSON.stringify(e.partClient));
    ok('Écran : COMPTANT + CRÉDIT + part client = TOTAL affiché', e.total && e.comptant && n(e.comptant[3]) + n(e.credit[3]) + n(e.partClient[3]) === n(e.total[3]), JSON.stringify(e.total));
    ok('Écran : CAISSE « Ventes à crédit » = CRÉDIT', e.ventesCredit && n(e.ventesCredit[2]) === tp, JSON.stringify(e.ventesCredit));
    ok('Écran : tuile « Total caisse » = réponse', n(e.kpi) === v.totalCaisse.montant && /Total caisse/i.test(e.kpiLib), e.kpiLib + ' ' + e.kpi);
    ok('Ergonomie : « Total caisse » en gras (libellé et montant), visible et sans débordement à 1 280 × 600', e.grasVal >= 700 && e.grasLib >= 700 && e.kpiVisible && !e.debordeKpi,
      JSON.stringify({ grasVal: e.grasVal, grasLib: e.grasLib, visible: e.kpiVisible }));
    ok('Ergonomie : le survol de « Total caisse » détaille les quatre modes', /Esp.ces .* \+ mobile money .* \+ carte bancaire .* \+ ch.ques/.test(e.titre || ''), e.titre);

    /* retour du 15/12 : tableau du haut, ligne CRÉDIT = part des organismes seule ; colonnes : libellé, ventes, brut, remise, net, %, panier, espèces, chèques, carte, différé, mobile, points, ticket monnaie, tiers payant */
    const h = e.haut || {}; ['credit', 'partClient', 'comptant', 'total'].forEach((k) => { h[k] = h[k] || []; });
    const netVo = Number(vo.montantNet || 0);
    ok('Écran, tableau du haut : CRÉDIT brut = net = tiers payant = part des organismes (et non le net des ventes à crédit)', n(h.credit[2]) === tp && n(h.credit[4]) === tp && n(h.credit[14]) === tp && n(h.credit[3]) === 0 && tp !== netVo, JSON.stringify(h.credit) + ' / ' + tp + ' / net ' + netVo);
    ok('Écran, tableau du haut : aucun encaissement sur la ligne CRÉDIT (espèces, chèques, carte, différé, mobile)', [7, 8, 9, 10, 11].every((i) => n(h.credit[i]) === 0), JSON.stringify(h.credit));
    ok('Écran, tableau du haut : ligne « Part client des ventes à crédit » = net − part des organismes, avec ses espèces et son mobile money', n(h.partClient[4]) === netVo - tp && n(h.partClient[7]) === Number(vo.montantEsp || 0) && n(h.partClient[11]) === Number(vo.montantMobilePayment || 0) && n(h.partClient[10]) === Number(vo.montantDiff || 0) && h.partClient[1] === '' && h.partClient[14] === '',
      JSON.stringify(h.partClient) + ' / ' + (netVo - tp));
    ok('Écran, tableau du haut : COMPTANT + CRÉDIT + part client = TOTAL (net, brut, espèces, mobile)', [2, 4, 7, 11].every((i) => n(h.comptant[i]) + n(h.credit[i]) + n(h.partClient[i]) === n(h.total[i])) && n(h.total[4]) === Number(md.montantNet), JSON.stringify(h.total));
    ok('Écran, tableau du haut : les pourcentages font toujours 100', n(h.comptant[5]) + n(h.credit[5]) + n(h.partClient[5]) === 100, [h.comptant[5], h.credit[5], h.partClient[5]].join(' + '));
    /* le tableau (15 colonnes) dépassait déjà de son cadre à 1 280 px avant le 15/12 (cadre défilant) : on vérifie que la nouvelle ligne ne l'élargit pas */
    ok('Ergonomie : la ligne « Part client » n\u2019élargit pas le tableau du haut et aucun libellé n\u2019est coupé à 1 280 × 600', h.mesure && h.mesure.avec === h.mesure.sans && h.coupe === false, JSON.stringify({ deborde: h.deborde, coupe: h.coupe, mesure: h.mesure }));

    /* PDF */
    const lignes = r.pdf.split('\n');
    const iHaut = lignes.findIndex((l) => /Libellé\s+Ventes\s+Brut TTC/.test(l));
    const hautPdf = iHaut < 0 ? [] : lignes.slice(iHaut, iHaut + 12);
    const lh = (re) => (hautPdf.find((l) => re.test(l)) || '').trim();
    const cols = (l) => l.replace(/^\D+/, '').split(/\s{2,}/).map((x) => n(x));
    const hCredit = cols(lh(/^\s*CRÉDIT\s/)), hPart = cols(lh(/Part client des ventes à crédit/)), hCompt = cols(lh(/^\s*COMPTANT\s/)), hTot = cols(lh(/^\s*TOTAL\s/));
    ok('PDF, tableau du haut : CRÉDIT brut = net = part des organismes, sans espèces ni mobile money', hCredit[1] === tp && hCredit[3] === tp && hCredit[2] === 0 && hCredit[4] === 0 && hCredit[5] === 0, JSON.stringify(hCredit) + ' / ' + tp);
    ok('PDF, tableau du haut : part client = écran (net, espèces, mobile money)', hPart[2] === netVo - tp && hPart[3] === Number(vo.montantEsp || 0) && hPart[4] === Number(vo.montantMobilePayment || 0), JSON.stringify(hPart) + ' / ' + (netVo - tp));
    ok('PDF, tableau du haut : COMPTANT + CRÉDIT + part client = TOTAL (net)', hCompt[3] + hCredit[3] + hPart[2] === hTot[3] && hTot[3] === Number(md.montantNet), [hCompt[3], hCredit[3], hPart[2], hTot[3]].join(' / '));
    const lp = (re) => (lignes.find((l) => re.test(l)) || '').trim();
    const pCredit = lp(/^\s*CRÉDIT\s+\d.*%/), pPart = lp(/Part client des ventes à crédit/), pVc = lp(/^\s*Ventes à crédit\s/), pTot = lp(/^\s*TOTAL CAISSE\s+\d/);
    ok('PDF : ligne CRÉDIT = écran (part des organismes)', pCredit.indexOf(fmt(tp)) >= 0, pCredit + ' / ' + fmt(tp));
    ok('PDF : ligne « Part client des ventes à crédit » = écran', pPart.indexOf(fmt(pc)) >= 0, pPart + ' / ' + fmt(pc));
    ok('PDF : CAISSE « Ventes à crédit » = écran', pVc.indexOf(fmt(tp)) >= 0, pVc + ' / ' + fmt(tp));
    ok('PDF : « TOTAL CAISSE » du résumé = écran', pTot.indexOf(fmt(v.totalCaisse.montant)) >= 0, pTot + ' / ' + fmt(v.totalCaisse.montant));
    /* bandeau : la ligne des valeurs suit celle des titres (CA NET ... CRÉDIT) ; CRÉDIT est la dernière colonne */
    const iTitres = lignes.findIndex((l) => /CA NET/.test(l) && /CRÉDIT\s*$/.test(l));
    const lValeurs = iTitres >= 0 ? (lignes.slice(iTitres + 1).find((l) => l.trim()) || '') : '';
    const kpiCredit = lValeurs.trim().split(/\s{2,}/).pop();
    ok('PDF : indicateur « CRÉDIT » du bandeau = part des organismes (et non le net des ventes à crédit)', n(kpiCredit) === tp && tp !== Number(vo.montantNet),
      kpiCredit + ' / ' + fmt(tp) + ' (net ' + vo.montantNet + ')');

    ok('Délais : balance affichée et PDF obtenu chacun sous 15 s', r.ms < 15000 && r.msPdf < 15000, r.ms + ' / ' + r.msPdf + ' ms');
    }
    okBase('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    okBase('Déroulé sans exception', false, err.stack);
  } finally {
    await b.close().catch(() => {});
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' en échec' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
