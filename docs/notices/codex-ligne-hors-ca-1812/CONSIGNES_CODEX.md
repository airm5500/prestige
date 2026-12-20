# Contre-vérification : ligne « dont espèces hors chiffre d'affaires » retirée de la balance

Lecture seule. Commit en tête de la branche PRES-/balance-sans-ligne-hors-ca-1812 (diff avec 0422f57cd).
Demande de l'utilisateur (18/12) : retirer SEULEMENT la ligne « dont espèces hors chiffre d'affaires » ajoutée le 05/12
(commit 5ed0fb8e4) à l'écran « Balance Vente/Caisse2 » et à son PDF. Le total espèces doit rester inchangé (il garde
ces espèces), le ticket Z ne change pas.

À vérifier :
1. La ligne n'apparaît plus nulle part (écran BalanceSaleCash.js, PDF EditionBalance.java, autre vue ou export de la
   balance qui l'afficherait encore : cherche horsCa / espHorsCa / « hors chiffre d'affaires »).
2. Aucun autre chiffre ni aucune autre ligne de la balance ou du ticket Z ne change (total espèces, tuile, PDF).
3. Le test src/test/e2e/plan0512/test-ticketz-balance-especes-0512.js contrôle bien l'absence à l'écran et au PDF,
   et ne peut pas passer à tort (ex. PDF vide, période sans hors CA).
4. Toute régression.

Réponds par point : confirmé / suspecté / faux positif, avec la ligne citée.
