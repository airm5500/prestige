# Contre-vérification Codex : plan du 08/12, points 4 (MAJ RAPIDES de la réserve) et 5 (refus de la liste réserve)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit,
n'ouvre pas `D:\CONF`. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md`.

Branche `PRES-/plan0812-points4-5-reserve` ; diff : `git diff integration/recette-2026-10-29...HEAD` (ou `git show HEAD`).

## Décisions de l'utilisateur
Point 4 : onglet « MAJ RAPIDES » de la gestion des réserves, réservé au droit P_RESERVE_MAJ_RAPIDE ; panier de
produits ; saisie du rayon OU de la réserve, l'autre se recalcule (total toujours atteint, jamais dépassé), ou les deux ;
valeurs actuelles rappelées ; validation produit par produit, refus ligne par ligne ; motif obligatoire (motifs
paramétrables, valeur par défaut), commentaire facultatif ; tout est tracé ; pas d'annulation depuis l'historique ; ne
touche jamais le compteur de ventes (int_NOMBRE_VENTES) ; aucune barre de défilement à 1280×600 ; un seul clic + roue.
Point 5 : les refus de l'enregistrement de la LISTE RÉSERVE sont gardés en base (t_liste_reserve_refus), filtre
« Refusés », exports Excel/PDF qui suivent le filtre ; un refus disparaît quand le produit est enregistré sans refus.

## Fichiers
- V8.3.5__liste_reserve_refus.sql, V8.3.6__reserve_maj_rapide.sql
- rest/service/impl/MajRapideReserve.java (règle pure), ReserveServiceImpl.java (majRapide, majRapideLot, doMove
  remettreCompteur, annulerMouvement, historique), ReserveService.java, ReserveRessource.java (routes maj-rapide)
- ListeReserveService.java, ListeReserveExcel.java
- webapp : reserve/MajRapideGrid.js, ReserveManager.js, HistoriqueGrid.js, ListeReserveGrid.js, view/Header.js
- tests : MajRapideReserveCoherenceTest.java, e2e stock/test-reserve-maj-rapide-0812.js, stock/test-liste-reserve-refus-0812.js

## À vérifier
1. Exactitude des stocks : verrous (REQUIRES_NEW par produit, ordre des verrous), contrôle des valeurs vues, stock
   rayon disponible vs int_NUMBER, t_type_stock_famille rayon, aucun stock négatif, total conservé.
2. Compteur de ventes jamais touché par la MAJ rapide ; comportement des autres mouvements inchangé (régression).
3. Trace : origine, motif (libellé figé), commentaire ; lecteurs (historique écran, Excel) ; annulation refusée.
4. Droits : routes et onglet ; cas droits inconnus au rendu.
5. Point 5 : upsert/suppression des refus, filtre REFUSES, Excel/PDF, rapprochement écran / base.
6. Régressions possibles sur les autres onglets (TOUT, REAPPRO, REASSORT, SUGGESTIONS, HISTORIQUE, LISTE) et sur les
   lecteurs de t_mouvement_reserve (suivi, audits).
7. Tests : couvrent-ils les règles, les cas variés, le bilan avant/après ? Manques ?

## Format du retour
Pour chaque point : titre, gravité (bloquant / important / mineur / remarque), fichier:ligne, scénario concret qui
échoue, et s'il est introduit par cette branche ou préexistant. Pas de point sans endroit précis du code.
