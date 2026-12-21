-- divo (version 5.9.6) : controles en lecture seule sur les doublons de code et l'inventaire de fin d'exercice.
-- Aucune ecriture. Remplacer @inventaire par l'identifiant voulu (t_inventaire.lg_INVENTAIRE_ID).
SET @inventaire := '16121913174635898484';

-- A) Fiches qui partagent le meme code CIP (tous statuts), avec stock et ventes de l'annee
SELECT f.int_CIP AS cip, f.str_NAME AS produit, f.str_STATUT AS statut, f.int_PRICE AS prix_vente,
       f.int_PAF AS prix_achat, s.int_NUMBER_AVAILABLE AS stock, DATE(f.dt_CREATED) AS creee_le,
       (SELECT COUNT(*) FROM t_preenregistrement_detail d
         WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND d.dt_CREATED >= '2026-01-01') AS ventes_2026
FROM t_famille f
LEFT JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
WHERE f.int_CIP IN (SELECT int_CIP FROM t_famille GROUP BY int_CIP HAVING COUNT(*) > 1)
ORDER BY f.int_CIP, f.str_STATUT;

-- B) Code grossiste d'une fiche active qui est le CIP d'une AUTRE fiche active
SELECT DISTINCT f.int_CIP AS cip_fiche, f.str_NAME AS fiche, g.str_CODE_ARTICLE AS code_grossiste,
       o.str_NAME AS fiche_qui_porte_ce_cip
FROM t_famille_grossiste g
JOIN t_famille f ON f.lg_FAMILLE_ID = g.lg_FAMILLE_ID
JOIN t_famille o ON o.int_CIP = g.str_CODE_ARTICLE AND o.lg_FAMILLE_ID <> f.lg_FAMILLE_ID
WHERE f.str_STATUT = 'enable' AND o.str_STATUT = 'enable' AND g.str_STATUT = 'enable'
  AND f.int_CIP <> o.int_CIP
ORDER BY g.str_CODE_ARTICLE;

-- C) Fiches actives avec plusieurs lignes pour un meme grossiste
SELECT f.int_CIP AS cip, f.str_NAME AS produit, COUNT(*) AS lignes,
       GROUP_CONCAT(DISTINCT g.str_CODE_ARTICLE) AS codes
FROM t_famille_grossiste g JOIN t_famille f ON f.lg_FAMILLE_ID = g.lg_FAMILLE_ID
WHERE f.str_STATUT = 'enable' AND g.str_STATUT = 'enable'
GROUP BY g.lg_GROSSISTE_ID, g.lg_FAMILLE_ID, f.int_CIP, f.str_NAME
HAVING COUNT(*) > 1
ORDER BY COUNT(DISTINCT g.str_CODE_ARTICLE) DESC, f.str_NAME;

-- D) Fiches desactivees qui gardent du stock (absentes de l'inventaire)
SELECT f.int_CIP AS cip, f.str_NAME AS produit, s.int_NUMBER_AVAILABLE AS stock,
       s.int_NUMBER_AVAILABLE * f.int_PAF AS valeur_achat, DATE(f.dt_UPDATED) AS desactivee_le
FROM t_famille f
JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
WHERE f.str_STATUT = 'disable' AND s.str_STATUT <> 'delete' AND s.int_NUMBER_AVAILABLE <> 0
ORDER BY ABS(s.int_NUMBER_AVAILABLE * f.int_PAF) DESC;

-- E) Details actifs dont la boite est introuvable ou inactive
SELECT d.int_CIP AS cip_detail, d.str_NAME AS detail, p.int_CIP AS cip_boite, p.str_STATUT AS statut_boite
FROM t_famille d LEFT JOIN t_famille p ON p.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID
WHERE d.str_STATUT = 'enable' AND d.bool_DECONDITIONNE = 1
  AND (p.lg_FAMILLE_ID IS NULL OR p.str_STATUT <> 'enable')
ORDER BY d.str_NAME;

-- F) Inventaire : ecarts, du plus lourd au plus leger (valeur d'achat)
SELECT f.int_CIP AS cip, f.str_NAME AS produit, i.int_NUMBER_INIT AS stock_avant, i.int_NUMBER AS stock_compte,
       i.int_NUMBER - i.int_NUMBER_INIT AS ecart, (i.int_NUMBER - i.int_NUMBER_INIT) * f.int_PAF AS valeur_achat,
       IF(i.int_NUMBER = 0 AND i.int_NUMBER_INIT > 0, 'compte a zero', '') AS remarque
FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID
WHERE i.lg_INVENTAIRE_ID = @inventaire AND i.int_NUMBER <> i.int_NUMBER_INIT
ORDER BY ABS((i.int_NUMBER - i.int_NUMBER_INIT) * f.int_PAF) DESC;

-- G) Inventaire : couples boite / detail en ecarts de sens opposes
SELECT p.int_CIP AS cip_boite, p.str_NAME AS boite, ip.int_NUMBER - ip.int_NUMBER_INIT AS ecart_boite,
       d.int_NUMBERDETAIL AS unites_par_boite, i.int_NUMBER - i.int_NUMBER_INIT AS ecart_detail
FROM t_inventaire_famille i
JOIN t_famille d ON d.lg_FAMILLE_ID = i.lg_FAMILLE_ID AND d.bool_DECONDITIONNE = 1
JOIN t_famille p ON p.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID
JOIN t_inventaire_famille ip ON ip.lg_FAMILLE_ID = p.lg_FAMILLE_ID AND ip.lg_INVENTAIRE_ID = @inventaire
WHERE i.lg_INVENTAIRE_ID = @inventaire
  AND SIGN(i.int_NUMBER - i.int_NUMBER_INIT) * SIGN(ip.int_NUMBER - ip.int_NUMBER_INIT) = -1
ORDER BY p.str_NAME;

-- H) Inventaires ouverts jamais clotures
SELECT v.lg_INVENTAIRE_ID, v.str_NAME, v.dt_CREATED,
       (SELECT COUNT(*) FROM t_inventaire_famille i WHERE i.lg_INVENTAIRE_ID = v.lg_INVENTAIRE_ID) AS lignes
FROM t_inventaire v WHERE v.str_STATUT = 'enable' ORDER BY v.dt_CREATED DESC;
