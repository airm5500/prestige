-- Plan du 14/12, point 9 (décisions du 15/12) : tâches internes créées par le système à la vente, pour les chargés de
-- commande. Types : DECONDITIONNEMENT (boîte ouverte à la validation), PRIX_MODIFIE (prix changé à la vente),
-- VENTE_STOCK_NUL (vente forcée sans stock). Une tâche par (type, référence) : la vente et le produit.
-- Une tâche dont la vente n'est pas close (vente abandonnée) n'est jamais montrée ; vente annulée : « annulée ».
-- Menu « Tâches en attente » (GESTION DES COMMANDES), droit P_SM_TACHES_INTERNES : rôles qui passent les commandes
-- (P_SM_COMMANDE_PROCESS, P_CEC_TDB_COMMANDE) et rôle du compte admin. Délai avant retard : KEY_DELAI_TACHE_INTERNE_MIN
-- (minutes, 120 par défaut). Rejouable.

CREATE TABLE IF NOT EXISTS t_tache_interne (
    id                    VARCHAR(40)  NOT NULL,
    type                  VARCHAR(20)  NOT NULL COMMENT 'DECONDITIONNEMENT, PRIX_MODIFIE, VENTE_STOCK_NUL',
    reference             VARCHAR(100) NOT NULL COMMENT 'unicite : vente:produit',
    produit_id            VARCHAR(40)  NOT NULL,
    cip                   VARCHAR(50)  NULL,
    libelle               VARCHAR(250) NULL,
    quantite              INT          NOT NULL DEFAULT 0,
    detail                VARCHAR(250) NULL COMMENT 'complement redige par le systeme',
    ancien_prix           INT          NULL,
    nouveau_prix          INT          NULL,
    stock_avant           INT          NULL,
    vente_id              VARCHAR(40)  NULL,
    vente_ref             VARCHAR(40)  NULL,
    auteur_id             VARCHAR(40)  NOT NULL COMMENT 'caissiere',
    cree_le               DATETIME     NOT NULL,
    statut                VARCHAR(12)  NOT NULL DEFAULT 'EN_ATTENTE' COMMENT 'EN_ATTENTE ou FAITE',
    traitee_par           VARCHAR(40)  NULL,
    traitee_le            DATETIME     NULL,
    report_prix           TINYINT(1)   NULL COMMENT 'PRIX_MODIFIE : 1 prix garde et reporte sur la fiche, 0 non',
    PRIMARY KEY (id),
    UNIQUE KEY uk_tache_interne_ref (type, reference),
    KEY ix_tache_interne_statut (statut, cree_le),
    KEY ix_tache_interne_vente (vente_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_DELAI_TACHE_INTERNE_MIN', '120',
       'Tâches internes (déconditionnement, prix modifié, vente à stock nul) : délai en minutes avant qu''une tâche en attente passe en retard (pastille rouge)',
       'SYSTEME', 'enable', NOW(), NOW()
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_DELAI_TACHE_INTERNE_MIN');

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_SM_TACHES_INTERNES', 'CUSTOMER',
       'GESTION DES COMMANDES - Tâches en attente (déconditionnements, prix modifiés, ventes à stock nul)', NULL, NOW(),
       NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_SM_TACHES_INTERNES');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT src.lg_ROLE_ID
          FROM t_role_privelege src
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = src.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('P_SM_COMMANDE_PROCESS', 'P_CEC_TDB_COMMANDE')
        UNION
        SELECT ru.lg_ROLE_ID
          FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_SM_TACHES_INTERNES'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40),
       'Tâches créées à la vente : boîtes ouvertes, prix modifiés, ventes à stock nul',
       NULL, 'Tâches en attente', 'tachesinternes', '6', 2, NULL, 'enable', 'P_SM_TACHES_INTERNES', NOW(), NOW(), ''
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM t_menu m WHERE m.lg_MENU_ID = '6')
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'tachesinternes');
