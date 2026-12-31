-- =====================================================================
-- meagui : remise en etat des factures dont le reglement s'est arrete
--          a mi-chemin (14/11/2026 et 21/12/2026)
-- =====================================================================
-- Contexte : le reglement de groupe plante sur une creance dont le
-- « reste a payer » (int_PRICE_RESTE) est vide. L'erreur est avalee :
-- le dossier de reglement et quelques lignes « payees » restent en
-- base, sans ecriture de caisse, et la facture n'est pas mise a jour.
-- Le reste vide vient d'une vente modifiee apres sa cloture (changement
-- de tiers payant) : la creance recreee n'a pas de reste.
--
-- Factures traitees (17 factures du groupe CMU) :
--   CMU CNAM-OGI     : 4089 4136 4174 4186 4249 4292
--   CMU CNAM-MUGEFCI : 4135 4173 4187 4247 4291
--   CMU CNAM OGD     : 4185 4248 4293
--   CMU ALPH NUM     : 4188 4246 4290
-- et la facture 4125 (MUGEFCI, hors groupe), cas different : voir 5.
--
-- La facture 4175 (CMU CNAM OGD) n'est PAS traitee : son reglement du
-- 21/12 est complet (38 814 encaisses sur 45 450, ecriture de caisse
-- presente). Elle reste « en cours » pour les 6 636 non regles.
--
-- Ce script ne marque AUCUNE facture comme payee et n'ecrit rien en
-- caisse. Il remet les factures dans leur etat d'avant les essais,
-- pour que les reglements soient refaits a l'ecran :
--   1. controle la situation ;
--   2. sauvegarde chaque ligne touchee dans des tables sauv_frm_* ;
--   3. remet les lignes de facture et les creances « payees » a tort
--      dans leur etat non regle ;
--   4. retire les dossiers de reglement sans ecriture de caisse ;
--   5. renseigne tous les restes vides de la base ;
--   6. facture 4125 : retire la ligne dont la creance n'existe plus
--      (2 877 F, vente passee a CMU CNAM-OGI et refacturee sur la 4136)
--      et baisse le montant de la facture d'autant ;
--   7. controle le resultat.
--
-- Une facture reglee entre-temps (montant paye > 0 ou ecriture de
-- caisse) est laissee telle quelle. Un second passage est sans effet.
-- Le retour arriere est dans
-- meagui-factures-reglements-incomplets-retour-arriere.sql.
--
-- A lancer hors ouverture, apres une sauvegarde complete de la base.
-- Demande MariaDB 10.2 ou plus.
-- =====================================================================

-- Mettre 0 pour ne pas toucher a la facture 4125 (elle restera bloquee).
SET @corriger_4125 := 1;

SET @f4125   := '1682150239015674673';
SET @l4125   := '1682150241494756179';                      -- ligne sans creance
SET @c4125   := '5b25b9ea-a40c-40e6-97b8-2795cb99c2d7';     -- creance disparue
SET @v4125   := '898562ea-98be-49d0-81af-c88a0d7b5478';     -- vente d'origine

-- ---------------------------------------------------------------------
-- 1. Factures attendues
-- ---------------------------------------------------------------------
DROP TEMPORARY TABLE IF EXISTS tmp_frm_attendue;
CREATE TEMPORARY TABLE tmp_frm_attendue (id VARCHAR(40) NOT NULL PRIMARY KEY, code VARCHAR(20) NOT NULL) ENGINE = MEMORY;
INSERT INTO tmp_frm_attendue (id, code) VALUES
 ('16721324165112427961','4089'), ('16868113431750392002','4136'), ('16931724172725695245','4174'),
 ('16101120404451039775','4186'), ('16113912398242681503','4249'), ('16127810276093325188','4292'),
 ('1686811337197072367','4135'),  ('1693172413712944534','4173'),  ('16101120404526277995','4187'),
 ('16113912399072343505','4247'), ('16127810273133658803','4291'),
 ('16101120404431289183','4185'), ('16113912395434308495','4248'), ('16127810291508635871','4293'),
 ('16101120404566266947','4188'), ('16113912388712512810','4246'), ('16127810268285189133','4290');

-- Garde-fou : les 17 identifiants portent bien les numeros attendus.
SELECT IF(COUNT(*) = 17, 'OK : 17 factures du groupe trouvees',
          'ARRET : factures inattendues, ne pas continuer') AS controle_factures
FROM tmp_frm_attendue a
JOIN t_facture f ON f.lg_FACTURE_ID = a.id AND f.str_CODE_FACTURE = a.code;

