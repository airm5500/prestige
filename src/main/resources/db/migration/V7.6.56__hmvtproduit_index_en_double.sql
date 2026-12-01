-- =====================================================================
-- Demande du 01/12 : entree en stock des BL crees en lot (400 lignes : 14 s, dont 12 s a l'ecriture).
--
-- Chaque ligne entree ecrit un mouvement dans HMvtProduit (plus d'un million de lignes, 13 index). Les cles sont
-- dispersees (uuid, pkey, produit) : chaque insertion lit sur le disque une page de chaque index touche. Deux index
-- ne servent a rien, car un autre index les couvre :
--   HMvtPkey (pkey)                       : double de l'index unique pkey_unq (pkey) ;
--   FKhdol8dkhj42m8480qcocfkxl1 (produit) : debut des index idx_hmvt_fam_empl_date, idx_hmvt_fam_empl_created et
--                                           idx_hmvt_fam_type_created (lg_FAMILLE_ID en tete).
-- Mesure (laborex_audit, 400 insertions sur des produits differents, trois essais) : 1,6 s et 930 lectures disque
-- en moyenne avant, 0,87 s et 420 lectures apres.
--
-- Chaque index n'est retire que si l'index qui le couvre existe dans CETTE base (V5.3.7 a pu retirer pkey_unq) :
-- sinon il reste. Aucun changement de requete ni de resultat : les recherches par pkey ou par produit passent par
-- l'index qui couvre. Rejouable.
-- =====================================================================

SET @couvert := (SELECT COUNT(*) FROM (
                    SELECT INDEX_NAME FROM information_schema.STATISTICS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hmvtproduit' AND NON_UNIQUE = 0
                      AND INDEX_NAME NOT IN ('PRIMARY', 'HMvtPkey')
                    GROUP BY INDEX_NAME
                    HAVING GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) = 'pkey') x);
SET @existe := (SELECT COUNT(*) FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hmvtproduit' AND INDEX_NAME = 'HMvtPkey');
SET @sql := IF(@couvert > 0 AND @existe > 0,
    'ALTER TABLE hmvtproduit DROP INDEX HMvtPkey',
    'SELECT ''HMvtPkey garde (absent, ou pkey sans index unique)''');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @couvert := (SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hmvtproduit' AND SEQ_IN_INDEX = 1
                   AND COLUMN_NAME = 'lg_FAMILLE_ID' AND INDEX_NAME <> 'FKhdol8dkhj42m8480qcocfkxl1');
SET @existe := (SELECT COUNT(*) FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hmvtproduit'
                  AND INDEX_NAME = 'FKhdol8dkhj42m8480qcocfkxl1');
SET @sql := IF(@couvert > 0 AND @existe > 0,
    'ALTER TABLE hmvtproduit DROP INDEX FKhdol8dkhj42m8480qcocfkxl1',
    'SELECT ''FKhdol8dkhj42m8480qcocfkxl1 garde (absent, ou produit sans autre index)''');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
