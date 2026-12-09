package rest.service.impl.abc;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * Plan du 08/12, point 6 : evolution de la classe ABC d'un produit, affichee en badge (fiche article, suggestion, ecran
 * ABC).
 * <ul>
 * <li>le dernier reclassement a change la classe : fleche verte (monte) ou rouge (descend), « A → B (déc.) » ;</li>
 * <li>un reclassement plus recent a garde la classe : tiret noir (maintien), « B depuis déc. » ;</li>
 * <li>aucun changement connu mais reclasse depuis le debut du suivi : tiret, « A maintenue » ;</li>
 * <li>premiere classification (aucune classe avant) : pas de fleche, puis « A depuis déc. » une fois reclasse ;</li>
 * <li>sinon (pas de classe, ou rien de connu depuis le debut du suivi) : pas de badge (depart sans fleche).</li>
 * </ul>
 * Une classe enregistree differente de la derniere classe de l'historique (posee hors des deux voies suivies) ne donne
 * pas de badge : rien n'est affirme qui ne soit prouve par l'historique.
 */
public final class EvolutionAbc {

    public static final String MONTE = "monte";
    public static final String DESCEND = "descend";
    public static final String MAINTIEN = "maintien";
    public static final String AUCUN = "";

    /** Ecart toleré entre la date d'un changement et la date de mise a jour de la classe (meme ecriture). */
    static final long TOLERANCE_MS = 2000L;

    private static final String[] MOIS = { "janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.",
            "oct.", "nov.", "déc." };

    public final String sens;
    public final String texte;
    public final String infobulle;

    private EvolutionAbc(String sens, String texte, String infobulle) {
        this.sens = sens;
        this.texte = texte;
        this.infobulle = infobulle;
    }

    public static final EvolutionAbc RIEN = new EvolutionAbc(AUCUN, "", "");

    /**
     * @param classe
     *            classe enregistree sur la fiche (lettre), vide si non classe
     * @param avant
     *            classe avant le dernier changement connu (null si aucun)
     * @param apres
     *            classe apres le dernier changement connu
     * @param dateChangement
     *            date du dernier changement connu
     * @param origine
     *            AUTO ou APPLIQUER
     * @param dateMajClasse
     *            date de la derniere ecriture de la classe sur la fiche (dt_UPDATED_CLASSE_ABC)
     * @param debutSuivi
     *            debut du suivi des changements (parametre ABC_HISTO_DEBUT), peut etre null
     * @param aujourdhui
     *            date du jour (l'annee n'est ecrite que si elle differe)
     */
    public static EvolutionAbc calculer(String classe, String avant, String apres, Date dateChangement, String origine,
            Date dateMajClasse, Date debutSuivi, Date aujourdhui) {
        String c = lettre(classe);
        if (c.isEmpty()) {
            return RIEN;
        }
        String av = lettre(avant), ap = lettre(apres);
        if (dateChangement != null && !ap.isEmpty()) {
            if (!ap.equals(c) || av.equals(ap)) {
                return RIEN;
            }
            String jour = new SimpleDateFormat("dd/MM/yyyy", Locale.FRANCE).format(dateChangement);
            String par = "APPLIQUER".equals(origine) ? "appliqué depuis l'écran ABC" : "reclassement automatique";
            boolean dernier = dateMajClasse == null
                    || dateChangement.getTime() >= dateMajClasse.getTime() - TOLERANCE_MS;
            if (av.isEmpty()) {
                // premiere classification : depart sans fleche, puis « A depuis déc. » aux reclassements suivants
                return dernier ? RIEN
                        : new EvolutionAbc(MAINTIEN, ap + " depuis " + mois(dateChangement, aujourdhui),
                                "Classe " + ap + " depuis le " + jour + " (première classification), maintenue au"
                                        + " reclassement du "
                                        + new SimpleDateFormat("dd/MM/yyyy", Locale.FRANCE).format(dateMajClasse));
            }
            if (dernier) {
                String sens = ap.compareTo(av) < 0 ? MONTE : DESCEND;
                return new EvolutionAbc(sens, av + " → " + ap + " (" + mois(dateChangement, aujourdhui) + ")",
                        (MONTE.equals(sens) ? "Montée" : "Descente") + " de " + av + " à " + ap + " le " + jour + " ("
                                + par + ")");
            }
            return new EvolutionAbc(MAINTIEN, ap + " depuis " + mois(dateChangement, aujourdhui),
                    "Classe " + ap + " depuis le " + jour + " (avant : " + av + "), maintenue au reclassement du "
                            + new SimpleDateFormat("dd/MM/yyyy", Locale.FRANCE).format(dateMajClasse));
        }
        if (dateMajClasse != null && debutSuivi != null && dateMajClasse.after(debutSuivi)) {
            return new EvolutionAbc(MAINTIEN, c + " maintenue", "Classe " + c + " maintenue au reclassement du "
                    + new SimpleDateFormat("dd/MM/yyyy", Locale.FRANCE).format(dateMajClasse));
        }
        return RIEN;
    }

    /** Mois abrege (« déc. »), suivi de l'annee si elle n'est pas celle du jour (« déc. 2025 »). */
    static String mois(Date d, Date aujourdhui) {
        Calendar c = Calendar.getInstance();
        c.setTime(d);
        int annee = c.get(Calendar.YEAR);
        String m = MOIS[c.get(Calendar.MONTH)];
        Calendar j = Calendar.getInstance();
        j.setTime(aujourdhui == null ? new Date() : aujourdhui);
        return annee == j.get(Calendar.YEAR) ? m : m + " " + annee;
    }

    /** Lettre d'une classe : « A », ou la partie apres le dernier tiret bas d'un identifiant (« ABC_CLASSE_A »). */
    static String lettre(String v) {
        return rest.service.dto.ClasseAbc.lettre(v);
    }

    /**
     * Sens du passage d'une classe enregistree a la classe calculee (colonne « Si appliqué » de l'ecran ABC) : monte,
     * descend, maintien (meme classe), ou vide si l'une des deux manque (produit pas encore classe).
     */
    public static String siApplique(String enregistree, String calculee) {
        String e = lettre(enregistree), c = lettre(calculee);
        if (e.isEmpty() || c.isEmpty()) {
            return AUCUN;
        }
        int r = c.compareTo(e);
        return r == 0 ? MAINTIEN : (r < 0 ? MONTE : DESCEND);
    }
}
