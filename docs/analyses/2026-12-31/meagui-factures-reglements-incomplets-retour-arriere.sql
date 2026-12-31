-- =====================================================================
-- meagui : retour arriere de la remise en etat des factures
-- =====================================================================
-- Remet, depuis les tables sauv_frm_*, ce que le script
-- meagui-factures-reglements-incomplets.sql a retire ou modifie.
--
-- Rien n'est remis sur une facture reglee depuis (montant paye > 0 ou
-- statut different de « enable »), ni sur une ligne ou une creance
-- modifiee depuis : le retour arriere ne defait jamais un vrai
-- reglement. Un second passage est sans effet.
--
-- A lancer hors ouverture. Les tables sauv_frm_* sont conservees :
-- la liste des DROP est en fin de fichier, en commentaire.
-- =====================================================================

SET @f4125 := '1682150239015674673';
SET @l4125 := '1682150241494756179';

-- Factures encore dans l'etat laisse par le script.
DROP TEMPORARY TABLE IF EXISTS tmp_frm_libre;
CREATE TEMPORARY TABLE tmp_frm_libre (id VARCHAR(40) NOT NULL PRIMARY KEY) ENGINE = MEMORY;
INSERT INTO tmp_frm_libre (id)
SELECT f.lg_FACTURE_ID
FROM t_facture f
WHERE f.str_STATUT = 'enable' AND COALESCE(f.dbl_MONTANT_PAYE, 0) = 0
  AND (f.lg_FACTURE_ID IN (SELECT s.lg_FACTURE_ID FROM sauv_frm_t_dossier_reglement s)
       OR f.lg_FACTURE_ID IN (SELECT s.lg_FACTURE_ID FROM sauv_frm_t_facture_detail s))
  AND NOT EXISTS (SELECT 1 FROM t_dossier_reglement r
                  WHERE r.lg_FACTURE_ID = f.lg_FACTURE_ID
                    AND NOT EXISTS (SELECT 1 FROM sauv_frm_t_dossier_reglement s
                                    WHERE s.lg_DOSSIER_REGLEMENT_ID = r.lg_DOSSIER_REGLEMENT_ID));

SELECT 'AVANT RETOUR' AS etape,
       (SELECT COUNT(*) FROM tmp_frm_libre) AS factures_remises,
       (SELECT COUNT(DISTINCT s.lg_FACTURE_ID) FROM sauv_frm_t_facture_detail s
        WHERE s.lg_FACTURE_ID NOT IN (SELECT id FROM tmp_frm_libre)) AS factures_laissees_car_reglees;

START TRANSACTION;

-- Facture 4125 : montants d'origine, puis la ligne retiree.
UPDATE t_facture f
JOIN sauv_frm_t_facture s ON s.lg_FACTURE_ID = f.lg_FACTURE_ID
JOIN tmp_frm_libre l ON l.id = f.lg_FACTURE_ID
SET f.dbl_MONTANT_CMDE    = s.dbl_MONTANT_CMDE,
    f.dbl_MONTANT_RESTANT = s.dbl_MONTANT_RESTANT,
    f.dbl_MONTANT_Brut    = s.dbl_MONTANT_Brut,
    f.dbl_MONTANT_REMISE  = s.dbl_MONTANT_REMISE,
    f.montantVente        = s.montantVente,
    f.montantTvaVente     = s.montantTvaVente,
    f.montantRemiseVente  = s.montantRemiseVente,
    f.int_NB_DOSSIER      = s.int_NB_DOSSIER
WHERE NOT EXISTS (SELECT 1 FROM t_facture_detail d WHERE d.lg_FACTURE_DETAIL_ID = @l4125);

INSERT INTO t_facture_detail
SELECT s.* FROM sauv_frm_t_facture_detail s
JOIN tmp_frm_libre l ON l.id = s.lg_FACTURE_ID
WHERE NOT EXISTS (SELECT 1 FROM t_facture_detail d WHERE d.lg_FACTURE_DETAIL_ID = s.lg_FACTURE_DETAIL_ID);

