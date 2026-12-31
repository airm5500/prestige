package rest.service.impl;

import dal.Notification;
import dal.NotificationClient;
import dal.TClient;
import dal.TUser;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.ejb.Asynchronous;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.SmsService;
import rest.service.WhatsAppService;
import util.TelephoneCi;
import util.whatsapp.WhatsAppCompte;
import util.whatsapp.PieceJointe;
import util.whatsapp.WhatsAppEnvoi;
import util.whatsapp.WhatsAppWebhook;

/**
 * WhatsApp (plan d'octobre, section 4.2, lot L10). Les comptes et leurs secrets restent cote serveur ; le journal ne
 * garde ni le texte des messages ni les jetons ; les journaux du serveur ne citent que des identifiants et des statuts.
 */
@Stateless
public class WhatsAppServiceImpl implements WhatsAppService {

    private static final Logger LOG = Logger.getLogger(WhatsAppServiceImpl.class.getName());

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @EJB
    private SmsService smsService;

    @Resource
    private SessionContext contexte;

    /* ------------------------------------------------------------------ comptes */

    @SuppressWarnings("unchecked")
    WhatsAppCompte compte(String mode) {
        List<Object[]> r = em.createNativeQuery("SELECT mode, actif, mode_test, api_version, phone_number_id, waba_id,"
                + " access_token, verify_token, app_secret, modele_nom, modele_langue, web_url, web_jeton, web_repertoire"
                + " FROM whatsapp_compte WHERE mode = ?1").setParameter(1, mode).getResultList();
        if (r.isEmpty()) {
            return null;
        }
        Object[] l = r.get(0);
        WhatsAppCompte c = new WhatsAppCompte();
        c.mode = (String) l[0];
        c.actif = vrai(l[1]);
        c.modeTest = vrai(l[2]);
        c.apiVersion = (String) l[3];
        c.phoneNumberId = (String) l[4];
        c.wabaId = (String) l[5];
        c.accessToken = (String) l[6];
        c.verifyToken = (String) l[7];
        c.appSecret = (String) l[8];
        c.modeleNom = (String) l[9];
        c.modeleLangue = (String) l[10];
        c.webUrl = (String) l[11];
        c.webJeton = (String) l[12];
        c.webRepertoire = (String) l[13];
        return c;
    }

    @Override
    public String modeDefaut() {
        String v = parametre(MODE_DEFAUT, WhatsAppCompte.API);
        return WhatsAppCompte.WEB.equalsIgnoreCase(StringUtils.trimToEmpty(v)) ? WhatsAppCompte.WEB
                : WhatsAppCompte.API;
    }

    @Override
    public JSONObject comptes() {
        JSONArray a = new JSONArray();
        for (String m : new String[] { WhatsAppCompte.API, WhatsAppCompte.WEB }) {
            WhatsAppCompte c = compte(m);
            if (c != null) {
                a.put(c.publique());
            }
        }
        return new JSONObject().put("success", true).put("modeDefaut", modeDefaut()).put("comptes", a);
    }

