package rest.service.tva;

import org.apache.commons.lang3.StringUtils;

/**
 * TVA d'un bon de livraison comparee a celle de ses produits (demande du 26/12), calcul seul, sans base.
 * <p>
 * TVA attendue = somme des quantites facturees x prix d'achat x taux de la fiche article. Ecart admis : 100 F + 10 % de
 * la TVA attendue (arrondis du grossiste). Le taux est celui de la fiche aujourd'hui : un bon hors tolerance est « a
 * verifier », pas forcement faux.
 */
public final class ControleTvaBl {

    /** Refus de la saisie : la TVA ne correspond pas aux produits. */
    public static final String CODE = "TVA_BL_A_VERIFIER";
    public static final int MOTIF_MIN = 5;
    public static final int MOTIF_MAX = 150;

    private ControleTvaBl() {
    }

    /** Produits d'un bon, pour une facon de compter ses quantites. */
    public static final class Base {
        private long ht;
        private long taxable;
        /** en centimes : l'arrondi se fait une fois, sur le bon entier. */
        private long tvaCentimes;

        public Base() {
        }

        public Base(long ht, long taxable, long tvaCentimes) {
            this.ht = ht;
            this.taxable = taxable;
            this.tvaCentimes = tvaCentimes;
        }

        public Base ajouter(int quantite, int prixAchat, int taux) {
            long montant = (long) quantite * prixAchat;
            ht += montant;
            if (taux > 0) {
                taxable += montant;
                tvaCentimes += montant * taux;
            }
            return this;
        }

        public long getHt() {
            return ht;
        }

        public long getTaxable() {
            return taxable;
        }

        /** TVA attendue, arrondie au franc. */
        public long tva() {
            return Math.round(tvaCentimes / 100d);
        }
    }

    /**
     * Quantites facturees : celles de la commande, ou celles recues (bon valorise PharmaML, livraison partielle). Le HT
     * du bon dit lesquelles : on retient la base dont le HT en est le plus proche ; a egalite, la premiere citee.
     *
     * @param htProduits
     *            HT du bon sans ses frais d'expedition ; null s'il n'est pas encore saisi
     */
    public static Base retenue(Long htProduits, Base commandee, Base... autres) {
        Base retenue = commandee;
        if (htProduits != null) {
            for (Base b : autres) {
                if (b != null && b.ht != 0 && Math.abs(htProduits - b.ht) < Math.abs(htProduits - retenue.ht)) {
                    retenue = b;
                }
            }
        }
        return retenue;
    }

    public static boolean conforme(long tva, long attendue) {
        return 10 * Math.abs(tva - attendue) <= 1000 + Math.abs(attendue);
    }

    /** Pourquoi le bon est a verifier ; null s'il est conforme. */
    public static String anomalie(long tva, long htBon, Base base) {
        long attendue = base.tva();
        if (conforme(tva, attendue)) {
            return null;
        }
        if (tva == 0) {
            return "TVA à zéro, produits taxables";
        }
        if (base.taxable == 0) {
            return "TVA sans produit taxable";
        }
        if (100 * tva > 18 * htBon + 10_000) {
            return "TVA supérieure à 18 % du HT";
        }
        return tva > attendue ? "TVA trop forte" : "TVA trop faible";
    }

    /** Motif nettoye ; null s'il est trop court pour dire quelque chose. */
    public static String motifValable(String motif) {
        String m = StringUtils.normalizeSpace(motif);
        return m == null || m.length() < MOTIF_MIN ? null : StringUtils.left(m, MOTIF_MAX);
    }

    public static String question(long tva, long attendue, boolean peutGarder) {
        return "La TVA saisie (" + franc(tva) + ") ne correspond pas aux produits du bon (" + franc(attendue) + "). "
                + (peutGarder ? "Corrigez-la, ou indiquez pourquoi vous la gardez." : "Corrigez-la.");
    }

    private static String franc(long v) {
        return String.format(java.util.Locale.US, "%,d", v).replace(',', ' ') + " F";
    }
}
