package rest.service.impl;

/**
 * Ordres SQL de la cloture d'inventaire, ecrits une fois pour tout l'inventaire (retour du 13/09).
 *
 * <p>
 * Ils reprennent, ligne pour ligne, ce que faisait la procedure stockee {@code proc_clotureinentaire} de l'ancien ecran
 * : stock rayon, stock par type, date du dernier inventaire du produit, mouvement du jour cumule ({@code t_mouvement},
 * action INVENTAIRE) et instantane du jour ({@code t_mouvement_snapshot}), lignes avec ecart passees a « is_Closed ».
 * S'y ajoute l'historique {@code HMvtProduit} que les ecrans REST lisent. Tout est ensembliste : la duree ne depend
 * plus du nombre de lignes traitees une par une.
 * </p>
 *
 * <p>
 * Parametres nommes : :inventaire, :emplacement, :utilisateur, :typeStock (les ordres n'en posent que ceux qu'ils
 * citent). « Ligne avec ecart » = ligne retenue ({@code bool_INVENTAIRE = 1}) dont la quantite comptee differe de la
 * quantite initiale.
 * </p>
 */
public final class ClotureInventaireSql {

    private ClotureInventaireSql() {
    }

    private static final String LIGNES_AVEC_ECART = " i.lg_INVENTAIRE_ID = :inventaire AND i.bool_INVENTAIRE = 1"
            + " AND i.int_NUMBER <> i.int_NUMBER_INIT";

    /**
     * Verrou des reserves des lignes avec MAJ rapide, pris avant {@link #VERROU_PRODUITS} (01/01) : la reserve passe
     * toujours avant le rayon, comme dans les mouvements de reserve et la cloture d'un inventaire de reserve (qui tient
     * ses reserves, puis lit les stocks du rayon).
     */
    public static final String VERROU_RESERVE_MAJ = "SELECT STRAIGHT_JOIN COUNT(t.int_NUMBER)"
            + " FROM (SELECT i.lg_FAMILLE_ID FROM t_inventaire_famille i WHERE i.lg_INVENTAIRE_ID = :inventaire"
            + " AND i.bool_INVENTAIRE = 1 AND i.int_MAJ_QTE IS NOT NULL"
            + " ORDER BY BINARY i.lg_FAMILLE_ID LIMIT 1000000000) x"
            + " JOIN t_type_stock_famille t ON t.lg_FAMILLE_ID = x.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2'"
            + " AND t.lg_EMPLACEMENT_ID = :emplacement AND t.str_STATUT = 'enable' FOR UPDATE";

    /**
     * Verrou des produits d'un inventaire du rayon, pris avant toute ecriture (01/01) : produit par produit, dans
     * l'ordre de leur identifiant, la fiche, puis le stock, comme la vente, la reprise « livre non facture » et la
     * fusion. La cloture ecrivait tous les stocks puis toutes les fiches : une vente passee au meme moment etait
     * interrompue (erreur 1213). Toutes les lignes retenues y sont : {@link #HISTORIQUE} lit leur fiche ; mais le stock
     * d'une ligne sans ecart ni MAJ, que la cloture n'ecrit pas, reste libre. LIMIT garde le tri de la sous-requete ;
     * BINARY donne l'ordre de Java (TreeSet) ; STRAIGHT_JOIN et les colonnes lues empechent MariaDB de changer l'ordre
     * ou de retirer une table jugee inutile.
     */
    public static final String VERROU_PRODUITS = "SELECT STRAIGHT_JOIN COUNT(f.int_CIP) + COUNT(s.int_NUMBER)"
            + " FROM (SELECT i.lg_FAMILLE_ID, IF(i.int_NUMBER <> i.int_NUMBER_INIT OR i.int_MAJ_QTE IS NOT NULL,"
            + " i.lg_FAMILLE_STOCK_ID, NULL) AS stock_ecrit FROM t_inventaire_famille i"
            + " WHERE i.lg_INVENTAIRE_ID = :inventaire AND i.bool_INVENTAIRE = 1"
            + " ORDER BY BINARY i.lg_FAMILLE_ID, i.lg_FAMILLE_STOCK_ID LIMIT 1000000000) x"
            + " JOIN t_famille f ON f.lg_FAMILLE_ID = x.lg_FAMILLE_ID"
            + " LEFT JOIN t_famille_stock s ON s.lg_FAMILLE_STOCK_ID = x.stock_ecrit FOR UPDATE";

