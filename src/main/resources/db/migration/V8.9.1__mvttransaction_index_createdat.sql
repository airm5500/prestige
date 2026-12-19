-- Rapport du jour du 18/12 (SERVEUR) : GET api/v1/horloge/etat a 8,4 s. La requete des « operations futures »
-- (HorlogeService.etat : COUNT(*) FROM mvttransaction WHERE createdAt > ? AND typeTransaction <> ACHAT) relisait
-- toute la table (1,33 million de lignes) : createdAt n'avait pas d'index propre, seulement en second dans l'index
-- emplacement + createdAt. Index sur createdAt seul ; aucune donnee modifiee.
SET @existe = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = 'mvttransaction' AND INDEX_NAME = 'idx_mvt_createdat');
SET @sql = IF(@existe = 0, 'CREATE INDEX idx_mvt_createdat ON mvttransaction (createdAt)', 'SELECT 1');
PREPARE s FROM @sql;
EXECUTE s;
DEALLOCATE PREPARE s;
