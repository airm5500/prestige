-- Livre non facture : stock lu a la facture. L'annulation d'une facture rejoue les entrees et les factures du produit ;
-- il lui faut le stock de ce moment et le nombre de boites de la ligne qui pouvaient encore y etre.
-- Rejouable.
ALTER TABLE t_bl_non_facture_operation
    ADD COLUMN IF NOT EXISTS stock INT NULL COMMENT 'stock du produit a la facture ; NULL : prix prevu, rien a corriger',
    ADD COLUMN IF NOT EXISTS presentes INT NULL COMMENT 'boites de la ligne encore possibles en stock : plus bas stock depuis son entree';
UPDATE t_bl_non_facture_operation SET stock = 0, presentes = 0
 WHERE stock IS NULL AND type = 'FACTURE' AND prix <> prix_prevu AND valorisees = 0;
UPDATE t_bl_non_facture_operation SET stock = valorisees, presentes = valorisees
 WHERE stock IS NULL AND type = 'FACTURE' AND prix <> prix_prevu;
