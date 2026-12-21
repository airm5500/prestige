-- Plan du 20/12/2026, point 2 : fusion de suggestions de reappro (bouton FUSIONNER).
-- Les suggestions versees dans une autre ne sont plus supprimees : elles restent, sans ligne, au statut « fusionnee ».
-- Cette table garde la provenance de chaque fusion : une ligne par suggestion fusionnee (la cible comprise, ordre 0),
-- avec sa reference, son statut et son mode de commande d'origine, ses lignes et quantites, la date et l'auteur.
-- Lue par la liste des suggestions (bulle (i) de la cible, « fusionnée dans R » de la source). La cible reste
-- modifiable (decision du 21/12) ; la bulle survit a la modification et a la reouverture.
-- Une fusion = un lot (str_LOT, croissant dans le temps) : une cible fusionnee deux fois affiche le dernier lot.
-- Meme jeu de caracteres que t_suggestion_order (comparaisons d'identifiants sans conversion). Rejouable.
CREATE TABLE IF NOT EXISTS `t_suggestion_fusion` (
    `lg_ID` VARCHAR(40) NOT NULL,
    `str_LOT` VARCHAR(60) NOT NULL,
    `lg_CIBLE_ID` VARCHAR(40) NOT NULL,
    `str_REF_CIBLE` VARCHAR(20) NULL,
    `lg_SOURCE_ID` VARCHAR(40) NOT NULL,
    `str_REF` VARCHAR(20) NULL,
    `str_STATUT_ORIGINE` VARCHAR(20) NULL,
    `str_MODE_ORIGINE` VARCHAR(20) NULL,
    `int_ORDRE` INT NOT NULL DEFAULT 0,
    `int_LIGNES` INT NOT NULL DEFAULT 0,
    `int_QUANTITE` INT NOT NULL DEFAULT 0,
    `dt_FUSION` DATETIME NOT NULL,
    `lg_USER_ID` VARCHAR(40) NULL,
    PRIMARY KEY (`lg_ID`),
    KEY `ix_suggestion_fusion_cible` (`lg_CIBLE_ID`, `str_LOT`),
    KEY `ix_suggestion_fusion_source` (`lg_SOURCE_ID`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8 COLLATE = utf8_general_ci;

-- Decision du 21/12 : garde-fou contre la commande en double. Une cible qui contient des lignes deja commandees (une
-- source commandee, ou une source qui en contenait elle-meme) garde ici la date et le mode de chaque commande
-- d'origine (« jj/mm/aaaa US MODE », separees par RS). Lu par la liste (bouton de commande en deux clics) et par la
-- saisie (une cible « cloturee » issue de commandees repasse « manuelle » a la premiere modification). Rejouable.
ALTER TABLE `t_suggestion_order` ADD COLUMN IF NOT EXISTS `str_DEJA_COMMANDEE` VARCHAR(1000) NULL;

-- Controle de coherence du Centre de support « Suggestion de commande sans ligne de detail » : une suggestion
-- fusionnee est gardee sans ligne par construction, ce n'est pas une anomalie. Rejouable (sans effet la seconde fois).
UPDATE t_support_controle
   SET requete_sql = REPLACE(requete_sql, 'WHERE s.str_STATUT <> ''delete'' AND d.lg_SUGGESTION_ORDER_DETAILS_ID IS NULL',
                             'WHERE s.str_STATUT NOT IN (''delete'', ''fusionnee'') AND d.lg_SUGGESTION_ORDER_DETAILS_ID IS NULL'),
       modified_at = NOW()
 WHERE code = 'SUGGESTION_SANS_DETAIL'
   AND requete_sql LIKE '%WHERE s.str_STATUT <> ''delete'' AND d.lg_SUGGESTION_ORDER_DETAILS_ID IS NULL%';
