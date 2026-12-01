package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.StringReader;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.json.JSONArray;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Demande du 01/12 (lot C) : montants d'en-tete d'un BL importe et regles de la creation des BL en lot.
 * <p>
 * Regles verifiees : HT = somme des quantites payees x prix d'achat ; TVA = somme, par taux, de l'arrondi (moitie vers
 * le haut) de base HT x taux / 100, calculee ici par une autre voie (entiers en dixiemes de taux) ; jamais negatif ;
 * l'ordre des lignes ne change rien ; un taux illisible rend la TVA inconnue sans toucher au HT ; l'import d'une
 * commande d'un seul BL donne les memes montants que l'import en masse ; etat d'une commande (seuls « prêt » et « écart
 * » se creent, priorite des refus) ; date proposee (extranet, sinon le jour, jamais dans le futur) et date acceptee.
 * Graine fixe, milliers de cas.
 */
class MontantsBlCoherenceTest {

    private static final long GRAINE = 20261201L;
    private static final String[] TAUX = { "0.0", "9.0", "18.0", "0", "9", "18", "9,0", "18 %", "5.5" };

    /** Oracle : taux en dixiemes, arrondi entier a la moitie vers le haut. */
    private static long tvaOracle(Map<Integer, Long> basesParDixiemes) {
        long t = 0;
        for (Map.Entry<Integer, Long> e : basesParDixiemes.entrySet()) {
            t += (e.getValue() * e.getKey() + 500) / 1000;
        }
        return t;
    }

    private static int dixiemes(String taux) {
        return (int) Math.round(Double.parseDouble(taux.replace('%', ' ').replace(',', '.').trim()) * 10);
    }

    @Test
    @DisplayName("Exemple du document : HT et TVA d'un BL de quatre lignes (taux 9, 0, 0 en UG, 18)")
    void exempleDocument() {
        MontantsBl m = new MontantsBl();
        m.ajouter(10, 1150, "9.0"); // CERELAC : 11 500 HT, 1 035 de TVA
        m.ajouter(6, 1323, "0.0"); // HEMOFER : 7 938 HT
        m.ajouter(0, 0, "0.0"); // HEMOFER gratuit
        m.ajouter(3, 13749, "18.0"); // PEN SAC : 41 247 HT, 7 424,46 de TVA
        assertEquals(60685, m.getHt());
        assertEquals(8459L, m.getTva());
    }

    @Test
    @DisplayName("Arrondi par taux, pas par ligne : deux lignes a 0,5 de TVA donnent 1, la moitie monte")
    void arrondiParTaux() {
        MontantsBl m = new MontantsBl();
        m.ajouter(1, 5, "10"); // 0,5
        m.ajouter(1, 5, "10"); // 0,5 : base 10 -> 1
        assertEquals(1L, m.getTva());
        MontantsBl n = new MontantsBl();
        n.ajouter(1, 25, "18"); // 4,5 -> 5
        assertEquals(5L, n.getTva());
        n.ajouter(1, 25, "9"); // 2,25 -> 2 (autre taux, arrondi a part)
        assertEquals(7L, n.getTva());
    }

    @Test
    @DisplayName("5 000 BL tires au hasard : HT, TVA = oracle, jamais negatif, ordre des lignes sans effet")
    void hasard() {
        Random r = new Random(GRAINE);
        for (int cas = 0; cas < 5000; cas++) {
            int n = 1 + r.nextInt(cas % 10 == 0 ? 900 : 40);
            List<Object[]> lignes = new ArrayList<>();
            long ht = 0;
            Map<Integer, Long> bases = new HashMap<>();
            for (int i = 0; i < n; i++) {
                int q = r.nextInt(8) == 0 ? 0 : 1 + r.nextInt(cas % 7 == 0 ? 500 : 20);
                int p = r.nextInt(10) == 0 ? 0 : r.nextInt(60000);
                String t = TAUX[r.nextInt(TAUX.length)];
                lignes.add(new Object[] { q, p, t });
                ht += (long) q * p;
                bases.merge(dixiemes(t), (long) q * p, Long::sum);
            }
            MontantsBl m = new MontantsBl();
            lignes.forEach(l -> m.ajouter((Integer) l[0], (Integer) l[1], (String) l[2]));
            assertEquals(ht, m.getHt(), "HT, cas " + cas);
            assertEquals(tvaOracle(bases), m.getTva(), "TVA, cas " + cas);
            assertTrue(m.getTva() >= 0 && m.getTva() <= (ht * 18 + 99) / 100 + bases.size(), "TVA bornee, cas " + cas);
            Collections.shuffle(lignes, r);
            MontantsBl melange = new MontantsBl();
            lignes.forEach(l -> melange.ajouter((Integer) l[0], (Integer) l[1], (String) l[2]));
            assertEquals(m.getHt(), melange.getHt());
            assertEquals(m.getTva(), melange.getTva(), "ordre des lignes, cas " + cas);
        }
    }

