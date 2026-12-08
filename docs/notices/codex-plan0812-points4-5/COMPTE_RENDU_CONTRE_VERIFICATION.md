# Plan du 08/12, points 4 et 5 : compte rendu de la contre-vérification Codex

Codex a relu la branche en lecture seule (`RETOUR_CODEX.md`). Chaque point a été reconfirmé dans le code. Seuls les
points prouvés par un test qui échoue sont corrigés.

| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | Clôture d'inventaire concurrente écrasée par un transfert (rayon lu sans verrou, SQL sans @Version) | Préexistant dans `doMove` (assort, réassort, suggestions), repris par la MAJ rapide. Fenêtre courte, non reproduite | Aucun : course entre deux transactions, non reproduite | Non corrigé. Signalé : à traiter dans `doMove` pour tous les transferts |
| 2 | `int_NUMBER` du rayon peut devenir négatif (contrôle sur `int_NUMBER_AVAILABLE` seul) | Préexistant dans `doMove` ; la MAJ rapide ne l'aggrave pas | Aucun | Non corrigé. Signalé, même suite que le point 1 |
| 3 | Requête sans valeurs vues acceptée : le contrôle « stock changé » est contourné | **Confirmé, introduit** | `MajRapideReserveCoherenceTest.lesValeursVuesSontObligatoires` : échoue avant, passe après ; e2e étape 7 (`sansVu`) | Valeurs vues obligatoires (`MajRapideReserve.calculer`) |
| 4 | Entrée nulle dans le panier : exception, aucun produit traité | **Confirmé, introduit** (`arr.getJSONObject`) | e2e étape 7 (`malForme`) : l'entrée est refusée seule, la ligne valide passe | `optJSONObject`, ligne vide refusée seule |
| 5 | Onglet visible pendant le chargement des droits et s'il échoue | **Confirmé, introduit** (`majRapide()` reste `null`) | e2e étape 8 : `/reserve/droits` en échec, pas d'onglet | Onglet seulement si le droit est confirmé ; ajouté à l'arrivée des droits |
| 6 | État « refusé » local affiché alors que la base l'a effacé (autre session) | Préexistant (priorité du résultat local), mineur ; filtre et exports lisent la base | Aucun | Non corrigé. Signalé |
| 7 | Test d'ergonomie sans contrôle vertical | Remarque juste | e2e étape 9 : aucune barre verticale ni horizontale | Contrôle ajouté |

Défaut trouvé par le test d'écran lui-même : les icônes ✓ et ✕ de la colonne d'actions étaient invisibles (images,
contenu CSS `:before` sans effet). L'étape 5 échouait (clic impossible). Remplacées par du texte cliquable ; l'étape passe.
