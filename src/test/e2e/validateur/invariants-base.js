/* VALIDATEUR DE PRODUCTION : INVARIANTS DE LA BASE (lecture seule, aucune ecriture).
 *
 * « Est-ce que les mouvements de destockage decrementent le stock, est-ce que les mouvements de stockage l'incrementent ? »
 * La reponse est lue dans TOUTE l'activite de la periode (ventes des caisses, receptions, retours, perimes, ajustements,
 * deconditionnements), pas seulement dans un cas d'essai.
 *
 * PORTEE :
 *   campagne   (defaut) : mouvements et ventes crees depuis VALIDATEUR_DEBUT (debut de la campagne, pose par
 *                         lancer-validateur.js) : l'activite jouee par la campagne et par la simulation d'officine ;
 *   historique          : les JOURS derniers jours (defaut 60) de la base, toute l'activite reelle de l'officine.
 *
 * Regles (sens releve dans typemvtproduit et verifie sur capitale le 06/12, 60 jours, 92 554 mouvements) :
 *   stockage  (le stock monte de |qteMvt|)  : 01 entree en stock, 03 annulation de vente, 05 deconditionnement positif,
 *                                             08 ajustement positif, 14 annulation de vente depot ;
 *   destockage (le stock baisse de |qteMvt|) : 02 vente, 06 deconditionnement negatif, 07 ajustement negatif,
 *                                             09 retour fournisseur, 11 retire perime, 12 vente depot ;
 *   Vente (02, 12) avec deconditionnement automatique (mouvement 05 du meme produit dans les 3 s) : deux ecritures
 *   coexistent en base, toutes deux justes pour le stock : fin = debut - |quantite| (debut releve apres l'ouverture de
 *   la boite, 82 cas sur capitale) ou fin = debut + details ouverts - |quantite| (debut releve avant, 602 cas) ;
 *   04 inventaire, 10 creation, 13 retour depot : sens non fixe par le type, non juges ici.
 *   Chaine : pour un produit et un emplacement, le stock de debut d'un mouvement = le stock de fin du precedent
 *            (mouvements a la meme seconde exclus : leur ordre n'est pas connu).
 *   Ventes closes : une seule transaction de caisse ; son montant = prix de la vente = somme des lignes ; chaque ligne
 *            vendue a son mouvement de stock 02 de la meme quantite.
 *   Stock jamais negatif dans t_famille_stock.
 * Chaque ecart est donne avec ses exemples (identifiants techniques et quantites ; aucune donnee nominative).
 */
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const DB = ENV_E2E.BASE;
const PORTEE = process.env.PORTEE || 'campagne';
const JOURS = Number(process.env.JOURS || 60);
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN'],
  { input: s, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).replace(/\r/g, '').trim();

/* articles : mouvements NEUFS d'un test, sur ses propres articles (ARTICLES = identifiants separes par des virgules,
   depuis DEBUT), relus avant qu'il ne les retire ; TYPES_ATTENDUS : chaque sens que le test a joue doit y figurer
   (demande du 06/12 : laisser l'historique, confirmer les sens sur des donnees nouvelles) */
const ARTICLES = (process.env.ARTICLES || '').split(',').map((x) => x.trim()).filter((x) => /^[\w.-]+$/.test(x));
const DEBUT = PORTEE === 'campagne' ? (process.env.VALIDATEUR_DEBUT || '') : PORTEE === 'articles' ? (process.env.DEBUT || '') : q('SELECT NOW() - INTERVAL ' + JOURS + ' DAY');
if (!DEBUT || (PORTEE === 'articles' && !ARTICLES.length)) { console.log('FAIL  ' + (PORTEE === 'articles' ? 'DEBUT ou ARTICLES absent' : 'VALIDATEUR_DEBUT absent : lancer par lancer-validateur.js, ou PORTEE=historique')); console.log('\n0/1'); process.exit(1); }
const SUR_ARTICLES = PORTEE === 'articles' ? ' AND h.lg_FAMILLE_ID IN (' + ARTICLES.map((x) => "'" + x + "'").join(',') + ')' : '';