    /** Stock rayon des lignes avec ecart : quantite comptee. */
    public static final String STOCK_RAYON = "UPDATE t_famille_stock s JOIN t_inventaire_famille i"
            + " ON i.lg_FAMILLE_STOCK_ID = s.lg_FAMILLE_STOCK_ID"
            + " SET s.int_NUMBER = i.int_NUMBER, s.int_NUMBER_AVAILABLE = i.int_NUMBER, s.dt_UPDATED = NOW()" + " WHERE"
            + LIGNES_AVEC_ECART;

    /** Origine d'un mouvement de reserve ecrit par la cloture d'un inventaire de reserve. */
    public static final String ORIGINE_INVENTAIRE = "INVENTAIRE";

    /**
     * Verrou des stocks de reserve des lignes en ecart, pris avant {@link #MOUVEMENT_RESERVE} : la valeur « avant » du
     * mouvement et la valeur remplacee par {@link #STOCK_PAR_TYPE} sont la meme, meme si un transfert ou une MAJ rapide
     * arrive au meme moment (eux aussi verrouillent cette ligne).
     */
    public static final String VERROU_RESERVE = "SELECT t.lg_TYPE_STOCK_FAMILLE_ID FROM t_type_stock_famille t"
            + " JOIN t_inventaire_famille i ON i.lg_FAMILLE_ID = t.lg_FAMILLE_ID WHERE" + LIGNES_AVEC_ECART
            + " AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = :emplacement AND t.str_STATUT = 'enable'"
            + " ORDER BY t.lg_TYPE_STOCK_FAMILLE_ID FOR UPDATE";

    /**
     * Inventaire de reserve (analyse Leana du 11/12) : la cloture remplacait la quantite de reserve sans laisser de
     * trace, et le suivi mouvement article complet, qui lit {@code t_mouvement_reserve}, n'en disait rien. Un
     * ajustement de reserve est ecrit pour chaque ligne dont la reserve change vraiment : reserve avant (valeur en base
     * a l'instant de la cloture) et apres (quantite comptee), rayon inchange, nom de l'inventaire en commentaire. A
     * executer AVANT {@link #STOCK_PAR_TYPE} (memes lignes, meme jointure), qui ecrase la valeur d'avant.
     */
    public static final String MOUVEMENT_RESERVE = "INSERT INTO t_mouvement_reserve (lg_MOUVEMENT_ID, lg_FAMILLE_ID,"
            + " lg_USER_ID, lg_EMPLACEMENT_ID, str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT,"
            + " int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES, dt_CREATED, str_ORIGINE, str_COMMENTAIRE)"
            + " SELECT UUID(), i.lg_FAMILLE_ID, :utilisateur, :emplacement, 'AJUSTEMENT',"
            + " ABS(i.int_NUMBER - IFNULL(t.int_NUMBER, 0)), IFNULL(s.int_NUMBER_AVAILABLE, 0), IFNULL(t.int_NUMBER, 0),"
            + " IFNULL(s.int_NUMBER_AVAILABLE, 0), i.int_NUMBER, NOW(), '" + ORIGINE_INVENTAIRE + "',"
            + " LEFT(CONCAT('Inventaire de réserve clos, ', IFNULL(v.str_NAME, '')), 255)"
            + " FROM t_inventaire_famille i JOIN t_inventaire v ON v.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID"
            + " JOIN t_type_stock_famille t ON t.lg_FAMILLE_ID = i.lg_FAMILLE_ID"
            + " LEFT JOIN t_famille_stock s ON s.lg_FAMILLE_STOCK_ID = i.lg_FAMILLE_STOCK_ID" + " WHERE"
            + LIGNES_AVEC_ECART + " AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = :emplacement"
            + " AND t.str_STATUT = 'enable' AND i.int_NUMBER <> IFNULL(t.int_NUMBER, 0)";

