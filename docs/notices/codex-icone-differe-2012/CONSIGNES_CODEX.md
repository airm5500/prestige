# Contre-vérification : deux corrections du 20/12

Tu relis en **lecture seule**. N'écris rien, ne lance aucune commande qui modifie un fichier ou une base. Réponds en
français, point par point, en citant fichier et ligne.

## 1. Logo du second mode mobile absent (branche `PRES-/icone-second-mode-2012`)

Dossier : `D:\projet\p3\icone-2e-mode-2012` ; diff : `git diff origin/integration/recette-2026-10-29...HEAD`.

Constat de l'utilisateur : « quand j'ajoute un 2e mode de paiement mobile son icone ne s'affiche pas ». Le premier mode
est WAVE, le second ORANGE ; le bouton du second mode montre une case en pointillés vide.

Cause retenue : `poserLogoBoutonExtra` (`src/main/webapp/general/app/controller/VenteCtr.js`) pose
`resources/images/modes/<MODE>.png` (128 × 128 px) en fond de la case d'icône du bouton (16 × 16 px), sans
`background-size` : seul le coin haut gauche du logo, vide, se voit. Correction : règle CSS
`.vp-btn-extra .x-btn-icon-el { background-size: contain; position center; no-repeat }` dans
`src/main/webapp/general/resources/css/vente-theme.css`.

Test : `src/test/e2e/vente/test-icone-second-mode-2012.js` (trois couples WAVE+ORANGE, ORANGE+MTN, MOOV+WAVE, trois
résolutions ; part de pixels colorés lue sur une capture du bouton ; rapprochement étiquette = mode choisi = logo).
Ancien code : 10/15 ; corrigé : 15/15.

À vérifier :
- la cause est-elle la bonne ? Y a-t-il d'autres endroits où un logo 128 px est posé en fond d'une petite case sans
  réduction (liste des modes, combo « type de règlement », écran de vente en dépôt, assurance, autres écrans) ?
- la règle peut-elle dégrader l'icône générique `paiement-mobile.png` ou un autre bouton (portée du sélecteur) ?
- le test prouve-t-il vraiment que le logo se voit (seuil, case lue, faux positif possible comme MTN dont le coin est
  jaune) ? Faiblesses du test.

## 2. Différé clients à 0 pour une vente au comptant laissée en différé (branche `PRES-/balance-differe-comptant-2012`)

Dossier : `D:\projet\p3\differe-comptant-2012` ; diff : `git diff origin/PRES-/balance-sans-ligne-hors-ca-1812...HEAD`.

Constat : vente au comptant de 1 210, rien encaissé (mvttransaction : `typeReglementId` 1, `montantPaye` 0,
`montantRestant` 1 210). La balance vente caisse affiche « Différé clients (ventes à crédit) 0 ». Demande : compter
ce différé et retirer « (ventes à crédit) » du libellé.

Correction : `VentilationBalance.construire` publie `differeClients` = { montant = reste dû comptant + reste dû
crédit, comptant, credit } (au lieu de `differeClientCredit` = crédit seul) ; `EditionBalance` (PDF) et
`BalanceSaleCash.js` (écran) lisent la nouvelle clé ; libellé « Différé clients ».

Tests : `VentilationBalanceTest`, `BalanceCreditCaisseCoherenceTest` (3 000 cas tirés, comptant et crédit),
`src/test/e2e/balance/test-balance-differe-client-1012.js` (ventes F et G au comptant en différé ; écran = réponse =
PDF = base).

À vérifier :
- `comptant.getMontantDiff()` (somme de `montantRestant` des ventes au comptant, `BalanceServiceImpl`) est-il bien le
  reste dû ? Cas d'une vente annulée, d'une vente modifiée, d'un dépôt, d'un ticket monnaie, d'un comptant avec un
  second mode : le reste dû peut-il être faux ou compté deux fois ?
- reste-t-il un lecteur de l'ancienne clé `differeClientCredit` (écrans, rapports, tableau de bord, ticket Z, autres
  branches) ? Le changement de clé casse-t-il quelque chose ?
- le différé des ventes au comptant doit-il aussi apparaître ailleurs pour que les chiffres concordent (ticket Z,
  tableau de bord) ? Signale-le, sans le corriger.
- faiblesses des tests.

## Réponse attendue

Un tableau : point, avis (confirmé / suspecté / faux positif), fichier:ligne, gravité, test qui le prouverait.
