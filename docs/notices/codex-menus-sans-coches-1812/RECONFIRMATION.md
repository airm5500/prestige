# Reconfirmation des points de Codex : menus par paire « tout compris » / « sans produits cochés »

Retour complet de Codex : `codex.log` (lecture seule, aucun fichier modifié). Base capitale, novembre 2026.
Données relevées sur capitale (juin à décembre 2026) : les lignes cochées n'ont **jamais de remise** (0 sur 7 mois),
portent de la **TVA** (370 712 en novembre) et **une seule** a des UG (int_UG = 1, sur une vente sans part UG
enregistrée).

| Point | Avis de Codex | Reconfirmation | Test | Suite |
|---|---|---|---|---|
| 1.1 à 1.5 Version « sans » = comportement d'avant (sauf tableau de bord corrigé) | Confirmé | Relu | test-hors-ca-rapprochement-1812 (12/12, 9/12 avant), test des paires | Rien à faire |
| A2 TVA de la balance « sans » garde celle des lignes cochées (HT et marge faux) | Confirmé, élevée | **Confirmé, préexistant dans l'ancienne balance, visible sur capitale** : TVA « sans » 7 110 111 = TVA tout compris, au lieu de 6 739 399 | Test des paires rouge avant (« TVA sans = TVA des lignes comptées »), test de cohérence rouge avant (marge, tirage 1) | **Corrigé** (ef278f5cd) : colonne montantTvaToRemove, retirée en « sans » ; les deux tests passent |
| A1 Remises des lignes cochées gardées dans le net « sans » de la balance | Confirmé, élevée | Exact dans le code, préexistant ; **impossible à constater** sur les données (aucune remise sur une ligne cochée) | Aucun test rouge sur données réelles | Non corrigé (règle : seul un point prouvé est corrigé) ; suite proposée |
| A4 Remise du tableau de bord non filtrée | Confirmé, moyenne | Idem A1 (affichage de la remise), préexistant, sans remise en base | — | Non corrigé ; suite proposée |
| A5 Évolution du CA : toutes les remises retirées | Confirmé, élevée | Idem A1, préexistant (même formule avant), sans effet sans remise | — | Non corrigé ; suite proposée |
| A3 UG : dénominateur de la répartition limité aux lignes comptées en « tout compris » | Confirmé sous condition | Exact dans le SQL, introduit par le mode « tout compris » ; ne se produit sur **aucune vente** de capitale (aucune ligne cochée avec UG sur une vente à part UG) et KEY_CHECK_UG = 0 | Pas de cas en base | Suspecté, non corrigé ; suite proposée (même jeton pour numérateur et dénominateur) |
| A6 Paramètre et cache de la balance | Conforme | — | Test des paires : demandes sansCoches=true/false, deux versions lues à la suite | Rien à faire |
| A7 Héritage ExtJS, navigation, menus | Conforme | — | Menus ouverts par leur libellé dans le test des paires | Rien à faire |
| A8 PDF rapproché par simple présence d'un nombre | Confirmé | Exact (faiblesse du test) | — | **Test durci** : ligne TOTAL de la balance, colonne par colonne (ventes, brut, remise, net) ; PDF vide refusé |
| A9 Brut TTC comparé à un net dans le test | Confirmé | Exact (sans effet sur capitale, aucune remise) | — | **Test durci** : brut comparé au brut, net au net, dans les deux versions |
| A10 Nouveau test e2e absent du commit | Confirmé | Exact au moment de la relecture | — | Commité (ef278f5cd, 829cc0ed0) |
| A11 Écart de 1 655 sur le total espèces Z / balance (0512) | Non résolu | Préexistant, déjà relevé le 18/12 sur l'ancien code (codex-ligne-hors-ca-1812/RECONFIRMATION.md) ; même écart aujourd'hui | test-ticketz-balance-especes-0512 : 28/29, seul ce point | Hors de cette demande ; suite proposée |
| A12 Multi-dépôts : sansCoches non recopié | Suspecté | Exact : getBalanceForAllDepots et l'édition tous dépôts reconstruisent les paramètres sans sansCoches (valeur par défaut true = comportement d'avant) ; ces chemins ne sont pas ceux des cinq menus | — | Sans effet aujourd'hui ; à traiter si une paire « tous dépôts » est demandée |
| Migration : statut forcé à enable, MIN(id) | Suspecté, faible | Les cinq menus d'origine sont actifs sur capitale ; copie unique par menu | Migration vérifiée en base | Rien à faire |
| Performance du tableau de bord (filtre bool_ACCOUNT retiré de la sous-requête) | Suspecté | Nécessaire pour compter les ventes entièrement cochées ; non mesuré seul | — | Mesure à faire seule sur le poste (règle des mesures de temps) |

PDF des servlets (tableau de bord, TVA, rapport d'activité) : sur domain11, un PDF témoin non touché (saisie des
périmés) est lui aussi introuvable (404) ; le contenu de ces PDF n'est donc pas vérifiable sur ce domaine. Le test
l'affiche « NON VÉRIFIÉ » (jamais PASS) et contrôle quand même la demande d'impression et son paramètre sansCoches.
Le PDF de la balance (route REST) est vérifié, ligne TOTAL colonne par colonne.
