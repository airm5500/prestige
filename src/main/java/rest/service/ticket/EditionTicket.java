package rest.service.ticket;

import java.util.Date;

/**
 * Plan du 03/12/2026, point 14 : premiere edition ou duplicata d'un ticket (vente comptant, avoir, depot, reglement de
 * differe, reglement de facture). Regles pures, sans base ; la trace est la table {@code ticket_edition}.
 * <ul>
 * <li>la premiere impression reelle est l'original, toute impression suivante porte « DUPLICATA » ;</li>
 * <li>un document anterieur a la mise en service (aucune trace possible) a deja ete imprime a sa cloture : sa
 * reimpression porte « DUPLICATA » ;</li>
 * <li>les exemplaires d'une meme impression (deux a la cloture) forment une seule edition ;</li>
 * <li>l'apercu montre ce que l'impression montrerait, sans rien tracer.</li>
 * </ul>
 */
public final class EditionTicket {

    public static final String VENTE = "VENTE";
    public static final String DEPOT = "DEPOT";
    public static final String REGLEMENT_DIFFERE = "REGLEMENT_DIFFERE";
    public static final String REGLEMENT_FACTURE = "REGLEMENT_FACTURE";

    public static final String ORIGINAL = "ORIGINAL";
    public static final String DUPLICATA = "DUPLICATA";
    static final String SUFFIXE = " - " + DUPLICATA;

    private EditionTicket() {
    }

    /**
     * @param editionsDeja
     *            impressions reelles deja tracees pour ce document
     * @param dateDocument
     *            date du document (cloture de la vente, creation du reglement) ; null si inconnue
     * @param debutSuivi
     *            mise en service de la trace ; null si inconnue (table absente) : seule la trace compte
     */
    public static boolean duplicata(long editionsDeja, Date dateDocument, Date debutSuivi) {
        if (editionsDeja > 0) {
            return true;
        }
        return dateDocument != null && debutSuivi != null && dateDocument.before(debutSuivi);
    }

    /** Titre imprime : « Ticket N° 12 » devient « Ticket N° 12 - DUPLICATA » ; un titre vide devient « DUPLICATA ». */
    public static String titre(String titre, boolean duplicata) {
        String t = titre == null ? "" : titre;
        if (!duplicata || estDuplicata(t)) {
            return t;
        }
        if (t.trim().isEmpty()) {
            return DUPLICATA;
        }
        // « Ticket N° 12 | Bon N°:: 55 » : la mention reste dans le titre, le bon garde sa place (bloc du client)
        int bon = t.indexOf(" | ");
        return bon < 0 ? t + SUFFIXE : t.substring(0, bon) + SUFFIXE + t.substring(bon);
    }

    public static boolean estDuplicata(String titre) {
        return titre != null && titre.toUpperCase(java.util.Locale.FRENCH).contains(DUPLICATA);
    }
}
