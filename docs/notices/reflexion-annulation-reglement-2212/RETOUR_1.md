# Annulation des règlements dans Prestige

**Ma recommandation est d'introduire une contre-passation datée du jour, liée au règlement d'origine, avec traitement distinct de la créance et de l'argent physique.** J'étendrais ce principe aux différés clients et aux fournisseurs, avec des règles propres à chaque circuit.

## 1. CONSTATÉ — Fonctionnement actuel

Les références Java sont relatives à `src/main/java`. J'abrège `bll/facture/reglementManager.java` en **RM** et `rest/service/impl/` en **SI**.

### Règlement d'une facture tiers payant

Le règlement produit plusieurs écritures interdépendantes.

| Écriture | Effet constaté | Preuve |
|---|---|---|
| `TDossierReglement` | Facture, organisme, montant, attendu, opérateur, dates, statut clôturé | RM:1969-1979 |
| `TDossierReglementDetail` | Ventilation du montant par ligne de facture et référence du bon | RM:1994-2000 |
| `TReglement` | Mode, banque, référence du dossier, date, statut, indicateur facture | RM:1525-1535, 2025-2040 |
| `TFactureDetail` | Augmentation du payé, diminution du restant, statut payé si soldé | RM:1551-1555, 1588-1592 |
| Bon tiers payant | Modification du reste et du statut de facturation | RM:1572-1583, 1648-1650 |
| Comptes et plafonds | Diminution conditionnelle des consommations mensuelles, réactivation possible | RM:1558-1567, 2181-2208 |
| `TFacture` | Cumul payé, restant, statut payé ou en cours | RM:1904-1917 |
| `TMvtCaisse`, `TCashTransaction` | Mouvement, pièce, ticket, mode, montant reçu et remis | RM:1919-1926, 2059-2108, 2151-2173 |
| `MvtTransaction` | Entrée de catégorie crédit, dossier, organisme et montants | RM:1930-1935, 2716-2740 |
| Journal et statistiques | Événement de caisse et procédure de consolidation | RM:1936-1937, 1474-1481 |

Une caisse ouverte est exigée, même pour les autres modes de règlement (RM:1511-1513, 2220).

Le groupe appelle les traitements complets ou partiels par facture et modifie également `TGroupeFactures.intPAYE` (RM:2252-2261, 2296-2319, 2443, 2603). Je n'ai pas identifié de référence commune persistée garantissant la reconstitution certaine d'un versement groupé.

### Existe-t-il une annulation ?

- **Facture tiers payant** — Je n'ai trouvé aucune annulation complète dans les circuits examinés. Les ressources exposent notamment règlement, consultation et impression (`rest/ReglementFactureRessource.java:301-437, 567-624, 825-860`). L'interface de suppression du groupe demande pourtant d'annuler préalablement les règlements (`rest/GroupeTierspayantRessource.java:487-500`).
- **Carnet de dépôt** — Circuit spécifique. Il crée `ReglementCarnet`, diminue `TTiersPayant.account`, puis crée dossier, règlement et mouvements (SI/ReglementServiceImpl.java:507-562). Aucune inversion complète identifiée.
- **Différé client** — Ventilation sur les dettes, avec verrouillage et mise à jour des restes (SI/ReglementServiceImpl.java:790-816, 902, 961-962). Aucune annulation de règlement identifiée. L'annulation de vente est distincte.
- **Fournisseur** — L'annulation existe déjà. Elle verrouille le règlement, refuse une seconde annulation, retranche les imputations des BL, marque le règlement annulé et génère une entrée si un mouvement de caisse existait (SI/achats/ReglementFournisseurServiceImpl.java:610-666). La méthode ne reçoit aucun motif.

## 2. SUPPOSÉ — Hypothèses métier

À confirmer avec le titulaire :

- Le versement d'une assurance peut couvrir plusieurs factures et plusieurs organismes d'un groupe.
- Un chèque peut être enregistré avant confirmation bancaire.
- Les recettes peuvent quitter le tiroir pour le coffre ou la banque avant découverte d'une erreur.
- Le titulaire souhaite conserver les états historiques et justifier les corrections lors d'un contrôle.

