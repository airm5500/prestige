package rest.service.impl;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import rest.service.SuggestionService;
import util.Constant;

/**
 * Plan du 20/12/2026, point 2 : statut de la suggestion obtenue par le bouton FUSIONNER et texte de sa bulle (i).
 *
 * <p>
 * Regles (decisions de l'utilisateur) :
 * <ul>
 * <li>la cible devient « CLÔTURÉE » (et verrouillee : plus de saisie ni de commande) quand AUCUNE suggestion fusionnee
 * n'est encore modifiable, c'est-a-dire quand toutes sont cloturees ou commandees ; sinon elle devient « MANUELLE »
 * ;</li>
 * <li>la bulle dit toujours d'ou vient chaque suggestion : reference, statut et mode d'origine. Statut commun :
 * « suggestion R1 et R2 fusionné et clôturé », « suggestion R1 et R2 commandé et fusionné », « suggestion R1 et R2
 * commandé.csv et fusionné » ; statuts melanges : « suggestion R1 (clôturé), R2 (commandé.csv) et R3 (manuel) fusionné
 * » ; trois references ou plus : « R1, R2 et R3 ».</li>
 * </ul>
 * Aucune dependance a la base : les regles sont verifiees par {@code FusionSuggestionsCoherenceTest}.
 */
public final class FusionSuggestions {

    /** Statut d'une suggestion versee dans une autre par une fusion (gardee, hors de la liste par defaut). */
    public static final String STATUT_FUSIONNEE = SuggestionService.STATUT_FUSIONNEE;

    /** Separateurs de la provenance relue par la liste (GROUP_CONCAT) : absents de toute reference. */
    public static final String SEP_CHAMP = "\u001f";
    public static final String SEP_SOURCE = "\u001e";

    private FusionSuggestions() {
    }

    /** Une suggestion fusionnee, telle qu'elle etait au moment de la fusion. */
    public static final class Source {
        public final String ref;
        public final String statut;
        public final String mode;

        public Source(String ref, String statut, String mode) {
            this.ref = ref == null ? "" : ref;
            this.statut = statut == null ? "" : statut;
            this.mode = mode == null ? "" : mode.trim();
        }
    }

    /** Commandee : par le nouveau statut, ou par l'ancien chemin (enable). */
    public static boolean commandee(String statut) {
        return SuggestionService.STATUT_COMMANDEE.equals(statut) || Constant.STATUT_ENABLE.equals(statut);
    }

    /** Encore modifiable : ni cloturee, ni commandee, ni deja fusionnee. */
    public static boolean modifiable(String statut) {
        return !SuggestionService.STATUT_CLOTUREE.equals(statut) && !commandee(statut)
                && !STATUT_FUSIONNEE.equals(statut);
    }

    /** Statut de la cible : « cloturee » si aucune source n'est encore modifiable, « is_Process » (manuelle) sinon. */
    public static String statutResultat(List<Source> sources) {
        if (sources == null || sources.isEmpty()) {
            return Constant.STATUT_IS_PROGRESS;
        }
        for (Source s : sources) {
            if (modifiable(s.statut)) {
                return Constant.STATUT_IS_PROGRESS;
            }
        }
        return SuggestionService.STATUT_CLOTUREE;
    }

    /** Libelle d'origine d'une source, dans la bulle. */
    public static String libelle(String statut, String mode) {
        if (SuggestionService.STATUT_CLOTUREE.equals(statut)) {
            return "clôturé";
        }
        if (commandee(statut)) {
            return mode == null || mode.trim().isEmpty() ? "commandé" : "commandé." + mode.trim().toLowerCase(Locale.ROOT);
        }
        if ("pending".equals(statut)) {
            return "en cours";
        }
        if ("auto".equals(statut)) {
            return "auto";
        }
        if (Constant.STATUT_IS_PROGRESS.equals(statut)) {
            return "manuel";
        }
        return statut == null ? "" : statut;
    }

    /** « A », « A et B », « A, B et C ». */
    static String joindre(List<String> mots) {
        if (mots.isEmpty()) {
            return "";
        }
        if (mots.size() == 1) {
            return mots.get(0);
        }
        return String.join(", ", mots.subList(0, mots.size() - 1)) + " et " + mots.get(mots.size() - 1);
    }

    /** Texte de la bulle (i) de la cible ; les sources dans l'ordre de la fusion, la cible en premier. */
    public static String bulle(List<Source> sources) {
        if (sources == null || sources.isEmpty()) {
            return "";
        }
        String premier = libelle(sources.get(0).statut, sources.get(0).mode);
        boolean memes = true;
        List<String> refs = new ArrayList<>();
        for (Source s : sources) {
            refs.add(s.ref);
            memes &= premier.equals(libelle(s.statut, s.mode));
        }
        if (memes) {
            return "suggestion " + joindre(refs) + " "
                    + ("clôturé".equals(premier) ? "fusionné et clôturé" : premier + " et fusionné");
        }
        List<String> details = new ArrayList<>();
        for (Source s : sources) {
            details.add(s.ref + " (" + libelle(s.statut, s.mode) + ")");
        }
        return "suggestion " + joindre(details) + " fusionné";
    }

    /** Bulle d'une source fusionnee : ou elle est partie, et ce qu'elle etait. */
    public static String bulleSource(String refCible, String statutOrigine, String modeOrigine, String date) {
        return "Fusionnée dans " + Objects.toString(refCible, "") + " — était " + libelle(statutOrigine, modeOrigine)
                + (date == null || date.isEmpty() ? "" : " (le " + date + ")");
    }

    /** Provenance lue par la liste : « ref US statut US mode » separees par RS, dans l'ordre. */
    public static List<Source> decoder(String provenance) {
        if (provenance == null || provenance.isEmpty()) {
            return Collections.emptyList();
        }
        List<Source> l = new ArrayList<>();
        for (String s : provenance.split(SEP_SOURCE, -1)) {
            String[] c = s.split(SEP_CHAMP, -1);
            l.add(new Source(c[0], c.length > 1 ? c[1] : "", c.length > 2 ? c[2] : ""));
        }
        return l;
    }

    /** Inverse de {@link #decoder} (tests). */
    public static String encoder(List<Source> sources) {
        List<String> l = new ArrayList<>();
        for (Source s : sources) {
            l.add(s.ref + SEP_CHAMP + s.statut + SEP_CHAMP + s.mode);
        }
        return String.join(SEP_SOURCE, l);
    }
}
