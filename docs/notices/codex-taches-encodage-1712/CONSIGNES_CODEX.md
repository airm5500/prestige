# Contre-vérification Codex : encodage des jointures des tâches internes (17/12)

Lecture seule : aucune modification de fichier, aucun commit, aucune écriture en base. Ne pas ouvrir D:\CONF\LABOREX\CONF.

## Constat (production, Tenena, CAISSE1, 17/12)
`GET api/v1/taches-internes/compteur` 1 à 2,4 s et `GET api/v1/messages-internes/a-signaler` 1 à 1,6 s, serveur au repos.
Cause : `t_tache_interne` (V8.6.6) est en utf8mb4 ; `t_preenregistrement`, `t_famille`, `t_famille_stock`, `t_user` en
utf8mb3_general_ci. La jointure `v.lg_PREENREGISTREMENT_ID = t.vente_id` devient `convert(v.lg_PREENREGISTREMENT_ID using
utf8mb4) = t.vente_id` : parcours de toutes les ventes clôturées (1 014 101 lignes sur ferke pour 1 tâche, 1,39 s).

## Changement (diff `origin/integration/recette-2026-10-29..HEAD`)
- `src/main/resources/db/migration/V8.8.1__taches_internes_encodage_jointures.sql` : produit_id, vente_id, auteur_id,
  traitee_par en utf8mb3_general_ci (NULL / NOT NULL et commentaire conservés).
- `src/test/e2e/taches/test-taches-encodage-jointures-1712.js` : structure, plan (EXPLAIN), délai Server-Timing des appels
  du bandeau, rapprochement compteur / signalement / grille avec la base, bilan.
- Hors dépôt, à relire aussi : `D:\Nouveau dossier (5)\correctif-tenena-taches-encodage.sql` (même ALTER, lancé à la main
  en production par l'utilisateur, avant/après : encodage, nombre, empreinte MD5, EXPLAIN).

## Points à vérifier
1. La migration est-elle sûre sur toute base d'officine : définitions de colonnes identiques à V8.6.6 hormis l'encodage,
   index et clés uniques conservés, aucune perte ou modification de valeur, durée/verrou, rejouable après l'application
   manuelle (Flyway la rejouera) ?
2. Reste-t-il une jointure utf8mb4 ↔ utf8mb3 sur t_tache_interne ou t_tache_interne_signal (user_id comparé à t_user ?)
   dans le code (`TacheInterneService`, `MessageInterneService`, autres) ?
3. Le script manuel : correct, sans risque pour les ventes, l'empreinte est-elle fiable (group_concat_max_len) ?
4. Le test : échoue-t-il bien sur l'ancien schéma (résultat obtenu : structure, plans, délai compteur 1,2 s et signalement
   850 ms en échec), passe-t-il sur le nouveau (16/16, 3 fois) ? Nettoyage limité à ZZE2E-ENC-%, droit d'essai repris,
   références calculées sans la jointure testée ? Jeu varié suffisant ?
5. Autres tables récentes en utf8mb4 jointes à des tables utf8mb3 sur un chemin fréquent (vente, caisse, bandeau) :
   lister celles qui provoquent un parcours complet (EXPLAIN), sans les corriger.

Classer chaque point : défaut prouvé / suspicion / conforme, avec fichier et ligne. Réponse complète en sortie.
