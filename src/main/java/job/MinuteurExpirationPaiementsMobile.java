package job;

import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.ejb.TransactionManagement;
import javax.ejb.TransactionManagementType;

/**
 * Battement de l'expiration des paiements mobile ({@link rest.service.paiements.PaiementsMobileService#expirer()}),
 * chaque minute (suite du defaut F des postes de capitale, 09/12).
 * <p>
 * Le battement etait porte par le service lui-meme : le conteneur lui ouvrait une transaction ; base coupee, elle
 * finissait en echec, Payara rejouait le battement une fois puis ne le declenchait plus jusqu'au redemarrage. Le
 * service ecrit par son propre EntityManager : il garde ses transactions du conteneur. Ce minuteur-ci n'en a aucune
 * (gestion par le bean) et l'appelle par le conteneur : meme transaction qu'avant pour le travail, meme horaire ; un
 * echec reste dans cet appel et le battement suivant a lieu. Voir MinuteursApresCoupureTest.
 * </p>
 */
@Singleton
@TransactionManagement(TransactionManagementType.BEAN)
public class MinuteurExpirationPaiementsMobile {

    private static final Logger LOG = Logger.getLogger(MinuteurExpirationPaiementsMobile.class.getName());

    @EJB
    private rest.service.paiements.PaiementsMobileService paiements;

    @Schedule(minute = "*", hour = "*", persistent = false)
    public void battement() {
        try {
            paiements.expirer();
        } catch (Exception e) {
            if (rest.service.impl.JournalBaseInjoignable.baseInjoignable(e)) {
                LOG.log(Level.WARNING, "Paiements mobile : expiration automatique (minuteur) : base injoignable ({0})",
                        e.getClass().getSimpleName());
            } else {
                LOG.log(Level.WARNING, "Paiements mobile : expiration automatique (minuteur)", e);
            }
        }
    }
}
