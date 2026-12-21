package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.FusionSuggestions.Source;

/**
 * Plan du 20/12/2026, point 2 : statut de la cible d'une fusion et texte de la bulle (i), verifies par leurs regles sur
 * des milliers de fusions tirees au hasard (graine fixe), et sur les exemples exacts de la demande.
 */
public class FusionSuggestionsCoherenceTest {

    private static final String[][] STATUTS = { { "cloturee", "" }, { "commandee", "" }, { "commandee", "CSV" },
            { "commandee", "PHARMAML" }, { "commandee", "MANUEL" }, { "enable", "" }, { "auto", "" }, { "pending", "" },
            { "is_Process", "" } };

    private static Source s(String ref, String statut, String mode) {
        return new Source(ref, statut, mode);
    }

    @Test
    public void exemplesDeLaDemande() {
        assertEquals("suggestion R1 et R2 fusionné et clôturé",
                FusionSuggestions.bulle(Arrays.asList(s("R1", "cloturee", null), s("R2", "cloturee", null))));
        assertEquals("suggestion R1 et R2 commandé et fusionné",
                FusionSuggestions.bulle(Arrays.asList(s("R1", "commandee", null), s("R2", "commandee", ""))));
        assertEquals("suggestion R1 et R2 commandé.csv et fusionné",
                FusionSuggestions.bulle(Arrays.asList(s("R1", "commandee", "CSV"), s("R2", "commandee", "CSV"))));
        assertEquals("suggestion R1, R2 et R3 commandé.pharmaml et fusionné",
                FusionSuggestions.bulle(Arrays.asList(s("R1", "commandee", "PHARMAML"),
                        s("R2", "commandee", "PHARMAML"), s("R3", "commandee", "PHARMAML"))));
        assertEquals("suggestion R1 (clôturé), R2 (commandé.csv) et R3 (manuel) fusionné", FusionSuggestions.bulle(
                Arrays.asList(s("R1", "cloturee", null), s("R2", "commandee", "CSV"), s("R3", "is_Process", null))));
        /* ancien statut « commandee » (enable) : commande sans mode */
        assertEquals("suggestion R1 et R2 commandé et fusionné",
                FusionSuggestions.bulle(Arrays.asList(s("R1", "enable", null), s("R2", "commandee", null))));
        assertEquals("cloturee", FusionSuggestions
                .statutResultat(Arrays.asList(s("R1", "cloturee", null), s("R2", "commandee", "CSV"))));
        assertEquals("is_Process",
                FusionSuggestions.statutResultat(Arrays.asList(s("R1", "auto", null), s("R2", "commandee", "CSV"))));
        assertEquals("is_Process",
                FusionSuggestions.statutResultat(Arrays.asList(s("R1", "cloturee", null), s("R2", "pending", null))));
        assertEquals("Fusionnée dans R1 — était commandé.csv (le 20/12/2026 10:00)",
                FusionSuggestions.bulleSource("R1", "commandee", "CSV", "20/12/2026 10:00"));
    }

    /** Decision du 21/12 : texte du garde-fou, exemples exacts. */
    @Test
    public void gardeFouExemples() {
        assertEquals("", FusionSuggestions.gardeFou(null));
        assertEquals("", FusionSuggestions.gardeFou(""));
        String un = FusionSuggestions.ajouterDejaCommandee("", "18/12/2026", "CSV");
        assertEquals("Contient des lignes déjà commandées le 18/12/2026 (CSV) — cliquer encore pour commander",
                FusionSuggestions.gardeFou(un));
        String deux = FusionSuggestions.ajouterDejaCommandee(un, "19/12/2026", "PHARMAML");
        assertEquals("Contient des lignes déjà commandées le 18/12/2026 (CSV) et le 19/12/2026 (PharmaML)"
                + " — cliquer encore pour commander", FusionSuggestions.gardeFou(deux));
        String trois = FusionSuggestions.ajouterDejaCommandee(deux, "20/12/2026", "manuel");
        assertEquals(
                "Contient des lignes déjà commandées le 18/12/2026 (CSV), le 19/12/2026 (PharmaML) et le 20/12/2026"
                        + " (manuel) — cliquer encore pour commander",
                FusionSuggestions.gardeFou(trois));
        /* meme commande deux fois (heritage) : une seule mention */
        assertEquals(deux, FusionSuggestions.ajouterDejaCommandee(deux, "18/12/2026", "csv"));
        assertEquals(trois, FusionSuggestions.reunirDejaCommandee(deux, trois));
        /* ancien statut « enable » : ni date ni mode */
        assertEquals("Contient des lignes déjà commandées — cliquer encore pour commander",
                FusionSuggestions.gardeFou(FusionSuggestions.ajouterDejaCommandee(null, "", "")));
        assertEquals("Contient des lignes déjà commandées (CSV) — cliquer encore pour commander",
                FusionSuggestions.gardeFou(FusionSuggestions.ajouterDejaCommandee(null, null, "CSV")));
    }

