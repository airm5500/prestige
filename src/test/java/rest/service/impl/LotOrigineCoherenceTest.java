package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 15 : filtre « origine » de la liste des lots (BL / saisie manuelle fiche article).
 * <ul>
 * <li>le service ne filtre que sur BL ou MANUEL, en majuscules ou non, espaces compris ; tout le reste = aucun filtre
 * (la liste d'avant, sans regression) ;</li>
 * <li>sur des milliers de lots tires au hasard (graine fixe), les deux origines ne se recouvrent jamais et ne perdent
 * aucun lot de BL ni aucun lot manuel ;</li>
 * <li>le modele PDF filtre et la JSP appliquent exactement les memes conditions que l'ecran.</li>
 * </ul>
 */
class LotOrigineCoherenceTest {

    private static final String BL = "AND COALESCE(TRIM(l.str_REF_LIVRAISON), '') <> '' ";
    private static final String MANUEL = "AND COALESCE(TRIM(l.str_REF_LIVRAISON), '') = '' "
            + "AND COALESCE(TRIM(l.str_REF_ORDER), '') = '' ";

    @Test
    void clauseSelonOrigine() {
        assertEquals(BL, LotServiceImpl.clauseOrigine("BL"));
        assertEquals(BL, LotServiceImpl.clauseOrigine(" bl "));
        assertEquals(MANUEL, LotServiceImpl.clauseOrigine("MANUEL"));
        assertEquals(MANUEL, LotServiceImpl.clauseOrigine("manuel"));
        for (String aucun : new String[] { null, "", "  ", "TOUS", "BLX", "' OR 1=1 --" }) {
            assertEquals("", LotServiceImpl.clauseOrigine(aucun), "aucun filtre pour " + aucun);
        }
    }

    /** Semantique SQL de COALESCE(TRIM(x), '') <> '' : MariaDB ne retire que les espaces. */
    private static boolean renseigne(String x) {
        return x != null && !x.replaceAll("^ +| +$", "").isEmpty();
    }

    private static boolean retenu(String clause, String refBl, String refCmde) {
        if (clause.isEmpty()) {
            return true;
        }
        if (clause.equals(BL)) {
            return renseigne(refBl);
        }
        return !renseigne(refBl) && !renseigne(refCmde);
    }

    @Test
    void originesDisjointesEtCompletesSurDesMilliersDeLots() {
        Random r = new Random(20261129L);
        String[] refs = { null, "", " ", "   ", "BL-1", " BL 2 ", "0", "CMD-9" };
        int tous = 0, bl = 0, manuel = 0, autres = 0;
        for (int i = 0; i < 20000; i++) {
            String refBl = refs[r.nextInt(refs.length)];
            String refCmde = refs[r.nextInt(refs.length)];
            boolean b = retenu(LotServiceImpl.clauseOrigine("BL"), refBl, refCmde);
            boolean m = retenu(LotServiceImpl.clauseOrigine("MANUEL"), refBl, refCmde);
            assertTrue(retenu(LotServiceImpl.clauseOrigine(""), refBl, refCmde), "Tous garde chaque lot");
            assertTrue(!(b && m), "un lot n'est jamais a la fois BL et manuel : " + refBl + " / " + refCmde);
            if (renseigne(refBl)) {
                assertTrue(b, "tout lot portant un BL est dans le filtre BL : " + refBl);
            }
            if (!renseigne(refBl) && !renseigne(refCmde)) {
                assertTrue(m, "tout lot sans BL ni commande est dans le filtre manuel");
            }
            tous++;
            bl += b ? 1 : 0;
            manuel += m ? 1 : 0;
            autres += (!b && !m) ? 1 : 0;
        }
        assertEquals(tous, bl + manuel + autres, "Tous = BL + manuel + commande sans BL");
        assertTrue(bl > 0 && manuel > 0 && autres > 0, "jeu varie : " + bl + "/" + manuel + "/" + autres);
    }

    @Test
    void pdfEtJspAppliquentLesMemesConditions() throws Exception {
        String jrxml = new String(Files.readAllBytes(Paths.get("src/main/resources/reports/rp_ListLots_origine.jrxml")),
                StandardCharsets.UTF_8).replaceAll("\\s+", " ");
        assertTrue(jrxml.contains("name=\"rp_ListLots_origine\""));
        assertTrue(jrxml.contains("COALESCE($P{P_ORIGINE}, '') = ''"), "sans origine : aucun filtre");
        assertTrue(jrxml.contains("$P{P_ORIGINE} = 'BL' AND COALESCE(TRIM(`t_lot`.`str_REF_LIVRAISON`), '') <> ''"));
        assertTrue(jrxml.contains("$P{P_ORIGINE} = 'MANUEL' AND COALESCE(TRIM(`t_lot`.`str_REF_LIVRAISON`), '') = ''"
                + " AND COALESCE(TRIM(`t_lot`.`str_REF_ORDER`), '') = ''"));
        String jsp = new String(
                Files.readAllBytes(Paths.get("src/main/webapp/webservices/commandemanagement/lots/ws_lot_pdf.jsp")),
                StandardCharsets.UTF_8);
        assertTrue(jsp.contains("\"rp_ListLots_origine\""), "la JSP utilise le modele filtre");
        assertTrue(jsp.contains("OreportManager.BuildReport(parameters, Ojconnexion);"),
                "sans filtre, l'edition d'avant est conservee");
        String refs = new String(Files.readAllBytes(Paths.get("src/main/resources/reports/etats-references.txt")),
                StandardCharsets.UTF_8);
        assertTrue(refs.contains("\nrp_ListLots_origine"), "modele declare a la sonde des etats");
    }
}