const res = [];
/* « nombre	exemples » ; GROUP_CONCAT vide : exemples '' */
const paire = (s) => { const t = q(s).split('	'); return [t[0], t[1] || '']; };
function ok(n, c, d) { res.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 900) + ']' : '')); }

/* 15 (UG rattrapees) : quantite signee, negative a l'annulation, jugee a part ; fusion de produits : 17 et 19 entrent,
   16 et 18 sortent, quantite toujours positive */
const HAUSSE = ['01', '03', '05', '08', '14', '17', '19'];
const BAISSE = ['02', '06', '07', '09', '11', '12', '16', '18'];
const liste = (t) => t.map((x) => "'" + x + "'").join(',');
const fen = "h.createdAt >= '" + DEBUT + "'" + SUR_ARTICLES;

console.log('Base ' + DB + ', portee ' + PORTEE + ', depuis ' + DEBUT);
const parType = q('SELECT h.typeMvt, COUNT(*) FROM hmvtproduit h WHERE ' + fen + ' GROUP BY h.typeMvt ORDER BY h.typeMvt').split('\n').filter(Boolean)
  .map((l) => l.split('\t').join('=')).join(' ');
console.log('Mouvements de la periode par type : ' + (parType || 'aucun'));
ok('La periode contient des mouvements de stock a juger', parType !== '', parType);
const ATTENDUS = (process.env.TYPES_ATTENDUS || '').split(',').map((x) => x.trim()).filter(Boolean);
if (ATTENDUS.length) {
  const presents = parType.split(' ').map((x) => x.split('=')[0]);
  const manquants = ATTENDUS.filter((t) => !presents.includes(t));
  ok('Tous les sens joues par le test sont en base (' + ATTENDUS.join(', ') + ')', !manquants.length, manquants.length ? 'absents : ' + manquants.join(', ') : parType);
}

/* 1. sens de chaque type */
for (const [nom, types, signe] of [['stockage', HAUSSE, '+'], ['destockage', BAISSE, '-']]) {
  for (const ty of types) {
    const n = Number(q('SELECT COUNT(*) FROM hmvtproduit h WHERE ' + fen + " AND h.typeMvt = '" + ty + "'"));
    if (!n) { continue; }
    const decond = "(SELECT SUM(ABS(y.qteMvt)) FROM hmvtproduit y WHERE y.lg_FAMILLE_ID = h.lg_FAMILLE_ID AND y.typeMvt = '05'"
      + ' AND y.createdAt BETWEEN h.createdAt - INTERVAL 3 SECOND AND h.createdAt + INTERVAL 3 SECOND)';
    const exception = (ty === '02' || ty === '12') ? ' AND NOT (h.qteFinale = h.qteDebut + IFNULL(' + decond + ', -999999) - ABS(h.qteMvt))' : '';
    const ko = paire("SELECT COUNT(*), IFNULL(GROUP_CONCAT(x SEPARATOR ' ; '), '') FROM (SELECT CONCAT(h.uuid, ' produit ', h.lg_FAMILLE_ID, ' debut ', h.qteDebut, ' mvt ', h.qteMvt,"
      + " ' fin ', h.qteFinale, ' le ', h.createdAt) x FROM hmvtproduit h WHERE " + fen + " AND h.typeMvt = '" + ty + "'"
      + ' AND h.qteFinale <> h.qteDebut ' + signe + ' ABS(h.qteMvt)' + exception + ' ORDER BY h.createdAt DESC LIMIT 1000) z');
    const nbKo = Number(ko[0]);
    const exemples = ko[1] ? ko[1].split(' ; ').slice(0, 5).join(' ; ') : '';
    ok('Sens ' + nom + ' type ' + ty + ' : fin = debut ' + signe + ' |quantite| sur ' + n + ' mouvement(s)', nbKo === 0,
      nbKo ? (nbKo >= 1000 ? '1000 ou plus' : nbKo) + ' en ecart ; exemples ' + exemples : n + ' conformes');
  }
}

{
  const f15 = fen + " AND h.typeMvt = '15'", n15 = Number(q('SELECT COUNT(*) FROM hmvtproduit h WHERE ' + f15));
  if (n15) { const ko15 = q('SELECT COUNT(*) FROM hmvtproduit h WHERE ' + f15 + ' AND h.qteFinale <> h.qteDebut + h.qteMvt'); ok('Sens type 15 (UG rattrapees) : fin = debut + quantite signee sur ' + n15 + ' mouvement(s)', ko15 === '0', ko15 + ' en ecart'); }
}