    /**
     * Stock par type (:typeStock : 1 rayon officine, 3 rayon autre emplacement, 2 reserve) de l'emplacement
     * :emplacement.
     */
    public static final String STOCK_PAR_TYPE = "UPDATE t_type_stock_famille t JOIN t_inventaire_famille i"
            + " ON i.lg_FAMILLE_ID = t.lg_FAMILLE_ID" + " SET t.int_NUMBER = i.int_NUMBER, t.dt_UPDATED = NOW()"
            + " WHERE" + LIGNES_AVEC_ECART
            + " AND t.lg_TYPE_STOCK_ID = :typeStock AND t.lg_EMPLACEMENT_ID = :emplacement"
            + " AND t.str_STATUT = 'enable'";

    /** Date du dernier inventaire du produit, comme la procedure. */
    public static final String DERNIER_INVENTAIRE = "UPDATE t_famille f JOIN t_inventaire_famille i"
            + " ON i.lg_FAMILLE_ID = f.lg_FAMILLE_ID SET f.dt_LAST_INVENTAIRE = NOW() WHERE" + LIGNES_AVEC_ECART;

    /**
     * Historique lu par les ecrans REST : une ligne par ligne retenue, comme avant (:emplacement emplacement,
     * :utilisateur user).
     */
    public static final String HISTORIQUE = "INSERT INTO HMvtProduit (uuid, checked, createdAt, mvtdate, pkey,"
            + " prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID,"
            + " lg_USER_ID, typeMvt, ug)"
            + " SELECT UUID(), 1, NOW(), CURDATE(), CAST(i.lg_INVENTAIRE_FAMILLE_ID AS CHAR),"
            + " IFNULL(f.int_PAF, 0), IFNULL(f.int_PRICE, 0), i.int_NUMBER_INIT, i.int_NUMBER, i.int_NUMBER, 0,"
            + " :emplacement, i.lg_FAMILLE_ID, :utilisateur, '04', 0"
            + " FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID"
            + " WHERE i.lg_INVENTAIRE_ID = :inventaire AND i.bool_INVENTAIRE = 1";

    /**
     * Mouvement du jour deja present pour le produit : cumul, comme la procedure (:emplacement emplacement,
     * :utilisateur user).
     */
    public static final String MOUVEMENT_CUMUL = "UPDATE t_mouvement m"
            + " JOIN (SELECT MIN(x.lg_MOUVEMENT_ID) AS id, x.lg_FAMILLE_ID FROM t_mouvement x"
            + "       WHERE x.dt_DAY = CURDATE() AND x.lg_USER_ID = :utilisateur AND x.str_ACTION = 'INVENTAIRE'"
            + "       AND x.lg_EMPLACEMENT_ID = :emplacement GROUP BY x.lg_FAMILLE_ID) p ON p.id = m.lg_MOUVEMENT_ID"
            + " JOIN t_inventaire_famille i ON i.lg_FAMILLE_ID = p.lg_FAMILLE_ID"
            + " SET m.int_NUMBERTRANSACTION = m.int_NUMBERTRANSACTION + 1, m.int_NUMBER = m.int_NUMBER + i.int_NUMBER,"
            + " m.dt_UPDATED = NOW()" + " WHERE" + LIGNES_AVEC_ECART;

    /** Mouvement du jour absent pour le produit : creation, comme la procedure. */
    public static final String MOUVEMENT_CREATION = "INSERT INTO t_mouvement (lg_MOUVEMENT_ID, lg_FAMILLE_ID,"
            + " lg_USER_ID, P_KEY, str_TYPE_ACTION, str_ACTION, dt_DAY, dt_CREATED, str_STATUT, int_NUMBER,"
            + " int_NUMBERTRANSACTION, lg_EMPLACEMENT_ID)"
            + " SELECT UUID(), i.lg_FAMILLE_ID, :utilisateur, '', 'OTHER', 'INVENTAIRE', CURDATE(), NOW(), 'enable',"
            + " i.int_NUMBER, 1, :emplacement FROM t_inventaire_famille i WHERE" + LIGNES_AVEC_ECART
            + " AND NOT EXISTS (SELECT 1 FROM t_mouvement m WHERE m.dt_DAY = CURDATE()"
            + " AND m.lg_FAMILLE_ID = i.lg_FAMILLE_ID AND m.lg_USER_ID = :utilisateur AND m.str_ACTION = 'INVENTAIRE'"
            + " AND m.lg_EMPLACEMENT_ID = :emplacement)";

