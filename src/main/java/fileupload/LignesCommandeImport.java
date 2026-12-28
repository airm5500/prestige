package fileupload;

import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TFamilleGrossiste_;
import dal.TFamille_;
import dal.TGrossiste;
import dal.TOrder;
import dal.TOrderDetail;
import dal.TParameters;
import dal.TUser;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Date;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.persistence.EntityManager;
import javax.persistence.NoResultException;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import org.apache.commons.lang.RandomStringUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.correspondance.TraceImportGrossiste;
import util.Constant;
import util.DateConverter;
import util.DateUtil;

/**
 * Demande du 01/12 (import de BL en masse) : creation d'une commande importee et de ses lignes, sortie telle quelle de
 * la servlet {@link FileFormaManager} pour etre partagee avec l'import en masse ({@code ImportBlMasseService}) sans
 * etre recopiee. Aucune regle n'a change. L'appelant gere la transaction.
 */
public class LignesCommandeImport {

    private static final Logger LOG = Logger.getLogger(LignesCommandeImport.class.getName());
    private final EntityManager em;

    public LignesCommandeImport(EntityManager em) {
        this.em = em;
    }

    public String buildCommandeRef(LocalDate myDate) throws JSONException {
        DateTimeFormatter dateTimeFormatter = DateTimeFormatter.ofPattern("yyyy/MM/dd");
        // demande du 09/12 : compteur verrouille jusqu'a la fin de la transaction (deux postes, deux numeros)
        TParameters oParameters = util.CompteurCommande.verrouiller(em);
        TParameters orderNumberParam = em.find(TParameters.class, "KEY_SIZE_ORDER_NUMBER");
        String stringDate = DateUtil.convertToString(myDate, dateTimeFormatter);
        String jsondata = oParameters.getStrVALUE();
        int intLastCode = 0;
        intLastCode = intLastCode + 1;

        try {
            JSONArray jsonArray = new JSONArray(jsondata);
            JSONObject jsonObject = jsonArray.getJSONObject(0);
            String strlastdate = jsonObject.getString("str_last_date");
            intLastCode = Integer.parseInt(jsonObject.getString("int_last_code"));
            LocalDate dtLastDate = DateUtil.convertStringToLocalDate(strlastdate, dateTimeFormatter);

            String strLasd = dtLastDate.format(dateTimeFormatter);
            String strActd = stringDate;

            if (!strLasd.equals(strActd)) {
                intLastCode = 0;
            }

        } catch (Exception e) {
            LOG.log(Level.INFO, null, e);
        }

        // KEY_SIZE_ORDER_NUMBER
        LocalDate now = LocalDate.now();

        // demande du 09/12 : getMonthValue va deja de 1 a 12 ; + 1 donnait le mois suivant (9132026 le 09/12)
        int mois = now.getMonthValue();
        int jour = now.getDayOfMonth();
        String moisTostring = "";

        int intsize = ((intLastCode + 1) + "").length();
        int intsizeTobuild = Integer.parseInt(orderNumberParam.getStrVALUE());
        String strLastCode = "";
        for (int i = 0; i < (intsizeTobuild - intsize); i++) {
            strLastCode = strLastCode + "0";
        }

        strLastCode = strLastCode + (intLastCode + 1) + "";

        if (mois < 10) {
            moisTostring = "0" + mois;
        } else {
            moisTostring = String.valueOf(mois);
        }
        String strCode = jour + "" + moisTostring + "" + myDate.getYear() + "_" + strLastCode;
        JSONObject json = new JSONObject();
        JSONArray arrayObj = new JSONArray();
        json.put("int_last_code", strLastCode);
        json.put("str_last_date", myDate.format(dateTimeFormatter));
        arrayObj.put(json);
        String jsonData = arrayObj.toString();

        oParameters.setStrVALUE(jsonData);
        em.merge(oParameters);

        return strCode;
    }

    public TOrder createOrder(TGrossiste grossiste, TUser user) {
        return createOrder(grossiste, user, true);
    }

