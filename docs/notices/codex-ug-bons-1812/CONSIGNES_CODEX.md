# Contre-vérification, tour 2 : unités gratuites (v2) et liste des bons

Lecture seule. Le dossier peut changer de branche : lis le code par `git show <commit>` et `git show <commit>:<chemin>`,
jamais sur le disque. N'écris dans aucune base, ne lance aucun test e2e.

## A. Unités gratuites, commit a4d2107ce (branche PRES-/ug-a-partir-activation-1812, après 747bb95ac)
Ton tour 1 : `git show a4d2107ce:docs/notices/codex-ug-1812/codex.log` ; ma reconfirmation :
`git show a4d2107ce:docs/notices/codex-ug-1812/RECONFIRMATION.md`.
Changement : BALANCE_SQL_QUERY, RAPPORT_SQL_QUERY et TABLEAU_BOARD_SQL déduisent `SUM(m.montantttcug)` (part enregistrée)
au lieu de `SUM(CASE WHEN m.montantttcug <> 0 THEN sqlQ.montantUg ...)`. TVAS_SQL garde la condition.
Test : vente G (UG lignes 1 600, enregistré 800) ; le test lit le tableau visible. 21/29 sur l'ancien calcul, 29/29 sur a4d2107ce.
Vérifie :
1. `montantttcug` a-t-il le même sens et la même unité que l'ancien `sqlQ.montantUg` (TTC, signe des annulations,
   remise, ventes à crédit, ventes avec avoir) ? Un consommateur de `montantUg` (buildVenteBalance, tableau de bord,
   rapport d'activité, exports) devient-il faux ?
2. Le tableau de bord ne filtre pas le crédit : une vente à crédit peut-elle porter un montantttcug non nul ?
3. Le test couvre-t-il ce qu'il annonce, et reste-t-il honnête (vrai écran, nettoyage par marque, paramètre remis) ?

## B. Liste des bons, commits dfaae3962 et suivant (branche PRES-/liste-bons-puces-1812)
Demande : « ajoute des puces et agrandi le nom du tiers payant » dans le PDF de la liste des bons
(`ListDesBonServiceImpl.buildBonsPdf`). Fait : « • » devant chaque nom de tiers payant, Helvetica-Bold 11 au lieu de 8,
espace de 6 avant ; la ligne TOTAL garde sa police. Test `src/test/e2e/retours/test-lot-d.js` : 31/35 sur l'ancien PDF,
35/35 sur le nouveau.
Vérifie : rendu de la puce (encodage WinAnsi de Helvetica, U+2022), nom vide ou très long, régression sur la liste
« avec produits » et « par groupe », justesse des nouveaux contrôles du test (puce comparée aux noms des lignes TOTAL,
police 11 dans le flux).
Signale aussi si `listAllBons` échoue quand la recherche n'a pas de tiers payant (« Unexpected gap in ordinal parameter
labels [4 -> 6] » vu en production à ferke) : défaut préexistant, à classer confirmé ou suspecté.

Classe chaque point : confirmé (preuve), suspecté, faux positif.
