/* MENUS PAR PAIRE : ECRAN D'ORIGINE (SANS PRODUITS COCHES) / COPIE « ... TOUT COMPRIS » (demande du 18/12, decision du
 * 19/12 : les ecrans d'origine restent sans produits cochés, pour ne pas perdre les utilisateurs ; rapprochement sur
 * capitale).
 *
 * Menu « produits » : un article coche (t_famille.bool_ACCOUNT = 0, recopie sur t_preenregistrement_detail.bool_ACCOUNT)
 * est hors chiffre d'affaires. Cinq ecrans ont desormais deux menus : l'ecran d'origine, inchange, qui retire ces
 * lignes, et sa copie « ... tout compris », qui les compte. Aucune ligne « dont hors CA » dans l'un ou l'autre ;
 * seule la copie dit « tout compris » dans ses titres.
 *
 * Lecture seule, sur les ventes deja en base (rien n'est ecrit). Periode : le dernier mois complet qui contient a la fois
 * des ventes mixtes, des ventes entierement hors CA et des lignes hors CA en vente carnet (choisi en base), plus deux
 * jours de ce mois pour le Z (un jour avec du hors CA en carnet, un jour avec une vente entierement hors CA).
 * Pour chaque paire, les deux menus ouverts par leur libelle, periode saisie, « rechercher » (par les clics) :
 *  1. Balance Vente/Caisse2 : montantTTC et nombre de ventes, ecran = reponse ; PDF de chaque version ;
 *  2. Tableau bord pharmacien, par jour : « C.A Net » et « Nbre Clients » jour par jour ; PDF de chaque version ;
 *  3. Statistique sur TVA2 : « Total TTC » par taux ; PDF de chaque version ;
 *  4. Rapport activite : cartes « Montant TTC » et « Montant net » ; PDF de chaque version ;
 *  5. Ticket Z : « CHIFFRE D'AFFAIRES TOTAL GLOBAL », sur le mois et sur deux jours.
 * Rapprochements : « sans » = base comptee ; « tout compris » = « sans » + lignes cochees de la base (memes filtres que
 * l'ecran), jour par jour pour le tableau de bord ; nombre de ventes / clients identique dans les deux versions ;
 * chaque demande porte bien sansCoches=true ou false ; aucune ligne « hors chiffre d'affaires » affichee.
 * Ergonomie : les cinq copies « tout compris » a 1280 x 600, 1366 x 768 et 1920 x 1080 (outils/ergonomie-ecran.js).
 * Bilan : aucune ecriture (aucune vente creee, aucune requete d'ecriture vers l'API).
 * Lancement seul : DB_TEST=capitale E2E_BASE_LIBRE=1 BASE=... node src/test/e2e/balance/test-menus-tout-compris-rapprochement-1812.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const ERGO = require('../outils/ergonomie-ecran');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').replace(/\n$/, '');
const lignes = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const N = (x) => Math.round(Number(x) || 0);
const TMP = path.join(ENV_E2E.TMP, 'menus-sans-coches-1812'); fs.mkdirSync(TMP, { recursive: true });

const U = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const E = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${U}'`);
const VENTES = `FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
  JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID WHERE p.str_STATUT = 'is_Closed' AND p.imported = 0 AND p.lg_TYPE_VENTE_ID <> '5' AND u.lg_EMPLACEMENT_ID = '${E}'`;

const MOIS = q(`SELECT m FROM (SELECT DATE_FORMAT(x.j, '%Y-%m') m, SUM(x.mixte) mixtes, SUM(x.toutHors) toutHors, SUM(x.carnet) carnets FROM
  (SELECT DATE(p.dt_UPDATED) j, MAX(d.bool_ACCOUNT) > 0 AND MIN(d.bool_ACCOUNT) = 0 mixte, MAX(d.bool_ACCOUNT) = 0 toutHors,
   MIN(d.bool_ACCOUNT) = 0 AND p.lg_TYPE_VENTE_ID = '3' carnet ${VENTES} AND p.dt_UPDATED < DATE_FORMAT(CURDATE(), '%Y-%m-01')
   AND p.dt_UPDATED >= DATE_FORMAT(CURDATE(), '%Y-%m-01') - INTERVAL 6 MONTH GROUP BY p.lg_PREENREGISTREMENT_ID) x GROUP BY m) t
  WHERE mixtes > 0 AND toutHors > 0 AND carnets > 0 ORDER BY m DESC LIMIT 1`);
const DU = MOIS + '-01';
const AU = q(`SELECT LAST_DAY('${DU}')`);
const fr = (iso) => iso.split('-').reverse().join('/');
const PERIODE = `p.dt_UPDATED >= '${DU}' AND p.dt_UPDATED < DATE_ADD('${AU}', INTERVAL 1 DAY)`;

/* base, memes filtres que la balance et le tableau de bord : par jour, lignes comptees (net de remise) et lignes cochees
   (brut et net de remise) */
