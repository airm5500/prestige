# Contre-vérification Codex : demandes mobiles 86, 87 et 88 (22/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base, n'ouvre pas `D:\CONF`, ne lance ni construction ni
déploiement. Dépôt `D:/projet/p3/demandes-87-88`, branche `PRES-/demandes-87-88-2212`, diff :
`git diff origin/integration/recette-2026-10-29...HEAD`. Lis aussi `CLAUDE.md`.

Demandes d'origine : `C:/Users/AIRMAN/Downloads/TRANSMISSION_SERVEUR_2026-12-21_demande87.md`,
`..._2026-12-21_demande88.md`, `..._2026-12-18_demande86.md`.

Points à vérifier, chacun avec fichier:ligne, gravité (bloquant, important, mineur), préexistant ou introduit, et un
scénario reproductible :

1. **88, atomicité** (`ReceptionMobileService.reserver`, `ReservationBl`, `V9.0.0__reservation_bl.sql`) : deux terminaux
   peuvent-ils obtenir 200 pour le même BL ? Isolation REPEATABLE READ de MariaDB 10.6 : l'instantané est-il pris après
   le verrou ? Interblocages entre réservation, libération, écriture, `POST/GET presence` (purge comprise) ?
   `setRollbackOnly` sur le 404 sous EJB CMT.
2. **88, écriture** (`ecrireQuantitePointee`) : écriture possible alors qu'un autre couple tient le BL ? détenteur
   bloqué à tort (sans appareil, `X-Appareil`, casse) ? `SELECT ... LOCK IN SHARE MODE` puis écriture dans la même
   transaction (`OrderService` appelé en EJB) ? Comportement inchangé sans réservation vivante ?
3. **88, `depuis`** : ordre des affectations dans `ON DUPLICATE KEY UPDATE` ; effet sur les applications actuelles.
4. **87** : dernier message = celui de `fil` (même instant), 80 points de code, `membres` inchangé, `destinataires` =
   retour de `envoyer`, coût de la requête, `ONLY_FULL_GROUP_BY`, interclassements, aucun texte journalisé.
5. **86.1 / 86.2** : résultats perdus par rapport à avant ? mots, numéros avec espaces, `%`, `_` ; écrans web touchés
   (vente, devis, dépôt, création de client) ; mode « commence » inchangé. L'identifiant interne du produit n'est
   volontairement plus cherché avec « % » (la demande ne le cite pas).
6. **86.3** : plus aucune saisie collée dans la requête pour ces deux listes ; `?2` nommé plusieurs fois sous Hibernate.
7. **Tests** : `src/test/e2e/mobile/test-demande8{6,7,8}*-2212.js`, `commun-8788.js`, `ReservationBlCoherenceTest`,
   `MessagesInternesCoherenceTest`, `RechercheClientTest` : contrôle qui passe à tort, nettoyage qui retire plus que ce
   que le test a créé, cas manquants.

Rends un retour en Markdown, en français, point par point, sans dépasser l'essentiel.
