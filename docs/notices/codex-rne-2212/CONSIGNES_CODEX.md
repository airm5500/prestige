# Contre-vérification par Codex : ticket RNE (FNE B2C), demande du 22/12

Branche `PRES-/fne-b2c-ticket-ce9e88` (base `integration/recette-2026-10-29`, `e20faf362`). **Ne modifier aucun fichier
du dépôt.** Seules écritures permises : la base d'essai `clementine` par les tests ci-dessous, la propriété système
`prestige.rne.simulation` de domain4 (posée et retirée par le test). Aucun envoi réel à la FNE : jamais de
`fneUrl` de production, jamais de `fnePkey` lu ou affiché. Ne pas ouvrir `D:\CONF\LABOREX\CONF`.

## Ce qui a été fait
- `V9.0.1__ticket_rne_b2c.sql` : `KEY_RNE_TICKET` = 0, table `t_rne_vente`, droit `P_SM_SUIVI_RNE`, menu `suivirne`.
- `rest/service/fne/RneCalcul.java` : montant payé (net à payer arrondi à 5) réparti sur les lignes (plus forts
  restes), PU HT, remise %, TVA ; moyen de paiement.
- `rest/service/fne/RneVenteService.java` : envoi à la clôture (REQUIRES_NEW, délais 5 s / 10 s), statut
  CERTIFIE / NON_CERTIFIE / SANS_OBJET, relance, avoir (refund) à l'annulation, simulation.
- `rest/service/fne/RneRecu.java` : reçu RNE séparé (modèle du reçu réel photographié par l'utilisateur),
  « TICKET NON CERTIFIÉ » sans QR hors ligne.
- Branchements : `SalesRessource`, `VenteRessource` (clôtures vno/assurance, annulations), `MotifVenteRessource`
  (annulation), `GenerateTicketServiceImpl` (reçu imprimé après chaque ticket de vente, réimpression).
- `rest/RneRessource.java` (`api/v1/rne`) et écran `app/view/fne/SuiviRne.js`, déclaré dans `correctifs-affichage.js`.
- Choix : pas de file d'envoi automatique (rapport de recherche du 22/12 : la régularisation différée n'est
  confirmée par aucune source officielle) ; relance depuis l'écran de suivi.

## À faire
1. Relire le code cité : défauts, régressions possibles à `KEY_RNE_TICKET` = 0, double certification, exactitude
   des montants (remise, vente assurance : part client, arrondi), jeton jamais journalisé, transactions.
2. Rejouer les tests :
   - unitaires : `mvn -o -q test -Dtest='Rne*Test'` (JDK 11 : `C:/Program Files/AdoptOpenJDK/jdk-11.0.9.101-hotspot`) ;
   - écran (domain4 déjà déployé, verrou `D:/projet/p3/verrou-tests-ecran-domain4` à prendre et lever) :
     `NODE_PATH='D:\outils-e2e\node_modules' PLAYWRIGHT_BROWSERS_PATH='D:\pw-browsers' BASE=http://localhost:11090/prestige DB_TEST=clementine E2E_BASE_LIBRE=1 RNE_ASADMIN_PORT=11048 E2E_CAPTURES=0 node src/test/e2e/rne/test-rne-ticket.js`
3. Pour chaque point : fichier:ligne, preuve (test qui échoue ou reproduction), gravité, préexistant ou introduit.
Rendre l'avis dans la réponse.
