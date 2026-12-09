package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Demande du 09/12, point 1 : le compte expediteur (cles email et password) est cherche dans tous les
 * dicisms.properties ou l'officine a pu le poser, quel que soit le mode de lancement de Payara (session ou service
 * Windows).
 * <p>
 * Regles : le premier candidat, dans l'ordre (fichier lu au demarrage, Documents du profil de Payara, dossier de
 * configuration, Documents des autres profils du plus recent au plus ancien), qui porte les DEUX cles non vides
 * l'emporte ; le serveur SMTP vient du meme fichier ; rien sinon ; jamais le mot de passe dans toString.
 */
class ExpediteurMailCoherenceTest {

    @TempDir
    Path tmp;

    private static Path ecrire(Path f, String contenu) throws IOException {
        Files.createDirectories(f.getParent());
        Files.write(f, contenu.getBytes(StandardCharsets.ISO_8859_1));
        return f;
    }

    @Test
    void modeSession_clesDansLeDossierDeConfiguration_trouvees() throws IOException {
        Path home = tmp.resolve("Users/pharma");
        Path lu = ecrire(home.resolve("Documents/dicisms.properties"), "application.mode=serveur\nemail=\npassword=\n");
        Path config = tmp.resolve("prestige/config");
        ecrire(config.resolve("dicisms.properties"),
                "email=expediteur@exemple.invalid\npassword=essai\nsmtphost=127.0.0.1\n");
        ExpediteurMail e = ExpediteurMail.trouver(ExpediteurMail.candidats(lu, home, config, tmp.resolve("Users")));
        assertNotNull(e);
        assertEquals("expediteur@exemple.invalid", e.getEmail());
        assertEquals("127.0.0.1", e.getSmtpHost());
        assertNull(e.getProtocol());
        assertEquals(config.resolve("dicisms.properties").toAbsolutePath().normalize(), e.getFichier());
    }

    @Test
    void modeService_clesDansDocumentsDUnProfil_trouvees() throws IOException {
        Path systeme = tmp.resolve("Windows/systemprofile");
        Files.createDirectories(systeme);
        Path config = tmp.resolve("prestige/config");
        Path lu = ecrire(config.resolve("dicisms.properties"), "email=\npassword=\n");
        Path users = tmp.resolve("Users");
        ecrire(users.resolve("ancien/Documents/dicisms.properties"), "application.mode=client\nemail=\n");
        ecrire(users.resolve("pharma/Documents/dicisms.properties"), "email=pharma@exemple.invalid\npassword=b\n");
        ExpediteurMail e = ExpediteurMail.trouver(
                ExpediteurMail.prioritaires(lu, ExpediteurMail.historique(systeme), config),
                ExpediteurMail.profils(users));
        assertNotNull(e);
        assertEquals("pharma@exemple.invalid", e.getEmail());
    }

    /** Retour de Codex n° 2 : deux profils, deux comptes differents : aucun n'est choisi au hasard de la date. */
    @Test
    void profilsAvecComptesDifferents_aucunChoisi_etSignales() throws IOException {
        Path systeme = tmp.resolve("Windows/systemprofile");
        Path config = tmp.resolve("prestige/config");
        Path lu = ecrire(config.resolve("dicisms.properties"), "email=\npassword=\n");
        Path users = tmp.resolve("Users");
        Path a = ecrire(users.resolve("ancien/Documents/dicisms.properties"),
                "email=ancien@exemple.invalid\npassword=a\n");
        Path b = ecrire(users.resolve("pharma/Documents/dicisms.properties"),
                "email=pharma@exemple.invalid\npassword=b\n");
        Files.setLastModifiedTime(a, FileTime.fromMillis(3_000_000L));
        Files.setLastModifiedTime(b, FileTime.fromMillis(2_000_000L));
        List<Path> prioritaires = ExpediteurMail.prioritaires(lu, lu.getParent().resolve("x/dicisms.properties"),
                config);
        assertNull(ExpediteurMail.trouver(prioritaires, ExpediteurMail.profils(users)));
        assertEquals(2, ExpediteurMail.comptesAmbigus(ExpediteurMail.profils(users)).size());
    }