    /**
     * Decision du 21/12 : regles du garde-fou sur des milliers de cas (graine fixe). Chaque commande ajoutee est citee
     * une fois et une seule, dans l'ordre d'arrivee ; reunir deux garde-fous = les ajouter un a un ; le texte est vide
     * si et seulement si rien n'a ete ajoute.
     */
    @Test
    public void gardeFouSurDesMilliersDeCas() {
        Random r = new Random(21122026L);
        String[] modes = { "CSV", "PHARMAML", "MANUEL", "" };
        String[] libelles = { "CSV", "PharmaML", "manuel", "" };
        for (int cas = 0; cas < 5000; cas++) {
            String stocke = null;
            List<String> attendues = new ArrayList<>();
            int n = r.nextInt(6);
            for (int i = 0; i < n; i++) {
                int m = r.nextInt(modes.length);
                String date = r.nextInt(5) == 0 ? "" : String.format("%02d/12/2026", 1 + r.nextInt(4));
                stocke = FusionSuggestions.ajouterDejaCommandee(stocke, date,
                        r.nextBoolean() ? modes[m] : modes[m].toLowerCase());
                String t = (date.isEmpty() ? "" : "le " + date)
                        + (libelles[m].isEmpty() ? "" : (date.isEmpty() ? "" : " ") + "(" + libelles[m] + ")");
                if (!t.isEmpty() && !attendues.contains(t)) {
                    attendues.add(t);
                }
            }
            String texte = FusionSuggestions.gardeFou(stocke);
            assertEquals(n == 0, texte.isEmpty(), "vide si et seulement si aucune commande, cas " + cas);
            if (n > 0) {
                assertTrue(texte.startsWith("Contient des lignes déjà commandées"), texte);
                assertTrue(texte.endsWith(" — cliquer encore pour commander"), texte);
                String attendu = "Contient des lignes déjà commandées"
                        + (attendues.isEmpty() ? "" : " " + FusionSuggestions.joindre(attendues))
                        + " — cliquer encore pour commander";
                assertEquals(attendu, texte, "cas " + cas);
                /* reunir avec soi-meme ne change rien ; reunir avec vide non plus */
                assertEquals(stocke, FusionSuggestions.reunirDejaCommandee(stocke, stocke));
                assertEquals(stocke, FusionSuggestions.reunirDejaCommandee(stocke, ""));
                assertEquals(stocke, FusionSuggestions.reunirDejaCommandee("", stocke));
            }
        }
    }

