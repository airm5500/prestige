package rest.service.impl;

import commonTasks.dto.Params;
import dal.TUser;
import fileupload.BlImportes;
import fileupload.NumeroBlImport;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
import rest.service.OrderService;
import rest.service.extranet.commun.BlSaisis;
import rest.service.extranet.commun.JournalCollecte;
import rest.service.extranet.commun.SourceExtranet;
import rest.service.extranet.dpci.ListeDpci;
import toolkits.utils.jdom;
import util.Constant;

/**
 * Demande du 01/12 (lot C) : creation des bons de livraison en lot depuis les commandes importees (numero de BL lu a
 * l'import, HT et TVA du fichier).
 * <ul>
 * <li>{@link #aCreer} n'ecrit rien : les commandes en cours qui portent un numero de BL et n'ont pas de bon de
 * livraison, avec leur etat ({@link BlImportes#etat}) et la date proposee ;</li>
 * <li>{@link #creer} cree chaque BL demande par {@link OrderService#creerBonLivraison}, comme « Créer BL » (meme
 * verrou, memes refus, memes lignes), chacun dans sa transaction : un BL en echec n'empeche pas les suivants. L'etat
 * est recalcule au moment de la creation : seuls PRET et ECART se creent.</li>
 * </ul>
 */
@Stateless
public class CreationBlImportesService {

    private static final Logger LOG = Logger.getLogger(CreationBlImportesService.class.getName());
    public static final String CREE = "CREE";
    public static final String IGNORE = "IGNORE";
    public static final String ECHEC = "ECHEC";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private OrderService orderService;

    /** Commandes importees sans bon de livraison ; {@code ids} null = toutes. */
    public JSONObject aCreer(Set<String> ids) {
        LocalDate aujourdhui = LocalDate.now();
        Map<String, LocalDate> dates = datesExtranet();
        Set<String> dpci = grossistesDpci();
        JSONArray l = new JSONArray();
        List<JSONObject> lues = commandes(ids);
        /*
         * demande du 01/12 : deux commandes en cours peuvent porter le meme numero (import du meme BL deux fois). La
         * premiere (la plus ancienne) est cochee d'office ; les suivantes sont signalees : une fois la premiere creee,
         * « Créer BL » les refuserait.
         */
        List<String[]> gnr = new ArrayList<>();
        lues.forEach(c -> gnr
                .add(new String[] { c.getString("grossisteId"), c.getString("numero"), c.getString("refCommande") }));
        List<String> doublons = fileupload.RegleNumeroBl.doublons(gnr);
        int rang = 0;
        for (JSONObject c : lues) {
            String doublonDe = doublons.get(rang++);
            boolean aReconcilier = aReconcilier(c.getString("orderId"), em);
            Long ht = c.isNull("ht") ? null : c.getLong("ht");
            Long tva = c.isNull("tva") ? null : c.getLong("tva");
            /* plan du 17/12, point 7 : le HT de la facture comprend les frais d'expedition, la commande non */
            String etat = BlImportes.etat(c.getInt("lignes"), aReconcilier, ht, tva, c.getBoolean("dejaSaisi"),
                    fileupload.FraisExpedition.montantAttendu(c.getLong("montantCommande"), c.getLong("frais")));
            Map<String, LocalDate> sesDates = dpci.contains(c.getString("grossisteId")) ? dates : Map.of();
            LocalDate date = BlImportes.dateProposee(sesDates, c.getString("numero"), aujourdhui);
            boolean extranet = date.equals(sesDates.get(BlSaisis.normal(c.getString("numero"))));
            c.remove("dejaSaisi");
            /*
             * demande du 24/12 : case des frais cochee, aucune ligne de frais dans le fichier : le BL se cree, mais
             * l'utilisateur est prevenu ; l'entree en stock demandera les frais
             */
            boolean fraisASaisir = BlImportes.creable(etat) && c.getBoolean("fraisASaisir");
            c.put("fraisASaisir", fraisASaisir);
            if (doublonDe != null) {
                c.put("doublonDe", doublonDe);
            }
            /* demande du 01/12 : BL au numero semblable (R7-123 pour R7123) : signale, decoche, cree si on le coche */
            String semblable = c.isNull("semblable") ? null : c.getString("semblable");
            if (semblable == null) {
                c.remove("semblable");
            }
            l.put(c.put("etat", etat)
                    .put("libelleEtat",
                            BlImportes.libelle(etat)
                                    + (doublonDe == null ? "" : " (même numéro que la commande " + doublonDe + ")")
                                    + (semblable == null || !BlImportes.creable(etat) ? ""
                                            : " (numéro semblable déjà saisi : " + semblable + ")")
                                    + (fraisASaisir ? " (" + fileupload.FraisExpedition.A_SAISIR + ")" : ""))
                    .put("creable", BlImportes.creable(etat)).put("date", date.toString())
                    .put("sourceDate", extranet ? "extranet" : "jour"));
        }
        return new JSONObject().put("success", true).put("data", l).put("total", l.length());
    }

