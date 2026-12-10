# Contre-vérification Codex : balance vente caisse, paramètres caisse, export de suggestion (10/12/2026)

Lecture seule. Ne modifie aucun fichier. Ne te connecte à aucune base, ne lance ni Payara ni test d'écran, n'ouvre pas
`D:\CONF\LABOREX\CONF`. Réponds en français. Ta réponse finale est enregistrée dans `RETOUR_CODEX.md` de ce dossier.

Branche `PRES-/balance-caisse-1012`, comparée à `origin/integration/recette-2026-10-29`
(`git diff origin/integration/recette-2026-10-29...HEAD`).

Demandes et corrections :
1. Balance vente caisse (vue `BalanceSaleCash.js` et PDF `EditionBalance.java`, calcul `VentilationBalance.java`) :
   - « CRÉDIT » (Clients et ventes) et CAISSE « Ventes à crédit » = part prise en charge par les organismes seule
     (`partTiersPayant` : montantTp de la ligne VO, borné entre 0 et le net) ;
   - nouvelle ligne « Part client des ventes à crédit » = net VO − part des organismes ; TOTAL reste le chiffre
     d'affaires ; comptant + crédit + part client = chiffre d'affaires, chaque montant compté une fois ;
   - « Total caisse » en gras = espèces + mobile money + carte bancaire + chèques du résumé (ni fonds, ni entrées, ni
     sorties, ni virements), vue et PDF.
   Tests : `VentilationBalanceTest`, `BalanceCreditCaisseCoherenceTest`, e2e `balance/test-balance-credit-tp-total-caisse-1012.js`,
   `retours/test-lot-l.js` (attendus mis à jour).
2. Migration `V8.4.7__parametres_caisse_1012.sql` : trois paramètres créés s'ils manquent, remplacés sinon ; rejouable.
3. `SuggestionRessource` : nom du fichier CSV `Suggestion_<grossiste>_AAAA-MM-JJ_HH-mm-ss.csv` (`nomFichier`,
   `nomGrossiste`) ; test `NomFichierSuggestionTest`.
4. Test d'écran `vente/test-tp-retrait-derniere-ligne-1012.js` (défaut « Veuillez ajouter un tiers-payant » non
   reproduit) : le test prouve-t-il ce qu'il annonce ?

À vérifier, avec pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, et le test qui le
prouverait (scénario précis) :
- d'autres lecteurs de `ventilation.credit.montant`, `caisse.ventesCredit.montant`, `P_KPI_CREDIT` (écrans, PDF,
  exports, tableau de bord, analyse comparative) qui attendent encore le net et deviendraient faux ou incohérents ;
- `montantTp` de la ligne VO : est-ce bien la part des organismes dans tous les cas (annulations, ventes à crédit
  sans tiers payant, carnet, dépôt, ventes négatives, plusieurs organismes, paramètres d'affichage UG ou « tout
  montrer ») ? Le bornage cache-t-il une erreur ?
- `Total caisse` : les mêmes montants que le reste de la balance (espèces hors chiffre d'affaires, UG, montants
  marqués, mobile money hors des cinq opérateurs, points fidélité, ticket monnaie) ; mise en page du PDF (ligne en
  gras, libellé coupé) ;
- la migration : doublons, `str_TYPE`/`str_STATUT`, autres colonnes obligatoires de `t_parameters`, rejouabilité ;
- le nom de fichier : caractères dangereux dans l'en-tête `Content-Disposition`, grossiste absent, longueur, lenteur
  de la requête ajoutée ;
- les tests : oracles tautologiques, cas manquants, échec réel sur l'ancien code ;
- toute autre erreur ou régression.

Liste numérotée, chaque point classé confirmé / suspecté / remarque.
