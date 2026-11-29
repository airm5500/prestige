/* LENTEURS DU 29/11 : « Feuille de match » (ANALYSE DE GESTION).
 *
 * Avant : la feuille repose sur la classification ABC par quantite ; chaque page, chaque impression et chaque export
 * relancaient la procedure (appaul : 6 a 8 s), et les achats de la periode etaient lus par DATE(colonne) BETWEEN.
 * Apres : ventes lues par la date (V7.6.44) ; pages suivantes et impressions reprennent la classification de la
 * premiere page ; achats de la periode lus en intervalle sur la colonne.
 *
 * Vrai chemin : menu ANALYSE DE GESTION › Feuille de match ; Du / Au tapes, tri choisi, « Rechercher », page suivante,
 * « Imprimer » › impression detaillee, « Imprimer » › impression simple.
 * Cas varies : trimestre (classement), mois trie par quantite achetee, an (classement), trimestre filtre grossiste.
 *
 * Controles, pour chaque cas :
 *  - rapprochement : page 1 et page 2 = ANCIENNE procedure ABC par quantite (CIP, classe, quantite vendue, CA), et, pour
 *    chaque ligne affichee, frequence d'achat, quantite achetee et UG de la periode = base calculee avec l'ANCIENNE
 *    definition de la periode (DATE() BETWEEN) ; total = nombre de produits ; chaque produit dans les deux PDF ;
 *  - coherence : avec le tri par achats, quantites achetees decroissantes ; UG et quantites jamais negatives ;
 *  - delai : affichage < 3 s (un an : 5 s), page suivante < 1,5 s, impression detaillee < 15 s (5 000 lignes mises en page), simple < 5 s.
 * Lecture seule.
 *
 * Lancement : BASE=http://localhost:11090/prestige DB_TEST=appaul E2E_BASE_LIBRE=1 node src/test/e2e/lenteurs-2911/test-feuille-match-lenteur-2911.js
 */
const { chromium } = require('playwright-core');
const C = require('./commun');
const { ok, q, lignes, fr, decaler, nombre, vues } = C;

const ECRAN = 'feuilledematch';
const GRILLE = 'feuilledematch gridpanel[store]';
const CHAMPS = ['cip', 'classe', 'quantiteVendue', 'chiffreAffaires', 'produitId', 'freqAchat', 'qteAchetee', 'ug', 'ean'];

