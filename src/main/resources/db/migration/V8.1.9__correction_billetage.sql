-- Plan du 03/12/2026, point 20 : correction du billetage apres la cloture de la caisse.
--
-- Le billetage courant reste dans t_billetage / t_billetage_details (tous les ecrans, relevés et analyses le lisent :
-- l'ecart y est donc recalcule partout). Chaque correction garde ici une trace complete : qui, quand, commentaire,
-- billetage avant et apres (coupure par coupure), attendu et ecart avant / apres. Au plus 3 corrections par caisse
-- (numero 1 a 3, unique par caisse : deux envois simultanes ne peuvent pas creer deux fois la meme).
-- La recette, les mouvements de caisse et le ticket Z ne sont pas touches.
CREATE TABLE IF NOT EXISTS billetage_correction (
    id               VARCHAR(40)  NOT NULL,
    ld_caisse_id     VARCHAR(40)  NOT NULL,
    numero           TINYINT      NOT NULL,
    user_id          VARCHAR(40)  NOT NULL,
    created_at       DATETIME     NOT NULL,
    commentaire      VARCHAR(500) NOT NULL,
    dix_mille_avant  INT NOT NULL, cinq_mille_avant INT NOT NULL, deux_mille_avant INT NOT NULL,
    mille_avant      INT NOT NULL, cinq_cent_avant  INT NOT NULL, autre_avant      INT NOT NULL,
    total_avant      INT NOT NULL,
    dix_mille_apres  INT NOT NULL, cinq_mille_apres INT NOT NULL, deux_mille_apres INT NOT NULL,
    mille_apres      INT NOT NULL, cinq_cent_apres  INT NOT NULL, autre_apres      INT NOT NULL,
    total_apres      INT NOT NULL,
    attendu          INT NOT NULL,
    ecart_avant      INT NOT NULL,
    ecart_apres      INT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_billetage_correction_numero (ld_caisse_id, numero),
    KEY ix_billetage_correction_user (user_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb3 COLLATE = utf8mb3_general_ci;

-- Droit dedie. A l'installation, seuls les profils super administrateur le recoivent ; il s'accorde ensuite par les
-- profils, comme les autres droits de caisse (P_BT_ANNULER_CLOTURE_CAISSE).
INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), 'P_BT_CORRIGER_BILLETAGE', 'CUSTOMER', 'Corriger le billetage d''une caisse clôturée', NULL,
       NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_BT_CORRIGER_BILLETAGE');
INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), sa.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role_privelege sa
  JOIN t_privilege marque ON marque.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID AND marque.str_NAME = 'P_PROFIL_SUPER_ADMIN'
  JOIN t_privilege p ON p.str_NAME = 'P_BT_CORRIGER_BILLETAGE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = sa.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);
