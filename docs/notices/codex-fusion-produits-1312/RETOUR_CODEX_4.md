# Retour de Codex 4 (relecture en lecture seule, 31/12/2026)

34 010
1. **Confirmé — Gravité élevée — Rattrapage d’UG possible après la fusion sur la fiche absorbée.**  
   `FusionProduitService.java:305,465,675` ; `RattrapageUgService.java:233-235,270-276,498-504` ; `MouvementProduitImpl.java:800-807`.  
   La fusion désactive la fiche absorbée mais conserve sa ligne de stock active. Le rattrapage vérifie le statut du stock sans vérifier celui du produit. Un ancien BL clôturé peut donc permettre de recréer du stock sur la fiche désactivée.  
   **Test probant.** Fusionner A dans B, puis rattraper deux UG avec stock sur un ancien BL de A. Vérifier que l’opération est refusée et que le stock de A reste nul.

2. **Confirmé — Gravité élevée — Faux refus sur le livré non facturé.**  
   `FusionProduitService.java:308-312` ; `LivreNonFactureService.java:192-194,241-243,302`.  
   La fusion compare les opérations actives à `n.quantite`, alors que le service métier calcule le reste avec `n.quantite_entree`. Ces deux valeurs peuvent différer.  
   **Test probant.** Déclarer dix boîtes non facturées, en réceptionner six effectivement et régulariser les six. Le reste métier vaut zéro, mais la fusion refuse encore la fiche.
3. **Confirmé — Gravité moyenne — Faux refus sur les suggestions de réserve.**  
   `FusionProduitService.java:318-321` ; `TSuggestionReserveDetail.java:42-59` ; `DecochageReserve.java:66-67`.  
   Le contrôle examine uniquement le statut de l’en-tête. Une ligne `TRAITEE`, `SUPPRIMEE` ou `ANNULEE` bloque encore la fusion lorsque d’autres lignes maintiennent la suggestion ouverte.  
   **Test probant.** Créer une suggestion `EN_COURS` comportant A déjà traitée et B encore proposée. Fusionner A dans C. La ligne terminée de A ne devrait plus bloquer.
4. **Confirmé — Gravité élevée — Réouverture possible d’un livré non facturé après absorption.**  
   `FusionProduitService.java:308-312` ; `LivreNonFactureService.java:813-817,837-844,872-894`.  
   Une fiche entièrement régularisée peut être absorbée. L’annulation ultérieure de sa facture réouvre les quantités à régulariser et recalcule le prix moyen sur l’ancienne fiche. Le verrouillage du produit ne vérifie pas son statut.  
   **Test probant.** Régulariser entièrement A avec une facture non réglée, fusionner A dans B, puis annuler cette facture. Contrôler la réapparition des quantités à régulariser sur A et les prix moyens des deux fiches.
5. **Suspecté — Gravité élevée — Rejeu du prix moyen avec une fusion dans la même seconde.**  
   `LivreNonFactureService.java:648-665,695-705,724-726` ; `LivreNonFacture.java:208-215` ; `FusionProduitService.java:604-605`.  
   Le rejeu départage une facture et une entrée de même seconde par égalité des stocks. Une fusion intermédiaire de type 17 peut rompre cette égalité.  
   **Test probant.** Dans la même seconde, enregistrer une facture avec un stock de 10, fusionner cinq boîtes, puis réceptionner dix boîtes payantes avec un stock initial de 15. Annuler la facture. Comparer le prix moyen obtenu à celui du même scénario avec les opérations espacées de deux secondes. L’entrée risque d’être considérée comme antérieure à la facture et exclue du rejeu.
6. **Écarté pour le cas chronologique ordinaire — Gravité potentielle élevée — Prix moyen de la fiche gardée.**  
   `FusionProduitService.java:602-605,671-674` ; `RattrapageUgService.java:379-400` ; `LivreNonFactureService.java:593-600,646-668`.  
   La fusion ne modifie pas directement le prix moyen. Les entrées suivantes disposent de leur stock initial réel, et la recherche du stock minimal inclut les mouvements de fusion. Je n’ai pas identifié d’erreur systématique lorsque les opérations sont temporellement distinctes.  
   **Test probant.** Comparer deux scénarios avec rattrapage, fusion, réception puis annulation du rattrapage, avec et sans rattrapage initial. Répéter avec une facture de régularisation.
7. **Confirmé — Gravité élevée — Migration non sûre après interruption partielle.**  
   `V9.2.4__fusion_produits.sql:97-104`.  
   L’ordre descendant est correct pour une exécution complète. Cependant, le marqueur de reprise reste `15 = FUSION SORTIE` jusqu’à la dernière instruction. Une interruption après le déplacement de 17 vers 18 permet au redémarrage de déplacer ces mêmes mouvements de 18 vers 19.  
   **Test probant.** Sur une ancienne base d’essai, exécuter la migration jusqu’au déplacement de 17 vers 18, interrompre, puis reprendre intégralement. Vérifier chaque mouvement par son UUID. Un ancien 17 doit terminer en 18.
