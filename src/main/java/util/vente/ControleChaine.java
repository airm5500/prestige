package util.vente;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Contrôle de la chaîne d'empreintes du journal des ventes en saisie, avec point de contrôle (lenteur du 29/11).
 *
 * <p>
 * Avant : chaque ouverture de l'écran relisait tout le journal (environ 200 000 lignes par an) et recalculait chaque
 * empreinte. Maintenant :
 * <ul>
 * <li><b>contrôle complet</b> : relit tout ; s'il est intact, il pose le point de contrôle sur la dernière ligne
 * (identifiant, empreinte, nombre de lignes, date) ; s'il trouve une rupture, il efface le point de contrôle ;</li>
 * <li><b>ouverture</b> : vérifie la ligne du point de contrôle (elle doit avoir encore son empreinte), toutes les
 * lignes écrites depuis, et toutes les lignes de la période affichée, chacune chaînée à la ligne qui la précède en
 * base. Une rupture trouvée relance le contrôle complet : la ligne désignée est alors la première rupture de tout le
 * journal, comme avant, et le point de contrôle est effacé. Sans point de contrôle valable, l'ouverture fait le
 * contrôle complet.</li>
 * </ul>
 * Une ligne ancienne retouchée sans recalcul de la chaîne (avant le point de contrôle, hors de la période) n'est vue
 * que par le contrôle complet : l'en-tête donne la date du dernier contrôle complet. Un point de contrôle dont
 * l'empreinte ne correspond plus à sa ligne (point ou ligne retouché en base) fait relire tout le journal.
 * </p>
 * Fonctions sans base : la lecture et l'écriture passent par {@link Source}.
 */
public final class ControleChaine {

    /** Taille des paquets de lecture. */
    public static final int PAQUET = 5000;

    /** Clé de la ligne unique du point de contrôle. */
    public static final String CLE = "CHAINE";

    private ControleChaine() {
    }

    /** Point de contrôle : dernière ligne vérifiée par un contrôle intact. */
    public static final class Point {
        public final long dernierId;
        public final String empreinte;
        /** Lignes du journal jusqu'à {@code dernierId}, au moment du contrôle. */
        public final long lignes;
        /** Date du dernier contrôle complet intact. */
        public final LocalDateTime completLe;

        public Point(long dernierId, String empreinte, long lignes, LocalDateTime completLe) {
            this.dernierId = dernierId;
            this.empreinte = empreinte;
            this.lignes = lignes;
            this.completLe = completLe;
        }
    }

    /** Accès au journal et au point de contrôle. */
    public interface Source {
        /** Ligne d'identifiant le plus grand strictement inférieur à {@code id}, ou null. */
        EmpreinteJournal.Ligne precedente(long id);

        /**
         * Au plus {@code max} lignes d'identifiant &gt; {@code apres} et &lt;= {@code jusqua}, par identifiant
         * croissant.
         */
        List<EmpreinteJournal.Ligne> suivantes(long apres, long jusqua, int max);

        /** Ligne d'identifiant {@code id}, ou null. */
        EmpreinteJournal.Ligne ligne(long id);

        Point lirePoint();

        /**
         * Écrit le point. {@code remplacer} : contrôle complet, le point est remplacé ; sinon il n'avance que si
         * {@code p.dernierId} dépasse celui en base (deux ouvertures en même temps).
         */
        void ecrirePoint(Point p, boolean remplacer);

        void effacerPoint();

        /** Ancre laissée par le nettoyage de nuit (NettoyageJournal), ou null. */
        default Ancre ancre() {
            return null;
        }
    }

    /**
     * Ancre du nettoyage de nuit : la ligne {@code ligneId} n'a pas encore été rescellée ; son empreinte précédente
     * légitime est {@code precedente} (celle de la ligne qui la précédait avant le nettoyage), et non l'empreinte de la
     * ligne qui la précède maintenant. Une seule ancre à la fois.
     */
    public static final class Ancre {
        public final long ligneId;
        public final String precedente;

        public Ancre(long ligneId, String precedente) {
            this.ligneId = ligneId;
            this.precedente = precedente;
        }
    }

    /** Empreinte précédente attendue pour la ligne x, qui suit une ligne d'empreinte {@code derriere}. */
    static String attendue(Ancre a, EmpreinteJournal.Ligne x, String derriere) {
        return a != null && a.ligneId == x.id ? a.precedente : derriere;
    }

    /** Résultat d'un contrôle. */
    public static final class Resultat {
        /** Identifiant de la première ligne rompue, ou -1. */
        public final long rupture;
        /** Lignes relues et vérifiées par ce contrôle. */
        public final long controlees;
        /** Ce contrôle a relu tout le journal. */
        public final boolean complet;
        /** Date du dernier contrôle complet intact (null si aucun, ou après une rupture). */
        public final LocalDateTime completLe;

        Resultat(long rupture, long controlees, boolean complet, LocalDateTime completLe) {
            this.rupture = rupture;
            this.controlees = controlees;
            this.complet = complet;
            this.completLe = completLe;
        }

        public boolean intact() {
            return rupture < 0;
        }
    }