-- Lignes de facture : etat d'avant, si elles n'ont pas bouge depuis.
UPDATE t_facture_detail d
JOIN sauv_frm_t_facture_detail s ON s.lg_FACTURE_DETAIL_ID = d.lg_FACTURE_DETAIL_ID
JOIN tmp_frm_libre l ON l.id = d.lg_FACTURE_ID
SET d.str_STATUT = s.str_STATUT,
    d.dbl_MONTANT_PAYE = s.dbl_MONTANT_PAYE,
    d.dbl_MONTANT_RESTANT = s.dbl_MONTANT_RESTANT
WHERE d.str_STATUT = 'enable' AND COALESCE(d.dbl_MONTANT_PAYE, 0) = 0;

-- Creances : valeurs d'avant, si elles portent encore les valeurs posees
-- (une creance reglee depuis a change de reste et de statut : elle est laissee).
UPDATE t_preenregistrement_compte_client_tiers_payent p
JOIN sauv_frm_creance s ON s.id = p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID
SET p.int_PRICE_RESTE = s.reste_avant,
    p.str_STATUT_FACTURE = s.statut_avant
WHERE p.int_PRICE_RESTE <=> s.reste_pose
  AND p.str_STATUT_FACTURE <=> s.statut_pose;

-- Dossiers de reglement : les parents d'abord.
INSERT INTO t_dossier_reglement
SELECT s.* FROM sauv_frm_t_dossier_reglement s
JOIN tmp_frm_libre l ON l.id = s.lg_FACTURE_ID
WHERE NOT EXISTS (SELECT 1 FROM t_dossier_reglement r WHERE r.lg_DOSSIER_REGLEMENT_ID = s.lg_DOSSIER_REGLEMENT_ID);

INSERT INTO t_dossier_reglement_detail
SELECT s.* FROM sauv_frm_t_dossier_reglement_detail s
WHERE EXISTS (SELECT 1 FROM t_dossier_reglement r WHERE r.lg_DOSSIER_REGLEMENT_ID = s.lg_DOSSIER_REGLEMENT_ID)
  AND NOT EXISTS (SELECT 1 FROM t_dossier_reglement_detail x
                  WHERE x.lg_DOSSIER_REGLEMENT_DETAIL_ID = s.lg_DOSSIER_REGLEMENT_DETAIL_ID);

INSERT INTO t_reglement
SELECT s.* FROM sauv_frm_t_reglement s
WHERE EXISTS (SELECT 1 FROM t_dossier_reglement r WHERE r.lg_DOSSIER_REGLEMENT_ID = s.str_REF_RESSOURCE)
  AND NOT EXISTS (SELECT 1 FROM t_reglement g WHERE g.lg_REGLEMENT_ID = s.lg_REGLEMENT_ID);

COMMIT;

SELECT 'APRES RETOUR' AS etape,
       (SELECT COUNT(*) FROM t_dossier_reglement r JOIN sauv_frm_t_dossier_reglement s
          ON s.lg_DOSSIER_REGLEMENT_ID = r.lg_DOSSIER_REGLEMENT_ID) AS dossiers_remis,
       (SELECT COUNT(*) FROM t_facture_detail d JOIN sauv_frm_t_facture_detail s
          ON s.lg_FACTURE_DETAIL_ID = d.lg_FACTURE_DETAIL_ID
        WHERE d.str_STATUT = s.str_STATUT AND d.dbl_MONTANT_RESTANT = s.dbl_MONTANT_RESTANT) AS lignes_remises,
       (SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent p JOIN sauv_frm_creance s
          ON s.id = p.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID
        WHERE p.int_PRICE_RESTE <=> s.reste_avant AND p.str_STATUT_FACTURE <=> s.statut_avant) AS creances_remises,
       (SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE int_PRICE_RESTE IS NULL) AS restes_vides;

DROP TEMPORARY TABLE IF EXISTS tmp_frm_libre;

-- Quand tout est controle et que le retour arriere n'est plus utile :
-- DROP TABLE IF EXISTS sauv_frm_t_dossier_reglement;
-- DROP TABLE IF EXISTS sauv_frm_t_dossier_reglement_detail;
-- DROP TABLE IF EXISTS sauv_frm_t_reglement;
-- DROP TABLE IF EXISTS sauv_frm_t_facture_detail;
-- DROP TABLE IF EXISTS sauv_frm_t_facture;
-- DROP TABLE IF EXISTS sauv_frm_creance;
