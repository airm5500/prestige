package fileupload;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;

/**
 * Plan du 23/12, point 3 : disposition d'un fichier UBIPHARM (modele « LABOREX »).
 * <p>
 * Disposition de reference : Etablissement ; N° Facture ; N° ligne ; CIP ; Libelle ; Qte commandee ; Qte UG ; Qte
 * livree ; Prix de cession ; Prix public ; N° commande ; Tva ; autres codes.
 * <p>
 * Le grossiste retire et remet des colonnes : les fichiers du 23/12 n'ont ni « Etablissement » ni « Qte UG », et la
 * lecture par position prenait le prix public pour la quantite (« For input string: "2315.0" »). Les colonnes sont donc
 * reconnues a leur TITRE, et chaque ligne est ramenee a la disposition de reference : la colonne UG est lue des qu'elle
 * est presente, ou qu'elle soit, et vaut 0 quand elle manque. L'import d'une commande, l'import en masse et le controle
 * des codes lisent ainsi tous les memes colonnes.
 * <p>
 * L'etablissement, partie du numero de BL (BKE-787599), vient a defaut du nom du fichier (FACTURE-BKE-787599.csv),
 * seulement si ce nom porte la facture de la ligne ; sinon il reste vide et le numero de BL n'est pas invente.
 */
public final class FormatUbipharm {

    private static final Pattern NOM = Pattern.compile("^FACTURE[-_ ]([A-Z]{2,5})[-_ ](\\d{3,})");
    private static final Pattern TITRE_UG = Pattern.compile("\\bu[. ]{0,2}g\\b|gratuit");
    private static final Pattern DECIMAL_ENTIER = Pattern.compile("\\d+[.,]0+");
    private static final int ETABLISSEMENT = 0;
    private static final int CODE = 3;
    private static final int UG = 6;
    /** Colonnes de la disposition de reference, avant les autres codes. */
    private static final int COLONNES = CodesContradictoires.PREMIERE_COLONNE_LABOREX;
    /** Sans elles, l'en-tete n'est pas reconnu : facture, CIP, quantite livree, prix de cession, prix public. */
    private static final int[] INDISPENSABLES = { 1, 3, 7, 8, 9 };

    /** Place, dans le fichier recu, de chaque colonne de reference (-1 : absente) ; null : lecture habituelle. */
    private final int[] places;
    private final List<Integer> autresCodes;
    private final int titres;
    private final String etablissement;
    private final String factureDuNom;

    private FormatUbipharm(int[] places, List<Integer> autresCodes, int titres, String etablissement,
            String factureDuNom) {
        this.places = places;
        this.autresCodes = autresCodes;
        this.titres = titres;
        this.etablissement = etablissement;
        this.factureDuNom = factureDuNom;
    }

    /**
     * Disposition lue sur la premiere ligne du fichier. Une premiere ligne qui n'est pas un en-tete reconnu laisse la
     * lecture habituelle, par position.
     */
    public static FormatUbipharm lire(List<String> entete, String nomFichier) {
        FormatUbipharm habituelle = new FormatUbipharm(null, null, 0, null, null);
        if (entete == null) {
            return habituelle;
        }
        int[] places = new int[COLONNES];
        Arrays.fill(places, -1);
        List<Integer> autres = new ArrayList<>();
        for (int i = 0; i < entete.size(); i++) {
            String titre = StringUtils.trimToEmpty(entete.get(i)).toLowerCase(Locale.ROOT);
            int colonne = colonne(titre);
            if (colonne >= 0 && (places[colonne] < 0 || preferable(colonne, titre, entete.get(places[colonne])))) {
                if (colonne == CODE && places[colonne] >= 0) {
                    autres.add(places[colonne]);
                }
                places[colonne] = i;
            } else if (colonne == CODE || titre.isEmpty()) {
                autres.add(i);
            }
        }
        /* colonnes deja a leur place habituelle, titre inconnu a celle de l'UG : lecture d'avant, a l'identique */
        boolean habituel = entete.size() > UG && places[UG] < 0 && !autres.contains(UG);
        for (int k = 0; k < COLONNES; k++) {
            habituel &= k == UG || places[k] == k;
        }
        if (habituel) {
            return habituelle;
        }
        if (Arrays.stream(INDISPENSABLES).anyMatch(k -> places[k] < 0)) {
            return habituelle;
        }
        Matcher m = NOM.matcher(nomSansDossier(nomFichier).toUpperCase(Locale.ROOT));
        boolean nomConnu = m.find();
        return new FormatUbipharm(places, autres, entete.size(), nomConnu ? m.group(1) : null,
                nomConnu ? m.group(2) : null);
    }

