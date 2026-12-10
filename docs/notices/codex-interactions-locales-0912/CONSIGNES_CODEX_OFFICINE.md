# Contre-vérification : « l'officine prime sur Mayité » (09/12)

Lecture seule. Ne rien modifier, ne lancer ni serveur ni base.

Périmètre : `git diff b51956071..HEAD` (MonographieServiceImpl.interactionsLocales et ses tests).

Règle voulue par l'utilisateur : à la vente, une ligne de `t_interaction` d'une autre source que MAYITE (OFFICINE,
FICHIER, DEPART), active ou désactivée, masque toutes les lignes MAYITE du même couple de clés (dans un sens ou
dans l'autre). Les lignes non MAYITE désactivées ne s'affichent jamais. Entre lignes non MAYITE actives, la plus
grave l'emporte (inchangé).

Vérifier :
1. la règle est respectée dans tous les cas (sens A/B inversé, plusieurs sources, couple A × A, classe) ;
2. aucune régression : couples Mayité sans ligne de l'officine toujours affichés, couple désactivé jamais affiché ;
3. la requête reste unique, sans colonne en double, et ses performances (index) acceptables ;
4. l'oracle de `InteractionsLocalesCoherenceTest` et ses données simulées vérifient bien cette règle ;
5. le menu « Interactions » (liste, en-tête) reste cohérent avec la vente.

Répondre en français, points classés par gravité, avec fichier:ligne et scénario concret.
