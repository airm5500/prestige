-- Produits sous leur seuil, a decider (09/12) : produits sous le seuil qui ne sont dans aucune suggestion ni commande
-- en cours. La liste est calculee a l'ouverture ; seule la decision « reporter » est gardee ici : le produit ne revient
-- dans la liste qu'apres la date. Ajout pur : aucune table existante n'est modifiee.
CREATE TABLE IF NOT EXISTS `t_sous_seuil_report` (
  `lg_FAMILLE_ID` VARCHAR(40) NOT NULL,
  `dt_JUSQUAU` DATE NOT NULL,
  `lg_USER_ID` VARCHAR(40) NULL,
  `dt_CREATED` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`lg_FAMILLE_ID`),
  KEY `idx_sous_seuil_report_date` (`dt_JUSQUAU`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

-- les retraits se lisent par produit (cause affichee dans la liste)
SET @existe := (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 't_suggestion_ligne_retiree' AND INDEX_NAME = 'idx_sugg_retiree_famille');
SET @sql := IF(@existe = 0,
  'CREATE INDEX idx_sugg_retiree_famille ON t_suggestion_ligne_retiree (lg_FAMILLE_ID, dt_RETRAIT)', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
