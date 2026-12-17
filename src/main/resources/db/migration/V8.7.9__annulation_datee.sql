-- Demande du 16/12 : « Annuler à la date de la vente ». Annulation d'une vente d'un jour passé, datée du jour de la
-- vente (caisse, recette, mouvements de stock), sans changer l'horloge du serveur. Droit dédié, donné au seul rôle du
-- compte admin (le gérant l'attribue ensuite par la gestion des droits) ; recul maximal paramétrable ; trace.

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_BT_ANNULER_VENTE_DATEE', 'CUSTOMER',
       'Ventes terminées : annuler une vente à la date de la vente', NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_BT_ANNULER_VENTE_DATEE');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT ru.lg_ROLE_ID
          FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_BT_ANNULER_VENTE_DATEE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_ANNULATION_DATEE_RECUL_J', '7',
       'Annulation à la date de la vente : nombre maximal de jours en arrière', 'CUSTOMER', 'enable', NOW(), NOW()
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_ANNULATION_DATEE_RECUL_J');

CREATE TABLE IF NOT EXISTS t_annulation_datee (
    id            VARCHAR(40)  NOT NULL PRIMARY KEY,
    vente_id      VARCHAR(40)  NOT NULL,
    annulation_id VARCHAR(40)  NULL,
    user_id       VARCHAR(40)  NOT NULL,
    dt_saisie     DATETIME     NOT NULL,
    date_effet    DATETIME     NOT NULL,
    motif         VARCHAR(255) NOT NULL,
    KEY idx_annulation_datee_saisie (dt_saisie),
    KEY idx_annulation_datee_vente (vente_id)
);
