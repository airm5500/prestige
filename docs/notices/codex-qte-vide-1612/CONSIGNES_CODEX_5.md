# Cinquieme contre-verification : complement apres la quatrieme (lecture seule)

Depot : D:/projet/p3/qte-vide-1612. Relire le dernier commit de code (git log -3, diff du commit « 4e contre-verification Codex »).
Ne rien modifier, ne lancer aucun test, aucune base, ne pas ouvrir D:\CONF.

Points P1 de RETOUR 4 corriges, prouves par test-suggestion-saisies-invalides-1612.js section G (12/42 sur l'ancien code
domain7, 42/42 apres sur domain6) :
1. create() / suggestion/add : quantite controlee avant toute ecriture, montant controle apres (rollback), 400 dans la ressource.
2. SuggestionsDTO : montants long, longValue() dans buildSuggestionsFromTuple (liste a -2 031 509 958 avant).
3. refusMontant refuse qte > Integer.MAX_VALUE (test unitaire).
Points P2/P3 non corriges faute de preuve (regle : seul un defaut prouve par un test qui echoue est corrige).

A verifier : justesse, regression (consommateurs du JSON de la liste, autres usages de SuggestionsDTO), rollback de create().
Pour chaque point : fichier, ligne, prouve ou suppose, test. Reponse en francais.
