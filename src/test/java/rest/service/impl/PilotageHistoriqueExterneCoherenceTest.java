package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 14/12, point 10 : regles de la reprise de l'historique, verifiees sur des milliers de cas tires au hasard
 * (graine fixe).
 * <ul>
 * <li>fusion : chaque mois = Prestige + repris (CA et achats), aucun mois perdu ni invente, total = somme des deux
 * sources, « repris » si et seulement si le mois est repris, « mixte » si et seulement s'il porte aussi des montants
 * Prestige non nuls, jamais negatif ;</li>
 * <li>controle : accepte si et seulement si le mois est valable, ni futur ni posterieur au basculement, CA TTC et
 * achats TTC presents, montants entre 0 et le plafond, CA HT au plus le CA TTC, nombre de ventes entre 0 et le plafond
 * ; les facultatifs absents ne bloquent jamais ; zero accepte.</li>
 * </ul>
 */
class PilotageHistoriqueExterneCoherenceTest {

    private static final int CAS = 5000;

    private static String mois(int an, int m) {
        return String.format("%04d-%02d", an, m);
    }

    @Test
    void fusionMoisParMois() {
        Random r = new Random(20261215L);
        for (int c = 0; c < CAS; c++) {
            Map<String, double[]> prestige = new LinkedHashMap<>();
            Map<String, PilotageHistoriqueExterne.Mois> repris = new LinkedHashMap<>();
            for (int an = 2024; an <= 2026; an++) {
                for (int m = 1; m <= 12; m++) {
                    String k = mois(an, m);
                    int tirage = r.nextInt(6);
                    if (tirage == 1 || tirage == 3) {
                        /* zeros possibles : un mois Prestige a zero n'est pas « mixte » */
                        prestige.put(k, new double[] { r.nextInt(4) == 0 ? 0 : r.nextInt(50_000_000),
                                r.nextInt(4) == 0 ? 0 : r.nextInt(40_000_000) });
                    }
                    if (tirage >= 2 && tirage <= 3) {
                        repris.put(k,
                                new PilotageHistoriqueExterne.Mois(k, r.nextInt(3) == 0 ? 0 : r.nextInt(60_000_000),
                                        r.nextInt(50_000_000), r.nextBoolean() ? null : (long) r.nextInt(1000),
                                        r.nextBoolean() ? null : r.nextInt(5000)));
                    }
                }
            }
            Map<String, PilotageHistoriqueExterne.Fusion> f = PilotageHistoriqueExterne.fusionner(prestige, repris);
            double totalCa = 0;
            double totalAchat = 0;
            double attenduCa = 0;
            double attenduAchat = 0;
            for (double[] v : prestige.values()) {
                attenduCa += v[0];
                attenduAchat += v[1];
            }
            for (PilotageHistoriqueExterne.Mois m : repris.values()) {
                attenduCa += m.caTtc;
                attenduAchat += m.achatsTtc;
            }
            for (Map.Entry<String, PilotageHistoriqueExterne.Fusion> e : f.entrySet()) {
                String k = e.getKey();
                PilotageHistoriqueExterne.Fusion x = e.getValue();
                assertTrue(prestige.containsKey(k) || repris.containsKey(k), "mois invente " + k);
                double[] p = prestige.get(k);
                PilotageHistoriqueExterne.Mois h = repris.get(k);
                assertEquals((p == null ? 0 : p[0]) + (h == null ? 0 : h.caTtc), x.caTTC, 0.0001, "CA " + k);
                assertEquals((p == null ? 0 : p[1]) + (h == null ? 0 : h.achatsTtc), x.achatTTC, 0.0001, "achats " + k);
                assertEquals(h != null, x.repris, "repris " + k);
                assertEquals(h != null && p != null && (p[0] != 0 || p[1] != 0), x.mixte, "mixte " + k);
                assertTrue(x.caTTC >= 0 && x.achatTTC >= 0, "negatif " + k);
                totalCa += x.caTTC;
                totalAchat += x.achatTTC;
            }
            for (String k : prestige.keySet()) {
                assertNotNull(f.get(k), "mois Prestige perdu " + k);
            }
            for (String k : repris.keySet()) {
                assertNotNull(f.get(k), "mois repris perdu " + k);
            }
            assertEquals(attenduCa, totalCa, 0.001, "total CA");
            assertEquals(attenduAchat, totalAchat, 0.001, "total achats");
        }
    }

    @Test
    void controleDesSaisies() {
        Random r = new Random(14122026L);
        YearMonth courant = YearMonth.of(2026, 12);
        int acceptes = 0;
        int refuses = 0;
        for (int c = 0; c < CAS * 2; c++) {
            YearMonth basc = r.nextInt(5) == 0 ? null : YearMonth.of(2020 + r.nextInt(7), 1 + r.nextInt(12));
            YearMonth m = YearMonth.of(1998 + r.nextInt(31), 1 + r.nextInt(12));
            String texte = r.nextInt(40) == 0 ? (r.nextBoolean() ? "2025-13" : "mai") : m.toString();
            Long ca = tirerMontant(r);
            Long achats = tirerMontant(r);
            Long caHt = r.nextBoolean() ? null : tirerMontant(r);
            Long nb = r.nextBoolean() ? null
                    : (long) (r.nextInt(30) == 0 ? -1 : r.nextInt(30) == 0 ? 20_000_000 : r.nextInt(10_000));
            String erreur = PilotageHistoriqueExterne.controler(texte, ca, achats, caHt, nb, courant, basc);
            boolean moisValable = texte.equals(m.toString()) && m.getYear() >= 2000;
            boolean attendu = moisValable && !m.isAfter(courant) && (basc == null || !m.isAfter(basc)) && ca != null
                    && achats != null && dansBornes(ca) && dansBornes(achats) && (caHt == null || dansBornes(caHt))
                    && (caHt == null || caHt <= ca) && (nb == null || (nb >= 0 && nb <= 10_000_000));
            assertEquals(attendu, erreur == null, texte + " ca=" + ca + " achats=" + achats + " ht=" + caHt + " nb="
                    + nb + " basc=" + basc + " -> " + erreur);
            if (erreur == null) {
                acceptes++;
            } else {
                refuses++;
                assertFalse(erreur.trim().isEmpty(), "message vide");
            }
        }
        assertTrue(acceptes > 500 && refuses > 500, acceptes + " acceptes / " + refuses + " refuses : jeu trop pauvre");
    }

