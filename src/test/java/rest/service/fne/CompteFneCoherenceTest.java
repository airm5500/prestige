package rest.service.fne;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/** Choix du compte FNE selon le mode (demande du 22/12) : milliers de cas, graine fixe. */
public class CompteFneCoherenceTest {

    private static final int CAS = 20000;

    private static String valeur(Random r, String prefixe) {
        int n = r.nextInt(4);
        return n == 0 ? null : n == 1 ? (r.nextBoolean() ? "" : "  ") : prefixe + r.nextInt(5);
    }

    private static String net(String v) {
        return v == null || v.trim().isEmpty() ? null : v.trim();
    }

    private static CompteFne compte(ModeFne m, String[] v) {
        return new CompteFne(m, v[0], v[1], v[2]);
    }

    private static String[] tirer(Random r, String p) {
        return new String[] { valeur(r, "https://" + p + "/external/invoices/sign"), valeur(r, "CLE" + p),
                valeur(r, "PDV" + p) };
    }

    @Test
    public void leModeChoisitLeCompteEtRienNePasseDeLUnALAutre() {
        Random r = new Random(22122026L);
        int complets = 0;
        for (int i = 0; i < CAS; i++) {
            String[] f = tirer(r, "fichier"), p = tirer(r, "prod"), t = tirer(r, "test");
            CompteFne fichier = compte(ModeFne.PRODUCTION, f);
            CompteFne prod = CompteFne.resoudre(ModeFne.PRODUCTION, compte(ModeFne.PRODUCTION, p), fichier);
            CompteFne test = CompteFne.resoudre(ModeFne.TEST, compte(ModeFne.TEST, t), fichier);

            // Production : la saisie, a defaut le fichier
            assertEquals(net(p[0]) != null ? net(p[0]) : net(f[0]), prod.getUrl());
            // une adresse saisie sur un autre serveur ne recoit jamais la cle du fichier
            assertEquals("Bearer " + (net(p[1]) != null ? net(p[1]) : net(p[0]) == null ? net(f[1]) : null),
                    prod.autorisation());
            assertEquals(net(p[2]) != null ? net(p[2]) : net(f[2]), prod.getPointDeVente());
            // Test : seulement sa saisie
            assertEquals(net(t[0]), test.getUrl());
            assertEquals("Bearer " + net(t[1]), test.autorisation());
            assertEquals(net(t[2]), test.getPointDeVente());
            assertTrue(test.estTest());
            assertFalse(prod.estTest());

            int absents = (net(t[0]) == null ? 1 : 0) + (net(t[1]) == null ? 1 : 0) + (net(t[2]) == null ? 1 : 0);
            assertEquals(absents, test.manquants().size());
            complets += absents == 0 ? 1 : 0;
            // les comptes tires ont des cles differentes : jamais confondus
            assertFalse(test.memeCompte(prod));
            // la cle n'apparait jamais dans le texte de l'objet
            assertFalse(prod.toString().contains("CLE") || test.toString().contains("CLE"));
        }
        assertTrue(complets > 1000, "jeu d'essai trop pauvre");
    }

    @Test
    public void sansSaisieLaProductionResteCelleDuFichier() {
        CompteFne fichier = new CompteFne(ModeFne.PRODUCTION, "http://x/ws/external/invoices/sign", "K", "PV");
        CompteFne p = CompteFne.resoudre(ModeFne.PRODUCTION, new CompteFne(ModeFne.PRODUCTION, null, null, null),
                fichier);
        assertEquals("http://x/ws/external/invoices/sign", p.getUrl());
        assertEquals("Bearer K", p.autorisation());
        assertEquals("PV", p.getPointDeVente());
        assertTrue(p.manquants().isEmpty());
    }

    @Test
    public void lAvoirPartSurLaMemeAdresseQueSaFacture() {
        for (String fin : new String[] { "", "/" }) {
            CompteFne c = new CompteFne(ModeFne.TEST, "http://x/ws/external/invoices/sign" + fin, "K", "P");
            assertEquals("http://x/ws/external/invoices/ID1/refund", c.adresseAvoir("ID1"));
        }
    }

    @Test
    public void memeCleVeutDireMemeCompte() {
        CompteFne a = new CompteFne(ModeFne.PRODUCTION, "http://x/external/invoices/sign", "K", "P");
        assertTrue(new CompteFne(ModeFne.TEST, "http://X/external/invoices/sign/", "K", "Q").memeCompte(a));
        assertFalse(new CompteFne(ModeFne.TEST, "http://x/external/invoices/sign", "L", "P").memeCompte(a));
        // meme destination ecrite autrement
        assertTrue(new CompteFne(ModeFne.TEST, "http://x:80/external/invoices/sign", "K", "P").memeCompte(a));
        assertFalse(new CompteFne(ModeFne.TEST, null, null, null).memeCompte(a));
    }

