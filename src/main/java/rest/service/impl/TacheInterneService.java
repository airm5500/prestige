package rest.service.impl;

import dal.TFamille;
import dal.TUser;
import dal.enumeration.TypeLog;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;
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
import rest.service.LogService;
import rest.service.impl.taches.TachesInternes;

/**
 * Plan du 14/12, point 9 (decisions du 15/12) : taches internes creees par le systeme a la validation d'une vente, pour
 * les charges de commande (menu « Tâches en attente », icone de l'en-tete).
 * <p>
 * Le signalement se fait dans sa propre transaction et n'echoue jamais vers la vente : une vente n'est jamais bloquee
 * par une tache. Si la vente echoue apres coup, la tache reste en base mais n'est jamais montree (vente non close). Une
 * vente annulee montre ses taches « annulée », hors des taches en attente.
 */
@Stateless
public class TacheInterneService {

    private static final Logger LOG = Logger.getLogger(TacheInterneService.class.getName());
    public static final String PARAM_DELAI = "KEY_DELAI_TACHE_INTERNE_MIN";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private LogService logService;
    @EJB
    private ControleTvaBlService controleTvaBl;
    /** Soi-meme par le conteneur : la transaction propre de signaler() s'applique (appel interne sinon sans effet). */
    @javax.annotation.Resource
    private javax.ejb.SessionContext contexte;
    private TacheInterneService moi;

    @javax.annotation.PostConstruct
    void initialiser() {
        moi = contexte.getBusinessObject(TacheInterneService.class);
    }

    /** Signalement d'une ligne de vente, prepare dans la boucle de validation. */
    public static class Signal {
        public final String type;
        public final String produitId;
        public final String cip;
        public final String libelle;
        public final int quantite;
        public final String detail;
        public final Integer ancienPrix;
        public final Integer nouveauPrix;
        public final Integer stockAvant;

        public Signal(String type, TFamille produit, int quantite, String detail, Integer ancienPrix,
                Integer nouveauPrix, Integer stockAvant) {
            this.type = type;
            this.produitId = produit.getLgFAMILLEID();
            this.cip = produit.getIntCIP();
            this.libelle = produit.getStrNAME();
            this.quantite = quantite;
            this.detail = detail;
            this.ancienPrix = ancienPrix;
            this.nouveauPrix = nouveauPrix;
            this.stockAvant = stockAvant;
        }
    }

    /**
     * Appele apres la validation de la vente (MvtProduitServiceImpl.signalerApresValidation) : file d'attente du
     * serveur, la caisse n'attend pas. L'enregistrement se fait dans sa propre transaction (signaler).
     */
    @javax.ejb.Asynchronous
    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public void signalerPlusTard(String venteId, String venteRef, String auteurId, List<Signal> signaux) {
        try {
            moi.signaler(venteId, venteRef, auteurId, signaux);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Taches internes non enregistrees pour la vente " + venteId, e);
        }
    }

