# Contre-vérification du commit e6ca222888

Branche `PRES-/lectures-sures-e2e-1312`, vérifiée avec `git branch --show-current`. Comparaison avec le parent via `git show HEAD` et le diff de `audits/commun.js`. Les chemins ci-dessous sont relatifs à `src/test/e2e/`.

## 1. Classification SQL

**Élevée, introduite par le commit.** `outils/lecture-sure.js:41–71,122–133` ignore les commentaires exécutables MariaDB `/*M! ... */`, accepte tout `SET` s'il y a un résultat dans le lot, et reconnaît certains effets de bord par des motifs textuels incomplets. Un lot accepté est relancé jusqu'à huit fois sur sortie sans témoin. Exemples évalués uniquement en JavaScript, sans soumettre ces requêtes à MariaDB.

Commande de contrôle, exécutée en passant un bloc PowerShell à `node` avec `const {estLecture} = require('./src/test/e2e/outils/lecture-sure')` puis `console.log(estLecture(sql), sql)` pour chaque ligne. Sortie observée :

```text
true SELECT 1; /*M! UPDATE t SET n=n+1 */
true SELECT GET_LOCK('test',0)
true SET GLOBAL max_connections=100; SELECT 1
true SELECT 1 INTO/**/OUTFILE 'x'
true SELECT NEXT VALUE FOR seq
false SELECT 1; /*! UPDATE t SET n=1 */
false SELECT 'SOURCE; \G'
true SELECT ';', `a;b` FROM t
true WITH c AS (SELECT 1) SELECT * FROM c
false SELECT 1; CALL p()
```

Un `SELECT` appelant une fonction stockée reste aussi accepté sur son premier mot, même si la fonction modifie des données. `WITH` bénéficie de la même confiance sur le premier mot, sans contrôle de son corps. `CALL` explicite et les lots avec un `UPDATE` explicite sont écartés. Un commentaire `/*!` en tête d'instruction est écarté, mais un commentaire exécutable placé après le premier mot échappe à ce contrôle. Le découpage protège les chaînes, les accents graves et les commentaires `-- ` et `#` ordinaires en mode SQL par défaut. Il suppose les échappements par antislash dans les chaînes, y compris quand un lot change le mode SQL avec `NO_BACKSLASH_ESCAPES`.

**Faible, introduite par le commit.** Le filtre ligne 66 s'applique aussi aux chaînes, commentaires et identifiants. Il peut exclure une lecture ordinaire dès que sa valeur filtrée contient le mot `source` ou une séquence `\G`. Les `SELECT` ordinaires, avec CTE ou contenant un point-virgule entre guillemets, sont reconnus dans les sondes. Aucun appel courant précis exclu par ce motif n'a été confirmé.

## 2. Fidélité de la sortie

**Moyenne, introduite par le commit.** `outils/lecture-sure.js:75–83,119–128` retire jusqu'à deux lignes identiques au témoin, sans savoir si un en-tête est activé. Avec `-sN` ou `-N`, la dernière ligne de données est perdue si elle vaut `#FIN-LECTURE#`. Un résultat qui finit déjà par cette valeur peut également passer pour complet si le vrai témoin manque. Le risque s'étend à `--raw`, où la ligne peut être incluse dans une valeur multiligne.

Commande de contrôle exécutée via `@' … '@ | node`. Pour chaque format et mode d'entrée, comparaison `native('mariadb', args, opts).equals(envelopper(native)('mariadb', args, opts))` sur la copie `laborex_v1_db`, avec des sorties Buffer. Seuls écarts observés, à l'identique avec `-e` et avec un Buffer sur stdin :

```text
-sN / -N    SELECT '#FIN-LECTURE#' AS col    "#FIN-LECTURE#\r\n" → ""
```

Sur les 50 comparaisons, les autres résultats coïncidaient, y compris en-têtes sans option, `--raw`, `-B`, et requêtes `SELECT 1; -- end`, `SELECT 1 # end` et `SELECT 1\G`. Le dernier cas est explicitement exclu du rejeu par la ligne 66. Le saut de ligne de `avecTemoin` clôt les deux formes de commentaire. Le Buffer de sortie est restauré octet pour octet avant le suffixe retiré. **Faible, introduite par le commit** pour l'entrée binaire non UTF-8, que la ligne 119 décode en UTF-8 puis remplace par une chaîne. La sonde stdin portait sur des données UTF-8. Les formats exclus par `formatTabule` restent hors protection.

