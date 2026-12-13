# Contre-verification : lectures SQL sures des tests e2e (13/12)

Ne modifie aucun fichier du depot, sauf `docs/notices/codex-lectures-sures-1312/RETOUR_CODEX.md` (ton retour).
Commit a relire : `git show HEAD` sur la branche `PRES-/lectures-sures-e2e-1312` (worktree courant).

Contexte : sur ce poste, le client `mariadb` 10.6.18 (Windows) rend parfois une sortie VIDE avec le code 0 et rien sur
stderr, environ 1 lecture sur 100 a 200 ; les ecritures ne se perdent pas. Consequences vues : stock d'origine lu vide,
remise du stock en echec (`UPDATE ... = , ...`) et boucle de remise de `nettoyer()` arretee ; `ventesDuTest()` vide ;
parametre remis a vide. Parade : chaque lecture finit par `SELECT '#FIN-LECTURE#'`, rejouee si le temoin manque.

A verifier, en citant fichier:ligne :
1. `src/test/e2e/outils/lecture-sure.js` : `estLecture` peut-il prendre une ECRITURE pour une lecture (donc la
   rejouer) ? Cherche les contre-exemples (chaines, commentaires `--`, `#`, `/*! */`, accents graves, `;` dans une
   chaine, WITH, SET, SELECT a effet de bord, procedures). A l'inverse, des lectures courantes des tests sont-elles
   ignorees a tort ?
2. `avecTemoin` / `sansTemoin` : l'appelant recoit-il exactement la sortie d'origine dans tous les formats utilises par
   les tests (`-sN`, `-N`, sans option, `--raw`, `-B`, entree standard, Buffer, `\r\n`) ? Cas d'une requete finissant
   par un commentaire, par `;`, par `\G`.
3. `envelopper` / `installer` : interaction avec les deux enveloppes existantes de `outils/poste.js` (accents par
   l'entree standard, python), double installation, ordre ; `--require lecture-sure-precharge.js` dans
   `validateur/lancer-validateur.js` ; tests qui remplacent `cp.execFileSync` par un faux client.
4. `audits/commun.js` : `produit()` refuse-t-il bien un etat illisible sans rien ecrire ? `nettoyer()` tente-t-il chaque
   remise malgre un echec, sans masquer une erreur ? Le controle final peut-il passer a tort ?
5. Couverture : quels appels `mariadb` restent sans parade (execFile asynchrone, spawnSync, tests qui prennent
   `execFileSync` avant `outils/poste.js` et lances hors validateur) ? Gravite de chacun.

Tests a rejouer toi-meme (variables : `NODE_PATH=D:\outils-e2e\node_modules`) :
- `node src/test/e2e/outils/test-lecture-sure-simulee.js` (sans base) ;
- `node src/test/e2e/outils/test-relance-sql.js` (sans base) ;
- `node src/test/e2e/outils/test-lecture-sure.js` (lecture seule sur laborex_v1_db, environ 2 minutes ; attendu 0 ecart) ;
- `node src/test/e2e/outils/test-nettoyage-robuste.js` (ecrit et remet le stock de deux produits de laborex_v1_db).
Si un test ne peut pas tourner dans ton bac a sable (reseau, ecriture), dis-le au lieu de conclure.
Le validateur complet n'est pas a lancer (disque C: presque plein).

Ecris `docs/notices/codex-lectures-sures-1312/RETOUR_CODEX.md` : pour chaque point, constat, gravite, preuve (commande
et sortie), et si c'est introduit par ce commit ou anterieur.
