/* PLAN DU 29/11, POINT 2 : onglet « Suivi panier moyen » du menu Balance vente / caisse.
 *
 * Jeu d'essai, a une date ou la base n'a aucune vente : trois familles d'articles d'essai (A, B, C), quatre produits
 * ranges dedans le temps du test, des ventes cloturees avec leur mouvement de caisse :
 *  - J0 : T1 (A x2 lignes), T2 (A avec remise, une ligne gratuite a 0, B) ;
 *  - J0+1 : T3 (B, 2 boites), T4 (C), T5 (A + C) ; T6 annulee et sa copie negative ; T7 non cloturee ;
 *  - J0+35 : T8 (C).
 * Regles de la balance : panier = brut TTC / nombre de ventes, division entiere ; une vente annulee et sa copie
 * s'annulent ; un ticket a deux familles compte dans chacune et une seule fois dans l'ensemble.
 * Controles, a 1280x600, par les clics de l'ecran :
 *  - rapprochement : chaque periode (jour) de l'onglet = onglet « Balance » sur ce jour ; l'ensemble = onglet
 *    « Balance » sur toute la periode ; par famille = calcul a la main = requete SQL independante ; somme des familles
 *    = ensemble ; deuxieme recherche sur 41 jours (decoupage par semaine) ;
 *  - ergonomie : onglet, deux grilles, titres de colonnes entiers, lignes ENSEMBLE visibles ; aucune erreur JavaScript,
 *    aucune fenetre surgissante ; une seconde ouverture de l'onglet ne relance rien ;
 *  - bilan : la consultation n'ecrit rien (ventes, lignes, mouvements, familles) ; jeu d'essai retire.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const DB = process.env.DB_TEST || ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const M = 'E2EP2S';

const FA = [['A', 'ZZP2SA', 'ZZ E2E P2S FAMILLE A'], ['B', 'ZZP2SB', 'ZZ E2E P2S FAMILLE B'], ['C', 'ZZP2SC', 'ZZ E2E P2S FAMILLE C']];
const PR = ['A', 'A', 'B', 'C'];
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

/* calcul a la main, regles de la balance */
function attendus(debut, fin) {
  const fam = {}, tickets = new Set();
  let ttc = 0;
  VENTES.forEach(([nom, jour, statut, annule, lignes]) => {
    if (statut !== 'is_Closed' || jour < debut || jour > fin) { return; }
    const total = lignes.reduce((a, l) => a + l[2], 0);
    const compte = !annule && total >= 0;
    lignes.forEach(([pr, , montant]) => {
      const f = PR[pr];
      fam[f] = fam[f] || { ttc: 0, tickets: new Set() };
      fam[f].ttc += montant;
      ttc += montant;
      if (compte) { fam[f].tickets.add(nom); tickets.add(nom); }
    });
  });
  const panier = (m, v) => (v ? Math.trunc(m / v) : 0);
  const lignes = {};
  Object.keys(fam).forEach((f) => { const v = fam[f].tickets.size; lignes[f] = { ttc: fam[f].ttc, ventes: v, panier: panier(fam[f].ttc, v) }; });
  return { lignes, ensemble: { ttc, ventes: tickets.size, panier: panier(ttc, tickets.size) } };
}