## 3. Installation et préchargement

**Moyenne pour les références anticipées sous Windows, introduite par le préchargement, avec problème d'ordre des anciennes enveloppes antérieur.** Installation normale dans `outils/poste.js:50–83` : lecture sûre → Python → routage des accents vers stdin. Avec le préchargement, les références prises avant `poste.js` ont déjà le témoin, mais contournent les deux adaptations Windows. Après chargement de `poste.js`, la référence courante fonctionne dans l'ordre inverse, Python → accents → lecture sûre. Le validateur installe la parade dans son propre processus et passe le préchargement aux tests du catalogue (`validateur/lancer-validateur.js:27–29,176`, `outils/lecture-sure-precharge.js:3`). Les processus Node lancés à leur tour par les tests n'héritent pas de cet argument.

Commande de contrôle via `@' … '@ | node` avec `cp.execFileSync` remplacé par un client journalisant ses arguments, `SELECT 'é'` et `python3 -I` en entrée. Résultats : installation normale `identique true` après un deuxième `installer()`, entrée standard `"SELECT 'é'\n;SELECT '#FIN-LECTURE#'"`, Python `["-X","utf8","-I"]`. Installation anticipée, référence capturée : arguments `["-sN","-e","SELECT 'é'\n;SELECT '#FIN-LECTURE#'"]` et stdin absent. La référence courante passe la même requête par stdin.

**Moyenne pour la fiabilité des simulations, introduite par le commit.** Le drapeau global empêche la double installation, mais une substitution de `cp.execFileSync` après le préchargement désactive la parade pour les nouvelles références (`outils/lecture-sure.js:138–142`). Dans la sonde, `installer(); cp.execFileSync = () => ''; installer()` donne encore `""`. Si le faux client est installé avant `poste.js`, la parade l'enveloppe et il doit rendre le témoin. `node --require ./src/test/e2e/outils/lecture-sure-precharge.js src/test/e2e/outils/test-relance-sql.js` donne `3/3 OK` même quand le faux remplace l'enveloppe, car les assertions portent sur le rejeu des erreurs de connexion des écritures.

## 4. État d'origine et nettoyage

