-- =====================================================================
-- moaye : retour arriere du retrait des ventes « HISTORIQUE CA »
-- =====================================================================
-- Remet, depuis les tables sauv_hca_*, tout ce que le script
-- moaye-retrait-historique-ca.sql a retire ou modifie.
-- Un second passage est sans effet.
-- A lancer sur la meme version que le retrait, ou apres une mise a jour
-- controlee : verifie en 8.6.2 (essai complet) et en 9.0.3 (structure
-- comparee, une seule table changee : t_ajustement).
-- A lancer hors ouverture. Les tables sauv_hca_* sont conservees :
-- la liste des DROP est en fin de fichier, en commentaire.
-- =====================================================================

SET @produit := '16121412471088065411';

-- Le solde du tiers payant n'est remis que si les ventes sont absentes.
SET @a_remettre := (SELECT COUNT(*) FROM sauv_hca_t_preenregistrement s
                    WHERE NOT EXISTS (SELECT 1 FROM t_preenregistrement p
                                      WHERE p.lg_PREENREGISTREMENT_ID = s.lg_PREENREGISTREMENT_ID));
SELECT 'AVANT RETOUR' AS etape, @a_remettre AS ventes_a_remettre;

START TRANSACTION;

UPDATE t_tiers_payant tp
JOIN sauv_hca_t_tiers_payant s ON s.lg_TIERS_PAYANT_ID = tp.lg_TIERS_PAYANT_ID
SET tp.account = tp.account + s.montant_retire
WHERE @a_remettre > 0;

-- Fiche et stock.
UPDATE t_famille f JOIN sauv_hca_t_famille s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID
SET f.str_STATUT = s.str_STATUT
WHERE f.str_STATUT <> s.str_STATUT;
UPDATE t_famille_stock f JOIN sauv_hca_t_famille_stock s ON s.lg_FAMILLE_STOCK_ID = f.lg_FAMILLE_STOCK_ID
SET f.int_NUMBER = s.int_NUMBER, f.int_NUMBER_AVAILABLE = s.int_NUMBER_AVAILABLE
WHERE f.int_NUMBER <> s.int_NUMBER OR f.int_NUMBER_AVAILABLE <> s.int_NUMBER_AVAILABLE;

-- Ventes : les parents d'abord.
INSERT INTO t_reglement SELECT s.* FROM sauv_hca_t_reglement s
WHERE NOT EXISTS (SELECT 1 FROM t_reglement r WHERE r.lg_REGLEMENT_ID = s.lg_REGLEMENT_ID);
INSERT INTO t_preenregistrement SELECT s.* FROM sauv_hca_t_preenregistrement s
WHERE NOT EXISTS (SELECT 1 FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = s.lg_PREENREGISTREMENT_ID);
INSERT INTO t_preenregistrement_detail SELECT s.* FROM sauv_hca_t_preenregistrement_detail s
WHERE NOT EXISTS (SELECT 1 FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_DETAIL_ID = s.lg_PREENREGISTREMENT_DETAIL_ID);
INSERT INTO t_preenregistrement_compte_client_tiers_payent SELECT s.* FROM sauv_hca_tp_vente s
WHERE NOT EXISTS (SELECT 1 FROM t_preenregistrement_compte_client_tiers_payent t
                  WHERE t.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = s.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID);
INSERT INTO mvttransaction SELECT s.* FROM sauv_hca_mvttransaction s
WHERE NOT EXISTS (SELECT 1 FROM mvttransaction m WHERE m.uuid = s.uuid);
INSERT INTO vente_reglement SELECT s.* FROM sauv_hca_vente_reglement s
WHERE NOT EXISTS (SELECT 1 FROM vente_reglement r WHERE r.id = s.id);
INSERT INTO t_recettes SELECT s.* FROM sauv_hca_t_recettes s
WHERE NOT EXISTS (SELECT 1 FROM t_recettes r WHERE r.ID_RECETTE = s.ID_RECETTE);
INSERT INTO annulation_snapshot SELECT s.* FROM sauv_hca_annulation_snapshot s
WHERE NOT EXISTS (SELECT 1 FROM annulation_snapshot a WHERE a.ID = s.ID);
INSERT INTO vente_modifiee SELECT s.* FROM sauv_hca_vente_modifiee s
WHERE NOT EXISTS (SELECT 1 FROM vente_modifiee m WHERE m.id = s.id);
INSERT INTO vente_motif SELECT s.* FROM sauv_hca_vente_motif s
WHERE NOT EXISTS (SELECT 1 FROM vente_motif m WHERE m.id = s.id);
INSERT INTO vente_suppression SELECT s.* FROM sauv_hca_vente_suppression s
WHERE NOT EXISTS (SELECT 1 FROM vente_suppression v WHERE v.id = s.id);

