# Interactions en local : retour de la contre-vérification (09/12)

Codex a relu en lecture seule `origin/integration/recette-2026-10-29...HEAD` (retour brut : `RETOUR_CODEX_BRUT.txt`).
Claude Code a reconfirmé chaque point dans le code. Seuls les points prouvés par un test qui échouait ont été corrigés.

| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | Plus de 30 articles : alertes perdues (préexistant) | **Confirmé.** Ce plafond venait de l'appel au site et n'a plus de raison d'être en local. L'oracle du test le recopiait. | `InteractionsLocalesCoherenceTest` sans plafond : échouait (vente 6, 19 alertes au lieu de 22), passe maintenant | Plafond retiré de `interactionsVente` |
| 2 | Une classe et une DCI de même clé sont confondues | **Confirmé à la lecture** (`InteractionsLocales.completer` et `alertes` ignorent le type). En pratique, il faudrait une classe qui porte exactement le nom d'une substance. | aucun | **Non corrigé**, faible gravité. Suivi proposé. |
| 3 | Mayité écrase une désactivation intercalée | **Confirmé** (lecture, puis écriture par identifiant) | `desactivationIntercaleePendantLaMiseAJourRespectee` : échouait (`1\|0\|3`), passe maintenant | Les écritures de Mayité ne touchent qu'un couple encore « à relire » (`AND bool_A_RELIRE = 1` dans l'`UPDATE`) |
| 4 | Ligne Mayité retenue à la place de la ligne de l'officine | **Plausible, c'est une question de règle.** La notice dit « la plus grave l'emporte ». Désactiver la ligne de l'officine laisse la ligne Mayité visible : il faut alors désactiver celle-ci aussi. | aucun | **Tranché par l'utilisateur (09/12) : l'officine prime.** `laSaisieDeLOfficinePrimeSurMayite` et l'oracle de `InteractionsLocalesCoherenceTest` échouaient, passent maintenant ; le test d'écran ajoute un couple Mayité CI masqué par un couple importé puis désactivé. Correction : `interactionsLocales` lit aussi les lignes non Mayité désactivées et écarte les lignes Mayité de leurs couples. |
| 5 | Couple cité par deux pages : désactivé quand sa page d'origine le retire | **Confirmé** | `coupleCiteParDeuxPagesResteActif` : échouait (`0\|4\|zzaudit alpha`), passe maintenant | La page qui le cite encore le reprend. Retirer un couple fait relire la page de l'autre membre (empreinte remise à zéro). |
| 6 | Démarrage non atomique, reprise après arrêt brutal | **Suspecté.** Deux démarrages exactement simultanés sont possibles en théorie (bouton plus planification). | aucun (concurrence EJB non reproductible par JDBC) | Non corrigé. Suivi proposé. |
| 7 | La mise à jour occupe un thread et peut tourner pendant la vente | **Suspecté, faible.** La vente ne prend pas le verrou et ne lit que des tables locales. Le délai mesuré pendant les tests est de 45 à 297 ms. | test du site muet (vente < 1 s) | Non corrigé |
| 8 | Proposition invisible pour un article lié à une DCI désactivée | **Confirmé** | `propositionPourArticleLieAUneDciDesactivee` : échouait (`[ZZA6]`), passe maintenant | L'aperçu et le compteur prennent les DCI actives, comme la recherche |
| 9 | Une réponse ancienne remplace le bandeau (préexistant, `VenteCtr.js`) | **Suspecté.** Il faut deux ajouts rapides et une réponse qui arrive à l'envers, ce qui est rare en local (< 300 ms). | aucun | Non corrigé (préexistant). Suivi proposé. |
| 10 | Migration sur une table partiellement créée | **Écarté.** La table est nouvelle et créée en une fois par V8.3.8. | – | – |
| 11 | Nom du fichier importé dans le journal | **Mineur.** C'est le journal du menu, pas les journaux du serveur, et aucun texte de patient n'y est écrit. | – | Non corrigé |
| 12 | Tests de concurrence absents | **En partie traité.** Le crochet `BaseJdbc.em(cx, apres)` intercale une action de l'officine pendant la mise à jour (point 3). Le reste (EJB, JTA) est hors d'atteinte du test JDBC. | voir 3 | – |

Après les corrections, sont au vert :
- `InteractionsServiceBaseTest` (7 tests) ;
- `InteractionsLocalesCoherenceTest` ;
- `MiseAJourMayiteTest` ;
- `ImportInteractionsTest` ;
- `TexteInteractionsTest` ;
- `PropositionsMayiteDciTest` ;
- `MiseAJourDciCoherenceTest` ;
- `CouvertureEquivalentsDciTest` ;
- les trois tests d'écran (`test-interactions-locales-0812.js`, `test-interactions-site-muet-0812.js`, `test-interactions-vente.js`).
