package util.vente;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;

/**
 * Lenteur du 29/11 : contrôle de la chaîne du journal des ventes en saisie avec point de contrôle.
 *
 * Règles vérifiées sur des milliers de journaux tirés au hasard (graine fixe), comparées au contrôle d'avant (toute la
 * chaîne relue, {@link EmpreinteJournal#premiereRupture}) :
 * <ul>
 * <li>le contrôle complet désigne toujours la même ligne que l'ancien contrôle, et efface le point après une rupture
 * ;</li>
 * <li>l'ouverture ne déclare jamais rompue une chaîne intacte, et quand elle désigne une ligne, c'est la même que
 * l'ancien contrôle ;</li>
 * <li>l'ouverture voit toujours une retouche de la ligne du point de contrôle, d'une ligne écrite après lui ou d'une
 * ligne de la période affichée, et un retrait dont la ligne suivante est l'une d'elles ;</li>
 * <li>point de contrôle : après un contrôle intact, il porte la dernière ligne, son empreinte et le nombre de lignes ;
 * il n'avance que vers l'avant ; l'ouverture ne relit que la période et les lignes écrites depuis lui.</li>
 * </ul>
 */
class ControleChaineCoherenceTest {

    private static final String[] GESTES = { "DEBUT_SAISIE", "METTRE_EN_ATTENTE", "RETOUR_SUPPRIMER", "INTERROMPRE",
            "CLOTURER" };
    private static final LocalDateTime T0 = LocalDateTime.of(2026, 11, 29, 10, 0);

    /** Journal et point de contrôle en mémoire. */
    static final class Memoire implements ControleChaine.Source {
        final TreeMap<Long, EmpreinteJournal.Ligne> lignes = new TreeMap<>();
        ControleChaine.Point point;
        long lues;

        @Override
        public EmpreinteJournal.Ligne precedente(long id) {
            java.util.Map.Entry<Long, EmpreinteJournal.Ligne> e = lignes.lowerEntry(id);
            return e == null ? null : e.getValue();
        }

        @Override
        public List<EmpreinteJournal.Ligne> suivantes(long apres, long jusqua, int max) {
            List<EmpreinteJournal.Ligne> r = new ArrayList<>();
            for (EmpreinteJournal.Ligne l : lignes.subMap(apres, false, jusqua, true).values()) {
                if (r.size() == max) {
                    break;
                }
                r.add(l);
            }
            lues += r.size();
            return r;
        }

        @Override
        public EmpreinteJournal.Ligne ligne(long id) {
            return lignes.get(id);
        }

        @Override
        public ControleChaine.Point lirePoint() {
            return point;
        }

        @Override
        public void ecrirePoint(ControleChaine.Point p, boolean remplacer) {
            if (remplacer) {
                point = p;
            } else if (point != null && point.dernierId < p.dernierId) {
                point = p;
            }
        }

        @Override
        public void effacerPoint() {
            point = null;
        }

        /** Ajoute n gestes à la suite de la dernière ligne, comme VenteSaisieService.journaliser. */
        void ajouter(Random r, int n) {
            for (int i = 0; i < n; i++) {
                long id = (lignes.isEmpty() ? 0 : lignes.lastKey()) + 1 + (r.nextInt(10) == 0 ? r.nextInt(3) : 0);
                String prec = lignes.isEmpty() ? EmpreinteJournal.ORIGINE : lignes.lastEntry().getValue().empreinte;
                lignes.put(id,
                        new EmpreinteJournal.Ligne(id, T0.plusSeconds(id * 37), "V" + r.nextInt(100),
                                r.nextInt(5) == 0 ? "N|" + id : "N" + id, r.nextBoolean(),
                                GESTES[r.nextInt(GESTES.length)], "EN_COURS", r.nextBoolean() ? "EN_ATTENTE" : null,
                                r.nextInt(10) != 0, r.nextInt(4) == 0 ? "motif " + id : null, null,
                                r.nextInt(6) == 0 ? null : "U" + r.nextInt(4), "POSTE-" + r.nextInt(3), r.nextInt(30),
                                r.nextInt(5) == 0 ? null : r.nextInt(400_000), null, null).scellee(prec));
            }
        }

        long ancien() {
            return EmpreinteJournal.premiereRupture(new ArrayList<>(lignes.values()));
        }

        long idAuRang(int rang) {
            return new ArrayList<>(lignes.keySet()).get(rang);
        }
    }

