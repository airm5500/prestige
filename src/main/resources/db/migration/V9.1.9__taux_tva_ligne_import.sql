-- Demande du 28/12 : taux de TVA de la ligne dans le fichier du grossiste. « Créer BL » calcule la TVA avec ce taux et le
-- met sur la fiche du produit s'il en differe. NULL : fichier sans TVA, taux illisible, ligne d'unites gratuites, ou taux
-- corrige a la main dans la commande (la correction de l'officine prime). Rejouable.
ALTER TABLE ligne_import_grossiste ADD COLUMN IF NOT EXISTS taux_tva SMALLINT NULL;
