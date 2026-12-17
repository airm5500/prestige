# Contre-vérification Codex : délais du pool appliqués par l'écran « Réglages conseillés » (17/12)

Lecture seule : aucune modification de fichier, aucun commit, aucune écriture en base, aucune commande asadmin. Ne pas
ouvrir D:\CONF\LABOREX\CONF. Ne pas lire les mots de passe de domain.xml.

## Constat (production, Tenena, caisse 2, 17/12)
Le super administrateur a cliqué « Appliquer et redémarrer Payara » (Centre de support > Stabilité du serveur > Réglages
conseillés). L'écran annonçait N réglages, dont « Délais et maintien des connexions » (connectTimeout, socketTimeout,
tcpKeepAlive). Le serveur a lancé tous les autres réglages, mais il a écarté celui-ci sans le dire : ses lignes
`asadmin set ...property.connectTimeout=...` sortaient de la liste fermée de `ApplicationPayara`. Le résultat vérifié au
retour ne le mentionnait pas non plus. L'auto-diagnostic signalait toujours l'anomalie. À 12 h 27, une connexion morte a
figé la caisse 19 s.

## Changement (diff `origin/integration/recette-2026-10-29..HEAD`)
- `ApplicationPayara.java` :
  - liste fermée étendue à `property.connectTimeout=\d{1,6}`, `property.socketTimeout=\d{1,8}` et
    `property.tcpKeepAlive=true|false` ;
  - `applicable(Reglage)` : toutes les lignes du réglage sont autorisées ;
  - `ecartes(...)` : libellés des réglages à ajuster que Prestige ne peut pas appliquer.
- `SupportServeurRessource.java` :
  - le JSON de chaque réglage porte `applicable` ;
  - le message de lancement et l'échec « Aucun réglage » nomment ce qui reste à passer à la main.
- `SupportServeur.js` :
  - le bouton de ligne et le nombre annoncé utilisent `applicable` (avant : toute ligne commençant par « asadmin ») ;
  - champ `applicable` déclaré dans la grille.
- Tests :
  - `ApplicationPayaraTest` : 4 nouveaux tests, dont une cohérence sur 5 000 tirages ;
  - nouvel e2e `src/test/e2e/support/test-reglages-payara-delais-pool-1712.js`.
- Résultats :
  - unitaires : 13/13 ; défaut remis (motif retiré) : 3 échecs ;
  - e2e domain6 : ancien code 4/8, nouveau 16/16 ;
  - `test-reglages-serveur-payara` : 15/15 ;
  - `test-pool-verifie` : ne démarre pas sur domain6, dont le pool n'a pas ces propriétés (précondition d'environnement,
    à confirmer).

## Points à vérifier
1. **Liste fermée** : les nouveaux motifs laissent-ils passer une commande dangereuse (injection cmd, autre propriété,
   valeur extrême) ? Les bornes (6 et 8 chiffres) conviennent-elles ?
2. **Asadmin à chaud** : `set ...property.X` sur un pool en service est suivi de `restart-domain` dans le même script.
   Le pool recréé à chaud peut-il perdre son mot de passe (essai du 19/11, voir l'en-tête de `test-pool-verifie.js`)
   entre le `set` et le redémarrage ? Après le redémarrage ? Le test e2e a reconnecté et lu la base après redémarrage.
   Est-ce une preuve suffisante ?
3. **Applicable** : `applicable` ne dépend pas du niveau. `payaraAFaire` filtre `niveau !== 'OK'`. Y a-t-il un réglage
   que l'écran annonce, mais que `commandes()` n'inclut pas, ou l'inverse ? Cas `Xms` (case « avec la mémoire »),
   `pool-adresse` (`<IP_DU_SERVEUR>`), ligne vide.
4. **Message `ecartes(..., null)`** : il nomme tous les réglages non applicables, même ceux non choisis. Est-ce juste ?
   Un réglage OK n'y figure jamais ?
5. **Régression** : autres appelants de `commandes()` ou de `json(Reglage)` (réglages MariaDB, `JAVA`, `MACHINE`) ?
   `applicable` est faux hors Payara : un effet sur les boutons MariaDB (`modeLigne`) ?
6. **Tests** :
   - le test e2e échoue-t-il vraiment sur l'ancien code pour la bonne raison ?
   - son nettoyage ne retire-t-il que ce qu'il a créé (journal par compte et date, scripts nouveaux,
     `dernier-resultat.json` rendu) ?
   - le domain.xml est-il remis à l'identique, même en cas d'échec au milieu ?
7. **Script de poste** : `outils/officine/1-configurer-payara.ps1 -PoolSeulement` pose les mêmes valeurs (5000, 600000,
   true). Y a-t-il une incohérence avec `ConfigPayara` (seuil `DELAI_LECTURE_MIN_MS`) ?

Pour chaque point : constat, gravité (bloquant / à corriger / remarque), fichier et ligne, préexistant ou introduit, et
un test qui le prouverait. Distinguer « confirmé » (preuve lue dans le code) de « suspecté ».
