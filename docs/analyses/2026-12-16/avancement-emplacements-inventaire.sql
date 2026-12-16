-- Avancement d'un inventaire, emplacement par emplacement (lecture seule : aucune donnée n'est modifiée).
-- Produit compté = quantité enregistrée au moins une fois (dt_UPDATED renseignée).
-- L'emplacement est celui de la fiche article au moment où le script est lancé.
-- Valable tant que l'inventaire est en cours : la clôture ou la suppression peut dater toutes les lignes.

SELECT COALESCE(z.str_CODE, '-')                          AS `Code`,
       COALESCE(z.str_LIBELLEE, 'SANS EMPLACEMENT')       AS `Emplacement`,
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
LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = p.lg_ZONE_GEO_ID
WHERE f.lg_INVENTAIRE_ID = '16121520351837811647'   -- <<< identifiant de l'inventaire
  AND f.bool_INVENTAIRE = 1
GROUP BY z.lg_ZONE_GEO_ID, z.str_CODE, z.str_LIBELLEE
ORDER BY z.str_LIBELLEE;
