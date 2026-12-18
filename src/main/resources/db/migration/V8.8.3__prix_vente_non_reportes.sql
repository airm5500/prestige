-- Plan du 17/12, point 9 : a l'entree en stock d'un BL, une ligne dont le prix de vente differe de la fiche sans y etre
-- reporte est tracee (motif BL_PLUS_BAS, ECART_30 ou TABLEAU ; la regle de report ne change pas). Lue par le menu
-- « Prix de vente non reportés » (GESTION DES COMMANDES), par jour. Pas de reprise des entrees passees (reponse Q10).
-- Rejouable.

CREATE TABLE IF NOT EXISTS t_prix_vente_non_reporte (
    id               VARCHAR(40)  NOT NULL,
    dt_entree        DATETIME     NOT NULL,
    bon_livraison_id VARCHAR(40)  NOT NULL,
    ref_bl           VARCHAR(50)  NULL,
    grossiste_id     VARCHAR(40)  NULL,
    grossiste        VARCHAR(100) NULL,
    famille_id       VARCHAR(40)  NOT NULL,
    cip              VARCHAR(50)  NULL,
    nom              VARCHAR(200) NULL,
    prix_bl          INT          NOT NULL,
    prix_fiche       INT          NOT NULL,
    motif            VARCHAR(20)  NOT NULL,
    user_id          VARCHAR(40)  NULL,
    emplacement_id   VARCHAR(40)  NULL,
    PRIMARY KEY (id),
    KEY ix_prix_non_reporte_date (dt_entree),
    KEY ix_prix_non_reporte_bl (bon_livraison_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_SM_PRIX_NON_REPORTES', 'CUSTOMER',
       'GESTION DES COMMANDES - Prix de vente non reportés à l''entrée en stock', NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_SM_PRIX_NON_REPORTES');

-- roles qui voient deja le mouchard des prix de vente ou les taches en attente, et le role du compte admin
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT src.lg_ROLE_ID
          FROM t_role_privelege src
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = src.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('P_SM_MOUCHARCAISSEPRIXMODIFIE', 'P_SM_TACHES_INTERNES')
        UNION
        SELECT ru.lg_ROLE_ID
          FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_SM_PRIX_NON_REPORTES'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40),
       'Lignes de BL dont le prix de vente diffère de la fiche sans y avoir été reporté, par jour d''entrée en stock',
       NULL, 'Prix de vente non reportés', 'prixnonreportes', '6', 3, NULL, 'enable', 'P_SM_PRIX_NON_REPORTES', NOW(), NOW(), ''
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM t_menu m WHERE m.lg_MENU_ID = '6')
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'prixnonreportes');
