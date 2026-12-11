# Plan du 08/12, point 8 : compte rendu de la contre-vérification

Ce compte rendu reprend chaque point de `RETOUR_CODEX.md` : l'avis de Codex, la reconfirmation (code relu à
l'endroit cité), le test et la correction. Seul un point prouvé par un test qui échoue est corrigé.

| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | Stock écrêté à 0 par composante : avec un rayon à −3 et une réserve à 10, la carte affiche 10 et l'Espace Produit 7 | **Confirmé, introduit.** `EspaceProduitRessource.stockTotal` = rayon + réserve, sans écrêtage. L'écart sur les ventes annulées de la courbe est préexistant et voulu : la carte reprend les ventes de la tuile « CA net du jour » | `TableauBordPoint8CoherenceTest.stockCommeEspaceProduit` et 20 000 cas avec des stocks signés : **2 échecs avant correction** (7 attendu, 10 obtenu), puis 4/4. Le test d'écran relit `rayon + réserve` en base. | `indicateursStock` : `stock = rayon + reserve`. La couverture garde la règle de la fenêtre de commande. |
| 2 | Bornes, cache de « Voir plus », fuseau | Bornes justes (20 000 cas, dont le changement d'année). « Voir plus » a son propre cache de 3 min : comportement préexistant, retard de 3 min au plus. Le jour du tableau de bord est transmis et borné à la date du serveur. | Cohérence : `periodeTopMarges` | Remarque, rien à corriger |
| 3 | Semaine future, vente postdatée | L'écran ne permet pas de choisir une semaine future : calendrier borné à aujourd'hui, ▶ grisé (vérifié à l'écran). Une vente close porte sa date de clôture, donc pas de vente postdatée. | e2e : ▶ grisé, semaine sans vente, semaine en cours partielle | Remarque |
| 4 | Disposition mémorisée avec une carte l4 juste avant « Activité » | La carte se place bien après « Activité ». Une disposition personnalisée garde ses propres largeurs, comme pour toute carte. Disposition par défaut : « CA par semaine » est sur la même ligne que « Activité », à l'écran comme sur papier. | `test-ordre-cartes-coherence-0812.js` (20 000 cas, 7/7) ; `test-tableau-bord-impression.js` 11/11 | Remarque |
| 5 | Performances (500 produits, requête de la semaine) | 1 seule requête de plus pour le stock et 1 pour la semaine, avec un filtre de plage sur `dt_UPDATED`. « Voir plus » sur 3 mois (500 lignes) s'affiche dans le délai du test. | e2e : « Voir plus » sur 3 mois | Remarque |
| 6 | Titre resté « du mois » en 2 ou 3 mois ; dates absentes sur une période vide ; colonnes serrées | **Titre confirmé, introduit** : le titre était un texte fixe. Le contrôle e2e a été ajouté avec la correction, il n'a pas été joué avant ; l'ancien titre ne pouvait pas le passer. Colonnes : aucun débordement à 1280 × 600, 1366 × 768 et 1920 × 1080. Dates sur une période vide : remarque. | e2e : titre selon la période (3 contrôles), ergonomie aux 3 tailles | Le titre de la carte suit la période choisie |
| 7 | Les tests et leurs oracles | Les oracles SQL sont indépendants du code (ventes, stock, prévision lus directement). Les préférences sont relues après remise, avec ou sans préférence initiale (suppression). | — | Remarque |
| 8 | Ergonomie à 1920 × 1080 absente | **Confirmé** (couverture de test) | Ajouté : 2 contrôles à 1920 × 1080 | Test complété |

## Résultats

### Test d'écran du point 8
- Ancien code (`prestige-fusion-support-appaul-43686ebff.war`) : échec, la carte « CA par semaine » est absente.
- Nouveau code : **39/39**.

### Tests de cohérence
- `TableauBordPoint8CoherenceTest` : 4/4 ; `test-ordre-cartes-coherence-0812.js` : 7/7.

### Non-régression (domain9, un test à la fois)

| Test | Résultat |
|---|---|
| `combler-grille-coherence` | 7/7 |
| `tableau-bord-disposition` | 26/26 |
| `test-tableau-bord` | 61/61, après le passage à 17 cartes |
| `tableau-bord-impression` | 11/11 |
| `lot3-2111` | 47/47 |
| `affluence` | 8/8 |
| `tranches-negatifs` | 21/21 |
| `marges-top-analyse-1911` | 25/25 |
| `activite-tableau-bord-avoir` | 27/27 |
| `activite-tuiles-plus` | 23/23 |
| `tm-inactif-0512` | 11/11 |
| `lot9-tableau-bord` | 17/17 |
| `demandes67-68` | 25/25 |
| `tableau-bord-avec-menu` | 17/17 |

Deux tests voisins ont été adaptés :
- **`test-tableau-bord.js`** : il attend désormais 17 cartes au lieu de 16, puisque la carte est nouvelle.
- **`test-tableau-bord-impression.js`** : il éloigne la souris avant de mesurer.
  - Une carte survolée remonte de 2 px (`.tb-carte:hover`).
  - Le tri par ligne inversait donc deux cartes de la même ligne.
  - C'est une fragilité du test, pas un défaut d'impression.

`plan2911/test-p4-alertes-evenements.js` (carte des alertes, non modifiée) :

| Ordre de passage | Résultat |
|---|---|
| Joué seul, ancien code | 68/68 |
| Joué seul, nouveau code | 68/68 |
| Juste après le test du point 8 | 61/68 : compteurs « 7 jours » et « seuil 3 » à zéro ou en retard |

Cause : la fin du test du point 8 (1920 × 1080) fait apparaître la carte des alertes, qui est lue avant que le test
des alertes ne sème ses données. Le serveur garde ces compteurs 60 s sous une clé identique, et les sert au test
suivant. Ce comportement du cache est voulu et préexistant : le produit n'est pas en cause, le test dépendait de l'ordre
de passage.

Correction du test : il clique sur « Actualiser » après la connexion, comme le ferait l'utilisateur. Rejoué juste après
le test du point 8 : **68/68**.

## Où la donnée apparaît, et ce qui la vérifie

### Rapprochement

- **Top des marges** : carte, « Voir plus » et base.
  - Ligne par ligne : produit, marge, CA HT, quantité, stock, VMJ, couverture.
  - Sur les 3 périodes : mois partiel, 2 et 3 mois fermés.
  - « Voir plus » : les 10 premières lignes = la carte ; les 500 lignes = la base.
- **CA par semaine** : chaque jour et le total = base.
  - Semaine d'avant, à date et complète = base.
  - Jour forcé = tuile « CA net du jour ».
  - Semaines couvertes : en cours partielle, précédente (◀), choisie au calendrier en octobre, et sans vente.

### Cohérence
Chaque règle est vérifiée sur 20 000 cas, graine 20261208 :
- bornes des périodes ;
- stock = rayon + réserve ;
- VMJ = prévision / 30 ;
- couverture = règle de la commande ;
- somme des jours écoulés ;
- évolution = (s − a) / a, arrondie au dixième, absente si a = 0 ;
- ordre des cartes.

### Bilan
- Aucune écriture : ventes, détails, stock, réserve, prévisions et paramètres sont inchangés (empreinte avant / après).
- Les préférences du tableau de bord sont remises comme avant et relues.
- Aucune fenêtre surgissante, aucune erreur JavaScript.
