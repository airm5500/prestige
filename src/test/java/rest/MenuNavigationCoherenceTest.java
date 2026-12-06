package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TPrivilege;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Menu de navigation par l'API REST (retours du 06/12) : regles de ws_tree_menu.jsp, verifiees sur 3 000 jeux tires au
 * hasard (graine fixe) : menus dans l'ordre lu et seulement avec leur droit (casse ignoree), rendus meme sans sous-menu
 * permis ; sous-menus du bon menu, dans l'ordre lu, seulement avec leur droit ; id = composant, text, leaf = "true",
 * iconCls seulement si renseigne, aide seulement si str_VALUE (sans les espaces autour) depasse le libelle de plus de 5
 * caracteres ; libelle absent = pas de champ text ; aucun sous-menu perdu ni ajoute.
 */
class MenuNavigationCoherenceTest {

    private static final String[] DROITS = { "P_A", "P_B", "P_C", "P_D", "P_E", "P_F", null };

    private static TPrivilege droit(String nom) {
        TPrivilege p = new TPrivilege("id-" + nom);
        p.setStrNAME(nom);
        return p;
    }

    private static String peutEtreNul(Random r, String s) {
        return r.nextInt(8) == 0 ? null : s;
    }

    @Test
    void reglesDeLaJspSurDesJeuxTiresAuHasard() {
        Random r = new Random(20261206L);
        int menusVides = 0, aides = 0, refuses = 0, sansIcone = 0;
        for (int jeu = 0; jeu < 3000; jeu++) {
            List<TPrivilege> droits = new ArrayList<>();
            for (String d : DROITS) {
                if (d != null && r.nextBoolean()) {
                    droits.add(droit(r.nextBoolean() ? d : d.toLowerCase(Locale.ROOT)));
                }
            }
            List<Object[]> menus = new ArrayList<>(), sous = new ArrayList<>();
            int nm = r.nextInt(6);
            for (int i = 0; i < nm; i++) {
                menus.add(new Object[] { "M" + i, peutEtreNul(r, "Menu " + i), peutEtreNul(r, "ic-m" + i),
                        DROITS[r.nextInt(DROITS.length)] });
            }
            int ns = r.nextInt(15);
            for (int i = 0; i < ns; i++) {
                String libelle = peutEtreNul(r, "Sous " + i);
                String valeur;
                switch (r.nextInt(4)) {
                case 0:
                    valeur = null;
                    break;
                case 1:
                    valeur = (libelle == null ? "" : libelle) + "123456"; // exactement 6 de plus : aide
                    break;
                case 2:
                    valeur = "  " + (libelle == null ? "" : libelle) + "12345  "; // 5 de plus, espaces : pas d'aide
                    break;
                default:
                    valeur = "Explication longue du sous-menu " + i;
                }
                sous.add(new Object[] { "M" + r.nextInt(nm + 1), "comp" + i, libelle, valeur,
                        peutEtreNul(r, "ic-s" + i), DROITS[r.nextInt(DROITS.length)] });
            }

            JSONArray a = MenuNavigationRessource.construire(droits, menus, sous);

            int k = 0;
            for (Object[] m : menus) {
                boolean permis = m[3] != null
                        && droits.stream().anyMatch(d -> d.getStrNAME().equalsIgnoreCase((String) m[3]));
                if (!permis) {
                    refuses++;
                    continue;
                }
                JSONObject o = a.getJSONObject(k++);
                assertEquals(m[1] != null, o.has("text"), "text du menu");
                if (m[1] != null) {
                    assertEquals(m[1], o.getString("text"));
                }
                assertEquals(m[2] != null, o.has("iconCls"));
                assertEquals(m[2], o.optString("iconCls", null));
                JSONArray enfants = o.getJSONArray("children");
                int e = 0;
                for (Object[] s : sous) {
                    boolean sp = m[0].equals(s[0]) && s[5] != null
                            && droits.stream().anyMatch(d -> d.getStrNAME().equalsIgnoreCase((String) s[5]));
                    if (!sp) {
                        continue;
                    }
                    JSONObject c = enfants.getJSONObject(e++);
                    assertEquals(s[1], c.getString("id"));
                    assertEquals(s[2] != null, c.has("text"));
                    assertEquals(s[2], c.optString("text", null));
                    assertEquals("true", c.getString("leaf"));
                    assertEquals(s[4] != null, c.has("iconCls"));
                    assertEquals(s[4], c.optString("iconCls", null));
                    if (s[4] == null) {
                        sansIcone++;
                    }
                    String v = (String) s[3], l = (String) s[2];
                    boolean aide = v != null && l != null && v.trim().length() > l.trim().length() + 5;
                    assertEquals(aide, c.has("aide"), "aide de " + s[1] + " : " + v + " / " + l);
                    if (aide) {
                        aides++;
                        assertEquals(v.trim(), c.getString("aide"));
                    }
                }
                assertEquals(e, enfants.length(), "aucun sous-menu ajoute");
                if (e == 0) {
                    menusVides++;
                }
            }
            assertEquals(k, a.length(), "aucun menu ajoute");
        }
        assertTrue(menusVides > 100 && aides > 100 && refuses > 100 && sansIcone > 100,
                menusVides + " " + aides + " " + refuses + " " + sansIcone);
    }

    @Test
    void sansDroitAucunMenu() {
        List<Object[]> menus = new ArrayList<>();
        menus.add(new Object[] { "M0", "Menu", null, "P_A" });
        assertEquals(0, MenuNavigationRessource.construire(new ArrayList<>(), menus, new ArrayList<>()).length());
        assertFalse(MenuNavigationRessource.construire(List.of(droit("P_A")), menus, new ArrayList<>()).isEmpty());
    }
}
