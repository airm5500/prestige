# Contre-verification par Codex : prix decimaux d'un BL DPCI pris pour une ligne d'UG (08/12)

Relecture EN LECTURE SEULE des modifications non commitees (`git diff`, plus le nouveau fichier
`src/test/e2e/import-bl/test-prix-decimaux-dpci-0712.js`). Ne rien modifier, ne rien ecrire en base, ne lancer aucun
test d'ecran ni serveur.

Defaut (point 3 de `RETOUR_CODEX.md`) : une ligne DPCI est une ligne d'UG si PA et PV valent 0. La lecture classait
bien sur les prix decimaux, mais la liste des produits non reconnus porte des prix tronques en entiers ; la fusion des
UG (`FusionUgReconciliation`) reclassait sur ces prix : une ligne payee a 0.5 / 0.5 (ou 0.5 / 0.9) devenait une ligne
d'UG. Reproduit a l'ecran : F 4 payees a 0.5 + 2 UG sortait « 0 payee, 6 UG » ; G 3 payees a 0.5 / 0.9 sortait « 3 UG ».

Correction : le classement de la lecture est transmis dans le champ `ligneUg` et prime dans
`FusionUgReconciliation.ligneUg` (sans ce champ, reconciliation enregistree avant : regle des prix nuls comme avant).
- import d'une commande : `FileFormaManager` (DPCI) -> `OrderItem.ligneUg` -> JSON `ligneUg` ;
- import en masse : `ImportBlMasseService.nonReconnu` (DPCI), prix decimaux des colonnes D et E.
Les prix restent tronques en entiers (francs entiers partout dans Prestige) : hors sujet.

Tests : `test-prix-decimaux-dpci-0712.js` 5/9 sur l'ancien code (4 echecs), `NonReconnuUgTest.prixDecimaux` et
`FusionUgReconciliationCoherenceTest.marqueurLigneUg` en echec sur l'ancien code, verts apres. Journaux :
D:/projet/p3/wars-import-bl-0712/journaux (decimaux-ref.log, *-dec.log).

Questions : regression (ecran de reconciliation qui lirait `ligneUg`, autres modeles, reconciliation rouverte,
creation du produit et ligne de commande, import en masse) ? Les tests prouvent-ils ce qu'ils disent ? Liste
numerotee : fichier et ligne, gravite, introduit ou preexistant, scenario concret. « aucun point » s'il n'y a rien.