    /** Le meme compte dans deux profils n'est pas ambigu : le plus recent. */
    @Test
    void memeCompteDansDeuxProfils_lePlusRecent() throws IOException {
        Path users = tmp.resolve("Users");
        Path a = ecrire(users.resolve("a/Documents/dicisms.properties"),
                "email=Pharma@exemple.invalid\npassword=ancien\n");
        Path b = ecrire(users.resolve("b/Documents/dicisms.properties"),
                "email=pharma@exemple.invalid\npassword=nouveau\n");
        Files.setLastModifiedTime(a, FileTime.fromMillis(1_000_000L));
        Files.setLastModifiedTime(b, FileTime.fromMillis(2_000_000L));
        ExpediteurMail e = ExpediteurMail.trouver(new ArrayList<>(), ExpediteurMail.profils(users));
        assertEquals("nouveau", e.getPassword());
        assertTrue(ExpediteurMail.comptesAmbigus(ExpediteurMail.profils(users)).isEmpty());
    }

    /** Un fichier prioritaire complet : les profils ne sont pas lus du tout. */
    @Test
    void fichierPrioritaireComplet_profilsIgnores() throws IOException {
        Path lu = ecrire(tmp.resolve("lu/dicisms.properties"), "email=lu@exemple.invalid\npassword=x\n");
        Path users = tmp.resolve("Users");
        ecrire(users.resolve("a/Documents/dicisms.properties"), "email=a@exemple.invalid\npassword=a\n");
        ecrire(users.resolve("b/Documents/dicisms.properties"), "email=b@exemple.invalid\npassword=b\n");
        List<Path> l = new ArrayList<>();
        l.add(lu);
        assertEquals("lu@exemple.invalid", ExpediteurMail.trouver(l, ExpediteurMail.profils(users)).getEmail());
    }

    /** Serveur SMTP absent du fichier retenu : valeurs par defaut, jamais celles d'un autre fichier. */
    @Test
    void smtpAbsentDuFichier_valeursParDefaut() throws IOException {
        Path f = ecrire(tmp.resolve("x/dicisms.properties"), "email=e@exemple.invalid\npassword=p\nprotocol=smtp\n");
        List<Path> l = new ArrayList<>();
        l.add(f);
        ExpediteurMail e = ExpediteurMail.trouver(l);
        assertEquals("smtp.gmail.com", e.smtpHostOuDefaut());
        assertEquals("smtp", e.protocolOuDefaut());
        Path g = ecrire(tmp.resolve("y/dicisms.properties"),
                "email=e@exemple.invalid\npassword=p\nsmtphost=relais.invalid\n");
        l.set(0, g);
        e = ExpediteurMail.trouver(l);
        assertEquals("relais.invalid", e.smtpHostOuDefaut());
        assertEquals("smtps", e.protocolOuDefaut());
    }

    /** Hors Windows, l'emplacement historique est ~/Home (comme AppParameters), pas ~/Documents. */
    @Test
    void horsWindows_emplacementHistorique_Home() {
        String os = System.getProperty("os.name");
        try {
            System.setProperty("os.name", "Linux");
            assertEquals(tmp.resolve("Home").resolve("dicisms.properties").toAbsolutePath().normalize(),
                    ExpediteurMail.historique(tmp));
            System.setProperty("os.name", "Windows 11");
            assertEquals(tmp.resolve("Documents").resolve("dicisms.properties").toAbsolutePath().normalize(),
                    ExpediteurMail.historique(tmp));
        } finally {
            System.setProperty("os.name", os);
        }
    }

    @Test
    void fichierLuAuDemarrage_garde_la_priorite() throws IOException {
        Path home = tmp.resolve("Users/pharma");
        Path lu = ecrire(home.resolve("Documents/dicisms.properties"), "email=lu@exemple.invalid\npassword=x\n");
        Path config = tmp.resolve("prestige/config");
        ecrire(config.resolve("dicisms.properties"), "email=config@exemple.invalid\npassword=y\n");
        assertEquals("lu@exemple.invalid",
                ExpediteurMail.trouver(ExpediteurMail.candidats(lu, home, config, tmp.resolve("Users"))).getEmail());
    }