    /**
     * @param numeroter
     *            faux : pas de numero ni d'ecriture du compteur ici (import de fichier, numero tire a la validation)
     */
    public TOrder createOrder(TGrossiste grossiste, TUser user, boolean numeroter) {
        TOrder order = new TOrder();
        order.setLgORDERID(RandomStringUtils.randomAlphanumeric(20));
        order.setLgUSERID(user);
        try {

            if (grossiste != null) {
                order.setLgGROSSISTEID(grossiste);
                if (numeroter) {
                    order.setStrREFORDER(this.buildCommandeRef(LocalDate.now()));
                }
            }
        } catch (Exception e) {
            LOG.log(Level.INFO, null, e);
        }
        order.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        order.setDtCREATED(new Date());
        order.setDtUPDATED(order.getDtCREATED());
        order.setDirectImport(Boolean.TRUE);
        em.persist(order);

        return order;
    }

    public TOrderDetail findFamilleInTOrderDetail(String lgOrderId, String lgFAMILLEID) {
        TOrderDetail oTOrderDetail = null;
        try {

            Query qry = em.createQuery(
                    "SELECT t FROM TOrderDetail t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgORDERID.lgORDERID = ?2 ")
                    .setParameter(1, lgFAMILLEID).setParameter(2, lgOrderId);
            /*
             * mesure du 02/12 : une seule lecture (la requete etait jouee deux fois) ; plusieurs lignes : erreur comme
             * avant
             */
            List<?> l = qry.getResultList();
            if (l.size() > 1) {
                throw new javax.persistence.NonUniqueResultException();
            }
            if (!l.isEmpty()) {
                oTOrderDetail = (TOrderDetail) l.get(0);
            }
        } catch (Exception e) {
            LOG.log(Level.INFO, null, e);
        }
        return oTOrderDetail;
    }

    public int createOrderDetailViaCsv(TOrder order, String codeCip, int qty, int intPafDetail, int pu, int ug,
            String numeroLot, String datePeremption) {
        return createOrderDetailViaCsv(order, codeCip, qty, intPafDetail, pu, ug, numeroLot, datePeremption, null);
    }

