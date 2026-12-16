-- Produits restant à compter de l'emplacement de code '20', séparés selon le stock de départ (lecture seule).

-- 1. Produits NON FAITS avec stock positif (> 0)
SELECT z.str_LIBELLEE                   AS `Emplacement`,
       p.int_CIP                        AS `CIP`,
       p.str_NAME                       AS `Désignation`,
       p.int_PAF                        AS `Prix d'achat`,
       p.int_PRICE                      AS `Prix de vente`,
       f.int_NUMBER_INIT                AS `Stock de départ`
FROM t_inventaire_famille f
JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID
JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = p.lg_ZONE_GEO_ID
WHERE f.lg_INVENTAIRE_ID = '16121520351837811647'
  AND f.bool_INVENTAIRE = 1
  AND z.str_CODE = '20'
  AND f.dt_UPDATED IS NULL
  AND f.int_NUMBER_INIT > 0
ORDER BY z.str_LIBELLEE, p.str_NAME;

-- 2. Produits NON FAITS avec stock négatif (< 0)
SELECT z.str_LIBELLEE                   AS `Emplacement`,
       p.int_CIP                        AS `CIP`,
       p.str_NAME                       AS `Désignation`,
       p.int_PAF                        AS `Prix d'achat`,
       p.int_PRICE                      AS `Prix de vente`,
       f.int_NUMBER_INIT                AS `Stock de départ`
FROM t_inventaire_famille f
JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID
JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = p.lg_ZONE_GEO_ID
WHERE f.lg_INVENTAIRE_ID = '16121520351837811647'
  AND f.bool_INVENTAIRE = 1
  AND z.str_CODE = '20'
  AND f.dt_UPDATED IS NULL
  AND f.int_NUMBER_INIT < 0
ORDER BY z.str_LIBELLEE, p.str_NAME;

-- 3. Produits NON FAITS avec stock nul (= 0)
SELECT z.str_LIBELLEE                   AS `Emplacement`,
       p.int_CIP                        AS `CIP`,
       p.str_NAME                       AS `Désignation`,
       p.int_PAF                        AS `Prix d'achat`,
       p.int_PRICE                      AS `Prix de vente`,
       f.int_NUMBER_INIT                AS `Stock de départ`
FROM t_inventaire_famille f
JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID
JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = p.lg_ZONE_GEO_ID
WHERE f.lg_INVENTAIRE_ID = '16121520351837811647'
  AND f.bool_INVENTAIRE = 1
  AND z.str_CODE = '20'
  AND f.dt_UPDATED IS NULL
  AND COALESCE(f.int_NUMBER_INIT, 0) = 0
ORDER BY z.str_LIBELLEE, p.str_NAME;
