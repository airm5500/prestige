# Relecture 3 : TVA corrigeable dans la ligne, réponses tardives des constats

Lecture seule : aucun fichier, build, test ni SQL. Réponds en français, court.
Relis le dernier commit (`git show HEAD -- src/main`), surtout :
1. `FicheArticleServiceImpl.corrigerTva`, la route `POST v1/fichearticle/{id}/tva` (droit P_BT_UPDATE), `tvaModifiable`
   dans `CommandeRessource`, et `choisirTva` / `corrigerTva` dans `order/action/add.js` : droit, concurrence, trace,
   double clic, douchette, ligne rechargée pendant la confirmation, écran fermé, mauvais produit corrigé.
2. `ConstatsLivraison.js` : compteur `saisie`, `recherches` (points A, B, C de RETOUR_CODEX_2.md) ; compteur qui
   resterait bloqué.
3. L'index ajouté à V9.1.4.
Le droit P_INFO_OFFICINE est vérifié en base : c'est la clé du menu « Identification Pharmacie ».
Pour chaque défaut : gravité, scénario concret, fichier:ligne. Pas de style.
