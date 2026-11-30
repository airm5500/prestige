package util.vente;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;

/**
 * Nettoyage du journal des ventes en saisie (29/11) : des milliers de journaux tirés au hasard (graine fixe), faits de
 * ventes aux parcours variés sur plusieurs jours, nettoyés par paquets de tailles variées.
 * <ul>
 * <li>lignes gardées = exactement les lignes des ventes avec incident, les refus, les ventes non clôturées et tout ce
 * qui touche le jour courant ; leur contenu ne change pas ;</li>
 * <li>la chaîne est intacte après le nettoyage ET entre deux paquets, même quand des gestes du jour sont écrits entre
 * deux paquets ; le point de contrôle reste valable (l'ouverture ne relit pas tout) ;</li>
 * <li>un second passage ne retire et ne rescelle rien ;</li>
 * <li>une ligne retouchée à la main avant le nettoyage n'est jamais blanchie : le contrôle complet la désigne toujours
 * après le passage, et le paquet qui la rencontre n'écrit rien.</li>
 * </ul>
 */
class NettoyageJournalCoherenceTest {

    private static final LocalDate AUJOURDHUI = LocalDate.of(2026, 11, 29);

    /** Parcours d'une vente : gestes et admis ; propre = seulement DEBUT_SAISIE (et CLOTURER), tous admis. */
    private static final String[][][] PARCOURS = { { { "DEBUT_SAISIE", "1" } },
            { { "DEBUT_SAISIE", "1" }, { "CLOTURER", "1" } },
            { { "DEBUT_SAISIE", "1" }, { "METTRE_EN_ATTENTE", "1" }, { "REPRENDRE_ATTENTE", "1" } },
            { { "DEBUT_SAISIE", "1" }, { "RETOUR_SUPPRIMER", "1" } },
            { { "DEBUT_SAISIE", "1" }, { "INTERROMPRE", "1" }, { "SIGNAL_RETROUVE", "1" } },
            { { "DEBUT_SAISIE", "1" }, { "INTERROMPRE", "1" }, { "REPRENDRE_INTERROMPUE", "1" } },
            { { "DEBUT_SAISIE", "1" }, { "INTERROMPRE", "1" }, { "ABANDONNER_INTERROMPUE", "1" } },
            { { "DEBUT_SAISIE", "1" }, { "METTRE_EN_ATTENTE", "1" }, { "EXPIRER", "1" } },
            { { "DEBUT_SAISIE", "1" }, { "METTRE_EN_ATTENTE", "0" } },
            { { "DEBUT_SAISIE", "1" }, { "SUPPRIMER_ATTENTE", "0" } } };

    static final class Memoire extends ControleChaineCoherenceTest.Memoire implements NettoyageJournal.Source {
        final Map<String, Boolean> cloturee = new HashMap<>();
        ControleChaine.Ancre ancre;
        int ecritures;

        @Override
        public ControleChaine.Ancre ancre() {
            return ancre;
        }

        boolean propre(String vente) {
            if (!cloturee.getOrDefault(vente, false)) {
                return false;
            }
            for (EmpreinteJournal.Ligne l : lignes.values()) {
                if (vente.equals(l.venteId) && (!l.admis || !NettoyageJournal.GESTES_ORDINAIRES.contains(l.geste)
                        || !l.creeLe.toLocalDate().isBefore(AUJOURDHUI))) {
                    return false;
                }
            }
            return true;
        }

        @Override
        public long premiereSupprimable(long depuis) {
            for (EmpreinteJournal.Ligne l : lignes.tailMap(depuis, true).values()) {
                if (propre(l.venteId)) {
                    return l.id;
                }
            }
            return -1;
        }

        @Override
        public Set<Long> supprimables(List<EmpreinteJournal.Ligne> l) {
            Set<Long> r = new HashSet<>();
            for (EmpreinteJournal.Ligne x : l) {
                if (propre(x.venteId)) {
                    r.add(x.id);
                }
            }
            return r;
        }

        @Override
        public void supprimer(long id) {
            ecritures++;
            lignes.remove(id);
        }

        @Override
        public void resceller(EmpreinteJournal.Ligne l) {
            ecritures++;
            lignes.put(l.id, l);
        }

        @Override
        public void ecrireAncre(ControleChaine.Ancre a) {
            ancre = a;
        }

        @Override
        public void effacerAncre() {
            ancre = null;
        }

        /** Un geste écrit à la suite de la chaîne, comme VenteSaisieService.journaliser. */
        void geste(String vente, String geste, boolean admis, LocalDateTime t) {
            long id = (lignes.isEmpty() ? 0 : lignes.lastKey()) + 1;
            String prec = lignes.isEmpty() ? EmpreinteJournal.ORIGINE : lignes.lastEntry().getValue().empreinte;
            lignes.put(id, new EmpreinteJournal.Ligne(id, t, vente, "N" + vente, false, geste, "EN_COURS", "EN_COURS",
                    admis, admis ? null : "Droit manquant", null, "U1", "POSTE-1", 2, 1500, null, null).scellee(prec));
        }
    }

