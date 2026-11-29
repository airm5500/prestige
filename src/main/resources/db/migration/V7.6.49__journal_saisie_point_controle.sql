-- Lenteur du 29/11 : ouverture du « Journal des ventes en saisie ».
-- Chaque ouverture relisait tout vente_journal_saisie et recalculait chaque empreinte (environ 200 000 lignes par an).
-- Point de contrôle : la dernière ligne vérifiée par un contrôle intact (identifiant, empreinte, lignes du journal
-- jusqu'à elle) et la date du dernier contrôle complet. L'ouverture ne vérifie plus que cette ligne, les lignes écrites
-- depuis et celles de la période affichée ; le bouton « Contrôle complet » relit tout. Une rupture efface le point.
-- Lu et écrit par VenteSaisieService (util.vente.ControleChaine).
CREATE TABLE IF NOT EXISTS vente_journal_controle (
    cle VARCHAR(20) NOT NULL,
    dernier_id BIGINT NOT NULL,
    empreinte CHAR(64) NOT NULL,
    lignes BIGINT NOT NULL,
    complet_le DATETIME NULL,
    maj_le DATETIME NOT NULL,
    PRIMARY KEY (cle)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
