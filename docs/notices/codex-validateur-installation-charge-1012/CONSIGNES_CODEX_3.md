# Consignes Codex 3 : nettoyage du test des carnets dépôt (commit 6d5901bf3)

Lecture seule. N'écris dans aucune base, ne lance aucun test d'écran.

Changement : `src/test/e2e/carnet-depot/test-facturation-carnet-depot.js` supprimait ses données avec
`LIKE 'E2ECD%'` (insensible à la casse) et visait donc de vrais UUID commençant par `e2ecd`. Il supprime
désormais une liste exacte d'identifiants (`nettoyage-carnet-depot.js`), comparés en `BINARY ... IN (...)`.
Contrôle en lecture seule : `test-nettoyage-carnet-depot.js` (option `--ancien` pour l'ancienne condition).

À vérifier :
1. La liste couvre-t-elle TOUS les identifiants que le test crée (semer, clonerBon, rattacherArticles) ?
   Un identifiant oublié laisserait des données en base.
2. L'ordre de suppression respecte-t-il les clés étrangères ?
3. `BINARY col IN ('…')` est-il exact (pas d'espace final, pas de casse) et utilise-t-il encore un index ?
4. Le bilan de fin (`LIKE BINARY 'E2ECD-%'`) peut-il donner un faux vert ou un faux rouge ?
5. Tout autre test du dépôt qui supprimerait avec un `LIKE` insensible à la casse sur une marque hexadécimale
   (lettres a-f et chiffres seulement : E2ECD, ABC, DEAD…) : liste-les, sans les modifier.

Réponds dans `RETOUR_CODEX_3.md` (même dossier) : pour chaque point, avis, gravité, preuve (fichier:ligne).
