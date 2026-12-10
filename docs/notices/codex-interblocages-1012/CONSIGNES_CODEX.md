# Contre-vérification Codex : interblocages MariaDB 1213 à la clôture des ventes (10/12/2026)

Codex **ne modifie aucun fichier du dépôt**. Il relit, puis rejoue lui-même les tests ci-dessous, un seul à la fois.
N'ouvre ni `D:\CONF\LABOREX\CONF` ni aucun `domain.xml` (mots de passe). Ne lis aucune colonne nominative (clients,
ayants droit, ordonnances). N'écris dans aucune base, sauf les bases jetables que créent les tests eux-mêmes et la
copie d'essai `laborex_audit`. Réponds en français.

Branche `PRES-/interblocages-verrouiller-articles-984bba`, commit `483dec088`, partie de l'intégration `31e2bd284`
(`git diff 31e2bd284 HEAD`).

## Le défaut

Essai de charge du validateur (10/12, domain2, base `capitale`, 15 postes dont 9 caisses et 3 états lourds) :
91 erreurs 1213 « Deadlock found » en 19 minutes. Victimes au journal du serveur : `CommandeRessource.addItem`
(ajout d'un article en commande), `SalesServiceImpl.refuserVenteDetailInvendable` / clôture de vente
(`MvtProduitServiceImpl.verrouillerArticles`), et quelques `suggerer`, `lireCompteur`, `findStock`.

Diagnostic (journal MariaDB avec `innodb_print_all_deadlocks`, 4 interblocages relevés, tous avec la suggestion
« quantités vendues » de l'écran Récap articles vendus, `SuggestionImpl.creerLignesArticlesVendus`, des milliers de
lignes en une transaction de 15 à 20 s) :
- 3 contre `addItem` : l'insertion dans `t_order_detail` attend un verrou d'intention d'insertion sur l'index
  `t_order_detailIdex` (`str_STATUT`), dont la suggestion tient les intervalles en partagé. Origine : le déclencheur
  d'insertion appelle `proc_indicateur_sugges`, dont les `IF EXISTS (SELECT …)` sont, dans un déclencheur, des
  lectures **verrouillantes** (lignes et intervalles, jusqu'à la fin de la transaction).
- 1 contre la vente : la vente verrouille fiches et stocks par identifiant croissant (`TreeSet`), la suggestion
  écrivait ses lignes dans l'ordre des grossistes puis d'une `HashMap` (verrous partagés de clé étrangère et mise à jour
  de `t_famille` par le déclencheur dans un ordre quelconque).

Les pistes de la demande (le `flush()` avant chaque `refresh(PESSIMISTIC_WRITE)` de `verrouiller`, et l'ordre
alterné stock / fiche) ont été examinées : l'ordre de la vente est croissant et cohérent, le `flush` n'apparaît dans
aucun cycle relevé. `MvtProduitServiceImpl` n'est **pas modifié**. Le défaut §4.3 du rapport du 29/10 (deux caisses
sur le même article : conflit de version, seconde vente refusée) n'est pas touché.

## Ce qui a été fait

1. `src/main/resources/db/migration/V8.4.8__indicateur_ajout_sans_verrou_intervalle.sql` : procédure
   `proc_indicateur_ajout` (l'état de la fiche devient le plus haut, par rang, de l'état présent et de celui de la
   ligne ajoutée, en un seul `UPDATE t_famille` par clé) ; déclencheurs d'**insertion** `t_order_details_indicateur`
   et `t_sugesstion_indicateur` réécrits : en-tête lu par sa clé en lecture simple (`SELECT COUNT(*) INTO`, non
   verrouillante, vérifié dans un déclencheur), plus d'appel à `proc_indicateur_sugges`. Les déclencheurs de
   modification, de suppression et d'en-tête gardent le recalcul complet de V8.4.2.
2. `SuggestionImpl.creerLignesArticlesVendus` : les en-têtes restent créés par grossiste ; les lignes sont collectées
   puis écrites triées par produit puis grossiste (`ordreEcriture`, même ordre de chaînes que le `TreeSet` des
   caisses) ; en-tête sans ligne supprimé comme avant ; une ligne en erreur est ignorée et notée « Erreur technique »
   comme avant.
3. `R__proc_indicateur_sugges.sql` (et copie identique dans V8.4.8) : `FORCE INDEX (lg_FAMILLE_ID)` sur les trois
   lectures de `t_order_detail` (constat de la session principale : sans indication, MariaDB lit par l'index de statut,
   parcours d'intervalle ou intersection ; dans un déclencheur, toutes les lignes du statut sont verrouillées et l'ajout
   en commande d'un autre produit attend). Protège les chemins de modification, de suppression et d'en-tête.

## Tests à rejouer (un seul à la fois)

| Test | Ancien code | Nouveau code |
|---|---|---|
| `MARIADB="mariadb --defaults-extra-file=$HOME/.prestige-e2e.cnf" bash src/test/e2e/perf/interblocage-indicateur.sh` (base jetable : scénarios suggestion lourde × ajout en commande, et clôture de vente × suggestion lourde, ordres rejoués à l'identique) | scénarios 1 et 2 : 1 interblocage chacun ; scénario 3 (recalcul de A × ajout de B, 30 000 lignes) : 1205 sur V8.4.2 et sur V8.4.8 sans FORCE INDEX ; ECHEC | 0 interblocage, 0 attente, 0 écart d'état, OK |
| `node src/test/e2e/perf/coherence-indicateur-ajout.js` (base jetable, 4 000 opérations tirées au hasard, graine 20261210 ; trois passages : V8.4.2 seule, V8.4.2 + V8.4.8, variante faussée qui doit échouer) | — | 3/3, 0 écart ; variante faussée détectée |
| `mvn -o -q test -Dtest=OrdreEcritureSuggestionTest,EtatCommandeFicheSqlTest` (JDK 11 : `C:/Program Files/AdoptOpenJDK/jdk-11.0.9.101-hotspot`) | `ordreEcriture` absent (ne compile pas) ; égalité R__ = V8.4.8 fausse | 1/1 et 4/4 |
| `src/test/e2e/reappro/test-suggestion-quantites-vendues-1012.js` (écran : Récap articles vendus › Suggérer › quantités vendues puis quantités de réappro ; bilan, rapprochement avec la liste affichée, cohérence de l'état des fiches, retrait) | — | 28/28 (domain8, `laborex_audit`) |
| Non-régression écran : `reappro/test-etat-fiche-coherence-0912.js`, `reappro/test-suggestion-apres-reception-0912.js`, `commande/test-effet-ajout-commande-0612.js`, `reappro/test-commande-boutons-2111.js`, `commande/test-creation-bl-0312.js`, `vente/test-creation-vente-coherence-1911.js`, `reappro/test-sous-seuil-a-decider-0912.js`, `reappro/test-suggestion-nettoyage-0312.js` | verts | 5/5, 17/17, 11/11, 11/11, 38/38, 16/16, 32/32, 18/18 |

**Ordre de travail.** Phase 1 (maintenant) : relecture seule, aucun test lancé (une campagne de mesure tourne sur
le poste). Phase 2 (sur un second message) : rejouer les tests ci-dessus.

Environnement des tests d'écran : le domaine et la base sont donnés dans le message qui lance cette relecture
(variables `BASE`, `DB_TEST`, `E2E_BASE_LIBRE=1`, `NODE_PATH=D:/outils-e2e/node_modules`,
`PLAYWRIGHT_BROWSERS_PATH=D:/pw-browsers`, `PAYARA_DOMAINE`, `E2E_CAPTURES=0`). Ne lance aucun essai de charge ni
aucune mesure de temps.

## Ce qui est demandé

Pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, et le test qui le prouve (scénario
précis, à joindre s'il échoue).

1. **Exactitude de l'état de la fiche** : la mise à jour incrémentale à l'insertion donne-t-elle toujours le même
   état que le recalcul complet (`R__proc_indicateur_sugges.sql`, V8.4.2) ? Cas : fiche dont l'état stocké est faux ou
   `NULL`, `int_ORERSTATUS` hors des valeurs connues, `b_CODEINDICATEUR` incohérent, ligne insérée dans une commande
   reçue, supprimée, `recu` NULL, suggestion fermée, ligne sans produit, statuts hors liste, insertions multiples dans
   un même ordre SQL.
2. **Concurrence** : la lecture non verrouillante de l'en-tête (instantané de la transaction, lecture répétable)
   peut-elle laisser un état faux quand une autre transaction change en même temps l'en-tête (commande reçue,
   supprimée, suggestion fermée) ou supprime / modifie une ligne du même produit ? Comparer avec l'ancien code
   (lectures verrouillantes). Donner l'ordre exact des deux transactions si un état faux est possible.
3. **Interblocages restants** : d'autres chemins gardent-ils les lectures verrouillantes (déclencheurs de modification
   et de suppression, en-têtes, code Java qui écrit `int_ORERSTATUS` directement) au point de reproduire l'erreur 1213
   sous la charge décrite ? Le nouvel ordre d'écriture de la suggestion est-il vraiment celui des caisses (comparaison
   de chaînes, produits déconditionnés et leur boîte, stocks) ?
4. **Régressions** de `creerLignesArticlesVendus` : mêmes lignes, mêmes quantités, mêmes couples produit-grossiste,
   mêmes compteurs et messages qu'avant ; mémoire ou durée pour des dizaines de milliers de lignes ; traitement des
   erreurs (une ligne en échec, une exception qui annule tout) ; en-têtes vides.
5. **Migration** : rejouable, compatible MariaDB 10.6 (`TYPE OF`, `CREATE OR REPLACE PROCEDURE`), ordre avec V8.4.2
   et le script répétable `R__proc_indicateur_sugges.sql` (le `R__` réécrit-il les déclencheurs après V8.4.8 ?), base
   où V8.4.2 n'est pas passée.
6. **Tests** : prouvent-ils vraiment chaque règle ? Oracles tautologiques, cas manquants, test qui passerait sur
   l'ancien code alors qu'il devrait échouer, données laissées en base.
7. Toute autre erreur.

Rends le retour : liste numérotée, chaque point classé confirmé (prouvé par un test qui échoue) / suspecté / remarque.
