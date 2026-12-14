/* Lectures SQL sures (outils/lecture-sure.js), client mariadb SIMULE : aucune base n'est touchee.
 *   - une lecture dont la sortie revient vide (code 0) est rejouee, et l'appelant recoit la vraie valeur ;
 *   - une lecture dont la valeur legitime est vide rend '' sans rejeu ;
 *   - une ecriture (ou un lot melant ecriture et lecture) n'est jamais rejouee, et sa requete n'est pas modifiee ;
 *   - apres 8 sorties vides, une erreur explicite remonte (jamais '' en silence) ;
 *   - le reconnaisseur de lectures ne se laisse pas tromper par un « ; » ou un mot cle dans une chaine ou un commentaire.
 * Lancement seul : node src/test/e2e/outils/test-lecture-sure-simulee.js
 */
const L = require('./lecture-sure');

const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); };

/* faux client : rend `valeur` suivie du temoin s'il est demande, sauf pour les `vides` premiers appels (sortie vide) */
function client(valeur, vides) {
  const appels = [];
  const f = (fichier, args, options) => {
    const sql = args.includes('-e') ? args[args.indexOf('-e') + 1] : String((options || {}).input || '');
    appels.push(sql);
    if (appels.length <= vides) { return ''; }
    const t = /SELECT '(#FIN-LECTURE[^']*#)'$/.exec(sql);
    return valeur + (t ? t[1] + '\r\n' : '');
  };
  return { f: L.envelopper(f), appels };
}
const lire = (c, sql, opts) => c.f('mariadb', ['--defaults-extra-file=x', 'base', '-sN', '-e', sql], Object.assign({ encoding: 'utf8' }, opts || {}));

let c = client('12|3|NULL\r\n', 2);
ok('Sortie vide deux fois puis bonne : la vraie valeur est rendue', lire(c, "SELECT CONCAT(a, '|', b) FROM t") === '12|3|NULL\r\n' && c.appels.length === 3,
  c.appels.length + ' appel(s)');

c = client('', 0);
ok('Valeur legitime vide : rendue vide, sans rejeu', lire(c, 'SELECT x FROM t WHERE 0') === '' && c.appels.length === 1, c.appels.length + ' appel(s)');

c = client('', 0);
lire(c, "UPDATE t_famille_stock SET int_NUMBER = 5 WHERE id = 'a'");
ok('Ecriture : requete intacte, un seul appel', c.appels.length === 1 && !c.appels[0].includes(L.TEMOIN), JSON.stringify(c.appels));

c = client('', 5);
lire(c, "INSERT INTO t VALUES (1); SELECT LAST_INSERT_ID()");
ok('Lot ecriture + lecture : jamais rejoue', c.appels.length === 1 && !c.appels[0].includes(L.TEMOIN), c.appels.length + ' appel(s)');

c = client('x\r\n', 99);
let erreur = null;
try { lire(c, 'SELECT 1'); } catch (e) { erreur = e; }
ok('Huit sorties vides : erreur explicite, jamais une valeur vide en silence', erreur && /sans temoin de fin apres 8 essais/.test(erreur.message) && c.appels.length === 8,
  c.appels.length + ' appel(s) ; ' + (erreur ? erreur.message.slice(0, 80) : 'aucune erreur'));

c = client('stdin\r\n', 1);
const r = c.f('mariadb', ['--defaults-extra-file=x', 'base', '-sN'], { encoding: 'utf8', input: 'SELECT 1;\n' });
ok('Lecture par l\'entree standard : temoin ajoute, rejouee', r === 'stdin\r\n' && c.appels.length === 2 && /SELECT '#FIN-LECTURE[^']*#'$/.test(c.appels[1]), JSON.stringify(c.appels));

/* Codex 13/12, point 2 : une donnee egale au texte « #FIN-LECTURE# » ne doit ni disparaitre ni passer pour le temoin */
c = client('#FIN-LECTURE#\r\n', 0);
const donnee = lire(c, "SELECT '#FIN-LECTURE#'");
ok('Donnee egale au texte du temoin : rendue telle quelle', donnee === '#FIN-LECTURE#\r\n', JSON.stringify(donnee));
c = client('#FIN-LECTURE#\r\n', 99);
let e2 = null;
const f2 = L.envelopper(() => '#FIN-LECTURE#\r\n');   /* sortie tronquee qui finit par la donnee, sans le vrai temoin */
try { f2('mariadb', ['base', '-sN', '-e', "SELECT '#FIN-LECTURE#'"], { encoding: 'utf8' }); } catch (e) { e2 = e; }
ok('Sortie sans le vrai temoin mais finissant par la donnee « #FIN-LECTURE# » : refusee', !!e2, e2 ? 'erreur' : 'acceptee');

