-- Fusion de produits (demande du 13/12/2026, notice docs/notices/NOTICE_FUSION_PRODUITS.md).
-- Types de mouvement de stock, droit dedie, sous-menu de GESTION DU STOCK, tables de trace. Rejouable.

-- Types 16 a 19 : le 15 est « UG RATTRAPEE » (V9.2.3). Reprise des bases d'essai de la premiere version en fin de fichier.
-- categorie 8 = CategorieTypeMvt.FUSION (ajoutee en fin d'enumeration : rang)
INSERT INTO typemvtproduit (ID, description, categorie)
SELECT v.id, v.libelle, 8
  FROM (SELECT '16' AS id, 'FUSION SORTIE' AS libelle UNION ALL SELECT '17', 'FUSION ENTREE'
        UNION ALL SELECT '18', 'ANNULATION FUSION ENTREE' UNION ALL SELECT '19', 'ANNULATION FUSION SORTIE') v
 WHERE NOT EXISTS (SELECT 1 FROM typemvtproduit t WHERE t.ID = v.id);
UPDATE typemvtproduit t
  JOIN (SELECT '16' AS id, 'FUSION SORTIE' AS libelle UNION ALL SELECT '17', 'FUSION ENTREE'
        UNION ALL SELECT '18', 'ANNULATION FUSION ENTREE' UNION ALL SELECT '19', 'ANNULATION FUSION SORTIE') v ON v.id = t.ID
   SET t.description = v.libelle, t.categorie = 8;

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_FUSION_PRODUIT', 'CUSTOMER', 'GESTION DU STOCK - Fusionner des produits', NULL, NOW(), NULL,
       NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_FUSION_PRODUIT');

-- donne au role du compte admin et aux roles qui peuvent deja desactiver un article
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT src.lg_ROLE_ID
          FROM t_role_privelege src
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = src.lg_PRIVILEGE_ID
         WHERE modele.str_NAME = 'ACTION_DESACTIVE_PRODUIT'
        UNION
        SELECT ru.lg_ROLE_ID
          FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_FUSION_PRODUIT'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Fusion de produits : absorber une fiche en double dans une autre (stock, lots, codes)',
       NULL, 'Fusion de produits', 'fusionproduits', m.lg_MENU_ID, 20, NULL, 'enable', 'P_FUSION_PRODUIT', NOW(), NOW(), ''
  FROM t_menu m
 WHERE m.lg_MENU_ID = '55111546114940284023'
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'fusionproduits');

CREATE TABLE IF NOT EXISTS t_fusion_produit (
    id                  VARCHAR(40)  NOT NULL,
    source_id           VARCHAR(40)  NOT NULL,
    cible_id            VARCHAR(40)  NOT NULL,
    source_cip          VARCHAR(20)  NULL,
    cible_cip           VARCHAR(20)  NULL,
    source_nom          VARCHAR(60)  NULL,
    cible_nom           VARCHAR(60)  NULL,
    date_fusion         DATETIME     NOT NULL,
    user_id             VARCHAR(40)  NOT NULL,
    etat                VARCHAR(10)  NOT NULL,
    prix_avant          INT          NULL,
    paf_avant           INT          NULL,
    tva_avant           VARCHAR(40)  NULL,
    prix_choisi         INT          NULL,
    paf_choisi          INT          NULL,
    tva_choisie         VARCHAR(40)  NULL,
    source_statut_avant VARCHAR(20)  NULL,
    source_desc_avant   VARCHAR(60)  NULL,
    source_cip_avant    VARCHAR(20)  NULL,
    cible_cip2_avant    VARCHAR(20)  NULL,
    cible_ean_avant     VARCHAR(50)  NULL,
    date_annulation     DATETIME     NULL,
    user_annulation_id  VARCHAR(40)  NULL,
    PRIMARY KEY (id),
    KEY idx_fusion_source (source_id, etat),
    KEY idx_fusion_cible (cible_id, etat),
    KEY idx_fusion_date (date_fusion)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb3;

CREATE TABLE IF NOT EXISTS t_fusion_produit_ligne (
    id              VARCHAR(40)  NOT NULL,
    fusion_id       VARCHAR(40)  NOT NULL,
    nature          VARCHAR(20)  NOT NULL,
    reference_id    VARCHAR(40)  NULL,
    reference_cible VARCHAR(40)  NULL,
    libelle         VARCHAR(100) NULL,
    quantite        INT          NULL,
    stock_source_avant INT       NULL,
    stock_cible_avant  INT       NULL,
    valeur_avant    VARCHAR(100) NULL,
    valeur_apres    VARCHAR(100) NULL,
    PRIMARY KEY (id),
    KEY idx_fusion_ligne (fusion_id),
    CONSTRAINT fk_fusion_ligne FOREIGN KEY (fusion_id) REFERENCES t_fusion_produit (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb3;

-- Reprise des bases d'essai qui ont recu la premiere version de cette branche (V8.6.1, types 15 a 18, jamais livree) :
-- leurs mouvements de fusion (pkey = identifiant de t_fusion_produit) passent au type suivant, du plus haut au plus bas,
-- et le 15 redevient « UG RATTRAPEE » (V9.2.3 l'avait laisse en place par INSERT IGNORE).
UPDATE hmvtproduit SET typeMvt = '19' WHERE typeMvt = '18' AND pkey IN (SELECT id FROM t_fusion_produit)
   AND EXISTS (SELECT 1 FROM typemvtproduit a WHERE a.ID = '15' AND a.description = 'FUSION SORTIE');
UPDATE hmvtproduit SET typeMvt = '18' WHERE typeMvt = '17' AND pkey IN (SELECT id FROM t_fusion_produit)
   AND EXISTS (SELECT 1 FROM typemvtproduit a WHERE a.ID = '15' AND a.description = 'FUSION SORTIE');
UPDATE hmvtproduit SET typeMvt = '17' WHERE typeMvt = '16' AND pkey IN (SELECT id FROM t_fusion_produit)
   AND EXISTS (SELECT 1 FROM typemvtproduit a WHERE a.ID = '15' AND a.description = 'FUSION SORTIE');
UPDATE hmvtproduit SET typeMvt = '16' WHERE typeMvt = '15' AND pkey IN (SELECT id FROM t_fusion_produit)
   AND EXISTS (SELECT 1 FROM typemvtproduit a WHERE a.ID = '15' AND a.description = 'FUSION SORTIE');
UPDATE typemvtproduit SET description = 'UG RATTRAPEE', categorie = 1 WHERE ID = '15' AND description = 'FUSION SORTIE';
