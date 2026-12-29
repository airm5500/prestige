package rest.service.fne;

import dal.MvtTransaction;
import dal.TOfficine;
import dal.TParameters;
import dal.TPreenregistrement;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.ws.rs.client.Client;
import javax.ws.rs.client.ClientBuilder;
import javax.ws.rs.client.Entity;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import util.Constant;

/**
 * Ticket de caisse certifie RNE (recu normalise electronique, modele B2C de la FNE), demande du 22/12.
 *
 * Actif seulement si KEY_RNE_TICKET vaut 1 : a 0 (par defaut), aucune methode n'envoie ni n'ecrit quoi que ce soit.
 *
 * A la cloture : la vente est envoyee a la FNE (montant paye par le client, lignes avec TVA, quantite et remise, moyen
 * de paiement, client sans compte contribuable). Reponse : reference et QR code gardes dans t_rne_vente et imprimes sur
 * le recu RNE. FNE injoignable ou en erreur : statut NON_CERTIFIE, recu « non certifie » sans QR. La relance est faite
 * depuis l'ecran de suivi (pas de file automatique : rapport du 22/12, la regularisation differee n'est confirmee par
 * aucune source officielle).
 *
 * Simulation pour les tests (jamais d'envoi a la FNE de production depuis un test) : propriete systeme
 * prestige.rne.simulation = ok (certification simulee) ou horsligne (FNE injoignable).
 *
 * Compte (25/12) : celui du menu « Parametres FNE », Production ou Test, comme pour les factures ; la cle reste dans
 * CompteFne. Chaque ticket garde le mode de son envoi (t_rne_vente.mode). Un ticket de Test n'a aucune valeur fiscale :
 * il le dit, et ne tient pas lieu de certification en Production. Un avoir part sur le compte qui a certifie la vente,
 * jamais sur l'autre.
 */
@Stateless
public class RneVenteService {

    private static final Logger LOG = Logger.getLogger(RneVenteService.class.getName());
    public static final String KEY = "KEY_RNE_TICKET";
    public static final String PROP_SIMULATION = "prestige.rne.simulation";

    public static final String CERTIFIE = "CERTIFIE";
    public static final String NON_CERTIFIE = "NON_CERTIFIE";
    public static final String SANS_OBJET = "SANS_OBJET";
    public static final String AVOIR_CERTIFIE = "AVOIR_CERTIFIE";
    public static final String AVOIR_ECHEC = "AVOIR_ECHEC";

    static final int DELAI_CONNEXION_S = 5;
    static final int DELAI_LECTURE_S = 10;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private ComptesFneService comptesFne;

    public boolean actif() {
        try {
            TParameters p = em.find(TParameters.class, KEY);
            return p != null && "1".equals(StringUtils.trim(p.getStrVALUE()));
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Appel a la cloture : jamais d'exception, la vente est deja enregistree. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject certifierSiActif(String venteId) {
        if (!actif() || StringUtils.isEmpty(venteId)) {
            return new JSONObject().put("actif", false);
        }
        try {
            return certifier(venteId);
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "RNE : certification de la vente " + venteId, e);
            traceErreur(venteId);
            return new JSONObject().put("actif", true).put("statut", NON_CERTIFIE);
        }
    }