    @Override
    public JSONObject enregistrer(String mode, JSONObject s, TUser operateur) {
        String m = StringUtils.upperCase(StringUtils.trimToEmpty(mode));
        WhatsAppCompte c = compte(m);
        if (c == null) {
            return refus("Mode WhatsApp inconnu.");
        }
        JSONObject in = s == null ? new JSONObject() : s;
        c.actif = in.optBoolean("actif", c.actif);
        c.modeTest = in.optBoolean("modeTest", c.modeTest);
        c.apiVersion = texte(in, "apiVersion", c.apiVersion, 10);
        c.phoneNumberId = texte(in, "phoneNumberId", c.phoneNumberId, 40);
        c.wabaId = texte(in, "wabaId", c.wabaId, 40);
        c.modeleNom = texte(in, "modeleNom", c.modeleNom, 100);
        c.modeleLangue = texte(in, "modeleLangue", c.modeleLangue, 10);
        c.webUrl = texte(in, "webUrl", c.webUrl, 300);
        c.webRepertoire = texte(in, "webRepertoire", c.webRepertoire, 300);
        if (StringUtils.isNotBlank(c.webUrl) && !c.webUrl.matches("(?i)https?://.+")) {
            return refus("L'adresse du service WhatsApp Web doit commencer par http:// ou https://.");
        }
        /* secrets : ecriture seule ; vide = inchange */
        c.accessToken = secret(in, "accessToken", c.accessToken, 1000);
        c.verifyToken = secret(in, "verifyToken", c.verifyToken, 200);
        c.appSecret = secret(in, "appSecret", c.appSecret, 200);
        c.webJeton = secret(in, "webJeton", c.webJeton, 300);
        JSONArray effacer = in.optJSONArray("effacer");
        for (int i = 0; effacer != null && i < effacer.length(); i++) {
            switch (effacer.optString(i)) {
            case "accessToken":
                c.accessToken = null;
                break;
            case "verifyToken":
                c.verifyToken = null;
                break;
            case "appSecret":
                c.appSecret = null;
                break;
            case "webJeton":
                c.webJeton = null;
                break;
            default:
                break;
            }
        }
        if (c.actif && !c.modeTest && !c.pret()) {
            return refus(WhatsAppCompte.API.equals(m)
                    ? "Pour envoyer réellement : identifiant du numéro et jeton d'accès sont nécessaires."
                    : "Pour envoyer réellement : adresse et jeton du service WhatsApp Web sont nécessaires.");
        }
        em.createNativeQuery("UPDATE whatsapp_compte SET actif = ?1, mode_test = ?2, api_version = ?3,"
                + " phone_number_id = ?4, waba_id = ?5, access_token = ?6, verify_token = ?7, app_secret = ?8,"
                + " modele_nom = ?9, modele_langue = ?10, web_url = ?11, web_jeton = ?12, web_repertoire = ?15,"
                + " updated_at = NOW()," + " updated_by = ?13 WHERE mode = ?14").setParameter(1, c.actif ? 1 : 0)
                .setParameter(2, c.modeTest ? 1 : 0).setParameter(3, c.apiVersion).setParameter(4, c.phoneNumberId)
                .setParameter(5, c.wabaId).setParameter(6, c.accessToken).setParameter(7, c.verifyToken)
                .setParameter(8, c.appSecret).setParameter(9, c.modeleNom).setParameter(10, c.modeleLangue)
                .setParameter(11, c.webUrl).setParameter(12, c.webJeton)
                .setParameter(13, operateur == null ? null : operateur.getLgUSERID()).setParameter(14, m)
                .setParameter(15, c.webRepertoire).executeUpdate();
        if (in.optBoolean("defaut", false)) {
            em.createNativeQuery("UPDATE t_parameters SET str_VALUE = ?1 WHERE str_KEY = ?2").setParameter(1, m)
                    .setParameter(2, MODE_DEFAUT).executeUpdate();
        }
        WhatsAppWebServiceImpl.oublierEtat(); // adresse ou dossier changes : la banniere se recalcule tout de suite
        LOG.log(Level.INFO, "Compte WhatsApp {0} enregistre (actif={1}, test={2})",
                new Object[] { m, c.actif, c.modeTest });
        return comptes().put("message", "Compte WhatsApp " + m + " enregistré.");
    }

    /* ------------------------------------------------------------------ envoi */

    @Override
    public JSONObject tester(String numero, String texte, TUser operateur) {
        TelephoneCi.Resultat tel = TelephoneCi.controler(numero);
        if (!tel.isValide()) {
            return refus("Numéro invalide : " + tel.getMotif() + ".");
        }
        WhatsAppCompte c = compte(modeDefaut());
        WhatsAppEnvoi.Resultat r = WhatsAppEnvoi.envoyer(c, tel.getInternational(),
                StringUtils.defaultIfBlank(texte, "Message d'essai de la pharmacie."));
        journaliser(null, null, tel.getLocal(), c == null ? modeDefaut() : c.mode, r, false,
                rest.service.impl.whatsapp.OrigineEnvoi.ESSAI, operateur == null ? null : operateur.getLgUSERID());
        LOG.log(Level.INFO, "Essai WhatsApp ({0}) : {1}",
                new Object[] { modeDefaut(), r.accepte ? "accepte" : "refuse" });
        return new JSONObject()
                .put("success", r.accepte).put("simule", r.simule).put("mode",
                        modeDefaut())
                .put("message", r.accepte ? (r.simule ? "Message simulé (mode test) : aucun envoi réel."
                        : accepte(r, "Message accepté par WhatsApp.")) : "Envoi refusé : " + r.erreur);
    }

    @Override
    public JSONObject envoyerTexte(String numero, String texte, String origine, String userId) {
        TelephoneCi.Resultat tel = TelephoneCi.controler(numero);
        if (!tel.isValide()) {
            return refus("Numéro invalide : " + tel.getMotif() + ".").put("statut", "ECHEC");
        }
        WhatsAppCompte c = compte(modeDefaut());
        WhatsAppEnvoi.Resultat r = WhatsAppEnvoi.envoyer(c, tel.getInternational(), texte);
        journaliser(null, null, tel.getLocal(), c == null ? modeDefaut() : c.mode, r, false,
                rest.service.impl.whatsapp.OrigineEnvoi.valide(origine), userId);
        String statut = r.statut();
        return new JSONObject()
                .put("success", r.accepte).put("simule", r.simule).put("statut",
                        statut)
                .put("message", r.accepte ? (r.simule ? "Message simulé (mode test) : aucun envoi réel."
                        : accepte(r, "Message accepté par WhatsApp.")) : "Envoi refusé : " + r.erreur);
    }

