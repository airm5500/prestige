package job;

import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.ejb.TransactionManagement;
import javax.ejb.TransactionManagementType;

/**
 * Battement de la veille des ventes en saisie ({@link rest.service.impl.VenteSaisieService#veiller()}), chaque minute
 * (suite du defaut F des postes de capitale, 09/12).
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
public class MinuteurVeilleVentesSaisie {

    private static final Logger LOG = Logger.getLogger(MinuteurVeilleVentesSaisie.class.getName());

    @EJB
    private rest.service.impl.VenteSaisieService ventes;

    @Schedule(hour = "*", minute = "*", second = "30", persistent = false)
    public void battement() {
        try {
            ventes.veiller();
        } catch (Exception e) {
            if (rest.service.impl.JournalBaseInjoignable.baseInjoignable(e)) {
                LOG.log(Level.WARNING, "veille des ventes en saisie (minuteur) : base injoignable ({0})",
                        e.getClass().getSimpleName());
            } else {
                LOG.log(Level.WARNING, "veille des ventes en saisie (minuteur)", e);
            }
        }
    }
}
