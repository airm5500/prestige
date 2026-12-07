# Corrections après le retour de Codex : gestion des détails (06/12/2026)

Pour chaque défaut : l'avis de Codex, la reconfirmation, le test qui échoue d'abord, la correction et le résultat. Base
`laborex_v1_db`, domain11. Les tests d'écran ont été lancés un par un. Branche `PRES-/gestion-details`, sans fusion.

| N° | Avis de Codex | Reconfirmation | Test, avant → après | Commit |
|---|---|---|---|---|
| 1 | Entrée du détail comptée deux fois dans `t_mouvement` | Confirmé, présent depuis 2024 (code déjà en production) ; aucun doublon sur la copie locale | fiche, étape 9 : 33/35 → 35/35 | fd62c62b9 |
| 2 | Instantané de la boîte augmenté au lieu d'être diminué | Confirmé, sur les deux chemins (fiche et vente) | fiche, étape 10 ; vente, cas 1 : boîte 32 au lieu de 28 → 28 | 0c3195442, cb1b4b8de |
| 3 | Opération ou lot relu par sa seule clé | Confirmé | fiche 33/35 → 35/35 ; série 33/35 → 35/35 | 29f258cf4 |
| 4 | Création individuelle par appel direct : prix d'achat, emplacement et prix non contrôlés | Confirmé | durcie, étape 4 : 22/25 → 25/25 ; `ControleCreationDetailCoherenceTest` | 14767ec63 |
| 5 | Vente : contenance 0, vide, boucle sans fin, stock détail négatif | Confirmé, plus la quantité négative (une boîte ouverte) | `test-deconditionnement-vente-0612` : 6/12 → 12/12 (ancien code : boucle sans réponse au bout de 20 s, boîte à -2) | cb1b4b8de |
| 6 | Débordements d'entier | Confirmé : 3 000 × 1 000 000 accepté (unités = -1 294 967 296) ; suggestion « à déconditionner » avec 0 boîte | `ControleDeconditionnementVenteCoherenceTest.debordementDesUnites`, `SuggestionDeconditionnementDebordementTest` : échec → succès | cb1b4b8de |
| 7a | Pas de test d'annulation au milieu d'un lot | Confirmé, comme trou de test : le code annule bien | série, étape 8 (déclencheur qui refuse la 2e fiche) : 40/40 ; avec le code mis en défaut (une transaction par fiche) : 25/37 | 08f79413d |
| 7b | Instantanés et notifications absents du bilan | Confirmé | bilan commun complété ; avec l'instantané non mis à jour : fiche 32/35, suggestion 21/22 → 35/35, 22/22 | 08f79413d |
| 7c | Nettoyage : stocks NULL, suggestions créées pendant l'essai | Confirmé : la suggestion créée par le cas 5 restait | vente : nettoyage en échec → réussi | cb1b4b8de |
| 7d | Fenêtre et alertes de `doDecondition.js` et `add.js` | Question posée à l'utilisateur (options a, b, c) | en attente | — |

Le mutant « `LotDetailRefuse` sans annulation » n'est pas retenu comme preuve : une erreur SQL au `flush` marque déjà la
transaction JPA en annulation. Le vrai risque, des fiches écrites chacune dans sa propre transaction, est détecté.

## Données, rapprochement, cohérence, bilan

- **Vente** (`v1/decondition/vente`, aucun écran ne l'appelle) :
  - rapprochement entre la réponse, `t_famille_stock`, `t_deconditionnement`, les cumuls du jour de `t_mouvement` et
    `t_mouvement_snapshot` ;
  - cohérence : `ControleDeconditionnementVenteCoherenceTest`, 100 000 cas avec la graine 20261206. Le nombre de boîtes
    est égal à l'ancienne boucle et minimal, et ni la boîte ni le détail ne deviennent négatifs.
- **Déconditionnement depuis la fiche et depuis la suggestion** : le bilan commun compare maintenant aussi l'instantané
  du jour de la boîte et du détail, ainsi que le nombre de notifications.
- **Création individuelle** : la fiche est rapprochée du code grossiste (prix d'achat), avec 50 000 cas de cohérence.
  L'emplacement n'est couvert que par le test unitaire, car la base d'essai n'a qu'un emplacement.
- **Création en série** : bilan d'une panne au milieu du lot (fiches, codes, stocks, types de stock, traces,
  notifications, mouvements, boîtes) ; l'historique relu est égal à la réponse.
- **Cas variés couverts** :
  - contenances 2, 4, 5 et 10 ;
  - contenance 0, vide et au maximum d'un entier ;
  - quantités 0, -1 et contenance + 1 ;
  - stock détail négatif ;
  - instantané posé avant l'opération ou créé par elle ;
  - avec et sans le droit `P_UPDATE_PAF` ;
  - prix 0, 1, 10 000 000 et 10 000 001.

Tests unitaires du paquet `details` : 23/23. Tests d'écran sur le WAR final :
- vente 12/12 ;
- fiche 35/35 ;
- suggestion 25/25 ;
- déconditionnement depuis la suggestion 22/22 ;
- création durcie 25/25 ;
- série 40/40 ;
- Créateur massif 34/34.

Incident : une course de la série s'est arrêtée au milieu (connexion refusée, ports Windows épuisés). Ses 60 fiches et
ses lots ont été retirés à la main : les boîtes ont été remises à 0:0, valeur que portent les 10 467 boîtes du même
genre. Depuis, une requête refusée est relancée (commit 8d1ae9aab).
