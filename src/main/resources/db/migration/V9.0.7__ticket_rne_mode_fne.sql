-- Ticket RNE relie au choix Production / Test du menu « Parametres FNE » (25/12) : mode de l'envoi de chaque ticket.
-- Vide : ticket d'avant ce reglage, donc de Production. Rejouable.
ALTER TABLE t_rne_vente ADD COLUMN IF NOT EXISTS mode VARCHAR(10) NULL AFTER statut;