    /**
     * Cree les BL demandes ({orderId, date}) ; rend le bilan, une ligne par demande : CREE (avec la reference et l'id
     * du BL), IGNORE (etat non creable, BL deja cree) ou ECHEC (refus ou erreur de la creation), avec la raison.
     */
    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject creer(JSONArray demandes, TUser user) {
        Map<String, String> datesDemandees = new LinkedHashMap<>();
        for (int i = 0; i < demandes.length(); i++) {
            JSONObject d = demandes.optJSONObject(i);
            if (d != null && !d.optString("orderId").isEmpty()) {
                datesDemandees.put(d.getString("orderId"), d.optString("date"));
            }
        }
        Map<String, JSONObject> etats = new HashMap<>();
        for (Object o : aCreer(datesDemandees.keySet()).getJSONArray("data")) {
            etats.put(((JSONObject) o).getString("orderId"), (JSONObject) o);
        }
        LocalDate aujourdhui = LocalDate.now();
        JSONArray bilan = new JSONArray();
        int crees = 0;
        int ignores = 0;
        int echecs = 0;
        for (Map.Entry<String, String> d : datesDemandees.entrySet()) {
            JSONObject e = etats.get(d.getKey());
            JSONObject r = new JSONObject().put("orderId", d.getKey());
            if (e == null) {
                r.put("resultat", IGNORE).put("raison", "Bon de livraison déjà créé, ou commande close");
                ignores++;
            } else if (!e.getBoolean("creable")) {
                r.put("numero", e.getString("numero")).put("resultat", IGNORE).put("raison",
                        e.getString("libelleEtat"));
                ignores++;
            } else {
                r.put("numero", e.getString("numero"));
                LocalDate date = BlImportes.dateValide(d.getValue(), aujourdhui);
                if (date == null) {
                    r.put("resultat", ECHEC).put("raison", "Date invalide (au plus aujourd'hui, au plus 2 ans avant)");
                    echecs++;
                } else if (creerUn(e, date, r)) {
                    crees++;
                } else {
                    echecs++;
                }
            }
            bilan.put(r);
        }
        LOG.log(Level.INFO, "creation des BL importes en lot : {0} cree(s), {1} ignore(s), {2} en echec, par {3}",
                new Object[] { crees, ignores, echecs, user == null ? "?" : user.getStrLOGIN() });
        return new JSONObject().put("success", true).put("crees", crees).put("ignores", ignores).put("echecs", echecs)
                .put("bilan", bilan);
    }

    private boolean creerUn(JSONObject e, LocalDate date, JSONObject r) {
        Params p = new Params();
        p.setRefParent(e.getString("orderId"));
        p.setRef(e.getString("numero"));
        p.setDtStart(date.toString());
        p.setValue((int) e.getLong("ht"));
        p.setValueTwo((int) e.getLong("tva"));
        /* la ligne signalee « numéro semblable » a ete cochee puis la creation confirmee dans le bouton */
        p.setConfirmerSemblable(e.has("semblable"));
        try {
            JSONObject res = orderService.creerBonLivraison(p, e.optBoolean("fraisASaisir"));
            if (!res.optBoolean("success")) {
                r.put("resultat", ECHEC).put("raison", res.optString("msg", "Bon de livraison non créé"));
                return false;
            }
            @SuppressWarnings("unchecked")
            List<Object[]> bl = em
                    .createNativeQuery("SELECT lg_BON_LIVRAISON_ID, str_REF_LIVRAISON FROM t_bon_livraison"
                            + " WHERE lg_ORDER_ID = ?1 AND str_STATUT <> ?2")
                    .setParameter(1, e.getString("orderId")).setParameter(2, Constant.STATUT_DELETE).setMaxResults(1)
                    .getResultList();
            r.put("resultat", CREE).put("date", date.toString());
            if (e.optBoolean("fraisASaisir")) {
                r.put("raison", fileupload.FraisExpedition.A_SAISIR);
            }
            /* demande du 28/12 : fiches mises au taux de TVA du fichier */
            JSONArray fiches = res.optJSONArray("fichesTva");
            if (fiches != null && fiches.length() > 0) {
                String tva = fiches.length() == 1 ? "TVA d'une fiche mise au taux du fichier"
                        : "TVA de " + fiches.length() + " fiches mise au taux du fichier";
                r.put("raison", r.has("raison") ? r.getString("raison") + " ; " + tva : tva).put("fichesTva", fiches);
            }
            if (!bl.isEmpty()) {
                r.put("blId", bl.get(0)[0]).put("reference", bl.get(0)[1]);
            }
            return true;
        } catch (RuntimeException ex) {
            LOG.log(Level.WARNING, "creation des BL importes en lot : echec pour la commande " + e.getString("orderId"),
                    ex);
            r.put("resultat", ECHEC).put("raison", "Erreur à la création (" + ex.getClass().getSimpleName() + ")");
            return false;
        }
    }

