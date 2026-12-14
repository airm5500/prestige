# Contre-vérification Codex : interblocage du compteur des numéros de vente (14/12/2026)

Règles : ne modifie aucun fichier du dépôt (ton retour va dans `docs/notices/codex-compteur-1412/RETOUR_CODEX.md`,
écrit par la session qui t'a lancé) ; n'ouvre ni `D:\CONF\LABOREX\CONF` ni aucun `domain.xml` ; ne lis aucune colonne
nominative (clients, ayants droit, ordonnances) ; aucun secret dans ta réponse ; réponds en français. Ne lance aucun
test d'écran ni aucune commande `asadmin` : les domaines Payara sont partagés et protégés par des verrous ; les tests
d'écran sont rejoués par la session, sous verrou. Tu peux relancer le scénario SQL (base jetable créée puis supprimée)
si ton bac à sable le permet :
`MARIADB="mariadb --defaults-extra-file=$HOME/.prestige-e2e.cnf" bash src/test/e2e/perf/interblocage-compteur-vente.sh`.

Diff à relire : `git diff 7b94b75ac HEAD` sur la branche `PRES-/compteur-ventes-1312`.

## Constat

Essai de pic du 13/12 (domain2, base leana, copie de travail) : 10 comptes créent des ventes (`POST v1/vente/add/vno`,
en-tête `X-Client-Ref`) pendant que les ventes du tour précédent sont clôturées (`POST v1/vente/cloturer/vno`). 450
créations sur 450, mais 75 clôtures refusées sur 150 (« Echec de validation de la vente »), erreur 1213 dans
`SalesServiceImpl.lireCompteur` ← `buildRef` ← `updateVenteClotureComptant`.

Cycle relevé par MariaDB (`SHOW ENGINE INNODB STATUS`, 13/12 22:34:33, et 76 fois sur 76 au rejeu du 14/12 00:12) :
- T1, création (`createPreVente` → `initVente` → `buildRefTmp` → `compteurDuJour` → `lireCompteur`, `FOR UPDATE`) :
  tient la ligne du compteur du jour (`reference`, clé unique `id, emplacement_id, devis`), puis, à l'insertion de
  `t_preenregistrement_detail`, la clé étrangère attend un verrou partagé sur la fiche (`t_famille`, PRIMARY, S) ;
- T2, clôture : tient la fiche en exclusif (`refuserVenteDetailInvendable` → `MvtProduitServiceImpl.verrouillerArticles`)
  puis attend le compteur (`buildRef`, `FOR UPDATE`). La clôture est chaque fois la victime.

## Ce qui change (commit 0d66b7096)

`SalesServiceImpl.initVente` prend la fiche du produit en verrou partagé (`SELECT … LOCK IN SHARE MODE`, nouvelle
méthode `verrouillerProduitAvantNumero`) avant d'appeler `buildRefTmp` / `buildRefDevis` : fiche puis compteur, dans
la création comme dans la clôture. Le verrou est celui que la clé étrangère de la ligne prenait de toute façon, plus tôt.

## Ce qui n'est pas changé (suspecté, sans test qui échoue)

- `createPreventeCopy` (modification d'une vente) et `copyDevis` (transformation d'une proforma) : même schéma
  (compteur puis lignes copiées).
- Refus de 29 créations sur 450 le 14/12 à 00:12 (première vente du jour) : erreur MariaDB 1467 « Failed to read
  auto-increment value » sur l'`INSERT … SELECT … ON DUPLICATE KEY UPDATE` de `compteurDuJour`, avalée par
  `buildRefTmp` (qui rend null), puis `NullPointerException` dans `initVente`. Non reproduit au rejeu avec la ligne du
  jour retirée (`COMPTEUR_NEUF=1`, 450 créations sur 450).

## Tests

- `src/test/e2e/perf/interblocage-compteur-vente.sh` : les deux transactions rejouées AVANT / APRÈS (3 tours) ; règles
  des numéros (uniques, consécutifs, compteur = dernier numéro donné) et du stock.
- `src/test/e2e/pic/pic-officine.js`, `CIBLE=creation` (repris de bbb818c99, branche PRES-/objective-kare-6ee121) :
  créations et clôtures simultanées par l'API de l'écran ; contrôles ajoutés : numéros définitifs uniques et
  consécutifs, compteur avancé d'autant que de clôtures et de créations, stock produit par produit, une transaction de
  caisse, une recette, un règlement et un mouvement de stock par clôture ; `COMPTEUR_NEUF=1` (ligne du jour retirée).

## Ce qui est demandé

Pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, scénario précis qui le prouverait.

1. **Garantie** : après la correction, la création peut-elle encore tenir le compteur en attendant une ligne que la
   clôture tient en exclusif ? Regarde tout ce que la création verrouille APRÈS le compteur (insertion de
   `t_preenregistrement` et de ses clés étrangères : utilisateur, vendeur, remise, client, médecin, type et nature de
   vente ; déclencheurs `t_preenregistrement_mois_ins`, `t_preenregistrement_detail_mois_ins` et
   `marquer_mois_vente` / `marquer_mois_modifie` ; tiers payants de `createPreVenteVo`), et ce que la clôture tient en
   exclusif AVANT `buildRef` (`createTReglement`, `updateDiffere`, ticket monnaie, points, copie, `t_resume_caisse`,
   écritures vidées par Hibernate avant la requête du compteur).
2. **Équivalence** : même vente, même ligne, même numéro provisoire qu'avant, pour la vente au comptant, l'assurance, le
   carnet, la proforma (`buildRefDevis`), le dépôt, la prévente, le produit sans ligne de stock, le produit introuvable
   ou `produitId` vide (`initVente` est appelé par `createPreVente` et `createPreVenteVo`).
3. **Effets du verrou partagé** : attentes nouvelles (une création qui attend une clôture longue, un inventaire, une
   entrée de BL, la suggestion qui écrit la fiche), interblocage nouveau avec un chemin qui tient le compteur puis
   écrit la fiche (cherche tout appel de `buildRef`, `buildRefTmp`, `buildRefDevis` suivi d'une écriture de
   `t_famille`).
4. **Tests** : le scénario SQL rejoue-t-il fidèlement le cycle relevé ? Les contrôles ajoutés au test cible
   peuvent-ils passer à tort (compteur d'un autre emplacement, passage de minuit, ventes d'autres postes) ?
5. **Points suspectés** ci-dessus : ton avis, et le test qui prouverait chacun.