    /** Relance depuis l'ecran de suivi. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject relancer(String venteId) {
        if (!actif()) {
            return new JSONObject().put("success", false).put("msg",
                    "Le ticket RNE est désactivé (paramètre KEY_RNE_TICKET à 0).");
        }
        JSONObject r;
        try {
            r = certifier(venteId);
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "RNE : relance de la vente " + venteId, e);
            traceErreur(venteId);
            r = new JSONObject().put("statut", NON_CERTIFIE).put("msg", "Erreur technique : vente non certifiée.");
        }
        return r.put("success", CERTIFIE.equals(r.optString("statut")));
    }

    private JSONObject certifier(String venteId) {
        TPreenregistrement vente = em.find(TPreenregistrement.class, venteId);
        if (vente == null) {
            return new JSONObject().put("actif", true).put("statut", NON_CERTIFIE).put("msg", "Vente introuvable");
        }
        if (Boolean.TRUE.equals(vente.getBISCANCEL())) {
            Object[] l = ligne(venteId);
            return new JSONObject().put("actif", true).put("statut", l == null ? SANS_OBJET : l[0]).put("msg",
                    "Vente annulée : elle n'est pas certifiée.");
        }
        if (!estClose(venteId)) {
            return new JSONObject().put("actif", true).put("statut", SANS_OBJET).put("msg",
                    "Vente non clôturée : elle n'est pas certifiée.");
        }
        ComptesFneService.CompteTicket choix = compteTicket();
        String mode = choix.mode == null ? null : choix.mode.name();
        Object[] deja = verrouiller(venteId);
        if (deja != null && dejaCertifiee((String) deja[0], (String) deja[3], mode)) {
            return new JSONObject().put("actif", true).put("statut", deja[0]).put("msg",
                    "Vente déjà certifiée : elle n'est pas renvoyée.");
        }
        MvtTransaction mvt = mouvement(venteId);
        int paye = montantPaye(montantClient(em, vente, mvt));
        boolean differe = Constant.DIFFERE.equalsIgnoreCase(vente.getStrSTATUTVENTE());
        String moyen = RneCalcul.moyenPaiement(
                mvt == null || mvt.getReglement() == null ? null : mvt.getReglement().getLgTYPEREGLEMENTID(), differe);
        if (paye <= 0 || vente.getIntPRICE() == null || vente.getIntPRICE() <= 0) {
            enregistrer(venteId, SANS_OBJET, mode, paye, moyen, null, null, null, null,
                    "Rien à certifier : le client ne paie rien sur cette vente.");
            return new JSONObject().put("actif", true).put("statut", SANS_OBJET);
        }
        // montant et moyen poses avant le calcul des lignes : une erreur technique laisse un suivi et un recu
        // provisoire au bon montant (contre-verification Codex n° 2)
        em.createNativeQuery("UPDATE t_rne_vente SET montant = ?2, moyen_paiement = ?3 WHERE vente_id = ?1")
                .setParameter(1, venteId).setParameter(2, paye).setParameter(3, moyen).executeUpdate();
        List<RneCalcul.LigneRne> lignes = RneCalcul.repartir(lignes(venteId), paye);
        FneInvoice invoice = construire(lignes, moyen, vente, choix.compte);
        Reponse rep = envoyer(payloadB2c(invoice).toString(), choix, null);
        if (rep.ok) {
            JSONObject json = new JSONObject(rep.corps);
            String reference = json.optString("reference", null);
            String qr = json.optString("token", null);
            JSONObject inv = json.optJSONObject("invoice");
            String id = inv == null ? null : inv.optString("id", null);
            if (StringUtils.isNotEmpty(reference) && StringUtils.isNotEmpty(qr)) {
                enregistrer(venteId, CERTIFIE, mode, paye, moyen, reference, qr, id,
                        FneServiceImpl.sansSecret(rep.corps), null);
                return new JSONObject().put("actif", true).put("statut", CERTIFIE).put("reference", reference)
                        .put("qr", qr).put("montant", paye);
            }
            rep = Reponse.echec("Réponse FNE incomplète (référence ou QR code absent)");
        }
        enregistrer(venteId, NON_CERTIFIE, mode, paye, moyen, null, null, null, null, rep.message);
        return new JSONObject().put("actif", true).put("statut", NON_CERTIFIE).put("msg", rep.message).put("montant",
                paye);
    }

    /**
     * Vente a ne pas renvoyer. Certifiee (ou avec avoir) en Production : jamais renvoyee, quel que soit le mode.
     * Certifiee en Test : seulement si l'officine est toujours en Test ; revenue en Production, elle reste a certifier.
     */
    static boolean dejaCertifiee(String statut, String modeLigne, String modeActif) {
        if (!CERTIFIE.equals(statut) && !StringUtils.startsWith(statut, "AVOIR")) {
            return false;
        }
        return !ModeFne.TEST.name().equals(modeLigne) || !ModeFne.PRODUCTION.name().equals(modeActif);
    }

