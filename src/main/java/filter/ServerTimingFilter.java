package filter;

import java.util.Locale;

import javax.annotation.Priority;
import javax.ws.rs.Priorities;
import javax.ws.rs.container.ContainerRequestContext;
import javax.ws.rs.container.ContainerRequestFilter;
import javax.ws.rs.container.ContainerResponseContext;
import javax.ws.rs.container.ContainerResponseFilter;
import javax.ws.rs.container.PreMatching;
import javax.ws.rs.ext.Provider;

/**
 * Reprise apres inactivite (demande du 10/12) : chaque reponse de l'API porte son temps de traitement dans le serveur
 * ({@code Server-Timing: app;dur=12.3}, en millisecondes). Le navigateur (mesures-rum.js) separe ainsi le temps du
 * serveur du transport et de l'affichage. Aucune donnee, seulement une duree.
 */
@Provider
@PreMatching
@Priority(Priorities.AUTHENTICATION - 500)
public class ServerTimingFilter implements ContainerRequestFilter, ContainerResponseFilter {

    static final String PROPRIETE = "prestige.serverTiming.debut";

    @Override
    public void filter(ContainerRequestContext requete) {
        requete.setProperty(PROPRIETE, System.nanoTime());
    }

    @Override
    public void filter(ContainerRequestContext requete, ContainerResponseContext reponse) {
        Object d = requete.getProperty(PROPRIETE);
        if (d instanceof Long) {
            reponse.getHeaders().putSingle("Server-Timing", valeur(System.nanoTime() - (Long) d));
        }
    }

    public static String valeur(long nanos) {
        return String.format(Locale.ROOT, "app;dur=%.1f", Math.max(0, nanos) / 1_000_000.0);
    }
}