    /** Instantane du jour deja present : stock du jour = quantite comptee, comme la procedure. */
    public static final String INSTANTANE_MAJ = "UPDATE t_mouvement_snapshot m"
            + " JOIN (SELECT MIN(x.lg_MOUVEMENT_SNAPSHOT_ID) AS id, x.lg_FAMILLE_ID FROM t_mouvement_snapshot x"
            + "       WHERE x.dt_DAY = CURDATE() AND x.lg_EMPLACEMENT_ID = :emplacement GROUP BY x.lg_FAMILLE_ID) p"
            + " ON p.id = m.lg_MOUVEMENT_SNAPSHOT_ID"
            + " JOIN t_inventaire_famille i ON i.lg_FAMILLE_ID = p.lg_FAMILLE_ID"
            + " SET m.int_NUMBERTRANSACTION = m.int_NUMBERTRANSACTION + 1, m.dt_UPDATED = NOW(),"
            + " m.int_STOCK_JOUR = i.int_NUMBER" + " WHERE" + LIGNES_AVEC_ECART;

    /** Instantane du jour absent : creation, comme la procedure. */
    public static final String INSTANTANE_CREATION = "INSERT INTO t_mouvement_snapshot (lg_MOUVEMENT_SNAPSHOT_ID,"
            + " lg_FAMILLE_ID, dt_DAY, dt_CREATED, str_STATUT, int_NUMBERTRANSACTION, lg_EMPLACEMENT_ID,"
            + " int_STOCK_JOUR, int_STOCK_DEBUT)"
            + " SELECT UUID(), i.lg_FAMILLE_ID, CURDATE(), NOW(), 'enable', 1, :emplacement, i.int_NUMBER, i.int_NUMBER_INIT"
            + " FROM t_inventaire_famille i WHERE" + LIGNES_AVEC_ECART
            + " AND NOT EXISTS (SELECT 1 FROM t_mouvement_snapshot m WHERE m.dt_DAY = CURDATE()"
            + " AND m.lg_FAMILLE_ID = i.lg_FAMILLE_ID AND m.lg_EMPLACEMENT_ID = :emplacement)";

    /** Lignes avec ecart passees a « is_Closed » ; le nombre de lignes touchees est le compte annonce. */
    public static final String LIGNES_CLOTUREES = "UPDATE t_inventaire_famille i"
            + " SET i.str_STATUT = 'is_Closed', i.dt_UPDATED = NOW() WHERE" + LIGNES_AVEC_ECART;

    /** Chiffres du recapitulatif : lignes retenues, lignes avec ecart, unites ajoutees, unites retirees. */
    public static final String CHIFFRES = "SELECT COUNT(*), SUM(i.int_NUMBER <> i.int_NUMBER_INIT),"
            + " IFNULL(SUM(IF(i.int_NUMBER > i.int_NUMBER_INIT, i.int_NUMBER - i.int_NUMBER_INIT, 0)), 0),"
            + " IFNULL(SUM(IF(i.int_NUMBER < i.int_NUMBER_INIT, i.int_NUMBER_INIT - i.int_NUMBER, 0)), 0)"
            + " FROM t_inventaire_famille i WHERE i.lg_INVENTAIRE_ID = :inventaire AND i.bool_INVENTAIRE = 1";

    /** Le type de stock rayon de l'emplacement, comme la procedure : 1 pour l'officine, 3 ailleurs. */
    public static String typeStockRayon(String emplacementId) {
        return "1".equals(emplacementId) ? "1" : "3";
    }
}
