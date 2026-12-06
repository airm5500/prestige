# Contre-vérification par Codex : gestion des détails (06/12/2026)

Claude a écrit le menu Détails : onglets « Créateur massif » et « Suggestion détail », création individuelle durcie,
seuil de suggestion, correction du déconditionnement existant (D1 à D5). Codex contre-vérifie, **en lecture seule** :
aucun test d'écran lancé, aucune écriture en base, aucun commit.

## Ce qui est à vérifier

- Branche `PRES-/gestion-details`, commits de `50c5a3185` à `f56239ee5`.
- Base de départ : `b3e3fcfc5` (`integration/recette-2026-10-29`). Diff complet : `git diff b3e3fcfc5 f56239ee5`.
- Spécification et décisions : `docs/notices/ANALYSE_GESTION_DETAILS_2026-12-02.md`. Les décisions de l'utilisateur
  y sont datées (04/12, 05/12, 06/12) : Q1 à Q12, D1 à D5, puis Q5 (option a) et Q9 (option b).
- Journaux du passage complet de Claude, le 06/12 sur domain11 (base `laborex_v1_db`), tests lancés un par un :
  `journaux/`.
  - Tests unitaires du paquet `details` : 16/16.
  - Tests d'écran : seuil 17/17, création durcie 18/18, série 33/33, Créateur massif 34/34, suggestion 24/24,
    déconditionnement depuis la fiche 21/21, déconditionnement depuis la suggestion 22/22, `ui-suivi-mvt-article` 5/5.
  - Q5 : `q5-option-b.log` (20/25) a été joué sur un WAR modifié exprès selon l'option b ; `q5-option-a.log` (25/25)
    sur le WAR de la branche.

## Questions précises

1. **Décisions = code.** Pour chaque décision de l'analyse (Q1 à Q12, D1 à D5, Q5, Q9), le code fait-il exactement ce
   qui est écrit ? Citer le fichier et la ligne ; signaler tout écart, même petit (bornes, arrondi, emplacement, droit).
2. **D3 (mouvement 05 en unités).** Une ligne dans `DeconditionServiceImpl.doDeconditionnementStock`. Claude affirme
   que tous les lecteurs du mouvement 05 attendaient déjà des unités (`ProduitServiceImpl.suivitEclate…`, mouchard de
   stock, `AuditRegularisationService`, `DetailsProduitServiceImpl.historique` qui lit le 06). Chercher **tout** lecteur
   de `typeMvt = '05'` ou de `DECONDTIONNEMENT_POSITIF` (Java, SQL, JSP, jrxml, procédures des migrations) et dire si
   l'un d'eux suppose encore des boîtes.
3. **Concurrence et tout ou rien.** Création en série (lot, clé d'idempotence, transaction) et déconditionnement (stocks
   verrouillés, clé) : une double soumission, deux postes en même temps ou une erreur au milieu peuvent-ils laisser une
   trace partielle, un stock faux ou un mouvement en double ?
4. **Calculs.** `CalculPrixDetail` (PAF = partie entière, prix aux 5 F supérieurs), `SuggestionDeconditionnement` (Q12 :
   stock après strictement au-dessus du seuil), `ControleDeconditionnement` (débordement d'entier, bornes). Chercher un
   cas qui donne un résultat faux, négatif ou un débordement.
5. **Tests.** Chaque test vérifie-t-il vraiment ce que dit son titre (écran, base, mouvements, stock, traces) ? Un test
   qui passerait aussi sur un code faux est à signaler, avec le code faux qui le prouverait. Les nettoyages remettent-ils
   tout (stocks, fiches, mouvements, historique, lots), y compris les valeurs NULL ?
6. **Sécurité.** Droits vérifiés côté serveur sur chaque route REST nouvelle (pas seulement l'onglet masqué) ; aucune
   requête SQL construite avec une valeur saisie ; aucun secret ni texte de patient dans les journaux.
7. **Règles du projet** (`CLAUDE.md`) : pas de fenêtre surgissante pour une modification (la confirmation se fait dans
   le bouton), pas de nouvelle JSP, menus déclarés dans `correctifs-affichage.js`, le mot interdit absent.

## Règles

- Lecture seule. Ne pas ouvrir `D:\CONF\LABOREX\CONF`. Ne lire aucune colonne nominative (clients, ayants droit,
  ordonnances).
- Un défaut est « confirmé » seulement avec une preuve (ligne de code et scénario précis, ou extrait de journal) ;
  sinon « suspecté ».

## À rendre

Un compte rendu en français, par question : constat (confirmé, suspecté ou conforme), preuve (fichier:ligne, journal),
gravité (bloquant, à corriger, remarque), et le test qui manquerait pour le prouver.
