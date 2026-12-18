-- Valorisation du stock : impression en erreur (onglets Stock reserve et Stock total)
-- ---------------------------------------------------------------------------------
-- Cause : un produit porte plusieurs lignes de reserve actives pour le meme emplacement
-- (t_type_stock_famille, type '2', statut 'enable'). Les versions d'avant le 13/12/2026 lisent la
-- reserve par une sous-requete qui n'attend qu'une ligne : « Subquery returns more than 1 row »,
-- et l'impression tombe en erreur.
--
-- Ce script garde, pour chaque produit et emplacement, UNE ligne active (la plus grande quantite,
-- puis la plus recemment modifiee) et passe les autres au statut 'delete'. Rien n'est efface.
-- A lancer en entier, officine fermee, apres sauvegarde. Le relancer ne change rien.
-- Retour arriere : valorisation-reserve-doublons-retour-arriere.sql

-- 1) Controle avant : produits concernes
SELECT t.lg_EMPLACEMENT_ID AS emplacement, f.int_CIP AS cip, COUNT(*) AS lignes_actives,
       MAX(t.int_NUMBER) AS plus_grande_quantite, SUM(t.int_NUMBER) AS somme_des_lignes
FROM t_type_stock_famille t JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID
WHERE t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable'
GROUP BY t.lg_EMPLACEMENT_ID, t.lg_FAMILLE_ID, f.int_CIP
HAVING COUNT(*) > 1;

-- 2) Sauvegarde des lignes qui vont changer de statut
CREATE TABLE IF NOT EXISTS sauvegarde_reserve_doublons (
  lg_TYPE_STOCK_FAMILLE_ID VARCHAR(40) NOT NULL PRIMARY KEY,
  str_STATUT VARCHAR(20) NULL,
  dt_UPDATED DATETIME NULL,
  dt_SAUVEGARDE DATETIME NOT NULL
);

DROP TEMPORARY TABLE IF EXISTS tmp_reserve_a_retirer;
CREATE TEMPORARY TABLE tmp_reserve_a_retirer AS
SELECT x.lg_TYPE_STOCK_FAMILLE_ID
FROM (SELECT t.lg_TYPE_STOCK_FAMILLE_ID,
             ROW_NUMBER() OVER (PARTITION BY t.lg_EMPLACEMENT_ID, t.lg_FAMILLE_ID
                                ORDER BY COALESCE(t.int_NUMBER, 0) DESC, t.dt_UPDATED DESC,
                                         t.lg_TYPE_STOCK_FAMILLE_ID) AS rang
      FROM t_type_stock_famille t
      WHERE t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable') x
WHERE x.rang > 1;

INSERT IGNORE INTO sauvegarde_reserve_doublons
SELECT t.lg_TYPE_STOCK_FAMILLE_ID, t.str_STATUT, t.dt_UPDATED, NOW()
FROM t_type_stock_famille t JOIN tmp_reserve_a_retirer r USING (lg_TYPE_STOCK_FAMILLE_ID);

-- 3) Correction
START TRANSACTION;
UPDATE t_type_stock_famille t JOIN tmp_reserve_a_retirer r USING (lg_TYPE_STOCK_FAMILLE_ID)
SET t.str_STATUT = 'delete';
COMMIT;

-- 4) Controle apres : doit rendre 0
SELECT COUNT(*) AS produits_encore_en_doublon
FROM (SELECT 1 FROM t_type_stock_famille
      WHERE lg_TYPE_STOCK_ID = '2' AND str_STATUT = 'enable'
      GROUP BY lg_EMPLACEMENT_ID, lg_FAMILLE_ID HAVING COUNT(*) > 1) x;
SELECT COUNT(*) AS lignes_retirees_au_total FROM sauvegarde_reserve_doublons;
