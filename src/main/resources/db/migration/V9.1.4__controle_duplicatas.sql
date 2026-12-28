-- Suite du plan du 27/12, point 9 : droit de controler les reimpressions de tickets (« Ventes terminées »). Donne aux
-- profils administrateur et pharmacien, pas aux caissiers : c'est leur activite qui est controlee. Rejouable.
INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_CONTROLE_DUPLICATAS', 'CUSTOMER',
       'SERVICE CLIENT - Ventes terminées : contrôler les réimpressions de tickets', NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_CONTROLE_DUPLICATAS');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT src.lg_ROLE_ID
          FROM t_role_privelege src
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = src.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('P_PROFIL_SUPER_ADMIN', 'P_PROFIL_ADMIN', 'P_PROFIL_PHARMACIEN')) r
  JOIN t_privilege cible ON cible.str_NAME = 'P_CONTROLE_DUPLICATAS'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

-- La consultation porte sur une periode : sans cet index, tout l'historique des tickets est lu.
CREATE INDEX IF NOT EXISTS idx_ticket_edition_date ON ticket_edition (created_at);
