-- Bons de livraison dont la TVA enregistree ne correspond pas a leurs produits.
-- LECTURE SEULE : cette requete ne modifie rien.
-- Changer seulement les deux dates ci-dessous (debut inclus, fin exclue).
-- Une ligne par bon ; ecart positif = TVA trop forte, negatif = TVA trop faible.
-- Tolerance : 100 F + 10 % de la TVA calculee. Le taux utilise est celui de la fiche article AUJOURD'HUI :
-- un bon liste est a verifier sur sa facture papier, il n'est pas forcement faux.
-- Meme regle que l'ecran « Bons a verifier » du recap TVA : unites gratuites exclues ; quantites commandees ou
-- recues, selon celles dont le montant est le plus proche du HT du bon.
SET @DEBUT := '2025-01-01';
SET @FIN   := '2026-01-01';

SELECT x.grossiste, x.numero_bl, x.date_livraison, x.commande, x.montant_ht, x.tva_enregistree, x.tva_calculee,
       x.tva_enregistree - x.tva_calculee AS ecart, x.montant_ttc, x.ht_produits_taxables,
       CASE WHEN x.tva_enregistree = 0 THEN 'TVA a zero, produits taxables'
            WHEN x.ht_produits_taxables = 0 THEN 'TVA sans produit taxable'
            WHEN x.tva_enregistree > x.montant_ht * 0.18 + 100 THEN 'TVA superieure a 18 % du HT'
            WHEN x.tva_enregistree > x.tva_calculee THEN 'TVA trop forte'
            ELSE 'TVA trop faible' END AS motif
FROM (
    SELECT y.*, CASE WHEN y.recue THEN y.taxe_recue ELSE y.taxe_cmd END AS tva_calculee,
           CASE WHEN y.recue THEN y.taxable_recu ELSE y.taxable_cmd END AS ht_produits_taxables
    FROM (
        SELECT z.*, z.ht_recu <> 0 AND ABS(z.montant_ht - z.ht_recu) < ABS(z.montant_ht - z.ht_cmd) AS recue
        FROM (
            SELECT g.str_LIBELLE AS grossiste, b.str_REF_LIVRAISON AS numero_bl,
                   DATE(b.dt_DATE_LIVRAISON) AS date_livraison, o.str_REF_ORDER AS commande,
                   COALESCE(b.int_MHT, 0) AS montant_ht, COALESCE(b.int_TVA, 0) AS tva_enregistree,
                   b.int_HTTC AS montant_ttc,
                   SUM(l.cmd) AS ht_cmd, SUM(l.recu) AS ht_recu,
                   SUM(IF(l.taux > 0, l.cmd, 0)) AS taxable_cmd, SUM(IF(l.taux > 0, l.recu, 0)) AS taxable_recu,
                   ROUND(SUM(l.cmd * l.taux) / 100) AS taxe_cmd, ROUND(SUM(l.recu * l.taux) / 100) AS taxe_recue
            FROM t_bon_livraison b
            JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID AND u.lg_EMPLACEMENT_ID = '1'
            JOIN (SELECT d.lg_BON_LIVRAISON_ID AS bl, COALESCE(t.int_VALUE, 0) AS taux,
                         COALESCE(d.int_QTE_CMDE, 0) * COALESCE(d.int_PAF, 0) AS cmd,
                         (COALESCE(d.int_QTE_RECUE, 0) - COALESCE(d.int_QTE_UG, 0)) * COALESCE(d.int_PAF, 0) AS recu
                  FROM t_bon_livraison b2
                  JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b2.lg_BON_LIVRAISON_ID
                  JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
                  LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID
                  WHERE b2.dt_DATE_LIVRAISON >= @DEBUT AND b2.dt_DATE_LIVRAISON < @FIN) l
              ON l.bl = b.lg_BON_LIVRAISON_ID
            LEFT JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID
            LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID
            WHERE b.str_STATUT = 'is_Closed' AND b.dt_DATE_LIVRAISON >= @DEBUT AND b.dt_DATE_LIVRAISON < @FIN
            GROUP BY b.lg_BON_LIVRAISON_ID
        ) z
    ) y
) x
WHERE ABS(x.tva_enregistree - x.tva_calculee) > 100 + 0.10 * x.tva_calculee
ORDER BY ABS(x.tva_enregistree - x.tva_calculee) DESC;