- **Amélioration confirmée.** `audits/commun.js:64–80` rejette les triplets de stock vides ou invalides et le compteur de ventes illisible avant d'enregistrer le produit ou d'écrire. `node src/test/e2e/outils/test-nettoyage-robuste.js --simule` donne une erreur « état d'origine illisible », `"ecritures":[],"produits":0`.
- **Faible, état antérieur partiellement couvert.** Le compteur de lots est lu mais jamais validé (ligne 72). Une sonde avec réponse `#FIN-LECTURE#\r\n` seule pour les lots imprime `lots ""` et effectue l'UPDATE. Le prix est analysé avec `parseInt` et seul le signe est vérifié. Ces champs ne servent pas à la restauration du stock. Une valeur numérique tronquée mais encore valide peut passer le contrôle de forme.
- **Élevée, échec désormais absorbé pour certaines remises, contrôles incomplets antérieurs.** `audits/commun.js:138–153,232–256,405` tente séparément chaque restauration SQL et journalise les exceptions usuelles, mais positionne `nettoye` dès l'entrée et ne propage pas une erreur de remise. Le bilan vérifie ventes, tiers payants, clients et stocks, même si le libellé annonce aussi factures et paramètres. Aucun contrôle du compteur de ventes du produit, de la caisse, des paramètres, des factures ni de la réussite du lot `spawnSync`. Une erreur de lecture finale des ventes mène à `?`, et un stock illisible est compté parmi les stocks faux, deux cas qui produisent un FAIL.
- **Preuve du faux PASS.** Sonde via `@' … '@ | node` en remplaçant `cp.spawnSync` par `() => ({status:1, stderr:'ERROR test'})` et `cp.execFileSync` par un faux qui lève sur les remises de `t_famille`, `t_parameters` et `t_resume_caisse`, rend le stock d'origine, zéro client et tiers payant et aucune vente restante. Avec un produit, un paramètre et `caisseCreee=true`, `A.nettoyer(); A.bilan()` journalise les trois échecs et le code 1 du lot, puis imprime `PASS Jeu d'essai retiré …`, `1/1 OK`, `bilan 0`. Les appels enregistrés incluent les trois remises.
- **Moyenne, antérieure.** Deux modifications successives du même paramètre ou produit mémorisent plusieurs états et les rejouent dans l'ordre d'acquisition (`audits/commun.js:79,88,239–247`). Le dernier état restauré peut être un état intermédiaire. Le contrôle de stock peut alors signaler un écart, celui des paramètres est absent.

## 5. Couverture résiduelle

Commande d'inventaire `rg -n 'execFile\(.*mariadb|spawnSync\(.*mariadb|spawn\(.*mariadb' src/test/e2e -g '*.js'`, complétée par la recherche de références capturées avant le chargement de `poste.js`. Les appels historiques ci-dessous sont antérieurs au commit. Le préchargement réduit la couverture manquante des captures anticipées pour les tests du catalogue.

| Appels repérés et lignes | Gravité et conséquence |
| --- | --- |
| `perf/charge-officine.js:96`, `perf/surveiller-serveur.js:73` via `execFile` | Moyenne pour le pilotage de charge si une liste ou une mesure est vide. Faible pour la surveillance, où une mesure peut manquer. |
| `perf/coherence-indicateur-ajout.js:40,153–157` via `spawnSync` | Élevée pour la fiabilité du test. `Number('')` peut donner zéro écart et donc masquer une incohérence. |
| `audits/commun.js:232`, `validateur/test-nouvelle-officine.js:368,376`, `ligne-comptant/test-non-regression-cloture.js:83`, `vente/journal-saisie-banc.js:136`, `prix-reference/test-base-par-tp-non-regression.js:53`, `prix-reference/test-non-regression-net.js:39`, `ticket-monnaie/test-lot1-migration.js:28` via `spawnSync` | Faible pour le défaut de stdout vide sur les lots qui servent à écrire ou à migrer. Tout lot avec écriture doit rester sans rejeu automatique. Le lot de nettoyage conserve le risque de faux bilan décrit au point 4. |
| `reappro/test-suggestion-quantites-vendues-1012.js:152,175`, `lenteurs-capitale/test-marquer-mois-vente-cle.js:41`, `connexion/test-deconnexion-requetes-bloquees-0112.js:31` via `spawn` | Moyenne pour les lectures ou les fins d'opérations utilisées par la synchronisation du test. Les sessions de verrouillage et transactions explicites ne doivent pas être rejouées. Autres exemples de verrous via `spawn` dans `support/test-sauvegarde-serveur-horaires.js:125` et `retours/test-lot-c-surveillance.js:110`. |
| Captures anticipées hors validateur, par exemple `campagnes/test-journal-messages-2211.js:21–30`, `achats/test-modifier-article-bl-1312.js:24–25`, `caisse/test-mvt-caisse-modes-1312.js:27–28` | Moyenne, élevée si la lecture alimente une sauvegarde d'état ou un contrôle d'intégrité. La recherche des imports dans les fichiers mentionnant MariaDB donne 82 candidats, sans analyse exhaustive du graphe des imports. |

## Tests rejoués

`NODE_PATH=D:\outils-e2e\node_modules` et `DB_TEST=laborex_v1_db` pour les tests sur base. Le validateur complet est resté hors périmètre.

| Commande | Résultat |
| --- | --- |
| `node src/test/e2e/outils/test-lecture-sure-simulee.js` | `12/12 OK` |
| `node src/test/e2e/outils/test-relance-sql.js` | `3/3 OK` |
| `node src/test/e2e/outils/test-lecture-sure.js` | Code 0, `3/3 OK`. 2 000 lectures `A.q` en 70 s, 500 lectures directes en 40 s, 500 lectures longues sur stdin en 36 s. Zéro écart et zéro rejeu observé pendant ce passage. |
| `node src/test/e2e/outils/test-nettoyage-robuste.js` | Code 0, `4/4 OK`. Échec volontaire `ERROR 1054` sur le premier stock, suivi du `FAIL` attendu du contrôle interne. Le deuxième stock correspond à son origine (`0\|0\|0`), puis le premier est remis et relu (`97\|97\|0`). La simulation confirme zéro écriture avec un stock illisible. |
