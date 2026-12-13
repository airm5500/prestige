# Contre-vérification par Codex (4) : corrections faites après RETOUR_CODEX_3.md (13/12)

Lecture seule. Ne modifier aucun fichier, ne lancer ni build ni test. Diff : `git diff HEAD` et fichiers non suivis.
Lire `RETOUR_CODEX_3.md` (même dossier) puis vérifier, point par point, que les corrections tiennent :
1. `GestionCarnetDepotCtr.controlerMontantInhabituel` / `demanderConfirmationMontant` : montant changé pendant le
   contrôle -> nouveau contrôle ; contrôle en échec ou `success:false` -> confirmation demandée, pas d'envoi ;
   montant modifié -> avis masqué ET bouton rendu (`PrestigeConfirmation.rendre`, ajouté dans correctifs-affichage.js).
2. `CautionTiersPayantServiceImpl.addCaution` : montant <= 0 refusé avant tout ; `supprimerCaution` : sortie de caisse
   d'abord, refusée -> caution gardée.
3. Points laissés sans correction (anti-doublon de 15 s, avis restant après expiration de la confirmation, montant
   avec espaces transmis brut, ticket Z / balance non couverts) : confirmer qu'aucun ne peut écrire une donnée fausse.
Pour chaque point : tenu ou non, fichier et ligne, gravité. Répondre en français.
