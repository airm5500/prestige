package rest.service.impl;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.MonographieService;
import util.monographie.FichePharmagora;
import util.interactions.InteractionsLocales;
import util.monographie.InteractionsProduits;

/**
 * Lecture des monographies DS Pharmagora. Article -> produit du site par le CIP (UV_parCode, puis qUV si le site
 * renvoie une presentation), puis fiche qPX par rubrique. Les pages sont en ISO-8859-1. Le journal ne cite que des
 * identifiants et des statuts.
 */
@Stateless
public class MonographieServiceImpl implements MonographieService {

    private static final Logger LOG = Logger.getLogger(MonographieServiceImpl.class.getName());
    static final String TROUVE = "TROUVE";
    static final String ABSENT = "ABSENT";
    static final int MAX_INTERACTIONS = 30;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @Override
    public JSONObject etat() {
        JSONArray rub = new JSONArray();
        for (Map.Entry<Integer, String> e : FichePharmagora.RUBRIQUES.entrySet()) {
            rub.put(new JSONObject().put("numero", e.getKey()).put("libelle", e.getValue()));
        }
        return new JSONObject().put("success", true).put("actif", actif())
                .put("interactionsVente", "1".equals(StringUtils.trim(parametre(INTERACTIONS_VENTE, "0"))))
                .put("rubriques", rub);
    }

    @Override
    public JSONObject fiche(String familleId, int rubrique, boolean relire) {
        if (!actif()) {
            return refus("Les monographies sont coupées (paramètre " + ACTIF + ").");
        }
        if (!FichePharmagora.RUBRIQUES.containsKey(rubrique)) {
            return refus("Rubrique inconnue.");
        }
        Object[] art = article(familleId);
        if (art == null) {
            return refus("Article introuvable.");
        }
        String cip = StringUtils.trimToEmpty((String) art[1]);
        try {
            String produit = produit(familleId, cip, relire);
            if (produit == null) {
                return new JSONObject().put("success", true).put("trouve", false).put("cip", cip).put("msg",
                        cip.isEmpty() ? "Cet article n'a pas de code CIP : impossible de chercher sa monographie."
                                : "Aucune monographie trouvée pour le CIP " + cip + ".");
            }
            JSONObject f = ficheProduit(produit, rubrique, relire);
            return new JSONObject().put("success", true).put("trouve", true).put("cip", cip).put("fiche", f)
                    .put("lueLe", f.remove("lueLe")).put("ancienne", f.optBoolean("ancienne"));
        } catch (ServiceIndisponible e) {
            return refus("Le service des monographies ne répond pas. Réessayez plus tard.");
        }
    }

    @Override
    public JSONObject interactions(List<String> familleIds) {
        return interactions(familleIds, false);
    }

    /**
     * {@code enBase} : fiches deja gardees en base seulement, sans jamais interroger le site ni ecrire dans le cache
     * (ecran de vente, support du 08/12 : 2 400 demandes de plus de 5 s, le site ne repondant pas).
     */
    JSONObject interactions(List<String> familleIds, boolean enBase) {
        if (!actif()) {
            return refus("Les monographies sont coupées (paramètre " + ACTIF + ").");
        }
        List<InteractionsProduits.Produit> produits = new ArrayList<>();
        JSONArray sansFiche = new JSONArray();
        boolean indisponible = false;
        int n = 0;
        for (String id : new LinkedHashSet<>(familleIds == null ? List.<String> of() : familleIds)) {
            if (n++ >= MAX_INTERACTIONS) {
                break;
            }
            Object[] art = article(id);
            if (art == null) {
                continue;
            }
            String nom = (String) art[0];
            JSONObject fiche = null;
            if (enBase) {
                String produit = produitEnBase(id, StringUtils.trimToEmpty((String) art[1]));
                fiche = produit == null ? null : ficheEnBase(produit, 3);
            } else if (!indisponible) {
                try {
                    String produit = produit(id, StringUtils.trimToEmpty((String) art[1]), false);
                    fiche = produit == null ? null : ficheProduit(produit, 3, false);
                } catch (ServiceIndisponible e) {
                    indisponible = true;
                }
            }
            if (fiche == null) {
                sansFiche.put(new JSONObject().put("id", id).put("nom", nom));
            } else {
                produits.add(new InteractionsProduits.Produit(id, nom, fiche));
            }
        }
        return new JSONObject().put("success", true).put("alertes", InteractionsProduits.alertes(produits))
                .put("sansFiche", sansFiche).put("indisponible", indisponible);
    }