    /** Commandes en cours avec un numero de BL et sans bon de livraison non annule. */
    @SuppressWarnings("unchecked")
    private List<JSONObject> commandes(Set<String> ids) {
        List<JSONObject> l = new ArrayList<>();
        if (ids != null && ids.isEmpty()) {
            return l;
        }
        StringBuilder in = new StringBuilder();
        List<String> parametres = new ArrayList<>(ids == null ? List.of() : ids);
        for (int i = 0; i < parametres.size(); i++) {
            in.append(i == 0 ? "" : ", ").append('?').append(i + 3);
        }
        javax.persistence.Query q = em.createNativeQuery("SELECT o.lg_ORDER_ID, o.str_REF_ORDER, o.str_REF_BL_IMPORT,"
                + " o.int_MHT_BL_IMPORT, o.int_TVA_BL_IMPORT, g.lg_GROSSISTE_ID, g.str_LIBELLE,"
                + " (SELECT COUNT(*) FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID),"
                + " (SELECT IFNULL(SUM(d.int_PRICE), 0) FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID),"
                + " DATE_FORMAT(o.dt_CREATED, '%d/%m/%Y'), IFNULL(o.int_FRAIS_EXPEDITION_IMPORT, 0),"
                + " CASE WHEN g.bool_FRAIS_EXPEDITION = 1 AND o.int_FRAIS_EXPEDITION_IMPORT IS NULL THEN 1 ELSE 0 END"
                + " FROM t_order o JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                + " WHERE o.str_REF_BL_IMPORT IS NOT NULL AND o.str_REF_BL_IMPORT <> '' AND o.str_STATUT NOT IN (?1, ?2)"
                + " AND NOT EXISTS (SELECT 1 FROM t_bon_livraison b WHERE b.lg_ORDER_ID = o.lg_ORDER_ID AND b.str_STATUT <> ?2)"
                + (ids == null ? "" : " AND o.lg_ORDER_ID IN (" + in + ")")
                + " ORDER BY g.str_LIBELLE, o.str_REF_BL_IMPORT, o.dt_CREATED, o.lg_ORDER_ID")
                .setParameter(1, Constant.STATUT_IS_CLOSED).setParameter(2, Constant.STATUT_DELETE);
        for (int i = 0; i < parametres.size(); i++) {
            q.setParameter(i + 3, parametres.get(i));
        }
        List<Object[]> lus = q.getResultList();
        Map<String, List<String>> saisis = numerosSaisis(lus);
        for (Object[] o : lus) {
            l.add(new JSONObject().put("orderId", o[0]).put("refCommande", o[1]).put("numero", o[2])
                    .put("ht", o[3] == null ? JSONObject.NULL : ((Number) o[3]).longValue())
                    .put("tva", o[4] == null ? JSONObject.NULL : ((Number) o[4]).longValue()).put("grossisteId", o[5])
                    .put("grossiste", o[6]).put("lignes", ((Number) o[7]).intValue())
                    .put("montantCommande", ((Number) o[8]).longValue()).put("dateCommande", o[9])
                    .put("frais", ((Number) o[10]).longValue()).put("fraisASaisir", ((Number) o[11]).intValue() == 1)
                    .put("dejaSaisi",
                            saisis.getOrDefault(o[5] + "|" + NumeroBlImport.cle((String) o[2]), List.of()).stream()
                                    .anyMatch(b -> fileupload.RegleNumeroBl.memeNumero(b, (String) o[2])))
                    .put("semblable", fileupload.RegleNumeroBl.semblableA((String) o[2],
                            saisis.getOrDefault(o[5] + "|" + NumeroBlImport.cle((String) o[2]), List.of()))));
        }
        return l;
    }

