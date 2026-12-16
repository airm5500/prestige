package filter;

import dal.TUser;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import javax.ejb.EJB;
import javax.servlet.Filter;
import javax.servlet.FilterChain;
import javax.servlet.FilterConfig;
import javax.servlet.ServletException;
import javax.servlet.ServletRequest;
import javax.servlet.ServletResponse;
import javax.servlet.annotation.WebFilter;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import org.apache.commons.lang3.StringUtils;
import rest.service.SupportEventService;
import rest.service.dto.SupportEventDTO;
import util.Constant;

/**
 * Detection des ecrans / requetes lents : mesure le temps de traitement des requetes de donnees et cree un evenement
 * PERFORMANCE pour celles qui depassent un seuil configurable. La configuration est mise en cache (rechargee au plus
 * une fois par minute) pour n'ajouter aucun surcout par requete ; l'enregistrement d'une lenteur est asynchrone.
 *
 * Limite volontairement a l'API REST (/api/*) : les web-services JSP herites (ex. chargement du menu via
 * /webservices/menumanagement/ws_tree_menu.jsp) ne sont PAS interceptes, pour ne prendre aucun risque sur ces flux.
 */
@WebFilter(filterName = "SlowRequestFilter", urlPatterns = { "/api/*" })
public class SlowRequestFilter implements Filter {

    private static final long CONFIG_TTL_MS = 60_000L;

    /** Photographie d'une requete API en cours de traitement (pour le chien de garde BlocageWatchdog). */
    public static final class RequeteEnCours {
        public final String methode;
        public final String uri;
        public final long debutMs;
        public final String nomThread;

        RequeteEnCours(String methode, String uri, long debutMs, String nomThread) {
            this.methode = methode;
            this.uri = uri;
            this.debutMs = debutMs;
            this.nomThread = nomThread;
        }
    }

    private static final Set<RequeteEnCours> EN_COURS = ConcurrentHashMap.newKeySet();

    /** Liste des requetes API actuellement en traitement (lecture seule, sans blocage). */
    public static List<RequeteEnCours> requetesEnCours() {
        return new ArrayList<>(EN_COURS);
    }

    @EJB
    private SupportEventService supportEventService;
    @EJB
    private rest.service.SuggestionLenteurService suggestionLenteurService;

    /** Route de la requete selon le modele de JAX-RS (pose par ServerTimingFilter). */
    public static final String ATTRIBUT_ROUTE = "prestige.route";

    private volatile long lastConfigLoad = 0L;
    private volatile boolean enabled = true;
    private volatile long thresholdMs = 5000L;

    @Override
    public void init(FilterConfig filterConfig) throws ServletException {
        // rien a initialiser
    }

    @Override
    public void destroy() {
        java.util.concurrent.ExecutorService e = ecrivain;
        ecrivain = null;
        if (e != null) {
            e.shutdown();
        }
    }

    /**
     * Ecritures du journal local, hors de la requete (retour de Codex du 16/12 : un disque bloque retenait chaque
     * requete lente qui se terminait). Un seul fil, 1000 lignes en attente au plus ; au-dela, la ligne est perdue
     * plutot que d'attendre.
     */
    private static volatile java.util.concurrent.ExecutorService ecrivain;

