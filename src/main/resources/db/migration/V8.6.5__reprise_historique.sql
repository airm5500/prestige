-- Plan du 14/12, point 10 (décisions du 15/12) : reprise de l'historique d'un autre logiciel, volet manuel.
-- Un enregistrement par mois (AAAA-MM) : CA TTC et achats TTC obligatoires, CA HT et nombre de ventes facultatifs.
-- Les mois repris s'ajoutent au pilotage (onglet Achats / Ventes), marqués « repris ». Montants entiers en FCFA.
-- Menu « Reprise de l'historique » (ANALYSE DE GESTION), droit P_SM_REPRISE_HISTORIQUE : rôles qui saisissent déjà les
-- charges du pilotage (P_PILOTAGE_CHARGES, le titulaire) et rôle du compte admin. Rejouable.

CREATE TABLE IF NOT EXISTS t_historique_externe (
    mois         CHAR(7)     NOT NULL COMMENT 'AAAA-MM',
    ca_ttc       BIGINT      NOT NULL,
    achats_ttc   BIGINT      NOT NULL,
    ca_ht        BIGINT      NULL COMMENT 'facultatif',
    nb_ventes    INT         NULL COMMENT 'facultatif',
    source       VARCHAR(10) NOT NULL DEFAULT 'SAISIE' COMMENT 'SAISIE ou IMPORT',
    lg_USER_ID   VARCHAR(40) NULL COMMENT 'auteur de la premiere saisie',
    cree_le      DATETIME    NOT NULL,
    modifie_par  VARCHAR(40) NULL,
    modifie_le   DATETIME    NULL,
    PRIMARY KEY (mois)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_SM_REPRISE_HISTORIQUE', 'CUSTOMER',
       'ANALYSE DE GESTION - Reprise de l''historique d''un autre logiciel (CA et achats mensuels)', NULL, NOW(), NULL,
       NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_SM_REPRISE_HISTORIQUE');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT src.lg_ROLE_ID
          FROM t_role_privelege src
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = src.lg_PRIVILEGE_ID
         WHERE modele.str_NAME = 'P_PILOTAGE_CHARGES'
        UNION
        SELECT ru.lg_ROLE_ID
          FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_SM_REPRISE_HISTORIQUE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40),
       'Reprise des chiffres d''un autre logiciel : CA et achats des mois d''avant Prestige, dans le pilotage',
       NULL, 'Reprise de l''historique', 'reprisehistorique', '3', 3, NULL, 'enable', 'P_SM_REPRISE_HISTORIQUE', NOW(),
       NOW(), ''
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM t_menu m WHERE m.lg_MENU_ID = '3')
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'reprisehistorique');
