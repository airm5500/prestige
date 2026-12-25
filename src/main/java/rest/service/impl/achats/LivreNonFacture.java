package rest.service.impl.achats;

/**
 * Produits livres mais non factures par le grossiste (regles du 25/12) :
 * <ul>
 * <li>ils entrent en stock et se vendent ; le montant du BL ne les compte pas ;</li>
 * <li>a l'arrivee de la facture, un prix different corrige la ligne et la valeur du stock restant, jamais les ventes
 * deja faites ;</li>
 * <li>a la reprise par le grossiste, seules les boites encore en stock repartent ; le reste demeure a facturer.</li>
 * </ul>
 */
public final class LivreNonFacture {

    private LivreNonFacture() {
    }

    /** Motif de refus de la quantite declaree non facturee sur une ligne, ou null. */
    public static String refusQuantite(int nonFacturee, int commandee) {
        if (nonFacturee < 0) {
            return "La quantité non facturée ne peut pas être négative.";
        }
        if (nonFacturee > commandee) {
            return "La quantité non facturée (" + nonFacturee + ") dépasse la quantité de la ligne (" + commandee
                    + ").";
        }
        return null;
    }

    /** Montant HT de la ligne compte dans le BL : seules les boites facturees. */
    public static long montantFacture(int commandee, int nonFacturee, int prixAchat) {
        return (long) (commandee - nonFacturee) * prixAchat;
    }

    /** Boites encore a regulariser. */
    public static int reste(int nonFacturee, int dejaFacturee, int dejaReprise) {
        return Math.max(0, nonFacturee - dejaFacturee - dejaReprise);
    }

    /** Boites que le grossiste peut reprendre : jamais plus que le stock, jamais plus que le reste a regulariser. */
    public static int reprenable(int reste, int stock) {
        return Math.max(0, Math.min(reste, stock));
    }

    /** Message de la reprise partielle, ou null si tout le reste peut repartir. */
    public static String messageReprise(int reste, int stock) {
        int reprise = reprenable(reste, stock);
        if (reprise == reste) {
            return null;
        }
        return reprise + " boîte(s) en stock peuvent repartir sur " + reste + " ; " + (reste - reprise)
                + " déjà sortie(s) du stock restent à facturer.";
    }

    /**
     * Prix moyen apres une facture a un prix different du prix prevu. L'ecart ne porte que sur les boites encore en
     * stock : celles deja vendues gardent leur cout.
     *
     * @return le nouveau prix moyen, arrondi a l'unite, jamais negatif ; inchange sans stock ou sans ecart
     */
    public static double prixMoyenApres(int stock, double prixMoyen, int facturee, int prixPrevu, int prixFacture) {
        if (stock <= 0 || facturee <= 0 || prixPrevu == prixFacture) {
            return prixMoyen;
        }
        double ecart = (double) Math.min(stock, facturee) * ((long) prixFacture - prixPrevu);
        return Math.max(0, Math.round((stock * prixMoyen + ecart) / stock));
    }
}
