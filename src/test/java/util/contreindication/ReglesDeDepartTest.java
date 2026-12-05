package util.contreindication;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * Liste de depart des contre-indications (migration V8.2.8) confrontee a des libelles reels du rayon. Dans les
 * libelles, « GEL » veut dire gelule (« AMOXICILLINE AFRICURE 500MG GEL B/20 ») : il ne doit jamais exclure un produit.
 */
public class ReglesDeDepartTest {

    private static Map<String, ContreIndications.Regle> regles() throws Exception {
        String sql = new String(
                Files.readAllBytes(Paths.get("src/main/resources/db/migration/V8.2.8__contre_indications_vente.sql")),
                StandardCharsets.UTF_8);
        /* chaque regle : 'id' (alias facultatif), 'terrain', 'cible', exclure ('...' ou NULL), 'libelle', gravite */
        Pattern p = Pattern
                .compile("SELECT '(CI_[A-Z_]+)'(?: id)?, '([A-Z_]+)'(?: terrain)?,\\s*'([^']*)'(?: cible)?,\\s*"
                        + "(NULL|'[^']*')(?: exclure)?,\\s*'((?:[^']|'')*)'(?: libelle)?, (\\d)");
        Matcher m = p.matcher(sql);
        Map<String, ContreIndications.Regle> out = new HashMap<>();
        while (m.find()) {
            String ex = "NULL".equals(m.group(4)) ? null : m.group(4).substring(1, m.group(4).length() - 1);
            out.put(m.group(1), new ContreIndications.Regle(m.group(1), m.group(2), m.group(2), "MOT", m.group(3), ex,
                    m.group(5), Integer.parseInt(m.group(6)), "", "", true, true));
        }
        return out;
    }

    private static boolean vise(ContreIndications.Regle r, String nom) {
        return ContreIndications.vise(r, new ContreIndications.Produit("P", nom, null));
    }

    @Test
    public void huitReglesLues() throws Exception {
        Map<String, ContreIndications.Regle> r = regles();
        assertEquals(8, r.size(), r.keySet().toString());
        assertEquals(3, r.get("CI_AINS_ULCERE").gravite);
        assertEquals(2, r.get("CI_AINS_ANTICOAGULANT").gravite);
        assertEquals(1, r.get("CI_CORTICOIDE_DIABETE").gravite);
        assertEquals(3, r.get("CI_PENICILLINE_ALLERGIE").gravite);
    }

    @Test
    public void libellesReels() throws Exception {
        Map<String, ContreIndications.Regle> r = regles();
        ContreIndications.Regle ains = r.get("CI_AINS_ULCERE");
        assertTrue(vise(ains, "IBUPROFENE BIOG 400MG CPR PELL B/20"));
        assertTrue(vise(ains, "IBUPROFENE 400MG GEL B/30")); // gelule
        assertTrue(vise(ains, "ADVILCAPS 400MG CAPS MOLLE B/14"));
        assertTrue(vise(ains, "NUROFENFLASH 200MG CP B/12"));
        assertTrue(vise(ains, "IBUPROFENE GH 100MG/5ML SUSP BUV/200ML"));
        assertFalse(vise(ains, "VOLTARENE EMULGEL 1% TUBE 50G"));
        assertFalse(vise(ains, "DICLOFENAC GEL DERM 1% T/50G"));
        assertFalse(vise(ains, "DOLIPRANE 1000MG CPR B/8"));
        assertTrue(vise(r.get("CI_PENICILLINE_ALLERGIE"), "AMOXICILLINE AFRICURE 500MG GEL B/20"));
        assertTrue(vise(r.get("CI_PENICILLINE_ALLERGIE"), "AUGMENTIN 500MG/62,5MG CPR PELL B/16"));
        assertTrue(vise(r.get("CI_CORTICOIDE_DIABETE"), "CELESTENE 0,05% SOL BUV GTTE F/30ML"));
        assertFalse(vise(r.get("CI_CORTICOIDE_DIABETE"), "CELESTENE CREME 0,05% T/30G"));
        assertTrue(vise(r.get("CI_SULFAMIDES_ALLERGIE"), "BACTRIM ADULTE CPR B/20"));
        assertTrue(vise(r.get("CI_AINS_ALLERGIE_AINS"), "KARDEGIC 75MG PDR SACH B/30"));
        assertTrue(vise(r.get("CI_AINS_ALLERGIE_AINS"), "VOLTARENE EMULGEL 1% TUBE 50G")); // allergie : toutes formes
    }
}
