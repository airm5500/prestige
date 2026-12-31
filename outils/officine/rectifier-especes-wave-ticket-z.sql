-- ESPECES EN TROP AU TICKET Z (demande du 31/12/2026).
--
-- Entre le 03/11/2026 et la version du 12/12/2026, une vente assurance avec un produit coche « comptant », payee en
-- especes et Wave, pouvait laisser un mouvement de caisse « Especes » alors que son seul reglement est en Wave. Le ticket Z
-- lit le mouvement, la balance lit le reglement : le ticket Z reedite compte donc des especes en trop.
--
-- Ce script remet le mouvement (et l'en-tete du reglement) au mode reellement paye. Les mois touches sont
-- seulement notes « a recalculer » pour le tableau de bord. Aucun montant, aucune date, aucun stock,
-- aucun reglement, aucune cloture de caisse n'est modifie.
--
-- Usage, sur le serveur de l'officine, avec une version de Prestige du 12/12/2026 ou plus recente :
--   1. Lancer le script tel quel : il MONTRE les ventes concernees. Rien n'est ecrit.
--   2. Officine fermee : faire une sauvegarde, mettre @APPLIQUER a 1, relancer. En cas d'erreur, rien n'est garde.
--   3. Redemarrer Prestige, puis rediter le ticket Z d'une journee touchee : ses especes = celles de la balance.
-- Relancer le script ne change plus rien. L'etat d'avant est garde dans zz_mode_mouvement_caisse (retour : fin du fichier).

SET @APPLIQUER := 0;
SET @DEPUIS := '2026-11-03';

SET @sql := IF(@APPLIQUER = 1, 'CREATE TABLE IF NOT EXISTS zz_mode_mouvement_caisse (
  mouvement VARCHAR(100) NOT NULL PRIMARY KEY, vente VARCHAR(40) NOT NULL, mode_avant VARCHAR(40), mode_apres VARCHAR(40),
  reglement VARCHAR(40), entete_avant VARCHAR(40), entete_apres VARCHAR(40), corrige_le DATETIME)
  ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci', 'DO 0');
PREPARE p FROM @sql; EXECUTE p; DEALLOCATE PREPARE p;
DROP TEMPORARY TABLE IF EXISTS tmp_mmc;
START TRANSACTION;

-- Ventes avec un seul reglement, en Wave, et un mouvement « Especes ». Avec plusieurs reglements, meme a 0 F, le ticket Z lit
-- deja les reglements : ces ventes sont justes et ne sont pas touchees. Sont aussi ecartees, par prudence : vente annulee ou
-- non cloturee, montant negatif ou different du reglement (arrondi a 5 F admis), reste a payer, reglement partage entre
-- deux ventes.
CREATE TEMPORARY TABLE tmp_mmc AS
SELECT m.uuid AS mouvement, m.vente_id AS vente, p.str_REF AS reference, m.mvtdate AS jour, m.montantRegle AS montant,
       m.typeReglementId AS mode_avant, MIN(r.type_regelement) AS mode_apres,
       p.lg_REGLEMENT_ID AS reglement, g.lg_MODE_REGLEMENT_ID AS entete_avant,
       (SELECT MIN(mr.lg_MODE_REGLEMENT_ID) FROM t_mode_reglement mr
         WHERE mr.lg_TYPE_REGLEMENT_ID = MIN(r.type_regelement) AND mr.str_STATUT = 'enable') AS entete_apres
  FROM mvttransaction m
  JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = m.vente_id
  JOIN vente_reglement r ON r.vente_id = m.vente_id
  LEFT JOIN t_reglement g ON g.lg_REGLEMENT_ID = p.lg_REGLEMENT_ID
 WHERE m.mvtdate >= @DEPUIS AND m.typeReglementId = '1' AND m.pkey = m.vente_id
   AND p.str_STATUT = 'is_Closed' AND IFNULL(p.b_IS_CANCEL, 0) = 0 AND m.montantRegle > 0
   AND IFNULL(m.montantRestant, 0) = 0
   AND (SELECT COUNT(*) FROM t_preenregistrement q WHERE q.lg_REGLEMENT_ID = p.lg_REGLEMENT_ID) <= 1
 GROUP BY m.uuid
HAVING COUNT(*) = 1 AND MIN(r.type_regelement) = '10' AND ABS(m.montantRegle - MIN(r.montant)) < 5;

SELECT t.jour, t.reference, t.montant, a.str_NAME AS mode_au_ticket_z, b.str_NAME AS mode_reellement_paye
  FROM tmp_mmc t LEFT JOIN t_type_reglement a ON a.lg_TYPE_REGLEMENT_ID = t.mode_avant
  LEFT JOIN t_type_reglement b ON b.lg_TYPE_REGLEMENT_ID = t.mode_apres ORDER BY t.jour, t.reference;
SET @sql := IF(@APPLIQUER = 1, 'REPLACE INTO zz_mode_mouvement_caisse
  SELECT mouvement, vente, mode_avant, mode_apres, reglement, entete_avant, entete_apres, NOW() FROM tmp_mmc', 'DO 0');
PREPARE p FROM @sql; EXECUTE p; DEALLOCATE PREPARE p;
UPDATE mvttransaction m JOIN tmp_mmc t ON t.mouvement = m.uuid SET m.typeReglementId = t.mode_apres
 WHERE @APPLIQUER = 1 AND m.typeReglementId = t.mode_avant;
UPDATE t_reglement g JOIN tmp_mmc t ON t.reglement = g.lg_REGLEMENT_ID SET g.lg_MODE_REGLEMENT_ID = t.entete_apres
 WHERE @APPLIQUER = 1 AND t.entete_apres IS NOT NULL AND g.lg_MODE_REGLEMENT_ID <=> t.entete_avant;
COMMIT;
SELECT COUNT(*) AS ventes, IFNULL(SUM(t.montant), 0) AS especes_en_trop, SUM(m.typeReglementId = t.mode_apres) AS corrigees,
       IF(@APPLIQUER = 1, 'TERMINE', 'RIEN N''EST ECRIT') AS etat
  FROM tmp_mmc t JOIN mvttransaction m ON m.uuid = t.mouvement;

-- RETOUR EN ARRIERE, si besoin (seulement ce qui n'a pas change depuis) :
--   START TRANSACTION;
--   UPDATE mvttransaction m JOIN zz_mode_mouvement_caisse z ON z.mouvement = m.uuid SET m.typeReglementId = z.mode_avant
--    WHERE m.typeReglementId = z.mode_apres;
--   UPDATE t_reglement g JOIN zz_mode_mouvement_caisse z ON z.reglement = g.lg_REGLEMENT_ID
--      SET g.lg_MODE_REGLEMENT_ID = z.entete_avant WHERE g.lg_MODE_REGLEMENT_ID = z.entete_apres;
--   COMMIT;
