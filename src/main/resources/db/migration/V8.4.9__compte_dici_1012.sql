-- Demande du 10/12 : compte super administrateur dici, sur toute base (script de l'utilisateur).
-- Mot de passe provisoire : b_CHANGE_PASSWORD = 1, la page de connexion impose de le changer a la premiere
-- connexion (rest.AccountResource, rest.service.impl.MotDePasseProvisoire). Rejouable : le compte et son role ne
-- sont crees que s'ils manquent ; un compte dici existant (mot de passe deja change) n'est jamais modifie.
INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED,
                    str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID, str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD)
SELECT '90000000000000000010', a.lg_EMPLACEMENT_ID, 'dici', a.str_TYPE, MD5('dcph1995'), NOW(), NOW(),
       'DICI', 'DICI', a.lg_Language_ID, a.lg_SKIN_ID, 'enable', 'Super administrateur', 1
FROM t_user a
WHERE a.str_LOGIN = 'admin'
  AND NOT EXISTS (SELECT 1 FROM t_user u WHERE u.lg_USER_ID = '90000000000000000010' OR u.str_LOGIN = 'dici')
LIMIT 1;

INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED)
SELECT 'DICI-ROLES', r.lg_ROLE_ID, '90000000000000000010', NOW(), NOW()
FROM t_role r
WHERE r.str_NAME LIKE 'Super Administrateur%' AND r.str_STATUT = 'enable'
  -- retour Codex du 10/12 : seulement si l'identifiant reserve est bien le compte dici (jamais un autre compte)
  AND EXISTS (SELECT 1 FROM t_user u WHERE u.lg_USER_ID = '90000000000000000010' AND u.str_LOGIN = 'dici')
  AND NOT EXISTS (SELECT 1 FROM t_role_user ru WHERE ru.lg_USER_ROLE_ID = 'DICI-ROLES' OR ru.lg_USER_ID = '90000000000000000010')
ORDER BY r.lg_ROLE_ID
LIMIT 1;
