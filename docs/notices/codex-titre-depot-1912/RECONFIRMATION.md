# Titre de la vente en dépôt rechargée : reconfirmation de la relecture Codex (19/12)

Correction : `VenteEnDepotCtr.loadVenteData`, `me.resetTitle(lgTYPEVENTEID)` avant `updateComboxFields` (même correction
que `VenteCtr`). Test : `src/test/e2e/vente/test-titre-vente-depot-rechargee-1912.js`.

Avis de Codex (`codex.log`) : correction validée, aucune régression imputable à la ligne ajoutée.

| Point Codex | Avis | Reconfirmation | Suite |
|---|---|---|---|
| 1.1 position de l'appel | aucun défaut | relu : type pris dans la vente relue, même ordre que VenteCtr | rien |
| 1.2 libellés tiers payant appliqués deux fois | redondant, sans effet | relu : `appliquerLibellesTiersPayant` idempotent | rien |
| 1.3 bouton « assurance complémentaire » lit l'ancienne combo | moyen, préexistant (simulation) | relu ligne 6107 : exact ; existe aussi dans VenteCtr ; non prouvé par un test d'écran | suite à traiter à part, avec un test qui échoue |
| 1.4 vue recréée (`loadExistantSale`, `recoverVenteView`) | aucun défaut | relu : vue et combos hors de `#contenu` | rien |
| 1.5 réponse après fermeture de l'écran | suspecté | rechargement déjà exposé (`updateAmountFields`) ; non reproduit | suspecté, non corrigé |
| 1.6 / 1.7 nom du dépôt pris dans la combo, recherche par début | préexistant | relu ligne 4553 : `findRecord` sans correspondance exacte ; non prouvé | suite à traiter à part |
| 1.8 titre réécrit par `imposerLeDepot` si la liste des dépôts se charge après la vente | moyen, simulation | relu : `reprendreVente` impose le dépôt puis recharge 300 ms après ; course seulement si le store arrive plus tard ; non reproduit à l'écran | suspecté, non corrigé |
| 2 chemins de rechargement | aucun oubli | tous passent par `loadVenteData` | rien |
| 2 bis `recoverVenteView` sans vente : titre non remis | faible, préexistant | relu : exact ; non prouvé | suite possible |
| 3.2 sens assurance → comptant non discriminant | faible | **retenu** : test complété (« Assurance » choisie à la main, puis V ; ordre V, A, K, V, K, A, V) | test renforcé |
| 3.3 dépôt réel des ventes non vérifié | moyen | **retenu** : `lg_EMPLACEMENT_VENTE_ID` = dépôt d'essai vérifié avant et au bilan | test renforcé |
| 3.4 nom du dépôt non vérifié | moyen | **retenu** : dépôt choisi en haut de l'écran, titre comparé en entier | test renforcé |
| 3.5 libellés et blocs non contrôlés, un seul tiers payant | faible | hors du défaut corrigé ; couverts par d'autres tests de vente en dépôt | rien |
| 3.6 / 3.7 attentes fixes, nettoyage | faible | attente sur la vente courante déjà présente ; nettoyage vérifié (après le redémarrage du poste, restes du test coupé retirés par le nettoyage des tests, journal sans rupture) | rien |
| 4 réponses AJAX concurrentes | suspecté, préexistant | non reproduit | rien |

Preuves :
- test renforcé sur l'ancien code (WAR du 19/12 16:31) : 16/21, échecs aux rappels 1, 3, 4, 5, 7 (titre resté
  « VENTE ASSURANCE ») ;
- test renforcé sur la correction (WAR du 19/12 18:35) : 21/21, aucune donnée d'essai restante ;
- tests de la vente en dépôt sur la correction : rappel client comptant 15/15, rappel par numéro 11/11, saisie par
  profil 13/13.

Constat à part : `test-vente-entete-desorganisee-1912` échoue depuis le redémarrage du poste (19:12) sur sa seule
précondition de défilement (bandeau resté à 40 px du haut), sur l'ancien WAR de 16:31 comme sur le nouveau : ce n'est
pas la correction du titre ; il passait à 26/26 avant le redémarrage.