    @Override
    public JSONObject envoyerNotification(String notificationId, boolean repliSms) {
        Notification n = em.find(Notification.class, notificationId);
        if (n == null) {
            return refus("Notification introuvable.");
        }
        WhatsAppCompte c = compte(modeDefaut());
        /* retour du 24/10 : piece jointe de la campagne a laquelle appartient la notification */
        PieceJointe piece = pieceDeLaCampagne(notificationId);
        /* plan du 09/11, point 13 : origine (campagne ou rappel) et utilisateur qui a declenche l'envoi */
        String origine = deCampagne(notificationId) ? rest.service.impl.whatsapp.OrigineEnvoi.CAMPAGNE
                : rest.service.impl.whatsapp.OrigineEnvoi.RAPPEL;
        /* plan du 21/11, point 11 : message d'avoir */
        if (n.getCategorieNotification() != null && dal.enumeration.TypeNotification.AVOIR_PRODUIT.name()
                .equals(n.getCategorieNotification().getName())) {
            origine = rest.service.impl.whatsapp.OrigineEnvoi.AVOIR;
        }
        String auteur = n.getUser() == null ? null : n.getUser().getLgUSERID();
        int envoyes = 0;
        List<NotificationClient> nonServis = new ArrayList<>();
        for (NotificationClient nc : n.getNotificationClients()) {
            TClient tc = nc.getClient();
            if (tc == null) {
                continue;
            }
            /* plan avoir du 08/11, point 4 : str_TELEPHONE, a defaut l'ancien champ adresse (util.TelephoneClient) */
            TelephoneCi.Resultat tel = util.TelephoneClient.controler(tc);
            Boolean consent = consentWhatsApp(tc.getLgCLIENTID());
            WhatsAppEnvoi.Resultat r;
            if (Boolean.FALSE.equals(consent)) {
                r = WhatsAppEnvoi.Resultat.refuse("Le client a refusé WhatsApp");
            } else if (!tel.isValide()) {
                r = WhatsAppEnvoi.Resultat.refuse("Numéro invalide");
            } else {
                r = WhatsAppEnvoi.envoyer(c, tel.getInternational(), n.getMessage(), piece);
            }
            boolean repli = !r.accepte && repliSms && !Boolean.FALSE.equals(tc.getBoolCONSENTSMS());
            journaliser(n.getId(), tc.getLgCLIENTID(), tel.isValide() ? tel.getLocal() : null,
                    c == null ? modeDefaut() : c.mode, r, repli, origine, auteur);
            if (r.accepte) {
                envoyes++;
            } else if (repli) {
                nonServis.add(nc);
            }
        }
        String repliId = null;
        if (!nonServis.isEmpty()) {
            Notification s = new Notification();
            s.setCategorieNotification(n.getCategorieNotification());
            s.setMessage(n.getMessage());
            s.setUser(n.getUser());
            s.entityRef(n.getEntityRef());
            for (NotificationClient nc : nonServis) {
                s.getNotificationClients().add(new NotificationClient(nc.getClient(), s));
            }
            em.persist(s);
            em.flush();
            repliId = s.getId();
            /* plan du 21/11, point 11 : le repli SMS d'un message d'avoir porte les memes ventes */
            AvoirMessage.copierLiens(em, n.getId(), repliId);
        }
        LOG.log(Level.INFO, "WhatsApp notification {0} : {1} envoye(s), {2} en repli SMS",
                new Object[] { notificationId, envoyes, nonServis.size() });
        return new JSONObject().put("success", true).put("envoyes", envoyes).put("repli", nonServis.size())
                .put("repliNotificationId", repliId == null ? JSONObject.NULL : repliId);
    }

    /** Demande du 24/12 : un message remis a WhatsApp Web n'est pas encore parti ; l'ecran le dit, avec son depart. */
    private String accepte(WhatsAppEnvoi.Resultat r, String parti) {
        return r.enFile ? "Message en attente d'envoi. " + departPrevu() + "." : parti;
    }

    @Override
    @SuppressWarnings("unchecked")
    public String departPrevu() {
        List<Object> l = em.createNativeQuery("SELECT web_regles FROM whatsapp_compte WHERE mode = 'WEB'")
                .getResultList();
        JSONObject s = null;
        try {
            s = l.isEmpty() || l.get(0) == null ? null : new JSONObject(String.valueOf(l.get(0)));
        } catch (RuntimeException e) {
            s = null; // regles illisibles : celles par defaut
        }
        return util.whatsapp.DepartWhatsApp.prevu(WhatsAppWebServiceImpl.normaliser(s), java.time.LocalDateTime.now());
    }

    /** Plan du 09/11, point 13 : la notification appartient-elle a une campagne ? */
    @SuppressWarnings("unchecked")
    private boolean deCampagne(String notificationId) {
        return !em.createNativeQuery("SELECT 1 FROM t_campagne_ligne WHERE lg_NOTIFICATION_ID = ?1")
                .setParameter(1, notificationId).setMaxResults(1).getResultList().isEmpty();
    }

