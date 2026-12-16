-- Demande du 16/12, contre-verification Codex : une ligne de BL aux codes contradictoires garde, sur sa trace
-- d'import, les produits entre lesquels choisir et ses unites gratuites. Le choix fait dans la reconciliation porte sur
-- cette trace precise (identifiant), avec sa quantite, son prix et ses UG : une ligne n'est ajoutee qu'une fois, et
-- deux lignes du meme code restent distinctes. Rejouable.
ALTER TABLE ligne_import_grossiste
    ADD COLUMN IF NOT EXISTS candidats VARCHAR(2000) NULL AFTER lg_FAMILLE_ID,
    ADD COLUMN IF NOT EXISTS ug        INT           NULL AFTER quantite;
