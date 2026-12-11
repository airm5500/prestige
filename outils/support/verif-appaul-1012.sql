-- Vérifications avant mise à jour, appaul, journée du 10/12/2026 (et clôture longue du 09/12 16:41).
-- Lecture seule : SELECT uniquement. Aucune colonne nominative (ni client, ni ayant droit, ni ordonnance).
-- Pour une autre journée : changer @jour.
SET @jour = '2026-12-10';

-- 1. Clôtures longues : ventes clôturées autour de 12:58 le 10/12 et de 16:41 le 09/12.
--    Attendu : 1 mouvement (mvt = 1) et pas de règlement en double (regl_doubles = 0).
SELECT v.str_REF AS vente, v.str_REF_TICKET AS ticket, v.str_TYPE_VENTE AS type_vente, v.int_PRICE AS montant,
       v.str_POSTE AS poste, u.str_LOGIN AS caissier, v.dt_UPDATED AS cloturee_le,
       (SELECT COUNT(*) FROM MvtTransaction m WHERE m.pkey = v.lg_PREENREGISTREMENT_ID) AS mvt,
       (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = v.lg_PREENREGISTREMENT_ID) AS reglements,
       (SELECT COUNT(*) - COUNT(DISTINCT r.type_regelement, r.montant) FROM vente_reglement r
         WHERE r.vente_id = v.lg_PREENREGISTREMENT_ID) AS regl_doubles
FROM t_preenregistrement v
LEFT JOIN t_user u ON u.lg_USER_ID = v.lg_USER_CAISSIER_ID
WHERE v.str_STATUT = 'is_Closed'
  AND (v.dt_UPDATED BETWEEN '2026-12-10 12:50:00' AND '2026-12-10 13:10:00'
    OR v.dt_UPDATED BETWEEN '2026-12-09 16:35:00' AND '2026-12-09 16:50:00')
ORDER BY v.dt_UPDATED;

-- 2. Toute la journée : ventes clôturées avec plus d'un mouvement, ou un règlement en double.
--    Attendu : aucune ligne.
SELECT v.str_REF AS vente, v.str_REF_TICKET AS ticket, v.int_PRICE AS montant, v.str_POSTE AS poste,
       v.dt_UPDATED AS cloturee_le, x.mvt, y.reglements, y.regl_doubles
FROM t_preenregistrement v
LEFT JOIN (SELECT pkey, COUNT(*) AS mvt FROM MvtTransaction WHERE mvtdate = @jour GROUP BY pkey) x
       ON x.pkey = v.lg_PREENREGISTREMENT_ID
LEFT JOIN (SELECT vente_id, COUNT(*) AS reglements,
                  COUNT(*) - COUNT(DISTINCT type_regelement, montant) AS regl_doubles
           FROM vente_reglement WHERE DATE(mvtDate) = @jour GROUP BY vente_id) y
       ON y.vente_id = v.lg_PREENREGISTREMENT_ID
WHERE v.str_STATUT = 'is_Closed' AND DATE(v.dt_UPDATED) = @jour
  AND (x.mvt > 1 OR y.regl_doubles > 0);

-- 3. Toute la journée : ventes clôturées sans mouvement (clôture restée à moitié).
--    Attendu : aucune ligne (hors ventes à 0 F).
SELECT v.str_REF AS vente, v.str_REF_TICKET AS ticket, v.int_PRICE AS montant, v.str_POSTE AS poste,
       v.dt_UPDATED AS cloturee_le
FROM t_preenregistrement v
WHERE v.str_STATUT = 'is_Closed' AND DATE(v.dt_UPDATED) = @jour AND v.int_PRICE <> 0
  AND NOT EXISTS (SELECT 1 FROM MvtTransaction m WHERE m.pkey = v.lg_PREENREGISTREMENT_ID);

-- 4. Coupure de courant du SERVEUR (10/12 vers 09:02) : ventes touchées entre 08:45 et 09:10.
--    Une vente « is_Process » ici est restée ouverte : la retrouver à l'écran (ventes en cours ou en attente)
--    et la terminer ou l'abandonner. Une vente « is_Closed » doit avoir mvt = 1.
SELECT v.str_REF AS vente, v.str_REF_TICKET AS ticket, v.str_STATUT AS statut, v.int_PRICE AS montant,
       v.str_POSTE AS poste, u.str_LOGIN AS utilisateur, v.dt_CREATED AS creee_le, v.dt_UPDATED AS modifiee_le,
       (SELECT COUNT(*) FROM MvtTransaction m WHERE m.pkey = v.lg_PREENREGISTREMENT_ID) AS mvt
FROM t_preenregistrement v
LEFT JOIN t_user u ON u.lg_USER_ID = v.lg_USER_ID
WHERE v.b_IS_CANCEL = 0
  AND v.dt_UPDATED BETWEEN '2026-12-10 08:45:00' AND '2026-12-10 09:10:00'
ORDER BY v.dt_UPDATED;
