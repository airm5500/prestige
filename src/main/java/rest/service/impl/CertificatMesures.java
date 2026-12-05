package rest.service.impl;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Demande du 04/12 (capitale) : certificat de prise de tension ou de parametres, imprime depuis la fiche client. Le
 * certificat reprend les mesures ENREGISTREES dans la fiche pour le jour choisi : rien n'est ressaisi, et ce qui est
 * imprime est ce que la fiche montre. Classe pure (test de coherence).
 * <ul>
 * <li>tension : la derniere mesure du jour de chaque bras (D, G) ; une tension sans bras est imprimee a part ;</li>
 * <li>pouls (frequence cardiaque) : la derniere mesure du jour ;</li>
 * <li>autres parametres (poids, taille, glycemies, temperature, saturation...) : la derniere mesure du jour, dans
 * l'ordre des parametres ; IMC calcule du poids et de la taille du jour, comme la fiche ;</li>
 * <li>une mesure d'un autre jour n'est jamais imprimee.</li>
 * </ul>
 */
public final class CertificatMesures {

    public static final String TITRE_TENSION = "CERTIFICAT DE PRISE DE TENSION ARTÉRIELLE";
    public static final String TITRE_PARAMETRES = "CERTIFICAT DE PRISE DE PARAMÈTRES";

    /** Une mesure du client : parametre, valeurs, bras, horodatage AAAA-MM-JJTHH:MM (ou plus long). */
    public static final class Mesure {
        final String code, libelle, unite, genre, cote, quand;
        final int decimales, ordre;
        final double valeur;
        final Double valeur2;

        public Mesure(String code, String libelle, String unite, String genre, int decimales, int ordre, double valeur,
                Double valeur2, String cote, String quand) {
            this.code = code == null ? "" : code;
            this.libelle = libelle == null ? "" : libelle;
            this.unite = unite == null ? "" : unite;
            this.genre = genre == null ? "" : genre;
            this.decimales = decimales;
            this.ordre = ordre;
            this.valeur = valeur;
            this.valeur2 = valeur2;
            this.cote = cote == null ? "" : cote.trim();
            this.quand = quand == null ? "" : quand;
        }

        String jour() {
            return quand.length() >= 10 ? quand.substring(0, 10) : quand;
        }
    }

    private CertificatMesures() {
    }

    /**
     * @param mesures
     *            toutes les mesures du client (tous jours)
     * @param jour
     *            le jour du certificat, AAAA-MM-JJ
     */
    public static JSONObject construire(List<Mesure> mesures, String jour) {
        List<Mesure> duJour = new ArrayList<>();
        for (Mesure m : mesures == null ? Collections.<Mesure> emptyList() : mesures) {
            if (m.jour().equals(jour)) {
                duJour.add(m);
            }
        }
        // la plus recente en dernier : la derniere ecrite dans la table gagne
        duJour.sort(Comparator.comparing((Mesure m) -> m.quand));
        Map<String, Mesure> tension = new LinkedHashMap<>();
        Mesure pouls = null;
        Map<String, Mesure> autres = new LinkedHashMap<>();
        for (Mesure m : duJour) {
            if ("tension".equals(m.genre)) {
                tension.put("D".equals(m.cote) || "G".equals(m.cote) ? m.cote : "", m);
            } else if ("FREQ_CARDIAQUE".equals(m.code)) {
                pouls = m;
            } else {
                autres.put(m.code + "|" + m.libelle, m);
            }
        }
        JSONObject r = new JSONObject().put("jour", jour);
        r.put("titre", tension.isEmpty() ? TITRE_PARAMETRES : TITRE_TENSION);
        r.put("tensionDroite", tension.containsKey("D") ? tensionTexte(tension.get("D")) : JSONObject.NULL);
        r.put("tensionGauche", tension.containsKey("G") ? tensionTexte(tension.get("G")) : JSONObject.NULL);
        r.put("tensionSansBras", tension.containsKey("") ? tensionTexte(tension.get("")) : JSONObject.NULL);
        r.put("pouls", pouls == null ? JSONObject.NULL : valeurTexte(pouls.valeur, 0) + " bts/mn");
        List<Mesure> triees = new ArrayList<>(autres.values());
        triees.sort(Comparator.comparingInt((Mesure m) -> m.ordre).thenComparing(m -> m.libelle));
        JSONArray lignes = new JSONArray();
        Double poids = null, taille = null;
        for (Mesure m : triees) {
            lignes.put(new JSONObject().put("code", m.code).put("libelle", m.libelle).put("texte",
                    valeurTexte(m.valeur, m.decimales) + (m.unite.isEmpty() ? "" : " " + m.unite)));
            if ("POIDS".equals(m.code)) {
                poids = m.valeur;
            } else if ("TAILLE".equals(m.code)) {
                taille = m.valeur;
            }
        }
        Double imc = NormeClinique.imc(poids, taille);
        if (imc != null) {
            lignes.put(new JSONObject().put("code", "IMC").put("libelle", "IMC").put("texte",
                    valeurTexte(imc, 1) + " kg/m²"));
        }
        r.put("lignes", lignes);
        r.put("vide", duJour.isEmpty());
        return r;
    }

    static String tensionTexte(Mesure m) {
        return valeurTexte(m.valeur, 0) + "/" + (m.valeur2 == null ? "?" : valeurTexte(m.valeur2, 0)) + " "
                + (m.unite.isEmpty() ? "mmHg" : m.unite);
    }

    /** Nombre a la francaise : virgule decimale, le nombre de decimales du parametre. */
    static String valeurTexte(double v, int decimales) {
        int d = Math.max(0, Math.min(3, decimales));
        return String.format(Locale.FRANCE, "%." + d + "f", v).replace(' ', ' ').replace(' ', ' ');
    }
}
