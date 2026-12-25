### Relecture des corrections du lot 14

- **Élevée — Préexistant, correction incomplète** — `RneVenteService.java:118-129,247`  
  Une annulation intervenant après le contrôle d’annulation mais avant la création de la ligne RNE peut encore laisser une vente certifiée sans avoir.

- **Moyenne — Introduit** — `RneVenteService.java:247,286,444` et `MotifVenteRessource.java:98-99`  
  L’annulation attend désormais une certification concurrente sous verrou SQL. Les deux avoirs successifs peuvent ensuite cumuler environ 30 secondes de délais réseau supplémentaires.

- **Élevée — Préexistant, étendu aux ventes liées** — `RneVenteService.java:235-242,291`  
  Une erreur de persistance peut marquer la transaction en échec malgré le `try/catch`. L’échec à la validation EJB peut interrompre le traitement du second avoir et l’enregistrement des motifs.

- **Élevée — Préexistant** — `RneVenteService.java:255,286-296`  
  Si la FNE accepte l’avoir mais que sa réponse se perd, une relance peut émettre un second avoir, sous réserve de l’idempotence côté FNE.

**Rien à signaler** concernant un interblocage démontré, un lien d’assurance bloqué à tort ou la modification de `SuiviRne.js`.

Relecture statique uniquement, sans modification, build ni test.