(async () => {
  const derniere = C.derniereVente();
  const empl = C.emplacementLogin();
  const grossiste = q("SELECT f.lg_GROSSISTE_ID FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID"
    + ` WHERE p.dt_UPDATED >= DATE_SUB('${derniere}', INTERVAL 30 DAY) AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY f.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1`);
  const nomGrossiste = q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID='${grossiste}'`);
  const CAS = [
    { nom: 'trimestre, classement', du: decaler(derniere, -91), au: derniere, tri: null, max: 3000 },
    { nom: 'mois, trié par quantité achetée', du: decaler(derniere, -30), au: derniere, tri: 'ACHATS', max: 3000 },
    { nom: 'un an, classement', du: decaler(derniere, -364), au: derniere, tri: null, max: 5000 },
    { nom: 'trimestre, grossiste « ' + nomGrossiste + ' »', du: decaler(derniere, -91), au: derniere, tri: null, max: 3000, grossiste, nomGrossiste }
  ];
  ok(`Précondition : ventes jusqu'au ${derniere}, grossiste d'essai ${nomGrossiste}`, /^\d{4}-/.test(derniere) && empl && grossiste);
  C.installerAnciennes();
  const { b, p, erreurs, suivi } = await C.demarrer(chromium);
  try {
    await C.ouvrir(p, ECRAN);
    const libellesTri = await p.evaluate(() => Ext.ComponentQuery.query('feuilledematch #comboTri')[0].getStore().getRange().map((r) => [r.get('id'), r.get('libelle')]));
    for (const c of CAS) {
      await vues.saisir(p, ECRAN + ' #dtStart', fr(c.du));
      await vues.saisir(p, ECRAN + ' #dtEnd', fr(c.au));
      await vues.choisir(p, ECRAN + ' #comboTri', (libellesTri.find((x) => x[0] === (c.tri || 'CLASSEMENT')) || [])[1]);
      if (c.grossiste) { await C.choisirFiltre(p, ECRAN, 'grossiste', c.nomGrossiste); }
      const abc = C.appelAncien('abc_par_quantite', c.du, c.au, empl, '', '', c.grossiste || '');
      /* achats de la periode, ancienne definition */
      const achats = new Map(lignes("SELECT bld.lg_FAMILLE_ID, COUNT(bld.lg_BON_LIVRAISON_DETAIL), SUM(COALESCE(bld.int_QTE_RECUE,0)), SUM(COALESCE(bld.int_QTE_UG,0))"
        + " FROM t_bon_livraison_detail bld JOIN t_bon_livraison bl ON bl.lg_BON_LIVRAISON_ID = bld.lg_BON_LIVRAISON_ID"
        + ` WHERE bl.str_STATUT = 'is_Closed' AND DATE(bld.dt_UPDATED) BETWEEN '${c.du}' AND '${c.au}' GROUP BY bld.lg_FAMILLE_ID`).map((r) => [r[0], r.slice(1).map(nombre)]));
      const ligneBase = (r) => { const a = achats.get(r[15]) || [0, 0, 0]; return [r[0], r[3], nombre(r[10]), nombre(r[11]), a[0], a[1], a[2]].join('|'); };
      let base = abc.map(ligneBase);
      if (c.tri === 'ACHATS') {
        /* tri du serveur : quantite achetee decroissante, puis libelle */
        base = abc.map((r) => ({ l: ligneBase(r), qte: (achats.get(r[15]) || [0, 0, 0])[1], lib: r[2] }))
          .sort((x, y) => (y.qte - x.qte) || (x.lib < y.lib ? -1 : x.lib > y.lib ? 1 : 0)).map((x) => x.l);
      }
      const deGrille = (l) => [l[0], l[1], nombre(l[2]), nombre(l[3]), nombre(l[5]), nombre(l[6]), nombre(l[7])].join('|');
      suivi.vider();
      let t0 = Date.now();
      await vues.cliquer(p, ECRAN + ' #rechercher');
      await C.attendreGrille(p, GRILLE, 180000);
      const affichage = Date.now() - t0;
      const g1 = await C.lireGrille(p, GRILLE, CHAMPS);
      const e1 = g1.lignes.map(deGrille), b1 = base.slice(0, 50);
      const d1 = e1.findIndex((l, i) => l !== b1[i]);
      ok(`${c.nom} : page 1 = ancienne procédure et achats de la période (ancienne définition), ligne par ligne`, e1.length === b1.length && d1 < 0,
        d1 >= 0 ? `ligne ${d1 + 1} : écran ${e1[d1]} / base ${b1[d1]}` : e1.length + ' lignes');
      ok(`${c.nom} : total = nombre de produits (${base.length})`, g1.total === base.length, g1.total);
      if (c.tri === 'ACHATS') {
        const qa = e1.map((l) => Number(l.split('|')[5]));
        ok(`${c.nom} : quantités achetées décroissantes`, qa.every((x, i) => i === 0 || x <= qa[i - 1]), qa.slice(0, 8).join(' '));
      }
      ok(`${c.nom} : UG, quantités et fréquences jamais négatives`, g1.lignes.every((l) => nombre(l[5]) >= 0 && nombre(l[6]) >= 0 && nombre(l[7]) >= 0), '');
      let suivante = 0;
      if (base.length > 50) {
        t0 = Date.now();
        await C.pageSuivante(p, GRILLE);
        await p.waitForFunction((r) => { const s = Ext.ComponentQuery.query(r)[0].getStore(); return s.currentPage === 2 && !s.isLoading(); }, GRILLE, { timeout: 180000 });
        await C.attendreGrille(p, GRILLE, 180000);
        suivante = Date.now() - t0;
        const e2 = (await C.lireGrille(p, GRILLE, CHAMPS)).lignes.map(deGrille), b2 = base.slice(50, 100);
        const d2 = e2.findIndex((l, i) => l !== b2[i]);
        ok(`${c.nom} : page 2 = lignes 51 à ${50 + b2.length} de la base`, e2.length === b2.length && d2 < 0, d2 >= 0 ? `ligne ${d2 + 51} : écran ${e2[d2]} / base ${b2[d2]}` : '');
      }
      /* impression detaillee */
      suivi.vider();
      t0 = Date.now();
      await C.ouvrirMenuBouton(p, ECRAN + ' #imprimer');
      await vues.cliquer(p, 'menuitem[itemId=imprimerDetaillee]');
      const rd = await suivi.attendre(/\/feuille-match\/print\?/, 240000);
      const detaillee = Date.now() - t0;
      const td = rd ? C.textePdf(C.contenu(rd)) : '';
      const jd = C.compact(td);
      const absD = base.map((l) => l.split('|')[0]).filter((x) => x && !jd.includes(x.trim().slice(0, C.LARGEUR_CIP_PDF)));
      ok(`${c.nom} : impression détaillée reçue, chaque CIP y figure`, rd && td.length > 0 && absD.length === 0, absD.length + ' absent(s) : ' + absD.slice(0, 5).join(', '));
      for (const pg of p.context().pages().filter((x) => x !== p)) { await pg.close(); }
      /* impression simple (CIP13 = EAN s'il existe, sinon CIP) */
      suivi.vider();
      t0 = Date.now();
      await C.ouvrirMenuBouton(p, ECRAN + ' #imprimer');
      await vues.cliquer(p, 'menuitem[itemId=imprimerSimple]');
      const rs = await suivi.attendre(/\/feuille-match\/simple\/pdf\?/, 240000);
      const simple = Date.now() - t0;
      const ts = rs ? C.textePdf(C.contenu(rs)) : '';
      const js = C.compact(ts);
      const absS = abc.map((r) => (r[1] && r[1].trim()) || r[0]).filter((x) => x && !js.includes(x.trim().slice(0, C.LARGEUR_CIP13_PDF)));
      ok(`${c.nom} : impression simple reçue, chaque produit (CIP13) y figure`, rs && ts.length > 0 && absS.length === 0, absS.length + ' absent(s) : ' + absS.slice(0, 5).join(', '));
      for (const pg of p.context().pages().filter((x) => x !== p)) { await pg.close(); }
      ok(`${c.nom} : délais (affichage < ${c.max} ms, page suivante < 1 500 ms, détaillée < 15 000 ms, simple < 5 000 ms)`,
        affichage < c.max && suivante < 1500 && detaillee < 15000 && simple < 5000, `affichage ${affichage} ms, page 2 ${suivante} ms, détaillée ${detaillee} ms, simple ${simple} ms`);
      if (c.grossiste) { await C.choisirFiltre(p, ECRAN, 'grossiste', c.nomGrossiste, false); }
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Déroulement', false, x.stack);
  } finally {
    await b.close();
    C.retirerAnciennes();
    process.exit(C.bilan() ? 0 : 1);
  }
})();
