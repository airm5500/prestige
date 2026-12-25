## Relecture de `git diff 4f1cae480 HEAD`

**Avis : validation déconseillée en l’état.** Les corrections de la première relecture sont globalement pertinentes, mais il reste notamment un risque d’interblocage SQL et des erreurs de calcul susceptibles de fausser le récapitulatif annuel de TVA.

Relecture statique en lecture seule, sans modification, sans connexion à la base et sans exécution de tests.

### Cautions et opérations simultanées

**1. Interblocage entre clôture et annulation — Critique — Introduit**

`SalesServiceImpl.java:1388, 1418, 4010, 4126, 7358`

Les deux opérations prennent les mêmes verrous dans un ordre inverse.

| Clôture d'une vente | Annulation d'une autre vente |
|---|---|
| Verrouille la caution | Verrouille le compteur journalier |
| Attend le compteur journalier | Attend la caution |

Scénario concret : deux postes travaillent sur la même caution, dans la même officine, le même jour. L’un clôture une vente pendant que l’autre en annule une. Chaque transaction peut attendre le verrou détenu par l’autre. InnoDB devra alors abandonner une transaction.

Le scénario K ajouté dans les tests couvre ces opérations simultanées, mais quatre répétitions ne garantissent pas que cet entrelacement particulier sera rencontré.

**2. Modification d’une vente déductible sans restitution de l’ancienne consommation — Critique — Préexistant**

`SalesServiceImpl.java:758, 4022, 4067, 7047, 7163–7187`

La modification d’une vente sous caution est autorisée. La nouvelle vente débite la caution, tandis que l’annulation de l’ancienne passe par `clonePreenregistrementTp`, qui retire la part de l’encours sans recréditer la caution.

Scénario concret :

- Caution initiale de 50 000 F.
- Première vente de 10 000 F, solde de 40 000 F.
- Modification de cette vente à 12 000 F.
- Nouveau débit de 12 000 F sans restitution des 10 000 F.

Le solde peut atteindre **28 000 F au lieu de 38 000 F**. La consommation enregistrée devient également incorrecte.

L’annulation ordinaire bénéficie du nouveau verrou, mais ce circuit distinct de modification reste problématique.

**3. Interblocage entre modification et annulation de la vente d’origine — Élevée — Introduit**

`SalesServiceImpl.java:533–534, 897, 1418, 4010, 4061`

La clôture d’une copie verrouille la caution avant de verrouiller la vente d’origine dans `refusClotureCopie`. L’annulation ordinaire verrouille d’abord la vente d’origine, puis sa caution.

Scénario concret : un poste valide la modification d’une vente sous caution pendant qu’un autre annule cette même vente d’origine. Les deux opérations peuvent se bloquer mutuellement.

Ce risque est distinct de celui du compteur journalier.

**4. Premier versement simultané insuffisamment protégé — Élevée — Préexistant, correction partielle**

`CautionTiersPayantServiceImpl.java:69–74, 88–95, 239–246`  
`V5.5.7__add_caution_tiers_payant.sql:8–9`

Le verrou n’est pris que lorsque la caution existe déjà.

Scénario concret : deux postes créent simultanément la première caution d’un même tiers payant. Les deux trouvent `null`, passent les contrôles et demandent chacun un mouvement de caisse avant de créer la caution.

La clé primaire et l’unicité du tiers payant empêchent la création de deux cautions, mais une opération peut échouer tardivement sur une contrainte SQL.

Je ne conclus pas à un mouvement de caisse orphelin si la transaction JTA est intégralement annulée. En revanche, la sérialisation des premiers versements reste incomplète.

**5. Versement et retrait légitimes confondus avec un doublon — Moyenne — Préexistant**

`CautionTiersPayantServiceImpl.java:481–492`  
`CaisseServiceImpl.java:858–867`

La protection contre les doubles mouvements compare notamment l’utilisateur, le type de mouvement, le mode de règlement et la valeur absolue du montant, sur quinze secondes.

Les versements et retraits de caution utilisent le même identifiant de type.

Scénario concret : un caissier verse 5 000 F sur une caution, puis retire 5 000 F d’une autre caution dix secondes plus tard. Le second mouvement peut être refusé comme doublon.

La caution reste normalement inchangée lors du refus. Le problème concerne le rejet d’une opération légitime.

**6. Montant de consommation négatif accepté par le contrôle de clôture — Élevée — Préexistant**

`CautionTiersPayantServiceImpl.java:156–162, 289–292`  
`SalesServiceImpl.java:4014–4015, 8284–8292`

`refusVente` vérifie uniquement que la part demandée ne dépasse pas le solde. Le débit utilise ensuite directement le `tpnet` transmis.

Scénario concret : pour un solde de 10 000 F, une clôture transmet une part de −2 000 F. Ce contrôle l’accepte. L’opération augmente alors le solde et diminue la consommation si elle atteint `updateCaution`.

Cela peut également rendre le contrôle de changement de type incohérent si la consommation revient artificiellement à zéro. Le calcul normal de l’interface produit une part positive, mais cette méthode ne garantit pas elle-même cet invariant.

### Récapitulatif annuel de TVA

**7. Annulation d’un mois précédent neutralisée — Critique — Préexistant dans le calcul TVA, repris par le nouveau récapitulatif**

`BalanceServiceImpl.java:1118–1127, 1147–1153`  
`RecapTvaServiceImpl.java:39–48`

`computeFlagedAmount` ramène à zéro un montant TTC inférieur au montant à retirer, y compris lorsque ce dernier vaut zéro.

Scénario concret :

- Janvier, vente de 11 800 F TTC à 18 %, soit 1 800 F de TVA.
- Février, annulation ordinaire de cette vente, sans autre vente à ce taux.
- Le TTC de février vaut −11 800 F avant traitement.
- La méthode le transforme en zéro.

