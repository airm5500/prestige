/* SUIVI PANIER MOYEN, retour du 06/12/2026 (menu « Balance vente / caisse », onglet « Suivi panier moyen ») :
 * « ajouter l'export et l'impression par periode et par famille ; ajouter la vue par emplacement, avec un bouton
 * interrupteur Famille / Emplacement ».
 * Avant : ni « Imprimer » ni « Exporter » dans l'onglet ; la grille du bas ne montrait que les familles.
 *
 * Jeu d'essai (meme principe que test-p2-suivi-panier-balance.js), a une date ou la base n'a aucune vente : trois
 * familles d'articles (A, B, C) et deux emplacements (X, Y) d'essai, quatre produits ranges dedans le temps du test
 * (A/X, A/Y, B/X, C/Y), des ventes cloturees avec leur mouvement de caisse : tickets a plusieurs familles et a
 * plusieurs emplacements, remise, ligne gratuite, quantite > 1, vente annulee et sa copie negative, vente non
 * cloturee, vente hors periode.
 * Controles, par les clics de l'ecran (periode libre sur deux jours) :
 *  - interrupteur : « Famille » enfonce a l'ouverture ; « Emplacement » : titre, colonne et note de la grille, lignes
 *    par emplacement = calcul a la main = requete SQL independante ; ENSEMBLE et periodes inchanges ; retour a Famille ;
 *  - Exporter (Excel) et Imprimer (PDF), par l'adresse ouverte par le clic, en Famille et en Emplacement : chaque ligne
 *    (periodes, ENSEMBLE, familles ou emplacements) = ecran, ligne par ligne ;
 *  - ergonomie : a 1280 x 600, 1366 x 768 et 1920 x 1080, boutons Imprimer, Exporter, Famille et Emplacement entiers,
 *    visibles et non recouverts ; ENSEMBLE des deux grilles visible ;
 *  - bilan : consulter, exporter et imprimer n'ecrivent rien ; jeu d'essai retire.
 *   BASE=http://localhost:17090/prestige node src/test/e2e/balance/test-panier-export-emplacement-0612.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const DB = process.env.DB_TEST || ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const M = 'E2EPE6';
const lireXlsx = (f) => JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `import json,sys,openpyxl
wb=openpyxl.load_workbook(sys.argv[1])
print(json.dumps({ws.title:[[c.value for c in r] for r in ws.iter_rows()] for ws in wb.worksheets},ensure_ascii=False,default=str))`, f], { encoding: 'utf8' }));
const pdfTexte = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8' });

const FA = [['A', 'ZZPE6A', 'ZZ E2E PE6 FAMILLE A'], ['B', 'ZZPE6B', 'ZZ E2E PE6 FAMILLE B'], ['C', 'ZZPE6C', 'ZZ E2E PE6 FAMILLE C']];
const ZO = [['X', 'ZZPE6X', 'ZZ E2E PE6 RAYON X'], ['Y', 'ZZPE6Y', 'ZZ E2E PE6 RAYON Y']];
const PR = ['A', 'A', 'B', 'C'];
const PZ = ['X', 'Y', 'X', 'Y'];
/* [nom, jour, statut, b_IS_CANCEL, lignes [produit, quantite, montant, remise]] */
const VENTES = [
  ['T1', 0, 'is_Closed', 0, [[0, 2, 6000, 0], [1, 1, 1500, 0]]],
  ['T2', 0, 'is_Closed', 0, [[0, 3, 9000, 900], [1, 1, 0, 0], [2, 1, 2500, 0]]],
  ['T3', 1, 'is_Closed', 0, [[2, 2, 5003, 0]]],
  ['T4', 1, 'is_Closed', 0, [[3, 1, 7000, 700]]],
  ['T5', 1, 'is_Closed', 0, [[1, 4, 6000, 0], [3, 2, 14000, 0]]],
  ['T6', 1, 'is_Closed', 1, [[0, 1, 3000, 0]]],
  ['T6N', 1, 'is_Closed', 0, [[0, -1, -3000, 0]]],
  ['T7', 1, 'pending', 0, [[0, 1, 3000, 0]]],
  ['T8', 35, 'is_Closed', 0, [[3, 1, 1000, 0]]]];