    /** Journal de plusieurs jours : ventes aux parcours tirés au hasard, gestes entrelacés dans le temps. */
    private static Memoire journal(Random r, int ventes, int jours) {
        Memoire m = new Memoire();
        List<Object[]> gestes = new ArrayList<>();
        for (int v = 0; v < ventes; v++) {
            String id = "V" + v;
            String[][] p = PARCOURS[r.nextInt(3) > 0 ? r.nextInt(2) : r.nextInt(PARCOURS.length)];
            LocalDateTime t = AUJOURDHUI.minusDays(r.nextInt(jours + 1)).atTime(8, 0).plusSeconds(r.nextInt(50_000));
            for (String[] g : p) {
                gestes.add(new Object[] { t, id, g[0], "1".equals(g[1]) });
                /* certaines ventes passent minuit */
                t = t.plusSeconds(r.nextInt(10) == 0 ? 60_000 : 1 + r.nextInt(900));
            }
            m.cloturee.put(id, r.nextInt(8) != 0);
        }
        gestes.removeIf(g -> !((LocalDateTime) g[0]).isBefore(AUJOURDHUI.plusDays(1).atStartOfDay()));
        gestes.sort((a, b) -> ((LocalDateTime) a[0]).compareTo((LocalDateTime) b[0]));
        for (Object[] g : gestes) {
            m.geste((String) g[1], (String) g[2], (Boolean) g[3], (LocalDateTime) g[0]);
        }
        return m;
    }

    private static String contenu(EmpreinteJournal.Ligne l) {
        return l.id + "|" + l.creeLe + "|" + l.venteId + "|" + l.geste + "|" + l.admis + "|" + l.motif + "|"
                + l.montant;
    }

    /** Lignes à garder, d'après la règle, calculées avant le nettoyage. */
    private static TreeMap<Long, String> attendues(Memoire m) {
        Map<String, Boolean> propre = new HashMap<>();
        TreeMap<Long, String> r = new TreeMap<>();
        for (EmpreinteJournal.Ligne l : m.lignes.values()) {
            if (!propre.computeIfAbsent(l.venteId, m::propre)) {
                r.put(l.id, contenu(l));
            }
        }
        return r;
    }

    private static int passage(Memoire m, int taille, Random r, List<EmpreinteJournal.Ligne> ajoutees) {
        int retirees = 0;
        for (int n = 0; n < 100_000; n++) {
            NettoyageJournal.Bilan b = NettoyageJournal.paquet(m, 0, taille);
            assertTrue(b.rupture < 0, "rupture inattendue " + b.rupture);
            retirees += b.retirees;
            if (b.fini) {
                return retirees;
            }
            /* entre deux paquets : la chaîne se vérifie, et une vente du jour peut s'écrire */
            Memoire copie = copie(m);
            assertEquals(-1, controle(copie, 1 + n % 37), "contrôle par morceaux entre deux paquets (ancre)");
            assertTrue(ControleChaine.complet(copie, AUJOURDHUI.atTime(1, 0)).intact(), "chaîne entre deux paquets");
            if (r != null && r.nextInt(4) == 0) {
                m.geste("J" + n, "DEBUT_SAISIE", true, AUJOURDHUI.atTime(9, 0));
                ajoutees.add(m.lignes.lastEntry().getValue());
            }
        }
        throw new AssertionError("le nettoyage ne finit pas");
    }

    /** Contrôle d'avant passage, morceau par morceau, comme job.JournalSaisieNettoyage. */
    private static long controle(Memoire m, int morceau) {
        return NettoyageJournal.rupture((apres, attendue, max) -> ControleChaine.morceau(m, apres, attendue, max),
                morceau);
    }

    private static Memoire copie(Memoire m) {
        Memoire c = new Memoire();
        c.lignes.putAll(m.lignes);
        c.cloturee.putAll(m.cloturee);
        c.ancre = m.ancre;
        c.point = m.point;
        return c;
    }

