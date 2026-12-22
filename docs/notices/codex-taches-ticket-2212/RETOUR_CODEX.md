Contre-vérification effectuée en lecture seule dans les deux arbres, conformément aux consignes. Aucun fichier modifié, aucun test lancé.

## A — Tâches en attente

**Verdict : favorable avec réserves mineures.**

| Gravité | Fichier et ligne | Constat | Origine |
|---|---|---|---|
| Faible | `TachesInternes.js:32` | Si un renderer est appelé sans métadonnées `m`, l'affectation à `m.tdAttr` provoque une exception. Aucun appel de ce type confirmé dans le parcours normal. | Introduit |
| Faible | `TachesInternes.js:150,155,157,221-224` | Quantité, stocks et compteurs du rapport restent sans info-bulle. Une valeur numérique trop longue peut donc rester tronquée. | Couverture incomplète |
| Faible | `TachesInternes.js:169-171` | Une tâche de prix terminée avec `reportPrix = null` est présentée comme un prix non modifié, alors que la décision est inconnue. Les écritures normales renseignent bien 0 ou 1. | Introduit |
| Faible | `TachesInternes.js:169` | Si l'auteur du traitement existe mais que la date manque, l'info-bulle finit par « le » sans date. | Préexistant dans la cellule, étendu au survol |

### Points contrôlés sans anomalie identifiée

- **Double encodage HTML** — Le premier encodage protège le contenu HTML de l'info-bulle, le second protège l'attribut. Le mécanisme est cohérent.
- **`Ext.Array.clean`** — Les valeurs numériques `0` et booléennes `false` sont conservées. En revanche, `v || ''` à la ligne 37 masquerait un zéro numérique si ce renderer était réutilisé sur une colonne numérique.
- **Style** — L'attribut `white-space:normal` reste correctement fermé et séparé de `data-qtip`.
- **Icônes** — Aucune info-bulle ajoutée directement sur la colonne d'action. Le test fourni vérifie le recouvrement, mais je ne l'ai pas exécuté.

## B — Taux du ticket assurance

Commit examiné `26f8ae13f`.

**Verdict : favorable pour le calcul courant, avec une réserve fonctionnelle sur les plafonds et les rééditions.**

| Gravité | Fichier et ligne | Constat | Origine |
|---|---|---|---|
| Moyenne | `GenerateTicketServiceImpl.java:1146-1155` | Le taux est calculé avant application des plafonds financiers, tandis que le montant imprimé est calculé après. Sur une base de 4 000 à 30 %, plafonnée à 600, le ticket peut afficher 30 % et 600 au lieu du taux effectif de 15 %. | Discordance préexistante, conservée par le nouveau calcul |
| Moyenne | `GenerateTicketServiceImpl.java:1068-1096,1149` | Le nouveau calcul dépend des bases enregistrées, sans vérifier directement le paramètre actuel. Une ancienne vente avec bases distinctes peut donc changer de présentation à la réédition après désactivation du paramètre. | Introduit pour le taux affiché |
| Faible | `CreditLigne.java:250-251` | Une part réduite d'exactement 1 F conserve le taux initial. Une part positive représentant moins de 0,5 % est affichée à 1 %. L'égalité mathématique annoncée reste approximative. | Introduit |
| Faible | `GenerateTicketServiceImpl.java:2010-2026` | Le récapitulatif continue de plafonner les taux contractuels cumulés à 100 %. Il peut présenter un taux différent de celui du détail produit. | Préexistant |
| Faible | `GenererFactureServiceImpl.java:439` et `FactureTiersPayantRessource.java:362` | La facture reprend le taux contractuel du dossier. Il peut différer du taux effectif imprimé sous le produit. | Préexistant |

### Autres contrôles

- **Sans référence ou bases identiques** — Aucun changement identifié. `CreditLigne.java:295-310` exige deux bases renseignées et différentes.
- **Annulation** — `GenerateTicketServiceImpl.java:995` exclut le détail des crédits lorsque le signe est négatif. L'autre parcours, ligne 1910, appelle directement le calcul, mais `CreditLigne.java:61` ramène les totaux négatifs à zéro. Aucune nouvelle régression démontrée.
- **Quantité** — La base unitaire est multipliée par la quantité absolue aux lignes 1067-1069. Le calcul du taux utilise bien cette base totale.
- **Indices** — Les matrices sont construites avec les mêmes dimensions. Aucun dépassement d'indice identifié dans l'appel actuel.
- **Ticket combiné** — Il réutilise `articlesTicket()` aux lignes 1239-1240 et bénéficie du même calcul.
- **Montants** — La modification remplace uniquement les taux affichés. Elle ne modifie pas la répartition financière.

### Conclusion

**A peut être validé** si le périmètre attendu concerne les colonnes textuelles.

**B peut être validé** si le taux attendu est celui appliqué avant plafonnement financier, conformément au commentaire de la méthode. Si l'exigence est que `base × taux imprimé = montant imprimé` dans tous les cas, le cas des plafonds reste à corriger.

Ces verdicts reposent sur l'analyse statique du code et des tests fournis, sans exécution.