-- Avancement d'un inventaire (lecture seule : aucune donnée n'est modifiée).
-- Pour un autre inventaire : changer l'identifiant aux deux lignes marquées « <<< ».
-- Produit compté = quantité enregistrée au moins une fois (dt_UPDATED renseignée).
-- Valable tant que l'inventaire est en cours : la clôture ou la suppression date toutes les lignes.

-- 1. Résumé
SELECT i.lg_INVENTAIRE_ID                                        AS `Inventaire`,
       i.str_NAME                                                AS `Nom`,
       CASE i.str_STATUT WHEN 'enable' THEN 'En cours'
                         WHEN 'is_Closed' THEN 'Clôturé'
                         WHEN 'delete' THEN 'Supprimé'
                         ELSE i.str_STATUT END                   AS `Statut`,
       COUNT(f.lg_INVENTAIRE_FAMILLE_ID)                         AS `Produits au total`,
       COUNT(f.dt_UPDATED)                                       AS `Produits comptés`,
       COUNT(f.lg_INVENTAIRE_FAMILLE_ID) - COUNT(f.dt_UPDATED)   AS `Restant à compter`,
       ROUND(100 * COUNT(f.dt_UPDATED)
             / NULLIF(COUNT(f.lg_INVENTAIRE_FAMILLE_ID), 0), 1)  AS `Avancement (%)`,
       MAX(f.dt_UPDATED)                                         AS `Dernière saisie`
FROM t_inventaire i
LEFT JOIN t_inventaire_famille f
       ON f.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID
      AND f.bool_INVENTAIRE = 1
WHERE i.lg_INVENTAIRE_ID = '16121520351837811647'   -- <<< identifiant de l'inventaire
GROUP BY i.lg_INVENTAIRE_ID, i.str_NAME, i.str_STATUT;

-- 2. Liste des produits restant à compter
SELECT p.int_CIP         AS `CIP`,
       p.str_NAME        AS `Désignation`,
       z.str_LIBELLEE    AS `Emplacement`,
       f.int_NUMBER_INIT AS `Stock de départ`
FROM t_inventaire_famille f
JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID
LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = p.lg_ZONE_GEO_ID
WHERE f.lg_INVENTAIRE_ID = '16121520351837811647'   -- <<< identifiant de l'inventaire
  AND f.bool_INVENTAIRE = 1
  AND f.dt_UPDATED IS NULL
ORDER BY z.str_LIBELLEE, p.str_NAME;
