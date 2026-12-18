/* CREATION D'INVENTAIRE : NOMBRE ANNONCE = LIGNES CREEES, MEME POUR UN IDENTIFIANT ENVOYE TEL QUEL PAR LE CLIENT.
 *
 * Contre-verification du 18/12 (creation d'inventaire acceleree, InventaireServiceImpl.create) : les fiches de stock
 * sont lues par lots puis retrouvees par identifiant dans une table Java. La comparaison SQL (collation utf8_general_ci,
 * espaces finales ignorees, casse ignoree) peut retrouver une fiche que la table Java, exacte, ne retrouve pas :
 * l'inventaire etait alors annonce avec une ligne, et cree vide.
 *
 * Parcours : connexion par l'ecran, puis appel de l'API des previsions (api/v1/analyse-commande/previsions/inventaire,
 * produits coches envoyes par le client) avec l'identifiant d'un produit suivi d'une espace. Aucun ecran ne fabrique un
 * tel identifiant : le test passe donc par l'API, avec la session de l'ecran.
 * Controles : nombre annonce = nombre de lignes en base ; la ligne porte le produit, sa fiche et son stock ; pas
 * d'en-tete sans ligne. Nettoyage : inventaire au nom ZZE2E cree par le test.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const lignesQ = (s) => q(s).split('\n').filter(Boolean).map((x) => x.split('\t'));
/* nom propre au lancement : seul l'inventaire cree par ce lancement est retire */
const NOM = `ZZE2E identifiant 1712 ${process.pid}-${Date.now()}`;
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${USER}'`);
const inventaires = () => lignesQ(`SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE str_NAME = '${NOM}' AND lg_USER_ID = '${USER}'`).map((x) => x[0]);
let crees = [];
function nettoyer() {
  for (const id of crees) {
    q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${id}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${id}'`);
  }
}

(async () => {
  let b;
  try {
    /* produit actif avec une seule fiche active a l'emplacement, stock superieur a 1 */
    const [produit] = lignesQ(`SELECT s.lg_FAMILLE_ID, s.lg_FAMILLE_STOCK_ID, s.int_NUMBER_AVAILABLE FROM t_famille_stock s
      JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND f.str_STATUT = 'enable'
      WHERE s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 1
      AND (SELECT COUNT(*) FROM t_famille_stock t WHERE t.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND t.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID AND t.str_STATUT = 'enable') = 1
      ORDER BY s.lg_FAMILLE_ID LIMIT 1`);
    ok('Jeu d\'essai : un produit à une seule fiche active', !!produit, JSON.stringify(produit));
    if (!produit) { throw new Error('jeu d\'essai introuvable'); }
    const totalAvant = q('SELECT (SELECT COUNT(*) FROM t_inventaire), (SELECT COUNT(*) FROM t_inventaire_famille)').split('\t').map(Number);

    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const reponse = await p.evaluate(async ([id, nom]) => {
      const r = await fetch('../api/v1/analyse-commande/previsions/inventaire', { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [id + ' '], nom }) });
      return { statut: r.status, corps: await r.text() };
    }, [produit[0], NOM]);
    const json = (() => { try { return JSON.parse(reponse.corps); } catch (e) { return {}; } })();
    crees = inventaires();
    const lignes = crees.length ? lignesQ(`SELECT lg_FAMILLE_ID, lg_FAMILLE_STOCK_ID, int_NUMBER, int_NUMBER_INIT FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN ('${crees.join("','")}')`) : [];
    const totalApres = q('SELECT (SELECT COUNT(*) FROM t_inventaire), (SELECT COUNT(*) FROM t_inventaire_famille)').split('\t').map(Number);
    ok('Réponse : inventaire annoncé avec une ligne', reponse.statut === 200 && json.count === 1, reponse.corps.slice(0, 200));
    ok('Nombre annoncé = lignes créées en base, aucun en-tête vide', crees.length === 1 && lignes.length === json.count, JSON.stringify({ count: json.count, inventaires: crees.length, lignes: lignes.length }));
    ok('La ligne porte le produit, sa fiche et son stock', lignes.length === 1 && lignes[0][0] === produit[0] && lignes[0][1] === produit[1] && lignes[0][2] === produit[2] && lignes[0][3] === produit[2], JSON.stringify(lignes));
    ok('Bilan : un inventaire et une ligne de plus (compteurs des deux tables)', totalApres[0] - totalAvant[0] === crees.length && totalApres[1] - totalAvant[1] === lignes.length && crees.length === 1 && lignes.length === 1,
      JSON.stringify({ totalAvant, totalApres }));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack || e.message);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    try { if (!crees.length) { crees = inventaires(); } nettoyer(); } catch (e) { console.log('nettoyage : ' + e.message); }
    const restes = crees.length ? q(`SELECT (SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID IN ('${crees.join("','")}')) + (SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN ('${crees.join("','")}'))`) : '0';
    ok('Nettoyage : inventaire ZZE2E du lancement retiré, sans ligne restante', restes === '0', restes);
    const echecs = res.filter((x) => !x.c).length;
    console.log(`\n${res.length - echecs}/${res.length} controles reussis`);
    process.exit(echecs ? 1 : 0);
  }
})();
