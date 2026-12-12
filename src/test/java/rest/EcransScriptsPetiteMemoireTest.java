package rest;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Journaux de sanwi du 12/12 : CAISSE5 (Java plafonne a 512 Mo) mourait d'un manque de memoire au demarrage, dans la
 * preparation du paquet des scripts des ecrans (OutOfMemoryError dans EcransScriptsRessource.chaine, via
 * StringBuilder.inflate). Les 1 133 scripts pesent 16,4 Mo : le texte passait par un StringBuilder de 16 millions de
 * caracteres, double des le premier caractere hors Latin-1, puis copie par toString() et getBytes() (plus de 100 Mo au
 * plus fort). Le paquet doit s'assembler avec une memoire proche de sa propre taille, et rester identique octet pour
 * octet.
 */
class EcransScriptsPetiteMemoireTest {

    static final Path SCRIPTS = Paths.get("src/main/webapp/general/app");
    /* le paquet reel fait environ 17 Mo : 64 Mo suffisent s'il est assemble sans copies superflues */
    static final String MEMOIRE = "-Xmx64m";

    @TempDir
    Path dossier;

    @Test
    void paquetReelAssembleAvecPeuDeMemoire() throws Exception {
        assertTrue(Files.isDirectory(SCRIPTS), "scripts des ecrans attendus dans " + SCRIPTS.toAbsolutePath());
        Path java = Paths.get(System.getProperty("java.home"), "bin", "java");
        List<String> cmd = new ArrayList<>(
                List.of(java.toString(), MEMOIRE, "-cp", System.getProperty("java.class.path"),
                        ConstruireScriptsPetiteMemoire.class.getName(), SCRIPTS.toAbsolutePath().toString()));
        Path sortie = dossier.resolve("sortie.txt");
        Process p = new ProcessBuilder(cmd).redirectErrorStream(true).redirectOutput(sortie.toFile()).start();
        if (!p.waitFor(120, TimeUnit.SECONDS)) {
            p.destroyForcibly();
            throw new AssertionError("assemblage non termine en 2 min");
        }
        String texte = new String(Files.readAllBytes(sortie), StandardCharsets.UTF_8);
        assertEquals(0, p.exitValue(),
                "assemblage avec " + MEMOIRE + " :\n" + texte.substring(0, Math.min(texte.length(), 2000)));
        Matcher m = Pattern.compile("(?m)^ok (\\d+)\\r?$").matcher(texte);
        assertTrue(m.find(), texte);
        /* paquet complet : plus de 10 Mo pour plus de 1 000 scripts */
        assertTrue(Long.parseLong(m.group(1)) > 10_000_000L, "taille du paquet : " + m.group(1));
    }

    /** Ancien assemblage (avant le 12/12), garde ici comme reference : le paquet doit rester identique. */
    static byte[] ancienAssemblage(String prefixe, Path racine, List<Path> fichiers) throws Exception {
        StringBuilder js = new StringBuilder();
        js.append("/* Prestige : scripts des ecrans, voir rest.EcransScriptsRessource */\nwindow.PRESTIGE_SCRIPTS={");
        boolean premier = true;
        for (Path p : fichiers) {
            String texte = new String(Files.readAllBytes(p), StandardCharsets.UTF_8);
            if (!texte.isEmpty() && texte.charAt(0) == '\uFEFF') {
                texte = texte.substring(1);
            }
            String chemin = prefixe + "/" + racine.relativize(p).toString().replace('\\', '/');
            js.append(premier ? "" : ",").append('\n');
            EcransScriptsRessource.chaine(js, chemin);
            js.append(':');
            EcransScriptsRessource.chaine(js, texte);
            premier = false;
        }
        js.append("\n};\n");
        return js.toString().getBytes(StandardCharsets.UTF_8);
    }

    @Test
    void paquetReelIdentiqueALAncienAssemblage() throws Exception {
        List<Path> f = EcransScriptsRessource.fichiers(SCRIPTS);
        assertTrue(f.size() > 1000, "scripts reels : " + f.size());
        EcransScriptsRessource.Lot l = EcransScriptsRessource.construire("/prestige/general/app", SCRIPTS, f,
                EcransScriptsRessource.signature(f), 0);
        assertArrayEquals(ancienAssemblage("/prestige/general/app", SCRIPTS, f), l.brut, "octet pour octet");
        try (GZIPInputStream z = new GZIPInputStream(new ByteArrayInputStream(l.gzip))) {
            assertArrayEquals(l.brut, z.readAllBytes(), "version compressee identique");
        }
    }

    /* cas varies : vide, BOM seul, caracteres hors Latin-1 et paires de substitution, fichier sans caractere special */
    @Test
    void casVariesIdentiquesALAncienAssemblage() throws Exception {
        Files.createDirectories(dossier.resolve("a/b"));
        Files.write(dossier.resolve("vide.js"), new byte[0]);
        Files.write(dossier.resolve("bom.js"), "\uFEFF".getBytes(StandardCharsets.UTF_8));
        Files.write(dossier.resolve("a/b/special.js"),
                "x = '\u2019 \u2026 \u20ac \uD83D\uDE00 \u2028 \u2029 </b> \\\\ \" \r\n\t \u0007';"
                        .getBytes(StandardCharsets.UTF_8));
        Files.write(dossier.resolve("a/latin.js"), "var e = 'ete';".getBytes(StandardCharsets.UTF_8));
        List<Path> f = EcransScriptsRessource.fichiers(dossier);
        assertEquals(4, f.size());
        EcransScriptsRessource.Lot l = EcransScriptsRessource.construire("/p/general/app", dossier, f,
                EcransScriptsRessource.signature(f), 0);
        assertArrayEquals(ancienAssemblage("/p/general/app", dossier, f), l.brut);
        assertArrayEquals(ancienAssemblage("/p/general/app", dossier, List.of()),
                EcransScriptsRessource.construire("/p/general/app", dossier, List.of(), "0", 0).brut, "aucun fichier");
    }
}
