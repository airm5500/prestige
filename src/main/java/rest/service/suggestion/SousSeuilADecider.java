package rest.service.suggestion;

/**
 * PRODUITS SOUS LEUR SEUIL, A DECIDER (09/12) : requete commune a la liste, au compteur de l'ecran des suggestions et a
 * l'alerte du pilotage.
 *
 * <p>
 * Un produit y figure quand la suggestion automatique l'aurait pris (actif, suggerable, non deconditionne, seuil
 * renseigne, stock compare au seuil selon {@code KEY_OPTION_SUGGESTION}, reserve comprise si le produit y est gere) et
 * qu'il n'est couvert par rien : ni ligne de suggestion en cours, ni commande non recue, ni report en cours. La
 * suggestion n'etant calculee qu'a un mouvement du produit, un produit retire d'une suggestion, ou dont la commande a
 * ete supprimee, n'y revenait qu'a sa prochaine vente : jamais s'il est en rupture.
 */
public final class SousSeuilADecider {

    /** Motifs ajoutes a t_suggestion_ligne_retiree : suggestion ou commande supprimee en entier, ligne de commande. */
    public static final String MOTIF_SUGGESTION_SUPPRIMEE = "SUGGESTION_SUPPRIMEE";
    public static final String MOTIF_COMMANDE_SUPPRIMEE = "COMMANDE_SUPPRIMEE";

    /** Une suggestion marquee « commandee » couvre ses produits pendant ce delai, le temps que la commande arrive. */
    public static final int JOURS_COMMANDEE = 15;

    /**
     * Jours pendant lesquels une vente n'ajoute pas a la suggestion automatique un produit deja remis par cette fenetre
     * (28/12) ; 0 : une vente l'ajoute aussitot.
     */
    public static final String CLE_JOURS_SANS_DOUBLON = "KEY_SOUS_SEUIL_JOURS";
    public static final int JOURS_SANS_DOUBLON = 15;
    public static final int JOURS_SANS_DOUBLON_MAX = 365;

    /** Valeur du parametre : absente ou illisible = 15 jours ; bornee de 0 a 365. */
    public static int joursSansDoublon(String valeur) {
        try {
            return (int) Math.max(0, Math.min(JOURS_SANS_DOUBLON_MAX, Long.parseLong(valeur.trim())));
        } catch (RuntimeException e) {
            return JOURS_SANS_DOUBLON;
        }
    }

    /** Origine (t_suggestion_order.str_ORIGINE, 10 caracteres) des suggestions creees par cette fenetre. */
    public static final String ORIGINE = "SOUS_SEUIL";

    private SousSeuilADecider() {
    }

    /** Operateur SQL de l'option : seules les trois valeurs connues passent dans la requete. */
    public static String operateur(String option) {
        if ("=".equals(option)) {
            return "=";
        }
        if ("<".equals(option)) {
            return "<";
        }
        return "<=";
    }

    /** Stock compare au seuil (meme regle que RegleSeuilSuggestion.stockACommander). */
    public static final String STOCK_COMPARE = "(COALESCE(s.int_NUMBER_AVAILABLE, 0) + CASE WHEN"
            + " COALESCE(f.bool_RESERVE, 0) = 1 THEN GREATEST(0, COALESCE((SELECT SUM(r.int_NUMBER)"
            + " FROM t_type_stock_famille r WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
            + " AND r.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID AND r.lg_TYPE_STOCK_ID = '2'"
            + " AND r.str_STATUT = 'enable'), 0)) ELSE 0 END)";

    /** Produit et stock du rayon. Parametre attendu : {@code :emplacement}. Alias : f (produit), s (stock). */
    public static final String DE = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
            + " AND s.lg_EMPLACEMENT_ID = :emplacement AND s.str_STATUT = 'enable'";

    /** Conditions de la liste, a placer apres WHERE. */
    public static String conditions(String option) {
        return " f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0"
                + " AND COALESCE(f.bool_SUGGERABLE, 1) = 1 AND f.int_SEUIL_MIN IS NOT NULL AND " + STOCK_COMPARE + " "
                + operateur(option) + " f.int_SEUIL_MIN"
                + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d JOIN t_suggestion_order so"
                + " ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                + " AND (so.str_STATUT IN ('auto', 'pending', 'is_Process') OR (so.str_STATUT = 'commandee'"
                + " AND so.dt_COMMANDEE >= NOW() - INTERVAL " + JOURS_COMMANDEE + " DAY)))"
                + " AND NOT EXISTS (SELECT 1 FROM t_order_detail od JOIN t_order o ON o.lg_ORDER_ID = od.lg_ORDER_ID"
                + " WHERE od.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND o.recu = 0"
                + " AND o.str_STATUT IN ('is_Process', 'pharma', 'passed'))"
                + " AND NOT EXISTS (SELECT 1 FROM t_sous_seuil_report p WHERE p.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                + " AND p.dt_JUSQUAU > CURDATE())";
    }

    /**
     * Raison affichee (28/12), pour la montrer, la compter et la filtrer d'une seule facon : le dernier retrait non
     * ramene, s'il n'est pas anterieur a la derniere vente ; sinon grossiste manquant, rupture ou aucune suggestion.
     * Alias attendus : f, s, g (grossiste de la fiche).
     */
    public static final String RAISON = "COALESCE((SELECT r.str_MOTIF FROM t_suggestion_ligne_retiree r"
            + " WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.dt_RAMENE IS NULL AND r.dt_RETRAIT >="
            + " COALESCE((SELECT MAX(y.dt_CREATED) FROM t_preenregistrement_detail y"
            + " WHERE y.lg_FAMILLE_ID = f.lg_FAMILLE_ID), '1000-01-01') ORDER BY r.dt_RETRAIT DESC, r.lg_ID DESC"
            + " LIMIT 1), CASE WHEN g.str_LIBELLE IS NULL THEN 'SANS_GROSSISTE' WHEN " + STOCK_COMPARE
            + " <= 0 THEN 'RUPTURE' ELSE 'AUCUNE' END)";

    /** Unites vendues depuis 30 jours, par produit (ventes cloturees, non annulees). */
    public static final String VENTES_30_JOURS = "(SELECT pd.lg_FAMILLE_ID AS famille, SUM(pd.int_QUANTITY) AS vendus"
            + " FROM t_preenregistrement_detail pd JOIN t_preenregistrement p"
            + " ON p.lg_PREENREGISTREMENT_ID = pd.lg_PREENREGISTREMENT_ID WHERE p.str_STATUT = 'is_Closed'"
            + " AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.dt_UPDATED >= NOW() - INTERVAL 30 DAY"
            + " GROUP BY pd.lg_FAMILLE_ID)";
}
