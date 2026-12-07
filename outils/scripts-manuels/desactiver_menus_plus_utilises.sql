-- =====================================================================
-- Desactivation des 27 entrees de menu plus utilisees (decision du 06/12/2026)
-- ---------------------------------------------------------------------
-- Ces entrees de t_sous_menu pointent vers des ecrans retires de
-- Prestige : un clic ouvre une vue inconnue (constat du validateur de
-- production, parcours de tous les ecrans du menu, 06/12/2026).
--
-- Script MANUEL, hors Flyway : a lancer officine par officine, apres
-- sauvegarde de la base.
--   mariadb <base> < desactiver_menus_plus_utilises.sql
--
-- Ce qu'il fait :
--   - passe str_Status de 'enable' a 'disable' pour ces seules entrees,
--     reconnues par leur composant (str_COMPOSANT) ;
--   - ne supprime rien (ni l'entree, ni les droits des profils) ;
--   - garde la trace de chaque entree desactivee dans
--     desactivation_menu_plus_utilise (identifiant, ancien statut, date),
--     pour le retour arriere : retablir_menus_plus_utilises.sql.
-- Rejouable : une deuxieme execution ne change rien.
-- Les entrees deja desactivees ou absentes de la base sont ignorees.
-- =====================================================================

CREATE TABLE IF NOT EXISTS desactivation_menu_plus_utilise (
  lg_SOUS_MENU_ID   varchar(40)  NOT NULL PRIMARY KEY,
  str_COMPOSANT     varchar(40)  NOT NULL,
  str_DESCRIPTION   varchar(200) NULL,
  str_STATUS_AVANT  varchar(20)  NULL,
  dt_DESACTIVATION  datetime     NOT NULL
);

CREATE TEMPORARY TABLE zz_menus_plus_utilises (str_COMPOSANT varchar(40) NOT NULL PRIMARY KEY);
INSERT INTO zz_menus_plus_utilises (str_COMPOSANT) VALUES
  ('vendeurcaissiermanager'), ('ventemanagerbis'), ('corbeillevente'),
  ('journalventemanager'), ('ventecaissemanager'), ('mvtcaissebismanager'),
  ('commandemanager'), ('traitementcommandemanager'), ('registerordermanager'), ('historiquemanager'), ('clientaccountmanager'),
  ('suivistockvente'), ('articlevendu'),
  ('journalmanager'), ('statistiquefamillearticlemanager'), ('facturepaidmanager'), ('recaptableaupharma'),
  ('reportdynamiquemanager'), ('venteproduitmanager'), ('journalrecettemanager'),
  ('tablemanager'), ('productitemmanager'), ('tvamanager'), ('typedepensemanager'), ('typerecettemanager'),
  ('typecontenancemanager'), ('produitcontenancemanager');

START TRANSACTION;

INSERT IGNORE INTO desactivation_menu_plus_utilise (lg_SOUS_MENU_ID, str_COMPOSANT, str_DESCRIPTION, str_STATUS_AVANT, dt_DESACTIVATION)
SELECT s.lg_SOUS_MENU_ID, s.str_COMPOSANT, s.str_DESCRIPTION, s.str_Status, NOW()
FROM t_sous_menu s JOIN zz_menus_plus_utilises z ON z.str_COMPOSANT = s.str_COMPOSANT
WHERE s.str_Status = 'enable';

UPDATE t_sous_menu s JOIN zz_menus_plus_utilises z ON z.str_COMPOSANT = s.str_COMPOSANT
SET s.str_Status = 'disable', s.dt_UPDATED = NOW()
WHERE s.str_Status = 'enable';

COMMIT;

-- Verification : 0 entree encore active ; la trace liste les entrees desactivees.
SELECT COUNT(*) AS encore_actives
FROM t_sous_menu s JOIN zz_menus_plus_utilises z ON z.str_COMPOSANT = s.str_COMPOSANT
WHERE s.str_Status = 'enable';
SELECT str_COMPOSANT, str_DESCRIPTION, dt_DESACTIVATION FROM desactivation_menu_plus_utilise ORDER BY str_COMPOSANT;

DROP TEMPORARY TABLE zz_menus_plus_utilises;