    @Override
    @SuppressWarnings("unchecked")
    public JSONObject interactionsVente(String venteId) {
        if (!"1".equals(StringUtils.trim(parametre(INTERACTIONS_VENTE, "0")))) {
            return new JSONObject().put("success", true).put("active", false);
        }
        List<String> ids = StringUtils.isBlank(venteId) ? List.of()
                : em.createNativeQuery("SELECT d.lg_FAMILLE_ID FROM t_preenregistrement_detail d"
                        + " WHERE d.lg_PREENREGISTREMENT_ID = ?1 GROUP BY d.lg_FAMILLE_ID ORDER BY MIN(d.dt_CREATED)")
                        .setParameter(1, venteId).getResultList();
        JSONObject r = new JSONObject().put("success", true).put("active", true).put("sansFiche", new JSONArray())
                .put("indisponible", false);
        if (ids.size() < 2) {
            return r.put("alertes", new JSONArray());
        }
        // contre-verification du 09/12 : plus de plafond (herite de l'appel au site), toutes les lignes comptent
        return r.put("alertes", interactionsLocales(ids));
    }

    /**
     * Decisions du 08/12 : la vente lit la seule table locale t_interaction (jamais le site, jamais d'ecriture).
     * Articles -> DCI (t_famille_dci) -> substances et classes (t_interaction_classe) -> couples actifs. Trois requetes
     * au plus, quel que soit le nombre de lignes.
     */
    @SuppressWarnings("unchecked")
    JSONArray interactionsLocales(List<String> familleIds) {
        String in = marques(familleIds.size());
        javax.persistence.Query q = em.createNativeQuery(
                "SELECT f.lg_FAMILLE_ID, f.str_NAME AS nom_article, d.str_NAME AS nom_dci FROM t_famille f"
                        + " LEFT JOIN t_famille_dci fd ON fd.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                        + " AND (fd.str_STATUT IS NULL OR fd.str_STATUT = 'enable')"
                        + " LEFT JOIN t_dci d ON d.lg_DCI_ID = fd.lg_DCI_ID AND (d.str_STATUT IS NULL OR d.str_STATUT = 'enable')"
                        + " WHERE f.lg_FAMILLE_ID IN (" + in + ")");
        for (int i = 0; i < familleIds.size(); i++) {
            q.setParameter(i + 1, familleIds.get(i));
        }
        Map<String, String> noms = new java.util.HashMap<>();
        Map<String, List<String>> dcis = new java.util.HashMap<>();
        for (Object[] l : (List<Object[]>) q.getResultList()) {
            String id = String.valueOf(l[0]);
            noms.put(id, l[1] == null ? "" : String.valueOf(l[1]));
            List<String> d = dcis.computeIfAbsent(id, k -> new ArrayList<>());
            if (l[2] != null && !String.valueOf(l[2]).isBlank()) {
                d.add(String.valueOf(l[2]));
            }
        }
        List<String> tous = new ArrayList<>();
        dcis.values().forEach(tous::addAll);
        java.util.Set<String> substances = InteractionsLocales.clesSubstances(tous);
        if (substances.isEmpty()) {
            return new JSONArray();
        }
        Map<String, List<String[]>> classes = new java.util.HashMap<>();
        List<String> lc = new ArrayList<>(substances);
        javax.persistence.Query qc = em.createNativeQuery(
                "SELECT DISTINCT str_CLE_DCI, str_CLE_CLASSE, str_LIBELLE_CLASSE FROM t_interaction_classe"
                        + " WHERE str_CLE_DCI IN (" + marques(lc.size()) + ") ORDER BY str_CLE_DCI, str_CLE_CLASSE");
        for (int i = 0; i < lc.size(); i++) {
            qc.setParameter(i + 1, lc.get(i));
        }
        java.util.Set<String> cles = new LinkedHashSet<>(substances);
        for (Object[] l : (List<Object[]>) qc.getResultList()) {
            List<String[]> c = classes.computeIfAbsent(String.valueOf(l[0]), k -> new ArrayList<>());
            if (c.stream().noneMatch(x -> x[0].equals(String.valueOf(l[1])))) {
                c.add(new String[] { String.valueOf(l[1]), String.valueOf(l[2]) });
            }
            cles.add(String.valueOf(l[1]));
        }
        List<InteractionsLocales.Produit> produits = new ArrayList<>();
        for (String id : familleIds) {
            if (!noms.containsKey(id)) {
                continue;
            }
            InteractionsLocales.Produit p = new InteractionsLocales.Produit(id, noms.get(id));
            InteractionsLocales.completer(p, dcis.get(id), classes);
            produits.add(p);
        }
        List<String> lk = new ArrayList<>(cles);
        String ink = marques(lk.size());
        int n = lk.size();
        javax.persistence.Query qi = em.createNativeQuery("SELECT lg_INTERACTION_ID, str_TYPE_A, str_CLE_A,"
                + " str_LIBELLE_A, str_TYPE_B, str_CLE_B, str_LIBELLE_B, int_GRAVITE, str_ANALYSE, str_CONSEIL,"
                + " str_SOURCE, bool_A_RELIRE, bool_ACTIF FROM t_interaction"
                + " WHERE (bool_ACTIF = 1 OR str_SOURCE <> 'MAYITE') AND str_CLE_A IN (" + ink + ") AND str_CLE_B IN ("
                + marques(n, n) + ")");
        for (int i = 0; i < n; i++) {
            qi.setParameter(i + 1, lk.get(i));
            qi.setParameter(n + i + 1, lk.get(i));
        }
        // decision du 09/12 : l'officine prime. Une ligne d'une autre source que Mayite (saisie, fichier, depart),
        // active ou non, masque les lignes Mayite du meme couple.
        List<Object[]> lues = (List<Object[]>) qi.getResultList();
        java.util.Set<String> officine = new java.util.HashSet<>();
        for (Object[] l : lues) {
            if (!"MAYITE".equals(s(l[10]))) {
                officine.add(paire(InteractionsLocales.typee(s(l[1]), s(l[2])),
                        InteractionsLocales.typee(s(l[4]), s(l[5]))));
            }
        }
        List<InteractionsLocales.Couple> couples = new ArrayList<>();
        for (Object[] l : lues) {
            if (!InteractionsLocales.vrai(l[12]) || ("MAYITE".equals(s(l[10])) && officine.contains(
                    paire(InteractionsLocales.typee(s(l[1]), s(l[2])), InteractionsLocales.typee(s(l[4]), s(l[5])))))) {
                continue;
            }
            couples.add(new InteractionsLocales.Couple(s(l[0]), s(l[1]), s(l[2]), s(l[3]), s(l[4]), s(l[5]), s(l[6]),
                    l[7] == null ? 1 : ((Number) l[7]).intValue(), s(l[8]), s(l[9]), s(l[10]),
                    InteractionsLocales.vrai(l[11])));
        }
        return InteractionsLocales.alertes(produits, couples);
    }

