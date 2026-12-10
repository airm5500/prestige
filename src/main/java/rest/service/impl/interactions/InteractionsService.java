package rest.service.impl.interactions;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import util.interactions.InteractionsLocales;
import util.interactions.MiseAJourMayite;
import util.interactions.TexteInteractions;

/**
 * Interactions en local (decisions du 08/12/2026) : base de la mise a jour Mayite (chaque methode, sa transaction),
 * journal t_interaction_maj, menu « Interactions » (liste, saisie, relecture, activation), import de fichier,
 * propositions de DCI pour l'onglet « Gestion DCI ». Jamais appele par la vente. Aucun texte de monographie n'est
 * journalise.
 */
@Stateless
public class InteractionsService {

    public static final String PRIVILEGE = "P_INTERACTIONS_REGLES";
    public static final String MAYITE = "MAYITE";
    public static final String FICHIER = "FICHIER";
    public static final String OFFICINE = "OFFICINE";
    static final String REPRISE = "KEY_INTERACTIONS_MAJ_REPRISE";
    /** Une mise a jour « en cours » plus vieille est consideree comme abandonnee (serveur arrete). */
    static final long EN_COURS_MAX_MS = 12L * 3600_000L;
    static final int PAGE_MAX = 200;

    @PersistenceContext(unitName = "JTA_UNIT")
    EntityManager em;

    /* ================================================================ mise a jour Mayite : depot */

    /** cle -> {type, libelle} : substances (t_dci, 4 lettres au moins), classes et membres des couples existants. */
    @SuppressWarnings("unchecked")
    public Map<String, String[]> connus() {
        Map<String, String[]> m = new LinkedHashMap<>();
        for (Object o : em.createNativeQuery(
                "SELECT str_NAME FROM t_dci WHERE (str_STATUT IS NULL OR str_STATUT = 'enable') ORDER BY str_NAME")
                .getResultList()) {
            for (String[] s : InteractionsLocales.substances(String.valueOf(o))) {
                if (s[0].length() >= 4) {
                    m.putIfAbsent(s[0], new String[] { InteractionsLocales.DCI, s[1] });
                }
            }
        }
        List<Object[]> classes = em
                .createNativeQuery("SELECT str_CLE_DCI, str_LIBELLE_DCI, str_CLE_CLASSE,"
                        + " str_LIBELLE_CLASSE FROM t_interaction_classe ORDER BY str_CLE_CLASSE, str_CLE_DCI")
                .getResultList();
        List<Object[]> couples = em.createNativeQuery("SELECT str_TYPE_A, str_CLE_A, str_LIBELLE_A, str_TYPE_B,"
                + " str_CLE_B, str_LIBELLE_B FROM t_interaction WHERE str_SOURCE <> 'MAYITE' ORDER BY str_CLE_A")
                .getResultList();
        // toutes les substances d'abord, les classes ensuite : une classe homonyme d'une substance ne la remplace
        // jamais, quel que soit l'ordre des lignes (le texte Mayite cite la substance ; contre-verification du 10/12)
        for (Object[] l : classes) {
            m.putIfAbsent(s(l[0]), new String[] { InteractionsLocales.DCI, s(l[1]) });
        }
        for (boolean classe : new boolean[] { false, true }) {
            for (Object[] l : couples) {
                for (int i : new int[] { 0, 3 }) {
                    if (InteractionsLocales.CLASSE.equals(type(s(l[i]))) == classe) {
                        m.putIfAbsent(s(l[i + 1]), new String[] { type(s(l[i])), s(l[i + 2]) });
                    }
                }
            }
            if (!classe) {
                for (Object[] l : classes) {
                    m.putIfAbsent(s(l[2]), new String[] { InteractionsLocales.CLASSE, s(l[3]) });
                }
            }
        }
        m.remove("");
        return m;
    }

    @SuppressWarnings("unchecked")
    public List<String[]> dciUtilisees() {
        Map<String, String[]> r = new LinkedHashMap<>();
        for (Object o : em.createNativeQuery("SELECT DISTINCT d.str_NAME FROM t_famille_dci fd"
                + " JOIN t_dci d ON d.lg_DCI_ID = fd.lg_DCI_ID AND (d.str_STATUT IS NULL OR d.str_STATUT = 'enable')"
                + " JOIN t_famille f ON f.lg_FAMILLE_ID = fd.lg_FAMILLE_ID AND f.str_STATUT = 'enable'"
                + " WHERE fd.str_STATUT IS NULL OR fd.str_STATUT = 'enable' ORDER BY d.str_NAME").getResultList()) {
            String nom = s(o).trim();
            String c = InteractionsLocales.cle(nom);
            if (c.length() >= 2) {
                r.putIfAbsent(c, new String[] { c, nom });
            }
        }
        return new ArrayList<>(r.values());
    }

