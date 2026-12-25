package rest.service.impl.serveur;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.serveur.RapportCaisses.Caisse;
import rest.service.impl.serveur.RapportCaisses.Etat;
import rest.service.impl.serveur.RapportCaisses.Reponse;

/**
 * Rapports du jour des caisses qui ont leur propre Payara, rassembles au serveur (demande du 19/12).
 * <ul>
 * <li>liste des caisses : table {@code t_rapport_caisse}, reglee a l'ecran ;</li>
 * <li>cle partagee : parametre {@code SUPPORT_RAPPORT_JETON}, tiree au hasard au premier usage et lue en base par
 * chaque Payara (base commune) ; jamais renvoyee a l'ecran, jamais journalisee ;</li>
 * <li>appels en parallele, delai court (connexion {@link #CONNEXION_S} s, reponse {@link #REPONSE_S} s) : une caisse
 * lente ou eteinte ne bloque pas l'ecran.</li>
 * </ul>
 */
@Stateless
@TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
public class RapportCaissesService {

    private static final Logger LOG = Logger.getLogger(RapportCaissesService.class.getName());
    public static final String CLE_JETON = "SUPPORT_RAPPORT_JETON";
    public static final String ROUTE = "/prestige/api/v1/support/rapport-caisse/";
    static final int CONNEXION_S = 2;
    static final int REPONSE_S = 8;
    private static final HttpClient CLIENT = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(CONNEXION_S))
            .followRedirects(HttpClient.Redirect.NEVER).build();

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private RapportJourService rapportJour;
    @javax.annotation.Resource
    private javax.ejb.SessionContext contexte;

    /**
     * Ecritures dans leur propre transaction : par le conteneur, jamais par un appel direct (classe sans transaction).
     */
    private RapportCaissesService moi() {
        return contexte.getBusinessObject(RapportCaissesService.class);
    }

    private String parametre(String cle) {
        List<?> l = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1").setParameter(1, cle)
                .getResultList();
        return l.isEmpty() || l.get(0) == null ? "" : String.valueOf(l.get(0)).trim();
    }

    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void enregistrer(String cle, String valeur, String description) {
        int n = em.createNativeQuery("UPDATE t_parameters SET str_VALUE = ?1, dt_UPDATED = NOW() WHERE str_KEY = ?2")
                .setParameter(1, valeur).setParameter(2, cle).executeUpdate();
        if (n == 0) {
            em.createNativeQuery("INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT) "
                    + "VALUES (?1, ?2, ?3, 'SYSTEME', 'enable')").setParameter(1, cle).setParameter(2, valeur)
                    .setParameter(3, description).executeUpdate();
        }
    }

    public List<Caisse> caisses() {
        List<Caisse> l = new ArrayList<>();
        try {
            for (Object o : em.createNativeQuery("SELECT adresse, port, libelle FROM t_rapport_caisse ORDER BY ordre")
                    .getResultList()) {
                Object[] x = (Object[]) o;
                l.add(new Caisse(String.valueOf(x[0]), ((Number) x[1]).intValue(), String.valueOf(x[2])));
            }
        } catch (RuntimeException e) {
            LOG.log(Level.INFO, "liste des caisses illisible : {0}", e.getClass().getSimpleName());
        }
        return l;
    }

    /** Remplace la liste, dans l'ordre saisi. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void remplacerCaisses(List<Caisse> l) {
        em.createNativeQuery("DELETE FROM t_rapport_caisse").executeUpdate();
        int i = 0;
        for (Caisse c : l) {
            em.createNativeQuery("INSERT INTO t_rapport_caisse (ordre, adresse, port, libelle) VALUES (?1, ?2, ?3, ?4)")
                    .setParameter(1, ++i).setParameter(2, c.adresse).setParameter(3, c.port).setParameter(4, c.nom)
                    .executeUpdate();
        }
    }

    public List<Caisse> enregistrerCaisses(JSONArray a) {
        List<Caisse> l = RapportCaisses.lireListe(a);
        moi().remplacerCaisses(l);
        if (!l.isEmpty()) {
            jeton();
        }
        return l;
    }

    /** Cle partagee ; tiree au hasard (32 octets) si elle est vide. */
    public String jeton() {
        String j = parametre(CLE_JETON);
        if (j.isEmpty()) {
            byte[] b = new byte[32];
            new java.security.SecureRandom().nextBytes(b);
            j = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(b);
            moi().enregistrer(CLE_JETON, j,
                    "Clé partagée entre le serveur et les caisses pour lire leur rapport du jour");
            LOG.info("Cle des rapports des caisses tiree au hasard");
        }
        return j;
    }

    /** Cote caisse : cle en place, sans jamais en tirer une (une caisse ne doit pas changer la cle commune). */
    public String jetonCaisse() {
        return parametre(CLE_JETON);
    }

    public boolean jetonPret() {
        return !parametre(CLE_JETON).isEmpty();
    }

    private static HttpRequest requete(Caisse c, String route, String cle) {
        long h = System.currentTimeMillis() / 1000;
        return HttpRequest.newBuilder(URI.create("http://" + c.adresse + ":" + c.port + ROUTE + route))
                .timeout(Duration.ofSeconds(REPONSE_S)).header("Accept", "application/json")
                .header("X-Prestige-Heure", String.valueOf(h))
                .header("X-Prestige-Signature", RapportCaisses.signature(cle, route, h)).GET().build();
    }

    private static final String DELAI = "Pas de réponse en " + REPONSE_S + " s.";

    static Reponse interpreter(Caisse c, String route, HttpResponse<String> r, Throwable e) {
        if (e != null) {
            Throwable x = e instanceof java.util.concurrent.CompletionException && e.getCause() != null ? e.getCause()
                    : e;
            return new Reponse(c, Etat.INJOIGNABLE, null, x instanceof java.net.http.HttpTimeoutException ? DELAI
                    : "Caisse éteinte, Payara arrêté ou adresse fausse.");
        }
        if (r.statusCode() == 404) {
            return new Reponse(c, Etat.ANCIENNE, null,
                    "Prestige de cette caisse trop ancien : mettre la caisse à jour pour lire son rapport ici.");
        }
        if (r.statusCode() == 403) {
            return new Reponse(c, Etat.REFUSEE, null,
                    "La caisse refuse la clé : vérifier qu'elle partage la base du serveur et que son heure est juste.");
        }
        if (r.statusCode() != 200) {
            return new Reponse(c, Etat.ERREUR, null, "La caisse répond " + r.statusCode() + ".");
        }
        try {
            JSONObject o = new JSONObject(r.body());
            if (!RapportCaisses.complete(route, o)) {
                return new Reponse(c, Etat.ERREUR, null, "La caisse n'a pas produit son rapport.");
            }
            return new Reponse(c, Etat.OK, o, "");
        } catch (RuntimeException x) {
            return new Reponse(c, Etat.ERREUR, null, "Réponse illisible.");
        }
    }

    private static Reponse appeler(Caisse c, String route, String cle) {
        return appelerToutes(java.util.Collections.singletonList(c), route, cle).get(0);
    }

    /**
     * Appels en parallele, sans fil bloque par caisse (retour de Codex du 19/12 : 30 caisses muettes retenaient l'ecran
     * 35 s) ; chaque appel a son delai, et une borne commune de {@link #REPONSE_S} + 1 s ; l'ordre suit la liste.
     */
    static List<Reponse> appelerToutes(List<Caisse> caisses, String route, String cle) {
        List<CompletableFuture<Reponse>> f = new ArrayList<>();
        for (Caisse c : caisses) {
            CompletableFuture<Reponse> x;
            try {
                x = CLIENT.sendAsync(requete(c, route, cle), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
                        .handle((r, e) -> interpreter(c, route, r, e));
            } catch (RuntimeException e) {
                x = CompletableFuture.completedFuture(new Reponse(c, Etat.ERREUR, null, "Adresse illisible."));
            }
            f.add(x.completeOnTimeout(new Reponse(c, Etat.INJOIGNABLE, null, DELAI), REPONSE_S + 1L,
                    java.util.concurrent.TimeUnit.SECONDS));
        }
        List<Reponse> l = new ArrayList<>();
        for (CompletableFuture<Reponse> x : f) {
            l.add(x.join());
        }
        return l;
    }

    List<Reponse> appelerToutes(List<Caisse> caisses, String route) {
        return caisses.isEmpty() ? new ArrayList<>() : appelerToutes(caisses, route, jeton());
    }

    static String routePeriode(LocalDate du, LocalDate au) {
        return "periode?du=" + du + "&au=" + au;
    }

    static String routeJour(LocalDate jour) {
        return "jour?jour=" + jour;
    }

    /** Resume de la periode : ce serveur et chaque caisse, fusionnes. */
    public JSONObject periode(LocalDate du, LocalDate au) {
        JSONObject local = rapportJour.periode(du, au);
        return RapportCaisses.fusionner(local, appelerToutes(caisses(), routePeriode(du, au)), du.toString(),
                au.toString());
    }

    private Caisse caisse(String source) {
        for (Caisse c : caisses()) {
            if (c.source().equals(source)) {
                return c;
            }
        }
        return null;
    }

    /** Rapport complet d'un jour, de ce serveur ou d'une caisse de la liste ; null si la source est inconnue. */
    public JSONObject jour(String source, LocalDate jour) {
        if (source == null || source.isEmpty() || RapportCaisses.SOURCE_SERVEUR.equals(source)) {
            return new JSONObject().put("success", true).put("rapport", rapportJour.rapport(jour)).put("libelle",
                    "Serveur");
        }
        Caisse c = caisse(source);
        if (c == null) {
            return null;
        }
        Reponse r = appeler(c, routeJour(jour), jeton());
        if (r.etat != Etat.OK) {
            return new JSONObject().put("success", false).put("message", c.libelle + " : " + r.message);
        }
        return new JSONObject().put("success", true).put("rapport", r.periode.optJSONObject("rapport")).put("libelle",
                c.libelle);
    }

    /** Page HTML de la periode : ce serveur, puis chaque caisse joignable (une caisse absente est nommee). */
    public String html(LocalDate du, LocalDate au) {
        List<String> libelles = new ArrayList<>();
        List<List<JSONObject>> sections = new ArrayList<>();
        List<JSONObject> local = new ArrayList<>();
        for (LocalDate j = du; !j.isAfter(au); j = j.plusDays(1)) {
            local.add(rapportJour.rapport(j));
        }
        libelles.add("Serveur " + job.PosteLocal.nomMachine());
        sections.add(local);
        List<Caisse> presentes = new ArrayList<>(caisses());
        List<List<JSONObject>> parCaisse = new ArrayList<>();
        for (int i = 0; i < presentes.size(); i++) {
            parCaisse.add(new ArrayList<>());
        }
        List<String> absentes = new ArrayList<>();
        for (LocalDate j = du; !j.isAfter(au); j = j.plusDays(1)) {
            List<Caisse> aAppeler = new ArrayList<>();
            for (int i = 0; i < presentes.size(); i++) {
                if (parCaisse.get(i) != null) {
                    aAppeler.add(presentes.get(i));
                }
            }
            /* une caisse absente un jour n'est plus interrogee les jours suivants : la page reste rapide */
            List<Reponse> rs = appelerToutes(aAppeler, routeJour(j));
            for (Reponse r : rs) {
                int i = presentes.indexOf(r.caisse);
                if (r.etat == Etat.OK && r.periode.optJSONObject("rapport") != null) {
                    parCaisse.get(i).add(r.periode.getJSONObject("rapport"));
                } else {
                    absentes.add(r.caisse.libelle + " (" + r.message + ")");
                    parCaisse.set(i, null);
                }
            }
        }
        /* meme regle que la grille : une caisse dont la machine et le domaine sont deja comptes n'est pas repetee */
        java.util.Set<String> vues = new java.util.HashSet<>();
        vues.add(RapportCaisses.cleSource(new JSONObject().put("machine", job.PosteLocal.nomMachine()).put("domaine",
                SondeGelsJournal.domaine())));
        for (int i = 0; i < presentes.size(); i++) {
            List<JSONObject> l = parCaisse.get(i);
            if (l != null && !l.isEmpty() && !vues.add(RapportCaisses.cleSource(l.get(0)))) {
                absentes.add(presentes.get(i).libelle + " (" + Etat.DOUBLON.libelle + ")");
                parCaisse.set(i, null);
            }
            if (parCaisse.get(i) != null) {
                libelles.add(presentes.get(i).libelle);
                sections.add(parCaisse.get(i));
            }
        }
        return RapportJourHtml.htmlSections(libelles, sections, absentes, job.PosteLocal.nomMachine());
    }

    static String encoder(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }
}
