# Relecture 5 — `0180bb50b`

**Avis : corrections nécessaires avant validation.** Relecture statique en lecture seule, sans modification ni exécution des tests.

## 1. Sous seuil, à décider

| Gravité · origine | Fichier et lignes | Scénario et test |
|---|---|---|
| **Élevée · introduit** | `SuggestionImpl.java:470-474, 539-555, 795-811` | La vente recherche uniquement les suggestions parentes `auto`. Un produit remis en `is_Process` peut revenir dans une suggestion automatique dès la vente suivante. Tester remise, vente puis transformation des deux suggestions en commandes. |
| **Élevée · introduit** | `SousSeuilFenetre.js:120-128, 156-159, 247-254` | Après « Tout cocher », décocher une ligne annule `toutesPages` mais conserve les autres identifiants. Changer de raison puis tout cocher cumule les deux sélections. Tester avec deux raisons disjointes et contrôler les identifiants du POST « Ne plus suggérer ». |
| **Élevée · introduit** | `SousSeuilADeciderService.java:373-384`, `SuggestionImpl.java:451-456` | Une suggestion récente fournie par le client peut appartenir à une autre action. Aucun rattachement à l’action initiale ni verrouillage de son statut. Tester deux utilisateurs du même grossiste et une transformation en commande entre deux lots. |
| **Élevée · préexistant, protection incomplète** | `SousSeuilADeciderService.java:333-342, 393-409, 421-440` | Le verrou sur le paramètre ne coordonne ni les ventes ni les deux autres décisions. Il ne verrouille aucune ligne si le paramètre manque. Tester deux remises sans paramètre, puis remise et report simultanés. |
| **Moyenne · introduit** | `SousSeuilFenetre.js:224-225, 331-353` | Fermer ou appuyer sur Échap pendant un envoi interrompt les lots suivants sans bilan. Tester 401 produits, fermeture pendant le premier POST, puis contrôler la base. |
| **Moyenne · introduit** | `SousSeuilADecider.java:69-74`, `SousSeuilADeciderService.java:266-274` | Le filtre départage deux retraits simultanés par `lg_ID`, contrairement à l’affichage. Tester deux motifs différents au même instant et comparer filtre et ligne. |
| **Moyenne · introduit** | `SousSeuilADeciderService.java:115-128, 200-214` | Le comptage par raison ajoute des sous-requêtes corrélées sur toute la population à chaque pagination. Comparer les plans SQL et les temps avant/après sur une grosse base, avec et sans filtre. |

**Autres vérifications.** Aucun défaut HTML manifeste dans les nouveaux rendus. Le tableau de bord conserve `retiresDeLaSuggestion` (`TableauBordCommandeRessource.java:223`). Aucun appel mobile direct aux méthodes modifiées retrouvé dans le dépôt. Alignement et pied non vérifiés visuellement.

## 2. Commit `0180bb50b`

| Point | Verdict et test |
|---|---|
| Code détail déjà pris | **Fermé pour le cas signalé.** `DetailDeLaBoite.java:44-53` contrôle désormais les codes grossistes actifs des autres produits. Tester une collision chez le même grossiste. |
| TVA | **Fermé.** `TauxTvaBl.java:87-92` rétablit `is_Process`. Tester deux commandes du même produit, une ouverte et une validée. Seule la première doit perdre son taux importé. |
| Mise à jour par fichier | **Partiellement fermé — élevée, préexistant étendu.** `familleManagement.java:2914-2920`, `bllBase.java:87-99,147-168`. La propagation existe, mais hors transaction groupée la boîte peut être validée séparément et les échecs de `merge()` sont ignorés. Simuler un échec sur le détail après changement du CIP par EAN13. Exiger rollback intégral et retour en erreur. |

## 3. Faiblesses des tests

| Gravité · origine | Fichier et lignes | Scénario et test |
|---|---|---|
| **Élevée · introduit** | `test-sous-seuil-selection-2812.js:19-29,154` | Le nettoyage peut supprimer des lignes concurrentes, des suggestions vides et des journaux étrangers. Créer une suggestion indépendante pendant le parcours et vérifier sa conservation. |
| **Élevée · préexistant, étendu** | `test-sous-seuil-a-decider-0912.js:55-62,238-254` | Les reports expirés des produits sélectionnés peuvent être écrasés puis supprimés. Le nettoyage touche aussi les autres reports récents de `e2e`. Préparer un report expiré et un report concurrent, comparer avant/après. |
| **Moyenne · introduit** | `test-sous-seuil-selection-2812.js:119-123` | Le test recoche tout avant de changer de filtre, masquant la sélection résiduelle. Changer directement de raison après décochage. |
| **Moyenne · introduit** | `test-sous-seuil-selection-2812.js:130-138,154-156` | Lots artificiels de deux et concurrence vérifiée par un total global. Tester 201 et 401 produits, un échec au deuxième lot et exactement une ligne par identifiant. |
| **Moyenne · introduit** | `test-sous-seuil-a-decider-0912.js:241-254` | Le remplacement du scénario de 250 produits supprime la couverture réelle de la limite de 200. Tester 201 produits sans modifier `MAX` et vérifier les deux POST ainsi que leurs identifiants. |

**Priorité de correction** — empêcher la double suggestion après vente, sécuriser la sélection après changement de filtre et isoler les suggestions complétées entre lots.