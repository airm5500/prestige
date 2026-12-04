-- =====================================================================
-- Plan du 03/12/2026, points 8 et 17 : la question « Nettoyer la suggestion ? » ne s'affiche que pour une suggestion
-- automatique, jamais pour une suggestion creee par l'utilisateur.
--
-- Le statut ne suffit pas : ouvrir une suggestion (automatique ou manuelle) la passe en « pending »
-- (SuggestionImpl.setToPending), l'origine est perdue des la premiere ouverture. Elle est donc gardee a part :
--   AUTO     : creee automatiquement (premier statut « auto ») ;
--   MANUELLE : creee par l'utilisateur (tout autre premier statut), ou retouchee par lui (fusion, eclatement).
-- Le declencheur la pose a la creation, quel que soit le chemin (API, JSP, anciennes classes bll).
-- Historique : « is_Process » -> MANUELLE ; les autres statuts (auto, pending, cloturee, commandee) -> AUTO, faute de
-- mieux, pour garder le comportement d'avant (question posee) quand l'origine n'est pas connue.
-- Lecteur : SuggestionImpl.compterANettoyer (route suggestion/ouverture). Rejouable.
-- =====================================================================

ALTER TABLE t_suggestion_order ADD COLUMN IF NOT EXISTS str_ORIGINE VARCHAR(10) NULL;

UPDATE t_suggestion_order SET str_ORIGINE = IF(str_STATUT = 'is_Process', 'MANUELLE', 'AUTO') WHERE str_ORIGINE IS NULL;

DROP TRIGGER IF EXISTS t_suggestion_order_origine_ins;

DELIMITER $$
CREATE TRIGGER t_suggestion_order_origine_ins BEFORE INSERT ON t_suggestion_order FOR EACH ROW
BEGIN
    IF NEW.str_ORIGINE IS NULL THEN
        SET NEW.str_ORIGINE = IF(NEW.str_STATUT = 'auto', 'AUTO', 'MANUELLE');
    END IF;
END$$
DELIMITER ;
