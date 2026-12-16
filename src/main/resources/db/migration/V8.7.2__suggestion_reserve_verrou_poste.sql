-- Plan du 15/12 (suite, 16/12) : une suggestion de reserve ne s'ouvre en saisie que sur un seul poste. Le verrou de
-- saisie retenait seulement l'utilisateur : le meme utilisateur l'ouvrait sur deux postes. Il retient aussi le poste :
--  - str_POSTE_VERROU : identifiant du poste (nom saisi sur le poste, sinon son adresse IP), compare a l'ouverture ;
--  - str_POSTE_VERROU_NOM : nom affiche dans le message « X a deja ouvert cette suggestion sur le poste P ».
-- Ecrites et relues par SuggestionReserveServiceImpl (ouvrirPourTraitement, verifierVerrou, libererVerrou).
-- Aucune donnee client.
ALTER TABLE t_suggestion_reserve
    ADD COLUMN IF NOT EXISTS str_POSTE_VERROU VARCHAR(100) NULL,
    ADD COLUMN IF NOT EXISTS str_POSTE_VERROU_NOM VARCHAR(100) NULL;
