package rest.service.fne;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TUser;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.Supplier;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import rest.service.exception.FneExeception;
import util.AppParameters;

/**
 * Service des comptes FNE sur une base simulee : cle devenue illisible (base restauree, cle de chiffrement changee).
 * Regle principale : une cle illisible bloque l'envoi, elle ne fait jamais partir une piece sur l'autre compte ni avec
 * la cle du fichier. Les reglages du fichier sont factices : le vrai dicisms.properties n'est pas lu.
 */
public class ComptesFneIllisibleTest {

    private static final String FICHIER = "https://fichier.test/ws/external/invoices/sign";
    private static final String PROD = "https://prod.test/ws/external/invoices/sign";
    private static final String TEST = "https://essai.test/ws/external/invoices/sign";

    @TempDir
    Path dossier;
    private Object instanceAvant;
    private final BaseSimulee base = new BaseSimulee();
    private final ComptesFneService service = new ComptesFneService();
    private final TUser user = new TUser();

    @BeforeEach
    public void preparer() throws Exception {
        Field f = instance();
        instanceAvant = f.get(null);
        String home = System.getProperty("user.home");
        System.setProperty("user.home", dossier.toString());
        try {
            f.set(null, null);
            AppParameters p = AppParameters.getInstance();
            p.fneUrl = FICHIER;
            p.fnePkey = "CLE-FICHIER";
            p.fnepointOfSale = "PDV-FICHIER";
        } finally {
            System.setProperty("user.home", home);
        }
        Field em = ComptesFneService.class.getDeclaredField("em");
        em.setAccessible(true);
        em.set(service, base.em());
        user.setLgUSERID("1");
        user.setStrLOGIN("essai");
    }

    @AfterEach
    public void remettre() throws Exception {
        instance().set(null, instanceAvant);
    }

    private static Field instance() throws Exception {
        Field f = AppParameters.class.getDeclaredField("instance");
        f.setAccessible(true);
        return f;
    }

    /** Comme le conteneur : une FneExeception annule la transaction. */
    private <T> T transaction(Supplier<T> s) {
        BaseSimulee.Etat avant = base.etat.copie();
        try {
            return s.get();
        } catch (FneExeception e) {
            base.etat = avant;
            throw e;
        }
    }

    private void regler(ModeFne m, String url, String cle) {
        transaction(() -> service.enregistrer(m, url, "PDV", cle, user));
    }

    private void basculer(ModeFne vers) {
        transaction(() -> service.basculer(service.mode(), vers, user));
    }

    private String refus(Runnable r) {
        return assertThrows(FneExeception.class, r::run).getMessage();
    }

    private void casser(ModeFne m) {
        base.etat.comptes.get(m.name())[2] = "v1:" + java.util.Base64.getEncoder().encodeToString(new byte[40]);
    }

    @Test
    public void enTestUneCleIllisibleBloqueEtNePartJamaisEnProduction() {
        regler(ModeFne.PRODUCTION, PROD, "CLE-PROD");
        regler(ModeFne.TEST, TEST, "CLE-TEST");
        basculer(ModeFne.TEST);
        assertEquals("Bearer CLE-TEST", service.actif(ModeFne.TEST).autorisation());
        casser(ModeFne.TEST);
        for (ModeFne attendu : new ModeFne[] { ModeFne.TEST, null }) {
            assertTrue(refus(() -> service.actif(attendu)).contains("compte FNE Test est illisible"));
        }
        assertTrue(refus(() -> service.actif(ModeFne.PRODUCTION)).contains("Rien n'a été envoyé"));
        assertEquals(ModeFne.TEST, service.mode());
        // sans nouvelle cle : refuse ; avec : repare
        assertTrue(refus(() -> regler(ModeFne.TEST, TEST, "")).contains("illisible"));
        regler(ModeFne.TEST, TEST, "CLE-TEST-2");
        assertEquals("Bearer CLE-TEST-2", service.actif(ModeFne.TEST).autorisation());
        assertEquals(TEST, service.actif(ModeFne.TEST).getUrl());
    }

