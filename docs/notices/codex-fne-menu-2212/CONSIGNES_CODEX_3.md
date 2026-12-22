# Troisième contre-vérification : comptes FNE Production et Test (22/12), code final

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base, ne lance ni build, ni test, ni déploiement, n'appelle pas la FNE. N'ouvre pas `D:\CONF\LABOREX\CONF`.

Code final : HEAD de cette branche. Tout le travail : `git diff 9bd68af14 HEAD`. Changements depuis ta seconde relecture : `git diff 96f7ea048 HEAD`. Tris précédents : `docs/notices/codex-fne-menu-2212/RECONFIRMATION.md`.

Vérifie :
1. les corrections de ta seconde relecture : `CompteFne.memeCompte`, `memeServeur`, `sortCle`, `ComptesFneService.enregistrer` ;
2. la nouvelle règle de `exigerTestUtilisable` : si la clé de Production est illisible, le passage en Test et l'enregistrement en mode Test sont refusés. Cherche une situation d'officine sans issue par l'écran ;
3. qu'aucun chemin ne peut envoyer en Production une pièce demandée en Test, ni utiliser une clé pour un autre compte ou un autre serveur, en particulier quand une clé est illisible ;
4. les tests `ComptesFneIllisibleTest`, `CompteFneCoherenceTest` et `src/test/e2e/fne/test-comptes-fne-2212.js` : une assertion toujours vraie, un cas annoncé mais non testé, une donnée non remise en état.

N'invente pas de point : si une rubrique est sans défaut, dis-le. Réponse courte (une page), par point : fichier et ligne, introduit ou préexistant, gravité, scénario concret, test qui échouerait.
