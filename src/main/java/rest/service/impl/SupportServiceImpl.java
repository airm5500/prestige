/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import dal.SupportDemande;
import dal.TOfficine;
import dal.TParameters;
import dal.TUser;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Asynchronous;
import javax.annotation.security.PermitAll;
import javax.ejb.Stateless;
import javax.mail.Address;
import javax.mail.Message;
import javax.mail.Multipart;
import javax.mail.Session;
import javax.mail.Transport;
import javax.mail.internet.InternetAddress;
import javax.mail.internet.MimeBodyPart;
import javax.mail.internet.MimeMessage;
import javax.mail.internet.MimeMultipart;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.servlet.http.Part;
import org.apache.commons.lang3.StringUtils;
import rest.service.SupportService;
import util.AppParameters;
import util.Constant;

/**
 *
 * @author koben
 */
@PermitAll
@Stateless
public class SupportServiceImpl implements SupportService {

    private static final Logger LOG = Logger.getLogger(SupportServiceImpl.class.getName());

    private static final String KEY_SUPPORT_EMAIL = "SUPPORT_EMAIL";
    /** Valeur de SUPPORT_EMAIL qui coupe tout envoi au support. */
    static final String ENVOI_COUPE = "AUCUN";
    private static final String KEY_NOTIFY_ENABLED = "SUPPORT_NOTIFY_ENABLED";
    private static final String KEY_SUPPORT_STORAGE_DIR = "SUPPORT_STORAGE_DIR";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @Override
    public SupportDemande createDemande(TUser user, String objet, String message, String moduleConcerne, String urgence,
            List<Part> attachments) {
        SupportDemande demande = new SupportDemande();
        demande.setObjet(StringUtils.abbreviate(objet, 255));
        demande.setMessage(StringUtils.abbreviate(message, 4000));
        demande.setModuleConcerne(StringUtils.abbreviate(moduleConcerne, 100));
        demande.setUrgence(StringUtils.isNotBlank(urgence) ? urgence : "MOYENNE");
        demande.setStatutEnvoi(SupportDemande.STATUT_ENVOI_EN_COURS);
        if (user != null) {
            demande.setCreePar(StringUtils.abbreviate(StringUtils.trimToEmpty(user.getStrFIRSTNAME()) + " "
                    + StringUtils.trimToEmpty(user.getStrLASTNAME()) + " (" + user.getStrLOGIN() + ")", 255));
        }
        TOfficine officine = em.find(TOfficine.class, Constant.OFFICINE);
        if (officine != null) {
            demande.setNomOfficine(StringUtils.abbreviate(officine.getStrNOMCOMPLET(), 255));
            demande.setTelephone(StringUtils.abbreviate(officine.getStrPHONE(), 30));
        }
        demande.setEmailOfficine(StringUtils.abbreviate(AppParameters.getInstance().mailOfficine, 255));
        demande.setPiecesJointes(saveAttachments(demande.getId(), attachments));
        em.persist(demande);
        return demande;
    }

