package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 03/12, point 3b : controle des lignes a reconcilier. Cas types, puis 5 000 lignes et 2 000 listes tirees au
 * hasard (graine fixe).
 * <p>
 * Regles : une ligne n'est conforme que si code, designation, TVA, prix d'achat et prix de vente sont presents et prix
 * d'achat &lt;= prix de vente ; chaque anomalie est citee une seule fois ; dans une liste, une ligne n'est jamais
 * marquee doublon d'elle-meme ni d'une ligne suivante, et la premiere ligne d'un code n'est jamais doublon par ce code.
 */
class ControleReconciliationCoherenceTest {

    private static final long GRAINE = 20261203L;

    @Test
    @DisplayName("Cas types : ligne complete, TVA inconnue, UG DPCI (prix nuls), prix d'achat > prix de vente")
    void casTypes() {
        assertTrue(ControleReconciliation.anomalies("1234567", "PRODUIT", "2", 1000, 1500).isEmpty());
        assertEquals(List.of(ControleReconciliation.TVA_INCONNUE),
                ControleReconciliation.anomalies("1234567", "PRODUIT", null, 1000, 1500));
        assertEquals(List.of(ControleReconciliation.PA_ABSENT, ControleReconciliation.PV_ABSENT),
                ControleReconciliation.anomalies("1234567", "PRODUIT", "1", 0, 0));
        assertEquals(List.of(ControleReconciliation.PA_SUPERIEUR),
                ControleReconciliation.anomalies("1234567", "PRODUIT", "3", 2000, 1500));
        assertEquals(List.of(ControleReconciliation.CODE_ABSENT, ControleReconciliation.DESIGNATION_ABSENTE),
                ControleReconciliation.anomalies(" ", "", "1", 10, 10));
    }

    @Test
    @DisplayName("5 000 lignes : conforme si et seulement si tout est present et PA <= PV")
    void lignes() {
        Random r = new Random(GRAINE);
        for (int i = 0; i < 5000; i++) {
            String code = r.nextInt(6) == 0 ? (r.nextBoolean() ? null : "  ")
                    : String.valueOf(1000000 + r.nextInt(9000000));
            String nom = r.nextInt(6) == 0 ? "" : "PRODUIT " + r.nextInt(500);
            String tva = r.nextInt(5) == 0 ? null : String.valueOf(1 + r.nextInt(3));
            int pa = r.nextInt(5) == 0 ? 0 : r.nextInt(20000);
            int pv = r.nextInt(5) == 0 ? 0 : r.nextInt(25000);
            List<String> a = ControleReconciliation.anomalies(code, nom, tva, pa, pv);
            boolean conforme = code != null && !code.trim().isEmpty() && !nom.isEmpty() && tva != null && pa > 0
                    && pv > 0 && pa <= pv;
            assertEquals(conforme, a.isEmpty(), code + "|" + nom + "|" + tva + "|" + pa + "|" + pv + " " + a);
            assertEquals(a.size(), a.stream().distinct().count(), "anomalie citee deux fois");
            assertEquals(tva == null, a.contains(ControleReconciliation.TVA_INCONNUE));
        }
    }

    @Test
    @DisplayName("Doublons du fichier : meme code ou meme nom qu'une ligne precedente")
    void doublons() {
        int[] d = ControleReconciliation.doublonsDuFichier(Arrays.asList("8418288", "0008418288", "1234567", "7654321"),
                Arrays.asList("HEMOFER", "HEMOFER UG", "DOLIPRANE 500", "doliprane-500"));
        assertEquals(List.of(-1, 0, -1, 2), Arrays.asList(d[0], d[1], d[2], d[3]));

        Random r = new Random(GRAINE + 1);
        for (int t = 0; t < 2000; t++) {
            int n = 1 + r.nextInt(30);
            List<String> codes = new ArrayList<>();
            List<String> noms = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                codes.add(r.nextInt(8) == 0 ? "" : String.valueOf(1000000 + r.nextInt(15)));
                noms.add(r.nextInt(8) == 0 ? "" : "NOM " + r.nextInt(15));
            }
            int[] x = ControleReconciliation.doublonsDuFichier(codes, noms);
            for (int i = 0; i < n; i++) {
                assertTrue(x[i] < i, "jamais doublon de soi-meme ou d'une ligne suivante");
                boolean premierCode = true;
                boolean premierNom = true;
                for (int j = 0; j < i; j++) {
                    premierCode &= codes.get(i).isEmpty() || !codes.get(j).equals(codes.get(i));
                    premierNom &= noms.get(i).isEmpty() || !noms.get(j).equals(noms.get(i));
                }
                assertEquals(premierCode && premierNom, x[i] == -1, codes + " " + noms + " ligne " + i);
                if (x[i] >= 0) {
                    assertTrue(codes.get(x[i]).equals(codes.get(i)) && !codes.get(i).isEmpty()
                            || noms.get(x[i]).equals(noms.get(i)) && !noms.get(i).isEmpty());
                }
            }
        }
    }
}
