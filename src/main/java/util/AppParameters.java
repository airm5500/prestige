/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package util;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;

/**
 *
 * @author koben
 */
public final class AppParameters {

    private static final Logger LOG = Logger.getLogger(AppParameters.class.getName());
    private static AppParameters instance;
    // identifiants de l'API SMS Orange : seulement dans dicisms.properties ou la fiche du fournisseur SMS, jamais
    // dans le code ni dans Git (retour du 23/10)
    public String applicationId = "";
    public String clientId = "";
    public String clientSecret = "";
    public String header = "";
    // compte expediteur des mails : seulement dans le fichier de configuration (cles email et password), jamais
    // dans le code ni dans Git
    public String email = "";
    public String password = "";
    public String pathsmsapitokenendpoint = util.sms.SmsProviderCatalog.ORANGE_TOKEN_ENDPOINT_DEFAUT;
    public String pathsmsapisendmessageurl = util.sms.SmsProviderCatalog.ORANGE_SEND_URL_DEFAUT;
    public String senderAddress = util.sms.SmsProviderCatalog.ORANGE_SENDER_ADDRESS_DEFAUT;
    // Consultation solde / contrats / statistiques (API Orange SMS admin).
    public String pathsmsapiadminbaseurl = util.sms.SmsProviderCatalog.ORANGE_ADMIN_BASE_URL_DEFAUT;
    // Souscription aux Delivery Receipts (DR).
    public String pathsmsapisubscriptionurl = util.sms.SmsProviderCatalog.ORANGE_SUBSCRIPTION_URL_DEFAUT;
    // URL publique du callback DR de Prestige (à renseigner pour activer les DR).
    public String smsdrcallbackurl = "";
    public String accesstoken = "", expiresin = "7776000";
    public String mobile = "", smtpHost = "smtp.gmail.com", protocol = "smtps";
    public String mailOfficine = "";

    public String pathWindow = System.getProperty("user.home") + File.separator + "Documents" + File.separator
            + "dicisms.properties";
    public String pathUnix = System.getProperty("user.home") + File.separator + "Home" + File.separator
            + "dicisms.properties";
    String Os = System.getProperty("os.name");
    Pattern pattern = Pattern.compile("Windows");

    Matcher m = pattern.matcher(Os);
    // Emplacement historique s'il existe deja (aucune regression sur les installations en place),
    // sinon le fichier de configuration sur le disque de donnees (D: puis F: puis E:), accessible
    // en ecriture par le compte de service Windows.
    String path = resoudreCheminConfig(m.find() ? pathWindow : pathUnix);

    private static String resoudreCheminConfig(String cheminHistorique) {
        if (new File(cheminHistorique).exists()) {
            return cheminHistorique;
        }
        // Meme regle, tenue en UN seul endroit : les autres fichiers de configuration du poste (posos.properties)
        // se rangent dans ce meme dossier, plutot que chacun dans le sien.
        return StockageDisque.fichierConfiguration("dicisms.properties").toString();
    }

    public String fneUrl;
    public String fnePkey;
    public String fnepointOfSale;

    public String pharmaMlDir;

