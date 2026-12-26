-- Bons de livraison dont la TVA enregistree ne correspond pas a leurs produits.
-- LECTURE SEULE : cette requete ne modifie rien.
-- Changer seulement les deux dates ci-dessous (debut inclus, fin exclue).
-- Une ligne par bon ; ecart positif = TVA trop forte, negatif = TVA trop faible.
-- Tolerance : 100 F + 10 % de la TVA calculee. Le taux utilise est celui de la fiche article AUJOURD'HUI :
-- un bon liste est a verifier sur sa facture papier, il n'est pas forcement faux.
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
    SELECT g.str_LIBELLE AS grossiste, b.str_REF_LIVRAISON AS numero_bl, DATE(b.dt_DATE_LIVRAISON) AS date_livraison,
           o.str_REF_ORDER AS commande, b.int_MHT AS montant_ht, COALESCE(b.int_TVA, 0) AS tva_enregistree,
           ROUND(SUM(d.int_QTE_RECUE * d.int_PAF * COALESCE(t.int_VALUE, 0) / 100)) AS tva_calculee,
           b.int_HTTC AS montant_ttc,
           SUM(CASE WHEN t.int_VALUE > 0 THEN d.int_QTE_RECUE * d.int_PAF ELSE 0 END) AS ht_produits_taxables
    FROM t_bon_livraison b
    JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID AND u.lg_EMPLACEMENT_ID = '1'
    JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID
    JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
    LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID
    LEFT JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID
    LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID
    WHERE b.str_STATUT = 'is_Closed' AND b.dt_DATE_LIVRAISON >= @DEBUT AND b.dt_DATE_LIVRAISON < @FIN
    GROUP BY b.lg_BON_LIVRAISON_ID, g.str_LIBELLE, b.str_REF_LIVRAISON, b.dt_DATE_LIVRAISON, o.str_REF_ORDER,
             b.int_MHT, b.int_TVA, b.int_HTTC
) x
WHERE ABS(x.tva_enregistree - x.tva_calculee) > 100 + 0.10 * x.tva_calculee
ORDER BY ABS(x.tva_enregistree - x.tva_calculee) DESC;
