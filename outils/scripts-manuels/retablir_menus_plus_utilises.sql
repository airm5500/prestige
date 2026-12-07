-- =====================================================================
-- Retour arriere de desactiver_menus_plus_utilises.sql
-- ---------------------------------------------------------------------
-- Remet a leur statut d'avant les entrees de menu desactivees par ce
-- script (et seulement elles : celles tracees dans
-- desactivation_menu_plus_utilise), puis vide la trace.
--   mariadb <base> < retablir_menus_plus_utilises.sql
-- Rejouable : sans trace, ne fait rien.
-- =====================================================================

CREATE TABLE IF NOT EXISTS desactivation_menu_plus_utilise (
  lg_SOUS_MENU_ID   varchar(40)  NOT NULL PRIMARY KEY,
  str_COMPOSANT     varchar(40)  NOT NULL,
  str_DESCRIPTION   varchar(200) NULL,
  str_STATUS_AVANT  varchar(20)  NULL,
  dt_DESACTIVATION  datetime     NOT NULL
);

START TRANSACTION;

UPDATE t_sous_menu s JOIN desactivation_menu_plus_utilise d ON d.lg_SOUS_MENU_ID = s.lg_SOUS_MENU_ID
SET s.str_Status = d.str_STATUS_AVANT, s.dt_UPDATED = NOW()
WHERE s.str_Status = 'disable';

DELETE FROM desactivation_menu_plus_utilise;

COMMIT;

SELECT COUNT(*) AS entrees_tracees_restantes FROM desactivation_menu_plus_utilise;
