# Contre-vérification par Codex : produits sous seuil non suggérés (09/12, copie clementine)

Branche `PRES-/suggestions-sous-seuil-0912` (partie de `origin/integration/recette-2026-10-29`, `d791dc7ab`).
Codex **ne modifie aucun fichier du dépôt**. Il relit, puis rejoue lui-même les tests ci-dessous. Rendre l'avis dans la
réponse (Claude le recopie dans `RETOUR_CODEX.md`, même dossier). Interdits : `D:\CONF\LABOREX\CONF` (mots de passe),
toute base autre que `clementine_sugg`, les colonnes nominatives des clients.

## Les défauts (rapport `docs/analyses/2026-12-09/clementine-produits-sous-seuil-non-suggeres.md`, autre branche)

2. **Réception sans recalcul de la suggestion.** `CommandeServiceImpl.cloturerBonLivraisonSuivi` ne recalculait pas
   la suggestion des produits reçus : un produit livré en quantité insuffisante restait sous son seuil hors de toute
   suggestion jusqu'à sa prochaine vente (CIP 8482872, stock 7, seuil 9).
   Correction : après le commit, un appel par produit du bon à `SuggestionService.recalculerProduits` (nouveau,
   `SuggestionImpl`), qui reprend `proccessSuggetion` (mêmes contrôles que la vente). Un incident est journalisé en
   avertissement, l'entrée en stock reste validée.
3. **Suppression d'une suggestion sans trace.** `SuggestionImpl.deleteSuggestion` (bouton « Supprimer » de la liste
   et « Supprimer suggestion » des coches, même route `DELETE suggestion/suggestion/{id}`) supprimait sans rien écrire.
   Précision de l'utilisateur (09/12) : « l'utilisateur qui supprime un produit d'une suggestion auto ou supprime une
   suggestion auto doit être tracé ». Les retraits de produits (0 + Entrée, corbeille de la ligne : `removeItem` ;
   nettoyage ; équivalence DCI) passent tous par `SuggestionImpl.journaliserRetrait`, qui écrit désormais aussi une
   ligne `t_event_log` par suggestion touchée (`journaliserRetraitAuJournal`, texte `descriptionRetrait` : nombre de
   produits, référence, grossiste, statut, motif, utilisateur, `CIP NOM xQTE`).
   Suppression entière — correction : ligne `t_event_log` (type `TypeLog.SUGGESTION`, ajouté **à la fin** de l'énumération, persistée par
   rang) : utilisateur de la session, référence, grossiste, statut, nombre de produits, puis `CIP NOM xQTE` par
   produit, coupée à 1800 caractères (« … et N autres produits »). Lecteur : écran « Fichier Journal ».
4. **État de commande de la fiche (`t_famille.int_ORERSTATUS`, `b_CODEINDICATEUR`) faux** : 6585 fiches sur 11196 à
   clementine. Correction : `proc_indicateur_sugges` réécrite (`R__proc_indicateur_sugges.sql`, copie identique dans
   `V8.4.2__etat_commande_fiche.sql`) : 3/1 ligne passée/pharma d'une commande non reçue, 2/1 en cours, 4/3 entrée en
   stock attendue (dès 1 article : l'ancien test était « > 1 »), 1/1 dans une suggestion auto/pending/is_Process,
   sinon 0/0 ; la fiche n'est réécrite que si l'état change (chaque UPDATE de `t_famille` écrit un historique).
   V8.4.2 remplace les déclencheurs (insertion, modification **et suppression** des lignes de commande et de
   suggestion, changement de statut d'une commande ou d'une suggestion) et recalcule toutes les fiches.

Point 1 (produit retiré jamais resuggéré) : décision de l'utilisateur, aucun passage automatique ; la liste « Sous
seuil, à décider » d'une autre branche (`PRES-/sous-seuil-a-decider-0912`) suffit. Rien dans cette branche.

## Tests à rejouer (domain5 : http://localhost:12080/prestige, base `clementine_sugg`, un seul test à la fois)

Environnement : `BASE=http://localhost:12080/prestige DB_TEST=clementine_sugg E2E_BASE_LIBRE=1
NODE_PATH=D:/outils-e2e/node_modules PLAYWRIGHT_BROWSERS_PATH=D:/pw-browsers
PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain5 E2E_CAPTURES=0`.

| Test | Ancien code (tête d'intégration) | Nouveau code |
|---|---|---|
| `src/test/e2e/reappro/test-suggestion-apres-reception-0912.js` (point 2, écran, rapprochement, bilan) | 11/17 | 17/17 |
| `src/test/e2e/reappro/test-suppression-suggestion-trace-0912.js` (point 3, écran, Fichier Journal, bilan) | 8/15 ; avec le retrait tracé : 14/16 sur 954f3a2d2 | 16/16 |
| `src/test/e2e/reappro/test-etat-fiche-coherence-0912.js` (point 4 : toutes les fiches, puis 300 opérations tirées au hasard, graine 912) | 6585 fiches fausses ; échec à l'opération 4 | voir `RETOUR_CODEX.md` |
| `EtatCommandeFicheSqlTest`, `SuppressionSuggestionTraceTest` (3000 suppressions, graine 912 ; 3000 retraits, graine 913) | absents | verts |

Unitaires : `mvn -o -q test -Dtest=EtatCommandeFicheSqlTest,SuppressionSuggestionTraceTest` (JDK 11).

## Ce qui est demandé

Pour chaque point : défaut bien corrigé ? régression possible (vente, entrée en stock d'un gros bon : durée de la
boucle de recalcul ; déclencheurs et erreur MariaDB 1442 ; produits déconditionnés ; réserve ; commandes supprimées ;
suggestions « commandee » / « cloturee » ; fusion de suggestions, éclatement, transformation en commande) ; test
manquant ou trop faible ; donnée écrite sans lecteur. Classer chaque remarque : confirmée (prouvée par un test qui
échoue, à joindre) ou suspectée.
