-- Retour du 06/12/2026, kits (point 3) : modifier et supprimer un kit existant (meme deja vendu) demande le droit
-- dedie P_KIT_MODIFIER. P_KIT_GERER garde la creation, l'activation et la desactivation.
-- Sans regression : chaque profil qui avait P_KIT_GERER (et pouvait donc deja modifier) recoit P_KIT_MODIFIER.
-- Un kit deja vendu et supprime passe a l'etat SUPPRIME (colonne statut, VARCHAR(10)) : aucun changement de table.
INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), 'P_KIT_MODIFIER', 'CUSTOMER', 'Kits : modifier et supprimer un kit existant', NULL, NOW(),
       NULL, NOW(), NULL, 'enable'
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_KIT_MODIFIER');

UPDATE t_privilege SET str_DESCRIPTION = 'Kits : creer, activer, desactiver'
 WHERE str_NAME = 'P_KIT_GERER' AND str_DESCRIPTION = 'Kits : creer, modifier, desactiver';

INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), g.lg_ROLE_ID, m.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role_privelege g
  JOIN t_privilege pg ON pg.lg_PRIVELEGE_ID = g.lg_PRIVILEGE_ID AND pg.str_NAME = 'P_KIT_GERER'
  JOIN t_privilege m ON m.str_NAME = 'P_KIT_MODIFIER'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = g.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = m.lg_PRIVELEGE_ID)
 GROUP BY g.lg_ROLE_ID, m.lg_PRIVELEGE_ID;