-- Factures a remettre en etat : rien de paye, aucune ecriture de caisse.
DROP TEMPORARY TABLE IF EXISTS tmp_frm_facture;
CREATE TEMPORARY TABLE tmp_frm_facture (id VARCHAR(40) NOT NULL PRIMARY KEY) ENGINE = MEMORY;
INSERT INTO tmp_frm_facture (id)
SELECT f.lg_FACTURE_ID
FROM tmp_frm_attendue a
JOIN t_facture f ON f.lg_FACTURE_ID = a.id AND f.str_CODE_FACTURE = a.code
WHERE f.str_STATUT = 'enable'
  AND COALESCE(f.dbl_MONTANT_PAYE, 0) = 0
  AND NOT EXISTS (SELECT 1 FROM t_dossier_reglement r
                  WHERE r.lg_FACTURE_ID = f.lg_FACTURE_ID
                    AND (EXISTS (SELECT 1 FROM mvttransaction m WHERE m.pkey = r.lg_DOSSIER_REGLEMENT_ID)
                      OR EXISTS (SELECT 1 FROM t_mvt_caisse c WHERE c.str_NUM_PIECE_COMPTABLE = r.lg_DOSSIER_REGLEMENT_ID)));

-- Dossiers de reglement incomplets de ces factures.
DROP TEMPORARY TABLE IF EXISTS tmp_frm_dossier;
CREATE TEMPORARY TABLE tmp_frm_dossier (id VARCHAR(40) NOT NULL PRIMARY KEY) ENGINE = MEMORY;
INSERT INTO tmp_frm_dossier (id)
SELECT r.lg_DOSSIER_REGLEMENT_ID
FROM t_dossier_reglement r
JOIN tmp_frm_facture f ON f.id = r.lg_FACTURE_ID;

-- Reglements attaches a ces dossiers, sauf ceux qu'une caisse ou une vente utilise.
DROP TEMPORARY TABLE IF EXISTS tmp_frm_reglement;
CREATE TEMPORARY TABLE tmp_frm_reglement (id VARCHAR(40) NOT NULL PRIMARY KEY) ENGINE = MEMORY;
INSERT INTO tmp_frm_reglement (id)
SELECT g.lg_REGLEMENT_ID
FROM t_reglement g
JOIN tmp_frm_dossier d ON d.id = g.str_REF_RESSOURCE
WHERE NOT EXISTS (SELECT 1 FROM t_cash_transaction ct WHERE ct.lg_REGLEMENT_ID = g.lg_REGLEMENT_ID)
  AND NOT EXISTS (SELECT 1 FROM t_preenregistrement p WHERE p.lg_REGLEMENT_ID = g.lg_REGLEMENT_ID);

-- Lignes de facture marquees payees a tort.
DROP TEMPORARY TABLE IF EXISTS tmp_frm_ligne;
CREATE TEMPORARY TABLE tmp_frm_ligne (id VARCHAR(40) NOT NULL PRIMARY KEY) ENGINE = MEMORY;
INSERT INTO tmp_frm_ligne (id)
SELECT d.lg_FACTURE_DETAIL_ID
FROM t_facture_detail d
JOIN tmp_frm_facture f ON f.id = d.lg_FACTURE_ID
WHERE d.str_STATUT <> 'enable'
   OR COALESCE(d.dbl_MONTANT_PAYE, 0) <> 0
   OR COALESCE(d.dbl_MONTANT_RESTANT, -1) <> d.dbl_MONTANT;

-- Creances a corriger, avec la valeur a poser.
DROP TEMPORARY TABLE IF EXISTS tmp_frm_creance;
CREATE TEMPORARY TABLE tmp_frm_creance (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  reste_pose INT NULL,
  statut_pose VARCHAR(40) NULL
) ENGINE = MEMORY;
-- a) creances des lignes payees a tort : de nouveau a regler en entier ;
INSERT IGNORE INTO tmp_frm_creance (id, reste_pose, statut_pose)
SELECT p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID, p.int_PRICE, 'charged'
FROM tmp_frm_ligne l
JOIN t_facture_detail d ON d.lg_FACTURE_DETAIL_ID = l.id
JOIN t_preenregistrement_compte_client_tiers_payent p ON p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = d.str_REF;
-- b) tous les autres restes vides : le reste de la ligne de facture si la creance
--    est facturee, sinon 0 si elle est payee, sinon son montant.
INSERT IGNORE INTO tmp_frm_creance (id, reste_pose, statut_pose)
SELECT p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID,
       COALESCE((SELECT MIN(d.dbl_MONTANT_RESTANT) FROM t_facture_detail d
                 WHERE d.str_REF = p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID),
                IF(p.str_STATUT_FACTURE = 'paid', 0, p.int_PRICE)),
       p.str_STATUT_FACTURE
