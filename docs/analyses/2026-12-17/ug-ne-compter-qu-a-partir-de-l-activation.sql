-- =====================================================================================================
-- UG (unites gratuites) : ne les compter qu'a partir de l'activation du parametre KEY_CHECK_UG.
-- Pour les versions qui recalculent la part UG sur les lignes de vente (version de mai 2026).
--
-- Ce que fait le script : met a 0 la quantite UG des lignes des ventes cloturees AVANT la premiere vente dont
-- la part UG est enregistree. Prix, quantites vendues, reglements, remises, TVA et stock ne sont pas touches.
-- La quantite d'origine est gardee dans la table sauvegarde_ug_avant_activation (retour arriere possible).
--
-- A lancer officine fermee, apres une sauvegarde de la base. Peut etre relance sans risque.
-- =====================================================================================================

-- 1. CONTROLE AVANT : date trouvee, lignes et montants qui seront concernes
SELECT (SELECT MIN(p2.dt_UPDATED) FROM t_preenregistrement p2
        JOIN mvttransaction m2 ON m2.pkey = p2.lg_PREENREGISTREMENT_ID
        WHERE m2.montantttcug <> 0 AND p2.str_STATUT = 'is_Closed')  AS premiere_vente_avec_ug_enregistree,
       COUNT(*)                                AS lignes,
       COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID) AS ventes,
       SUM(d.int_UG)                           AS quantite_ug,
       SUM(d.int_UG * d.int_PRICE_UNITAIR)     AS montant_ug
FROM t_preenregistrement_detail d
JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID
JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID
WHERE d.int_UG <> 0 AND p.str_STATUT = 'is_Closed' AND m.montantttcug = 0
  AND p.dt_UPDATED < (SELECT MIN(p2.dt_UPDATED) FROM t_preenregistrement p2
        JOIN mvttransaction m2 ON m2.pkey = p2.lg_PREENREGISTREMENT_ID
        WHERE m2.montantttcug <> 0 AND p2.str_STATUT = 'is_Closed');

-- 2. SAUVEGARDE des quantites d'origine
CREATE TABLE IF NOT EXISTS sauvegarde_ug_avant_activation (
  lg_PREENREGISTREMENT_DETAIL_ID VARCHAR(40) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL PRIMARY KEY,
  int_UG INT NOT NULL,
  dt_SAUVEGARDE DATETIME NOT NULL
) ENGINE = InnoDB;

INSERT IGNORE INTO sauvegarde_ug_avant_activation (lg_PREENREGISTREMENT_DETAIL_ID, int_UG, dt_SAUVEGARDE)
SELECT d.lg_PREENREGISTREMENT_DETAIL_ID, d.int_UG, NOW()
FROM t_preenregistrement_detail d
JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID
JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID
WHERE d.int_UG <> 0 AND p.str_STATUT = 'is_Closed' AND m.montantttcug = 0
  AND p.dt_UPDATED < (SELECT MIN(p2.dt_UPDATED) FROM t_preenregistrement p2
        JOIN mvttransaction m2 ON m2.pkey = p2.lg_PREENREGISTREMENT_ID
        WHERE m2.montantttcug <> 0 AND p2.str_STATUT = 'is_Closed');

-- 3. MISE A ZERO : uniquement les lignes sauvegardees
-- Le declencheur de t_preenregistrement_detail ajoute des quantites a la statistique mensuelle
-- t_snapshot_famillesell a chaque ligne modifiee : on la garde de cote et on la remet a l'identique.
-- Lancer le script EN ENTIER, en une seule fois (une seule connexion).
DROP TEMPORARY TABLE IF EXISTS tmp_statistique_avant;
CREATE TEMPORARY TABLE tmp_statistique_avant (PRIMARY KEY (lg_SNAPSHOT_PRODUCTSELL_ID))
SELECT * FROM t_snapshot_famillesell;

START TRANSACTION;

UPDATE t_preenregistrement_detail d
JOIN sauvegarde_ug_avant_activation s ON s.lg_PREENREGISTREMENT_DETAIL_ID = d.lg_PREENREGISTREMENT_DETAIL_ID
SET d.int_UG = 0
WHERE d.int_UG <> 0;

DELETE s FROM t_snapshot_famillesell s
LEFT JOIN tmp_statistique_avant a ON a.lg_SNAPSHOT_PRODUCTSELL_ID = s.lg_SNAPSHOT_PRODUCTSELL_ID
WHERE a.lg_SNAPSHOT_PRODUCTSELL_ID IS NULL;

UPDATE t_snapshot_famillesell s
JOIN tmp_statistique_avant a ON a.lg_SNAPSHOT_PRODUCTSELL_ID = s.lg_SNAPSHOT_PRODUCTSELL_ID
SET s.int_NUMBER_JANUARY = a.int_NUMBER_JANUARY,
    s.int_NUMBER_FEBRUARY = a.int_NUMBER_FEBRUARY,
    s.int_NUMBER_MARCH = a.int_NUMBER_MARCH,
    s.int_NUMBER_APRIL = a.int_NUMBER_APRIL,
    s.int_NUMBER_MAY = a.int_NUMBER_MAY,
    s.int_NUMBER_JUNE = a.int_NUMBER_JUNE,
    s.int_NUMBER_JULY = a.int_NUMBER_JULY,
    s.int_NUMBER_AUGUST = a.int_NUMBER_AUGUST,
    s.int_NUMBER_SEPTEMBER = a.int_NUMBER_SEPTEMBER,
    s.int_NUMBER_OCTOBER = a.int_NUMBER_OCTOBER,
    s.int_NUMBER_NOVEMBER = a.int_NUMBER_NOVEMBER,
    s.int_NUMBER_DECEMBER = a.int_NUMBER_DECEMBER,
    s.dt_UPDATED = a.dt_UPDATED
WHERE NOT (s.dt_UPDATED <=> a.dt_UPDATED);

COMMIT;

-- 4. CONTROLE APRES : reste_a_zero doit valoir 0
SELECT COUNT(*) AS lignes_sauvegardees, SUM(s.int_UG) AS quantite_ug_sauvegardee,
       SUM(d.int_UG <> 0) AS reste_a_zero
FROM sauvegarde_ug_avant_activation s
JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = s.lg_PREENREGISTREMENT_DETAIL_ID;
