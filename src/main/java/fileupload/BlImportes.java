package fileupload;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Map;
import org.json.JSONArray;
import rest.service.extranet.commun.BlSaisis;

/**
 * Demande du 01/12 (lot C) : regles, sans base, de la creation des bons de livraison en lot depuis les commandes
 * importees (une commande par numero de BL).
 * <ul>
 * <li>etat d'une commande ({@link #etat}) : seules PRET et ECART se creent ; ECART (HT de la facture different du
 * montant de la commande) n'est pas coche d'office, comme « Créer BL » demande alors confirmation ;</li>
 * <li>date proposee ({@link #dates}) : celle de la facture ou du BL dans les listes DPCI gardees par l'extranet, sinon
 * la date du jour ; modifiable avant la creation, jamais dans le futur ({@link #dateValide}).</li>
 * </ul>
 */
public final class BlImportes {

    public static final String PRET = "PRET";
    public static final String ECART = "ECART";
    public static final String A_RECONCILIER = "A_RECONCILIER";
    public static final String MONTANTS_INCONNUS = "MONTANTS_INCONNUS";
    public static final String DEJA_SAISI = "DEJA_SAISI";
    public static final String SANS_LIGNE = "SANS_LIGNE";

    private BlImportes() {
    }

    /**
     * Etat d'une commande importee sans bon de livraison, par ordre de priorite : sans ligne, produits a reconcilier,
     * montants inconnus, numero deja saisi sur un autre BL du grossiste, ecart de montant, pret.
     */
    public static String etat(int lignes, boolean aReconcilier, Long ht, Long tva, boolean dejaSaisi,
            long montantCommande) {
        if (lignes <= 0) {
            return SANS_LIGNE;
        }
        if (aReconcilier) {
            return A_RECONCILIER;
        }
        if (ht == null || tva == null || ht < 0 || tva < 0 || ht > Integer.MAX_VALUE || tva > Integer.MAX_VALUE) {
            return MONTANTS_INCONNUS;
        }
        if (dejaSaisi) {
            return DEJA_SAISI;
        }
        return ht == montantCommande ? PRET : ECART;
    }

    public static boolean creable(String etat) {
        return PRET.equals(etat) || ECART.equals(etat);
    }

    /** Libelle affiche de l'etat. */
    public static String libelle(String etat) {
        switch (etat) {
        case PRET:
            return "Prêt";
        case ECART:
            return "Écart avec la commande";
        case A_RECONCILIER:
            return "Produits à réconcilier";
        case MONTANTS_INCONNUS:
            return "Montants inconnus : utilisez « Créer BL »";
        case DEJA_SAISI:
            return "Numéro déjà saisi";
        case SANS_LIGNE:
            return "Commande sans ligne";
        default:
            return etat;
        }
    }

    /**
     * Dates des listes DPCI de l'extranet, par numero rendu comparable ({@link BlSaisis#normal}) : colonne 0 = date,
     * colonne {@code colNumero} = n° de facture. Les premieres listes passees l'emportent (factures avant BL).
     */
    public static void ajouterDates(Map<String, LocalDate> dates, Iterable<String> cellules, int colNumero) {
        for (String c : cellules) {
            try {
                JSONArray a = new JSONArray(c);
                String n = BlSaisis.normal(a.optString(colNumero, ""));
                LocalDate d = date(a.optString(0, ""));
                if (n != null && d != null) {
                    dates.putIfAbsent(n, d);
                }
            } catch (RuntimeException e) {
                // ligne illisible : ignoree, la date du jour sera proposee
            }
        }
    }

    /** Date proposee : celle de l'extranet pour ce numero, sinon aujourd'hui (jamais dans le futur). */
    public static LocalDate dateProposee(Map<String, LocalDate> dates, String numero, LocalDate aujourdhui) {
        LocalDate d = numero == null ? null : dates.get(BlSaisis.normal(numero));
        return d == null || d.isAfter(aujourdhui) ? aujourdhui : d;
    }

    /** Date lue : AAAA-MM-JJ ou JJ/MM/AAAA ; null sinon. */
    public static LocalDate date(String s) {
        String t = s == null ? "" : s.trim();
        for (DateTimeFormatter f : new DateTimeFormatter[] { DateTimeFormatter.ISO_LOCAL_DATE,
                DateTimeFormatter.ofPattern("dd/MM/uuuu") }) {
            try {
                return LocalDate.parse(t.length() > 10 ? t.substring(0, 10) : t, f);
            } catch (DateTimeParseException e) {
                // format suivant
            }
        }
        return null;
    }

    /** Date de creation demandee : AAAA-MM-JJ, au plus aujourd'hui, au plus 2 ans en arriere ; null sinon. */
    public static LocalDate dateValide(String s, LocalDate aujourdhui) {
        LocalDate d;
        try {
            d = LocalDate.parse(s == null ? "" : s.trim());
        } catch (DateTimeParseException e) {
            return null;
        }
        return d.isAfter(aujourdhui) || d.isBefore(aujourdhui.minusYears(2)) ? null : d;
    }
}
