# Retour de Codex et reconfirmation : compteur des numéros de vente (14/12/2026)

Relecture statique de `7b94b75ac..HEAD` (Codex, lecture seule, 01:24). Codex n'a lancé aucun scénario. Les tests ont
été rejoués par la session : test SQL, test cible de l'essai de pic (normal et `COMPTEUR_NEUF=1`) et non-régression de
la vente sur domain2 / leana.

Pour chaque point : l'avis de Codex, puis la reconfirmation sur le code, puis la décision.

## Ce que le diff change

Une seule ligne ajoutée dans `initVente` : `verrouillerProduitAvantNumero(produitId)`. `em.find(TFamille…)` était déjà
la première ligne avant le changement. Aucun calcul, aucune ligne et aucun numéro ne sont modifiés.

## Points

1. **Cycle observé**
   - Codex : corrigé pour l'article de la vente créée ; préexistant ; grave.
   - Reconfirmation :
     - test cible sur l'ancien code : 76 clôtures refusées sur 140, et 76 refusées sur 150 avec `COMPTEUR_NEUF=1` ;
     - même test sur la correction : 0 sur 150, deux fois, 0 interblocage dans le journal ;
     - test SQL : 3 interblocages sur 3 tours avant, 0 après.
   - Décision : corrigé (0d66b7096).

2. **Clés étrangères de l'en-tête, tiers payants, ticket monnaie, `t_resume_caisse`**
   - Codex : risque préexistant, non démontré ; aucun verrou exclusif commun identifié.
   - Reconfirmation : aucun cas constaté. Les 152 lignes d'interblocage relevées par MariaDB (deux rejeux sur l'ancien
     code) montrent toutes le même cycle (compteur contre fiche). Aucune ne cite l'en-tête ni la caisse.
   - Décision : pas de test qui échoue, donc pas de correction.

3. **Déclencheurs mensuels**
   - Codex : à vérifier ; définitions absentes du dépôt.
   - Reconfirmation : aucun interblocage sur ces tables dans les journaux des rejeux.
   - Décision : suspecté, non corrigé.

4. **Équivalence pour les entrées valides**
   - Codex : aucune régression ; le double incrément des chemins VO est préexistant.
   - Reconfirmation : la non-régression couvre la numérotation (officine, proforma, dépôt), les ventes en attente,
     l'assurance (deux règlements, deuxième assurance) et le carnet.
   - Décision : rien à corriger.

5. **Produit inconnu, vide ou `null`**
   - Codex : défaut de validation préexistant.
   - Reconfirmation : `em.find` est inchangé et reste en tête. Pour un identifiant vide, le verrou est sauté. Pour un
     identifiant inconnu, la requête ne rend rien, sans erreur. Le comportement est identique à avant.
   - Décision : préexistant, hors du sujet.

6. **Fiche lue avant l'attente**
   - Codex : effet introduit.
   - Reconfirmation : faux positif comme régression. Avant le changement, la création attendait déjà ce même verrou, à
     l'insertion de la ligne, avec la fiche lue au début et en tenant le compteur. Désormais elle attend plus tôt, sans
     tenir le compteur. La fiche n'est pas lue plus tôt qu'avant ; l'attente est la même ou plus courte. Le numéro peut
     être dépassé par une autre création, comme avant ; c'est sans effet, puisqu'il est provisoire.
   - Décision : rien à corriger.

7. **Attentes déplacées** (clôture longue, inventaire, BL, suggestion)
   - Codex : effet introduit.
   - Reconfirmation : même verrou partagé que celui de la clé étrangère, sur la même ligne, pris plus tôt et sans tenir
     le compteur. L'effet est une amélioration : une création sur un article verrouillé ne bloque plus les autres
     créations ni les clôtures, qui attendaient le compteur. Mesures du test cible sur la correction : création
     médiane 0,9 à 1,9 s, clôture médiane 2,6 à 4 s (avec `MESURE=0`, poste chargé : ce sont des repères, pas des
     mesures).
   - Décision : rien à corriger.

8. **Ordre compteur puis fiche** (annulation `clonePrevente`, clôture VO scindée)
   - Codex : préexistant ; aucun nouveau cycle confirmé.
   - Reconfirmation : la clôture scindée tient déjà les fiches avant `buildRefTmp`, donc pas de cycle. L'annulation a
     le même schéma que la copie, mais aucun cas n'est constaté.
   - Décision : suspecté, non corrigé.

9. **Test SQL : ordonnancement par `SLEEP`, nom de base fixe**
   - Codex : limites du test.
   - Reconfirmation : exact. Le script est lancé seul, par une seule session ; la preuve principale reste le test cible
     de l'écran.
   - Décision : limite notée.

10. **Test cible : périmètre du compteur**
    - Codex : faux positifs possibles avec d'autres postes, un autre emplacement ou le passage de minuit.
    - Reconfirmation : domain2 / leana ne sert qu'à ce test, sous verrou. La copie de vente est contrôlée vente par
      vente. Un rejeu passant minuit ferait échouer le test, pas réussir à tort.
    - Décision : limite notée.

11. **`createPreventeCopy` et `copyDevis`**
    - Codex : inversion présente dans le code ; préexistante ; grave.
    - Reconfirmation : exact à la lecture. Aucun test ne le fait échouer ; la session principale a demandé de n'y
      toucher que sur un test qui échoue.
    - Décision : suspecté. Test proposé : copie et clôture simultanées sur le même article, comme le test cible.

12. **1467 à la première vente du jour, puis NPE**
    - Codex : la propagation est confirmée (`buildRefTmp` rend null, NPE dans `initVente`) ; la cause moteur reste à
      reproduire.
    - Reconfirmation : vu une fois (14/12 00:12, 29 créations refusées). Non reproduit ni par 10 sessions SQL, ni par
      `COMPTEUR_NEUF=1` (450 créations sur 450, sur l'ancien code comme sur la correction).
    - Décision : suspecté, non corrigé. Le test qui le prouverait : un rejeu au vrai passage de minuit.
