## Contre-vérification 6

**Deux anomalies relevées, dont une régression potentielle introduite par le correctif.**

### 1. Encours incorrect après changement d’organisme puis facturation

**Gravité élevée — préexistant pour le statut, introduit pour le retrait lors d’une modification.**

`SalesServiceImpl.java:6909-6914, 7241-7244, 7835-7837, 8339`  
`EncoursTiersPayant.java:27-30, 141-150`

Scénario :

1. Une vente de 3 000 F est couverte par la caution de A. Sa ligne est marquée `paid`.
2. « Modifier infos client » remplace A par B. L’encours de B augmente de 3 000 F, mais la ligne reste `paid`.
3. Une facturation définitive de B recalcule son encours à partir des seules lignes `unpaid`. Les 3 000 F disparaissent.
4. Une modification ultérieure de la vente retire de nouveau 3 000 F de l’encours de B.

**Résultat :** si B possède encore 7 000 F d’autres créances, son encours tombe à 4 000 F avant ajout de la nouvelle vente.

La règle `partSurCaution` est donc insuffisante après recalcul des encours. Les cas I1 à I4 ne couvrent pas cette succession.

### 2. Restitution manquante pouvant laisser une caution négative

**Gravité élevée — risque introduit, conditionné à une erreur de lecture sans annulation transactionnelle.**

`SalesServiceImpl.java:1492-1501, 4046-4057, 7212-7239`

`getClientTiersPayents()` intercepte toute exception et renvoie une liste vide.

Scénario :

1. Caution épuisée, vente d’origine de 3 000 F.
2. `partRendue` obtient correctement 3 000 F.
3. La nouvelle vente débite 3 000 F. Le solde devient temporairement négatif.
4. La lecture des lignes à restituer échoue et renvoie une liste vide.
5. Aucune restitution n’est effectuée.

Si cette exception ne marque pas la transaction pour annulation, le solde peut rester à **−3 000 F**.

Ce risque est identifié statiquement. Sa matérialisation dépend du comportement transactionnel de l’exception.

### Autres contrôles

| Contrôle | Conclusion |
|---|---|
| Vente entièrement hors caution | Aucune régression directe identifiée |
| `partRendue` sur parcours nominal | Aucune erreur arithmétique identifiée |
| Modification successive | Aucun écart identifié |
| Changement d’organisme sans facturation intermédiaire | Correct sur les parcours I1 à I4 |
| Caution informative | Aucun écart identifié |
| Solde définitivement négatif sur parcours nominal | Aucun scénario confirmé |
| Stock A3 | Vérification désormais présente |

**Avis :** traiter prioritairement le point 1 et sécuriser la restitution du point 2 avant validation comptable.

Relecture statique du diff `d34a7a3db`, des deux fichiers non suivis et du code voisin. Aucun fichier modifié, aucun test lancé, aucun accès au répertoire interdit ni aux données nominatives.