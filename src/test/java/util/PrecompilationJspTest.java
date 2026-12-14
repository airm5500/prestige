package util;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import javax.servlet.RequestDispatcher;
import javax.servlet.ServletContext;
import javax.servlet.ServletRequest;
import javax.servlet.ServletResponse;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;

/**
 * Premiere connexion (14/12) : les pages d'entree et d'accueil sont compilees au demarrage, par le moteur JSP, avec
 * jsp_precompile=true (compilees, pas executees : ni session, ni base). Un echec ne bloque jamais le demarrage.
 */
class PrecompilationJspTest {

    private static final class Appel {
        final String page;
        final HttpServletRequest demande;
        final HttpServletResponse reponse;

        Appel(String page, ServletRequest d, ServletResponse r) {
            this.page = page;
            this.demande = (HttpServletRequest) d;
            this.reponse = (HttpServletResponse) r;
        }
    }

    /** Contexte de servlet dont le repartiteur note chaque inclusion ; la page « /casse.jsp » echoue. */
    private static ServletContext contexte(List<Appel> appels) {
        return (ServletContext) Proxy.newProxyInstance(getClass0(), new Class<?>[] { ServletContext.class },
                (p, m, a) -> {
                    if ("getContextPath".equals(m.getName())) {
                        return "/prestige";
                    }
                    if ("getRequestDispatcher".equals(m.getName())) {
                        String page = (String) a[0];
                        if (page.startsWith("/absente")) {
                            return null;
                        }
                        return (RequestDispatcher) Proxy.newProxyInstance(getClass0(),
                                new Class<?>[] { RequestDispatcher.class }, (p2, m2, a2) -> {
                                    if ("include".equals(m2.getName())) {
                                        if (page.startsWith("/casse")) {
                                            throw new javax.servlet.ServletException("erreur de compilation");
                                        }
                                        appels.add(new Appel(page, (ServletRequest) a2[0], (ServletResponse) a2[1]));
                                    }
                                    return null;
                                });
                    }
                    return null;
                });
    }

    private static ClassLoader getClass0() {
        return PrecompilationJspTest.class.getClassLoader();
    }

    @Test
    void lesDeuxPagesDeConnexionEtDAccueilSontLesSeulesCompilees() {
        assertArrayEquals(new String[] { "/index.jsp", "/general/index.jsp" }, PrecompilationJsp.PAGES);
        List<Appel> appels = new ArrayList<>();
        assertEquals(2, PrecompilationJsp.compiler(contexte(appels), PrecompilationJsp.PAGES));
        assertEquals(2, appels.size());
        assertEquals("/index.jsp", appels.get(0).page);
        assertEquals("/general/index.jsp", appels.get(1).page);
    }

    @Test
    void laDemandeCompileSansExecuter() {
        List<Appel> appels = new ArrayList<>();
        PrecompilationJsp.compiler(contexte(appels), "/general/index.jsp");
        HttpServletRequest d = appels.get(0).demande;
        /* le moteur JSP compile sans executer quand la requete porte jsp_precompile (ou jsp_precompile=true) */
        assertEquals("jsp_precompile=true", d.getQueryString());
        assertEquals("true", d.getParameter("jsp_precompile"));
        assertEquals("GET", d.getMethod());
        assertEquals("/general/index.jsp", d.getServletPath());
        assertEquals("/prestige/general/index.jsp", d.getRequestURI());
        /* aucune session, ni creee ni lue */
        assertNull(d.getSession());
        assertNull(d.getSession(true));
        assertNull(d.getSession(false));
        assertNull(d.getHeader("Cookie"));
        assertNull(d.getCookies());
        /* attributs poses par le repartiteur (javax.servlet.include.*) relus */
        d.setAttribute("javax.servlet.include.servlet_path", "/general/index.jsp");
        assertEquals("/general/index.jsp", d.getAttribute("javax.servlet.include.servlet_path"));
        d.removeAttribute("javax.servlet.include.servlet_path");
        assertNull(d.getAttribute("javax.servlet.include.servlet_path"));
    }

    @Test
    void aucuneMethodeDeLaDemandeOuDeLaReponseNeLeveDException() throws Exception {
        List<Appel> appels = new ArrayList<>();
        PrecompilationJsp.compiler(contexte(appels), "/index.jsp");
        Object[] cibles = { appels.get(0).demande, appels.get(0).reponse };
        Class<?>[] types = { HttpServletRequest.class, HttpServletResponse.class };
        for (int i = 0; i < 2; i++) {
            for (Method m : types[i].getMethods()) {
                if ("getOutputStream".equals(m.getName())) {
                    continue; // classe abstraite du serveur, non chargeable hors du serveur (api sans code)
                }
                Object[] args = new Object[m.getParameterCount()];
                Class<?>[] pt = m.getParameterTypes();
                for (int k = 0; k < args.length; k++) {
                    args[k] = pt[k] == String.class ? "x" : PrecompilationJsp.neutre(pt[k]);
                }
                try {
                    m.invoke(cibles[i], args);
                } catch (java.lang.reflect.InvocationTargetException e) {
                    throw new AssertionError(m + " leve " + e.getCause(), e.getCause());
                }
            }
        }
        /* la page n'ecrit rien qui soit garde ; l'ecriture ne leve pas */
        appels.get(0).reponse.getWriter().write("<html>");
        assertFalse(appels.get(0).reponse.isCommitted());
    }

    @Test
    void unEchecNeBloqueRienEtLesAutresPagesSontCompilees() {
        List<Appel> appels = new ArrayList<>();
        assertEquals(1, PrecompilationJsp.compiler(contexte(appels), "/casse.jsp", "/absente.jsp", "/index.jsp"));
        assertEquals(1, appels.size());
        assertEquals("/index.jsp", appels.get(0).page);
        assertEquals(0, PrecompilationJsp.compiler(contexte(appels)));
    }

    @Test
    void valeursNeutresDesTypesPrimitifs() {
        assertEquals(Boolean.FALSE, PrecompilationJsp.neutre(boolean.class));
        assertEquals(0, PrecompilationJsp.neutre(int.class));
        assertEquals(0L, PrecompilationJsp.neutre(long.class));
        assertEquals((short) 0, PrecompilationJsp.neutre(short.class));
        assertEquals((byte) 0, PrecompilationJsp.neutre(byte.class));
        assertEquals(0d, PrecompilationJsp.neutre(double.class));
        assertEquals(0f, PrecompilationJsp.neutre(float.class));
        assertEquals((char) 0, PrecompilationJsp.neutre(char.class));
        assertNull(PrecompilationJsp.neutre(void.class));
        assertNull(PrecompilationJsp.neutre(String.class));
        assertTrue(PrecompilationJsp.neutre(int.class) instanceof Integer);
    }
}