-- Ajustement, mouvements et statistiques du produit.
-- Colonnes nommees : t_ajustement gagne une colonne str_TYPE (valeur par defaut AJUSTEMENT) apres mise a jour.
INSERT INTO t_ajustement (lg_AJUSTEMENT_ID, lg_USER_ID, str_NAME, str_COMMENTAIRE, str_STATUT, dt_CREATED, dt_UPDATED,
                          str_ZONE, lg_AJUSTEMENT_ORIGINE_ID)
SELECT s.lg_AJUSTEMENT_ID, s.lg_USER_ID, s.str_NAME, s.str_COMMENTAIRE, s.str_STATUT, s.dt_CREATED, s.dt_UPDATED,
       s.str_ZONE, s.lg_AJUSTEMENT_ORIGINE_ID
FROM sauv_hca_t_ajustement s
WHERE NOT EXISTS (SELECT 1 FROM t_ajustement a WHERE a.lg_AJUSTEMENT_ID = s.lg_AJUSTEMENT_ID);
INSERT INTO t_ajustement_detail SELECT s.* FROM sauv_hca_t_ajustement_detail s
WHERE NOT EXISTS (SELECT 1 FROM t_ajustement_detail d WHERE d.lg_AJUSTEMENTDETAIL_ID = s.lg_AJUSTEMENTDETAIL_ID);
INSERT INTO hmvtproduit SELECT s.* FROM sauv_hca_hmvtproduit s
WHERE NOT EXISTS (SELECT 1 FROM hmvtproduit h WHERE h.uuid = s.uuid);
INSERT INTO t_snapshot_famillesell SELECT s.* FROM sauv_hca_t_snapshot_famillesell s
WHERE NOT EXISTS (SELECT 1 FROM t_snapshot_famillesell f WHERE f.lg_SNAPSHOT_PRODUCTSELL_ID = s.lg_SNAPSHOT_PRODUCTSELL_ID);
INSERT INTO t_prevision_produit SELECT s.* FROM sauv_hca_t_prevision_produit s
WHERE NOT EXISTS (SELECT 1 FROM t_prevision_produit p WHERE p.lg_FAMILLE_ID = s.lg_FAMILLE_ID);

COMMIT;

-- Controle : aucune difference attendue.
SELECT 'APRES RETOUR' AS etape,
       (SELECT COUNT(*) FROM sauv_hca_t_preenregistrement s
         WHERE NOT EXISTS (SELECT 1 FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = s.lg_PREENREGISTREMENT_ID)) AS ventes_manquantes,
       (SELECT COUNT(*) FROM sauv_hca_mvttransaction s
         WHERE NOT EXISTS (SELECT 1 FROM mvttransaction m WHERE m.uuid = s.uuid)) AS ecritures_manquantes,
       (SELECT COUNT(*) FROM sauv_hca_t_tiers_payant s JOIN t_tiers_payant tp ON tp.lg_TIERS_PAYANT_ID = s.lg_TIERS_PAYANT_ID
         WHERE tp.account <> s.account_avant) AS soldes_differents,
       (SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = @produit LIMIT 1) AS stock_produit,
       (SELECT str_STATUT FROM t_famille WHERE lg_FAMILLE_ID = @produit) AS statut_fiche;

-- Une fois le retour arriere verifie (ou le retrait definitivement valide), les sauvegardes peuvent etre supprimees :
-- DROP TABLE IF EXISTS sauv_hca_t_preenregistrement, sauv_hca_t_preenregistrement_detail, sauv_hca_tp_vente,
--   sauv_hca_mvttransaction, sauv_hca_vente_reglement, sauv_hca_t_reglement, sauv_hca_t_recettes,
--   sauv_hca_annulation_snapshot, sauv_hca_vente_modifiee, sauv_hca_vente_motif, sauv_hca_vente_suppression,
--   sauv_hca_hmvtproduit, sauv_hca_t_ajustement, sauv_hca_t_ajustement_detail, sauv_hca_t_snapshot_famillesell,
--   sauv_hca_t_prevision_produit, sauv_hca_t_famille_stock, sauv_hca_t_famille, sauv_hca_t_tiers_payant;
