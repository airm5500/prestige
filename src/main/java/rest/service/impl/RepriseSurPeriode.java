package rest.service.impl;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Demande du 28/12 (suite du point 10 du plan du 14/12) : la part « reprise d'un autre logiciel » d'une periode, pour
 * la balance vente / caisse, le recapitulatif d'activite et les tableaux de bord. Calcul pur, sans base.
 * <ul>
 * <li>un mois entierement couvert par la periode est compte en entier ;</li>
 * <li>un mois couvert en partie n'est pas compte (reglage par defaut) et la periode le signale ; avec le reglage «
 * prorata », il est compte au prorata des jours couverts (arrondi a l'unite, mois par mois) et marque « estime » ;</li>
 * <li>un champ facultatif (CA HT, nombre de ventes, comptant, credit, marge, TVA) n'a de total que si tous les mois
 * comptes le portent : sinon il reste vide, plutot qu'un total faux.</li>
 * </ul>
 * La part reprise reste a part : les totaux Prestige ne changent jamais ; seul le total « Prestige + repris » l'ajoute.
 */
public final class RepriseSurPeriode {

    /** Reglage KEY_REPRISE_PERIODE_PARTIELLE. */
    public static final String NON_COMPTE = "NON_COMPTE";
    public static final String PRORATA = "PRORATA";
    /** Reglage KEY_REPRISE_SAISIE. */
    public static final String SIMPLE = "SIMPLE";
    public static final String DETAILLEE = "DETAILLEE";

    /** Champs facultatifs, dans l'ordre des colonnes de t_historique_externe. */
    public static final String[] FACULTATIFS = { "caHt", "nbVentes", "comptant", "credit", "marge", "tva" };
    private static final int I_COMPTANT = 2, I_CREDIT = 3;

    private RepriseSurPeriode() {
    }

    /** Un mois repris, tel qu'en base : CA TTC et achats obligatoires, le reste a null s'il n'est pas renseigne. */
    public static final class Ligne {
        public final String mois;
        public final long caTtc;
        public final long achatsTtc;
        /** caHt, nbVentes, comptant, credit, marge, tva (FACULTATIFS) */
        public final Long[] facultatifs;

        public Ligne(String mois, long caTtc, long achatsTtc, Long... facultatifs) {
            this.mois = mois;
            this.caTtc = caTtc;
            this.achatsTtc = achatsTtc;
            this.facultatifs = new Long[FACULTATIFS.length];
            for (int i = 0; i < FACULTATIFS.length && facultatifs != null && i < facultatifs.length; i++) {
                this.facultatifs[i] = facultatifs[i];
            }
        }
    }

    /** Part reprise d'une periode. */
    public static final class Resultat {
        public long caTtc;
        public long achatsTtc;
        /** null : au moins un mois compte ne le porte pas (ou aucun mois compte) */
        public final Long[] facultatifs = new Long[FACULTATIFS.length];
        /** mois comptes en entier */
        public final List<String> comptes = new ArrayList<>();
        /** mois couverts en partie : non comptes (reglage par defaut) ou comptes au prorata */
        public final List<String> partiels = new ArrayList<>();
        public boolean estime;

        public boolean vide() {
            return comptes.isEmpty() && (partiels.isEmpty() || !estime);
        }
    }

    /**
     * @param du
     *            premier jour de la periode (inclus)
     * @param au
     *            dernier jour (inclus) ; si avant {@code du}, les bornes sont echangees
     * @param prorata
     *            vrai : mois partiels au prorata des jours ; faux : non comptes
     */
    public static Resultat calculer(LocalDate du, LocalDate au, Collection<Ligne> lignes, boolean prorata) {
        Resultat r = new Resultat();
        if (du == null || au == null) {
            return r;
        }
        if (au.isBefore(du)) {
            LocalDate t = du;
            du = au;
            au = t;
        }
        boolean[] present = new boolean[FACULTATIFS.length];
        boolean[] manque = new boolean[FACULTATIFS.length];
        long[] somme = new long[FACULTATIFS.length];
        List<Ligne> triees = new ArrayList<>(lignes);
        triees.sort((a, b) -> a.mois.compareTo(b.mois));
        for (Ligne l : triees) {
            YearMonth m = YearMonth.parse(l.mois);
            LocalDate debut = m.atDay(1), fin = m.atEndOfMonth();
            if (fin.isBefore(du) || debut.isAfter(au)) {
                continue;
            }
            LocalDate a = debut.isBefore(du) ? du : debut, b = fin.isAfter(au) ? au : fin;
            long jours = b.toEpochDay() - a.toEpochDay() + 1, joursMois = m.lengthOfMonth();
            boolean entier = jours == joursMois;
            if (!entier) {
                r.partiels.add(l.mois);
                if (!prorata) {
                    continue;
                }
                r.estime = true;
            } else {
                r.comptes.add(l.mois);
            }
            long ca = part(l.caTtc, jours, joursMois);
            r.caTtc += ca;
            r.achatsTtc += part(l.achatsTtc, jours, joursMois);
            /* retour Codex du 29/12 : comptant + credit = CA saisi reste vrai au prorata (credit = CA - comptant) */
            Long comptant = l.facultatifs[I_COMPTANT], credit = l.facultatifs[I_CREDIT];
            boolean ventile = comptant != null && credit != null && comptant + credit == l.caTtc;
            for (int i = 0; i < FACULTATIFS.length; i++) {
                if (l.facultatifs[i] == null) {
                    manque[i] = true;
                } else {
                    present[i] = true;
                    somme[i] += ventile && i == I_CREDIT ? ca - part(comptant, jours, joursMois)
                            : part(l.facultatifs[i], jours, joursMois);
                }
            }
        }
        for (int i = 0; i < FACULTATIFS.length; i++) {
            r.facultatifs[i] = present[i] && !manque[i] ? somme[i] : null;
        }
        return r;
    }

    /**
     * Part d'un montant pour {@code jours} jours sur {@code joursMois} : arrondi a l'unite, demi-unite eloignee de zero
     * (comme HALF_UP), pour une marge negative comme pour un montant positif.
     */
    static long part(long montant, long jours, long joursMois) {
        if (jours >= joursMois) {
            return montant;
        }
        if (montant < 0) {
            return -part(-montant, jours, joursMois);
        }
        /* montants bornes a 1e11 et jours <= 31 : le produit tient dans un long */
        long p = montant * jours;
        long q = Math.floorDiv(p, joursMois), reste = Math.floorMod(p, joursMois);
        return reste * 2 >= joursMois ? q + 1 : q;
    }

    /** Le champ facultatif nomme, ou null. */
    public static Long facultatif(Resultat r, String nom) {
        for (int i = 0; i < FACULTATIFS.length; i++) {
            if (FACULTATIFS[i].equals(nom)) {
                return r.facultatifs[i];
            }
        }
        throw new IllegalArgumentException(nom);
    }

    /**
     * Bloc « reprise » joint a la reponse d'un ecran. {@code prestigeCa} / {@code prestigeAchats} : les totaux Prestige
     * de l'ecran (inchanges), pour le total « Prestige + repris ». En saisie simple, les champs detailles ne sont pas
     * envoyes : l'ecran les laisse vides.
     */
    public static JSONObject json(Resultat r, String saisie, String periodePartielle, long prestigeCa,
            long prestigeAchats) {
        boolean detaillee = DETAILLEE.equals(saisie);
        JSONObject o = new JSONObject().put("present", !r.vide()).put("saisie", detaillee ? DETAILLEE : SIMPLE)
                .put("periodePartielle", PRORATA.equals(periodePartielle) ? PRORATA : NON_COMPTE).put("caTtc", r.caTtc)
                .put("achatsTtc", r.achatsTtc).put("estime", r.estime).put("moisComptes", new JSONArray(r.comptes))
                .put("moisPartiels", new JSONArray(r.partiels)).put("prestigeCa", prestigeCa)
                .put("prestigeAchats", prestigeAchats).put("totalCa", prestigeCa + r.caTtc)
                .put("totalAchats", prestigeAchats + r.achatsTtc);
        for (int i = 0; i < FACULTATIFS.length; i++) {
            boolean detail = i >= 2;
            Long v = r.facultatifs[i];
            o.put(FACULTATIFS[i], v == null || (detail && !detaillee) ? JSONObject.NULL : v);
        }
        o.put("mention", mention(r, PRORATA.equals(periodePartielle)));
        return o;
    }

    /** Phrase affichee sous la ligne reprise : mois partiels non comptes, ou estimes. */
    static String mention(Resultat r, boolean prorata) {
        if (r.partiels.isEmpty()) {
            return "";
        }
        String liste = String.join(", ", r.partiels);
        return prorata
                ? "Estimé : mois couverts en partie par la période, comptés au prorata des jours (" + liste + ")."
                : "Non compté : mois repris couverts en partie par la période (" + liste
                        + "). Choisissez le mois entier pour l'inclure.";
    }
}
