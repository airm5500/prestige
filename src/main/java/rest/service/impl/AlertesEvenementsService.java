package rest.service.impl;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Plan du 29/11, point 4 : lectures des nouvelles alertes du tableau de bord. Lecture seule. Les compteurs de la carte
 * et les listes de la fenetre (et du PDF) partent des MEMES conditions : la liste d'une alerte a exactement autant de
 * groupes et de lignes que son compteur.
 *
 * <ul>
 * <li>retours fournisseurs : retours valides (statut enable) dates de la periode, groupes par numero de BL ;</li>
 * <li>ventes annulees : ventes cloturees marquees annulees (la vente d'origine, pas sa copie negative), annulees sur la
 * periode, groupees par vente ;</li>
 * <li>ajustements : ajustements valides sur la periode, groupes par ajustement ;</li>
 * <li>modifications de prix : changements du prix de vente sur la periode, groupes par origine (vente, commande, fiche
 * article) et reference ;</li>
 * <li>impayes : factures non soldees, toutes dates (voir {@link AlertesEvenements#impayes}).</li>
 * </ul>
 * La periode : de minuit il y a (jours - 1) jours a maintenant (1 = aujourd'hui).
 */
@Stateless
public class AlertesEvenementsService {

    private static final Logger LOG = Logger.getLogger(AlertesEvenementsService.class.getName());

    public static final List<String> TYPES = java.util.Arrays.asList("retours", "annulees", "ajustements", "prix",
            "impayes");

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    static Timestamp debut(int jours) {
        return Timestamp.valueOf(LocalDate.now().minusDays(Math.max(1, jours) - 1L).atStartOfDay());
    }

    private static final String FMT = "'%d/%m/%Y %H:%i'";
    private static final String NOM = "TRIM(CONCAT(IFNULL(u.str_FIRST_NAME, ''), ' ', IFNULL(u.str_LAST_NAME, '')))";

    static final String RETOURS_FROM = " FROM t_retour_fournisseur r"
            + " JOIN t_retour_fournisseur_detail d ON d.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID"
            + " LEFT JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = r.lg_BON_LIVRAISON_ID"
            + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = r.lg_GROSSISTE_ID"
            + " LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
            + " LEFT JOIN t_motif_retour m ON m.lg_MOTIF_RETOUR = d.lg_MOTIF_RETOUR"
            + " WHERE r.str_STATUT = 'enable' AND r.dt_DATE >= ?1";

    static final String ANNULEES_FROM = " FROM t_preenregistrement p"
            + " JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
            + " LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID LEFT JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID"
            + " WHERE p.b_IS_CANCEL = 1 AND p.str_STATUT = 'is_Closed' AND p.int_PRICE >= 0 AND p.dt_ANNULER >= ?1";

    static final String AJUSTEMENTS_FROM = " FROM t_ajustement a"
            + " JOIN t_ajustement_detail d ON d.lg_AJUSTEMENT_ID = a.lg_AJUSTEMENT_ID"
            + " LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID LEFT JOIN t_user u ON u.lg_USER_ID = a.lg_USER_ID"
            + " LEFT JOIN motif_ajustement ma ON ma.id = d.motif_ajustement_id"
            + " WHERE a.str_STATUT = 'enable' AND a.dt_UPDATED >= ?1";

    static final String PRIX_FROM = " FROM t_mouvementprice mp LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = mp.lg_FAMILLE_ID"
            + " LEFT JOIN t_user u ON u.lg_USER_ID = mp.lg_USER_ID WHERE mp.dt_CREATED >= ?1";

    /** Groupe d'une modification de prix : origine et reference ; sans reference, origine, jour et auteur. */
    static final String PRIX_CLE = "CONCAT(IFNULL(mp.str_ACTION, ''), '|', CASE WHEN TRIM(IFNULL(mp.str_REF, '')) = ''"
            + " THEN CONCAT(DATE(mp.dt_CREATED), '|', IFNULL(mp.lg_USER_ID, '')) ELSE TRIM(mp.str_REF) END)";

    static final String IMPAYES_SQL = "SELECT IFNULL(f.tiersPayant, ''),"
            + " COALESCE(NULLIF(TRIM(t.str_FULLNAME), ''), NULLIF(TRIM(t.str_NAME), ''), TRIM(IFNULL(f.str_CUSTOMER, ''))),"
            + " f.str_CODE_FACTURE, DATE_FORMAT(f.dt_DATE_FACTURE, '%d/%m/%Y'), ROUND(IFNULL(f.dbl_MONTANT_CMDE, 0)),"
            + " ROUND(IFNULL(f.dbl_MONTANT_PAYE, 0)), ROUND(IFNULL(f.dbl_MONTANT_RESTANT, 0))"
            + " FROM t_facture f LEFT JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID = f.tiersPayant"
            + " WHERE ROUND(IFNULL(f.dbl_MONTANT_RESTANT, 0)) > 0 ORDER BY f.dt_DATE_FACTURE, f.str_CODE_FACTURE";

    /* ------------------------------------------------------------------ compteurs de la carte */

    /** Les compteurs des alertes cochees ; une alerte decochee n'est pas lue. */
    public JSONObject compteurs(int jours, int seuil, Set<String> decochees) {
        JSONObject o = new JSONObject().put("jours", Math.max(1, jours)).put("seuil", Math.max(1, seuil));
        Timestamp d = debut(jours);
        try {
            if (!decochees.contains("retours")) {
                Object[] r = ligne("SELECT COUNT(DISTINCT r.lg_RETOUR_FRS_ID), COUNT(*),"
                        + " COUNT(DISTINCT COALESCE(NULLIF(TRIM(b.str_REF_LIVRAISON), ''), '')), COALESCE(SUM(IFNULL(d.int_NUMBER_RETURN, 0)), 0)"
                        + RETOURS_FROM, d);
                o.put("retours", new JSONObject().put("nombre", n(r[0])).put("lignes", n(r[1])).put("bl", n(r[2]))
                        .put("quantite", n(r[3])));
            }
            if (!decochees.contains("annulees")) {
                Object[] r = ligne(
                        "SELECT COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID), COUNT(*), COALESCE(SUM(d.int_PRICE), 0)"
                                + ANNULEES_FROM,
                        d);
                o.put("annulees",
                        new JSONObject().put("nombre", n(r[0])).put("lignes", n(r[1])).put("montant", n(r[2])));
            }
            if (!decochees.contains("ajustements")) {
                Object[] r = ligne("SELECT COUNT(DISTINCT a.lg_AJUSTEMENT_ID), COUNT(*)" + AJUSTEMENTS_FROM, d);
                o.put("ajustements", new JSONObject().put("nombre", n(r[0])).put("lignes", n(r[1])));
            }
            if (!decochees.contains("prix")) {
                Object[] r = ligne("SELECT COUNT(*), COUNT(DISTINCT " + PRIX_CLE + "), COUNT(DISTINCT mp.lg_FAMILLE_ID)"
                        + PRIX_FROM, d);
                o.put("prix", new JSONObject().put("nombre", n(r[0])).put("groupes", n(r[1])).put("produits", n(r[2])));
            }
            if (!decochees.contains("impayes")) {
                JSONObject i = AlertesEvenements.impayes(factures(), seuil);
                i.remove("detail");
                o.put("impayes", i);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "tableau de bord : nouvelles alertes", e);
            o.put("erreur", true);
        }
        return o;
    }

    /* ------------------------------------------------------------------ listes groupees */

    /**
     * La liste groupee d'une alerte : colonnes, alignements, groupes (titre et cellules de chaque ligne), totaux.
     * {@code limite} : nombre de lignes lues au plus (la fenetre), 0 = toutes (le PDF).
     */
    public JSONObject liste(String type, int jours, int seuil, int limite) {
        JSONObject o = new JSONObject().put("type", type).put("jours", Math.max(1, jours)).put("seuil",
                Math.max(1, seuil));
        String lim = limite > 0 ? " LIMIT " + limite : "";
        Timestamp d = debut(jours);
        List<AlertesEvenements.Ligne> l = new ArrayList<>();
        try {
            if ("retours".equals(type)) {
                o.put("titre", "Retours fournisseurs")
                        .put("colonnes",
                                new JSONArray().put("CIP").put("Désignation").put("Motif").put("Retour").put("Qté")
                                        .put("PAF").put("Montant"))
                        .put("droite", new JSONArray().put(false).put(false).put(false).put(false).put(true).put(true)
                                .put(true));
                for (Object[] r : lignes(
                        "SELECT COALESCE(NULLIF(TRIM(b.str_REF_LIVRAISON), ''), ''), r.str_REF_RETOUR_FRS,"
                                + " DATE_FORMAT(r.dt_DATE, " + FMT
                                + "), g.str_LIBELLE AS grossiste, f.int_CIP, f.str_NAME AS produit, IFNULL(d.int_NUMBER_RETURN, 0),"
                                + " IFNULL(d.int_PAF, 0), m.str_LIBELLE AS motif" + RETOURS_FROM
                                + " ORDER BY r.dt_DATE DESC, r.lg_RETOUR_FRS_ID, f.str_NAME, d.lg_RETOUR_FRS_DETAIL"
                                + lim,
                        d)) {
                    String bl = t(r[0]);
                    long q = n(r[6]);
                    long paf = n(r[7]);
                    l.add(new AlertesEvenements.Ligne(bl,
                            new JSONObject().put("titre", (bl.isEmpty() ? "Sans BL" : "BL " + bl) + " — " + t(r[3])),
                            new JSONObject().put("ref", t(r[1])).put("date", t(r[2])).put("cellules", new JSONArray()
                                    .put(t(r[4])).put(t(r[5])).put(t(r[8])).put(t(r[1])).put(q).put(paf).put(q * paf)),
                            q, q * paf));
                }
            } else if ("annulees".equals(type)) {
                o.put("titre", "Ventes annulées")
                        .put("colonnes", new JSONArray().put("CIP").put("Désignation").put("Qté").put("Montant"))
                        .put("droite", new JSONArray().put(false).put(false).put(true).put(true));
                for (Object[] r : lignes("SELECT p.lg_PREENREGISTREMENT_ID, p.str_REF, DATE_FORMAT(p.dt_UPDATED, " + FMT
                        + "), DATE_FORMAT(p.dt_ANNULER, " + FMT + "), " + NOM
                        + ", f.int_CIP, f.str_NAME, d.int_QUANTITY, d.int_PRICE" + ANNULEES_FROM
                        + " ORDER BY p.dt_ANNULER DESC, p.lg_PREENREGISTREMENT_ID, f.str_NAME, d.lg_PREENREGISTREMENT_DETAIL_ID"
                        + lim, d)) {
                    l.add(new AlertesEvenements.Ligne(t(r[0]),
                            new JSONObject().put("titre",
                                    "Vente " + t(r[1]) + " du " + t(r[2]) + " — annulée le " + t(r[3])
                                            + (t(r[4]).isEmpty() ? "" : " — " + t(r[4]))),
                            new JSONObject().put("cellules",
                                    new JSONArray().put(t(r[5])).put(t(r[6])).put(n(r[7])).put(n(r[8]))),
                            n(r[7]), n(r[8])));
                }
            } else if ("ajustements".equals(type)) {
                o.put("titre", "Ajustements")
                        .put("colonnes",
                                new JSONArray().put("CIP").put("Désignation").put("Motif").put("Qté ajustée")
                                        .put("Stock avant").put("Stock après"))
                        .put("droite", new JSONArray().put(false).put(false).put(false).put(true).put(true).put(true));
                for (Object[] r : lignes("SELECT a.lg_AJUSTEMENT_ID, a.str_NAME AS nom, DATE_FORMAT(a.dt_UPDATED, "
                        + FMT + "), " + NOM
                        + ", a.str_COMMENTAIRE, f.int_CIP, f.str_NAME AS produit, IFNULL(d.int_NUMBER, 0),"
                        + " IFNULL(d.int_NUMBER_CURRENT_STOCK, 0), IFNULL(d.int_NUMBER_AFTER_STOCK, 0), ma.libelle"
                        + AJUSTEMENTS_FROM
                        + " ORDER BY a.dt_UPDATED DESC, a.lg_AJUSTEMENT_ID, f.str_NAME, d.lg_AJUSTEMENTDETAIL_ID" + lim,
                        d)) {
                    String titre = (t(r[1]).isEmpty() ? "Ajustement du " + t(r[2]) : t(r[1]))
                            + (t(r[3]).isEmpty() ? "" : " — " + t(r[3])) + (t(r[4]).isEmpty() ? "" : " — " + t(r[4]));
                    l.add(new AlertesEvenements.Ligne(t(r[0]), new JSONObject().put("titre", titre),
                            new JSONObject().put("cellules", new JSONArray().put(t(r[5])).put(t(r[6])).put(t(r[10]))
                                    .put(n(r[7])).put(n(r[8])).put(n(r[9]))),
                            n(r[7]), 0));
                }
            } else if ("prix".equals(type)) {
                o.put("titre", "Modifications de prix")
                        .put("colonnes",
                                new JSONArray().put("CIP").put("Désignation").put("Heure").put("Ancien prix")
                                        .put("Nouveau prix").put("Écart"))
                        .put("droite", new JSONArray().put(false).put(false).put(false).put(true).put(true).put(true));
                for (Object[] r : lignes("SELECT " + PRIX_CLE + ", mp.str_ACTION, TRIM(IFNULL(mp.str_REF, '')),"
                        + " DATE_FORMAT(mp.dt_CREATED, " + FMT + "), " + NOM
                        + ", f.int_CIP, f.str_NAME, IFNULL(mp.int_PRICE_OLD, 0), IFNULL(mp.int_PRICE_NEW, 0),"
                        + " DATE_FORMAT(mp.dt_CREATED, '%H:%i')" + PRIX_FROM
                        + " ORDER BY mp.dt_CREATED DESC, mp.lg_MOUVEMENTPRICE_ID" + lim, d)) {
                    long ancien = n(r[7]);
                    long nouveau = n(r[8]);
                    String origine = origine(t(r[1]));
                    String titre = origine + (t(r[2]).isEmpty() ? "" : " " + t(r[2])) + " — " + t(r[3])
                            + (t(r[4]).isEmpty() ? "" : " — " + t(r[4]));
                    l.add(new AlertesEvenements.Ligne(t(r[0]), new JSONObject().put("titre", titre),
                            new JSONObject().put("cellules", new JSONArray().put(t(r[5])).put(t(r[6])).put(t(r[9]))
                                    .put(ancien).put(nouveau).put(nouveau - ancien)),
                            1, nouveau - ancien));
                }
            } else if ("impayes".equals(type)) {
                return impayesListe(o, seuil);
            } else {
                return o.put("erreur", true);
            }
            JSONObject g = AlertesEvenements.grouper(l);
            if ("retours".equals(type)) {
                completerRetours(g);
            }
            for (String k : JSONObject.getNames(g)) {
                o.put(k, g.get(k));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "tableau de bord : liste de l'alerte " + type, e);
            o.put("erreur", true);
        }
        return o;
    }

    /** Un BL peut porter plusieurs retours : leurs references (et dates) dans le titre du groupe. */
    private static void completerRetours(JSONObject g) {
        JSONArray groupes = g.getJSONArray("groupes");
        for (int i = 0; i < groupes.length(); i++) {
            JSONObject x = groupes.getJSONObject(i);
            Set<String> refs = new LinkedHashSet<>();
            JSONArray lignes = x.getJSONArray("lignes");
            for (int k = 0; k < lignes.length(); k++) {
                refs.add(lignes.getJSONObject(k).optString("ref") + " du " + lignes.getJSONObject(k).optString("date"));
            }
            x.put("titre", x.getString("titre") + " — " + (refs.size() > 1 ? "retours " : "retour ")
                    + String.join(", ", refs));
        }
    }

    private JSONObject impayesListe(JSONObject o, int seuil) {
        o.put("titre", "Factures impayées")
                .put("colonnes",
                        new JSONArray().put("Facture").put("Date").put("État").put("Montant").put("Réglé").put("Reste"))
                .put("droite", new JSONArray().put(false).put(false).put(false).put(true).put(true).put(true));
        JSONObject i = AlertesEvenements.impayes(factures(), seuil);
        JSONArray groupes = new JSONArray();
        long lignesTotal = 0;
        JSONArray detail = i.getJSONArray("detail");
        for (int k = 0; k < detail.length(); k++) {
            JSONObject x = detail.getJSONObject(k);
            JSONArray lignes = new JSONArray();
            for (String etat : new String[] { "impayees", "partielles" }) {
                JSONArray f = x.getJSONArray(etat);
                for (int j = 0; j < f.length(); j++) {
                    JSONObject a = f.getJSONObject(j);
                    lignes.put(new JSONObject().put("cellules",
                            new JSONArray().put(a.getString("code")).put(a.getString("date"))
                                    .put("impayees".equals(etat) ? "Impayée" : "Réglée en partie")
                                    .put(a.getLong("montant")).put(a.getLong("regle")).put(a.getLong("reste"))));
                }
            }
            lignesTotal += lignes.length();
            groupes.put(
                    new JSONObject().put("cle", x.getString("id"))
                            .put("titre", x.getString("organisme") + " — " + x.getInt("nombreImpayees")
                                    + " facture(s) impayée(s), reste " + milliers(x.getLong("resteImpaye"))
                                    + (x.getInt("nombrePartielles") > 0 ? " — " + x.getInt("nombrePartielles")
                                            + " réglée(s) en partie : réglé " + milliers(x.getLong("reglePartiel"))
                                            + ", reste " + milliers(x.getLong("restePartiel")) : ""))
                            .put("lignes", lignes).put("nombreLignes", lignes.length())
                            .put("montant", x.getLong("resteImpaye")));
        }
        i.remove("detail");
        return o.put("groupes", groupes).put("nombreGroupes", groupes.length()).put("nombreLignes", lignesTotal)
                .put("impayes", i).put("montant", i.getLong("montant"));
    }

    private List<AlertesEvenements.Facture> factures() {
        List<AlertesEvenements.Facture> f = new ArrayList<>();
        for (Object[] r : lignes(IMPAYES_SQL)) {
            f.add(new AlertesEvenements.Facture(t(r[0]), t(r[1]), t(r[2]), t(r[3]), n(r[4]), n(r[5]), n(r[6])));
        }
        return f;
    }

    static String origine(String action) {
        switch (action == null ? "" : action) {
        case "VENTE":
            return "Vente";
        case "COMMANDE":
            return "Commande";
        case "FICHEARTICLE":
            return "Fiche article";
        default:
            return action == null || action.isEmpty() ? "Autre" : action;
        }
    }

    static String milliers(long v) {
        String s = String.valueOf(Math.abs(v)).replaceAll("\\B(?=(\\d{3})+(?!\\d))", " ");
        return (v < 0 ? "-" : "") + s;
    }

    /* ------------------------------------------------------------------ outils */

    private static long n(Object o) {
        return o instanceof Number ? Math.round(((Number) o).doubleValue()) : 0L;
    }

    private static String t(Object o) {
        return o == null ? "" : o.toString().trim();
    }

    @SuppressWarnings("unchecked")
    private List<Object[]> lignes(String sql, Object... params) {
        Query q = em.createNativeQuery(sql);
        for (int i = 0; i < params.length; i++) {
            q.setParameter(i + 1, params[i]);
        }
        List<Object> brut = q.getResultList();
        List<Object[]> out = new ArrayList<>();
        for (Object o : brut) {
            out.add(o instanceof Object[] ? (Object[]) o : new Object[] { o });
        }
        return out;
    }

    private Object[] ligne(String sql, Object... params) {
        List<Object[]> l = lignes(sql, params);
        return l.isEmpty() ? new Object[0] : l.get(0);
    }
}
