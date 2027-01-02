package rest.service.impl.statfamille;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Comparaison par famille d'articles (demande du 02/01/2027) : 3 ou 6 derniers mois (une colonne par mois), 2 ou 3
 * dernieres annees (une colonne par annee). Les periodes comparees sont completes : le mois ou l'annee en cours n'est
 * ajoute, en derniere colonne, que sur demande, et n'entre jamais dans l'evolution (2 jours contre un mois entier).
 * Montants bruts (remise non deduite), comme l'onglet « Statistique famille ».
 */
public final class ComparaisonPeriodes {

    private ComparaisonPeriodes() {
    }

    /** Choix propose a l'ecran. */
    public enum Choix {
        MOIS_3(3, false), MOIS_6(6, false), ANS_2(2, true), ANS_3(3, true);

        private final int nombre;
        private final boolean annee;

        Choix(int nombre, boolean annee) {
            this.nombre = nombre;
            this.annee = annee;
        }

        /** Le choix de ce nom ; absent ou inconnu : 3 derniers mois. */
        public static Choix de(String nom) {
            for (Choix c : values()) {
                if (c.name().equals(nom)) {
                    return c;
                }
            }
            return MOIS_3;
        }
    }

    /** Une colonne : du premier mois au dernier mois inclus. */
    public static final class Periode {

        private final YearMonth premier;
        private final YearMonth dernier;
        private final String libelle;
        private final boolean enCours;

        Periode(YearMonth premier, YearMonth dernier, String libelle, boolean enCours) {
            this.premier = premier;
            this.dernier = dernier;
            this.libelle = libelle;
            this.enCours = enCours;
        }

        public LocalDate debut() {
            return premier.atDay(1);
        }

        /** Lendemain du dernier jour. */
        public LocalDate finExclue() {
            return dernier.plusMonths(1).atDay(1);
        }

        boolean contient(YearMonth mois) {
            return !mois.isBefore(premier) && !mois.isAfter(dernier);
        }

        public String getLibelle() {
            return libelle;
        }

        public boolean isEnCours() {
            return enCours;
        }
    }

    /** Ventes d'une famille sur un mois ; mois = annee x 100 + mois. */
    public static final class Ligne {

        private final String familleId;
        private final String code;
        private final String libelle;
        private final int mois;
        private final long ttc;
        private final long tva;
        private final long achat;

        public Ligne(String familleId, String code, String libelle, int mois, long ttc, long tva, long achat) {
            this.familleId = familleId;
            this.code = code;
            this.libelle = libelle;
            this.mois = mois;
            this.ttc = ttc;
            this.tva = tva;
            this.achat = achat;
        }
    }

    /** Periodes dans l'ordre du temps, la periode en cours en dernier. */
    public static List<Periode> periodes(Choix choix, LocalDate jour, boolean avecEnCours) {
        List<Periode> out = new ArrayList<>();
        int fin = avecEnCours ? 0 : 1;
        for (int i = choix.nombre; i >= fin; i--) {
            if (choix.annee) {
                int an = jour.getYear() - i;
                out.add(new Periode(YearMonth.of(an, 1), YearMonth.of(an, 12), an + (i == 0 ? " (en cours)" : ""),
                        i == 0));
            } else {
                YearMonth m = YearMonth.from(jour).minusMonths(i);
                String nom = m.getMonth().getDisplayName(TextStyle.FULL, Locale.FRENCH);
                out.add(new Periode(m, m, Character.toUpperCase(nom.charAt(0)) + nom.substring(1) + " " + m.getYear()
                        + (i == 0 ? " (en cours)" : ""), i == 0));
            }
        }
        return out;
    }

    private static final String[] MESURES = { "ttc", "ht", "achat", "marge" };

    /**
     * Reponse de l'ecran : colonnes, une ligne par famille vendue dans au moins une des periodes, totaux. Chaque mesure
     * (ttc, ht, achat, marge) est un tableau, une valeur par colonne ; une famille sans vente y vaut 0.
     */
    public static JSONObject construire(List<Periode> periodes, Collection<Ligne> lignes) {
        Map<String, long[][]> valeurs = new TreeMap<>();
        Map<String, Ligne> familles = new TreeMap<>();
        long[][] totaux = new long[MESURES.length][periodes.size()];
        for (Ligne l : lignes) {
            YearMonth mois = YearMonth.of(l.mois / 100, l.mois % 100);
            for (int i = 0; i < periodes.size(); i++) {
                if (periodes.get(i).contient(mois)) {
                    String cle = (l.code == null ? "" : l.code) + '\u0000' + l.familleId;
                    familles.putIfAbsent(cle, l);
                    long[][] v = valeurs.computeIfAbsent(cle, k -> new long[MESURES.length][periodes.size()]);
                    long ht = l.ttc - l.tva;
                    long[] ajout = { l.ttc, ht, l.achat, ht - l.achat };
                    for (int m = 0; m < MESURES.length; m++) {
                        v[m][i] += ajout[m];
                        totaux[m][i] += ajout[m];
                    }
                }
            }
        }
        JSONArray colonnes = new JSONArray();
        for (Periode p : periodes) {
            colonnes.put(new JSONObject().put("libelle", p.getLibelle()).put("enCours", p.isEnCours())
                    .put("debut", p.debut().toString()).put("fin", p.finExclue().minusDays(1).toString()));
        }
        JSONArray data = new JSONArray();
        valeurs.forEach((cle, v) -> {
            Ligne l = familles.get(cle);
            data.put(mesures(v).put("familleId", l.familleId).put("code", l.code).put("libelle", l.libelle));
        });
        return new JSONObject().put("success", true).put("total", data.length()).put("periodes", colonnes)
                .put("data", data).put("totaux", mesures(totaux));
    }

    private static JSONObject mesures(long[][] v) {
        JSONObject o = new JSONObject();
        for (int m = 0; m < MESURES.length; m++) {
            JSONArray a = new JSONArray();
            for (long x : v[m]) {
                a.put(x);
            }
            o.put(MESURES[m], a);
        }
        return o;
    }
}