    private static java.util.concurrent.ExecutorService ecrivain() {
        java.util.concurrent.ExecutorService e = ecrivain;
        if (e == null) {
            synchronized (SlowRequestFilter.class) {
                e = ecrivain;
                if (e == null) {
                    e = new java.util.concurrent.ThreadPoolExecutor(1, 1, 0L,
                            java.util.concurrent.TimeUnit.MILLISECONDS,
                            new java.util.concurrent.ArrayBlockingQueue<>(1000), r -> {
                                Thread t = new Thread(r, "prestige-requetes-lentes");
                                t.setDaemon(true);
                                return t;
                            }, new java.util.concurrent.ThreadPoolExecutor.DiscardPolicy());
                    ecrivain = e;
                }
            }
        }
        return e;
    }

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        long start = System.currentTimeMillis();
        RequeteEnCours suivi = null;
        if (request instanceof HttpServletRequest) {
            HttpServletRequest req = (HttpServletRequest) request;
            suivi = new RequeteEnCours(StringUtils.defaultString(req.getMethod()),
                    StringUtils.defaultString(req.getRequestURI()), start, Thread.currentThread().getName());
            EN_COURS.add(suivi);
        }
        try {
            chain.doFilter(request, response);
        } finally {
            if (suivi != null) {
                EN_COURS.remove(suivi);
            }
            /*
             * etape C1 du plan des sondes (16/12) : tout appel de plus d'1 s est note dans le journal local du poste
             * (logs/requetes-lentes-AAAA-MM-JJ.log), sans la base ni le seuil du support : il reste lisible meme
             * pendant une coupure entre la caisse et le serveur
             */
            /* duree mesuree une fois, avant la mesure elle-meme (retour de Codex du 16/12) */
            long duree = System.currentTimeMillis() - start;
            noterLocal(request, response, start);
            try {
                if (supportEventService != null && request instanceof HttpServletRequest) {
                    // La configuration n'est relue (acces base) que pour les requetes deja lentes :
                    // le chemin nominal ne fait aucun appel base, et si la base est bloquee seules
                    // les requetes deja en difficulte attendent ici.
                    if (enabled && duree >= thresholdMs) {
                        rafraichirConfig();
                        if (enabled && duree >= thresholdMs) {
                            signalerLenteur((HttpServletRequest) request, duree);
                        }
                    }
                }
            } catch (Exception ignore) {
                // la mesure ne doit jamais perturber la requete
            }
        }
    }

    /** Ligne du journal local des requetes lentes ; ne leve jamais (la mesure ne gene pas la requete). */
    static void noterLocal(ServletRequest request, ServletResponse response, long debutMs) {
        try {
            long duree = System.currentTimeMillis() - debutMs;
            if (!rest.service.impl.serveur.RequetesLentesJournal.aNoter(duree)
                    || !(request instanceof HttpServletRequest)) {
                return;
            }
            HttpServletRequest req = (HttpServletRequest) request;
            String poste = req.getHeader("X-Poste");
            try {
                poste = poste == null ? null : java.net.URLDecoder.decode(poste, "UTF-8");
            } catch (Exception e) {
                /* en-tete mal encode : pris tel quel, puis nettoye */
            }
            int statut = response instanceof javax.servlet.http.HttpServletResponse
                    ? ((javax.servlet.http.HttpServletResponse) response).getStatus() : 0;
            java.time.LocalDateTime debut = java.time.LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(debutMs),
                    java.time.ZoneId.systemDefault());
            org.json.JSONObject ligne = rest.service.impl.serveur.RequetesLentesJournal.ligne(debut, req.getMethod(),
                    req.getRequestURI(), duree, statut, compte(req), poste,
                    rest.service.impl.serveur.SondeGelsJournal.requeteLocale(req.getRemoteAddr(), req.getLocalAddr()),
                    job.PosteLocal.nomMachine(), req.getHeader(ServerTimingFilter.ENTETE_SONDE),
                    job.PosteLocal.nomMachine(), rest.service.impl.serveur.SondeGelsJournal.domaine(), modele(req));
            java.nio.file.Path dossier = rest.service.impl.serveur.JournalJour.dossier();
            java.time.LocalDate jour = debut.toLocalDate();
            String texte = ligne.toString();
            ecrivain().execute(() -> {
                try {
                    purgerUneFoisParJour(dossier, jour);
                    rest.service.impl.serveur.JournalJour.ecrire(dossier,
                            rest.service.impl.serveur.RequetesLentesJournal.PREFIXE, jour, texte);
                } catch (Exception | LinkageError e) {
                    // la mesure ne doit jamais perturber le serveur
                }
            });
        } catch (Exception | LinkageError e) {
            // la mesure ne doit jamais perturber la requete
        }
    }

    /** Route selon le modele de JAX-RS, posee par ServerTimingFilter ; null hors JAX-RS. */
    private static String modele(HttpServletRequest req) {
        Object o = req.getAttribute(ATTRIBUT_ROUTE);
        return o instanceof String ? (String) o : null;
    }

    private static volatile java.time.LocalDate dernierePurge;

    private static void purgerUneFoisParJour(java.nio.file.Path dossier, java.time.LocalDate jour) {
        if (!jour.equals(dernierePurge)) {
            dernierePurge = jour;
            rest.service.impl.serveur.JournalJour.purger(dossier,
                    rest.service.impl.serveur.RequetesLentesJournal.PREFIXE, jour,
                    rest.service.impl.serveur.JournalJour.JOURS_GARDES);
        }
    }

    private static String compte(HttpServletRequest req) {
        try {
            HttpSession session = req.getSession(false);
            Object u = session == null ? null : session.getAttribute(Constant.AIRTIME_USER);
            return u instanceof TUser ? ((TUser) u).getStrLOGIN() : "";
        } catch (Exception e) {
            return "";
        }
    }

    private void signalerLenteur(HttpServletRequest req, long dureeMs) {
        String chemin = StringUtils.defaultString(req.getRequestURI());
        // On ne mesure pas les appels du support lui-meme (evite toute boucle de retro-action).
        if (chemin.contains("/api/v1/support/")) {
            return;
        }
        String methode = StringUtils.defaultString(req.getMethod());
        long seuilS = Math.max(1, thresholdMs / 1000);
        String utilisateur = utilisateur(req);
        SupportEventDTO dto = new SupportEventDTO();
        dto.setType("PERF");
        dto.setNiveau("WARN");
        dto.setModule("PERFORMANCE");
        dto.setMessageCourt(
                StringUtils.abbreviate("Requete lente (> " + seuilS + "s) : " + methode + " " + chemin, 500));
        dto.setUrlOuEcran(StringUtils.abbreviate(chemin, 255));
        StringBuilder detail = new StringBuilder();
        detail.append("Requete lente detectee.\n");
        detail.append("Methode : ").append(methode).append("\n");
        detail.append("URI     : ").append(chemin).append("\n");
        detail.append("Query   : ").append(StringUtils.defaultString(req.getQueryString())).append("\n");
        detail.append("Duree   : ").append(dureeMs).append(" ms\n");
        detail.append("Seuil   : ").append(thresholdMs).append(" ms\n");
        detail.append("Utilisateur : ").append(utilisateur).append("\n");
        dto.setStack(detail.toString());
        // Enregistrement asynchrone (record est @Asynchronous) : aucun surcout ajoute a la requete.
        supportEventService.record(dto, utilisateur);
        // Ouverture de suggestion : on ajoute au constat generique un diagnostic des deux causes connues
        // (lignes de vente en double, index manquant) et les requetes a executer. Lui aussi asynchrone,
        // et espace dans le temps par le service : il ne change rien a la mesure ci-dessus.
        if (suggestionLenteurService != null && rest.DiagnosticSuggestionLente.estAppelSuggestion(chemin)) {
            suggestionLenteurService.diagnostiquer(chemin, req.getQueryString(), dureeMs, thresholdMs, utilisateur);
        }
    }

    private String utilisateur(HttpServletRequest req) {
        try {
            HttpSession session = req.getSession(false);
            if (session != null) {
                Object u = session.getAttribute(Constant.AIRTIME_USER);
                if (u instanceof TUser) {
                    return StringUtils.abbreviate(((TUser) u).getStrLOGIN(), 255);
                }
            }
        } catch (Exception ignore) {
            // best-effort
        }
        return "";
    }

    private void rafraichirConfig() {
        long now = System.currentTimeMillis();
        if (now - lastConfigLoad < CONFIG_TTL_MS) {
            return;
        }
        lastConfigLoad = now;
        try {
            enabled = !"0".equals(StringUtils.trimToEmpty(supportEventService.getParameter("SUPPORT_SLOWLOG_ENABLED")));
            String v = StringUtils.trimToEmpty(supportEventService.getParameter("SUPPORT_SLOW_MS"));
            if (StringUtils.isNotBlank(v)) {
                thresholdMs = Long.parseLong(v);
            }
        } catch (Exception e) {
            // en cas de souci de lecture, on garde les dernieres valeurs connues
        }
    }

}