/* calcul a la main, regles de la balance ; cle : famille (PR) ou emplacement (PZ) du produit */
function attendus(debut, fin, cle) {
  const grp = {}, tickets = new Set();
  let ttc = 0;
  VENTES.forEach(([nom, jour, statut, annule, lignes]) => {
    if (statut !== 'is_Closed' || jour < debut || jour > fin) { return; }
    const total = lignes.reduce((a, l) => a + l[2], 0);
    const compte = !annule && total >= 0;
    lignes.forEach(([pr, , montant]) => {
      const g = cle[pr];
      grp[g] = grp[g] || { ttc: 0, tickets: new Set() };
      grp[g].ttc += montant;
      ttc += montant;
      if (compte) { grp[g].tickets.add(nom); tickets.add(nom); }
    });
  });
  const panier = (m, v) => (v ? Math.trunc(m / v) : 0);
  const lignes = {};
  Object.keys(grp).forEach((g) => { const v = grp[g].tickets.size; lignes[g] = { ttc: grp[g].ttc, ventes: v, panier: panier(grp[g].ttc, v) }; });
  return { lignes, ensemble: { ttc, ventes: tickets.size, panier: panier(ttc, tickets.size) } };
}

/* un test arrete brutalement laisserait des produits ranges dans les familles et emplacements d'essai : leur
   rangement d'origine est ecrit ici avant d'etre change, et remis au debut du passage suivant */
const REPRISE = path.join(os.tmpdir(), M + '-origine.json');
process.on('unhandledRejection', (e) => console.log('INFO  attente abandonnee : ' + (e && e.message ? e.message.split('\n')[0] : e)));

