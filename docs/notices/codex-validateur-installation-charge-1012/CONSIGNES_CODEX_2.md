# Contre-vérification Codex, 2e passage : test de réveil des postes et attente des états lourds (10/12/2026)

Lecture seule. Ne modifie aucun fichier. Ne te connecte à aucune base, ne lance ni Payara, ni navigateur, ni test d'écran ;
n'ouvre ni `D:\CONF\LABOREX\CONF` ni aucun `domain.xml`. Réponds en français.

Branche `PRES-/validateur-installation-charge`, commits `873b66c7b` et `025766f5a` (`git show 873b66c7b 025766f5a`).

1. `src/test/e2e/validateur/test-lenteur-reveil.js` (nouveau, module `reveil-poste` de `catalogue.js`). Demande de
   l'utilisateur : « une recherche faite après que le poste soit resté 2, 3 voire 10 minutes sans activité est lente,
   comme si l'app revenait de veille ; pas forcément sur le serveur ». Le test se connecte, ouvre la Fiche article par le
   menu, fait la même recherche à chaud (référence), puis après chaque pause, et répartit le temps de la requête la plus
   longue (connexion, serveur, réception) et le reste (navigateur). Vérifie :
   - que la mesure dit vrai : début et fin du chronométrage, requêtes comptées (y compris celles parties avant le
     clavier), `request.timing()` de Playwright (valeurs relatives à `startTime`, -1 si absent), repos de la page ;
   - qu'une lenteur réelle au réveil serait bien vue rouge, et qu'un poste normal ne serait pas rouge à tort
     (plafonds 3 s et +1 s, variance d'une seule mesure) ;
   - le refus des écritures par `p.route` : la recherche de la Fiche article passe-t-elle par une URL que le filtre
     laisse passer (lis `src/main/webapp/general/app/view/configmanagement/famille/FamilleManager.js` et son magasin) ?
     Un refus à tort casserait la mesure ;
   - que le nom de fichier fait bien prendre le verrou global de mesure (`lancer-validateur.js`, `estMesure`) ;
   - ce qui manque pour la cause « pas forcément le serveur » : session HTTP expirée, pool JDBC (idle-timeout), keep-alive
     du navigateur, minuteurs ExtJS en arrière-plan, onglet en arrière-plan.
2. `perf/charge-officine.js` (`LOURD_MAX`) et `test-charge-postes.js` : l'attente d'un état lourd est bornée à la durée de
   l'essai + 60 s pour que la synthèse soit toujours écrite. Effet sur les autres usages de `charge-officine.js` ?

Pour chaque point : fichier:ligne, défaut confirmé ou suspecté, gravité, scénario qui le montre, correction proposée.
