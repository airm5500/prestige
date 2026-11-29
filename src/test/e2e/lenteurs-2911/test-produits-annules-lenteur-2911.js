/* LENTEURS DU 29/11 : « Produits vendus annulés » (GESTION DU STOCK › Annulés en inventaire).
 *
 * Avant : la periode etait ecrite DATE(p.dt_CREATED) BETWEEN et MariaDB partait des 4 millions de lignes de vente
 * d'appaul ; chaque page faisait deux fois la requete (nombre, puis page) : 3,2 + 3,3 s pour un mois. Apres : ventes
 * de la periode lues d'abord par leur date, une seule lecture pour le nombre, la page et l'edition ; pages suivantes
 * et edition reprennent cette lecture.
 *
 * Vrai chemin : menu du volet, Du / Au tapes, « Rechercher », boutons de page suivante, caissier choisi dans la liste,
 * « Imprimer ». Cas varies : un jour, un mois, un an (periodes finissant a la derniere annulation), un mois pour un
 * caissier, une periode sans annulation.
 *
 * Controles, pour chaque cas :
 *  - rapprochement : chaque ligne affichee (pages 1 a 4) est une ligne de la base calculee avec l'ANCIENNE requete
 *    (DATE() BETWEEN) : CIP, quantite, nombre de fois, prix d'achat, prix de vente, caissier ; total affiche = nombre de
 *    lignes de l'ancienne requete ; le PDF contient chaque CIP de la base ;
 *  - coherence : aucune ligne en double d'une page a l'autre ; produits par ordre alphabetique ; quantites > 0 ;
 *    somme des quantites des pages <= somme de la base ;
 *  - delai : clic « Rechercher » -> grille < 1,5 s (un an : 3 s) ; page suivante < 500 ms ; PDF < 5 s.
 * Lecture seule.
 *
 * Lancement : BASE=http://localhost:11090/prestige DB_TEST=appaul E2E_BASE_LIBRE=1 node src/test/e2e/lenteurs-2911/test-produits-annules-lenteur-2911.js
 */
const { chromium } = require('playwright-core');
const C = require('./commun');
const { ok, q, lignes, fr, decaler, nombre, vues } = C;

const ECRAN = 'venteproduitannules';
const GRILLE = 'venteproduitannules gridpanel';
const REPORTS = process.env.E2E_REPORTS || 'D:/CONF/LABOREX/REPORTS';
const modeleAbsent = !['jasper', 'jrxml'].some((x) => require('fs').existsSync(REPORTS + '/article_inventaire.' + x));
const CHAMPS = ['cip', 'quantity', 'numberOfTime', 'prixAchat', 'prixUni', 'abrName', 'produitName'];

/* ancienne requete (avant le 29/11), filtre caissier compris */
function ancienne(du, au, userId) {
  return lignes("SELECT f.int_CIP, SUM(d.int_QUANTITY), COUNT(f.lg_FAMILLE_ID), f.int_PAF, f.int_PRICE, CONCAT(LEFT(u.str_FIRST_NAME, 1), '.', u.str_LAST_NAME), f.str_NAME"
    + " FROM t_preenregistrement_detail d JOIN t_preenregistrement p ON d.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID JOIN t_user u ON u.lg_USER_ID=p.lg_USER_ID"
    + ` WHERE p.str_STATUT='is_Closed' AND p.b_IS_CANCEL=1 AND DATE(p.dt_CREATED) BETWEEN '${du}' AND '${au}' AND f.str_STATUT='enable'`
    + (userId ? ` AND p.lg_USER_ID='${userId}'` : '') + ' GROUP BY f.lg_FAMILLE_ID, u.lg_USER_ID ORDER BY f.str_NAME');
}
const cle = (l) => [l[0], nombre(l[1]), nombre(l[2]), nombre(l[3]), nombre(l[4]), l[5]].join('|');

