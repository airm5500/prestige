package util;

import java.io.PrintWriter;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.servlet.DispatcherType;
import javax.servlet.RequestDispatcher;
import javax.servlet.ServletContext;
import javax.servlet.ServletOutputStream;
import javax.servlet.WriteListener;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;

/**
 * Premiere connexion apres un deploiement ou un redemarrage (14/12) : la page d'entree (index.jsp) et la page d'accueil
 * (general/index.jsp) etaient compilees a la PREMIERE demande, soit 0,7 a 1,5 s de plus pour le premier utilisateur.
 * <p>
 * Elles sont compilees au demarrage de l'application (dal.AppContextListener), et elles seules : la demande passe par
 * le moteur JSP du serveur avec le parametre normalise {@code jsp_precompile=true} (specification JSP, 11.4.2) - la
 * page est traduite et compilee, mais PAS executee : ni session, ni lecture en base, ni sortie. Un echec est journalise
 * et ne bloque rien : la page se compile alors a la premiere demande, comme avant.
 * </p>
 */
public final class PrecompilationJsp {

    private static final Logger LOG = Logger.getLogger(PrecompilationJsp.class.getName());

    /** Pages compilees au demarrage : l'entree (redirection vers la connexion) et l'accueil apres connexion. */
    public static final String[] PAGES = { "/index.jsp", "/general/index.jsp" };

    private PrecompilationJsp() {
    }

    /** Compile chaque page ; rend le nombre de pages compilees sans erreur. Ne leve jamais d'exception. */
    public static int compiler(ServletContext contexte, String... pages) {
        int reussies = 0;
        for (String page : pages) {
            long debut = System.currentTimeMillis();
            try {
                RequestDispatcher d = contexte.getRequestDispatcher(page);
                if (d == null) {
                    LOG.log(Level.WARNING, "Precompilation de {0} : page introuvable", page);
                    continue;
                }
                d.include(demande(contexte.getContextPath(), page), reponse());
                reussies++;
                LOG.log(Level.INFO, "Page {0} compilee au demarrage en {1} ms",
                        new Object[] { page, System.currentTimeMillis() - debut });
            } catch (Exception | LinkageError e) {
                LOG.log(Level.WARNING, "Precompilation de {0} impossible : elle se fera a la premiere demande ({1})",
                        new Object[] { page, e.toString() });
            }
        }
        return reussies;
    }

    /** Demande GET de precompilation : seul {@code jsp_precompile=true} compte pour le moteur JSP. */
    static HttpServletRequest demande(String contexte, String page) {
        Map<String, Object> attributs = Collections.synchronizedMap(new HashMap<>());
        InvocationHandler h = (proxy, m, args) -> {
            switch (m.getName()) {
            case "getQueryString":
                return "jsp_precompile=true";
            case "getParameter":
                return "jsp_precompile".equals(args[0]) ? "true" : null;
            case "getParameterMap":
                return Collections.singletonMap("jsp_precompile", new String[] { "true" });
            case "getParameterNames":
                return Collections.enumeration(Collections.singletonList("jsp_precompile"));
            case "getParameterValues":
                return "jsp_precompile".equals(args[0]) ? new String[] { "true" } : null;
            case "getMethod":
                return "GET";
            case "getProtocol":
                return "HTTP/1.1";
            case "getScheme":
                return "http";
            case "getServerName":
            case "getLocalName":
            case "getRemoteHost":
                return "localhost";
            case "getRemoteAddr":
            case "getLocalAddr":
                return "127.0.0.1";
            case "getContextPath":
                return contexte == null ? "" : contexte;
            case "getServletPath":
                return page;
            case "getRequestURI":
                return (contexte == null ? "" : contexte) + page;
            case "getRequestURL":
                return new StringBuffer("http://localhost" + (contexte == null ? "" : contexte) + page);
            case "getDispatcherType":
                return DispatcherType.REQUEST;
            case "getAttribute":
                return attributs.get(args[0]);
            case "setAttribute":
                if (args[1] == null) {
                    attributs.remove(args[0]);
                } else {
                    attributs.put((String) args[0], args[1]);
                }
                return null;
            case "removeAttribute":
                attributs.remove(args[0]);
                return null;
            case "getAttributeNames":
                return Collections.enumeration(new java.util.ArrayList<>(attributs.keySet()));
            case "getHeaderNames":
            case "getHeaders":
            case "getLocales":
                return Collections.emptyEnumeration();
            case "getLocale":
                return Locale.getDefault();
            case "getIntHeader":
            case "getContentLength":
            case "getServerPort":
            case "getRemotePort":
            case "getLocalPort":
                return -1;
            case "getContentLengthLong":
            case "getDateHeader":
                return -1L;
            case "isSecure":
            case "isRequestedSessionIdValid":
            case "isRequestedSessionIdFromCookie":
            case "isRequestedSessionIdFromURL":
            case "isRequestedSessionIdFromUrl":
            case "isUserInRole":
            case "isAsyncStarted":
            case "isAsyncSupported":
                return false;
            case "hashCode":
                return System.identityHashCode(proxy);
            case "equals":
                return proxy == args[0];
            case "toString":
                return "precompilation " + page;
            default:
                return neutre(m.getReturnType()); // getSession, getCookies, getHeader... : rien (page non executee)
            }
        };
        return (HttpServletRequest) Proxy.newProxyInstance(PrecompilationJsp.class.getClassLoader(),
                new Class<?>[] { HttpServletRequest.class }, h);
    }

