package filter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Journaux des postes de capitale, 08/12 (defaut G) : CAISSE6 sans base de 13:57 a 21:54 le 06/12. La page de connexion
 * interrogeait l'horloge toutes les 30 s, chaque requete restait bloquee 1 a 5 min, et le guetteur ecrivait toutes les
 * 5 min une photographie de tous les fils (80 Ko) : 16 % du journal, pour un seul et meme incident.
 * <p>
 * Regles, passages toutes les 20 s : un incident (suite de passages ou au moins une requete depasse le seuil) a UNE
 * photographie, a son premier signal, puis au plus une par heure tant qu'il dure ; les autres signaux de l'incident
 * restent (une ligne chacun), sans photographie. Les signaux eux-memes ne changent pas (SuiviBlocagesCoherenceTest).
 */
class SuiviBlocagesPhotoTest {

    private static final long SEUIL = 20_000L;
    private static final long DELAI = 300_000L;
    private static final long PAS = 20_000L;
    private static final long HEURE = 3_600_000L;

    /** Requete simulee : debut et fin (ms). */
    static final class Req {
        final SlowRequestFilter.RequeteEnCours r;
        final long fin;

        Req(String uri, long debut, long fin, int n) {
            this.r = new SlowRequestFilter.RequeteEnCours("GET", uri, debut, "http-thread-pool(" + n + ")");
            this.fin = fin;
        }
    }

    /** Resultat d'une journee : signaux DEBUT (heure, photo) et passages en incident. */
    static final class Journee {
        final List<long[]> debuts = new ArrayList<>(); // {heure, photo 0/1}
        final List<long[]> incidents = new ArrayList<>(); // {debut, fin}
    }

    static Journee rejouer(List<Req> reqs, long debut, long fin) {
        SuiviBlocages s = new SuiviBlocages(SEUIL, DELAI);
        Journee j = new Journee();
        long debutIncident = -1;
        for (long t = debut; t <= fin; t += PAS) {
            List<SlowRequestFilter.RequeteEnCours> enCours = new ArrayList<>();
            boolean bloque = false;
            for (Req q : reqs) {
                if (q.r.debutMs <= t && t < q.fin) {
                    enCours.add(q.r);
                    bloque |= t - q.r.debutMs >= SEUIL;
                }
            }
            if (bloque && debutIncident < 0) {
                debutIncident = t;
            } else if (!bloque && debutIncident >= 0) {
                j.incidents.add(new long[] { debutIncident, t });
                debutIncident = -1;
            }
            for (SuiviBlocages.Signal sig : s.passage(enCours, t)) {
                if (sig.nature == SuiviBlocages.Nature.DEBUT) {
                    j.debuts.add(new long[] { t, sig.photo ? 1 : 0 });
                }
            }
        }
        if (debutIncident >= 0) {
            j.incidents.add(new long[] { debutIncident, fin + 1 });
        }
        return j;
    }

    static long photos(Journee j) {
        return j.debuts.stream().filter(d -> d[1] == 1).count();
    }

    @Test
    void caisse6Le06DecembreUnePhotographieParHeureAuPlus() {
        long debut = 13 * HEURE + 57 * 60_000L;
        long fin = 21 * HEURE + 54 * 60_000L;
        Random r = new Random(20261206L);
        List<Req> reqs = new ArrayList<>();
        int n = 0;
        for (long t = debut; t < fin; t += 30_000L) { // horloge/public toutes les 30 s
            reqs.add(new Req("/prestige/api/v1/horloge/public", t, t + 60_000L + r.nextInt(260_000), n++));
        }
        Journee j = rejouer(reqs, debut - 60_000L, fin + 600_000L);
        /* l'ancienne regle photographiait chaque signal : un toutes les 5 min, environ 95 sur la panne */
        assertTrue(j.debuts.size() > 80, "signaux : " + j.debuts.size());
        assertEquals(1, j.incidents.size(), "un seul incident continu");
        long plafond = 1 + (fin + 600_000L - debut) / HEURE; /* la premiere, puis une par heure entamee */
        assertTrue(photos(j) >= 1 && photos(j) <= plafond,
                "photographies : " + photos(j) + " / signaux " + j.debuts.size());
        assertEquals(1, j.debuts.get(0)[1], "le premier signal de l'incident a sa photographie");
    }

    /**
     * Graine fixe, 2 000 journees : chaque incident photographie a son premier signal, puis au plus une fois l'heure.
     */
    @Test
    void reglesSurDesMilliersDeJournees() {
        Random r = new Random(20261208L);
        long totalSignaux = 0, totalPhotos = 0;
        for (int jour = 0; jour < 2000; jour++) {
            List<Req> reqs = new ArrayList<>();
            int nb = 1 + r.nextInt(40);
            for (int i = 0; i < nb; i++) {
                long d = (long) r.nextInt(10 * 3600) * 1000L;
                long duree = r.nextInt(4) == 0 ? 1000L + r.nextInt(3 * 3600) * 1000L : 500L + r.nextInt(400_000);
                reqs.add(new Req("/prestige/api/v1/r" + (i % 5), d, d + duree, i));
            }
            Journee j = rejouer(reqs, 0, 14 * HEURE);
            for (long[] inc : j.incidents) {
                List<long[]> dans = new ArrayList<>();
                for (long[] d : j.debuts) {
                    if (d[0] >= inc[0] && d[0] < inc[1]) {
                        dans.add(d);
                    }
                }
                if (dans.isEmpty()) {
                    continue;
                }
                String cas = "journee " + jour + ", incident " + inc[0] + "-" + inc[1];
                assertEquals(1, dans.get(0)[1], cas + " : premier signal sans photographie");
                long dernierePhoto = dans.get(0)[0];
                for (int k = 1; k < dans.size(); k++) {
                    if (dans.get(k)[1] == 1) {
                        assertTrue(dans.get(k)[0] - dernierePhoto >= HEURE,
                                cas + " : deux photographies a moins d'1 h");
                        dernierePhoto = dans.get(k)[0];
                    } else {
                        assertTrue(dans.get(k)[0] - dernierePhoto < HEURE, cas + " : rappel horaire manque");
                    }
                }
            }
            totalSignaux += j.debuts.size();
            totalPhotos += photos(j);
        }
        assertTrue(totalSignaux > 5000, "jeu trop pauvre : " + totalSignaux);
        assertTrue(totalPhotos < totalSignaux, totalPhotos + " / " + totalSignaux);
    }
}
