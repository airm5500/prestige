# Relecture Codex : site TEDIS reconstruit (27/12)

Lecture seule. Portée : la branche `PRES-/tedis-nouveau-site-2712`, comparée à `origin/integration/recette-2026-10-29`.

## Ce qui change
Le site TEDIS n'a plus de formulaire HTML ni de cookie. Prestige lit la page publique, son programme (adresse du
serveur de données, clé publique, pays), ouvre une session par jeton, puis appelle une liste fermée d'opérations de
lecture. Fichiers : `rest/service/extranet/commun/{ConnexionTedis,ConnexionExtranet,TransportExtranet,SessionExtranet,
SourceExtranet,FichiersExtranet}.java`, `rest/service/extranet/tedis/*.java`, `ExtranetService.java`,
`ExtranetsGrossistes.js`, `V9.1.7__tedis_promotions_prix_public.sql`, et leurs tests.

## À vérifier
1. Aucune régression pour Ubipharm, Copharmed, DPCI et Mayité (connexion, cookie, redirections, fichiers).
2. Sécurité : le mot de passe, le jeton et la clé ne sortent que vers le site ou son serveur de données admis ; rien
   dans les journaux, les réponses d'API, les messages ou la base ; aucune écriture possible chez TEDIS.
3. Jamais de liste incomplète enregistrée ; pas de boucle de connexion ; identifiants refusés non retentés.
4. Colonnes identiques à l'ancien ordre (lignes gardées, suggestions `InfosGrossiste`, exports, `BlSaisis`).
5. Fichiers TXT et CSV du BL, puis leur import dans Prestige.
6. Migration : idempotente, limitée aux deux listes de promotions.
7. Concurrence : deux lectures en même temps, session effacée pendant une lecture.

Pour chaque anomalie : gravité, fichier et ligne, scénario concret, introduite ou préexistante, prouvée ou suspectée.
