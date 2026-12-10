# Contre-vérification Codex n° 2 : compte dici, différé client de la balance, détail des tiers payants (10/12/2026)

Lecture seule. Ne modifie aucun fichier. Ne te connecte à aucune base, ne lance ni Payara ni test d'écran, n'ouvre pas
`D:\CONF\LABOREX\CONF`. Ne recopie jamais le mot de passe provisoire de la migration V8.4.9 dans ta réponse. Réponds en
français. Ta réponse finale est enregistrée dans `RETOUR_CODEX_2.md` de ce dossier.

Branche `PRES-/balance-caisse-1012` (`git diff origin/integration/recette-2026-10-29...HEAD` et modifications non
committées du dossier de travail).

Changements à relire :
1. Compte dici : `V8.4.9__compte_dici_1012.sql` (rejouable, b_CHANGE_PASSWORD = 1, rôle Super Administrateur),
   `MotDePasseProvisoire.java`, `AccountResource.java` (auth : changement demandé avant ouverture de session ;
   nouveau chemin `auth-changer-mot-de-passe`), `AuthenticationFilter`, `HorlogeBlocageFilter`, `security/index.html`,
   `app/controler.js`. Tests : `MotDePasseProvisoireTest`, e2e `connexion/test-dici-premiere-connexion-1012.js`.
   À vérifier : contournement possible (session ouverte sans changement, appel direct d'un autre service avec le
   provisoire, limitation des essais, fixation de session), journaux sans mot de passe, autres comptes non touchés,
   replay de la migration.
2. Balance : ligne « Différé clients (ventes à crédit) » au résumé (`VentilationBalance` `differeClientCredit` =
   montantDiff de la ligne VO ; `EditionBalance` ; `BalanceSaleCash.js`). Tests : `VentilationBalanceTest`,
   `BalanceCreditCaisseCoherenceTest`, e2e `balance/test-balance-differe-client-1012.js`. À vérifier : montantDiff de
   la ligne VO est-il bien le reste dû des clients sur ventes à crédit (annulations, carnet, dépôt) ; risque de double
   compte avec « Règl. différés ».
3. Vente, panneau RÈGLEMENT (non committé) : `VenteVNO.js` composant `detailTp`, `VenteCtr.afficherDetailTp` appelé
   aux trois endroits où PART ASSURANCE est posée, masqué dans `hideAssureContainer` ; `vente-theme.css`. Valeurs
   reprises de `net.tierspayants` (compteTp, taux, tpnet), nom lu dans le bloc TP affiché. Test : e2e
   `vente/test-detail-tp-reglement-1012.js`. À vérifier : affichage périmé (retrait de ligne, changement de client,
   passage en comptant, carnet, rappel d'une vente en attente), cas où tierspayants ne correspond pas aux blocs,
   injection HTML par le nom, régression sur les chemins existants du net.

Pour chaque point trouvé : fichier et ligne, défaut introduit ou préexistant, gravité, et le scénario précis d'un test
qui le prouverait. Distingue « confirmé par lecture » et « suspecté ».
