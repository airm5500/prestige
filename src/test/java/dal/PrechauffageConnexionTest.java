package dal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.Test;
import rest.service.UserService;

/**
 * Premiere connexion (14/12) : lecture a blanc du demarrage. Regles : seules des methodes de LECTURE du service des
 * comptes sont appelees ; la verification des identifiants se fait avec un compte inexistant, different a chaque
 * demarrage, et un compte accepte compte comme un echec ; une lecture en echec n'empeche pas les suivantes ; l'arret de
 * l'application abandonne les lectures restantes ; une reference absente saute sa lecture.
 */
class PrechauffageConnexionTest {

    private final List<String> appels = new ArrayList<>();

    private UserService comptes(Object rendu) {
        return (UserService) Proxy.newProxyInstance(UserService.class.getClassLoader(),
                new Class<?>[] { UserService.class }, (p, m, a) -> {
                    appels.add(m.getName());
                    if (!Arrays.asList("connexion", "findById", "getTRoleUser", "getAllPrivilege", "getOfficine")
                            .contains(m.getName())) {
                        throw new AssertionError("methode d'ecriture appelee : " + m.getName());
                    }
                    if ("connexion".equals(m.getName())) {
                        commonTasks.dto.ManagedUserVM vm = (commonTasks.dto.ManagedUserVM) a[0];
                        appels.add(vm.getLogin());
                        assertEquals(null, a[1], "aucune requete HTTP, donc aucune session");
                    }
                    return rendu;
                });
    }

    @Test
    void verificationAvecUnCompteInexistantDifferentAChaqueFois() {
        commonTasks.dto.ManagedUserVM a = PrechauffageConnexion.compteInexistant();
        commonTasks.dto.ManagedUserVM b = PrechauffageConnexion.compteInexistant();
        assertTrue(a.getLogin().startsWith("prechauffage-") && a.getLogin().length() > 40, a.getLogin());
        assertNotEquals(a.getLogin(), b.getLogin());
        assertNotEquals(a.getPassword(), b.getPassword());
        assertTrue(a.getPassword().length() >= 32);
    }

    @Test
    void identifiantsRefusesReussiteCompteAccepteEchec() {
        Map<String, Callable<?>> l = PrechauffageConnexion.lectures(null, comptes(null), null, null);
        assertEquals(Arrays.asList("identifiants"), new ArrayList<>(l.keySet()));
        assertEquals(1, PrechauffageConnexion.executer(l));
        assertEquals("connexion", appels.get(0));
        assertTrue(appels.get(1).startsWith("prechauffage-"));
        appels.clear();
        assertEquals(0,
                PrechauffageConnexion.executer(PrechauffageConnexion.lectures(null, comptes(new TUser()), null, null)));
    }

    @Test
    void sansReferenceRienNEstLu() {
        assertTrue(PrechauffageConnexion.lectures(null, null, null, null).isEmpty());
        assertEquals(0, PrechauffageConnexion.executer(new LinkedHashMap<>()));
    }

    @Test
    void uneLectureEnEchecNEmpechePasLesSuivantesEtLArretAbandonne() {
        List<String> faites = new ArrayList<>();
        Map<String, Callable<?>> l = new LinkedHashMap<>();
        l.put("a", () -> faites.add("a"));
        l.put("b", () -> {
            throw new IllegalStateException("base injoignable");
        });
        l.put("c", () -> faites.add("c"));
        l.put("d", () -> {
            throw new NoClassDefFoundError("classe absente");
        });
        l.put("e", () -> faites.add("e"));
        assertEquals(3, PrechauffageConnexion.executer(l));
        assertEquals(Arrays.asList("a", "c", "e"), faites);
        faites.clear();
        Map<String, Callable<?>> arret = new LinkedHashMap<>();
        arret.put("a", () -> {
            PrechauffageConnexion.arreter();
            return faites.add("a");
        });
        arret.put("b", () -> faites.add("b"));
        assertEquals(1, PrechauffageConnexion.executer(arret));
        assertEquals(Arrays.asList("a"), faites);
    }

    @Test
    void lesRequetesSqlNeFontQueLire() {
        List<String> sql = new ArrayList<>(Arrays.asList(PrechauffageConnexion.SQL_MENU));
        sql.add(PrechauffageConnexion.SQL_COMPTE_ACTIF);
        for (String s : sql) {
            String t = s.trim().toUpperCase();
            assertTrue(t.startsWith("SELECT "), s);
            for (String interdit : new String[] { "INSERT", "UPDATE", "DELETE", "REPLACE", "FOR UPDATE", "LOCK", "INTO",
                    "CREATE", "DROP", "ALTER" }) {
                assertTrue(!t.contains(interdit + " ") && !t.endsWith(interdit), interdit + " dans " + s);
            }
        }
        /* l'identifiant seul est lu, aucune colonne nominative */
        assertTrue(PrechauffageConnexion.SQL_COMPTE_ACTIF.startsWith("SELECT ru.lg_USER_ID FROM"));
    }
}
