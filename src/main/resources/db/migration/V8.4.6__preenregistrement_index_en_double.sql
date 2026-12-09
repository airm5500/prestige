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
-- Chaque index n'est retire que si, dans CETTE base, un autre index en est la copie exacte : memes colonnes, dans le
-- meme ordre, meme prefixe, meme sens, meme type (BTREE), et unique si l'index retire l'est. Sinon il reste. Aucun
-- index retire n'est nomme dans une requete (FORCE INDEX / USE INDEX). Aucun changement de requete ni de resultat :
-- l'optimiseur prend la copie restante, identique.
-- Les retraits passent dans UN SEUL ALTER : une seule prise de verrou de la table, et tout ou rien. Retrait sur place,
-- sans copie de la table (53 ms sur la copie locale). Rejouable.
-- =====================================================================

-- Pour chaque index vise : @sig = unicite (0 = unique) | type | colonnes:prefixe:sens ; @copie = nombre d'autres index
-- de meme type, aux memes colonnes, et au moins aussi uniques.

-- 1. t_preenregistrement_dtUPDATE
SET @sig := (SELECT CONCAT(MIN(NON_UNIQUE), '|', MIN(INDEX_TYPE), '|',
                      GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, ''), ':', IFNULL(COLLATION, '') ORDER BY SEQ_IN_INDEX))
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement' AND INDEX_NAME = 't_preenregistrement_dtUPDATE');
SET @copie := (SELECT COUNT(*) FROM (
                  SELECT INDEX_NAME FROM information_schema.STATISTICS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement' AND INDEX_NAME <> 't_preenregistrement_dtUPDATE'
                  GROUP BY INDEX_NAME
                  HAVING MIN(INDEX_TYPE) = SUBSTRING_INDEX(SUBSTRING_INDEX(@sig, '|', 2), '|', -1)
                     AND MIN(NON_UNIQUE) <= CAST(SUBSTRING_INDEX(@sig, '|', 1) AS UNSIGNED)
                     AND GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, ''), ':', IFNULL(COLLATION, '')
                                      ORDER BY SEQ_IN_INDEX) = SUBSTRING_INDEX(@sig, '|', -1)) x);
SET @d1 := IF(@sig IS NOT NULL AND @sig LIKE '%|BTREE|%' AND @copie > 0, 'DROP INDEX t_preenregistrement_dtUPDATE', NULL);

-- 2. t_preenregistrement_lgREGLEMENT_ID
SET @sig := (SELECT CONCAT(MIN(NON_UNIQUE), '|', MIN(INDEX_TYPE), '|',
                      GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, ''), ':', IFNULL(COLLATION, '') ORDER BY SEQ_IN_INDEX))
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement' AND INDEX_NAME = 't_preenregistrement_lgREGLEMENT_ID');
SET @copie := (SELECT COUNT(*) FROM (
                  SELECT INDEX_NAME FROM information_schema.STATISTICS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement' AND INDEX_NAME <> 't_preenregistrement_lgREGLEMENT_ID'
                  GROUP BY INDEX_NAME
                  HAVING MIN(INDEX_TYPE) = SUBSTRING_INDEX(SUBSTRING_INDEX(@sig, '|', 2), '|', -1)
                     AND MIN(NON_UNIQUE) <= CAST(SUBSTRING_INDEX(@sig, '|', 1) AS UNSIGNED)
                     AND GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, ''), ':', IFNULL(COLLATION, '')
                                      ORDER BY SEQ_IN_INDEX) = SUBSTRING_INDEX(@sig, '|', -1)) x);
SET @d2 := IF(@sig IS NOT NULL AND @sig LIKE '%|BTREE|%' AND @copie > 0, 'DROP INDEX t_preenregistrement_lgREGLEMENT_ID', NULL);

-- 3. lg_PREENREGISTREMENT_ID (unique) : la copie doit etre unique elle aussi (la cle primaire)
SET @sig := (SELECT CONCAT(MIN(NON_UNIQUE), '|', MIN(INDEX_TYPE), '|',
                      GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, ''), ':', IFNULL(COLLATION, '') ORDER BY SEQ_IN_INDEX))
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement' AND INDEX_NAME = 'lg_PREENREGISTREMENT_ID');
SET @copie := (SELECT COUNT(*) FROM (
                  SELECT INDEX_NAME FROM information_schema.STATISTICS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_preenregistrement' AND INDEX_NAME <> 'lg_PREENREGISTREMENT_ID'
                  GROUP BY INDEX_NAME
                  HAVING MIN(INDEX_TYPE) = SUBSTRING_INDEX(SUBSTRING_INDEX(@sig, '|', 2), '|', -1)
                     AND MIN(NON_UNIQUE) <= CAST(SUBSTRING_INDEX(@sig, '|', 1) AS UNSIGNED)
                     AND GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, ''), ':', IFNULL(COLLATION, '')
                                      ORDER BY SEQ_IN_INDEX) = SUBSTRING_INDEX(@sig, '|', -1)) x);
SET @d3 := IF(@sig IS NOT NULL AND @sig LIKE '%|BTREE|%' AND @copie > 0, 'DROP INDEX lg_PREENREGISTREMENT_ID', NULL);

SET @drops := CONCAT_WS(', ', @d1, @d2, @d3);
SET @sql := IF(@drops <> '',
    CONCAT('ALTER TABLE t_preenregistrement ', @drops),
    'SELECT ''aucun index en double a retirer''');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
