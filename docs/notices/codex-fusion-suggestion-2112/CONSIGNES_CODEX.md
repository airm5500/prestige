# Contre-vérification : fusion de suggestions de réappro, statut de la cible et bulle (i) (lecture seule)

Ne rien modifier. Ne rien écrire en base. Branche `PRES-/fusion-suggestion-statut-2112` (partie de
`origin/integration/recette-2026-10-29`, commit `a6897d742`) : voir `git diff a6897d742..HEAD`.
Ne pas ouvrir `D:\CONF\LABOREX\CONF`.

## Demande (plan du 20/12/2026, point 2)

Bouton FUSIONNER de la liste des suggestions (`Suggestion_Manager.js`, `POST v1/suggestion/merge-selection`,
`SuggestionImpl.mergeSuggestionSelection`). Avant : la cible passait toujours « MANUELLE » (`is_Process`), les sources
étaient supprimées ; une cible issue de commandées n'était plus vue comme commandée et pouvait être recommandée.

Voulu et décidé par l'utilisateur :
- deux clôturées → cible « CLÔTURÉE » + (i) « suggestion R1 et R2 fusionné et clôturé » ;
- deux commandées (sans mode) → « CLÔTURÉE » + (i) « suggestion R1 et R2 commandé et fusionné » ;
- deux commandées CSV → « CLÔTURÉE » + (i) « suggestion R1 et R2 commandé.csv et fusionné » ; même logique pour
  PHARMAML et MANUEL (« commandé.pharmaml », « commandé.manuel ») ;
- la cible issue de suggestions toutes clôturées ou commandées est VERROUILLÉE : ni saisie, ni CSV, ni PharmaML, ni
  « marquer commandée », ni réouverture, ni éclatement, ni transformation ou clonage en commande ;
- cas mélangés : « MANUELLE » dès qu'une source est encore modifiable (auto, manuelle, en cours) ; la bulle dit
  toujours la provenance de chaque source : « suggestion R1 (clôturé), R2 (commandé.csv) et R3 (manuel) fusionné » ;
- trois sources ou plus : « suggestion R1, R2 et R3 … » ;
- les sources ne sont plus supprimées : gardées sans ligne au statut `fusionnee`, hors de la liste par défaut,
  retrouvées par le filtre « Fusionnée », avec la bulle « Fusionnée dans R — était … » ;
- défaut ancien : rouvrir (« Modifier ») une clôturée la repassait « EN COURS » (`setToPending`) ; elle reste clôturée ;
- provenance enregistrée en base : migration `V8.9.4__fusion_suggestion_provenance.sql` (table `t_suggestion_fusion`),
  relue par la requête de la liste (`PROVENANCE_CIBLE`, `SUGGESTION_FUSIONNEES_QUERY`), le DTO (`SuggestionsDTO`),
  le rendu du statut et les tests ;
- confirmation de FUSIONNER dans le bouton (règle : aucune fenêtre surgissante pour une modification), plus de message
  de réussite.

Fichiers : `FusionSuggestions.java` (règles pures), `SuggestionImpl.java` (fusion, `refusVerrou`, gardes, liste),
`SuggestionService.java`, `SuggestionsDTO.java`, `SuggestionRessource.java` (CSV 409, suppression de ligne 400),
`CommandeRessource.java` (transform-order et clone 409), `Suggestion_Manager.js`, migration V8.9.4.
Tests : `src/test/java/rest/service/impl/FusionSuggestionsCoherenceTest.java`,
`src/test/e2e/plan2012/test-fusion-suggestion-statut-2112.js`, adaptés : `plan1712/test-suggestion-fusion-detail-1712.js`,
`retours/test-statuts-suggestion.js`.

## À vérifier (citer fichier et ligne)

1. **Aucune régression** : la requête de la liste pour les statuts habituels (colonnes ajoutées, sous-requêtes), le
   compteur, la pagination, la recherche par CIP ou nom ; les suggestions sans ligne restent-elles cachées ? Les
   montants lus en `Number` au lieu de `BigDecimal`/`BigInteger`.
2. **Lignes et quantités** : aucune ligne perdue ni doublée ; même produit dans deux sources cumulé ; grossistes
   différents (les lignes passent au grossiste de la cible) ; les lignes retirées des sources (déclencheurs
   d'indicateur `t_suggestion_details_indicateur_delete`, `t_sugesstion_indicateur`, état de la fiche
   `int_ORERSTATUS`) : l'état d'une fiche est-il juste après une fusion vers « cloturee » (plus « suggestion ouverte ») ?
3. **Atomicité** : `contexteFusion.setRollbackOnly()` ; ordre flush / requêtes natives (`dt_CLOTURE`,
   `t_suggestion_fusion`) ; deux fusions concurrentes des mêmes suggestions.
4. **Verrou** : `refusVerrou` couvre-t-il toutes les routes qui modifient ou commandent une suggestion (REST, JSP
   `ws_transaction.jsp`, PharmaML en arrière-plan `SuggestionPharmaMlRessource.commanderArrierePlan`, nettoyage à
   l'ouverture, `retirer-deja-en-suggestion`, `retirerLignesCouvertes`, éclatement, changement de grossiste, ancienne
   fusion `merge-suggestion`, suppression) ? Une route oubliée qui permettrait une commande en double ?
5. **Statut `fusionnee`** ailleurs : requêtes qui lisent `t_suggestion_order` sans filtre de statut (purge
   `JobCalendar.removeSuggestionO`, `existAnotherSuggesstion`, notifications, tableau de bord, prévisions,
   Support/cohérence « suggestions sans détail ») : une source gardée sans ligne y fausse-t-elle un compte ou une alerte ?
6. **Réouverture d'une clôturée** : la règle du 06/10 (« à l'ouverture En cours ») et le parcours « dernier produit →
   clôturée → question CSV » restent-ils cohérents ? Autre chemin qui repasserait une clôturée en cours ?
7. **Bulle** : texte exact, ordre (cible d'abord), encodage HTML de `data-qtip`, séparateurs `\u001f`/`\u001e` dans le
   SQL, cible fusionnée deux fois (dernier lot), cible supprimée après coup.
8. **Tests** : couvrent-ils les cas demandés (2 et 3 sources, statuts identiques et mélangés, modes différents, même
   produit, grossistes différents), le rapprochement écran = base, le bilan (aucune suppression, aucun mouvement de
   stock) ? Un test passerait-il à tort ?

Pour chaque point : constat, défaut introduit ou préexistant, gravité (bloquant / à corriger / mineur), et comment le
prouver par un essai (test qui échoue). Écris ta réponse complète en sortie. En français.
