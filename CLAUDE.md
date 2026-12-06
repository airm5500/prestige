# Prestige : règles de travail

## Échanges
- Répondre en français.
- Ne pas attendre une validation, sauf s'il y a une vraie question. Sans réponse au bout de 5 min, mettre le point en
  fin de file et passer à un point qui ne demande pas d'avis.

## Git
- Travailler sur la branche `claude/new-session-xm8ptu`. Commit et push après chaque étape.
- Ne jamais pousser sur `dev`, ne jamais fusionner.
- Aucun identifiant de modèle dans le code ni dans les commits.

## Code
- Aucune régression, sous aucune forme.
- Aucune fenêtre surgissante pour une modification : la confirmation se fait dans le bouton lui-même.
- Plus de nouvelles JSP : on ne supprime pas les anciennes, mais tout nouveau travail passe par les API REST.
- Ne jamais écrire « mediciel » : le remplacer partout où il apparaît.
- Tout nouveau menu est déclaré dans `correctifs-affichage.js`.
- Dans les menus et les écrans : pas de tuiles avec une couleur sur un des bords, ni les présentations standard
  qu'on voit partout sur internet. Suivre le style propre de Prestige.

## Sécurité
- Aucun secret dans le JavaScript, dans Git, dans les statuts ou dans les journaux.
- Les jetons WhatsApp restent côté serveur.
- Ne jamais journaliser le texte des messages ni les demandes des patients.
- **Ne jamais écrire dans une base de production.**
  - La copie de travail `laborex_v1_db` du poste local peut être modifiée par les tests (voir
    `outils/poste-local/LISEZMOI.md`).
  - Sauvegarder cette copie avant chaque série de tests.
- Ne pas ouvrir `D:\CONF\LABOREX\CONF` : la configuration contient des mots de passe.
- Ne pas lire les colonnes nominatives (clients, ayants droit, ordonnances) sans accord.
- Aucune recherche de clé par force brute.

## Tests
- Reproduire d'abord un défaut par un test qui échoue.
- Les tests passent par le vrai chemin de l'écran et retirent leurs données.
- L'ergonomie se teste aussi.
- Tests d'écran (règle du 06/12) :
  - sur un même domaine Payara, un seul test à la fois ;
  - sur des domaines différents (donc des bases différentes), des tests peuvent tourner en même temps ;
  - les mesures de temps (lenteurs, délais d'affichage, charge) tournent seules sur le poste, sinon elles sont
    faussées ;
  - un échec obtenu pendant que d'autres tests tournaient est rejoué seul avant d'être déclaré défaut.
- **Obligatoire pour toute nouvelle fonctionnalité et toute modification** : un travail n'est pas fini sans ses tests
  de rapprochement et de cohérence. Le but : aucun défaut ne doit arriver en production.
  - Test de rapprochement (e2e) : une donnée visible à plusieurs endroits (écran, ticket, PDF, export, base) est
    comparée partout, ligne par ligne. Exemple : `prix-reference/test-rapprochement-ticket.js`.
  - Test de cohérence (unitaire) : un calcul (montant, taux, répartition, plafond, arrondi, stock, date) est vérifié
    par ses règles (part = base × taux, somme = total, jamais négatif), sur des milliers de cas tirés au hasard avec
    une graine fixe. Exemple : `CreditLigneCoherenceTest`.
  - Jeux d'essai variés, jamais un seul cas : valeurs différentes d'une ligne à l'autre, quantité supérieure à 1, zéro,
    plafond atteint, plusieurs organismes, annulation, paramètre à 0 et à 1.
  - Chaque nouveau test doit d'abord échouer sur l'ancien code (ou sur le défaut remis à l'essai), puis passer.
  - Toute donnée écrite en base doit avoir un lecteur et un test qui la relit ; une donnée écrite et jamais relue est
    un défaut.
  - Test de bilan avant / après (e2e) : une opération laisse exactement les traces attendues, ni plus ni moins.
  - Test d'ergonomie de l'écran complet (e2e), pour tout ajout ou changement visible dans un écran : l'écran entier
    joué comme l'utilisateur, avec l'ajout affiché, à 1280 × 600 (écran 1280 × 720 avec la barre des tâches),
    1366 × 768 et 1920 × 1080 : molette jusqu'à la dernière ligne, page suivante et précédente, boutons du bas
    visibles et non recouverts (c'est eux qui reçoivent le clic). Exemple : `reappro/test-suggestion-defilement-2511.js`.
- Contrôles métier, selon l'opération (détail dans `docs/notices/STRATEGIE_TESTS.md`) :
  - stock du produit : avant ± quantité, sur le bon emplacement, jamais en double ; une annulation rend tout ;
  - mouvements : stock, caisse, recette, règlement, un seul par opération, bons montants, type, utilisateur et date ;
  - suivi des mouvements : stock initial + entrées − sorties = stock actuel, écran de suivi = base ;
  - solde du client : avant + crédit − règlements, identique à l'écran, sur les relevés et en base ;
  - parts des organismes et caisse : identiques sur le ticket, la facture, le relevé, le ticket Z et en base.
- Un défaut est « confirmé » s'il est prouvé par un test qui échoue ou reproduit par Codex ; sinon il est « suspecté ».
  Claude Code produit (exploration, tests, corrections) ; Codex contre-vérifie.
- **Contre-vérification par Codex, obligatoire** pour toute modification ou nouvelle fonctionnalité terminée, dans la
  session principale comme dans un worktree, avant de dire « fini » et avant toute fusion :
  - Codex ne modifie pas le code (consignes `CONSIGNES_CODEX.md`, retour `RETOUR_CODEX.md`, dans `docs/notices/`) :
    il relit, et il rejoue lui-même tous les tests définis ici (non-régression, unitaires, cohérence des calculs,
    ergonomie, fiabilité des données, rapprochement, bilan, simulation de l'écran réel par les clics de l'utilisateur,
    pas seulement des tests par le code) ; tout type de test ajouté plus tard s'applique aussi à Codex ;
  - Claude Code reconfirme chaque point avant d'agir : code relu à l'endroit cité, défaut préexistant ou introduit,
    gravité réelle, faux positifs écartés ;
  - seul un point prouvé par un test qui échoue est corrigé, pour ne pas créer de régression inutile en production ;
  - le compte rendu donne, pour chaque point : l'avis de Codex, la reconfirmation, le test et la correction.
- Avant de dire « fini », le compte rendu liste : les endroits où la donnée apparaît, et le test de rapprochement qui
  les compare ; les règles de calcul, et le test de cohérence qui les vérifie ; les traces attendues (stock,
  mouvements, solde), et le test de bilan ; les écrans touchés, et le test d'ergonomie de l'écran complet ; les cas
  variés couverts.
- Construction :
  - build : `mvn -o -q -DskipTests package` (JDK 11) ;
  - déploiement : `asadmin redeploy --name prestige --contextroot prestige target/prestige.war` ;
  - Prestige répond sur `http://localhost:8080/prestige`.

## Suivi
- Lenteurs et mesures : `docs/notices/RAPPORT_LENTEUR_CONNEXION.md`.
- Banc peuplé (3 ans de données générées) : `outils/banc/peupler_banc.py`.