    @Test
    void uneSeuleCle_ou_valeursBlanches_ou_rien_neComptePas() throws IOException {
        Path config = tmp.resolve("prestige/config");
        Path a = ecrire(tmp.resolve("a/dicisms.properties"), "email=seul@exemple.invalid\n");
        Path b = ecrire(tmp.resolve("b/dicisms.properties"), "password=seul\n");
        Path c = ecrire(tmp.resolve("c/dicisms.properties"), "email=   \npassword=   \n");
        List<Path> l = new ArrayList<>();
        l.add(a);
        l.add(b);
        l.add(c);
        l.add(tmp.resolve("absent/dicisms.properties"));
        l.add(config.resolve("dicisms.properties"));
        assertNull(ExpediteurMail.trouver(l));
        assertNull(ExpediteurMail.trouver(null));
    }

    @Test
    void motDePasse_jamais_dans_toString() throws IOException {
        Path f = ecrire(tmp.resolve("x/dicisms.properties"), "email=e@exemple.invalid\npassword=SECRET-ESSAI\n");
        List<Path> l = new ArrayList<>();
        l.add(f);
        ExpediteurMail e = ExpediteurMail.trouver(l);
        assertFalse(e.toString().contains("SECRET-ESSAI"));
        assertFalse(e.toString().contains("e@exemple.invalid"));
    }

    @Test
    void candidats_sansDoublon_dansLOrdre() {
        Path home = tmp.resolve("Users/pharma");
        Path lu = home.resolve("Documents/dicisms.properties");
        List<Path> c = ExpediteurMail.candidats(lu, home, tmp.resolve("prestige/config"), null);
        assertEquals(2, c.size());
        assertEquals(lu.toAbsolutePath().normalize(), c.get(0));
    }

    /**
     * 3000 postes tires au hasard (graine fixe) : jusqu'a 6 fichiers, chacun absent, sans cle, avec une seule cle, avec
     * des cles blanches ou avec les deux. Oracle tenu a part : indice du premier fichier « complet » dans l'ordre.
     */
    @Test
    void coherence_premierFichierComplet_surTroisMilleTirages() throws IOException {
        Random r = new Random(20261209L);
        for (int t = 0; t < 3000; t++) {
            Path dossier = Files.createDirectories(tmp.resolve("t" + t));
            int n = 1 + r.nextInt(6);
            List<Path> l = new ArrayList<>();
            int attendu = -1;
            for (int i = 0; i < n; i++) {
                Path f = dossier.resolve("f" + i + "/dicisms.properties");
                int genre = r.nextInt(6); // 0 absent, 1 vide, 2 email seul, 3 password seul, 4 blancs, 5 complet
                String email = "u" + t + "-" + i + "@exemple.invalid";
                switch (genre) {
                case 0:
                    break;
                case 1:
                    ecrire(f, "application.mode=client\n");
                    break;
                case 2:
                    ecrire(f, "email=" + email + "\npassword=\n");
                    break;
                case 3:
                    ecrire(f, "email=\npassword=p" + i + "\n");
                    break;
                case 4:
                    ecrire(f, "email=  \npassword=\t\n");
                    break;
                default:
                    ecrire(f, (r.nextBoolean() ? "  email = " : "email=") + email + "\npassword=p" + i
                            + (r.nextBoolean() ? "\nsmtphost=h" + i : "") + "\n");
                    if (attendu < 0) {
                        attendu = i;
                    }
                }
                l.add(f);
            }
            ExpediteurMail e = ExpediteurMail.trouver(l);
            if (attendu < 0) {
                assertNull(e, "tirage " + t);
            } else {
                assertNotNull(e, "tirage " + t);
                assertEquals("u" + t + "-" + attendu + "@exemple.invalid", e.getEmail(), "tirage " + t);
                assertEquals("p" + attendu, e.getPassword(), "tirage " + t);
                assertEquals(l.get(attendu), e.getFichier(), "tirage " + t);
                assertTrue(e.getSmtpHost() == null || e.getSmtpHost().equals("h" + attendu), "tirage " + t);
            }
        }
    }
}
