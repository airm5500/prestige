-- =====================================================================
-- Demande du 12/12 (ferke) : mise en place de la reserve a partir des anciennes fiches de reserve « R… » / « RV … ».
-- Avant la gestion de reserve, la reserve d'un produit vivait sur une seconde fiche (ex. R3232018 pour 3232018).
-- Decision du 13/12 : le stock de la fiche R est AJOUTE a la reserve du produit principal (total du principal + stock
-- R), la fiche R passe a 0 (ajustement negatif trace) puis est desactivee.
--  * maj_rapide_reserve.str_TYPE : MAJ (MAJ rapide habituelle) ou MISE_EN_PLACE (lignes importees d'un fichier) ;
--  * maj_rapide_reserve_ligne : fiche source (R), son stock vu et celui du fichier, la correspondance trouvee, sa
--    fiabilite et sa confirmation, l'ajustement de la fiche R, la date de desactivation de la fiche R.
--    Une ligne sans principal porte la fiche R dans lg_FAMILLE_ID (meme valeur que lg_FAMILLE_SOURCE_ID).
-- Rejouable.
-- =====================================================================
SET @t := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'maj_rapide_reserve' AND COLUMN_NAME = 'str_TYPE');
SET @s := IF(@t = 0, 'ALTER TABLE maj_rapide_reserve ADD COLUMN str_TYPE VARCHAR(16) NOT NULL DEFAULT ''MAJ'' AFTER statut',
             'SELECT 1');
PREPARE p FROM @s; EXECUTE p; DEALLOCATE PREPARE p;

SET @t := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'maj_rapide_reserve_ligne' AND COLUMN_NAME = 'lg_FAMILLE_SOURCE_ID');
SET @s := IF(@t = 0, 'ALTER TABLE maj_rapide_reserve_ligne'
    ' ADD COLUMN lg_FAMILLE_SOURCE_ID VARCHAR(40) NULL DEFAULT NULL,'
    ' ADD COLUMN int_SOURCE_VU INT(11) NULL DEFAULT NULL,'
    ' ADD COLUMN int_SOURCE_FICHIER INT(11) NULL DEFAULT NULL,'
    ' ADD COLUMN str_CORRESPONDANCE VARCHAR(60) NULL DEFAULT NULL,'
    ' ADD COLUMN str_FIABILITE VARCHAR(16) NULL DEFAULT NULL,'
    ' ADD COLUMN bool_CONFIRME TINYINT(1) NOT NULL DEFAULT 0,'
    ' ADD COLUMN lg_AJUSTEMENT_DETAIL_ID VARCHAR(40) NULL DEFAULT NULL,'
    ' ADD COLUMN dt_SOURCE_DESACTIVEE DATETIME NULL DEFAULT NULL,'
    ' ADD UNIQUE KEY uk_maj_rapide_ligne_source (maj_id, lg_FAMILLE_SOURCE_ID),'
    ' ADD KEY idx_maj_rapide_ligne_source (lg_FAMILLE_SOURCE_ID)', 'SELECT 1');
PREPARE p FROM @s; EXECUTE p; DEALLOCATE PREPARE p;
