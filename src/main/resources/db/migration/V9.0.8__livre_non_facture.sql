-- Livre non facture (regles du 25/12) : boites livrees et entrees en stock que le grossiste n'a pas facturees.
-- Une ligne par ligne de BL. ht_retire / tva_retiree : ce qui a ete retire du montant du BL a la declaration (0 si le
-- montant saisi etait deja celui de la facture), pour pouvoir le remettre. quantite_entree : ecrite a l'entree en stock
-- (boites recues, UG exclues, au-dela des boites facturees).
-- Rejouable.
CREATE TABLE IF NOT EXISTS t_bl_non_facture (
    id              VARCHAR(40) NOT NULL,
    detail_id       VARCHAR(40) NOT NULL COMMENT 'ligne du BL',
    bl_id           VARCHAR(40) NOT NULL,
    quantite        INT         NOT NULL COMMENT 'boites declarees non facturees',
    quantite_entree INT         NULL     COMMENT 'dont boites entrees en stock ; NULL tant que le BL est ouvert',
    prix_prevu      INT         NOT NULL COMMENT 'prix d''achat de la ligne',
    ht_retire       INT         NOT NULL DEFAULT 0,
    tva_retiree     INT         NOT NULL DEFAULT 0,
    user_id         VARCHAR(40) NOT NULL,
    created_at      DATETIME    NOT NULL,
    updated_at      DATETIME    NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_bl_non_facture_detail (detail_id),
    KEY idx_bl_non_facture_bl (bl_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

-- FACTURE : bl_facture_id = le BL de regularisation (date de la facture, sans ligne de produit).
-- REPRISE : retour_id = le retour fournisseur, valide a valeur nulle (rien n'a ete facture, donc pas d'avoir).
CREATE TABLE IF NOT EXISTS t_bl_non_facture_operation (
    id             VARCHAR(40) NOT NULL,
    ordre          BIGINT      NOT NULL AUTO_INCREMENT COMMENT 'ordre exact des corrections du prix moyen',
    ligne_id       VARCHAR(40) NOT NULL,
    type           VARCHAR(10) NOT NULL COMMENT 'FACTURE ou REPRISE',
    quantite       INT         NOT NULL,
    prix_prevu     INT         NOT NULL,
    prix           INT         NOT NULL DEFAULT 0 COMMENT 'prix facture',
    bl_facture_id  VARCHAR(40) NULL,
    retour_id      VARCHAR(40) NULL,
    valorisees     INT         NOT NULL DEFAULT 0 COMMENT 'boites en stock dont la valeur a ete corrigee',
    pmp_avant      DOUBLE      NULL COMMENT 'prix moyen avant et apres la correction : annulation exacte',
    pmp_apres      DOUBLE      NULL,
    fiche_paf      INT         NULL COMMENT 'fiche avant la correction ; NULL : fiche non touchee',
    fiche_pat      INT         NULL,
    fiche_marque   INT         NULL,
    grossiste_corrige TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'prix du grossiste corrige avec la fiche',
    user_id        VARCHAR(40) NOT NULL,
    created_at     DATETIME    NOT NULL,
    annule_le      DATETIME    NULL,
    annule_par     VARCHAR(40) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_bl_non_facture_op_ordre (ordre),
    KEY idx_bl_non_facture_op_ligne (ligne_id),
    KEY idx_bl_non_facture_op_facture (bl_facture_id),
    KEY idx_bl_non_facture_op_retour (retour_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`,
                         `dt_CREATED`, `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_SM_LIVRE_NON_FACTURE', 'CUSTOMER', 'GESTION DES COMMANDES - Livré non facturé, à régulariser',
       NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_SM_LIVRE_NON_FACTURE');

-- Memes roles que la gestion des entrees (P_SM_BL), et le role du compte admin
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT rp.lg_ROLE_ID FROM t_role_privelege rp
          JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = 'P_SM_BL'
        UNION
        SELECT ru.lg_ROLE_ID FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_SM_LIVRE_NON_FACTURE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Produits livrés mais non facturés : facture reçue ou reprise par le grossiste', NULL,
       'Livré non facturé', 'livrenonfacture', m.lg_MENU_ID, 6, NULL, 'enable', 'P_SM_LIVRE_NON_FACTURE', NOW(), NOW(), ''
  FROM (SELECT lg_MENU_ID FROM t_sous_menu WHERE str_COMPOSANT = 'bonlivraisonmanager' LIMIT 1) m
 WHERE NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'livrenonfacture');
