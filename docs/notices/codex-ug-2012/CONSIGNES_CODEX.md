# Contre-vérification : réglage « UG déduites / comptées » des cinq écrans de chiffre (20/12)

Lecture seule : ne modifie aucun fichier. Branche PRES-/menus-hors-ca-1812-15af7b ; diff à relire :
`git diff 1e9a61320..HEAD -- src/` (68d3c605e et le commit qui retire deux reformatages hors sujet).
Conception et décisions : `docs/notices/CONCEPTION_UG_2012.md` (sections 2 et 5).

## Demande

Unités gratuites (UG) : quand le site a `KEY_CHECK_UG` = 1, la valeur des UG vendues au comptant est enregistrée avec
la vente (`mvttransaction.montantttcug`) et retirée du chiffre. Un bouton « UG déduites / comptées » (composant
`view/commun/BasculeUg.js`), visible seulement si `KEY_CHECK_UG` = 1, est ajouté sur Balance Vente/Caisse2, Tableau
bord pharmacien, Statistique sur TVA2, Rapport activité, Ticket Z (et leurs copies « tout compris »).

Décisions :
- **Écrans de chiffre** : « UG déduites » à l'ouverture (comportement d'avant). Le clic envoie `avecUg=true` à la
  recherche et aux éditions, et « (UG comptées) » apparaît dans le titre des éditions.
- **Ticket Z** (réponse du 20/12) : « UG comptées » à l'ouverture (le Z ne retirait aucune UG). Le clic envoie
  `deduireUg=true`, et la part UG de chaque caissier est retirée (`GenerateTicketServiceImpl.retirerUg`). L'aperçu
  dit « UG déduites ». L'impression, le SMS et le WhatsApp envoient toujours le vrai Z (`deduireUg` forcé à false).
- **TVA** (réponse du 20/12 : ne pas toucher) : en « déduites », la part UG n'est retirée que du taux 0. L'écart avec
  la balance est vérifié tel quel par le test (défaut connu, non corrigé).

## À faire

1. **Relire le diff.**
   - Un appel sans `avecUg` ni `deduireUg` donne-t-il exactement les chiffres et les titres d'avant, pour chaque écran
     et chaque édition (`@DefaultValue("false")`, `Params.isAvecUg()` / `isDeduireUg()`, `BalanceParamsDTO.avecUg`) ?
   - Chaque `checkUg()` remplacé par `ugDeduites(balanceParams)` dans `BalanceServiceImpl` : reste-t-il un chemin
     d'écran qui retire les UG sans tenir compte de `avecUg` (recapBalance, modes de règlement, analyse, Excel) ?
   - Le cache `CacheEtats` de la balance : la clé distingue-t-elle les deux positions (écran et édition) ?
   - Ticket Z : `retirerUg` reprend-il exactement les ventes du Z (pointées, emplacement, période, caissier) ? Le
     cumul avec `retirerHorsChiffreAffaires` peut-il compter deux fois une même somme ?
   - `BasculeUg` : relance de la recherche par `fireHandler`. Un double appel est-il possible, par exemple quand le
     bouton de recherche est désactivé pendant un calcul ?
2. **Relire les tests.**
   - e2e `src/test/e2e/balance/test-ug-cinq-ecrans-2012.js` : bilan avant / après par l'écran, deux positions et
     retour, rapprochements, ergonomie, bouton caché à 0. Peut-il passer à tort ? Les ventes d'autres tests sur la
     même base, ou les caches, peuvent-ils fausser le bilan ?
   - Unitaire `src/test/java/rest/service/impl/UgDeduitesCoherenceTest.java`.
3. **Rejouer**, si ton environnement le permet. Sinon, dis-le.
   - Unitaire : `mvn -o -q test -Dtest=UgDeduitesCoherenceTest,MenusSansCochesCoherenceTest,TicketZCalculsCoherenceTest`
     (JDK 11).
   - e2e, sur le domaine 11, base capitale : `DB_TEST=capitale E2E_BASE_LIBRE=1 BASE=http://localhost:18090/prestige
     PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain11 NODE_PATH=D:\outils-e2e\node_modules
     PLAYWRIGHT_BROWSERS_PATH=D:\pw-browsers`, sous `/d/projet/p3/avec-verrou.sh domain11 "codex ug" node …`.
   - Attendu : 87/87, 3 PDF de servlet non vérifiables sur ce domaine (`docs/notices/ug-2012/test-ug-apres.log`).
   - Sur l'ancien code : 50/70 (`test-ug-rouge-ancien-code.log`).
   - Non-régression : `docs/notices/ug-2012/nonreg-*.log`.
4. **Ergonomie.** Le bouton ajouté dans les barres (Ticket Z en 1280 × 600 notamment, barre `enableOverflow`)
   reste-t-il visible, ou part-il dans le menu de débordement ?

## Forme de la réponse

Pour chaque point trouvé :
- le fichier et la ligne ;
- défaut introduit ou préexistant ;
- la gravité ;
- « confirmé » s'il est prouvé par un test ou rejoué, « suspecté » sinon ;
- la preuve.

Une ligne « rien à signaler » par point vérifié suffit.
