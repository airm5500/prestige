-- Vente par kit (demande du 05/12/2026, docs/notices/PLAN_VENTE_PAR_KIT_2026-12-05.md).
--
-- Un kit est un ensemble de produits vendus toujours ensemble, sous un nom et un code a scanner. Il n'a pas de stock
-- propre : la vente ajoute une ligne par composant, rattachee a la trace du kit vendu (kit_vente), et sort le stock de
-- chaque composant. Kit seulement en vente au comptant (type 1) et carnet (type 3), jamais en assurance.
--
-- 1. kit : une version d'un kit. Un kit deja vendu ne se modifie pas : la modification cree la version suivante
--    (meme kit_racine_id) et archive l'ancienne, qui reste lisible. code_actif = code tant que la version n'est pas
--    archivee, NULL ensuite : un code ne designe qu'un seul kit non archive (index unique).
-- 2. kit_composant : produits et quantites d'une version (un produit une seule fois par version).
-- 3. kit_vente : un kit dans une vente (version vendue, nombre, montant, qui et quand a chaque etape).
-- 4. kit_vente_ligne : part d'un kit dans une ligne de vente (produit, quantite, prix unitaire). La vente garde une
--    seule ligne par produit (cle un_vente_produit) : une ligne peut porter un ou plusieurs kits et des boites hors kit.
-- 5. Parametre KEY_VENTE_PAR_KIT (0 : desactivee, defaut ; 1 : activee), explication, droits et sous-menu « Kits »
--    (composant kitsmanager, declare aussi dans correctifs-affichage.js).
--
-- Rejouable.