    /**
     * Montant du par le client : vente au comptant, le net du mouvement ; vente avec assurance, la part client
     * (intCUSTPART), jamais la part des organismes ; vente liee a une vente comptant : la part encaissee et imprimee
     * ({@link rest.service.ticket.TicketCombine#partClientImprimee}), sinon les deux recus depassaient l'encaisse de 5
     * F.
     */
    static Integer montantClient(EntityManager em, TPreenregistrement vente, MvtTransaction mvt) {
        boolean comptant = vente.getLgTYPEVENTEID() == null
                || Constant.VENTE_COMPTANT_ID.equals(vente.getLgTYPEVENTEID().getLgTYPEVENTEID());
        if (comptant) {
            return mvt == null ? Integer.valueOf(0) : mvt.getMontantNet();
        }
        return Math.max(0, rest.service.ticket.TicketCombine.partClientImprimee(em, vente));
    }

    /** Montant paye par le client : le « Net a payer » du ticket (net arrondi a 5 F). */
    public static int montantPaye(Integer montantNet) {
        int n = montantNet == null ? 0 : montantNet;
        return n <= 0 ? 0 : util.DateConverter.arrondiModuloOfNumber(n, 5);
    }

    /**
     * Corps envoye a la FNE. La procedure API de la DGI marque obligatoires isRne, clientPhone et clientEmail : client
     * de passage, donc isRne = false et coordonnees vides (jamais de donnee nominative inventee).
     */
    static JSONObject payloadB2c(FneInvoice invoice) {
        JSONObject j = new JSONObject(invoice);
        j.put("isRne", false);
        j.put("clientPhone", StringUtils.defaultString(invoice.getClientPhone()));
        j.put("clientEmail", StringUtils.defaultString(invoice.getClientEmail()));
        return j;
    }

    private FneInvoice construire(List<RneCalcul.LigneRne> lignes, String moyen, TPreenregistrement vente,
            CompteFne compte) {
        TOfficine officine = em.find(TOfficine.class, Constant.OFFICINE);
        FneInvoice f = new FneInvoice();
        f.setTemplate("B2C");
        f.setPaymentMethod(moyen);
        f.setEstablishment(officine == null ? "" : officine.getStrNOMCOMPLET());
        f.setPointOfSale(compte == null ? null : compte.getPointDeVente());
        // client de passage, sans compte contribuable
        f.setClientNcc(null);
        f.setClientCompanyName("CLIENT COMPTANT");
        f.setClientSellerName(vente.getLgUSERID() == null ? "Caisse" : StringUtils
                .trimToEmpty(vente.getLgUSERID().getStrFIRSTNAME() + " " + vente.getLgUSERID().getStrLASTNAME()));
        f.setCommercialMessage("Ticket " + StringUtils.defaultString(vente.getStrREFTICKET()));
        List<FneInvoiceItem> items = new ArrayList<>();
        for (RneCalcul.LigneRne l : lignes) {
            items.add(l.toItem());
        }
        f.setItems(items);
        return f;
    }