    @Test
    public void enProductionUneCleIllisibleNeReprendPasSeuleCelleDuFichier() {
        regler(ModeFne.PRODUCTION, PROD, "CLE-PROD");
        casser(ModeFne.PRODUCTION);
        assertTrue(refus(() -> service.actif(ModeFne.PRODUCTION)).contains("compte FNE Production est illisible"));
        assertTrue(refus(() -> regler(ModeFne.PRODUCTION, PROD, "")).contains("illisible"));
        assertTrue(refus(() -> regler(ModeFne.PRODUCTION, TEST, "")).contains("illisible"));
    }

    @Test
    public void retourAuFichierAvecUneCleIllisible() {
        for (String adresse : new String[] { "", FICHIER }) {
            regler(ModeFne.PRODUCTION, PROD, "CLE-PROD");
            casser(ModeFne.PRODUCTION);
            regler(ModeFne.PRODUCTION, adresse, "");
            assertNull(base.etat.comptes.get("PRODUCTION")[0]);
            assertNull(base.etat.comptes.get("PRODUCTION")[2]);
            assertEquals(FICHIER, service.actif(ModeFne.PRODUCTION).getUrl());
            assertEquals("Bearer CLE-FICHIER", service.actif(ModeFne.PRODUCTION).autorisation());
        }
    }

    @Test
    public void sansCleProductionLisibleLeTestNePeutPasEtreVerifie() {
        regler(ModeFne.PRODUCTION, PROD, "CLE-PROD");
        regler(ModeFne.TEST, TEST, "CLE-PROD");
        assertTrue(refus(() -> basculer(ModeFne.TEST)).contains("même clé"));
        casser(ModeFne.PRODUCTION);
        // la cle de Test est celle de Production, mais plus rien ne permet de le voir : la bascule est refusee
        assertTrue(refus(() -> basculer(ModeFne.TEST)).contains("Production est illisible"));
        assertEquals(ModeFne.PRODUCTION, service.mode());
        regler(ModeFne.TEST, TEST, "CLE-TEST");
        basculerApresReparation();
        // les deux cles perdues en mode Test : le retour en Production reste possible, puis tout se repare
        casser(ModeFne.PRODUCTION);
        casser(ModeFne.TEST);
        basculer(ModeFne.PRODUCTION);
        regler(ModeFne.TEST, TEST, "CLE-TEST");
        basculerApresReparation();
    }

    private void basculerApresReparation() {
        regler(ModeFne.PRODUCTION, PROD, "CLE-PROD");
        basculer(ModeFne.TEST);
        assertEquals("Bearer CLE-TEST", service.actif(ModeFne.TEST).autorisation());
    }

    @Test
    public void enTestActifProductionIllisibleBloqueEnregistrementEtEnvoi() {
        regler(ModeFne.PRODUCTION, PROD, "CLE-PROD");
        regler(ModeFne.TEST, TEST, "CLE-TEST");
        basculer(ModeFne.TEST);
        casser(ModeFne.PRODUCTION);
        assertTrue(refus(() -> transaction(() -> service.enregistrer(ModeFne.TEST, TEST, "AUTRE-PDV", "", user)))
                .contains("Production est illisible"));
        assertEquals("PDV", base.etat.comptes.get("TEST")[1]);
        assertTrue(refus(() -> service.actif(ModeFne.TEST)).contains("Rien n'a été envoyé"));
        regler(ModeFne.PRODUCTION, PROD, "CLE-PROD-2");
        assertEquals("Bearer CLE-TEST", service.actif(ModeFne.TEST).autorisation());
    }