Ces hypothèses conditionnent notamment le traitement des espèces.

## 3. PROPOSÉ — Choix du mécanisme

| Solution | Appréciation |
|---|---|
| Suppression | À exclure. Destruction des preuves, références orphelines et rapprochements impossibles. |
| Annulation par statut seul | Insuffisante. Les anciennes périodes changeraient selon les filtres et plusieurs requêtes ignorent les statuts. |
| Contre-passation du jour | **À retenir.** Original conservé, correction identifiable, soldes recalculables, clôtures préservées. |

Je combinerais contre-passation et statut dérivé pour rendre l'historique immédiatement lisible.

### Traitement des situations

| Situation | Décision recommandée |
|---|---|
| Mauvaise facture ou organisme | Désimputer puis réimputer dans une opération atomique si l'argent est conservé. Vérifier le véritable débiteur. |
| Montant erroné | Contre-passer le règlement et enregistrer le montant exact. Justifier la différence physique éventuelle. |
| Date erronée | Rectification tracée de la date métier par écriture corrective. Aucune antidatation comptable. |
| Double saisie | Inverser uniquement le doublon après rapprochement avec la preuve du versement. |
| Chèque impayé | Événement spécifique « Chèque rejeté », réouverture de la créance, contre-écriture sur le mode chèque, justificatif bancaire. |
| Partiel suivi d'un second règlement | Conserver le second et retirer les imputations du premier si elles sont certaines et compatibles. |
| Groupe | Annulation globale atomique par défaut. Correction d'une facture isolée uniquement si la ventilation du versement est certaine. |
| Annulation d'une partie | En première version, privilégier l'annulation totale suivie d'une ressaisie assistée. Ultérieurement, autoriser une inversion ventilée plafonnée au montant encore réversible. |
| Écart ou perte définitive | Circuit de litige ou perte autorisée, sans encaissement fictif. |
| Caisse clôturée | Correction aujourd'hui, aucune modification de l'ancienne caisse. |
| Z, balance ou tableau déjà imprimés | Conserver les documents originaux. Faire apparaître la correction dans les états du jour et fournir un justificatif de rapprochement. |
| Facture modifiée depuis | Bloquer l'automatisme si les lignes, le débiteur ou les montants ne correspondent plus. Rapprochement supervisé. |
| Bordereau déjà édité | L'impression seule ne bloque pas. Conserver la version et identifier la réédition rectificative. Si transmis, tracer la régularisation externe. |

Exemple : facture de 100 000 F, règlements de 40 000 puis 35 000 F. L'annulation du premier laisse **35 000 F payés et 65 000 F dus**.

## 4. PROPOSÉ — Espèces et réalité du tiroir

C'est le point de contrôle essentiel.

| Situation réelle | Effet sur le tiroir |
|---|---|
| Argent rendu au payeur depuis la caisse ouverte | Sortie réelle du montant restitué. |
| Argent conservé et réaffecté | Zéro net. Désimputation et réimputation liées. |
| Argent conservé sans affectation immédiate | Zéro physique. Crédit non affecté au nom du payeur. |
| Encaissement fictif ou doublon dans la caisse encore ouverte | Réduction du théorique correspondant à l'entrée fictive. Aucun décaissement réel. |
| Doublon d'une caisse déjà clôturée | Zéro sur le tiroir actuel. Régularisation de l'écart historique séparée. |
| Argent au coffre ou déjà versé en banque | Zéro sur le tiroir actuel. Traiter la restitution sur le compte réellement utilisé. |
| Chèque ou virement rejeté | Zéro espèce. |

Une sortie physique exige une caisse ouverte, suffisamment approvisionnée, et une preuve de restitution. Interdire toute sortie automatique fondée uniquement sur le mode initial.

## 5. CONSTATÉ — Pièges techniques déterminants

