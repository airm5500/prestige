-- =====================================================================
-- Plan du 08/12, point 9 : une meme vente ne se rappelle pas deux fois (onglet, navigateur, poste, meme compte).
--  * droit P_VENTE_REPRENDRE_ICI : « Reprendre ici » une vente en cours de saisie sur un autre poste ou un autre
--    onglet (poste fige, onglet oublie) ; l'ecran qui la tenait ne peut plus rien y ecrire ;
--  * donne aux memes profils que « Reprendre une saisie interrompue d'un autre utilisateur » : administrateur, super
--    administrateur, pharmacien, et le role du compte admin.
-- Aucune table modifiee : la colonne saisie_session (64) porte la session et l'onglet. Rejouable.
-- =====================================================================
INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`,
                         `dt_CREATED`, `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_VENTE_REPRENDRE_ICI',
       'CUSTOMER', 'VENTE - Reprendre ici une vente ouverte sur un autre poste ou un autre onglet', NULL, NOW(), NULL,
       NOW(), NULL, 'enable'
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_VENTE_REPRENDRE_ICI');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), src.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT rp.lg_ROLE_ID FROM t_role_privelege rp
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('P_PROFIL_SUPER_ADMIN', 'P_PROFIL_ADMIN', 'P_PROFIL_PHARMACIEN')
        UNION
        SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') src
  JOIN t_privilege cible ON cible.str_NAME = 'P_VENTE_REPRENDRE_ICI'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = src.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);
