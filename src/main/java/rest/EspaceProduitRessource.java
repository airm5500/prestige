package rest;

import java.util.List;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Espace produit de l'ecran de connexion : consultation LIBRE, sans compte.
 *
 * <p>
 * Accessible depuis le bouton « Espace produit » de la page de connexion, avant toute authentification - c'est un choix
 * assume de l'officine. Le perimetre est donc reduit au strict necessaire du comptoir :
 *
 * <ul>
 * <li>recherche par CIP, nom (mode « contient ») ou code EAN, a partir de deux caracteres ; par DCI, laboratoire ou
 * gamme ;</li>
 * <li>colonnes : CIP, designation, emplacement, prix de vente, stock rayon, stock reserve, stock total ;</li>
 * <li>au plus {@value #MAX_RESULTATS} resultats - pas d'export de tout le catalogue ;</li>
 * <li>AUCUNE donnee d'achat, de marge ou de gestion.</li>
 * </ul>
 */
@Path("v1/espace-produit")
@Produces("application/json")
@Stateless
public class EspaceProduitRessource {

    /** Nombre maximum de lignes servies a une recherche : l'ecran sert a retrouver UN produit, pas a tout lister. */
    static final int MAX_RESULTATS = 50;

    /** En deca, on ne cherche pas : trop de resultats, et autant de charge inutile. */
    static final int LONGUEUR_MINIMALE = 2;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /**
     * Recherche par texte, par DCI, par laboratoire ou par gamme, seuls ou combines.
     *
     * <p>
     * Le selecteur de DCI (21/09) : « afficher les produits concernes par la DCI selectionnee ». Une DCI seule suffit a
     * chercher - on n'exige pas les deux caracteres du texte, puisque le choix dans la liste est deja precis. Un texte
     * ET une DCI restreignent l'un l'autre : les produits de cette DCI dont le nom contient le texte.
     *
     * <p>
     * Plan du 08/12, point 2 : meme regle pour un laboratoire ou une gamme (un seul selecteur, au choix). La reponse
     * porte le VRAI nombre de produits trouves ({@code total}), pas seulement les {@value #MAX_RESULTATS} affiches, et
     * un rappel ({@code recap}) ; quand le texte seul correspond a un laboratoire (ou a une gamme), {@code suggestion}
     * propose d'en voir tous les produits.
     *
     * @param q
     *            texte cherche dans le CIP, le nom ou l'EAN ; facultatif si une DCI, un laboratoire ou une gamme est
     *            donne
     * @param dci
     *            identifiant d'une DCI de {@link #dci(String)} ; facultatif
     * @param labo
     *            identifiant d'un laboratoire de {@link #groupes(String, String)} ; facultatif
     * @param gamme
     *            identifiant d'une gamme ; facultatif
     * @param mode
     *            « labo » (par defaut) ou « gamme » : le choix de l'interrupteur, pour la suggestion
     */
    @GET
    @Path("recherche")
    public Response rechercher(@QueryParam("q") String q, @QueryParam("dci") String dci,
            @QueryParam("labo") String labo, @QueryParam("gamme") String gamme, @QueryParam("mode") String mode) {
        JSONObject reponse = new JSONObject();
        JSONArray lignes = new JSONArray();
        String texte = StringUtils.trimToEmpty(q);
        String dciChoisie = StringUtils.trimToEmpty(dci);
        String laboChoisi = StringUtils.trimToEmpty(labo);
        String gammeChoisie = StringUtils.trimToEmpty(gamme);
        boolean parTexte = texte.length() >= LONGUEUR_MINIMALE;
        if (!parTexte && dciChoisie.isEmpty() && laboChoisi.isEmpty() && gammeChoisie.isEmpty()) {
            return Response.ok().entity(reponse.put("total", 0).put("data", lignes).toString()).build();
        }
        String motif = "%" + texte + "%";
        /* parametres numerotes a la suite : Hibernate refuse un trou (?1 puis ?3) */
        java.util.List<String> valeurs = new java.util.ArrayList<>();
        String pTexte = parTexte ? parametre(valeurs, motif) : null;
        String pDci = dciChoisie.isEmpty() ? null : parametre(valeurs, dciChoisie);
        String pLabo = laboChoisi.isEmpty() ? null : parametre(valeurs, laboChoisi);
        String pGamme = gammeChoisie.isEmpty() ? null : parametre(valeurs, gammeChoisie);
        // t_famille_stock.int_NUMBER_AVAILABLE est le stock RAYON : un assort vers la reserve l'en retire
        // (ReserveServiceImpl.doMove). Le stock total est donc rayon + reserve, comme dans ArticleDTO.
        String depuis = " FROM t_famille f"
                + " INNER JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable'"
                + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
                + " LEFT JOIN t_type_stock_famille reserve ON reserve.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                + "   AND reserve.lg_TYPE_STOCK_ID = '2' AND reserve.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID"
                + " WHERE f.str_STATUT = 'enable'" + (parTexte ? " AND (f.int_CIP LIKE " + pTexte
                        + " OR f.str_NAME LIKE " + pTexte + " OR f.int_EAN13 LIKE " + pTexte + ")" : "")
                /* La DCI est portee par la table de liaison : un produit peut en avoir plusieurs. */
                + (dciChoisie.isEmpty() ? ""
                        : " AND EXISTS (SELECT 1 FROM t_famille_dci fd"
                                + " WHERE fd.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fd.lg_DCI_ID = " + pDci
                                + " AND fd.str_STATUT = 'enable')")
                + (pLabo == null ? "" : " AND f.laboratoire_id = " + pLabo)
                + (pGamme == null ? "" : " AND f.gamme_id = " + pGamme);
        javax.persistence.Query requete = em.createNativeQuery("SELECT f.int_CIP, f.str_NAME, z.str_LIBELLEE,"
                + " f.int_PRICE, COALESCE(reserve.int_NUMBER, 0), s.int_NUMBER_AVAILABLE, f.lg_FAMILLE_ID" + depuis
                + " ORDER BY f.str_NAME");
        javax.persistence.Query compte = em.createNativeQuery("SELECT COUNT(*)" + depuis);
        for (javax.persistence.Query r : new javax.persistence.Query[] { requete, compte }) {
            for (int i = 0; i < valeurs.size(); i++) {
                r.setParameter(i + 1, valeurs.get(i));
            }
        }
        @SuppressWarnings("unchecked")
        List<Object[]> resultats = requete.setMaxResults(MAX_RESULTATS).getResultList();

        for (Object[] r : resultats) {
            long reserve = nombreDe(r[4]);
            long rayon = nombreDe(r[5]);
            // SANS ecretage : un rayon negatif doit se voir
            // (la ligne passe en rouge quand rayon et total sont negatifs)
            lignes.put(new JSONObject().put("cip", texteDe(r[0])).put("designation", texteDe(r[1]))
                    .put("emplacement", texteDe(r[2])).put("prixVente", nombreDe(r[3])).put("stockRayon", rayon)
                    .put("stockReserve", reserve).put("stockTotal", stockTotal(rayon, reserve))
                    .put("id", texteDe(r[6])));
        }
        long total = resultats.size() < MAX_RESULTATS ? resultats.size() : nombreDe(compte.getSingleResult());
        String groupe = laboChoisi.isEmpty() ? (gammeChoisie.isEmpty() ? null : "gamme") : "labo";
        String nomGroupe = groupe == null ? null : nomGroupe(groupe, "labo".equals(groupe) ? laboChoisi : gammeChoisie);
        reponse.put("total", total).put("affiches", lignes.length()).put("data", lignes).put("recap",
                recapitulatif(total, lignes.length(), groupe, nomGroupe, parTexte ? texte : null));
        if (parTexte && groupe == null && texte.length() >= LONGUEUR_SUGGESTION) {
            JSONObject s = suggestion("gamme".equals(mode) ? "gamme" : "labo", texte);
            if (s != null) {
                reponse.put("suggestion", s);
            }
        }
        return Response.ok().entity(reponse.toString()).build();
    }

    /** Ajoute une valeur et rend son marqueur, numerote a la suite des precedents (?1, ?2...). Regle pure, testee. */
    static String parametre(java.util.List<String> valeurs, String valeur) {
        valeurs.add(valeur);
        return "?" + valeurs.size();
    }

    /** A partir de trois lettres, un texte qui correspond a un laboratoire (ou une gamme) le fait proposer. */
    static final int LONGUEUR_SUGGESTION = 3;

    /**
     * Rappel affiche sous la liste (regle pure, testee) : « 312 produits du laboratoire Sanofi, 50 premiers affiches »
     * ; sans laboratoire ni gamme, « 312 produits, 50 premiers affiches : precisez la recherche ».
     *
     * @param groupe
     *            « labo », « gamme » ou null
     * @param texte
     *            le texte cherche avec le groupe, ou null
     */
    static String recapitulatif(long total, int affiches, String groupe, String nomGroupe, String texte) {
        StringBuilder b = new StringBuilder().append(total).append(total > 1 ? " produits" : " produit");
        if (groupe != null) {
            b.append("labo".equals(groupe) ? " du laboratoire " : " de la gamme ").append(nomGroupe);
            if (texte != null) {
                b.append(" contenant « ").append(texte).append(" »");
            }
        }
        if (total > affiches) {
            b.append(", ").append(affiches).append(" premiers affichés");
            if (groupe == null) {
                b.append(" : précisez la recherche");
            }
        }
        return b.toString();
    }

    /** Table et libelle d'un groupe : laboratoire ou gamme, jamais une table venue de la requete. */
    private static String table(String type) {
        return "gamme".equals(type) ? "gamme_produit" : "laboratoire";
    }

    private static String colonne(String type) {
        return "gamme".equals(type) ? "gamme_id" : "laboratoire_id";
    }

    private String nomGroupe(String type, String id) {
        @SuppressWarnings("unchecked")
        List<Object> r = em.createNativeQuery("SELECT libelle FROM " + table(type) + " WHERE id = ?1")
                .setParameter(1, id).setMaxResults(1).getResultList();
        return r.isEmpty() ? "?" : texteDe(r.get(0));
    }

    /**
     * Le laboratoire (ou la gamme) dont le nom contient le texte et qui a des produits : celui dont le nom commence par
     * le texte d'abord, puis le plus court. Null si aucun.
     */
    private JSONObject suggestion(String type, String texte) {
        @SuppressWarnings("unchecked")
        List<Object[]> r = em
                .createNativeQuery("SELECT g.id, g.libelle, (SELECT COUNT(*) FROM t_famille f"
                        + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable'"
                        + " WHERE f." + colonne(type) + " = g.id AND f.str_STATUT = 'enable') AS n FROM " + table(type)
                        + " g" + " WHERE UPPER(g.status) = 'ENABLE' AND g.libelle LIKE ?1"
                        + " HAVING n > 0 ORDER BY g.libelle LIKE ?2 DESC, CHAR_LENGTH(g.libelle), g.libelle")
                .setParameter(1, "%" + texte + "%").setParameter(2, texte + "%").setMaxResults(1).getResultList();
        if (r.isEmpty()) {
            return null;
        }
        return new JSONObject().put("type", type).put("id", texteDe(r.get(0)[0])).put("nom", texteDe(r.get(0)[1]))
                .put("produits", nombreDe(r.get(0)[2]));
    }

    /**
     * Plan du 08/12, point 2 : les laboratoires (type=labo) ou les gammes (type=gamme) dont le nom contient le texte,
     * TOUS ceux qui sont actifs, avec leur nombre de produits (comme la liste des DCI) ; sans texte, les premiers par
     * ordre alphabetique. Au plus {@value #MAX_GROUPES}, et le vrai nombre dans {@code total}. Un nom et un nombre,
     * rien d'autre.
     */
    @GET
    @Path("groupes")
    public Response groupes(@QueryParam("type") String type, @QueryParam("q") String q) {
        String t = "gamme".equals(type) ? "gamme" : "labo";
        String texte = StringUtils.trimToEmpty(q);
        String depuis = " FROM " + table(t) + " g WHERE UPPER(g.status) = 'ENABLE' AND g.libelle LIKE ?1";
        @SuppressWarnings("unchecked")
        List<Object[]> resultats = em.createNativeQuery("SELECT g.id, g.libelle, (SELECT COUNT(*) FROM t_famille f"
                + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable'"
                + " WHERE f." + colonne(t) + " = g.id AND f.str_STATUT = 'enable')" + depuis + " ORDER BY g.libelle")
                .setParameter(1, "%" + texte + "%").setMaxResults(MAX_GROUPES).getResultList();
        JSONArray lignes = new JSONArray();
        for (Object[] r : resultats) {
            lignes.put(new JSONObject().put("id", texteDe(r[0])).put("nom", texteDe(r[1])).put("produits",
                    nombreDe(r[2])));
        }
        long total = resultats.size() < MAX_GROUPES ? resultats.size() : nombreDe(
                em.createNativeQuery("SELECT COUNT(*)" + depuis).setParameter(1, "%" + texte + "%").getSingleResult());
        return Response.ok().entity(new JSONObject().put("type", t).put("total", total).put("data", lignes).toString())
                .build();
    }

    /** Nombre maximum de laboratoires ou de gammes proposes : on tape pour preciser. */
    static final int MAX_GROUPES = 40;

    /**
     * Les DCI qui contiennent le texte saisi (nom ou code), TOUTES les DCI actives - pas seulement celles qui ont des
     * produits : « on doit rechercher sur toutes les DCI existantes, s'il n'y a pas de produit on informe » (21/09).
     * Trente au plus, du nom le plus court au plus long parmi ceux qui correspondent : un nom de molecule et le nombre
     * de produits rattaches, rien d'autre.
     */
    @GET
    @Path("dci")
    public Response dci(@QueryParam("q") String q) {
        JSONArray lignes = new JSONArray();
        String texte = StringUtils.trimToEmpty(q);
        if (texte.isEmpty()) {
            return Response.ok().entity(new JSONObject().put("total", 0).put("data", lignes).toString()).build();
        }
        @SuppressWarnings("unchecked")
        List<Object[]> resultats = em.createNativeQuery(
                "SELECT d.lg_DCI_ID, d.str_NAME," + " (SELECT COUNT(DISTINCT fd.lg_FAMILLE_ID) FROM t_famille_dci fd"
                        + "   JOIN t_famille f ON f.lg_FAMILLE_ID = fd.lg_FAMILLE_ID AND f.str_STATUT = 'enable'"
                        + "   WHERE fd.lg_DCI_ID = d.lg_DCI_ID AND fd.str_STATUT = 'enable') AS produits"
                        + " FROM t_dci d WHERE d.str_STATUT = 'enable' AND (d.str_NAME LIKE ?1 OR d.str_CODE LIKE ?1)"
                        + " ORDER BY d.str_NAME")
                .setParameter(1, "%" + texte + "%").setMaxResults(30).getResultList();
        for (Object[] r : resultats) {
            lignes.put(new JSONObject().put("id", texteDe(r[0])).put("nom", texteDe(r[1])).put("produits",
                    nombreDe(r[2])));
        }
        return Response.ok().entity(new JSONObject().put("total", lignes.length()).put("data", lignes).toString())
                .build();
    }

    /**
     * Courbe d'evolution des ventes d'UN produit, par mois, sur l'annee en cours - la meme regle de calcul que le menu
     * « Statistique vente produit » : ventes cloturees, non annulees, prix > 0, hors ventes depot. Seules les QUANTITES
     * sortent - aucun montant, aucune donnee d'achat.
     */
    /**
     * Annee presentee par la courbe : en janvier, l'annee qui commence n'a pratiquement rien a montrer, c'est donc
     * l'annee ECOULEE qui s'affiche ; a partir de fevrier, l'annee en cours.
     */
    static int anneeDeLaCourbe(java.time.LocalDate jour) {
        return jour.getMonthValue() == 1 ? jour.getYear() - 1 : jour.getYear();
    }

    @GET
    @Path("ventes-mensuelles")
    public Response ventesMensuelles(@QueryParam("id") String id) {
        String familleId = StringUtils.trimToEmpty(id);
        JSONObject reponse = new JSONObject();
        int annee = anneeDeLaCourbe(java.time.LocalDate.now());
        long[] quantites = new long[12];
        String designation = "";
        String cip = "";
        if (!familleId.isEmpty()) {
            Object[] produit = null;
            @SuppressWarnings("unchecked")
            List<Object[]> fiche = em
                    .createNativeQuery("SELECT f.str_NAME, f.int_CIP FROM t_famille f WHERE f.lg_FAMILLE_ID = ?1")
                    .setParameter(1, familleId).getResultList();
            if (!fiche.isEmpty()) {
                produit = fiche.get(0);
                designation = texteDe(produit[0]);
                cip = texteDe(produit[1]);
                @SuppressWarnings("unchecked")
                List<Object[]> mois = em
                        .createNativeQuery("SELECT MONTH(p.dt_UPDATED) AS mois," + " SUM(d.int_QUANTITY) AS qte"
                                + " FROM t_preenregistrement p JOIN t_preenregistrement_detail d"
                                + "   ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
                                + " WHERE d.lg_FAMILLE_ID = ?1 AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0"
                                + "   AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID <> ?2"
                                + "   AND p.dt_UPDATED >= ?3 AND p.dt_UPDATED < ?4 GROUP BY MONTH(p.dt_UPDATED)")
                        .setParameter(1, familleId).setParameter(2, util.DateConverter.DEPOT_EXTENSION)
                        .setParameter(3, java.sql.Timestamp.valueOf(annee + "-01-01 00:00:00"))
                        .setParameter(4, java.sql.Timestamp.valueOf((annee + 1) + "-01-01 00:00:00")).getResultList();
                for (Object[] m : mois) {
                    int numero = (int) nombreDe(m[0]);
                    if (numero >= 1 && numero <= 12) {
                        quantites[numero - 1] = nombreDe(m[1]);
                    }
                }
            }
        }
        JSONArray data = new JSONArray();
        for (long quantite : quantites) {
            data.put(quantite);
        }
        return Response.ok().entity(reponse.put("annee", annee).put("designation", designation).put("cip", cip)
                .put("data", data).toString()).build();
    }

    /** Stock total de l'officine : le rayon plus la reserve, qui n'est pas comptee dans le rayon. */
    static long stockTotal(long rayon, long reserve) {
        return rayon + reserve;
    }

    private static String texteDe(Object valeur) {
        return valeur == null ? "" : String.valueOf(valeur);
    }

    private static long nombreDe(Object valeur) {
        return valeur instanceof Number ? ((Number) valeur).longValue() : 0L;
    }
}
