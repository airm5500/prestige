package rest.service.impl.details;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TEmplacement;
import dal.TUser;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.details.ControleLigneDetail.Demande;

/**
 * Gestion des details, lot 2 : refus du panier avant toute lecture en base (emplacement 1 seulement, 1 a 200 lignes) et
 * lecture des saisies : vide = null, non entier = valeur refusee par les controles, jamais un nombre devine.
 */
class CreateurMassifDetailTest {

    private static TUser utilisateur(String emplacement) {
        TUser u = new TUser();
        TEmplacement e = new TEmplacement();
        e.setLgEMPLACEMENTID(emplacement);
        u.setLgEMPLACEMENTID(e);
        return u;
    }

    private static JSONArray panier(int n) {
        JSONArray a = new JSONArray();
        for (int i = 0; i < n; i++) {
            a.put(new JSONObject().put("boiteId", "B" + i).put("contenance", 10));
        }
        return a;
    }

    @Test
    void refusDuPanier() {
        assertNull(CreateurMassifDetail.refusPanier(utilisateur("1"), panier(1)));
        assertNull(CreateurMassifDetail.refusPanier(utilisateur("1"), panier(200)));
        assertTrue(CreateurMassifDetail.refusPanier(utilisateur("1"), panier(201)).contains("200"));
        assertTrue(CreateurMassifDetail.refusPanier(utilisateur("1"), panier(0)).contains("vide"));
        assertNotNull(CreateurMassifDetail.refusPanier(utilisateur("1"), null));
        assertTrue(CreateurMassifDetail.refusPanier(utilisateur("2"), panier(3)).contains("emplacement principal"));
        assertNotNull(CreateurMassifDetail.refusPanier(null, panier(3)));
        assertNotNull(CreateurMassifDetail.refusPanier(new TUser(), panier(3)));
    }

    @Test
    void saisiesLues() {
        JSONObject o = new JSONObject().put("a", 12).put("b", "  ").put("c", JSONObject.NULL).put("d", 2.5)
                .put("e", "dix").put("f", "99999999999").put("g", "-3").put("h", " 1758 ");
        assertEquals(Integer.valueOf(12), CreateurMassifDetail.entier(o, "a"));
        assertNull(CreateurMassifDetail.entier(o, "b"));
        assertNull(CreateurMassifDetail.entier(o, "c"));
        assertNull(CreateurMassifDetail.entier(o, "absent"));
        assertEquals(Integer.valueOf(Integer.MIN_VALUE), CreateurMassifDetail.entier(o, "d"));
        assertEquals(Integer.valueOf(Integer.MIN_VALUE), CreateurMassifDetail.entier(o, "e"));
        assertEquals(Integer.valueOf(Integer.MIN_VALUE), CreateurMassifDetail.entier(o, "f"));
        assertEquals(Integer.valueOf(-3), CreateurMassifDetail.entier(o, "g"));
        assertEquals(Integer.valueOf(1758), CreateurMassifDetail.entier(o, "h"));
    }

    /** Une saisie non entiere n'est jamais acceptee : contenance, prix et seuil refuses, ligne jamais prete. */
    @Test
    void saisieNonEntiereJamaisPrete() {
        Random r = new Random(20261204L);
        Object[] mauvaises = { 2.5, "dix", "1e3", "99999999999", "-0.0", true };
        ControleLigneDetail.Boite b = new ControleLigneDetail.Boite("B", "1234567", "NOM", true, false, false, false,
                1000, 2000);
        for (int i = 0; i < 3_000; i++) {
            String champ = new String[] { "contenance", "prixVente", "seuil" }[r.nextInt(3)];
            JSONObject l = new JSONObject().put("boiteId", "B").put("contenance", 2 + r.nextInt(50));
            l.put(champ, mauvaises[r.nextInt(mauvaises.length)]);
            List<Demande> d = CreateurMassifDetail.demandes(new JSONArray().put(l));
            ControleLigneDetail.Resultat res = ControleLigneDetail.controler(d.get(0), b, false, false);
            assertTrue(res.etat != ControleLigneDetail.Etat.PRET, champ + " = " + l.get(champ) + " : " + res.etat);
        }
    }
}
