package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 09/12 (produits sous seuil non suggeres, point 4) : l'etat de commande de la fiche (t_famille.int_ORERSTATUS) est
 * calcule par proc_indicateur_sugges. La procedure est ecrite deux fois : dans la migration V8.4.2 (qui l'utilise pour
 * le rattrapage) et dans la migration repetable R__ (qui la garde a jour). Les deux textes doivent etre identiques,
 * sinon le rattrapage et les declencheurs appliqueraient des regles differentes.
 */
class EtatCommandeFicheSqlTest {

    private static final String DOSSIER = "src/main/resources/db/migration/";

    private static String procedure(String fichier) throws Exception {
        String sql = new String(Files.readAllBytes(Paths.get(DOSSIER + fichier)), StandardCharsets.UTF_8);
        int debut = sql.indexOf("CREATE OR REPLACE PROCEDURE proc_indicateur_sugges");
        assertTrue(debut >= 0, "procedure absente de " + fichier);
        int fin = sql.indexOf("END @@", debut);
        assertTrue(fin > debut, "fin de procedure absente de " + fichier);
        return sql.substring(debut, fin).replace("\r\n", "\n").trim();
    }

    @Test
    @DisplayName("la procedure de V8.4.2 et celle de R__ sont identiques")
    void memeProcedure() throws Exception {
        assertEquals(procedure("R__proc_indicateur_sugges.sql"), procedure("V8.4.2__etat_commande_fiche.sql"));
    }

    @Test
    @DisplayName("une entree en stock en cours compte des 1 article (et non plus au-dela de 1)")
    void entreeStockDesUn() throws Exception {
        String p = procedure("R__proc_indicateur_sugges.sql");
        assertTrue(p.contains("'ENTREE_STOCK'"), p);
        assertTrue(!p.contains("> 1"), "seuil « > 1 » encore present : " + p);
    }

    @Test
    @DisplayName("les suppressions de lignes recalculent l'etat (declencheurs AFTER DELETE)")
    void declencheursSuppression() throws Exception {
        String sql = new String(Files.readAllBytes(Paths.get(DOSSIER + "V8.4.2__etat_commande_fiche.sql")),
                StandardCharsets.UTF_8);
        assertTrue(sql.contains("AFTER DELETE ON t_order_detail"));
        assertTrue(sql.contains("AFTER DELETE ON t_suggestion_order_details"));
        assertTrue(sql.contains("AFTER UPDATE ON t_order "));
        assertTrue(sql.contains("AFTER UPDATE ON t_suggestion_order "));
    }
}