    /** Deux colonnes possibles : le CIP avant l'EAN seul, l'UG livree avant l'UG commandee ; sinon la premiere. */
    private static boolean preferable(int colonne, String titre, String retenu) {
        String avant = retenu.toLowerCase(Locale.ROOT);
        return colonne == CODE && titre.contains("cip") && !avant.contains("cip")
                || colonne == UG && titre.contains("livr") && !avant.contains("livr");
    }

    /** Colonne de reference d'un titre ; -1 si inconnu. Les accents peuvent etre illisibles (« Qt? livr?e »). */
    private static int colonne(String titre) {
        boolean quantite = titre.startsWith("qt") || titre.startsWith("quantit");
        if (TITRE_UG.matcher(titre).find()) {
            return UG;
        } else if (titre.contains("cip") || titre.contains("ean")) {
            return CODE;
        } else if (quantite) {
            return titre.contains("livr") ? 7 : titre.contains("command") ? 5 : -1;
        } else if (titre.contains("prix")) {
            return titre.contains("cession") ? 8 : titre.contains("public") ? 9 : -1;
        } else if (titre.contains("date")) {
            return -1;
        } else if (titre.contains("tablissement")) {
            return ETABLISSEMENT;
        } else if (titre.contains("facture")) {
            return 1;
        } else if (titre.contains("ligne")) {
            return 2;
        } else if (titre.contains("libell")) {
            return 4;
        } else if (titre.contains("command")) {
            return 10;
        }
        return titre.startsWith("tva") || titre.startsWith("taux") ? 11 : -1;
    }

    public boolean isSansEtablissement() {
        return places != null && places[ETABLISSEMENT] < 0;
    }

    /** La ligne dans la disposition de reference. */
    public List<String> colonnes(List<String> ligne) {
        if (places == null || ligne.stream().allMatch(StringUtils::isBlank)) {
            return ligne;
        }
        for (int k : INDISPENSABLES) {
            if (places[k] >= ligne.size()) {
                // ligne coupee : rendue courte, pour etre refusee comme « colonne manquante »
                return new ArrayList<>(ligne.subList(0, Math.min(ligne.size(), INDISPENSABLES[4])));
            }
        }
        List<String> c = new ArrayList<>(ligne.size() + 2);
        for (int k = 0; k < COLONNES; k++) {
            String v = places[k] >= 0 && places[k] < ligne.size() ? ligne.get(places[k]) : null;
            if (k == ETABLISSEMENT && places[k] < 0) {
                v = etablissementDe(ligne.get(places[1]));
            } else if (k == UG) {
                v = unitesGratuites(v);
            } else if (v == null) {
                v = k == 2 || k == 5 ? "0" : "";
            }
            c.add(v);
        }
        autresCodes.stream().filter(i -> i < ligne.size()).forEach(i -> c.add(ligne.get(i)));
        for (int i = titres; i < ligne.size(); i++) {
            c.add(ligne.get(i));
        }
        return c;
    }

    /** Case vide : aucune unite gratuite ; « 2.0 » : 2. Tout autre texte est garde, pour etre refuse. */
    private static String unitesGratuites(String v) {
        String u = StringUtils.trimToEmpty(v);
        return u.isEmpty() ? "0" : DECIMAL_ENTIER.matcher(u).matches() ? u.split("[.,]")[0] : v;
    }

    /** Lettre, dans le fichier recu, d'une colonne de la disposition de reference (messages de refus). */
    String lettre(char colonne) {
        int place = places == null ? -1 : places[colonne - 'A'];
        return String.valueOf(place < 0 ? colonne : (char) ('A' + place));
    }

    /** Nombre minimum de colonnes que le fichier recu doit avoir. */
    int attendues() {
        return places == null ? INDISPENSABLES[4] + 1
                : Arrays.stream(INDISPENSABLES).map(k -> places[k]).max().getAsInt() + 1;
    }

    /*
     * le nom perd parfois le dernier chiffre (FACTURE-BKE-73967.csv pour la facture 739673) ; plus court, ce ne serait
     * qu'un debut commun a d'autres factures
     */
    private String etablissementDe(String facture) {
        String f = StringUtils.trimToEmpty(facture);
        return factureDuNom != null && f.startsWith(factureDuNom) && f.length() - factureDuNom.length() <= 1
                ? etablissement : "";
    }

    private static String nomSansDossier(String nom) {
        String n = StringUtils.trimToEmpty(nom);
        return n.substring(Math.max(n.lastIndexOf('/'), n.lastIndexOf('\\')) + 1);
    }
}
