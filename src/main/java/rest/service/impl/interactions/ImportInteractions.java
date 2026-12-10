package rest.service.impl.interactions;

import java.util.List;
import util.interactions.InteractionsLocales;

/**
 * Lecture d'un fichier d'interactions (decisions du 08/12/2026), sans base (ImportInteractionsTest).
 * <ul>
 * <li>Couples : colonnes « substance A » (ou « A »), « substance B » (ou « B »), « niveau » ou « gravite » (1 a 4, ou
 * CI, AD, PE, APEC, ou le libelle du niveau), et au choix « type A », « type B » (DCI ou CLASSE), « analyse » (ou «
 * mecanisme »), « conseil » (ou « conduite »).</li>
 * <li>Classes : colonnes « classe » et « substance ».</li>
 * </ul>
 * Titres compares sans accents ni casse. Une ligne sans les deux membres ou sans niveau lisible est refusee (null).
 */
final class ImportInteractions {

    /** Position des colonnes ; -1 si absente. Classes : a = classe, b = substance. */
    static final class Format {
        final boolean classes;
        final int a, ta, b, tb, niveau, analyse, conseil;

        Format(boolean classes, int a, int ta, int b, int tb, int niveau, int analyse, int conseil) {
            this.classes = classes;
            this.a = a;
            this.ta = ta;
            this.b = b;
            this.tb = tb;
            this.niveau = niveau;
            this.analyse = analyse;
            this.conseil = conseil;
        }
    }

    private ImportInteractions() {
    }

    static Format format(List<String> colonnes) {
        int a = -1, ta = -1, b = -1, tb = -1, niv = -1, an = -1, co = -1, cl = -1, su = -1;
        for (int i = 0; i < colonnes.size(); i++) {
            String c = InteractionsLocales.cle(colonnes.get(i));
            switch (c) {
            case "substance a":
            case "a":
            case "classe a":
            case "substance ou classe a":
                a = a < 0 ? i : a;
                break;
            case "substance b":
            case "b":
            case "classe b":
            case "substance ou classe b":
                b = b < 0 ? i : b;
                break;
            case "type a":
                ta = i;
                break;
            case "type b":
                tb = i;
                break;
            case "niveau":
            case "gravite":
                niv = niv < 0 ? i : niv;
                break;
            case "analyse":
            case "mecanisme":
                an = an < 0 ? i : an;
                break;
            case "conseil":
            case "conduite":
            case "conduite a tenir":
                co = co < 0 ? i : co;
                break;
            case "classe":
                cl = i;
                break;
            case "substance":
            case "dci":
                su = i;
                break;
            default:
            }
        }
        if (a >= 0 && b >= 0 && niv >= 0) {
            return new Format(false, a, ta, b, tb, niv, an, co);
        }
        if (cl >= 0 && su >= 0) {
            return new Format(true, cl, -1, su, -1, -1, -1, -1);
        }
        return null;
    }

    /** Couple ({@link InteractionsLocales.Couple}, cles rangees), classe ({cle, libelle, cle, libelle}) ou null. */
    static Object lire(Format f, List<String> l) {
        String a = cell(l, f.a), b = cell(l, f.b);
        String ka = InteractionsLocales.cle(a), kb = InteractionsLocales.cle(b);
        if (ka.isEmpty() || kb.isEmpty() || ka.length() > 120 || kb.length() > 120 || a.length() > 120
                || b.length() > 120) {
            return null;
        }
        if (f.classes) {
            return ka.equals(kb) ? null : new String[] { ka, a, kb, b };
        }
        int g = gravite(cell(l, f.niveau));
        if (g == 0) {
            return null;
        }
        String ta = InteractionsService.type(cell(l, f.ta)), tb = InteractionsService.type(cell(l, f.tb));
        if (InteractionsLocales.inverser(ta, ka, tb, kb)) {
            return new InteractionsLocales.Couple("", tb, kb, b, ta, ka, a, g, borne(cell(l, f.analyse)),
                    borne(cell(l, f.conseil)), InteractionsService.FICHIER, false);
        }
        return new InteractionsLocales.Couple("", ta, ka, a, tb, kb, b, g, borne(cell(l, f.analyse)),
                borne(cell(l, f.conseil)), InteractionsService.FICHIER, false);
    }

    /** 1 a 4 ; CI, AD, PE, APEC ; ou le libelle du niveau. 0 si illisible. */
    static int gravite(String v) {
        String c = InteractionsLocales.cle(v);
        switch (c) {
        case "4":
        case "ci":
            return 4;
        case "3":
        case "ad":
            return 3;
        case "2":
        case "pe":
            return 2;
        case "1":
        case "apec":
            return 1;
        default:
        }
        if (c.startsWith("contre")) {
            return 4;
        }
        if (c.contains("deconseill")) {
            return 3;
        }
        if (c.startsWith("precaution")) {
            return 2;
        }
        if (c.contains("prendre en compte")) {
            return 1;
        }
        return 0;
    }

    private static String cell(List<String> l, int i) {
        return i < 0 || i >= l.size() || l.get(i) == null ? "" : l.get(i).trim();
    }

    private static String borne(String v) {
        return v.isEmpty() ? null : v.length() > 1000 ? v.substring(0, 1000) : v;
    }
}