    private AppParameters() {
        Properties prop = new Properties();

        try (InputStream in = Files.newInputStream(FileSystems.getDefault().getPath(path))) {
            prop.load(in);

            applicationId = prop.getProperty("applicationId");
            mobile = prop.getProperty("mobile");
            clientId = prop.getProperty("clientId");
            clientSecret = prop.getProperty("clientSecret");
            header = prop.getProperty("header");
            pathsmsapitokenendpoint = prop.getProperty("pathsmsapitokenendpoint");
            pathsmsapisendmessageurl = prop.getProperty("pathsmsapisendmessageurl");
            senderAddress = prop.getProperty("senderAddress");
            String adminBase = prop.getProperty("pathsmsapiadminbaseurl");
            if (StringUtils.isNotEmpty(adminBase)) {
                pathsmsapiadminbaseurl = adminBase;
            }
            String subscriptionUrl = prop.getProperty("pathsmsapisubscriptionurl");
            if (StringUtils.isNotEmpty(subscriptionUrl)) {
                pathsmsapisubscriptionurl = subscriptionUrl;
            }
            String drCallback = prop.getProperty("smsdrcallbackurl");
            if (StringUtils.isNotEmpty(drCallback)) {
                smsdrcallbackurl = drCallback;
            }
            accesstoken = prop.getProperty("accesstoken");
            expiresin = prop.getProperty("expiresin");
            email = prop.getProperty("email");
            mailOfficine = prop.getProperty("usermail");
            String password0 = prop.getProperty("password");
            if (StringUtils.isNotEmpty(password0)) {
                password = password0;
            }
            String smtphost0 = prop.getProperty("smtphost");
            if (StringUtils.isNotEmpty(smtphost0)) {
                smtpHost = smtphost0;
            }
            String pro = prop.getProperty("protocol");
            if (StringUtils.isNotEmpty(pro)) {
                protocol = pro;
            }
            String fnePkey0 = prop.getProperty("fnePkey");

            if (StringUtils.isNotEmpty(fnePkey0)) {
                fnePkey = fnePkey0;
            }

            String fneUrl0 = prop.getProperty("fneUrl");

            if (StringUtils.isNotEmpty(fneUrl0)) {
                fneUrl = fneUrl0;
            }

            String fnepointOfSale0 = prop.getProperty("fnepointOfSale");

            if (StringUtils.isNotEmpty(fnepointOfSale0)) {
                fnepointOfSale = fnepointOfSale0;
            }
            pharmaMlDir = prop.getProperty("pharmaMlDir");
        } catch (IOException e) {
            createFile(prop, path);

        }

    }

    private void createFile(Properties prop, String propFileName) {
        try {
            prop.setProperty("applicationId", applicationId);
            prop.setProperty("clientId", clientId);
            prop.setProperty("clientSecret", clientSecret);
            prop.setProperty("header", header);
            prop.setProperty("email", email);
            prop.setProperty("pathsmsapitokenendpoint", pathsmsapitokenendpoint);
            prop.setProperty("pathsmsapisendmessageurl", pathsmsapisendmessageurl);
            prop.setProperty("senderAddress", senderAddress);
            prop.setProperty("pathsmsapiadminbaseurl", pathsmsapiadminbaseurl);
            prop.setProperty("pathsmsapisubscriptionurl", pathsmsapisubscriptionurl);
            prop.setProperty("smsdrcallbackurl", smsdrcallbackurl);
            prop.setProperty("expiresin", expiresin);
            prop.setProperty("accesstoken", accesstoken);
            prop.setProperty("mobile", mobile);
            prop.setProperty("password", password);
            prop.setProperty("protocol", protocol);
            prop.setProperty("smtphost", smtpHost);
            prop.setProperty("usermail", mailOfficine);

            prop.store(new FileOutputStream(propFileName), "Fichier de configuartion notification sms , mail");
        } catch (IOException e) {
            LOG.log(Level.SEVERE, "", e);
        }

    }

    /** Adresse et mot de passe de l'expediteur des mails tous deux renseignes. */
    public static boolean expediteurConfigure(String email, String password) {
        return StringUtils.isNoneBlank(email, password);
    }

    /**
     * Vrai si le compte expediteur est connu. Sinon, cherche les cles dans les dicisms.properties du poste (voir
     * {@link ExpediteurMail}) : celui que Payara lit depend de son mode de lancement (session ou service Windows), et
     * des cles posees apres le demarrage sont vues sans redemarrer. Un compte trouve ainsi est revu a chaque appel :
     * cles posees ensuite dans un fichier prioritaire, ou fichier retire (compte oublie, valeurs du demarrage remises).
     * Au plus une recherche toutes les {@value #ATTENTE_RECHERCHE_MS} ms. Un compte lu au demarrage ne change jamais.
     */
    public synchronized boolean expediteurConfigure() {
        if (repli || !expediteurConfigure(email, password)) {
            chercherExpediteur();
        }
        return expediteurConfigure(email, password);
    }