    private static EmpreinteJournal.Ligne retouche(EmpreinteJournal.Ligne o, int champ) {
        switch (champ) {
        case 0:
            return new EmpreinteJournal.Ligne(o.id, o.creeLe.plusSeconds(1), o.venteId, o.numero, o.depot, o.geste,
                    o.etatAvant, o.etatApres, o.admis, o.motif, o.cause, o.utilisateurId, o.poste, o.nbLignes,
                    o.montant, o.empreintePrecedente, o.empreinte);
        case 1:
            return new EmpreinteJournal.Ligne(o.id, o.creeLe, o.venteId, o.numero, o.depot, o.geste, o.etatAvant,
                    o.etatApres, o.admis, o.motif, o.cause, o.utilisateurId, o.poste, o.nbLignes,
                    o.montant == null ? 0 : o.montant + 1, o.empreintePrecedente, o.empreinte);
        case 2:
            return new EmpreinteJournal.Ligne(o.id, o.creeLe, o.venteId, o.numero, o.depot, o.geste, o.etatAvant,
                    o.etatApres, !o.admis, o.motif, o.cause, o.utilisateurId, o.poste, o.nbLignes, o.montant,
                    o.empreintePrecedente, o.empreinte);
        default:
            /* ligne réécrite ET rescellée sur sa précédente : seule la ligne suivante la trahit */
            return new EmpreinteJournal.Ligne(o.id, o.creeLe, o.venteId, o.numero, o.depot, o.geste, o.etatAvant,
                    o.etatApres, o.admis, "réécrite", o.cause, o.utilisateurId, o.poste, o.nbLignes, o.montant, null,
                    null).scellee(o.empreintePrecedente);
        }
    }

    @Test
    void chaineIntacte_toujoursIntacte_etPointSurLaDerniereLigne() {
        Random r = new Random(20261129L);
        for (int cas = 0; cas < 3000; cas++) {
            Memoire m = new Memoire();
            int n = r.nextInt(4) == 0 ? r.nextInt(3) : 1 + r.nextInt(60);
            m.ajouter(r, n);
            ControleChaine.Resultat c = ControleChaine.complet(m, T0);
            assertTrue(c.intact(), "cas " + cas);
            assertEquals(m.lignes.size(), c.controlees, "cas " + cas);
            if (n == 0) {
                assertNull(m.point, "journal vide : pas de point");
                continue;
            }
            assertEquals((long) m.lignes.lastKey(), m.point.dernierId);
            assertEquals(m.lignes.lastEntry().getValue().empreinte, m.point.empreinte);
            assertEquals(m.lignes.size(), m.point.lignes);
            assertEquals(T0, m.point.completLe);
            /* plusieurs ouvertures, avec des gestes écrits entre elles */
            for (int o = 0; o < 4; o++) {
                long avant = m.point.dernierId;
                int ajout = r.nextInt(3) == 0 ? 0 : r.nextInt(40);
                m.ajouter(r, ajout);
                long de = 0, a = 0;
                if (r.nextBoolean()) {
                    de = m.idAuRang(r.nextInt(m.lignes.size()));
                    a = r.nextBoolean() ? m.lignes.lastKey() : Math.max(de, m.idAuRang(r.nextInt(m.lignes.size())));
                }
                m.lues = 0;
                ControleChaine.Resultat x = ControleChaine.ouverture(m, de, a, T0.plusHours(o + 1));
                assertTrue(x.intact(), "cas " + cas + " ouverture " + o);
                assertTrue(!x.complet, "le point est valable : pas de relecture complète");
                assertEquals(T0, x.completLe, "date du dernier contrôle complet gardée");
                assertEquals((long) m.lignes.lastKey(), m.point.dernierId, "le point avance à la dernière ligne");
                assertEquals(m.lignes.size(), m.point.lignes, "lignes jusqu'au point");
                assertTrue(m.point.dernierId >= avant, "le point ne recule jamais");
                long fin = Math.min(a, avant - 1);
                long periode = de == 0 || de > fin ? 0 : m.lignes.subMap(de, true, fin, true).size();
                long depuis = m.lignes.tailMap(avant, true).size();
                assertEquals(periode + depuis, x.controlees, "lignes contrôlées = période + depuis le point");
                assertTrue(m.lues <= periode + depuis, "aucune autre ligne relue");
            }
        }
    }

