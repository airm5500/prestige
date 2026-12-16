-- ATTENTION : ce script MODIFIE l'inventaire. Lancer les étapes UNE PAR UNE, dans l'ordre.
-- But : mettre à 0 la quantité comptée des produits NON FAITS dont le stock de départ est > 0,
-- emplacement de code '20', inventaire 16121520351837811647.
-- Le stock du produit n'est pas touché ici : il passera à 0 à la CLÔTURE, qui écrit aussi le mouvement d'inventaire.
-- Les produits déjà comptés ne sont jamais modifiés.

-- ÉTAPE 1. Sauvegarde des lignes concernées (ne modifie pas l'inventaire)
CREATE TABLE sauvegarde_mise_a_zero_emp20 AS
SELECT f.lg_INVENTAIRE_FAMILLE_ID,
       f.lg_FAMILLE_ID,
       f.int_NUMBER      AS ancienne_quantite,
       f.int_NUMBER_INIT AS stock_depart,
       NOW()             AS moment
FROM t_inventaire_famille f
JOIN t_inventaire i ON i.lg_INVENTAIRE_ID = f.lg_INVENTAIRE_ID
JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID
JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = p.lg_ZONE_GEO_ID
WHERE f.lg_INVENTAIRE_ID = '16121520351837811647'
  AND i.str_STATUT = 'enable'
  AND f.bool_INVENTAIRE = 1
  AND z.str_CODE = '20'
  AND f.dt_UPDATED IS NULL
  AND f.int_NUMBER_INIT > 0;

-- ÉTAPE 2. Contrôle : nombre de produits et valeur qui vont passer à 0 (à comparer aux non faits avec stock > 0)
SELECT COUNT(*)                            AS `Produits à mettre à 0`,
       SUM(s.stock_depart)                 AS `Quantité`,
       SUM(s.stock_depart * p.int_PAF)     AS `Valeur achat`,
       SUM(s.stock_depart * p.int_PRICE)   AS `Valeur vente`
FROM sauvegarde_mise_a_zero_emp20 s
JOIN t_famille p ON p.lg_FAMILLE_ID = s.lg_FAMILLE_ID;

-- ÉTAPE 3. Mise à 0 (un produit compté entre-temps garde sa quantité)
UPDATE t_inventaire_famille f
JOIN sauvegarde_mise_a_zero_emp20 s ON s.lg_INVENTAIRE_FAMILLE_ID = f.lg_INVENTAIRE_FAMILLE_ID
SET f.int_NUMBER = 0,
    f.dt_UPDATED = s.moment
WHERE f.dt_UPDATED IS NULL;

-- RETOUR ARRIÈRE, seulement en cas d'erreur et AVANT la clôture : enlever les « -- » puis lancer
-- UPDATE t_inventaire_famille f
-- JOIN sauvegarde_mise_a_zero_emp20 s ON s.lg_INVENTAIRE_FAMILLE_ID = f.lg_INVENTAIRE_FAMILLE_ID
-- SET f.int_NUMBER = s.ancienne_quantite,
--     f.dt_UPDATED = NULL
-- WHERE f.int_NUMBER = 0
--   AND f.dt_UPDATED = s.moment;