    @Test
    public void reglesSurDesMilliersDeFusions() {
        Random r = new Random(20122026L);
        for (int cas = 0; cas < 20000; cas++) {
            int n = 2 + r.nextInt(5);
            /* un tiers des cas : un seul statut pour toutes les sources (forme courte de la bulle) */
            boolean homogene = r.nextInt(3) == 0;
            String[] commun = STATUTS[r.nextInt(STATUTS.length)];
            List<Source> sources = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                String[] st = homogene ? commun : STATUTS[r.nextInt(STATUTS.length)];
                sources.add(s("SR-" + cas + "-" + i, st[0], st[1]));
            }
            boolean toutesFigees = sources.stream().allMatch(x -> !FusionSuggestions.modifiable(x.statut));
            String resultat = FusionSuggestions.statutResultat(sources);
            /* regle 1 : cloturee si et seulement si aucune source n'est modifiable */
            assertEquals(toutesFigees ? "cloturee" : "is_Process", resultat, "cas " + cas);
            String b = FusionSuggestions.bulle(sources);
            assertTrue(b.startsWith("suggestion "), b);
            /* regle 2 : chaque reference une fois, dans l'ordre de la fusion */
            int pos = 0;
            for (Source x : sources) {
                int i = b.indexOf(x.ref + (b.indexOf(x.ref + " (") >= 0 ? " (" : ""), pos);
                assertTrue(i >= pos, "ordre des references : " + b);
                pos = i + x.ref.length();
                assertEquals(b.indexOf(x.ref + " "), b.lastIndexOf(x.ref + " "), "reference en double : " + b);
            }
            /* regle 3 : « A, B et C » : n - 2 virgules entre les references, un seul « et » avant la derniere */
            String refs = b.substring("suggestion ".length(),
                    b.lastIndexOf(sources.get(n - 1).ref) + sources.get(n - 1).ref.length());
            assertEquals(n - 2, refs.chars().filter(c -> c == ',').count(), b);
            assertEquals(1, refs.split(" et ", -1).length - 1, b);
            /* regle 4 : provenance de chaque source ; forme courte seulement si toutes ont le meme libelle */
            String l0 = FusionSuggestions.libelle(sources.get(0).statut, sources.get(0).mode);
            boolean memes = sources.stream().allMatch(x -> FusionSuggestions.libelle(x.statut, x.mode).equals(l0));
            if (memes) {
                assertTrue(b.endsWith("clôturé".equals(l0) ? " fusionné et clôturé" : " " + l0 + " et fusionné"), b);
                assertFalse(b.contains(" ("), b);
            } else {
                assertTrue(b.endsWith(") fusionné"), b);
                for (Source x : sources) {
                    assertTrue(b.contains(x.ref + " (" + FusionSuggestions.libelle(x.statut, x.mode) + ")"), b);
                }
            }
            /* regle 5 : mode de commande en minuscules derriere « commandé. », « commandé » seul sans mode */
            for (Source x : sources) {
                String l = FusionSuggestions.libelle(x.statut, x.mode);
                if (FusionSuggestions.commandee(x.statut)) {
                    assertEquals(x.mode.isEmpty() ? "commandé" : "commandé." + x.mode.toLowerCase(), l);
                }
            }
            /* regle 6 : la provenance relue par la liste redonne exactement la meme bulle */
            assertEquals(b, FusionSuggestions.bulle(FusionSuggestions.decoder(FusionSuggestions.encoder(sources))));
        }
    }

    /** Relecture Codex du 21/12 (8.7) : attentes ecrites a la main, sans reutiliser la logique testee. */
    @Test
    public void tableIndependanteDesAttentes() {
        String[][] cas = {
                { "commandee:MANUEL", "commandee:MANUEL", "cloturee",
                        "suggestion R1 et R2 commandé.manuel et fusionné" },
                { "commandee:PHARMAML", "commandee:PHARMAML", "cloturee",
                        "suggestion R1 et R2 commandé.pharmaml et fusionné" },
                { "commandee:CSV", "commandee:MANUEL", "cloturee",
                        "suggestion R1 (commandé.csv) et R2 (commandé.manuel) fusionné" },
                { "auto:", "cloturee:", "is_Process", "suggestion R1 (auto) et R2 (clôturé) fusionné" },
                { "is_Process:", "is_Process:", "is_Process", "suggestion R1 et R2 manuel et fusionné" },
                { "pending:", "commandee:CSV", "is_Process", "suggestion R1 (en cours) et R2 (commandé.csv) fusionné" },
                { "enable:", "cloturee:", "cloturee", "suggestion R1 (commandé) et R2 (clôturé) fusionné" } };
        for (String[] c : cas) {
            String[] a = c[0].split(":", -1), b = c[1].split(":", -1);
            List<Source> l = Arrays.asList(s("R1", a[0], a[1]), s("R2", b[0], b[1]));
            assertEquals(c[2], FusionSuggestions.statutResultat(l), c[0] + " + " + c[1]);
            assertEquals(c[3], FusionSuggestions.bulle(l), c[0] + " + " + c[1]);
        }
        /* provenance incomplete (mode absent) : relue sans decalage */
        List<Source> l = FusionSuggestions
                .decoder("R1" + FusionSuggestions.SEP_CHAMP + "cloturee" + FusionSuggestions.SEP_SOURCE + "R2"
                        + FusionSuggestions.SEP_CHAMP + "commandee" + FusionSuggestions.SEP_CHAMP + "CSV");
        assertEquals("suggestion R1 (clôturé) et R2 (commandé.csv) fusionné", FusionSuggestions.bulle(l));
    }

    @Test
    public void casLimites() {
        assertEquals("", FusionSuggestions.bulle(new ArrayList<>()));
        assertEquals("is_Process", FusionSuggestions.statutResultat(new ArrayList<>()));
        assertTrue(FusionSuggestions.decoder(null).isEmpty());
        assertTrue(FusionSuggestions.decoder("").isEmpty());
        assertFalse(FusionSuggestions.modifiable("fusionnee"));
        assertTrue(FusionSuggestions.modifiable("auto"));
        assertTrue(FusionSuggestions.modifiable("pending"));
        assertTrue(FusionSuggestions.modifiable("is_Process"));
        assertFalse(FusionSuggestions.modifiable("enable"));
    }
}