    private static String paire(String a, String b) {
        return a.compareTo(b) <= 0 ? a + " " + b : b + " " + a;
    }

    private static String s(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static String marques(int n) {
        return marques(n, 0);
    }

    /** « ?k+1, ?k+2, ... » : n parametres numerotes a partir de k + 1. */
    private static String marques(int n, int k) {
        StringBuilder sb = new StringBuilder();
        for (int i = 1; i <= n; i++) {
            sb.append(i > 1 ? ", " : "").append('?').append(k + i);
        }
        return sb.toString();
    }

    /** Produit du site deja connu pour cet article (meme CIP), sans interroger le site. */
    @SuppressWarnings("unchecked")
    String produitEnBase(String familleId, String cip) {
        List<Object[]> r = em.createNativeQuery(
                "SELECT str_PRODUIT, str_STATUT, str_CIP FROM t_monographie_produit" + " WHERE lg_FAMILLE_ID = ?1")
                .setParameter(1, familleId).getResultList();
        return !r.isEmpty() && cip.equals(r.get(0)[2]) && TROUVE.equals(r.get(0)[1]) ? (String) r.get(0)[0] : null;
    }

    /** Fiche gardee en base pour cette rubrique, meme ancienne (aucune relecture du site), ou null. */
    @SuppressWarnings("unchecked")
    JSONObject ficheEnBase(String produit, int rubrique) {
        List<Object> r = em
                .createNativeQuery(
                        "SELECT txt_CONTENU FROM t_monographie WHERE str_PRODUIT = ?1" + " AND int_RUBRIQUE = ?2")
                .setParameter(1, produit).setParameter(2, rubrique).getResultList();
        return r.isEmpty() || r.get(0) == null ? null : new JSONObject(String.valueOf(r.get(0)));
    }

    /* ------------------------------------------------------------------ produit du site */

    @SuppressWarnings("unchecked")
    private Object[] article(String familleId) {
        if (StringUtils.isBlank(familleId)) {
            return null;
        }
        List<Object[]> r = em.createNativeQuery("SELECT str_NAME, int_CIP FROM t_famille WHERE lg_FAMILLE_ID = ?1")
                .setParameter(1, familleId).getResultList();
        return r.isEmpty() ? null : r.get(0);
    }

    @SuppressWarnings("unchecked")
    String produit(String familleId, String cip, boolean relire) throws ServiceIndisponible {
        List<Object[]> r = em
                .createNativeQuery("SELECT str_PRODUIT, str_STATUT, str_CIP, dt_RECHERCHE"
                        + " FROM t_monographie_produit WHERE lg_FAMILLE_ID = ?1")
                .setParameter(1, familleId).getResultList();
        if (!r.isEmpty() && cip.equals(r.get(0)[2])) {
            Object[] l = r.get(0);
            if (TROUVE.equals(l[1])) {
                return (String) l[0]; /* « Relire » relit la fiche, pas la correspondance CIP -> produit */
            }
            if (!relire && frais((Date) l[3])) {
                return null; /* recherche infructueuse recente : on ne repose pas la question au site */
            }
        }
        String produit = null;
        if (cip.matches("[0-9A-Za-z]{4,20}")) {
            JSONObject t = FichePharmagora.lireRecherche(lire("UV_parCode.php3?Chercher=" + cip));
            if (t != null && t.has("produit")) {
                produit = t.getString("produit");
            } else if (t != null && t.has("presentation") && t.getString("presentation").matches("[0-9A-Za-z]{1,30}")) {
                JSONObject u = FichePharmagora.lireRecherche(lire("qUV.php3?cbCuvSemp=" + t.getString("presentation")));
                produit = u == null ? null : u.optString("produit", null);
            }
        }
        if (produit != null && !produit.matches("[0-9A-Za-z]{1,20}")) {
            produit = null;
        }
        em.createNativeQuery("INSERT INTO t_monographie_produit (lg_FAMILLE_ID, str_CIP, str_PRODUIT, str_STATUT,"
                + " dt_RECHERCHE) VALUES (?1, ?2, ?3, ?4, NOW()) ON DUPLICATE KEY UPDATE str_CIP = VALUES(str_CIP),"
                + " str_PRODUIT = VALUES(str_PRODUIT), str_STATUT = VALUES(str_STATUT), dt_RECHERCHE = NOW()")
                .setParameter(1, familleId).setParameter(2, StringUtils.left(cip, 20)).setParameter(3, produit)
                .setParameter(4, produit == null ? ABSENT : TROUVE).executeUpdate();
        LOG.log(Level.INFO, "Monographie : article {0} -> {1}", new Object[] { familleId, produit });
        return produit;
    }

    /* ------------------------------------------------------------------ fiches */

    @SuppressWarnings("unchecked")
    JSONObject ficheProduit(String produit, int rubrique, boolean relire) throws ServiceIndisponible {
        List<Object[]> r = em
                .createNativeQuery("SELECT txt_CONTENU, dt_LECTURE FROM t_monographie"
                        + " WHERE str_PRODUIT = ?1 AND int_RUBRIQUE = ?2")
                .setParameter(1, produit).setParameter(2, rubrique).getResultList();
        JSONObject cache = r.isEmpty() ? null : new JSONObject((String) r.get(0)[0]);
        Date lue = r.isEmpty() ? null : (Date) r.get(0)[1];
        if (cache != null && !relire && frais(lue)) {
            return cache.put("lueLe", lue.getTime());
        }
        String html;
        try {
            html = lire("qPX.php3?cbCprod=" + produit + "&curRub=" + rubrique);
        } catch (ServiceIndisponible e) {
            if (cache != null) {
                return cache.put("lueLe", lue.getTime()).put("ancienne", true);
            }
            throw e;
        }
        JSONObject f = FichePharmagora.lireFiche(html, rubrique);
        em.createNativeQuery("INSERT INTO t_monographie (str_PRODUIT, int_RUBRIQUE, str_TITRE, txt_CONTENU,"
                + " dt_LECTURE) VALUES (?1, ?2, ?3, ?4, NOW()) ON DUPLICATE KEY UPDATE str_TITRE = VALUES(str_TITRE),"
                + " txt_CONTENU = VALUES(txt_CONTENU), dt_LECTURE = NOW()").setParameter(1, produit)
                .setParameter(2, rubrique).setParameter(3, StringUtils.left(f.optString("titre"), 200))
                .setParameter(4, f.toString()).executeUpdate();
        return f.put("lueLe", System.currentTimeMillis());
    }

    /* ------------------------------------------------------------------ site */

    static final class ServiceIndisponible extends Exception {
        private static final long serialVersionUID = 1L;

        ServiceIndisponible(String m) {
            super(m);
        }
    }

    String lire(String chemin) throws ServiceIndisponible {
        String base = StringUtils.trimToEmpty(parametre(URL, ""));
        if (!base.matches("(?i)https?://.+")) {
            throw new ServiceIndisponible("adresse non configuree");
        }
        if (!base.endsWith("/")) {
            base += "/";
        }
        int delai = Math.max(2, Math.min(60, entier(parametre(DELAI, "8"), 8)));
        try {
            HttpResponse<byte[]> rep = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(delai))
                    .followRedirects(HttpClient.Redirect.NORMAL).build().send(HttpRequest
                            .newBuilder(URI.create(base + chemin)).timeout(Duration.ofSeconds(delai)).GET().build(),
                            HttpResponse.BodyHandlers.ofByteArray());
            if (rep.statusCode() != 200) {
                LOG.log(Level.WARNING, "Monographie : statut {0}", rep.statusCode());
                throw new ServiceIndisponible("statut " + rep.statusCode());
            }
            return new String(rep.body(), StandardCharsets.ISO_8859_1);
        } catch (IOException | IllegalArgumentException e) {
            LOG.log(Level.WARNING, "Monographie : service injoignable ({0})", e.getClass().getSimpleName());
            throw new ServiceIndisponible(e.getClass().getSimpleName());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ServiceIndisponible("interrompu");
        }
    }

    /* ------------------------------------------------------------------ outils */

    private boolean actif() {
        return "1".equals(StringUtils.trim(parametre(ACTIF, "0")));
    }

    private boolean frais(Date d) {
        int jours = Math.max(1, entier(parametre(JOURS, "30"), 30));
        return d != null && System.currentTimeMillis() - d.getTime() < jours * 86_400_000L;
    }

    private static int entier(String v, int defaut) {
        try {
            return Integer.parseInt(StringUtils.trim(v));
        } catch (NumberFormatException | NullPointerException e) {
            return defaut;
        }
    }

    @SuppressWarnings("unchecked")
    private String parametre(String cle, String defaut) {
        List<Object> r = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                .setParameter(1, cle).getResultList();
        return r.isEmpty() || r.get(0) == null ? defaut : String.valueOf(r.get(0));
    }

    private static JSONObject refus(String m) {
        return new JSONObject().put("success", false).put("msg", m);
    }
}
