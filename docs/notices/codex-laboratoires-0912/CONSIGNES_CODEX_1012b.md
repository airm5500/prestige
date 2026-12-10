# Contre-vérification Codex (3e passe, 10/12) : test d'écran et dernier correctif

Même cadre que `CONSIGNES_CODEX.md` : lecture et **tests rejoués**, aucune modification du code ni du dépôt, aucun
commit, pas de `D:\CONF`, aucune colonne nominative. Réponds en français ; ta réponse finale est le contenu de
`RETOUR_CODEX_1012b.md` (ce dossier).

Commit à relire : `fd1b75808` (`git show fd1b75808`) : les confirmations « Supprimer ? » encore ouvertes sont
retirées à chaque rechargement de la grille (ton point 3 de `RETOUR_CODEX_1012.md`) ; test d'écran complété
(changement de page, double-clic, nettoyage limité aux lignes d'historique relevées).

## À faire
1. Rejouer le test d'écran (domain7 est réservé pour toi, déjà déployé avec ce commit ; un seul test à la fois) :
   ```
   export NODE_PATH=D:/outils-e2e/node_modules PLAYWRIGHT_BROWSERS_PATH=D:/pw-browsers BASE=http://localhost:14090/prestige PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain7 E2E_CAPTURES=0
   node src/test/e2e/laboratoires/test-laboratoires-gammes-0912.js
   ```
   Après le test, vérifier qu'il ne reste aucune ligne `ZZE2E LG` et que le produit d'essai est rendu.
2. Relire le correctif et dire s'il règle ton point 3 sans effet de bord (autres écrans qui utilisent
   `PrestigeConfirmation.icone`, confirmation légitime pendant un rechargement automatique).

Retour : résultat du test rejoué, puis liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
