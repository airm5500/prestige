-- Plan du 04/12/2026, points 2 et 3 (tickets monnaie). Rejouable. (V8.2.2 est prise par la branche gestion-details.)
--
-- 1. Code de controle du ticket papier : 4 chiffres tires a l'impression qui le remet au client (premiere impression,
--    ou DUPLICATA du menu « Tickets monnaie » avec l'accord d'un responsable, qui remplace l'ancien code). Seule une
--    empreinte salee (PBKDF2, sel propre au ticket) est gardee ; le code n'est jamais ecrit en clair.
--    controle_requis : 1 pour les tickets crees depuis cette migration ; les tickets deja emis restent a 0 et gardent
--    le comportement d'avant (sans code), en attendant une decision.
--    controle_echecs : codes faux depuis le dernier code imprime ; bloque a 5 (DUPLICATA pour un nouveau code).
ALTER TABLE ticket_monnaie
    ADD COLUMN IF NOT EXISTS controle_requis    TINYINT     NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS controle_sel       VARCHAR(44) NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS controle_empreinte VARCHAR(64) NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS controle_echecs    INT         NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS controle_le        DATETIME(3) NULL DEFAULT NULL;
ALTER TABLE ticket_monnaie ALTER COLUMN controle_requis SET DEFAULT 1;

-- Chaque impression dit si elle portait un code (1 : nouveau code imprime ; 0 : duplicata sans code, ou ticket sans
-- code) ; relu par l'historique du ticket. NULL pour les impressions d'avant cette migration.
ALTER TABLE ticket_monnaie_impression ADD COLUMN IF NOT EXISTS avec_code TINYINT NULL DEFAULT NULL;

-- 2. Le DUPLICATA demande l'accord d'un responsable : nouvelle operation tracee dans ticket_monnaie_accord.
ALTER TABLE ticket_monnaie_accord DROP CONSTRAINT IF EXISTS ck_ticket_monnaie_accord_operation;
ALTER TABLE ticket_monnaie_accord ADD CONSTRAINT ck_ticket_monnaie_accord_operation
    CHECK (operation IN ('CREATION', 'REMBOURSEMENT', 'DUPLICATA'));

-- 3. Droits de voir les onglets « Inventaire » et « Accords » (les caissieres ne voient que « Ticket » et « Liste ») :
--    donnes aux roles responsables (pharmacien, administrateurs, et roles qui approuvent, corrigent ou valident
--    l'inventaire des tickets monnaie) et au role du compte admin.
INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), d.nom, 'CUSTOMER', d.libelle, NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM (SELECT 'P_TICKET_MONNAIE_VOIR_INVENTAIRE' nom, 'Ticket monnaie : voir l''inventaire' libelle
        UNION ALL SELECT 'P_TICKET_MONNAIE_VOIR_ACCORDS', 'Ticket monnaie : voir les accords') d
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = d.nom);

INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role r
  JOIN t_privilege cible ON cible.str_NAME IN ('P_TICKET_MONNAIE_VOIR_INVENTAIRE', 'P_TICKET_MONNAIE_VOIR_ACCORDS')
 WHERE (r.str_NAME IN ('Pharmacien', 'Administrateur', 'Super Administrateur', 'SYSTEM_USER')
        OR EXISTS (SELECT 1 FROM t_role_privelege rp
                     JOIN t_privilege resp ON resp.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
                    WHERE rp.lg_ROLE_ID = r.lg_ROLE_ID
                      AND resp.str_NAME IN ('P_TICKET_MONNAIE_APPROUVER', 'P_TICKET_MONNAIE_CORRIGER',
                                            'P_TICKET_MONNAIE_INVENTAIRE')))
   AND NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), x.lg_ROLE_ID, x.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT ru.lg_ROLE_ID, cible.lg_PRIVELEGE_ID
          FROM t_privilege cible
          JOIN t_user u ON u.str_LOGIN = 'admin'
          JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE cible.str_NAME IN ('P_TICKET_MONNAIE_VOIR_INVENTAIRE', 'P_TICKET_MONNAIE_VOIR_ACCORDS')) x
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = x.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = x.lg_PRIVELEGE_ID);
