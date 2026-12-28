## Relecture 4 — `828b86cc0`

**Avis : corrections nécessaires avant validation.** Relecture statique en lecture seule, sans modification ni exécution des tests.

### 1. Propagation du CIP

| Gravité · origine | Fichier et ligne | Scénario et test |
|---|---|---|
| **Élevée · introduit** | `DetailDeLaBoite.java:44-59` | Le contrôle de disponibilité ignore les codes grossistes des autres produits. Tester un nouveau CIP + D déjà utilisé chez le même grossiste par un autre produit. Le détail doit rester intact. |
| **Élevée · introduit** | `CommandeServiceImpl.java:2408-2409` | « Défaire » recalcule le code du détail sans connaître son état initial. Un détail portant déjà le futur CIP + D avant l’association sera modifié à tort au retour. Tester ce cas et comparer les fiches avant/après. |
| **Élevée · préexistant, étendu** | `familleGrossisteManagement.java:658-663`, `bllBase.java:147-168` | Hors transaction groupée, les écritures sont validées séparément et les retours de `merge()` ignorés. Simuler un échec d’enregistrement du détail et vérifier l’annulation intégrale ainsi que le retour métier. |
| **Moyenne · introduit** | `DetailDeLaBoite.java:39-62` | Les entités Hibernate sont utilisées sans verrouillage ni rafraîchissement. Une modification concurrente du code personnalisé peut être écrasée. Tester avec deux transactions et un détail déjà chargé. |
| **Moyenne · préexistant** | `familleManagement.java:2830,2878,2913` | La mise à jour par fichier peut remplacer le CIP sans propager le changement. Importer une boîte retrouvée par EAN13 avec un CIP différent et contrôler son détail. |

### 2. Points de la relecture 3

| Point | Verdict |
|---|---|
| **1** | **Partiellement fermé.** `TauxTvaBl.java:87-90` cible désormais la commande, mais supprime le contrôle `is_Process`. Régression introduite, gravité moyenne. Tester une correction avec l’identifiant d’une commande déjà validée. |
| **2** | **Fermé.** `FicheArticleServiceImpl.java:533-538` exclut les détails ayant leur propre taux importé. |
| **4** | **Fermé pour le scénario signalé.** `FicheArticleServiceImpl.java:543-550` ordonne globalement les verrouillages, détails compris. |
| **7** | **Fermé.** `FicheArticleServiceImpl.java:502-504` évite l’écriture lorsque le taux est inchangé. |
| **11** | **Partiellement fermé.** `test-place-paiement-mobile-2812.js:51` accepte encore la disparition du client. Gravité faible, préexistant. Provoquer sa désélection au retour aux espèces et exiger l’échec du test. |

### 3. Faiblesses de `test-detail-suit-cip-2812.js`

- **Élevée · introduit — lignes 18-27, 110-112.** Le nettoyage écrase les modifications concurrentes, restaure le compteur global et supprime potentiellement des événements étrangers. Tester avec une commande et une modification indépendantes pendant le parcours.
- **Moyenne · introduit — lignes 55-58.** Le nombre de codes ne garantit pas la conservation des autres codes grossistes de la boîte. Modifier un code secondaire sans changer leur nombre et vérifier que le test échoue.
- **Moyenne · introduit — lignes 28-34, 61-106.** Le parcours choisit exclusivement des codes libres et un détail conforme. Ajouter les cas de collision, code personnalisé, plusieurs grossistes et échec transactionnel.

**Priorité** — sécuriser les collisions grossistes, la réversibilité exacte de « Défaire » et l’atomicité des écritures avant validation.