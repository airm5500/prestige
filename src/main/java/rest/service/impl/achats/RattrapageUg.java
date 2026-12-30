package rest.service.impl.achats;

import java.util.List;
import rest.service.impl.PmpReception;

/**
 * Calculs du rattrapage des unites gratuites oubliees a l'entree en stock d'un BL (demande du 30/12) : prix moyen et
 * refus. Apres un rattrapage, tout est dans l'etat qu'aurait laisse une entree en stock avec ces UG.
 */
public final class RattrapageUg {

    static final int MAXIMUM = 9999;

    /** Prix moyen apres un evenement, selon le stock et le prix moyen d'avant ; {@code sans} : sans le rattrapage. */
    private interface Effet {
        double appliquer(int stock, double pmp, boolean sans);
    }

    /** Evenement survenu apres un rattrapage que l'on annule, et qui a change le prix moyen. */
    static final class Suite {

        private final int stock;
        private final Effet effet;
        /** Rattrapage encore actif : ses prix moyens d'avant et d'apres sont repris. */
        final String rattrapageId;
        /** Facture d'une livraison non facturee : de meme. */
        String factureId;
        double avant;
        double apres;

        private Suite(int stock, String rattrapageId, Effet effet) {
            this.stock = stock;
            this.rattrapageId = rattrapageId;
            this.effet = effet;
        }

        static Suite entree(int stockAvant, int quantite, int ug, int prixAchat) {
            return new Suite(stockAvant, null, (stock, pmp, sans) -> {
                Double r = PmpReception.calculer(stock, pmp, quantite, ug, prixAchat);
                return r == null ? pmp : r;
            });
        }

        /**
         * @param ugLigne
         *            UG de la ligne une fois ce rattrapage fait
         * @param ugLigneSans
         *            les memes sans le rattrapage annule (meme ligne du BL)
         */
        static Suite rattrapage(String id, int stockHorsUg, int n, int payees, int ugLigne, int ugLigneSans,
                int prixAchat) {
            return new Suite(stockHorsUg, id,
                    (stock, pmp, sans) -> pmp(stock, pmp, n, payees, sans ? ugLigneSans : ugLigne, prixAchat));
        }

        /** Facture de boites livrees non facturees, a un autre prix que prevu. */
        static Suite facture(int stock, int valorisees, int prixPrevu, int prix) {
            return new Suite(stock, null,
                    (s, pmp, sans) -> LivreNonFacture.prixMoyenApres(s, pmp, valorisees, prixPrevu, prix));
        }
    }

    private RattrapageUg() {
    }

    /**
     * Prix moyen apres {@code n} UG a cout nul, meme regle que l'entree en stock. Sans stock pour porter la valeur, le
     * cout des boites payees de la ligne se repartit sur toute la ligne, UG comprises.
     *
     * @param stockHorsUg
     *            stock du rayon sans les {@code n} boites
     * @param pmp
     *            prix moyen actuel (a defaut, prix d'achat de la fiche)
     * @param payees
     *            boites payees de la ligne du BL
     * @param ugLigne
     *            UG de la ligne, rattrapage compris
     */
    static double pmp(int stockHorsUg, double pmp, int n, int payees, int ugLigne, int prixAchat) {
        if (stockHorsUg > 0) {
            return PmpReception.calculer(stockHorsUg, pmp, n, n, 0);
        }
        if (payees <= 0 || prixAchat <= 0) {
            return pmp;
        }
        return PmpReception.calculer(0, 0, payees + ugLigne, ugLigne, prixAchat);
    }

    /**
     * Prix moyen une fois le rattrapage annule : ce qui a change le prix moyen depuis (entrees, autres rattrapages,
     * factures) est rejoue avec, puis sans lui. Les ventes ne changent pas le prix moyen. Un prix actuel venu
     * d'ailleurs (facture annulee depuis, saisie) est ramene dans le rapport des deux.
     *
     * @param retirees
     *            boites a retirer du stock des suites : quantite du rattrapage, 0 si elles etaient deja comptees
     */
    static double pmpAnnule(double actuel, double avant, double apres, int retirees, List<Suite> suites) {
        double avec = apres;
        double sans = avant;
        for (Suite s : suites) {
            s.avant = sans;
            avec = s.effet.appliquer(s.stock, avec, false);
            sans = s.effet.appliquer(s.stock - retirees, sans, true);
            s.apres = sans;
        }
        if (Math.abs(actuel - avec) < 0.005) {
            return sans;
        }
        return avec > 0 ? Math.round(actuel * sans / avec) : actuel;
    }

    /**
     * @param dejaComptees
     *            inventaire ou ajustement depuis l'entree ; null : aucun
     * @param avecStock
     *            choix de l'utilisateur ; null : pas de choix
     * @param stockTotal
     *            rayon et reserve
     */
    static String refus(int n, String dejaComptees, Boolean avecStock, int stockTotal, int ugStock) {
        if (n < 1 || n > MAXIMUM) {
            return "quantité d'unités gratuites entre 1 et " + MAXIMUM + ".";
        }
        if (avecStock == null && dejaComptees != null) {
            return dejaComptees + " depuis l'entrée du BL : choisissez si les boîtes sont déjà comptées dans le stock.";
        }
        if (Boolean.FALSE.equals(avecStock) && ugStock + n > stockTotal) {
            return "le stock contient " + Math.max(0, stockTotal) + " boîte(s), dont " + ugStock
                    + " UG : il ne peut pas déjà contenir ces " + n
                    + " UG. Choisissez « À ajouter » ou corrigez le nombre.";
        }
        return null;
    }

    static String refusAnnulation(int n, boolean avecStock, int rayon, int ugStock, int recue, int ugLigne,
            int retournees) {
        if (ugStock < n) {
            return "il ne reste que " + ugStock + " UG de ce produit en stock sur les " + n
                    + " rattrapées : les autres ont été vendues ou remises à zéro par un inventaire.";
        }
        if (avecStock && rayon < n) {
            return "le rayon ne contient plus que " + rayon + " boîte(s) sur les " + n + " à retirer.";
        }
        if (ugLigne < n || recue - n < retournees) {
            return retournees + " boîte(s) de cette ligne du BL sont déjà en retour fournisseur :"
                    + " annulez d'abord ce retour.";
        }
        return null;
    }
}