    @SuppressWarnings("unchecked")
    public List<String[]> articlesSansDci() {
        List<String[]> r = new ArrayList<>();
        for (Object[] l : (List<Object[]>) em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.str_NAME FROM t_famille f"
                + " WHERE f.str_STATUT = 'enable' AND NOT EXISTS (SELECT 1 FROM t_famille_dci fd"
                + " JOIN t_dci d ON d.lg_DCI_ID = fd.lg_DCI_ID AND (d.str_STATUT IS NULL OR d.str_STATUT = 'enable')"
                + " WHERE fd.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND (fd.str_STATUT IS NULL OR fd.str_STATUT = 'enable'))"
                + " AND NOT EXISTS (SELECT 1 FROM t_interaction_proposition_dci p WHERE p.lg_FAMILLE_ID = f.lg_FAMILLE_ID)"
                + " ORDER BY f.lg_FAMILLE_ID").getResultList()) {
            r.add(new String[] { s(l[0]), s(l[1]) });
        }
        return r;
    }

    @SuppressWarnings("unchecked")
    public String empreinte(String cleDci) {
        List<Object> r = em.createNativeQuery(
                "SELECT MAX(str_EMPREINTE) FROM t_interaction" + " WHERE str_SOURCE = 'MAYITE' AND str_ORIGINE = ?1")
                .setParameter(1, cleDci).getResultList();
        return r.isEmpty() || r.get(0) == null ? null : s(r.get(0));
    }

    public int couples(String cleDci) {
        Object n = em.createNativeQuery("SELECT COUNT(*) FROM t_interaction WHERE str_SOURCE = 'MAYITE'"
                + " AND str_ORIGINE = ?1 AND bool_ACTIF = 1").setParameter(1, cleDci).getSingleResult();
        return ((Number) n).intValue();
    }

    /**
     * Couples tires de la page Mayite d'une DCI. Un couple relu par l'officine (plus « a relire ») n'est jamais
     * modifie. Un couple deja tire d'une autre page ne prend que la gravite plus forte. Les couples de cette page qui
     * n'y sont plus sont desactives. {crees, modifies, inchanges}.
     */
    @SuppressWarnings("unchecked")
    public int[] enregistrer(String cleDci, String libelleDci, String ref, String empreinte,
            List<TexteInteractions.Trouve> trouves) {
        int[] n = new int[3];
        Date maintenant = new Date();
        Set<String> vus = new HashSet<>();
        for (TexteInteractions.Trouve t : trouves) {
            String[] a = { InteractionsLocales.DCI, cleDci, borne(libelleDci, 120) };
            String[] b = { t.type, t.cle, borne(t.libelle, 120) };
            if (InteractionsLocales.inverser(a[0], a[1], b[0], b[1])) {
                String[] x = a;
                a = b;
                b = x;
            }
            List<Object[]> l = em
                    .createNativeQuery("SELECT lg_INTERACTION_ID, int_GRAVITE, bool_A_RELIRE, str_ORIGINE,"
                            + " bool_ACTIF, str_EXTRAIT FROM t_interaction WHERE str_CLE_A = ?1 AND str_CLE_B = ?2"
                            + " AND str_TYPE_A = ?3 AND str_TYPE_B = ?4 AND str_SOURCE = 'MAYITE'")
                    .setParameter(1, a[1]).setParameter(2, b[1]).setParameter(3, a[0]).setParameter(4, b[0])
                    .getResultList();
            String extrait = borne(t.extrait, 500);
            if (l.isEmpty()) {
                String id = UUID.randomUUID().toString();
                vus.add(id);
                em.createNativeQuery(
                        "INSERT INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A,"
                                + " str_TYPE_B, str_CLE_B, str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_ANALYSE, str_CONSEIL,"
                                + " str_SOURCE, str_REF_SOURCE, str_ORIGINE, str_EXTRAIT, str_EMPREINTE, bool_ACTIF,"
                                + " bool_A_RELIRE, dt_SOURCE, dt_CREATED) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, NULL,"
                                + " 'MAYITE', ?11, ?12, ?13, ?14, 1, 1, ?15, ?15)")
                        .setParameter(1, id).setParameter(2, a[0]).setParameter(3, a[1]).setParameter(4, a[2])
                        .setParameter(5, b[0]).setParameter(6, b[1]).setParameter(7, b[2]).setParameter(8, t.gravite)
                        .setParameter(9, InteractionsLocales.niveau(t.gravite)).setParameter(10, extrait)
                        .setParameter(11, ref).setParameter(12, cleDci).setParameter(13, extrait)
                        .setParameter(14, empreinte).setParameter(15, maintenant).executeUpdate();
                n[0]++;
                continue;
            }
            Object[] x = l.get(0);
            String id = s(x[0]);
            vus.add(id);
            int g = ((Number) x[1]).intValue();
            boolean aRelire = InteractionsLocales.vrai(x[2]), actif = InteractionsLocales.vrai(x[4]);
            boolean memePage = cleDci.equals(s(x[3]));
            if (!aRelire) {
                n[2]++;
            } else if (memePage && (g != t.gravite || !actif || !extrait.equals(s(x[5])))) {
                n[maj(id, t.gravite, extrait, ref, null, maintenant) == 1 ? 1 : 2]++;
            } else if (!memePage && (!actif || t.gravite > g)) {
                // couple retire par sa page d'origine mais encore cite ici : cette page le reprend (contre-verification
                // du 09/12, point 5)
                n[maj(id, actif ? Math.max(g, t.gravite) : t.gravite, extrait, actif ? "" : ref, actif ? null : cleDci,
                        maintenant) == 1 ? 1 : 2]++;
            } else {
                n[2]++;
            }
        }
        for (Object[] o : (List<Object[]>) em
                .createNativeQuery("SELECT lg_INTERACTION_ID, str_CLE_A, str_CLE_B FROM t_interaction"
                        + " WHERE str_SOURCE = 'MAYITE' AND str_ORIGINE = ?1 AND bool_ACTIF = 1 AND bool_A_RELIRE = 1")
                .setParameter(1, cleDci).getResultList()) {
            if (!vus.contains(s(o[0]))) {
                // bool_A_RELIRE = 1 dans la condition : une decision de l'officine prise entre la lecture et
                // l'ecriture n'est pas ecrasee (point 3)
                if (em.createNativeQuery("UPDATE t_interaction SET bool_ACTIF = 0, dt_UPDATED = ?2"
                        + " WHERE lg_INTERACTION_ID = ?1 AND bool_A_RELIRE = 1").setParameter(1, s(o[0]))
                        .setParameter(2, maintenant).executeUpdate() == 1) {
                    n[1]++;
                }
                // l'autre membre a peut-etre sa propre page qui cite encore le couple : elle sera relue (point 5)
                String autre = cleDci.equals(s(o[1])) ? s(o[2]) : s(o[1]);
                em.createNativeQuery("UPDATE t_interaction SET str_EMPREINTE = NULL WHERE str_SOURCE = 'MAYITE'"
                        + " AND str_ORIGINE = ?1").setParameter(1, autre).executeUpdate();
            }
        }
        em.createNativeQuery(
                "UPDATE t_interaction SET str_EMPREINTE = ?2 WHERE str_SOURCE = 'MAYITE'" + " AND str_ORIGINE = ?1")
                .setParameter(1, cleDci).setParameter(2, empreinte).executeUpdate();
        return n;
    }

    /** Mise a jour d'un couple encore « a relire » (sinon rien : 0) ; origine non nulle : la page qui le reprend. */
    private int maj(String id, int gravite, String extrait, String ref, String origine, Date d) {
        return em.createNativeQuery("UPDATE t_interaction SET int_GRAVITE = ?2, str_NIVEAU = ?3, str_ANALYSE = ?4,"
                + " str_EXTRAIT = ?4, bool_ACTIF = 1, str_REF_SOURCE = COALESCE(NULLIF(?5, ''), str_REF_SOURCE),"
                + " str_ORIGINE = COALESCE(NULLIF(?7, ''), str_ORIGINE), dt_SOURCE = ?6, dt_UPDATED = ?6"
                + " WHERE lg_INTERACTION_ID = ?1 AND bool_A_RELIRE = 1").setParameter(1, id).setParameter(2, gravite)
                .setParameter(3, InteractionsLocales.niveau(gravite)).setParameter(4, extrait).setParameter(5, ref)
                .setParameter(6, d).setParameter(7, origine == null ? "" : origine).executeUpdate();
    }

    public void proposer(String familleId, String nomDci, String ref, String nomSource) {
        em.createNativeQuery("INSERT IGNORE INTO t_interaction_proposition_dci (lg_FAMILLE_ID, str_NOM_DCI,"
                + " str_REF_SOURCE, str_NOM_SOURCE, dt_CREATED) VALUES (?1, ?2, ?3, ?4, ?5)").setParameter(1, familleId)
                .setParameter(2, borne(nomDci, 120)).setParameter(3, ref).setParameter(4, borne(nomSource, 200))
                .setParameter(5, new Date()).executeUpdate();
    }

    public String reprise() {
        return parametre(REPRISE, "");
    }

    public void reprise(String point) {
        em.createNativeQuery("UPDATE t_parameters SET str_VALUE = ?2, dt_UPDATED = NOW() WHERE str_KEY = ?1")
                .setParameter(1, REPRISE).setParameter(2, borne(point, 254)).executeUpdate();
    }

    /* ================================================================ journal */

    /** Nouvelle ligne EN_COURS, ou null si une mise a jour de cette origine tourne deja. */
    @SuppressWarnings("unchecked")
    public String commencer(String origine, String declencheur, String userId) {
        List<Object> r = em.createNativeQuery("SELECT dt_DEBUT FROM t_interaction_maj WHERE str_ORIGINE = ?1"
                + " AND str_ETAT = 'EN_COURS' ORDER BY dt_DEBUT DESC").setParameter(1, origine).getResultList();
        if (!r.isEmpty() && System.currentTimeMillis() - ((Date) r.get(0)).getTime() < EN_COURS_MAX_MS) {
            return null;
        }
        em.createNativeQuery("UPDATE t_interaction_maj SET str_ETAT = 'ABANDONNEE', dt_FIN = NOW()"
                + " WHERE str_ORIGINE = ?1 AND str_ETAT = 'EN_COURS'").setParameter(1, origine).executeUpdate();
        String id = UUID.randomUUID().toString();
        em.createNativeQuery("INSERT INTO t_interaction_maj (lg_MAJ_ID, str_ORIGINE, str_DECLENCHEUR, lg_USER_ID,"
                + " dt_DEBUT, str_ETAT) VALUES (?1, ?2, ?3, ?4, ?5, 'EN_COURS')").setParameter(1, id)
                .setParameter(2, origine).setParameter(3, declencheur).setParameter(4, userId)
                .setParameter(5, new Date()).executeUpdate();
        return id;
    }

    public void terminer(String id, MiseAJourMayite.Bilan b) {
        em.createNativeQuery("UPDATE t_interaction_maj SET dt_FIN = ?2, str_ETAT = ?3, int_LUES = ?4, int_CREES = ?5,"
                + " int_MODIFIEES = ?6, int_INCHANGEES = ?7, int_PROPOSITIONS = ?8, int_ERREURS = ?9,"
                + " str_MESSAGE = ?10 WHERE lg_MAJ_ID = ?1").setParameter(1, id).setParameter(2, new Date())
                .setParameter(3, b.etat).setParameter(4, b.lues).setParameter(5, b.crees).setParameter(6, b.modifiees)
                .setParameter(7, b.inchangees).setParameter(8, b.propositions).setParameter(9, b.erreurs)
                .setParameter(10, borne(b.message, 500)).executeUpdate();
    }

    /** Vrai si une mise a jour Mayite programmee a deja eu lieu aujourd'hui. */
    public boolean faiteAujourdhui() {
        Object n = em.createNativeQuery("SELECT COUNT(*) FROM t_interaction_maj WHERE str_ORIGINE = 'MAYITE'"
                + " AND str_DECLENCHEUR = 'SEMAINE' AND dt_DEBUT >= CURDATE()").getSingleResult();
        return ((Number) n).intValue() > 0;
    }

    @SuppressWarnings("unchecked")
    public JSONObject journal() {
        JSONArray a = new JSONArray();
        for (Object[] l : (List<Object[]>) em.createNativeQuery("SELECT lg_MAJ_ID, str_ORIGINE, str_DECLENCHEUR,"
                + " dt_DEBUT, dt_FIN, str_ETAT, int_LUES, int_CREES, int_MODIFIEES, int_INCHANGEES, int_PROPOSITIONS,"
                + " int_ERREURS, str_MESSAGE FROM t_interaction_maj ORDER BY dt_DEBUT DESC LIMIT 20").getResultList()) {
            a.put(new JSONObject().put("id", s(l[0])).put("origine", s(l[1])).put("declencheur", s(l[2]))
                    .put("debut", date(l[3])).put("fin", date(l[4])).put("etat", s(l[5])).put("lues", l[6])
                    .put("crees", l[7]).put("modifiees", l[8]).put("inchangees", l[9]).put("propositions", l[10])
                    .put("erreurs", l[11]).put("message", s(l[12])));
        }
        return new JSONObject().put("success", true).put("data", a);
    }

    /* ================================================================ menu « Interactions » */

    /** Couples filtres : texte (libelles), gravite minimale, a relire, source, actifs ; page de 200 au plus. */
    @SuppressWarnings("unchecked")
    public JSONObject lister(String texte, int graviteMin, String relire, String source, String actif, int debut,
            int nombre) {
        StringBuilder w = new StringBuilder(" WHERE int_GRAVITE >= ?1");
        List<Object> p = new ArrayList<>();
        p.add(Math.max(0, graviteMin));
        String c = InteractionsLocales.cle(texte);
        if (!c.isEmpty()) {
            p.add("%" + c + "%");
            w.append(" AND (str_CLE_A LIKE ?").append(p.size()).append(" OR str_CLE_B LIKE ?").append(p.size())
                    .append(")");
        }
        if ("1".equals(relire) || "0".equals(relire)) {
            p.add(Integer.parseInt(relire));
            w.append(" AND bool_A_RELIRE = ?").append(p.size());
        }
        if (!StringUtils.isBlank(source)) {
            p.add(source.trim());
            w.append(" AND str_SOURCE = ?").append(p.size());
        }
        if ("1".equals(actif) || "0".equals(actif)) {
            p.add(Integer.parseInt(actif));
            w.append(" AND bool_ACTIF = ?").append(p.size());
        }
        Query qn = em.createNativeQuery("SELECT COUNT(*) FROM t_interaction" + w);
        Query q = em.createNativeQuery("SELECT lg_INTERACTION_ID, str_TYPE_A, str_LIBELLE_A, str_TYPE_B, str_LIBELLE_B,"
                + " int_GRAVITE, str_NIVEAU, str_ANALYSE, str_CONSEIL, str_SOURCE, str_EXTRAIT, bool_ACTIF,"
                + " bool_A_RELIRE, dt_UPDATED, dt_CREATED, str_CLE_A, str_CLE_B FROM t_interaction" + w
                + " ORDER BY int_GRAVITE DESC, str_CLE_A, str_CLE_B, str_SOURCE");
        for (int i = 0; i < p.size(); i++) {
            qn.setParameter(i + 1, p.get(i));
            q.setParameter(i + 1, p.get(i));
        }
        q.setFirstResult(Math.max(0, debut)).setMaxResults(Math.max(1, Math.min(PAGE_MAX, nombre)));
        JSONArray a = new JSONArray();
        for (Object[] l : (List<Object[]>) q.getResultList()) {
            a.put(ligne(l));
        }
        return new JSONObject().put("success", true).put("total", ((Number) qn.getSingleResult()).intValue())
                .put("data", a);
    }

    private static JSONObject ligne(Object[] l) {
        return new JSONObject().put("id", s(l[0])).put("typeA", s(l[1])).put("libelleA", s(l[2])).put("typeB", s(l[3]))
                .put("libelleB", s(l[4])).put("gravite", ((Number) l[5]).intValue()).put("niveau", s(l[6]))
                .put("analyse", s(l[7])).put("conseil", s(l[8])).put("source", s(l[9])).put("extrait", s(l[10]))
                .put("actif", InteractionsLocales.vrai(l[11])).put("aRelire", InteractionsLocales.vrai(l[12]))
                .put("modifie", date(l[13] != null ? l[13] : l[14])).put("cleA", s(l[15])).put("cleB", s(l[16]));
    }

    /**
     * Saisie du menu. Sans id : nouveau couple de l'officine. Avec id : correction ; le couple est alors relu (une mise
     * a jour Mayite ne le touchera plus). Refus : libelle vide, gravite hors 1-4, couple deja saisi par l'officine.
     */
    @SuppressWarnings("unchecked")
    public JSONObject enregistrer(JSONObject c, String userId) {
        String la = StringUtils.trimToEmpty(c.optString("libelleA")),
                lb = StringUtils.trimToEmpty(c.optString("libelleB"));
        String ta = type(c.optString("typeA")), tb = type(c.optString("typeB"));
        int g = c.optInt("gravite", 0);
        String ka = InteractionsLocales.cle(la), kb = InteractionsLocales.cle(lb);
        if (ka.isEmpty() || kb.isEmpty()) {
            return refus("Saisissez les deux substances ou classes.");
        }
        if (ka.length() > 120 || kb.length() > 120) {
            return refus("Libellé trop long (120 caractères au plus).");
        }
        if (g < 1 || g > 4) {
            return refus("Choisissez le niveau.");
        }
        if (InteractionsLocales.inverser(ta, ka, tb, kb)) {
            String[] x = { ta, ka, la };
            ta = tb;
            ka = kb;
            la = lb;
            tb = x[0];
            kb = x[1];
            lb = x[2];
        }
        String analyse = borne(StringUtils.trimToNull(c.optString("analyse")), 1000);
        String conseil = borne(StringUtils.trimToNull(c.optString("conseil")), 1000);
        String id = StringUtils.trimToNull(c.optString("id"));
        Date d = new Date();
        if (id == null) {
            List<Object> dj = em
                    .createNativeQuery("SELECT lg_INTERACTION_ID FROM t_interaction WHERE str_CLE_A = ?1"
                            + " AND str_CLE_B = ?2 AND str_TYPE_A = ?3 AND str_TYPE_B = ?4 AND str_SOURCE = 'OFFICINE'")
                    .setParameter(1, ka).setParameter(2, kb).setParameter(3, ta).setParameter(4, tb).getResultList();
            if (!dj.isEmpty()) {
                return refus("Ce couple est déjà saisi par l'officine : corrigez-le dans la liste.");
            }
            id = UUID.randomUUID().toString();
            em.createNativeQuery("INSERT INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A,"
                    + " str_TYPE_B, str_CLE_B, str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_ANALYSE, str_CONSEIL,"
                    + " str_SOURCE, bool_ACTIF, bool_A_RELIRE, lg_USER_ID, dt_CREATED) VALUES (?1, ?2, ?3, ?4, ?5, ?6,"
                    + " ?7, ?8, ?9, ?10, ?11, 'OFFICINE', 1, 0, ?12, ?13)").setParameter(1, id).setParameter(2, ta)
                    .setParameter(3, ka).setParameter(4, la).setParameter(5, tb).setParameter(6, kb).setParameter(7, lb)
                    .setParameter(8, g).setParameter(9, InteractionsLocales.niveau(g)).setParameter(10, analyse)
                    .setParameter(11, conseil).setParameter(12, userId).setParameter(13, d).executeUpdate();
        } else {
            List<Object> autre = em.createNativeQuery("SELECT i.lg_INTERACTION_ID FROM t_interaction i"
                    + " JOIN t_interaction m ON m.lg_INTERACTION_ID = ?1 WHERE i.str_CLE_A = ?2 AND i.str_CLE_B = ?3"
                    + " AND i.str_TYPE_A = ?4 AND i.str_TYPE_B = ?5 AND i.str_SOURCE = m.str_SOURCE"
                    + " AND i.lg_INTERACTION_ID <> ?1").setParameter(1, id).setParameter(2, ka).setParameter(3, kb)
                    .setParameter(4, ta).setParameter(5, tb).getResultList();
            if (!autre.isEmpty()) {
                return refus("Ce couple existe déjà pour cette source.");
            }
            int n = em.createNativeQuery("UPDATE t_interaction SET str_TYPE_A = ?2, str_CLE_A = ?3, str_LIBELLE_A = ?4,"
                    + " str_TYPE_B = ?5, str_CLE_B = ?6, str_LIBELLE_B = ?7, int_GRAVITE = ?8, str_NIVEAU = ?9,"
                    + " str_ANALYSE = ?10, str_CONSEIL = ?11, bool_A_RELIRE = 0, lg_USER_ID = ?12, dt_UPDATED = ?13"
                    + " WHERE lg_INTERACTION_ID = ?1").setParameter(1, id).setParameter(2, ta).setParameter(3, ka)
                    .setParameter(4, la).setParameter(5, tb).setParameter(6, kb).setParameter(7, lb).setParameter(8, g)
                    .setParameter(9, InteractionsLocales.niveau(g)).setParameter(10, analyse).setParameter(11, conseil)
                    .setParameter(12, userId).setParameter(13, d).executeUpdate();
            if (n == 0) {
                return refus("Couple introuvable.");
            }
        }
        return new JSONObject().put("success", true).put("id", id);
    }

    /** Relu (n'est plus « a relire ») ou actif / inactif (vaut relecture). */
    public JSONObject marquer(String id, String quoi, boolean valeur, String userId) {
        String col = "relu".equals(quoi) ? "bool_A_RELIRE" : "actif".equals(quoi) ? "bool_ACTIF" : null;
        if (col == null) {
            return refus("Demande inconnue.");
        }
        int v = "relu".equals(quoi) ? (valeur ? 0 : 1) : (valeur ? 1 : 0);
        // Activer ou desactiver est une decision de l'officine : le couple est alors relu, une mise a jour Mayite ne
        // le reactivera ni ne le modifiera plus.
        String relu = "bool_ACTIF".equals(col) ? ", bool_A_RELIRE = 0" : "";
        int n = em
                .createNativeQuery("UPDATE t_interaction SET " + col + " = ?2" + relu + ", lg_USER_ID = ?3,"
                        + " dt_UPDATED = ?4 WHERE lg_INTERACTION_ID = ?1")
                .setParameter(1, id).setParameter(2, v).setParameter(3, userId).setParameter(4, new Date())
                .executeUpdate();
        return n == 0 ? refus("Couple introuvable.") : new JSONObject().put("success", true);
    }

    /** Nombres affiches en tete du menu. */
    @SuppressWarnings("unchecked")
    public JSONObject etat() {
        Object[] l = (Object[]) em
                .createNativeQuery("SELECT COUNT(*), COALESCE(SUM(bool_ACTIF = 1), 0),"
                        + " COALESCE(SUM(bool_ACTIF = 1 AND bool_A_RELIRE = 1), 0) FROM t_interaction")
                .getSingleResult();
        Object p = em.createNativeQuery("SELECT COUNT(*) FROM t_interaction_proposition_dci p"
                + " WHERE NOT EXISTS (SELECT 1 FROM t_famille_dci fd"
                + " JOIN t_dci d ON d.lg_DCI_ID = fd.lg_DCI_ID AND (d.str_STATUT IS NULL OR d.str_STATUT = 'enable')"
                + " WHERE fd.lg_FAMILLE_ID = p.lg_FAMILLE_ID AND (fd.str_STATUT IS NULL OR fd.str_STATUT = 'enable'))")
                .getSingleResult();
        return new JSONObject().put("success", true).put("total", ((Number) l[0]).intValue())
                .put("actifs", ((Number) l[1]).intValue()).put("aRelire", ((Number) l[2]).intValue())
                .put("propositionsDci", ((Number) p).intValue())
                .put("alerteVente", "1".equals(parametre("KEY_INTERACTIONS_VENTE", "0").trim()))
                .put("jourMaj", parametre("KEY_INTERACTIONS_MAJ_JOUR", "7").trim());
    }

    /* ================================================================ import de fichier */

    /**
     * Fichier de couples (colonnes : substance ou classe A, type A, substance ou classe B, type B, gravite ou niveau,
     * analyse, conseil) ou de classes (colonnes : classe, substance). Source FICHIER, non a relire. Une ligne illisible
     * est comptee en erreur, les autres sont gardees. {crees, modifiees, inchangees, erreurs, lignes}.
     */
    @SuppressWarnings("unchecked")
    public JSONObject importer(List<String> colonnes, List<List<String>> lignes, String fichier, String userId) {
        ImportInteractions.Format f = ImportInteractions.format(colonnes);
        if (f == null) {
            return refus("Colonnes non reconnues. Couples : « substance A », « substance B », « niveau » (et "
                    + "« type A », « type B », « analyse », « conseil »). Classes : « classe », « substance ».");
        }
        int[] n = new int[4];
        Date d = new Date();
        for (List<String> l : lignes) {
            Object x = ImportInteractions.lire(f, l);
            if (x == null) {
                n[3]++;
            } else if (x instanceof String[]) {
                String[] c = (String[]) x; // {cle classe, libelle classe, cle dci, libelle dci}
                n[em.createNativeQuery("INSERT IGNORE INTO t_interaction_classe (str_CLE_CLASSE, str_LIBELLE_CLASSE,"
                        + " str_CLE_DCI, str_LIBELLE_DCI, str_SOURCE, dt_CREATED) VALUES (?1, ?2, ?3, ?4, 'FICHIER', ?5)")
                        .setParameter(1, c[0]).setParameter(2, c[1]).setParameter(3, c[2]).setParameter(4, c[3])
                        .setParameter(5, d).executeUpdate() == 1 ? 0 : 2]++;
            } else {
                InteractionsLocales.Couple c = (InteractionsLocales.Couple) x;
                List<Object[]> av = em
                        .createNativeQuery("SELECT lg_INTERACTION_ID, int_GRAVITE, str_ANALYSE, str_CONSEIL,"
                                + " bool_ACTIF FROM t_interaction WHERE str_CLE_A = ?1 AND str_CLE_B = ?2"
                                + " AND str_TYPE_A = ?3 AND str_TYPE_B = ?4 AND str_SOURCE = 'FICHIER'")
                        .setParameter(1, c.cleA).setParameter(2, c.cleB).setParameter(3, c.typeA)
                        .setParameter(4, c.typeB).getResultList();
                if (av.isEmpty()) {
                    em.createNativeQuery("INSERT INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A,"
                            + " str_LIBELLE_A, str_TYPE_B, str_CLE_B, str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_ANALYSE,"
                            + " str_CONSEIL, str_SOURCE, str_REF_SOURCE, bool_ACTIF, bool_A_RELIRE, lg_USER_ID, dt_SOURCE,"
                            + " dt_CREATED) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'FICHIER', ?12, 1, 0, ?13,"
                            + " ?14, ?14)").setParameter(1, UUID.randomUUID().toString()).setParameter(2, c.typeA)
                            .setParameter(3, c.cleA).setParameter(4, c.libelleA).setParameter(5, c.typeB)
                            .setParameter(6, c.cleB).setParameter(7, c.libelleB).setParameter(8, c.gravite)
                            .setParameter(9, InteractionsLocales.niveau(c.gravite)).setParameter(10, c.analyse)
                            .setParameter(11, c.conseil).setParameter(12, borne(fichier, 60)).setParameter(13, userId)
                            .setParameter(14, d).executeUpdate();
                    n[0]++;
                    continue;
                }
                Object[] a = av.get(0);
                if (((Number) a[1]).intValue() == c.gravite && StringUtils.equals(s(a[2]), s(c.analyse))
                        && StringUtils.equals(s(a[3]), s(c.conseil)) && InteractionsLocales.vrai(a[4])) {
                    n[2]++;
                    continue;
                }
                em.createNativeQuery("UPDATE t_interaction SET int_GRAVITE = ?2, str_NIVEAU = ?3, str_ANALYSE = ?4,"
                        + " str_CONSEIL = ?5, bool_ACTIF = 1, str_REF_SOURCE = ?6, lg_USER_ID = ?7, dt_SOURCE = ?8,"
                        + " dt_UPDATED = ?8 WHERE lg_INTERACTION_ID = ?1").setParameter(1, s(a[0]))
                        .setParameter(2, c.gravite).setParameter(3, InteractionsLocales.niveau(c.gravite))
                        .setParameter(4, c.analyse).setParameter(5, c.conseil).setParameter(6, borne(fichier, 60))
                        .setParameter(7, userId).setParameter(8, d).executeUpdate();
                n[1]++;
            }
        }
        MiseAJourMayite.Bilan b = new MiseAJourMayite.Bilan();
        b.lues = lignes.size();
        b.crees = n[0];
        b.modifiees = n[1];
        b.inchangees = n[2];
        b.erreurs = n[3];
        b.message = borne("Fichier " + StringUtils.defaultString(fichier), 500);
        String maj = commencer(FICHIER, "FICHIER", userId);
        if (maj != null) {
            terminer(maj, b);
        }
        return new JSONObject().put("success", true).put("lignes", lignes.size()).put("crees", n[0])
                .put("modifiees", n[1]).put("inchangees", n[2]).put("erreurs", n[3]);
    }

    /* ================================================================ propositions de DCI (onglet « Gestion DCI ») */

    /** {CIP, libelle, nom DCI} des propositions dont l'article n'a toujours pas de DCI. */
    @SuppressWarnings("unchecked")
    public List<String[]> propositionsDci() {
        List<String[]> r = new ArrayList<>();
        for (Object[] l : (List<Object[]>) em.createNativeQuery("SELECT f.int_CIP, f.str_NAME, p.str_NOM_DCI"
                + " FROM t_interaction_proposition_dci p JOIN t_famille f ON f.lg_FAMILLE_ID = p.lg_FAMILLE_ID"
                + " WHERE f.str_STATUT = 'enable' AND NOT EXISTS (SELECT 1 FROM t_famille_dci fd"
                + " JOIN t_dci d ON d.lg_DCI_ID = fd.lg_DCI_ID AND (d.str_STATUT IS NULL OR d.str_STATUT = 'enable')"
                + " WHERE fd.lg_FAMILLE_ID = p.lg_FAMILLE_ID AND (fd.str_STATUT IS NULL OR fd.str_STATUT = 'enable'))"
                + " ORDER BY f.str_NAME").getResultList()) {
            r.add(new String[] { s(l[0]), s(l[1]), s(l[2]) });
        }
        return r;
    }

    /* ================================================================ outils */

    /** Parametre lu (tache de fond). */
    public String parametreLu(String cle, String defaut) {
        return parametre(cle, defaut);
    }

    @SuppressWarnings("unchecked")
    String parametre(String cle, String defaut) {
        List<Object> r = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                .setParameter(1, cle).getResultList();
        return r.isEmpty() || r.get(0) == null ? defaut : String.valueOf(r.get(0));
    }

    static String type(String t) {
        return InteractionsLocales.CLASSE.equalsIgnoreCase(StringUtils.trimToEmpty(t)) ? InteractionsLocales.CLASSE
                : InteractionsLocales.DCI;
    }

    static String s(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    static String borne(String v, int max) {
        return v == null ? null : v.length() > max ? v.substring(0, max) : v;
    }

    private static String date(Object o) {
        return o == null ? "" : new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format((Date) o);
    }

    static JSONObject refus(String m) {
        return new JSONObject().put("success", false).put("msg", m);
    }
}
