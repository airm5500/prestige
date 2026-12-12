# Contre-vérification par Codex : nettoyage des tests d'écran simultanés (12/12)

Relecture **en lecture seule** de la branche `PRES-/nettoyage-tests-paralleles-1212` (depuis
`integration/recette-2026-10-29`, `e20faf362`). Ne rien modifier, ne rien écrire en base, ne lancer aucun serveur ni
test d'écran. Le test de cohérence sans base peut être lancé : `node src/test/e2e/outils/test-ventes-creees-coherence.js`.
Rendre l'avis dans la réponse.

Voir le diff : `git diff e20faf362..HEAD -- src/test/e2e`.

## Le défaut

Plusieurs tests d'écran tournent en même temps sur des domaines Payara différents branchés sur la même base
(`laborex_v1_db`), avec le même compte `e2e`. `src/test/e2e/audits/commun.js` → `ventesDuTest()` retenait aussi
`(p.dt_CREATED >= DEBUT AND p.lg_USER_ID = compte de test)` : la fin d'un test supprimait toutes les ventes du compte
créées depuis son début, y compris celles d'un autre test en cours. Effet constaté le 12/12 : ventes en attente
disparues en cours de test, sans trace.

## Ce qui a été fait

1. `outils/ventes-creees.js` (nouveau) : chaque contexte de navigateur lancé par `ENV_E2E.lancer` relève les
   identifiants de vente rendus par les demandes d'écriture (tout sauf GET) de `/api/v1/`, sous les clés
   `lgPREENREGISTREMENTID`, `venteId`... Exclus : un identifiant présent dans la demande (adresse ou corps : vente
   existante sur laquelle on agit), une réponse citant plus de 3 ventes (liste). `filtreSql(alias, autres)` : ventes
   relevées ou notées, et leurs copies (lg_PARENT_ID, lg_PREENGISTREMENT_ANNULE_ID) sur deux générations.
2. `outils/poste.js` → `lancer` : branche le relevé sur chaque contexte ; `b.close()` attend les relevés en cours.
3. `audits/commun.js` :
   - `ventesDuTest()` : ventes notées (`etat.ventes`) ou relevées, leurs copies, celles des clients (`etat.clients`,
     nouveau : `clientAssure`, `clientAssureParEcran`) et tiers payants (`etat.tiersPayants`) créés par l'exécution ;
     plus de critère « date + compte », plus de critère « client ou tiers payant marqué ZZAUDIT » ;
   - clients et tiers payants marqués : retirés seulement si aucune vente restée en base (d'un autre test) ne les
     utilise (`clientsLibres`, `tiersPayantsLibres`, tables `za_c`, `za_tp`) ;
   - mouvements de caisse manuels, notifications, journal (`t_event_log`) du compte depuis le début : ceux rattachés à
     une vente d'une autre exécution (`za_e` : ventes créées ou modifiées depuis le début et non retenues) restent ;
   - contrôle de fin adapté.
4. 24 tests qui retenaient « ventes du compte depuis le début » (`dt_CREATED >= DEBUT AND lg_USER_ID = ADMIN`) :
   condition complétée par `AND VENTES_CREEES.filtreSql()` (nettoyage et contrôles de remise en état), plus
   `prix-reference/commun.js` (taux_produit), `audits/test-ecran-recette-date-vente.js`, `mobile/test-demande71-2111.js`.
5. Tests : `outils/test-nettoyage-paralleles-1212.js` (deux processus A et B, même base, même compte ; B démarre après
   A ; le nettoyage de A ne doit toucher ni les ventes de B ni aucune autre ; bilan final vide) : **7/9 sur l'ancien
   `commun.js` (ventes de B supprimées), 9/9 sur le nouveau** ; `outils/test-ventes-creees-coherence.js` (5 000 réponses
   tirées au hasard, graine fixe) : 10 005/10 005.

## Ce qui est demandé

Pour chaque point, dire s'il est confirmé, avec le fichier et la ligne :

1. Une vente créée par un test pourrait-elle échapper au relevé et rester en base (« rien de moins ») ? Chemins de
   création à examiner : `SalesRessource` (add/vno, add/assurance, add/depot, devis, clone-devis, copy, annuler,
   modifier-vente-terme, terminerprevente), autres ressources REST qui créent un `t_preenregistrement`, anciennes JSP,
   navigateur lancé hors `ENV_E2E.lancer`, réponse lue après la fermeture du navigateur.
2. Une vente d'un autre test pourrait-elle encore être retenue (« rien de plus ») : réponse d'écriture qui cite une
   vente existante absente de la demande, liste de 1 à 3 ventes rendue par un POST, critère clients/tiers payants.
3. Régression pour les ~125 tests qui utilisent `audits/commun.js` (prix-reference, ligne-comptant, ordonnancier...),
   notamment ceux qui créent des ventes par SQL sur des clients ZZAUDIT, ou qui comptaient sur l'ancien critère.
4. Exactitude SQL des nouvelles étapes du lot de nettoyage (tables temporaires réouvertes, `NOT EXISTS`, MariaDB 10.6),
   et coût sur une base de 480 000 ventes (`za_e` sur dt_CREATED/dt_UPDATED, `clientsLibres`).
5. Les 24 remplacements mécaniques : syntaxe, alias `p`, chemin du `require`, sens (la condition ne fait que
   restreindre).
6. Autres nettoyages de `src/test/e2e` qui suppriment encore par date et compte des données qu'un autre test en cours
   pourrait posséder.
