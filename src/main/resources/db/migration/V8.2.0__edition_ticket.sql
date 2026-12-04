-- Plan du 03/12/2026, point 14 : « DUPLICATA » sur toute reimpression d'un ticket, jamais sur la premiere edition.
-- Meme principe que le ticket monnaie (ticket_monnaie_impression) : chaque impression reelle d'un ticket de vente
-- comptant, d'avoir, de depot, de reglement de differe ou de facture est tracee ici, jamais l'apercu. La premiere est
-- « ORIGINAL », les suivantes « DUPLICATA ». Les deux exemplaires sortis a la cloture forment UNE edition (une ligne).
--
-- La ligne « DEBUT » date la mise en service : un document plus ancien n'a aucune trace mais a deja ete imprime a sa
-- cloture ; sa reimpression porte donc « DUPLICATA ».
CREATE TABLE IF NOT EXISTS ticket_edition (
    id          VARCHAR(40) NOT NULL,
    document    VARCHAR(20) NOT NULL,
    document_id VARCHAR(40) NOT NULL,
    type        VARCHAR(20) NOT NULL,
    user_id     VARCHAR(40) NOT NULL,
    created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ticket_edition_document (document, document_id),
    CONSTRAINT ck_ticket_edition_type CHECK (type IN ('ORIGINAL', 'DUPLICATA', 'DEBUT'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

INSERT INTO ticket_edition (id, document, document_id, type, user_id)
SELECT 'DEBUT', 'DEBUT', '-', 'DEBUT', '-' FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM ticket_edition WHERE id = 'DEBUT');
