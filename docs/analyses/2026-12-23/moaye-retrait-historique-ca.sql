-- =====================================================================
-- moaye : retrait des ventes fictives du produit « HISTORIQUE CA »
-- =====================================================================
-- Contexte : le 14/12/2026, un produit « HISTORIQUE CA » a ete cree et
-- 12 ventes a credit antidatees ont ete saisies dessus pour reporter le
-- chiffre d'avant le changement de logiciel. Effets : janvier en double,
-- decembre negatif, marge fictive, 50 000 000 de stock en trop, creances
-- fictives et solde d'un tiers payant reel gonfle.
--
-- Ce script :
--   1. controle la situation ;
--   2. sauvegarde chaque ligne touchee dans des tables sauv_hca_* ;
--   3. retire les ventes et leurs ecritures, remet le solde du tiers
--      payant, met le stock du produit a 0 et desactive la fiche ;
--   4. controle le resultat.
--
-- Un second passage est sans effet. Le retour arriere est dans
-- moaye-retrait-historique-ca-retour-arriere.sql.
--
-- Ne sont pas touches : les journaux (t_event_log, notification,
-- t_anomalie_employe, mobile_client_ref), l'historique de la fiche, le
-- client et le compte client crees pour ces ventes.
--
-- A lancer hors ouverture, apres une sauvegarde complete de la base.
-- Demande MariaDB 10.2 ou plus.
-- =====================================================================

SET @produit := '16121412471088065411';
SET @cip     := '0709580552';

-- Garde-fou : la fiche doit bien etre celle attendue.
SELECT IF(COUNT(*) = 1, 'OK : fiche HISTORIQUE CA trouvee',
          'ARRET : fiche inattendue, ne pas continuer') AS controle_fiche
FROM t_famille
WHERE lg_FAMILLE_ID = @produit AND int_CIP = @cip AND str_NAME = 'HISTORIQUE CA';

-- Ventes concernees : celles qui portent le produit, et lui seul.
DROP TEMPORARY TABLE IF EXISTS tmp_hca_vente;
CREATE TEMPORARY TABLE tmp_hca_vente (id VARCHAR(40) NOT NULL PRIMARY KEY) ENGINE = MEMORY;
INSERT INTO tmp_hca_vente (id)
SELECT d.lg_PREENREGISTREMENT_ID
FROM t_preenregistrement_detail d
GROUP BY d.lg_PREENREGISTREMENT_ID
HAVING SUM(d.lg_FAMILLE_ID = @produit) > 0 AND SUM(d.lg_FAMILLE_ID <> @produit) = 0;

DROP TEMPORARY TABLE IF EXISTS tmp_hca_reglement;
CREATE TEMPORARY TABLE tmp_hca_reglement (id VARCHAR(40) NOT NULL PRIMARY KEY) ENGINE = MEMORY;
INSERT IGNORE INTO tmp_hca_reglement (id)
SELECT r.lg_REGLEMENT_ID FROM t_reglement r JOIN tmp_hca_vente v ON v.id = r.str_REF_RESSOURCE;
INSERT IGNORE INTO tmp_hca_reglement (id)
SELECT p.lg_REGLEMENT_ID FROM t_preenregistrement p JOIN tmp_hca_vente v ON v.id = p.lg_PREENREGISTREMENT_ID
WHERE p.lg_REGLEMENT_ID IS NOT NULL;
-- Un reglement partage avec une vraie vente n'est pas retire.
DELETE r FROM tmp_hca_reglement r
WHERE EXISTS (SELECT 1 FROM t_preenregistrement p
              WHERE p.lg_REGLEMENT_ID = r.id
                AND p.lg_PREENREGISTREMENT_ID NOT IN (SELECT id FROM tmp_hca_vente));

