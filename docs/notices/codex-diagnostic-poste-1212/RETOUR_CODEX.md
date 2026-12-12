# Retour de Codex reconfirme : diagnostic du poste (12/12)

| Point de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| Haute : identifiants dans l'adresse JDBC (`//u:p@hote`) gardes | **Confirme, introduit** | `identifiantsDansLAdresseRetires` : echec sur l'ancien filtre | Ligne retiree si l'adresse porte `utilisateur:mot de passe@` |
| Haute : tout compte connecte lance et lit le diagnostic | **Confirme, introduit** | test d'ecran : compte de caisse 200,200,404 sur l'ancien WAR | 403 sans le droit `P_SM_SUPPORT_SANTE` sur les trois routes |
| Moyenne : ecran et fichier pas bornes pareil | **Confirme, introduit** | `ecranEgalFichierAuxBornes` (200 cas) : echec sur l'ancien code | Memes lignes pour les deux : secret retire sur la ligne entiere, puis borne |
| Moyenne : arret a 180 s sans les descendants ni attente ; interruption non traitee | **Confirme a la relecture** | — (relecture) | Descendants arretes, fin attendue 15 s, interruption traitee comme un depassement |
| Moyenne : etat bloque si le fil ne demarre pas ; suivi sans fin sur 401/403/500 | **Confirme a la relecture** | — | Etat « echec » ; suivi arrete sur 401/403 ou apres 10 echecs, bouton reactive |
| Moyenne : rapport d'une minute anterieure pris pour le resultat ; purge trop large | **Confirme a la relecture** | `dernierRapportEtPurge` | Dossier propre a chaque lancement, rapport deplace sous un nom unique ; purge des seuls `diagnostic-*.txt` |
| Moyenne : ancien resultat affiche pendant un nouveau releve ; `/prestige` en dur | **Confirme** | test d'ecran (telechargement par clic) | Resultat et bouton masques au lancement ; adresse relative |
| Moyenne : cout du releve sur le poste | **Accepte** : releve a la demande, un seul a la fois, 67 s mesurees sur le poste local | test d'ecran | Aucune |
| Faible : tests trop laches | **Confirme** | test d'ecran | 401 et 403 sur les trois routes, vrai telechargement, bilan par empreinte des tables (une requete en echec fait echouer) |
| XSS | Aucun defaut (Codex) | — | — |