    @Test
    void lignesGardees_exactementLesVentesAvecIncident_chaineIntacte_idempotent() {
        Random r = new Random(20261129L);
        long retireesTotal = 0, gardeesTotal = 0;
        for (int cas = 0; cas < 2000; cas++) {
            Memoire m = journal(r, 1 + r.nextInt(60), 1 + r.nextInt(5));
            int avant = m.lignes.size();
            if (r.nextBoolean() && !m.lignes.isEmpty()) {
                ControleChaine.complet(m, AUJOURDHUI.atTime(0, 5));
            }
            assertEquals(-1, controle(m, 1 + r.nextInt(50)),
                    "cas " + cas + " : journal intact au contrôle par morceaux");
            TreeMap<Long, String> attendu = attendues(m);
            List<EmpreinteJournal.Ligne> ajoutees = new ArrayList<>();
            int taille = 1 + r.nextInt(r.nextBoolean() ? 5 : 200);
            int retirees = passage(m, taille, r, ajoutees);
            for (EmpreinteJournal.Ligne a : ajoutees) {
                attendu.put(a.id, contenu(a));
            }
            TreeMap<Long, String> garde = new TreeMap<>();
            m.lignes.values().forEach(l -> garde.put(l.id, contenu(l)));
            assertEquals(attendu, garde,
                    "cas " + cas + " : lignes gardées = ventes avec incident, refus, jour courant");
            assertEquals(avant + ajoutees.size() - garde.size(), retirees, "cas " + cas + " : lignes retirées");
            for (EmpreinteJournal.Ligne l : m.lignes.values()) {
                assertTrue(l.creeLe.toLocalDate().isBefore(AUJOURDHUI) || attendu.containsKey(l.id));
                assertTrue(l.admis || attendu.containsKey(l.id), "refus gardé");
            }
            Memoire c = copie(m);
            ControleChaine.Resultat o = ControleChaine.ouverture(c, 0, 0, AUJOURDHUI.atTime(10, 0));
            assertTrue(o.intact(), "cas " + cas + " : chaîne intacte après nettoyage (ouverture)");
            if (m.point != null) {
                assertTrue(!o.complet, "cas " + cas + " : point de contrôle toujours valable");
                assertEquals(m.lignes.headMap(m.point.dernierId, true).size(), m.point.lignes,
                        "cas " + cas + " : lignes jusqu'au point");
            }
            assertTrue(ControleChaine.complet(copie(m), AUJOURDHUI.atTime(10, 0)).intact(), "cas " + cas);
            /* idempotence */
            int ecritures = m.ecritures;
            assertEquals(0, passage(m, taille, null, new ArrayList<>()), "cas " + cas + " : second passage");
            assertEquals(ecritures, m.ecritures, "cas " + cas + " : second passage sans écriture");
            retireesTotal += retirees;
            gardeesTotal += garde.size();
        }
        assertTrue(retireesTotal > 10_000 && gardeesTotal > 5_000, retireesTotal + " / " + gardeesTotal);
    }

    @Test
    void retoucheAvantNettoyage_jamaisBlanchie() {
        Random r = new Random(29112026L);
        int bloques = 0, nonArretes = 0;
        for (int cas = 0; cas < 2000; cas++) {
            Memoire m = journal(r, 5 + r.nextInt(50), 1 + r.nextInt(4));
            if (m.lignes.size() < 2) {
                continue;
            }
            long k = m.idAuRang(r.nextInt(m.lignes.size()));
            EmpreinteJournal.Ligne o = m.lignes.get(k);
            m.lignes.put(k,
                    new EmpreinteJournal.Ligne(o.id, o.creeLe, o.venteId, o.numero, o.depot, o.geste, o.etatAvant,
                            o.etatApres, o.admis, o.motif, o.cause, o.utilisateurId, o.poste, o.nbLignes, o.montant + 1,
                            o.empreintePrecedente, o.empreinte));
            /*
             * le passage (job.JournalSaisieNettoyage) contrôle d'abord toute la chaîne : rien n'est écrit, la retouche
             * est désignée, où qu'elle soit (avant la première ligne à retirer comprise)
             */
            assertEquals(k, controle(copie(m), 1 + r.nextInt(40)), "cas " + cas + " : contrôle d'avant passage");
            Memoire paquetsSeuls = copie(m);
            if (NettoyageJournal.paquet(paquetsSeuls, 0, 1_000_000).retirees > 0) {
                /*
                 * paquets sans contrôle préalable : la retouche n'arrête pas le retrait (défaut du 29/11, e2e étape 6)
                 */
                nonArretes++;
            }
            for (int n = 0; n < 100_000; n++) {
                int ecritures = m.ecritures;
                NettoyageJournal.Bilan b = NettoyageJournal.paquet(m, 0, 1 + r.nextInt(30));
                if (b.rupture >= 0) {
                    assertEquals(k, b.rupture, "cas " + cas + " : le paquet désigne la ligne retouchée");
                    assertEquals(ecritures, m.ecritures, "cas " + cas + " : le paquet qui la rencontre n'écrit rien");
                    bloques++;
                    break;
                }
                if (b.fini) {
                    break;
                }
            }
            ControleChaine.Resultat c = ControleChaine.complet(copie(m), AUJOURDHUI.atTime(2, 0));
            assertEquals(k, c.rupture, "cas " + cas + " : la retouche reste visible après le passage");
        }
        assertTrue(bloques > 300, "jeu d'essai varié : " + bloques);
        assertTrue(nonArretes > 30, "retouches placées avant la première ligne à retirer : " + nonArretes);
    }
}
