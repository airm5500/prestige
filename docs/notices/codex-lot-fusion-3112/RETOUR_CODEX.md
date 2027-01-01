## Contre-vérification de la finale 8 avec la fusion de produits

Branche vérifiée `PRES-/lot-fusion-3112`, commit `4c3ffcb84`. Les deux parents correspondent bien à `2c7a03ad5` et `74f9eea8b`. Le diff sous `src/main` comporte 26 fichiers modifiés. `git diff --check` ne signale aucune anomalie.

**Deux anomalies fonctionnelles bloquantes sont confirmées.** Une troisième dépend de la structure réelle de la base installée.

### Corrections du dernier commit 74f9eea8b

1. **ÉCARTÉ — Gravité élevée — Rattrapage d'UG sur une fiche absorbée (retour 4, point 1).**

   `RattrapageUgService.java:233-240` · `FusionProduitService.java:54-62`

   Le produit est verrouillé et rafraîchi avant la recherche d'une fusion active. Seules les fiches sources d'une fusion `FAITE` sont refusées. Une fiche jamais fusionnée, une cible ou une ancienne source dont la fusion est annulée restent admissibles.

   **Test probant.** Rattraper deux UG sur chacune de ces quatre catégories, avec puis sans augmentation du stock. Vérifier le refus uniquement pour la source actuellement absorbée et l'absence d'écriture après refus.

2. **ÉCARTÉ — Gravité élevée — Faux refus du livré non facturé (retour 4, point 2).**

   `FusionProduitService.java:325-330` · `LivreNonFactureService.java:192-194,241-243,302`

   Le contrôle utilise désormais `quantite_entree` et déduit les opérations non annulées. Il correspond au calcul métier du reste à régulariser.

   **Test probant.** Déclarer dix boîtes, en réceptionner six, puis en régulariser successivement cinq et six. La fusion doit être refusée au premier stade et acceptée au second.

3. **ÉCARTÉ — Gravité moyenne — Suggestions de réserve terminées (retour 4, point 3).**

   `FusionProduitService.java:335-340` · `TSuggestionReserveDetail.java:42-59,105`

   Le contrôle distingue maintenant l'état de la ligne de celui de l'en-tête. Les états `PROPOSEE`, `MODIFIEE` et `ECHEC` restent bloquants. Les lignes `TRAITEE`, `SUPPRIMEE` et `ANNULEE` sont ignorées.

   **Test probant.** Conserver une suggestion `EN_COURS` grâce à un deuxième produit, puis tester successivement les six états sur le premier produit.

4. **ÉCARTÉ — Gravité élevée — Réouverture d'une facture de livré non facturé après absorption (retour 4, point 4).**

   `LivreNonFactureService.java:837-853` · `FusionProduitService.java:54-62`

   Le contrôle intervient après verrouillage des produits et avant modification de la facture. Une seule source absorbée suffit à refuser l'annulation de l'ensemble.

   **Test probant.** Préparer une facture comportant A et C, fusionner A dans B, puis annuler la facture. Vérifier que ni A ni C ne sont modifiés. Refaire après annulation de la fusion, puis avec deux produits jamais fusionnés.

### Rencontre avec la finale 8

5. **ÉCARTÉ — Gravité critique — Régression du refus d'annulation d'un BL avec retour fournisseur.**

   `RetourFournisseurServiceImpl.java:446-453` · `RetoursDuBl.java:85-106` · `EtatControlBonServiceImpl.java:204-207` · `EtatControleAchatService.java:74-76`

   Le contrôle de la finale 8 reste présent côté serveur, avant la création du retour intégral. Le BL et ses lignes sont verrouillés. La fusion ne modifie pas ce parcours.

   **Test probant.** Réceptionner dix boîtes, en retourner trois, puis demander l'annulation intégrale du BL. Répéter avec un retour engagé et avec un retour annulé. Contrôler également le refus par appel direct à l'API.

