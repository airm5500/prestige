# Contre-vérification du commit `7aa9e902e`

## 1. Sortie du client MariaDB

Gravité — aucune anomalie observée dans les cas comparés. Le client a confirmé `SELECT DATABASE()` → `laborex_v1_db`. La comparaison a utilisé `spawnSync('mariadb', …)` sur Windows, avec puis sans `--unbuffered`, le fichier d’options habituel en tête et `--default-character-set=utf8mb4`. Les deux appels de chaque paire sont sortis avec le code 0 et des sorties standard et d’erreur identiques octet pour octet.

| Arguments et entrée | Sortie hexadécimale commune |
| --- | --- |
| `-sN -e`, `SELECT CONCAT('a',CHAR(9),'b',CHAR(10),'c') AS v` | `615c74625c6e630d0a` |
| `-s -e`, même SQL | `615c74625c6e630d0a` |
| `-sN --raw -e`, même SQL | `6109620d0a630d0a` |
| `-sN`, même SQL passé sur stdin comme chaîne | `615c74625c6e630d0a` |
| `-sN`, même SQL passé sur stdin comme Buffer | `615c74625c6e630d0a` |
| `-sN -e "SELECT 1 WHERE 0"` | Vide |
| `-sN -e "SET @codex_probe=42; SELECT @codex_probe"` | `34320d0a` |

Le dernier cas modifie une variable de session. Pour un lot contenant une écriture en base, le test simulé confirme que le SQL reste intact et que le client est appelé une fois. La sortie réelle d’un tel lot reste non vérifiée en raison de l’interdiction d’écrire en base.

## 2. Placement et arguments

Gravité — faible pour `-n` utilisé comme valeur. Défaut confirmé par une assertion en échec. L’option est omise alors que le commit vise à l’ajouter à chaque appel enveloppé. Une perte de sortie dans ce cas reste suspectée.

Commande de contrôle exécutée via `node -`. Le faux client de `envelopper((...a) => a)` restitue les arguments reçus.

```text
["--defaults-file=a",7] => ["--defaults-file=a","--unbuffered",7]
["--defaults-extra-file=b",null] => ["--defaults-extra-file=b","--unbuffered",null]
["-sN",{}] => ["--unbuffered","-sN",{}]
["--no-defaults","-sN"] => ["--no-defaults","--unbuffered","-sN"]
sans tableau ["mariadb",{"input":"SELECT 1"}]
["--prompt","-n","-sN"] => ["--prompt","-n","-sN"]
FAIL valeur de --prompt
```

Le faux client confirme la conservation des valeurs non textuelles testées et la transmission directe de la surcharge sans tableau. La commande réelle avec `--prompt -n -sN -e "SELECT 1"` a produit `310d0a` et le code 0 dans les deux variantes. L’assertion portait sur la présence de `--unbuffered` dans les arguments transmis.

## 3. Adaptation Windows des accents

Gravité — moyenne pour les appels accentués en `-e` sans jeu de caractères explicite, lorsque la première option est `--defaults-file=…` ou `--no-defaults`. Défaut de placement confirmé et préexistant. L’impact sur une connexion réelle dans ces deux configurations reste non vérifié.

Commande de contrôle exécutée via `node -`. Un faux `execFileSync` capture les arguments de `adaptations-windows.installer()`, puis ceux de la même adaptation sous `lecture-sure.envelopper()`. Entrée commune `-E -e "SELECT 'é'"`. Le SQL passe sur stdin et `--unbuffered` est transmis. L’assertion exige que l’option initiale reste en tête.

```text
avant FAIL --default-character-set=utf8mb4 --defaults-file=f -E
apres FAIL --default-character-set=utf8mb4 --defaults-file=f --unbuffered -E
avant PASS --defaults-extra-file=f --default-character-set=utf8mb4 -E
apres PASS --defaults-extra-file=f --default-character-set=utf8mb4 --unbuffered -E
avant FAIL --default-character-set=utf8mb4 --no-defaults -E
apres FAIL --default-character-set=utf8mb4 --no-defaults --unbuffered -E
```