8. **Écarté pour une exécution complète — Gravité potentielle critique — Migration et clé étrangère.**  
   `V9.2.3__rattrapage_ug.sql:31` ; `V9.2.4__fusion_produits.sql:6-14,97-104` ; `FlywayStartupBean.java:88-89`.  
   Les types destinataires existent avant la modification des mouvements. Le déplacement descendant évite les doubles décalages pendant une exécution normale. Le filtre sur `pkey` protège les mouvements étrangers à la fusion. Après réussite, le changement de libellé du 15 empêche une deuxième reprise. Flyway ignore également les migrations manquantes.  
   **Test probant.** Migrer une base neuve, une base du 30/12 et une ancienne base d’essai contenant les quatre mouvements. Rejouer intégralement le SQL, avec les clés étrangères actives, et comparer les mouvements avant et après le deuxième passage.
9. **Écarté — Gravité potentielle élevée — Confusion résiduelle entre le type 15 et la fusion.**  
   `FusionProduitService.java:42-45,729` ; `ProduitServiceImpl.java:816,856-862,961,1001-1006` ; `CumulMouvements.java:87` ; `invariants-base.js:50-53,88-89`.  
   Les références examinées distinguent correctement le type 15 signé des mouvements 16 à 19. Aucun ancien classement de fusion en 15 identifié dans les traitements examinés, écrans ou exports recherchés.  
   **Test probant.** Produire les cinq types, y compris une annulation d’UG négative. Comparer stock à date, cumul, suivi complet, PDF, tableau de bord et validateur.
10. **Écarté — Gravité potentielle élevée — Conditions du rattrapage actif et de la mise à jour rapide.**  
    `FusionProduitService.java:305-307,314-317` ; `ReserveServiceImpl.java:1433,1451,1554`.  
    La condition `annule_le IS NULL` correspond au rattrapage actif. Le statut `A_VALIDER` correspond aux lignes de réserve encore validables, avec contrôle des identifiants du produit courant et du produit source.  
    **Test probant.** Tester successivement un rattrapage actif puis annulé, ainsi qu’une ligne de réserve à valider puis validée, en plaçant alternativement la fiche absorbée dans les deux colonnes produit.
11. **Suspecté — Gravité moyenne — Historique et opérations encore exploitables.**  
    `V8.6.0__maj_reserve_inventaire.sql:26` ; `V8.6.5__reprise_historique.sql:7` ; `V8.6.6__taches_internes.sql:9` ; `V8.7.0__suggestion_reserve_tentative.sql:6` ; `V8.7.3__ligne_import_a_verifier.sql:6` ; `V8.8.3__prix_vente_non_reportes.sql:6` ; `V8.8.5__desactivation_invendus_lots.sql:19` ; `V9.1.6__constats_livraison.sql:24`.  
    Je n’ai pas identifié de nouvelle table imposant avec certitude un transfert supplémentaire. La conservation des références historiques est cohérente. Les opérations susceptibles d’être rouvertes méritent néanmoins un contrôle, notamment les tentatives de suggestion, les associations d’import et la restauration des invendus.  
    **Test probant.** Préparer chaque opération avant fusion, puis tenter sa reprise, sa restauration ou son annulation après absorption. Vérifier qu’aucune ne réactive A ou ne recrée de stock sur A.
12. **Confirmé — Gravité moyenne — Couverture insuffisante des nouveaux tests.**  
    `test-fusion-tables-3112.js:82-92,160-162`.  
    Les cas observés ne couvrent pas les différences entre quantité déclarée et quantité entrée, ni les lignes terminées d’une suggestion encore ouverte. Le succès annoncé des vingt contrôles ne permet donc pas d’écarter les anomalies des points 2 et 3.  
    **Test probant.** Ajouter les scénarios décrits aux points 1 à 5 et le scénario d’interruption du point 7.
13. **Confirmé — Limite de vérification — Tests fonctionnels et unitaires non rejoués.**  
    `test-fusion-tables-3112.js:37-42` ; `test-rattrapage-ug-3012.js:51-52`.  
    Les tests E2E écrivent en base, et Maven produit des fichiers de compilation. Je ne les ai pas exécutés afin de respecter la lecture seule stricte. Les six scripts `test-fusion-*.js`, le script de rattrapage UG et le validateur passent tous `node --check`. `git diff --check 62101de6a..HEAD` ne signale aucune anomalie. Aucun fichier ni aucune donnée modifiés.
**Conclusion :** je considère les points 1 à 4 comme prioritaires avant livraison. Les points 5 et 7 nécessitent également une validation sur une base d’essai isolée. Le décalage des types 16 à 19 paraît cohérent dans le code examiné.
