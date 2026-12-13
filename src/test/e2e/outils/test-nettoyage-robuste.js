/* NETTOYAGE ROBUSTE DU MODULE COMMUN (audits/commun.js, 13/12).
 *   1. Une remise de stock en echec n'arrete plus la boucle : les produits suivants sont remis, et l'echec est affiche.
 *      (Le 13/12, une lecture vide du stock d'origine faisait echouer la premiere remise et laissait les autres produits
 *      au stock d'essai.)
 *   2. Un produit dont l'etat d'origine est illisible n'est pas modifie (client mariadb simule, dans un second processus).
 * Base : copie de travail (outils/poste.js) ; deux produits a stock force puis remis, rien d'autre n'est ecrit.
 * Lancement : node src/test/e2e/outils/test-nettoyage-robuste.js
 */
const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); };

if (process.argv[2] === '--simule') {
  /* faux client : la recherche du produit repond, la lecture du stock d'origine revient sans ligne (valeur vide) */
  const cp = require('child_process');
  const ecritures = [];
  cp.execFileSync = function (fichier, args, options) {
    const sql = (args || []).includes('-e') ? String(args[args.indexOf('-e') + 1]) : String((options || {}).input || '');
    const t = /SELECT '(#FIN-LECTURE[^']*#)'$/.exec(sql);
    const temoin = t ? t[1] + '\r\n' : '';
    if (/^\s*(UPDATE|INSERT|DELETE)/i.test(sql)) { ecritures.push(sql.slice(0, 80)); return ''; }
    if (/CONCAT\(f\.lg_FAMILLE_ID/.test(sql)) { return 'ZZE2E-P1:1500\r\n' + temoin; }
    if (/FROM t_famille_stock/.test(sql)) { return temoin; }
    return '1\r\n' + temoin;
  };
  const A = require('../audits/commun');
  let erreur = null;
  try { A.produit(0, 9); } catch (e) { erreur = e; }
  console.log(JSON.stringify({ erreur: erreur ? erreur.message.slice(0, 120) : null, ecritures, produits: A.etat.produits.length }));
  A.etat.produits.length = 0;
  process.exit(0);
}

process.env.DB_TEST = process.env.DB_TEST || 'laborex_v1_db';
const A = require('../audits/commun');

/* 1. remise independante */
const p1 = A.produit(0, 7);
const p2 = A.produit(1, 7);
const origine1 = p1.origine.slice();
const lire = (p) => A.q("SELECT CONCAT(IFNULL(int_NUMBER_AVAILABLE, 'NULL'), '|', IFNULL(int_NUMBER, 'NULL'), '|', IFNULL(int_UG, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '"
  + p.id + "' AND lg_EMPLACEMENT_ID = '1'");
ok('Precondition : deux produits au stock d\'essai 7', A.stock(p1) === 7 && A.stock(p2) === 7, p1.id + ' / ' + p2.id);
p1.origine = ['valeur_illisible', origine1[1], origine1[2]];   /* la remise de p1 echouera (colonne inconnue) */
console.log('(le controle « Jeu d\'essai retiré » affiche par nettoyer() echoue, c\'est voulu : la remise de p1 a ete rendue impossible)');
A.nettoyer();
ok('Remise de p1 en echec, p2 quand meme remis a son stock d\'origine', lire(p2) === p2.origine.join('|'), lire(p2) + ' attendu ' + p2.origine.join('|'));
/* p1 remis a la main a son vrai stock d'origine */
A.exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + origine1[0] + ", int_NUMBER = " + origine1[1] + ", int_UG = " + origine1[2]
  + " WHERE lg_FAMILLE_ID = '" + p1.id + "' AND lg_EMPLACEMENT_ID = '1'");
ok('p1 remis a la main a son stock d\'origine', lire(p1) === origine1.join('|'), lire(p1));

/* 3. Codex 13/12, point 4 : une remise en echec (ici un parametre) doit faire echouer le controle final de nettoyer() */
A.etat.produits.length = 0;
A.etat.params.push(["ZZE2E_CLE'INVALIDE", 'x']);   /* la remise de ce parametre echouera (apostrophe) */
const koAvant = A.bilan();
A.nettoyer();
const koApres = A.bilan();
ok('Remise d\'un parametre en echec : le controle « Jeu d\'essai retiré » echoue', koApres === koAvant + 1, 'echecs avant ' + koAvant + ', apres ' + koApres);
A.etat.params.length = 0;

/* 4. Codex 13/12, point 4 (anterieur) : un produit force deux fois est remis a son PREMIER etat d'origine */
const p3 = A.produit(2, 7);
const origine3 = p3.origine.join('|');
A.produit(2, 5);
A.nettoyer();
ok('Produit force deux fois : remis a son etat d\'origine, pas a l\'etat intermediaire', lire(p3) === origine3, lire(p3) + ' attendu ' + origine3);
if (lire(p3) !== origine3) {
  const o = origine3.split('|');
  A.exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + o[0] + ", int_NUMBER = " + o[1] + ", int_UG = " + o[2] + " WHERE lg_FAMILLE_ID = '" + p3.id + "' AND lg_EMPLACEMENT_ID = '1'");
}

/* 2. etat d'origine illisible : produit refuse, aucune ecriture */
const r = JSON.parse(require('child_process').spawnSync(process.execPath, [__filename, '--simule'], { encoding: 'utf8' }).stdout.trim().split('\n').pop());
ok('Stock d\'origine illisible : produit refuse, aucune ecriture', r.erreur && /illisible/.test(r.erreur) && r.ecritures.length === 0 && r.produits === 0, JSON.stringify(r));

console.log('\n' + res.filter(Boolean).length + '/' + res.length + (res.every(Boolean) ? ' OK' : ' — échec'));
process.exitCode = res.every(Boolean) ? 0 : 1;
