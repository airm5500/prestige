-- Ticket monnaie, retour du 03/12/2026 : l'accord d'un responsable (plafond depasse a la creation, remboursement
-- au-dela du plafond) se donne par son badge RH, suivi du code PIN si KEY_CONNEXION_BADGE_PIN vaut 1, ou par son
-- identifiant et son code PIN ; plus par mot de passe. La caisse reste ouverte au nom de l'operateur.
-- Chaque essai est garde ici, accepte ou refuse (le code a taper n'est pas un refus) : operation, ticket, vente,
-- montant, operateur, responsable (connu ou non), moyen, motif du refus, poste. Ni le contenu du badge ni le code ne
-- sont jamais ecrits. Relu par l'historique du ticket et l'onglet « Accords » du menu « Tickets monnaie ».
-- Aucune cle etrangere : un refus est ecrit dans sa propre transaction alors que le ticket est verrouille par la
-- demande en cours (une cle etrangere attendrait ce verrou).
CREATE TABLE IF NOT EXISTS ticket_monnaie_accord (
    id              VARCHAR(40)  NOT NULL,
    operation       VARCHAR(20)  NOT NULL,
    ticket_id       VARCHAR(40)  NULL DEFAULT NULL,
    ticket_numero   VARCHAR(40)  NULL DEFAULT NULL,
    vente_id        VARCHAR(40)  NULL DEFAULT NULL,
    montant         INT          NOT NULL,
    operateur_id    VARCHAR(40)  NOT NULL,
    approbateur_id  VARCHAR(40)  NULL DEFAULT NULL,
    moyen           VARCHAR(20)  NOT NULL,
    resultat        VARCHAR(10)  NOT NULL,
    motif           VARCHAR(20)  NULL DEFAULT NULL,
    poste           VARCHAR(100) NULL DEFAULT NULL,
    created_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ticket_monnaie_accord_date (created_at),
    KEY idx_ticket_monnaie_accord_ticket (ticket_id),
    CONSTRAINT ck_ticket_monnaie_accord_operation CHECK (operation IN ('CREATION', 'REMBOURSEMENT')),
    CONSTRAINT ck_ticket_monnaie_accord_moyen CHECK (moyen IN ('BADGE', 'BADGE_PIN', 'IDENTIFIANT_PIN')),
    CONSTRAINT ck_ticket_monnaie_accord_resultat CHECK (resultat IN ('ACCEPTE', 'REFUSE')),
    CONSTRAINT ck_ticket_monnaie_accord_motif CHECK ((resultat = 'ACCEPTE' AND motif IS NULL)
        OR (resultat = 'REFUSE' AND motif IS NOT NULL))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
