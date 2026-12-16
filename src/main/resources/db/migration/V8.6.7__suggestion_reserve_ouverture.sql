-- Plan du 15/12, point 5 : date de la premiere ouverture d'une suggestion de reserve pour traitement. Une suggestion
-- automatique ouverte par un utilisateur ne recoit plus de produits : ce qui arrive ensuite va dans une nouvelle
-- suggestion, comme les suggestions de commande prises en main. Les suggestions deja en cours (EN_COURS) sont ouvertes
-- par definition ; les autres le seront a leur prochaine ouverture.
-- Colonne en fin de table, sans valeur par defaut : ajout instantane (MariaDB 10.3 et plus). Lue par la requete
-- TSuggestionReserve.findOuverteAuto. Rejouable.

ALTER TABLE t_suggestion_reserve ADD COLUMN IF NOT EXISTS dt_OUVERTURE DATETIME NULL;

-- Contre-verification de Codex : une suggestion tenue ouverte par un utilisateur au moment de la mise a jour (verrou
-- pose) compte comme ouverte.
UPDATE t_suggestion_reserve SET dt_OUVERTURE = dt_VERROU WHERE dt_OUVERTURE IS NULL AND dt_VERROU IS NOT NULL;
