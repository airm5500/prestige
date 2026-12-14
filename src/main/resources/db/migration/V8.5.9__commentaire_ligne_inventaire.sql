-- Retour du 13/12 : commentaire facultatif par ligne d'inventaire (correction a faire, a ne pas oublier), saisi par
-- le badge de la ligne dans l'ecran de saisie et imprime par le filtre « Lignes commentées ».
-- Colonne en fin de table, sans valeur par defaut : ajout instantane (MariaDB 10.3 et plus), la table n'est pas
-- reecrite. Lue avec la ligne (entite TInventaireFamille), aucune requete de plus a l'affichage. Rejouable.

ALTER TABLE t_inventaire_famille ADD COLUMN IF NOT EXISTS str_COMMENTAIRE VARCHAR(255) NULL;
