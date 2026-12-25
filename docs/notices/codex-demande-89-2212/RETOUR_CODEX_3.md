# Troisième relecture — Demande 89

Relecture effectuée en lecture seule par rapport à `origin/integration/recette-2026-10-29`. Aucun fichier modifié.

## 1. Vérification des deux dernières remarques

| Remarque | Verdict |
|---|---|
| Test de concurrence dépendant des délais | 🟠 Partiellement résolue |
| Identification imprécise de la panne dans le journal | 🟢 Résolue pour le défaut signalé |

**Concurrence** — `test-demande89-explications-2212.js:230-234`

La consultation d’`INNODB_TRX` améliore effectivement la synchronisation. Deux fragilités subsistent cependant.

- Après 100 tentatives infructueuses, le PUT est quand même envoyé.
- La condition `duree > 800` reste dépendante du temps restant avant la validation de la suppression.

Une machine chargée peut donc encore provoquer un échec injustifié. Il faudrait vérifier explicitement que la transaction a été observée et maîtriser sa libération.

**Journal** — `test-demande89-explications-2212.js:244-247`

La recherche exige désormais la signature de l’erreur de table absente. Une simple mention de `t_reception_explication` ne suffit plus. La lecture prend également en compte les journaux tournés.

## 2. Défaut nouveau

### 🟡 Mineur — La comparaison des cellules coupées peut masquer une régression

**Fichier** — `src/test/e2e/mobile/test-demande89-explications-2212.js:183,203-205`

**Défaut introduit dans le test.**

Le contrôle mémorise uniquement le nom des colonnes présentant au moins une cellule coupée.

Scénario concret :

1. Sur le BL sans explication, une cellule de la colonne « Contrôlé par » est coupée.
2. Sur le BL avec explications, les cinq cellules de cette colonne sont coupées.
3. Les deux listes contiennent le même nom de colonne.
4. `dePlus('cellules')` reste vide et le test réussit.

La comparaison devrait identifier chaque cellule par sa colonne et son CIP, ou au minimum comparer le nombre de cellules coupées par colonne.

## 3. Autres vérifications

| Élément | Conclusion |
|---|---|
| Désignation, `flex: 2`, largeur minimale 180 | Cohérent |
| Colonne « Motif », largeur 215 | Cohérent |
| Agrandissement conditionnel de la fenêtre | Conforme |
| BL sans explication | Présentation initiale conservée |
| Comparaison des en-têtes coupés | Cohérente |
| Intégration du menu FNE | Aucune interaction problématique identifiée |
| Migrations V9.0.2 et V9.0.3 | Versions distinctes, aucune collision identifiée |
| `git diff --check` | Réussi |
| Syntaxe JavaScript des deux fichiers | Réussie |

Les trois fichiers Java actuellement modifiés concernant les suggestions sont étrangers au périmètre fonctionnel de la demande 89.

**Limites de vérification** — Je n’ai pas exécuté la compilation Java, les tests JUnit, les migrations ni les essais E2E. Le rendu réel du navigateur, la concurrence InnoDB et la rotation des journaux restent à confirmer en exécution.

## Avis global

**🟢 Avis favorable pour la demande 89, sous réserve des essais d’intégration.**

Aucun nouveau défaut bloquant ou important identifié. Les retouches de présentation sont cohérentes et la reprise de l’intégration FNE ne présente pas de conflit apparent.

Les deux fragilités restantes concernent la fiabilité des tests et ne justifient pas, à elles seules, de bloquer la livraison.