-- Constat du 17/12 (Tenena, poste CAISSE1) : « compteur de taches » 1 a 2,4 s et « messages a signaler » 1 a 1,6 s,
-- serveur au repos. t_tache_interne a ete creee en utf8mb4 (V8.6.6) alors que les tables jointes sont en utf8mb3 :
-- MariaDB convertit chaque identifiant de la table jointe et ne peut plus utiliser sa cle primaire ; pour une seule
-- tache, toutes les ventes cloturees sont parcourues (1 014 101 lignes sur ferke, 1,39 s).
-- Les quatre colonnes de jointure prennent l'encodage de la colonne visee (utf8mb3_general_ci dans toutes les bases
-- d'officine). Les identifiants sont en ASCII : aucune valeur ne change. Le reste de la table est inchange.
-- Rejouable : si la colonne a deja cet encodage (correctif applique a la main en officine), MariaDB ne change rien.
ALTER TABLE t_tache_interne
    MODIFY produit_id  VARCHAR(40) CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci NOT NULL,
    MODIFY vente_id    VARCHAR(40) CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci NULL,
    MODIFY auteur_id   VARCHAR(40) CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci NOT NULL COMMENT 'caissiere',
    MODIFY traitee_par VARCHAR(40) CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci NULL;
