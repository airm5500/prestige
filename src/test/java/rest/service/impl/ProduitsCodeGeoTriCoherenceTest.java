package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 6 : liste des produits par code geo (tri) et unicite des codes geo de la fiche article.
 * <ul>
 * <li>tri par defaut = l'ordre d'avant (code geo, emplacement, nom), complete par l'identifiant pour une pagination
 * stable ; EMPLACEMENT et NOM ; toute autre valeur = defaut ;</li>
 * <li>message de conflit : bon libelle (rayon / reserve), code saisi sans espaces autour, chaque produit (CIP et
 * designation) qui porte deja le code, sur des milliers de cas tires au hasard (graine fixe) ; aucun produit = aucun
 * message.</li>
 * </ul>
 */
class ProduitsCodeGeoTriCoherenceTest {

    private static final String ANCIEN = " ORDER BY COALESCE(NULLIF(f.str_CODE_GEO_ARTICLE, ''), 'ZZZZZZ'), z.str_LIBELLEE, f.str_NAME";

    @Test
    void ordreSelonLeTriChoisi() {
        for (String defaut : new String[] { null, "", "GEO", "geo", "  ", "XYZ", "f.str_NAME; DROP" }) {
            String o = ProduitsCodeGeoServiceImpl.ordre(defaut);
            assertTrue(o.startsWith(ANCIEN), "defaut = ordre d'avant : " + defaut);
            assertTrue(o.trim().endsWith("f.lg_FAMILLE_ID"), "ex aequo departages : " + defaut);
            assertTrue(!o.contains("DROP"), "jamais de texte de l'ecran dans la requete");
        }
        assertEquals(" ORDER BY f.str_NAME, f.lg_FAMILLE_ID", ProduitsCodeGeoServiceImpl.ordre("nom"));
        String e = ProduitsCodeGeoServiceImpl.ordre(" Emplacement ");
        assertTrue(e.startsWith(" ORDER BY COALESCE(NULLIF(z.str_LIBELLEE, ''), 'ZZZZZZ')"), e);
        assertTrue(
                e.indexOf("str_LIBELLEE") < e.indexOf("str_CODE_GEO_ARTICLE")
                        && e.indexOf("str_CODE_GEO_ARTICLE") < e.indexOf("f.str_NAME"),
                "emplacement, puis code geo, puis nom");
        /* demande du 29/11 : deux codes geo ; tri par code geo reserve, puis rayon, puis nom, puis identifiant */
        for (String reserve : new String[] { "GEO_RESERVE", "geo_reserve", " Geo_Reserve " }) {
            String g = ProduitsCodeGeoServiceImpl.ordre(reserve);
            assertTrue(g.startsWith(" ORDER BY COALESCE(NULLIF(f.str_CODE_GEO_ARTICLE_RESERVE, ''), 'ZZZZZZ')"), g);
            int rayon = g.indexOf("NULLIF(f.str_CODE_GEO_ARTICLE, '')");
            assertTrue(
                    rayon > 0 && rayon < g.indexOf("f.str_NAME")
                            && g.indexOf("f.str_NAME") < g.indexOf("f.lg_FAMILLE_ID"),
                    "reserve, puis rayon, puis nom, puis identifiant : " + g);
        }
        assertTrue(!ProduitsCodeGeoServiceImpl.ordre("GEO").contains("RESERVE"),
                "le tri par defaut reste le code geo rayon");
    }

    @Test
    void messageDeConflitSurDesMilliersDeCas() {
        Random r = new Random(20261129L);
        String[] colonnes = { FicheArticleServiceImpl.COLONNE_GEO_RAYON, FicheArticleServiceImpl.COLONNE_GEO_RESERVE };
        for (int i = 0; i < 5000; i++) {
            String colonne = colonnes[r.nextInt(2)];
            String code = (r.nextBoolean() ? " " : "") + "R" + r.nextInt(99) + "-E" + r.nextInt(9)
                    + (r.nextBoolean() ? "  " : "");
            int n = r.nextInt(4);
            List<Object[]> autres = new ArrayList<>();
            for (int k = 0; k < n; k++) {
                autres.add(new Object[] { String.valueOf(1000000 + r.nextInt(8999999)),
                        (r.nextBoolean() ? " " : "") + "PRODUIT " + r.nextInt(500) });
            }
            String m = FicheArticleServiceImpl.messageConflit(colonne, code, autres);
            if (n == 0) {
                assertNull(m, "aucun autre produit : aucun message");
                continue;
            }
            String libelle = colonne.endsWith("_RESERVE") ? "Code géo réserve" : "Code géo rayon";
            assertTrue(m.startsWith(libelle + " « " + code.trim() + " » déjà utilisé par "), m);
            for (Object[] a : autres) {
                assertTrue(m.contains(a[0] + " " + a[1].toString().trim()), "CIP et designation : " + m);
            }
            assertEquals(n - 1, m.split(", ", -1).length - 1, "un produit par mention : " + m);
        }
        assertNull(FicheArticleServiceImpl.messageConflit(FicheArticleServiceImpl.COLONNE_GEO_RAYON, "A1", null));
    }
}