    @Test
    public void adressesAccepteesEtRefusees() {
        for (String bonne : new String[] { null, "", " ", "http://127.0.0.1:9/ws/external/invoices/sign",
                "https://fne.exemple.ci/ws/external/invoices/sign/" }) {
            assertNull(CompteFne.refusAdresse(bonne), bonne);
        }
        for (String mauvaise : new String[] { "fne.exemple.ci", "ftp://x/external/invoices/sign", "http://x/",
                "http://u:p@x/external/invoices/sign", "http://x/external/invoices/sign?cle=1", "http:// x/external",
                "file:///external/invoices/sign" }) {
            assertNotNull(CompteFne.refusAdresse(mauvaise), mauvaise);
        }
    }

    @Test
    public void modeJamaisDevine() {
        assertEquals(ModeFne.TEST, ModeFne.lire("TEST"));
        assertEquals(ModeFne.PRODUCTION, ModeFne.lire("PRODUCTION"));
        for (String s : new String[] { null, "", "test", "Test ", "PROD" }) {
            assertNull(ModeFne.lire(s));
        }
    }

    @Test
    public void laCleDuBlocCompanyNEstJamaisGardee() {
        String brut = "{\"reference\":\"R1\",\"company\":{\"apiKey\":\"SECRET\"},\"invoice\":{\"id\":\"I1\","
                + "\"company\":{\"apiKey\":\"SECRET\"},\"items\":[{\"id\":\"L1\",\"quantity\":3,"
                + "\"company\":{\"k\":\"SECRET\"}}]}}";
        String net = FneServiceImpl.sansSecret(brut);
        assertFalse(net.contains("SECRET"));
        assertTrue(net.contains("\"L1\"") && net.contains("\"R1\"") && net.contains("\"I1\""));
        assertEquals("{}", FneServiceImpl.sansSecret("<html>SECRET</html>"));
    }

    @Test
    public void laCleResteLieeASonServeur() {
        String a = "https://fne.exemple/ws/external/invoices/sign";
        assertTrue(CompteFne.memeServeur(a, "https://FNE.exemple/autre/external/invoices/sign"));
        for (String autre : new String[] { "https://autre.exemple/ws/external/invoices/sign",
                "http://fne.exemple/ws/external/invoices/sign", "https://fne.exemple:8443/ws/external/invoices/sign",
                "https://fne.exemple.autre.net/ws/external/invoices/sign", "", null, "pas une adresse" }) {
            assertFalse(CompteFne.memeServeur(a, autre), String.valueOf(autre));
        }
    }

    /**
     * Suites d'enregistrements au hasard, sans jamais ressaisir la cle : elle ne sert que sur son serveur d'origine.
     */
    @Test
    public void laCleNeChangeJamaisDeServeur() {
        Random r = new Random(22122026L);
        String[] adresses = { null, "https://a.ci/ws/external/invoices/sign",
                "https://a.ci:443/b/external/invoices/sign", "https://b.ci/external/invoices/sign",
                "http://a.ci/external/invoices/sign" };
        int gardees = 0, retirees = 0, refusees = 0;
        for (int i = 0; i < CAS; i++) {
            String origine = adresses[1 + r.nextInt(4)], url = origine;
            boolean cle = true;
            for (int k = 0; k < 6; k++) {
                String apres = adresses[r.nextInt(adresses.length)];
                CompteFne.SortCle s = CompteFne.sortCle(cle, cle, url, apres, false);
                if (s == CompteFne.SortCle.REFUSER) {
                    refusees++;
                    continue;
                }
                cle = cle && s == CompteFne.SortCle.GARDER;
                url = apres;
                gardees += cle ? 1 : 0;
                retirees += cle ? 0 : 1;
                assertTrue(!cle || CompteFne.memeServeur(origine, url), origine + " -> " + url);
            }
        }
        assertTrue(gardees > 1000 && retirees > 1000 && refusees > 1000);
        // retour au fichier : la cle saisie part, celle du fichier reste, meme sur le meme serveur
        assertEquals(CompteFne.SortCle.RETIRER, CompteFne.sortCle(true, true, adresses[2], adresses[1], true));
        assertEquals(CompteFne.SortCle.GARDER, CompteFne.sortCle(true, false, adresses[1], adresses[1], true));
        // cle saisie avant toute adresse : demandee de nouveau
        assertEquals(CompteFne.SortCle.REFUSER, CompteFne.sortCle(true, true, null, adresses[1], false));
    }

    @Test
    public void laCleEstMasqueeDansUnMessageDistant() {
        CompteFne c = new CompteFne(ModeFne.TEST, null, "CLE-1", null);
        assertEquals("refus de *** (***)", c.masquer("refus de CLE-1 (CLE-1)"));
        assertEquals("refus", new CompteFne(ModeFne.TEST, null, null, null).masquer("refus"));
    }

    @Test
    public void mentionDeTest() {
        assertEquals("", PiecesFneTest.texteMention(null));
        PiecesFneTest.Etat e = new PiecesFneTest.Etat();
        e.reference = "T1";
        assertEquals("*** TEST FNE - SANS VALEUR FISCALE (T1) ***", PiecesFneTest.texteMention(e));
        e.avoirDate = new java.util.Date();
        e.avoirReference = "A1";
        assertEquals("*** TEST FNE - SANS VALEUR FISCALE (T1, avoir A1) ***", PiecesFneTest.texteMention(e));
    }
}
