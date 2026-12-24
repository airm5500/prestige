package util.whatsapp;

import java.time.LocalDateTime;
import org.json.JSONObject;

/**
 * Depart d'un message WhatsApp Web (demande du 24/12). Le service compagnon met chaque message en file et l'envoie plus
 * tard, selon ses regles : heures d'envoi, delai entre deux messages. Tant que le depart n'est pas confirme (rapport «
 * sent » du service), le message est « En attente » et non « Envoyé ».
 */
public final class DepartWhatsApp {

    /** Statut enregistre d'un message remis au service WhatsApp Web et pas encore parti. */
    public static final String EN_ATTENTE = "EN_ATTENTE";

    private DepartWhatsApp() {
    }

    /**
     * Depart prevu, pour l'ecran. Hors des heures d'envoi [debut, fin[ : l'ouverture suivante, comme le fait le
     * service.
     *
     * @param regles
     *            regles completees (heureDebut, heureFin)
     */
    public static String prevu(JSONObject regles, LocalDateTime maintenant) {
        int debut = regles.optInt("heureDebut", 8);
        int fin = regles.optInt("heureFin", 20);
        int h = maintenant.getHour();
        if (h >= debut && h < fin) {
            return "Départ dans quelques minutes";
        }
        return "Départ " + (h >= fin ? "demain " : "") + "à partir de " + debut + " h";
    }
}
