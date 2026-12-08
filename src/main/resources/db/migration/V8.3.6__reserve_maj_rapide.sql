-- =====================================================================
-- Plan du 08/12, point 4 : MAJ RAPIDES de la reserve (onglet de la gestion des reserves).
--  * motif_maj_rapide_reserve : motifs parametrables (actif, ordre), valeurs par defaut ci-dessous ; le motif est
--    obligatoire, le commentaire facultatif ;
--  * t_mouvement_reserve : origine (MAJ_RAPIDE), motif (identifiant et libelle fige) et commentaire de chaque
--    mouvement ; lus par l'historique (ecran, Excel) ; un mouvement de MAJ rapide ne s'annule pas (on refait le
--    mouvement contraire) ;
--  * droit P_RESERVE_MAJ_RAPIDE, donne aux profils administrateur, super administrateur, pharmacien et au role du
--    compte admin.
-- Le compteur de ventes (t_famille.int_NOMBRE_VENTES) n'est jamais touche par une MAJ rapide. Rejouable.
-- =====================================================================
CREATE TABLE IF NOT EXISTS motif_maj_rapide_reserve (
    id      INT(3)       NOT NULL AUTO_INCREMENT,
    libelle VARCHAR(250) NOT NULL,
    actif   TINYINT(1)   NOT NULL DEFAULT 1,
    ordre   INT(3)       NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY idx_motif_maj_rapide_reserve_libelle (libelle)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

INSERT IGNORE INTO motif_maj_rapide_reserve (id, libelle, actif, ordre) VALUES
    (1, 'Correction après comptage', 1, 1),
    (2, 'Erreur de rangement', 1, 2),
    (3, 'Réorganisation du rayon', 1, 3),
    (4, 'Mise en place de la réserve', 1, 4),
    (5, 'Autre (préciser en commentaire)', 1, 5);

SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_mouvement_reserve' AND COLUMN_NAME = 'str_ORIGINE');
SET @sql := IF(@col = 0, 'ALTER TABLE t_mouvement_reserve ADD COLUMN str_ORIGINE VARCHAR(20) NULL DEFAULT NULL,'
        ' ADD COLUMN int_MOTIF_MAJ_ID INT(3) NULL DEFAULT NULL, ADD COLUMN str_MOTIF_MAJ VARCHAR(250) NULL DEFAULT NULL,'
        ' ADD COLUMN str_COMMENTAIRE VARCHAR(255) NULL DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`,
                         `dt_CREATED`, `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_RESERVE_MAJ_RAPIDE',
       'CUSTOMER', 'RESERVE - MAJ rapides (corriger le rayon et la reserve d''un produit, avec motif)', NULL, NOW(),
       NULL, NOW(), NULL, 'enable'
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_RESERVE_MAJ_RAPIDE');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), src.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT rp.lg_ROLE_ID FROM t_role_privelege rp
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('P_PROFIL_SUPER_ADMIN', 'P_PROFIL_ADMIN', 'P_PROFIL_PHARMACIEN')
        UNION
        SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') src
  JOIN t_privilege cible ON cible.str_NAME = 'P_RESERVE_MAJ_RAPIDE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = src.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);
