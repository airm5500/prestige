# Contre-vérification : valorisation du stock et lignes de réserve en double (13/12)

Tu ne modifies aucun fichier du dépôt. Seul fichier à écrire : `docs/notices/codex-valorisation-reserve-1312/RETOUR_CODEX.md`.
Branche : `PRES-/valorisation-reserve-double-9d5bb0` (worktree `D:/projet/p3/prestige/.claude/worktrees/valorisation-reserve-double-9d5bb0`).
Le changement à relire : `git diff 929ba0940..HEAD`.

## Le défaut (constaté en production à ferke le 12/12)

« Édition valorisation total » (SockServlet `mode=VALORISATION`, date du jour) tombait en page 500. Un produit avait trois
lignes de réserve actives (`t_type_stock_famille`, type 2, `enable`, même emplacement, toutes à 0) ; la sous-requête de
`ProduitServiceImpl.qtyExpr` rendait plusieurs lignes (MariaDB 1242), le `catch` rendait un état vide sans `tvas`, puis
`Stock.produireValorisation` faisait une NullPointerException. La table n'a aucune contrainte d'unicité.

## La correction

1. `qtyExpr` : `SELECT MAX(z.int_NUMBER)` ; écran (`getValeurReserveStockForCurrentDate`) : jointure sur la table dérivée
   `RESERVE_ACTIVE_MAX` (MAX par produit) au lieu de la jointure directe, qui comptait les doublons deux fois.
   Règle : plusieurs lignes actives d'un même produit et emplacement → la plus grande, jamais la somme.
2. Relevé de nuit (`DailyStockService.loadReserveMap`) : même règle (MAX) au lieu de « la dernière ligne lue ».
3. Échec du calcul : `ValorisationDTO.echec()` dans les six `catch` de la valorisation ; `Stock.exigerEditable` lève
   `ValorisationIndisponibleException` (`@ApplicationException`) ; `SockServlet` répond une page lisible (500, texte
   clair, aucun détail technique) pour le PDF et l'Excel.

## À vérifier, en citant fichier:ligne

1. La règle MAX est-elle cohérente avec ce que montrent la fiche article, l'écran réserve et le module réserve
   (`ReserveServiceImpl.findTypeStock`, `setMaxResults(1)`, ligne quelconque) ? Cas où MAX donne un chiffre faux.
2. Reste-t-il, dans la valorisation (jour, historique JSON, relevé relationnel, archivage automatique), un chemin qui
   peut encore tomber en 1242 ou en NPE ? Plus largement, inventaire des lectures de `t_type_stock_famille` qui peuvent
   échouer avec des doublons (sous-requête scalaire sans agrégat ni LIMIT, `getSingleResult` sans `setMaxResults`).
3. `RESERVE_ACTIVE_MAX` dans une requête native avec paramètres nommés : un seul `:emplacementId`, filtres de mode
   (famille, emplacement, grossiste, intervalle) intacts.
4. Exception applicative : est-elle bien rendue telle quelle par le conteneur au servlet (pas d'EJBException) ; la
   transaction déjà marquée en annulation ne change-t-elle rien ? L'archivage automatique (`ValorisationPdfArchiveService`)
   garde-t-il un comportement correct ?
5. Régressions : état rayon inchangé, totaux en 64 bits de l'écran inchangés, archivage, export Excel en mode Simple.
6. Origine des doublons : chemins qui créent une ligne de réserve sans vérifier l'existante (voir le compte rendu).
   Confirmes-tu, infirmes-tu, en vois-tu d'autres ?

## Tests à rejouer toi-même

Poste local, domaine **domain8** (http://localhost:15090/prestige, base `laborex_v1_db`, WAR de la branche déployé).
Ne pas utiliser domain9 ni la base capitale, ni domain1. Verrou : avant chaque test d'écran, attendre l'absence de
`D:/projet/p3/verrou-tests-ecran` puis créer `D:/projet/p3/verrou-tests-ecran-domain8` (fichier `qui`), le retirer à la
fin du test, même en cas d'échec. Rien sous le verrou global.

Variables : `BASE=http://localhost:15090/prestige PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain8
NODE_PATH=D:\outils-e2e\node_modules PLAYWRIGHT_BROWSERS_PATH=D:\pw-browsers DB_TEST=laborex_v1_db`.

- Écran réel (clics) + rapprochement écran / PDF / Excel / base + bilan + ergonomie 3 tailles :
  `node src/test/e2e/stock/test-valorisation-reserve-doublons-1312.js`
- Cohérence (400 produits tirés au hasard, graine fixe, transaction annulée) et échec du calcul :
  `mvn -o -q test -Dtest=ValorisationReserveDoublonsCoherenceTest,ValorisationEditionEchecTest` (avec `DB_TEST`).
- Non-régression : `node src/test/e2e/retours/test-valorisation-archivee.js`, et les tests unitaires
  `ValorisationPdfArchiveTest`, `SetValorisationTest`.
- Simule aussi toi-même, dans l'écran, un produit à deux lignes de réserve actives (données marquées ZZE2E, retirées
  ensuite) : chiffres de l'écran, PDF et Excel des trois onglets.

## Retour attendu

`RETOUR_CODEX.md` : pour chaque point, constat, gravité, preuve (test qui échoue ou reproduction), introduit ou
antérieur ; résultat de chaque test rejoué (nombre de contrôles OK).
