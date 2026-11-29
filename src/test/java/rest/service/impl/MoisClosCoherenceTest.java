package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 1 : mois deja passes repris tant qu'aucune de leurs ventes n'a change. Regles verifiees sur des
 * milliers de cas tires au hasard (graine fixe) :
 * <ul>
 * <li>simulation de journees d'officine : des ventes ecrites dans des mois passes ou dans le mois en cours (horloge de
 * la base decalee d'au plus un jour), notees par la regle des declencheurs (V7.6.48), et des balances demandees avec
 * reprise : le resultat repris est TOUJOURS celui d'un calcul complet ;</li>
 * <li>limite : une periode reprise finit avant le 1er du mois d'hier ; toute ecriture dans une periode reprise est
 * notee, meme avec un jour d'ecart d'horloge ;</li>
 * <li>empreinte : change si un mois de la periode ou « * » change, jamais pour un mois hors de la periode ;</li>
 * <li>decoupage du CA a la limite : morceaux disjoints, jointifs, de debut a fin, chacun tout entier avant ou apres la
 * limite, au plus sept ;</li>
 * <li>garde : rendu a la meme empreinte seulement ; copie des lignes independante de l'originale.</li>
 * </ul>
 */
class MoisClosCoherenceTest {

    private static final long GRAINE = 29112026L;

    /** La regle des declencheurs : le mois d'une date anterieure au 1er du mois en cours (horloge de la base). */
    private static String moisNote(LocalDate ecriture, LocalDate jourBase) {
        return ecriture.isBefore(jourBase.withDayOfMonth(1))
                ? String.format("%04d-%02d", ecriture.getYear(), ecriture.getMonthValue()) : null;
    }

    @Test
    void laRepriseRendToujoursLeCalculComplet() {
        Random r = new Random(GRAINE);
        for (int cas = 0; cas < 300; cas++) {
            LocalDate origine = LocalDate.of(2023, 1, 1).plusDays(r.nextInt(900));
            /* une valeur par jour : la « source » d'une periode est la somme de ses jours */
            Map<LocalDate, Long> donnees = new HashMap<>();
            Map<String, Long> versions = new HashMap<>();
            long[] journal = { 0 };
            MoisClos.Cache<Long> cache = new MoisClos.Cache<>(cas % 7 == 0 ? 3 : 10000);
            LocalDate jour = origine.plusDays(400);
            for (int etape = 0; etape < 120; etape++) {
                /* ecritures : vente du jour, vente ancienne (annulation, ponction...), libelle (« * ») */
                int ecritures = r.nextInt(4);
                LocalDate jourBase = jour.plusDays(r.nextInt(3) - 1);
                for (int e = 0; e < ecritures; e++) {
                    LocalDate d = r.nextInt(3) == 0 ? jour : jour.minusDays(r.nextInt(400));
                    donnees.merge(d, (long) (r.nextInt(2001) - 1000), Long::sum);
                    String m = moisNote(d, jourBase);
                    if (m != null) {
                        versions.put(m, ++journal[0]);
                    }
                }
                if (r.nextInt(40) == 0) {
                    versions.put(MoisClos.TOUT, ++journal[0]);
                }
                /* une analyse : des sous-periodes d'un mois (ou de quelques jours) sur 13 a 36 mois */
                LocalDate debut = jour.minusMonths(13 + r.nextInt(24)).withDayOfMonth(1 + r.nextInt(3));
                Map<String, Long> lues = new HashMap<>(versions);
                for (LocalDate d = debut; !d.isAfter(jour);) {
                    LocalDate f = r.nextInt(5) == 0 ? d.plusDays(r.nextInt(9)) : d.withDayOfMonth(d.lengthOfMonth());
                    f = f.isAfter(jour) ? jour : f;
                    long vrai = 0;
                    for (LocalDate x = d; !x.isAfter(f); x = x.plusDays(1)) {
                        vrai += donnees.getOrDefault(x, 0L);
                    }
                    Long valeur = null;
                    if (MoisClos.clos(f, jour)) {
                        String cle = d + "|" + f;
                        String emp = MoisClos.empreinte(lues, d, f);
                        valeur = cache.lire(cle, emp);
                        if (valeur == null) {
                            valeur = vrai;
                            cache.garder(cle, emp, valeur);
                        }
                    } else {
                        valeur = vrai;
                    }
                    assertEquals(vrai, valeur.longValue(),
                            "cas " + cas + " etape " + etape + " periode " + d + " " + f);
                    d = f.plusDays(1);
                }
                jour = jour.plusDays(r.nextInt(5) == 0 ? 0 : 1 + r.nextInt(3));
            }
        }
    }

