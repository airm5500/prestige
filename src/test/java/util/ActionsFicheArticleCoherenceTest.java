package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;

/**
 * Demande du 02/12 (bouton « Historique » de la fiche article) : la liste des actions de ligne connue du serveur
 * (validation de l'enregistrement du reglage) est celle de l'ecran (FA_ORDRE_DEFAUT, FA_ACTIONS de FamilleManager.js),
 * avec le meme nombre d'icones par defaut. Sinon, le serveur refuse l'enregistrement (« code inconnu »).
 */
class ActionsFicheArticleCoherenceTest {

    private static final String JS = "src/main/webapp/general/app/view/configmanagement/famille/FamilleManager.js";

    @Test
    void lesActionsDuServeurSontCellesDeLEcran() throws Exception {
        String js = new String(Files.readAllBytes(Paths.get(JS)), StandardCharsets.UTF_8);
        Matcher m = Pattern.compile("var FA_ORDRE_DEFAUT = \\[([^\\]]*)\\]").matcher(js);
        assertTrue(m.find(), "FA_ORDRE_DEFAUT");
        List<String> ecran = new ArrayList<>();
        Matcher c = Pattern.compile("'([A-Z_]+)'").matcher(m.group(1));
        while (c.find()) {
            ecran.add(c.group(1));
        }
        assertEquals(Arrays.asList(Constant.FICHE_ARTICLE_ACTIONS_DEFAUT.split(",")), ecran, "ordre par defaut");
        Matcher nb = Pattern.compile("var FA_NB_ICONES_DEFAUT = (\\d+);").matcher(js);
        assertTrue(nb.find(), "FA_NB_ICONES_DEFAUT");
        assertEquals(Constant.FICHE_ARTICLE_NB_ICONES_DEFAUT, Integer.parseInt(nb.group(1)), "nombre d'icones");
        for (String code : ecran) {
            assertTrue(js.contains("    " + code + ": {"), "action " + code + " decrite dans FA_ACTIONS");
        }
    }
}