    /**
     * Vérification des lignes d'identifiant dans ]apres, jusqua] ; la première est chaînée à la ligne qui la précède.
     */
    static final class Segment {
        long rupture = -1;
        long lues;
        long dernierId;
        String derniereEmpreinte;
    }

    static Segment segment(Source s, long apres, long jusqua) {
        Segment g = new Segment();
        EmpreinteJournal.Ligne p = s.precedente(apres + 1);
        String attendue = p == null ? EmpreinteJournal.ORIGINE : p.empreinte;
        g.dernierId = p == null ? 0 : p.id;
        g.derniereEmpreinte = attendue;
        long curseur = apres;
        Ancre an = s.ancre();
        while (true) {
            List<EmpreinteJournal.Ligne> l = s.suivantes(curseur, jusqua, PAQUET);
            if (l.isEmpty()) {
                break;
            }
            for (EmpreinteJournal.Ligne x : l) {
                g.lues++;
                if (g.rupture < 0 && (!attendue(an, x, attendue).equals(x.empreintePrecedente)
                        || !EmpreinteJournal.calculer(x).equals(x.empreinte))) {
                    g.rupture = x.id;
                }
                attendue = x.empreinte;
                curseur = x.id;
                g.dernierId = x.id;
                g.derniereEmpreinte = x.empreinte;
            }
            if (l.size() < PAQUET) {
                break;
            }
        }
        return g;
    }

    /** Résultat d'un morceau de contrôle ({@link #morceau}). */
    public static final class Morceau {
        /** Première ligne rompue du morceau, ou -1. */
        public final long rupture;
        public final long dernierId;
        public final String derniereEmpreinte;
        public final int lues;
        /** Fin du journal atteinte. */
        public final boolean fini;

        Morceau(long rupture, long dernierId, String derniereEmpreinte, int lues, boolean fini) {
            this.rupture = rupture;
            this.dernierId = dernierId;
            this.derniereEmpreinte = derniereEmpreinte;
            this.lues = lues;
            this.fini = fini;
        }
    }

    /**
     * Au plus {@code max} lignes après {@code apres}, chacune chaînée à la précédente ; la première à {@code attendue}
     * (empreinte de la ligne {@code apres} ; {@code null} : origine du journal). Le contrôle complet se fait morceau
     * après morceau, de 0 jusqu'à {@link Morceau#fini} : chaque morceau est court, les écritures du journal passent
     * entre deux morceaux.
     */
    public static Morceau morceau(Source s, long apres, String attendue, int max) {
        String e = attendue == null ? EmpreinteJournal.ORIGINE : attendue;
        List<EmpreinteJournal.Ligne> l = s.suivantes(apres, Long.MAX_VALUE, max);
        Ancre an = s.ancre();
        long dernier = apres;
        for (EmpreinteJournal.Ligne x : l) {
            if (!attendue(an, x, e).equals(x.empreintePrecedente)
                    || !EmpreinteJournal.calculer(x).equals(x.empreinte)) {
                return new Morceau(x.id, dernier, e, l.size(), true);
            }
            e = x.empreinte;
            dernier = x.id;
        }
        return new Morceau(-1, dernier, e, l.size(), l.size() < max);
    }

    /** Contrôle de tout le journal ; pose ou efface le point de contrôle. */
    public static Resultat complet(Source s, LocalDateTime maintenant) {
        Segment g = segment(s, 0, Long.MAX_VALUE);
        if (g.rupture >= 0) {
            s.effacerPoint();
            return new Resultat(g.rupture, g.lues, true, null);
        }
        if (g.lues > 0) {
            s.ecrirePoint(new Point(g.dernierId, g.derniereEmpreinte, g.lues, maintenant), true);
        }
        return new Resultat(-1, g.lues, true, g.lues > 0 ? maintenant : null);
    }

    /**
     * Contrôle à l'ouverture de l'écran : point de contrôle, lignes écrites depuis, lignes de la période
     * [{@code periodeDe}, {@code periodeA}] (identifiants ; 0 si la période est vide).
     */
    public static Resultat ouverture(Source s, long periodeDe, long periodeA, LocalDateTime maintenant) {
        Point p = s.lirePoint();
        if (p == null) {
            return complet(s, maintenant);
        }
        EmpreinteJournal.Ligne c = s.ligne(p.dernierId);
        if (c == null || !p.empreinte.equals(c.empreinte)) {
            return complet(s, maintenant);
        }
        /* la ligne du point de contrôle (son contenu, son lien à la précédente) et tout ce qui suit */
        Segment suite = segment(s, p.dernierId - 1, Long.MAX_VALUE);
        if (suite.rupture >= 0) {
            return complet(s, maintenant);
        }
        long lues = suite.lues;
        if (periodeDe > 0 && periodeDe < p.dernierId) {
            Segment periode = segment(s, periodeDe - 1, Math.min(periodeA, p.dernierId - 1));
            if (periode.rupture >= 0) {
                return complet(s, maintenant);
            }
            lues += periode.lues;
        }
        if (suite.dernierId > p.dernierId) {
            s.ecrirePoint(new Point(suite.dernierId, suite.derniereEmpreinte, p.lignes + suite.lues - 1, p.completLe),
                    false);
        }
        return new Resultat(-1, lues, false, p.completLe);
    }
}