    /** Valeur neutre d'une methode non prevue : null, ou false / 0 pour un type primitif. */
    static Object neutre(Class<?> type) {
        if (!type.isPrimitive() || type == void.class) {
            return null;
        }
        if (type == boolean.class) {
            return Boolean.FALSE;
        }
        if (type == long.class) {
            return 0L;
        }
        if (type == char.class) {
            return (char) 0;
        }
        if (type == double.class || type == float.class) {
            return type == double.class ? (Object) 0d : (Object) 0f;
        }
        return type == int.class ? (Object) 0 : type == short.class ? (Object) (short) 0 : (Object) (byte) 0;
    }

    /** Flux de sortie qui ne garde rien. */
    static ServletOutputStream fluxVide() {
        return new ServletOutputStream() {
            @Override
            public void write(int b) {
                // rien n'est garde
            }

            @Override
            public boolean isReady() {
                return true;
            }

            @Override
            public void setWriteListener(WriteListener l) {
                // sans objet
            }
        };
    }

    /** Reponse qui ne garde rien : la precompilation n'ecrit pas de page. */
    static HttpServletResponse reponse() {
        /*
         * l'ecrivain ne garde rien ; le flux binaire n'est cree qu'a la demande (la precompilation n'en a pas besoin)
         */
        PrintWriter ecrivain = new PrintWriter(java.io.Writer.nullWriter());
        InvocationHandler h = (proxy, m, args) -> {
            switch (m.getName()) {
            case "getOutputStream":
                return fluxVide();
            case "getWriter":
                return ecrivain;
            case "getCharacterEncoding":
                return "UTF-8";
            case "getLocale":
                return Locale.getDefault();
            case "isCommitted":
            case "containsHeader":
                return false;
            case "getStatus":
            case "getBufferSize":
                return m.getName().equals("getStatus") ? 200 : 8192;
            case "encodeURL":
            case "encodeRedirectURL":
            case "encodeUrl":
            case "encodeRedirectUrl":
                return args[0];
            case "getHeaderNames":
            case "getHeaders":
                return Collections.emptyList();
            case "hashCode":
                return System.identityHashCode(proxy);
            case "equals":
                return proxy == args[0];
            case "toString":
                return "reponse de precompilation";
            default:
                return neutre(m.getReturnType());
            }
        };
        return (HttpServletResponse) Proxy.newProxyInstance(PrecompilationJsp.class.getClassLoader(),
                new Class<?>[] { HttpServletResponse.class }, h);
    }
}