function baseParJour() {
  const r = {};
  for (const [j, ca, brut, horsBrut, horsNet] of lignes(`SELECT DATE_FORMAT(p.dt_UPDATED, '%d/%m/%Y'),
      SUM(CASE WHEN d.bool_ACCOUNT THEN d.int_PRICE - IFNULL(d.int_PRICE_REMISE, 0) ELSE 0 END),
      SUM(CASE WHEN d.bool_ACCOUNT THEN d.int_PRICE ELSE 0 END),
      SUM(CASE WHEN d.bool_ACCOUNT THEN 0 ELSE d.int_PRICE END),
      SUM(CASE WHEN d.bool_ACCOUNT THEN 0 ELSE d.int_PRICE - IFNULL(d.int_PRICE_REMISE, 0) END) ${VENTES} AND ${PERIODE} GROUP BY 1`)) {
    r[j] = { ca: N(ca), brut: N(brut), horsBrut: N(horsBrut), horsNet: N(horsNet) };
  }
  return r;
}
/* TVA : meme requete que v3/tvas (test retours/test-tva-et-motifs-rapides.js), lignes comptees ou cochees */
const tvaBase = (comptees) => lignes(`SELECT d.valeurTva, SUM(d.int_PRICE) FROM t_preenregistrement_detail d, t_preenregistrement p, t_user u, mvttransaction m
  WHERE p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID AND p.lg_PREENREGISTREMENT_ID = m.pkey AND ${comptees ? '' : 'NOT '}d.bool_ACCOUNT
  AND p.lg_TYPE_VENTE_ID <> '5' AND p.str_STATUT = 'is_Closed' AND p.imported = 0 AND ${PERIODE} AND p.lg_USER_ID = u.lg_USER_ID
  AND u.lg_EMPLACEMENT_ID = '${E}' AND p.lg_EMPLACEMENT_VENTE_ID IS NULL AND p.lg_PREENREGISTREMENT_ID NOT IN (SELECT v.preenregistrement_id FROM vente_exclu v)
  GROUP BY d.valeurTva`).reduce((o, [t, m]) => { o[N(t)] = N(m); return o; }, {});
/* Z : ventes pointees de la periode (createdAt), memes regles que le test plan0512 */
const ventesZ = (d, f) => ` FROM mvttransaction o WHERE o.createdAt BETWEEN '${d} 00:00:00' AND '${f} 23:59:59' AND o.checked = 1
  AND o.lg_EMPLACEMENT_ID = '${E}' AND o.typeTransaction IN (0, 1)`;
const zBase = (d, f) => {
  const hors = N(q(`SELECT IFNULL(SUM(d.int_PRICE), 0) FROM t_preenregistrement_detail d WHERE d.bool_ACCOUNT = 0
    AND d.lg_PREENREGISTREMENT_ID IN (SELECT o.pkey${ventesZ(d, f)})`));
  const tout = N(q(`SELECT IFNULL(SUM(o.montantNet), 0)${ventesZ(d, f)} AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = o.pkey)`));
  return { tout, hors, sans: tout - hors };
};