/* 2. chaine des mouvements d'un meme produit et emplacement */
/* en portee campagne, seuls les produits mouvementes UNIQUEMENT par les postes de la simulation d'officine (comptes
   e2e-c..) : les tests d'ecran forcent le stock de leurs produits par la base (jeu d'essai), ce qui romprait la chaine
   sans defaut du logiciel */
const filtreChaine = PORTEE === 'campagne' ? " AND NOT EXISTS (SELECT 1 FROM hmvtproduit z2 JOIN t_user u2 ON u2.lg_USER_ID = z2.lg_USER_ID WHERE z2.lg_FAMILLE_ID = h.lg_FAMILLE_ID"
  + " AND z2.createdAt >= '" + DEBUT + "' AND u2.str_LOGIN NOT LIKE 'e2e-c%')" : '';
/* createdAt est a la seconde : l'ordre des mouvements d'une meme seconde n'est pas connu. La regle (validateur/chaine.js,
   verifiee par test-chaine.js) cherche, seconde par seconde, un ordre qui forme une chaine continue depuis une fin
   possible de la seconde precedente (retours Codex du 06/12 et du 07/12 : ni depart par uuid, ni mouvement juge seul) */
const lignesChaine = q("SELECT CONCAT_WS('|', h.lg_FAMILLE_ID, h.lg_EMPLACEMENT_ID, DATE_FORMAT(h.createdAt, '%Y-%m-%d %H:%i:%s'), h.typeMvt, h.qteMvt, h.qteDebut, h.qteFinale, h.uuid)"
  + ' FROM hmvtproduit h WHERE ' + fen + filtreChaine).split('\n').filter(Boolean)
  .map((l) => { const [f, e, t, type, qm, debut, fin, id] = l.split('|'); return { f, e, t, type, q: Number(qm), debut: Number(debut), fin: Number(fin), id }; });
const rompues = require('./chaine').ruptures(lignesChaine);
ok('Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (' + lignesChaine.length + ' mouvements)',
  rompues.length === 0, rompues.length ? rompues.length + ' rupture(s) ; exemples ' + rompues.slice(-5).map((r) => r.f + ' le ' + r.t + ' : fin(s) possible(s) '
    + (r.attendu.join('/') || 'premiere seconde') + ' puis ' + r.mouvements.join(', ') + (r.epuisee ? ' (recherche d\'appariement epuisee : rupture non demontree)' : '')).join(' ; ') : 'aucune rupture');

/* 3. ventes closes de la periode */
const vf = "p.str_STATUT = 'is_Closed' AND p.dt_CREATED >= '" + DEBUT + "' AND p.int_PRICE > 0"
  + (PORTEE === 'articles' ? ' AND EXISTS (SELECT 1 FROM t_preenregistrement_detail dd WHERE dd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID AND dd.lg_FAMILLE_ID IN ('
    + ARTICLES.map((x) => "'" + x + "'").join(',') + '))' : '');
