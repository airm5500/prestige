-- =====================================================================
-- Capitale, 30/11 (analyse du 01/12) : lenteur a l'ajout de produit et a la validation des ventes.
--
-- V7.6.48 a cree marquer_mois_vente(p_vente VARCHAR(100)). MariaDB donne au parametre le jeu de caracteres de la BASE
-- au moment de la creation. Dans une base creee en utf8mb4 (SERVEURHP), alors que lg_PREENREGISTREMENT_ID est en
-- utf8mb3, la comparaison convertit la colonne : la cle n'est plus utilisee, et le declencheur lit et verrouille TOUTES
-- les ventes a chaque ligne de vente, mouvement de caisse ou reglement ecrit (jusqu'a 986 507 verrous ; 40 interblocages
-- et 10 clotures en echec le 30/11).
--
-- Correction : la valeur cherchee est convertie dans le jeu et la collation de la colonne, quel que soit le jeu de la
-- base. La lecture repasse par la cle (une ligne, un verrou). Si une installation avait une autre collation sur cette
-- colonne (aucune connue), l'erreur 1267 est rattrapee et la lecture d'avant est faite : jamais d'echec d'ecriture
-- d'une vente.
-- Comportement inchange : meme date lue, memes mois notes dans t_journal_mois_modifie.
-- CREATE OR REPLACE : la procedure est remplacee d'un seul coup, sans instant ou elle manque aux declencheurs.
-- Lecteurs : declencheurs de V7.6.48 ; test : src/test/e2e/lenteurs-capitale/test-marquer-mois-vente-cle.js
-- =====================================================================

DELIMITER $$

CREATE OR REPLACE PROCEDURE marquer_mois_vente(IN p_vente VARCHAR(100))
BEGIN
    DECLARE v_date DATETIME DEFAULT NULL;
    DECLARE v_autre_collation TINYINT DEFAULT 0;
    IF p_vente IS NOT NULL THEN
        BEGIN
            DECLARE CONTINUE HANDLER FOR 1267 SET v_autre_collation = 1;
            SET v_date = (SELECT dt_UPDATED FROM t_preenregistrement
                          WHERE lg_PREENREGISTREMENT_ID = CONVERT(p_vente USING utf8mb3) COLLATE utf8mb3_general_ci LIMIT 1);
        END;
        IF v_autre_collation = 1 THEN
            SET v_date = (SELECT dt_UPDATED FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = p_vente LIMIT 1);
        END IF;
        CALL marquer_mois_modifie(v_date, 0);
    END IF;
END$$

DELIMITER ;