DROP TEMPORARY TABLE IF EXISTS tmp_hca_ajustement;
CREATE TEMPORARY TABLE tmp_hca_ajustement (id VARCHAR(40) NOT NULL PRIMARY KEY) ENGINE = MEMORY;
INSERT INTO tmp_hca_ajustement (id)
SELECT d.lg_AJUSTEMENT_ID
FROM t_ajustement_detail d
GROUP BY d.lg_AJUSTEMENT_ID
HAVING SUM(d.lg_FAMILLE_ID = @produit) > 0 AND SUM(d.lg_FAMILLE_ID <> @produit) = 0;

-- Montant a retirer du solde de chaque tiers payant : creances actives des ventes fictives.
DROP TEMPORARY TABLE IF EXISTS tmp_hca_solde;
CREATE TEMPORARY TABLE tmp_hca_solde (lg_TIERS_PAYANT_ID VARCHAR(40) NOT NULL PRIMARY KEY, montant BIGINT NOT NULL) ENGINE = MEMORY;
INSERT INTO tmp_hca_solde (lg_TIERS_PAYANT_ID, montant)
SELECT c.lg_TIERS_PAYANT_ID, SUM(t.int_PRICE)
FROM t_preenregistrement_compte_client_tiers_payent t
JOIN tmp_hca_vente v ON v.id = t.lg_PREENREGISTREMENT_ID
JOIN t_compte_client_tiers_payant c ON c.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID
WHERE t.str_STATUT <> 'delete'
GROUP BY c.lg_TIERS_PAYANT_ID;

-- ---------------------------------------------------------------------
-- 1. Controle avant
-- ---------------------------------------------------------------------
SELECT 'AVANT' AS etape,
       (SELECT COUNT(*) FROM tmp_hca_vente) AS ventes,
       (SELECT COUNT(*) FROM mvttransaction m JOIN tmp_hca_vente v ON v.id = m.pkey) AS ecritures_caisse,
       (SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent t JOIN tmp_hca_vente v ON v.id = t.lg_PREENREGISTREMENT_ID) AS creances,
       (SELECT COALESCE(SUM(montant), 0) FROM tmp_hca_solde) AS solde_tiers_payant_a_retirer,
       (SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = @produit LIMIT 1) AS stock_produit,
       (SELECT str_STATUT FROM t_famille WHERE lg_FAMILLE_ID = @produit) AS statut_fiche;

SELECT 'AVANT' AS etape, DATE_FORMAT(mvtdate, '%Y-%m') AS mois, COUNT(*) AS ecritures,
       SUM(montant) AS montant, SUM(montantCredit) AS credit, SUM(marge) AS marge
FROM mvttransaction GROUP BY 2 ORDER BY 2;

-- ---------------------------------------------------------------------
-- 2. Sauvegarde (une table par table touchee ; conservee si elle existe)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sauv_hca_t_preenregistrement AS
  SELECT p.* FROM t_preenregistrement p JOIN tmp_hca_vente v ON v.id = p.lg_PREENREGISTREMENT_ID;
CREATE TABLE IF NOT EXISTS sauv_hca_t_preenregistrement_detail AS
  SELECT d.* FROM t_preenregistrement_detail d JOIN tmp_hca_vente v ON v.id = d.lg_PREENREGISTREMENT_ID;
CREATE TABLE IF NOT EXISTS sauv_hca_tp_vente AS
  SELECT t.* FROM t_preenregistrement_compte_client_tiers_payent t JOIN tmp_hca_vente v ON v.id = t.lg_PREENREGISTREMENT_ID;
CREATE TABLE IF NOT EXISTS sauv_hca_mvttransaction AS
  SELECT m.* FROM mvttransaction m JOIN tmp_hca_vente v ON v.id = m.pkey;
CREATE TABLE IF NOT EXISTS sauv_hca_vente_reglement AS
  SELECT r.* FROM vente_reglement r JOIN tmp_hca_vente v ON v.id = r.vente_id;
