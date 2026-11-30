package util.vente;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Nettoyage du journal des ventes en saisie au changement de jour (demande du 29/11).
 *
 * <p>
 * Sont retirées les lignes des ventes validées sans incident, des jours passés : vente clôturée, et dans le journal
 * seulement des gestes ordinaires ({@link #GESTES_ORDINAIRES}), tous admis. Sont gardées toutes les lignes d'une vente
 * qui a connu une mise en attente, un Retour, une reprise, une interruption, un abandon ou une expiration, et tous les
 * refus. Les lignes du jour ne sont jamais retirées. La règle est appliquée par {@link Source#supprimables} (en base :
 * VenteSaisieService).
 * </p>
 * <p>
 * La chaîne reste intacte : les lignes gardées qui suivent une ligne retirée sont rescellées dans l'ordre, derrière la
 * dernière ligne gardée. Le travail se fait par paquets ({@link #paquet}), chacun dans sa transaction sous le verrou
 * d'écriture du journal ; entre deux paquets, l'{@link ControleChaine.Ancre ancre} dit quelle ligne n'est pas encore
 * rescellée et quelle était sa précédente : la chaîne se vérifie à tout moment. Une ligne n'est rescellée qu'après
 * vérification de son empreinte et de son lien d'origine : une retouche faite à la main n'est jamais blanchie, le
 * paquet s'arrête et la désigne.
 * </p>
 * Fonctions sans base.
 */
public final class NettoyageJournal {

    /** Gestes d'une vente sans incident. */
    public static final Set<String> GESTES_ORDINAIRES = Set.of("DEBUT_SAISIE", "CLOTURER");

    private NettoyageJournal() {
    }

    /** Accès au journal, au point de contrôle, à l'ancre, et règle des ventes propres. */
    public interface Source extends ControleChaine.Source {
        /** Identifiant de la première ligne à retirer (vente propre, jour passé) d'identifiant &gt;= depuis, ou -1. */
        long premiereSupprimable(long depuis);

        /** Parmi ces lignes, les identifiants à retirer. */
        Set<Long> supprimables(List<EmpreinteJournal.Ligne> lignes);

        void supprimer(long id);

        /** Remplace l'empreinte précédente et l'empreinte de la ligne (son contenu ne change pas). */
        void resceller(EmpreinteJournal.Ligne l);

        void ecrireAncre(ControleChaine.Ancre a);

        void effacerAncre();
    }

    /** Bilan d'un paquet. */
    public static final class Bilan {
        public final int retirees;
        public final int rescellees;
        /** Ligne rompue trouvée avant tout changement (le paquet n'a rien écrit), ou -1. */
        public final long rupture;
        /** Rien à retirer : le passage est terminé. */
        public final boolean fini;
        /** Dernière ligne traitée par ce paquet. */
        public final long jusqua;

        Bilan(int retirees, int rescellees, long rupture, boolean fini, long jusqua) {
            this.retirees = retirees;
            this.rescellees = rescellees;
            this.rupture = rupture;
            this.fini = fini;
            this.jusqua = jusqua;
        }
    }

    /** Lecture d'un morceau de contrôle, chacun sous le verrou du journal (en base : VenteSaisieService). */
    public interface Lecteur {
        ControleChaine.Morceau lire(long apres, String attendue, int max);
    }

    /**
     * Contrôle de toute la chaîne avant un passage, morceau par morceau : rend la première ligne rompue, ou -1. Un
     * paquet ne vérifie que les lignes qu'il lit ; une ligne retouchée avant la première ligne à retirer n'arrêterait
     * pas le passage sans ce contrôle (le passage ne doit rien retirer d'une chaîne rompue).
     */
    public static long rupture(Lecteur l, int max) {
        long apres = 0;
        String attendue = null;
        while (true) {
            ControleChaine.Morceau m = l.lire(apres, attendue, max);
            if (m.rupture >= 0) {
                return m.rupture;
            }
            if (m.fini) {
                return -1;
            }
            apres = m.dernierId;
            attendue = m.derniereEmpreinte;
        }
    }

    /**
     * Un paquet d'au plus {@code taille} lignes, à partir de la première ligne à retirer (ou de l'ancre, si elle est
     * avant) d'identifiant &gt;= {@code depuis}.
     */
    public static Bilan paquet(Source s, long depuis, int taille) {
        long d = s.premiereSupprimable(depuis);
        if (d < 0) {
            return new Bilan(0, 0, -1, true, 0);
        }
        ControleChaine.Ancre an = s.ancre();
        long p = an != null && an.ligneId < d ? an.ligneId : d;
        List<EmpreinteJournal.Ligne> l = s.suivantes(p - 1, Long.MAX_VALUE, taille);
        if (l.isEmpty()) {
            return new Bilan(0, 0, -1, true, 0);
        }
        EmpreinteJournal.Ligne avant = s.precedente(p);
        String debut = avant == null ? EmpreinteJournal.ORIGINE : avant.empreinte;

        /* 1. vérification des lignes telles qu'elles sont, avant tout changement */
        String ancienne = debut;
        for (EmpreinteJournal.Ligne x : l) {
            if (!ControleChaine.attendue(an, x, ancienne).equals(x.empreintePrecedente)
                    || !EmpreinteJournal.calculer(x).equals(x.empreinte)) {
                return new Bilan(0, 0, x.id, false, 0);
            }
            ancienne = x.empreinte;
        }
        EmpreinteJournal.Ligne derniere = l.get(l.size() - 1);

        /* 2. retrait et rescellement */
        Set<Long> sup = s.supprimables(l);
        ControleChaine.Point point = s.lirePoint();
        String nouvelle = debut;
        int retirees = 0, rescellees = 0;
        long retireesJusquAuPoint = 0, gardeesApresPoint = 0;
        EmpreinteJournal.Ligne derniereGardee = null;
        List<EmpreinteJournal.Ligne> gardees = new ArrayList<>();
        for (EmpreinteJournal.Ligne x : l) {
            if (sup.contains(x.id)) {
                s.supprimer(x.id);
                retirees++;
                if (point != null && x.id <= point.dernierId) {
                    retireesJusquAuPoint++;
                }
                continue;
            }
            EmpreinteJournal.Ligne y = x;
            if (!nouvelle.equals(x.empreintePrecedente)) {
                y = x.scellee(nouvelle);
                s.resceller(y);
                rescellees++;
            }
            nouvelle = y.empreinte;
            derniereGardee = y;
            gardees.add(y);
            if (point != null && x.id > point.dernierId) {
                gardeesApresPoint++;
            }
        }

        /* 3. ancre : la ligne suivante garde sa précédente d'origine tant qu'elle n'est pas rescellée */
        List<EmpreinteJournal.Ligne> apres = s.suivantes(derniere.id, Long.MAX_VALUE, 1);
        if (apres.isEmpty()) {
            s.effacerAncre();
        } else {
            String legitime = ControleChaine.attendue(an, apres.get(0), derniere.empreinte);
            if (legitime.equals(nouvelle)) {
                s.effacerAncre();
            } else {
                s.ecrireAncre(new ControleChaine.Ancre(apres.get(0).id, legitime));
            }
        }

        /* 4. point de contrôle : il suit les lignes retirées et rescellées */
        if (point != null) {
            if (point.dernierId > derniere.id) {
                s.ecrirePoint(new ControleChaine.Point(point.dernierId, point.empreinte,
                        point.lignes - retireesJusquAuPoint, point.completLe), true);
            } else if (point.dernierId >= p) {
                if (derniereGardee != null) {
                    s.ecrirePoint(new ControleChaine.Point(derniereGardee.id, derniereGardee.empreinte,
                            point.lignes - retireesJusquAuPoint + gardeesApresPoint, point.completLe), true);
                } else if (avant != null) {
                    s.ecrirePoint(new ControleChaine.Point(avant.id, avant.empreinte,
                            point.lignes - retireesJusquAuPoint, point.completLe), true);
                } else {
                    s.effacerPoint();
                }
            }
        }
        return new Bilan(retirees, rescellees, -1, false, derniere.id);
    }
}
