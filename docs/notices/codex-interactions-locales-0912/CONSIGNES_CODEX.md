# Contre-vérification par Codex : interactions en local (décisions du 08/12)

Relecture **en lecture seule** de la branche `PRES-/interactions-locales` (partie de
`origin/integration/recette-2026-10-29`). Ne rien modifier, ne rien écrire en base, ne lancer aucun test d'écran,
aucun serveur, aucun appel réseau (ni Mayité, ni extranet). Rendre l'avis dans la réponse (Claude le recopie dans
`RETOUR_CODEX.md`). Différence à relire : `git diff origin/integration/recette-2026-10-29...HEAD`.

## Ce qui a été fait

Support du 08/12 : ~2 400 requêtes lentes `GET v1/monographie/interactions/vente` à capitale et appaul, la vente
interrogeant le site Pharmagora. Règle de l'utilisateur : la vente ne dépend jamais d'un site internet.

1. **Table locale** (`src/main/resources/db/migration/V8.3.8__interactions_locales.sql`) : `t_interaction` (couples
   substance/classe × substance/classe, gravité 1–4, source MAYITE / FICHIER / OFFICINE / DEPART, « à relire »,
   actif), `t_interaction_classe` (classe → DCI), `t_interaction_maj` (journal), `t_interaction_proposition_dci`
   (DCI proposées pour les articles sans DCI), paramètres, droit `P_INTERACTIONS_REGLES`, menu, liste de départ
   (12 couples « à relire », 33 lignes de classes). `KEY_INTERACTIONS_VENTE` n'est pas touché (reste 0).