(async () => {
  const derniere = q("SELECT DATE(MAX(dt_CREATED)) FROM t_preenregistrement WHERE b_IS_CANCEL=1 AND str_STATUT='is_Closed' AND dt_CREATED <= NOW() AND dt_CREATED >= DATE_SUB(NOW(), INTERVAL 2 YEAR)");
  const caissier = lignes("SELECT p.lg_USER_ID, u.str_FIRST_NAME, u.str_LAST_NAME FROM t_preenregistrement p JOIN t_user u ON u.lg_USER_ID=p.lg_USER_ID"
    + ` WHERE p.b_IS_CANCEL=1 AND p.str_STATUT='is_Closed' AND p.dt_CREATED >= DATE_SUB('${derniere}', INTERVAL 30 DAY) AND p.lg_USER_ID REGEXP '^[1-9][0-9]*$'`
    + ' GROUP BY p.lg_USER_ID ORDER BY COUNT(*) DESC LIMIT 1')[0] || [];
  const CAS = [
    { nom: 'un jour', du: derniere, au: derniere, max: 1500 },
    { nom: 'un mois', du: decaler(derniere, -30), au: derniere, max: 1500 },
    { nom: 'un an', du: decaler(derniere, -364), au: derniere, max: 3000 },
    { nom: 'un mois, caissier ' + caissier[1] + ' ' + caissier[2], du: decaler(derniere, -30), au: derniere, max: 1500, user: caissier },
    { nom: 'période sans annulation', du: '1990-01-01', au: '1990-01-31', max: 1500 }
  ];
  ok(`Précondition : annulations jusqu'au ${derniere}, caissier d'essai ${caissier.slice(1).join(' ')}`, /^\d{4}-/.test(derniere) && caissier.length === 3);
  const { b, p, erreurs, suivi } = await C.demarrer(chromium);
  try {
    await C.ouvrir(p, ECRAN);
    await C.attendreGrille(p, GRILLE, 180000);
    for (const c of CAS) {
      await vues.saisir(p, ECRAN + ' #dtStart', fr(c.du));
      await vues.saisir(p, ECRAN + ' #dtEnd', fr(c.au));
      const base = ancienne(c.du, c.au, c.user && c.user[0]);
      const ensemble = new Map();
      base.forEach((l) => ensemble.set(cle(l), (ensemble.get(cle(l)) || 0) + 1));
      suivi.vider();
      let t0 = Date.now();
      if (c.user) {
        /* le choix du caissier relance la recherche, comme a l'ecran */
        await vues.choisir(p, ECRAN + ' #user', c.user[1]);
      } else {
        await vues.cliquer(p, ECRAN + ' #rechercher');
      }
      await p.waitForTimeout(100);
      await C.attendreGrille(p, GRILLE, 180000);
      const affichage = Date.now() - t0;
      const g = await C.lireGrille(p, GRILLE, CHAMPS);
      ok(`${c.nom} : total affiché = lignes de l'ancienne requête (${base.length})`, g.total === base.length, g.total);
      const vues_ = g.lignes.slice();
      let suivante = 0;
      ok(`${c.nom} : « Rechercher » affiche la page 1`, g.page === 1, g.page);
      for (let page = 2; page <= 4 && (page - 1) * 17 < base.length; page++) {
        const avant = (await C.lireGrille(p, GRILLE, [])).page;
        t0 = Date.now();
        await C.pageSuivante(p, GRILLE);
        await p.waitForFunction(([r, n]) => { const s = Ext.ComponentQuery.query(r)[0].getStore(); return s.currentPage === n && !s.isLoading(); }, [GRILLE, avant + 1], { timeout: 180000 });
        await C.attendreGrille(p, GRILLE, 180000);
        suivante = Math.max(suivante, Date.now() - t0);
        vues_.push(...(await C.lireGrille(p, GRILLE, CHAMPS)).lignes);
      }
      const reste = new Map(ensemble);
      const intrus = [];
      vues_.forEach((l) => { const k = cle(l); if (!reste.get(k)) { intrus.push(k); } else { reste.set(k, reste.get(k) - 1); } });
      ok(`${c.nom} : chaque ligne affichée (${vues_.length}, pages 1 à ${Math.ceil(vues_.length / 17) || 1}) est une ligne de l'ancienne requête, sans doublon`,
        intrus.length === 0 && vues_.length === Math.min(base.length, 68), intrus.slice(0, 3).join(' ; ') + ' ' + vues_.length);
      const noms = vues_.map((l) => l[6]);
      ok(`${c.nom} : produits par ordre alphabétique, quantités > 0`, noms.every((n, i) => i === 0 || base.length === 0 || n >= noms[i - 1] || n.localeCompare(noms[i - 1]) >= 0) && vues_.every((l) => nombre(l[1]) > 0), '');
      /* Imprimer */
      let pdf = 0;
      if (base.length) {
        suivi.vider();
        t0 = Date.now();
        await vues.cliquer(p, ECRAN + ' #imprimer');
        /* la servlet ecrit le PDF puis l'onglet s'ouvre sur le fichier (data/reports/pdf) */
        const rp = await suivi.attendre(/\/data\/reports\/pdf\/.*\.pdf/, 240000);
        pdf = Date.now() - t0;
        /* sans modele, l'onglet n'a rien a montrer : le delai est celui de la reponse de la servlet */
        /* (la reponse de l'onglet arrive juste apres celle de la servlet, qui y renvoie) */
        if (modeleAbsent && rp && rp.fin) { pdf = rp.fin - t0; }
        const contenu = rp ? C.contenu(rp) : null;
        const texte = contenu && contenu.slice(0, 4).toString() === '%PDF' ? C.textePdf(contenu) : '';
        const jetons = C.compact(texte);
        const absents = [...new Set(base.map((l) => l[0]))].filter((x) => x && !jetons.includes(x.trim()));
        if (!texte && modeleAbsent) {
          /* modele de l'etat absent du dossier REPORTS du poste : l'edition echoue avant comme apres, rien a comparer */
          console.log(`SAUTÉ  ${c.nom} : PDF non vérifiable, modèle article_inventaire absent de ${REPORTS} (délai de la servlet mesuré)`);
        } else {
          ok(`${c.nom} : PDF reçu, chaque CIP de la base y figure`, texte.length > 0 && absents.length === 0, absents.length + ' absent(s) : ' + absents.slice(0, 5).join(', '));
        }
        for (const pg of p.context().pages().filter((x) => x !== p)) { await pg.close(); }
      }
      ok(`${c.nom} : délais (affichage < ${c.max} ms, page suivante < 500 ms, PDF < 5 000 ms)`, affichage < c.max && suivante < 500 && pdf < 5000,
        `affichage ${affichage} ms, page suivante ${suivante} ms, PDF ${pdf} ms`);
      if (c.user) { await p.evaluate(() => Ext.ComponentQuery.query('venteproduitannules #user')[0].clearValue()); }
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Déroulement', false, x.stack);
  } finally {
    await b.close();
    process.exit(C.bilan() ? 0 : 1);
  }
})();
