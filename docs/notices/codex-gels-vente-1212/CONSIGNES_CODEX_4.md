# Contre-vérification, 4e passe (lecture seule)

Dépôt : `D:/projet/p3/gels-vente-1212`, branche `PRES-/gels-vente-1212`. Revue de `369741f51..HEAD` seulement
(`git diff 369741f51 HEAD`). Ne rien modifier, ne lancer ni base, ni serveur, ni navigateur, ni test.

Changements à relire :
1. `src/main/webapp/general/app/controller/VenteCtr.js` : `apresMiseEnPage` et la boucle `_apresGroupe` dans le
   `finally` de `enUneMiseEnPage` ; `finCreationVente(false)` et `finAjout()` reportés dans les réponses réussies de
   `addVenteVno` et `addVenteAssuarnce` (les échecs restent immédiats). Questions : la file peut-elle rester bloquée
   (exception dans une suite, appel imbriqué, réponse traitée hors groupement, `_apresGroupe` jamais vidé) ? Une suite
   peut-elle partir deux fois ou dans le désordre ? Un ajout qui crée la vente peut-il perdre ses tiers payants ?
2. `src/test/e2e/validateur/catalogue.js` et `gels-vente/commun-gels.js` : le test de frappe inscrit au module
   « delais » avec `mesure: true` ; `verrouiller` ne prend rien quand `VALIDATEUR_DEBUT` est posé. Risque de blocage
   ou de test lancé sans verrou ?
3. `gels-vente/test-frappe-affichage-1212.js` : touches perdues en simple constat sauf `PERDUES_BLOQUANT=1`.
4. `gels-vente/test-double-entree-quantite-1212.js` : seconde Entrée du cas A envoyée à `requestfinished` de l'ajout.
   Le cas reste-t-il discriminant (rouge sur l'intégration a893fafff, qui reconstruit l'écran) ? Peut-il passer à tort ?

Pour chaque point : Confirmé / Écarté / Suspecté, gravité, introduit ou préexistant, fichier:ligne. Retour en français
dans `RETOUR_CODEX_4.md` (contenu de ta réponse finale).
