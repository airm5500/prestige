package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TUser;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Controle de la TVA d'un bon (demande du 26/12) : appels entre services et quantites facturees, sans base. */
class ControleTvaBlServiceTest {

    private String parametre = "1";
    private final List<Object[]> lignes = new ArrayList<>();
    private final List<Object[]> blv = new ArrayList<>();

    private ControleTvaBlService service() throws Exception {
        EntityManager em = (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] { EntityManager.class }, (p, m, a) -> requete((String) a[0]));
        ControleTvaBlService s = new ControleTvaBlService();
        Field f = ControleTvaBlService.class.getDeclaredField("em");
        f.setAccessible(true);
        f.set(s, em);
        return s;
    }

    private Query requete(String sql) {
        List<?> r = sql.contains("t_parameters") ? Collections.singletonList(parametre)
                : sql.contains("t_pharmaml_blv_ligne") ? blv(sql) : lignes;
        return (Query) Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] { Query.class },
                (p, m, a) -> "getResultList".equals(m.getName()) ? r : p);
    }

    /** {produit, livree, facturee} : la requete dit laquelle elle lit. */
    private List<Object[]> blv(String sql) {
        List<Object[]> l = new ArrayList<>();
        blv.forEach(x -> l.add(new Object[] { x[0], sql.contains("int_QTE_FACTUREE") ? x[2] : x[1] }));
        return l;
    }

    /** Un service EJB sans interface n'expose que ses methodes publiques : les autres levent EJBException. */
    @Test
    void lesMethodesAppeleesParLesAutresServicesSontPubliques() {
        List<String> cachees = new ArrayList<>();
        for (Method m : ControleTvaBlService.class.getDeclaredMethods()) {
            if (!m.isSynthetic() && !Modifier.isPrivate(m.getModifiers()) && !Modifier.isPublic(m.getModifiers())) {
                cachees.add(m.getName());
            }
        }
        assertEquals(Collections.singletonList("peutGarder"), cachees);
    }

    /** BLV PharmaML : 12 commandees, 10 livrees dont 2 gratuites, 8 facturees a 10 000 F et 18 %. */
    @Test
    void leBonValorisePharmaMlCompteLesQuantitesFacturees() throws Exception {
        lignes.add(new Object[] { "p", 12, 0, 10_000, 18 });
        blv.add(new Object[] { "p", 10, 8 });
        JSONObject r = service().attendueCommande("c", "b", 80_000L, 0L, new TUser());
        assertEquals(14_400, r.getLong("tvaAttendue"));
        assertFalse(service().verifierCommande(true, "c", "b", 80_000, 0L, 14_400, null, new TUser()).refusee());
    }

    @Test
    void refusSeulementSiAnnonceEtActif() throws Exception {
        lignes.add(new Object[] { "p", 10, 0, 1_000, 18 });
        TUser u = new TUser();
        assertTrue(service().verifierCommande(true, "c", null, 10_000, 0L, 9_000, null, u).refusee());
        assertTrue(service().verifierCommande(true, "c", null, 10_000, 0L, 9_000, " x ", u).refusee());
        assertFalse(service().verifierCommande(true, "c", null, 10_000, 0L, 9_000, "sur la facture", u).refusee());
        assertFalse(service().verifierCommande(true, "c", null, 14_500, 4_500L, 1_800, null, u).refusee());
        assertEquals(null, service().verifierCommande(false, "c", null, 10_000, 0L, 9_000, null, u));
        parametre = "0";
        assertEquals(null, service().verifierCommande(true, "c", null, 10_000, 0L, 9_000, null, u));
        assertFalse(service().attendueCommande("c", null, null, null, u).getBoolean("actif"));
    }
}