    /** Piece jointe de la campagne d'une notification, ou null (pas de campagne, ou campagne sans piece). */
    @SuppressWarnings("unchecked")
    private PieceJointe pieceDeLaCampagne(String notificationId) {
        List<Object[]> r = em
                .createNativeQuery("SELECT c.piece_jointe_type, c.piece_jointe_mime, c.piece_jointe_nom,"
                        + " c.piece_jointe FROM t_campagne_ligne l JOIN t_campagne c ON c.id = l.campagne_id"
                        + " WHERE l.lg_NOTIFICATION_ID = ?1 AND c.piece_jointe IS NOT NULL")
                .setParameter(1, notificationId).setMaxResults(1).getResultList();
        if (r.isEmpty()) {
            return null;
        }
        Object[] l = r.get(0);
        return new PieceJointe((String) l[0], (String) l[1], (String) l[2], (byte[]) l[3]);
    }

    @Override
    @Asynchronous
    public void envoyerNotificationAsync(String notificationId, boolean repliSms) {
        try {
            JSONObject r = contexte.getBusinessObject(WhatsAppService.class).envoyerNotification(notificationId,
                    repliSms);
            String repli = r.optString("repliNotificationId", null);
            if (StringUtils.isNotBlank(repli) && !"null".equals(repli)) {
                smsService.sendSMSById(repli);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Envoi WhatsApp de la notification " + notificationId, e);
        }
    }

    /**
     * Une ligne du journal des envois (jamais le texte du message). Plan du 09/11, point 13 : avec l'origine de l'envoi
     * et l'utilisateur qui l'a declenche.
     */
    private void journaliser(String notificationId, String clientId, String telephone, String mode,
            WhatsAppEnvoi.Resultat r, boolean repli, String origine, String userId) {
        em.createNativeQuery("INSERT INTO whatsapp_message (id, notification_id, client_id, telephone, mode, simule,"
                + " statut, message_id, erreur, repli_sms, created_at, updated_at, origine, utilisateur_id)"
                + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, NOW(), NOW(), ?11, ?12)")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, notificationId).setParameter(3, clientId)
                .setParameter(4, telephone).setParameter(5, mode).setParameter(6, r.simule ? 1 : 0)
                .setParameter(7, r.statut()).setParameter(8, r.messageId).setParameter(9, r.erreur)
                .setParameter(10, repli ? 1 : 0).setParameter(11, origine).setParameter(12, userId).executeUpdate();
    }

    /* ------------------------------------------------------------------ fils de discussion (demande du 25/10) */

    @Override
    public JSONObject repondreDiscussion(String numero, String texte, PieceJointe piece, String userId) {
        return envoyerDansLeFil(numero, texte, piece, userId, true, rest.service.impl.whatsapp.OrigineEnvoi.DISCUSSION);
    }

    /**
     * Plan avoir du 08/11, point 10 : la reponse a un avis client part par le meme envoi que les discussions (mode par
     * defaut, donc WhatsApp Web quand c'est le compte actif) et entre dans le fil du client avec son statut. Le texte,
     * deja ecrit pour ce client, n'est pas personnalise.
     */
    @Override
    public JSONObject repondreAvis(String numero, String texte, String userId) {
        return envoyerDansLeFil(numero, texte, null, userId, false, rest.service.impl.whatsapp.OrigineEnvoi.AVIS);
    }

    @Override
    public JSONObject envoyerDocument(String numero, String legende, PieceJointe piece, String origine, String userId) {
        if (piece == null) {
            return refus("Aucun document à envoyer.");
        }
        String o = rest.service.impl.whatsapp.OrigineEnvoi.valide(origine);
        return envoyerDansLeFil(numero, legende, piece, userId, false,
                o != null ? o : rest.service.impl.whatsapp.OrigineEnvoi.DISCUSSION);
    }

    @SuppressWarnings("unchecked")
    private JSONObject envoyerDansLeFil(String numero, String texte, PieceJointe piece, String userId, boolean modele,
            String origine) {
        String refus = rest.service.impl.whatsapp.DiscussionRegles.refusReponse(texte, piece != null);
        if (refus != null) {
            return refus(refus);
        }
        rest.service.impl.whatsapp.DiscussionStockage.Rattachement r = rest.service.impl.whatsapp.DiscussionStockage
                .rattacher(em, numero);
        if (r == null) {
            return refus("Numéro invalide.");
        }
        /* le client a demande l'arret : on ne lui ecrit plus, meme en reponse */
        List<Object> stop = em
                .createNativeQuery("SELECT lg_CLIENT_ID FROM t_client WHERE bool_CONSENT_WHATSAPP = 0"
                        + " AND REPLACE(REPLACE(REPLACE(str_ADRESSE,' ',''),'.',''),'-','') LIKE ?1")
                .setParameter(1, "%" + r.numero.substring(2)).getResultList();
        for (Object id : stop) {
            String adresse = (String) em.createNativeQuery("SELECT str_ADRESSE FROM t_client WHERE lg_CLIENT_ID = ?1")
                    .setParameter(1, id).getSingleResult();
            TelephoneCi.Resultat t = TelephoneCi.controler(adresse);
            if (t.isValide() && t.getLocal().equals(r.numero)) {
                return refus(
                        "Ce client a demandé l'arrêt des messages WhatsApp (STOP) : la réponse n'est pas envoyée.");
            }
        }
        if (piece != null) {
            String r2 = PieceJointe.refusCanal("WHATSAPP", modeDefaut());
            if (r2 != null) {
                return refus(r2);
            }
        }
        WhatsAppCompte c = compte(modeDefaut());
        String t = rest.service.impl.whatsapp.DiscussionRegles
                .nettoyer(modele ? personnaliser(texte, r.clientId) : texte);
        WhatsAppEnvoi.Resultat res = WhatsAppEnvoi.envoyer(c, TelephoneCi.controler(r.numero).getInternational(), t,
                piece);
        journaliser(null, r.clientId, r.numero, c == null ? modeDefaut() : c.mode, res, false, origine, userId);
        rest.service.impl.whatsapp.DiscussionStockage.sortant(em, r, t, piece == null ? null : piece.nomFichier,
                piece == null ? "TEXTE" : ("IMAGE".equalsIgnoreCase(piece.type) ? "IMAGE" : "DOCUMENT"), res, userId);
        String statut = res.statut();
        return new JSONObject().put("success", res.accepte).put("simule", res.simule).put("statut", statut)
                .put("messageId", res.messageId == null ? JSONObject.NULL : res.messageId).put("message",
                        res.accepte
                                ? (res.simule ? "Réponse simulée (mode test) : aucun envoi réel."
                                        : accepte(res, "Réponse acceptée par WhatsApp."))
                                : "Envoi refusé : " + res.erreur);
    }

    /** Variables d'un modele ({prenom}, {nom}, {client}, {officine}, {telephone_officine}) remplacees si presentes. */
    @SuppressWarnings("unchecked")
    private String personnaliser(String texte, String clientId) {
        if (texte == null || !texte.contains("{")) {
            return texte;
        }
        String nom = "", prenom = "", officine = "", telOfficine = "";
        if (clientId != null) {
            List<Object[]> c = em
                    .createNativeQuery("SELECT str_LAST_NAME, str_FIRST_NAME FROM t_client WHERE lg_CLIENT_ID = ?1")
                    .setParameter(1, clientId).getResultList();
            if (!c.isEmpty()) {
                nom = StringUtils.defaultString((String) c.get(0)[0]);
                prenom = StringUtils.defaultString((String) c.get(0)[1]);
            }
        }
        List<Object[]> o = em.createNativeQuery("SELECT str_NOM_COMPLET, str_PHONE FROM t_officine LIMIT 1")
                .getResultList();
        if (!o.isEmpty()) {
            officine = StringUtils.defaultString((String) o.get(0)[0]);
            telOfficine = StringUtils.defaultString((String) o.get(0)[1]);
        }
        return util.MessageModele.personnaliser(texte,
                util.MessageModele.valeurs(nom, prenom, "", officine, telOfficine, ""));
    }

    /* ------------------------------------------------------------------ webhooks */

    @Override
    public String verifierWebhook(String mode, String jeton, String challenge) {
        WhatsAppCompte c = compte(WhatsAppCompte.API);
        return WhatsAppWebhook.verifierAbonnement(mode, jeton, challenge, c == null ? null : c.verifyToken);
    }

    @Override
    public boolean webhookMeta(String corpsBrut, String signature) {
        WhatsAppCompte c = compte(WhatsAppCompte.API);
        if (c == null || !WhatsAppWebhook.signatureValide(c.appSecret, corpsBrut, signature)) {
            LOG.log(Level.WARNING, "Webhook WhatsApp refuse : signature absente ou invalide");
            return false;
        }
        WhatsAppWebhook.Contenu contenu;
        try {
            contenu = WhatsAppWebhook.analyser(new JSONObject(corpsBrut));
        } catch (RuntimeException e) {
            return false;
        }
        appliquer(contenu);
        return true;
    }

    @Override
    public JSONObject webhookWeb(String corpsBrut, String jeton) {
        WhatsAppCompte c = compte(WhatsAppCompte.WEB);
        if (c == null || StringUtils.isBlank(c.webJeton) || jeton == null
                || !java.security.MessageDigest.isEqual(
                        c.webJeton.trim().getBytes(java.nio.charset.StandardCharsets.UTF_8),
                        jeton.trim().getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
            LOG.log(Level.WARNING, "Webhook WhatsApp Web refuse : jeton absent ou invalide");
            return null;
        }
        try {
            JSONObject o = new JSONObject(corpsBrut);
            /*
             * sante de la reception rapportee par le service (demande du 25/10) : OK ou DEGRADE, raison fixe du service
             */
            JSONObject sante = o.optJSONObject("sante");
            if (sante != null) {
                String et = "DEGRADE".equals(sante.optString("sante")) ? "DEGRADE" : "OK";
                em.createNativeQuery("UPDATE whatsapp_compte SET sante = ?1, sante_raison = ?2, sante_maj = NOW()"
                        + " WHERE mode = 'WEB'").setParameter(1, et)
                        .setParameter(2,
                                "DEGRADE".equals(et) ? StringUtils.left(sante.optString("raisonSante", ""), 255) : null)
                        .executeUpdate();
                LOG.log(Level.INFO, "Webhook WhatsApp Web : sante de la reception {0}", et);
            }
            /*
             * meme forme que Meta, plus simple : {statuts:[{id, statut, erreur}], entrants:[{numero, texte, type, nom,
             * id}]}
             */
            JSONObject meta = new JSONObject();
            JSONObject value = new JSONObject();
            JSONArray statuses = new JSONArray();
            JSONArray st = o.optJSONArray("statuts");
            for (int i = 0; st != null && i < st.length(); i++) {
                JSONObject s = st.getJSONObject(i);
                JSONObject x = new JSONObject().put("id", s.optString("id")).put("status", s.optString("statut"));
                if (StringUtils.isNotBlank(s.optString("erreur"))) {
                    x.put("errors",
                            new JSONArray().put(new JSONObject().put("code", "").put("title", s.optString("erreur"))));
                }
                statuses.put(x);
            }
            JSONArray messages = new JSONArray(), contacts = new JSONArray();
            JSONArray en = o.optJSONArray("entrants");
            for (int i = 0; en != null && i < en.length(); i++) {
                JSONObject e = en.getJSONObject(i);
                String type = StringUtils.defaultIfBlank(e.optString("type"), "TEXTE").toLowerCase();
                JSONObject m = new JSONObject().put("from", e.optString("numero"))
                        .put("type", "texte".equals(type) ? "text" : type)
                        .put("text", new JSONObject().put("body", e.optString("texte")));
                if (StringUtils.isNotBlank(e.optString("id"))) {
                    m.put("id", e.optString("id"));
                }
                messages.put(m);
                if (StringUtils.isNotBlank(e.optString("nom"))) {
                    contacts.put(new JSONObject().put("wa_id", e.optString("numero")).put("profile",
                            new JSONObject().put("name", e.optString("nom"))));
                }
            }
            value.put("statuses", statuses).put("messages", messages).put("contacts", contacts);
            meta.put("entry", new JSONArray()
                    .put(new JSONObject().put("changes", new JSONArray().put(new JSONObject().put("value", value)))));
            return new JSONObject().put("inconnus", new JSONArray(appliquer(WhatsAppWebhook.analyser(meta))));
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * Applique les statuts et les messages recus. Rend les identifiants des messages que Prestige ne connait pas
     * (encore) : le rapport du service peut arriver avant l'enregistrement du message ; le service le rejoue.
     */
    private List<String> appliquer(WhatsAppWebhook.Contenu contenu) {
        List<String> inconnus = new ArrayList<>();
        int statuts = 0;
        for (WhatsAppWebhook.Statut s : contenu.statuts) {
            String statut = statutJournal(s.statut);
            if (statut == null || StringUtils.isBlank(s.messageId)) {
                continue;
            }
            int maj = em
                    .createNativeQuery("UPDATE whatsapp_message SET statut = ?1, erreur = COALESCE(?2, erreur),"
                            + " updated_at = NOW() WHERE message_id = ?3 AND " + avanceSql("statut", "?1"))
                    .setParameter(1, statut).setParameter(2, s.erreur).setParameter(3, s.messageId).executeUpdate();
            statuts += maj;
            rest.service.impl.whatsapp.DiscussionStockage.statut(em, s.messageId, statut);
            if (maj == 0 && em.createNativeQuery("SELECT 1 FROM whatsapp_message WHERE message_id = ?1")
                    .setParameter(1, s.messageId).setMaxResults(1).getResultList().isEmpty()) {
                inconnus.add(s.messageId);
            }
        }
        int desinscrits = 0, gardes = 0;
        for (WhatsAppWebhook.Entrant e : contenu.entrants) {
            if (e.stop) {
                desinscrits += desinscrire(e.numero);
            }
            /* fils de discussion (demande du 25/10) : chaque message recu est garde dans le fil du client */
            if (rest.service.impl.whatsapp.DiscussionStockage.recevoir(em, e)) {
                gardes++;
            }
        }
        /* ni texte ni numero dans le journal : seulement des nombres */
        LOG.log(Level.INFO, "Webhook WhatsApp : {0} statut(s), {1} desinscription(s), {2} message(s) recu(s) garde(s)",
                new Object[] { statuts, desinscrits, gardes });
        return inconnus;
    }

    /*
     * Plan du 09/11, point 14 : les accuses de Meta arrivent dans le desordre (un « sent » en retard apres « read ») ;
     * un statut ne recule jamais : ENVOYE < ECHEC < DELIVRE < LU. Les autres etats (SIMULE, EN_ATTENTE...) valent 0.
     */
    static final String[] ORDRE_STATUTS = { "ENVOYE", "ECHEC", "DELIVRE", "LU" };

    static int rangStatut(String statut) {
        for (int i = 0; i < ORDRE_STATUTS.length; i++) {
            if (ORDRE_STATUTS[i].equals(statut)) {
                return i + 1;
            }
        }
        return 0;
    }

    /** Condition SQL : le nouveau statut est plus avance que celui en base (meme ordre que rangStatut). */
    public static String avanceSql(String colonne, String nouveau) {
        return "(" + rangSql(colonne) + ") < (" + rangSql(nouveau) + ")";
    }

    static String rangSql(String expression) {
        StringBuilder b = new StringBuilder("CASE COALESCE(").append(expression).append(", '')");
        for (int i = 0; i < ORDRE_STATUTS.length; i++) {
            b.append(" WHEN '").append(ORDRE_STATUTS[i]).append("' THEN ").append(i + 1);
        }
        return b.append(" ELSE 0 END").toString();
    }

    static String statutJournal(String statutMeta) {
        switch (StringUtils.defaultString(statutMeta).toLowerCase()) {
        case "sent":
            return "ENVOYE";
        case "delivered":
            return "DELIVRE";
        case "read":
            return "LU";
        case "failed":
            return "ECHEC";
        default:
            return null;
        }
    }

    /**
     * « STOP » : le consentement WhatsApp de chaque client portant ce numero passe a 0. Un STOP envoye depuis l'ancien
     * identifiant a 8 chiffres (225 + 8 chiffres) vaut pour le numero a 10 chiffres correspondant, s'il est seul
     * (retour du 24/10, repris du CRM) ; sinon il etait ignore et le client continuait de recevoir les messages.
     */
    @SuppressWarnings("unchecked")
    private int desinscrire(String numero) {
        TelephoneCi.Resultat tel = TelephoneCi.controler(numero);
        String huit = tel.isValide() ? null : TelephoneCi.ancienIdentifiant(numero);
        if (!tel.isValide() && huit == null) {
            return 0;
        }
        /*
         * le numero est cherche dans l'adresse et dans le telephone de la fiche ; les 8 derniers chiffres, separateurs
         * de saisie ignores ; le controle complet tranche ensuite
         */
        List<Object[]> candidats = em
                .createNativeQuery("SELECT lg_CLIENT_ID, str_ADRESSE FROM t_client"
                        + " WHERE REPLACE(REPLACE(REPLACE(str_ADRESSE,' ',''),'.',''),'-','') LIKE ?1"
                        + " UNION SELECT lg_CLIENT_ID, str_TELEPHONE FROM t_client"
                        + " WHERE REPLACE(REPLACE(REPLACE(str_TELEPHONE,' ',''),'.',''),'-','') LIKE ?1")
                .setParameter(1, "%" + (huit != null ? huit : tel.getLocal().substring(2))).getResultList();
        String local = tel.isValide() ? tel.getLocal() : TelephoneCi.numeroActuel(huit,
                candidats.stream().map(c -> (String) c[1]).collect(java.util.stream.Collectors.toList()));
        if (local == null) {
            LOG.log(Level.INFO, "Webhook WhatsApp : STOP depuis un ancien identifiant sans numero unique, ignore");
            return 0;
        }
        int n = 0;
        for (Object[] c : candidats) {
            TelephoneCi.Resultat t = TelephoneCi.controler((String) c[1]);
            if (t.isValide() && t.getLocal().equals(local)) {
                n += em.createNativeQuery("UPDATE t_client SET bool_CONSENT_WHATSAPP = 0, dt_UPDATED = NOW()"
                        + " WHERE lg_CLIENT_ID = ?1").setParameter(1, c[0]).executeUpdate();
            }
        }
        return n;
    }

    /* ------------------------------------------------------------------ journal */

    @Override
    @SuppressWarnings("unchecked")
    public JSONObject journal(int limite) {
        /* plan du 09/11, point 13 : origine, utilisateur et etapes du suivi */
        List<Object[]> r = em.createNativeQuery("SELECT w.created_at, w.updated_at, w.mode, w.simule, w.statut,"
                + " w.erreur, w.repli_sms, w.telephone,"
                + " TRIM(CONCAT(COALESCE(c.str_FIRST_NAME,''),' ',COALESCE(c.str_LAST_NAME,''))), w.notification_id,"
                + " w.origine, TRIM(CONCAT(COALESCE(u.str_FIRST_NAME,''),' ',COALESCE(u.str_LAST_NAME,''))),"
                + " CASE WHEN w.notification_id IS NOT NULL AND EXISTS (SELECT 1 FROM t_campagne_ligne l"
                + " WHERE l.lg_NOTIFICATION_ID = w.notification_id) THEN 1 ELSE 0 END"
                + " FROM whatsapp_message w LEFT JOIN t_client c ON c.lg_CLIENT_ID = w.client_id"
                + " LEFT JOIN t_user u ON u.lg_USER_ID = w.utilisateur_id" + " ORDER BY w.created_at DESC LIMIT "
                + Math.max(1, Math.min(500, limite))).getResultList();
        JSONArray a = new JSONArray();
        for (Object[] l : r) {
            a.put(new JSONObject().put("date", l[0] == null ? "" : String.valueOf(l[0]).substring(0, 19))
                    .put("maj", l[1] == null ? "" : String.valueOf(l[1]).substring(0, 19)).put("mode", l[2])
                    .put("simule", vrai(l[3])).put("statut", l[4])
                    .put("erreur", StringUtils.defaultString((String) l[5])).put("repliSms", vrai(l[6]))
                    .put("telephone", StringUtils.defaultString((String) l[7]))
                    .put("client", StringUtils.defaultString((String) l[8])));
            String origine = rest.service.impl.whatsapp.OrigineEnvoi.afficher((String) l[10], (String) l[9],
                    vrai(l[12]));
            String statut = (String) l[4];
            a.getJSONObject(a.length() - 1).put("essai", rest.service.impl.whatsapp.OrigineEnvoi.ESSAI.equals(origine))
                    .put("origine", origine)
                    .put("origineLibelle", rest.service.impl.whatsapp.OrigineEnvoi.libelle(origine))
                    .put("utilisateur", StringUtils.defaultString((String) l[11]))
                    .put("etapes", rest.service.impl.whatsapp.OrigineEnvoi.etapes(statut))
                    .put("etat", rest.service.impl.whatsapp.OrigineEnvoi.etat(statut));
        }
        return new JSONObject().put("success", true).put("total", a.length()).put("data", a);
    }

    /**
     * Plan du 09/11, point 13 : lien wa.me ouvert depuis Campagne client. Prestige ne voit pas l'envoi reel (il part du
     * WhatsApp du telephone ou du navigateur) : il garde seulement le clic, avec le client et l'utilisateur.
     */
    @Override
    public JSONObject lienOuvert(String clientId, String userId) {
        TClient tc = StringUtils.isBlank(clientId) ? null : em.find(TClient.class, clientId);
        if (tc == null) {
            return refus("Client introuvable.");
        }
        TelephoneCi.Resultat tel = util.TelephoneClient.controler(tc);
        em.createNativeQuery("INSERT INTO whatsapp_message (id, notification_id, client_id, telephone, mode, simule,"
                + " statut, message_id, erreur, repli_sms, created_at, updated_at, origine, utilisateur_id)"
                + " VALUES (?1, NULL, ?2, ?3, 'LIEN', 0, ?4, NULL, NULL, 0, NOW(), NOW(), ?5, ?6)")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, tc.getLgCLIENTID())
                .setParameter(3, tel.isValide() ? tel.getLocal() : null)
                .setParameter(4, rest.service.impl.whatsapp.OrigineEnvoi.OUVERT)
                .setParameter(5, rest.service.impl.whatsapp.OrigineEnvoi.LIEN).setParameter(6, userId).executeUpdate();
        return new JSONObject().put("success", true);
    }

    /* ------------------------------------------------------------------ outils */

    @SuppressWarnings("unchecked")
    Boolean consentWhatsApp(String clientId) {
        List<Object> r = em.createNativeQuery("SELECT bool_CONSENT_WHATSAPP FROM t_client WHERE lg_CLIENT_ID = ?1")
                .setParameter(1, clientId).getResultList();
        return r.isEmpty() || r.get(0) == null ? null : vrai(r.get(0));
    }

    @SuppressWarnings("unchecked")
    private String parametre(String cle, String defaut) {
        List<Object> r = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                .setParameter(1, cle).getResultList();
        return r.isEmpty() || r.get(0) == null ? defaut : String.valueOf(r.get(0));
    }

    private static String texte(JSONObject in, String cle, String actuel, int max) {
        return in.has(cle) ? StringUtils.left(StringUtils.trimToNull(in.optString(cle, null)), max) : actuel;
    }

    private static String secret(JSONObject in, String cle, String actuel, int max) {
        String v = StringUtils.trimToNull(in.optString(cle, null));
        return v == null ? actuel : StringUtils.left(v, max);
    }

    private static JSONObject refus(String message) {
        return new JSONObject().put("success", false).put("message", message).put("msg", message);
    }

    private static boolean vrai(Object v) {
        return v instanceof Boolean ? (Boolean) v : v instanceof Number && ((Number) v).intValue() != 0;
    }
}
