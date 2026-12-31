-- Demande du 31/12 : droit « Autorisation generation de facture » et auteur de chaque facture.
-- Le bouton de creation (Factures, Factures provisoires, Gestion carnet depot) n'apparait qu'avec le droit, et le
-- serveur refuse la generation sans lui.

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_GENERATION_FACTURE', 'CUSTOMER', 'Autorisation génération de facture', NULL, NOW(), NULL,
       NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_GENERATION_FACTURE');

-- donne aux roles qui ont deja un des trois menus de creation (personne ne perd la fonction) et au role du compte admin ;
-- l'administrateur le retire ensuite dans la gestion des roles
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT src.lg_ROLE_ID
          FROM t_role_privelege src
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = src.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('P_SM_FACTURE', 'P_SM_PROVI_FACTURE', 'P_SM_RG_DEPOT')
        UNION
        SELECT ru.lg_ROLE_ID
          FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') r
  JOIN t_privilege cible ON cible.str_NAME = 'P_GENERATION_FACTURE'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

ALTER TABLE t_facture ADD COLUMN IF NOT EXISTS genere_par VARCHAR(40) DEFAULT NULL;

-- reprise des anciennes factures depuis le journal (type 15 = generation de facture) : meme numero, ecrit au plus deux
-- minutes autour de la creation, et un seul utilisateur possible ; sinon l'auteur reste vide
DROP TEMPORARY TABLE IF EXISTS tmp_auteur_facture;
CREATE TEMPORARY TABLE tmp_auteur_facture (
    code VARCHAR(40) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
    quand DATETIME NOT NULL,
    auteur VARCHAR(40) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
    KEY (code)
);
INSERT INTO tmp_auteur_facture (code, quand, auteur)
SELECT LEFT(SUBSTRING_INDEX(TRIM(SUBSTRING_INDEX(SUBSTRING_INDEX(e.str_DESCRIPTION, ' période du ', 1), ' : ', -1)), ' ', 1), 40),
       e.dt_CREATED, e.lg_USER_ID
  FROM t_event_log e
 WHERE e.typeLog = 15 AND e.lg_USER_ID IS NOT NULL AND e.dt_CREATED IS NOT NULL
   AND e.str_DESCRIPTION LIKE '%la facture num%';
UPDATE t_facture f
  JOIN (SELECT x.lg_FACTURE_ID, MIN(t.auteur) auteur
          FROM t_facture x
          JOIN tmp_auteur_facture t ON t.code = x.str_CODE_FACTURE
           AND t.quand BETWEEN x.dt_CREATED - INTERVAL 2 MINUTE AND x.dt_CREATED + INTERVAL 2 MINUTE
         GROUP BY x.lg_FACTURE_ID
        HAVING COUNT(DISTINCT t.auteur) = 1) a ON a.lg_FACTURE_ID = f.lg_FACTURE_ID
   SET f.genere_par = a.auteur
 WHERE f.genere_par IS NULL;
DROP TEMPORARY TABLE IF EXISTS tmp_auteur_facture;
