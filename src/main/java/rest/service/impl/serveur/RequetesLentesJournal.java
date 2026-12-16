package rest.service.impl.serveur;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Mesures cote serveur (etape C1 du plan des sondes, 16/12) : chaque appel de l'API qui dure plus de {@link #SEUIL_MS}
 * ms dans ce Payara est note dans {@code logs/requetes-lentes-AAAA-MM-JJ.log}, sur le disque du poste. Avant, Payara ne
 * gardait aucune duree : une lenteur vue par la sonde des gels ne pouvait etre rapprochee de rien (« Non explique. Pas
 * de journal des requetes lentes », ferke, 14/12).
 * <p>
 * Une ligne : debut (date et heure), methode, route (chemin sans hote ni parametres, identifiants remplaces par
 * {@code {id}}, meme regle que la sonde), duree, statut HTTP, compte, poste (nom « Ce poste », jamais une adresse),
 * identifiant d'appel de la sonde ({@code X-Sonde-Id}) et le Payara qui a traite. Jamais les parametres de la requete
 * ni son corps : une recherche par nom de patient n'y entre pas.
 */
public final class RequetesLentesJournal {

    public static final String PREFIXE = "requetes-lentes";
    public static final long SEUIL_MS = 1000L;
    private static final Pattern METHODE = Pattern.compile("GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS");
    private static final Pattern COMPTE = Pattern.compile("[\\p{L}\\p{N}._@\\-]{1,60}");
    static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss", Locale.ROOT);

    private RequetesLentesJournal() {
    }

    /** Vrai si la duree merite une ligne. */
    public static boolean aNoter(long dureeMs) {
        return dureeMs >= SEUIL_MS;
    }

    /** Route d'un appel : la meme forme que les chemins de la sonde des gels (rapprochement par chemin). */
    public static String route(String uri) {
        return SondeGelsJournal.chemin(new JSONObject().put("u", uri == null ? "" : uri));
    }

    /**
     * Ligne du journal.
     *
     * @param debut
     *            heure d'arrivee de la requete
     * @param enTetePoste
     *            en-tete X-Poste deja decode (nom « Ce poste »), ou null
     * @param locale
     *            requete venue du poste meme de ce Payara
     */
    public static JSONObject ligne(LocalDateTime debut, String methode, String uri, long dureeMs, int statut,
            String compte, String enTetePoste, boolean locale, String nomMachine, String sondeId, String serveur,
            String domaine) {
        String[] poste = SondeGelsJournal.poste(enTetePoste, null, locale, nomMachine);
        String m = methode == null ? "" : methode.toUpperCase(Locale.ROOT);
        String c = compte == null ? "" : compte.trim();
        String id = filter.ServerTimingFilter.identifiantSonde(sondeId);
        JSONObject o = new JSONObject().put("date", debut.format(DATE))
                .put("methode", METHODE.matcher(m).matches() ? m : "").put("route", route(uri))
                .put("ms", Math.max(0, Math.min(dureeMs, 86_400_000L)))
                .put("statut", statut >= 100 && statut <= 599 ? statut : 0)
                .put("utilisateur", COMPTE.matcher(c).matches() ? c : "").put("poste", poste[0])
                .put("posteSource", poste[1]).put("serveur", serveur == null ? "" : SondeGelsJournal.nomSaisi(serveur))
                .put("domaine", domaine == null ? "" : domaine);
        if (id != null) {
            o.put("sondeId", id);
        }
        return o;
    }
}
