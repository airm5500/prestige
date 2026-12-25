### Relecture du diff HEAD

| Fichier, lignes | Gravité | Scénario |
|---|---|---|
| `vues.js:29-30, 41-42` | Faible | `menuParent` renvoie le champ `text` du parent, cohérent avec le libellé recherché par `ouvrirMenu`, sous réserve que le rendu ne transforme pas ce texte. |
| `test-longueur-mot-de-passe-parametre-1512.js:104, 311` et `vues.js:48-51` | Faible | Entrée absente de l’arbre : chaîne vide, puis ouverture par composant. Entrée masquée mais conservée dans l’arbre : tentative de clic susceptible d’échouer. Limite préexistante. |
| `test-defilement-boutons-1412.js:136-139` | **Moyenne** | Entrée absente : `ok` enregistre un échec sans interrompre le test, puis `ouvrirMenu` reçoit un parent vide. Risque de délai d’attente ou de clic incorrect. Aucun repli par composant. |
| `vues.js:14-17` et les trois appels | Négligeable | `connexion` attend un arbre non vide et la fin du chargement. Les appels interviennent après cette attente. |
| `vues.js:144` | Négligeable | Export supplémentaire uniquement. Aucun changement du comportement des fonctions existantes pour les autres tests. |

**Avis :** favorable avec une réserve sur le 1412. Je recommande d’interrompre explicitement ce scénario si `parentEmplacement` est vide, avant le clic.

Lecture seule du diff, sans construction, test ni accès à la base.