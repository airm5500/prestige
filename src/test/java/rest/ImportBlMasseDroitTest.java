package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import rest.service.impl.ImportBlMasseService;

/**
 * Demande du 01/12 (lot B, decision 5) : l'import de BL en masse est reserve au droit P_IMPORT_BL_MASSE, de type
 * SYSTEME (seul le super administrateur l'accorde ou le retire : RoleServiceImpl.refusAttribution), pose a
 * l'installation sur les seuls profils super administrateur. Les deux routes verifient le droit cote serveur avant de
 * lire le fichier ; l'ecran n'affiche le bouton qu'avec lui. Le parcours (403, attribution par l'ecran des profils) est
 * rejoue par le test d'ecran src/test/e2e/import-bl/test-import-bl-masse-0112.js.
 */
class ImportBlMasseDroitTest {

    private static String lire(String chemin) throws IOException {
        return new String(Files.readAllBytes(Paths.get(chemin)), StandardCharsets.UTF_8);
    }

    private static String migration() throws IOException {
        try (Stream<Path> s = Files.list(Paths.get("src/main/resources/db/migration"))) {
            Path p = s.filter(x -> x.getFileName().toString().contains("numero_bl_import_commande")).findFirst()
                    .orElseThrow();
            return new String(Files.readAllBytes(p), StandardCharsets.UTF_8);
        }
    }

    @Test
    @DisplayName("Migration : droit de type SYSTEME, pose sur les seuls profils super administrateur")
    void migrationDuDroit() throws IOException {
        String sql = migration().replaceAll("--[^\n]*", "");
        assertEquals("P_IMPORT_BL_MASSE", ImportBlMasseService.PRIVILEGE);
        assertTrue(sql.contains("'P_IMPORT_BL_MASSE', 'SYSTEME', 'Import de BL en masse'"), "type SYSTEME");
        Matcher m = Pattern.compile("INSERT INTO t_role_privelege[\\s\\S]*?;").matcher(sql);
        int n = 0;
        while (m.find()) {
            n++;
            String insertion = m.group();
            assertTrue(insertion.contains("marque.str_NAME = 'P_PROFIL_SUPER_ADMIN'"),
                    "attribution par le droit du profil super administrateur : " + insertion);
            assertFalse(
                    insertion.contains("P_PROFIL_ADMIN'") || insertion.contains("P_PROFIL_PHARMACIEN")
                            || insertion.matches("(?s).*str_NAME\\s+LIKE.*"),
                    "ni administrateur ni pharmacien, ni par le nom");
        }
        assertEquals(1, n, "une seule attribution");
        assertTrue(sql.contains("ADD COLUMN IF NOT EXISTS str_REF_BL_IMPORT VARCHAR(20)"));
    }

    @Test
    @DisplayName("Les deux routes refusent sans le droit, avant de lire le fichier")
    void routesProtegees() throws IOException {
        String src = lire("src/main/java/rest/CommandeRessource.java");
        for (String route : new String[] { "import-bl/analyse", "import-bl/creation" }) {
            int i = src.indexOf("@Path(\"" + route + "\")");
            assertTrue(i > 0, route);
            int corps = src.indexOf('{', i);
            int lecture = src.indexOf("importBl(", corps);
            String debut = src.substring(corps, lecture);
            assertTrue(debut.contains("Droits.refus(servletRequest") && debut.contains("ImportBlMasseService.PRIVILEGE")
                    && debut.contains("return refus;"), route + " : droit verifie d'abord");
        }
        String ecran = lire("src/main/webapp/general/app/view/commandemanagement/order/OrderManager.js");
        int b = ecran.indexOf("text: 'IMPORTER DES BL'");
        assertTrue(b > 0 && ecran.substring(b, ecran.indexOf("handler", b)).contains("hidden: true"),
                "bouton cache par defaut, montre par import-bl/autorisation");
    }

    @Test
    @DisplayName("Le type SYSTEME n'est accorde que par le super administrateur (mecanisme existant reutilise)")
    void mecanismeSysteme() throws IOException {
        String roles = lire("src/main/java/rest/service/impl/RoleServiceImpl.java");
        int i = roles.indexOf("private String refusAttribution(");
        String corps = roles.substring(i, roles.indexOf("\n    }", i));
        assertTrue(
                corps.contains("estSuperAdmin(user)") && corps.contains("PARAMETER_CUSTOMER")
                        && corps.contains("PARAMETER_ADMIN")
                        && corps.contains("ne peut être accordé que par le super administrateur"),
                "seuls CUSTOMER et ADMIN s'accordent sans etre super administrateur");
        assertTrue(roles.contains("Attribuer tous les privilèges est réservé au super administrateur."),
                "« Tout sélectionner » reserve au super administrateur");
    }
}
