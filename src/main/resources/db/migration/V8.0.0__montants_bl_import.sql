-- =====================================================================
-- Demande du 01/12 (lot C) : creation des bons de livraison en lot depuis les commandes importees.
-- Montants d'en-tete du BL lus dans le fichier a l'import (DPCI, UBIPHARM), comme au pied de la facture :
--   int_MHT_BL_IMPORT : somme des quantites payees x prix d'achat ;
--   int_TVA_BL_IMPORT : somme, par taux, de l'arrondi de (base HT x taux / 100) ; NULL si un taux est illisible.
-- NULL pour les commandes saisies a la main ou importees avant ce changement : leur BL se cree par « Créer BL ».
-- Lus par la fenetre « Créer les BL importés » (api/v1/commande/import-bl/bl-a-creer). Rejouable.
-- =====================================================================
ALTER TABLE t_order ADD COLUMN IF NOT EXISTS int_MHT_BL_IMPORT BIGINT NULL;
ALTER TABLE t_order ADD COLUMN IF NOT EXISTS int_TVA_BL_IMPORT BIGINT NULL;
