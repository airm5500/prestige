-- Configuration des fichiers grossiste (demande du 23/12/2026) : modeles d'importation regles par l'utilisateur dans le
-- menu Grossiste. « reglage » : JSON lu par fileupload.ModeleFichier (separateur, titres, colonne de chaque rubrique).
-- Un modele supprime garde sa ligne (statut « delete »). Rejouable.
CREATE TABLE IF NOT EXISTS modele_fichier_grossiste (
    id              VARCHAR(40)  NOT NULL,
    lg_GROSSISTE_ID VARCHAR(40)  NOT NULL,
    sens            VARCHAR(10)  NOT NULL DEFAULT 'IMPORT' COMMENT 'IMPORT ; EXPORT reserve a la suite',
    nom             VARCHAR(60)  NOT NULL,
    reglage         TEXT         NOT NULL,
    statut          VARCHAR(20)  NOT NULL DEFAULT 'enable',
    lg_USER_ID      VARCHAR(40)  NULL COMMENT 'auteur de la derniere modification',
    created_at      DATETIME     NOT NULL,
    updated_at      DATETIME     NOT NULL,
    PRIMARY KEY (id),
    KEY idx_modele_fichier_grossiste (lg_GROSSISTE_ID, sens, statut)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