6. **CONFIRMÉ — Gravité critique — Annulation d'un ancien BL sur une fiche absorbée.**

   `RetourFournisseurServiceImpl.java:446-478,484-497` · `MvtProduitServiceImpl.java:2218-2253` · `FusionProduitService.java:613-625,692-695`

   Le nouveau contrôle d'absorption du point 4 concerne la facture de régularisation. Il manque dans l'annulation intégrale d'un BL ordinaire.

   Exemple précis :

   - A possède dix boîtes provenant d'un BL clôturé, B en possède cinq.
   - La fusion transfère les dix boîtes. A passe à zéro, B à quinze.
   - L'annulation du BL retrouve encore la ligne de stock active de A.
   - Le calcul `sockInit - intQTERECUE` produit **A = −10 et B = 15**.

   Les lots transférés sur B risquent également d'échapper à la mise hors service, puisque celle-ci recherche les identifiants des produits du BL initial.

   **Test probant.** Exécuter ce scénario avec un BL ordinaire sans retour fournisseur, sans livré non facturé et avec un lot. Contrôler les deux stocks, les UG, les lots, les mouvements et le statut du BL. L'annulation doit être refusée avant toute écriture.

7. **SUSPECTÉ — Gravité moyenne — Sous-estimation des ventes dans le réapprovisionnement.**

   `StockReapproServiceImpl.java:183,197` · `SuiviStockVenteRessource.java` (méthode `statVenteFamille`) · `VentesFusionnees.java:1-54`

   L'addition des ventes historiques des fiches absorbées est prévue dans les statistiques de la fiche article. Les requêtes de réapprovisionnement examinées filtrent les produits actifs et regroupent les ventes par identifiant de produit. La demande historique de A peut donc disparaître du calcul de B.

   **Test probant.** Donner à A 90 ventes sur la période de référence et à B dix ventes. Fusionner A dans B, puis recalculer l'état de réapprovisionnement. Comparer la consommation et la proposition obtenues à celles d'une fiche unique ayant vendu 100 unités.

8. **ÉCARTÉ pour le parcours courant — Gravité élevée — Confusion entre vente dépôt et stock officine.**

   `ContexteVenteDepot.java:31-40` · `SalesServiceImpl.java:2048-2083` · `MvtProduitServiceImpl.java:193-211` · `FusionProduitService.java:144-148,613-625`

   La vente utilise son emplacement effectif. La fusion transfère les quantités emplacement par emplacement. Le suivi journalier modifié filtre également les mouvements de début et de fin par emplacement.

   **Test probant.** Placer A et B à l'officine et au dépôt avec quatre stocks différents. Fusionner, vendre deux unités de B depuis le dépôt avec un opérateur de l'officine, puis comparer les quatre stocks et les mouvements journaliers. Seul le dépôt doit diminuer.

### Concurrence et intégrité du stock

9. **CONFIRMÉ — Gravité critique — Perte de stock par clôture d'un ajustement V2 préparé avant fusion.**

   `AjustRessource.java:38,46,70-79` · `MouvementProduitImpl.java:270,375-400` · `FusionProduitService.java:309-313`

   Le refus des ajustements ouverts porte sur la source uniquement. La clôture V2 réapplique directement le stock final mémorisé à la saisie.

   Exemple précis :

   - B possède dix boîtes. Un ajustement de +2 est préparé, avec un stock final mémorisé de douze.
   - A possède cinq boîtes et est fusionné dans B. B passe à quinze.
   - La clôture V2 charge le stock courant et le remplace par douze.
   - Le résultat attendu était dix-sept. **Les cinq boîtes transférées sont perdues dans le stock disponible.**

   Le verrou optimiste ne protège pas ce scénario lorsque la clôture charge la version actualisée après la fusion.

   **Test probant.** Exécuter cette séquence par `v2/ajustement`, puis la reproduire avec un ajustement préparé avant l'annulation d'une fusion. Comparer avec la clôture V1, qui recalcule à partir du stock courant dans `MvtProduitServiceImpl.java:936-955`.

10. **ÉCARTÉ pour l'écrasement simple — Gravité critique — Vente ordinaire simultanée à une fusion.**

    `FusionProduitService.java:576-585,483-490` · `MvtProduitServiceImpl.java:180-211` · `SalesServiceImpl.java:2062-2069` · `TFamilleStock.java:71-78`

    La fusion verrouille les fiches puis les stocks et incrémente `VERSION`. La vente rafraîchit ses entités sous verrou pessimiste. Ces mécanismes protègent le parcours courant contre une réécriture silencieuse d'un stock ancien.

    **Test probant.** Synchroniser deux transactions indépendantes, l'une fusionnant cinq unités dans B qui en possède dix, l'autre vendant trois unités de B. Répéter les deux ordres de validation. Si les deux opérations réussissent, B doit terminer à douze.

