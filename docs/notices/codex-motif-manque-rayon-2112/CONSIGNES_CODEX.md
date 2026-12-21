# Contre-vérification : ventes ratées, motif « Manque dans nos rayons », 21/12

Lecture seule. Travaille dans `D:/projet/p3/motif-2112` (branche `PRES-/motif-manque-rayon-2112`, base
`a6897d742`). Compare avec `git diff a6897d742..HEAD`. Ne lance aucun test, n'écris dans aucune base.

## Contexte
Plan du 20/12, point 3 : ajouter le motif de vente ratée « Manque dans nos rayons » (le produit est en stock, en
réserve, mais pas au rayon ; simple enregistrement, aucun déclencheur), juste avant « Autre ».
Les motifs sont dans `t_motif_vente_ratee` (latin1, créée par `V6.9.7__ventes_ratees.sql`, 9 motifs priorité 1 à 9,
`MVR_AUTRE` = 9), lus par `dal/MotifVenteRatee.findActifs` (actifs, priorité puis libellé), API
`GET v1/ventes-ratees/motifs` (`rest/VentesRateesRessource.java`), copiés dans `t_vente_ratee` (`lg_MOTIF_ID` +
`str_MOTIF`, `rest/service/impl/VentesRateesServiceImpl.java`). Écran : `VentesRateesManager.js`,
`VentesRateesCtr.js` ; éditions `ventes_ratees.jrxml`, `analyse_ventes_ratees.jrxml`.

## Modification
- `src/main/resources/db/migration/V8.9.3__motif_vente_ratee_manque_rayon.sql` : `INSERT IGNORE` du motif
  `MVR_MANQUE_RAYON` (priorité 9) ; « Autre » passe à 10 seulement s'il est encore à 9 (poste personnalisé intact).
  Flyway : `FlywayStartupBean` (outOfOrder, ignoreMissingMigrations).

## Tests
- `src/test/java/rest/MotifVenteRateeCoherenceTest.java` : migrations rejouées telles qu'écrites (installation neuve,
  5 000 postes personnalisés tirés au hasard, rejeu idempotent) ; analyse « Principaux motifs » sur 3 000 registres.
- `src/test/e2e/retours/test-motif-manque-rayon-2112.js` : écran réel (menu, fenêtre de saisie, registre, croix,
  liste du jour du bandeau, onglet Analyse, PDF, Excel, CSV) rapproché de la base ; délais plafonnés ; bilan.
- `src/test/e2e/validateur/catalogue.js` : test ajouté au module `vente-comptant` (non critique).

## À vérifier
1. La migration est-elle juste et sûre sur tous les postes (nouvelle installation, poste personnalisé, motif déjà
   présent, rejeu, ordre Flyway avec `outOfOrder`) ? Encodage du fichier et de la table latin1 ?
2. Le nouveau motif s'affiche-t-il partout où les motifs apparaissent (saisie, filtre, registre, liste du jour,
   analyse, PDF, Excel, CSV) sans troncature ni défaut d'encodage ? Un endroit oublié ?
3. Un code lit-il les motifs par priorité ou par identifiant d'une façon que l'ajout ou le passage d'« Autre » à 10
   casserait (tri, valeur par défaut, contrôle `int_PRIORITY`, autre module) ?
4. Les tests prouvent-ils le changement (échec sur l'ancien code) ? Sont-ils faibles quelque part (rapprochement
   incomplet, comparaison trop large, nettoyage incomplet, données d'autres tests, droits posés non retirés) ?
5. Régression possible ailleurs ?

Écris ta réponse complète en sortie. Pour chaque point : constat, fichier:ligne, gravité, défaut introduit ou
préexistant, et preuve (test ou raisonnement reproductible).
