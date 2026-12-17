-- Contre-vérification Codex du 17/12 : le suivi des mouvements lit t_annulation_datee par annulation_id (pastille
-- « Annulation antérieure ») ; index sur cette clé de jointure.
SET @existe = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = 't_annulation_datee' AND INDEX_NAME = 'idx_annulation_datee_annulation');
SET @sql = IF(@existe = 0, 'CREATE INDEX idx_annulation_datee_annulation ON t_annulation_datee (annulation_id)', 'SELECT 1');
PREPARE s FROM @sql;
EXECUTE s;
DEALLOCATE PREPARE s;