    /** Fichier du serveur modifie, puis Prestige redemarre, pendant que l'officine est en Test. */
    @Test
    public void fichierDevenuLeCompteDeTestBloqueLEnvoi() {
        regler(ModeFne.TEST, TEST, "CLE-TEST");
        basculer(ModeFne.TEST);
        AppParameters.getInstance().fnePkey = "CLE-TEST";
        assertTrue(refus(() -> service.actif(ModeFne.TEST)).contains("même clé"));
    }

    @Test
    public void uneCleNeSuitPasUnChangementDuFichier() {
        // cle saisie pour l'adresse du fichier
        regler(ModeFne.PRODUCTION, FICHIER, "CLE-SAISIE");
        AppParameters.getInstance().fneUrl = PROD;
        CompteFne c = service.actif(ModeFne.PRODUCTION);
        assertTrue(CompteFne.memeServeur(FICHIER, c.getUrl()), c.getUrl());
        assertEquals("Bearer CLE-SAISIE", c.autorisation());
        // enregistrer de nouveau sans rien changer garde la cle
        AppParameters.getInstance().fneUrl = FICHIER;
        regler(ModeFne.PRODUCTION, FICHIER, "");
        assertEquals("Bearer CLE-SAISIE", service.actif(ModeFne.PRODUCTION).autorisation());
        // l'inverse : adresse saisie sur le serveur du fichier avec la cle du fichier, puis fichier change de serveur
        regler(ModeFne.PRODUCTION, "", "");
        regler(ModeFne.PRODUCTION, "https://fichier.test/autre/external/invoices/sign", "");
        assertEquals("Bearer CLE-FICHIER", service.actif(ModeFne.PRODUCTION).autorisation());
        AppParameters.getInstance().fneUrl = PROD;
        assertTrue(refus(() -> service.actif(ModeFne.PRODUCTION)).contains("incomplet"));
    }

    /** Suites d'actions au hasard : la piece part toujours avec une cle saisie pour ce compte et pour ce serveur. */
    @Test
    public void jamaisUneCleSurLeMauvaisCompteNiLeMauvaisServeur() {
        Random r = new Random(22122026L);
        String[] prod = { PROD, FICHIER, "https://prod.test:443/b/external/invoices/sign", "" };
        String[] test = { TEST, "https://essai2.test/external/invoices/sign", "" };
        Map<String, String> serveurs = new HashMap<>();
        serveurs.put("CLE-FICHIER", FICHIER);
        int envois = 0, blocages = 0, casses = 0, bascules = 0;
        for (int i = 0; i < 8000; i++) {
            try {
                int action = r.nextInt(10);
                if (action < 3) {
                    String u = prod[r.nextInt(prod.length)], k = r.nextInt(3) == 0 ? "" : "P" + i;
                    regler(ModeFne.PRODUCTION, u, k);
                    serveurs.put(k, u.isEmpty() ? FICHIER : u);
                } else if (action < 6) {
                    String u = test[r.nextInt(test.length)], k = r.nextInt(3) == 0 ? "" : "T" + i;
                    regler(ModeFne.TEST, u, k);
                    serveurs.put(k, u);
                } else if (action < 9) {
                    basculer(r.nextBoolean() ? ModeFne.TEST : ModeFne.PRODUCTION);
                    bascules++;
                } else {
                    ModeFne m = r.nextBoolean() ? ModeFne.TEST : ModeFne.PRODUCTION;
                    if (base.etat.comptes.containsKey(m.name()) && base.etat.comptes.get(m.name())[2] != null) {
                        casser(m);
                        casses++;
                    }
                }
            } catch (FneExeception e) {
                blocages++;
            }
            ModeFne mode = service.mode();
            CompteFne c;
            try {
                c = service.actif(mode);
            } catch (FneExeception e) {
                continue;
            }
            envois++;
            String cle = c.autorisation().substring("Bearer ".length());
            assertEquals(mode, c.getMode());
            assertEquals(mode == ModeFne.TEST, cle.startsWith("T"), mode + " avec " + cle);
            assertTrue(CompteFne.memeServeur(serveurs.get(cle), c.getUrl()), cle + " vers " + c.getUrl());
        }
        assertTrue(envois > 1500 && blocages > 500 && casses > 200 && bascules > 500,
                envois + "/" + blocages + "/" + casses + "/" + bascules);
        for (String l : base.etat.journal) {
            assertFalse(l.matches(".*\\b[PT]\\d+\\b.*") || l.contains("CLE-"), l);
        }
    }

