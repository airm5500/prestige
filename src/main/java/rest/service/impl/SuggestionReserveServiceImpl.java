package rest.service.impl;

import dal.MotifSuggestionReserve;
import dal.TFamille;
import dal.TSuggestionReserve;
import dal.TSuggestionReserveDetail;
import dal.TUser;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.ReserveService;
import rest.service.SuggestionReserveService;
import util.IdGenerator;

/**
 * Implementation de la gestion des suggestions de reserve.
 *
 * <p>
 * Deux principes structurent ce service :
 * <ul>
 * <li>la quantite proposee est calculee par {@link ReserveService#proposition} et n'est jamais recalculee ensuite : la
 * formule n'existe qu'a un seul endroit, et l'ecart avec la quantite retenue reste auditable ;</li>
 * <li>le traitement s'execute ligne par ligne dans des transactions isolees : une ligne en echec n'annule jamais les
 * lignes deja passees.</li>
 * </ul>
 */
@Stateless
public class SuggestionReserveServiceImpl implements SuggestionReserveService {

    private static final Logger LOG = Logger.getLogger(SuggestionReserveServiceImpl.class.getName());

    /** Interrupteur du declenchement sur vente : mettre a 0 en base pour le desactiver sans redeploiement. */
    private static final String PARAM_HOOK_VENTE = "SUGGESTION_RESERVE_HOOK_VENTE";
    /** Cle de regroupement des produits d'une meme vente, portee par la transaction en cours. */
    private static final String CLE_PRODUITS_VENTE = "SUGGESTION_RESERVE_PRODUITS_VENTE";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @Resource
    private SessionContext sessionContext;

    @Resource
    private javax.transaction.TransactionSynchronizationRegistry txRegistry;

    @EJB
    private ReserveService reserveService;
    @EJB
    private rest.service.impl.mouvements.MouvementsPeriodeService mouvementsPeriode;

    @EJB
    private rest.service.utils.ReportExcelExportService reportExcelExportService;

    @EJB
    private rest.service.InventaireService inventaireService;

    // ------------------------------------------------------------------ MOTIFS

    @Override
    public JSONArray motifs(String categorie) {
        JSONArray out = new JSONArray();
        try {
            TypedQuery<MotifSuggestionReserve> q;
            if (categorie == null || categorie.trim().isEmpty()) {
                q = em.createNamedQuery("MotifSuggestionReserve.findAll", MotifSuggestionReserve.class);
            } else {
                q = em.createNamedQuery("MotifSuggestionReserve.findByCategorie", MotifSuggestionReserve.class);
                q.setParameter("categorie", categorie.trim().toUpperCase());
            }
            for (MotifSuggestionReserve m : q.getResultList()) {
                out.put(new JSONObject().put("id", m.getId()).put("libelle", m.getLibelle()).put("categorie",
                        m.getCategorie() == null ? JSONObject.NULL : m.getCategorie()));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "motifs", e);
        }
        return out;
    }

    // ----------------------------------------------------------------- CREATION

    @Override
    public JSONObject creer(TUser user, String categorie, Integer motifId, String commentaire, List<JSONObject> items) {
        String cat = normaliserCategorie(categorie);
        if (items == null || items.isEmpty()) {
            return echec("Aucun article selectionne.");
        }
        // Motif obligatoire : chaque mouvement de reserve doit pouvoir etre justifie a posteriori.
        // Controle cote serveur, l'ecran ne fait qu'anticiper le refus.
        if (motifId == null) {
            return echec("Le motif est obligatoire : precisez pourquoi cette suggestion est creee.").put("code",
                    "MOTIF_OBLIGATOIRE");
        }
        MotifSuggestionReserve motif = em.find(MotifSuggestionReserve.class, motifId);
        if (motif == null) {
            return echec("Motif inconnu.").put("code", "MOTIF_OBLIGATOIRE");
        }

        TSuggestionReserve s = new TSuggestionReserve(IdGenerator.getComplexId());
        s.setStrREF(genererReference(cat));
        s.setStrCATEGORIE(cat);
        s.setStrORIGINE(TSuggestionReserve.ORIGINE_MANUELLE);
        s.setStrSTATUT(TSuggestionReserve.STATUT_A_TRAITER);
        s.setStrCOMMENTAIRE(commentaire);
        s.setLgEMPLACEMENTID(user.getLgEMPLACEMENTID());
        s.setLgUSERCREATEURID(user);
        s.setDtCREATED(new Date());
        s.setDtUPDATED(s.getDtCREATED());
        s.setMotif(motif);
        em.persist(s);

        int ajoutees = 0;
        int ignorees = 0;
        for (JSONObject item : items) {
            String familleId = item.optString("lg_FAMILLE_ID", null);
            if (familleId == null || familleId.trim().isEmpty()) {
                ignorees++;
                continue;
            }
            int qteDemandee = item.optInt("int_QTE", 0);
            if (ajouterLigne(user, s, familleId, qteDemandee) != null) {
                ajoutees++;
            } else {
                ignorees++;
            }
        }

        if (ajoutees == 0) {
            // Rien de proposable : on ne laisse pas une suggestion vide derriere nous.
            em.remove(s);
            return echec("Aucun article ne donne lieu a une proposition.");
        }

        LOG.log(Level.INFO, "creer suggestion={0} categorie={1} lignes={2} ignorees={3} user={4}",
                new Object[] { s.getLgSUGGESTIONRESERVEID(), cat, ajoutees, ignorees, user.getLgUSERID() });
        return new JSONObject().put("success", true).put("lg_SUGGESTION_RESERVE_ID", s.getLgSUGGESTIONRESERVEID())
                .put("str_REF", s.getStrREF()).put("lignes", ajoutees).put("ignorees", ignorees)
                .put("message", ajoutees + " article(s) dans la suggestion.");
    }

    /**
     * Ajoute une ligne en figeant la proposition du systeme et son explication. Retourne {@code null} si le produit est
     * deja present dans cette suggestion ou s'il n'y a rien a proposer.
     */
    private TSuggestionReserveDetail ajouterLigne(TUser user, TSuggestionReserve s, String familleId,
            int qteRetenueDemandee) {
        if (ligneExiste(s.getLgSUGGESTIONRESERVEID(), familleId)) {
            return null;
        }
        JSONObject p = reserveService.proposition(user, familleId, s.getStrCATEGORIE());
        if (p == null) {
            return null;
        }
        int proposition = p.optInt("int_PROPOSITION", 0);
        if (proposition <= 0 && qteRetenueDemandee <= 0) {
            return null;
        }
        TFamille famille = em.find(TFamille.class, familleId);
        if (famille == null || !Boolean.TRUE.equals(famille.getBoolRESERVE())) {
            // plan du 08/11 (9d) : un article dont la case « reserve » de la fiche n'est pas cochee n'a pas de stock
            // reserve ; sa ligne tomberait en echec au traitement.
            return null;
        }

        // Quand l'utilisateur saisit lui-meme une quantite alors que la regle automatique ne
        // propose rien, c'est LUI qui propose : sa valeur devient la proposition initiale.
        // Enregistrer zero afficherait une suggestion vide et marquerait la ligne "modifiee"
        // des son ouverture, alors que l'utilisateur n'a encore rien change.
        boolean saisieManuelle = (proposition <= 0 && qteRetenueDemandee > 0);
        int propositionInitiale = saisieManuelle ? qteRetenueDemandee : proposition;

        TSuggestionReserveDetail d = new TSuggestionReserveDetail(IdGenerator.getComplexId());
        d.setLgSUGGESTIONRESERVEID(s);
        d.setLgFAMILLEID(famille);
        d.setIntQTEPROPOSEE(propositionInitiale);
        d.setIntQTERETENUE(qteRetenueDemandee > 0 ? qteRetenueDemandee : propositionInitiale);
        d.setIntQTEDEPLACEE(0);
        d.setIntSTOCKRAYON(p.optInt("int_STOCK_RAYON", 0));
        d.setIntSTOCKRESERVE(p.optInt("int_STOCK_RESERVE", 0));
        d.setIntSEUILDECLENCHEUR(p.isNull("int_SEUIL_DECLENCHEUR") ? null : p.optInt("int_SEUIL_DECLENCHEUR"));
        d.setIntCIBLE(p.optInt("int_CIBLE", 0));
        d.setIntDISPONIBLE(p.optInt("int_DISPONIBLE", 0));
        // L'explication doit dire la verite : afficher une soustraction qui donne zero alors
        // que la ligne porte une quantite serait incomprehensible.
        // Quand l'utilisateur impose une quantite alors que la regle ne proposait rien, on le dit
        // simplement, et on rappelle ensuite l'etat des stocks a la creation.
        d.setStrFORMULE(saisieManuelle
                ? "Quantite de " + qteRetenueDemandee + " decidee par l'utilisateur : la regle "
                        + "automatique ne proposait rien. " + p.optString("str_FORMULE", "")
                : p.optString("str_FORMULE", ""));
        // La ligne n'est "modifiee" que si l'utilisateur s'ecarte reellement de ce qui a ete propose.
        d.setStrETAT(qteRetenueDemandee > 0 && qteRetenueDemandee != propositionInitiale
                ? TSuggestionReserveDetail.ETAT_MODIFIEE : TSuggestionReserveDetail.ETAT_PROPOSEE);
        d.setDtCREATED(new Date());
        em.persist(d);
        return d;
    }

    private boolean ligneExiste(String suggestionId, String familleId) {
        Query q = em.createNamedQuery("TSuggestionReserveDetail.findBySuggestionEtFamille");
        q.setParameter("suggestionId", suggestionId);
        q.setParameter("familleId", familleId);
        q.setMaxResults(1);
        return !q.getResultList().isEmpty();
    }

    // ------------------------------------------------------------------ LISTING

    @Override
    public JSONObject lister(TUser user, String statut, String categorie, String origine, Integer motifId,
            String search, String dtStart, String dtEnd, String userId, String controle, String tri, int start,
            int limit) {
        // Seulement l'emplacement de l'utilisateur (les suggestions anciennes sans emplacement restent visibles).
        StringBuilder jpql = new StringBuilder("SELECT s FROM TSuggestionReserve s LEFT JOIN s.lgEMPLACEMENTID se"
                + " WHERE (se IS NULL OR se.lgEMPLACEMENTID = :emplUtilisateur)");
        if (notBlank(statut)) {
            jpql.append(" AND s.strSTATUT = :statut");
        }
        if (notBlank(categorie)) {
            jpql.append(" AND s.strCATEGORIE = :categorie");
        }
        if (notBlank(origine)) {
            jpql.append(" AND s.strORIGINE = :origine");
        }
        if (motifId != null) {
            jpql.append(" AND s.motif.id = :motifId");
        }
        // Retour du 03/11 : une suggestion encore a traiter reste visible quelle que soit sa date de creation (la
        // suggestion automatique des ventes est creee une fois puis s'enrichit) ; les dates filtrent les suggestions
        // closes.
        if (notBlank(dtStart) || notBlank(dtEnd)) {
            List<String> dates = new ArrayList<>();
            if (notBlank(dtStart)) {
                dates.add("s.dtCREATED >= :dtStart");
            }
            if (notBlank(dtEnd)) {
                dates.add("s.dtCREATED <= :dtEnd");
            }
            jpql.append(" AND (s.strSTATUT IN ('").append(TSuggestionReserve.STATUT_A_TRAITER).append("', '")
                    .append(TSuggestionReserve.STATUT_EN_COURS).append("') OR (").append(String.join(" AND ", dates))
                    .append("))");
        }
        // Un meme filtre utilisateur porte sur les trois roles : createur, traitant ou cloturant.
        if (notBlank(userId)) {
            jpql.append(" AND (s.lgUSERCREATEURID.lgUSERID = :userId OR s.lgUSERTRAITANTID.lgUSERID = :userId"
                    + " OR s.lgUSERCLOTUREID.lgUSERID = :userId)");
        }
        // Recherche par produit : nom ou code CIP present dans l'une des lignes.
        if (notBlank(search)) {
            jpql.append(" AND EXISTS (SELECT d FROM TSuggestionReserveDetail d"
                    + " WHERE d.lgSUGGESTIONRESERVEID = s AND (d.lgFAMILLEID.strNAME LIKE :search"
                    + " OR d.lgFAMILLEID.intCIP LIKE :search))");
        }
        // Controle : seules les suggestions traitees peuvent l'etre, une suggestion a traiter n'est
        // donc jamais rendue par ce filtre, dans un sens comme dans l'autre.
        if ("O".equalsIgnoreCase(controle)) {
            jpql.append(" AND s.dtCONTROLE IS NOT NULL");
        } else if ("N".equalsIgnoreCase(controle)) {
            jpql.append(" AND s.dtCONTROLE IS NULL AND s.strSTATUT = '" + TSuggestionReserve.STATUT_TRAITEE + "'");
        }
        jpql.append(ordreDeTri(tri));

        TypedQuery<TSuggestionReserve> q = em.createQuery(jpql.toString(), TSuggestionReserve.class);
        appliquerParametres(q, statut, categorie, origine, motifId, search, dtStart, dtEnd, userId);
        q.setParameter("emplUtilisateur", emplacementDe(user));

        // Comptage sur les memes criteres, en remplacant la projection.
        String countJpql = jpql.toString().replaceFirst("SELECT s FROM", "SELECT COUNT(s) FROM");
        int ordreIdx = countJpql.indexOf(" ORDER BY ");
        if (ordreIdx > 0) {
            countJpql = countJpql.substring(0, ordreIdx);
        }
        TypedQuery<Long> qc = em.createQuery(countJpql, Long.class);
        appliquerParametres(qc, statut, categorie, origine, motifId, search, dtStart, dtEnd, userId);
        qc.setParameter("emplUtilisateur", emplacementDe(user));
        long total = qc.getSingleResult();

        if (limit > 0) {
            q.setFirstResult(Math.max(0, start));
            q.setMaxResults(limit);
        }

        List<TSuggestionReserve> page = q.getResultList();
        // Nombre de produits par suggestion : une seule requete pour toute la page, et non une par
        // ligne, pour ne pas alourdir l'affichage de la liste.
        java.util.Map<String, Integer> compteurs = compterLignes(page);
        java.util.Map<String, JSONObject> bons = bonsDesSuggestions(page);

        JSONArray results = new JSONArray();
        for (TSuggestionReserve s : page) {
            Integer nb = compteurs.get(s.getLgSUGGESTIONRESERVEID());
            JSONObject e = enteteJson(s).put("nb_produits", nb == null ? 0 : nb);
            JSONObject bl = s.getLgBONLIVRAISONID() == null ? null : bons.get(s.getLgBONLIVRAISONID());
            if (bl != null) {
                // date et heure d'entree : celles de la suggestion, creee par l'entree en stock elle-meme ; operateur :
                // l'utilisateur du BL (plan du 20/12 : le createur de la suggestion est desormais le compte systeme)
                String operateur = bl.optString("str_OPERATEUR_BL", "");
                e.put("bl", new JSONObject(bl.toString()).put("dt_ENTREE", dateTexte(s.getDtCREATED())).put(
                        "str_OPERATEUR", operateur.isEmpty() ? nomUtilisateur(s.getLgUSERCREATEURID()) : operateur));
            }
            results.put(e);
        }
        return new JSONObject().put("total", total).put("results", results);
    }

    /**
     * Plan du 15/12, point 7 : BL des suggestions creees par une entree en stock (numero, grossiste, date du BL,
     * montants HT, TVA, TTC), en une requete pour toute la page. Un BL retire depuis n'est pas rendu : pas d'icone.
     */
    private java.util.Map<String, JSONObject> bonsDesSuggestions(List<TSuggestionReserve> page) {
        java.util.Map<String, JSONObject> out = new java.util.HashMap<>();
        java.util.Set<String> ids = new java.util.LinkedHashSet<>();
        for (TSuggestionReserve s : page) {
            if (s.getLgBONLIVRAISONID() != null && !s.getLgBONLIVRAISONID().trim().isEmpty()) {
                ids.add(s.getLgBONLIVRAISONID());
            }
        }
        if (ids.isEmpty()) {
            return out;
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> lignes = em.createQuery("SELECT b.lgBONLIVRAISONID, b.strREFLIVRAISON, g.strLIBELLE,"
                    + " b.dtDATELIVRAISON, b.intMHT, b.intTVA, b.intHTTC, u FROM TBonLivraison b LEFT JOIN b.lgORDERID o"
                    + " LEFT JOIN o.lgGROSSISTEID g LEFT JOIN b.lgUSERID u WHERE b.lgBONLIVRAISONID IN :ids")
                    .setParameter("ids", new ArrayList<>(ids)).getResultList();
            for (Object[] l : lignes) {
                out.put(String.valueOf(l[0]), new JSONObject().put("lg_BON_LIVRAISON_ID", String.valueOf(l[0]))
                        .put("str_REF_LIVRAISON", texte((String) l[1])).put("str_GROSSISTE", texte((String) l[2]))
                        .put("dt_DATE_LIVRAISON",
                                l[3] instanceof Date ? new SimpleDateFormat("dd/MM/yyyy").format((Date) l[3]) : "")
                        .put("int_MHT", montantBl(l[4])).put("int_TVA", montantBl(l[5]))
                        .put("int_HTTC", montantBl(l[6]))
                        /*
                         * plan du 20/12, point 1 : la suggestion est desormais creee par « Système » ; l'operateur de
                         * l'entree en stock est celui que l'entree pose sur le BL (CommandeServiceImpl, cloture du BL)
                         */
                        .put("str_OPERATEUR_BL", l[7] instanceof TUser ? nomUtilisateur((TUser) l[7]) : ""));
            }
        } catch (Exception e) {
            // l'icone du BL est une aide : la liste s'affiche sans elle plutot que d'echouer
            LOG.log(Level.WARNING, "BL des suggestions non lus", e);
            out.clear();
        }
        return out;
    }

    private static long montantBl(Object v) {
        return v instanceof Number ? ((Number) v).longValue() : 0L;
    }

    /** Statuts d'une suggestion qui reste a traiter. */
    private static final String STATUTS_EN_ATTENTE = "('" + TSuggestionReserve.STATUT_A_TRAITER + "','"
            + TSuggestionReserve.STATUT_EN_COURS + "')";

    @Override
    public JSONArray suggestionsEnAttente(TUser user, int limit) {
        JSONArray out = new JSONArray();
        try {
            String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            TypedQuery<TSuggestionReserve> q = em.createQuery(
                    "SELECT s FROM TSuggestionReserve s WHERE s.lgEMPLACEMENTID.lgEMPLACEMENTID = :empl"
                            + " AND s.strSTATUT IN " + STATUTS_EN_ATTENTE + " ORDER BY s.dtCREATED DESC",
                    TSuggestionReserve.class);
            q.setParameter("empl", empl);
            if (limit > 0) {
                q.setMaxResults(limit);
            }
            List<TSuggestionReserve> page = q.getResultList();
            java.util.Map<String, Integer> compteurs = compterLignes(page);
            for (TSuggestionReserve s : page) {
                Integer nb = compteurs.get(s.getLgSUGGESTIONRESERVEID());
                out.put(enteteJson(s).put("nb_produits", nb == null ? 0 : nb));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "suggestionsEnAttente", e);
        }
        return out;
    }

