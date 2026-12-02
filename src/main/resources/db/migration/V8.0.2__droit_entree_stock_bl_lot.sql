-- Demande du 02/12/2026 : entree en stock de plusieurs BL en une fois (cases a cocher de « Gestion des entrées »).
--
-- Droit de type SYSTEME, comme l'import de BL en masse (V7.6.53) : seul le super administrateur peut l'accorder ou le
-- retirer (RoleServiceImpl.refusAttribution). A l'installation, seuls les profils super administrateur (droit
-- P_PROFIL_SUPER_ADMIN) le recoivent ; ni Administrateur ni Pharmacien. L'entree reste soumise en plus au droit
-- d'entree en stock (P_ENTREE_EN_STOCK).
INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), 'P_ENTREE_STOCK_BL_LOT', 'SYSTEME', 'Entrée en stock de BL en lot', NULL, NOW(), NULL, NOW(),
       NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_ENTREE_STOCK_BL_LOT');
INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), sa.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role_privelege sa
  JOIN t_privilege marque ON marque.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID AND marque.str_NAME = 'P_PROFIL_SUPER_ADMIN'
  JOIN t_privilege p ON p.str_NAME = 'P_ENTREE_STOCK_BL_LOT'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = sa.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);
