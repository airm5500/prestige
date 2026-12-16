-- Avancement d'un emplacement précis dans un inventaire (lecture seule : aucune donnée n'est modifiée).
-- Renseigner l'emplacement aux DEUX lignes marquées « <<< emplacement » : son code OU son libellé exact, tels qu'affichés par le script
-- « avancement-emplacements-inventaire.sql ». Pour un nom avec apostrophe, doubler l'apostrophe : 'GOUTTE D''EAU'.
-- Aucune ligne en résultat = code ou libellé inconnu dans cet inventaire.

-- 1. Résumé de l'emplacement
SELECT z.str_CODE                                         AS `Code`,
       z.str_LIBELLEE                                     AS `Emplacement`,
       COUNT(*)                                           AS `Produits au total`,
       COUNT(f.dt_UPDATED)                                AS `Produits comptés`,
       COUNT(*) - COUNT(f.dt_UPDATED)                     AS `Restant à compter`,
       ROUND(100 * COUNT(f.dt_UPDATED) / COUNT(*), 1)     AS `Avancement (%)`,
       CASE WHEN COUNT(f.dt_UPDATED) = 0        THEN 'Non fait'
            WHEN COUNT(f.dt_UPDATED) = COUNT(*) THEN 'Terminé'
            ELSE 'En cours' END                           AS `État`,
       MAX(f.dt_UPDATED)                                  AS `Dernière saisie`
FROM t_inventaire_famille f
JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID
JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = p.lg_ZONE_GEO_ID
WHERE f.lg_INVENTAIRE_ID = '16121520351837811647'   -- <<< identifiant de l'inventaire
  AND f.bool_INVENTAIRE = 1
  AND 'METTRE ICI LE CODE OU LE LIBELLE' IN (z.str_CODE, z.str_LIBELLEE)   -- <<< emplacement
GROUP BY z.lg_ZONE_GEO_ID, z.str_CODE, z.str_LIBELLEE;

-- 2. Détail des produits de l'emplacement, ceux qui restent à compter en premier
SELECT z.str_LIBELLEE                                              AS `Emplacement`,
       CASE WHEN f.dt_UPDATED IS NULL THEN 'À compter'
            ELSE 'Compté' END                                      AS `État`,
       p.int_CIP                                                   AS `CIP`,
       p.str_NAME                                                  AS `Désignation`,
       f.int_NUMBER_INIT                                           AS `Stock de départ`,
       CASE WHEN f.dt_UPDATED IS NULL THEN NULL
            ELSE f.int_NUMBER END                                  AS `Quantité comptée`,
       CASE WHEN f.dt_UPDATED IS NULL THEN NULL
            ELSE f.int_NUMBER - f.int_NUMBER_INIT END              AS `Écart`,
       f.dt_UPDATED                                                AS `Saisi le`
FROM t_inventaire_famille f
JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID
JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = p.lg_ZONE_GEO_ID
WHERE f.lg_INVENTAIRE_ID = '16121520351837811647'   -- <<< identifiant de l'inventaire
  AND f.bool_INVENTAIRE = 1
  AND 'METTRE ICI LE CODE OU LE LIBELLE' IN (z.str_CODE, z.str_LIBELLEE)   -- <<< emplacement
ORDER BY z.str_LIBELLEE, (f.dt_UPDATED IS NOT NULL), p.str_NAME;