    /**
     * Enregistre les taches d'une vente validee. Transaction propre ; toute erreur est journalisee sans texte de vente
     * et n'atteint pas l'appelant. Une tache deja signalee (meme type, vente et produit) n'est pas doublee.
     */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void signaler(String venteId, String venteRef, String auteurId, List<Signal> signaux) {
        if (signaux == null || signaux.isEmpty() || venteId == null || auteurId == null) {
            return;
        }
        try {
            Timestamp maintenant = new Timestamp(System.currentTimeMillis());
            for (Signal s : signaux) {
                em.createNativeQuery(
                        "INSERT IGNORE INTO t_tache_interne (id, type, reference, produit_id, cip, libelle,"
                                + " quantite, detail, ancien_prix, nouveau_prix, stock_avant, vente_id, vente_ref, auteur_id,"
                                + " cree_le, statut) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)")
                        .setParameter(1, UUID.randomUUID().toString()).setParameter(2, s.type)
                        .setParameter(3, TachesInternes.reference(venteId, s.produitId)).setParameter(4, s.produitId)
                        .setParameter(5, s.cip).setParameter(6, tronquer(s.libelle, 250)).setParameter(7, s.quantite)
                        .setParameter(8, tronquer(s.detail, 250)).setParameter(9, s.ancienPrix)
                        .setParameter(10, s.nouveauPrix).setParameter(11, s.stockAvant).setParameter(12, venteId)
                        .setParameter(13, venteRef).setParameter(14, auteurId).setParameter(15, maintenant)
                        .setParameter(16, TachesInternes.EN_ATTENTE).executeUpdate();
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Taches internes non enregistrees pour la vente " + venteId, e);
        }
    }

    private static String tronquer(String s, int n) {
        return s == null || s.length() <= n ? s : s.substring(0, n);
    }

    public int delai() {
        List<?> r = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                .setParameter(1, PARAM_DELAI).getResultList();
        return TachesInternes.delai(r.isEmpty() || r.get(0) == null ? null : r.get(0).toString());
    }

    /** Expression SQL du statut montre (meme regle que TachesInternes.statutMontre). */
    private static final String STATUT_SQL = "CASE WHEN v.b_IS_CANCEL = 1 THEN 'ANNULEE' WHEN v.str_STATUT = 'is_Closed'"
            + " THEN t.statut ELSE NULL END";
    private static final String DEPUIS = " FROM t_tache_interne t JOIN t_preenregistrement v"
            + " ON v.lg_PREENREGISTREMENT_ID = t.vente_id ";

    /**
     * Liste filtree : statut (EN_ATTENTE, FAITE, ANNULEE, TOUTES), type facultatif, periode facultative (AAAA-MM-JJ).
     */
    public JSONObject liste(String statut, String type, String du, String au, String emplacementId) {
        return liste(statut, type, du, au, emplacementId, 2000);
    }

    /**
     * « maximum » : l'ecran, qui affiche par pages, les veut toutes (appaul : 2 032, les 32 plus anciennes cachees).
     */
    public JSONObject liste(String statut, String type, String du, String au, String emplacementId, int maximum) {
        String filtre = TachesInternes.filtreStatut(statut);
        if (TachesInternes.BL_TVA.equals(type)) {
            List<JSONObject> bons = tachesTva(filtre, du, au, emplacementId);
            return new JSONObject().put("success", true).put("data", new JSONArray(bons)).put("total", bons.size())
                    .put("delai", delai());
        }
        StringBuilder sql = new StringBuilder("SELECT * FROM (SELECT t.id, t.type, t.produit_id, t.cip, t.libelle,"
                + " t.quantite, t.detail, t.ancien_prix, t.nouveau_prix, t.stock_avant, t.vente_id, t.vente_ref,"
                + " t.auteur_id, TRIM(CONCAT(IFNULL(a.str_FIRST_NAME, ''), ' ', IFNULL(a.str_LAST_NAME, ''))),"
                + " t.cree_le, " + STATUT_SQL + " AS montre, TRIM(CONCAT(IFNULL(tr.str_FIRST_NAME, ''), ' ',"
                + " IFNULL(tr.str_LAST_NAME, ''))), t.traitee_le, t.report_prix, f.int_PRICE,"
                + " (SELECT s.int_NUMBER_AVAILABLE FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = t.produit_id"
                + " AND s.lg_EMPLACEMENT_ID = '1' LIMIT 1), " + STOCK_DETAIL_SQL + DEPUIS
                + " LEFT JOIN t_user a ON a.lg_USER_ID = t.auteur_id LEFT JOIN t_user tr ON tr.lg_USER_ID = t.traitee_par"
                + " LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = t.produit_id WHERE 1 = 1");
        List<Object> p = new ArrayList<>();
        if (TachesInternes.typeConnu(type)) {
            p.add(type);
            sql.append(" AND t.type = ?").append(p.size());
        }
        if (du != null && du.matches("\\d{4}-\\d{2}-\\d{2}")) {
            p.add(du);
            sql.append(" AND t.cree_le >= ?").append(p.size());
        }
        if (au != null && au.matches("\\d{4}-\\d{2}-\\d{2}")) {
            p.add(au);
            sql.append(" AND t.cree_le < DATE_ADD(?").append(p.size()).append(", INTERVAL 1 DAY)");
        }
        sql.append(") x WHERE x.montre IS NOT NULL");
        if (!TachesInternes.TOUTES.equals(filtre)) {
            p.add(filtre);
            sql.append(" AND x.montre = ?").append(p.size());
        }
        sql.append(" ORDER BY x.cree_le DESC, x.id LIMIT ").append(maximum);
        javax.persistence.Query q = em.createNativeQuery(sql.toString());
        for (int i = 0; i < p.size(); i++) {
            q.setParameter(i + 1, p.get(i));
        }
        int delai = delai();
        Date maintenant = new Date();
        JSONArray data = new JSONArray();
        for (Object o : q.getResultList()) {
            Object[] r = (Object[]) o;
            String typ = str(r[1]);
            String montre = str(r[15]);
            Date creeLe = (Date) r[14];
            int quantite = num(r[5]);
            JSONObject j = new JSONObject().put("id", str(r[0])).put("type", typ).put("produitId", str(r[2]))
                    .put("cip", str(r[3])).put("libelle", str(r[4])).put("quantite", quantite).put("detail", str(r[6]))
                    .put("ancienPrix", r[7]).put("nouveauPrix", r[8]).put("stockAvant", r[9]).put("venteId", str(r[10]))
                    .put("venteRef", str(r[11])).put("auteurId", str(r[12])).put("auteur", str(r[13]))
                    .put("creeLe",
                            creeLe == null ? "" : new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm").format(creeLe))
                    .put("statut", montre).put("traiteePar", str(r[16]))
                    .put("traiteeLe",
                            r[17] == null ? ""
                                    : new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm").format((Date) r[17]))
                    .put("reportPrix", r[18] == null ? JSONObject.NULL : num(r[18])).put("prixFiche", r[19])
                    .put("stockRayon", r[20]).put("stockDetail", stockDetail(r[21]))
                    .put("nomsDetail", nomsDetail(r[21]))
                    .put("enRetard",
                            TachesInternes.EN_ATTENTE.equals(montre)
                                    && TachesInternes.enRetard(creeLe, maintenant, delai))
                    .put("message", TachesInternes.message(typ, str(r[4]), quantite, nul(r[7]), nul(r[8]), nul(r[9]),
                            str(r[6]), str(r[13]), str(r[11])));
            data.put(j);
        }
        if (!TachesInternes.typeConnu(type)) {
            data = parDate(data, tachesTva(filtre, du, au, emplacementId));
        }
        return new JSONObject().put("success", true).put("data", data).put("total", data.length()).put("delai", delai);
    }

    /** Les taches de vente et les taches BL, la plus recente d'abord. */
    static JSONArray parDate(JSONArray ventes, List<JSONObject> bons) {
        List<JSONObject> l = new ArrayList<>(bons);
        for (int i = 0; i < ventes.length(); i++) {
            l.add(ventes.getJSONObject(i));
        }
        l.sort(java.util.Comparator.comparing((JSONObject x) -> x.optString("creeLe")).reversed());
        return new JSONArray(l);
    }

    private static java.time.LocalDate jour(String iso) {
        try {
            return iso == null || iso.trim().isEmpty() ? null : java.time.LocalDate.parse(iso.trim());
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * Demande du 28/12, point 6 : bons entres sur la periode dont la TVA ne correspond pas aux produits. En attente :
     * TVA ni corrigee ni gardee avec une raison ; faite : gardee avec une raison. Un bon corrige sort de la liste. Sans
     * date de debut, les memes jours que l'alerte des tableaux de bord ; un an au plus.
     */
    private List<JSONObject> tachesTva(String filtre, String du, String au, String emplacementId) {
        List<JSONObject> l = new ArrayList<>();
        if (TachesInternes.ANNULEE.equals(filtre) || emplacementId == null || !controleTvaBl.actif()) {
            return l;
        }
        java.time.LocalDate debut = jour(du);
        java.time.LocalDate dernier = jour(au);
        java.time.LocalDate fin = (dernier == null ? java.time.LocalDate.now() : dernier).plusDays(1);
        if (debut == null) {
            debut = java.time.LocalDate.now().plusDays(1).minusDays(ControleTvaBlService.JOURS_ALERTE);
        }
        if (debut.isBefore(fin.minusYears(1))) {
            debut = fin.minusYears(1);
        }
        for (JSONObject b : controleTvaBl.bonsAVerifier(debut, fin, true, emplacementId)) {
            boolean aTraiter = ControleTvaBlService.aTraiter(b);
            String montre = aTraiter ? TachesInternes.EN_ATTENTE : TachesInternes.FAITE;
            if (!TachesInternes.TOUTES.equals(filtre) && !filtre.equals(montre)) {
                continue;
            }
            l.add(new JSONObject().put("id", TachesInternes.PREFIXE_BL_TVA + b.optString("id"))
                    .put("type", TachesInternes.BL_TVA).put("produitId", "").put("cip", "")
                    .put("libelle", "BL " + b.optString("numero") + " — " + b.optString("grossiste")).put("quantite", 0)
                    .put("detail", "").put("ancienPrix", JSONObject.NULL).put("nouveauPrix", JSONObject.NULL)
                    .put("stockAvant", JSONObject.NULL).put("venteId", "").put("venteRef", "")
                    .put("auteurId", b.optString("entreParId")).put("auteur", b.optString("entrePar"))
                    .put("creeLe", b.optString("entreLe")).put("statut", montre)
                    .put("traiteePar", aTraiter ? "" : b.optString("motifPar"))
                    .put("traiteeLe", aTraiter ? "" : b.optString("motifDate")).put("reportPrix", JSONObject.NULL)
                    .put("prixFiche", JSONObject.NULL).put("stockRayon", JSONObject.NULL)
                    .put("stockDetail", JSONObject.NULL).put("nomsDetail", "").put("enRetard", false)
                    .put("blNumero", b.optString("numero")).put("blEntree", b.optString("entreLe"))
                    .put("tva", b.optLong("tva")).put("tvaAttendue", b.optLong("tvaAttendue"))
                    .put("message", TachesInternes.messageTva(b.optString("numero"), b.optString("grossiste"),
                            b.optLong("tva"), b.optLong("tvaAttendue"), b.optString("motif"))));
        }
        return l;
    }

    /** Tache BL faite : la TVA du bon est gardee, raison et auteur enregistres comme a la saisie, et au journal. */
    public JSONObject garderTva(String bonId, Long tvaVue, TUser user) {
        JSONObject r = controleTvaBl.garder(bonId, tvaVue, "Vérifiée dans les tâches en attente", user);
        if (r.optBoolean("success", false)) {
            logService.updateItem(user, r.optString("numero"),
                    "TVA du BL " + r.optString("numero") + " gardée : " + r.optLong("tva")
                            + " F (d'après les produits : " + r.optLong("tvaAttendue") + " F). Raison : "
                            + r.optString("motif"),
                    TypeLog.MODIFICATION_BL, em.find(dal.TBonLivraison.class, bonId));
        }
        return r;
    }

    /**
     * Plan du 17/12, point 1 : boite ouverte (la tache porte sur la boite) : stock restant de ses produits detail au
     * rayon et leurs noms, « stock|noms » ; null pour les autres types ou une boite sans detail actif.
     */
    private static final String STOCK_DETAIL_SQL = "CASE WHEN t.type = 'DECONDITIONNEMENT' THEN (SELECT CONCAT("
            + "IFNULL(SUM(sd.int_NUMBER_AVAILABLE), 0), '|', GROUP_CONCAT(d.str_NAME ORDER BY d.str_NAME SEPARATOR ', '))"
            + " FROM t_famille d LEFT JOIN t_famille_stock sd ON sd.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
            + " AND sd.lg_EMPLACEMENT_ID = '1' WHERE d.lg_FAMILLE_PARENT_ID = t.produit_id AND d.bool_DECONDITIONNE = 1"
            + " AND d.str_STATUT = 'enable') END";

    static Object stockDetail(Object brut) {
        String s = brut == null ? null : brut.toString();
        if (s == null || s.indexOf('|') < 0) {
            return JSONObject.NULL;
        }
        try {
            return Integer.parseInt(s.substring(0, s.indexOf('|')));
        } catch (NumberFormatException e) {
            return JSONObject.NULL;
        }
    }

    static String nomsDetail(Object brut) {
        String s = brut == null ? null : brut.toString();
        return s == null || s.indexOf('|') < 0 ? "" : s.substring(s.indexOf('|') + 1);
    }

    /**
     * Plan du 17/12, point 1 : « Vider les tâches » = les taches en attente AFFICHEES (identifiants envoyes par
     * l'ecran) passent FAITE en une requete, au nom de l'utilisateur ; un prix modifie garde le prix de la fiche (rien
     * n'est reporte). Une tache deja faite, ou dont la vente a ete annulee entre-temps, n'est pas touchee.
     */
    public JSONObject vider(List<String> ids, TUser user) {
        java.util.Set<String> uniques = new java.util.LinkedHashSet<>();
        for (String id : ids) {
            if (id != null && id.matches("[A-Za-z0-9_:.\\-]{1,80}")) {
                uniques.add(id);
            }
        }
        List<String> valides = new ArrayList<>(uniques);
        java.util.Collections.sort(valides); // meme ordre de verrouillage pour deux postes
        if (valides.isEmpty()) {
            return echec("Aucune tâche en attente à vider.");
        }
        int n = 0;
        for (int i = 0; i < valides.size(); i += 1000) {
            n += viderLot(valides.subList(i, Math.min(valides.size(), i + 1000)), user);
        }
        return new JSONObject().put("success", true).put("videes", n).put("demandees", valides.size());
    }

    private int viderLot(List<String> valides, TUser user) {
        StringBuilder in = new StringBuilder();
        for (int i = 0; i < valides.size(); i++) {
            in.append(i == 0 ? "?" : ", ?").append(i + 2);
        }
        javax.persistence.Query q = em.createNativeQuery("UPDATE t_tache_interne t JOIN t_preenregistrement v"
                + " ON v.lg_PREENREGISTREMENT_ID = t.vente_id SET t.statut = 'FAITE', t.traitee_par = ?1,"
                + " t.traitee_le = NOW(), t.report_prix = CASE WHEN t.type = 'PRIX_MODIFIE' THEN 0 ELSE NULL END"
                + " WHERE t.id IN (" + in + ") AND t.statut = 'EN_ATTENTE' AND v.str_STATUT = 'is_Closed'"
                + " AND IFNULL(v.b_IS_CANCEL, 0) = 0").setParameter(1, user.getLgUSERID());
        for (int i = 0; i < valides.size(); i++) {
            q.setParameter(i + 2, valides.get(i));
        }
        return q.executeUpdate();
    }

    /** Bons a TVA incoherente, gardes une minute : la pastille est relue souvent, par tous les postes. */
    private static final java.util.concurrent.ConcurrentHashMap<String, long[]> TVA_COMPTES = new java.util.concurrent.ConcurrentHashMap<>();

    public static void oublierCompteTva() {
        TVA_COMPTES.clear();
    }

    private int bonsTvaEnAttente(String emplacementId) {
        if (emplacementId == null) {
            return 0;
        }
        long maintenant = System.currentTimeMillis();
        long[] garde = TVA_COMPTES.get(emplacementId);
        if (garde == null || maintenant - garde[0] > 60_000L) {
            garde = new long[] { maintenant, controleTvaBl.alerte(emplacementId).optInt("nombre") };
            TVA_COMPTES.put(emplacementId, garde);
        }
        return (int) garde[1];
    }

    /** Pastille de l'en-tete : taches montrees en attente, et celles en retard. */
    public JSONObject compteur(String emplacementId) {
        int delai = delai();
        Object[] r = (Object[]) em.createNativeQuery("SELECT COUNT(*), IFNULL(SUM(t.cree_le <= NOW() - INTERVAL ?1"
                + " MINUTE), 0)" + DEPUIS + " WHERE t.statut = 'EN_ATTENTE' AND v.str_STATUT = 'is_Closed'"
                + " AND IFNULL(v.b_IS_CANCEL, 0) = 0").setParameter(1, delai).getSingleResult();
        return new JSONObject().put("success", true).put("enAttente", num(r[0]) + bonsTvaEnAttente(emplacementId))
                .put("enRetard", num(r[1])).put("delai", delai);
    }

    /**
     * « Fait » : la tache montree en attente passe FAITE (qui, quand). Prix modifie : reporterPrix vrai = le prix de la
     * vente est garde et reporte sur la fiche (trace du changement de prix, journal) ; faux = prix de la fiche garde.
     * prixFicheVu (facultatif) : prix de la fiche que l'utilisateur avait sous les yeux ; si la fiche a change depuis,
     * rien n'est fait et l'ecran relit la liste.
     */
    public JSONObject faite(String id, boolean reporterPrix, Integer prixFicheVu, TUser user) {
        List<?> l = em.createNativeQuery(
                "SELECT t.type, t.produit_id, t.nouveau_prix, t.vente_ref, " + STATUT_SQL + DEPUIS + " WHERE t.id = ?1")
                .setParameter(1, id).getResultList();
        if (l.isEmpty()) {
            return echec("Tâche introuvable.");
        }
        Object[] r = (Object[]) l.get(0);
        String montre = str(r[4]);
        if (!TachesInternes.peutTraiter(montre)) {
            return echec(TachesInternes.ANNULEE.equals(montre) ? "La vente a été annulée : rien à faire."
                    : "Cette tâche est déjà faite.");
        }
        boolean prix = TachesInternes.PRIX_MODIFIE.equals(str(r[0]));
        boolean reporte = prix && reporterPrix && r[2] != null;
        if (prix) {
            /* toujours la fiche avant la tache : meme ordre des verrous pour tous les appels */
            /*
             * fiche verrouillee jusqu'a la fin : un autre poste ne change pas le prix entre la lecture et le traitement
             */
            List<?> actuel = em.createNativeQuery("SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = ?1 FOR UPDATE")
                    .setParameter(1, str(r[1])).getResultList();
            Integer prixActuel = actuel.isEmpty() || actuel.get(0) == null ? null : num(actuel.get(0));
            if (TachesInternes.prixFicheChange(prixFicheVu, prixActuel)) {
                return echec(TachesInternes.messagePrixChange(prixFicheVu, prixActuel)).put("prixChange", true);
            }
        }
        /* d'abord le passage a FAITE (une seule fois, meme sur deux clics simultanes), puis le report du prix */
        int n = em
                .createNativeQuery("UPDATE t_tache_interne SET statut = 'FAITE', traitee_par = ?1, traitee_le = NOW(),"
                        + " report_prix = ?2 WHERE id = ?3 AND statut = 'EN_ATTENTE'")
                .setParameter(1, user.getLgUSERID()).setParameter(2, prix ? (reporte ? 1 : 0) : null)
                .setParameter(3, id).executeUpdate();
        if (n != 1) {
            return echec("Cette tâche est déjà faite.");
        }
        if (reporte) {
            TFamille f = em.find(TFamille.class, str(r[1]));
            if (f == null) {
                throw new IllegalStateException("Article introuvable : le prix n'a pas été reporté.");
            }
            int nouveau = num(r[2]);
            Integer ancien = f.getIntPRICE();
            if (ancien == null || ancien != nouveau) {
                f.setIntPRICE(nouveau);
                Integer taux = TauxMarque.calculer(f.getIntPRICE(), f.getIntPAF());
                if (taux != null) {
                    f.setIntTAUXMARQUE(taux);
                }
                f.setDtUPDATED(new Date());
                em.merge(f);
                dal.TMouvementprice mp = new dal.TMouvementprice(UUID.randomUUID().toString());
                Date d = new Date();
                mp.setDtCREATED(d);
                mp.setDtDAY(d);
                mp.setDtUPDATED(d);
                mp.setIntPRICEOLD(ancien);
                mp.setIntPRICENEW(nouveau);
                mp.setLgUSERID(user);
                mp.setStrACTION("FICHEARTICLE");
                mp.setStrREF(str(r[3]));
                mp.setLgFAMILLEID(f);
                mp.setStrSTATUT("enable");
                em.persist(mp);
                logService.updateItem(user, f.getIntCIP(),
                        "Prix gardé après la vente " + str(r[3]) + " : fiche de " + f.getStrNAME() + " passée de "
                                + ancien + " à " + nouveau + " par " + user.getStrFIRSTNAME() + " "
                                + user.getStrLASTNAME() + " (tâche en attente)",
                        TypeLog.MODIFICATION_PRIX_VENTE_PRODUIT, f);
            }
        }
        return new JSONObject().put("success", true).put("prixReporte", reporte);
    }

    /** Rapport par caissiere et par type : nombre de taches montrees, faites, en attente, annulees. */
    public JSONObject rapport(String du, String au) {
        StringBuilder sql = new StringBuilder("SELECT x.auteur_id, x.nom, x.type, COUNT(*), SUM(x.montre = 'FAITE'),"
                + " SUM(x.montre = 'EN_ATTENTE'), SUM(x.montre = 'ANNULEE') FROM (SELECT t.auteur_id, t.type, "
                + STATUT_SQL
                + " AS montre, TRIM(CONCAT(IFNULL(a.str_FIRST_NAME, ''), ' ', IFNULL(a.str_LAST_NAME, '')))" + " AS nom"
                + DEPUIS + " LEFT JOIN t_user a ON a.lg_USER_ID = t.auteur_id WHERE 1 = 1");
        List<Object> p = new ArrayList<>();
        if (du != null && du.matches("\\d{4}-\\d{2}-\\d{2}")) {
            p.add(du);
            sql.append(" AND t.cree_le >= ?").append(p.size());
        }
        if (au != null && au.matches("\\d{4}-\\d{2}-\\d{2}")) {
            p.add(au);
            sql.append(" AND t.cree_le < DATE_ADD(?").append(p.size()).append(", INTERVAL 1 DAY)");
        }
        sql.append(") x WHERE x.montre IS NOT NULL GROUP BY x.auteur_id, x.nom, x.type ORDER BY x.nom, x.type");
        javax.persistence.Query q = em.createNativeQuery(sql.toString());
        for (int i = 0; i < p.size(); i++) {
            q.setParameter(i + 1, p.get(i));
        }
        JSONArray data = new JSONArray();
        for (Object o : q.getResultList()) {
            Object[] r = (Object[]) o;
            data.put(new JSONObject().put("auteurId", str(r[0])).put("auteur", str(r[1])).put("type", str(r[2]))
                    .put("nombre", num(r[3])).put("faites", num(r[4])).put("enAttente", num(r[5]))
                    .put("annulees", num(r[6])));
        }
        return new JSONObject().put("success", true).put("data", data);
    }

    private static JSONObject echec(String m) {
        return new JSONObject().put("success", false).put("message", m);
    }

    private static String str(Object o) {
        return o == null ? "" : o.toString();
    }

    /** Nombre lu d'une requete native : TINYINT(1) arrive en Boolean (report_prix), le reste en Number. */
    private static int num(Object o) {
        if (o instanceof Boolean) {
            return ((Boolean) o) ? 1 : 0;
        }
        return o == null ? 0 : ((Number) o).intValue();
    }

    private static Integer nul(Object o) {
        return o == null ? null : ((Number) o).intValue();
    }
}
