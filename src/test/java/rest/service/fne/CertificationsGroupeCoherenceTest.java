package rest.service.fne;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import javax.persistence.EntityManager;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Nombre de factures certifiees d'un groupe : 0 <= nombre <= factures du groupe, somme des groupes = total. */
public class CertificationsGroupeCoherenceTest {

    @Test
    public void chaqueFactureCompteUneFoisDansSonGroupeEtDansSonMode() {
        Random r = new Random(22122026L);
        int partiels = 0, complets = 0, vides = 0;
        for (int cas = 0; cas < 5000; cas++) {
            Map<Integer, String> factures = new HashMap<>();
            Set<String> reelles = new HashSet<>();
            Map<String, PiecesFneTest.Etat> tests = new HashMap<>();
            int id = 1, totalReel = 0, totalTest = 0, sommeReel = 0, sommeTest = 0, attenduTest = 0;
            for (int g = 0; g < 1 + r.nextInt(4); g++) {
                Collection<Integer> ids = new ArrayList<>();
                int n = r.nextInt(6), reel = 0, test = 0, taux = r.nextInt(3);
                for (int i = 0; i < n; i++, id++) {
                    ids.add(id);
                    factures.put(id, "F" + id);
                    if (taux == 2 || taux == 1 && r.nextBoolean()) {
                        reelles.add("F" + id);
                        reel++;
                    }
                    int t = r.nextInt(3);
                    if (t > 0) {
                        PiecesFneTest.Etat e = new PiecesFneTest.Etat();
                        e.date = new Date();
                        e.avoirDate = t == 2 ? new Date() : null;
                        tests.put("F" + id, e);
                        test += t == 1 ? 1 : 0;
                    }
                }
                JSONObject j = new JSONObject();
                CertificationsGroupe.compter(j, ids, factures, reelles, tests);
                assertEquals(reel, j.getInt("NB_CERTIFIEES"));
                assertEquals(test, j.getInt("NB_CERTIFIEES_TEST"));
                assertTrue(j.getInt("NB_CERTIFIEES") <= n && j.getInt("NB_CERTIFIEES_TEST") <= n);
                sommeReel += j.getInt("NB_CERTIFIEES");
                sommeTest += j.getInt("NB_CERTIFIEES_TEST");
                attenduTest += test;
                vides += reel == 0 ? 1 : 0;
                complets += n > 0 && reel == n ? 1 : 0;
                partiels += reel > 0 && reel < n ? 1 : 0;
            }
            totalReel = reelles.size();
            totalTest = (int) tests.values().stream().filter(PiecesFneTest.Etat::enCours).count();
            assertEquals(totalReel, sommeReel);
            assertEquals(totalTest, sommeTest);
            assertEquals(attenduTest, totalTest);
        }
        assertTrue(partiels > 1000 && complets > 1000 && vides > 1000, partiels + "/" + complets + "/" + vides);
    }

    /** Base indisponible : la liste s'affiche quand meme, avec des nombres a zero. */
    @Test
    public void uneErreurDeLaBaseNeCassePasLaListe() {
        EntityManager em = (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] { EntityManager.class }, (p, m, a) -> {
                    throw new IllegalStateException("base indisponible");
                });
        JSONArray l = new JSONArray(List.of(new JSONObject().put("ids", "1_2"), new JSONObject().put("ids", "")));
        CertificationsGroupe.completer(em, l);
        for (int i = 0; i < 2; i++) {
            assertEquals(0, l.getJSONObject(i).getInt("NB_CERTIFIEES"));
            assertEquals(0, l.getJSONObject(i).getInt("NB_CERTIFIEES_TEST"));
        }
    }
}
