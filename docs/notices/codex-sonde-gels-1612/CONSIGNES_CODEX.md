# Contre-vérification par Codex : sonde des gels 2.0 (étape B du plan des sondes, 16/12)

Relecture **en lecture seule** de `git diff 3bf3fbc3a..HEAD` sur la branche `PRES-/sonde-fiable-1612-3148c3`.
Ne rien modifier, ne rien écrire en base, ne démarrer ni arrêter aucun Payara. Rendre l'avis dans la réponse, en
français.

## Demande

Rendre la sonde des gels fiable et comparable d'un poste et d'une officine à l'autre :
- une seule sonde : refus de s'installer si l'ancien script Tampermonkey (`window.sondeGels`, enveloppes `__sg`) est
  là, signalé une fois (`autreSonde`) ; arrêt et signal une fois s'il arrive après ; jamais d'enrobage d'une fonction
  enrobée par un autre script ; champ `version` ;
- chaque Payara garde son fichier `logs/sonde-gels-AAAA-MM-JJ.log` (survit aux coupures réseau caisse ↔ serveur) ;
  nom de poste obligatoire et stable (jamais une adresse IPv6 de lien local), nom du Payara qui reçoit ; script de
  ramassage `outils/diagnostic/ramasser-sonde-gels.py` (un dossier par poste) ;
- mesurer les retours Ajax (`Ext.data.Connection.onComplete`) et les grilles (`Ext.view.Table.refresh`), cause de
  chaque gel ; identifiant de requête (`X-Sonde-Id`) renvoyé par l'API avec sa durée (`Server-Timing`) ;
- écart de plus de 30 s = veille, jamais gel (et reclassement côté serveur des « gels » > 30 s des anciennes sondes) ;
- `ecartes.caches` envoyé, touches bloquées, séquence par chargement (`chargement.id`), UUID → `{id}`, onglet
  inactif : un relevé toutes les 10 min au plus ;
- aucun texte saisi ni donnée de patient : le champ `touche` du relevé local ne garde plus la touche réelle.

Fichiers : `src/main/webapp/general/resources/js/sonde-gels.js`, `src/main/java/rest/service/impl/serveur/SondeGelsJournal.java`,
`src/main/java/rest/SondeGelsRessource.java`, `src/main/java/filter/ServerTimingFilter.java`,
`src/main/webapp/general/resources/js/correctifs-affichage.js` (clé gardée à la déconnexion),
`outils/diagnostic/ramasser-sonde-gels.py`, notices `docs/notices/SONDE_GELS_RAMASSAGE.md` et `SONDE_GELS_GUIDE.md`.

## Chercher

- régression pour la caisse : exception qui sortirait de la sonde, coût ajouté à chaque appel ou à chaque touche,
  en-tête `X-Sonde-Id` posé sur un appel vers une autre origine (préflight CORS), appel cassé par `setRequestHeader` ;
- classement gel / veille / page cachée faux ou non exclusif ; faux gel au retour au premier plan ; veille manquée ;
- touche bloquée mal détectée (touche maintenue légitime, rafale lente) ;
- séquences, cumul ou compteurs incohérents ; relevé perdu non détectable ;
- détection d'autre sonde : faux positif (un script de Prestige qui remplacerait `run`, `onComplete`, `refresh`),
  enrobage en boucle, signal envoyé plusieurs fois ;
- fuite d'un texte saisi, d'une touche, d'un paramètre d'appel ou d'une donnée de patient dans le fichier ou le relevé
  local ; injection par l'en-tête `X-Sonde-Id` ou par `posteSaisi` ;
- poste instable ou adresse en guise de poste ; ramassage qui compterait faux (doublons, versions mêlées, zip) ;
- tests qui passeraient à tort.

## Tests à rejouer (lecture seule possible)

- `node src/test/e2e/support/test-sonde-gels-coherence-1612.js` (aucun serveur, aucune écriture) : doit finir à
  0 échec ; `node src/test/e2e/support/test-sonde-gels-coherence-1612.js target/sonde-gels-ancienne.js` (ancienne
  sonde) doit échouer.
- `python outils/diagnostic/ramasser-sonde-gels.py target/ramassage-essai 2026-12-15` (sans `--csv` ni `--json` :
  aucune écriture).
- Lire, sans les lancer (ils écrivent dans `target/`, dans le fichier du Payara et dans `t_parameters`) :
  `src/test/java/rest/service/impl/serveur/SondeGelsCoherence1612Test.java`, `SondeGelsPoste1612Test.java` et le test
  d'écran `src/test/e2e/gels-vente/test-sonde-fiable-1612.js` (domain8, base providence). Claude Code les a joués :
  Java vert, test d'écran 34/34 ; échecs sur l'ancien code relevés dans le compte rendu.

Pour chaque point : fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait.