- **Dates divergentes.** La date saisie peut différer de la création et de `mvtDate`, fixée aujourd'hui (RM:1975-1976, 2718-2720). Pilotage utilise `dt_REGLEMENT`, tableau de bord et ERP `dtCREATED`, balance `mvtdate` (SI/PilotageSql.java:264-271, DashBoardServiceImpl.java:170-180, ErpServiceImpl.java:375, BalanceServiceImpl.java:112).
- **Caisse et Z.** Le billetage additionne directement les mouvements par date de création et utilisateur. Le Z intègre les règlements et sorties signées (SI/BilletageServiceImpl.java:81, TicketZCalculs.java:32-44). Une inversion mal typée peut être ignorée ou déduite deux fois.
- **Existence historique.** La suppression de facture, l'avoir FNE, les litiges et les différés recherchent des dossiers ou détails existants, parfois indépendamment du solde (bll/facture/factureManagement.java:1000-1012, rest/service/fne/FneServiceImpl.java:508-513, SI/LitigeServiceImpl.java:156,202, SalesServiceImpl.java:732,845).
- **Plafonds et groupe.** Les branches ne modifient pas uniformément les quotas. Le groupe transmet au plafond le montant total de facture, même en partiel. Le cumul groupe partiel semble ajouter deux fois `_amount` (RM:2413-2423, 2437-2439, 2588-2603).
- **Atomicité.** Contrôle préalable sans verrou explicite, exceptions absorbées dans le groupe, procédure statistique dont l'échec est seulement imprimé (rest/ReglementFactureRessource.java:281-294, RM:1477-1481, 1516-1522, 2466-2469, 2625-2629). Le dossier peut même être retourné après échec de validation (RM:1940-1959).
- **Pertes.** Un litige peut réduire le restant indépendamment du payé (SI/LitigeServiceImpl.java:428-433). La formule simple « facture moins payé » devient insuffisante.

## 6. PROPOSÉ — Mise en œuvre et contrôle interne

Créer une opération d'inversion immuable avec référence originale, ventilation, motif obligatoire, auteur, horodatage serveur, justificatif, caisse concernée, situation physique et soldes avant/après.

- États dérivés `ACTIF`, `PARTIELLEMENT_ANNULÉ`, `ANNULÉ`. Refuser les doublons, dépassements, incohérences et dossiers historiques impossibles à reconstituer.
- Transaction unique, verrouillage ordonné des règlements, factures, lignes, comptes et caisse, contrôle d'idempotence. Recalculer les soldes nets, statuts, plafonds et disponibilité selon les effets réellement appliqués.
- Adapter toutes les requêtes d'existence au **montant net encore actif**, sans perdre l'historique. Réconcilier statistiques, exports, relevés et ERP.
- Écran depuis la liste des règlements, avec aperçu des conséquences et confirmation intégrée au bouton « Confirmer l'annulation de 40 000 F ».
- Droit dédié. Validation supplémentaire pour restitution d'espèces, ancienne clôture ou montant important. Pour une petite officine, permettre au titulaire d'agir seul avec revue quotidienne des exceptions.

Les fraudes principales sont le faux remboursement, l'annulation après détournement, la réouverture abusive d'un plafond et la dissimulation d'une perte. Prévoir journal inaltérable, justificatif des restitutions et état quotidien nominatif des annulations.

**Extension recommandée** aux différés avec restauration des dettes ventilées, aux carnets avec restauration du compte, et aux fournisseurs en renforçant l'existant. Chez ces derniers, une entrée d'espèces exige que l'argent soit effectivement revenu ou qu'une sortie fictive de la caisse ouverte soit corrigée.

## 7. Questions au titulaire

1. Quand un chèque est-il considéré comme encaissé ?
2. Qui peut annuler et à partir de quel montant faut-il un second visa ?
3. Acceptez-vous les versements non affectés et les annulations partielles ?
4. Comment sont tracés les transferts au coffre et en banque ?
5. Quelle procédure appliquez-vous aux pertes et aux bordereaux déjà transmis ?
6. Faut-il autoriser les corrections de règlements antérieurs à la mise en service du nouveau mécanisme ?

*Analyse statique en lecture seule. Aucun fichier modifié, build, serveur ou test lancé. Les effets réels de la procédure stockée et la cohérence des données historiques restent à vérifier avant déploiement.*