# Plan du 21/12/2026 : bilan

Branche `PRES-/plan-2112`, base d'integration 4ed97a21f. Non fusionnee.

| Point | Fait | Donnee comparee | Test |
|---|---|---|---|
| 1. Vente a un depot | icone d'impression sur chaque ligne ; bon de controle PDF : case a cocher, « Qté retenue », total, visa, « Page x / y » | PDF = base = liste, ligne par ligne | `plan2112/test-bon-controle-2112.js`, `BonControleVenteCoherenceTest` |
| 2. Ventes en attente | meme icone, meme bon (client a la place du depot) | idem, vente de 45 lignes sur 2 pages | idem |
| 3. Bons par organisme | « Page x / y » sur les 3 editions | numeros de ticket du PDF = ecran | `plan2112/test-pagination-bons-2112.js` |
| 4. BL Tedis | modele passe de 8 a 10 colonnes : import toujours juste ; designation desormais reprise ; numero de lot garde pour un produit non reconnu | commande + non reconnus = fichier ; lots = fichier | `plan2112/test-import-tedis-10-colonnes-2112.js`, `TedisDesignationCoherenceTest` |
| 5. Annulation datee | ticket d'annulation imprime automatiquement, une fois | appel d'impression = annulation creee | `vente/test-annulation-datee-1612.js` |
| 6. Comptes desactives | retires de RH > Employes (et son PDF), des collegues et des membres affiches de la messagerie ; rien n'est supprime | ecran = PDF = base | `plan2112/test-utilisateurs-desactives-2112.js`, `EmployesComptesDesactivesTest` |
| 7. Icone du 2e mobile | bouton carre, logo dans tout le cadre | cadre et etiquette mesures a 3 resolutions | `vente/test-icone-second-mode-2012.js` |

## Contre-verification Codex, chaque point reconfirme

| Avis de Codex | Reconfirmation | Suite |
|---|---|---|
| Bon de controle d'une vente d'un autre vendeur | fonde, introduit | memes droits que les listes ; test avec un vendeur limite |
| Devis imprimable | fonde, introduit | seuls les statuts d'attente ; teste |
| Equipe RH enregistree sans l'employe masque ; absences et badges touches | fonde, introduit | filtre limite a l'onglet Employes et a son PDF ; teste |
| Groupe renomme : membre desactive perdu | fonde | membre garde ; teste |
| Colonne deplacee : Modifier declenche Supprimer (depot) | fonde, preexistant, aggrave par la colonne ajoutee | action reconnue par sa colonne ; teste |
| Nettoyages de tests trop larges | fonde (2e et 3e passes) | limites aux commandes rendues par le serveur et aux employes crees par le test |
| Bon imprimable pour une vente encore en saisie | fonde mais sans danger (memes droits, lecture seule) | laisse |

Preexistants, non traites : au-dela de 500 conversations un ancien non lu peut manquer dans la liste ; logo qui se
charge apres le retour au bouton generique.

## A decider
- Derniere colonne Tedis (0 ou 1) : une seule ligne sur 66 vaut 1 (ANTALGEX T GEL B/20). Ignoree pour l'instant.

## Decide le 22/12
- Fichiers Tedis `AV-…` (avoirs) : refuses a l'import des BL, avec la raison a l'ecran ; aucune commande, ligne ni trace.
  Reconnus au nom du fichier : un avoir renomme sans `AV-` passerait encore.

## Resultats
- Construction complete : 3722 tests unitaires, aucun echec.
- Version finale sur domain6 : les 6 tests du plan passent. Sur l'ancien code, les 6 echouent.
- 3e passe de Codex : plus de point bloquant dans le code.

## Non-regression (domain6, laborex_v1_db)
26 tests. 17 passent d'emblee ; 9 echecs rejoues avec la version 4ed97a21f sur la meme base :
- 8 echouent de la meme facon : messagerie (menu introuvable), RH connexions, borne de pointage, bons par organisme (clic),
  annulation (2 tests), reconciliation (TVA Copharmed lue dans le fichier), style des icones de la caisse ;
- `test-import-bl-masse-0112` passait sur l'ancienne version : le client de base avait rendu une reponse vide au test. Rejoue
  sur la version finale : 86/86.
Version finale 3f05d78de : cinq fichiers seulement reformates, remis a l'identique avant la derniere construction.
