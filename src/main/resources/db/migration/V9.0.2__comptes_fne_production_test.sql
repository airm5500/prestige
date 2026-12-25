-- Demande du 22/12 : deux comptes FNE, Production et Test, et une bascule manuelle (jamais automatique) entre les deux.
-- Sans saisie dans le nouvel ecran, le compte Production garde les reglages du fichier dicisms.properties : rien ne
-- change pour une officine deja configuree. Rejouable.

-- mode actif de l'officine (une seule ligne, id = 1)
CREATE TABLE IF NOT EXISTS fne_mode (
    id        INT                        NOT NULL,
    mode      ENUM('PRODUCTION','TEST')  NOT NULL DEFAULT 'PRODUCTION',
    depuis    DATETIME                   NULL,
    par       VARCHAR(200)               NULL,
    PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
INSERT IGNORE INTO fne_mode (id, mode) VALUES (1, 'PRODUCTION');

-- reglages saisis a l'ecran ; valeur NULL en Production = valeur du fichier. La cle est chiffree, jamais en clair.
CREATE TABLE IF NOT EXISTS fne_compte (
    mode           ENUM('PRODUCTION','TEST') NOT NULL,
    url            VARCHAR(300)  NULL,
    point_de_vente VARCHAR(100)  NULL,
    cle_chiffree   VARCHAR(2000) NULL,
    PRIMARY KEY (mode)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
INSERT IGNORE INTO fne_compte (mode) VALUES ('PRODUCTION'), ('TEST');

-- trace des bascules et des modifications, lue par l'ecran « Paramètres FNE » ; jamais la cle
CREATE TABLE IF NOT EXISTS fne_journal (
    id       BIGINT       NOT NULL AUTO_INCREMENT,
    dt       DATETIME     NOT NULL,
    user_id  VARCHAR(40)  NULL,
    auteur   VARCHAR(200) NULL,
    action   VARCHAR(20)  NOT NULL,
    compte   VARCHAR(20)  NULL,
    champ    VARCHAR(40)  NULL,
    ancien   VARCHAR(300) NULL,
    nouveau  VARCHAR(300) NULL,
    PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- pieces certifiees sur le compte de test, a part de t_facture et de fne_invoice : elles ne passent jamais pour des
-- pieces reelles et la facture reste certifiable en Production. AVOIR : origine_id = fne_id de la vente de test.
CREATE TABLE IF NOT EXISTS fne_piece_test (
    num        BIGINT       NOT NULL AUTO_INCREMENT,
    facture_id VARCHAR(40)  NOT NULL,
    type       VARCHAR(10)  NOT NULL,
    fne_id     VARCHAR(70)  NOT NULL,
    origine_id VARCHAR(70)  NULL,
    reference  VARCHAR(70)  NULL,
    url        VARCHAR(500) NULL,
    reponse    LONGTEXT     NULL,
    dt         DATETIME     NOT NULL,
    PRIMARY KEY (num),
    KEY ix_fne_piece_test_facture (facture_id),
    KEY ix_fne_piece_test_origine (origine_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_SM_PARAMETRES_FNE', 'CUSTOMER',
       'PARAMETRAGES - Paramètres FNE (comptes Production et Test, bascule)', NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_SM_PARAMETRES_FNE');

-- role du compte admin seulement ; a accorder ensuite aux autres roles par la gestion des roles
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT ru.lg_ROLE_ID
          FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_SM_PARAMETRES_FNE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Comptes Production et Test de la facture normalisée électronique', NULL, 'Paramètres FNE',
       'parametresfne', '10', 21, NULL, 'enable', 'P_SM_PARAMETRES_FNE', NOW(), NOW(), ''
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM t_menu m WHERE m.lg_MENU_ID = '10')
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'parametresfne');