    @Asynchronous
    @Override
    public void sendDemandeEmail(String demandeId) {
        SupportDemande demande = em.find(SupportDemande.class, demandeId);
        if (demande == null) {
            return;
        }
        String parametre;
        try {
            parametre = lireParametre(em, KEY_SUPPORT_EMAIL);
        } catch (RuntimeException e) {
            /* illisible n'est pas vide : sans certitude que l'envoi n'est pas coupe, rien ne part */
            LOG.log(Level.SEVERE, "sendDemandeEmail : parametre illisible", e);
            demande.setStatutEnvoi(SupportDemande.STATUT_ENVOI_ECHOUEE);
            demande.setErreurEnvoi("Paramètre SUPPORT_EMAIL illisible : demande non envoyée");
            return;
        }
        if (envoiCoupe(parametre)) {
            demande.setStatutEnvoi(SupportDemande.STATUT_ENVOI_ECHOUEE);
            demande.setErreurEnvoi("Envoi au support coupé (paramètre SUPPORT_EMAIL = " + ENVOI_COUPE
                    + "). Videz ce paramètre pour utiliser l'adresse du fichier dicisms.properties, ou saisissez-y"
                    + " l'adresse du support.");
            return;
        }
        if (!AppParameters.getInstance().expediteurConfigure()) {
            demande.setStatutEnvoi(SupportDemande.STATUT_ENVOI_ECHOUEE);
            demande.setErreurEnvoi(
                    StringUtils.abbreviate(AppParameters.getInstance().messageExpediteurNonConfigure(), 1000));
            return;
        }
        try {
            AppParameters sp = AppParameters.getInstance();
            Session session = Session.getInstance(rest.service.notification.template.Mail.getEmailProperties());
            MimeMessage msg = new MimeMessage(session);
            msg.setFrom(new InternetAddress(sp.email));
            msg.setRecipients(Message.RecipientType.TO, buildRecipients(destinataireSupport(parametre, sp.email)));
            msg.setSubject("[Support Prestige][" + demande.getUrgence() + "] " + demande.getObjet(), "UTF-8");

            Multipart multipart = new MimeMultipart();
            MimeBodyPart body = new MimeBodyPart();
            body.setContent(buildHtmlContent(demande), "text/html; charset=utf-8");
            multipart.addBodyPart(body);
            for (File file : getAttachmentFiles(demande)) {
                MimeBodyPart attachment = new MimeBodyPart();
                attachment.attachFile(file);
                multipart.addBodyPart(attachment);
            }
            msg.setContent(multipart);
            Transport.send(msg, sp.email, sp.password);
            demande.setStatutEnvoi(SupportDemande.STATUT_ENVOI_ENVOYEE);
            demande.setErreurEnvoi(null);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "sendDemandeEmail", e);
            demande.setStatutEnvoi(SupportDemande.STATUT_ENVOI_ECHOUEE);
            demande.setErreurEnvoi(StringUtils.abbreviate(e.getMessage(), 1000));
        }
    }

    @Override
    public List<SupportDemande> findAll(int start, int limit) {
        return em.createQuery("SELECT o FROM SupportDemande o ORDER BY o.createdAt DESC", SupportDemande.class)
                .setFirstResult(start).setMaxResults(limit > 0 ? limit : 20).getResultList();
    }

    /**
     * Toutes les demandes, sans pagination : l'export doit porter le resultat complet. findAll ne convient pas, une
     * limite nulle ou negative y ramenant la page par defaut de vingt lignes.
     */
    @Override
    public List<SupportDemande> toutes() {
        return em.createQuery("SELECT o FROM SupportDemande o ORDER BY o.createdAt DESC", SupportDemande.class)
                .getResultList();
    }

    @Override
    public long count() {
        return em.createQuery("SELECT COUNT(o) FROM SupportDemande o", Long.class).getSingleResult();
    }

    @Asynchronous
    @Override
    public void notifyAutoTicket(String numero, String sujet, String module, String priorite, String description) {
        try {
            if (!"1".equals(StringUtils.trimToEmpty(getParameterValue(KEY_NOTIFY_ENABLED)))) {
                return;
            }
            String supportEmail = getParameterValue(KEY_SUPPORT_EMAIL);
            if (StringUtils.isBlank(supportEmail)) {
                return;
            }
            AppParameters sp = AppParameters.getInstance();
            if (!sp.expediteurConfigure()) {
                LOG.log(Level.WARNING, util.Constant.MSG_EXPEDITEUR_MAIL_NON_CONFIGURE);
                return;
            }
            Session session = Session.getInstance(rest.service.notification.template.Mail.getEmailProperties());
            MimeMessage msg = new MimeMessage(session);
            msg.setFrom(new InternetAddress(sp.email));
            msg.setRecipients(Message.RecipientType.TO, buildRecipients(supportEmail));
            msg.setSubject("[Prestige][Incident " + StringUtils.defaultString(priorite) + "] "
                    + StringUtils.abbreviate(sujet, 180), "UTF-8");
            msg.setContent(buildIncidentHtml(numero, sujet, module, priorite, description), "text/html; charset=utf-8");
            Transport.send(msg, sp.email, sp.password);
        } catch (Exception e) {
            // une notification qui echoue ne doit jamais perturber la creation du ticket
            LOG.log(Level.SEVERE, "notifyAutoTicket", e);
        }
    }

    /**
     * Plan du 24/12, point 7 : destinataire d'une demande au support. Le parametre SUPPORT_EMAIL a la priorite ; vide,
     * c'est l'adresse mail du support du dicisms.properties (cle email), qui est aussi l'expediteur. Les incidents
     * automatiques (notifyAutoTicket) n'ont pas ce repli : ils ne partent que si SUPPORT_EMAIL est renseigne.
     */
    static String destinataireSupport(String parametre, String adresseFichier) {
        return StringUtils.isNotBlank(parametre) ? parametre : StringUtils.trimToEmpty(adresseFichier);
    }

    /** Vrai si le parametre coupe les envois : copie de base, poste d'essai (une valeur vide n'y suffit plus). */
    static boolean envoiCoupe(String parametre) {
        return ENVOI_COUPE.equalsIgnoreCase(StringUtils.trimToEmpty(parametre));
    }

    private String buildIncidentHtml(String numero, String sujet, String module, String priorite, String description) {
        StringBuilder sb = new StringBuilder();
        sb.append("<html><body>");
        sb.append("<h3>Incident détecté automatiquement - Prestige</h3>");
        sb.append("<table border='1' cellpadding='6' cellspacing='0'>");
        sb.append("<tr><td><b>Ticket</b></td><td>").append(escapeHtml(numero)).append("</td></tr>");
        sb.append("<tr><td><b>Priorité</b></td><td>").append(escapeHtml(priorite)).append("</td></tr>");
        sb.append("<tr><td><b>Module</b></td><td>").append(escapeHtml(module)).append("</td></tr>");
        sb.append("<tr><td><b>Sujet</b></td><td>").append(escapeHtml(sujet)).append("</td></tr>");
        sb.append("</table>");
        sb.append("<h4>Détail</h4><p>").append(escapeHtml(description).replace("\n", "<br/>")).append("</p>");
        sb.append("<p style='color:#888;'>Notification automatique du Centre de Support "
                + "(désactivable via le paramètre SUPPORT_NOTIFY_ENABLED).</p>");
        sb.append("</body></html>");
        return sb.toString();
    }

    private Address[] buildRecipients(String supportEmail) throws Exception {
        List<Address> recipients = new ArrayList<>();
        for (String email : supportEmail.split(";")) {
            if (StringUtils.isNotBlank(email) && !envoiCoupe(email)) {
                recipients.add(new InternetAddress(email.trim()));
            }
        }
        return recipients.toArray(new Address[0]);
    }

    private String saveAttachments(String demandeId, List<Part> attachments) {
        if (attachments == null || attachments.isEmpty()) {
            return null;
        }
        List<String> saved = new ArrayList<>();
        Path dir = getStorageDir();
        int index = 0;
        for (Part part : attachments) {
            String fileName = part.getSubmittedFileName();
            if (StringUtils.isBlank(fileName) || part.getSize() <= 0) {
                continue;
            }
            String safeName = StringUtils.abbreviate(fileName.replaceAll("[^a-zA-Z0-9._-]", "_"), 100);
            Path target = dir.resolve(demandeId + "_" + (index++) + "_" + safeName);
            try (InputStream in = part.getInputStream()) {
                Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
                saved.add(target.toString());
            } catch (IOException e) {
                // La sauvegarde d'une piece jointe ne doit jamais bloquer la demande
                LOG.log(Level.SEVERE, "saveAttachments", e);
            }
        }
        return saved.isEmpty() ? null : StringUtils.abbreviate(String.join(";", saved), 2000);
    }

    private List<File> getAttachmentFiles(SupportDemande demande) {
        List<File> files = new ArrayList<>();
        if (StringUtils.isBlank(demande.getPiecesJointes())) {
            return files;
        }
        for (String path : demande.getPiecesJointes().split(";")) {
            File file = new File(path);
            if (file.exists() && file.isFile()) {
                files.add(file);
            }
        }
        return files;
    }

    private Path getStorageDir() {
        String configured = getParameterValue(KEY_SUPPORT_STORAGE_DIR);
        Path base;
        if (StringUtils.isNotBlank(configured)) {
            base = Paths.get(configured.trim());
        } else {
            base = util.StockageDisque.sousDossier("support");
        }
        Path dir = base.resolve("pieces-jointes");
        LocalDate now = LocalDate.now();
        dir = dir.resolve(String.valueOf(now.getYear())).resolve(String.format("%02d", now.getMonthValue()));
        try {
            Files.createDirectories(dir);
        } catch (IOException e) {
            LOG.log(Level.SEVERE, "getStorageDir", e);
        }
        return dir;
    }

    /** Valeur du parametre, null s'il n'existe pas ; une erreur de lecture est transmise, jamais prise pour un vide. */
    static String lireParametre(EntityManager em, String key) {
        TParameters parameter = em.find(TParameters.class, key);
        return parameter != null ? parameter.getStrVALUE() : null;
    }

    private String getParameterValue(String key) {
        try {
            return lireParametre(em, key);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "getParameterValue", e);
            return null;
        }
    }

    private String buildHtmlContent(SupportDemande demande) {
        StringBuilder sb = new StringBuilder();
        sb.append("<html><body>");
        sb.append("<h3>Nouvelle demande de support Prestige</h3>");
        sb.append("<table border='1' cellpadding='6' cellspacing='0'>");
        appendRow(sb, "Officine", demande.getNomOfficine());
        appendRow(sb, "Téléphone", demande.getTelephone());
        appendRow(sb, "E-mail officine", demande.getEmailOfficine());
        appendRow(sb, "Utilisateur", demande.getCreePar());
        appendRow(sb, "Module concerné", demande.getModuleConcerne());
        appendRow(sb, "Urgence", demande.getUrgence());
        appendRow(sb, "Objet", demande.getObjet());
        appendRow(sb, "Référence", demande.getId());
        sb.append("</table>");
        sb.append("<h4>Message</h4>");
        sb.append("<p>").append(escapeHtml(demande.getMessage()).replace("\n", "<br/>")).append("</p>");
        sb.append("</body></html>");
        return sb.toString();
    }

    private void appendRow(StringBuilder sb, String label, String value) {
        sb.append("<tr><td><b>").append(label).append("</b></td><td>").append(escapeHtml(value)).append("</td></tr>");
    }

    private String escapeHtml(String value) {
        if (StringUtils.isBlank(value)) {
            return "";
        }
        return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