`git diff 7aa9e902e^ 7aa9e902e -- src/test/e2e/outils/adaptations-windows.js` ne renvoie aucune différence. Le fichier d’options par défaut du poste utilise la forme `--defaults-extra-file=…`, dont la position est conservée.

Une comparaison réelle en lecture seule a aussi exécuté `SELECT 'é'` sur `laborex_v1_db` avec `-sN -e` et `--defaults-extra-file=…`. Commande via `node -`, avec `adaptations-windows.installer()`, puis appel de `cp.execFileSync` et du même appel enveloppé par `lecture-sure.envelopper`. Sorties Buffer identiques, `adaptation seule c3a90d0a` et `adaptation et enveloppe c3a90d0a`, code 0.

## 4. Rejeu des tests

Environnement PowerShell commun avec `NODE_PATH=D:\outils-e2e\node_modules`, `DB_TEST=laborex_v1_db` et `E2E_PHARMAML=.`.

| Commande | Sortie et gravité |
| --- | --- |
| `node src/test/e2e/outils/test-lecture-sure-simulee.js` | `15/15 OK`, code 0. Aucun défaut sur les cas couverts. |
| `node src/test/e2e/outils/test-relance-sql.js` | `3/3 OK`, code 0. Connexion initiale refusée → 2 appels. Erreur pendant le lot ou connexion perdue → 1 appel, erreur remontée. |
| `node src/test/e2e/outils/test-nettoyage-robuste.js --simule` | Code 0, `etat d'origine illisible, produit non modifie`, `"ecritures":[],"produits":0`. La commande sans `--simule` écrit dans les stocks. Les cas de remise effective restent non vérifiés. |

Le fichier des 1 000 lectures contient deux appels à `Date.now()` par série. Pour respecter l’interdiction de mesurer le temps, le lancement avec `LECTURES=1000` a chargé ce fichier via `node -` et `Module._compile`, après retrait en mémoire du relevé initial et de l’affichage de la durée. Les requêtes, les nombres d’appels et les assertions sont ceux du script.

Commande de rejeu sans chronométrage, après définition de l’environnement commun.

```powershell
$env:LECTURES = '1000'
$env:MARIADB_OPTIONS = Join-Path $env:USERPROFILE '.prestige-e2e.cnf'
@"
const fs = require('fs'), path = require('path'), Module = require('module');
const f = path.resolve('src/test/e2e/outils/test-lecture-sure.js');
const src = fs.readFileSync(f, 'utf8');
const cible = " + ' ecart(s) en ' + Math.round((Date.now() - t0) / 1000) + ' s'";
if (!src.includes(cible)) throw Error('Chronometrage introuvable');
const m = new Module(f, module);
m.filename = f;
m.paths = Module._nodeModulePaths(path.dirname(f));
m._compile(src.replace(/^[ ]*const t0 = Date.now\(\);\r?\n/m, '').replace(cible, " + ' ecart(s)'"), f);
"@ | node -
```

Résultat du rejeu avec `LECTURES=1000`, code 0. Gravité — aucune anomalie observée dans ce rejeu. La perte signalée pour le client brut sans l’option ne s’est pas reproduite.

```text
PASS  A.q : 1000 lectures, aucune vide ni fausse  [0 ecart(s)]
PASS  execFileSync direct (-sN -e) : 250 lectures, aucune vide ni fausse  [0 ecart(s)]
PASS  A.q longue (entree standard) : 250 lectures, aucune vide ni fausse  [0 ecart(s)]
PASS  Donnee egale au texte « #FIN-LECTURE# » : rendue telle quelle  ["#FIN-LECTURE#"]
Client brut sans --unbuffered : 0 sortie(s) perdue(s) sur 500
PASS  Client brut avec --unbuffered : aucune sortie perdue sur 500  [0 perdue(s)]
Lectures rejouees (sortie revenue sans temoin) : 0

5/5 OK
```
