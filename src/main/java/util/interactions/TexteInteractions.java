package util.interactions;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Couples tires du texte libre d'une monographie Mayite (rubrique « Contre indications et Interactions ») : decisions
 * du 08/12/2026. Calcul pur (TexteInteractionsTest).
 *
 * Le texte est coupe en phrases (retour a la ligne, point suivi d'un blanc, point-virgule). Dans chaque phrase, toute
 * substance ou classe connue (cle de {@link InteractionsLocales#cle}, reconnue en mots entiers, au singulier ou au
 * pluriel) autre que celles du produit lui-meme donne un couple. La gravite vient des mots de la phrase : «
 * contre-indique » 4, « deconseille » 3, « precaution », « prudence », « surveiller » 2, sinon 1. Une meme cible vue
 * dans plusieurs phrases garde la plus grave (a gravite egale, la premiere). Tout couple ainsi tire est a relire.
 */
public final class TexteInteractions {

    public static final int EXTRAIT_MAX = 500;

    /** Une cible trouvee : type et libelle connus, gravite, phrase d'origine. */
    public static final class Trouve {
        public final String cle, type, libelle, extrait;
        public final int gravite;

        Trouve(String cle, String type, String libelle, int gravite, String extrait) {
            this.cle = cle;
            this.type = type;
            this.libelle = libelle;
            this.gravite = gravite;
            this.extrait = extrait;
        }
    }

    private TexteInteractions() {
    }

    /** Vrai si le titre de rubrique parle d'interactions. */
    public static boolean rubriqueInteractions(String titre) {
        return InteractionsLocales.cle(titre).contains("interaction");
    }

    /**
     * @param texte
     *            texte de la rubrique
     * @param propres
     *            cles des substances du produit (jamais en couple avec elles-memes ici)
     * @param connus
     *            cle -> {type, libelle} des substances et classes connues
     */
    public static List<Trouve> lire(String texte, Set<String> propres, Map<String, String[]> connus) {
        Map<String, Trouve> r = new LinkedHashMap<>();
        for (String phrase : phrases(texte)) {
            String n = " " + InteractionsLocales.cle(phrase) + " ";
            if (n.isBlank()) {
                continue;
            }
            int g = gravite(n);
            for (Map.Entry<String, String[]> e : connus.entrySet()) {
                String k = e.getKey();
                if (k.isEmpty() || propres.contains(k) || !contient(n, k)) {
                    continue;
                }
                Trouve avant = r.get(k);
                if (avant == null || g > avant.gravite) {
                    r.put(k, new Trouve(k, e.getValue()[0], e.getValue()[1], g, borne(phrase.trim())));
                }
            }
        }
        return new ArrayList<>(r.values());
    }

    static List<String> phrases(String texte) {
        List<String> l = new ArrayList<>();
        for (String p : (texte == null ? "" : texte).split("\\r?\\n|;|\\.(?=\\s)|\\.$")) {
            if (!p.isBlank()) {
                l.add(p);
            }
        }
        return l;
    }

    /** Mots entiers ; chaque mot de la cle peut aussi etre au pluriel (s ou x). */
    static boolean contient(String phraseNormalisee, String cle) {
        String[] mots = cle.split(" ");
        StringBuilder re = new StringBuilder("(?:^| )");
        for (int i = 0; i < mots.length; i++) {
            re.append(i > 0 ? " " : "").append(java.util.regex.Pattern.quote(mots[i])).append("[sx]?");
        }
        re.append("(?: |$)");
        return java.util.regex.Pattern.compile(re.toString()).matcher(phraseNormalisee).find();
    }

    static int gravite(String phraseNormalisee) {
        String p = phraseNormalisee;
        if (p.contains(" contre indique") || p.contains(" contre indication") || p.contains(" contreindique")) {
            return 4;
        }
        if (p.contains(" deconseill")) {
            return 3;
        }
        if (p.contains(" precaution") || p.contains(" prudence") || p.contains(" surveill")) {
            return 2;
        }
        return 1;
    }

    static String borne(String s) {
        return s.length() > EXTRAIT_MAX ? s.substring(0, EXTRAIT_MAX - 2) + " …" : s;
    }
}