    @Override
    public long compterSuggestionsEnAttente(TUser user) {
        try {
            String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            TypedQuery<Long> q = em.createQuery(
                    "SELECT COUNT(s) FROM TSuggestionReserve s WHERE s.lgEMPLACEMENTID.lgEMPLACEMENTID = :empl"
                            + " AND s.strSTATUT IN " + STATUTS_EN_ATTENTE,
                    Long.class);
            q.setParameter("empl", empl);
            return q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "compterSuggestionsEnAttente", e);
            return 0L;
        }
    }

    @Override
    public JSONObject produitsDesSuggestions(TUser user, List<String> ids, String statut, String categorie,
            String origine, Integer motifId, String search, String dtStart, String dtEnd, String userId,
            String controle, int start, int limit) {
        try {
            List<String> suggestionIds;
            if (ids != null && !ids.isEmpty()) {
                // Selection explicite : les filtres de l'ecran ne s'appliquent plus.
                suggestionIds = ids;
            } else {
                // limit a 0 : on reprend TOUTES les suggestions du resultat de recherche, et non la
                // seule page affichee.
                JSONObject liste = lister(user, statut, categorie, origine, motifId, search, dtStart, dtEnd, userId,
                        controle, null, 0, 0);
                JSONArray arr = liste.optJSONArray("results");
                suggestionIds = new ArrayList<>();
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        String id = arr.getJSONObject(i).optString("lg_SUGGESTION_RESERVE_ID", null);
                        if (id != null && !id.isEmpty()) {
                            suggestionIds.add(id);
                        }
                    }
                }
            }
            if (suggestionIds.isEmpty()) {
                return new JSONObject().put("total", 0).put("results", new JSONArray());
            }

            // Produits distincts de ces suggestions, lignes retirees exclues : elles ne font plus
            // partie de la suggestion, il n'y a pas lieu de les inventorier.
            @SuppressWarnings("unchecked")
            List<String> familleIds = em
                    .createQuery("SELECT DISTINCT d.lgFAMILLEID.lgFAMILLEID FROM TSuggestionReserveDetail d"
                            + " WHERE d.lgSUGGESTIONRESERVEID.lgSUGGESTIONRESERVEID IN :ids"
                            + " AND d.strETAT <> :retiree ORDER BY d.lgFAMILLEID.lgFAMILLEID")
                    .setParameter("ids", suggestionIds).setParameter("retiree", TSuggestionReserveDetail.ETAT_SUPPRIMEE)
                    .getResultList();

            long total = familleIds.size();
            List<String> page = familleIds;
            if (limit > 0) {
                int from = Math.min(Math.max(0, start), familleIds.size());
                page = familleIds.subList(from, Math.min(familleIds.size(), from + limit));
            }
            JSONArray articles = reserveService.articlesJson(page, user);
            /* plan du 03/12, point 1 : sens de chaque produit, qui decide du type d'inventaire */
            if (!page.isEmpty()) {
                java.util.Map<String, java.util.Set<String>> sens = new java.util.HashMap<>();
                @SuppressWarnings("unchecked")
                List<Object[]> rows = em.createQuery("SELECT DISTINCT d.lgFAMILLEID.lgFAMILLEID,"
                        + " d.lgSUGGESTIONRESERVEID.strCATEGORIE FROM TSuggestionReserveDetail d"
                        + " WHERE d.lgSUGGESTIONRESERVEID.lgSUGGESTIONRESERVEID IN :ids AND d.strETAT <> :retiree"
                        + " AND d.lgFAMILLEID.lgFAMILLEID IN :page").setParameter("ids", suggestionIds)
                        .setParameter("retiree", TSuggestionReserveDetail.ETAT_SUPPRIMEE).setParameter("page", page)
                        .getResultList();
                for (Object[] r : rows) {
                    sens.computeIfAbsent(String.valueOf(r[0]), k -> new java.util.TreeSet<>())
                            .add(rest.service.suggestion.InventaireParSens.sens(String.valueOf(r[1])));
                }
                for (int i = 0; i < articles.length(); i++) {
                    JSONObject a = articles.getJSONObject(i);
                    java.util.Set<String> ss = sens.get(a.optString("lg_FAMILLE_ID", ""));
                    a.put("str_SENS", ss == null ? "" : String.join(",", ss));
                }
            }
            return new JSONObject().put("total", total).put("results", articles);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produitsDesSuggestions", e);
            return new JSONObject().put("total", 0).put("results", new JSONArray());
        }
    }

    /** Compte les lignes non retirees de chaque suggestion de la page, en une seule requete. */
    private java.util.Map<String, Integer> compterLignes(List<TSuggestionReserve> page) {
        java.util.Map<String, Integer> out = new java.util.HashMap<>();
        if (page == null || page.isEmpty()) {
            return out;
        }
        List<String> ids = new ArrayList<>();
        for (TSuggestionReserve s : page) {
            ids.add(s.getLgSUGGESTIONRESERVEID());
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> rows = em
                    .createQuery("SELECT d.lgSUGGESTIONRESERVEID.lgSUGGESTIONRESERVEID, COUNT(d)"
                            + " FROM TSuggestionReserveDetail d"
                            + " WHERE d.lgSUGGESTIONRESERVEID.lgSUGGESTIONRESERVEID IN :ids"
                            + " AND d.strETAT <> :retiree" + " GROUP BY d.lgSUGGESTIONRESERVEID.lgSUGGESTIONRESERVEID")
                    .setParameter("ids", ids).setParameter("retiree", TSuggestionReserveDetail.ETAT_SUPPRIMEE)
                    .getResultList();
            for (Object[] r : rows) {
                out.put(String.valueOf(r[0]), ((Number) r[1]).intValue());
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "compterLignes", e);
        }
        return out;
    }

    private void appliquerParametres(Query q, String statut, String categorie, String origine, Integer motifId,
            String search, String dtStart, String dtEnd, String userId) {
        if (notBlank(statut)) {
            q.setParameter("statut", statut.trim().toUpperCase());
        }
        if (notBlank(categorie)) {
            q.setParameter("categorie", normaliserCategorie(categorie));
        }
        if (notBlank(origine)) {
            q.setParameter("origine", origine.trim().toUpperCase());
        }
        if (motifId != null) {
            q.setParameter("motifId", motifId);
        }
        if (notBlank(dtStart)) {
            q.setParameter("dtStart", debutDeJournee(dtStart), javax.persistence.TemporalType.TIMESTAMP);
        }
        if (notBlank(dtEnd)) {
            q.setParameter("dtEnd", finDeJournee(dtEnd), javax.persistence.TemporalType.TIMESTAMP);
        }
        if (notBlank(userId)) {
            q.setParameter("userId", userId.trim());
        }
        if (notBlank(search)) {
            q.setParameter("search", "%" + search.trim() + "%");
        }
    }

    private static String ordreDeTri(String tri) {
        if ("statut".equalsIgnoreCase(tri)) {
            return " ORDER BY s.strSTATUT ASC, s.dtCREATED DESC";
        }
        if ("utilisateur".equalsIgnoreCase(tri)) {
            return " ORDER BY s.lgUSERCREATEURID.strFIRSTNAME ASC, s.dtCREATED DESC";
        }
        return " ORDER BY s.dtCREATED DESC";
    }

    // ------------------------------------------------------------------- DETAIL

    private static String emplacementDe(TUser user) {
        return user != null && user.getLgEMPLACEMENTID() != null ? user.getLgEMPLACEMENTID().getLgEMPLACEMENTID() : "";
    }

    /** Une suggestion d'un autre emplacement n'est ni lue ni ouverte (une suggestion sans emplacement l'est). */
    private static boolean memeEmplacement(TUser user, TSuggestionReserve s) {
        return s.getLgEMPLACEMENTID() == null
                || emplacementDe(user).equals(s.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
    }

    @Override
    public JSONObject detail(TUser user, String suggestionId) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null || !memeEmplacement(user, s)) {
            return echec("Suggestion introuvable.");
        }
        JSONArray lignes = new JSONArray();
        List<TSuggestionReserveDetail> details = chargerLignes(suggestionId);
        java.util.Map<String, JSONObject> actuels = actuels(user, s, details);
        for (TSuggestionReserveDetail d : details) {
            lignes.put(ligneJson(user, d, actuels));
        }
        return new JSONObject().put("success", true).put("entete", enteteJson(s)).put("lignes", lignes);
    }

    private List<TSuggestionReserveDetail> chargerLignes(String suggestionId) {
        TypedQuery<TSuggestionReserveDetail> q = em.createNamedQuery("TSuggestionReserveDetail.findBySuggestion",
                TSuggestionReserveDetail.class);
        q.setParameter("suggestionId", suggestionId);
        // J28-7 : les indications EclipseLink de lecture par paquets (retour du 03/11) etaient ignorees par
        // Hibernate, et journalisees a chaque ouverture ; retirees, la lecture est la meme.
        return q.getResultList();
    }

    // ---------------------------------------------------------------- VERROU

    /**
     * Au-dela de ce delai sans activite, le verrou est considere comme abandonne. Sans cela, un poste ferme brutalement
     * condamnerait la suggestion pour tout le monde.
     */
    private static final long VERROU_EXPIRATION_MS = 20L * 60L * 1000L;

    @Override
    public JSONObject ouvrirPourTraitement(TUser user, String suggestionId) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null || !memeEmplacement(user, s)) {
            return echec("Suggestion introuvable.");
        }
        /*
         * Plan du 15/12 (suite, 16/12), confirme par test : deux postes qui ouvraient au meme instant lisaient tous
         * deux la suggestion libre et obtenaient tous deux la saisie. Relue sous verrou avant toute decision : les
         * ouvertures passent l'une apres l'autre et voient l'etat a jour.
         */
        em.refresh(s, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        JSONObject detail = detail(user, suggestionId);
        if (!detail.optBoolean("success", false)) {
            return detail;
        }

        TUser occupant = s.getLgUSERVERROUID();
        boolean perime = s.getDtVERROU() == null
                || (System.currentTimeMillis() - s.getDtVERROU().getTime()) > VERROU_EXPIRATION_MS;
        boolean libre = occupant == null || perime;
        // plan du 15/12 (suite) : « par moi » = meme utilisateur ET meme poste ; sur un autre poste, consultation seule
        boolean parMoi = occupant != null && occupant.getLgUSERID().equals(user.getLgUSERID()) && memePoste(s);

        // Une suggestion close n'est plus modifiable : inutile de la verrouiller.
        boolean close = TSuggestionReserve.STATUT_TRAITEE.equals(s.getStrSTATUT())
                || TSuggestionReserve.STATUT_SUPPRIMEE.equals(s.getStrSTATUT())
                || TSuggestionReserve.STATUT_ANNULEE.equals(s.getStrSTATUT());

        if (close) {
            return detail.put("modifiable", false).put("verrou_par", "").put("verrou_depuis", "")
                    .put("motif_lecture_seule", "Cette suggestion est cloturee : elle est consultable uniquement.");
        }
        if (libre || parMoi) {
            prendreVerrou(user, s);
            // plan du 15/12, point 5 : date de premiere ouverture (depuis le plan du 20/12, point 1, une suggestion
            // fermee sans saisie recoit de nouveau les produits automatiques : voir libreAuxAjouts)
            if (s.getDtOUVERTURE() == null) {
                s.setDtOUVERTURE(s.getDtVERROU());
            }
            em.merge(s);
            LOG.log(Level.INFO, "verrou pris suggestion={0} user={1}",
                    new Object[] { suggestionId, user.getLgUSERID() });
            return detail.put("modifiable", true).put("verrou_par", "").put("verrou_depuis", "");
        }

        // Occupee par quelqu'un d'autre : on laisse consulter, sans autoriser la saisie.
        LOG.log(Level.INFO, "verrou refuse suggestion={0} occupant={1} demandeur={2}",
                new Object[] { suggestionId, occupant.getLgUSERID(), user.getLgUSERID() });
        return detail.put("modifiable", false).put("verrou_par", nomUtilisateur(occupant))
                .put("verrou_poste", texte(s.getStrPOSTEVERROUNOM())).put("verrou_depuis", dateTexte(s.getDtVERROU()))
                .put("motif_lecture_seule", occupation(s) + ". Vous pouvez la consulter, mais pas la modifier tant"
                        + " qu'elle est ouverte là-bas.");
    }

    @Override
    public JSONObject libererVerrou(TUser user, String suggestionId) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null) {
            return echec("Suggestion introuvable.");
        }
        // On ne libere que SON propre verrou : personne ne peut deloger quelqu'un d'autre.
        // plan du 15/12 (suite) : et seulement depuis le poste qui le tient (une consultation ailleurs ne le libere
        // pas)
        if (s.getLgUSERVERROUID() != null && s.getLgUSERVERROUID().getLgUSERID().equals(user.getLgUSERID())
                && memePoste(s)) {
            s.setLgUSERVERROUID(null);
            s.setDtVERROU(null);
            s.setStrPOSTEVERROU(null);
            s.setStrPOSTEVERROUNOM(null);
            em.merge(s);
            LOG.log(Level.INFO, "verrou libere suggestion={0} user={1}",
                    new Object[] { suggestionId, user.getLgUSERID() });
        }
        return new JSONObject().put("success", true);
    }

    /**
     * Verifie que l'utilisateur detient bien la suggestion avant toute modification, et prolonge son verrou.
     *
     * @return {@code null} si l'operation peut se poursuivre, sinon le refus a retourner tel quel
     */
    static final String CODE_SUPPRIMEE = "SUGGESTION_SUPPRIMEE";
    /** Plan du 15/12 (suite) : ligne deja traitee par un traitement simultane, laissee telle quelle. */
    static final String CODE_DEJA_TRAITEE = "DEJA_TRAITEE";
    static final String MESSAGE_SUPPRIMEE_AILLEURS = "Cette suggestion a ete supprimee : vos modifications ne sont pas"
            + " enregistrees.";

    /**
     * Plan du 15/12 (suite, 16/12) : la suggestion est-elle tenue par le poste de la requete en cours ? Poste inconnu
     * (verrou d'avant la migration, ou traitement sans requete) : on ne bloque pas.
     */
    private static boolean memePoste(TSuggestionReserve s) {
        String ici = util.ContexteRequete.identifiantPoste();
        return s.getStrPOSTEVERROU() == null || ici == null || s.getStrPOSTEVERROU().equalsIgnoreCase(couper(ici));
    }

    private static void prendreVerrou(TUser user, TSuggestionReserve s) {
        s.setLgUSERVERROUID(user);
        s.setDtVERROU(new Date());
        String id = util.ContexteRequete.identifiantPoste();
        if (id != null) {
            String nom = util.ContexteRequete.poste();
            s.setStrPOSTEVERROU(couper(id));
            s.setStrPOSTEVERROUNOM(couper(nom != null && !nom.trim().isEmpty() ? nom : id));
        }
    }

    private static String couper(String v) {
        return v == null ? null : v.length() > 100 ? v.substring(0, 100) : v;
    }

    /** « Prenom Nom a deja ouvert cette suggestion sur le poste P depuis le ... » (poste omis s'il est inconnu). */
    private static String occupation(TSuggestionReserve s) {
        String poste = s.getStrPOSTEVERROUNOM();
        return nomUtilisateur(s.getLgUSERVERROUID()) + " a déjà ouvert cette suggestion"
                + (poste != null && !poste.trim().isEmpty() ? " sur le poste " + poste : "") + " depuis "
                + dateTexte(s.getDtVERROU());
    }

    private JSONObject verifierVerrou(TUser user, TSuggestionReserve s) {
        if (s == null) {
            return echec("Suggestion introuvable.");
        }
        /*
         * Plan du 15/12 (suite, 16/12), risque confirme par test : la suggestion avait ete lue avant d'attendre une
         * suppression en cours sur l'autre onglet ou poste ; le controle ci-dessous portait sur cette lecture ancienne,
         * puis l'en-tete etait reecrit en entier avec l'ancien statut : la suggestion supprimee repassait « a traiter »
         * et son stock etait deplace. Relue ici sous verrou (lecture a jour), avant tout controle et toute ecriture.
         */
        em.refresh(s, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        /*
         * Demande du 13/11 : supprimee depuis un autre poste pendant qu'on la modifiait ici. Sans ce refus, la saisie
         * continuait sur une suggestion supprimee et reprenait son verrou.
         */
        if (TSuggestionReserve.STATUT_SUPPRIMEE.equals(s.getStrSTATUT())) {
            return echec(MESSAGE_SUPPRIMEE_AILLEURS).put("code", CODE_SUPPRIMEE);
        }
        /*
         * Contre-verification du 21/12 : cloturee (ou annulee) entre-temps, depuis l'autre onglet. Sans ce refus, un «
         * Traiter » relance la finalisation (date et auteur de cloture reecrits) et une saisie tardive remet une ligne
         * retiree a « modifiee ». Lecture a jour ci-dessus, aucune ecriture avant le refus.
         */
        JSONObject refusClose = refusSiCloturee(s);
        if (refusClose != null) {
            return refusClose;
        }
        TUser occupant = s.getLgUSERVERROUID();
        boolean perime = s.getDtVERROU() == null
                || (System.currentTimeMillis() - s.getDtVERROU().getTime()) > VERROU_EXPIRATION_MS;
        if (occupant != null && !perime && (!occupant.getLgUSERID().equals(user.getLgUSERID()) || !memePoste(s))) {
            return echec(occupation(s) + " : vos modifications ne peuvent pas être enregistrées tant qu'elle y est"
                    + " ouverte.").put("code", "SUGGESTION_OCCUPEE");
        }
        // L'utilisateur travaille dessus : on repousse l'expiration.
        prendreVerrou(user, s);
        em.merge(s);
        return null;
    }

    // ------------------------------------------------------------ SAISIE LIGNES

    /** Article dont la case « reserve » de la fiche n'est pas cochee (plan du 08/11, 9d). */
    static final String CODE_HORS_RESERVE = "PRODUIT_HORS_RESERVE";
    static final String MESSAGE_HORS_RESERVE = "Article plus gere en reserve : la case « reserve » de sa fiche article"
            + " n'est pas cochee.";

    @Override
    public JSONObject ajouterLigneSaisie(TUser user, String suggestionId, String produitId, int quantite) {
        TSuggestionReserve s = suggestionId == null ? null : em.find(TSuggestionReserve.class, suggestionId);
        // meme refus que ouvrir : une suggestion d'un autre emplacement n'existe pas pour cet utilisateur
        if (s == null || !memeEmplacement(user, s)) {
            return echec("Suggestion introuvable.");
        }
        if (!TSuggestionReserve.STATUT_A_TRAITER.equals(s.getStrSTATUT())
                && !TSuggestionReserve.STATUT_EN_COURS.equals(s.getStrSTATUT())) {
            return echec("Cette suggestion est cloturee : elle est consultable uniquement.").put("code",
                    "SUGGESTION_CLOTUREE");
        }
        if (!notBlank(produitId)) {
            return echec("Produit absent.");
        }
        if (quantite <= 0) {
            return echec("La quantite doit etre superieure a zero.");
        }
        TFamille famille = em.find(TFamille.class, produitId.trim());
        if (famille == null || !"enable".equals(famille.getStrSTATUT())) {
            return echec("Produit introuvable.");
        }
        if (ligneExiste(s.getLgSUGGESTIONRESERVEID(), famille.getLgFAMILLEID())) {
            return echec("Ce produit est deja dans la suggestion : modifiez sa quantite.").put("code", "DEJA_PRESENT");
        }
        if (!Boolean.TRUE.equals(famille.getBoolRESERVE())) {
            return echec(MESSAGE_HORS_RESERVE).put("code", "NON_GERE_EN_RESERVE");
        }
        JSONObject refus = verifierVerrou(user, s);
        if (refus != null) {
            return refus;
        }
        TSuggestionReserveDetail d = ajouterLigne(user, s, famille.getLgFAMILLEID(), quantite);
        if (d == null) {
            return echec("Ce produit ne peut pas etre suggere pour la reserve.").put("code", "NON_PROPOSABLE");
        }
        marquerEnCours(s, user);
        LOG.log(Level.INFO, "ligne ajoutee suggestion={0} produit={1} user={2}",
                new Object[] { suggestionId, famille.getLgFAMILLEID(), user.getLgUSERID() });
        return new JSONObject().put("success", true).put("ligne", ligneJson(user, d));
    }

    @Override
    public JSONObject majQuantiteRetenue(TUser user, String detailId, int qte, String motif) {
        TSuggestionReserveDetail d = em.find(TSuggestionReserveDetail.class, detailId);
        if (d == null) {
            return echec("Ligne introuvable.");
        }
        relireSousVerrou(d);
        JSONObject refusClose = refusSiCloturee(d.getLgSUGGESTIONRESERVEID());
        if (refusClose != null) {
            return refusClose;
        }
        if (TSuggestionReserveDetail.ETAT_TRAITEE.equals(d.getStrETAT())) {
            return echec("Cette ligne a deja ete traitee : sa quantite n'est plus modifiable.");
        }
        if (TSuggestionReserveDetail.ETAT_ANNULEE.equals(d.getStrETAT())) {
            return echec("Cette ligne a ete annulee : sa quantite n'est plus modifiable.");
        }
        if (qte < 0) {
            return echec("La quantite ne peut pas etre negative.");
        }
        JSONObject refus = verifierVerrou(user, d.getLgSUGGESTIONRESERVEID());
        if (refus != null) {
            return refus;
        }
        // Zero retire la ligne, sans creer le moindre mouvement de stock.
        if (qte == 0) {
            return supprimerLigne(user, detailId, motif);
        }

        d.setIntQTERETENUE(qte);
        // Valider une quantite est un acte de l'utilisateur, meme lorsqu'il confirme la valeur proposee :
        // la ligne passe donc a MODIFIEE, ce qui la distingue visuellement de celles encore non vues.
        d.setStrETAT(TSuggestionReserveDetail.ETAT_MODIFIEE);
        if (notBlank(motif)) {
            d.setStrMOTIFLIGNE(motif.trim());
        }
        d.setDtUPDATED(new Date());
        em.merge(d);
        marquerEnCours(d.getLgSUGGESTIONRESERVEID(), user);
        return new JSONObject().put("success", true).put("lg_SUGGESTION_RESERVE_DETAIL_ID", detailId)
                .put("int_QTE_RETENUE", qte).put("str_ETAT", d.getStrETAT());
    }

    @Override
    public JSONObject supprimerLigne(TUser user, String detailId, String motif) {
        TSuggestionReserveDetail d = em.find(TSuggestionReserveDetail.class, detailId);
        if (d == null) {
            return echec("Ligne introuvable.");
        }
        relireSousVerrou(d);
        JSONObject refusClose = refusSiCloturee(d.getLgSUGGESTIONRESERVEID());
        if (refusClose != null) {
            return refusClose;
        }
        if (TSuggestionReserveDetail.ETAT_TRAITEE.equals(d.getStrETAT())) {
            return echec("Cette ligne a deja ete traitee : elle ne peut plus etre retiree.");
        }
        JSONObject refusVerrou = verifierVerrou(user, d.getLgSUGGESTIONRESERVEID());
        if (refusVerrou != null) {
            return refusVerrou;
        }
        // La ligne est conservee en base, marquee SUPPRIMEE : la trace de ce qui avait ete propose subsiste.
        d.setStrETAT(TSuggestionReserveDetail.ETAT_SUPPRIMEE);
        d.setIntQTERETENUE(0);
        d.setStrMOTIFLIGNE(notBlank(motif) ? motif.trim() : "Retiree par l'utilisateur");
        d.setDtUPDATED(new Date());
        em.merge(d);
        marquerEnCours(d.getLgSUGGESTIONRESERVEID(), user);
        LOG.log(Level.INFO, "ligne retiree detail={0} user={1}", new Object[] { detailId, user.getLgUSERID() });
        // plan du 20/12, point 4.b : la derniere ligne restante d'une suggestion traitee en partie la termine
        boolean terminee = terminerSiPlusRienAFaire(d.getLgSUGGESTIONRESERVEID(), user);
        return new JSONObject().put("success", true).put("lg_SUGGESTION_RESERVE_DETAIL_ID", detailId)
                .put("str_ETAT", TSuggestionReserveDetail.ETAT_SUPPRIMEE).put("suggestion_terminee", terminee)
                .put("message", terminee ? "Ligne retiree : plus rien a traiter, la suggestion est cloturee."
                        : "Ligne retiree.");
    }

    /**
     * Plan du 15/12 (suite, 16/12), risque confirme par test : une ligne modifiee ou retiree pendant son traitement
     * (deux onglets du meme poste). La modification ecrivait la ligne puis la suggestion, le traitement tenait la
     * suggestion puis ecrivait la ligne : interblocage, l'une des deux echouait (erreur 500), et la ligne lue avant
     * l'attente pouvait repasser « modifiee » apres le traitement. On prend d'abord la suggestion, comme le traitement
     * (meme ordre : suggestion puis ligne), puis on relit la ligne a jour (lecture verrouillee) : les controles d'etat
     * portent sur l'etat valide.
     */
    private void relireSousVerrou(TSuggestionReserveDetail d) {
        if (d.getLgSUGGESTIONRESERVEID() != null) {
            em.refresh(d.getLgSUGGESTIONRESERVEID(), javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        }
        em.refresh(d, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
    }

    /**
     * Contre-verification du 21/12 : une saisie arrivee d'un autre onglet apres la cloture remettait une ligne retiree
     * a « modifiee » dans une suggestion cloturee. Appele apres la relecture sous verrou, avant toute ecriture (une
     * suggestion supprimee garde son propre refus, dans verifierVerrou).
     */
    private static JSONObject refusSiCloturee(TSuggestionReserve s) {
        if (s != null && (TSuggestionReserve.STATUT_TRAITEE.equals(s.getStrSTATUT())
                || TSuggestionReserve.STATUT_ANNULEE.equals(s.getStrSTATUT()))) {
            return echec("Cette suggestion est cloturee : elle est consultable uniquement.").put("code",
                    "SUGGESTION_CLOTUREE");
        }
        return null;
    }

    /** Motif enregistre quand une suggestion manuelle est supprimee sans motif saisi (plan du 10/11, point 3). */
    public static final String MOTIF_SUPPRESSION_MANUELLE = "Suggestion manuelle supprimée sans motif";

    @Override
    public JSONObject supprimerSuggestion(TUser user, String suggestionId, String motif) {
        // Motif obligatoire, controle aussi cote serveur : l'ecran le demande deja, mais une fois la
        // suggestion supprimee ce motif reste le SEUL element expliquant sa disparition. Le rendre
        // facultatif ici laisserait passer les suppressions non motivees venues d'un autre appelant.
        /*
         * Demande du 13/11 : une suggestion ouverte sur un autre poste se supprime quand meme. Le verrou de saisie
         * protege les QUANTITES (deux personnes ne modifient pas les memes lignes), pas l'existence de la suggestion :
         * un poste oublie ouvert la bloquait pour tous pendant 20 minutes. La ligne est lue en verrou d'ecriture, et
         * c'est la PREMIERE lecture de la transaction : un traitement en cours sur l'autre poste (traiterLigneIsolee
         * prend le meme verrou) attend la fin de la suppression puis la voit supprimee, ou bien la suppression attend
         * la fin de la ligne traitee et la compte plus bas.
         */
        TSuggestionReserve s = suggestionId == null ? null
                : em.find(TSuggestionReserve.class, suggestionId, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (s == null) {
            return echec("Suggestion introuvable.");
        }
        // Plan du 10/11, point 3 : une suggestion MANUELLE se supprime sans motif (celui qui l'a creee la retire) ; la
        // trace dit alors qui et quand, avec un motif fixe. Les suggestions automatiques gardent le motif obligatoire.
        if (!notBlank(motif)) {
            if (!TSuggestionReserve.ORIGINE_MANUELLE.equals(s.getStrORIGINE())) {
                return echec("Le motif de la suppression est obligatoire.");
            }
            motif = MOTIF_SUPPRESSION_MANUELLE;
        }
        if (TSuggestionReserve.STATUT_SUPPRIMEE.equals(s.getStrSTATUT())) {
            return echec("Cette suggestion est deja supprimee.");
        }
        if (TSuggestionReserve.STATUT_ANNULEE.equals(s.getStrSTATUT())) {
            // Elle porte la trace de mouvements executes puis defaits : la supprimer effacerait
            // cet historique de l'ecran.
            return echec("Cette suggestion a ete annulee : elle est conservee pour l'historique "
                    + "et ne peut plus etre supprimee.");
        }
        // Ouverte par quelqu'un d'autre (verrou recent) : supprimee quand meme, et le message le dit.
        TUser occupant = s.getLgUSERVERROUID();
        boolean ouverteAilleurs = occupant != null && s.getDtVERROU() != null
                && (System.currentTimeMillis() - s.getDtVERROU().getTime()) <= VERROU_EXPIRATION_MS
                && (!occupant.getLgUSERID().equals(user.getLgUSERID()) || !memePoste(s));
        String posteOccupant = texte(s.getStrPOSTEVERROUNOM());
        // Un mouvement de stock deja execute ne doit jamais pouvoir etre masque par une suppression. Compte lu en base
        // (et non sur les lignes gardees en memoire) : une ligne traitee a l'instant sur l'autre poste est vue.
        Long traitees = em
                .createQuery(
                        "SELECT COUNT(d) FROM TSuggestionReserveDetail d"
                                + " WHERE d.lgSUGGESTIONRESERVEID.lgSUGGESTIONRESERVEID = :id AND d.strETAT = :etat",
                        Long.class)
                .setParameter("id", suggestionId).setParameter("etat", TSuggestionReserveDetail.ETAT_TRAITEE)
                .getSingleResult();
        if (traitees != null && traitees > 0) {
            return echec("Cette suggestion contient des lignes deja traitees : elle ne peut plus etre supprimee. "
                    + "Utilisez « Clôturer » dans la fenêtre de traitement pour la terminer en gardant les mouvements faits,"
                    + " ou l'annulation par mouvement inverse.");
        }
        s.setLgUSERVERROUID(null);
        s.setDtVERROU(null);
        s.setStrPOSTEVERROU(null);
        s.setStrPOSTEVERROUNOM(null);
        s.setStrSTATUT(TSuggestionReserve.STATUT_SUPPRIMEE);
        // Borne alignee sur la colonne str_COMMENTAIRE (500) : un motif plus long ferait echouer
        // l'enregistrement au lieu d'etre simplement raccourci.
        s.setStrCOMMENTAIRE(org.apache.commons.lang3.StringUtils.abbreviate(motif.trim(), 500));
        s.setLgUSERCLOTUREID(user);
        s.setDtCLOTURE(new Date());
        s.setDtUPDATED(s.getDtCLOTURE());
        em.merge(s);
        LOG.log(Level.INFO, "suggestion supprimee={0} user={1} ouverteAilleurs={2}",
                new Object[] { suggestionId, user.getLgUSERID(), ouverteAilleurs });
        JSONObject ok = new JSONObject().put("success", true).put("ouverte_ailleurs", ouverteAilleurs);
        return ok.put("message",
                ouverteAilleurs ? "Suggestion " + s.getStrREF() + " supprimée. Elle était ouverte par "
                        + nomUtilisateur(occupant) + (posteOccupant.isEmpty() ? "" : " sur le poste " + posteOccupant)
                        + " : ses modifications ne seront plus enregistrées."
                        : "Suggestion " + s.getStrREF() + " supprimée.");
    }

    // ------------------------------------------------------------------ CLOTURE

    @Override
    public JSONObject cloturer(TUser user, String suggestionId) {
        /*
         * Plan du 20/12, point 4.b (SR-RAY-7VJ3Q et SR-RES-261208-192600 sur plaque) : une suggestion traitee en partie
         * ne pouvait ni etre supprimee (refus voulu : elle porte des mouvements reels) ni etre terminee. Premiere
         * lecture de la transaction en verrou d'ecriture, comme la suppression : un traitement en cours sur l'autre
         * poste attend la fin de la cloture, ou la cloture attend la fin de la ligne traitee et la voit traitee.
         */
        TSuggestionReserve s = suggestionId == null ? null
                : em.find(TSuggestionReserve.class, suggestionId, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (s == null || !memeEmplacement(user, s)) {
            return echec("Suggestion introuvable.");
        }
        if (TSuggestionReserve.STATUT_TRAITEE.equals(s.getStrSTATUT())) {
            return echec("Cette suggestion est deja cloturee.").put("code", "DEJA_CLOTUREE");
        }
        // lignes relues en verrou d'ecriture : une ligne traitee a l'instant sur l'autre poste est vue traitee
        List<TSuggestionReserveDetail> lignes = lignesSousVerrou(suggestionId);
        List<String> etats = new ArrayList<>();
        for (TSuggestionReserveDetail d : lignes) {
            etats.add(d.getStrETAT());
        }
        if (!ClotureSuggestionReserve.cloturable(s.getStrSTATUT(), etats)) {
            return echec(ClotureSuggestionReserve.traitees(etats) == 0
                    ? "Aucune ligne de cette suggestion n'a ete traitee : supprimez-la ou traitez-la."
                    : "Seule une suggestion en cours peut etre cloturee.").put("code", "NON_CLOTURABLE");
        }
        // apres les refus de forme : verifierVerrou prolonge le verrou (ecriture), un refus ne doit rien ecrire
        JSONObject refus = verifierVerrou(user, s);
        if (refus != null) {
            return refus;
        }
        int retirees = ClotureSuggestionReserve.aRetirer(etats);
        String motif = ClotureSuggestionReserve.motif(retirees);
        Date now = new Date();
        for (TSuggestionReserveDetail d : lignes) {
            if (!ClotureSuggestionReserve.resolue(d.getStrETAT())) {
                // meme trace qu'un retrait a la main (supprimerLigne) : la proposition et le code d'echec restent
                // lisibles
                d.setStrETAT(TSuggestionReserveDetail.ETAT_SUPPRIMEE);
                d.setIntQTERETENUE(0);
                d.setStrMOTIFLIGNE(motif);
                d.setDtUPDATED(now);
                em.merge(d);
            }
        }
        s.setStrSTATUT(TSuggestionReserve.STATUT_TRAITEE);
        if (s.getDtTRAITEE() == null) {
            s.setDtTRAITEE(now);
        }
        s.setDtCLOTURE(now);
        s.setLgUSERCLOTUREID(user);
        s.setDtUPDATED(now);
        s.setLgUSERVERROUID(null);
        s.setDtVERROU(null);
        s.setStrPOSTEVERROU(null);
        s.setStrPOSTEVERROUNOM(null);
        em.merge(s);
        LOG.log(Level.INFO, "suggestion cloturee={0} retirees={1} traitees={2} user={3}",
                new Object[] { suggestionId, retirees, ClotureSuggestionReserve.traitees(etats), user.getLgUSERID() });
        return new JSONObject().put("success", true).put("str_STATUT", TSuggestionReserve.STATUT_TRAITEE)
                .put("lignes_retirees", retirees).put("lignes_traitees", ClotureSuggestionReserve.traitees(etats))
                .put("message", "Suggestion " + texte(s.getStrREF()) + " clôturée : "
                        + (retirees == 0 ? "aucune ligne à retirer" : retirees
                                + (retirees > 1 ? " lignes non traitées retirées" : " ligne non traitée retirée"))
                        + ", mouvements déjà faits conservés.");
    }

    /**
     * Plan du 20/12, point 4.b : apres le retrait d'une ligne, une suggestion deja traitee en partie qui n'a plus rien
     * a faire est terminee (avant, elle restait EN_COURS sans aucun moyen d'en sortir).
     *
     * @return {@code true} si la suggestion vient de passer TRAITEE
     */
    private List<TSuggestionReserveDetail> lignesSousVerrou(String suggestionId) {
        return em.createNamedQuery("TSuggestionReserveDetail.findBySuggestion", TSuggestionReserveDetail.class)
                .setParameter("suggestionId", suggestionId)
                .setLockMode(javax.persistence.LockModeType.PESSIMISTIC_WRITE).getResultList();
    }

    private boolean terminerSiPlusRienAFaire(TSuggestionReserve s, TUser user) {
        if (s == null) {
            return false;
        }
        List<String> etats = new ArrayList<>();
        // contre-verification du 21/12 : lignes relues en verrou d'ecriture (lecture a jour), comme dans cloturer
        for (TSuggestionReserveDetail d : lignesSousVerrou(s.getLgSUGGESTIONRESERVEID())) {
            etats.add(d.getStrETAT());
        }
        if (!ClotureSuggestionReserve.termineeApresRetrait(s.getStrSTATUT(), etats)) {
            return false;
        }
        Date now = new Date();
        s.setStrSTATUT(TSuggestionReserve.STATUT_TRAITEE);
        if (s.getDtTRAITEE() == null) {
            s.setDtTRAITEE(now);
        }
        s.setDtCLOTURE(now);
        s.setLgUSERCLOTUREID(user);
        s.setDtUPDATED(now);
        // contre-verification du 21/12 : verrou rendu, comme a la cloture par le bouton
        s.setLgUSERVERROUID(null);
        s.setDtVERROU(null);
        s.setStrPOSTEVERROU(null);
        s.setStrPOSTEVERROUNOM(null);
        em.merge(s);
        LOG.log(Level.INFO, "suggestion terminee par retrait de la derniere ligne={0} user={1}",
                new Object[] { s.getLgSUGGESTIONRESERVEID(), user.getLgUSERID() });
        return true;
    }

    // ---------------------------------------------------------------- TRAITEMENT

    /** Contre-verification du 21/12 : la suggestion contient une ligne a traiter que la fenetre n'a pas affichee. */
    static final String CODE_CONTENU_MODIFIE = "CONTENU_MODIFIE";

    @Override
    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject traiter(TUser user, String suggestionId) {
        return executer(user, suggestionId, false, null);
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject traiter(TUser user, String suggestionId, java.util.Set<String> lignesVues) {
        return executer(user, suggestionId, false, lignesVues);
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject reessayerEchecs(TUser user, String suggestionId) {
        return executer(user, suggestionId, true, null);
    }

    /**
     * Orchestre le traitement SANS transaction englobante.
     *
     * <p>
     * C'est le point cle. La base travaille en lecture repetable : une transaction qui a deja lu conserve son image des
     * donnees jusqu'a sa fin, et ne verrait donc jamais les lignes validees entre-temps par les traitements isoles.
     * Elle compterait comme ignoree une ligne pourtant deplacee, et laisserait le statut a En cours. Les trois etapes
     * s'executent donc chacune dans SA PROPRE transaction, par le proxy du bean.
     */
    private JSONObject executer(TUser user, String suggestionId, boolean seulementEchecs,
            java.util.Set<String> lignesVues) {
        SuggestionReserveService self = sessionContext.getBusinessObject(SuggestionReserveService.class);

        JSONObject prepa = self.preparerTraitement(user, suggestionId, seulementEchecs, lignesVues);
        if (!prepa.optBoolean("success", false)) {
            return prepa;
        }
        JSONArray ids = prepa.optJSONArray("ids");
        int nb = ids == null ? 0 : ids.length();

        LOG.log(Level.INFO, "traitement suggestion={0} lignes={1} reprise={2} user={3}",
                new Object[] { suggestionId, nb, seulementEchecs, user.getLgUSERID() });

        // Chaque ligne dans sa propre transaction : un echec ne condamne pas les lignes deja passees.
        for (int i = 0; i < nb; i++) {
            String detailId = ids.optString(i, null);
            if (detailId == null || detailId.isEmpty()) {
                continue;
            }
            try {
                self.traiterLigneIsolee(user, detailId);
            } catch (Exception e) {
                LOG.log(Level.SEVERE, "traitement ligne " + detailId, e);
            }
        }

        return self.finaliserEtCompteRendu(user, suggestionId);
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject preparerTraitement(TUser user, String suggestionId, boolean seulementEchecs,
            java.util.Set<String> lignesVues) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null) {
            return echec("Suggestion introuvable.");
        }
        if (TSuggestionReserve.STATUT_SUPPRIMEE.equals(s.getStrSTATUT())) {
            return echec("Cette suggestion est supprimee : elle ne peut plus etre traitee.");
        }
        if (TSuggestionReserve.STATUT_ANNULEE.equals(s.getStrSTATUT())) {
            return echec("Cette suggestion a ete annulee : elle ne peut plus etre traitee. "
                    + "Creez une nouvelle suggestion pour refaire l'operation.");
        }
        JSONObject refus = verifierVerrou(user, s);
        if (refus != null) {
            return refus;
        }

        JSONArray ids = new JSONArray();
        List<TSuggestionReserveDetail> lignes = chargerLignes(suggestionId);
        /*
         * Contre-verification du 21/12 : depuis le 20/12, une suggestion automatique fermee (ou dont le verrou a
         * expire) recoit de nouveau les produits des ventes. Une fenetre restee ouverte ne les montre pas : on ne
         * traite pas une ligne que l'utilisateur n'a pas vue. Refus avant tout mouvement, la fenetre recharge la liste.
         */
        if (lignesVues != null && !seulementEchecs) {
            int nouvelles = 0;
            for (TSuggestionReserveDetail d : lignes) {
                if (estTraitable(d) && !lignesVues.contains(d.getLgSUGGESTIONRESERVEDETAILID())) {
                    nouvelles++;
                }
            }
            if (nouvelles > 0) {
                return echec(nouvelles + (nouvelles > 1 ? " produits ont été ajoutés" : " produit a été ajouté")
                        + " à cette suggestion depuis l'ouverture de la fenêtre : rien n'a été traité. La liste est"
                        + " rechargée : vérifiez-la, puis relancez le traitement.").put("code", CODE_CONTENU_MODIFIE)
                                .put("lignes_nouvelles", nouvelles);
            }
        }
        for (TSuggestionReserveDetail d : lignes) {
            if (seulementEchecs) {
                // Une ligne en echec dont on CORRIGE la quantite passe a MODIFIEE : elle n'etait
                // donc plus reprise, et la reprise ne faisait rien tout en reaffichant l'ancien
                // echec. Le code d'echec, lui, subsiste tant que la ligne n'a pas abouti : il
                // identifie donc bien les lignes a rejouer, corrigees comprises.
                boolean aDejaEchoue = TSuggestionReserveDetail.ETAT_ECHEC.equals(d.getStrETAT())
                        || notBlank(d.getStrCODEECHEC());
                if (aDejaEchoue && estTraitable(d)) {
                    ids.put(d.getLgSUGGESTIONRESERVEDETAILID());
                }
            } else if (estTraitable(d)) {
                ids.put(d.getLgSUGGESTIONRESERVEDETAILID());
            }
        }
        return new JSONObject().put("success", true).put("ids", ids);
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject finaliserEtCompteRendu(TUser user, String suggestionId) {
        finaliserStatut(suggestionId, user);
        JSONObject bilan = compteRendu(user, suggestionId);
        /*
         * 28/12 : supprimee sur l'autre poste juste apres le debut du traitement, toutes ses lignes sont refusees ;
         * l'ecran lisait « reussi » avec 0 ligne. Meme refus que si la suppression etait passee la premiere.
         */
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s != null && TSuggestionReserve.STATUT_SUPPRIMEE.equals(s.getStrSTATUT())
                && bilan.optInt("total_reussi") == 0) {
            return echec(MESSAGE_SUPPRIMEE_AILLEURS).put("code", CODE_SUPPRIMEE);
        }
        return bilan;
    }

    private static boolean estTraitable(TSuggestionReserveDetail d) {
        String etat = d.getStrETAT();
        // ANNULEE comprise : rejouer une ligne annulee reproduirait exactement le mouvement que
        // l'on vient de defaire.
        if (TSuggestionReserveDetail.ETAT_SUPPRIMEE.equals(etat) || TSuggestionReserveDetail.ETAT_TRAITEE.equals(etat)
                || TSuggestionReserveDetail.ETAT_ANNULEE.equals(etat)) {
            return false;
        }
        return quantiteARetenir(d) > 0;
    }

    /** Quantite effectivement a deplacer : la retenue si elle est renseignee, sinon la proposition. */
    private static int quantiteARetenir(TSuggestionReserveDetail d) {
        return d.getIntQTERETENUE() != null ? d.getIntQTERETENUE() : nz(d.getIntQTEPROPOSEE());
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject traiterLigneIsolee(TUser user, String detailId) {
        TSuggestionReserveDetail d = em.find(TSuggestionReserveDetail.class, detailId);
        if (d == null) {
            return echec("Ligne introuvable.");
        }
        /*
         * Demande du 13/11 : la suggestion peut etre supprimee depuis un autre poste pendant son traitement. Meme
         * verrou d'ecriture que supprimerSuggestion : supprimee, plus aucun stock ne bouge pour elle.
         */
        // plan du 15/12 (suite) : relue sous verrou (refresh), et non find : deja chargee avec la ligne, find posait
        // le verrou sans relire, et une suppression validee pendant l'attente n'etait pas vue
        TSuggestionReserve parent = d.getLgSUGGESTIONRESERVEID();
        if (parent != null) {
            em.refresh(parent, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        }
        if (parent != null && TSuggestionReserve.STATUT_SUPPRIMEE.equals(parent.getStrSTATUT())) {
            return echec(MESSAGE_SUPPRIMEE_AILLEURS).put("code", CODE_SUPPRIMEE);
        }
        /*
         * Plan du 20/12, point 4.b : cloturee sur l'autre onglet pendant ce traitement. Une suggestion TRAITEE n'a plus
         * de ligne a faire (la cloture les a retirees) : plus aucun stock ne bouge pour elle.
         */
        if (parent != null && TSuggestionReserve.STATUT_TRAITEE.equals(parent.getStrSTATUT())) {
            return echec("Cette suggestion a ete cloturee : la ligne n'est pas traitee.").put("code",
                    "SUGGESTION_CLOTUREE");
        }
        /*
         * Plan du 15/12 (suite, 16/12) : deux traitements de la meme suggestion lances en meme temps (deux onglets). La
         * ligne a ete lue avant le verrou de la suggestion, et en REPEATABLE READ cette lecture reste celle d'avant
         * l'attente : le second traitement, debloque apres le premier, voyait la ligne encore « proposee » et
         * inscrivait un echec (reserve deja vide) par-dessus la reussite. Une lecture verrouillee voit l'etat valide :
         * on la fait sur les tentatives de la ligne (ecrites par les seuls traitements, deja en file derriere la
         * suggestion), et non sur la ligne elle-meme, pour garder l'ordre des verrous suggestion -> stock -> ligne que
         * suit aussi le retrait de la liste de reserve. Une tentative deja reussie : la ligne n'est pas touchee.
         */
        if (!estTraitable(d) || aUneTentativeReussie(detailId)) {
            return new JSONObject().put("success", true).put("code", CODE_DEJA_TRAITEE).put("message",
                    "Ligne deja traitee par un autre traitement : elle n'est pas rejouee.");
        }
        int qte = quantiteARetenir(d);
        String familleId = d.getLgFAMILLEID() != null ? d.getLgFAMILLEID().getLgFAMILLEID() : null;
        String categorie = d.getLgSUGGESTIONRESERVEID().getStrCATEGORIE();

        // plan du 08/11 (9d) : article dont la case « reserve » a ete decochee apres la creation de la ligne. Sans
        // ce controle, le mouvement echouait en CONFIG_STOCK_INCOMPLETE, sans dire pourquoi.
        TFamille famille = d.getLgFAMILLEID();
        JSONObject r;
        if (famille != null && !Boolean.TRUE.equals(famille.getBoolRESERVE())) {
            r = echec(MESSAGE_HORS_RESERVE).put("code", CODE_HORS_RESERVE).put("message", MESSAGE_HORS_RESERVE);
        } else {
            // Le mouvement passe par le service de reserve : verrou sur le stock, controle du disponible et trace dans
            // t_mouvement_reserve sont ceux deja en place. On utilise la variante qui REJOINT cette transaction : le
            // mouvement et la mise a jour de la ligne ci-dessous sont ainsi valides ou annules ensemble, ce qui
            // interdit qu'une ligne reste rejouable apres un stock deja deplace.
            r = reserveService.deplacer(user, familleId, qte, categorie);
        }

        if (r.optBoolean("success", false)) {
            d.setStrETAT(TSuggestionReserveDetail.ETAT_TRAITEE);
            d.setIntQTEDEPLACEE(qte);
            d.setLgMOUVEMENTID(r.optString("lg_MOUVEMENT_ID", null));
            if (d.getStrCODEECHEC() != null) {
                // plan du 15/12 : le motif venait de l'echec precedent (« Rien a envoyer... ») : il ne reste pas sur
                // une ligne reussie ; un motif saisi par l'utilisateur (ligne sans code d'echec) est garde
                d.setStrMOTIFLIGNE(null);
            }
            d.setStrCODEECHEC(null);
        } else {
            /*
             * Plan du 15/12, point 8 : reserve -> rayon, la reserve est a 0 au traitement (vendue, ajustee, inventoriee
             * ou deja envoyee depuis la creation) : la ligne n'avait plus rien a deplacer. Elle reste non traitee (meme
             * etat, memes quantites), mais avec un code et un motif qui disent pourquoi : affichee « Sans objet ». Une
             * reserve seulement insuffisante reste un echec.
             */
            if (TSuggestionReserve.CATEGORIE_RAYON.equals(categorie)
                    && "STOCK_RESERVE_INSUFFISANT".equals(r.optString("code", "")) && r.has("int_DISPONIBLE")
                    && r.optInt("int_DISPONIBLE", -1) == 0) {
                String empl = parent != null && parent.getLgEMPLACEMENTID() != null
                        ? parent.getLgEMPLACEMENTID().getLgEMPLACEMENTID()
                        : user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
                r.put("code", ExplicationSuggestionReserve.CODE_RIEN_A_ENVOYER).put("message",
                        ExplicationSuggestionReserve
                                .motifRienAEnvoyer(dernierMouvementReserve(familleId, empl, d.getDtCREATED())));
            }
            d.setStrETAT(TSuggestionReserveDetail.ETAT_ECHEC);
            d.setIntQTEDEPLACEE(0);
            d.setStrCODEECHEC(r.optString("code", "ERREUR_TECHNIQUE"));
            d.setStrMOTIFLIGNE(r.optString("message", ""));
        }
        d.setDtUPDATED(new Date());
        em.merge(d);
        enregistrerTentative(user, d, qte);
        return r;
    }

    /**
     * Lecture verrouillee (donc a jour) : la ligne a-t-elle deja une tentative reussie ? Une ligne reussie n'est jamais
     * a retraiter (son annulation la passe a ANNULEE).
     */
    private boolean aUneTentativeReussie(String detailId) {
        @SuppressWarnings("unchecked")
        List<Object> l = em
                .createNativeQuery("SELECT 1 FROM t_suggestion_reserve_tentative"
                        + " WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = ?1 AND str_ETAT = ?2 LIMIT 1 LOCK IN SHARE MODE")
                .setParameter(1, detailId).setParameter(2, TSuggestionReserveDetail.ETAT_TRAITEE).getResultList();
        return !l.isEmpty();
    }

    // ------------------------------------------------- plan du 15/12, points 8 et 9 : historique d'une ligne

    /**
     * Garde la tentative de traitement (meme transaction que le mouvement et la ligne) : le detail de la ligne ne garde
     * que la derniere, l'historique du bouton « i » les montre toutes. Relue par {@link #historiqueLigne}.
     */
    private void enregistrerTentative(TUser user, TSuggestionReserveDetail d, int qte) {
        em.createNativeQuery(
                "INSERT INTO t_suggestion_reserve_tentative (lg_TENTATIVE_ID, lg_SUGGESTION_RESERVE_DETAIL_ID,"
                        + " dt_CREATED, lg_USER_ID, str_ETAT, str_CODE_ECHEC, str_MOTIF, int_QTE_DEMANDEE, int_QTE_DEPLACEE,"
                        + " lg_MOUVEMENT_ID) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)")
                .setParameter(1, IdGenerator.getComplexId()).setParameter(2, d.getLgSUGGESTIONRESERVEDETAILID())
                .setParameter(3, d.getDtUPDATED()).setParameter(4, user != null ? user.getLgUSERID() : null)
                .setParameter(5, texte(d.getStrETAT())).setParameter(6, d.getStrCODEECHEC())
                .setParameter(7, d.getStrMOTIFLIGNE()).setParameter(8, qte).setParameter(9, nz(d.getIntQTEDEPLACEE()))
                .setParameter(10,
                        TSuggestionReserveDetail.ETAT_TRAITEE.equals(d.getStrETAT()) ? d.getLgMOUVEMENTID() : null)
                .executeUpdate();
    }

    private static final String MOUVEMENT_RESERVE_SELECT = "SELECT m.lg_MOUVEMENT_ID, m.dt_CREATED, m.str_TYPE,"
            + " m.str_ORIGINE, m.int_QTE, m.int_STOCK_RAYON_AVANT, m.int_STOCK_RAYON_APRES, m.int_STOCK_RESERVE_AVANT,"
            + " m.int_STOCK_RESERVE_APRES, COALESCE(NULLIF(m.str_MOTIF_MAJ, ''), m.str_MOTIF_ANNULATION, ''), u.str_LOGIN"
            + " FROM t_mouvement_reserve m LEFT JOIN t_user u ON u.lg_USER_ID = m.lg_USER_ID"
            + " WHERE m.lg_FAMILLE_ID = ?1 AND m.lg_EMPLACEMENT_ID = ?2 AND m.dt_CREATED >= ?3";

    private static ExplicationSuggestionReserve.MouvementReserve mouvementReserve(Object[] r) {
        return new ExplicationSuggestionReserve.MouvementReserve(r[0] == null ? null : String.valueOf(r[0]),
                (Date) r[1], (String) r[2], (String) r[3], entier(r[4]), entier(r[5]), entier(r[6]), entier(r[7]),
                entier(r[8]), (String) r[9], (String) r[10]);
    }

    /** Plan du 15/12 : volume borne de l'historique d'une ligne (bouton « i »). */
    static final int MAX_MOUVEMENTS_RAYON = 2000;
    static final int MAX_MOUVEMENTS_RESERVE = 500;
    static final int MAX_TENTATIVES = 200;

    private int compter(String sql, String familleId, String empl, Date debut) {
        Object n = em.createNativeQuery(sql).setParameter(1, familleId).setParameter(2, empl).setParameter(3, debut)
                .getSingleResult();
        return n instanceof Number ? ((Number) n).intValue() : 0;
    }

    private static int entier(Object o) {
        return o instanceof Number ? ((Number) o).intValue() : 0;
    }

    /** Dernier mouvement de reserve du produit depuis une date (creation de la ligne), ou null. */
    private ExplicationSuggestionReserve.MouvementReserve dernierMouvementReserve(String familleId, String empl,
            Date depuis) {
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> l = em
                    .createNativeQuery(
                            MOUVEMENT_RESERVE_SELECT + " ORDER BY m.dt_CREATED DESC, m.lg_MOUVEMENT_ID DESC LIMIT 1")
                    .setParameter(1, familleId).setParameter(2, empl)
                    .setParameter(3, depuis == null ? new Date(0) : depuis).getResultList();
            return l.isEmpty() ? null : mouvementReserve(l.get(0));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "dernierMouvementReserve famille=" + familleId, e);
            return null;
        }
    }

    @Override
    public JSONObject historiqueLigne(TUser user, String detailId) {
        TSuggestionReserveDetail d = detailId == null ? null : em.find(TSuggestionReserveDetail.class, detailId);
        if (d == null || d.getLgFAMILLEID() == null || d.getLgSUGGESTIONRESERVEID() == null) {
            return echec("Ligne introuvable.");
        }
        TSuggestionReserve s = d.getLgSUGGESTIONRESERVEID();
        if (!memeEmplacement(user, s)) {
            return echec("Ligne introuvable.");
        }
        String familleId = d.getLgFAMILLEID().getLgFAMILLEID();
        String empl = s.getLgEMPLACEMENTID() != null ? s.getLgEMPLACEMENTID().getLgEMPLACEMENTID()
                : user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        Date creation = d.getDtCREATED() != null ? d.getDtCREATED() : s.getDtCREATED();
        // debut : dernier mouvement de reserve avant la creation, sinon dernier mouvement du rayon, sinon la creation
        Date debut = (Date) em
                .createNativeQuery("SELECT MAX(dt_CREATED) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = ?1"
                        + " AND lg_EMPLACEMENT_ID = ?2 AND dt_CREATED < ?3")
                .setParameter(1, familleId).setParameter(2, empl).setParameter(3, creation).getSingleResult();
        if (debut == null) {
            debut = (Date) em
                    .createNativeQuery("SELECT MAX(createdAt) FROM HMvtProduit WHERE lg_FAMILLE_ID = ?1"
                            + " AND lg_EMPLACEMENT_ID = ?2 AND createdAt < ?3")
                    .setParameter(1, familleId).setParameter(2, empl).setParameter(3, creation).getSingleResult();
        }
        if (debut == null) {
            debut = creation;
        }
        /*
         * Volume borne : un produit tres vendu depuis longtemps ne charge que ses mouvements les plus recents (les plus
         * anciens sont comptes et signales en tete du tableau). Lecture par l'index (famille, emplacement, date).
         */
        List<ExplicationSuggestionReserve.MouvementReserve> reserves = new ArrayList<>();
        @SuppressWarnings("unchecked")
        List<Object[]> lr = em
                .createNativeQuery(MOUVEMENT_RESERVE_SELECT
                        + " ORDER BY m.dt_CREATED DESC, m.lg_MOUVEMENT_ID DESC LIMIT " + (MAX_MOUVEMENTS_RESERVE + 1))
                .setParameter(1, familleId).setParameter(2, empl).setParameter(3, debut).getResultList();
        int masques = 0;
        boolean reservesTronquees = lr.size() > MAX_MOUVEMENTS_RESERVE;
        if (reservesTronquees) {
            masques += compter("SELECT COUNT(*) FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = ?1"
                    + " AND m.lg_EMPLACEMENT_ID = ?2 AND m.dt_CREATED >= ?3", familleId, empl, debut)
                    - MAX_MOUVEMENTS_RESERVE;
            lr = new ArrayList<>(lr.subList(0, MAX_MOUVEMENTS_RESERVE));
        }
        java.util.Collections.reverse(lr);
        for (Object[] r : lr) {
            reserves.add(mouvementReserve(r));
        }
        // mouvements du rayon (ventes, ajustements, entrees...) : jamais de donnee client
        @SuppressWarnings("unchecked")
        List<Object[]> lh = em.createNativeQuery("SELECT h.createdAt, h.typeMvt, t.description, h.qteMvt, h.qteDebut,"
                + " h.qteFinale, h.pkey, u.str_LOGIN FROM HMvtProduit h LEFT JOIN typemvtproduit t ON t.ID = h.typeMvt"
                + " LEFT JOIN t_user u ON u.lg_USER_ID = h.lg_USER_ID WHERE h.lg_FAMILLE_ID = ?1"
                + " AND h.lg_EMPLACEMENT_ID = ?2 AND h.createdAt >= ?3 ORDER BY h.createdAt DESC, h.uuid DESC LIMIT "
                + (MAX_MOUVEMENTS_RAYON + 1)).setParameter(1, familleId).setParameter(2, empl).setParameter(3, debut)
                .getResultList();
        boolean rayonsTronques = lh.size() > MAX_MOUVEMENTS_RAYON;
        if (rayonsTronques) {
            masques += compter(
                    "SELECT COUNT(*) FROM HMvtProduit h WHERE h.lg_FAMILLE_ID = ?1 AND h.lg_EMPLACEMENT_ID = ?2"
                            + " AND h.createdAt >= ?3",
                    familleId, empl, debut) - MAX_MOUVEMENTS_RAYON;
            lh = new ArrayList<>(lh.subList(0, MAX_MOUVEMENTS_RAYON));
        }
        java.util.Collections.reverse(lh);
        java.util.Map<String, String> motifs = motifsAjustement(lh);
        List<ExplicationSuggestionReserve.MouvementRayon> rayons = new ArrayList<>();
        for (Object[] r : lh) {
            String type = r[1] == null ? "" : String.valueOf(r[1]);
            rayons.add(new ExplicationSuggestionReserve.MouvementRayon((Date) r[0], type, (String) r[2], entier(r[3]),
                    entier(r[4]), entier(r[5]), motifs.get(String.valueOf(r[6])), (String) r[7]));
        }
        // une seule date de debut pour les deux listes quand l'une est tronquee (stocks justes sur chaque ligne)
        masques += ExplicationSuggestionReserve.coupureCommune(reserves, reservesTronquees, rayons, rayonsTronques);
        ExplicationSuggestionReserve.Ligne l = new ExplicationSuggestionReserve.Ligne();
        l.categorie = s.getStrCATEGORIE();
        l.reference = s.getStrREF();
        l.creation = creation;
        // contre-verification du 21/12 : le compte systeme s'affiche « Système », comme dans l'en-tete
        l.createur = s.getLgUSERCREATEURID() == null ? ""
                : ID_UTILISATEUR_SYSTEME.equals(s.getLgUSERCREATEURID().getLgUSERID()) ? LIBELLE_UTILISATEUR_SYSTEME
                        : s.getLgUSERCREATEURID().getStrLOGIN();
        l.rayon = nz(d.getIntSTOCKRAYON());
        l.reserve = nz(d.getIntSTOCKRESERVE());
        l.objectif = nz(d.getIntCIBLE());
        l.propose = nz(d.getIntQTEPROPOSEE());
        l.retenue = quantiteARetenir(d);
        l.etat = d.getStrETAT();
        l.codeEchec = d.getStrCODEECHEC();
        l.motifLigne = d.getStrMOTIFLIGNE();
        l.deplacee = nz(d.getIntQTEDEPLACEE());
        l.mouvementTraitement = d.getLgMOUVEMENTID();
        l.dateTraitement = TSuggestionReserveDetail.ETAT_TRAITEE.equals(d.getStrETAT())
                || TSuggestionReserveDetail.ETAT_ECHEC.equals(d.getStrETAT()) ? d.getDtUPDATED() : null;
        l.traitant = s.getLgUSERTRAITANTID() != null ? s.getLgUSERTRAITANTID().getStrLOGIN() : "";
        l.masques = masques;
        // toutes les tentatives de traitement de la ligne (ecrites par enregistrerTentative)
        @SuppressWarnings("unchecked")
        List<Object[]> lt = em
                .createNativeQuery("SELECT t.dt_CREATED, u.str_LOGIN, t.str_ETAT, t.str_CODE_ECHEC, t.str_MOTIF,"
                        + " t.int_QTE_DEPLACEE, t.lg_MOUVEMENT_ID FROM t_suggestion_reserve_tentative t"
                        + " LEFT JOIN t_user u ON u.lg_USER_ID = t.lg_USER_ID WHERE t.lg_SUGGESTION_RESERVE_DETAIL_ID = ?1"
                        + " ORDER BY t.dt_CREATED DESC, t.lg_TENTATIVE_ID DESC LIMIT " + (MAX_TENTATIVES + 1))
                .setParameter(1, detailId).getResultList();
        // les plus recentes ; les plus anciennes au-dela de la borne sont comptees et signalees
        if (lt.size() > MAX_TENTATIVES) {
            Object n = em
                    .createNativeQuery("SELECT COUNT(*) FROM t_suggestion_reserve_tentative"
                            + " WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = ?1")
                    .setParameter(1, detailId).getSingleResult();
            l.masques += (n instanceof Number ? ((Number) n).intValue() : 0) - MAX_TENTATIVES;
            lt = new ArrayList<>(lt.subList(0, MAX_TENTATIVES));
        }
        java.util.Collections.reverse(lt);
        for (Object[] r : lt) {
            l.tentatives.add(new ExplicationSuggestionReserve.Tentative((Date) r[0], (String) r[1], (String) r[2],
                    (String) r[3], (String) r[4], entier(r[5]), (String) r[6]));
        }
        JSONObject actuel = reserveService.proposition(user, familleId, s.getStrCATEGORIE());
        if (actuel != null) {
            l.rayonActuel = actuel.optInt("int_STOCK_RAYON", 0);
            l.reserveActuel = actuel.optInt("int_STOCK_RESERVE", 0);
        }
        return ExplicationSuggestionReserve.historique(l, reserves, rayons).put("success", true)
                .put("int_CIP", texte(d.getLgFAMILLEID().getIntCIP()))
                .put("str_NAME", texte(d.getLgFAMILLEID().getStrNAME()));
    }

    /** Motif (libelle) des ajustements du rayon lus dans HMvtProduit, par identifiant de ligne d'ajustement. */
    private java.util.Map<String, String> motifsAjustement(List<Object[]> mouvements) {
        java.util.Map<String, String> out = new java.util.HashMap<>();
        List<String> ids = new ArrayList<>();
        for (Object[] r : mouvements) {
            if (("07".equals(r[1]) || "08".equals(r[1])) && r[6] != null) {
                ids.add(String.valueOf(r[6]));
            }
        }
        if (ids.isEmpty()) {
            return out;
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> l = em
                    .createNativeQuery("SELECT a.lg_AJUSTEMENTDETAIL_ID, m.libelle FROM t_ajustement_detail a"
                            + " JOIN motif_ajustement m ON m.id = a.motif_ajustement_id WHERE a.lg_AJUSTEMENTDETAIL_ID IN ?1")
                    .setParameter(1, ids).getResultList();
            for (Object[] r : l) {
                out.put(String.valueOf(r[0]), r[1] == null ? "" : String.valueOf(r[1]));
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "motifsAjustement", e);
        }
        return out;
    }

    /** Recalcule le statut de l'en-tete apres un traitement, et renseigne les acteurs et les dates. */
    private void finaliserStatut(String suggestionId, TUser user) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        // supprimee depuis un autre poste pendant le traitement (demande du 13/11) : elle reste telle quelle ;
        // contre-verification du 21/12 : cloturee ou annulee pendant le traitement, de meme (sa cloture est gardee)
        if (s == null || TSuggestionReserve.STATUT_SUPPRIMEE.equals(s.getStrSTATUT())
                || TSuggestionReserve.STATUT_TRAITEE.equals(s.getStrSTATUT())
                || TSuggestionReserve.STATUT_ANNULEE.equals(s.getStrSTATUT())) {
            return;
        }
        int restant = 0;
        int traitees = 0;
        for (TSuggestionReserveDetail d : chargerLignes(suggestionId)) {
            if (TSuggestionReserveDetail.ETAT_TRAITEE.equals(d.getStrETAT())) {
                traitees++;
            } else if (!TSuggestionReserveDetail.ETAT_SUPPRIMEE.equals(d.getStrETAT())) {
                restant++;
            }
        }
        Date now = new Date();
        s.setLgUSERTRAITANTID(user);
        s.setDtUPDATED(now);
        if (restant == 0 && traitees > 0) {
            // Plus rien a traiter : la suggestion est close.
            s.setStrSTATUT(TSuggestionReserve.STATUT_TRAITEE);
            s.setDtTRAITEE(now);
            s.setDtCLOTURE(now);
            s.setLgUSERCLOTUREID(user);
        } else if (traitees > 0) {
            // Traitement partiel : reste EN_COURS, statut qui couvre aussi le partiellement traite.
            s.setStrSTATUT(TSuggestionReserve.STATUT_EN_COURS);
            s.setDtTRAITEE(now);
        }
        em.merge(s);
    }

    /** Bascule une suggestion de A_TRAITER a EN_COURS des la premiere intervention de l'utilisateur. */
    private void marquerEnCours(TSuggestionReserve s, TUser user) {
        if (s != null && TSuggestionReserve.STATUT_A_TRAITER.equals(s.getStrSTATUT())) {
            s.setStrSTATUT(TSuggestionReserve.STATUT_EN_COURS);
            s.setLgUSERTRAITANTID(user);
            s.setDtUPDATED(new Date());
            em.merge(s);
        }
    }

    // --------------------------------------------------------------- RENDU

    @Override
    public JSONObject compteRendu(TUser user, String suggestionId) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null) {
            return echec("Suggestion introuvable.");
        }
        JSONArray traites = new JSONArray();
        JSONArray nonTraites = new JSONArray();
        int demandes = 0;
        int reussis = 0;
        int echoues = 0;
        int sansObjet = 0;
        int supprimes = 0;
        int ignores = 0;

        List<TSuggestionReserveDetail> details = chargerLignes(suggestionId);
        java.util.Map<String, JSONObject> actuels = actuels(user, em.find(TSuggestionReserve.class, suggestionId),
                details);
        for (TSuggestionReserveDetail d : details) {
            JSONObject l = ligneJson(user, d, actuels);
            String etat = d.getStrETAT();
            if (TSuggestionReserveDetail.ETAT_TRAITEE.equals(etat)) {
                reussis++;
                demandes++;
                traites.put(l);
            } else if (TSuggestionReserveDetail.ETAT_ECHEC.equals(etat)) {
                // plan du 15/12, point 8 : une ligne sans objet (reserve a 0) n'est pas un echec ; comptee a part
                if (ExplicationSuggestionReserve.CODE_RIEN_A_ENVOYER.equals(d.getStrCODEECHEC())) {
                    sansObjet++;
                } else {
                    echoues++;
                }
                demandes++;
                nonTraites.put(l);
            } else if (TSuggestionReserveDetail.ETAT_SUPPRIMEE.equals(etat)
                    || TSuggestionReserveDetail.ETAT_ANNULEE.equals(etat)) {
                supprimes++;
                nonTraites.put(l.put("str_RAISON", raisonNonTraitee(d)));
            } else {
                ignores++;
                demandes++;
                nonTraites.put(l.put("str_RAISON", raisonNonTraitee(d)));
            }
        }

        return new JSONObject().put("success", true).put("entete", enteteJson(s)).put("total_demande", demandes)
                .put("total_reussi", reussis).put("total_echoue", echoues).put("total_sans_objet", sansObjet)
                .put("total_supprime", supprimes).put("total_ignore", ignores).put("articles_traites", traites)
                .put("articles_non_traites", nonTraites).put("relancable", echoues + sansObjet > 0);
    }

    /**
     * Explique, en langage courant, pourquoi une ligne n'a pas ete traitee. Sans cela le compte rendu se contentait de
     * lister l'article, sans jamais dire ce qui s'etait passe.
     */
    private static String raisonNonTraitee(TSuggestionReserveDetail d) {
        String etat = d.getStrETAT();
        if (TSuggestionReserveDetail.ETAT_ANNULEE.equals(etat)) {
            String motif = texte(d.getStrMOTIFLIGNE());
            return motif.isEmpty() ? "Mouvement annule : le stock a ete remis en place." : motif;
        }
        if (TSuggestionReserveDetail.ETAT_SUPPRIMEE.equals(etat)) {
            String motif = texte(d.getStrMOTIFLIGNE());
            return motif.isEmpty() ? "Ligne retiree de la suggestion avant le traitement."
                    : "Ligne retiree de la suggestion : " + motif;
        }
        if (TSuggestionReserveDetail.ETAT_ECHEC.equals(etat)) {
            String motif = texte(d.getStrMOTIFLIGNE());
            return motif.isEmpty() ? "Le mouvement a echoue." : motif;
        }
        if (quantiteARetenir(d) <= 0) {
            return "Quantite retenue a zero : il n'y a rien a deplacer pour cet article.";
        }
        return "Ligne restee a traiter : le traitement ne l'a pas prise en compte.";
    }

    @Override
    public byte[] exportCompteRenduExcel(TUser user, String suggestionId) throws java.io.IOException {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null) {
            return new byte[0];
        }
        List<TSuggestionReserveDetail> lignes = chargerLignes(suggestionId);
        if (lignes.isEmpty()) {
            return new byte[0];
        }
        // Le titre porte l'identite de la suggestion : un classeur exporte reste interpretable seul.
        String titre = "Compte rendu " + texte(s.getStrREF()) + " - " + libelleSens(s.getStrCATEGORIE()) + " - statut "
                + texte(s.getStrSTATUT()) + " - motif " + (s.getMotif() != null ? s.getMotif().getLibelle() : "-")
                + " - creee le " + dateTexte(s.getDtCREATED()) + " par " + nomUtilisateur(s.getLgUSERCREATEURID())
                + (s.getDtCLOTURE() != null ? " - cloturee le " + dateTexte(s.getDtCLOTURE()) + " par "
                        + nomUtilisateur(s.getLgUSERCLOTUREID()) : "")
                // Le controle fait partie du compte rendu : un classeur archive doit dire si
                // quelqu'un a constate que le deplacement avait bien ete fait.
                + (s.getDtCONTROLE() != null ? " - controlee le " + dateTexte(s.getDtCONTROLE()) + " par "
                        + nomUtilisateur(s.getLgUSERCONTROLEID())
                        + (notBlank(s.getStrOBSERVATIONCONTROLE()) ? " (" + s.getStrOBSERVATIONCONTROLE() + ")" : "")
                        : " - NON CONTROLEE");
        /*
         * plan du 03/12, point 2 : le pointage du controle, a la fin, s'il a eu lieu ; le rapport s'appuie sur le reel
         */
        boolean pointee = false;
        for (TSuggestionReserveDetail d : lignes) {
            pointee |= d.getIntSTOCKREELCONTROLE() != null;
        }
        String[] entetes = pointee
                ? new String[] { "CIP", "Designation", "Declencheur", "Qte proposee", "Qte retenue", "Qte deplacee",
                        "Etat", "Code echec", "Motif / message", "Stock theorique (controle)", "Stock reel (controle)",
                        "Ecart (reel - theorique)" }
                : new String[] { "CIP", "Designation", "Declencheur", "Qte proposee", "Qte retenue", "Qte deplacee",
                        "Etat", "Code echec", "Motif / message" };
        final boolean avecPointage = pointee;
        return reportExcelExportService.createExcelReport(titre, entetes, lignes, (row, d) -> {
            int col = 0;
            row.createCell(col++).setCellValue(d.getLgFAMILLEID() != null ? texte(d.getLgFAMILLEID().getIntCIP()) : "");
            row.createCell(col++)
                    .setCellValue(d.getLgFAMILLEID() != null ? texte(d.getLgFAMILLEID().getStrNAME()) : "");
            row.createCell(col++).setCellValue(texte(d.getStrFORMULE()));
            row.createCell(col++).setCellValue(nz(d.getIntQTEPROPOSEE()));
            row.createCell(col++).setCellValue(d.getIntQTERETENUE() != null ? d.getIntQTERETENUE() : 0);
            row.createCell(col++).setCellValue(nz(d.getIntQTEDEPLACEE()));
            boolean sansObjetLigne = TSuggestionReserveDetail.ETAT_ECHEC.equals(d.getStrETAT())
                    && ExplicationSuggestionReserve.CODE_RIEN_A_ENVOYER.equals(d.getStrCODEECHEC());
            row.createCell(col++).setCellValue(sansObjetLigne ? "SANS OBJET" : texte(d.getStrETAT()));
            row.createCell(col++).setCellValue(sansObjetLigne ? "" : texte(d.getStrCODEECHEC()));
            row.createCell(col++).setCellValue(texte(d.getStrMOTIFLIGNE()));
            if (avecPointage && d.getIntSTOCKREELCONTROLE() != null && d.getIntSTOCKTHEORIQUECONTROLE() != null) {
                row.createCell(col++).setCellValue(d.getIntSTOCKTHEORIQUECONTROLE());
                row.createCell(col++).setCellValue(d.getIntSTOCKREELCONTROLE());
                row.createCell(col).setCellValue(d.getIntSTOCKREELCONTROLE() - d.getIntSTOCKTHEORIQUECONTROLE());
            }
        });
    }

    private static String libelleSens(String categorie) {
        return TSuggestionReserve.CATEGORIE_RESERVE.equals(categorie) ? "REAPPRO RESERVE (envoi en reserve)"
                : "REAPPRO RAYON (envoi en rayon)";
    }

    @Override
    public byte[] exportRapportImportExcel(TUser user, String payload) throws java.io.IOException {
        JSONObject in = new JSONObject(payload == null || payload.trim().isEmpty() ? "{}" : payload);
        String categorie = in.optString("categorie", TSuggestionReserve.CATEGORIE_RESERVE);
        // La colonne stock porte le stock de l'AUTRE cote du mouvement : en reappro
        // reserve on plafonne sur le rayon, en reappro rayon sur la reserve.
        String enteteStock = TSuggestionReserve.CATEGORIE_RESERVE.equals(categorie) ? "Stock rayon" : "Stock reserve";
        String resume = in.optString("resume", "");
        String titre = "Rapport d'importation - " + libelleSens(categorie) + (resume.isEmpty() ? "" : " - " + resume);
        JSONArray lignes = in.optJSONArray("lignes");
        List<String[]> data = new ArrayList<>();
        if (lignes != null) {
            for (int i = 0; i < lignes.length(); i++) {
                JSONObject l = lignes.getJSONObject(i);
                data.add(new String[] { l.optString("ligne", ""), l.optString("cip", ""),
                        l.optString("designation", ""), l.optString("quantite", ""), l.optString("stock", ""),
                        l.optString("ecart", ""), l.optString("motif", "") });
            }
        }
        String[] entetes = { "Ligne du fichier", "CIP", "Designation", "Qte lue", enteteStock, "Ecart", "Motif" };
        LOG.log(Level.INFO, "exportRapportImportExcel categorie={0} lignes={1} user={2}",
                new Object[] { categorie, data.size(), user.getLgUSERID() });
        return reportExcelExportService.createLandscapeExcelReport(titre, entetes, data, (row, d) -> {
            for (int col = 0; col < d.length; col++) {
                row.createCell(col).setCellValue(d[col]);
            }
        });
    }

    /** Nom du modele Jasper du rapport d'importation. */
    private static final String MODELE_RAPPORT_IMPORT = "rp_rapport_import_reappro.jrxml";

    @Override
    public byte[] exportRapportImportPdf(TUser user, String payload) throws Exception {
        JSONObject in = new JSONObject(payload == null || payload.trim().isEmpty() ? "{}" : payload);
        String categorie = in.optString("categorie", TSuggestionReserve.CATEGORIE_RESERVE);
        String enteteStock = TSuggestionReserve.CATEGORIE_RESERVE.equals(categorie) ? "Stock rayon" : "Stock réserve";
        String resume = in.optString("resume", "");
        JSONArray lignes = in.optJSONArray("lignes");
        List<java.util.Map<String, ?>> data = new ArrayList<>();
        if (lignes != null) {
            for (int i = 0; i < lignes.length(); i++) {
                JSONObject l = lignes.getJSONObject(i);
                java.util.Map<String, Object> row = new java.util.HashMap<>();
                row.put("ligne", l.optString("ligne", ""));
                row.put("cip", l.optString("cip", ""));
                row.put("designation", l.optString("designation", ""));
                row.put("quantite", l.optString("quantite", ""));
                row.put("stock", l.optString("stock", ""));
                row.put("ecart", l.optString("ecart", ""));
                row.put("motif", l.optString("motif", ""));
                row.put("type", l.optString("type", ""));
                data.add(row);
            }
        }

        java.util.Map<String, Object> parameters = new java.util.HashMap<>();
        parameters.put("P_TITRE", "RAPPORT D'IMPORTATION — " + libelleSens(categorie));
        parameters.put("P_RESUME", resume);
        parameters.put("P_STOCK_LABEL", enteteStock);
        parameters.put("P_PRINTED_BY", (texte(user.getStrFIRSTNAME()) + " " + texte(user.getStrLASTNAME())).trim());

        // En-tete etablissement + chemins des modeles : meme mecanique que les JSP d'impression
        try {
            toolkits.utils.jdom ojdom = new toolkits.utils.jdom();
            ojdom.InitRessource();
            ojdom.LoadRessource();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Ressources jdom indisponibles, modele embarque utilise", e);
        }
        parameters.put("P_H_LOGO", toolkits.utils.jdom.scr_report_file_logo);
        if ("1".equals(user.getLgEMPLACEMENTID().getLgEMPLACEMENTID())) {
            dal.TOfficine officine = em.find(dal.TOfficine.class, "1");
            if (officine != null) {
                parameters.put("P_H_INSTITUTION", texte(officine.getStrNOMABREGE()));
                parameters.put("P_AUTRE_DESC",
                        (texte(officine.getStrFIRSTNAME()) + " " + texte(officine.getStrLASTNAME())).trim());
                parameters.put("P_INSTITUTION_ADRESSE",
                        (texte(officine.getStrPHONE()).isEmpty() ? "" : "Tel: " + officine.getStrPHONE())
                                + (texte(officine.getStrADRESSSEPOSTALE()).isEmpty() ? ""
                                        : " - " + officine.getStrADRESSSEPOSTALE()));
            }
        } else {
            dal.TEmplacement emp = user.getLgEMPLACEMENTID();
            parameters.put("P_H_INSTITUTION", texte(emp.getStrDESCRIPTION()));
            parameters.put("P_AUTRE_DESC", (texte(emp.getStrFIRSTNAME()) + " " + texte(emp.getStrLASTNAME())).trim());
            parameters.put("P_INSTITUTION_ADRESSE",
                    (texte(emp.getStrLOCALITE()).isEmpty() ? "" : "Localite: " + emp.getStrLOCALITE())
                            + (texte(emp.getStrPHONE()).isEmpty() ? "" : " - Tel: " + emp.getStrPHONE()));
        }

        // Modele : la copie du dossier des modeles est prioritaire (personnalisable
        // sans redeploiement), le modele embarque dans le war sert de repli
        java.io.InputStream modele;
        java.io.File surcharge = new java.io.File(toolkits.utils.jdom.scr_report_file + MODELE_RAPPORT_IMPORT);
        if (surcharge.isFile()) {
            modele = new java.io.FileInputStream(surcharge);
        } else {
            modele = getClass().getResourceAsStream("/reports/" + MODELE_RAPPORT_IMPORT);
            if (modele == null) {
                throw new IllegalStateException("Modele introuvable : " + MODELE_RAPPORT_IMPORT);
            }
        }
        LOG.log(Level.INFO, "exportRapportImportPdf categorie={0} lignes={1} surcharge={2} user={3}",
                new Object[] { categorie, data.size(), surcharge.isFile(), user.getLgUSERID() });
        try (java.io.InputStream flux = modele) {
            return rest.report.ReserveReportBuilder.buildToBytes(flux, parameters,
                    new net.sf.jasperreports.engine.data.JRMapCollectionDataSource(data));
        }
    }

    @Override
    public JSONObject creerDepuisRecherche(TUser user, String type, String search, Integer motifId,
            String commentaire) {
        // Le sens decoule de l'onglet : REAPPRO range le trop-plein en reserve, les autres regarnissent le rayon.
        String categorie = "REAPPRO".equalsIgnoreCase(type) ? TSuggestionReserve.CATEGORIE_RESERVE
                : TSuggestionReserve.CATEGORIE_RAYON;

        // limit a 0 : on reprend TOUT le resultat de recherche, pas seulement la page affichee.
        JSONObject data = reserveService.listArticles(user, search, type, 0, 0);
        JSONArray articles = data.optJSONArray("results");
        List<JSONObject> items = new ArrayList<>();
        if (articles != null) {
            for (int i = 0; i < articles.length(); i++) {
                JSONObject a = articles.getJSONObject(i);
                items.add(new JSONObject().put("lg_FAMILLE_ID", a.optString("lg_FAMILLE_ID", "")));
            }
        }
        if (items.isEmpty()) {
            return echec("La recherche ne ramene aucun article.");
        }
        LOG.log(Level.INFO, "creerDepuisRecherche type={0} articles={1} user={2}",
                new Object[] { type, items.size(), user.getLgUSERID() });
        return creer(user, categorie, motifId, commentaire, items);
    }

    @Override
    public JSONObject controler(TUser user, String suggestionId, String observation) {
        return controler(user, suggestionId, observation, null);
    }

    /**
     * Plan du 03/12, point 2 : controle par pointage. {@code lignes} : [{lg_SUGGESTION_RESERVE_DETAIL_ID,
     * int_STOCK_REEL}], une par ligne traitee. Le stock theorique de la destination est lu au moment du controle et
     * fige avec le reel. Aucun stock n'est ajuste : un ecart reste au rapport. Sans {@code lignes} (anciens clients),
     * le controle reste une simple observation.
     */
    @Override
    public JSONObject controler(TUser user, String suggestionId, String observation, JSONArray lignes) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null || !memeEmplacement(user, s)) {
            return echec("Suggestion introuvable.");
        }
        // Le controle atteste d'un deplacement physique : il n'a de sens que sur une suggestion
        // dont les mouvements ont ete executes.
        if (!TSuggestionReserve.STATUT_TRAITEE.equals(s.getStrSTATUT())) {
            return echec("Seule une suggestion traitee peut etre controlee.");
        }
        // Un controle deja pose n'est pas remplace : on perdrait la trace du premier controleur.
        if (s.getDtCONTROLE() != null) {
            return echec("Cette suggestion a deja ete controlee par " + nomUtilisateur(s.getLgUSERCONTROLEID()) + " le "
                    + dateTexte(s.getDtCONTROLE()) + ".");
        }
        if (notBlank(observation) && observation.trim().length() > 500) {
            return echec("L'observation ne doit pas depasser 500 caracteres.");
        }
        rest.service.suggestion.PointageControle.Bilan bilan = null;
        if (lignes != null) {
            java.util.Map<String, Integer> saisis = new java.util.HashMap<>();
            for (int i = 0; i < lignes.length(); i++) {
                JSONObject l = lignes.optJSONObject(i);
                if (l == null) {
                    continue;
                }
                Object v = l.opt("int_STOCK_REEL");
                Integer reel = null;
                if (v instanceof Number) {
                    double dv = ((Number) v).doubleValue();
                    if (dv != Math.rint(dv)) {
                        return echec("Stock reel non entier : " + v + ".");
                    }
                    reel = (int) dv;
                }
                saisis.put(l.optString("lg_SUGGESTION_RESERVE_DETAIL_ID", ""), reel);
            }
            List<TSuggestionReserveDetail> details = new ArrayList<>();
            List<String> produits = new ArrayList<>();
            for (TSuggestionReserveDetail d : chargerLignes(suggestionId)) {
                if (aPointer(d)) {
                    details.add(d);
                    produits.add(d.getLgFAMILLEID().getLgFAMILLEID());
                }
            }
            if (details.isEmpty()) {
                return echec("Aucun produit deplace : rien a pointer.");
            }
            for (TSuggestionReserveDetail d : details) {
                String refus = rest.service.suggestion.PointageControle
                        .refusSaisie(saisis.get(d.getLgSUGGESTIONRESERVEDETAILID()));
                if (refus != null) {
                    return echec(refus + " Produit " + texte(d.getLgFAMILLEID().getIntCIP()) + " "
                            + texte(d.getLgFAMILLEID().getStrNAME()) + ".").put("lg_SUGGESTION_RESERVE_DETAIL_ID",
                                    d.getLgSUGGESTIONRESERVEDETAILID());
                }
            }
            java.util.Map<String, Integer> theoriques = stocksDestination(user, s, produits);
            List<rest.service.suggestion.PointageControle.Ligne> pointees = new ArrayList<>();
            Date maintenant = new Date();
            for (TSuggestionReserveDetail d : details) {
                int theo = theoriques.getOrDefault(d.getLgFAMILLEID().getLgFAMILLEID(), 0);
                int reel = saisis.get(d.getLgSUGGESTIONRESERVEDETAILID());
                d.setIntSTOCKTHEORIQUECONTROLE(theo);
                d.setIntSTOCKREELCONTROLE(reel);
                d.setDtUPDATED(maintenant);
                em.merge(d);
                pointees.add(new rest.service.suggestion.PointageControle.Ligne(nz(d.getIntQTEDEPLACEE()), theo, reel));
            }
            bilan = rest.service.suggestion.PointageControle.bilan(pointees);
        }
        s.setLgUSERCONTROLEID(user);
        s.setDtCONTROLE(new java.util.Date());
        s.setStrOBSERVATIONCONTROLE(notBlank(observation) ? observation.trim() : null);
        s.setDtUPDATED(new java.util.Date());
        em.merge(s);

        LOG.log(Level.INFO, "controle suggestion={0} user={1} pointage={2}",
                new Object[] { suggestionId, user.getLgUSERID(), bilan != null });
        JSONObject json = new JSONObject().put("success", true).put("str_USER_CONTROLE", nomUtilisateur(user))
                .put("dt_CONTROLE", dateTexte(s.getDtCONTROLE()));
        if (bilan == null) {
            return json.put("message", "Controle enregistre.");
        }
        String m = "Contrôle enregistré : " + bilan.lignes + " produit(s), " + bilan.conformes + " conforme(s), "
                + bilan.ecarts + " en écart"
                + (bilan.ecarts > 0 ? " (écart total " + signe(bilan.totalEcart) + ", stock non ajusté)" : "") + ".";
        return json.put("message", m).put("bilan", new JSONObject().put("lignes", bilan.lignes)
                .put("conformes", bilan.conformes).put("ecarts", bilan.ecarts).put("total_ecart", bilan.totalEcart));
    }

    private static String signe(long v) {
        return v > 0 ? "+" + v : String.valueOf(v);
    }

    @Override
    public JSONObject creerInventaire(TUser user, String suggestionId) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null) {
            return echec("Suggestion introuvable.");
        }
        /* plan du 03/12, point 1 : le type suit le sens de la suggestion (reserve -> rayon : inventaire rayon) */
        return creerInventaires(user, java.util.Collections.singletonList(suggestionId), null,
                "Inventaire issu de la suggestion " + texte(s.getStrREF()), false);
    }

    /**
     * Plan du 03/12, point 1 : inventaires des suggestions, un par sens. « reserve -> rayon » (RAYON) donne un
     * inventaire rayon, « rayon -> reserve » (RESERVE) un inventaire reserve ; lignes supprimees ecartees. Les
     * inventaires sont crees dans la meme transaction : tous ou aucun.
     *
     * @param produits
     *            produits coches a l'ecran ; null : tous les produits des suggestions
     * @param simulation
     *            vrai : rien n'est cree, la reponse annonce seulement ce qui le serait (« 2 inventaires seront crees »)
     */
    @Override
    public JSONObject creerInventaires(TUser user, List<String> suggestionIds, java.util.Set<String> produits,
            String description, boolean simulation) {
        if (suggestionIds == null || suggestionIds.isEmpty()) {
            return echec("Aucune suggestion choisie.");
        }
        List<rest.service.suggestion.InventaireParSens.Ligne> lignes = new ArrayList<>();
        java.util.Set<String> refs = new java.util.LinkedHashSet<>();
        for (String id : new java.util.LinkedHashSet<>(suggestionIds)) {
            TSuggestionReserve s = em.find(TSuggestionReserve.class, id);
            if (s == null || !memeEmplacement(user, s)) {
                continue;
            }
            refs.add(texte(s.getStrREF()));
            for (TSuggestionReserveDetail d : chargerLignes(id)) {
                if (d.getLgFAMILLEID() != null) {
                    lignes.add(new rest.service.suggestion.InventaireParSens.Ligne(s.getStrCATEGORIE(),
                            d.getLgFAMILLEID().getLgFAMILLEID(), d.getStrETAT()));
                }
            }
        }
        java.util.Map<String, java.util.Set<String>> groupes = rest.service.suggestion.InventaireParSens
                .repartir(lignes, produits);
        String annonce = rest.service.suggestion.InventaireParSens.annonce(groupes);
        JSONArray plan = new JSONArray();
        for (java.util.Map.Entry<String, java.util.Set<String>> g : groupes.entrySet()) {
            plan.put(new JSONObject().put("sens", g.getKey())
                    .put("type", rest.service.suggestion.InventaireParSens.typeInventaire(g.getKey()))
                    .put("libelle", rest.service.suggestion.InventaireParSens.libelle(g.getKey()))
                    .put("produits", g.getValue().size()));
        }
        if (groupes.isEmpty()) {
            return echec(refs.size() == 1 ? "Cette suggestion ne contient aucun produit a inventorier."
                    : "Ces suggestions ne contiennent aucun produit a inventorier.").put("inventaires", plan);
        }
        if (simulation) {
            return new JSONObject().put("success", true).put("simulation", true).put("annonce", annonce)
                    .put("nombre", groupes.size()).put("inventaires", plan);
        }
        String desc = notBlank(description) ? description.trim() : "Inventaire issu "
                + (refs.size() == 1 ? "de la suggestion " : "des suggestions ") + String.join(", ", refs);
        JSONArray crees = new JSONArray();
        JSONArray ignores = new JSONArray();
        int total = 0;
        StringBuilder msg = new StringBuilder();
        int i = 0;
        for (java.util.Map.Entry<String, java.util.Set<String>> g : groupes.entrySet()) {
            JSONObject p = plan.getJSONObject(i++);
            int n;
            String nom;
            if (rest.service.suggestion.InventaireParSens.RAYON.equals(g.getKey())) {
                nom = nomInventaireRayon();
                n = inventaireService.create(g.getValue(), nom, desc);
                int ecartes = g.getValue().size() - n;
                if (ecartes > 0) {
                    p.put("ecartes", ecartes);
                }
            } else {
                JSONObject r = reserveService.createInventaireFromSelection(user, g.getValue(), desc);
                n = r.optInt("count", 0);
                nom = r.optString("message", "");
                JSONArray ig = r.optJSONArray("ignores");
                for (int k = 0; ig != null && k < ig.length(); k++) {
                    ignores.put(ig.get(k));
                }
            }
            total += n;
            p.put("nom", nom).put("count", n);
            crees.put(p);
            msg.append(msg.length() == 0 ? "" : " ; ").append(n > 0 ? "" : "non créé : ")
                    .append(rest.service.suggestion.InventaireParSens.libelle(g.getKey())).append(" « ").append(nom)
                    .append(" », ").append(n).append(" produit(s) en compte");
        }
        LOG.log(Level.INFO, "creerInventaires suggestions={0} inventaires={1} produits={2} user={3}",
                new Object[] { refs.size(), groupes.size(), total, user.getLgUSERID() });
        String texteMsg = (groupes.size() > 1 ? groupes.size() + " inventaires créés : " : "Inventaire créé : ") + msg
                + ".";
        return new JSONObject().put("success", total > 0).put("count", total).put("nombre", groupes.size())
                .put("annonce", annonce).put("inventaires", crees).put("ignores", ignores).put("message", texteMsg)
                .put("msg", texteMsg);
    }

    /** Nom d'un inventaire rayon cree depuis une suggestion : {@code Inventaire rayon ddMMyyyy-HHmmssS}. */
    private static String nomInventaireRayon() {
        Date maintenant = new Date();
        return "Inventaire rayon " + new SimpleDateFormat("ddMMyyyy").format(maintenant) + "-"
                + new SimpleDateFormat("HHmmssS").format(maintenant);
    }

    /** Identifiants des suggestions choisies, ou a defaut de celles du resultat de recherche (toutes les pages). */
    @Override
    public List<String> suggestionsChoisies(TUser user, List<String> ids, String statut, String categorie,
            String origine, Integer motifId, String search, String dtStart, String dtEnd, String userId,
            String controle) {
        if (ids != null && !ids.isEmpty()) {
            return ids;
        }
        JSONObject liste = lister(user, statut, categorie, origine, motifId, search, dtStart, dtEnd, userId, controle,
                null, 0, 0);
        JSONArray arr = liste.optJSONArray("results");
        List<String> out = new ArrayList<>();
        for (int i = 0; arr != null && i < arr.length(); i++) {
            String id = arr.getJSONObject(i).optString("lg_SUGGESTION_RESERVE_ID", null);
            if (id != null && !id.isEmpty()) {
                out.add(id);
            }
        }
        return out;
    }

    // ------------------------------------------------------- POINTAGE DU CONTROLE

    /** Lignes a pointer : celles dont le stock a effectivement bouge (traitees, quantite deplacee positive). */
    private static boolean aPointer(TSuggestionReserveDetail d) {
        return TSuggestionReserveDetail.ETAT_TRAITEE.equals(d.getStrETAT()) && nz(d.getIntQTEDEPLACEE()) > 0
                && d.getLgFAMILLEID() != null;
    }

    /**
     * Stock Prestige de la destination, maintenant : rayon (t_famille_stock.int_NUMBER_AVAILABLE) pour « reserve ->
     * rayon », reserve (t_type_stock_famille type 2) pour « rayon -> reserve ». Ventes et ajustements compris.
     */
    private java.util.Map<String, Integer> stocksDestination(TUser user, TSuggestionReserve s, List<String> produits) {
        java.util.Map<String, Integer> out = new java.util.HashMap<>();
        if (produits.isEmpty()) {
            return out;
        }
        String empl = s.getLgEMPLACEMENTID() != null ? s.getLgEMPLACEMENTID().getLgEMPLACEMENTID()
                : emplacementDe(user);
        boolean versRayon = TSuggestionReserve.CATEGORIE_RAYON.equals(s.getStrCATEGORIE());
        String sql = versRayon
                ? "SELECT t.lg_FAMILLE_ID, t.int_NUMBER_AVAILABLE FROM t_famille_stock t WHERE t.lg_EMPLACEMENT_ID = ?1"
                        + " AND t.str_STATUT = 'enable' AND t.lg_FAMILLE_ID IN ?2"
                : "SELECT t.lg_FAMILLE_ID, t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_EMPLACEMENT_ID = ?1"
                        + " AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable' AND t.lg_FAMILLE_ID IN ?2";
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(sql).setParameter(1, empl).setParameter(2, produits).getResultList();
        for (Object[] r : rows) {
            out.putIfAbsent(String.valueOf(r[0]), r[1] == null ? 0 : ((Number) r[1]).intValue());
        }
        return out;
    }

    /**
     * Ecran de pointage (et rapport, une fois controlee) : par produit, quantite sortie, stock theorique de la
     * destination, stock reel. Avant le controle, le theorique est lu maintenant ; apres, c'est celui fige au controle.
     */
    @Override
    public JSONObject pointage(TUser user, String suggestionId) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null || !memeEmplacement(user, s)) {
            return echec("Suggestion introuvable.");
        }
        boolean controlee = s.getDtCONTROLE() != null;
        List<TSuggestionReserveDetail> lignes = new ArrayList<>();
        for (TSuggestionReserveDetail d : chargerLignes(suggestionId)) {
            if (aPointer(d)) {
                lignes.add(d);
            }
        }
        List<String> produits = new ArrayList<>();
        for (TSuggestionReserveDetail d : lignes) {
            produits.add(d.getLgFAMILLEID().getLgFAMILLEID());
        }
        // demande 81 : heure de la lecture du theorique, que le terminal renvoie pour les mouvements du comptage
        java.time.LocalDateTime lecture = java.time.LocalDateTime.now();
        java.util.Map<String, Integer> maintenant = controlee ? new java.util.HashMap<>()
                : stocksDestination(user, s, produits);
        JSONArray out = new JSONArray();
        List<rest.service.suggestion.PointageControle.Ligne> pointees = new ArrayList<>();
        boolean pointage = false;
        for (TSuggestionReserveDetail d : lignes) {
            TFamille f = d.getLgFAMILLEID();
            Integer theo = controlee ? d.getIntSTOCKTHEORIQUECONTROLE()
                    : maintenant.getOrDefault(f.getLgFAMILLEID(), 0);
            Integer reel = controlee ? d.getIntSTOCKREELCONTROLE() : null;
            JSONObject o = new JSONObject().put("lg_SUGGESTION_RESERVE_DETAIL_ID", d.getLgSUGGESTIONRESERVEDETAILID())
                    .put("lg_FAMILLE_ID", f.getLgFAMILLEID()).put("int_CIP", texte(f.getIntCIP()))
                    .put("str_NAME", texte(f.getStrNAME())).put("int_QTE_SORTIE", nz(d.getIntQTEDEPLACEE()))
                    .put("int_STOCK_THEORIQUE", theo == null ? JSONObject.NULL : theo)
                    .put("int_STOCK_REEL", reel == null ? JSONObject.NULL : reel);
            if (theo != null && reel != null) {
                rest.service.suggestion.PointageControle.Ligne l = new rest.service.suggestion.PointageControle.Ligne(
                        nz(d.getIntQTEDEPLACEE()), theo, reel);
                pointees.add(l);
                o.put("int_ECART", l.ecart()).put("str_VERDICT", l.verdict());
                pointage = true;
            }
            out.put(o);
        }
        JSONObject entete = new JSONObject().put("lg_SUGGESTION_RESERVE_ID", s.getLgSUGGESTIONRESERVEID())
                .put("str_REF", texte(s.getStrREF())).put("str_CATEGORIE", texte(s.getStrCATEGORIE()))
                .put("str_STATUT", texte(s.getStrSTATUT()))
                .put("str_DESTINATION",
                        TSuggestionReserve.CATEGORIE_RAYON.equals(s.getStrCATEGORIE()) ? "rayon" : "réserve")
                .put("bl_CONTROLEE", controlee).put("bl_POINTAGE", pointage)
                .put("str_USER_CONTROLE", controlee ? nomUtilisateur(s.getLgUSERCONTROLEID()) : "")
                .put("dt_CONTROLE", controlee ? dateTexte(s.getDtCONTROLE()) : "")
                .put("str_OBSERVATION_CONTROLE", texte(s.getStrOBSERVATIONCONTROLE()));
        /*
         * demande 81 : quantites vendue et entree pendant le comptage (GET {id}/mouvements?depuis=dt_LECTURE) ; une
         * fois controlee, le theorique est fige : plus de lecture, plus de mouvements a montrer
         */
        entete.put("mouvements", !controlee);
        if (!controlee) {
            entete.put("dt_LECTURE", rest.service.impl.mouvements.MouvementsPeriodeService.iso(lecture));
        }
        JSONObject json = new JSONObject().put("success", true).put("entete", entete).put("lignes", out);
        if (pointage) {
            rest.service.suggestion.PointageControle.Bilan b = rest.service.suggestion.PointageControle.bilan(pointees);
            json.put("bilan",
                    new JSONObject().put("lignes", b.lignes).put("conformes", b.conformes).put("ecarts", b.ecarts)
                            .put("total_sorti", b.totalSorti).put("total_theorique", b.totalTheorique)
                            .put("total_reel", b.totalReel).put("total_ecart", b.totalEcart));
        }
        return json;
    }

    /**
     * Demande mobile 81 : par ligne du pointage (ou la seule {@code detailId}), ventes et entrees sur le stock de la
     * destination (rayon pour « reserve -&gt; rayon », reserve sinon), de {@code depuis} a maintenant ; {@code depuis}
     * absent ou futur : maintenant (0 / 0). Memes refus que le pointage.
     */
    @Override
    public JSONObject mouvements(TUser user, String suggestionId, String depuis, String detailId) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null || !memeEmplacement(user, s)) {
            return echec("Suggestion introuvable.");
        }
        java.time.LocalDateTime jusqua = java.time.LocalDateTime.now();
        java.time.LocalDateTime debut = rest.service.impl.mouvements.PeriodeMouvements.depuis(depuis,
                java.time.ZoneId.systemDefault(), jusqua);
        boolean une = detailId != null && !detailId.trim().isEmpty();
        List<TSuggestionReserveDetail> lignes = new ArrayList<>();
        List<String> produits = new ArrayList<>();
        for (TSuggestionReserveDetail d : chargerLignes(suggestionId)) {
            if (aPointer(d) && (!une || detailId.trim().equals(d.getLgSUGGESTIONRESERVEDETAILID()))) {
                lignes.add(d);
                produits.add(d.getLgFAMILLEID().getLgFAMILLEID());
            }
        }
        if (une && lignes.isEmpty()) {
            return echec("Ligne introuvable dans le pointage de cette suggestion.");
        }
        boolean versRayon = TSuggestionReserve.CATEGORIE_RAYON.equals(s.getStrCATEGORIE());
        String empl = s.getLgEMPLACEMENTID() != null ? s.getLgEMPLACEMENTID().getLgEMPLACEMENTID()
                : emplacementDe(user);
        java.util.Map<String, List<rest.service.impl.mouvements.CumulMouvements.Ligne>> mvts = mouvementsPeriode
                .lire(empl, produits, debut, jusqua, versRayon);
        rest.service.impl.mouvements.CumulMouvements.Stock stock = versRayon
                ? rest.service.impl.mouvements.CumulMouvements.Stock.RAYON
                : rest.service.impl.mouvements.CumulMouvements.Stock.RESERVE;
        JSONArray out = new JSONArray();
        for (TSuggestionReserveDetail d : lignes) {
            String famille = d.getLgFAMILLEID().getLgFAMILLEID();
            rest.service.impl.mouvements.CumulMouvements c = rest.service.impl.mouvements.CumulMouvements.cumuler(stock,
                    mvts.getOrDefault(famille, java.util.Collections.emptyList()), debut, jusqua, null);
            out.put(rest.service.impl.mouvements.MouvementsPeriodeService.ligne("lg_SUGGESTION_RESERVE_DETAIL_ID",
                    d.getLgSUGGESTIONRESERVEDETAILID(), famille, debut, c));
        }
        return new JSONObject().put("success", true).put("destination", versRayon ? "RAYON" : "RESERVE")
                .put("depuis", rest.service.impl.mouvements.MouvementsPeriodeService.iso(debut))
                .put("jusqua", rest.service.impl.mouvements.MouvementsPeriodeService.iso(jusqua)).put("lignes", out);
    }

    // ------------------------------------------------------------- ANNULATION

    @Override
    public JSONObject annulerLigne(TUser user, String detailId, String motif) {
        SuggestionReserveService self = sessionContext.getBusinessObject(SuggestionReserveService.class);
        JSONObject r;
        try {
            r = self.annulerLigneIsolee(user, detailId, motif);
        } catch (Exception e) {
            // Rien n'a ete defait (transaction annulee) : pas de recalcul du statut, comme avant (l'exception
            // remontait).
            return refusApresEchec(detailId, e);
        }
        if (CODE_LIGNE_DEJA_ANNULEE.equals(r.optString("code"))) {
            // Rien n'a ete defait par cet appel : la suggestion reste celle laissee par l'annulation qui a eu lieu.
            return r;
        }
        TSuggestionReserveDetail d = em.find(TSuggestionReserveDetail.class, detailId);
        if (d != null) {
            recalculerStatutApresAnnulation(d.getLgSUGGESTIONRESERVEID().getLgSUGGESTIONRESERVEID(), user);
        }
        return r;
    }

    /**
     * Point 10 du 16/12 : l'annulation d'une ligne a echoue (transaction defaite). Si un autre poste vient de l'annuler
     * (deux annulations simultanees : la seconde bute sur le stock deja rendu), c'est « deja annulee » et non un echec
     * technique. L'etat est relu par une requete directe, qui voit l'annulation validee par l'autre poste.
     */
    private JSONObject refusApresEchec(String detailId, Exception e) {
        try {
            Object etat = em.createNativeQuery(
                    "SELECT str_ETAT FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = ?1")
                    .setParameter(1, detailId).getSingleResult();
            if (TSuggestionReserveDetail.ETAT_ANNULEE.equals(String.valueOf(etat))) {
                LOG.log(Level.INFO,
                        "annulation ligne " + detailId + " : deja annulee par un autre poste ; echec d'origine", e);
                JSONObject identite = new JSONObject().put("lg_SUGGESTION_RESERVE_DETAIL_ID", detailId);
                TSuggestionReserveDetail d = em.find(TSuggestionReserveDetail.class, detailId);
                if (d != null && d.getLgFAMILLEID() != null) {
                    identite.put("int_CIP", texte(d.getLgFAMILLEID().getIntCIP())).put("str_NAME",
                            texte(d.getLgFAMILLEID().getStrNAME()));
                }
                return echec(MESSAGE_DEJA_ANNULEE).put("code", CODE_LIGNE_DEJA_ANNULEE).put("identite", identite);
            }
        } catch (Exception relecture) {
            LOG.log(Level.WARNING, "relecture de la ligne " + detailId + " apres echec d'annulation", relecture);
        }
        LOG.log(Level.SEVERE, "annulation ligne " + detailId, e);
        return echec("Echec technique sur cette ligne.").put("code", "ERREUR_TECHNIQUE");
    }

    /** Ligne deja annulee (par un autre poste, ou par un premier clic) : rien a defaire. */
    static final String CODE_LIGNE_DEJA_ANNULEE = "LIGNE_DEJA_ANNULEE";
    static final String MESSAGE_DEJA_ANNULEE = "Déjà annulée : son mouvement a déjà été défait.";

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject annulerLigneIsolee(TUser user, String detailId, String motif) {
        TSuggestionReserveDetail d = em.find(TSuggestionReserveDetail.class, detailId);
        if (d == null) {
            return echec("Ligne introuvable.").put("code", "LIGNE_INTROUVABLE");
        }
        JSONObject identite = new JSONObject().put("lg_SUGGESTION_RESERVE_DETAIL_ID", detailId)
                .put("int_CIP", d.getLgFAMILLEID() != null ? texte(d.getLgFAMILLEID().getIntCIP()) : "")
                .put("str_NAME", d.getLgFAMILLEID() != null ? texte(d.getLgFAMILLEID().getStrNAME()) : "");

        // Point 10 du 16/12 : une ligne deja annulee le dit. Deux annulations simultanees, elles, lisent toutes deux
        // la ligne « Traitee » : la seconde echoue sur le stock deja rendu (une seule passe), et c'est l'appelant qui
        // relit alors la ligne (ligneDejaAnnulee). Pas de verrou de ligne ici : l'ordre stock -> ligne du traitement
        // et du retrait de la liste de reserve est garde.
        if (TSuggestionReserveDetail.ETAT_ANNULEE.equals(d.getStrETAT())) {
            return echec(MESSAGE_DEJA_ANNULEE).put("code", CODE_LIGNE_DEJA_ANNULEE).put("identite", identite);
        }
        if (!TSuggestionReserveDetail.ETAT_TRAITEE.equals(d.getStrETAT())) {
            return echec("Cette ligne n'a pas ete traitee : il n'y a aucun mouvement a annuler.")
                    .put("code", "LIGNE_NON_TRAITEE").put("identite", identite);
        }
        if (d.getLgMOUVEMENTID() == null || d.getLgMOUVEMENTID().trim().isEmpty()) {
            return echec("Aucun mouvement n'est rattache a cette ligne : annulation impossible.")
                    .put("code", "MOUVEMENT_ABSENT").put("identite", identite);
        }

        // Le mouvement inverse passe par le service de reserve : privilege, verrou, controle du
        // disponible dans la nouvelle zone source et interdiction des stocks negatifs y sont deja.
        JSONObject r = reserveService.annulerMouvement(user, d.getLgMOUVEMENTID(), motif);
        if (!r.optBoolean("success", false)) {
            return r.put("identite", identite);
        }

        // Etat propre a l'annulation, distinct d'une ligne ecartee avant tout mouvement : ici le
        // stock a bouge puis a ete remis en place. La ligne reste un produit de la suggestion et
        // continue donc d'etre comptee.
        d.setStrETAT(TSuggestionReserveDetail.ETAT_ANNULEE);
        d.setIntQTEDEPLACEE(0);
        d.setStrMOTIFLIGNE("Annulee par mouvement inverse"
                + (motif == null || motif.trim().isEmpty() ? "" : " : " + motif.trim()));
        d.setDtUPDATED(new Date());
        em.merge(d);
        return r.put("identite", identite);
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject annulerSuggestion(TUser user, String suggestionId, String motif) {
        // Sans transaction englobante, pour la meme raison qu'au traitement : une transaction deja
        // ouverte conserverait son image des lignes et recalculerait le statut sur des valeurs
        // anterieures aux annulations.
        SuggestionReserveService self = sessionContext.getBusinessObject(SuggestionReserveService.class);

        JSONObject prepa = self.preparerAnnulation(user, suggestionId);
        if (!prepa.optBoolean("success", false)) {
            return prepa;
        }
        JSONArray ids = prepa.optJSONArray("ids");
        JSONArray nonAnnulables = prepa.optJSONArray("lignes_non_annulables");
        int nb = ids == null ? 0 : ids.length();

        JSONArray annulees = new JSONArray();
        JSONArray refusees = new JSONArray();
        int dejaAnnulees = 0;
        for (int i = 0; i < nb; i++) {
            String detailId = ids.optString(i, null);
            if (detailId == null || detailId.isEmpty()) {
                continue;
            }
            JSONObject r;
            try {
                r = self.annulerLigneIsolee(user, detailId, motif);
            } catch (Exception e) {
                r = refusApresEchec(detailId, e);
            }
            if (r.optBoolean("success", false)) {
                annulees.put(r);
            } else if (CODE_LIGNE_DEJA_ANNULEE.equals(r.optString("code"))) {
                // Annulee entre-temps par un autre poste : ce n'est pas un refus, il n'y a plus rien a defaire. Meme
                // presentation que les lignes deja annulees vues a la preparation (identite et motif).
                dejaAnnulees++;
                if (nonAnnulables == null) {
                    nonAnnulables = new JSONArray();
                }
                JSONObject ident = r.optJSONObject("identite");
                nonAnnulables.put((ident != null ? new JSONObject(ident.toString()) : new JSONObject())
                        .put("motif_refus", MESSAGE_DEJA_ANNULEE));
            } else {
                refusees.put(r);
            }
        }

        // Lignes deja annulees vues a la preparation : second clic apres une annulation terminee ailleurs (ecran pas
        // encore recharge).
        dejaAnnulees += prepa.optInt("deja_annulees", 0);
        if (annulees.length() == 0 && refusees.length() == 0 && dejaAnnulees > 0) {
            // Rien n'a ete defait par cet appel : la suggestion (statut, cloture, auteur, date) reste celle laissee
            // par l'annulation qui a eu lieu.
            return new JSONObject().put("success", false).put("total_annule", 0).put("total_refuse", 0)
                    .put("lignes_annulees", annulees).put("lignes_refusees", refusees)
                    .put("lignes_non_annulables", nonAnnulables).put("code", CODE_LIGNE_DEJA_ANNULEE)
                    .put("message", dejaAnnulees > 1 ? "Déjà annulées : leurs mouvements ont déjà été défaits."
                            : MESSAGE_DEJA_ANNULEE);
        }
        self.finaliserAnnulation(user, suggestionId);
        LOG.log(Level.INFO, "annulation suggestion={0} annulees={1} refusees={2} user={3}",
                new Object[] { suggestionId, annulees.length(), refusees.length(), user.getLgUSERID() });
        return new JSONObject().put("success", refusees.length() == 0).put("total_annule", annulees.length())
                .put("total_refuse", refusees.length()).put("lignes_annulees", annulees)
                .put("lignes_refusees", refusees)
                .put("lignes_non_annulables", nonAnnulables == null ? new JSONArray() : nonAnnulables)
                .put("message", annulees.length() + " ligne(s) annulee(s), " + refusees.length() + " refusee(s).");
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject preparerAnnulation(TUser user, String suggestionId) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null) {
            return echec("Suggestion introuvable.");
        }
        if (!reserveService.peutAnnuler(user)) {
            return echec("Vous n'avez pas le privilege requis pour annuler un mouvement de reserve.");
        }
        JSONArray ids = new JSONArray();
        JSONArray nonAnnulables = new JSONArray();
        int dejaAnnulees = 0;
        for (TSuggestionReserveDetail d : chargerLignes(suggestionId)) {
            if (TSuggestionReserveDetail.ETAT_TRAITEE.equals(d.getStrETAT())) {
                ids.put(d.getLgSUGGESTIONRESERVEDETAILID());
            } else if (TSuggestionReserveDetail.ETAT_ANNULEE.equals(d.getStrETAT())) {
                dejaAnnulees++;
                nonAnnulables.put(
                        ligneJson(user, d).put("motif_refus", "Ligne deja annulee : son mouvement a deja ete defait."));
            } else if (!TSuggestionReserveDetail.ETAT_SUPPRIMEE.equals(d.getStrETAT())) {
                // Rien n'a bouge pour cette ligne : il n'y a tout simplement rien a defaire.
                nonAnnulables
                        .put(ligneJson(user, d).put("motif_refus", "Ligne non traitee : aucun mouvement a annuler."));
            }
        }
        return new JSONObject().put("success", true).put("ids", ids).put("lignes_non_annulables", nonAnnulables)
                .put("deja_annulees", dejaAnnulees);
    }

    /**
     * Apres annulation : si plus aucune ligne n'est traitee, la suggestion ne peut plus etre close.
     */
    private void recalculerStatutApresAnnulation(String suggestionId, TUser user) {
        TSuggestionReserve s = em.find(TSuggestionReserve.class, suggestionId);
        if (s == null) {
            return;
        }
        boolean resteDuTraite = false;
        boolean auMoinsUneAnnulee = false;
        for (TSuggestionReserveDetail d : chargerLignes(suggestionId)) {
            if (TSuggestionReserveDetail.ETAT_TRAITEE.equals(d.getStrETAT())) {
                resteDuTraite = true;
            } else if (TSuggestionReserveDetail.ETAT_ANNULEE.equals(d.getStrETAT())) {
                auMoinsUneAnnulee = true;
            }
        }
        if (!resteDuTraite && auMoinsUneAnnulee) {
            // Plus rien n'est traite et au moins une ligne a ete defaite : la suggestion est
            // ANNULEE, statut terminal. La remettre a En cours laisserait croire qu'on peut la
            // reprendre, et la reprendre reproduirait les mouvements qu'on vient d'annuler.
            s.setStrSTATUT(TSuggestionReserve.STATUT_ANNULEE);
            s.setDtCLOTURE(new Date());
            s.setLgUSERCLOTUREID(user);
        } else if (resteDuTraite && TSuggestionReserve.STATUT_TRAITEE.equals(s.getStrSTATUT())) {
            // Annulation partielle : il reste des mouvements en vigueur, la suggestion n'est plus close.
            s.setStrSTATUT(TSuggestionReserve.STATUT_EN_COURS);
            s.setDtCLOTURE(null);
            s.setLgUSERCLOTUREID(null);
        }
        s.setLgUSERTRAITANTID(user);
        s.setDtUPDATED(new Date());
        em.merge(s);
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void finaliserAnnulation(TUser user, String suggestionId) {
        recalculerStatutApresAnnulation(suggestionId, user);
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void evaluerApresMouvement(TUser user, String familleId) {
        try {
            evaluerUnProduit(user, familleId);
        } catch (Exception e) {
            // Un incident ici ne doit jamais remonter : la vente ou l'entree en stock qui nous a appeles prime.
            LOG.log(Level.WARNING, "evaluerApresMouvement famille=" + familleId, e);
            markRollback();
        }
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void evaluerApresMouvementLot(TUser user, java.util.Collection<String> familleIds) {
        if (familleIds == null || familleIds.isEmpty()) {
            return;
        }
        for (String familleId : familleIds) {
            try {
                evaluerUnProduit(user, familleId);
            } catch (Exception e) {
                // Un produit en erreur ne prive pas les autres de leur evaluation.
                LOG.log(Level.WARNING, "evaluerApresMouvementLot famille=" + familleId, e);
            }
        }
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public List<String> evaluerApresEntree(TUser user, java.util.Collection<String> familleIds, String numeroBon,
            String bonId) {
        List<String> creees = new ArrayList<>();
        if (familleIds == null || familleIds.isEmpty()) {
            return creees;
        }
        SuggestionsDuBon bon = new SuggestionsDuBon(numeroBon, bonId);
        for (String familleId : familleIds) {
            try {
                evaluerUnProduit(user, familleId, bon);
            } catch (Exception e) {
                // Un produit en erreur ne prive pas les autres de leur evaluation.
                LOG.log(Level.WARNING, "evaluerApresEntree famille=" + familleId, e);
            }
        }
        for (TSuggestionReserve s : bon.parCategorie.values()) {
            creees.add(s.getLgSUGGESTIONRESERVEID());
        }
        return creees;
    }

    /** Suggestions ouvertes pour un bon pendant son evaluation, une par sens, creees a la premiere ligne. */
    private static final class SuggestionsDuBon {
        final String numero;
        /** plan du 15/12, point 7 : identifiant du BL, pose sur la suggestion creee (icone du BL dans la liste) */
        final String bonId;
        final java.util.Map<String, TSuggestionReserve> parCategorie = new java.util.LinkedHashMap<>();

        SuggestionsDuBon(String numero, String bonId) {
            this.numero = numero == null || numero.trim().isEmpty() ? "?" : numero.trim();
            this.bonId = bonId == null || bonId.trim().isEmpty() ? null : bonId.trim();
        }
    }

    @Override
    public void planifierEvaluationApresVente(TUser user, String familleId) {
        if (familleId == null || familleId.trim().isEmpty()) {
            return;
        }
        try {
            // Un seul regroupement par transaction : les produits d'un meme ticket sont evalues ensemble.
            @SuppressWarnings("unchecked")
            java.util.Set<String> enAttente = (java.util.Set<String>) txRegistry.getResource(CLE_PRODUITS_VENTE);
            if (enAttente != null) {
                enAttente.add(familleId);
                return;
            }
            final java.util.Set<String> produits = new java.util.LinkedHashSet<>();
            produits.add(familleId);
            txRegistry.putResource(CLE_PRODUITS_VENTE, produits);

            // Le proxy est capte maintenant : il servira a declencher l'evaluation dans sa propre
            // transaction, une fois celle de la vente terminee.
            final SuggestionReserveService self = sessionContext.getBusinessObject(SuggestionReserveService.class);
            final TUser vendeur = user;
            txRegistry.registerInterposedSynchronization(new javax.transaction.Synchronization() {
                @Override
                public void beforeCompletion() {
                    // Rien : tout se joue apres la validation.
                }

                @Override
                public void afterCompletion(int status) {
                    // Vente annulee ou en erreur : aucune suggestion a produire.
                    if (status != javax.transaction.Status.STATUS_COMMITTED) {
                        return;
                    }
                    try {
                        self.evaluerApresVente(vendeur, produits);
                    } catch (Exception e) {
                        LOG.log(Level.WARNING, "Suggestions de reserve non evaluees apres la vente", e);
                    }
                }
            });
        } catch (Exception e) {
            // Inscription impossible : on renonce silencieusement, la vente prime.
            LOG.log(Level.WARNING, "planifierEvaluationApresVente famille=" + familleId, e);
        }
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void evaluerApresVente(TUser user, java.util.Collection<String> familleIds) {
        if (!hookVenteActif() || familleIds == null) {
            return;
        }
        // Plan du 15/12, point 5 (decision de l'utilisateur) : « la vente ne gere pas les surplus ». Une vente ne
        // propose que de regarnir le rayon ; l'excedent n'est range que par la suggestion du BL qui l'a cree (ou a la
        // main). Avant, la vente reproposait l'excedent deja propose par le BL : le meme rangement sortait deux fois.
        for (String familleId : familleIds) {
            try {
                evaluerUnProduit(user, familleId, null, false);
            } catch (Exception e) {
                LOG.log(Level.WARNING, "evaluerApresVente famille=" + familleId, e);
            }
        }
    }

    /**
     * Declenchement sur vente actif par defaut. Positionner le parametre en base a {@code 0} le desactive sans
     * redeploiement : le reste du module continue de fonctionner, seules les suggestions issues des ventes cessent
     * d'etre generees.
     */
    private boolean hookVenteActif() {
        try {
            dal.TParameters p = em.find(dal.TParameters.class, PARAM_HOOK_VENTE);
            if (p == null || p.getStrVALUE() == null) {
                return true;
            }
            String v = p.getStrVALUE().trim();
            return !("0".equals(v) || "false".equalsIgnoreCase(v) || "non".equalsIgnoreCase(v));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "hookVenteActif", e);
            return true;
        }
    }

    /**
     * Examine les deux sens pour un produit. Le rayon sous son seuil mini l'emporte sur l'excedent : regarnir le rayon
     * prime toujours sur ranger du stock en reserve. Avec un seuil reserve superieur au seuil mini, configuration que
     * produit le calcul automatique des seuils, les deux cas s'excluent de toute facon.
     */
    private void evaluerUnProduit(TUser user, String familleId) {
        evaluerUnProduit(user, familleId, null);
    }

    /**
     * @param bon
     *            suggestions du bon en cours d'entree en stock, ou {@code null} (vente, autre mouvement)
     */
    private void evaluerUnProduit(TUser user, String familleId, SuggestionsDuBon bon) {
        evaluerUnProduit(user, familleId, bon, true);
    }

    /**
     * @param excedent
     *            {@code false} pour une vente : seul le sens « reserve -> rayon » est examine
     */
    private void evaluerUnProduit(TUser user, String familleId, SuggestionsDuBon bon, boolean excedent) {
        if (familleId == null || familleId.trim().isEmpty()) {
            return;
        }
        TFamille f = em.find(TFamille.class, familleId);
        // Garde-fou en tete : l'immense majorite des lignes vendues n'est pas geree en reserve et ressort ici,
        // sans avoir declenche la moindre requete de stock.
        if (f == null || !Boolean.TRUE.equals(f.getBoolRESERVE())) {
            return;
        }
        Integer seuilMini = f.getIntSEUILMINIRAYON();
        int seuilReserve = nz(f.getIntSEUILRESERVE());
        if (seuilMini == null && seuilReserve <= 0) {
            return;
        }

        JSONObject versRayon = reserveService.proposition(user, familleId, TSuggestionReserve.CATEGORIE_RAYON);
        if (versRayon == null) {
            return;
        }
        int stockRayon = versRayon.optInt("int_STOCK_RAYON", 0);

        if (seuilMini != null && stockRayon <= seuilMini && versRayon.optInt("int_PROPOSITION", 0) > 0) {
            ecarterSensInverse(user, TSuggestionReserve.CATEGORIE_RESERVE, familleId);
            rattacher(user, TSuggestionReserve.CATEGORIE_RAYON, familleId, bon);
            return;
        }
        if (!excedent) {
            // Vente : rien a ranger, mais une ligne « reserve -> rayon » devenue inutile (rayon remonte au-dessus du
            // seuil reserve, par une annulation par exemple) est retiree comme avant (contre-verification de Codex).
            if (seuilReserve > 0 && stockRayon > seuilReserve) {
                ecarterSensInverse(user, TSuggestionReserve.CATEGORIE_RAYON, familleId);
            }
            return;
        }
        if (seuilReserve > 0 && stockRayon > seuilReserve) {
            JSONObject versReserve = reserveService.proposition(user, familleId, TSuggestionReserve.CATEGORIE_RESERVE);
            if (versReserve != null && versReserve.optInt("int_PROPOSITION", 0) > 0) {
                ecarterSensInverse(user, TSuggestionReserve.CATEGORIE_RAYON, familleId);
                rattacher(user, TSuggestionReserve.CATEGORIE_RESERVE, familleId, bon);
            }
        }
    }

    /**
     * Retour du 31/10 : le meme produit sortait dans les deux sens (« Réserve → rayon » et « Rayon → réserve ») avec
     * des stocks differents ; la ligne du sens inverse venait d'une evaluation precedente et n'avait jamais ete fermee.
     * Quand le produit passe dans un sens, les lignes automatiques ouvertes de l'autre sens, encore telles que le
     * systeme les a proposees et sans aucun mouvement, sont retirees de leur suggestion. Une ligne modifiee par
     * l'utilisateur ou deja (partiellement) deplacee n'est pas touchee.
     */
    private void ecarterSensInverse(TUser user, String categorieInverse, String familleId) {
        int n = em.createNativeQuery("UPDATE t_suggestion_reserve_detail d JOIN t_suggestion_reserve s"
                + " ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID SET d.str_ETAT = ?1, d.str_MOTIF_LIGNE = ?2,"
                + " d.dt_UPDATED = NOW() WHERE d.lg_FAMILLE_ID = ?3 AND d.str_ETAT = ?4 AND d.int_QTE_DEPLACEE = 0"
                + " AND s.str_ORIGINE = ?5 AND s.str_CATEGORIE = ?6 AND s.str_STATUT IN (?7, ?8) AND s.lg_EMPLACEMENT_ID = ?9")
                .setParameter(1, TSuggestionReserveDetail.ETAT_SUPPRIMEE)
                .setParameter(2, "Retiree automatiquement : le stock demande maintenant le sens inverse")
                .setParameter(3, familleId).setParameter(4, TSuggestionReserveDetail.ETAT_PROPOSEE)
                .setParameter(5, TSuggestionReserve.ORIGINE_AUTOMATIQUE).setParameter(6, categorieInverse)
                .setParameter(7, TSuggestionReserve.STATUT_A_TRAITER)
                .setParameter(8, TSuggestionReserve.STATUT_EN_COURS)
                .setParameter(9, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).executeUpdate();
        if (n > 0) {
            LOG.log(Level.INFO, "suggestion auto: produit={0}, {1} ligne(s) du sens {2} retiree(s)",
                    new Object[] { familleId, n, categorieInverse });
        }
    }

    /**
     * Ajoute le produit a la suggestion automatique ouverte de ce sens, ou en ouvre une. Pour une entree en stock
     * ({@code bon} renseigne), a la suggestion de ce bon.
     */
    private void rattacher(TUser user, String categorie, String familleId, SuggestionsDuBon bon) {
        if (bon != null) {
            rattacherAuBon(user, categorie, familleId, bon);
            return;
        }
        /*
         * Encore propose (ligne ni traitee ni retiree) dans une suggestion automatique non close de ce sens, le produit
         * n'y est pas propose une seconde fois : le meme deplacement serait fait deux fois.
         */
        if (dejaProposeDansSuggestionOuverte(user, categorie, familleId)) {
            return;
        }
        /*
         * Plan du 20/12, point 1 (plaque : une suggestion ouverte puis fermee sans etre traitee, et une seconde creee
         * par la vente suivante) : la suggestion automatique A_TRAITER continue de recevoir les produits apres une
         * ouverture. Seule celle qui est en cours de saisie (verrou actif) n'en recoit pas : la personne ne verrait pas
         * la ligne ajoutee et la traiterait sans l'avoir lue. Le produit va alors dans une autre suggestion, nouvelle
         * au besoin : il n'est jamais perdu.
         */
        TSuggestionReserve s = suggestionAutoOuverte(user, categorie);
        if (s != null && !libreAuxAjouts(s)) {
            s = null;
        }
        if (s == null) {
            s = ouvrirSuggestionAuto(user, categorie);
        }
        // ajouterLigne ignore un produit deja present et une proposition nulle : la quantite proposee
        // initiale reste donc figee, meme si le stock a encore bouge depuis.
        if (ajouterLigne(user, s, familleId, 0) != null) {
            LOG.log(Level.INFO, "suggestion auto: produit={0} rattache a {1} ({2})",
                    new Object[] { familleId, s.getStrREF(), categorie });
        } else if (reproposer(user, s, familleId)) {
            LOG.log(Level.INFO, "suggestion auto: produit={0} repropose dans {1} ({2})",
                    new Object[] { familleId, s.getStrREF(), categorie });
        }
    }

    /**
     * Contre-verification du 21/12 : la suggestion choisie contient deja le produit, sur une ligne retiree
     * automatiquement (sens inverse, case reserve decochee...) sans aucun mouvement. ajouterLigne refusait alors le
     * produit, qui n'etait plus propose nulle part. La suggestion est A_TRAITER (personne n'y a touche) : la ligne
     * retiree est reproposee avec la proposition du moment, plutot qu'un doublon du produit.
     *
     * @return {@code true} si la ligne a ete reproposee
     */
    private boolean reproposer(TUser user, TSuggestionReserve s, String familleId) {
        if (!TSuggestionReserve.STATUT_A_TRAITER.equals(s.getStrSTATUT())) {
            return false;
        }
        List<TSuggestionReserveDetail> l = em
                .createNamedQuery("TSuggestionReserveDetail.findBySuggestionEtFamille", TSuggestionReserveDetail.class)
                .setParameter("suggestionId", s.getLgSUGGESTIONRESERVEID()).setParameter("familleId", familleId)
                .setMaxResults(1).getResultList();
        if (l.isEmpty()) {
            return false;
        }
        TSuggestionReserveDetail d = l.get(0);
        if (!TSuggestionReserveDetail.ETAT_SUPPRIMEE.equals(d.getStrETAT()) || nz(d.getIntQTEDEPLACEE()) != 0) {
            return false;
        }
        TFamille famille = d.getLgFAMILLEID();
        if (famille == null || !Boolean.TRUE.equals(famille.getBoolRESERVE())) {
            return false;
        }
        // contre-verification n°2 : encore a deplacer ailleurs (suggestion d'un BL comprise, qui a repris la ligne) :
        // la reproposer ici ferait deux fois le meme deplacement
        Number ailleurs = (Number) em
                .createNativeQuery("SELECT COUNT(*) FROM t_suggestion_reserve_detail x"
                        + " JOIN t_suggestion_reserve y ON y.lg_SUGGESTION_RESERVE_ID = x.lg_SUGGESTION_RESERVE_ID"
                        + " WHERE x.lg_FAMILLE_ID = ?1 AND x.str_ETAT IN (?2, ?3, ?4) AND y.str_CATEGORIE = ?5"
                        + " AND y.str_STATUT IN (?6, ?7) AND y.lg_EMPLACEMENT_ID = ?8")
                .setParameter(1, familleId).setParameter(2, TSuggestionReserveDetail.ETAT_PROPOSEE)
                .setParameter(3, TSuggestionReserveDetail.ETAT_MODIFIEE)
                .setParameter(4, TSuggestionReserveDetail.ETAT_ECHEC).setParameter(5, s.getStrCATEGORIE())
                .setParameter(6, TSuggestionReserve.STATUT_A_TRAITER)
                .setParameter(7, TSuggestionReserve.STATUT_EN_COURS)
                .setParameter(8, s.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).getSingleResult();
        if (ailleurs != null && ailleurs.intValue() > 0) {
            return false;
        }
        JSONObject p = reserveService.proposition(user, familleId, s.getStrCATEGORIE());
        int proposition = p == null ? 0 : p.optInt("int_PROPOSITION", 0);
        if (proposition <= 0) {
            return false;
        }
        d.setIntQTEPROPOSEE(proposition);
        d.setIntQTERETENUE(proposition);
        d.setIntSTOCKRAYON(p.optInt("int_STOCK_RAYON", 0));
        d.setIntSTOCKRESERVE(p.optInt("int_STOCK_RESERVE", 0));
        d.setIntSEUILDECLENCHEUR(p.isNull("int_SEUIL_DECLENCHEUR") ? null : p.optInt("int_SEUIL_DECLENCHEUR"));
        d.setIntCIBLE(p.optInt("int_CIBLE", 0));
        d.setIntDISPONIBLE(p.optInt("int_DISPONIBLE", 0));
        d.setStrFORMULE(p.optString("str_FORMULE", ""));
        d.setStrETAT(TSuggestionReserveDetail.ETAT_PROPOSEE);
        d.setStrCODEECHEC(null);
        d.setStrMOTIFLIGNE(null);
        d.setDtUPDATED(new Date());
        em.merge(d);
        return true;
    }

    /**
     * Produit encore a deplacer (ligne proposee, modifiee ou en echec) dans une suggestion automatique de ce sens non
     * close, ouverte ou non, hors suggestions d'un bon (elles gardent leur propre regle, rattacherAuBon).
     */
    private boolean dejaProposeDansSuggestionOuverte(TUser user, String categorie, String familleId) {
        Number n = (Number) em.createNativeQuery("SELECT COUNT(*) FROM t_suggestion_reserve_detail d"
                + " JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID"
                + " WHERE d.lg_FAMILLE_ID = ?1 AND d.str_ETAT IN (?2, ?3, ?10) AND s.str_ORIGINE = ?4 AND s.str_CATEGORIE = ?5"
                + " AND s.str_STATUT IN (?6, ?7) AND s.lg_EMPLACEMENT_ID = ?8"
                + " AND (s.str_COMMENTAIRE IS NULL OR s.str_COMMENTAIRE NOT LIKE ?9)").setParameter(1, familleId)
                .setParameter(2, TSuggestionReserveDetail.ETAT_PROPOSEE)
                .setParameter(3, TSuggestionReserveDetail.ETAT_MODIFIEE)
                .setParameter(4, TSuggestionReserve.ORIGINE_AUTOMATIQUE).setParameter(5, categorie)
                .setParameter(6, TSuggestionReserve.STATUT_A_TRAITER)
                .setParameter(7, TSuggestionReserve.STATUT_EN_COURS)
                .setParameter(8, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID())
                .setParameter(9, TSuggestionReserve.COMMENTAIRE_BON + "%")
                /* contre-verification de Codex : une ligne en echec reste a rejouer dans sa suggestion */
                .setParameter(10, TSuggestionReserveDetail.ETAT_ECHEC).setMaxResults(1).getSingleResult();
        return n != null && n.intValue() > 0;
    }

    /**
     * Retour du 04/11 : le produit va dans la suggestion du bon, creee au premier produit. Sa ligne encore telle que
     * proposee dans une suggestion automatique plus ancienne de ce sens y est reprise : retiree de l'ancienne, avec le
     * motif, pour ne jamais proposer deux fois le meme deplacement. Une ligne deja modifiee par l'utilisateur ou deja
     * (partiellement) deplacee n'est pas touchee : le produit reste alors dans son ancienne suggestion.
     */
    private void rattacherAuBon(TUser user, String categorie, String familleId, SuggestionsDuBon bon) {
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        TSuggestionReserve s = bon.parCategorie.get(categorie);
        Number engagees = (Number) em.createNativeQuery("SELECT COUNT(*) FROM t_suggestion_reserve_detail d"
                + " JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID"
                + " WHERE d.lg_FAMILLE_ID = ?1 AND s.str_ORIGINE = ?2 AND s.str_CATEGORIE = ?3 AND s.str_STATUT IN (?4, ?5)"
                + " AND s.lg_EMPLACEMENT_ID = ?6 AND s.lg_SUGGESTION_RESERVE_ID <> ?7"
                + " AND (d.str_ETAT = ?8 OR (d.str_ETAT = ?9 AND d.int_QTE_DEPLACEE > 0))").setParameter(1, familleId)
                .setParameter(2, TSuggestionReserve.ORIGINE_AUTOMATIQUE).setParameter(3, categorie)
                .setParameter(4, TSuggestionReserve.STATUT_A_TRAITER)
                .setParameter(5, TSuggestionReserve.STATUT_EN_COURS).setParameter(6, empl)
                .setParameter(7, s == null ? "" : s.getLgSUGGESTIONRESERVEID())
                .setParameter(8, TSuggestionReserveDetail.ETAT_MODIFIEE)
                .setParameter(9, TSuggestionReserveDetail.ETAT_PROPOSEE).getSingleResult();
        if (engagees != null && engagees.intValue() > 0) {
            LOG.log(Level.INFO, "suggestion du bon {0}: produit={1} laisse dans sa suggestion (ligne engagee)",
                    new Object[] { bon.numero, familleId });
            return;
        }
        if (s == null) {
            s = ouvrirSuggestionAuto(user, categorie);
            s.setStrCOMMENTAIRE(TSuggestionReserve.COMMENTAIRE_BON + bon.numero);
            s.setLgBONLIVRAISONID(bon.bonId);
            bon.parCategorie.put(categorie, s);
        }
        int reprises = em.createNativeQuery("UPDATE t_suggestion_reserve_detail d JOIN t_suggestion_reserve s"
                + " ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID SET d.str_ETAT = ?1, d.str_MOTIF_LIGNE = ?2,"
                + " d.dt_UPDATED = NOW() WHERE d.lg_FAMILLE_ID = ?3 AND d.str_ETAT = ?4 AND d.int_QTE_DEPLACEE = 0"
                + " AND s.str_ORIGINE = ?5 AND s.str_CATEGORIE = ?6 AND s.str_STATUT IN (?7, ?8) AND s.lg_EMPLACEMENT_ID = ?9"
                + " AND s.lg_SUGGESTION_RESERVE_ID <> ?10").setParameter(1, TSuggestionReserveDetail.ETAT_SUPPRIMEE)
                .setParameter(2, "Reprise dans la suggestion " + s.getStrREF() + " du BL " + bon.numero)
                .setParameter(3, familleId).setParameter(4, TSuggestionReserveDetail.ETAT_PROPOSEE)
                .setParameter(5, TSuggestionReserve.ORIGINE_AUTOMATIQUE).setParameter(6, categorie)
                .setParameter(7, TSuggestionReserve.STATUT_A_TRAITER)
                .setParameter(8, TSuggestionReserve.STATUT_EN_COURS).setParameter(9, empl)
                .setParameter(10, s.getLgSUGGESTIONRESERVEID()).executeUpdate();
        if (ajouterLigne(user, s, familleId, 0) != null) {
            LOG.log(Level.INFO, "suggestion du bon {0}: produit={1} rattache a {2} ({3}), {4} ligne(s) reprise(s)",
                    new Object[] { bon.numero, familleId, s.getStrREF(), categorie, reprises });
        }
    }

    @Override
    public org.json.JSONArray lignesOuvertesAuto(TUser user, java.util.Collection<String> familleIds,
            java.util.Collection<String> enTete) {
        // Plan du 08/11 (point 8) : seul le mouvement lie a l'entree s'affiche. Les suggestions des bons precedents
        // restent ouvertes tant qu'on ne les traite pas ; les lire faisait revenir un produit du bon une fois par
        // ancienne suggestion, meme quand cette entree ne declenchait rien pour lui. Une ligne par produit.
        org.json.JSONArray retenues = new org.json.JSONArray();
        if (enTete == null || enTete.isEmpty()) {
            return retenues;
        }
        org.json.JSONArray a = lignesOuvertesAuto(user, familleIds);
        java.util.Set<String> vus = new java.util.HashSet<>();
        for (int i = 0; i < a.length(); i++) {
            org.json.JSONObject l = a.getJSONObject(i);
            if (enTete.contains(l.optString("suggestionId")) && vus.add(l.optString("produitId"))) {
                retenues.put(l);
            }
        }
        return retenues;
    }

    @Override
    @SuppressWarnings("unchecked")
    public org.json.JSONArray lignesOuvertesAuto(TUser user, java.util.Collection<String> familleIds) {
        org.json.JSONArray a = new org.json.JSONArray();
        if (user == null || familleIds == null || familleIds.isEmpty()) {
            return a;
        }
        List<Object[]> r = em.createNativeQuery(
                "SELECT s.lg_SUGGESTION_RESERVE_ID, s.str_REF, s.str_CATEGORIE, f.int_CIP, f.str_NAME,"
                        + " d.int_STOCK_RAYON, d.int_STOCK_RESERVE, d.int_SEUIL_DECLENCHEUR, d.int_QTE_PROPOSEE, f.lg_FAMILLE_ID,"
                        + " s.str_COMMENTAIRE, f.int_SEUIL_RESERVE, f.int_SEUIL_MINI_RAYON"
                        + " FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID"
                        + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                        + " WHERE s.str_ORIGINE = ?1 AND s.str_STATUT IN (?2, ?3) AND s.lg_EMPLACEMENT_ID = ?4"
                        + " AND d.str_ETAT IN ('PROPOSEE', 'MODIFIEE') AND d.lg_FAMILLE_ID IN ?5 ORDER BY s.str_CATEGORIE, f.str_NAME")
                .setParameter(1, TSuggestionReserve.ORIGINE_AUTOMATIQUE)
                .setParameter(2, TSuggestionReserve.STATUT_A_TRAITER)
                .setParameter(3, TSuggestionReserve.STATUT_EN_COURS)
                .setParameter(4, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID())
                .setParameter(5, new ArrayList<>(familleIds)).getResultList();
        for (Object[] l : r) {
            a.put(new org.json.JSONObject().put("suggestionId", l[0]).put("ref", l[1]).put("categorie", l[2])
                    .put("cip", l[3]).put("nom", l[4]).put("stockRayon", l[5] == null ? 0 : ((Number) l[5]).intValue())
                    .put("stockReserve", l[6] == null ? 0 : ((Number) l[6]).intValue())
                    .put("seuil", l[7] == null ? 0 : ((Number) l[7]).intValue())
                    .put("quantite", l[8] == null ? 0 : ((Number) l[8]).intValue()).put("produitId", l[9])
                    .put("bon", numeroDuBon((String) l[10]))
                    /*
                     * plan du 10/11, point 2 : seuils de la fiche, vides s'ils ne sont pas renseignes (un seuil maxi a
                     * 0 n'est pas pris en compte par evaluer(), il est donc vide aussi)
                     */
                    .put("seuilMaxi",
                            l[11] == null || ((Number) l[11]).intValue() <= 0 ? ""
                                    : String.valueOf(((Number) l[11]).intValue()))
                    .put("seuilMini", l[12] == null ? "" : String.valueOf(((Number) l[12]).intValue())));
        }
        return a;
    }

    /** Numero du bon d'une suggestion creee par une entree en stock, sinon chaine vide. */
    static String numeroDuBon(String commentaire) {
        return commentaire != null && commentaire.startsWith(TSuggestionReserve.COMMENTAIRE_BON)
                ? commentaire.substring(TSuggestionReserve.COMMENTAIRE_BON.length()) : "";
    }

    private TSuggestionReserve suggestionAutoOuverte(TUser user, String categorie) {
        try {
            TypedQuery<TSuggestionReserve> q = em.createNamedQuery("TSuggestionReserve.findOuverteAuto",
                    TSuggestionReserve.class);
            q.setParameter("empl", user.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            q.setParameter("categorie", categorie);
            q.setParameter("origine", TSuggestionReserve.ORIGINE_AUTOMATIQUE);
            q.setParameter("limiteVerrou", new Date(System.currentTimeMillis() - VERROU_EXPIRATION_MS));
            q.setMaxResults(1);
            List<TSuggestionReserve> l = q.getResultList();
            return l.isEmpty() ? null : l.get(0);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "suggestionAutoOuverte", e);
            return null;
        }
    }

    /**
     * Plan du 20/12, point 1 : relue en verrou d'ecriture juste avant l'ajout, comme a l'ouverture pour traitement
     * (ouvrirPourTraitement prend le meme verrou) : une ouverture qui arrive pendant l'ajout attend sa fin et voit la
     * ligne ; un ajout qui arrive apres une ouverture voit le verrou de saisie et va ailleurs.
     */
    private boolean libreAuxAjouts(TSuggestionReserve s) {
        try {
            em.refresh(s, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "libreAuxAjouts " + s.getLgSUGGESTIONRESERVEID(), e);
            return false;
        }
        return saisieLibre(s.getStrSTATUT(), s.getLgUSERVERROUID() != null, s.getDtVERROU(),
                System.currentTimeMillis());
    }

    /**
     * Plan du 20/12, point 1 : une suggestion automatique recoit les produits tant qu'elle est A_TRAITER et que
     * personne n'est en train de la saisir (verrou absent ou perime, meme delai que partout ailleurs).
     */
    static boolean saisieLibre(String statut, boolean verrouPose, Date dtVerrou, long maintenant) {
        if (!TSuggestionReserve.STATUT_A_TRAITER.equals(statut)) {
            return false;
        }
        return !verrouPose || dtVerrou == null || maintenant - dtVerrou.getTime() > VERROU_EXPIRATION_MS;
    }

    /** Plan du 20/12, point 1 : utilisateur systeme existant (role SYSTEM_USER), createur des suggestions auto. */
    static final String ID_UTILISATEUR_SYSTEME = "00";
    static final String LIBELLE_UTILISATEUR_SYSTEME = "Système";

    /**
     * Createur d'une suggestion automatique : l'utilisateur systeme, pour qu'elle ne porte plus le nom de la caissiere
     * dont la vente l'a declenchee. Absent de la base (installation incomplete) : l'utilisateur de l'operation, comme
     * avant, pour ne jamais faire echouer la creation.
     */
    private TUser createurAuto(TUser user) {
        try {
            TUser systeme = em.find(TUser.class, ID_UTILISATEUR_SYSTEME);
            return systeme != null ? systeme : user;
        } catch (Exception e) {
            LOG.log(Level.WARNING, "utilisateur systeme introuvable", e);
            return user;
        }
    }

    private TSuggestionReserve ouvrirSuggestionAuto(TUser user, String categorie) {
        TSuggestionReserve s = new TSuggestionReserve(IdGenerator.getComplexId());
        s.setStrREF(genererReference(categorie));
        s.setStrCATEGORIE(categorie);
        s.setStrORIGINE(TSuggestionReserve.ORIGINE_AUTOMATIQUE);
        s.setStrSTATUT(TSuggestionReserve.STATUT_A_TRAITER);
        s.setStrCOMMENTAIRE("Generee automatiquement par les mouvements de stock");
        // plan du 20/12, point 1 : seul le createur change ; l'emplacement reste celui de l'operation (le compte
        // systeme est rattache a l'emplacement 1, une officine a plusieurs emplacements doit garder le bon)
        s.setLgEMPLACEMENTID(user.getLgEMPLACEMENTID());
        s.setLgUSERCREATEURID(createurAuto(user));
        s.setDtCREATED(new Date());
        s.setDtUPDATED(s.getDtCREATED());
        s.setMotif(motifParDefaut(categorie));
        em.persist(s);
        LOG.log(Level.INFO, "suggestion auto ouverte {0} ({1})", new Object[] { s.getStrREF(), categorie });
        return s;
    }

    /** Premier motif actif du sens concerne : avec le referentiel livre, le motif journalier. */
    private MotifSuggestionReserve motifParDefaut(String categorie) {
        try {
            TypedQuery<MotifSuggestionReserve> q = em
                    .createQuery("SELECT m FROM MotifSuggestionReserve m WHERE m.actif = true AND m.categorie = :cat"
                            + " ORDER BY m.id ASC", MotifSuggestionReserve.class);
            q.setParameter("cat", categorie);
            q.setMaxResults(1);
            List<MotifSuggestionReserve> l = q.getResultList();
            return l.isEmpty() ? null : l.get(0);
        } catch (Exception e) {
            return null;
        }
    }

    private void markRollback() {
        try {
            sessionContext.setRollbackOnly();
        } catch (Exception ignore) {
            LOG.log(Level.FINE, "markRollback: pas de transaction active");
        }
    }

    // ------------------------------------------------------------------- JSON

    private JSONObject enteteJson(TSuggestionReserve s) {
        return new JSONObject().put("lg_SUGGESTION_RESERVE_ID", s.getLgSUGGESTIONRESERVEID())
                .put("str_REF", texte(s.getStrREF())).put("str_CATEGORIE", texte(s.getStrCATEGORIE()))
                .put("str_ORIGINE", texte(s.getStrORIGINE())).put("str_STATUT", texte(s.getStrSTATUT()))
                .put("str_COMMENTAIRE", texte(s.getStrCOMMENTAIRE()))
                .put("motif_id", s.getMotif() != null ? s.getMotif().getId() : JSONObject.NULL)
                .put("motif_libelle", s.getMotif() != null ? s.getMotif().getLibelle() : "")
                .put("str_USER_CREATEUR", nomUtilisateur(s.getLgUSERCREATEURID()))
                .put("str_USER_TRAITANT", nomUtilisateur(s.getLgUSERTRAITANTID()))
                .put("str_USER_CLOTURE", nomUtilisateur(s.getLgUSERCLOTUREID()))
                .put("dt_CREATED", dateTexte(s.getDtCREATED())).put("dt_UPDATED", dateTexte(s.getDtUPDATED()))
                .put("dt_TRAITEE", dateTexte(s.getDtTRAITEE())).put("dt_CLOTURE", dateTexte(s.getDtCLOTURE()))
                .put("str_USER_CONTROLE", nomUtilisateur(s.getLgUSERCONTROLEID()))
                .put("dt_CONTROLE", dateTexte(s.getDtCONTROLE()))
                .put("str_OBSERVATION_CONTROLE", texte(s.getStrOBSERVATIONCONTROLE()))
                .put("bl_CONTROLEE", s.getDtCONTROLE() != null);
    }

    private JSONObject ligneJson(TUser user, TSuggestionReserveDetail d) {
        return ligneJson(user, d, null);
    }

    /** Retour du 03/11 : stock actuel de tous les produits de la suggestion, en deux requetes. */
    private java.util.Map<String, JSONObject> actuels(TUser user, TSuggestionReserve s,
            List<TSuggestionReserveDetail> details) {
        if (user == null || s == null) {
            return java.util.Collections.emptyMap();
        }
        List<TFamille> familles = new ArrayList<>();
        for (TSuggestionReserveDetail d : details) {
            if (d.getLgFAMILLEID() != null) {
                familles.add(d.getLgFAMILLEID());
            }
        }
        return reserveService.propositions(user, familles, s.getStrCATEGORIE());
    }

    /** {@code actuels} : propositions deja calculees par produit ({@code null} : calcul de la seule ligne). */
    private JSONObject ligneJson(TUser user, TSuggestionReserveDetail d, java.util.Map<String, JSONObject> actuels) {
        TFamille f = d.getLgFAMILLEID();
        JSONObject json = new JSONObject();
        json.put("lg_SUGGESTION_RESERVE_DETAIL_ID", d.getLgSUGGESTIONRESERVEDETAILID());
        json.put("lg_FAMILLE_ID", f != null ? f.getLgFAMILLEID() : "");
        json.put("int_CIP", f != null ? texte(f.getIntCIP()) : "");
        json.put("str_NAME", f != null ? texte(f.getStrNAME()) : "");
        /* demande 74 (29/11) : zone du rayon et emplacement de la reserve, comme GET v1/reserve/articles */
        json.put("lg_ZONE_GEO_ID", f != null ? ReserveServiceImpl.zoneLibelle(f) : "");
        json.put(ReserveServiceImpl.CODE_GEO_RESERVE,
                f != null ? ReserveServiceImpl.codeGeoReserve(f.getStrCODEGEOARTICLERESERVE()) : "");
        json.put("int_QTE_PROPOSEE", nz(d.getIntQTEPROPOSEE()));
        json.put("int_QTE_RETENUE", d.getIntQTERETENUE() != null ? d.getIntQTERETENUE() : JSONObject.NULL);
        json.put("int_QTE_DEPLACEE", nz(d.getIntQTEDEPLACEE()));
        // Explication figee a la creation (§4)
        json.put("int_STOCK_RAYON", nz(d.getIntSTOCKRAYON()));
        json.put("int_STOCK_RESERVE", nz(d.getIntSTOCKRESERVE()));
        json.put("int_SEUIL_DECLENCHEUR",
                d.getIntSEUILDECLENCHEUR() != null ? d.getIntSEUILDECLENCHEUR() : JSONObject.NULL);
        json.put("int_CIBLE", nz(d.getIntCIBLE()));
        json.put("int_DISPONIBLE", nz(d.getIntDISPONIBLE()));
        json.put("str_FORMULE", texte(d.getStrFORMULE()));
        json.put("str_ETAT", texte(d.getStrETAT()));
        json.put("str_CODE_ECHEC", texte(d.getStrCODEECHEC()));
        json.put("str_MOTIF_LIGNE", texte(d.getStrMOTIFLIGNE()));
        json.put("lg_MOUVEMENT_ID", texte(d.getLgMOUVEMENTID()));

        // Stock ACTUEL a cote du stock constate a la creation : l'utilisateur voit si la proposition a vieilli.
        if (f != null && user != null) {
            JSONObject actuel = actuels != null ? actuels.get(f.getLgFAMILLEID()) : reserveService.proposition(user,
                    f.getLgFAMILLEID(), d.getLgSUGGESTIONRESERVEID().getStrCATEGORIE());
            if (actuel != null) {
                json.put("int_STOCK_RAYON_ACTUEL", actuel.optInt("int_STOCK_RAYON", 0));
                json.put("int_STOCK_RESERVE_ACTUEL", actuel.optInt("int_STOCK_RESERVE", 0));
                json.put("int_PROPOSITION_ACTUELLE", actuel.optInt("int_PROPOSITION", 0));
            }
        }
        /*
         * Plan du 15/12, point 8 : declencheur en clair, « a la creation » (valeurs figees de la ligne) puis «
         * maintenant » (stock actuel) ; texte court pour la cellule, phrase entiere pour l'infobulle. Calcul et
         * quantites inchanges : str_FORMULE reste la trace figee (export, impression).
         */
        String[] declencheur = ExplicationSuggestionReserve.declencheur(
                d.getLgSUGGESTIONRESERVEID() != null ? d.getLgSUGGESTIONRESERVEID().getStrCATEGORIE() : null,
                nz(d.getIntSTOCKRAYON()), nz(d.getIntSTOCKRESERVE()), nz(d.getIntCIBLE()), nz(d.getIntQTEPROPOSEE()),
                d.getDtCREATED(), json.has("int_STOCK_RAYON_ACTUEL") ? json.getInt("int_STOCK_RAYON_ACTUEL") : null,
                json.has("int_STOCK_RESERVE_ACTUEL") ? json.getInt("int_STOCK_RESERVE_ACTUEL") : null);
        json.put("str_DECLENCHEUR_COURT", declencheur[0]).put("str_DECLENCHEUR", declencheur[1]);
        return json;
    }

    // ------------------------------------------------------------------ OUTILS

    private static String normaliserCategorie(String categorie) {
        return TSuggestionReserve.CATEGORIE_RESERVE.equalsIgnoreCase(categorie) ? TSuggestionReserve.CATEGORIE_RESERVE
                : TSuggestionReserve.CATEGORIE_RAYON;
    }

    /**
     * Plan du 10/11, point 3 : reference courte, le prefixe du sens suivi de 5 caracteres (« SR-RAY-7KQ2M »), au lieu
     * de la date et l'heure (« SR-RAY-261110-142233 »), trop longue pour les ecrans. Les caracteres qui se confondent a
     * la lecture (0/O, 1/I/L) sont exclus. Unique : une reference deja prise est tiree de nouveau. Les anciennes
     * references ne changent pas.
     */
    private String genererReference(String categorie) {
        String prefixe = TSuggestionReserve.CATEGORIE_RESERVE.equals(categorie) ? "SR-RES-" : "SR-RAY-";
        String ref = referenceCourte(prefixe, ALEA_REFERENCE);
        for (int i = 0; i < 50 && referenceExiste(ref); i++) {
            ref = referenceCourte(prefixe, ALEA_REFERENCE);
        }
        return ref;
    }

    static final String CARACTERES_REFERENCE = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    private static final java.security.SecureRandom ALEA_REFERENCE = new java.security.SecureRandom();

    static String referenceCourte(String prefixe, java.util.Random alea) {
        StringBuilder sb = new StringBuilder(prefixe);
        for (int i = 0; i < 5; i++) {
            sb.append(CARACTERES_REFERENCE.charAt(alea.nextInt(CARACTERES_REFERENCE.length())));
        }
        return sb.toString();
    }

    private boolean referenceExiste(String ref) {
        try {
            return em.createQuery("SELECT COUNT(s) FROM TSuggestionReserve s WHERE s.strREF = :ref", Long.class)
                    .setParameter("ref", ref).getSingleResult() > 0;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "referenceExiste", e);
            return false;
        }
    }

    private static Date debutDeJournee(String iso) {
        Date d = parseDate(iso);
        return d != null ? d : new Date(0L);
    }

    private static Date finDeJournee(String iso) {
        Date d = parseDate(iso);
        return d != null ? new Date(d.getTime() + 86399999L) : new Date(Long.MAX_VALUE);
    }

    private static Date parseDate(String iso) {
        try {
            return new SimpleDateFormat("yyyy-MM-dd").parse(iso.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private static String dateTexte(Date d) {
        return d == null ? "" : new SimpleDateFormat("dd/MM/yyyy HH:mm").format(d);
    }

    static String nomUtilisateur(TUser u) {
        if (u == null) {
            return "";
        }
        // plan du 20/12, point 1 : le compte systeme (« admin@02 » en base) se lit « Système »
        if (ID_UTILISATEUR_SYSTEME.equals(u.getLgUSERID())) {
            return LIBELLE_UTILISATEUR_SYSTEME;
        }
        String nom = (u.getStrFIRSTNAME() == null ? "" : u.getStrFIRSTNAME()) + " "
                + (u.getStrLASTNAME() == null ? "" : u.getStrLASTNAME());
        return nom.trim().isEmpty() ? texte(u.getStrLOGIN()) : nom.trim();
    }

    private static String texte(String s) {
        return s == null ? "" : s;
    }

    private static int nz(Integer i) {
        return i == null ? 0 : i;
    }

    private static boolean notBlank(String s) {
        return s != null && !s.trim().isEmpty();
    }

    private static JSONObject echec(String message) {
        return new JSONObject().put("success", false).put("message", message);
    }
}
