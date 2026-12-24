## Seconde relecture — avis défavorable

Deux risques critiques subsistent après les corrections.

| Point | Gravité | Fichier et ligne | Scénario |
|---|---|---|---|
| 2 | **Critique** | `ModeleFichier.java:259-264` | Sans titres, une ligne conserve trois colonnes et une autre passe de `1234567;4;20` à `1234567;20`. La largeur maximale reste trois. La commande importe 20 au lieu de 4. |
| 3 | **Critique** | `ModeleFichier.java:275`, `LignesCommandeImport.java:626-639` | Sans prix achat, 50 000 unités à un prix fiche de 50 000 passent le contrôle avec un montant fichier nul. Le détail enregistré devient négatif. |
| 3 | Élevée | `CumulLigneImport.java:59-64` | 2 148 lignes du même produit à 999 999 UG dépassent la capacité d’un `int`. Le contrôle du montant HT ne détecte rien. |
| 3 | Élevée | `ModeleFichier.java:275,412-419` | Deux BL de 1,2 milliard chacun sont refusés avant découpage, alors que chaque commande est valide séparément. |
| 2 | Élevée | `FichiersImport.js:304,344,413` | L’essai d’un modèle existant remplace sa largeur mémorisée par celle du nouvel exemple. Une colonne disparue peut ainsi échapper au contrôle. |
| 8 | Élevée | `FichiersImport.js:53,88` | Les anciens noms contenant du HTML restent interprétables. L’encodage de la liste d’import a même été retiré. Le contrôle serveur protège uniquement les nouveaux enregistrements. |
| 10 | Élevée | `LecteurTableau.java:114-115,128-134` | Le CSV est contrôlé après construction de l’enregistrement et Excel après ouverture complète du classeur. La consommation mémoire initiale reste insuffisamment maîtrisée. |
| 11 | Moyenne | `ModeleFichier.java:39,442-450` | Le prix mal groupé `1234 567` est accepté comme `1234567`. Seule la longueur du groupe suivant l’espace est vérifiée. |
| 13 | Moyenne | `FileFormaManager.java:249-254` | Pour une ligne envoyée en réconciliation avec lot vide et péremption renseignée, la date reste perdue. Le parcours reconnu est corrigé. |
| 15 | Moyenne | `FichiersGrossisteService.java:158-159,176-179` | Un premier poste renomme le modèle sans changer son réglage. Un second poste peut rétablir silencieusement l’ancien nom, car la version exclut le nom. |

**Points 1, 5, 6, 9, 12 et 16** — corrections présentes, sans régression démontrée à la lecture du diff.

Relecture statique de `git diff 864810dcf`, en lecture seule. Aucun fichier modifié, aucun test exécuté.