package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Retour du 12/12 (point 1e) : nom du fichier de la liste des ecarts (« Total » ou nom de l'emplacement) et nombre de
 * lignes imprimees, qui decide du message « aucun ecart ». Le nombre est verifie contre la regle de l'edition
 * ({@link EcartsInventaire#retenue}) sur des milliers de listes tirees au hasard (graine fixe), pour les trois filtres.
 */
class EcartsInventaireNomEtNombreTest {

    @Test
    void perimetreDuNomDeFichier() {
        assertEquals("Total", EcartsInventaire.perimetreFichier(null));
        assertEquals("Total", EcartsInventaire.perimetreFichier(""));
        assertEquals("Total", EcartsInventaire.perimetreFichier("  --  "));
        assertEquals("BEBE", EcartsInventaire.perimetreFichier("BEBE"));
        assertEquals("TABLEAU_DE_C_A_F", EcartsInventaire.perimetreFichier("TABLEAU DE C À F"));
        assertEquals("COLLYRES_ET_POMMADES", EcartsInventaire.perimetreFichier(" Collyres et pommades ".toUpperCase()));
        String longue = EcartsInventaire
                .perimetreFichier("RAYON TRES LONG AVEC BEAUCOUP DE MOTS POUR DEPASSER QUARANTE");
        assertTrue(longue.length() <= 40 && !longue.endsWith("_"), longue);
        assertTrue(EcartsInventaire.perimetreFichier("é/è:*?\"<>|").matches("[A-Za-z0-9_]+"));
    }

    @Test
    void nombreDeLignesSelonLaRegleDeLEdition() {
        Random r = new Random(20261212L);
        String[] filtres = { "", "ALL", "manquant", "SURPLUS", "MANQUANTSURPLUS", "TOUCHE" };
        int zeros = 0;
        for (int k = 0; k < 5000; k++) {
            int n = r.nextInt(30);
            List<Integer> ecarts = new ArrayList<>();
            List<EcartsInventaire.Ligne> lignes = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                int init = r.nextInt(50);
                int compte = r.nextInt(3) == 0 ? init : r.nextInt(50);
                ecarts.add(r.nextInt(20) == 0 ? null : compte - init);
                Integer e = ecarts.get(i);
                int c = e == null ? init : compte;
                lignes.add(new EcartsInventaire.Ligne("G", "1", "P", 100, 80, init, c, 0));
            }
            for (String f : filtres) {
                int attendu = 0;
                for (EcartsInventaire.Ligne l : lignes) {
                    attendu += EcartsInventaire.retenue(l, f) ? 1 : 0;
                }
                int n2 = EcartsInventaire.nombreRetenues(ecarts, f);
                assertEquals(attendu, n2, "liste " + k + " filtre " + f + " " + ecarts);
                zeros += n2 == 0 ? 1 : 0;
            }
        }
        assertTrue(zeros > 100, "cas sans aucun ecart couverts : " + zeros);
    }
}
