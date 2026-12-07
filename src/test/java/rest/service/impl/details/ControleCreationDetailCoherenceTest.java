package rest.service.impl.details;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Defaut n° 4 (Codex 06/12) : controles serveur de la creation individuelle d'un detail, sur 50 000 cas tires au hasard
 * (graine fixe). Regles : accepte si et seulement si l'emplacement est le principal (« 1 »), le prix de vente est de 1
 * a 10 000 000 F, le prix d'achat detail est present et positif ou nul, et, sans le droit P_UPDATE_PAF, egal a la
 * partie entiere du prix d'achat de la boite divise par la contenance. Ce prix impose verifie pafAttendu x c &le;
 * pafBoite &lt; (pafAttendu + 1) x c. Refuse : une cause en clair, toujours.
 */
class ControleCreationDetailCoherenceTest {

    private static final String[] EMPLACEMENTS = { "1", "1", "1", "2", "10", "", null };

    @Test
    void cinquanteMilleCas() {
        Random r = new Random(20261206L);
        int acceptes = 0, refuses = 0, refusPaf = 0, acceptesAvecDroit = 0;
        for (int i = 0; i < 50_000; i++) {
            String empl = EMPLACEMENTS[r.nextInt(EMPLACEMENTS.length)];
            int contenance = 2 + r.nextInt(r.nextBoolean() ? 20 : 4_999);
            Integer pafBoite = r.nextInt(30) == 0 ? (Integer) null
                    : Integer.valueOf(r.nextInt(r.nextBoolean() ? 5_000 : 2_000_000));
            int attenduPaf = ControleCreationDetail.pafAttendu(pafBoite, contenance);
            Integer paf;
            switch (r.nextInt(6)) {
            case 0:
                paf = null;
                break;
            case 1:
                paf = -1 - r.nextInt(10);
                break;
            case 2:
                paf = attenduPaf + 1 + r.nextInt(5);
                break;
            case 3:
                paf = Math.max(0, attenduPaf - 1 - r.nextInt(5));
                break;
            default:
                paf = attenduPaf;
            }
            Integer prix;
            switch (r.nextInt(8)) {
            case 0:
                prix = null;
                break;
            case 1:
                prix = r.nextBoolean() ? 0 : -r.nextInt(100);
                break;
            case 2:
                prix = CalculPrixDetail.PRIX_MAX + 1 + r.nextInt(1_000);
                break;
            case 3:
                prix = r.nextBoolean() ? 1 : CalculPrixDetail.PRIX_MAX;
                break;
            default:
                prix = 1 + r.nextInt(100_000);
            }
            boolean droit = r.nextBoolean();
            String refus = ControleCreationDetail.refus(empl, prix, paf, pafBoite, contenance, droit);
            String cas = "cas " + i + " : emplacement " + empl + ", prix " + prix + ", paf " + paf + ", paf boite "
                    + pafBoite + ", contenance " + contenance + ", droit " + droit;

            int base = pafBoite == null ? 0 : pafBoite;
            assertTrue((long) attenduPaf * contenance <= base && base < (long) (attenduPaf + 1) * contenance,
                    cas + " : prix d'achat impose " + attenduPaf + " n'est pas la partie entiere");
            boolean attendu = "1".equals(empl) && prix != null && prix >= 1 && prix <= CalculPrixDetail.PRIX_MAX
                    && paf != null && paf >= 0 && (droit || paf == attenduPaf);
            if (attendu) {
                assertNull(refus, cas);
                acceptes++;
                if (droit && paf != attenduPaf) {
                    acceptesAvecDroit++;
                }
            } else {
                assertNotNull(refus, cas);
                assertTrue(!refus.trim().isEmpty(), cas);
                refuses++;
                if (refus.startsWith("Prix d'achat du détail ") && refus.contains("refusé")) {
                    refusPaf++;
                    assertTrue(refus.contains(" il vaut " + attenduPaf + " "), cas + " : " + refus);
                }
                if (!"1".equals(empl)) {
                    assertTrue(refus.contains("emplacement principal"), cas + " : " + refus);
                }
            }
        }
        /* jeu varie : chaque famille de cas est representee */
        assertTrue(acceptes > 5_000 && refuses > 5_000 && refusPaf > 1_000 && acceptesAvecDroit > 1_000,
                acceptes + " / " + refuses + " / " + refusPaf + " / " + acceptesAvecDroit);
    }

    @Test
    void casDuCahier() {
        assertEquals(428, ControleCreationDetail.pafAttendu(3000, 7)); // 428,57 : partie entiere, l'arrondi donnerait
                                                                       // 429
        assertEquals(100, ControleCreationDetail.pafAttendu(1005, 10)); // exemple de Codex : 101 envoye est refuse
        assertNotNull(ControleCreationDetail.refus("1", 500, 101, 1005, 10, false));
        assertNull(ControleCreationDetail.refus("1", 500, 101, 1005, 10, true)); // avec le droit : modifiable, comme
                                                                                 // avant
        assertNull(ControleCreationDetail.refus("1", 500, 100, 1005, 10, false));
        assertNotNull(ControleCreationDetail.refus("2", 500, 100, 1005, 10, true)); // autre emplacement
        assertNotNull(ControleCreationDetail.refus("1", 0, 100, 1005, 10, true));
        assertNotNull(ControleCreationDetail.refus("1", 10_000_001, 100, 1005, 10, true));
        assertNull(ControleCreationDetail.refus("1", 10_000_000, 0, null, 10, false)); // boite sans prix d'achat : 0
    }
}