const nbVentes = Number(q('SELECT COUNT(*) FROM t_preenregistrement p WHERE ' + vf));
if (nbVentes) {
  const unMvt = paire("SELECT COUNT(*), IFNULL(GROUP_CONCAT(id SEPARATOR ' ; '), '') FROM (SELECT p.lg_PREENREGISTREMENT_ID id FROM t_preenregistrement p WHERE " + vf
    + ' AND (SELECT COUNT(*) FROM mvttransaction m WHERE m.pkey = p.lg_PREENREGISTREMENT_ID) <> 1 LIMIT 200) z');
  ok('Ventes closes (' + nbVentes + ') : une et une seule transaction de caisse chacune', unMvt[0] === '0', unMvt[0] + ' en ecart ' + unMvt[1].slice(0, 300));
  const montant = paire("SELECT COUNT(*), IFNULL(GROUP_CONCAT(x SEPARATOR ' ; '), '') FROM (SELECT CONCAT(p.lg_PREENREGISTREMENT_ID, ' prix ', p.int_PRICE, ' caisse ', m.montant) x"
    + ' FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID WHERE ' + vf + ' AND m.montant <> p.int_PRICE LIMIT 200) z');
  ok('Ventes closes : montant de la transaction de caisse = prix de la vente', montant[0] === '0', montant[0] + ' en ecart ' + montant[1].slice(0, 300));
  const lignes = paire("SELECT COUNT(*), IFNULL(GROUP_CONCAT(x SEPARATOR ' ; '), '') FROM (SELECT CONCAT(p.lg_PREENREGISTREMENT_ID, ' prix ', p.int_PRICE, ' lignes ', s.t) x"
    + ' FROM t_preenregistrement p JOIN (SELECT lg_PREENREGISTREMENT_ID v, SUM(int_PRICE) t FROM t_preenregistrement_detail GROUP BY lg_PREENREGISTREMENT_ID) s'
    + ' ON s.v = p.lg_PREENREGISTREMENT_ID WHERE ' + vf + ' AND s.t <> p.int_PRICE LIMIT 200) z');
  ok('Ventes closes : prix de la vente = somme de ses lignes', lignes[0] === '0', lignes[0] + ' en ecart ' + lignes[1].slice(0, 300));
  const stock = paire("SELECT COUNT(*), IFNULL(GROUP_CONCAT(x SEPARATOR ' ; '), '') FROM (SELECT CONCAT(d.lg_PREENREGISTREMENT_DETAIL_ID, ' qte ', d.int_QUANTITY, ' mvt ', IFNULL(h.qteMvt, 'aucun')) x"
    + ' FROM t_preenregistrement_detail d JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID'
    + " LEFT JOIN hmvtproduit h ON h.lg_PREENREGISTREMENT_DETAIL_ID = d.lg_PREENREGISTREMENT_DETAIL_ID AND h.typeMvt IN ('02', '12')"
    + ' WHERE ' + vf + ' AND (h.uuid IS NULL OR h.qteMvt <> d.int_QUANTITY) LIMIT 200) z');
  ok('Ventes closes : chaque ligne vendue a son mouvement de stock (vente) de la meme quantite', stock[0] === '0', stock[0] + ' en ecart ' + stock[1].slice(0, 300));
  /* regle relevee sur capitale (06/12, 20 072 ventes, comptant, assurance, carnet, aucune exception) : la somme des
     reglements d'une vente = montant paye de sa transaction de caisse */
  const regl = paire("SELECT COUNT(*), IFNULL(GROUP_CONCAT(x SEPARATOR ' ; '), '') FROM (SELECT CONCAT(p.lg_PREENREGISTREMENT_ID, ' reglements ', s.t, ' paye ', m.montantPaye) x"
    + ' FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID'
    + ' JOIN (SELECT vente_id, SUM(montant) t FROM vente_reglement GROUP BY vente_id) s ON s.vente_id = p.lg_PREENREGISTREMENT_ID'
    + ' WHERE ' + vf + ' AND s.t <> m.montantPaye LIMIT 200) z');
  ok('Ventes closes : somme des reglements = montant paye de la transaction de caisse', regl[0] === '0', regl[0] + ' en ecart ' + regl[1].slice(0, 300));
} else {
  console.log('  (aucune vente close dans la periode)');
}

/* 4. stock jamais negatif (etat actuel ; en portee campagne, seulement les produits mouvementes dans la periode) */
const neg = paire("SELECT COUNT(*), IFNULL(GROUP_CONCAT(x SEPARATOR ' ; '), '') FROM (SELECT CONCAT(s.lg_FAMILLE_ID, '@', s.lg_EMPLACEMENT_ID, '=', s.int_NUMBER_AVAILABLE) x"
  + ' FROM t_famille_stock s WHERE s.int_NUMBER_AVAILABLE < 0'
  + (PORTEE !== 'historique' ? ' AND EXISTS (SELECT 1 FROM hmvtproduit h WHERE h.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND ' + fen + ')' : '') + ' LIMIT 200) z');
ok('Aucun stock negatif' + (PORTEE !== 'historique' ? ' parmi les produits mouvementes' : ''), neg[0] === '0', neg[0] + ' ' + neg[1].slice(0, 400));

const ko = res.filter((x) => !x).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
