# Vente : prévente remise en attente, cochage comptant paginé, deux paiements mobiles en assurance (12/12)

Branche `PRES-/vente-attente-assurance-1212`, partie de `integration/recette-2026-10-29` (e20faf362).
Contre-vérification Codex : `codex-vente-attente-assurance-1212/` (consignes, retour, compte rendu).

## Point 1 — Prévente qui disparaît des « Ventes en attente » après rappel puis remise en attente : non reproduit

Gestes rejoués à l'écran, en vrais clics, chacun seul sur la base providence :

- `test-prevente-reprise-attente-1212.js` (58/58) :
  - prévente saisie par un autre compte et un autre poste (variantes admin et vendeur restreint) ;
  - reprise par le scan, mise en attente, reprise 40 s plus tard par l'icône Modifier de la liste, remise en attente, scan depuis le poste 1 ;
  - à chaque étape, contrôle de la base : statut, état, utilisateur, vendeur, type, nature, jour, absence de doublon, lignes intactes ;
  - contrôle de la liste, de la fenêtre et du scan.
- `test-vente-attente-rappels-1212.js` (82/82) : le geste décrit par l'utilisatrice, soit rappel par la fenêtre « Ventes en attente » puis « Mettre en attente », trois cycles :
  - au comptant, avec une pause de 130 s ;
  - en assurance ;
  - avec une autre vente ouverte (choix « mettre en attente »).

Sur laborex_v1_db, deux disparitions ont été observées. Elles ne laissaient aucun geste dans le journal de saisie et aucune ligne de suppression. Leur cause : le nettoyage d'autres tests lancés en même temps sur d'autres domaines branchés sur la même base. `audits/commun.js` retire toutes les ventes de l'admin d'essai créées depuis son début. Ce n'est pas un défaut du produit ; la session principale en a été informée.

Le journal de moaye ne montre aucune disparition en journée. Codex a relevé des filtres de liste qui peuvent masquer une vente sans la supprimer : propriétaire sans droit `str_SHOW_VENTE`, jour de mise à jour, nature, vente sans ligne. Il a aussi relevé une course possible sur le verrou de rappel. Aucun de ces points n'est reproduit, ils restent « suspectés ». Il faudrait le numéro d'une vente touchée en production pour aller plus loin.

## Point 2 — Cochage « C » refusé sur la page 2 d'une vente assurance : corrigé

- **Cause.** `onLigneComptantBeforeCheck` jugeait « dernière ligne à l'assurance » sur les seules lignes de la page affichée (10 par page).
- **Correction** (`VenteCtr.js`). Le total retenu est le plus grand entre `getTotalCount` et les lignes chargées. Si toutes les lignes ne sont pas chargées, c'est le serveur qui juge (`refusCochage`, sur toutes les lignes).
- **Test** : `test-comptant-pages-1212.js`, vente de 14 lignes :
  - avant : aucun PUT sur la page 2, échec ;
  - après : 32/32 ;
  - la dernière ligne à l'assurance est refusée par le serveur (PUT refusé exigé), avec un message, la coche rétablie et la base contrôlée.

## Point 3 — Vente assurance réglée par deux paiements mobiles : ouvert (décision du 12/12)

- **Correction** (`VenteCtr.js`).
  - « Associer un autre paiement mobile » est proposé en assurance.
  - Le carnet est inchangé (sans bouton) et le comptant à deux mobiles aussi.
  - La clôture assurance applique la règle du comptant : deux parts > 0, dont la somme est égale à la part client.
- **Contre-vérification Codex.** Deux défauts ont été prouvés par un test puis corrigés :
  - une part à 0 était acceptée ;
  - le mouvement de caisse de la vente comptant liée était enregistré dans le mode principal même quand celui-ci ne figurait pas parmi ses règlements. Ce défaut existait déjà en espèces + Wave.

  Détail dans `codex-vente-attente-assurance-1212/COMPTE_RENDU_CONTRE_VERIFICATION.md`.
- **Test** : `test-assurance-deux-reglements-1212.js`, voir le tableau ci-dessous.

## Endroits où la donnée apparaît, et test de rapprochement

| Donnée | Endroits comparés | Test |
|---|---|---|
| Parts de chaque mode | écran (champs reçu et second mode), requête envoyée, `vente_reglement`, ticket | cas A, B, F |
| Part client et part de l'organisme | rail de l'écran, `t_preenregistrement`, `t_preenregistrement_compte_client_tiers_payent`, ticket | cas A, B |
| Mouvement de caisse | `mvttransaction` (montant, montant payé, mode), comparé aux règlements de chaque vente | cas A, B, F |
| Recette | `t_recettes` = part client | cas A, B |
| Stock | stock avant − quantité, une seule sortie par produit | cas A, B |
| Coche « C » | écran (grille paginée) et `t_preenregistrement_detail.comptant` | test des pages |
| Prévente en attente | base, fenêtre, liste, scan | tests du point 1 |

## Règles de calcul, et test de cohérence

- Comptant liée : chaque vente garde exactement ses règlements, sans perte, et le comptant est servi d'abord. Le mode du mouvement de chaque vente figure parmi ses règlements payés : c'est le mode principal s'il y figure ; s'il n'y a aucun règlement payé (différé), le mode reste inchangé.
  - Test : `LigneComptantCoherenceTest`, tirages à graine fixe ; modes espèces, Orange et Wave ; parts au hasard, à zéro ou différé.
- Deux mobiles : part principale > 0, part secondaire > 0, et leur somme est égale à la part client.
  - Test : cas E à l'écran (refus et aucune écriture), cas B et F (acceptation).
- La part de l'organisme vaut 70 % du total, à 1 F près ; part client + part de l'organisme = total des lignes.
  - Test : cas A et B. La part client en base n'est pas arrondie, alors que l'écran, les règlements et le ticket l'arrondissent à 5 F. C'est un constat préexistant, hors du périmètre.

## Traces attendues, et test de bilan

Pour une vente close :
- une seule vente, close, non annulée ;
- un seul mouvement par vente ;
- un règlement par mode, dans `vente_reglement` ;
- une recette égale à la part client ;
- aucune dette ;
- stock diminué d'une seule fois.

Pour un refus (cas E), il ne reste rien : vente en saisie, aucun règlement, aucun mouvement.

Toutes les données d'essai sont retirées à la fin (marque ZZAUDIT) ; le contrôle final compte zéro vente restante.

## Cas variés couverts

- Quatre produits de prix différents et des quantités de 1 à 4.
- Paiements espèces + Wave (avec 500 F de monnaie), Wave + Orange (parts différentes), une part à 0, une ligne « C » couverte par le second mode seul.
- Carnet à 100 % (sans bouton) et comptant à deux mobiles.
- Vente de 14 lignes sur 2 pages.
- Comptes admin et vendeur restreint ; deux postes ; rappel avec une autre vente ouverte ; pause de 130 s.
- Paramètre de la ligne comptant à 0 et à 1.

## Non-régression (WAR p4, providence, un test à la fois)

- règlements (cas A, B, C, D, E, F) : 33/33 ;
- rappels : 82/82 ;
- prévente : 58/58 ;
- pages : 32/32 ;
- bilan ligne comptant : 23/23 ;
- rapprochement ligne comptant : 21/21 ;
- non-régression clôture : 11/11 ;
- attente-reprise : 9/9 ;
- paiement mixte : 13/13 ;
- paiement mixte avec ligne : 27/27 ;
- modes sans défilement : 12/12 ;
- tests unitaires : 26/26.
