-- Ticket monnaie, retour du 03/12/2026 : sans badge, le responsable donne son accord par son code PIN seul (le code
-- est unique, il dit a qui il appartient) ; l'identifiant n'est plus accepte. Nouveau moyen trace : PIN. Les anciennes
-- traces IDENTIFIANT_PIN restent lisibles.
ALTER TABLE ticket_monnaie_accord DROP CONSTRAINT ck_ticket_monnaie_accord_moyen;
ALTER TABLE ticket_monnaie_accord ADD CONSTRAINT ck_ticket_monnaie_accord_moyen
    CHECK (moyen IN ('BADGE', 'BADGE_PIN', 'PIN', 'IDENTIFIANT_PIN'));
