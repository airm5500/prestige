-- Demande du 01/12/2026 : numero de BL a l'import d'une commande et import de BL en masse.
--
-- 1. Numero de BL lu dans le fichier importe (DPCI : colonne I ; UBIPHARM : colonnes A et B reunies par un tiret).
--    Vide quand le numero n'est pas retrouve (autres modeles, commande saisie a la main, fichier de plusieurs BL importe
--    en une seule commande). Propose dans « Créer BL » ; sert a reconnaitre un BL deja importe (import en masse).
ALTER TABLE t_order ADD COLUMN IF NOT EXISTS str_REF_BL_IMPORT VARCHAR(20) NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS idx_order_grossiste_ref_bl_import ON t_order (lg_GROSSISTE_ID, str_REF_BL_IMPORT);

-- 2. Droit de l'import de BL en masse, de type SYSTEME : seul le super administrateur peut l'accorder ou le retirer
--    (RoleServiceImpl.refusAttribution). A l'installation, seuls les profils super administrateur (droit
--    P_PROFIL_SUPER_ADMIN) le recoivent ; ni Administrateur ni Pharmacien.
INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), 'P_IMPORT_BL_MASSE', 'SYSTEME', 'Import de BL en masse', NULL, NOW(), NULL, NOW(), NULL,
       'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_IMPORT_BL_MASSE');
INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), sa.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role_privelege sa
  JOIN t_privilege marque ON marque.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID AND marque.str_NAME = 'P_PROFIL_SUPER_ADMIN'
  JOIN t_privilege p ON p.str_NAME = 'P_IMPORT_BL_MASSE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = sa.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);
