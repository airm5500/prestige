-- =====================================================================
-- Plan du 14/12, point 8 : interdiction de servir un client (interrupteur de la fiche client), comme
-- t_tiers_payant.bool_INTERDICTION pour un tiers payant. 0 par defaut : aucun client existant n'est interdit.
-- Le serveur refuse une vente qui porte un client ou un tiers payant interdit (InterdictionServir).
-- Rejouable.
-- =====================================================================
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 't_client' AND COLUMN_NAME = 'bool_INTERDICTION');
SET @sql := IF(@col = 0, 'ALTER TABLE t_client ADD COLUMN bool_INTERDICTION TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
