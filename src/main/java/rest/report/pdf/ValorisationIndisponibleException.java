package rest.report.pdf;

import javax.ejb.ApplicationException;

/**
 * Le calcul de la valorisation n'a pas abouti : l'edition (PDF ou Excel) ne peut pas etre produite. Exception
 * applicative, rendue telle quelle a l'appelant (pas d'EJBException), qui affiche {@link #getMessage()} a l'utilisateur
 * au lieu d'une page d'erreur 500.
 */
@ApplicationException(rollback = true)
public class ValorisationIndisponibleException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public static final String MESSAGE = "La valorisation du stock n'a pas pu être calculée. Aucun document n'a été"
            + " produit. Réessayez ; si le problème continue, signalez-le au support (le détail est dans le journal"
            + " du serveur).";

    public ValorisationIndisponibleException() {
        super(MESSAGE);
    }

    /** Page HTML montree dans l'onglet de l'edition : le message seul, sans aucun detail technique. */
    public String page() {
        return "<!DOCTYPE html><html lang=\"fr\"><head><meta charset=\"UTF-8\">"
                + "<title>Valorisation du stock</title></head><body style=\"font-family:sans-serif;margin:40px;\">"
                + "<h2>Valorisation du stock</h2><p id=\"valorisation-indisponible\">" + getMessage()
                + "</p></body></html>";
    }
}
