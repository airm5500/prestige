-- Lenteurs du 29/11 : impression detaillee de la feuille de match et achats de la periode.
--
-- Les lignes de BL d'un produit etaient lues par l'index sur le seul produit, puis filtrees sur la date : derniere
-- entree de 5 000 produits 5,0 s, entrees des 3 derniers mois 1,2 s (appaul, 600 000 lignes de BL). Avec l'index
-- (produit, date) : 2,4 s et 0,4 s. Aucune donnee modifiee ; creation en ligne (1 s sur appaul).
CREATE INDEX IF NOT EXISTS idx_bld_famille_date ON t_bon_livraison_detail (lg_FAMILLE_ID, dt_UPDATED) ALGORITHM=INPLACE LOCK=NONE;