2. **Vente** : `MonographieServiceImpl.interactionsVente` / `interactionsLocales` ne lit que ces tables (3 requêtes),
   calcul pur dans `src/main/java/util/interactions/InteractionsLocales.java` (paires d'articles distincts, classes,
   dédoublonnage par paire d'articles et par couple, meilleure gravité, « à relire »).
3. **Mise à jour Mayité** en tâche de fond (`src/main/java/job/InteractionsMayiteScheduler.java`, chaque semaine la
   nuit et par bouton, limite de pages, pause, point de reprise ; `src/main/java/util/interactions/MiseAJourMayite.java`
   et `TexteInteractions.java` : lecture de la rubrique « Contre indications et Interactions », gravité par mots-clés ;
   dépôt dans `src/main/java/rest/service/impl/interactions/InteractionsService.java`). Un couple relu ou corrigé par
   l'officine n'est jamais modifié ; un couple d'une autre page ne prend que la gravité plus forte ; les couples
   disparus de la page sont désactivés.
4. **Menu « Interactions »** (`src/main/webapp/general/app/view/serviceclient/InteractionsMedicaments.js`,
   `src/main/java/rest/InteractionsRessource.java`) : liste, saisie, relu, activer/désactiver, mise à jour, import
   de fichier (`ImportInteractions.java`), confirmations dans le bouton. **Gestion DCI** : bouton « Propositions
   Mayité » (`DciOnglets.js`, `DciMiseAJourRessource.apercu-mayite`), même aperçu/application/annulation qu'un fichier.
5. Bandeau de vente : mention « à relire » (`VenteCtr.afficherInteractions`, `vente-theme.css`).

## Défauts trouvés et corrigés pendant les tests (chacun prouvé par un test qui échouait)

| Défaut | Test qui l'a montré | Correction |
|---|---|---|
| TINYINT(1) rendu en `Boolean` par le pilote : `ClassCastException` à la vente et au menu | `InteractionsLocalesCoherenceTest` (mode booléens) | `InteractionsLocales.vrai(Object)` |
| Un couple « à relire » désactivé par l'officine était réactivé par la mise à jour Mayité suivante | `InteractionsServiceBaseTest.desactivationParLOfficineRespecteeParLaMiseAJour` | activer/désactiver vaut relecture |
| Apostrophe non échappée dans `DciOnglets.js` : toute l'application ne se chargeait plus | `retours/test-interactions-locales-0812.js` (connexion) | `l\'analyse` |
| Requête de la vente avec deux colonnes `str_NAME` : Hibernate refuse (500 à chaque ligne) | `test-interactions-locales-0812.js` (réponse 500), reproduit par `InteractionsServiceBaseTest` (adaptateur JDBC qui refuse les noms en double comme Hibernate) | alias `nom_article`, `nom_dci` |
| À 1280×600, un bandeau de 7 alertes chassait toutes les lignes de la vente | `test-interactions-locales-0812.js` (ergonomie) | `.inter-bandeau` plafonné (`max(88px, 18vh)`), défilant, titre collé |
| « Propositions Mayité » : lignes sans code DCI, ignorées par `MiseAJourDci.calculer` (aperçu toujours vide) | `PropositionsMayiteDciTest` (2 000 cas) et `test-interactions-locales-0812.js` | `MiseAJourDci.lignesPropositions` : code stable « MAYITE-… » tiré du nom |

## Tests

- `src/test/java/util/interactions/TexteInteractionsTest.java`, `MiseAJourMayiteTest.java`,
  `src/test/java/rest/service/impl/interactions/ImportInteractionsTest.java`,
  `src/test/java/rest/service/impl/InteractionsLocalesCoherenceTest.java` (cohérence, graine 20261208, milliers de cas).
- `src/test/java/rest/service/impl/interactions/InteractionsServiceBaseTest.java` (+ `BaseJdbc.java`) : sur la copie
  locale (DB_TEST), vrai service et vrai pilote, faux Mayité ; bilan avant/après, reprise partielle, saisie, import,
  lecteurs vente / menu / journal / Gestion DCI.
- `src/test/e2e/retours/test-interactions-locales-0812.js` : menu, vente (6 articles, quantité 3), Gestion DCI,
  rapprochement base = menu = serveur = bandeau, ergonomie à 1280×600, 1366×768, 1920×1080.
- Anciens tests adaptés : `retours/test-interactions-site-muet-0812.js`, `retours/test-interactions-vente.js`
  (les fiches du site en cache ne donnent plus d'alerte).

## Ce qui est demandé à Codex

1. La vente peut-elle encore, par un chemin quelconque, appeler un site internet ou attendre un service distant ?
2. Le calcul des alertes (`InteractionsLocales.alertes`) est-il juste : paires, classes, composants d'une DCI
   composée (« A + B »), dédoublonnage, gravité, couples inactifs, DCI désactivées, liens `t_famille_dci` désactivés,
   plus de 30 lignes, article sans DCI, même DCI sur deux articles ?
3. La mise à jour Mayité : peut-elle écraser un couple relu ou saisi par l'officine, un couple FICHIER, ou laisser la
   table incohérente après une coupure (reprise, journal EN_COURS, ABANDONNEE) ? Peut-elle tourner pendant une vente
   ou bloquer le serveur (transactions, NOT_SUPPORTED, @Asynchronous, verrous) ?
4. Requêtes natives : colonnes en double (Hibernate), paramètres, injection SQL (filtres du menu, import), index.
5. Droits : chaque point d'entrée de `InteractionsRessource` et `apercu-mayite` vérifie-t-il `P_INTERACTIONS_REGLES`
   ou le droit de Gestion DCI ? Le journal (`Logger`) contient-il un secret, un texte de monographie ou une donnée
   nominative ?
6. Migration V8.3.8 : rejouable sans erreur sur une base qui a déjà une partie des objets ? Numérotation correcte
   (V8.3.7 existe déjà) ? Aucun changement de `KEY_INTERACTIONS_VENTE` ?
7. Écran : fenêtre surgissante pour une modification, texte non échappé (`htmlEncode`), menu déclaré dans
   `correctifs-affichage.js` ?
8. Les tests prouvent-ils vraiment ce qu'ils disent (rapprochement, cohérence, bilan, cas variés) ? Que manque-t-il ?

Rendre une liste de points numérotés, chacun avec : fichier et ligne, gravité (bloquant / important / mineur),
défaut introduit ou préexistant, scénario concret qui le montre. Écrire « aucun point » s'il n'y a rien.
