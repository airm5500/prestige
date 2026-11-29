-- Plan du 29/11, point 14 : numero du registre de l'ordonnancier, saisi par le pharmacien.
--
-- Une ligne par vente inscrite au registre (vente close rattachee a un medecin). Le numero est unique : deux ventes
-- ne portent jamais le meme. L'ecran propose le suivant (plus grand numero + 1) ; le pharmacien peut le changer.
-- Lecteurs : la grille Registre, l'edition PDF (ordonnancier_registre) et l'export Excel de l'ordonnancier.
-- Test : src/test/e2e/plan2911/test-p14-registre-ordonnancier.js (echoue sans ce script).
--
-- Rejouable : la table n'est creee que si elle manque. Aucune donnee existante n'est modifiee.

CREATE TABLE IF NOT EXISTS t_ordonnancier_registre (
    lg_PREENREGISTREMENT_ID VARCHAR(40) NOT NULL,
    int_NUMERO INT NOT NULL,
    lg_USER_ID VARCHAR(40) NULL,
    dt_SAISIE DATETIME NOT NULL,
    PRIMARY KEY (lg_PREENREGISTREMENT_ID),
    UNIQUE KEY uk_ordonnancier_registre_numero (int_NUMERO)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb3 COLLATE = utf8mb3_general_ci;
