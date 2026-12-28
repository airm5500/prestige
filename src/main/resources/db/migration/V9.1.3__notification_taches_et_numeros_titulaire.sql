-- Suite du plan du 27/12, points 5 et 10. Rejouable.
-- Point 5 : droit d'afficher les notifications (toasts) des taches en attente. Les roles qui ont deja le menu « Tâches
-- en attente » le recoivent : rien ne change tant qu'on ne le retire pas. Les messages entre collegues ne sont pas concernes.
INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_NOTIFICATION_TACHES', 'CUSTOMER',
       'GESTION DES COMMANDES - Afficher les notifications des tâches en attente', NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_NOTIFICATION_TACHES');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT src.lg_ROLE_ID
          FROM t_role_privelege src
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = src.lg_PRIVILEGE_ID
         WHERE modele.str_NAME = 'P_SM_TACHES_INTERNES') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_NOTIFICATION_TACHES'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

-- Point 10 : numeros WhatsApp du titulaire, separes par « ; » (str_PHONE et str_AUTRESPHONES portent ceux de la pharmacie).
ALTER TABLE t_officine ADD COLUMN IF NOT EXISTS str_PHONES_TITULAIRE VARCHAR(200) NULL;