FROM t_preenregistrement_compte_client_tiers_payent p
WHERE p.int_PRICE_RESTE IS NULL;

-- Facture 4125 : la ligne n'est retiree que si sa creance a bien disparu, si la
-- vente est refacturee ailleurs pour le meme montant et si rien n'est paye.
SET @ligne_4125 := (
  SELECT COUNT(*)
  FROM t_facture_detail d
  JOIN t_facture f ON f.lg_FACTURE_ID = d.lg_FACTURE_ID
  WHERE @corriger_4125 = 1
    AND d.lg_FACTURE_DETAIL_ID = @l4125 AND d.lg_FACTURE_ID = @f4125 AND d.str_REF = @c4125
    AND f.str_CODE_FACTURE = '4125' AND f.str_STATUT = 'enable' AND COALESCE(f.dbl_MONTANT_PAYE, 0) = 0
    AND NOT EXISTS (SELECT 1 FROM t_preenregistrement_compte_client_tiers_payent p
                    WHERE p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = d.str_REF)
    AND EXISTS (SELECT 1 FROM t_preenregistrement_compte_client_tiers_payent p2
                JOIN t_facture_detail d2 ON d2.str_REF = p2.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID
                WHERE p2.lg_PREENREGISTREMENT_ID = @v4125 AND p2.int_PRICE = d.dbl_MONTANT
                  AND d2.lg_FACTURE_ID <> @f4125));

SELECT 'AVANT' AS etape,
       (SELECT COUNT(*) FROM tmp_frm_facture)   AS factures_a_remettre,
       (SELECT COUNT(*) FROM tmp_frm_dossier)   AS dossiers_incomplets,
       (SELECT COUNT(*) FROM tmp_frm_reglement) AS reglements_a_retirer,
       (SELECT COUNT(*) FROM tmp_frm_ligne)     AS lignes_payees_a_tort,
       (SELECT COUNT(*) FROM tmp_frm_creance)   AS creances_a_corriger,
       (SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE int_PRICE_RESTE IS NULL) AS restes_vides,
       @ligne_4125 AS ligne_4125_a_retirer;

-- ---------------------------------------------------------------------
-- 2. Sauvegardes (conservees apres le script)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sauv_frm_t_dossier_reglement AS SELECT * FROM t_dossier_reglement WHERE 1 = 0;
CREATE TABLE IF NOT EXISTS sauv_frm_t_dossier_reglement_detail AS SELECT * FROM t_dossier_reglement_detail WHERE 1 = 0;
CREATE TABLE IF NOT EXISTS sauv_frm_t_reglement AS SELECT * FROM t_reglement WHERE 1 = 0;
CREATE TABLE IF NOT EXISTS sauv_frm_t_facture_detail AS SELECT * FROM t_facture_detail WHERE 1 = 0;
CREATE TABLE IF NOT EXISTS sauv_frm_t_facture AS SELECT * FROM t_facture WHERE 1 = 0;
CREATE TABLE IF NOT EXISTS sauv_frm_creance (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  reste_avant INT NULL,
  statut_avant VARCHAR(40) NULL,
  reste_pose INT NULL,
  statut_pose VARCHAR(40) NULL,
  dt_sauvegarde DATETIME NOT NULL
);

INSERT INTO sauv_frm_t_dossier_reglement
SELECT r.* FROM t_dossier_reglement r JOIN tmp_frm_dossier d ON d.id = r.lg_DOSSIER_REGLEMENT_ID
WHERE NOT EXISTS (SELECT 1 FROM sauv_frm_t_dossier_reglement s WHERE s.lg_DOSSIER_REGLEMENT_ID = r.lg_DOSSIER_REGLEMENT_ID);

INSERT INTO sauv_frm_t_dossier_reglement_detail
SELECT x.* FROM t_dossier_reglement_detail x JOIN tmp_frm_dossier d ON d.id = x.lg_DOSSIER_REGLEMENT_ID
WHERE NOT EXISTS (SELECT 1 FROM sauv_frm_t_dossier_reglement_detail s
                  WHERE s.lg_DOSSIER_REGLEMENT_DETAIL_ID = x.lg_DOSSIER_REGLEMENT_DETAIL_ID);

INSERT INTO sauv_frm_t_reglement
SELECT g.* FROM t_reglement g JOIN tmp_frm_reglement t ON t.id = g.lg_REGLEMENT_ID
WHERE NOT EXISTS (SELECT 1 FROM sauv_frm_t_reglement s WHERE s.lg_REGLEMENT_ID = g.lg_REGLEMENT_ID);