    /** Annulation d'une vente certifiee : avoir total RNE. Jamais d'exception (l'annulation est deja faite). */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject avoirSiCertifiee(String venteId) {
        try {
            return avoir(venteId);
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "RNE : avoir de la vente " + venteId, e);
            return new JSONObject().put("avoir", false).put("msg", "Erreur technique : avoir non émis.");
        }
    }

    private JSONObject avoir(String venteId) {
        // lecture verrouillante : une certification en cours sur un autre poste est attendue, puis vue
        if (StringUtils.isEmpty(venteId) || verrouillerExistante(venteId) == null) {
            return new JSONObject().put("avoir", false);
        }
        TPreenregistrement v = em.find(TPreenregistrement.class, venteId);
        if (v == null || !Boolean.TRUE.equals(v.getBISCANCEL())) {
            return new JSONObject().put("avoir", false).put("msg", "Vente non annulée : pas d'avoir.");
        }
        Object[] l = verrouillerExistante(venteId);
        if (l == null || !(CERTIFIE.equals(l[0]) || AVOIR_ECHEC.equals(l[0]))) {
            return new JSONObject().put("avoir", false);
        }
        ComptesFneService.CompteTicket choix = compteTicket();
        // sans mode : ticket d'avant le reglage Production / Test, donc de Production
        ModeFne modeVente = ModeFne.TEST.name().equals(l[3]) ? ModeFne.TEST : ModeFne.PRODUCTION;
        if (choix.mode != null && choix.mode != modeVente) {
            if (modeVente == ModeFne.TEST) {
                // piece d'essai, sans valeur fiscale : rien a annuler en Production
                majAvoir(venteId, SANS_OBJET, null, null,
                        "Ticket de TEST sans valeur fiscale : aucun avoir à émettre.");
                return new JSONObject().put("avoir", false).put("statut", SANS_OBJET);
            }
            String motif = "Vente certifiée en Production, FNE en mode Test : repassez en Production, puis « Émettre l'avoir ».";
            majAvoir(venteId, AVOIR_ECHEC, null, null, motif);
            return new JSONObject().put("avoir", false).put("statut", AVOIR_ECHEC).put("msg", motif);
        }
        try {
            String fneId = (String) l[1];
            String brut = (String) l[2];
            JSONArray items = new JSONArray();
            JSONObject inv = brut == null ? null : new JSONObject(brut).optJSONObject("invoice");
            JSONArray src = inv == null ? null : inv.optJSONArray("items");
            for (int i = 0; src != null && i < src.length(); i++) {
                JSONObject it = src.getJSONObject(i);
                items.put(new JSONObject().put("id", it.optString("id")).put("quantity", it.optInt("quantity", 1)));
            }
            if (StringUtils.isEmpty(fneId) || items.length() == 0) {
                majAvoir(venteId, AVOIR_ECHEC, null, null, "Identifiants FNE de la vente absents : avoir impossible");
                return new JSONObject().put("avoir", false).put("statut", AVOIR_ECHEC);
            }
            Reponse rep = envoyer(new JSONObject().put("items", items).toString(), choix, fneId);
            if (rep.ok) {
                JSONObject json = new JSONObject(rep.corps);
                String ref = json.optString("reference", null);
                if (StringUtils.isNotEmpty(ref)) {
                    majAvoir(venteId, AVOIR_CERTIFIE, ref, json.optString("token", null), null);
                    return new JSONObject().put("avoir", true).put("statut", AVOIR_CERTIFIE).put("reference", ref);
                }
                rep = Reponse.echec("Réponse FNE de l'avoir incomplète");
            }
            majAvoir(venteId, AVOIR_ECHEC, null, null, rep.message);
            return new JSONObject().put("avoir", false).put("statut", AVOIR_ECHEC).put("msg", rep.message);
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "RNE : avoir de la vente " + venteId, e);
            majAvoir(venteId, AVOIR_ECHEC, null, null, "Erreur technique");
            return new JSONObject().put("avoir", false).put("statut", AVOIR_ECHEC);
        }
    }

    /* ---------- envoi ---------- */

    static final class Reponse {
        final boolean ok;
        final String corps;
        final String message;

        Reponse(boolean ok, String corps, String message) {
            this.ok = ok;
            this.corps = corps;
            this.message = message;
        }

        static Reponse echec(String m) {
            return new Reponse(false, null, m);
        }
    }

    /**
     * @param origine
     *            identifiant FNE de la vente pour un avoir, null pour une certification
     */
    private Reponse envoyer(String payload, ComptesFneService.CompteTicket choix, String origine) {
        String simulation = System.getProperty(PROP_SIMULATION);
        if (StringUtils.isNotEmpty(simulation)) {
            return simuler(simulation, payload);
        }
        CompteFne compte = choix.compte;
        if (compte == null) {
            return Reponse.echec(choix.motif);
        }
        String url = origine == null ? compte.getUrl() : compte.adresseAvoir(origine);
        Client client = ClientBuilder.newBuilder().connectTimeout(DELAI_CONNEXION_S, TimeUnit.SECONDS)
                .readTimeout(DELAI_LECTURE_S, TimeUnit.SECONDS).build();
        try {
            Response r = client.target(url).request().header("Authorization", compte.autorisation())
                    .accept(MediaType.APPLICATION_JSON).post(Entity.entity(payload, MediaType.APPLICATION_JSON_TYPE));
            int status = r.getStatus();
            String corps = r.readEntity(String.class);
            if (status >= 200 && status < 300) {
                return new Reponse(true, corps, null);
            }
            String msg = null;
            try {
                msg = new JSONObject(corps).optString("message", null);
            } catch (RuntimeException e) {
                // reponse non JSON
            }
            LOG.log(Level.WARNING, "RNE : refus FNE ({0})", status);
            return Reponse.echec("FNE (" + status + ") : " + compte.masquer(StringUtils.defaultString(msg, "erreur")));
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "RNE : FNE injoignable ({0})", e.getClass().getSimpleName());
            return Reponse.echec("FNE injoignable (pas d'internet ou plateforme indisponible)");
        } finally {
            client.close();
        }
    }

    /** Reponse simulee, au format de l'API FNE (reference, token = URL du QR, invoice.id, invoice.items[].id). */
    static Reponse simuler(String mode, String payload) {
        if ("horsligne".equalsIgnoreCase(mode)) {
            return Reponse.echec("FNE injoignable (pas d'internet ou plateforme indisponible)");
        }
        String id = UUID.randomUUID().toString();
        String ref = "SIM" + System.currentTimeMillis();
        JSONObject inv = new JSONObject().put("id", id);
        JSONArray items = new JSONArray();
        JSONArray src = new JSONObject(payload).optJSONArray("items");
        for (int i = 0; src != null && i < src.length(); i++) {
            items.put(new JSONObject().put("id", UUID.randomUUID().toString()).put("quantity",
                    src.getJSONObject(i).optInt("quantity", 1)));
        }
        inv.put("items", items);
        return new Reponse(true, new JSONObject().put("reference", ref).put("ncc", "SIMULATION")
                .put("token", "https://simulation.invalid/fne/verification/" + id).put("invoice", inv).toString(),
                null);
    }

    /* ---------- base ---------- */

    /** Compte de l'envoi. Une reponse simulee (serveur d'essai) n'est jamais notee ni imprimee comme de Production. */
    private ComptesFneService.CompteTicket compteTicket() {
        ComptesFneService.CompteTicket choix = comptesFne.pourTicket();
        return StringUtils.isEmpty(System.getProperty(PROP_SIMULATION)) ? choix
                : new ComptesFneService.CompteTicket(ModeFne.TEST, choix.compte, choix.motif);
    }

    private boolean estClose(String venteId) {
        List<?> l = em
                .createNativeQuery("SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = ?1")
                .setParameter(1, venteId).getResultList();
        return !l.isEmpty() && Constant.STATUT_IS_CLOSED.equals(l.get(0));
    }

    private MvtTransaction mouvement(String venteId) {
        List<MvtTransaction> l = em
                .createQuery("SELECT o FROM MvtTransaction o WHERE o.pkey = ?1", MvtTransaction.class)
                .setParameter(1, venteId).setMaxResults(1).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    @SuppressWarnings("unchecked")
    private List<RneCalcul.Ligne> lignes(String venteId) {
        List<Object[]> rows = em
                .createNativeQuery("SELECT p.int_CIP, p.str_NAME, d.int_QUANTITY, d.int_PRICE, "
                        + "COALESCE(d.int_PRICE_REMISE,0), COALESCE(d.valeurTva,0) FROM t_preenregistrement_detail d "
                        + "JOIN t_famille p ON p.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = ?1 "
                        + "ORDER BY d.dt_CREATED, d.lg_PREENREGISTREMENT_DETAIL_ID")
                .setParameter(1, venteId).getResultList();
        List<RneCalcul.Ligne> res = new ArrayList<>();
        for (Object[] r : rows) {
            res.add(new RneCalcul.Ligne((String) r[0], (String) r[1], entier(r[2]), entier(r[3]), entier(r[4]),
                    entier(r[5])));
        }
        return res;
    }

    private static int entier(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }

    @SuppressWarnings("unchecked")
    /** Serialise deux certifications ou deux avoirs simultanes d'une meme vente (verrou de ligne). */
    private Object[] verrouiller(String venteId) {
        Date now = new Date();
        em.createNativeQuery(
                "INSERT IGNORE INTO t_rne_vente (vente_id, statut, montant, essais, created_at, updated_at) "
                        + "VALUES (?1, ?2, 0, 0, ?3, ?3)")
                .setParameter(1, venteId).setParameter(2, NON_CERTIFIE).setParameter(3, now).executeUpdate();
        return verrouillerExistante(venteId);
    }

    /**
     * Lecture verrouillante : elle voit le dernier etat valide (une lecture simple verrait l'instantane de debut de
     * transaction, d'avant la certification faite par l'appel concurrent).
     */
    @SuppressWarnings("unchecked")
    private Object[] verrouillerExistante(String venteId) {
        List<Object[]> l = em
                .createNativeQuery(
                        "SELECT statut, fne_invoice_id, reponse, mode FROM t_rne_vente WHERE vente_id = ?1 FOR UPDATE")
                .setParameter(1, venteId).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /** Erreur technique : la vente reste visible comme non certifiee dans le suivi. */
    private void traceErreur(String venteId) {
        try {
            Date now = new Date();
            em.createNativeQuery("INSERT INTO t_rne_vente (vente_id, statut, montant, message, essais, created_at, "
                    + "updated_at) VALUES (?1, ?2, 0, ?3, 1, ?4, ?4) ON DUPLICATE KEY UPDATE message = ?3, "
                    + "essais = essais + 1, updated_at = ?4").setParameter(1, venteId).setParameter(2, NON_CERTIFIE)
                    .setParameter(3, "Erreur technique : vente non certifiée").setParameter(4, now).executeUpdate();
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "RNE : trace d'erreur de la vente " + venteId, e);
        }
    }

    private Object[] ligne(String venteId) {
        List<Object[]> l = em
                .createNativeQuery("SELECT statut, fne_invoice_id, reponse FROM t_rne_vente WHERE vente_id = ?1")
                .setParameter(1, venteId).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    private void enregistrer(String venteId, String statut, String mode, int montant, String moyen, String reference,
            String qr, String fneId, String reponse, String message) {
        Date now = new Date();
        em.createNativeQuery("INSERT INTO t_rne_vente (vente_id, statut, montant, moyen_paiement, reference, qr_url, "
                + "fne_invoice_id, reponse, message, essais, created_at, updated_at, mode) "
                + "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10, ?10, ?11) ON DUPLICATE KEY UPDATE mode = ?11, statut = ?2, "
                + "montant = ?3, moyen_paiement = ?4, reference = ?5, qr_url = ?6, fne_invoice_id = ?7, reponse = ?8, "
                + "message = ?9, essais = essais + 1, updated_at = ?10").setParameter(1, venteId)
                .setParameter(2, statut).setParameter(3, montant).setParameter(4, moyen).setParameter(5, reference)
                .setParameter(6, qr).setParameter(7, fneId).setParameter(8, reponse)
                .setParameter(9, StringUtils.left(message, 500)).setParameter(10, now).setParameter(11, mode)
                .executeUpdate();
    }

    private void majAvoir(String venteId, String statut, String ref, String qr, String message) {
        em.createNativeQuery("UPDATE t_rne_vente SET statut = ?2, avoir_reference = ?3, avoir_qr_url = ?4, "
                + "avoir_message = ?5, updated_at = ?6 WHERE vente_id = ?1").setParameter(1, venteId)
                .setParameter(2, statut).setParameter(3, ref).setParameter(4, qr)
                .setParameter(5, StringUtils.left(message, 500)).setParameter(6, new Date()).executeUpdate();
    }

    /* ---------- lecture : recu et ecran de suivi ---------- */

    /** Donnees du recu RNE d'une vente ; null si la vente n'a pas de ligne RNE (parametre a 0, ou sans objet). */
    @SuppressWarnings("unchecked")
    public RneRecu.Donnees donneesRecu(String venteId) {
        List<Object[]> l = em
                .createNativeQuery("SELECT r.statut, r.reference, r.qr_url, r.fne_invoice_id, r.montant, "
                        + "r.moyen_paiement, p.str_REF_TICKET, p.dt_UPDATED, r.mode FROM t_rne_vente r "
                        + "JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = r.vente_id WHERE r.vente_id = ?1")
                .setParameter(1, venteId).getResultList();
        if (l.isEmpty() || SANS_OBJET.equals(l.get(0)[0])) {
            return null;
        }
        Object[] r = l.get(0);
        RneRecu.Donnees d = new RneRecu.Donnees();
        d.certifie = CERTIFIE.equals(r[0]) || String.valueOf(r[0]).startsWith("AVOIR");
        d.reference = (String) r[1];
        d.qrUrl = (String) r[2];
        d.idTransaction = (String) r[3];
        d.montant = entier(r[4]);
        d.moyenPaiement = (String) r[5];
        d.ticketCaisse = (String) r[6];
        d.date = (Date) r[7];
        TOfficine o = em.find(TOfficine.class, Constant.OFFICINE);
        if (o != null) {
            d.etablissement = o.getStrNOMCOMPLET();
            d.adresse = o.getStrADRESSSEPOSTALE();
            d.regime = o.getStrREGISTREIMPOSITION();
            d.telephone = o.getStrPHONE();
            d.ncc = o.getStrCOMPTECONTRIBUABLE();
        }
        d.test = ModeFne.TEST.name().equals(r[8]);
        ComptesFneService.CompteTicket choix = compteTicket();
        // point de vente du compte de cet envoi ; l'autre compte n'est pas affiche a sa place
        d.pointDeVente = choix.compte == null || choix.compte.estTest() != d.test ? null
                : choix.compte.getPointDeVente();
        return d;
    }

    /** Ventes RNE pour l'ecran de suivi : par defaut celles qui ne sont pas certifiees ou dont l'avoir a echoue. */
    @SuppressWarnings("unchecked")
    public JSONObject lister(String statut, Date du, Date au) {
        StringBuilder sql = new StringBuilder("SELECT r.vente_id, r.statut, r.montant, r.moyen_paiement, r.reference, "
                + "r.message, r.essais, r.created_at, r.updated_at, p.str_REF_TICKET, r.avoir_reference, "
                + "r.avoir_message, r.mode FROM t_rne_vente r LEFT JOIN t_preenregistrement p "
                + "ON p.lg_PREENREGISTREMENT_ID = r.vente_id WHERE r.created_at >= ?1 AND r.created_at < ?2 ");
        if (StringUtils.isEmpty(statut) || "A_TRAITER".equals(statut)) {
            sql.append("AND r.statut IN ('" + NON_CERTIFIE + "','" + AVOIR_ECHEC + "') ");
        } else if (!"TOUS".equals(statut)) {
            sql.append("AND r.statut = ?3 ");
        }
        sql.append("ORDER BY r.created_at DESC LIMIT 2000");
        javax.persistence.Query q = em.createNativeQuery(sql.toString()).setParameter(1, du).setParameter(2, au);
        if (sql.indexOf("?3") > 0) {
            q.setParameter(3, statut);
        }
        JSONArray data = new JSONArray();
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm");
        for (Object[] r : (List<Object[]>) q.getResultList()) {
            data.put(new JSONObject().put("venteId", r[0]).put("statut", r[1]).put("montant", entier(r[2]))
                    .put("moyenPaiement", RneRecu.libellePaiement((String) r[3]))
                    .put("reference", StringUtils.defaultString((String) r[4]))
                    .put("message", StringUtils.defaultString((String) r[5])).put("essais", entier(r[6]))
                    .put("creeLe", r[7] == null ? "" : f.format((Date) r[7]))
                    .put("majLe", r[8] == null ? "" : f.format((Date) r[8]))
                    .put("ticket", StringUtils.defaultString((String) r[9]))
                    .put("avoirReference", StringUtils.defaultString((String) r[10]))
                    .put("avoirMessage", StringUtils.defaultString((String) r[11]))
                    .put("mode", StringUtils.defaultString((String) r[12])));
        }
        ModeFne actif = compteTicket().mode;
        return new JSONObject().put("actif", actif()).put("modeFne", actif == null ? "" : actif.name())
                .put("data", data).put("total", data.length());
    }

    /** Statut RNE d'une vente (lecture seule), pour les tests et l'ecran. */
    public String statut(String venteId) {
        Object[] l = ligne(venteId);
        return l == null ? null : Objects.toString(l[0]);
    }
}