    /** Tables fne_* en memoire, lues et ecrites par les requetes du service ; toute autre requete echoue. */
    private static final class BaseSimulee {

        static final class Etat {
            String mode = "PRODUCTION";
            Map<String, Object[]> comptes = new HashMap<>();
            List<String> journal = new ArrayList<>();
            String cle;

            Etat copie() {
                Etat e = new Etat();
                e.mode = mode;
                comptes.forEach((k, v) -> e.comptes.put(k, v.clone()));
                e.journal.addAll(journal);
                e.cle = cle;
                return e;
            }
        }

        Etat etat = new Etat();

        EntityManager em() {
            return (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                    new Class<?>[] { EntityManager.class }, (p, m, a) -> {
                        if ("createNativeQuery".equals(m.getName())) {
                            return requete((String) a[0]);
                        }
                        throw new UnsupportedOperationException(m.getName());
                    });
        }

        private Query requete(String sql) {
            Map<Integer, Object> v = new HashMap<>();
            return (Query) Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] { Query.class },
                    (p, m, a) -> {
                        switch (m.getName()) {
                        case "setParameter":
                            v.put((Integer) a[0], a[1]);
                            return p;
                        case "getResultList":
                            return lire(sql, v);
                        case "executeUpdate":
                            ecrire(sql, v);
                            return 1;
                        default:
                            throw new UnsupportedOperationException(m.getName());
                        }
                    });
        }

        private List<Object> lire(String sql, Map<Integer, Object> v) {
            List<Object> l = new ArrayList<>();
            if (sql.startsWith("SELECT mode FROM fne_mode")) {
                l.add(etat.mode);
            } else if (sql.startsWith("SELECT mode, depuis, par FROM fne_mode")) {
                l.add(new Object[] { etat.mode, null, null });
            } else if (sql.startsWith("SELECT url, point_de_vente, cle_chiffree FROM fne_compte")) {
                Object[] c = etat.comptes.get(v.get(1));
                if (c != null) {
                    l.add(c.clone());
                }
            } else if (sql.startsWith("SELECT cle FROM extranet_cle")) {
                if (etat.cle != null) {
                    l.add(etat.cle);
                }
            } else if (!sql.contains("FROM fne_journal")) {
                throw new UnsupportedOperationException(sql);
            }
            return l;
        }

        private void ecrire(String sql, Map<Integer, Object> v) {
            if (sql.startsWith("INSERT INTO fne_compte")) {
                Object[] c = etat.comptes.computeIfAbsent((String) v.get(1), k -> new Object[3]);
                c[0] = v.get(2);
                c[1] = v.get(3);
            } else if (sql.startsWith("UPDATE fne_compte SET cle_chiffree = NULL")) {
                etat.comptes.get(v.get(1))[2] = null;
            } else if (sql.startsWith("UPDATE fne_compte SET cle_chiffree = ?2")) {
                etat.comptes.get(v.get(1))[2] = v.get(2);
            } else if (sql.startsWith("INSERT INTO fne_mode")) {
                etat.mode = (String) v.get(1);
            } else if (sql.startsWith("INSERT INTO fne_journal")) {
                etat.journal.add(v.get(6) + "|" + v.get(7) + "|" + v.get(8));
            } else if (sql.startsWith("INSERT IGNORE INTO extranet_cle")) {
                etat.cle = (String) v.get(1);
            } else {
                throw new UnsupportedOperationException(sql);
            }
        }
    }
}