CREATE TABLE IF NOT EXISTS sauv_hca_t_reglement AS
  SELECT r.* FROM t_reglement r JOIN tmp_hca_reglement x ON x.id = r.lg_REGLEMENT_ID;
CREATE TABLE IF NOT EXISTS sauv_hca_t_recettes AS
  SELECT r.* FROM t_recettes r JOIN tmp_hca_vente v ON v.id = r.str_REF_FACTURE;
CREATE TABLE IF NOT EXISTS sauv_hca_annulation_snapshot AS
  SELECT a.* FROM annulation_snapshot a JOIN tmp_hca_vente v ON v.id = a.idVente;
CREATE TABLE IF NOT EXISTS sauv_hca_vente_modifiee AS
  SELECT m.* FROM vente_modifiee m JOIN tmp_hca_vente v ON v.id = m.vente_id;
CREATE TABLE IF NOT EXISTS sauv_hca_vente_motif AS
  SELECT m.* FROM vente_motif m JOIN tmp_hca_vente v ON v.id = m.vente_id;
CREATE TABLE IF NOT EXISTS sauv_hca_vente_suppression AS
  SELECT s.* FROM vente_suppression s WHERE s.produit_id = @produit;
CREATE TABLE IF NOT EXISTS sauv_hca_hmvtproduit AS
  SELECT h.* FROM hmvtproduit h WHERE h.lg_FAMILLE_ID = @produit;
CREATE TABLE IF NOT EXISTS sauv_hca_t_ajustement AS
  SELECT a.* FROM t_ajustement a JOIN tmp_hca_ajustement x ON x.id = a.lg_AJUSTEMENT_ID;
CREATE TABLE IF NOT EXISTS sauv_hca_t_ajustement_detail AS
  SELECT d.* FROM t_ajustement_detail d WHERE d.lg_FAMILLE_ID = @produit;
CREATE TABLE IF NOT EXISTS sauv_hca_t_snapshot_famillesell AS
  SELECT s.* FROM t_snapshot_famillesell s WHERE s.lg_FAMILLE_ID = @produit;
CREATE TABLE IF NOT EXISTS sauv_hca_t_prevision_produit AS
  SELECT p.* FROM t_prevision_produit p WHERE p.lg_FAMILLE_ID = @produit;
CREATE TABLE IF NOT EXISTS sauv_hca_t_famille_stock AS
  SELECT s.* FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = @produit;
CREATE TABLE IF NOT EXISTS sauv_hca_t_famille AS
  SELECT lg_FAMILLE_ID, str_STATUT, dt_UPDATED FROM t_famille WHERE lg_FAMILLE_ID = @produit;
CREATE TABLE IF NOT EXISTS sauv_hca_t_tiers_payant AS
  SELECT tp.lg_TIERS_PAYANT_ID, tp.account AS account_avant, s.montant AS montant_retire
  FROM t_tiers_payant tp JOIN tmp_hca_solde s ON s.lg_TIERS_PAYANT_ID = tp.lg_TIERS_PAYANT_ID;

-- ---------------------------------------------------------------------
-- 3. Retrait (une seule transaction)
-- ---------------------------------------------------------------------
START TRANSACTION;

-- Solde du tiers payant : on retire le montant des creances fictives encore actives.
UPDATE t_tiers_payant tp
JOIN tmp_hca_solde s ON s.lg_TIERS_PAYANT_ID = tp.lg_TIERS_PAYANT_ID
SET tp.account = tp.account - s.montant;

-- Mouvements de stock et ajustement du produit.
DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID = @produit;
DELETE FROM t_ajustement_detail WHERE lg_FAMILLE_ID = @produit;
DELETE a FROM t_ajustement a JOIN tmp_hca_ajustement x ON x.id = a.lg_AJUSTEMENT_ID;

