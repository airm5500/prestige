# Contre-vérification Codex : réserve, bouton « Clôturer » et suggestions automatiques « Système » (plan du 20/12, points 1 et 4.b)

Lecture seule. Ne rien modifier, ne rien lancer qui écrive en base ou dans le dépôt. Répondre en français.
Dépôt : `D:\projet\p3\prestige\.claude\worktrees\agent-aedd6982f251ecec8`, branche `PRES-/reserve-cloturer-2112`.
Comparer `a6897d742` (ancien code, intégration) au dernier commit de la branche : `git diff a6897d742 HEAD`.
Contexte de la demande : `git show b85cf28fc:docs/notices/RAPPORT_PLAN_2026-12-20.md` (points 1 et 4.b).

## Règles du projet (CLAUDE.md)
Aucune régression ; aucune fenêtre surgissante pour une modification (confirmation dans le bouton) ; pas de nouvelle
JSP ; toute donnée écrite doit être relue (écran, export) ; tests de rapprochement, de cohérence (graine fixe) et de
bilan ; un test doit échouer sur l'ancien code.

## A. Bouton « Clôturer » (point 4.b)
Défaut : une suggestion EN_COURS avec des lignes TRAITEE ne pouvait ni être supprimée (refus voulu) ni être terminée
(`supprimerLigne` ne finalisait jamais ; « Traiter » : « Aucune ligne à traiter »). Cas réels plaque : SR-RAY-7VJ3Q,
SR-RES-261208-192600.
Correction :
- `ClotureSuggestionReserve.java` (nouveau, règles pures) : ligne résolue = TRAITEE, SUPPRIMEE, ANNULEE ; clôturable =
  statut EN_COURS et au moins une TRAITEE ; motif « Clôturée avec N lignes non traitées » (singulier pour 1).
- `SuggestionReserveServiceImpl.cloturer` : suggestion lue en PESSIMISTIC_WRITE (première lecture), lignes relues en
  PESSIMISTIC_WRITE, refus DEJA_CLOTUREE / NON_CLOTURABLE avant `verifierVerrou` (qui écrit le verrou), puis lignes non
  résolues → SUPPRIMEE, retenue 0, motif ; suggestion → TRAITEE, dt_CLOTURE, utilisateur de clôture, dt_TRAITEE si vide,
  verrou rendu. Aucun stock ne bouge.
- `supprimerLigne` → `terminerSiPlusRienAFaire` : la dernière ligne restante d'une suggestion traitée en partie la
  termine (réponse `suggestion_terminee`).
- `traiterLigneIsolee` : refus si la suggestion est TRAITEE (clôturée sur un autre onglet pendant un traitement).
- REST `PUT v1/suggestion-reserve/{id}/cloturer`, mêmes droits que `traiter` (P_TRAITER_RESERVE / P_SM_RESERVE +
  P_RESERVE_SUGGESTION).
- Écran `traitementSuggestion.js` : bouton « Clôturer » (EN_COURS + au moins une ligne traitée + saisie autorisée),
  `PrestigeConfirmation.bouton` (premier clic rouge « Confirmer : clôturer et retirer N lignes non traitées ? »),
  rechargement ; après 0 + Entrée sur la dernière ligne, rechargement si `suggestion_terminee`.
- Message de refus de suppression : renvoie vers « Clôturer ».

