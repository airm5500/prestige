-- Demande du 13/12 (ferke) : consulter et reprendre les echecs d'une MAJ rapide ou d'une mise en place de la reserve.
-- dt_ECHEC : date du dernier refus de validation d'une ligne. A la sortie de la MAJ (Terminer ou Abandonner), une
-- ligne non validee qui a ete refusee passe au statut ECHEC au lieu d'etre supprimee ; « Reprendre les echecs » la
-- recopie dans une nouvelle MAJ et la passe au statut REPRISE.
ALTER TABLE maj_rapide_reserve_ligne ADD COLUMN IF NOT EXISTS dt_ECHEC DATETIME NULL;