11. **SUSPECTÉ — Gravité élevée — Entrée en stock concurrente et annulation de fusion.**

    `CommandeServiceImpl.java:980-1001` · `FusionProduitService.java:740-771,835-865` · `TFamilleStock.java:71-78`

    L'entrée en stock peut utiliser une collection de stocks préchargés. L'annulation de fusion verrouille les lignes mais effectue aussi des lectures ordinaires pour décider si les stocks ont changé. Le résultat dépend de l'isolation transactionnelle effective, du moment de création de la vue de lecture et du traitement des conflits de version.

    Je ne confirme pas une perte silencieuse sur ce parcours par la seule lecture du code.

    **Test probant.** Après fusion de cinq unités dans B, suspendre une réception de sept unités avant son écriture, puis lancer l'annulation. Inverser ensuite l'ordre des transactions. Vérifier qu'une réception déjà validée interdit l'annulation ou que les deux opérations sérialisées conservent exactement les sept unités reçues, avec des mouvements cohérents.

12. **SUSPECTÉ — Gravité élevée — Visibilité d'une fusion concurrente pendant le rattrapage d'UG ou l'annulation d'une facture.**

    `FusionProduitService.java:54-62` · `RattrapageUgService.java:233-240` · `LivreNonFactureService.java:837-850`

    La recherche `ficheAbsorbee` est une lecture SQL ordinaire effectuée après acquisition du verrou produit. Sous une isolation à vue de lecture répétable déjà ouverte, cette recherche pourrait ignorer une fusion validée pendant l'attente du verrou.

    **Test probant.** Ouvrir une transaction de rattrapage et effectuer ses premières lectures. Bloquer ensuite son acquisition du produit derrière une fusion concurrente. Valider la fusion, reprendre le rattrapage et contrôler le refus. Répéter sous l'isolation réellement configurée en pharmacie.

### Droits et emplacement

13. **CONFIRMÉ — Gravité moyenne — Historique accessible sans `P_FUSION_PRODUIT`.**

    `FusionProduitRessource.java:47-110` · `FusionProduitService.java:933-963`

    | Route | Contrôle serveur |
    |---|---|
    | `GET droits` | Session et consultation du droit |
    | `GET fiche/{id}` | Droit exigé |
    | `GET recherche` | Droit exigé |
    | `POST apercu` | Droit exigé |
    | `POST executer` | Droit exigé |
    | `POST annuler/{id}` | Droit exigé |
    | `GET historique/{id}` | Session uniquement |

    L'exception de l'historique est volontaire dans le commentaire de la ressource. Elle donne cependant accès aux prix d'achat, aux anciennes valeurs, aux utilisateurs et aux quantités transférées. L'exigence d'un droit sur chaque route métier n'est donc pas satisfaite.

    **Test probant.** Appeler les sept routes avec une session valide dépourvue du privilège. Vérifier particulièrement le contenu retourné par `historique` et l'impossibilité d'exécuter ou d'annuler une fusion.

14. **CONFIRMÉ — Gravité élevée — Limite d'emplacement absente du serveur.**

    `FamilleManager.js:162` · `FusionProduitRessource.java:56-110` · `FusionProduitService.java:64,568-585,822-842`

    Le raccourci de la fiche article impose l'emplacement `1`. Les opérations serveur vérifient le privilège sans imposer cet emplacement à l'utilisateur. La constante `EMPLACEMENT_OFFICINE` sert notamment aux réserves, sans constituer une autorisation d'accès.

    Un utilisateur de dépôt disposant du droit peut donc demander une fusion globale qui touche aussi l'officine.

    **Test probant.** Affecter temporairement le droit à un utilisateur de dépôt sur une base isolée. Appeler directement `apercu`, `executer` et `annuler`. Si la restriction à l'officine est exigée, les trois opérations doivent être refusées sans écriture.

### Migration V9.2.4

15. **SUSPECTÉ — Gravité élevée — Durée de migration sur une grosse table `hmvtproduit`.**

    `V9.2.4__fusion_produits.sql:97-103` · `V9.2.3__rattrapage_ug.sql:31`

    Sur une pharmacie n'ayant jamais reçu la fusion, le type 15 doit déjà correspondre aux UG et la nouvelle table de fusion est vide. Les quatre `UPDATE` ne doivent modifier aucun mouvement.

    L'absence de ligne modifiée ne démontre toutefois pas l'absence de parcours coûteux. Le plan réel dépend du moteur, de sa version, des index et de l'optimisation de la condition `EXISTS`.

    **Test probant.** Sur une copie représentative de plusieurs millions de mouvements, relever `EXPLAIN UPDATE`, la durée, les lignes examinées et les attentes de verrou pour chacune des quatre instructions. Vérifier zéro mouvement modifié. Aucune durée chiffrée fiable ne peut être annoncée sans cette mesure.

