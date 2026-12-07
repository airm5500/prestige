# Contre-vérification par Codex : correctifs de la gestion des détails (06/12/2026, 2e passage)

Après ton premier retour (`docs/notices/codex-details-2026-12-06/RETOUR_CODEX.md`), Claude a prouvé chaque défaut par
un test qui échouait, puis l'a corrigé. Tu contre-vérifies ces correctifs, **en lecture seule** : aucun test d'écran
lancé, aucune écriture en base, aucun commit.

## Ce qui est à vérifier

- Branche `PRES-/gestion-details`, commits de `fd62c62b9` à `6b9e11ff8`. Diff complet : `git diff c1b5c23f0 6b9e11ff8`.
- Compte rendu de Claude, point par point (avis, reconfirmation, test avant / après, commit) :
  `docs/notices/codex-details-2026-12-06/CORRECTIONS.md`.
- Décision de l'utilisateur du 06/12 sur la fenêtre de déconditionnement (option a). La fenêtre de saisie du nombre de
  boîtes reste. La réussite et le refus s'affichent dans la fenêtre. Une contenance invalide s'écrit sous le champ de
  `add.js`. Aucune boîte de message ne s'ouvre après « Enregistrer ».

## Questions précises

1. **Chaque correctif fait-il ce qu'il dit, sans régression ?** Les points à relire :
   - `DeconditionServiceImpl` : cumuls du jour, signe des instantanés, contrôle de la vente ;
   - clé d'opération et clé de lot liées à l'utilisateur (`operation`, `lot`, `lotDe`) ;
   - `ControleCreationDetail`, en particulier le droit `P_UPDATE_PAF` ;
   - `ControleDeconditionnement.refusVente` / `boitesVente`, avec l'équivalence à l'ancienne boucle quand elle se
     terminait ;
   - débordements dans `ControleDeconditionnement` et `SuggestionDeconditionnement`.

   Dis aussi si un comportement valable d'avant est maintenant refusé, par exemple une vente possible devenue refusée.
2. **Vente** (`v1/decondition/vente`). Plusieurs points à vérifier :
   - L'ordre des refus est-il juste ? La quantité est contrôlée avant la contenance.
   - L'ancien contrôle « quantité > stock boîte × contenance » est gardé : est-il cohérent avec le nouveau calcul ?
   - Un cas accepté peut-il encore rendre la boîte ou le détail négatif, déborder, ou boucler ?
3. **Option a**, dans `doDecondition.js` et `add.js`. Plusieurs points à vérifier :
   - Reste-t-il une boîte de message après « Enregistrer » ?
   - Le texte serveur est-il échappé ?
   - Après une réussite, « Enregistrer » peut-il refaire l'opération ?
   - Le message de refus peut-il disparaître sans que l'utilisateur ait rien corrigé ? Pour ce point, lire le `change`
     différé et `valeurEnvoyee`.
   - Le contrôle de contenance de `add.js` peut-il bloquer un autre mode que la création du détail ?
4. **Tests.** Chaque nouveau test vérifie-t-il vraiment son titre ? Les tests à relire :
   - `test-deconditionnement-vente-0612.js` ;
   - l'étape 4 de `test-creation-detail-durcie-0412.js` ;
   - l'étape 8 de `test-creation-serie-0412.js` (déclencheur temporaire) ;
   - le bilan commun de `commun-deconditionnement.js` (instantané, notifications, suggestions, valeurs NULL) ;
   - les assertions « aucune boîte de message » du test fiche ;
   - les tests unitaires `ControleDeconditionnementVenteCoherenceTest`, `SuggestionDeconditionnementDebordementTest` et
     `ControleCreationDetailCoherenceTest`.

   Signale tout test qui passerait aussi sur un code faux, en donnant ce code faux. Les nettoyages remettent-ils tout ?
   Le déclencheur de l'étape 8 peut-il rester en base si le test s'arrête ?
5. **Relance SQL** (`audits/commun.js`) : relancer sur `ERROR 2002` peut-il exécuter deux fois une écriture ?

## Règles

- Lecture seule. Ne pas ouvrir `D:\CONF\LABOREX\CONF`. Ne lire aucune colonne nominative (clients, ayants droit,
  ordonnances).
- Un défaut est « confirmé » seulement avec une preuve (ligne de code et scénario précis) ; sinon « suspecté ».

## À rendre

Un compte rendu en français, par question. Pour chaque point, donne :
- le constat (confirmé, suspecté ou conforme) ;
- la preuve (fichier:ligne) ;
- la gravité (bloquant, à corriger, remarque) ;
- le test qui manquerait pour le prouver.
