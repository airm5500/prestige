# Contre-vérification Codex : demande 85 (commentaire de ligne dans les routes de lecture de l'application)

Lecture seule. Ne modifie aucun fichier, ne lance aucune requête qui écrit en base, n'ouvre pas `D:\CONF`.

Dépôt `D:/projet/p3/demande85`, branche `PRES-/demande85-commentaire-ligne-inventaire`, commit `2d2b80f24`
(diff : `git diff origin/integration/recette-2026-10-29...2d2b80f24`).

Demande d'origine (application Prestige Inventaire V3 5.3.0) :
- Les sept routes `GET /api/v1/ws/inventaires/details`, `detailsUntouchedRayon`, `detailsTouchedRayon`, `detailsAll`,
  `detailsAllUntouched`, `detailsAllTouched`, `detailsAllEcarts` (`ErpRessource`, `InventaireServiceImpl.fetchDetails*`,
  `DetailInventaireDTO`) rendent sur chaque ligne le commentaire (`t_inventaire_famille.str_COMMENTAIRE`) sous la clé
  `str_COMMENTAIRE` : chaîne, `""` sans commentaire, jamais `null`, jamais masqué par les droits, lu dans la même requête
  JPQL (aucune requête de plus). Identique à `GET /api/v1/inventaire/detail` (`InventaireRessource.ligneDetailInventaire`).
- Facultatif : `capacites.commentaireLigne: true` dans la réponse de `POST /api/v1/user/auth`, à côté de
  `capacites.cumulServeur` (demande 82, branche `PRES-/demande82-cumul-inventaire`, pas encore fusionnée : vérifier que
  les deux s'additionnent sans conflit de fusion ni écrasement).

À vérifier, avec le fichier et la ligne pour chaque point :
1. Sérialisation réelle sous Payara 5 (JSON-B/Yasson ou Jackson ? les deux sont présents) : la clé est-elle bien
   `str_COMMENTAIRE`, une seule fois, jamais absente ni `null` ; les autres clés de la ligne inchangées (régression pour
   les terminaux actuels : `id`, `produitName`, `produitCip`, `produitPrixAchat`, `produitPrixUni`, `quantiteInitiale`,
   `quantiteSaisie`, `dtUpdated`, `boolInventaire`, `auteur*`).
2. JPQL : `SELECT DISTINCT new ...(…, o.dtUPDATED, o.strCOMMENTAIRE)` résolu vers le bon constructeur dans les sept
   requêtes ; effet du `DISTINCT` (jointure `tFamilleGrossisteCollection`) avec une colonne de plus ; pagination
   (`setFirstResult(page)`, `setMaxResults`) ; nombre de requêtes SQL par page.
3. Droits : `masquer()` ne doit pas toucher au commentaire ; quantités toujours masquées sans les droits.
4. Jeu de caractères : la colonne est `utf8mb3` (migration V8.5.9) ; un commentaire avec emoji envoyé par
   l'application (`POST v1/inventaire/ligne/commentaire`) est-il enregistré, refusé ou altéré ? Est-ce un défaut
   préexistant (13/12) ou introduit ici ?
5. Autres appelants de `DetailInventaireDTO` et de `fetchDetails*` (exports, PDF, autres routes) : régression ?
6. Tests : `src/test/java/rest/Demande85CoherenceTest.java`, `src/test/e2e/mobile/test-demande85-1512.js`,
   `src/test/e2e/outils/compteur-sql.js` (relais TCP qui compte les requêtes) : couvrent-ils les cas (sans commentaire,
   court, 255, accents/emojis, effacé, compté/non compté, clôturé, pagination, droits) ; un contrôle peut-il passer à
   tort ; le nettoyage ne retire-t-il que ce que le test a créé ?

Rends ton retour en Markdown : pour chaque point, constat, fichier:ligne, gravité (bloquant, important, mineur), et
s'il est prouvé (scénario reproductible) ou supposé.
