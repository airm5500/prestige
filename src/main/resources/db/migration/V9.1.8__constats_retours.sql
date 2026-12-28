-- Demande du 28/12, point 5 : ce qui a ete retourne au grossiste, ligne par ligne, sur les constats de « Livré non
-- facturé ». Trace seulement : ni stock, ni montant. Rejouable.
ALTER TABLE t_constat_livraison_ligne
    ADD COLUMN IF NOT EXISTS quantite_retournee INT NOT NULL DEFAULT 0 COMMENT 'boites deja retournees, de 0 a quantite',
    ADD COLUMN IF NOT EXISTS retourne_le DATETIME NULL COMMENT 'dernier marquage du retour',
    ADD COLUMN IF NOT EXISTS retourne_par VARCHAR(40) NULL;