(async () => {
  let b = null;
  const err = [], dialogues = [];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'pe6-'));
  const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
  const premiere = q('SELECT DATE(MIN(dt_UPDATED)) FROM t_preenregistrement');
  const J0 = q(`SELECT DATE_SUB('${premiere}', INTERVAL 150 DAY)`);
  const jour = (n) => q(`SELECT DATE_ADD('${J0}', INTERVAL ${n} DAY)`);
  const fr = (d) => d.split('-').reverse().join('/');
  if (fs.existsSync(REPRISE)) {
    JSON.parse(fs.readFileSync(REPRISE, 'utf8')).forEach(([id, fa, z]) => q(`UPDATE t_famille SET lg_FAMILLEARTICLE_ID = '${fa}', lg_ZONE_GEO_ID = '${z}' WHERE lg_FAMILLE_ID = '${id}'`));
    console.log('INFO  rangement des produits remis depuis ' + REPRISE);
  }
  const produits = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.lg_FAMILLEARTICLE_ID IS NOT NULL
    AND f.lg_ZONE_GEO_ID IS NOT NULL AND f.lg_FAMILLEARTICLE_ID NOT LIKE '${M}-%' AND f.lg_ZONE_GEO_ID NOT LIKE '${M}-%' ORDER BY f.lg_FAMILLE_ID DESC LIMIT 4`).split('\n');
  const origine = produits.map((id) => q(`SELECT CONCAT(lg_FAMILLEARTICLE_ID, '|', lg_ZONE_GEO_ID) FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`).split('|'));
  const nettoyer = () => {
    q(`DELETE FROM mvttransaction WHERE pkey LIKE '${M}-%';
       DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID LIKE '${M}-%';
       DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%';`);
    produits.forEach((id, i) => q(`UPDATE t_famille SET lg_FAMILLEARTICLE_ID = '${origine[i][0]}', lg_ZONE_GEO_ID = '${origine[i][1]}' WHERE lg_FAMILLE_ID = '${id}'`));
    q(`DELETE FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID LIKE '${M}-%'; DELETE FROM t_zone_geographique WHERE lg_ZONE_GEO_ID LIKE '${M}-%'`);
  };
  const compteBase = () => q(`SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement), '|', (SELECT COUNT(*) FROM t_preenregistrement_detail), '|',
    (SELECT COUNT(*) FROM mvttransaction), '|', (SELECT COUNT(*) FROM t_famillearticle), '|', (SELECT COUNT(*) FROM t_zone_geographique))`);
  try {
    ok('Précondition : 4 produits avec famille et emplacement', produits.length === 4 && origine.every((o) => o.length === 2), JSON.stringify(origine));
    nettoyer();
    const libre = q(`SELECT (SELECT COUNT(*) FROM t_preenregistrement WHERE dt_UPDATED >= '${J0}' AND dt_UPDATED < DATE_ADD('${J0}', INTERVAL 60 DAY))
      + (SELECT COUNT(*) FROM mvttransaction WHERE mvtdate >= '${J0}' AND mvtdate < DATE_ADD('${J0}', INTERVAL 60 DAY))`);
    ok(`Précondition : aucune vente ni mouvement du ${fr(J0)} au ${fr(jour(59))}`, libre === '0', libre);
    FA.forEach(([s, code, lib]) => q(`INSERT INTO t_famillearticle (lg_FAMILLEARTICLE_ID, str_LIBELLE, str_CODE_FAMILLE, str_STATUT, dt_CREATED, dt_UPDATED)
      VALUES ('${M}-${s}', '${lib}', '${code}', 'enable', NOW(), NOW())`));
    ZO.forEach(([s, code, lib]) => q(`INSERT INTO t_zone_geographique (lg_ZONE_GEO_ID, str_LIBELLEE, str_CODE, str_STATUT, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, bool_ACCOUNT)
      VALUES ('${M}-${s}', '${lib}', '${code}', 'enable', NOW(), NOW(), '1', 1)`));
    fs.writeFileSync(REPRISE, JSON.stringify(produits.map((id, i) => [id, origine[i][0], origine[i][1]])));
    produits.forEach((id, i) => q(`UPDATE t_famille SET lg_FAMILLEARTICLE_ID = '${M}-${PR[i]}', lg_ZONE_GEO_ID = '${M}-${PZ[i]}' WHERE lg_FAMILLE_ID = '${id}'`));
    const modeleVente = q(`SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID
      WHERE p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.lg_TYPE_VENTE_ID = '1' AND m.typeTransaction = 0 AND m.flag_id IS NULL ORDER BY p.dt_UPDATED DESC LIMIT 1`);
    VENTES.forEach(([nom, j, statut, annule, lignes]) => {
      const total = lignes.reduce((a, l) => a + l[2], 0);
      const id = `${M}-${nom}`;
      q(`CREATE TEMPORARY TABLE tmp_v SELECT * FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${modeleVente}';
         UPDATE tmp_v SET lg_PREENREGISTREMENT_ID = '${id}', lg_USER_ID = '${ADMIN}', dt_UPDATED = '${jour(j)} 10:00:00',
           dt_CREATED = '${jour(j)} 09:59:00', b_IS_CANCEL = ${annule}, str_STATUT = '${statut}', int_PRICE = ${total}, imported = 0,
           lg_EMPLACEMENT_VENTE_ID = NULL;
         INSERT INTO t_preenregistrement SELECT * FROM tmp_v; DROP TEMPORARY TABLE tmp_v;
         CREATE TEMPORARY TABLE tmp_m SELECT * FROM mvttransaction WHERE pkey = '${modeleVente}' LIMIT 1;
         UPDATE tmp_m SET uuid = '${id}', pkey = '${id}', vente_id = '${id}', montant = ${total}, montantNet = ${total}, montantRemise = 0,
           montantCredit = 0, montantPaye = ${total}, montantRegle = ${total}, montantRestant = 0, montantVerse = ${total}, montantAcc = 0,
           avoidAmount = 0, flag = NULL, flag_id = NULL, mvtdate = '${jour(j)}', createdAt = '${jour(j)} 10:00:00', lg_EMPLACEMENT_ID = '1',
           lg_USER_ID = '${ADMIN}', montantttcug = 0, montantnetug = 0, montanttvaug = 0, margeug = 0;
         INSERT INTO mvttransaction SELECT * FROM tmp_m; DROP TEMPORARY TABLE tmp_m;`);
      lignes.forEach(([pr, qte, montant, remise], k) => q(`CREATE TEMPORARY TABLE tmp_d SELECT * FROM t_preenregistrement_detail LIMIT 1;
         UPDATE tmp_d SET lg_PREENREGISTREMENT_DETAIL_ID = '${id}-${k}', lg_PREENREGISTREMENT_ID = '${id}', lg_FAMILLE_ID = '${produits[pr]}',
           int_PRICE = ${montant}, int_PRICE_REMISE = ${remise}, int_QUANTITY = ${qte}, int_UG = 0, bool_ACCOUNT = 1, montantTva = 0, prixAchat = 100;
         INSERT INTO t_preenregistrement_detail SELECT * FROM tmp_d; DROP TEMPORARY TABLE tmp_d;`));
    });
    ok('Jeu d\'essai : 9 ventes avec leur mouvement de caisse, 13 lignes, 3 familles, 2 emplacements',
      q(`SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'), '|',
        (SELECT COUNT(*) FROM mvttransaction WHERE pkey LIKE '${M}-%'), '|', (SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID LIKE '${M}-%'))`) === '9|9|13');

    /* requete independante : par emplacement (code, brut TTC, ventes comptees) sur [debut, fin] */
    const sqlZones = (debut, fin) => q(`SELECT CONCAT(z.str_CODE, '|', SUM(d.int_PRICE), '|',
        COUNT(DISTINCT CASE WHEN p.b_IS_CANCEL = 0 AND p.int_PRICE >= 0 THEN p.lg_PREENREGISTREMENT_ID END))
      FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
      JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID
      WHERE p.dt_UPDATED >= '${debut}' AND p.dt_UPDATED < DATE_ADD('${fin}', INTERVAL 1 DAY) AND p.str_STATUT = 'is_Closed'
      GROUP BY z.str_CODE ORDER BY z.str_CODE`).split('\n').filter(Boolean);
    const AF = attendus(0, 1, PR);
    const AZ = attendus(0, 1, PZ);
    ok('Calcul à la main = requête indépendante, par emplacement', JSON.stringify(sqlZones(J0, jour(1)))
      === JSON.stringify(ZO.map(([s, code]) => `${code}|${AZ.lignes[s].ttc}|${AZ.lignes[s].ventes}`)), JSON.stringify({ sql: sqlZones(J0, jour(1)), main: AZ }));
    ok('Jeu varié : X 22503 / 3 → 7501 ; Y 28500 / 4 → 7125 ; ensemble 51003 / 5 → 10200 (même ensemble par famille et par emplacement)',
      AZ.lignes.X.ttc === 22503 && AZ.lignes.X.ventes === 3 && AZ.lignes.X.panier === 7501 && AZ.lignes.Y.ttc === 28500 && AZ.lignes.Y.ventes === 4
      && AZ.ensemble.panier === 10200 && JSON.stringify(AZ.ensemble) === JSON.stringify(AF.ensemble), JSON.stringify(AZ));

    const avantBase = compteBase();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage();
    const ouvertes = [];
    ctx.on('page', (x) => ouvertes.push(x));
    p.on('pageerror', (e) => err.push(String(e.message)));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    const sansMasque = () => p.waitForFunction(() => !Array.from(document.querySelectorAll('.x-mask')).some((m) => m.offsetParent !== null),
      null, { timeout: 600000, polling: 50 });
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'balancesalecahs', true);
      return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await sansMasque();
    await p.waitForTimeout(800);
    await p.locator('.x-tab:visible').filter({ hasText: 'Suivi panier moyen' }).first().click();
    await sansMasque();

    /* periode libre, Du / Au, Rechercher */
    const id = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #typePeriodePanier')[0].getId());
    await p.locator('#' + id + '-trigger-picker, #' + id + ' .x-form-trigger').first().click();
    await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: 'Période libre' }).first().click();
    await sansMasque();
    await V.saisir(p, 'balancesalecahs #dtStartPanier', fr(J0));
    await V.saisir(p, 'balancesalecahs #dtEndPanier', fr(jour(1)));
    const repF = p.waitForResponse((r) => /balancesalecash\/panier\?/.test(r.url()), { timeout: 600000 });
    await V.cliquer(p, 'balancesalecahs #rechercherPanier');
    const urlFamille = (await repF).url();
    await sansMasque();
    await p.waitForTimeout(600);

    const n = (t) => Number(((String(t || '').match(/^-?[0-9][0-9.\s  ]*/) || ['0'])[0]).replace(/[^0-9-]/g, ''));
    const lireEcran = () => p.evaluate(() => {
      const lire = (sel) => { const g = Ext.ComponentQuery.query('balancesalecahs ' + sel)[0], v = g.getView();
        const cols = g.columns.map((c) => c.dataIndex);
        const lignes = g.getStore().getRange().map((r, i) => { const nd = v.getNode(i); const td = nd ? Array.from(nd.querySelectorAll('td')).map((x) => x.textContent.trim()) : [];
          const o = {}; cols.forEach((c, k) => { o[c] = td[k]; }); return { d: r.getData(), aff: o }; });
        const sum = g.getEl().dom.querySelector('.x-grid-row-summary');
        const somme = sum ? Array.from(sum.querySelectorAll('td')).map((x) => x.textContent.trim()) : [];
        const s = {}; cols.forEach((c, k) => { s[c] = somme[k]; });
        const note = g.down('#panierFamillesResume');
        return { lignes, somme: s, titre: g.title, entetes: g.columns.map((c) => c.text), note: note && note.el ? note.el.dom.textContent : '' };
      };
      const bf = Ext.ComponentQuery.query('balancesalecahs #panierAxeFamille')[0], be = Ext.ComponentQuery.query('balancesalecahs #panierAxeEmplacement')[0];
      return { periodes: lire('#grillePanierPeriodes'), groupes: lire('#grillePanierFamilles'), famille: !!(bf && bf.pressed), emplacement: !!(be && be.pressed) };
    });
    const resumeGroupes = (v) => v.groupes.lignes.map((l) => `${l.d.code}|${l.d.libelle}|${n(l.aff.nbreVente)}|${n(l.aff.montantTTC)}|${n(l.aff.panierMoyen)}`);
    const resumePeriodes = (v) => v.periodes.lignes.map((l) => `${l.d.libelle}|${n(l.aff.nbreVente)}|${n(l.aff.montantTTC)}|${n(l.aff.panierMoyen)}`);
    const voulu = (table, att) => table.map(([s, code, lib]) => [code, lib, att.lignes[s]]).filter((x) => x[2]).sort((x, y) => y[2].ttc - x[2].ttc)
      .map(([code, lib, x]) => `${code}|${lib}|${x.ventes}|${x.ttc}|${x.panier}`);

    let vu = await lireEcran();
    ok('Interrupteur à l\'ouverture : « Famille » enfoncé, « Emplacement » relâché ; appel sans axe EMPLACEMENT', vu.famille && !vu.emplacement
      && !/axe=EMPLACEMENT/.test(urlFamille), urlFamille);
    ok('Famille : lignes affichées = calcul à la main (comme avant)', JSON.stringify(resumeGroupes(vu)) === JSON.stringify(voulu(FA, AF)),
      JSON.stringify({ e: resumeGroupes(vu), v: voulu(FA, AF) }));
    const periodesAvant = resumePeriodes(vu);
    const ensembleAvant = JSON.stringify(vu.groupes.somme);
    const famillesEcran = vu;

    /* Emplacement */
    let appelsAnalyse = 0;
    const compter = (r) => { if (/balancesalecash\/analyse\?/.test(r.url())) { appelsAnalyse++; } };
    p.on('request', compter);
    const repZ = p.waitForResponse((r) => /balancesalecash\/panier\?/.test(r.url()) && /axe=EMPLACEMENT/.test(r.url()), { timeout: 600000 });
    await V.cliquer(p, 'balancesalecahs #panierAxeEmplacement');
    await repZ;
    await sansMasque();
    await p.waitForTimeout(600);
    p.off('request', compter);
    vu = await lireEcran();
    ok('Emplacement : bouton enfoncé, « Famille » relâché', vu.emplacement && !vu.famille);
    ok('Emplacement : titre, colonne et note de la grille parlent d\'emplacement', /par emplacement/.test(vu.groupes.titre) && vu.groupes.entetes.indexOf('Emplacement') >= 0
      && vu.groupes.entetes.indexOf('Famille') < 0 && /emplacements/.test(vu.groupes.note), JSON.stringify([vu.groupes.titre, vu.groupes.entetes, vu.groupes.note]));
    ok('Rapprochement : lignes par emplacement affichées = calcul à la main', JSON.stringify(resumeGroupes(vu)) === JSON.stringify(voulu(ZO, AZ)),
      JSON.stringify({ e: resumeGroupes(vu), v: voulu(ZO, AZ) }));
    ok('Rapprochement : écran par emplacement = requête indépendante (code, brut TTC, ventes)', JSON.stringify(vu.groupes.lignes.map((l) => `${l.d.code}|${l.d.montantTTC}|${l.d.nbreVente}`).sort())
      === JSON.stringify(sqlZones(J0, jour(1))));
    ok('Cohérence : somme des emplacements = ensemble (brut TTC) ; ventes des emplacements ≥ ensemble', vu.groupes.lignes.reduce((a, l) => a + l.d.montantTTC, 0) === AZ.ensemble.ttc
      && vu.groupes.lignes.reduce((a, l) => a + l.d.nbreVente, 0) >= AZ.ensemble.ventes);
    ok('Emplacement : ENSEMBLE inchangé, périodes inchangées, l\'analyse n\'est pas relancée', JSON.stringify(vu.groupes.somme) === ensembleAvant
      && JSON.stringify(resumePeriodes(vu)) === JSON.stringify(periodesAvant) && appelsAnalyse === 0, JSON.stringify({ s: vu.groupes.somme, ensembleAvant, appelsAnalyse }));
    const emplacementsEcran = vu;

    /* Export et impression, par l'adresse ouverte par le clic */
    const telecharger = async (bouton) => {
      const avant = ouvertes.length;
      await V.cliquer(p, 'balancesalecahs #' + bouton);
      for (let i = 0; i < 60 && ouvertes.length === avant; i++) { await p.waitForTimeout(200); }
      const page = ouvertes[ouvertes.length - 1];
      let url = page && ouvertes.length > avant ? page.url() : '';
      for (let i = 0; i < 30 && page && (!url || url === 'about:blank'); i++) { await p.waitForTimeout(200); url = page.url(); }
      if (page && ouvertes.length > avant) { await page.close().catch(() => {}); }
      if (!url) { return { url, ouvertures: 0, s: 0, o: [] }; }
      const r = await p.evaluate(async (u) => { const x = await fetch(u, { credentials: 'same-origin' });
        return { s: x.status, t: x.headers.get('content-type'), d: x.headers.get('content-disposition'), o: Array.from(new Uint8Array(await x.arrayBuffer())) }; }, url);
      return { url, ouvertures: ouvertes.length - avant, ...r };
    };
    const verifier = async (nom, ecran, groupe) => {
      const per = resumePeriodes(ecran).map((x) => x.replace(/\|/g, '#'));
      const ens = ecran.groupes.somme;
      const grp = ecran.groupes.lignes.map((l) => [l.d.code, l.d.libelle, l.d.nbreVente, l.d.montantTTC, l.d.panierMoyen]);

      const x = await telecharger('panierExporter');
      ok(`${nom} Exporter : un clic ouvre une seule adresse, Excel en pièce jointe, axe ${groupe.toUpperCase()}`, x.ouvertures === 1 && /panier\/excel\?/.test(x.url)
        && new RegExp('axe=' + groupe.toUpperCase()).test(x.url) && x.s === 200 && /spreadsheetml/.test(x.t || '') && /attachment.*\.xlsx/.test(x.d || ''), x.url + ' ' + x.t + ' ' + x.d);
      if (x.s === 200) {
        const fx = path.join(dossier, nom + '.xlsx');
        fs.writeFileSync(fx, Buffer.from(x.o));
        const feuille = Object.values(lireXlsx(fx))[0];
        const corps = feuille.filter((l) => l[0] === 'Période' || l[0] === groupe);
        const perX = corps.filter((l) => l[0] === 'Période').map((l) => `${l[2]}#${l[3]}#${l[5]}#${l[6]}`);
        ok(`${nom} Excel : périodes et ENSEMBLE = écran, ligne par ligne`, JSON.stringify(perX) === JSON.stringify(per.concat([`ENSEMBLE#${n(ens.nbreVente)}#${n(ens.montantTTC)}#${n(ens.panierMoyen)}`])),
          JSON.stringify({ perX, per }));
        const grpX = corps.filter((l) => l[0] === groupe);
        ok(`${nom} Excel : ${groupe.toLowerCase()}s (code, libellé, ventes, brut TTC, panier) et ENSEMBLE = écran, dans l'ordre`,
          grpX.length === grp.length + 1 && JSON.stringify(grpX.slice(0, -1).map((l) => [l[1], l[2], l[3], l[5], l[6]])) === JSON.stringify(grp)
          && JSON.stringify(grpX[grpX.length - 1].slice(2)) === JSON.stringify(['ENSEMBLE', n(ens.nbreVente), null, n(ens.montantTTC), n(ens.panierMoyen)]),
          JSON.stringify(grpX));
        ok(`${nom} Excel : part des ventes = écran (à 0,05 près), nombres en nombres`, grpX.slice(0, -1).every((l, i) => typeof l[3] === 'number' && typeof l[5] === 'number'
          && Math.abs(l[4] - ecran.groupes.lignes[i].d.partVentes) < 0.05), JSON.stringify(grpX.map((l) => l[4])));
        ok(`${nom} Excel : critère « Répartition : ${groupe} »`, feuille.some((l) => /Répartition/.test(l.join(' ')) && l.join(' ').indexOf(groupe) >= 0), JSON.stringify(feuille.slice(0, 4)));
      }

      const i = await telecharger('panierImprimer');
      ok(`${nom} Imprimer : un clic ouvre une seule adresse, PDF en flux`, i.ouvertures === 1 && /panier\/pdf\?/.test(i.url) && i.s === 200 && /application\/pdf/.test(i.t || '') && /inline/.test(i.d || ''),
        i.url + ' ' + i.t + ' ' + i.d);
      if (i.s === 200) {
        const fp = path.join(dossier, nom + '.pdf');
        fs.writeFileSync(fp, Buffer.from(i.o));
        const t = pdfTexte(fp);
        const lignesPdf = t.split('\n').map((l) => l.trim().replace(/(\d)[\s  ](?=\d{3}\b)/g, '$1').replace(/\s{2,}/g, '#')).filter(Boolean);
        ok(`${nom} PDF : titre, période, deux sections (par période, par ${groupe.toLowerCase()})`, /SUIVI DU PANIER MOYEN/.test(t) && /Panier moyen par période/.test(t)
          && new RegExp('Panier moyen par ' + groupe.toLowerCase()).test(t), t.slice(0, 400));
        const perPdf = per.map((l) => { const c = l.split('#'); return lignesPdf.some((y) => y.indexOf(c[0]) === 0 && y.endsWith(c.slice(1).join('#'))); });
        ok(`${nom} PDF : chaque période = écran (ventes, brut TTC, panier)`, perPdf.every(Boolean), JSON.stringify({ per, lignesPdf: lignesPdf.slice(0, 30) }));
        const grpPdf = grp.map((g) => lignesPdf.some((y) => y.indexOf(g[0]) === 0 && y.indexOf(g[1]) > 0 && y.endsWith(`${g[3]}#${g[4]}`) && y.indexOf(`#${g[2]}#`) > 0));
        ok(`${nom} PDF : chaque ${groupe.toLowerCase()} = écran (code, libellé, ventes, brut TTC, panier)`, grpPdf.every(Boolean), JSON.stringify({ grp, lignesPdf }));
        const ensPdf = lignesPdf.filter((y) => /^ENSEMBLE/.test(y));
        ok(`${nom} PDF : deux lignes ENSEMBLE = écran`, ensPdf.length === 2 && ensPdf.every((y) => y.endsWith(`${n(ens.nbreVente)}#${n(ens.montantTTC)}#${n(ens.panierMoyen)}`)),
          JSON.stringify(ensPdf));
      }
    };
    await verifier('Emplacement', emplacementsEcran, 'Emplacement');

    /* retour a Famille */
    const repF2 = p.waitForResponse((r) => /balancesalecash\/panier\?/.test(r.url()) && /axe=FAMILLE/.test(r.url()), { timeout: 600000 });
    await V.cliquer(p, 'balancesalecahs #panierAxeFamille');
    await repF2;
    await sansMasque();
    await p.waitForTimeout(600);
    vu = await lireEcran();
    ok('Retour à « Famille » : titre, colonne et lignes d\'avant', vu.famille && !vu.emplacement && /par famille/.test(vu.groupes.titre) && vu.groupes.entetes.indexOf('Famille') >= 0
      && JSON.stringify(resumeGroupes(vu)) === JSON.stringify(resumeGroupes(famillesEcran)), JSON.stringify(resumeGroupes(vu)));
    await verifier('Famille', vu, 'Famille');

    /* ergonomie de l'onglet entier aux trois tailles */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      const e = await p.evaluate(() => {
        const etat = {};
        ['panierImprimer', 'panierExporter', 'panierAxeFamille', 'panierAxeEmplacement', 'rechercherPanier'].forEach((idb) => {
          const c = Ext.ComponentQuery.query('balancesalecahs #' + idb)[0];
          if (!c || !c.el) { etat[idb] = 'absent'; return; }
          const r = c.el.dom.getBoundingClientRect();
          const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const t = c.el.dom.querySelector('.x-btn-inner');
          etat[idb] = r.width > 10 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && !!el && c.el.dom.contains(el)
            && (!t || t.scrollWidth <= t.clientWidth + 1) ? 'ok' : JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round));
        });
        ['#grillePanierPeriodes', '#grillePanierFamilles'].forEach((sel) => {
          const g = Ext.ComponentQuery.query('balancesalecahs ' + sel)[0], box = g.getEl().dom.getBoundingClientRect();
          const s = g.getEl().dom.querySelector('.x-grid-row-summary'), z = s ? s.getBoundingClientRect() : null;
          etat[sel] = !!z && z.height > 0 && z.top >= box.top && z.bottom <= box.bottom + 1 && z.bottom <= innerHeight + 1 ? 'ok' : 'ENSEMBLE caché';
        });
        return etat;
      });
      ok(`[${w}x${h}] Boutons Imprimer, Exporter, Famille, Emplacement, Rechercher entiers et non recouverts ; ENSEMBLE des deux grilles visible`,
        Object.values(e).every((x) => x === 'ok'), JSON.stringify(e));
    }

    ok('Bilan : consulter, basculer, exporter et imprimer n\'écrivent rien', compteBase() === avantBase, compteBase() + ' / ' + avantBase);
    ok('Aucune erreur JavaScript, aucune fenêtre surgissante', err.length === 0 && dialogues.length === 0
      && await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())), err.concat(dialogues).join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    try { nettoyer(); fs.rmSync(REPRISE, { force: true }); } catch (x) { ok('Nettoyage', false, x.message); }
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Jeu d\'essai retiré, familles et emplacements des produits remis', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_zone_geographique WHERE lg_ZONE_GEO_ID LIKE '${M}-%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID LIKE '${M}-%'`) === '0');
    const nb = res.filter((r) => r.c).length;
    console.log(nb + '/' + res.length + (nb === res.length ? ' OK' : ' ÉCHEC'));
    process.exit(nb === res.length ? 0 : 1);
  }
})();
