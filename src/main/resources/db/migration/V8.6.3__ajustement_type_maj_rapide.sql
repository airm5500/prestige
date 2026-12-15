-- =====================================================================
-- Plan du 14/12, point 2 : menu des ajustements.
--  * t_ajustement.str_TYPE : AJUSTEMENT (saisie du menu, par defaut) ou MAJ_RAPIDE (mise en place de la reserve et son
--    annulation) ; filtre « Type » de la liste ;
--  * une MAJ rapide ne cree plus un ajustement par produit mais un seul, qui porte toutes ses lignes :
--    maj_rapide_reserve.lg_AJUSTEMENT_ID (validation) et lg_AJUSTEMENT_ANNULATION_ID (annulation) ;
--  * reprise de l'existant : les ajustements deja crees par une mise en place (un par ligne, retrouves par
--    maj_rapide_reserve_ligne.lg_AJUSTEMENT_DETAIL_ID) sont regroupes sur le premier ajustement de leur MAJ ; les
--    ajustements vides qui en restent sont retires. Les lignes (t_ajustement_detail), donc le suivi des mouvements et
--    les quantites, ne changent pas. Les annulations deja faites, qui ne gardent pas leur ligne d'ajustement, sont
--    seulement marquees MAJ_RAPIDE (retrouvees par leur libelle).
-- Rejouable.
-- =====================================================================
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 't_ajustement' AND COLUMN_NAME = 'str_TYPE');
SET @sql := IF(@col = 0, 'ALTER TABLE t_ajustement ADD COLUMN str_TYPE VARCHAR(20) NOT NULL DEFAULT ''AJUSTEMENT''',
               'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- chaque colonne verifiee a part : une reprise apres un arret entre les deux ajouts reste possible
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'maj_rapide_reserve' AND COLUMN_NAME = 'lg_AJUSTEMENT_ID');
SET @sql := IF(@col = 0, 'ALTER TABLE maj_rapide_reserve ADD COLUMN lg_AJUSTEMENT_ID VARCHAR(40) NULL DEFAULT NULL',
               'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'maj_rapide_reserve' AND COLUMN_NAME = 'lg_AJUSTEMENT_ANNULATION_ID');
SET @sql := IF(@col = 0, 'ALTER TABLE maj_rapide_reserve ADD COLUMN lg_AJUSTEMENT_ANNULATION_ID VARCHAR(40) NULL DEFAULT NULL',
               'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- ajustements crees par une mise en place (validation), d'apres leurs lignes
UPDATE t_ajustement a
  JOIN t_ajustement_detail d ON d.lg_AJUSTEMENT_ID = a.lg_AJUSTEMENT_ID
  JOIN maj_rapide_reserve_ligne l ON l.lg_AJUSTEMENT_DETAIL_ID = d.lg_AJUSTEMENTDETAIL_ID
   SET a.str_TYPE = 'MAJ_RAPIDE';
-- annulations deja faites (leur ligne d'ajustement n'est pas gardee) : par le libelle ecrit par le serveur
UPDATE t_ajustement SET str_TYPE = 'MAJ_RAPIDE'
 WHERE str_TYPE <> 'MAJ_RAPIDE' AND str_NAME LIKE 'Annulation mise en place r%serve du %';

-- ajustement retenu pour chaque MAJ : celui de sa premiere ligne
UPDATE maj_rapide_reserve m
  JOIN (SELECT l.maj_id,
               SUBSTRING_INDEX(GROUP_CONCAT(a.lg_AJUSTEMENT_ID ORDER BY a.dt_CREATED, a.lg_AJUSTEMENT_ID), ',', 1) cible
          FROM maj_rapide_reserve_ligne l
          JOIN t_ajustement_detail d ON d.lg_AJUSTEMENTDETAIL_ID = l.lg_AJUSTEMENT_DETAIL_ID
          JOIN t_ajustement a ON a.lg_AJUSTEMENT_ID = d.lg_AJUSTEMENT_ID
         GROUP BY l.maj_id) c ON c.maj_id = m.id
   SET m.lg_AJUSTEMENT_ID = c.cible
 WHERE m.lg_AJUSTEMENT_ID IS NULL;

-- ajustements que le regroupement va vider (seuls candidats a la suppression ; un ajustement deja vide avant la
-- reprise n'est pas touche)
DROP TEMPORARY TABLE IF EXISTS tmp_v863_vides;
CREATE TEMPORARY TABLE tmp_v863_vides (id VARCHAR(40) PRIMARY KEY)
SELECT DISTINCT d.lg_AJUSTEMENT_ID id
  FROM t_ajustement_detail d
  JOIN maj_rapide_reserve_ligne l ON l.lg_AJUSTEMENT_DETAIL_ID = d.lg_AJUSTEMENTDETAIL_ID
  JOIN maj_rapide_reserve m ON m.id = l.maj_id
 WHERE m.lg_AJUSTEMENT_ID IS NOT NULL AND d.lg_AJUSTEMENT_ID <> m.lg_AJUSTEMENT_ID;

-- lignes de la MAJ rattachees a cet ajustement
UPDATE t_ajustement_detail d
  JOIN maj_rapide_reserve_ligne l ON l.lg_AJUSTEMENT_DETAIL_ID = d.lg_AJUSTEMENTDETAIL_ID
  JOIN maj_rapide_reserve m ON m.id = l.maj_id
   SET d.lg_AJUSTEMENT_ID = m.lg_AJUSTEMENT_ID
 WHERE m.lg_AJUSTEMENT_ID IS NOT NULL AND d.lg_AJUSTEMENT_ID <> m.lg_AJUSTEMENT_ID;

-- libelle de l'ajustement regroupe
UPDATE t_ajustement a JOIN maj_rapide_reserve m ON m.lg_AJUSTEMENT_ID = a.lg_AJUSTEMENT_ID
   SET a.str_COMMENTAIRE = LEFT(CONCAT('MAJ rapide n° ', m.id, ' (mise en place de la réserve)'), 100)
 WHERE a.str_COMMENTAIRE LIKE 'MAJ rapide n° %';

-- ajustements de MAJ rapide vides par le regroupement : retires, sauf s'ils sont l'origine d'une annulation
-- (table temporaire : MariaDB refuse t_ajustement a la fois cible du DELETE et source de la sous-requete)
DROP TEMPORARY TABLE IF EXISTS tmp_v863_origines;
CREATE TEMPORARY TABLE tmp_v863_origines (id VARCHAR(40) PRIMARY KEY)
SELECT DISTINCT o.lg_AJUSTEMENT_ORIGINE_ID id FROM t_ajustement o
 WHERE o.lg_AJUSTEMENT_ORIGINE_ID IN (SELECT id FROM tmp_v863_vides);
DELETE a FROM t_ajustement a
  JOIN tmp_v863_vides v ON v.id = a.lg_AJUSTEMENT_ID
 WHERE a.str_TYPE = 'MAJ_RAPIDE'
   AND NOT EXISTS (SELECT 1 FROM t_ajustement_detail d WHERE d.lg_AJUSTEMENT_ID = a.lg_AJUSTEMENT_ID)
   AND NOT EXISTS (SELECT 1 FROM tmp_v863_origines o WHERE o.id = a.lg_AJUSTEMENT_ID)
   AND NOT EXISTS (SELECT 1 FROM maj_rapide_reserve m WHERE m.lg_AJUSTEMENT_ID = a.lg_AJUSTEMENT_ID
                                                     OR m.lg_AJUSTEMENT_ANNULATION_ID = a.lg_AJUSTEMENT_ID);
DROP TEMPORARY TABLE IF EXISTS tmp_v863_origines;
DROP TEMPORARY TABLE IF EXISTS tmp_v863_vides;
