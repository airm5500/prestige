# Relecture du plan du 27/12 (lecture seule)

Depot : application de pharmacie (Java 11, JAX-RS/EJB, ExtJS 4). Branche `PRES-/plan-2712`, base `6debaf1c7`.
Lire `git diff 6debaf1c7..HEAD` et les modifications non validees (`git diff`), plus les tests `src/test/e2e/plan2712/`.
Ne rien modifier, ne lancer aucun test, n'ouvrir aucun fichier de configuration.

Chercher seulement les defauts REELS introduits ou laisses par ces changements : montant, quantite, stock, liste
incomplete, regression d'un ecran existant, requete lente sur 3 ans de donnees, droit non verifie, injection HTML ou
SQL, concurrence, filtre vide qui vide la liste (`'' ` au lieu de tous), donnee ecrite jamais relue, migration non
rejouable. Pas de remarque de style.

Pour chaque point : fichier:ligne, gravite, introduit ou preexistant, scenario precis (entrees -> resultat faux), test
qui le prouverait. Dire aussi ce qui a ete verifie sans defaut. Repondre en francais, 60 lignes au plus.