-- Ecritures des ventes (les enfants d'abord : les declencheurs marquent les mois a recalculer).
DELETE a FROM annulation_snapshot a JOIN tmp_hca_vente v ON v.id = a.idVente;
DELETE m FROM vente_modifiee m JOIN tmp_hca_vente v ON v.id = m.vente_id;
DELETE m FROM vente_motif m JOIN tmp_hca_vente v ON v.id = m.vente_id;
DELETE FROM vente_suppression WHERE produit_id = @produit;
DELETE r FROM t_recettes r JOIN tmp_hca_vente v ON v.id = r.str_REF_FACTURE;
DELETE r FROM vente_reglement r JOIN tmp_hca_vente v ON v.id = r.vente_id;
DELETE m FROM mvttransaction m JOIN tmp_hca_vente v ON v.id = m.pkey;
DELETE t FROM t_preenregistrement_compte_client_tiers_payent t JOIN tmp_hca_vente v ON v.id = t.lg_PREENREGISTREMENT_ID;
DELETE d FROM t_preenregistrement_detail d JOIN tmp_hca_vente v ON v.id = d.lg_PREENREGISTREMENT_ID;
DELETE p FROM t_preenregistrement p JOIN tmp_hca_vente v ON v.id = p.lg_PREENREGISTREMENT_ID;
DELETE r FROM t_reglement r JOIN tmp_hca_reglement x ON x.id = r.lg_REGLEMENT_ID;

-- Statistiques du produit.
DELETE FROM t_snapshot_famillesell WHERE lg_FAMILLE_ID = @produit;
DELETE FROM t_prevision_produit WHERE lg_FAMILLE_ID = @produit;

-- Stock a 0 et fiche desactivee (elle n'est pas supprimee).
UPDATE t_famille_stock SET int_NUMBER = 0, int_NUMBER_AVAILABLE = 0
WHERE lg_FAMILLE_ID = @produit AND (int_NUMBER <> 0 OR int_NUMBER_AVAILABLE <> 0);
UPDATE t_famille SET str_STATUT = 'delete'
WHERE lg_FAMILLE_ID = @produit AND str_STATUT <> 'delete';

COMMIT;

-- ---------------------------------------------------------------------
-- 4. Controle apres : tout doit etre a 0, fiche en « delete »
-- ---------------------------------------------------------------------
SELECT 'APRES' AS etape,
       (SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_FAMILLE_ID = @produit) AS lignes_de_vente,
       (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID = @produit) AS mouvements,
       (SELECT COUNT(*) FROM mvttransaction m JOIN sauv_hca_t_preenregistrement s ON s.lg_PREENREGISTREMENT_ID = m.pkey) AS ecritures_caisse,
       (SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent t JOIN sauv_hca_t_preenregistrement s ON s.lg_PREENREGISTREMENT_ID = t.lg_PREENREGISTREMENT_ID) AS creances,
       (SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = @produit LIMIT 1) AS stock_produit,
       (SELECT str_STATUT FROM t_famille WHERE lg_FAMILLE_ID = @produit) AS statut_fiche;

SELECT 'APRES' AS etape, s.lg_TIERS_PAYANT_ID, s.account_avant, s.montant_retire, tp.account AS account_apres
FROM sauv_hca_t_tiers_payant s JOIN t_tiers_payant tp ON tp.lg_TIERS_PAYANT_ID = s.lg_TIERS_PAYANT_ID;

SELECT 'APRES' AS etape, DATE_FORMAT(mvtdate, '%Y-%m') AS mois, COUNT(*) AS ecritures,
       SUM(montant) AS montant, SUM(montantCredit) AS credit, SUM(marge) AS marge
FROM mvttransaction GROUP BY 2 ORDER BY 2;

DROP TEMPORARY TABLE IF EXISTS tmp_hca_vente;
DROP TEMPORARY TABLE IF EXISTS tmp_hca_reglement;
DROP TEMPORARY TABLE IF EXISTS tmp_hca_ajustement;
DROP TEMPORARY TABLE IF EXISTS tmp_hca_solde;
