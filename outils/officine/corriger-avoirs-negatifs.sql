-- PLAN DU 27/12, POINT 6 : LIGNES DE VENTE « PLUS SERVI QUE DEMANDE » (AVOIR NEGATIF).
--
-- Cause : quantite ramenee de 2 a 1 puis prix modifie avant le rechargement de la ligne ; l'ancienne quantite servie
-- (2) repartait. Corrige dans l'application (ecran et serveur). Ce script remet les lignes deja enregistrees :
-- quantite servie = quantite demandee, avoir = 0. Aucun montant, aucun stock n'est touche.
-- Sauvegarder la base, puis lancer en dehors des heures de vente. Rejouable : la seconde fois, rien ne change.

-- 1. ce qui sera corrige
SELECT p.str_REF AS vente, DATE(p.dt_UPDATED) AS jour, f.int_CIP AS cip, d.int_QUANTITY AS demande,
       d.int_QUANTITY_SERVED AS servi, d.int_AVOIR AS avoir
  FROM t_preenregistrement_detail d
  JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID
  JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
 WHERE d.int_QUANTITY > 0 AND d.int_AVOIR < 0 AND d.int_QUANTITY_SERVED > d.int_QUANTITY
   AND p.str_STATUT = 'is_Closed' AND COALESCE(p.b_IS_CANCEL, 0) = 0 AND p.int_PRICE > 0
 ORDER BY p.dt_UPDATED;

-- 2. correction
START TRANSACTION;
UPDATE t_preenregistrement_detail d
  JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID
   SET d.int_QUANTITY_SERVED = d.int_QUANTITY, d.int_AVOIR = 0
 WHERE d.int_QUANTITY > 0 AND d.int_AVOIR < 0 AND d.int_QUANTITY_SERVED > d.int_QUANTITY
   AND p.str_STATUT = 'is_Closed' AND COALESCE(p.b_IS_CANCEL, 0) = 0 AND p.int_PRICE > 0;
COMMIT;

-- 3. controle : 0 attendu
SELECT COUNT(*) AS restantes
  FROM t_preenregistrement_detail d
  JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID
 WHERE d.int_QUANTITY > 0 AND d.int_AVOIR < 0 AND d.int_QUANTITY_SERVED > d.int_QUANTITY
   AND p.str_STATUT = 'is_Closed' AND COALESCE(p.b_IS_CANCEL, 0) = 0 AND p.int_PRICE > 0;
