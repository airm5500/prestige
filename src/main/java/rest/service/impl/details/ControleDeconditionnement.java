package rest.service.impl.details;

/**
 * Gestion des details, lot 5 (05/12/2026) : controles d'un deconditionnement, avant toute ecriture. Classe pure, sans
 * base, verifiee par {@code ControleDeconditionnementCoherenceTest}. Appelee par
 * {@code DeconditionServiceImpl.doDeconditionnementStock}, donc par les deux chemins : la fiche article et l'onglet «
 * Suggestion détail ».
 * <p>
 * Defauts corriges (Q11, decision du 04/12) :
 * <ul>
 * <li>D1 : stock de la boite insuffisant, l'operation sortait sans rien dire et l'ecran affichait « Le produit a été
 * détaillé » ; elle est maintenant refusee avec sa cause ;</li>
 * <li>D2 : contenance de la boite vide, 0 ou 1, les boites sortaient sans unite en entree ; refus ;</li>
 * <li>nombre de boites nul ou negatif (meme famille de defaut, constate a la lecture) : une quantite negative rendait
 * des boites et retirait des unites ; refus.</li>
 * </ul>
 */
public final class ControleDeconditionnement {

    /** Plafond d'une operation : au-dela, l'unite detail deborderait le stock (entier) ; jamais atteint en officine. */
    public static final int BOITES_MAX = 100_000;

    private ControleDeconditionnement() {
    }

    /** Donnees lues sous verrou, sur l'emplacement de l'utilisateur. Une valeur nulle = absente. */
    public static final class Donnees {
        final Integer boites;
        final boolean detailTrouve;
        final boolean estDetail;
        final boolean boiteTrouvee;
        final Integer contenance;
        final Integer stockBoite;
        final Integer stockDetail;

        public Donnees(Integer boites, boolean detailTrouve, boolean estDetail, boolean boiteTrouvee,
                Integer contenance, Integer stockBoite, Integer stockDetail) {
            this.boites = boites;
            this.detailTrouve = detailTrouve;
            this.estDetail = estDetail;
            this.boiteTrouvee = boiteTrouvee;
            this.contenance = contenance;
            this.stockBoite = stockBoite;
            this.stockDetail = stockDetail;
        }
    }

    /** Cause du refus, en clair, ou null si l'operation peut se faire. */
    public static String refus(Donnees d) {
        if (d.boites == null || d.boites < 1) {
            return "Nombre de boîtes invalide (" + (d.boites == null ? "vide" : d.boites)
                    + ") : il faut au moins une boîte.";
        }
        if (d.boites > BOITES_MAX) {
            return "Nombre de boîtes invalide (" + d.boites + ") : au plus " + BOITES_MAX + ".";
        }
        if (!d.detailTrouve) {
            return "Produit détail introuvable.";
        }
        if (!d.estDetail) {
            return "Ce produit n'est pas un détail : rien à déconditionner.";
        }
        if (!d.boiteTrouvee) {
            return "Boîte introuvable : le lien boîte / détail est rompu.";
        }
        if (d.contenance == null || d.contenance <= 1) {
            return "Contenance de la boîte invalide (" + (d.contenance == null ? "vide" : d.contenance)
                    + ") : elle doit être supérieure à 1. Corrigez la fiche de la boîte.";
        }
        if (d.stockBoite == null) {
            return "Boîte sans stock sur votre emplacement.";
        }
        if (d.stockDetail == null) {
            return "Détail sans stock sur votre emplacement.";
        }
        if (d.stockBoite < d.boites) {
            return "Stock de la boîte insuffisant : " + Math.max(0, d.stockBoite) + " disponible(s), " + d.boites
                    + " demandée(s). Rien n'a été déconditionné.";
        }
        if ((long) d.stockDetail + (long) d.boites * d.contenance > Integer.MAX_VALUE) {
            return "Quantité de détail trop grande : opération refusée.";
        }
        return null;
    }

    /** Unites de detail obtenues ; a n'appeler qu'apres un refus nul. */
    public static int unites(Donnees d) {
        return d.boites * d.contenance;
    }

    public static int stockBoiteApres(Donnees d) {
        return d.stockBoite - d.boites;
    }

    public static int stockDetailApres(Donnees d) {
        return d.stockDetail + unites(d);
    }
}