CREATE TABLE IF NOT EXISTS kit
(
    id            BIGINT       NOT NULL AUTO_INCREMENT,
    kit_racine_id BIGINT       NULL,
    version       INT          NOT NULL DEFAULT 1,
    code          VARCHAR(40)  NOT NULL,
    code_actif    VARCHAR(40)  NULL,
    libelle       VARCHAR(150) NOT NULL,
    statut        VARCHAR(10)  NOT NULL DEFAULT 'ACTIF',
    origine       VARCHAR(10)  NOT NULL DEFAULT 'MAIN',
    motif         VARCHAR(250) NULL,
    cree_par      VARCHAR(40)  NULL,
    cree_le       DATETIME     NOT NULL,
    modifie_par   VARCHAR(40)  NULL,
    modifie_le    DATETIME     NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_kit_code_actif (code_actif),
    KEY idx_kit_racine (kit_racine_id),
    KEY idx_kit_code (code)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb3
  COLLATE = utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS kit_composant
(
    id            BIGINT      NOT NULL AUTO_INCREMENT,
    kit_id        BIGINT      NOT NULL,
    lg_FAMILLE_ID VARCHAR(40) NOT NULL,
    quantite      INT         NOT NULL,
    rang          INT         NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uk_kit_composant (kit_id, lg_FAMILLE_ID),
    KEY idx_kit_composant_produit (lg_FAMILLE_ID),
    CONSTRAINT fk_kit_composant_kit FOREIGN KEY (kit_id) REFERENCES kit (id),
    CONSTRAINT ck_kit_composant_quantite CHECK (quantite > 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb3
  COLLATE = utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS kit_vente
(
    id                      VARCHAR(40) NOT NULL,
    lg_PREENREGISTREMENT_ID VARCHAR(40) NOT NULL,
    kit_id                  BIGINT      NOT NULL,
    nombre                  INT         NOT NULL,
    montant                 INT         NOT NULL DEFAULT 0,
    statut                  VARCHAR(10) NOT NULL DEFAULT 'EN_COURS',
    ajoute_par              VARCHAR(40) NULL,
    ajoute_le               DATETIME    NOT NULL,
    modifie_le              DATETIME    NULL,
    vendu_par               VARCHAR(40) NULL,
    vendu_le                DATETIME    NULL,
    annule_par              VARCHAR(40) NULL,
    annule_le               DATETIME    NULL,
    vente_annulation_id     VARCHAR(40) NULL,
    kit_vente_origine_id    VARCHAR(40) NULL,
    PRIMARY KEY (id),
    KEY idx_kit_vente_vente (lg_PREENREGISTREMENT_ID),
    KEY idx_kit_vente_kit (kit_id),
    KEY idx_kit_vente_date (vendu_le),
    CONSTRAINT fk_kit_vente_kit FOREIGN KEY (kit_id) REFERENCES kit (id),
    CONSTRAINT ck_kit_vente_nombre CHECK (nombre > 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb3
  COLLATE = utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS kit_vente_ligne
(
    id                             BIGINT      NOT NULL AUTO_INCREMENT,
    kit_vente_id                   VARCHAR(40) NOT NULL,
    lg_PREENREGISTREMENT_DETAIL_ID VARCHAR(40) NOT NULL,
    lg_FAMILLE_ID                  VARCHAR(40) NOT NULL,
    quantite                       INT         NOT NULL,
    prix_unitaire                  INT         NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY un_kit_vente_ligne (kit_vente_id, lg_FAMILLE_ID),
    KEY idx_kit_vente_ligne_detail (lg_PREENREGISTREMENT_DETAIL_ID),
    CONSTRAINT fk_kit_vente_ligne_kv FOREIGN KEY (kit_vente_id) REFERENCES kit_vente (id) ON DELETE CASCADE,
    CONSTRAINT ck_kit_vente_ligne_qte CHECK (quantite > 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb3
  COLLATE = utf8mb3_general_ci;

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_VENTE_PAR_KIT', '0',
       'VENTE PAR KIT : 0 DESACTIVEE, 1 ACTIVEE (KIT SCANNE A LA VENTE AU COMPTANT ET CARNET, JAMAIS EN ASSURANCE)',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_VENTE_PAR_KIT');

INSERT INTO parametre_explication (str_KEY, explication)
SELECT 'KEY_VENTE_PAR_KIT',
       '{"regle":"Active la vente par kit : un kit (menu Kits) regroupe des produits toujours vendus ensemble. Scanner son code à l''écran de vente ajoute une ligne par composant, regroupées sous le nom du kit, et sort le stock de chaque composant.","titre":"Vente par kit","entetes":["Valeur","Effet"],"cas":[["0","Vente par kit désactivée (valeur par défaut) : le serveur refuse l''ajout d''un kit et la clôture d''une vente qui en porte un. Le menu Kits reste consultable."],["1","Vente par kit activée, au comptant et en carnet seulement, jamais en assurance."]],"rappels":["Retour et annulation : kit entier seulement.","Un kit déjà vendu ne se modifie pas : la modification crée une nouvelle version."]}'
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM parametre_explication WHERE str_KEY = 'KEY_VENTE_PAR_KIT');

-- Droits : P_SM_KITS voit le menu et l'etat des ventes par kit ; P_KIT_GERER cree, modifie et desactive les kits.
-- A l'installation, seuls les profils super administrateur les recoivent.
INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), d.nom, 'CUSTOMER', d.libelle, NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM (SELECT 'P_SM_KITS' nom, 'Kits : consulter les kits et l''etat des ventes par kit' libelle
        UNION ALL SELECT 'P_KIT_GERER', 'Kits : creer, modifier, desactiver') d
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = d.nom);
INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), sa.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role_privelege sa
  JOIN t_privilege marque ON marque.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID AND marque.str_NAME = 'P_PROFIL_SUPER_ADMIN'
  JOIN t_privilege p ON p.str_NAME IN ('P_SM_KITS', 'P_KIT_GERER')
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = sa.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (lg_SOUS_MENU_ID, str_VALUE, str_IMAGE_CSS, str_DESCRIPTION, str_COMPOSANT, lg_MENU_ID,
                         int_PRIORITY, str_URL, str_Status, P_KEY, dt_CREATED, dt_UPDATED, icon_CLASS)
SELECT LEFT(UUID(), 40), 'Kits : produits vendus ensemble, et etat des ventes par kit', NULL, 'Kits',
       'kitsmanager', c.lg_MENU_ID, 3, NULL, 'enable', 'P_SM_KITS', NOW(), NOW(), ''
  FROM t_sous_menu c
 WHERE c.str_COMPOSANT = 'famillemanager'
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'kitsmanager')
 LIMIT 1;