    @Test
    void limiteEtEcartDHorloge() {
        Random r = new Random(GRAINE + 1);
        for (int cas = 0; cas < 20000; cas++) {
            LocalDate jour = LocalDate.of(2024, 1, 1).plusDays(r.nextInt(1200));
            LocalDate fin = jour.minusDays(r.nextInt(120) - 5);
            boolean clos = MoisClos.clos(fin, jour);
            assertEquals(fin.isBefore(jour.minusDays(1).withDayOfMonth(1)), clos, jour + " " + fin);
            if (clos) {
                assertTrue(fin.isBefore(jour.withDayOfMonth(1)), "jamais le mois en cours");
                /* toute ecriture dans la periode, base a J-1, J ou J+1 : notee */
                for (int ecart = -1; ecart <= 1; ecart++) {
                    LocalDate d = fin.minusDays(r.nextInt(40));
                    assertEquals(String.format("%04d-%02d", d.getYear(), d.getMonthValue()),
                            moisNote(d, jour.plusDays(ecart)), jour + " ecart " + ecart + " ecriture " + d);
                }
            }
        }
        /* bornes : le 1er, le mois qui vient de finir n'est pas encore repris ; le 2, il l'est */
        assertFalse(MoisClos.clos(LocalDate.of(2026, 11, 30), LocalDate.of(2026, 12, 1)));
        assertTrue(MoisClos.clos(LocalDate.of(2026, 11, 30), LocalDate.of(2026, 12, 2)));
        assertFalse(MoisClos.clos(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 15)));
        assertFalse(MoisClos.clos(null, LocalDate.of(2026, 12, 15)));
        assertEquals(LocalDate.of(2026, 1, 1), MoisClos.limite(LocalDate.of(2026, 1, 2)));
        assertEquals(LocalDate.of(2025, 12, 1), MoisClos.limite(LocalDate.of(2026, 1, 1)));
    }

    @Test
    void empreinteDesSeulsMoisDeLaPeriode() {
        Random r = new Random(GRAINE + 2);
        for (int cas = 0; cas < 5000; cas++) {
            LocalDate debut = LocalDate.of(2023, 1, 1).plusDays(r.nextInt(1000));
            LocalDate fin = debut.plusDays(r.nextInt(400));
            Map<String, Long> v = new HashMap<>();
            for (int i = 0; i < 20; i++) {
                LocalDate d = debut.minusDays(200).plusDays(r.nextInt(900));
                v.put(String.format("%04d-%02d", d.getYear(), d.getMonthValue()), (long) r.nextInt(1000));
            }
            String e = MoisClos.empreinte(v, debut, fin);
            assertEquals(e, MoisClos.empreinte(new HashMap<>(v), debut, fin), "meme journal, meme empreinte");
            List<String> mois = MoisClos.mois(debut, fin);
            assertEquals(debut.withDayOfMonth(1).until(fin.withDayOfMonth(1)).toTotalMonths() + 1, mois.size());
            /* un mois de la periode change : l'empreinte change */
            Map<String, Long> v2 = new HashMap<>(v);
            String m = mois.get(r.nextInt(mois.size()));
            v2.put(m, v2.getOrDefault(m, 0L) + 1 + r.nextInt(5));
            assertNotEquals(e, MoisClos.empreinte(v2, debut, fin), m);
            /* « * » change : l'empreinte change */
            Map<String, Long> v3 = new HashMap<>(v);
            v3.put(MoisClos.TOUT, 99999L + cas);
            assertNotEquals(e, MoisClos.empreinte(v3, debut, fin));
            /* un mois hors de la periode change : l'empreinte ne change pas */
            Map<String, Long> v4 = new HashMap<>(v);
            LocalDate hors = r.nextBoolean() ? debut.minusMonths(1 + r.nextInt(6)) : fin.plusMonths(1 + r.nextInt(6));
            v4.put(String.format("%04d-%02d", hors.getYear(), hors.getMonthValue()), 123456789L);
            assertEquals(e, MoisClos.empreinte(v4, debut, fin));
        }
    }

    @Test
    void decoupageDuCaALaLimite() {
        Random r = new Random(GRAINE + 3);
        for (int cas = 0; cas < 10000; cas++) {
            LocalDate jour = LocalDate.of(2024, 1, 1).plusDays(r.nextInt(1200));
            LocalDate fin = jour.minusDays(r.nextInt(cas % 4 == 0 ? 90 : 5));
            LocalDate debut = fin.minusDays(r.nextInt(cas % 3 == 0 ? 100 : 1200));
            LocalDate limite = MoisClos.limite(jour);
            List<LocalDate[]> m = CaZoneGeoServiceImpl.morceaux(debut, fin, limite);
            assertTrue(m.size() >= 1 && m.size() <= 7, "cas " + cas + " : " + m.size());
            assertEquals(debut, m.get(0)[0]);
            assertEquals(fin, m.get(m.size() - 1)[1]);
            for (int i = 0; i < m.size(); i++) {
                assertFalse(m.get(i)[1].isBefore(m.get(i)[0]), "morceau vide");
                if (i > 0) {
                    assertEquals(m.get(i - 1)[1].plusDays(1), m.get(i)[0], "trou ou recouvrement");
                }
                boolean avant = m.get(i)[1].isBefore(limite);
                boolean apres = !m.get(i)[0].isBefore(limite);
                assertTrue(avant || apres, "cas " + cas + " : morceau a cheval sur la limite");
                assertEquals(avant, MoisClos.clos(m.get(i)[1], jour));
            }
            /* sans limite : le decoupage d'avant */
            List<LocalDate[]> sans = CaZoneGeoServiceImpl.morceaux(debut, fin, null);
            List<LocalDate[]> avantPoint = CaZoneGeoServiceImpl.morceaux(debut, fin);
            assertEquals(avantPoint.size(), sans.size());
        }
    }

    @Test
    void gardeEtCopie() {
        MoisClos.Cache<String> c = new MoisClos.Cache<>(2);
        assertNull(c.lire("a", "e1"));
        c.garder("a", "e1", "A");
        assertSame("A", c.lire("a", "e1"));
        assertNull(c.lire("a", "e2"), "autre empreinte : rien");
        c.garder("a", "e2", "A2");
        assertNull(c.lire("a", "e1"));
        assertEquals("A2", c.lire("a", "e2"));
        c.garder("b", "e", null);
        assertEquals(1, c.nombre(), "rien n'est garde pour un resultat absent");
        c.garder("b", "e", "B");
        c.garder("c", "e", "C");
        assertEquals(1, c.nombre(), "taille atteinte : tout est oublie");
        assertEquals("C", c.lire("c", "e"));

        List<Object[]> lignes = new ArrayList<>();
        lignes.add(new Object[] { "Z1", java.math.BigDecimal.TEN });
        List<Object[]> copie = CaZoneGeoServiceImpl.copie(lignes);
        copie.get(0)[1] = java.math.BigDecimal.ONE;
        assertEquals(java.math.BigDecimal.TEN, lignes.get(0)[1], "l'originale n'est pas touchee");
        assertNull(CaZoneGeoServiceImpl.copie(null));
    }
}
