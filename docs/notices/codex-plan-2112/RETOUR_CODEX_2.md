# Seconde contre-vérification du plan du 21/12

**Verdict : BLOQUANT avant mise en production.**

Les principales corrections de droits et de filtrage RH sont satisfaisantes. Il reste toutefois une possibilité de suppression involontaire d'une vente dépôt et deux nettoyages de tests potentiellement destructeurs.

## 1. Vérification des six corrections

| Point | Verdict | Constat |
|---|---|---|
| Droits et statuts du bon de contrôle | ✅ Corrigé pour les droits | Restrictions `SHOW_VENTE` et `SHOW_ALL_ACTIVITY` conformes aux deux listes. Devis et ventes clôturées exclus. Réserve sur les états de saisie. |
| Filtrage RH | ✅ Corrigé | `comptesActifs` est demandé uniquement par l'onglet Employés. Son PDF applique le même filtre. Équipes, badges, absences, borne et terminal conservent leur fonctionnement. |
| Membres désactivés des groupes | ✅ Corrigé | Le remplacement des membres ne supprime désormais que les comptes actifs. |
| Déplacement de la colonne d'impression | ❌ Partiel | Le clic sur Imprimer est protégé. Les colonnes Modifier et Supprimer restent dépendantes de leur position. |
| Logo du second mode | ✅ Corrigé statiquement | Largeur de 36 px, positionnement CSS et restauration du bouton générique cohérents. Rendu réel à confirmer. |
| Tests renforcés | ⚠️ Partiel | Couverture améliorée, mais deux nouveaux nettoyages dangereux et plusieurs scénarios encore insuffisamment vérifiés. |

## 2. Anomalies restantes

### 🔴 Majeure — Suppression involontaire d'une vente dépôt

`DepotListCtr.js:79-105`  
`DepotVenteList.js:187-225`

Si l'utilisateur déplace la colonne d'impression du rang 11 au rang 9 :

- Imprimer passe au rang 9.
- Modifier passe au rang 10.
- Supprimer passe au rang 11.

Un clic sur **Modifier déclenche alors `onDelete()`**, qui envoie directement la requête de suppression.

Le nouveau garde-fou protège uniquement l'icône d'impression. Il faut identifier chaque action indépendamment de son rang.

### 🔴 Majeure — Nettoyage Tedis potentiellement destructeur

`test-import-tedis-10-colonnes-2112.js:18-21,72`

Le nettoyage supprime toutes les commandes du grossiste Tedis créées depuis le début du test, avec leurs lignes et leurs traces.

Une commande légitime créée simultanément par un autre utilisateur peut être supprimée. Le nettoyage doit cibler exclusivement les identifiants produits par le test.

### 🔴 Majeure — Nettoyage RH trop large

`test-utilisateurs-desactives-2112.js:19-22,84-86`

La différence entre les identifiants des employés avant et après le test inclut également les employés créés simultanément par une autre session.

Le test peut donc supprimer un employé légitime et annoncer malgré tout un bilan correct.

### 🟠 Moyenne — Bon de contrôle accessible hors de la liste d'attente

`SalesStatsServiceImpl.java:139-155,889-905,3269-3275`

Les droits et les deux statuts admissibles sont correctement contrôlés. Toutefois, la liste d'attente applique également des restrictions sur `etat_saisie` et la période de visibilité.

Une vente interrompue ou encore en saisie peut rester imprimable par son identifiant alors qu'elle est absente de la liste. À corriger si le PDF doit reproduire strictement le périmètre de cette liste.

## 3. Points volontairement laissés ouverts

| Gravité | Fichier et lignes | Scénario |
|---|---|---|
| 🟠 Moyenne | `FileFormaManager.java:765-772` | L'indicateur Tedis `0/1` reste ignoré. Le fichier de vérification peut comporter huit ou neuf colonnes. Décision métier en attente. |
| 🟠 Moyenne | `MessageInterneService.java:161-163,243` | Au-delà de 500 conversations, un ancien message non lu peut rester comptabilisé dans la pastille sans apparaître dans la liste. |
| 🟠 Moyenne | `VenteCtr.js:11992-12002` | Un chargement tardif de l'image peut réinstaller un ancien logo après le retour au bouton générique. |

Ces trois points ne constituent pas de nouveaux blocages pour cette seconde passe.

## 4. Couverture des tests encore insuffisante

| Gravité | Fichier et lignes | Lacune |
|---|---|---|
| 🟠 Moyenne | `test-bon-controle-2112.js:92-111` | Absence de scénario inter-emplacements pour un vendeur disposant de `SHOW_VENTE` sans `SHOW_ALL_ACTIVITY`. |
| 🟠 Moyenne | `test-bon-controle-2112.js:92-101` | Déplacement testé uniquement au rang 10, sans vérifier ensuite les actions Modifier et Supprimer. |
| 🟠 Moyenne | `test-utilisateurs-desactives-2112.js:73-81` | Message toujours marqué comme lu directement en SQL. Disparition réelle de la pastille non démontrée. |
| 🟠 Moyenne | `test-pagination-bons-2112.js:15-24` | Références désormais comparées, mais montants, récapitulatif et chevauchement du pied de page restent insuffisamment contrôlés. |
| 🟠 Moyenne | `test-import-tedis-10-colonnes-2112.js:64-66` | Contrôle du fichier de vérification ignoré lorsque `csvFile` est absent. Présence des valeurs vérifiée globalement, sans correspondance ligne par ligne. |
| 🟡 Faible | `test-bon-controle-2112.js:78` | En-têtes mieux contrôlés, mais dessin effectif des cases toujours non vérifié. |
| 🟡 Faible | `test-icone-second-mode-2012.js:84-89,117-123` | Contrôle du chevauchement ajouté. États survol et désactivé encore non couverts. |

Le contrôle de la route exacte du ticket d'annulation dans `test-annulation-datee-1612.js:143-152` est correctement renforcé.

## 5. Priorités avant validation

1. Remplacer la reconnaissance des actions dépôt par rang par des gestionnaires propres à chaque action.
2. Sécuriser les nettoyages des tests Tedis et RH.
3. Compléter les scénarios de droits inter-emplacements et de déplacement des colonnes.
4. Aligner, si nécessaire, les états de saisie imprimables sur ceux de la liste d'attente.

**Conclusion :** les deux anomalies initiales les plus préoccupantes, concernant les droits d'impression et la perte des appartenances RH, sont corrigées dans les scénarios examinés. Je maintiens néanmoins un avis bloquant pour les risques de suppression involontaire identifiés.

Analyse statique en lecture seule sur le commit `5db2dd769`. Aucun fichier modifié, aucun test exécuté, conformément aux consignes.