INSERT INTO sauv_frm_t_facture_detail
SELECT d.* FROM t_facture_detail d JOIN tmp_frm_ligne l ON l.id = d.lg_FACTURE_DETAIL_ID
WHERE NOT EXISTS (SELECT 1 FROM sauv_frm_t_facture_detail s WHERE s.lg_FACTURE_DETAIL_ID = d.lg_FACTURE_DETAIL_ID);

INSERT INTO sauv_frm_t_facture_detail
SELECT d.* FROM t_facture_detail d
WHERE @ligne_4125 = 1 AND d.lg_FACTURE_DETAIL_ID = @l4125
  AND NOT EXISTS (SELECT 1 FROM sauv_frm_t_facture_detail s WHERE s.lg_FACTURE_DETAIL_ID = d.lg_FACTURE_DETAIL_ID);

INSERT INTO sauv_frm_t_facture
SELECT f.* FROM t_facture f
WHERE @ligne_4125 = 1 AND f.lg_FACTURE_ID = @f4125
  AND NOT EXISTS (SELECT 1 FROM sauv_frm_t_facture s WHERE s.lg_FACTURE_ID = f.lg_FACTURE_ID);

INSERT INTO sauv_frm_creance (id, reste_avant, statut_avant, reste_pose, statut_pose, dt_sauvegarde)
SELECT p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID, p.int_PRICE_RESTE, p.str_STATUT_FACTURE,
       t.reste_pose, t.statut_pose, NOW()
FROM t_preenregistrement_compte_client_tiers_payent p
JOIN tmp_frm_creance t ON t.id = p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID
WHERE NOT EXISTS (SELECT 1 FROM sauv_frm_creance s WHERE s.id = p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID);

-- ---------------------------------------------------------------------
-- 3 a 6. Corrections
-- ---------------------------------------------------------------------
START TRANSACTION;

-- 3. Lignes de facture payees a tort : de nouveau a regler en entier.
UPDATE t_facture_detail d
JOIN tmp_frm_ligne l ON l.id = d.lg_FACTURE_DETAIL_ID
SET d.str_STATUT = 'enable',
    d.dbl_MONTANT_PAYE = 0,
    d.dbl_MONTANT_RESTANT = d.dbl_MONTANT;

-- 3 et 5. Creances : statut de facturation et reste a payer.
UPDATE t_preenregistrement_compte_client_tiers_payent p
JOIN tmp_frm_creance t ON t.id = p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID
SET p.int_PRICE_RESTE = t.reste_pose,
    p.str_STATUT_FACTURE = t.statut_pose;

-- 4. Dossiers de reglement incomplets : details, reglements, dossiers.
DELETE x FROM t_dossier_reglement_detail x
JOIN tmp_frm_dossier d ON d.id = x.lg_DOSSIER_REGLEMENT_ID;

DELETE g FROM t_reglement g
JOIN tmp_frm_reglement t ON t.id = g.lg_REGLEMENT_ID;

DELETE r FROM t_dossier_reglement r
JOIN tmp_frm_dossier d ON d.id = r.lg_DOSSIER_REGLEMENT_ID;

-- 6. Facture 4125 : la ligne sans creance sort de la facture.
--    Le reste a payer de la facture est recalcule par le declencheur.
UPDATE t_facture f
JOIN t_facture_detail d ON d.lg_FACTURE_DETAIL_ID = @l4125 AND d.lg_FACTURE_ID = f.lg_FACTURE_ID
SET f.dbl_MONTANT_CMDE    = f.dbl_MONTANT_CMDE - d.dbl_MONTANT,
    f.dbl_MONTANT_RESTANT = f.dbl_MONTANT_RESTANT - d.dbl_MONTANT,
    f.dbl_MONTANT_Brut    = f.dbl_MONTANT_Brut - COALESCE(d.dbl_MONTANT_Brut, 0),
    f.dbl_MONTANT_REMISE  = f.dbl_MONTANT_REMISE - COALESCE(d.dbl_MONTANT_REMISE, 0),
    f.montantVente        = f.montantVente - COALESCE(d.montantVente, 0),
    f.montantTvaVente     = f.montantTvaVente - COALESCE(d.montantTvaVente, 0),
    f.montantRemiseVente  = f.montantRemiseVente - COALESCE(d.montantRemiseVente, 0),
    f.int_NB_DOSSIER      = f.int_NB_DOSSIER - 1