## B. Suggestions automatiques (point 1)
- Créateur = utilisateur système existant `00` (`createurAuto`, repli sur l'utilisateur de l'opération s'il manque) dans
  `ouvrirSuggestionAuto` (ventes ET BL) ; emplacement et calcul inchangés (utilisateur de l'opération).
- « Système » affiché : `nomUtilisateur` (liste « Créée par », fenêtre, compte rendu, export Excel) et
  `ws_generate_pdf_suggestion.jsp` (PDF).
- Bulle du BL dans la liste : l'opérateur est désormais l'utilisateur du BL (posé par l'entrée en stock) au lieu du
  créateur de la suggestion (qui serait devenu « Système »).
- `TSuggestionReserve.findOuverteAuto` : plus de `dtOUVERTURE IS NULL` ; à la place, verrou de saisie absent ou périmé
  (même délai de 20 min que partout ailleurs), statut A_TRAITER, ordre du plus récent. `rattacher` relit la suggestion
  choisie en PESSIMISTIC_WRITE (`libreAuxAjouts` / `saisieLibre`) ; occupée → nouvelle suggestion (aucune perte de
  produit). `dejaProposeDansSuggestionOuverte` inchangé (pas de doublon de produit). Suggestions de BL inchangées.
- Aucune migration.

## Tests
- `src/test/java/rest/service/impl/ClotureSuggestionReserveCoherenceTest.java` (graines fixes).
- `src/test/e2e/reserve/test-suggestion-cloturer-2112.js` (écran réel : traitement, Clôturer, rapprochement fenêtre /
  compte rendu / Excel / PDF / liste / base, bilan stocks et mouvements, dernière ligne retirée, refus).
- `src/test/e2e/reserve/test-suggestion-auto-systeme-2112.js` (remplace test-suggestion-ouverte-nouvelle-1512.js :
  règle du 15/12 point 5 remplacée à la demande).
- `src/test/e2e/reserve/test-suggestion-bl-info-1512.js` (créateur 00 pour le BL, opérateur de la bulle = utilisateur du BL).
- `src/test/e2e/securite/test-droits-serveur.js` (route cloturer refusée sans le droit).

## À vérifier
1. Concurrence et interblocages : ordre des verrous de `cloturer` (suggestion puis lignes) comparé à
   `traiterLigneIsolee`, `supprimerSuggestion`, `majQuantiteRetenue`/`supprimerLigne` (`relireSousVerrou`),
   `annulerLigneIsolee`, `ouvrirPourTraitement`, et à `rattacher` (vente : refresh PESSIMISTIC_WRITE de la suggestion
   puis insertion de ligne ; `ecarterSensInverse` met à jour des lignes avant). Une vente peut-elle ajouter une ligne
   à une suggestion pendant qu'on la clôture ou qu'on la traite ? Une ligne ajoutée peut-elle être traitée sans avoir
   été vue (verrou périmé au bout de 20 min, fenêtre restée ouverte) ? Gravité réelle.
2. Clôture : un refus n'écrit-il vraiment rien ? Lignes ANNULEE, ECHEC (code gardé), MODIFIEE, SUPPRIMEE déjà
   présentes : bon traitement ? Compte rendu (`compteRendu`, `raisonNonTraitee`), export Excel, PDF JSP, liste : la
   donnée écrite (statut, dt_CLOTURE, lg_USER_CLOTURE_ID, motif) est-elle relue partout ? Annulation ultérieure d'une
   suggestion clôturée (`recalculerStatutApresAnnulation`) : comportement correct ?
3. `terminerSiPlusRienAFaire` : appelants de `supprimerLigne` (REST DELETE ligne, `majQuantiteRetenue` à 0, autres ?) ;
   une suggestion sans ligne traitée ne doit pas passer TRAITEE ; ANNULEE + SUPPRIMEE sans TRAITEE ?
4. Suggestions auto : régression possible sur la cloche / le badge (`suggestionsEnAttente`), le filtre « utilisateur »
   de la liste, le tri par créateur, le tableau de bord, les notifications, le mobile (`SynchroTerminalRegles`), les
   rapports qui lisent `lg_USER_CREATEUR_ID` ; utilisateur `00` désactivé : problème à l'affichage ou à l'écriture
   (clé étrangère, entité TUser) ? Officine à plusieurs emplacements : emplacement bien celui de l'opération ?
5. `findOuverteAuto` : ordre DESC + verrou ; plus de seconde suggestion dans le scénario plaque (une ouverte puis
   fermée sans traitement) ; cas où la plus récente est EN_COURS ; produit jamais perdu ni proposé deux fois.
6. Écran : visibilité du bouton (consultation seule, A_TRAITER, TRAITEE, ANNULEE), confirmation dans le bouton (pas de
   fenêtre), double-clic, erreurs serveur (403 / refus) affichées.
7. Les tests prouvent-ils le défaut sur l'ancien code et la correction ? Nettoyage limité aux données du test (marque
   ZZE2E) ? Données réelles jamais écrites ?
8. Tout autre défaut introduit.

Pour chaque point : fichier et ligne, gravité, preuve ou scénario précis, défaut introduit ou préexistant.
Écrire le retour complet dans la sortie standard.
