-- =====================================================================
-- Contre-verification du 13/12 (mise en place de la reserve) : a la desactivation d'une fiche R, on note les lignes de
-- stock et les codes grossiste de la fiche qui etaient ACTIFS juste avant (la desactivation du produit les desactive
-- tous). L'annulation de la mise en place ne reactive que ceux-la : un code grossiste deja inactif le reste.
--  * maj_rapide_reserve_ligne.str_SOURCE_ACTIFS : « S:<lg_FAMILLE_STOCK_ID>,...;G:<lg_FAMILLE_GROSSISTE_ID>,... ».
-- Rejouable.
-- =====================================================================
SET @t := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'maj_rapide_reserve_ligne' AND COLUMN_NAME = 'str_SOURCE_ACTIFS');
SET @s := IF(@t = 0, 'ALTER TABLE maj_rapide_reserve_ligne ADD COLUMN str_SOURCE_ACTIFS TEXT NULL DEFAULT NULL',
             'SELECT 1');
PREPARE p FROM @s; EXECUTE p; DEALLOCATE PREPARE p;