16. **ÉCARTÉ pour une pharmacie standard — Gravité élevée — Rejeu complet de la migration.**

    `V9.2.4__fusion_produits.sql:6-45,46-92,97-104`

    Les insertions sont protégées contre les doublons, les tables sont créées conditionnellement et la reprise des anciens mouvements dépend du libellé historique du type 15. Sur une base standard sans ancienne fusion, aucune conversion des mouvements UG n'est attendue.

    **Test probant.** Exécuter deux fois le SQL sur une copie de finale 8. Comparer les mouvements par UUID, les types 15 à 19, les privilèges, les associations de rôles et le menu après chaque passage.

17. **CONFIRMÉ — Gravité élevée sur les anciennes bases d'essai — Reprise interrompue non idempotente.**

    `V9.2.4__fusion_produits.sql:97-104`

    Le point 7 du retour 4 reste présent. Le marqueur `15 = FUSION SORTIE` est modifié après les quatre déplacements. Si les premières instructions sont validées séparément avant une interruption, la reprise peut décaler une seconde fois les mêmes mouvements.

    Ce scénario ne concerne pas directement une pharmacie n'ayant jamais reçu la fusion.

    **Test probant.** Sur une ancienne base d'essai, interrompre après validation du déplacement 17 vers 18, puis reprendre intégralement. L'ancien mouvement 17 doit terminer en 18, jamais en 19.

18. **CONFIRMÉ sous condition de structure — Gravité critique — Incompatibilité avec un index unique sur `hmvtproduit.pkey`.**

    `FusionProduitService.java:462-469,618-625` · `V5.3.7__REMOVE_UNIQUE_CONSTRAINT.sql:1` · `V8.0.1__hmvtproduit_index_en_double.sql:7-28` · `V9.2.4__fusion_produits.sql:1-104`

    Chaque mouvement de fusion reçoit le même `pkey`, égal à l'identifiant de la fusion. Une seule opération avec du stock crée au minimum deux mouvements portant cette valeur.

    V5.3.7 supprime normalement l'index unique, mais V8.0.1 reconnaît explicitement l'existence de bases où il subsiste. V9.2.4 ne vérifie ni ne corrige cette différence.

    Sur une telle base, la deuxième insertion échoue pour clé dupliquée. La migration peut donc réussir alors que la première fusion réelle échoue.

    **Test probant.** Examiner `SHOW INDEX FROM hmvtproduit`, puis exécuter la même fusion avec et sans index unique sur la seule colonne `pkey`. Contrôler aussi le rollback intégral en cas d'échec.

19. **SUSPECTÉ — Gravité moyenne — Conformité stricte des tables existantes.**

    `V9.2.4__fusion_produits.sql:46-92` · `FusionProduitService.java:474-479,600-610`

    `CREATE TABLE IF NOT EXISTS` ne garantit pas qu'une table homonyme existante comporte les colonnes, longueurs, index et contraintes attendus. Sur une pharmacie réellement vierge de toute fusion, les deux tables seront créées selon le DDL fourni. Une ancienne structure divergente restera inchangée.

    **Test probant.** Comparer `SHOW CREATE TABLE` et `information_schema` après migration sur une base vierge et une ancienne base d'essai. Activer le mode SQL strict, puis tester des fiches aux longueurs maximales, une fusion multi-emplacement et son annulation.

### Limites et décision

20. **CONFIRMÉ — Limite de vérification — Tests fonctionnels non exécutés.**

    `FusionProduitService.java:568-696,822-920` · `V9.2.4__fusion_produits.sql:1-104`

    Relecture statique en lecture seule. Les tests transactionnels, les migrations et les mesures de performance nécessitent des écritures sur une base isolée. Je ne les ai pas exécutés. Aucun fichier du projet ni aucune donnée n'ont été modifiés par mes commandes.

**Bilan.** Les quatre corrections de `74f9eea8b` sont cohérentes dans les scénarios séquentiels examinés. Elles ne suffisent pas à sécuriser l'intégration avec la finale 8.

Les points **6 et 9** justifient à eux seuls le refus de fusionner en l'état. Le point **18** mérite également un contrôle impératif de la structure des bases destinataires avant livraison.

**NON FUSIONNABLE**