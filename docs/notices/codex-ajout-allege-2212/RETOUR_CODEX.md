## Verdict

**Aucune régression bloquante identifiée à la lecture du diff.** En revanche, le test ne démontre pas l’identité de l’écran avec l’ancienne version.

### 1. Contre-vérification du code

| Point | Gravité | Origine | Bloquant | Référence |
|---|---|---|---|---|
| Ordre des `setValue` et événements `change` conservé. Seules les mises en page sont différées. | Faible | Modification | Non | `VenteCtr.js:3616-3625`, `ext-all-debug.js:86254` |
| Exception dans `setValue` : reprise garantie par `finally`. Les traitements suivants restent interrompus comme avant. | Faible | Préexistant | Non | `VenteCtr.js:3617-3624` |
| Suspensions imbriquées, `enUneMiseEnPage`, `resetAll` : compteur ExtJS respecté. Le filet de sécurité ne peut pas intervenir pendant ce bloc synchrone. | Nulle | Modification | Non | `VenteCtr.js:1198,6945`, `ext-all-debug.js:29281`, `app.js:1697-1717` |
| Hauteur de grille : recalcul conservé lors des changements de visibilité. | Faible | Modification | Non | `VenteCtr.js:1265,3294-3298` |
| Paiement fractionné, mobile money, vente rappelée : traitements conservés. Dépôt sur écran distinct. | Faible | Modification | Non | `VenteCtr.js:3602,3653-3661,3705-3709,6501`, `VenteDepot.js:5` |
| Bandeau détruit puis recréé : drapeau propre à chaque instance, réponse tardive filtrée. Séquence alerte → vide → alerte correcte. | Faible | Modification | Non | `VenteCtr.js:3236,3250-3254,3283-3285` |
| Composant non rendu : ExtJS mémorise le HTML et l’état caché. Aucun problème nouveau identifié. | Faible | Préexistant | Non | `ext-all-debug.js:30699-30738,34131-34149` |
| Réponse de calcul du net tardive susceptible d’écraser les montants d’une autre vente, sans contrôle d’identité dans le callback. | Élevée | Préexistant | Non pour ce diff | `VenteCtr.js:3645-3649,3696-3700` |

### 2. Faiblesses du test

Références dans `test-ajout-allege-2212.js`.

| Faiblesse | Gravité | Origine | Bloquant |
|---|---|---|---|
| Comparaison de la nouvelle version avec elle-même après recalcul forcé, sans référence avant correction. Lignes 23-37. | Élevée | Nouveau test | **Oui pour prouver l’équivalence** |
| Coordonnées arrondies, textes tronqués, styles et certains contenus ignorés. Lignes 25-28. | Moyenne | Nouveau test | Non |
| Montants comparés au contrôleur, sans lecture indépendante de la réponse HTTP. Tolérance de 5 et visibilité non vérifiée. Lignes 50-59, `ligne-comptant/commun.js:179-184`. | Moyenne | Nouveau test | Non |
| Absence des scénarios fractionné, mobile money, rappel, alertes successives et exception. Une seule résolution, aucune clôture. Lignes 70-106. | Élevée | Nouveau test | **Oui pour garantir la non-régression complète** |

**Conclusion :** correction techniquement cohérente. Je ne donnerais toutefois pas un feu vert « aucune régression » sur la seule base de ce test. Il manque une comparaison avant/après sur les mêmes scénarios de vente.

Lecture seule respectée. Aucun fichier modifié, aucun test lancé.