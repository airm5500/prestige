package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Demande du 01/12 (lot B) : enchainement de la creation des BL coches. 2 000 tirages (graine fixe) : BL coches ou non,
 * deja importes (relance), echecs au hasard, numeros coches absents du fichier, casse et espaces differents.
 * <p>
 * Regles : seuls les BL coches sont crees, chacun une fois, dans l'ordre du fichier ; un BL en echec n'empeche pas les
 * suivants ; le bilan a une ligne par BL coche (importe + ignore + en echec = coches) ; une relance du meme fichier ne
 * cree rien de plus.
 */
class CreationBlEnMasseCoherenceTest {

    private static final long GRAINE = 20261201L;

    @Test
    @DisplayName("Echec partiel et relance (2 000 tirages, graine fixe)")
    void hasard() throws IOException {
        Random r = new Random(GRAINE);
        int echecsVus = 0;
        int ignoresVus = 0;
        for (int essai = 0; essai < 2000; essai++) {
            int nb = 1 + r.nextInt(40);
            StringBuilder f = new StringBuilder();
            List<String> numeros = new ArrayList<>();
            for (int i = 0; i < nb; i++) {
                numeros.add("R4" + (1000 + i));
            }
            int lignes = nb + r.nextInt(3 * nb);
            for (int i = 0; i < lignes; i++) {
                String n = i < nb ? numeros.get(i) : numeros.get(r.nextInt(nb));
                f.append(i + 1).append(";P;").append(1000000 + r.nextInt(50)).append(";100.0;150.0;0.0;")
                        .append(1 + r.nextInt(5)).append(";0;").append(n).append(";\n");
            }
            DecoupageBl.Resultat fichier = DecoupageBl.decouper(new StringReader(f.toString()), "DPCI");
            assertTrue(fichier.estValide());
            List<String> coches = new ArrayList<>();
            for (String n : numeros) {
                if (r.nextInt(4) != 0) {
                    coches.add(r.nextBoolean() ? n : " " + n.toLowerCase() + " ");
                }
            }
            if (r.nextInt(5) == 0) {
                coches.add("R9999999"); // absent du fichier
            }
            Set<String> base = new HashSet<>(); // numeros deja importes
            Set<String> enEchec = new HashSet<>();
            for (String n : numeros) {
                if (r.nextInt(6) == 0) {
                    enEchec.add(n);
                }
            }
            List<String> appels = new ArrayList<>();
            JSONObject b1 = CreationBlEnMasse.creer(fichier, coches, bl -> {
                appels.add(bl.getNumero());
                if (base.contains(bl.getNumero())) {
                    return new JSONObject().put("resultat", CreationBlEnMasse.IGNORE).put("raison", "Déjà importé");
                }
                if (enEchec.contains(bl.getNumero())) {
                    throw new IllegalStateException("panne au BL " + bl.getNumero());
                }
                base.add(bl.getNumero());
                return new JSONObject().put("resultat", CreationBlEnMasse.IMPORTE).put("orderId", "C" + bl.getNumero());
            });
            Set<String> cochesRanges = new HashSet<>();
            coches.forEach(c -> cochesRanges.add(NumeroBlImport.ranger(c)));
            // seuls les coches presents dans le fichier sont crees, une fois, dans l'ordre du fichier
            List<String> attendus = new ArrayList<>();
            for (DecoupageBl.Bl bl : fichier.getBls()) {
                if (cochesRanges.contains(bl.getNumero())) {
                    attendus.add(bl.getNumero());
                }
            }
            assertEquals(attendus, appels);
            int importes = b1.getInt("importes");
            int ignores = b1.getInt("ignores");
            int echecs = b1.getInt("echecs");
            assertEquals(cochesRanges.size(), importes + ignores + echecs, "une ligne de bilan par BL coche");
            assertEquals(cochesRanges.size(), b1.getJSONArray("bilan").length());
            Map<String, String> parNumero = new HashMap<>();
            for (Object o : b1.getJSONArray("bilan")) {
                JSONObject x = (JSONObject) o;
                parNumero.put(x.getString("numero"), x.getString("resultat"));
                if (CreationBlEnMasse.ECHEC.equals(x.getString("resultat"))) {
                    assertTrue(x.getString("raison").contains("panne au BL " + x.getString("numero")),
                            "raison de l'echec : " + x);
                    assertFalse(base.contains(x.getString("numero")), "un BL en echec ne laisse rien");
                }
            }
            for (String n : attendus) {
                assertEquals(enEchec.contains(n) ? CreationBlEnMasse.ECHEC : CreationBlEnMasse.IMPORTE,
                        parNumero.get(n), "un echec n'empeche pas les suivants : " + n);
            }
            echecsVus += echecs;
            // relance du meme fichier, memes coches, sans panne : seuls les BL en echec sont crees
            enEchec.clear();
            int avant = base.size();
            JSONObject b2 = CreationBlEnMasse.creer(fichier, coches, bl -> {
                if (base.contains(bl.getNumero())) {
                    return new JSONObject().put("resultat", CreationBlEnMasse.IGNORE).put("raison", "Déjà importé");
                }
                base.add(bl.getNumero());
                return new JSONObject().put("resultat", CreationBlEnMasse.IMPORTE);
            });
            assertEquals(echecs, b2.getInt("importes"), "la relance ne recree que les BL en echec");
            assertEquals(avant + echecs, base.size());
            assertEquals(0, CreationBlEnMasse.creer(fichier, coches,
                    bl -> base.contains(bl.getNumero()) ? new JSONObject().put("resultat", CreationBlEnMasse.IGNORE)
                            : new JSONObject().put("resultat", CreationBlEnMasse.IMPORTE))
                    .getInt("importes"), "troisieme passage : rien de plus");
            ignoresVus += b2.getInt("ignores");
        }
        assertTrue(echecsVus > 500 && ignoresVus > 5000, echecsVus + " echecs, " + ignoresVus + " ignores");
    }

    @Test
    @DisplayName("Raison d'un echec : message le plus profond, court, sans la pile")
    void raison() {
        RuntimeException e = new RuntimeException("enveloppe",
                new IllegalStateException("Duplicate entry 'X' for key   'PRIMARY'"));
        assertEquals("Duplicate entry 'X' for key 'PRIMARY'", CreationBlEnMasse.raison(e));
        assertTrue(CreationBlEnMasse.raison(new NullPointerException()).contains("NullPointerException"));
        assertTrue(CreationBlEnMasse.raison(new RuntimeException("x".repeat(500))).length() <= 201);
    }
}
