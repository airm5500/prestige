-- Retour du 15/12 (plan du 15/12, point 2) : longueur minimale des mots de passe parametrable, 8 par defaut (valeur
-- en vigueur jusqu'ici). Entier de 4 a 64, refuse sinon par l'ecran « Gestion des parametrages ». La cle ne contient
-- pas « MOT_DE_PASSE » : elle serait prise pour un secret (valeur masquee).
INSERT IGNORE INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, str_IS_EN_KRYPTED, str_SECTION_KEY, dt_CREATED, dt_UPDATED) VALUES
 ('KEY_MDP_LONGUEUR_MIN', '8', 'Mots de passe : nombre minimal de caracteres (de 4 a 64) pour Mon compte, la creation d''un utilisateur, la reinitialisation et le mot de passe provisoire', 'CUSTOMER', 'enable', NULL, NULL, NOW(), NULL);