    @Test
    @DisplayName("Taux illisible, negatif, superieur a 100, vide ou absent : TVA inconnue, HT garde")
    void tauxIllisible() {
        for (String t : new String[] { "abc", "-1", "101", "", "  ", null, "18..0", "1e400x" }) {
            MontantsBl m = new MontantsBl();
            m.ajouter(2, 100, "18");
            m.ajouter(3, 50, t);
            assertEquals(350, m.getHt(), "HT avec le taux « " + t + " »");
            assertNull(m.getTva(), "TVA avec le taux « " + t + " »");
            assertNull(MontantsBl.taux(t));
        }
        assertEquals(0, MontantsBl.taux("0.0").signum());
        assertEquals(0, MontantsBl.taux("18 %").compareTo(MontantsBl.taux("18.00")));
        assertEquals(0, MontantsBl.taux("100").compareTo(java.math.BigDecimal.valueOf(100)));
    }

    /** Fichier d'un BL, puis les deux lectures : decoupage (import en masse) et import d'une commande. */
    private static void memesMontants(String texte, String modele, String cas) throws IOException {
        DecoupageBl.Resultat res = DecoupageBl.decouper(new StringReader(texte), modele);
        assertTrue(res.estValide(), cas + " : " + res.getErreurs());
        assertEquals(1, res.getBls().size(), cas);
        MontantsBl masse = res.getBls().get(0).getMontants();
        NumeroBlImport.NumerosDuFichier simple = new NumeroBlImport.NumerosDuFichier();
        int rang = 0;
        try (CSVParser p = new CSVParser(new StringReader(texte), CSVFormat.EXCEL.withDelimiter(';'))) {
            for (CSVRecord rec : p) {
                if (rang++ == 0 && !NumeroBlImport.DPCI.equals(modele)) {
                    continue;
                }
                List<String> c = new ArrayList<>();
                rec.forEach(c::add);
                simple.ajouter(modele, c);
            }
        }
        assertNotNull(simple.montants(), cas);
        assertEquals(masse.getHt(), simple.montants().getHt(), "HT, " + cas);
        assertEquals(masse.getTva(), simple.montants().getTva(), "TVA, " + cas);
        assertEquals(res.getBls().get(0).getMontantHt(), masse.getHt(), "HT du tableau d'analyse, " + cas);
    }

    @Test
    @DisplayName("2 000 fichiers d'un BL (DPCI, UBIPHARM) : import d'une commande = import en masse ; deux numeros = aucun montant")
    void memesMontantsDesDeuxImports() throws IOException {
        Random r = new Random(GRAINE + 1);
        for (int cas = 0; cas < 2000; cas++) {
            boolean dpci = cas % 2 == 0;
            int n = 1 + r.nextInt(cas % 25 == 0 ? 400 : 15);
            StringBuilder f = new StringBuilder(dpci ? ""
                    : "Etablissement;Facture;Ligne;CIP;Libelle;QteCde;UG;QteLivree;Cession;Public;Ref;TVA\r\n");
            for (int i = 0; i < n; i++) {
                int q = r.nextInt(30);
                boolean ug = dpci && r.nextInt(8) == 0;
                String pa = ug ? "0.0" : (r.nextInt(40000) + ".0");
                String pv = ug ? "0.0" : (r.nextInt(50000) + ".0");
                String t = new String[] { "0.0", "9.0", "18.0" }[r.nextInt(3)];
                String code = String.valueOf(1000000 + r.nextInt(8999999));
                if (dpci) {
                    f.append(i + 1).append(";PRODUIT µ ").append(i).append(';').append(code).append(';').append(pa)
                            .append(';').append(pv).append(';').append(t).append(';').append(q).append(";0;R4024")
                            .append(cas).append(";\r\n");
                } else {
                    f.append("BKE;7").append(cas).append(';').append(i + 1).append(';').append(code).append(";PRODUIT;")
                            .append(q).append(';').append(r.nextInt(3)).append(';').append(q).append(';').append(pa)
                            .append(';').append(pv).append(";C1;").append(t.replace(".0", "")).append("\r\n");
                }
            }
            memesMontants(f.toString(), dpci ? NumeroBlImport.DPCI : NumeroBlImport.UBIPHARM, "cas " + cas);
        }
        NumeroBlImport.NumerosDuFichier deux = new NumeroBlImport.NumerosDuFichier();
        deux.ajouter(NumeroBlImport.DPCI, List.of("1", "A", "1234567", "100.0", "150.0", "18.0", "2", "0", "R1", ""));
        deux.ajouter(NumeroBlImport.DPCI, List.of("2", "B", "1234568", "100.0", "150.0", "18.0", "2", "0", "R2", ""));
        assertNull(deux.montants(), "fichier de deux BL : la commande n'a pas de numero, ni de montants");
        NumeroBlImport.NumerosDuFichier refusee = new NumeroBlImport.NumerosDuFichier();
        refusee.ajouter(NumeroBlImport.DPCI,
                List.of("1", "A", "1234567", "100.0", "150.0", "18.0", "2", "0", "R1", ""));
        refusee.ajouter(NumeroBlImport.DPCI, List.of("2", "B", "1234568", "x", "150.0", "18.0", "2", "0", "R1", ""));
        assertNull(refusee.montants(), "une ligne que le decoupage refuserait : montants inconnus");
    }

