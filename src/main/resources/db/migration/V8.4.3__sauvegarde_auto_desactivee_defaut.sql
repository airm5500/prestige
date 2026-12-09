-- Demande du 09/12, point 5 : la sauvegarde automatique est desactivee par defaut. Seule la valeur 1 de
-- KEY_SAUVEGARDE_ACTIVE l'active ; absente, 0 ou autre valeur, elle est coupee (SauvegardeService.estActive).
-- Explication du parametre mise a jour (ecran des parametres). Aucune valeur de t_parameters modifiee. Rejouable.
UPDATE parametre_explication
SET explication = REPLACE(explication,
        '["Absent ou autre valeur","Traité comme 1 : seule la valeur 0 coupe la sauvegarde automatique."]',
        '["Absent ou autre valeur","Traité comme 0 : sauvegarde automatique désactivée par défaut, seule la valeur 1 l''active."]')
WHERE str_KEY = 'KEY_SAUVEGARDE_ACTIVE';
