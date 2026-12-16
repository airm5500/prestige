package filter;

import java.util.Locale;
import java.util.regex.Pattern;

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
 * <p>
 * Sonde des gels 2.0 (16/12) : l'identifiant d'appel pose par la sonde (en-tete {@code X-Sonde-Id}, forme «
 * chargement-numero ») est renvoye tel quel avec la duree ; la sonde ne lit la duree que si l'identifiant revenu est le
 * sien. Un identifiant d'une autre forme n'est pas renvoye.
 */
@Provider
@PreMatching
@Priority(Priorities.AUTHENTICATION - 500)
public class ServerTimingFilter implements ContainerRequestFilter, ContainerResponseFilter {

    static final String PROPRIETE = "prestige.serverTiming.debut";
    public static final String ENTETE_SONDE = "X-Sonde-Id";
    private static final Pattern ID_SONDE = Pattern.compile("[a-z0-9]{4,20}-\\d{1,9}");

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
        String id = identifiantSonde(requete.getHeaderString(ENTETE_SONDE));
        if (id != null) {
            reponse.getHeaders().putSingle(ENTETE_SONDE, id);
        }
        /*
         * plan des sondes, etape C (retour de Codex du 16/12) : route selon le modele de JAX-RS (noms des parametres,
         * jamais leurs valeurs), pour le journal des requetes lentes ; les proprietes de Jersey sont les attributs de
         * la requete du servlet
         */
        try {
            String r = rest.service.impl.serveur.RequetesLentesJournal.routeDuModele(modeles(requete.getUriInfo()));
            if (r != null) {
                requete.setProperty(SlowRequestFilter.ATTRIBUT_ROUTE, r);
            }
        } catch (RuntimeException | LinkageError e) {
            // la mesure ne doit jamais perturber la reponse
        }
    }

    /** Modeles de chemin choisis par Jersey (ExtendedUriInfo.getMatchedTemplates), sans dependance a Jersey. */
    static java.util.List<String> modeles(Object uriInfo) {
        java.util.List<String> l = new java.util.ArrayList<>();
        if (uriInfo == null) {
            return l;
        }
        try {
            Object t = uriInfo.getClass().getMethod("getMatchedTemplates").invoke(uriInfo);
            if (t instanceof java.util.List) {
                for (Object m : (java.util.List<?>) t) {
                    Object s = m == null ? null : m.getClass().getMethod("getTemplate").invoke(m);
                    if (s instanceof String) {
                        l.add((String) s);
                    }
                }
            }
        } catch (ReflectiveOperationException | RuntimeException e) {
            l.clear();
        }
        return l;
    }

    /** Identifiant d'appel de la sonde s'il a la forme attendue, sinon null (rien n'est renvoye). */
    public static String identifiantSonde(String v) {
        return v != null && v.length() <= 32 && ID_SONDE.matcher(v).matches() ? v : null;
    }

    public static String valeur(long nanos) {
        return String.format(Locale.ROOT, "app;dur=%.1f", Math.max(0, nanos) / 1_000_000.0);
    }
}