    @Test
    void casLimites() {
        YearMonth courant = YearMonth.of(2026, 12);
        YearMonth basc = YearMonth.of(2026, 10);
        /* mois du basculement accepte (additionne), le suivant refuse, le mois courant sans vente accepte */
        assertNull(PilotageHistoriqueExterne.controler("2026-10", 1L, 1L, null, null, courant, basc));
        assertNotNull(PilotageHistoriqueExterne.controler("2026-11", 1L, 1L, null, null, courant, basc));
        assertNull(PilotageHistoriqueExterne.controler("2026-12", 0L, 0L, null, null, courant, null));
        assertNotNull(PilotageHistoriqueExterne.controler("2027-01", 1L, 1L, null, null, courant, null));
        /* zero partout accepte, facultatifs absents jamais bloquants */
        assertNull(PilotageHistoriqueExterne.controler("2025-01", 0L, 0L, null, null, courant, basc));
        assertNull(PilotageHistoriqueExterne.controler("2025-01", 5L, 0L, 5L, 0L, courant, basc));
        assertNotNull(PilotageHistoriqueExterne.controler("2025-01", null, 0L, null, null, courant, basc));
        assertNotNull(PilotageHistoriqueExterne.controler("2025-01", 0L, null, null, null, courant, basc));
        assertNotNull(PilotageHistoriqueExterne.controler("2025-01", 4L, 0L, 5L, null, courant, basc));
        assertNotNull(PilotageHistoriqueExterne.controler("2025-01", -1L, 0L, null, null, courant, basc));
        assertNotNull(PilotageHistoriqueExterne.controler("2025-01", PilotageHistoriqueExterne.MONTANT_MAX + 1, 0L,
                null, null, courant, basc));
        assertNull(PilotageHistoriqueExterne.controler(" 2025-01 ", 1L, 1L, null, null, courant, basc));
    }

    private static Long tirerMontant(Random r) {
        switch (r.nextInt(25)) {
        case 0:
            return null;
        case 1:
            return -1L - r.nextInt(1000);
        case 2:
            return PilotageHistoriqueExterne.MONTANT_MAX + 1 + r.nextInt(1000);
        case 3:
            return 0L;
        default:
            return (long) r.nextInt(80_000_000);
        }
    }

    private static boolean dansBornes(long v) {
        return v >= 0 && v <= PilotageHistoriqueExterne.MONTANT_MAX;
    }

    /**
     * Retour Codex du 15/12 (point 10) : un mois au format etendu (« +02025-01 ») etait accepte par YearMonth.parse
     * puis envoye tel quel vers la colonne CHAR(7) ; les montants passaient par un double (« 1.00000000000000001 »
     * devenait 1 sans refus). Le mois doit etre exactement AAAA-MM et un montant un entier ecrit en chiffres.
     */
    @Test
    void formatsStricts() {
        YearMonth courant = YearMonth.of(2026, 12);
        YearMonth basc = YearMonth.of(2026, 10);
        for (String m : new String[] { "+02025-01", "02025-01", "2025-1", "2025/01", " 2025-01x", "2025-13",
                "2025-00" }) {
            assertNotNull(PilotageHistoriqueExterne.controler(m, 1L, 1L, null, null, courant, basc), m);
        }
        assertNull(PilotageHistoriqueExterne.controler(" 2025-01 ", 1L, 1L, null, null, courant, basc));
        assertEquals(Long.valueOf(1000), PilotageHistoriqueExterne.entier("1000"));
        assertEquals(Long.valueOf(1234567), PilotageHistoriqueExterne.entier("1 234 567"));
        assertEquals(Long.valueOf(0), PilotageHistoriqueExterne.entier("0"));
        assertEquals(Long.valueOf(-5), PilotageHistoriqueExterne.entier("-5"));
        assertNull(PilotageHistoriqueExterne.entier(""));
        assertNull(PilotageHistoriqueExterne.entier(null));
        for (String t : new String[] { "1.00000000000000001", "1e3", "1,5", "12.5", "0x10", "NaN", "Infinity", "1 2a",
                "9999999999999999999999" }) {
            assertThrows(NumberFormatException.class, () -> PilotageHistoriqueExterne.entier(t), t);
        }
        Random r = new Random(1512L);
        for (int c = 0; c < CAS; c++) {
            long v = (long) (r.nextDouble() * 1e12) * (r.nextBoolean() ? 1 : -1);
            assertEquals(Long.valueOf(v), PilotageHistoriqueExterne.entier(Long.toString(v)));
        }
    }
}
