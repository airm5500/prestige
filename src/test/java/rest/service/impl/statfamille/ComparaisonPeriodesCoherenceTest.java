package rest.service.impl.statfamille;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.FamilleArticleStatDTO;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.statfamille.ComparaisonPeriodes.Choix;
import rest.service.impl.statfamille.ComparaisonPeriodes.Ligne;
import rest.service.impl.statfamille.ComparaisonPeriodes.Periode;

/**
 * Comparaison par famille (02/01/2027). Graine fixe, 5 000 jeux : dates au hasard (dont 1er janvier, 29 fevrier, 31 du
 * mois), ventes sur 5 ans, montants nuls, familles sans code.
 */
class ComparaisonPeriodesCoherenceTest {

    @Test
    void deuxJanvier() {
        LocalDate jour = LocalDate.of(2027, 1, 2);
        assertEquals("[Octobre 2026, Novembre 2026, Décembre 2026]", noms(Choix.MOIS_3, jour, false));
        assertEquals("[Octobre 2026, Novembre 2026, Décembre 2026, Janvier 2027 (en cours)]",
                noms(Choix.MOIS_3, jour, true));
        assertEquals("[2025, 2026]", noms(Choix.ANS_2, jour, false));
        assertEquals("[2024, 2025, 2026, 2027 (en cours)]", noms(Choix.ANS_3, jour, true));
        assertEquals(6, ComparaisonPeriodes.periodes(Choix.MOIS_6, jour, false).size());
        assertEquals(Choix.MOIS_3, Choix.de(null));
        assertEquals(Choix.MOIS_3, Choix.de("inconnu"));
        assertEquals(Choix.ANS_3, Choix.de("ANS_3"));
    }

    private static String noms(Choix c, LocalDate jour, boolean enCours) {
        List<String> l = new ArrayList<>();
        ComparaisonPeriodes.periodes(c, jour, enCours).forEach(p -> l.add(p.getLibelle()));
        return l.toString();
    }

    @Test
    void periodesContiguesCompletesEtSommesExactes() {
        Random r = new Random(20270102L);
        for (int cas = 0; cas < 5000; cas++) {
            LocalDate jour = LocalDate.of(2024, 1, 1).plusDays(r.nextInt(1500));
            Choix choix = Choix.values()[r.nextInt(4)];
            boolean enCours = r.nextBoolean();
            List<Periode> periodes = ComparaisonPeriodes.periodes(choix, jour, enCours);
            for (int i = 0; i < periodes.size(); i++) {
                Periode p = periodes.get(i);
                if (i > 0) {
                    assertEquals(periodes.get(i - 1).finExclue(), p.debut());
                }
                assertEquals(enCours && i == periodes.size() - 1, p.isEnCours());
                // une periode complete est finie ; la periode en cours contient le jour
                assertEquals(p.isEnCours(), p.finExclue().isAfter(jour));
                assertFalse(p.debut().isAfter(jour));
            }
            List<Ligne> lignes = new ArrayList<>();
            long[] ttc = new long[periodes.size()], tva = new long[periodes.size()], achat = new long[periodes.size()];
            int familles = 1 + r.nextInt(6);
            for (int n = r.nextInt(60); n > 0; n--) {
                LocalDate d = jour.minusDays(r.nextInt(1800));
                long t = r.nextInt(6) == 0 ? 0 : r.nextInt(5_000_000), v = t * r.nextInt(18) / 118,
                        a = r.nextInt(3_000_000);
                int f = r.nextInt(familles);
                lignes.add(new Ligne("id" + f, f == 0 ? null : "C" + f, "Famille " + f,
                        d.getYear() * 100 + d.getMonthValue(), t, v, a));
                for (int i = 0; i < periodes.size(); i++) {
                    if (!d.isBefore(periodes.get(i).debut()) && d.isBefore(periodes.get(i).finExclue())) {
                        ttc[i] += t;
                        tva[i] += v;
                        achat[i] += a;
                    }
                }
            }
            JSONObject o = ComparaisonPeriodes.construire(periodes, lignes);
            JSONObject totaux = o.getJSONObject("totaux");
            JSONArray data = o.getJSONArray("data");
            assertEquals(data.length(), o.getInt("total"));
            for (int i = 0; i < periodes.size(); i++) {
                assertEquals(ttc[i], totaux.getJSONArray("ttc").getLong(i));
                assertEquals(ttc[i] - tva[i], totaux.getJSONArray("ht").getLong(i));
                assertEquals(achat[i], totaux.getJSONArray("achat").getLong(i));
                assertEquals(ttc[i] - tva[i] - achat[i], totaux.getJSONArray("marge").getLong(i));
                for (String m : new String[] { "ttc", "ht", "achat", "marge" }) {
                    long somme = 0;
                    for (int l = 0; l < data.length(); l++) {
                        somme += data.getJSONObject(l).getJSONArray(m).getLong(i);
                    }
                    assertEquals(totaux.getJSONArray(m).getLong(i), somme, m);
                }
            }
        }
    }

    /** Avant : une famille vendue pour un montant HT nul levait une exception qui vidait tout l'ecran. */
    @Test
    void montantNulNeVidePasLEcran() {
        FamilleArticleStatDTO d = assertDoesNotThrow(
                () -> new FamilleArticleStatDTO("C", "L", 0, 500, 0, 0, "1", "VNO"));
        assertEquals(0, d.getPourcentageMage());
        assertEquals(-500, d.getMontantMarge());
        assertTrue(new FamilleArticleStatDTO("C", "L", 1000, 700, 0, 0, "1", "VNO").getPourcentageMage() == 30);
    }
}
