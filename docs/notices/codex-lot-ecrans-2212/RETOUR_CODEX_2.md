**Verdict : corrections principales valides, avec une réserve sur les verrous.** Analyse statique uniquement ; aucun fichier modifié, aucune application ni aucun test lancé.

- **Entrée maintenue : clos.** Les répétitions clavier sont filtrées.
- **Question obsolète : clos pour les événements visés.** `change`, chargement, activation et lecture seule désarment la confirmation.
- **Focus déplacé depuis « Non » : clos sur ces parcours**, puisque le redessin retire désormais la question.
- **Souris puis douchette : clos sur les parcours examinés.** Le transfert du focus exige un clic de détail zéro.
- **Contrôle du prix : clos pour les appels avec `prixFicheVu`.** Le `FOR UPDATE` protège la lecture jusqu’à la fin du traitement.
- **Ligne masquée, vente sans report et ancien client : réserves écartées conformément aux consignes.**

**Réserve moyenne — ordre des verrous entre clients compatibles.** Dans `TacheInterneService.java:303-325`, le nouveau parcours verrouille **fiche puis tâche**. Un ancien client sans `prixFicheVu`, avec report, conserve **tâche puis fiche**. Deux traitements simultanés de la même tâche peuvent donc former un interblocage ; une transaction devra être annulée.

Concernant les autres risques demandés :

- **Vente en validation :** pas de cycle identifié ; les tâches sont enregistrées après commit, en asynchrone.
- **Attente de verrou :** possible sur la fiche, sans délai spécifique dans cette requête.
- **`CONFIRMATION_REQUISE` :** ordre correct, `setValue` précède `armer` ; la question nouvellement posée reste présente.
- **Double émission :** aucune introduite repérée ; un seul `select`, garde temporelle et traitement SQL conditionnel.

Les nouveaux tests couvrent plusieurs corrections, mais leur réussite n’a pas été vérifiée ici. **Avis favorable sous réserve d’harmoniser l’ordre des verrous avec le parcours ancien client.**