(async () => {
  let b = null;
  const err = [], dialogues = [];
  const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
  const premiere = q('SELECT DATE(MIN(dt_UPDATED)) FROM t_preenregistrement');
  const J0 = q(`SELECT DATE_SUB('${premiere}', INTERVAL 150 DAY)`);
  const jour = (n) => q(`SELECT DATE_ADD('${J0}', INTERVAL ${n} DAY)`);
  const fr = (d) => d.split('-').reverse().join('/');
  const produits = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.lg_FAMILLEARTICLE_ID IS NOT NULL
    ORDER BY f.lg_FAMILLE_ID DESC LIMIT 4`).split('\n');
  const origine = produits.map((id) => q(`SELECT lg_FAMILLEARTICLE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`));
  const nettoyer = () => {
    q(`DELETE FROM mvttransaction WHERE pkey LIKE '${M}-%';
       DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID LIKE '${M}-%';
       DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%';`);
    produits.forEach((id, i) => q(`UPDATE t_famille SET lg_FAMILLEARTICLE_ID = '${origine[i]}' WHERE lg_FAMILLE_ID = '${id}'`));
    q(`DELETE FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID LIKE '${M}-%'`);
  };
  const compteBase = () => q(`SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement), '|', (SELECT COUNT(*) FROM t_preenregistrement_detail), '|',
    (SELECT COUNT(*) FROM mvttransaction), '|', (SELECT COUNT(*) FROM t_famillearticle))`);
  try {
    nettoyer();
    const libre = q(`SELECT (SELECT COUNT(*) FROM t_preenregistrement WHERE dt_UPDATED >= '${J0}' AND dt_UPDATED < DATE_ADD('${J0}', INTERVAL 60 DAY))
      + (SELECT COUNT(*) FROM mvttransaction WHERE mvtdate >= '${J0}' AND mvtdate < DATE_ADD('${J0}', INTERVAL 60 DAY))`);
    ok(`Précondition : aucune vente ni mouvement du ${fr(J0)} au ${fr(jour(59))}`, libre === '0', libre);
    FA.forEach(([s, code, lib]) => q(`INSERT INTO t_famillearticle (lg_FAMILLEARTICLE_ID, str_LIBELLE, str_CODE_FAMILLE, str_STATUT, dt_CREATED, dt_UPDATED)
      VALUES ('${M}-${s}', '${lib}', '${code}', 'enable', NOW(), NOW())`));
    produits.forEach((id, i) => q(`UPDATE t_famille SET lg_FAMILLEARTICLE_ID = '${M}-${PR[i]}' WHERE lg_FAMILLE_ID = '${id}'`));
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
    ok('Jeu d\'essai : 9 ventes avec leur mouvement de caisse, 13 lignes, 3 familles',
      q(`SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'), '|',
        (SELECT COUNT(*) FROM mvttransaction WHERE pkey LIKE '${M}-%'), '|', (SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID LIKE '${M}-%'))`) === '9|9|13');

    /* requete independante : par famille (ventes comptees, brut TTC) sur [debut, fin] */
    const sqlFamilles = (debut, fin) => q(`SELECT CONCAT(fa.str_CODE_FAMILLE, '|', SUM(d.int_PRICE), '|',
        COUNT(DISTINCT CASE WHEN p.b_IS_CANCEL = 0 AND p.int_PRICE >= 0 THEN p.lg_PREENREGISTREMENT_ID END))
      FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
      JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID
      WHERE p.dt_UPDATED >= '${debut}' AND p.dt_UPDATED < DATE_ADD('${fin}', INTERVAL 1 DAY) AND p.str_STATUT = 'is_Closed'
      GROUP BY fa.str_CODE_FAMILLE ORDER BY fa.str_CODE_FAMILLE`).split('\n').filter(Boolean);
    const A2 = attendus(0, 1);
    ok('Calcul à la main = requête indépendante (2 jours), par famille', JSON.stringify(sqlFamilles(J0, jour(1)))
      === JSON.stringify(FA.map(([s, code]) => `${code}|${A2.lignes[s].ttc}|${A2.lignes[s].ventes}`)), JSON.stringify({ sql: sqlFamilles(J0, jour(1)), main: A2 }));
    ok('Jeu varié : 5 ventes dans l\'ensemble < 7 dans les familles ; B 7503 / 2 tronqué à 3751 ; ensemble 51003 / 5 → 10200 ; annulation neutre',
      A2.ensemble.ventes === 5 && Object.values(A2.lignes).reduce((a, x) => a + x.ventes, 0) === 7 && A2.lignes.B.panier === 3751
      && A2.ensemble.ttc === 51003 && A2.ensemble.panier === 10200, JSON.stringify(A2));

    const avantBase = compteBase();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(String(e.message)));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    const sansMasque = () => p.waitForFunction(() => !Array.from(document.querySelectorAll('.x-mask')).some((m) => m.offsetParent !== null),
      null, { timeout: 600000, polling: 50 });
    const onglet = async (titre) => { await p.locator('.x-tab:visible').filter({ hasText: titre }).first().click(); await sansMasque(); };
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'balancesalecahs', true);
      return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    ok('Menu « Balance vente / caisse » trouvé', !!menu, JSON.stringify(menu));
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await sansMasque();
    await p.waitForTimeout(1000);
    const titres = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #ongletsBalance')[0].items.items.filter((t) => !t.tab.hidden).map((t) => t.title));
    ok('Onglet « Suivi panier moyen » présent, les onglets existants gardés', titres.indexOf('Suivi panier moyen') >= 0
      && titres.indexOf('Balance') >= 0 && titres.indexOf('Analyse comparative') >= 0, JSON.stringify(titres));

    /* onglet Balance sur [du, au] : debut d'abord si la periode commence avant la fin affichee */
    let finAffichee = new Date().toISOString().slice(0, 10);
    const balance = async (du, au) => {
      await onglet('Balance');
      const rep = p.waitForResponse((r) => /\/balance\/balancesalecash\?/.test(r.url()) && r.url().indexOf('dtStart=' + du) >= 0 && r.url().indexOf('dtEnd=' + au) >= 0, { timeout: 600000 });
      if (du <= finAffichee) { await V.saisir(p, 'balancesalecahs #dtStart', fr(du)); await V.saisir(p, 'balancesalecahs #dtEnd', fr(au)); }
      else { await V.saisir(p, 'balancesalecahs #dtEnd', fr(au)); await V.saisir(p, 'balancesalecahs #dtStart', fr(du)); }
      finAffichee = au;
      await V.cliquer(p, 'balancesalecahs #rechercher');
      await rep;
      await sansMasque();
      await p.waitForTimeout(500);
      /* les chiffres de l'onglet Balance : resume de sa reponse, et le meme resume ecrit dans son document */
      return p.evaluate(() => { const g = Ext.ComponentQuery.query('balancesalecahs #balanceGrid')[0]; const r = (g.getStore().getProxy().getReader().rawData || {}).metaData || {};
        const doc = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0].getEl().dom.textContent;
        return { ventes: Number(r.nbreVente || 0), ttc: Number(r.montantTTC || 0), panier: Number(r.panierMoyen || 0), doc }; });
    };
    const B01 = await balance(J0, jour(1));
    const B0 = await balance(J0, J0);
    const B1 = await balance(jour(1), jour(1));
    ok('Onglet Balance (2 jours) = calcul à la main (ventes, brut TTC, panier)', B01.ventes === A2.ensemble.ventes && B01.ttc === A2.ensemble.ttc
      && B01.panier === A2.ensemble.panier, JSON.stringify({ B01, attendu: A2.ensemble }));
    const docB = B01.doc.replace(/[.\s  ]/g, '');
    ok('Onglet Balance : panier moyen et nombre de ventes écrits dans son document', docB.indexOf('Paniermoyen' + B01.panier) >= 0
      && docB.indexOf('Nbventes' + B01.ventes) >= 0, B01.doc.slice(B01.doc.indexOf('Panier moyen') - 40, B01.doc.indexOf('Panier moyen') + 60));

    /* onglet Suivi panier moyen : periode libre, Du / Au, rechercher */
    let finPanier = new Date().toISOString().slice(0, 10);
    let analyseVue = null;
    const panier = async (du, au, ouvrir) => {
      if (ouvrir) {
        await onglet('Suivi panier moyen');
      }
      const id = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #typePeriodePanier')[0].getId());
      if (await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #typePeriodePanier')[0].getValue()) !== 'LIBRE') {
        await p.locator('#' + id + '-trigger-picker, #' + id + ' .x-form-trigger').first().click();
        await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: 'Période libre' }).first().click();
        await sansMasque();
      }
      if (du <= finPanier) { await V.saisir(p, 'balancesalecahs #dtStartPanier', fr(du)); await V.saisir(p, 'balancesalecahs #dtEndPanier', fr(au)); }
      else { await V.saisir(p, 'balancesalecahs #dtEndPanier', fr(au)); await V.saisir(p, 'balancesalecahs #dtStartPanier', fr(du)); }
      finPanier = au;
      const repA = p.waitForResponse((r) => /balancesalecash\/analyse\?/.test(r.url()) && r.url().indexOf('dtStart=' + du) >= 0 && r.url().indexOf('dtEnd=' + au) >= 0, { timeout: 600000 });
      const repF = p.waitForResponse((r) => /balancesalecash\/panier\?/.test(r.url()), { timeout: 600000 });
      await V.cliquer(p, 'balancesalecahs #rechercherPanier');
      analyseVue = await (await repA).json();
      await repF;
      await sansMasque();
      await p.waitForTimeout(600);
      return p.evaluate(() => {
        const lire = (sel) => { const g = Ext.ComponentQuery.query('balancesalecahs ' + sel)[0], v = g.getView();
          const cols = g.columns.map((c) => c.dataIndex);
          const lignes = g.getStore().getRange().map((r, i) => { const n = v.getNode(i); const td = n ? Array.from(n.querySelectorAll('td')).map((x) => x.textContent.trim()) : [];
            const o = {}; cols.forEach((c, k) => { o[c] = td[k]; }); return { d: r.getData(), aff: o }; });
          const sum = g.getEl().dom.querySelector('.x-grid-row-summary');
          const somme = sum ? Array.from(sum.querySelectorAll('td')).map((x) => x.textContent.trim()) : [];
          const s = {}; cols.forEach((c, k) => { s[c] = somme[k]; });
          return { lignes, somme: s }; };
        return { periodes: lire('#grillePanierPeriodes'), familles: lire('#grillePanierFamilles') };
      });
    };
    /* nombre affiche (separateur de milliers), sans l'evolution ecrite dessous (« 10.667+12,28 % ») */
    const n = (t) => Number(((String(t || '').match(/^-?[0-9][0-9.\s  ]*/) || ['0'])[0]).replace(/[^0-9-]/g, ''));
    let vu = await panier(J0, jour(1), true);

    /* periodes (jour) contre l'onglet Balance */
    const per = vu.periodes.lignes.map((l) => `${l.d.debut}|${n(l.aff.nbreVente)}|${n(l.aff.montantTTC)}|${n(l.aff.panierMoyen)}`);
    const perAttendu = [`${J0}|${B0.ventes}|${B0.ttc}|${B0.panier}`, `${jour(1)}|${B1.ventes}|${B1.ttc}|${B1.panier}`];
    ok('Rapprochement : chaque jour de l\'onglet (ventes, brut TTC, panier affichés) = onglet Balance sur ce jour', JSON.stringify(per) === JSON.stringify(perAttendu),
      JSON.stringify({ per, perAttendu }));
    ok('Jour par jour = calcul à la main (J0 : 19000 / 2 = 9500 ; J0+1 : 32003 / 3 = 10667, tronqué)', B0.panier === 9500 && B1.panier === 10667
      && B0.panier === attendus(0, 0).ensemble.panier && B1.panier === attendus(1, 1).ensemble.panier, JSON.stringify({ B0, B1 }));
    const evo = vu.periodes.lignes[1] ? vu.periodes.lignes[1].aff.panierMoyen : '';
    ok('Évolution du panier sous la valeur du 2e jour (+12,28 %)', /\+12[,.]28\s*%/.test(evo), evo);
    ok('Ligne ENSEMBLE des périodes = onglet Balance sur les 2 jours', n(vu.periodes.somme.nbreVente) === B01.ventes && n(vu.periodes.somme.montantTTC) === B01.ttc
      && n(vu.periodes.somme.panierMoyen) === B01.panier, JSON.stringify(vu.periodes.somme));

    /* familles */
    const comparerFamilles = (nom, v, att, b) => {
      const lignes = v.familles.lignes.map((l) => `${l.d.code}|${n(l.aff.nbreVente)}|${n(l.aff.montantTTC)}|${n(l.aff.panierMoyen)}|${l.aff.partVentes}`);
      const ordre = FA.map(([s, code]) => [code, att.lignes[s]]).filter((x) => x[1]).sort((x, y) => y[1].ttc - x[1].ttc);
      const voulu = ordre.map(([code, x]) => `${code}|${x.ventes}|${x.ttc}|${x.panier}|${(Math.round(x.ventes * 1000 / att.ensemble.ventes) / 10).toFixed(1).replace('.', ',')} %`);
      ok(`${nom} : par famille (ventes, brut TTC, panier, part) affiché = calcul à la main, rangé par TTC`, JSON.stringify(lignes.map((x) => x.replace('.', ','))) === JSON.stringify(voulu),
        JSON.stringify({ lignes, voulu }));
      ok(`${nom} : ligne ENSEMBLE = onglet Balance sur la période (${b.ventes} ventes, ${b.ttc}, panier ${b.panier})`, n(v.familles.somme.nbreVente) === b.ventes
        && n(v.familles.somme.montantTTC) === b.ttc && n(v.familles.somme.panierMoyen) === b.panier, JSON.stringify(v.familles.somme));
      ok(`${nom} : somme des familles = ensemble (brut TTC) ; un ticket à plusieurs familles compte dans chacune`,
        v.familles.lignes.reduce((a, l) => a + l.d.montantTTC, 0) === b.ttc && v.familles.lignes.reduce((a, l) => a + l.d.nbreVente, 0) >= b.ventes);
    };
    comparerFamilles('2 jours', vu, A2, B01);

    /* constat sur l'onglet Analyse comparative : son total arrondit le panier, la balance le tronque */
    const totalAnalyse = (analyseVue.totalGeneral || {}).panierMoyen;
    console.log(`INFO  Analyse comparative, total des 2 jours : panier ${totalAnalyse} (arrondi) ; onglet Balance : ${B01.panier} (division entière)`);

    /* ergonomie a 1280x600 */
    const ergo = await p.evaluate(() => {
      const o = Ext.ComponentQuery.query('balancesalecahs #ongletPanierBalance')[0];
      const res = {};
      ['#grillePanierPeriodes', '#grillePanierFamilles'].forEach((sel) => {
        const g = o.down(sel);
        const coupes = g.columns.filter((c) => c.isVisible()).filter((c) => { const t = c.getEl().dom.querySelector('.x-column-header-text');
          return t.scrollWidth > t.parentElement.clientWidth + 1 || t.getBoundingClientRect().right > c.getEl().dom.getBoundingClientRect().right + 1; }).map((c) => c.text);
        const box = g.getEl().dom.getBoundingClientRect();
        const somme = g.getEl().dom.querySelector('.x-grid-row-summary');
        const zs = somme ? somme.getBoundingClientRect() : null;
        res[sel] = { coupes, hauteur: Math.round(box.height), droite: Math.round(box.right),
          sommeVisible: !!zs && zs.height > 0 && zs.top >= box.top && zs.bottom <= box.bottom + 1 && zs.bottom <= window.innerHeight + 1 };
      });
      return res;
    });
    ok('Ergonomie 1280×600 : deux grilles visibles, titres de colonnes entiers, lignes ENSEMBLE visibles sans défilement de page',
      Object.values(ergo).every((x) => x.coupes.length === 0 && x.hauteur >= 120 && x.droite <= 1281 && x.sommeVisible), JSON.stringify(ergo));

    /* revenir a l'onglet ne relance rien */
    let appels = 0;
    const compter = (r) => { if (/balancesalecash\/(panier|analyse)\?/.test(r.url())) { appels++; } };
    p.on('request', compter);
    await onglet('Balance');
    await onglet('Suivi panier moyen');
    await p.waitForTimeout(800);
    p.off('request', compter);
    ok('Retour sur l\'onglet : rien n\'est recalculé', appels === 0, appels);

    /* 41 jours : decoupage par semaine, T8 en plus */
    vu = await panier(J0, jour(40), false);
    const A41 = attendus(0, 40);
    const B41 = await balance(J0, jour(40));
    ok('41 jours : onglet Balance = calcul à la main (6 ventes, 52003, panier 8667)', B41.ventes === 6 && B41.ttc === 52003 && B41.panier === 8667
      && A41.ensemble.panier === 8667, JSON.stringify(B41));
    await onglet('Suivi panier moyen');
    ok('41 jours : périodes par semaine, ventes et brut TTC des semaines = total', vu.periodes.lignes.length >= 6
      && vu.periodes.lignes.reduce((a, l) => a + l.d.nbreVente, 0) === B41.ventes && vu.periodes.lignes.reduce((a, l) => a + l.d.montantTTC, 0) === B41.ttc,
      vu.periodes.lignes.length + ' semaines');
    comparerFamilles('41 jours', vu, A41, B41);
    ok('41 jours : requête indépendante = calcul à la main', JSON.stringify(sqlFamilles(J0, jour(40)))
      === JSON.stringify(FA.map(([s, code]) => `${code}|${A41.lignes[s].ttc}|${A41.lignes[s].ventes}`)));

    ok('Bilan : la consultation n\'écrit rien (ventes, lignes, mouvements, familles)', compteBase() === avantBase, compteBase() + ' / ' + avantBase);
    ok('Aucune erreur JavaScript, aucune fenêtre surgissante', err.length === 0 && dialogues.length === 0
      && await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())), err.concat(dialogues).join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    try { nettoyer(); } catch (x) { ok('Nettoyage', false, x.message); }
    ok('Jeu d\'essai retiré, familles des produits remises', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'`) === '0'
      && q(`SELECT COUNT(*) FROM mvttransaction WHERE pkey LIKE '${M}-%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID LIKE '${M}-%'`) === '0'
      && produits.every((id, i) => q(`SELECT lg_FAMILLEARTICLE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`) === origine[i]));
    if (b) { await b.close(); }
  }
  const nb = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - nb) + '/' + res.length + (nb ? ' ECHEC' : ' OK'));
  process.exit(nb ? 1 : 0);
})();
