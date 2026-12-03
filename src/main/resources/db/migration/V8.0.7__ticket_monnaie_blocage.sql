-- Ticket monnaie, lot 7 (analyse du 02/12/2026) : blocage temporaire d'un ticket conteste. Le blocage et le deblocage
-- ne changent pas le solde (ce ne sont pas des mouvements) : leur historique, avec le motif obligatoire et l'auteur,
-- est garde ici et relu par la fiche du ticket. Le droit P_TICKET_MONNAIE_CORRIGER (V8.0.4) les autorise.
CREATE TABLE IF NOT EXISTS ticket_monnaie_blocage (
    id             VARCHAR(40)  NOT NULL,
    ticket_id      VARCHAR(40)  NOT NULL,
    bloque         TINYINT      NOT NULL,
    statut_avant   VARCHAR(20)  NOT NULL,
    statut_apres   VARCHAR(20)  NOT NULL,
    user_id        VARCHAR(40)  NOT NULL,
    motif          VARCHAR(255) NOT NULL,
    created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ticket_monnaie_blocage_ticket (ticket_id, created_at),
    CONSTRAINT fk_ticket_monnaie_blocage_ticket FOREIGN KEY (ticket_id) REFERENCES ticket_monnaie (id),
    CONSTRAINT ck_ticket_monnaie_blocage CHECK (bloque IN (0, 1))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
