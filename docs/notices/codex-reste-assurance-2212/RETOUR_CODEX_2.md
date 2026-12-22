## Deuxième relecture du 22/12/2026

Branche `PRES-/message-reste-assurance-2212`, comparaison `git diff 04ae57edf HEAD`. Aucun fichier modifié.

### 1. Mise à jour des montants — Correct

`VenteCtr.js:11453-11464`

L’appel à `afficherRailComptant(net)` actualise bien les deux montants à partir du net retourné par le serveur.

**Scénario.** Après une modification du prix de référence qui augmente la part client, « DONT PART CLIENT » et « DONT COMPTANT » sont actualisés avec les autres totaux.

**Origine.** Défaut préexistant corrigé.

### 2. Défilement du message — Partiellement correct

`VenteVNO.js:1945-1968`

Le défilement fonctionne lorsque le message dépasse le bas du premier conteneur défilable détecté.

Deux limites subsistent.

- Si le défilement est porté par la page elle-même, la recherche s’arrête à `document.body` sans intervention.
- Si le message est au-dessus de la zone visible, aucun défilement vers le haut n’est effectué.

**Scénario.** L’utilisateur a fait défiler la page sous le bandeau. Une nouvelle question apparaît au-dessus de la zone visible. Entrée peut la confirmer sans qu’elle soit visible.

**Origine.** Problème de visibilité préexistant, correction incomplète. Les deux limites relèvent du nouvel algorithme.

### 3. Confirmation partagée et douchette — Incorrect, bloquant

`correctifs-affichage.js:2976-3052`

Un clic souris ordinaire ne donne effectivement pas automatiquement le focus à la confirmation. Cependant, la garantie demandée reste insuffisante.

**Scénario A — Défaut préexistant.**

1. Ouverture de la confirmation à la souris.
2. Le bouton reste accessible au clavier avec `tabIndex = 0`.
3. Il reçoit le focus par navigation ou clic pendant les 400 ms de garde.
4. Une douchette envoie des chiffres puis Entrée après les 400 ms.
5. L’action est exécutée.

Le gestionnaire `keydown` accepte Entrée sans vérifier l’origine de l’ouverture.

**Scénario B — Régression introduite.**

1. Ouverture au clavier.
2. L’utilisateur clique ailleurs avant les 50 ms.
3. La temporisation reprend le focus malgré ce changement volontaire.
4. Une lecture ultérieure de la douchette peut confirmer l’action précédente.

J’ai reproduit les deux comportements par simulation JavaScript en mémoire avec la fonction extraite de la branche.

**Correction recommandée.** Interdire explicitement la validation clavier après une ouverture souris et annuler la reprise différée du focus en cas d’intervention volontaire de l’utilisateur.

### 4. Réserves complémentaires

Deux corrections de la première relecture restent incomplètes.

- **`VenteCtr.js:11238-11239` — Préexistant.** La question initiale annonce toujours « 100 % de cette ligne » avant la réponse de `/parts`. Si cette réponse tarde ou échoue, une référence de 600 F sur une ligne de 1 000 F conserve une annonce incorrecte.
- **`VenteCtr.js:11421-11448` — Préexistant, partiellement corrigé.** Une saisie lente réussie ne remplace plus la question suivante. En revanche, un refus métier ou une erreur HTTP peut toujours la remplacer visuellement.

Les contrôles supplémentaires de `/parts` et la protection contre les exceptions de lecture sont satisfaisants à la lecture du diff.

### Avis final

La correction des montants est satisfaisante. La confirmation partagée reste le point bloquant compte tenu du risque de validation involontaire sur les nombreux écrans utilisateurs.

Vérification statique et simulation JavaScript effectuées en lecture seule. Tests navigateur, Java et base de données non exécutés.

**défavorable**