    @Test
    void ligneRetoucheeOuRetiree_designeeCommeAvant() {
        Random r = new Random(29112026L);
        int vuesParOuverture = 0, vuesParComplet = 0;
        for (int cas = 0; cas < 6000; cas++) {
            Memoire m = new Memoire();
            m.ajouter(r, 2 + r.nextInt(80));
            ControleChaine.complet(m, T0);
            m.ajouter(r, r.nextInt(30));
            if (r.nextBoolean()) {
                ControleChaine.ouverture(m, 0, 0, T0.plusMinutes(5));
            }
            m.ajouter(r, r.nextInt(30));
            long c = m.point.dernierId;
            int taille = m.lignes.size();
            long de = 0, a = 0;
            if (r.nextInt(3) > 0) {
                de = m.idAuRang(r.nextInt(taille));
                a = r.nextBoolean() ? m.lignes.lastKey() : Math.max(de, m.idAuRang(r.nextInt(taille)));
            }
            long k = m.idAuRang(r.nextInt(taille));
            int sorte = r.nextInt(6);
            Long suivante = m.lignes.higherKey(k);
            long visible;
            if (sorte <= 3) {
                m.lignes.put(k, retouche(m.lignes.get(k), sorte));
                visible = sorte == 3 ? (suivante == null ? -1 : suivante) : k;
            } else if (sorte == 4) {
                m.lignes.remove(k);
                visible = suivante == null ? -1 : suivante;
            } else {
                /* le point de contrôle lui-même retouché en base */
                ControleChaine.Point p = m.point;
                m.point = new ControleChaine.Point(p.dernierId, retouche(m.lignes.get(k), 3).empreinte, p.lignes,
                        p.completLe);
                visible = -2;
            }
            long attendu = m.ancien();
            final long de0 = de, a0 = a;
            boolean dansControle = visible >= 0
                    && (visible >= c || (de0 > 0 && visible >= de0 && visible <= Math.min(a0, c - 1)));
            boolean pointTouche = (sorte <= 4 && k == c) || visible == -2;

            Memoire copie = new Memoire();
            copie.lignes.putAll(m.lignes);
            copie.point = m.point;

            ControleChaine.Resultat o = ControleChaine.ouverture(m, de, a, T0.plusHours(1));
            if (!o.intact()) {
                assertEquals(attendu, o.rupture, "cas " + cas + " : même ligne que l'ancien contrôle");
                assertNull(m.point, "cas " + cas + " : point effacé après une rupture");
                assertTrue(o.complet, "une rupture relance le contrôle complet");
                vuesParOuverture++;
            } else {
                assertTrue(!dansControle, "cas " + cas + " : rupture en " + visible + " non vue (point " + c
                        + ", période " + de0 + "-" + a0 + ")");
                assertTrue(!pointTouche || attendu < 0, "cas " + cas + " : point de contrôle retouché non vu");
            }
            if (dansControle || pointTouche) {
                assertEquals(attendu, o.rupture, "cas " + cas + " : vue à l'ouverture");
            }

            ControleChaine.Resultat t = ControleChaine.complet(copie, T0.plusHours(2));
            assertEquals(attendu, t.rupture, "cas " + cas + " : contrôle complet = ancien contrôle");
            if (attendu >= 0) {
                assertNull(copie.point);
                vuesParComplet++;
            } else {
                assertNotNull(copie.point);
            }
        }
        assertTrue(vuesParOuverture > 500 && vuesParComplet > vuesParOuverture,
                "jeu d'essai varié : " + vuesParOuverture + " / " + vuesParComplet);
    }

    @Test
    void pointAbsentOuSaLigneRetiree_controleComplet() {
        Random r = new Random(7L);
        for (int cas = 0; cas < 500; cas++) {
            Memoire m = new Memoire();
            m.ajouter(r, 2 + r.nextInt(40));
            ControleChaine.Resultat x = ControleChaine.ouverture(m, 0, 0, T0);
            assertTrue(x.complet && x.intact());
            assertEquals(m.lignes.size(), x.controlees);
            assertEquals(T0, x.completLe, "le premier contrôle complet est daté");
            /* lignes de fin retirées (un test qui retire ses données) : le point disparaît, contrôle complet */
            int retire = r.nextInt(m.lignes.size() - 1);
            for (int i = 0; i <= retire; i++) {
                m.lignes.pollLastEntry();
            }
            ControleChaine.Resultat y = ControleChaine.ouverture(m, 0, 0, T0.plusDays(1));
            assertTrue(y.intact() && y.complet);
            assertEquals((long) m.lignes.lastKey(), m.point.dernierId);
            assertEquals(m.lignes.size(), m.point.lignes);
        }
    }
}
