package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 04/12, point 7 : les listes « Profil » et « Lieu de travail » de la fenetre « Ajouter Utilisateur » passent
 * en REST (v1/utilisateurs/profils et lieux-travail) avec la MEME pagination que les JSP ws_data qu'elles remplacent.
 * La tranche renvoyee par UtilisateurServiceImpl.trancheJsp est comparee, sur des milliers de cas tires avec une graine
 * fixe, a la transcription ligne a ligne du calcul des JSP (role/ws_data.jsp et emplacement/ws_data.jsp), puis verifiee
 * par ses regles : jamais negative, jamais plus d'une page, pages successives = toutes les lignes, une fois.
 */
class TrancheJspCoherenceTest {

    /** Transcription du calcul des JSP (bloc « logic de gestion des page » puis « Filtre de pagination »). */
    private static int[] jsp(int start, int dataPerPage, int size) {
        int pageAsInt = (start / dataPerPage) + 1;
        int DATA_PER_PAGE = dataPerPage;
        if (DATA_PER_PAGE > size) {
            DATA_PER_PAGE = size;
        }
        int pgInt = pageAsInt - 1;
        int pgInt_Last;
        if (pgInt == 0) {
            pgInt_Last = DATA_PER_PAGE;
        } else {
            pgInt_Last = (size - (DATA_PER_PAGE * (pgInt)));
            pgInt_Last = (DATA_PER_PAGE * (pgInt) + pgInt_Last);
            if (pgInt_Last > (DATA_PER_PAGE * (pgInt + 1))) {
                pgInt_Last = DATA_PER_PAGE * (pgInt + 1);
            }
            pgInt = ((DATA_PER_PAGE) * (pgInt));
        }
        return pgInt >= pgInt_Last ? new int[] { 0, 0 } : new int[] { pgInt, pgInt_Last };
    }

    @Test
    @DisplayName("Tranche REST = tranche JSP, sur 20 000 cas tires au hasard (graine fixe)")
    void memeTrancheQueLaJsp() {
        Random r = new Random(20261204L);
        for (int i = 0; i < 20000; i++) {
            int taille = 1 + r.nextInt(60);
            int nombre = r.nextInt(5) == 0 ? 0 : r.nextInt(200);
            int start = r.nextInt(3) == 0 ? 0 : r.nextInt(250);
            int[] rest = UtilisateurServiceImpl.trancheJsp(start, taille, nombre);
            assertArrayEquals(jsp(start, taille, nombre), rest,
                    "start=" + start + " taille=" + taille + " nombre=" + nombre);
            assertTrue(rest[0] >= 0 && rest[1] >= rest[0] && rest[1] <= nombre);
            assertTrue(rest[1] - rest[0] <= taille);
        }
    }

    @Test
    @DisplayName("Premiere page (start 0, cas de la liste deroulante) : min(taille, nombre) premieres lignes")
    void premierePage() {
        assertArrayEquals(new int[] { 0, 0 }, UtilisateurServiceImpl.trancheJsp(0, 20, 0));
        assertArrayEquals(new int[] { 0, 1 }, UtilisateurServiceImpl.trancheJsp(0, 20, 1));
        assertArrayEquals(new int[] { 0, 7 }, UtilisateurServiceImpl.trancheJsp(0, 20, 7));
        assertArrayEquals(new int[] { 0, 20 }, UtilisateurServiceImpl.trancheJsp(0, 20, 20));
        assertArrayEquals(new int[] { 0, 20 }, UtilisateurServiceImpl.trancheJsp(0, 20, 45));
        assertArrayEquals(new int[] { 0, 0 }, UtilisateurServiceImpl.trancheJsp(0, 0, 45));
    }

    @Test
    @DisplayName("Pages successives : chaque ligne une seule fois, dans l'ordre, total = nombre")
    void pagesSuccessives() {
        Random r = new Random(7L);
        for (int i = 0; i < 2000; i++) {
            int taille = 1 + r.nextInt(30), nombre = r.nextInt(150);
            int vu = 0;
            for (int start = 0; start < nombre + taille; start += taille) {
                int[] t = UtilisateurServiceImpl.trancheJsp(start, taille, nombre);
                if (t[1] > t[0]) {
                    assertEquals(vu, t[0]);
                    vu = t[1];
                }
            }
            assertEquals(nombre, vu, "taille=" + taille + " nombre=" + nombre);
        }
    }
}