c = client('buf\r\n', 1);
const b = c.f('mariadb', ['base', '-sN', '-e', 'SELECT 1'], {});
ok('Sortie en Buffer (sans encodage) : Buffer d\'origine rendu', Buffer.isBuffer(b) ? b.toString() === 'buf\r\n' : b === 'buf\r\n', JSON.stringify(String(b)));

c = client('v\r\n', 0);
lire(c, 'SELECT 1', {});
c.f('mariadb', ['base', '-E', '-e', 'SELECT 1'], { encoding: 'utf8' });
ok('Format vertical (-E) : requete intacte', !c.appels[1].includes(L.TEMOIN), JSON.stringify(c.appels[1]));

/* sortie : en-tete du temoin present (sans -N) */
ok('Sortie avec en-tete du temoin : retire', L.sansTemoin('c\r\na\r\n' + L.TEMOIN + '\r\n' + L.TEMOIN + '\r\n') === 'c\r\na\r\n');
ok('Sortie sans temoin : refusee', L.sansTemoin('a\r\n') === null && L.sansTemoin('') === null);
ok('Temoin colle a une valeur (pas en debut de ligne) : refuse', L.sansTemoin('xx' + L.TEMOIN + '\r\n') === null);

const lectures = ["SELECT 'a;b' FROM t", "SET @x = 1; SELECT @x", "WITH c AS (SELECT 1) SELECT * FROM c", "SHOW TABLES", "(SELECT 1) UNION (SELECT 2)",
  "SELECT 1 -- ; DELETE FROM t", "/* UPDATE */ SELECT 2;", "SELECT 'it''s; DELETE'", 'DESC t_famille', "SELECT x FROM t FOR UPDATE"];
const ecritures = ["SELECT 1; DELETE FROM t", "UPDATE t SET a = 1", "INSERT INTO t SELECT * FROM u", "SELECT 1 INTO OUTFILE '/tmp/x'", "CREATE TEMPORARY TABLE z AS SELECT 1",
  "SET @x = 1", "CALL proc()", "SELECT 'a", "SELECT NEXTVAL(s)", "REPLACE INTO t VALUES (1)", "SELECT 1;\nDROP TABLE t", "DELETE FROM t WHERE x = 'SELECT'",
  /* Codex 13/12, point 1 */
  "SELECT 1; /*M! UPDATE t SET n=n+1 */", "SELECT GET_LOCK('test',0)", "SET GLOBAL max_connections=100; SELECT 1", "SELECT 1 INTO/**/OUTFILE 'x'",
  "SELECT NEXT VALUE FOR seq", "SELECT 1 /*! , 2 */", "SELECT RELEASE_LOCK('x')", "SET PERSIST x = 1; SELECT 1", "SELECT 1 INTO @v"];
lectures.push("SELECT 'SOURCE; \\G' FROM t", "SELECT `source` FROM t");
const malLues = lectures.filter((s) => !L.estLecture(s)).concat(ecritures.filter((s) => L.estLecture(s)));
ok('Reconnaissance des lectures (' + lectures.length + ' lectures, ' + ecritures.length + ' ecritures ou cas douteux)', malLues.length === 0, malLues.join(' | '));

/* 14/12 : « --unbuffered » est ajoute a tout appel du client (lecture comme ecriture), apres les options --defaults-*,
   une seule fois */
const vus = [];
const espion = L.envelopper((fichier, args) => { vus.push(args); const t = /SELECT '(#FIN-LECTURE[^']*#)'$/.exec(args[args.length - 1]); return t ? t[1] + '\r\n' : ''; });
espion('mariadb', ['--defaults-extra-file=x', 'base', '-sN', '-e', 'SELECT 1'], { encoding: 'utf8' });
espion('mariadb', ['--defaults-file=y', 'base', '-e', "UPDATE t SET a = 1"], { encoding: 'utf8' });
espion('mariadb', ['--defaults-extra-file=x', '--unbuffered', 'base', '-sN', '-e', 'SELECT 1'], { encoding: 'utf8' });
espion('mariadb', ['-n', 'base', '-sN', '-e', 'SELECT 1'], { encoding: 'utf8' });
ok('--unbuffered ajoute apres --defaults-*, en lecture comme en ecriture, jamais en double',
  vus[0][1] === '--unbuffered' && vus[0][0] === '--defaults-extra-file=x' && vus[1][1] === '--unbuffered'
  && vus[2].filter((a) => a === '--unbuffered').length === 1 && !vus[3].includes('--unbuffered'), JSON.stringify(vus.map((a) => a.slice(0, 3))));

console.log('\n' + res.filter(Boolean).length + '/' + res.length + (res.every(Boolean) ? ' OK' : ' — échec'));
process.exitCode = res.every(Boolean) ? 0 : 1;
