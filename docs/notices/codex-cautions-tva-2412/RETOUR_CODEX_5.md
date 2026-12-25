## Contre-vérification 5

**Deux anomalies comptables confirmées, dont une régression introduite par le correctif, et deux faiblesses de tests.**

### 1. Encours résiduel après changement d’organisme et annulation

**Gravité élevée — introduit**, sur une incohérence préexistante.

`SalesServiceImpl.java:1167-1170, 6884-6902, 7824-7826, 7963-7974`

Scénario concret :

1. Une vente de 3 000 F est entièrement couverte par la caution de A.
2. « Modifier infos client » remplace A par B, sans caution.
3. Le service retire 3 000 F de l’encours de A et les ajoute à celui de B, tout en conservant la caution de A sur la vente.
4. L’annulation simple restitue la caution de A. Le nouveau `return` empêche de retirer les 3 000 F de l’encours de B.

**Résultat : B conserve une créance de 3 000 F sur une vente annulée.**

L’incohérence entre caution et encours préexistait. Le maintien de la créance de B après annulation est introduit par le correctif.

### 2. Compte dépôt débité lors d’une modification sous caution

**Gravité élevée — préexistant.**

`SalesServiceImpl.java:7098-7112, 7222-7229, 8321-8341`

Un organisme dépôt possède un compte de 5 000 F. Une vente de 2 000 F est couverte par sa caution. Son compte reste à 5 000 F.

Lors du remplacement de cette vente :

- `clonePreenregistrementTp` restitue les 2 000 F à la caution.
- `annulerVenteAnterieur` débite également les 2 000 F du compte dépôt.
- La nouvelle vente sous caution ne réalimente pas ce compte.

**Résultat : le compte tombe à 3 000 F au lieu de rester à 5 000 F.**

La correction de l’annulation simple ne couvre pas l’annulation effectuée pendant une modification.

### 3. Faiblesse du test E2E

**Gravité moyenne — introduit.**

`test-caution-modification-net-2512.js:50-51, 84, 135, 148, 159-162`

- `poserEncours()` réinitialise les encours de **tous** les organismes d’essai déjà créés, y compris celui de N5 avant A3.
- A3 annonce une vérification du stock sans tester `C.stock(P)`.
- A6 vérifie l’annulation simple d’un dépôt sous caution, mais aucune modification de ce type ne couvre l’anomalie nº 2.
- N8 change d’organisme par copie, sans couvrir « Modifier infos client » et l’anomalie nº 1.

### 4. Faiblesse du test Java

**Gravité moyenne — introduit.**

`CautionVenteModifieeCoherenceTest.java:17-44`

Les 20 000 essais vérifient la formule arithmétique, mais simulent eux-mêmes la restitution :

```java
solde += part - nouvelle;
conso += nouvelle - part;
```

Ils supposent donc que la restitution réelle correspond exactement à la part disponible.

Une erreur dans la requête `SUM`, la sélection de l’origine ou `clonePreenregistrementTp` pourrait laisser tous ces essais au vert.

## Autres contrôles

| Point recherché | Conclusion |
|---|---|
| Lignes en double | Même périmètre de sélection pour la somme et la restitution, sans filtre de statut. |
| Origine déjà annulée | Part disponible nulle et refus de clôture prévu. |
| Copie de copie | Aucun écart identifié sur le parcours séquentiel. |
| Deux copies concurrentes | Pas de conclusion définitive sur la fraîcheur de l’origine après acquisition du verrou. |
| Changement d’organisme par copie | Pas d’écart identifié sur le parcours normal. |
| Caution devenue informative | Contrôle de clôture présent. |
| Clôture au comptant | Restitution de l’origine prévue à `SalesServiceImpl.java:4658-4662`. |
| Solde de caution définitivement négatif | Aucun scénario confirmé sur le parcours normal. |
| Vente entièrement hors caution | Aucune régression directe identifiée. |

À noter que le solde peut devenir temporairement négatif dans la transaction, puisque le débit intervient ligne 4057 avant la restitution ligne 4102. Je n’ai pas identifié de scénario normal qui valide définitivement ce solde négatif.

**Avis : corriger prioritairement les points 1 et 2 avant validation comptable.**

Relecture statique du diff `d34a7a3db`, des deux fichiers non suivis et du code voisin. Aucun fichier modifié, aucun test lancé, aucun accès au répertoire interdit ni aux données nominatives.