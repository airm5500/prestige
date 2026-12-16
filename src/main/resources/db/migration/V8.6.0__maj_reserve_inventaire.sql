-- =====================================================================
-- Cahier des charges du 13/12 : MAJ rapide de la reserve et reserve comptee depuis la saisie d'inventaire.
--  * t_inventaire_famille : quantite transferee saisie (positive vers le rayon), rayon et reserve vus a la saisie,
--    reserve comptee, ecart de reserve fige a la cloture, auteur et heure de la saisie. Rien ne bouge en stock avant
--    la cloture ;
--  * maj_rapide_reserve.lg_INVENTAIRE_ID : la MAJ « Inventaire X » ecrite par la cloture (une par inventaire), qui ne
--    s'annule pas ; maj_rapide_reserve_ligne.lg_INVENTAIRE_FAMILLE_ID : la ligne d'inventaire d'origine ;
--  * droit P_INVENTAIRE_MAJ_RESERVE, donne aux profils administrateur, super administrateur, pharmacien et au role du
--    compte admin (comme l'annulation des MAJ rapides).
-- Rejouable. Colonnes nullables : aucune ligne existante n'est reecrite.
-- =====================================================================
ALTER TABLE t_inventaire_famille
    ADD COLUMN IF NOT EXISTS int_MAJ_QTE         INT(11)     NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS int_MAJ_RAYON_VU    INT(11)     NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS int_MAJ_RESERVE_VU  INT(11)     NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS int_RESERVE_COMPTEE INT(11)     NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS int_ECART_RESERVE   INT(11)     NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS lg_USER_MAJ         VARCHAR(40) NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS dt_MAJ              DATETIME    NULL DEFAULT NULL;

ALTER TABLE maj_rapide_reserve
    ADD COLUMN IF NOT EXISTS lg_INVENTAIRE_ID VARCHAR(40) NULL DEFAULT NULL,
    ADD KEY IF NOT EXISTS idx_maj_rapide_reserve_inventaire (lg_INVENTAIRE_ID);

ALTER TABLE maj_rapide_reserve_ligne
    ADD COLUMN IF NOT EXISTS lg_INVENTAIRE_FAMILLE_ID BIGINT(20) UNSIGNED NULL DEFAULT NULL;

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`,
                         `dt_CREATED`, `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_INVENTAIRE_MAJ_RESERVE',
       'CUSTOMER', 'INVENTAIRE - MAJ rapide de la reserve et reserve comptee depuis la saisie d''inventaire', NULL,
       NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_INVENTAIRE_MAJ_RESERVE');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), src.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT rp.lg_ROLE_ID FROM t_role_privelege rp
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('P_PROFIL_SUPER_ADMIN', 'P_PROFIL_ADMIN', 'P_PROFIL_PHARMACIEN')
        UNION
        SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') src
  JOIN t_privilege cible ON cible.str_NAME = 'P_INVENTAIRE_MAJ_RESERVE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = src.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);
