-- Demande du 16/12 (suivi, point 2) : association d'une ligne de BL non reconnue, sure et reversible. La trace
-- d'import de la ligne garde ce que l'association a fait (quantite, UG, montant ajoutes a la ligne de commande, ligne
-- creee ou non, codes de la fiche avant et apres), pour que « Defaire » le retire exactement. NULL pour les lignes non
-- associees et pour les associations faites avant cette version (qui ne peuvent pas etre defaites). Rejouable.
ALTER TABLE ligne_import_grossiste ADD COLUMN IF NOT EXISTS association TEXT NULL;
