package rest.service.impl;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Plan du 29/11, point 1 (« comme le menu pilotage ») : les mois deja passes de la balance vente / caisse et du CA par
 * emplacement sont calcules une fois, puis repris tant qu'aucune de leurs ventes n'a change. Regles pures, verifiees
 * par MoisClosCoherenceTest.
 *
 * <ul>
 * <li>une periode est reprise si elle finit avant le 1er du mois d'HIER : le mois qui vient de se terminer reste
 * recalcule une journee de plus, ce qui couvre un ecart d'horloge entre le serveur et la base (les declencheurs de la
 * migration V7.6.48 notent les mois anterieurs au mois en cours, selon l'horloge de la base) ;</li>
 * <li>son empreinte : la version de chacun de ses mois et celle de « * » (libelles et rangements), lues dans le journal
 * t_journal_mois_modifie ; un resultat garde n'est repris que si l'empreinte n'a pas bouge.</li>
 * </ul>
 */
public final class MoisClos {

    /** Cle du journal pour ce qui touche tous les mois (mode de reglement, rayon, famille, produit...). */
    public static final String TOUT = "*";

    private MoisClos() {
    }

    /** Le premier jour qui n'est jamais repris : le 1er du mois d'hier. */
    public static LocalDate limite(LocalDate aujourdhui) {
        return aujourdhui.minusDays(1).withDayOfMonth(1);
    }

    /** Vrai si la periode qui finit a cette date peut etre reprise. */
    public static boolean clos(LocalDate fin, LocalDate aujourdhui) {
        return fin != null && fin.isBefore(limite(aujourdhui));
    }

    /** Les mois (AAAA-MM) touches par la periode, dans l'ordre. */
    public static List<String> mois(LocalDate debut, LocalDate fin) {
        List<String> l = new ArrayList<>();
        for (LocalDate m = debut.withDayOfMonth(1); !m.isAfter(fin); m = m.plusMonths(1)) {
            l.add(String.format("%04d-%02d", m.getYear(), m.getMonthValue()));
        }
        return l;
    }

    /** L'empreinte de la periode : « * » puis chacun de ses mois, avec sa version (0 : jamais modifie). */
    public static String empreinte(Map<String, Long> versions, LocalDate debut, LocalDate fin) {
        StringBuilder b = new StringBuilder(TOUT).append('=').append(version(versions, TOUT));
        for (String m : mois(debut, fin)) {
            b.append(';').append(m).append('=').append(version(versions, m));
        }
        return b.toString();
    }

    private static long version(Map<String, Long> versions, String cle) {
        Long v = versions.get(cle);
        return v == null ? 0L : v;
    }

    /**
     * Les resultats gardes, par cle (ecran, perimetre, reglages, dates). Un resultat n'est rendu qu'a l'empreinte avec
     * laquelle il a ete garde ; au-dela de {@code taille} resultats, tout est oublie (les plus utiles reviennent au
     * premier appel).
     */
    public static final class Cache<V> {
        private final ConcurrentHashMap<String, Object[]> gardes = new ConcurrentHashMap<>();
        private final int taille;

        public Cache(int taille) {
            this.taille = taille;
        }

        @SuppressWarnings("unchecked")
        public V lire(String cle, String empreinte) {
            Object[] g = gardes.get(cle);
            return g != null && g[0].equals(empreinte) ? (V) g[1] : null;
        }

        public void garder(String cle, String empreinte, V valeur) {
            if (valeur == null) {
                return;
            }
            if (gardes.size() >= taille && !gardes.containsKey(cle)) {
                gardes.clear();
            }
            gardes.put(cle, new Object[] { empreinte, valeur });
        }

        public void vider() {
            gardes.clear();
        }

        public int nombre() {
            return gardes.size();
        }
    }
}