    /**
     * Numeros des bons de livraison non annules des grossistes de ces commandes, ranges par grossiste|cle sans
     * separateur : le MEME numero (RegleNumeroBl.memeNumero) n'est pas recree ; un numero semblable est signale.
     */
    @SuppressWarnings("unchecked")
    private Map<String, List<String>> numerosSaisis(List<Object[]> commandes) {
        Set<String> grossistes = new HashSet<>();
        commandes.forEach(o -> grossistes.add((String) o[5]));
        Map<String, List<String>> saisis = new HashMap<>();
        if (grossistes.isEmpty()) {
            return saisis;
        }
        StringBuilder in = new StringBuilder();
        List<String> g = new ArrayList<>(grossistes);
        for (int i = 0; i < g.size(); i++) {
            in.append(i == 0 ? "" : ", ").append('?').append(i + 2);
        }
        javax.persistence.Query q = em
                .createNativeQuery("SELECT o.lg_GROSSISTE_ID, b.str_REF_LIVRAISON"
                        + " FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
                        + " WHERE b.str_STATUT <> ?1 AND o.lg_GROSSISTE_ID IN (" + in + ")")
                .setParameter(1, Constant.STATUT_DELETE);
        for (int i = 0; i < g.size(); i++) {
            q.setParameter(i + 2, g.get(i));
        }
        for (Object[] o : (List<Object[]>) q.getResultList()) {
            saisis.computeIfAbsent(o[0] + "|" + NumeroBlImport.cle((String) o[1]), k -> new ArrayList<>())
                    .add((String) o[1]);
        }
        return saisis;
    }

    /** Commande importee dont des produits restent a reconcilier (fichier recon_ non vide, comme l'import). */
    static boolean aReconcilier(String orderId) {
        return aReconcilier(orderId, null);
    }

    static boolean aReconcilier(String orderId, EntityManager em) {
        try {
            jdom.InitRessource();
            Path p = Paths.get(jdom.path_commande + "recon_" + orderId + ".json");
            if (!Files.exists(p)) {
                return false;
            }
            JSONObject fichier = new JSONObject(new String(Files.readAllBytes(p), StandardCharsets.UTF_8));
            JSONArray nr = fichier.optJSONArray("nonReconnus");
            JSONArray origine = fichier.optJSONArray("origine");
            if (origine != null && em != null) {
                /*
                 * contre-verification Codex du 16/12 : meme calcul que la relecture de la reconciliation (la trace fait
                 * foi) ; une fenetre perimee qui a vide le fichier ne rend pas le BL creable
                 */
                return fileupload.ReconciliationRestante.aTraiter(fileupload.ReconciliationRestante.lignes(origine, nr,
                        fileupload.ReconciliationRestante.etats(em, orderId))) > 0;
            }
            return nr != null && nr.length() > 0;
        } catch (Exception e) {
            // fichier illisible : prudence, la commande reste a reconcilier
            LOG.log(Level.WARNING, "creation des BL importes : fichier de reconciliation illisible", e);
            return true;
        }
    }

    /** Grossistes servis par l'extranet DPCI. */
    @SuppressWarnings("unchecked")
    private Set<String> grossistesDpci() {
        return new HashSet<>(em.createNativeQuery("SELECT lg_GROSSISTE_ID FROM extranet_grossiste WHERE source = ?1")
                .setParameter(1, SourceExtranet.DPCI.name()).getResultList());
    }

    /** Dates des factures puis des BL de la derniere collecte complete des listes DPCI (n° de facture -> date). */
    @SuppressWarnings("unchecked")
    private Map<String, LocalDate> datesExtranet() {
        Map<String, LocalDate> dates = new HashMap<>();
        JournalCollecte journal = new JournalCollecte(em);
        for (Object[] liste : new Object[][] { { ListeDpci.DPCI_FACTURES, 1 }, { ListeDpci.DPCI_BL, 3 } }) {
            ListeDpci ld = (ListeDpci) liste[0];
            try {
                JSONObject c = journal.derniereComplete(SourceExtranet.DPCI, ld.module());
                if (c == null) {
                    continue;
                }
                List<String> cellules = em
                        .createNativeQuery(
                                "SELECT cellules FROM extranet_liste_ligne WHERE liste = ?1 AND collecte_id = ?2")
                        .setParameter(1, ld.name()).setParameter(2, c.getLong("id")).getResultList();
                BlImportes.ajouterDates(dates, cellules, (Integer) liste[1]);
            } catch (RuntimeException e) {
                LOG.log(Level.WARNING, "creation des BL importes : liste " + ld.name() + " illisible", e);
            }
        }
        return dates;
    }
}
