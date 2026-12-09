-- =====================================================================
-- Lenteur a l'annulation d'un ticket (rapport du 09/12, docs/notices/RAPPORT_LENTEUR_ANNULATION_TICKET_2026-12-09.md).
--
-- Chaque vente, annulation ou cloture ecrit une ligne dans t_preenregistrement (35 index). Les cles sont dispersees
-- (uuid) : chaque insertion lit sur le disque une page de chaque index touche. Trois index sont l'exacte copie d'un
-- autre (memes colonnes, dans le meme ordre) :
--   t_preenregistrement_dtUPDATE        (dt_UPDATED)             : copie de idx_preenregistrement_dt_updated, que
--                                                                   l'entite TPreenregistrement et V6.0.5 declarent ;
--   t_preenregistrement_lgREGLEMENT_ID  (lg_REGLEMENT_ID)        : copie de lg_REGLEMENT_ID, qui reste pour la cle
--                                                                   etrangere t_preenregistrement_fk5 ;
--   lg_PREENREGISTREMENT_ID unique      (lg_PREENREGISTREMENT_ID) : copie de la cle primaire.
--
-- Chaque index n'est retire que si, dans CETTE base, un autre index porte exactement les memes colonnes (et, pour
-- l'index unique, que cet autre index est unique lui aussi) : sinon il reste. Aucun index retire n'est nomme dans une
-- requete (FORCE INDEX / USE INDEX). Aucun changement de requete ni de resultat : l'optimiseur prend la copie
-- restante, identique. Retrait sur place, sans copie de la table. Rejouable.
-- =====================================================================

-- 1. t_preenregistrement_dtUPDATE
SET @cols := (SELECT GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, '') ORDER BY SEQ_IN_INDEX)
              FROM information_schema.STATISTICS
              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement'
                AND INDEX_NAME = 't_preenregistrement_dtUPDATE');
SET @couvert := (SELECT COUNT(*) FROM (
                    SELECT INDEX_NAME FROM information_schema.STATISTICS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement'
                      AND INDEX_NAME <> 't_preenregistrement_dtUPDATE'
                    GROUP BY INDEX_NAME
                    HAVING GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, '') ORDER BY SEQ_IN_INDEX) = @cols) x);
SET @sql := IF(@cols IS NOT NULL AND @couvert > 0,
    'ALTER TABLE t_preenregistrement DROP INDEX t_preenregistrement_dtUPDATE',
    'SELECT ''t_preenregistrement_dtUPDATE garde (absent, ou sans copie)''');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. t_preenregistrement_lgREGLEMENT_ID
SET @cols := (SELECT GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, '') ORDER BY SEQ_IN_INDEX)
              FROM information_schema.STATISTICS
              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement'
                AND INDEX_NAME = 't_preenregistrement_lgREGLEMENT_ID');
SET @couvert := (SELECT COUNT(*) FROM (
                    SELECT INDEX_NAME FROM information_schema.STATISTICS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement'
                      AND INDEX_NAME <> 't_preenregistrement_lgREGLEMENT_ID'
                    GROUP BY INDEX_NAME
                    HAVING GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, '') ORDER BY SEQ_IN_INDEX) = @cols) x);
SET @sql := IF(@cols IS NOT NULL AND @couvert > 0,
    'ALTER TABLE t_preenregistrement DROP INDEX t_preenregistrement_lgREGLEMENT_ID',
    'SELECT ''t_preenregistrement_lgREGLEMENT_ID garde (absent, ou sans copie)''');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. lg_PREENREGISTREMENT_ID (unique) : retire seulement si un autre index UNIQUE (la cle primaire) a les memes colonnes
SET @cols := (SELECT GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, '') ORDER BY SEQ_IN_INDEX)
              FROM information_schema.STATISTICS
              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement'
                AND INDEX_NAME = 'lg_PREENREGISTREMENT_ID');
SET @couvert := (SELECT COUNT(*) FROM (
                    SELECT INDEX_NAME FROM information_schema.STATISTICS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement'
                      AND INDEX_NAME <> 'lg_PREENREGISTREMENT_ID' AND NON_UNIQUE = 0
                    GROUP BY INDEX_NAME
                    HAVING GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, '') ORDER BY SEQ_IN_INDEX) = @cols) x);
SET @sql := IF(@cols IS NOT NULL AND @couvert > 0,
    'ALTER TABLE t_preenregistrement DROP INDEX lg_PREENREGISTREMENT_ID',
    'SELECT ''lg_PREENREGISTREMENT_ID garde (absent, ou sans index unique identique)''');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
