-- Ticket de caisse certifie RNE (recu normalise electronique, modele B2C de la FNE de la DGI), demande du 22/12.
-- KEY_RNE_TICKET : 0 inactif (par defaut, comportement inchange), 1 actif. Parametre deja present : laisse tel quel.
-- t_rne_vente : une ligne par vente envoyee (ou a envoyer) a la FNE, lue par le ticket, l'annulation et l'ecran
-- « Suivi des tickets RNE ». Les jetons d'acces ne sont jamais stockes ici. Rejouable.

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_RNE_TICKET', '0',
       'Ticket de caisse certifie RNE (FNE B2C) : 0 inactif, 1 actif',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_RNE_TICKET');

CREATE TABLE IF NOT EXISTS t_rne_vente (
    vente_id          VARCHAR(40)  NOT NULL,
    statut            VARCHAR(20)  NOT NULL,
    montant           INT          NOT NULL DEFAULT 0,
    moyen_paiement    VARCHAR(20)  NULL,
    reference         VARCHAR(70)  NULL,
    qr_url            VARCHAR(500) NULL,
    fne_invoice_id    VARCHAR(70)  NULL,
    reponse           MEDIUMTEXT   NULL,
    message           VARCHAR(500) NULL,
    essais            INT          NOT NULL DEFAULT 0,
    avoir_reference   VARCHAR(70)  NULL,
    avoir_qr_url      VARCHAR(500) NULL,
    avoir_message     VARCHAR(500) NULL,
    created_at        DATETIME     NOT NULL,
    updated_at        DATETIME     NOT NULL,
    PRIMARY KEY (vente_id),
    KEY idx_rne_vente_statut (statut, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8;

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_SM_SUIVI_RNE', 'CUSTOMER', 'CENTRE DE SUPPORT - Suivi des tickets RNE (FNE B2C)',
       NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_SM_SUIVI_RNE');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT ru.lg_ROLE_ID
          FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_SM_SUIVI_RNE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Ventes non certifiées RNE (FNE B2C) : en échec, relance et avoirs', NULL, 'Suivi des tickets RNE',
       'suivirne', '20260710', 8, NULL, 'enable', 'P_SM_SUIVI_RNE', NOW(), NOW(), ''
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM t_menu m WHERE m.lg_MENU_ID = '20260710')
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'suivirne');