Le récapitulatif annuel conserve ainsi **1 800 F de TVA exigible au lieu de zéro**.

La somme annuelle des douze mois rend particulièrement visible cette anomalie lors des annulations intermensuelles.

**8. Montant à retirer déduit excessivement sur plusieurs taux — Élevée — Préexistant, repris par le récapitulatif**

`BalanceServiceImpl.java:1118–1127, 1135–1149`

Dans la branche où le montant TTC est insuffisant, le code remet `montantTTC` à zéro avant de le soustraire du montant restant à retirer.

Scénario concret :

- Premier taux, 3 000 F TTC.
- Deuxième taux, 10 000 F TTC.
- Montant à retirer, 5 000 F.

Après le premier taux, il devrait rester 2 000 F à retirer. Le code conserve 5 000 F et retire donc 8 000 F au total.

L’erreur peut affecter simultanément le chiffre d’affaires taxable et la TVA exigible.

**9. Retraits provenant d’un autre emplacement — Élevée — Préexistant, repris par le récapitulatif**

`BalanceServiceImpl.java:127–128, 144, 1575–1585`

La requête principale de TVA filtre les ventes par emplacement. La requête `FLAGED_AMOUNT` utilisée ensuite ne comporte aucun filtre d’emplacement.

Scénario concret : l’officine A possède 100 000 F de ventes et l’officine B possède 20 000 F de montants marqués sur la même période. Le calcul de A peut retirer les 20 000 F de B.

Le récapitulatif annuel hérite de cette contamination entre emplacements.

**10. Mois incomplet présenté comme un mois sans ventes — Élevée — Préexistant, repris par le récapitulatif**

`BalanceServiceImpl.java:807–811`  
`RecapTvaServiceImpl.java:39–48`  
`RecapTva.java:58–65`

En cas d’exception SQL dans `findTvas`, la méthode journalise l’erreur et renvoie une liste vide.

Scénario concret : la requête de mars échoue ponctuellement. Le tableau annuel peut afficher mars à zéro et le tableau par taux omettre complètement ce mois, alors que les onze autres mois sont présents.

La TVA déductible de mars peut néanmoins être conservée puisque sa requête est indépendante. Le résultat annuel paraît valide malgré des données manquantes.

**11. TVA déductible future intégrée contrairement aux ventes futures — Moyenne — Introduit**

`RecapTvaServiceImpl.java:24–27, 39–47, 53–58`

Les mois futurs sont explicitement ignorés pour les ventes. La requête des bons de livraison couvre, elle, toute l’année civile.

Scénario concret : un bon clôturé comporte par erreur une date de livraison dans un mois futur. Sa TVA déductible apparaît immédiatement dans le récapitulatif alors que ce mois est ignoré pour l’exigible.

Ce défaut suppose la présence d’un bon clôturé portant une date future en base.

### Régressions de facturation présentes dans le diff

**12. Retour des réponses asynchrones périmées — Élevée — Introduit par régression**

`src/main/webapp/general/app/view/sm_user/editfacture/action/add.js:58–69, 272–290, 1589–1595`

Le diff retire la protection qui écartait les réponses d’une ancienne demande lorsque la liste avait déjà été rechargée.

Scénario concret : l’utilisateur recherche rapidement deux organismes successifs. La réponse du premier arrive après celle du second et peut remplacer la liste et les filtres mémorisés.

L’utilisateur risque de préparer une facture pour une sélection différente de celle qu’il vient de demander. Cette régression est extérieure au besoin des cautions, mais figure bien dans le différentiel demandé.

**13. Cases de sélection réactivables dans un mode qui facture toute la liste — Élevée — Introduit par régression**

`src/main/webapp/general/app/view/sm_user/editfacture/action/add.js:433, 764–771, 1303–1309, 1607, 1753–1764`

Le diff retire `hideable: false`, le masquage immédiat de la colonne et un masquage lors du changement de mode.

Scénario concret : hors sélection massive, l’utilisateur réaffiche les cases par le menu des colonnes et coche seulement certains organismes. La génération peut néanmoins traiter l’ensemble de la liste.

Les tests de sélection de factures correspondants ont également été fortement réduits dans ce diff.

### Vérification des corrections précédentes

| Correction | Verdict |
|---|---|
| Verrou avant contrôle du type à la clôture | **Correcte**, sous réserve des interblocages signalés |
| Conservation de la marque de rappel après refus | **Correcte** |
| Verrou avant versement sur caution existante | **Correcte** |
| Deux ventes simultanées sur une même caution | **Correcte** pour le solde |
| Annulation simultanée à une vente | **Partielle**, ordre des verrous à corriger |
| Actualisation de l’écran avec les chiffres du PDF | **Correcte** dans le parcours normal |
| Renforcement des scénarios G, J et K | **Pertinent**, couverture encore incomplète |
| Migration des anciennes cautions en déductibles | **Correcte** |
| Compatibilité des anciens clients sans champ `deductible` | **Correcte** |
| Refus du changement de type avec consommation non nulle | **Correct** |

Je n’ai pas identifié de déduction directe d’une caution informative dans le parcours normal de calcul et de clôture, ni de double comptabilisation propre à la nouvelle agrégation annuelle des avoirs et annulations.

Le changement inverse, d’informative vers déductible après calcul de la vente, conserve volontairement la vente dans le circuit facturable ordinaire. Ce comportement est désormais explicitement couvert par le scénario G. Je ne le classe donc pas comme régression.

**Priorités avant validation :** corriger les points 1 à 3 pour les cautions, 7 à 10 pour la TVA, puis rétablir les protections de facturation supprimées aux points 12 et 13.

Aucun fichier modifié.