WHERE @ligne_4125 = 1 AND f.lg_FACTURE_ID = @f4125;

DELETE FROM t_facture_detail
WHERE @ligne_4125 = 1 AND lg_FACTURE_DETAIL_ID = @l4125 AND lg_FACTURE_ID = @f4125;

COMMIT;

-- ---------------------------------------------------------------------
-- 7. Controles
-- ---------------------------------------------------------------------
-- Par facture : tout doit etre a regler, sans dossier, sans reste vide.
SELECT f.str_CODE_FACTURE AS facture, tp.str_NAME AS tiers_payant, f.str_STATUT AS statut,
       f.dbl_MONTANT_CMDE AS montant, f.dbl_MONTANT_RESTANT AS reste,
       (SELECT COUNT(*) FROM t_facture_detail d WHERE d.lg_FACTURE_ID = f.lg_FACTURE_ID) AS lignes,
       (SELECT COUNT(*) FROM t_facture_detail d WHERE d.lg_FACTURE_ID = f.lg_FACTURE_ID AND d.str_STATUT = 'paid') AS lignes_payees,
       (SELECT SUM(d.dbl_MONTANT_RESTANT) FROM t_facture_detail d WHERE d.lg_FACTURE_ID = f.lg_FACTURE_ID) AS reste_des_lignes,
       (SELECT COUNT(*) FROM t_dossier_reglement r WHERE r.lg_FACTURE_ID = f.lg_FACTURE_ID) AS dossiers,
       (SELECT COUNT(*) FROM t_facture_detail d
        LEFT JOIN t_preenregistrement_compte_client_tiers_payent p
               ON p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = d.str_REF
        WHERE d.lg_FACTURE_ID = f.lg_FACTURE_ID
          AND (p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IS NULL
               OR p.int_PRICE_RESTE IS NULL
               OR p.int_PRICE_RESTE <> d.dbl_MONTANT_RESTANT
               OR p.str_STATUT_FACTURE <> 'charged')) AS lignes_bloquantes
FROM t_facture f
JOIN t_tiers_payant tp ON tp.lg_TIERS_PAYANT_ID = f.str_CUSTOMER
WHERE f.lg_FACTURE_ID = @f4125 OR f.lg_FACTURE_ID IN (SELECT id FROM tmp_frm_attendue)
ORDER BY tp.str_NAME, f.str_CODE_FACTURE;

SELECT 'APRES' AS etape,
       (SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE int_PRICE_RESTE IS NULL) AS restes_vides,
       (SELECT COUNT(*) FROM t_dossier_reglement r JOIN tmp_frm_attendue a ON a.id = r.lg_FACTURE_ID
        WHERE NOT EXISTS (SELECT 1 FROM mvttransaction m WHERE m.pkey = r.lg_DOSSIER_REGLEMENT_ID)) AS dossiers_sans_caisse,
       (SELECT COUNT(*) FROM sauv_frm_t_dossier_reglement)        AS sauv_dossiers,
       (SELECT COUNT(*) FROM sauv_frm_t_dossier_reglement_detail) AS sauv_details,
       (SELECT COUNT(*) FROM sauv_frm_t_reglement)                AS sauv_reglements,
       (SELECT COUNT(*) FROM sauv_frm_t_facture_detail)           AS sauv_lignes,
       (SELECT COUNT(*) FROM sauv_frm_creance)                    AS sauv_creances;

-- Lignes de facture dont la creance n'existe plus, sur des factures non soldees
-- (hors perimetre de ce script : a regarder au cas par cas).
SELECT f.str_CODE_FACTURE AS facture, DATE(f.dt_CREATED) AS creee_le, d.dbl_MONTANT AS montant_ligne,
       f.dbl_MONTANT_RESTANT AS reste_facture
FROM t_facture_detail d
JOIN t_facture f ON f.lg_FACTURE_ID = d.lg_FACTURE_ID
WHERE f.str_STATUT <> 'paid'
  AND NOT EXISTS (SELECT 1 FROM t_preenregistrement_compte_client_tiers_payent p
                  WHERE p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = d.str_REF);

DROP TEMPORARY TABLE IF EXISTS tmp_frm_attendue;
DROP TEMPORARY TABLE IF EXISTS tmp_frm_facture;
DROP TEMPORARY TABLE IF EXISTS tmp_frm_dossier;
DROP TEMPORARY TABLE IF EXISTS tmp_frm_reglement;
DROP TEMPORARY TABLE IF EXISTS tmp_frm_ligne;
DROP TEMPORARY TABLE IF EXISTS tmp_frm_creance;
