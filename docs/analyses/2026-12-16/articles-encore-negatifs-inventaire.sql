-- Articles encore négatifs dans tout l'inventaire (lecture seule).
-- Négatif = la quantité actuelle de la ligne d'inventaire est < 0. Un article négatif au départ
-- puis compté à 0 ou plus n'apparaît donc plus.
SELECT COALESCE(z.str_CODE, '-')                     AS `Code`,
       COALESCE(z.str_LIBELLEE, 'SANS EMPLACEMENT')  AS `Emplacement`,
       p.int_CIP                                     AS `CIP`,
       p.str_NAME                                    AS `Désignation`,
       p.int_PAF                                     AS `Prix d'achat`,
       p.int_PRICE                                   AS `Prix de vente`,
       f.int_NUMBER_INIT                             AS `Stock de départ`,
       f.int_NUMBER                                  AS `Quantité actuelle`,
       f.int_NUMBER * p.int_PAF                      AS `Valeur achat`,
       f.int_NUMBER * p.int_PRICE                    AS `Valeur vente`,
       CASE WHEN f.dt_UPDATED IS NULL THEN 'Non fait'
            ELSE 'Fait' END                          AS `État`
FROM t_inventaire_famille f
JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID
LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = p.lg_ZONE_GEO_ID
WHERE f.lg_INVENTAIRE_ID = '16121520351837811647'
  AND f.bool_INVENTAIRE = 1
  AND f.int_NUMBER < 0
ORDER BY z.str_LIBELLEE, p.str_NAME;