/* nombres d'un texte (PDF) : « 180 455 168 », « 180.455.168 » ou « 180455168 » donnent 180455168 */
const nombres = (t) => (t.match(/\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+/g) || []).map((x) => Number(x.replace(/[^\d]/g, '')));

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
  const p = await ctx.newPage();
  const err = [];
  p.on('pageerror', (e) => err.push(String(e.message)));
  const ecritures = [];
  p.on('request', (r) => { if (r.method() !== 'GET' && /\/api\//.test(r.url()) && !/support|journal|evenement|user\/auth|connexion|caisse\/fetch-tickez/.test(r.url())) { ecritures.push(r.method() + ' ' + r.url()); } });
  const menuDe = (id) => p.evaluate((x) => { let t = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === x) { t = [n.parentNode.get('text'), n.get('text')]; } }); return t; }, id);
  const visible = (sel) => p.waitForFunction((s) => Ext.ComponentQuery.query(s).some((x) => x.rendered && x.isVisible(true)), sel, { timeout: 60000 });
  /* ouvre le menu par son libelle (parent lu dans le volet, entree attendue) */
  const ouvrir = async (xtype, libelle, temoin) => {
    const m = await menuDe(xtype);
    ok(`Menu « ${libelle} » présent dans le volet`, !!m && m[1] === libelle, JSON.stringify(m));
    await vues.ouvrirMenu(p, m[0], libelle);
    await visible(xtype + ' ' + temoin);
    await p.waitForTimeout(1200);
  };
  /* clic sur un bouton d'impression : PDF lu dans la meme session, puis pdftotext */
  /* impression : l'adresse ouverte par le clic (avec ses parametres) est relevee, puis lue dans la meme session (le
     servlet genere le fichier et redirige vers lui ; le fichier est retire apres lecture, d'ou une seule lecture) */
  const pdf = async (sel, nom) => {
    const demandes = [];
    const surRequete = (r) => { if (/BalancePdfServlet|TvaServlet|\/pdf\?/.test(r.url())) { demandes.push(r.url()); } };
    ctx.on('request', surRequete);
    const [pg] = await Promise.all([ctx.waitForEvent('page', { timeout: 120000 }), vues.cliquer(p, sel)]);
    const t0 = Date.now();
    while (!demandes.length && Date.now() - t0 < 30000) { await p.waitForTimeout(200); }
    ctx.off('request', surRequete);
    await pg.close().catch(() => null);
    const url = demandes[0] || '';
    const r = url ? await p.evaluate(async (u) => {
      const x = await fetch(u); const a = new Uint8Array(await x.arrayBuffer()); let s = '';
      for (let i = 0; i < a.length; i += 8192) { s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); }
      return { statut: x.status, type: x.headers.get('content-type') || '', b64: btoa(s) };
    }, url) : { statut: 0, type: '', b64: '' };
    const fichier = path.join(TMP, nom + '.pdf');
    fs.writeFileSync(fichier, Buffer.from(r.b64, 'base64'));
    let texte = '';
    try { texte = execFileSync('pdftotext', ['-layout', fichier, '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { texte = ''; }
    fs.writeFileSync(path.join(TMP, nom + '.txt'), texte);
    return { url, statut: r.statut, type: r.type, texte, nombres: nombres(texte) };
  };
  /* periode du mois : champ « période » unique s'il existe, sinon les deux dates (rapport d'activite) */
  const periode = async (xtype) => {
    const unique = await p.evaluate((x) => { const f = Ext.ComponentQuery.query(x + ' #dtEnd')[0]; return !!(f && f.champPeriode && f.champPeriode.isVisible(true)); }, xtype);
    if (unique) { await vues.saisirPeriode(p, xtype + ' #dtEnd', fr(DU), fr(AU)); return; }
    await vues.saisir(p, xtype + ' #dtStart', fr(DU));
    await vues.saisir(p, xtype + ' #dtEnd', fr(AU));
  };
  /* PDF des servlets (BalancePdfServlet, TvaServlet) : sur un domaine ou meme un PDF temoin non touche (saisie des
     perimes) est introuvable, le contenu n'est pas verifiable ; ces controles sont alors affiches « NON VERIFIE »
     (jamais PASS), la demande d'impression et son parametre restent controles */
  const nonVerifies = [];
  let servletHorsService = false;
  const okPdf = (d, nom, cond, detail) => {
    if (servletHorsService && /Servlet/.test(d.url) && d.statut === 404) {
      nonVerifies.push(nom);
      console.log('NON VÉRIFIÉ  ' + nom + '  [PDF du servlet introuvable (404) sur ce domaine, comme le PDF témoin ; demande : ' + d.url.replace(/^.*\?/, '') + ']');
      /* contre-verification Codex du 19/12 (A) : le sens attendu, pas seulement la presence du parametre */
      const attendu = /\(sans\)/.test(nom) ? 'true' : 'false';
      ok(nom.replace(/ :.*$/, '') + ' : demande d\'impression avec sansCoches=' + attendu, new RegExp('[?&]sansCoches=' + attendu + '(&|$)').test(d.url), d.url.replace(/^.*\?/, ''));
      return;
    }
    ok(nom, cond, detail);
  };
  const sansLigneHorsCa = (texte) => !/hors\s+(du\s+)?chiffre/i.test(texte) && !/hors\s*CA/i.test(texte);

  try {
    ok('Période choisie en base : un mois complet avec ventes mixtes, ventes entièrement hors CA et hors CA en carnet', /^\d{4}-\d{2}$/.test(MOIS), DU + ' → ' + AU);
    const base = baseParJour();
    const somme = (k) => Object.values(base).reduce((s, x) => s + x[k], 0);
    const caCompte = somme('ca'), brutCompte = somme('brut'), horsBrut = somme('horsBrut'), horsNet = somme('horsNet');
    const nbVentes = N(q(`SELECT COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID) ${VENTES} AND ${PERIODE} AND p.int_PRICE >= 0 AND p.b_IS_CANCEL = 0`));
    ok('Jeu varié (base) : lignes cochées sur plusieurs jours, plusieurs taux de TVA', horsBrut > 0 && Object.values(base).filter((x) => x.horsBrut > 0).length > 10
      && Object.keys(tvaBase(false)).length >= 1 && Object.keys(tvaBase(true)).length >= 2,
      `CA compté ${caCompte} ; brut compté ${brutCompte} ; cochés brut ${horsBrut} / net ${horsNet} ; ${nbVentes} ventes ; ${Object.keys(base).length} jours`);

    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    servletHorsService = await p.evaluate(async () => (await fetch('../BalancePdfServlet?mode=SAISIE_PERIMES&query=&codeGrossiste=&codeRayon=&codeFamile=&dtStart=2026-11-01&dtEnd=2026-11-02&groupby=0')).status === 404);
    if (servletHorsService) { console.log('NOTE  PDF témoin du servlet (saisie des périmés, non touché) introuvable sur ce domaine : contenu des PDF de servlet non vérifiable ici'); }

    /* ------------------------------------------------------------------ 1. balance */
    const balance = {};
    const titres = {};
    for (const [mode, xtype, libelle] of [['tout', 'balancesalecahstoutcompris', 'Balance Vente/Caisse2 tout compris'], ['sans', 'balancesalecahs', 'Balance Vente/Caisse2']]) {
      await ouvrir(xtype, libelle, '#rechercher');
      await vues.saisir(p, xtype + ' #dtStart', fr(DU));
      await vues.saisir(p, xtype + ' #dtEnd', fr(AU));
      const rep = p.waitForResponse((r) => /balancesalecash\?/.test(r.url()) && r.request().method() === 'GET' && r.url().includes('dtStart=' + DU), { timeout: 300000 });
      await vues.cliquer(p, xtype + ' #rechercher');
      const r = await rep; const j = await r.json();
      await p.waitForTimeout(1000);
      const texteEcran = await p.evaluate((x) => Ext.ComponentQuery.query(x)[0].getEl().dom.innerText, xtype);
      balance[mode] = { ca: N(j.metaData.montantTTC), net: N(j.metaData.montantNet), tva: N(j.metaData.montantTva), ventes: N(j.metaData.nbreVente), url: r.url(), texteEcran };
      ok(`Balance (${mode}) : la demande porte sur le mois et sansCoches=${mode === 'sans'}`, r.url().includes('sansCoches=' + (mode === 'sans')) && r.url().includes('dtEnd=' + AU), r.url().replace(/^.*\?/, ''));
      ok(`Balance (${mode}) : aucune ligne « hors chiffre d'affaires » à l'écran`, sansLigneHorsCa(texteEcran));
      const d = await pdf(xtype + ' #imprimer', 'balance-' + mode);
      ok(`Balance (${mode}) : PDF en flux, demandé avec sansCoches=${mode === 'sans'}`, d.statut === 200 && /pdf/.test(d.type) && d.url.includes('sansCoches=' + (mode === 'sans')), d.url.replace(/^.*\?/, '') + ' ' + d.statut + ' ' + d.type);
      /* ligne TOTAL du tableau de la balance : ventes, brut TTC, remise, net TTC, chacun a sa colonne (contre-verification Codex A8) */
      const lt = d.texte.split('\n').find((l) => /^\s*TOTAL\s+\d/.test(l)) || '';
      const nt = nombres(lt);
      ok(`Balance (${mode}) : PDF = écran, ligne TOTAL : ventes ${balance[mode].ventes}, brut TTC ${balance[mode].ca}, net TTC ${balance[mode].net} ; sans ligne hors CA`,
        d.texte.trim().length > 0 && nt[0] === balance[mode].ventes && nt[1] === balance[mode].ca && nt[3] === balance[mode].net && sansLigneHorsCa(d.texte), lt.replace(/\s+/g, ' '));
      ok(`Balance (${mode}) : période du PDF`, mode === 'tout' ? /tout compris/i.test(d.texte) : !/tout compris|sans produits coch/i.test(d.texte), d.texte.split('\n').filter((l) => /Du \d/.test(l)).slice(0, 2).join(' | '));
    }
    /* brut TTC compare au brut, net TTC au net (contre-verification Codex A9) */
    ok('Rapprochement balance « sans » = base comptée (brut TTC et net TTC)', balance.sans.ca === brutCompte && balance.sans.net === caCompte,
      `brut ${balance.sans.ca} / base ${brutCompte} ; net ${balance.sans.net} / base ${caCompte}`);
    /* contre-verification Codex du 19/12 (E) : valeur de reference de la decision (balance d'origine de novembre sur
       capitale), en plus du rapprochement calcule */
    if (process.env.DB_TEST === 'capitale' && MOIS === '2026-11') {
      ok('Référence : balance d\'origine de novembre sur capitale = 180 455 168 (brut et net)', balance.sans.ca === 180455168 && balance.sans.net === 180455168, `brut ${balance.sans.ca} ; net ${balance.sans.net}`);
    }
    ok('Rapprochement balance « tout compris » = « sans » + produits cochés (base), brut et net', balance.tout.ca === balance.sans.ca + horsBrut && balance.tout.net === balance.sans.net + horsNet,
      `tout ${balance.tout.ca} / sans ${balance.sans.ca} + cochés ${horsBrut} = ${balance.sans.ca + horsBrut}`);
    /* TVA du resume (et donc HT et marge) : celle des lignes comptees en « sans », de toutes les lignes en « tout compris » */
    const [tvaComptee, tvaCochee] = q(`SELECT SUM(CASE WHEN d.bool_ACCOUNT THEN d.montantTva ELSE 0 END), SUM(CASE WHEN d.bool_ACCOUNT THEN 0 ELSE d.montantTva END) ${VENTES} AND ${PERIODE}`).split('\t').map(N);
    ok('Jeu varié (base) : les lignes cochées portent de la TVA', tvaCochee > 0, `TVA comptée ${tvaComptee} ; TVA cochée ${tvaCochee}`);
    ok('Rapprochement balance : TVA « sans » = TVA des lignes comptées, « tout compris » = « sans » + TVA des cochés', balance.sans.tva === tvaComptee && balance.tout.tva === tvaComptee + tvaCochee,
      `sans ${balance.sans.tva} / base ${tvaComptee} ; tout ${balance.tout.tva} / attendu ${tvaComptee + tvaCochee}`);
    ok('Balance : même nombre de ventes dans les deux versions, = base', balance.tout.ventes === balance.sans.ventes && balance.sans.ventes === nbVentes,
      `tout ${balance.tout.ventes} / sans ${balance.sans.ventes} / base ${nbVentes}`);

    /* ------------------------------------------------------------------ 2. tableau de bord, par jour */
    const tableau = {};
    for (const [mode, xtype, libelle] of [['tout', 'tableauPhamaToutCompris', 'Tableau bord pharmacien tout compris'], ['sans', 'tableauPhama', 'Tableau bord pharmacien']]) {
      await ouvrir(xtype, libelle, '#rechercher');
      await p.waitForFunction((x) => { const f = Ext.ComponentQuery.query(x + ' #dtEnd')[0]; return f && f.champPeriode && f.champPeriode.isVisible(true); }, xtype, { timeout: 60000 });
      await periode(xtype);
      if (await p.evaluate((x) => Ext.ComponentQuery.query(x + ' #monthly')[0].getValue(), xtype)) { await vues.cliquer(p, xtype + ' #monthly'); }
      const rep = p.waitForResponse((r) => r.url().includes('/api/v1/tableau-board/tableau') && r.url().includes('dtStart=' + DU), { timeout: 300000 });
      await vues.cliquer(p, xtype + ' #rechercher');
      const r = await rep;
      ok(`Tableau de bord (${mode}) : la demande porte sur le mois, par jour, sansCoches=${mode === 'sans'}`, r.url().includes('sansCoches=' + (mode === 'sans')) && !/monthly=true/.test(r.url()), r.url().replace(/^.*\?/, ''));
      await p.waitForTimeout(1000);
      const lignesEcran = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' #tableauBoardGrid')[0].getStore().getRange()
        .map((y) => ({ jour: y.get('dateOperation'), ca: y.get('Ca net'), clients: y.get('Nbre Clients') })), xtype);
      const titre = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' #tableauBoardGrid')[0].title || '', xtype);
      tableau[mode] = { lignes: lignesEcran, ca: lignesEcran.reduce((s, x) => s + N(x.ca), 0), clients: lignesEcran.reduce((s, x) => s + N(x.clients), 0) };
      ok(`Tableau de bord (${mode}) : titre de la grille`, mode === 'tout' ? /tout compris/i.test(titre) : !/tout compris|sans produits/i.test(titre), titre);
      /* contre-verification Codex du 19/12 (C) : titre d'origine exact = celui de la copie sans « tout compris » */
      titres['tb' + mode] = titre;
      if (mode === 'sans') { ok('Tableau de bord (sans) : titre d\'origine = titre historique', /^Tableau de Bord du Pharmacien/.test(titre) && titres.tbtout.replace(/ tout compris/i, '') === titre, `origine « ${titre} » / copie « ${titres.tbtout} »`); }
      const d = await pdf(xtype + ' #imprimer', 'tableau-' + mode);
      okPdf(d, `Tableau de bord (${mode}) : PDF en flux, demandé avec sansCoches=${mode === 'sans'}`, d.statut === 200 && /pdf/.test(d.type) && d.url.includes('sansCoches=' + (mode === 'sans')), d.url.replace(/^.*\?/, '') + ' ' + d.statut);
      const manquants = d.texte.trim() ? lignesEcran.filter((x) => N(x.ca) > 0 && !d.nombres.includes(N(x.ca))).map((x) => x.jour + ' ' + x.ca) : ['PDF vide'];
      okPdf(d, `Tableau de bord (${mode}) : PDF = écran, « C.A Net » de chaque jour`, manquants.length === 0 && lignesEcran.length > 0, manquants.slice(0, 6).join(' | '));
      okPdf(d, `Tableau de bord (${mode}) : titre du PDF`, d.texte.trim() !== '' && (mode === 'tout' ? /TOUT COMPRIS/i.test(d.texte) : !/TOUT COMPRIS|SANS PRODUITS COCH/i.test(d.texte)), d.texte.split('\n').filter((l) => l.trim()).slice(0, 3).join(' | '));
    }
    const ecartsJours = [];
    for (const [j, v] of Object.entries(base)) {
      const s = tableau.sans.lignes.find((x) => x.jour === j) || { ca: 0, clients: 0 };
      const t = tableau.tout.lignes.find((x) => x.jour === j) || { ca: 0, clients: 0 };
      if (N(s.ca) !== v.ca || N(t.ca) !== N(s.ca) + v.horsNet || N(t.clients) !== N(s.clients)) {
        ecartsJours.push(`${j} : sans ${s.ca} / base ${v.ca} ; tout ${t.ca} / attendu ${N(s.ca) + v.horsNet} ; clients ${t.clients}/${s.clients}`);
      }
    }
    ok('Rapprochement tableau de bord jour par jour : « sans » = base comptée, « tout compris » = « sans » + cochés (net de remise), mêmes clients',
      ecartsJours.length === 0 && tableau.sans.lignes.length > 0, `${ecartsJours.length} jour(s) en écart sur ${Object.keys(base).length} : ` + ecartsJours.slice(0, 6).join(' | '));
    ok('Rapprochement total : tableau de bord « sans » = balance « sans » = base', tableau.sans.ca === caCompte && tableau.sans.ca === balance.sans.ca,
      `tableau ${tableau.sans.ca} / balance ${balance.sans.ca} / base ${caCompte}`);
    ok('Rapprochement total : tableau de bord « tout compris » = « sans » + cochés', tableau.tout.ca === tableau.sans.ca + horsNet, `tout ${tableau.tout.ca} / sans ${tableau.sans.ca} + ${horsNet}`);
    ok('Tableau de bord : « Nbre Clients » = nombre de ventes de la balance, dans les deux versions', tableau.tout.clients === balance.tout.ventes && tableau.sans.clients === balance.sans.ventes,
      `tout ${tableau.tout.clients} / sans ${tableau.sans.clients} / balance ${balance.sans.ventes}`);
    ok('Tableau de bord : aucun « C.A Net » négatif', tableau.sans.lignes.concat(tableau.tout.lignes).every((x) => N(x.ca) >= 0));

    /* ------------------------------------------------------------------ 3. TVA */
    const tva = {};
    const tvaC = tvaBase(true), tvaH = tvaBase(false);
    for (const [mode, xtype, libelle] of [['tout', 'tvastattoutcompris', 'Statistique sur TVA2 tout compris'], ['sans', 'tvastat', 'Statistique sur TVA2']]) {
      await ouvrir(xtype, libelle, '#rechercher');
      await periode(xtype);
      const rep = p.waitForResponse((r) => r.url().includes('/api/v3/tvas') && r.url().includes('dtStart=' + DU), { timeout: 300000 });
      await vues.cliquer(p, xtype + ' #rechercher');
      const r = await rep; const j = await r.json();
      ok(`TVA (${mode}) : la demande porte sur le mois et sansCoches=${mode === 'sans'}`, r.url().includes('sansCoches=' + (mode === 'sans')) && r.url().includes('dtEnd=' + AU), r.url().replace(/^.*\?/, ''));
      await p.waitForTimeout(800);
      const ecran = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' #tvaGrid')[0].getStore().getRange()
        .map((y) => ({ taux: y.get('TAUX'), ht: y.get('Total HT'), tva: y.get('Total TVA'), ttc: y.get('Total TTC') })), xtype);
      const serveur = (j.data || []).map((x) => ({ taux: x.TAUX, ht: x['Total HT'], tva: x['Total TVA'], ttc: x['Total TTC'] }));
      const titre = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' #tvaGrid')[0].title || '', xtype);
      tva[mode] = ecran.reduce((o, x) => { o[N(x.taux)] = N(x.ttc); return o; }, {});
      ok(`TVA (${mode}) : écran = réponse, HT + TVA = TTC, jamais négatif`, ecran.length > 0 && JSON.stringify(ecran) === JSON.stringify(serveur) && ecran.every((x) => x.ht + x.tva === x.ttc && x.ttc >= 0), JSON.stringify(ecran));
      ok(`TVA (${mode}) : titre de la grille`, mode === 'tout' ? /tout compris/i.test(titre) : !/tout compris|sans produits/i.test(titre), titre);
      titres['tva' + mode] = titre;
      if (mode === 'sans') { ok('TVA (sans) : titre d\'origine = titre historique', /^Résultat par TVA/.test(titre) && titres.tvatout.replace(/ tout compris/i, '') === titre, `origine « ${titre} » / copie « ${titres.tvatout} »`); }
      const d = await pdf(xtype + ' #imprimer', 'tva-' + mode);
      const manq = d.texte.trim() ? ecran.filter((x) => N(x.ttc) > 0 && !d.nombres.includes(N(x.ttc))).map((x) => x.taux + '% ' + x.ttc) : ['PDF vide'];
      okPdf(d, `TVA (${mode}) : PDF en flux, sansCoches=${mode === 'sans'}, « Total TTC » de chaque taux = écran`, d.statut === 200 && /pdf/.test(d.type) && d.url.includes('sansCoches=' + (mode === 'sans')) && manq.length === 0,
        d.url.replace(/^.*\?/, '') + ' ; manquants : ' + manq.join(' | '));
      okPdf(d, `TVA (${mode}) : titre du PDF`, d.texte.trim() !== '' && (mode === 'tout' ? /tout compris/i.test(d.texte) : !/tout compris|sans produits coch/i.test(d.texte)), d.texte.split('\n').filter((l) => l.trim()).slice(0, 3).join(' | '));
    }
    const taux = Array.from(new Set(Object.keys(tvaC).concat(Object.keys(tvaH), Object.keys(tva.tout), Object.keys(tva.sans))));
    const ecartsTva = taux.filter((t) => (tva.sans[t] || 0) !== (tvaC[t] || 0) || (tva.tout[t] || 0) !== (tva.sans[t] || 0) + (tvaH[t] || 0))
      .map((t) => `${t}% : sans ${tva.sans[t] || 0} / base ${tvaC[t] || 0} ; tout ${tva.tout[t] || 0} / attendu ${(tva.sans[t] || 0) + (tvaH[t] || 0)}`);
    ok('Rapprochement TVA par taux : « sans » = base comptée, « tout compris » = « sans » + cochés', ecartsTva.length === 0, ecartsTva.join(' | ') || JSON.stringify({ tout: tva.tout, sans: tva.sans }));
    const totTva = (o) => Object.values(o).reduce((s, x) => s + x, 0);
    ok('Rapprochement TVA total : « sans » = balance « sans », « tout compris » = balance « tout compris »', totTva(tva.sans) === balance.sans.ca && totTva(tva.tout) === balance.tout.ca,
      `TVA ${totTva(tva.sans)} / ${totTva(tva.tout)} ; balance ${balance.sans.ca} / ${balance.tout.ca}`);

    /* ------------------------------------------------------------------ 4. rapport d'activite */
    const recap = {};
    for (const [mode, xtype, libelle] of [['tout', 'recaptoutcompris', 'Rapport activité tout compris'], ['sans', 'recap', 'Rapport activité']]) {
      await ouvrir(xtype, libelle, '#rechercher');
      await periode(xtype);
      const rep = p.waitForResponse((r) => r.url().includes('/api/v1/recap/dashboard'), { timeout: 300000 });
      await vues.cliquer(p, xtype + ' #rechercher');
      const r = await rep; const j = (await r.json()).data;
      ok(`Rapport d'activité (${mode}) : la demande porte sur le mois et sansCoches=${mode === 'sans'}`, (r.request().postData() || r.url()).includes('sansCoches=' + (mode === 'sans')) && (r.request().postData() || r.url()).includes('dtStart=' + DU),
        (r.request().postData() || r.url().replace(/^.*\?/, '')));
      await p.waitForTimeout(1000);
      const cartes = await p.evaluate((x) => { const t = Ext.ComponentQuery.query(x + ' #cartesRecap')[0].getEl().dom; const v = (lib) => { const l = Array.from(t.querySelectorAll('#panelCa tr')).find((tr) => tr.children[0] && tr.children[0].textContent.trim() === lib); return l ? l.children[1].textContent : null; }; return { ttc: v('Montant TTC'), net: v('Montant net'), texte: t.innerText }; }, xtype);
      recap[mode] = { ttc: N(j.montantTTC), net: N(j.montantNet) };
      ok(`Rapport d'activité (${mode}) : cartes = réponse (Montant TTC, Montant net), sans ligne hors CA`, N(String(cartes.ttc).replace(/[^\d-]/g, '')) === recap[mode].ttc
        && N(String(cartes.net).replace(/[^\d-]/g, '')) === recap[mode].net && sansLigneHorsCa(cartes.texte), JSON.stringify({ ecran: [cartes.ttc, cartes.net], rep: recap[mode] }));
      const d = await pdf(xtype + ' #imprimer', 'recap-' + mode);
      okPdf(d, `Rapport d'activité (${mode}) : PDF en flux, sansCoches=${mode === 'sans'}, Montant TTC et net = écran`, d.statut === 200 && /pdf/.test(d.type) && d.url.includes('sansCoches=' + (mode === 'sans'))
        && d.nombres.includes(recap[mode].ttc) && d.nombres.includes(recap[mode].net), d.url.replace(/^.*\?/, '') + ' ' + d.statut);
      okPdf(d, `Rapport d'activité (${mode}) : titre du PDF`, d.texte.trim() !== '' && (mode === 'tout' ? /TOUT COMPRIS/i.test(d.texte) : !/TOUT COMPRIS|SANS PRODUITS COCH/i.test(d.texte)), d.texte.split('\n').filter((l) => l.trim()).slice(0, 3).join(' | '));
    }
    ok('Rapprochement rapport d\'activité = balance (Montant TTC et net), dans les deux versions', recap.sans.ttc === balance.sans.ca && recap.tout.ttc === balance.tout.ca
      && recap.sans.net === balance.sans.net && recap.tout.net === balance.tout.net, JSON.stringify({ recap, balance: { sans: [balance.sans.ca, balance.sans.net], tout: [balance.tout.ca, balance.tout.net] } }));
    ok('Rapprochement rapport d\'activité : « tout compris » = « sans » + cochés', recap.tout.ttc === recap.sans.ttc + horsBrut && recap.tout.net === recap.sans.net + horsNet,
      `TTC ${recap.tout.ttc} = ${recap.sans.ttc} + ${horsBrut} ; net ${recap.tout.net} = ${recap.sans.net} + ${horsNet}`);

    /* ------------------------------------------------------------------ 5. ticket Z : le mois et deux jours */
    const jourCarnet = q(`SELECT DATE(p.dt_UPDATED) ${VENTES} AND ${PERIODE} AND p.lg_TYPE_VENTE_ID = '3' AND NOT d.bool_ACCOUNT GROUP BY 1 ORDER BY SUM(d.int_PRICE) DESC LIMIT 1`);
    const jourToutHors = q(`SELECT j FROM (SELECT DATE(p.dt_UPDATED) j, p.lg_PREENREGISTREMENT_ID v ${VENTES} AND ${PERIODE} GROUP BY 1, 2 HAVING MAX(d.bool_ACCOUNT) = 0) x
      WHERE j <> '${jourCarnet}' GROUP BY j ORDER BY COUNT(*) DESC LIMIT 1`);
    const periodesZ = [[DU, AU], [jourCarnet, jourCarnet], [jourToutHors, jourToutHors]];
    const CA = "CHIFFRE D'AFFAIRES TOTAL GLOBAL";
    const lireZ = async (xtype, d, f) => {
      await vues.saisir(p, xtype + ' #dtStart', fr(d));
      await vues.saisir(p, xtype + ' #dtEnd', fr(f));
      const rep = p.waitForResponse((r) => /\/caisse\/fetch-tickez/.test(r.url()), { timeout: 300000 });
      await vues.cliquer(p, xtype + ' #afficher');
      const r = await rep;
      await p.waitForTimeout(800);
      const carte = await p.evaluate((x) => { const c = Array.from(Ext.ComponentQuery.query(x + ' #recap')[0].getEl().dom.querySelectorAll('.ticketz-carte')).find((k) => k.querySelector('h6').textContent.trim() === 'Total général');
        return c ? Array.from(c.querySelectorAll('tr')).map((tr) => [tr.children[0].textContent.trim(), tr.children[1].textContent.trim()]) : null; }, xtype);
      const texte = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' #recap')[0].getEl().dom.innerText, xtype);
      const l = carte && carte.find((x) => x[0] === CA);
      return { url: r.url(), body: r.request().postData() || '', ca: l ? N(l[1].replace(/[^\d-]/g, '')) : null, texte };
    };
    const z = { tout: [], sans: [] };
    for (const [mode, xtype, libelle] of [['tout', 'ticketzmanagertoutcompris', 'Ticket Z tout compris'], ['sans', 'ticketzmanager', 'Ticket Z']]) {
      await ouvrir(xtype, libelle, '#afficher');
      for (const [d, f] of periodesZ) {
        const x = await lireZ(xtype, d, f);
        z[mode].push(x);
        /* contre-verification Codex du 19/12 (B) : la propriete sansCoches de la demande, decodee */
        let envoye;
        try { envoye = JSON.parse(x.body).sansCoches; } catch (e) { envoye = new URL(x.url).searchParams.get('sansCoches'); }
        ok(`Z (${mode}) ${fr(d)} → ${fr(f)} : demande avec sansCoches=${mode === 'sans'}, aucune ligne hors CA`, String(envoye) === String(mode === 'sans') && sansLigneHorsCa(x.texte),
          x.url.replace(/^.*\?/, '') + ' ' + x.body.slice(0, 200));
      }
      /* contre-verification Codex du 19/12 (1.4) : l'apercu imprimable du Z d'origine garde ses filtres d'avant ; seule
         la copie dit « Tout compris » */
      const fen = p.waitForEvent('popup', { timeout: 60000 });
      await vues.cliquer(p, xtype + ' #apercu');
      const w = await fen;
      await w.waitForFunction(() => document.body && /Période/.test(document.body.innerText), null, { timeout: 60000 });
      const meta = await w.evaluate(() => Array.from(document.querySelectorAll('.meta')).map((m) => m.innerText).join(' | '));
      await w.close();
      ok(`Z (${mode}) : aperçu imprimable, filtres ${mode === 'tout' ? 'avec « Tout compris »' : 'd\'avant (sans mention de la version)'}`,
        mode === 'tout' ? /Tout compris/.test(meta) : !/Tout compris|Sans produits coch/i.test(meta), meta);
    }
    periodesZ.forEach(([d, f], i) => {
      const bz = zBase(d, f);
      ok(`Rapprochement Z ${fr(d)} → ${fr(f)} : « sans » = base comptée, « tout compris » = « sans » + cochés (${bz.hors})`, z.sans[i].ca === bz.sans && z.tout[i].ca === bz.tout && bz.hors > 0,
        `tout ${z.tout[i].ca} / base ${bz.tout} ; sans ${z.sans[i].ca} / base ${bz.sans} ; cochés ${bz.hors}`);
    });

    /* ------------------------------------------------------------------ ergonomie des cinq ecrans « sans » */
    const ergoRecap = {};
    for (const [xtype, libelle, temoin] of [['balancesalecahstoutcompris', 'Balance Vente/Caisse2 tout compris', '#rechercher'],
      ['tableauPhamaToutCompris', 'Tableau bord pharmacien tout compris', '#rechercher'], ['tvastattoutcompris', 'Statistique sur TVA2 tout compris', '#rechercher'],
      ['recaptoutcompris', 'Rapport activité tout compris', '#rechercher'], ['recap', 'Rapport activité', '#rechercher'], ['ticketzmanagertoutcompris', 'Ticket Z tout compris', '#afficher']]) {
      await ouvrir(xtype, libelle, temoin);
      if (xtype === 'ticketzmanagertoutcompris') { await lireZ(xtype, jourCarnet, jourCarnet); }
      if (xtype === 'tableauPhamaToutCompris' || xtype === 'tvastattoutcompris' || xtype === 'recaptoutcompris' || xtype === 'recap') {
        await periode(xtype);
        await vues.cliquer(p, xtype + ' #rechercher');
        await p.waitForTimeout(/recap/.test(xtype) ? 8000 : 3000);
      }
      if (xtype === 'balancesalecahstoutcompris') {
        await vues.cliquer(p, xtype + ' #rechercher');
        await p.waitForTimeout(4000);
      }
      if (/^recap/.test(xtype)) {
        /* 1280 x 600 : la grille des achats du rapport d'activite est ecrasee sur l'ecran d'origine (disposition non
           touchee par ce travail : seule la copie est ajoutee) ; la copie doit donner exactement les memes resultats */
        const r1280 = [];
        await ERGO.controler(p, (n, c, d) => r1280.push({ n: n.replace(libelle, 'ECRAN'), c: !!c, d }), { racine: xtype, libelle, tailles: [[1280, 600]] });
        ergoRecap[xtype] = r1280;
        await ERGO.controler(p, ok, { racine: xtype, libelle, tailles: [[1366, 768], [1920, 1080]] });
      } else {
        await ERGO.controler(p, ok, { racine: xtype, libelle });
      }
    }

    const a = ergoRecap.recaptoutcompris || [], o = ergoRecap.recap || [];
    a.filter((x) => !x.c).forEach((x) => console.log('CONNU  ' + x.n + ' (défaut préexistant, identique sur l\'écran d\'origine)  [' + String(x.d).slice(0, 200) + ']'));
    ok('[1280x600] Rapport activité tout compris = écran d\'origine : mêmes contrôles, mêmes résultats (défauts préexistants marqués CONNU)',
      a.length > 0 && JSON.stringify(a.map((x) => [x.n, x.c])) === JSON.stringify(o.map((x) => [x.n, x.c])), JSON.stringify({ sans: a.map((x) => [x.n, x.c]), origine: o.map((x) => [x.n, x.c]) }));
    ok('Bilan : lecture seule, aucune vente écrite pendant le test', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE dt_CREATED >= NOW() - INTERVAL 30 MINUTE AND lg_USER_ID = '${U}'`) === '0');
    ok('Bilan : aucune requête d\'écriture vers l\'API', ecritures.length === 0, ecritures.slice(0, 5).join(' | '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || e.message);
    await ENV_E2E.capture(p, 'exception').catch(() => null);
  } finally {
    await b.close();
  }
  if (nonVerifies.length) { console.log('NON VÉRIFIÉ : ' + nonVerifies.length + ' contrôle(s) de contenu de PDF de servlet (environnement du domaine)'); }
  const ko = res.filter((x) => !x.c).length;
  /* contre-verification Codex du 19/12 (A) : un passage avec des controles non verifies n'est pas une reussite
     complete : « INCOMPLET », code de sortie 3 */
  console.log(`${res.length - ko}/${res.length} ${ko ? 'ECHEC' : (nonVerifies.length ? 'INCOMPLET (' + nonVerifies.length + ' non vérifiés)' : 'OK')}`);
  process.exit(ko ? 1 : (nonVerifies.length ? 3 : 0));
})();