    static final long ATTENTE_RECHERCHE_MS = 5000L;
    private long derniereRecherche;
    /** compte expediteur venu de la recherche (et non du fichier lu au demarrage) */
    private boolean repli;
    private String fichierExpediteur;
    private List<java.nio.file.Path> ambigus = new ArrayList<>();
    /** valeurs lues au demarrage, remises si le compte trouve ensuite disparait */
    private String emailDemarrage, passwordDemarrage, smtpDemarrage, protocoleDemarrage;
    private boolean demarrageMemorise;

    private void chercherExpediteur() {
        long maintenant = System.currentTimeMillis();
        if (derniereRecherche != 0L && maintenant - derniereRecherche < ATTENTE_RECHERCHE_MS) {
            return;
        }
        derniereRecherche = maintenant;
        if (!demarrageMemorise) {
            emailDemarrage = email;
            passwordDemarrage = password;
            smtpDemarrage = smtpHost;
            protocoleDemarrage = protocol;
            demarrageMemorise = true;
        }
        List<java.nio.file.Path> profils = ExpediteurMail.profilsDuPoste();
        ExpediteurMail e = ExpediteurMail.trouver(ExpediteurMail.prioritairesDuPoste(path), profils);
        ambigus = e == null ? ExpediteurMail.comptesAmbigus(profils) : new ArrayList<>();
        if (e == null) {
            if (repli) {
                email = emailDemarrage;
                password = passwordDemarrage;
                smtpHost = smtpDemarrage;
                protocol = protocoleDemarrage;
                repli = false;
                LOG.log(Level.INFO, "Expediteur des e-mails : {0} ne porte plus les cles, compte oublie",
                        fichierExpediteur);
                fichierExpediteur = null;
            }
            return;
        }
        String avant = fichierExpediteur;
        email = e.getEmail();
        password = e.getPassword();
        // le serveur du fichier retenu, ou ses valeurs par defaut : jamais celui d'un autre fichier
        smtpHost = e.smtpHostOuDefaut();
        protocol = e.protocolOuDefaut();
        repli = true;
        fichierExpediteur = e.getFichier().toString();
        if (!fichierExpediteur.equals(avant)) {
            // le chemin seulement : ni l'adresse, ni le mot de passe
            LOG.log(Level.INFO, "Expediteur des e-mails lu dans {0}", fichierExpediteur);
        }
    }

    /**
     * Message « expediteur non configure » suivi des fichiers lus, pour savoir ou poser les cles (des chemins, jamais
     * une valeur).
     */
    public synchronized String messageExpediteurNonConfigure() {
        List<java.nio.file.Path> lus = ExpediteurMail.prioritairesDuPoste(path);
        StringBuilder sb = new StringBuilder(Constant.MSG_EXPEDITEUR_MAIL_NON_CONFIGURE).append(" Fichiers lus : ");
        for (int i = 0; i < lus.size(); i++) {
            sb.append(i == 0 ? "" : " ; ").append(lus.get(i))
                    .append(java.nio.file.Files.exists(lus.get(i)) ? "" : " (absent)");
        }
        java.nio.file.Path profils = ExpediteurMail.dossierProfils();
        if (profils != null) {
            sb.append(" ; et Documents\\dicisms.properties de chaque profil de ").append(profils);
        }
        if (!ambigus.isEmpty()) {
            sb.append(". Plusieurs profils portent des comptes différents (");
            for (int i = 0; i < ambigus.size(); i++) {
                sb.append(i == 0 ? "" : " ; ").append(ambigus.get(i));
            }
            sb.append(") : posez les clés dans ").append(lus.isEmpty() ? "le fichier lu au démarrage" : lus.get(0));
        }
        return sb.append('.').toString();
    }

    /** Fichier d'ou vient le compte expediteur trouve apres le demarrage, ou null. */
    public synchronized String getFichierExpediteur() {
        return fichierExpediteur;
    }

    public static AppParameters getInstance() {
        if (instance == null) {
            instance = new AppParameters();

        }
        return instance;
    }
}
