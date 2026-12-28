**Relecture statique du diff `f1f91f465..HEAD`, sans Maven ni exécution de tests.**

### 1. Corrections

| Point | Verdict | Fichier et lignes |
|---|---|---|
| 1.1 | Corrigé pour le parcours des tâches. Le verrou précède la première lecture ordinaire, y compris sous `REPEATABLE READ`. | `ControleTvaBlService.java:446-456`, `TacheInterneService.java:279-280` |
| 1.3 | Corrigé. La lecture verrouillante récupère les retours récemment validés. | `ConstatLivraisonService.java:141-163,209-214` |
| 1.4 | Corrigé. Vérification de la version sous verrou. | `ConstatLivraisonService.java:258-271`, `ConstatsLivraison.js:172` |
| 2.1 | Corrigé. Statut et écart transmis à Excel. | `EtatControleManager.js:1120-1124`, `EtatControlBonResource.java:441-448` |
| 2.2 | Corrigé pour la sélection dans la grille. | `ControleReimpressions.js:182-185,223-229` |
| 2.3 | Corrigé par invalidation du jeton. | `SaisieRupture.js:152-156,203-207` |
| 2.4 | Corrigé. Le changement de grossiste remet la liste à `null` et le rappel vérifie son identifiant. | `SaisieRupture.js:169-171,313-327` |

### 2. Régressions

- **Compatibilité** — L’ancien appel `{tout:true}` sans version est désormais refusé (`ConstatLivraisonService.java:269`). Le client web est adapté. Aucun appel mobile incompatible identifié dans le dépôt.
- **Filtres vides** — Aucune régression constatée. Les valeurs absentes ou vides conservent le comportement par défaut (`FiltresControleAchat.java:42-49,131-140`).

### 3. Limites certaines des tests

**`test-retours-2812.js`**

- **96-104** — Les exports peuvent contenir des ventes supplémentaires sans faire échouer les assertions. Le PDF après sélection dans la grille n’est pas vérifié.
- **134-138** — La réponse tardive n’est pas explicitement attendue. La suppression suivie d’un changement de grossiste n’est pas testée.
- **168-171** — La concurrence repose sur des temporisations, sans preuve du chevauchement effectif ni du niveau d’isolation.
- **188-191** — Un Excel vide peut satisfaire le contrôle du statut. Le filtre `ecart` n’est pas testé et le contenu du PDF n’est pas vérifié.

**`test-place-paiement-mobile-2812.js:25-32,42-47`**

- Les champs absents ou masqués, hors codes mobiles, échappent au contrôle.
- La visibilité horizontale du bouton Terminer et le débordement supérieur des champs ne sont pas vérifiés.
- Le parcours clavier et le retour aux espèces ne sont vérifiés qu’à une résolution chacun.

**Conclusion — Les sept scénarios ciblés sont corrigés dans les parcours examinés. Les tests apportent une couverture partielle et ne démontrent pas toutes les garanties annoncées.**