    @Test
    @DisplayName("Etat d'une commande, 20 000 cas : seuls « prêt » et « écart » se creent, dans l'ordre des refus")
    void etats() {
        Random r = new Random(GRAINE + 2);
        for (int cas = 0; cas < 20000; cas++) {
            int lignes = r.nextInt(5) == 0 ? 0 : 1 + r.nextInt(900);
            boolean rec = r.nextInt(4) == 0;
            Long ht = r.nextInt(6) == 0 ? null : (long) r.nextInt(3_000_000);
            Long tva = r.nextInt(6) == 0 ? null : (long) r.nextInt(500_000);
            boolean deja = r.nextInt(5) == 0;
            long montant = ht != null && r.nextBoolean() ? ht : r.nextInt(3_000_000);
            String e = BlImportes.etat(lignes, rec, ht, tva, deja, montant);
            boolean creable = lignes > 0 && !rec && ht != null && tva != null && !deja;
            assertEquals(creable, BlImportes.creable(e), "cas " + cas + " : " + e);
            if (lignes == 0) {
                assertEquals(BlImportes.SANS_LIGNE, e);
            } else if (rec) {
                assertEquals(BlImportes.A_RECONCILIER, e);
            } else if (ht == null || tva == null) {
                assertEquals(BlImportes.MONTANTS_INCONNUS, e);
            } else if (deja) {
                assertEquals(BlImportes.DEJA_SAISI, e);
            } else {
                assertEquals(ht == montant ? BlImportes.PRET : BlImportes.ECART, e, "cas " + cas);
            }
            assertFalse(BlImportes.libelle(e).isEmpty());
        }
        assertEquals(BlImportes.MONTANTS_INCONNUS, BlImportes.etat(1, false, -1L, 0L, false, -1));
        assertEquals(BlImportes.MONTANTS_INCONNUS,
                BlImportes.etat(1, false, 3_000_000_000L, 0L, false, 3_000_000_000L));
    }

    @Test
    @DisplayName("Dates : facture avant BL, numero compare sans casse ni separateur, jamais dans le futur ; date acceptee")
    void dates() {
        LocalDate auj = LocalDate.of(2026, 12, 1);
        Map<String, LocalDate> d = new HashMap<>();
        BlImportes.ajouterDates(d,
                List.of(new JSONArray(List.of("2026-11-28", "R40241979", "C1", "B1", "", "1", "2")).toString(),
                        new JSONArray(List.of("2026-12-05", "R40241980", "C1", "B1", "", "1", "2")).toString(),
                        "illisible", new JSONArray(List.of("29/11/2026", "BKE/765220")).toString()),
                1);
        BlImportes.ajouterDates(d, List.of(
                new JSONArray(List.of("2026-11-20", "014305731", "013408231", "R40241979", "Agence")).toString(),
                new JSONArray(List.of("2026-11-21", "014305732", "013408232", "R40241981", "Agence")).toString()), 3);
        assertEquals(LocalDate.of(2026, 11, 28), BlImportes.dateProposee(d, "r40241979", auj),
                "la facture l'emporte sur le BL");
        assertEquals(LocalDate.of(2026, 11, 21), BlImportes.dateProposee(d, "R40241981", auj),
                "liste des BL, colonne N° facture");
        assertEquals(auj, BlImportes.dateProposee(d, "R40241980", auj), "date future : aujourd'hui");
        assertEquals(LocalDate.of(2026, 11, 29), BlImportes.dateProposee(d, "BKE-765220", auj),
                "separateur ignore, JJ/MM/AAAA lu");
        assertEquals(auj, BlImportes.dateProposee(d, "R99999999", auj), "inconnu : aujourd'hui");
        assertEquals(auj, BlImportes.dateProposee(d, null, auj));
        Random r = new Random(GRAINE + 3);
        for (int cas = 0; cas < 3000; cas++) {
            LocalDate x = auj.plusDays(r.nextInt(2000) - 1500);
            LocalDate v = BlImportes.dateValide(x.toString(), auj);
            boolean attendu = !x.isAfter(auj) && !x.isBefore(auj.minusYears(2));
            assertEquals(attendu, v != null, x.toString());
            if (v != null) {
                assertEquals(x, v);
            }
        }
        for (String s : new String[] { "", null, "01/12/2026", "2026-13-01", "demain" }) {
            assertNull(BlImportes.dateValide(s, auj), String.valueOf(s));
        }
    }
}
