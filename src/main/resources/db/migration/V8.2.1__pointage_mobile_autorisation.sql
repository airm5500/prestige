-- =====================================================================
-- Plan du 03/12/2026, point 21 : appareils autorisés à pointer.
--  - un nouvel appareil arrive « EN_ATTENTE » (connexion possible, pointage refusé) ; l'officine l'autorise dans
--    Ressources humaines, onglet « Pointage mobile » ; « Déconnecter tous les téléphones » remet chaque appareil
--    autorisé en attente ;
--  - trace de l'autorisation : qui (autorise_par) et quand (autorise_le), affichées dans la liste des téléphones.
-- Les téléphones déjà enregistrés et actifs le restent. Rejouable ; aucune donnée existante modifiée.
-- =====================================================================

SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_mobile_terminal' AND COLUMN_NAME = 'autorise_par');
SET @sql := IF(@col = 0,
    'ALTER TABLE t_mobile_terminal ADD COLUMN autorise_par VARCHAR(40) NULL, ADD COLUMN autorise_le DATETIME NULL',
    'SELECT 1');
PREPARE s FROM @sql;
EXECUTE s;
DEALLOCATE PREPARE s;
