-- Plan du 27/12, point 8 : produits manquants chez un grossiste, notes a la main dans la liste des ruptures.
-- origine : MANUELLE pour une saisie ; NULL pour une rupture venue de PharmaML ou d'une fusion (comme avant).
ALTER TABLE rupture ADD COLUMN IF NOT EXISTS origine VARCHAR(12) NULL;
-- le commentaire de la saisie est range dans la colonne motif, deja affichee par la liste
ALTER TABLE rupture_detail
    ADD COLUMN IF NOT EXISTS saisiPar VARCHAR(40) NULL COMMENT 'utilisateur de la saisie manuelle',
    ADD COLUMN IF NOT EXISTS dtSaisie DATETIME NULL COMMENT 'date et heure de la saisie manuelle';