    /**
     * Correspondance grossistes (lot 2) : chaque ligne lue, reconnue ou non, garde son code et sa designation chez le
     * grossiste (ligne_import_grossiste), dans la meme transaction que la ligne de commande.
     */
    /**
     * Correspondance grossistes : la fiche VALIDEE par l'officine pour ce code chez le grossiste de la commande prime
     * sur la recherche par code (CIP, EAN ou code article en debut de chaine). Null sans validation.
     */
    private TFamille familleValidee(TOrder order, String code) {
        if (order.getLgGROSSISTEID() == null || code == null) {
            return null;
        }
        try {
            String id = TraceImportGrossiste.familleValidee(em, order.getLgGROSSISTEID().getLgGROSSISTEID(), code);
            return id == null ? null : em.find(TFamille.class, id);
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "import de commande : correspondances validees illisibles", e);
            return null;
        }
    }

    private void tracerLigne(TOrder order, String code, String designation, TFamille famille, TOrderDetail detail,
            int qty, Integer prixAchat) {
        TraceImportGrossiste.tracer(em, order.getLgORDERID(),
                order.getLgGROSSISTEID() == null ? null : order.getLgGROSSISTEID().getLgGROSSISTEID(), code,
                designation, famille == null ? null : famille.getLgFAMILLEID(),
                detail == null ? null : detail.getLgORDERDETAILID(), qty, prixAchat, tauxTva);
        /* demande du 16/12 (suivi, point 2) : la ligne non reconnue est designee par sa trace dans la reconciliation */
        DERNIERE_TRACE.set(famille != null ? null : ((Number) em.createNativeQuery("SELECT LAST_INSERT_ID()")
                .setFlushMode(javax.persistence.FlushModeType.COMMIT).getSingleResult()).longValue());
    }

    /**
     * Demande du 16/12 (suivi, point 2) : identifiant de la trace d'import de la derniere ligne NON reconnue traitee
     * dans ce fil, ou null (ligne reconnue). Lu juste apres l'appel d'import de la ligne, pour la reconciliation.
     */
    private static final ThreadLocal<Long> DERNIERE_TRACE = new ThreadLocal<>();

    public static Long derniereTrace() {
        return DERNIERE_TRACE.get();
    }

    /**
     * Plan du 15/12, point 6 (BL Copharmed) : code a utiliser pour la ligne. Le code principal s'il est reconnu (lien
     * grossiste ou correspondance validee chez le grossiste) ; sinon le premier code alternatif reconnu ; sinon le code
     * principal (la ligne part alors dans les produits non reconnus, avec le code du fichier).
     */
    public String codeReconnu(TOrder order, String principal, List<String> alternatifs) {
        return codeReconnu(
                order == null || order.getLgGROSSISTEID() == null ? null : order.getLgGROSSISTEID().getLgGROSSISTEID(),
                principal, alternatifs);
    }

    /** Meme choix, pour l'analyse d'un fichier (import en masse) : le grossiste seul, sans commande. */
    public String codeReconnu(String grossisteId, String principal, List<String> alternatifs) {
        if (principal == null || alternatifs == null || alternatifs.isEmpty() || estReconnu(grossisteId, principal)) {
            return principal;
        }
        for (String a : alternatifs) {
            if (alternatifSur(grossisteId, a)) {
                return a;
            }
        }
        return principal;
    }

    /**
     * Contre-verification de Codex : la recherche par code se fait en debut de chaine (CIP, EAN, code article) ; un
     * code alternatif n'est retenu que s'il designe UNE seule fiche (ou une correspondance validee chez ce grossiste),
     * jamais le premier produit venu dont l'EAN commence pareil.
     */
    private boolean alternatifSur(String grossisteId, String code) {
        try {
            if (grossisteId != null && TraceImportGrossiste.familleValidee(em, grossisteId, code) != null) {
                return true;
            }
            String motif = code + "%";
            Number n = (Number) em.createNativeQuery(FICHES_DU_CODE).setParameter(1, motif).setParameter(2, motif)
                    .setParameter(3, motif).setFlushMode(javax.persistence.FlushModeType.COMMIT).getSingleResult();
            return n != null && n.intValue() == 1;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "import de commande : code alternatif non verifie", e);
            return false;
        }
    }

    /** Nombre de fiches que la recherche par code ({@link #CHOIX_LIEN}) pourrait retenir. */
    static final String FICHES_DU_CODE = "SELECT COUNT(DISTINCT x.f) FROM ("
            + "SELECT f.lg_FAMILLE_ID f FROM t_famille f JOIN t_famille_grossiste fg"
            + " ON fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID WHERE f.int_CIP LIKE ?1 AND f.bool_DECONDITIONNE = 0"
            + " AND fg.str_STATUT = 'enable' AND f.str_STATUT = 'enable'"
            + " UNION SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_grossiste fg"
            + " ON fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID WHERE f.int_EAN13 LIKE ?2 AND f.bool_DECONDITIONNE = 0"
            + " AND fg.str_STATUT = 'enable' AND f.str_STATUT = 'enable'"
            + " UNION SELECT f.lg_FAMILLE_ID FROM t_famille_grossiste fg JOIN t_famille f"
            + " ON f.lg_FAMILLE_ID = fg.lg_FAMILLE_ID WHERE fg.str_CODE_ARTICLE LIKE ?3 AND f.bool_DECONDITIONNE = 0"
            + " AND fg.str_STATUT = 'enable' AND f.str_STATUT = 'enable') x";

    public int createOrderDetailViaCsv(TOrder order, String codeCip, int qty, int intPafDetail, int pu, int ug,
            String numeroLot, String datePeremption, String designation) {
        return createOrderDetailViaCsv(order, codeCip, qty, intPafDetail, pu, ug, numeroLot, datePeremption,
                designation, codeCip);
    }

    /**
     * Plan du 15/12, point 6 (contre-verification de Codex) : {@code codeFichier} est le code de la ligne tel que le
     * grossiste l'a ecrit (CIP de la colonne E chez Copharmed), garde dans la trace de correspondance meme quand la
     * fiche a ete retrouvee par un code alternatif ({@code codeCip}).
     */
    public int createOrderDetailViaCsv(TOrder order, String codeCip, int qty, int intPafDetail, int pu, int ug,
            String numeroLot, String datePeremption, String designation, String codeFichier) {
        return createOrderDetailViaCsv(order, codeCip, qty, intPafDetail, pu, ug, numeroLot, datePeremption,
                designation, codeFichier, java.util.Collections.emptyList());
    }

    /** Taux de TVA de la ligne en cours, garde dans sa trace ; null si le fichier ne le donne pas. */
    private Integer tauxTva;

    /** Demande du 28/12 : taux de TVA lu sur la ligne, a donner avant chaque creation de ligne. */
    public LignesCommandeImport taux(String brut, int quantite, Integer prixAchat) {
        tauxTva = TauxTvaBl.aGarder(brut, quantite, prixAchat);
        return this;
    }

    /** Derniere ligne refusee pour codes contradictoires (voir {@link #aVerifier()}), null sinon. */
    private JSONObject aVerifier;

    /**
     * Demande du 16/12 : apres un appel qui a rendu 0, la ligne « a verifier » (message et produits entre lesquels
     * choisir) si ses codes se contredisaient ; null si elle etait simplement inconnue.
     */
    public JSONObject aVerifier() {
        return aVerifier;
    }

    /** Fiches actives (non deconditionnees) qui portent exactement ce code : CIP, EAN13 ou code chez un grossiste. */
    static final String FICHES_PORTANT_CODE = "SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.int_CIP = ?1"
            + " AND f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0"
            + " UNION SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.int_EAN13 = ?1"
            + " AND f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0"
            + " UNION SELECT f.lg_FAMILLE_ID FROM t_famille_grossiste fg JOIN t_famille f"
            + " ON f.lg_FAMILLE_ID = fg.lg_FAMILLE_ID WHERE fg.str_CODE_ARTICLE = ?1 AND fg.str_STATUT = 'enable'"
            + " AND f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0";

    private java.util.Set<String> fichesDuCode(String code) {
        @SuppressWarnings("unchecked")
        List<Object> l = em.createNativeQuery(FICHES_PORTANT_CODE).setParameter(1, code)
                .setFlushMode(javax.persistence.FlushModeType.COMMIT).getResultList();
        java.util.Set<String> s = new java.util.TreeSet<>();
        l.forEach(x -> s.add((String) x));
        return s;
    }

    /**
     * Demande du 16/12 : produits entre lesquels choisir si les autres codes de la ligne designent un autre produit que
     * le code principal (liste vide sinon). Une erreur de lecture ne bloque pas l'import : la ligne reste comme avant.
     */
    private List<String> candidatsContradictoires(String principale, List<String> autresCodes) {
        if (autresCodes == null || autresCodes.isEmpty()) {
            return java.util.Collections.emptyList();
        }
        try {
            java.util.Map<String, java.util.Set<String>> parCode = new java.util.LinkedHashMap<>();
            for (String c : autresCodes) {
                parCode.put(c, fichesDuCode(c));
            }
            return CodesContradictoires.candidats(principale, parCode);
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "import de commande : autres codes de la ligne illisibles", e);
            return java.util.Collections.emptyList();
        }
    }

    /**
     * Contre-verification Codex du 16/12 (point 4) : vrai si la creation rendra cette ligne « a verifier » (meme
     * recherche que {@link #createOrderDetailViaCsv} : produit du code principal, correspondance validee qui tranche,
     * puis autres codes). Pour l'analyse de l'import en masse.
     */
    public boolean enConflit(String grossisteId, String code, List<String> autresCodes) {
        if (code == null || autresCodes == null || autresCodes.isEmpty()) {
            return false;
        }
        if (grossisteId != null && TraceImportGrossiste.familleValidee(em, grossisteId, code) != null) {
            return false;
        }
        TFamilleGrossiste lien = getTFamilleGrossiste(code.trim());
        return lien != null && lien.getLgFAMILLEID() != null
                && !candidatsContradictoires(lien.getLgFAMILLEID().getLgFAMILLEID(), autresCodes).isEmpty();
    }

    private JSONObject ligneAVerifier(List<String> candidats) {
        JSONArray produits = new JSONArray();
        StringBuilder noms = new StringBuilder();
        for (String id : candidats) {
            TFamille f = em.find(TFamille.class, id);
            if (f != null) {
                produits.put(new JSONObject().put("id", id).put("nom", f.getStrNAME() == null ? "" : f.getStrNAME())
                        .put("cip", f.getIntCIP() == null ? "" : f.getIntCIP()));
                noms.append(noms.length() == 0 ? "" : " / ").append(f.getStrNAME());
            }
        }
        return new JSONObject().put("motif", "CODES_EN_CONFLIT")
                .put("message", "Les codes de cette ligne désignent des produits différents (" + noms
                        + ") : choisissez le bon produit.")
                .put("candidats", produits);
    }

    /**
     * @param autresCodes
     *            autres codes du produit lus sur la meme ligne (fichier Laborex, colonnes M a Q) ; demande du 16/12 :
     *            s'ils designent un autre produit que le code principal, la ligne n'entre pas dans la commande, elle
     *            est « a verifier » ({@link #aVerifier()}) et proposee dans l'ecran « Correspondance grossistes »
     */
    public int createOrderDetailViaCsv(TOrder order, String codeCip, int qty, int intPafDetail, int pu, int ug,
            String numeroLot, String datePeremption, String designation, String codeFichier, List<String> autresCodes) {
        aVerifier = null;
        DERNIERE_TRACE.remove();

        TOrderDetail oTOrderDetail;
        TFamille oTFamille = null;
        TFamilleGrossiste oTFamilleGrossiste = null;
        try {
            try {
                oTFamilleGrossiste = getTFamilleGrossiste(codeCip.trim());
                if (oTFamilleGrossiste != null) {
                    oTFamille = oTFamilleGrossiste.getLgFAMILLEID();
                }
            } catch (Exception e) {

            }
            TFamille validee = familleValidee(order, codeCip);
            if (validee != null
                    && (oTFamille == null || !validee.getLgFAMILLEID().equals(oTFamille.getLgFAMILLEID()))) {
                oTFamille = validee;
                oTFamilleGrossiste = null; // prix public : celui de la fiche validee
            }
            /*
             * demande du 16/12 (NATUREX / PELADOL EXTRA) : une correspondance validee par l'officine tranche ; sinon,
             * des autres codes qui designent un autre produit rendent la ligne « a verifier »
             */
            if (oTFamille != null && validee == null) {
                List<String> candidats = candidatsContradictoires(oTFamille.getLgFAMILLEID(), autresCodes);
                if (!candidats.isEmpty()) {
                    TraceImportGrossiste.signalerCodesContradictoires(em,
                            order.getLgGROSSISTEID() == null ? null : order.getLgGROSSISTEID().getLgGROSSISTEID(),
                            codeCip, designation, candidats);
                    long traceId = TraceImportGrossiste.tracerAVerifier(em, order.getLgORDERID(),
                            order.getLgGROSSISTEID() == null ? null : order.getLgGROSSISTEID().getLgGROSSISTEID(),
                            codeFichier, designation, qty, ug, intPafDetail, candidats, tauxTva);
                    aVerifier = ligneAVerifier(candidats).put("traceId", traceId);
                    DERNIERE_TRACE.set(traceId);
                    return 0;
                }
            }
            if (oTFamille != null) {
                oTOrderDetail = findFamilleInTOrderDetail(order.getLgORDERID(), oTFamille.getLgFAMILLEID());
                if (oTOrderDetail == null) {
                    /*
                     * Plan du 19/11, point 2 (CumulLigneImport) : une ligne d'UG lue avant toute ligne payee garde le
                     * prix d'achat de la fiche, jamais 0.
                     */
                    CumulLigneImport cumul = CumulLigneImport.premiere(qty, ug, intPafDetail, pu,
                            oTFamilleGrossiste != null && oTFamilleGrossiste.getIntPAF() != null
                                    ? oTFamilleGrossiste.getIntPAF()
                                    : java.util.Objects.requireNonNullElse(oTFamille.getIntPAF(), 0),
                            oTFamilleGrossiste != null ? oTFamilleGrossiste.getIntPRICE() : oTFamille.getIntPRICE());
                    oTOrderDetail = new TOrderDetail();
                    oTOrderDetail.setLgORDERDETAILID(RandomStringUtils.randomAlphanumeric(20));
                    oTOrderDetail.setLgORDERID(order);
                    oTOrderDetail.setLgFAMILLEID(oTFamille);
                    oTOrderDetail.setLgGROSSISTEID(order.getLgGROSSISTEID());
                    oTOrderDetail.setIntNUMBER(cumul.getQuantite());
                    oTOrderDetail.setIntQTEREPGROSSISTE(cumul.getQuantite());
                    oTOrderDetail.setIntQTEMANQUANT(0);
                    oTOrderDetail.setIntPRICE(cumul.getMontant());
                    oTOrderDetail.setIntPRICEDETAIL(cumul.getPrixVente());
                    oTOrderDetail.setIntPAFDETAIL(cumul.getPrixAchat());
                    oTOrderDetail.setPrixAchat(oTOrderDetail.getIntPAFDETAIL());
                    oTOrderDetail.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
                    oTOrderDetail.setDtCREATED(order.getDtCREATED());
                    oTOrderDetail.setUg(cumul.getUg());
                    oTOrderDetail.setDtUPDATED(oTOrderDetail.getDtCREATED());
                    addLot(oTOrderDetail, qty, ug, numeroLot, datePeremption);
                    em.persist(oTOrderDetail);
                } else {
                    /*
                     * Plan du 19/11, point 2 : une ligne d'UG ne remet plus le montant a 0 (NEULORA, NEUTROCOLD) et ses
                     * unites vont dans les UG ; les lignes payees s'additionnent.
                     */
                    CumulLigneImport cumul = CumulLigneImport
                            .existant(oTOrderDetail.getIntNUMBER(), oTOrderDetail.getUg(),
                                    java.util.Objects.requireNonNullElse(oTOrderDetail.getIntPAFDETAIL(), 0),
                                    java.util.Objects.requireNonNullElse(oTOrderDetail.getIntPRICEDETAIL(), 0),
                                    java.util.Objects.requireNonNullElse(oTOrderDetail.getIntPRICE(), 0))
                            .ajouter(qty, ug, intPafDetail, pu);
                    oTOrderDetail.setUg(cumul.getUg());
                    oTOrderDetail.setIntNUMBER(cumul.getQuantite());
                    oTOrderDetail.setIntQTEMANQUANT(0);
                    oTOrderDetail.setIntPRICE(cumul.getMontant());
                    oTOrderDetail.setIntPAFDETAIL(cumul.getPrixAchat());
                    oTOrderDetail.setPrixAchat(cumul.getPrixAchat());
                    oTOrderDetail.setIntPRICEDETAIL(cumul.getPrixVente());
                    oTOrderDetail.setIntQTEREPGROSSISTE(oTOrderDetail.getIntNUMBER());
                    addLot(oTOrderDetail, qty, ug, numeroLot, datePeremption);
                    em.merge(oTOrderDetail);

                }
                tracerLigne(order, codeFichier, designation, oTFamille, oTOrderDetail, qty > 0 ? qty : ug,
                        intPafDetail);
                return 1;

            } else {
                tracerLigne(order, codeFichier, designation, null, null, qty, intPafDetail);
                return 0;
            }
        } catch (Exception e) {

            LOG.log(Level.INFO, null, e);
            return 0;
        }
    }

    /* retour du 11/11 : un produit repete dans le fichier ne cree pas un second lot identique (LotsImport) */
    private void addLot(TOrderDetail orderDetail, int qty, int ug, String numeroLot, String datePeremption) {
        LotsImport.ajouter(orderDetail.getLots(), numeroLot, datePeremption, qty, ug);
    }

    /**
     * Lien grossiste retenu pour ce code, avec exactement les conditions de l'ancienne recherche (CIP, EAN ou code
     * article commencant par le code ; lien grossiste et fiche actifs ; fiche non deconditionnee), mais en trois
     * recherches qui suivent chacune un index : la requete en OR sur deux tables n'en suivait aucun et parcourait les
     * liens grossiste actifs (jusqu'a 75 ms par code, connu ou non ; demande du 01/12).
     * <p>
     * Parmi plusieurs liens (un produit est souvent rattache a plusieurs grossistes), on retient comme avant le premier
     * dans l'ordre de l'index des liens actifs, c'est-a-dire le plus petit lg_FAMILLE_GROSSISTE_ID.
     */
    static final String CHOIX_LIEN = "SELECT x.id FROM ("
            + "SELECT fg.lg_FAMILLE_GROSSISTE_ID id FROM t_famille f JOIN t_famille_grossiste fg"
            + " ON fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID WHERE f.int_CIP LIKE ?1 AND f.bool_DECONDITIONNE = 0"
            + " AND fg.str_STATUT = 'enable' AND f.str_STATUT = 'enable'"
            + " UNION SELECT fg.lg_FAMILLE_GROSSISTE_ID FROM t_famille f JOIN t_famille_grossiste fg"
            + " ON fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID WHERE f.int_EAN13 LIKE ?2 AND f.bool_DECONDITIONNE = 0"
            + " AND fg.str_STATUT = 'enable' AND f.str_STATUT = 'enable'"
            + " UNION SELECT fg.lg_FAMILLE_GROSSISTE_ID FROM t_famille_grossiste fg JOIN t_famille f"
            + " ON f.lg_FAMILLE_ID = fg.lg_FAMILLE_ID WHERE fg.str_CODE_ARTICLE LIKE ?3 AND f.bool_DECONDITIONNE = 0"
            + " AND fg.str_STATUT = 'enable' AND f.str_STATUT = 'enable') x ORDER BY x.id LIMIT 1";

    /** Identifiant du lien retenu, ou null ; une erreur de base remonte. */
    private String choixLien(String codeCip) {
        /*
         * troisieme contre-verification Codex du 16/12 : un code absent ou blanc donnait le motif « % » et retenait la
         * premiere fiche de la base, sans rapport avec la ligne ; il ne designe aucun produit (ligne hors commande,
         * comme « code produit absent » de l'import en masse)
         */
        if (codeCip == null || codeCip.trim().isEmpty()) {
            return null;
        }
        String motif = codeCip.trim() + "%";
        @SuppressWarnings("unchecked")
        /*
         * mesure du 02/12 : lecture des fiches seules, que l'import ne modifie pas ; sans vidage de la session avant la
         * requete (Hibernate vide toute la session avant une requete native : 3 vidages par ligne importee)
         */
        List<Object> ids = em.createNativeQuery(CHOIX_LIEN).setParameter(1, motif).setParameter(2, motif)
                .setParameter(3, motif).setFlushMode(javax.persistence.FlushModeType.COMMIT).getResultList();
        return ids.isEmpty() ? null : (String) ids.get(0);
    }

    public TFamilleGrossiste getTFamilleGrossiste(String codeCip) {
        if (codeCip != null) {
            try {
                String id = choixLien(codeCip);
                return id == null ? null : em.find(TFamilleGrossiste.class, id);
            } catch (RuntimeException e) {
                LOG.log(Level.WARNING, "import de commande : recherche indexee du code impossible, recherche complete",
                        e);
            }
        }
        return getTFamilleGrossisteComplet(codeCip);
    }

    /** Vrai si {@link #getTFamilleGrossiste} trouverait un lien, sans charger le lien ni ses relations. */
    private boolean lienExiste(String codeCip) {
        try {
            return choixLien(codeCip) != null;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "import de commande : recherche indexee du code impossible, recherche complete", e);
            return getTFamilleGrossisteComplet(codeCip) != null;
        }
    }

    /** Ancienne recherche (en OR, sans index), gardee en secours si la recherche indexee echoue. */
    private TFamilleGrossiste getTFamilleGrossisteComplet(String codeCip) {

        TFamilleGrossiste familleGrossiste = null;
        try {
            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<TFamilleGrossiste> cq = cb.createQuery(TFamilleGrossiste.class);
            Root<TFamilleGrossiste> root = cq.from(TFamilleGrossiste.class);
            Join<TFamilleGrossiste, TFamille> j = root.join("lgFAMILLEID", JoinType.INNER);
            Predicate criteria = cb.conjunction();
            codeCip = codeCip + "%";
            criteria = cb.and(criteria, cb.or(cb.like(j.get("intCIP"), codeCip), cb.like(j.get("intEAN13"), codeCip),
                    cb.like(root.get("strCODEARTICLE"), codeCip)));
            criteria = cb.and(criteria, cb.equal(j.get("boolDECONDITIONNE"), Short.valueOf("0")));
            criteria = cb.and(criteria, cb.equal(root.get(TFamilleGrossiste_.strSTATUT), "enable"));
            criteria = cb.and(criteria, cb.equal(j.get(TFamille_.strSTATUT), "enable"));
            cq.where(criteria);
            TypedQuery<TFamilleGrossiste> q = em.createQuery(cq);
            q.setFirstResult(0).setMaxResults(1);
            familleGrossiste = q.getSingleResult();

        } catch (Exception e) {
            LOG.info(e.getLocalizedMessage());
        }
        return familleGrossiste;
    }

    public int createTOrderDetailViaCsv(TOrder order, String codeCip, int qty, Integer prixAchat) {
        DERNIERE_TRACE.remove();
        TOrderDetail oTOrderDetail;
        TFamille oTFamille = null;
        TFamilleGrossiste oTFamilleGrossiste;
        /*
         * quatrieme contre-verification Codex du 16/12 : une ligne sans code (vide ou espaces) cherchait « % » sur la
         * fiche seule et ajoutait sa quantite a la premiere fiche de la base ; elle est hors commande, tracee
         */
        if (codeCip == null || codeCip.trim().isEmpty()) {
            tracerLigne(order, codeCip == null ? "" : codeCip, null, null, null, qty, prixAchat);
            return 0;
        }
        try {
            try {
                oTFamilleGrossiste = getTFamilleGrossiste(codeCip.trim());
                if (oTFamilleGrossiste != null) {
                    oTFamille = oTFamilleGrossiste.getLgFAMILLEID();
                }
            } catch (Exception e) {

            }
            if (oTFamille == null) {
                oTFamille = findByCodeCipOrEan(codeCip.trim());
            }
            TFamille validee = familleValidee(order, codeCip);
            if (validee != null) {
                oTFamille = validee;
            }
            if (oTFamille != null) {
                oTOrderDetail = findFamilleInTOrderDetail(order.getLgORDERID(), oTFamille.getLgFAMILLEID());
                if (oTOrderDetail == null) {
                    oTOrderDetail = new TOrderDetail();
                    oTOrderDetail.setLgORDERDETAILID(RandomStringUtils.randomAlphanumeric(20));
                    oTOrderDetail.setLgORDERID(order);
                    oTOrderDetail.setLgFAMILLEID(oTFamille);
                    oTOrderDetail.setLgGROSSISTEID(order.getLgGROSSISTEID());
                    oTOrderDetail.setIntNUMBER(qty);
                    oTOrderDetail.setIntQTEREPGROSSISTE(qty);
                    oTOrderDetail.setIntQTEMANQUANT(0);
                    oTOrderDetail.setIntPRICEDETAIL(oTFamille.getIntPRICE());
                    oTOrderDetail.setIntPAFDETAIL(prixAchat == null ? oTFamille.getIntPAF() : prixAchat);
                    oTOrderDetail.setPrixAchat(oTOrderDetail.getIntPAFDETAIL());
                    // oTOrderDetail.setPrixUnitaire(oTOrderDetail.getIntPRICEDETAIL());
                    oTOrderDetail.setIntPRICE(qty * oTOrderDetail.getIntPAFDETAIL());
                    oTOrderDetail.setStrSTATUT(DateConverter.STATUT_PROCESS);
                    oTOrderDetail.setDtCREATED(new Date());
                    oTOrderDetail.setDtUPDATED(oTOrderDetail.getDtCREATED());
                    oTOrderDetail.setUg(0);
                    em.persist(oTOrderDetail);
                } else {

                    oTOrderDetail.setIntNUMBER(oTOrderDetail.getIntNUMBER() + qty);
                    oTOrderDetail.setIntQTEMANQUANT(0);
                    oTOrderDetail.setIntPRICE(oTOrderDetail.getIntNUMBER() * oTOrderDetail.getIntPAFDETAIL());
                    oTOrderDetail.setIntQTEREPGROSSISTE(oTOrderDetail.getIntNUMBER());
                    oTOrderDetail.setDtUPDATED(new Date());
                    em.merge(oTOrderDetail);

                }
                tracerLigne(order, codeCip, null, oTFamille, oTOrderDetail, qty, prixAchat);
                return 1;

            } else {
                tracerLigne(order, codeCip, null, null, null, qty, prixAchat);
                return 0;
            }
        } catch (NoResultException e) {

            LOG.log(Level.INFO, null, e);
            return 0;
        }
    }

    private TFamille findByCodeCipOrEan(String codeCipOrCodeEan) {
        if (codeCipOrCodeEan == null || codeCipOrCodeEan.trim().isEmpty()) {
            return null; // jamais « % » : aucune fiche pour un code absent
        }
        try {
            TypedQuery<TFamille> query = em.createQuery(
                    "SELECT o FROM TFamille o WHERE o.intCIP LIKE ?1 OR o.intEAN13 LIKE ?1", TFamille.class);
            query.setParameter(1, codeCipOrCodeEan + "%");
            query.setMaxResults(1);
            return query.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Import de BL en masse, analyse sans ecriture : vrai si la ligne serait reconnue par
     * {@link #createOrderDetailViaCsv} (meme recherche : code chez un grossiste, puis correspondance validee).
     */
    public boolean estReconnu(String grossisteId, String code) {
        if (code == null) {
            return false;
        }
        if (lienExiste(code.trim())) {
            return true;
        }
        try {
            return grossisteId != null && TraceImportGrossiste.familleValidee(em, grossisteId, code) != null;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "import de commande : correspondances validees illisibles", e);
            return false;
        }
    }
}
