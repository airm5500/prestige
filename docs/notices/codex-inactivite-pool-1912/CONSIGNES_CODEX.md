# Contre-vérification : réglage « Fermeture des connexions inactives » (idle-timeout du pool)

Lecture seule. N'écris aucun fichier, ne lance ni build, ni test, ni asadmin, ni requête en base.

## Contexte

Tenena, caisse11, du 17 au 19/12 : 16 requêtes ont été figées 19 s. À chaque fois, la connexion du pool était morte en silence pendant son repos : RAR9000 côté Payara, puis « Aborted connection » côté MariaDB 5 min plus tard. Le poste interroge la base sur le serveur, par le réseau.

L'utilisateur a demandé d'ajouter le réglage `idle-timeout-in-seconds` du pool à l'écran des réglages Payara (Centre de support > Stabilité du serveur > Réglages conseillés).

Lecture du code de Payara (`connectors-runtime.jar`, `Resizer`, désassemblé avec javap) :
- le minuteur passe toutes les idle-timeout secondes ;
- `removeIdleAndInvalidResources` retire les connexions libres dont `ResourceState.getTimestamp()` dépasse idle-timeout. Une exception : la propriété `prefer-validate-over-recreate`, qui les valide au lieu de les retirer ;
- `ensureSteadyPool` recrée ensuite des connexions jusqu'à `steady-pool-size` ;
- une connexion reste donc au repos au plus deux fois idle-timeout.

## Ce qui a été fait (branche `PRES-/pool-idle-timeout-1912`, worktree `D:\projet\p3\idle-timeout-1912`)

`git diff origin/integration/recette-2026-10-29` :
- `src/main/java/rest/service/impl/serveur/ConfigPayara.java` :
  - lecture de l'attribut `idle-timeout-in-seconds` (300 par défaut) ;
  - nouveau réglage `pool-inactivite` : 120 s conseillés si la base est distante, 300 s si elle est locale ; correct si 0 < délai ≤ conseil ;
  - explication avec la durée maximale de repos, actuelle et conseillée ;
  - fonction `duree`.
- `src/main/java/rest/service/impl/serveur/ApplicationPayara.java` : liste fermée, `idle-timeout-in-seconds=(?:120|300)` seulement.
- `src/main/webapp/general/app/view/support/LexiqueServeur.js` : entrée du lexique.
- Tests :
  - `src/test/java/rest/service/impl/serveur/InactivitePoolCoherenceTest.java` (unitaire, 3 000 cas à graine fixe) ;
  - `src/test/e2e/support/test-reglages-payara-inactivite-pool-1912.js` (écran réel, domaine d'essai redémarré), sur le modèle de `test-reglages-payara-delais-pool-1712.js`.

## À vérifier

1. Lecture de Payara : la règle « au plus deux fois idle-timeout, connexions recréées » est-elle juste ? Un cas où le réglage ne servirait à rien : `steady-pool-size`, `prefer-validate-over-recreate`, connexions associées au fil ?
2. Régressions :
   - le nouveau réglage change-t-il le nombre de réglages annoncés ou appliqués par « Appliquer et redémarrer Payara », la vérification au retour, le relevé des postes (`PostesReglages`), le rapport du jour, le script à copier, ou un test existant qui compte les lignes ?
   - un poste dont la base est locale passe-t-il « à ajuster » sans raison ?
3. Sécurité de la liste fermée : la nouvelle forme laisse-t-elle passer autre chose que 120 ou 300 (0, une valeur collée, une injection dans le nom du pool) ?
4. Base « locale » ou « distante » : est-ce le même critère que les autres réglages (`mariadbLocale`) ? Si on ne sait pas, quel conseil sort ?
5. Textes affichés : le français est-il juste et clair, sans « mediciel » ? Les durées sont-elles exactes : 120 → 4 min, 300 → 10 min, 900 → 30 min, petites valeurs en secondes ?
6. Tests :
   - le test unitaire vérifie-t-il vraiment les règles, et échouerait-il sur l'ancien code ?
   - le test d'écran suit-il le vrai chemin, compare-t-il écran, réponse du serveur, domain.xml et asadmin, et remet-il tout en état (domain.xml, fichiers, journal des événements) ?
   - un cas manque-t-il ?
7. Tout autre défaut que tu vois.

Pour chaque point : le fichier et la ligne, ce qui ne va pas, la gravité, et s'il s'agit d'un défaut préexistant ou introduit. Écris ta réponse complète en sortie.
