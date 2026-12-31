-- Rattrapage des unites gratuites oubliees a l'entree en stock d'un BL (demande du 30/12). Une ligne par rattrapage.
-- avec_stock : 1 = les boites entrent au rayon (mouvement type 15) ; 0 = deja comptees (inventaire, ajustement), seule
-- la quantite UG change. pmp_avant / pmp_apres : pour rendre le prix moyen a l'annulation. Rejouable.
CREATE TABLE IF NOT EXISTS t_ug_rattrapage (
    id             VARCHAR(40) NOT NULL,
    ordre          BIGINT      NOT NULL AUTO_INCREMENT,
    bl_id          VARCHAR(40) NOT NULL,
    detail_id      VARCHAR(40) NOT NULL COMMENT 'ligne du BL',
    famille_id     VARCHAR(40) NOT NULL,
    emplacement_id VARCHAR(40) NOT NULL,
    quantite       INT         NOT NULL,
    avec_stock     TINYINT(1)  NOT NULL,
    stock_avant    INT         NOT NULL,
    stock_apres    INT         NOT NULL,
    ug_avant       INT         NOT NULL COMMENT 'UG en stock du produit avant et apres',
    ug_apres       INT         NOT NULL,
    lot_id         VARCHAR(40) NULL     COMMENT 'lot augmente ou cree ; NULL sans entree de stock',
    pmp_avant      DOUBLE      NOT NULL,
    pmp_apres      DOUBLE      NOT NULL,
    user_id        VARCHAR(40) NOT NULL,
    created_at     DATETIME    NOT NULL,
    annule_le      DATETIME    NULL,
    annule_par     VARCHAR(40) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_ug_rattrapage_ordre (ordre),
    KEY idx_ug_rattrapage_detail (detail_id),
    KEY idx_ug_rattrapage_bl (bl_id),
    KEY idx_ug_rattrapage_famille (famille_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

INSERT IGNORE INTO typemvtproduit (`ID`, description, categorie) VALUES ('15', 'UG RATTRAPEE', 1);

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`,
                         `dt_CREATED`, `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_SM_RATTRAPAGE_UG', 'CUSTOMER', 'GESTION DU STOCK - Rattrapage d''unités gratuites',
       NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_SM_RATTRAPAGE_UG');

-- Memes roles que l'ajustement du stock, et le role du compte admin
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT rp.lg_ROLE_ID FROM t_role_privelege rp
          JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = 'P_SM_AJUSTEMENT'
        UNION
        SELECT ru.lg_ROLE_ID FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_SM_RATTRAPAGE_UG'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Unités gratuites oubliées à l''entrée en stock d''un BL', NULL,
       'Rattrapage d''unités gratuites', 'rattrapageug', m.lg_MENU_ID, 11, NULL, 'enable', 'P_SM_RATTRAPAGE_UG', NOW(), NOW(), ''
  FROM (SELECT lg_MENU_ID FROM t_sous_menu WHERE str_COMPOSANT = 'ajustementmanager' LIMIT 1) m
 WHERE NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'rattrapageug');
