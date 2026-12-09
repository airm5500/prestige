package job;

import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;
import java.util.logging.Logger;
import org.apache.commons.lang3.StringUtils;

/**
 * Nom du poste sur lequel tourne CETTE instance de l'application.
 *
 * <p>
 * L'installation type d'une officine compte un serveur d'application PAR POSTE - trois caisses et le serveur en font
 * quatre - chacun autonome, tous puisant dans la meme base. Une alerte du support qui ne dit pas de quel poste elle
 * vient est donc inexploitable : on sait qu'un poste va mal, pas lequel. Pire, les evenements du support etant
 * regroupes par signature, le premier poste a signaler masquerait les trois autres.
 *
 * <p>
 * Le nom retenu combine le nom de machine et le role tenu par l'instance (serveur ou caisse). Il entre dans le code de
 * l'evenement, donc dans sa signature : chaque poste a sa propre ligne et son propre compteur.
 *
 * @author koben
 */
public final class PosteLocal {

    private static final Logger LOG = Logger.getLogger(PosteLocal.class.getName());

    /** Resolu une fois : le nom de machine ne change pas en cours d'execution, et sa lecture peut etre lente. */
    private static volatile String nomMachine;

    private PosteLocal() {
    }

    /**
     * Nom de la machine, ou {@code poste-inconnu} quand le systeme ne sait pas le dire. Ne leve jamais : une
     * surveillance ne doit pas tomber parce qu'elle n'a pas su se nommer.
     */
    public static String nomMachine() {
        if (nomMachine == null) {
            synchronized (PosteLocal.class) {
                if (nomMachine == null) {
                    nomMachine = resoudre();
                }
            }
        }
        return nomMachine;
    }

    private static String resoudre() {
        for (String variable : new String[] { "COMPUTERNAME", "HOSTNAME" }) {
            String valeur = StringUtils.trimToEmpty(System.getenv(variable));
            if (!valeur.isEmpty()) {
                return nettoyer(valeur);
            }
        }
        try {
            return nettoyer(InetAddress.getLocalHost().getHostName());
        } catch (Exception e) {
            LOG.log(Level.FINE, "nomMachine", e);
            return "poste-inconnu";
        }
    }

    /**
     * Nom reseau de la machine (celui des lignes de postes et de l'historique du serveur), jamais vide ni « ? » :
     * InetAddress, sinon {@link #nomMachine()}.
     */
    public static String nomReseau() {
        try {
            String h = StringUtils.trimToEmpty(InetAddress.getLocalHost().getHostName());
            if (!h.isEmpty() && !"?".equals(h)) {
                return h;
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "nomReseau", e);
        }
        return nomMachine();
    }

    private static volatile String empreinte;

    /**
     * Demande du 09/12, point 4 : empreinte de la machine, qui ne change pas quand on la renomme (hachage SHA-256 de
     * l'identifiant de Windows, MachineGuid, ou de /etc/machine-id ; l'identifiant brut n'est jamais garde). Vide si le
     * systeme ne le donne pas : le poste est alors traite comme avant (pas de detection de renommage).
     */
    public static String empreinteMachine() {
        String e = empreinte;
        if (e == null) {
            e = empreinte(lireIdentifiantMachine());
            empreinte = e;
        }
        return e;
    }

    /** Hachage d'un identifiant de machine : 32 caracteres hexadecimaux, vide si l'identifiant est vide. */
    static String empreinte(String identifiant) {
        String id = StringUtils.trimToEmpty(identifiant).toLowerCase(java.util.Locale.ROOT);
        if (id.isEmpty()) {
            return "";
        }
        try {
            byte[] h = MessageDigest.getInstance("SHA-256")
                    .digest(("prestige-poste:" + id).getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < 16; i++) {
                b.append(String.format("%02x", h[i]));
            }
            return b.toString();
        } catch (Exception ex) {
            return "";
        }
    }

    /** MachineGuid de Windows (lisible sans droits d'administrateur), sinon /etc/machine-id ; vide sinon. */
    private static String lireIdentifiantMachine() {
        if (System.getProperty("os.name", "").toLowerCase(java.util.Locale.ROOT).contains("windows")) {
            Process pr = null;
            try {
                pr = new ProcessBuilder("reg", "query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid")
                        .redirectErrorStream(true).start();
                /* sortie de quelques lignes : lue apres la fin, jamais d'attente sans limite */
                if (pr.waitFor(5, TimeUnit.SECONDS)) {
                    return guid(new String(pr.getInputStream().readAllBytes(), StandardCharsets.ISO_8859_1));
                }
            } catch (Exception e) {
                LOG.log(Level.FINE, "MachineGuid", e);
            } finally {
                if (pr != null) {
                    pr.destroy();
                }
            }
            return "";
        }
        for (String f : new String[] { "/etc/machine-id", "/var/lib/dbus/machine-id" }) {
            try {
                String v = new String(Files.readAllBytes(Paths.get(f)), StandardCharsets.UTF_8).trim();
                if (!v.isEmpty()) {
                    return v;
                }
            } catch (Exception e) {
                LOG.log(Level.FINE, "machine-id", e);
            }
        }
        return "";
    }

    /** Identifiant lu dans la sortie de « reg query ... /v MachineGuid » ; vide s'il n'y est pas. */
    static String guid(String sortieReg) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("MachineGuid\\s+REG_SZ\\s+([0-9A-Fa-f-]{32,36})")
                .matcher(StringUtils.defaultString(sortieReg));
        return m.find() ? m.group(1) : "";
    }

    /**
     * Identifiant du poste, tel qu'il apparait dans les alertes : {@code machine/role}.
     *
     * @param modeServeur
     *            vrai si cette instance est celle du serveur, faux si c'est une caisse
     */
    public static String identifiant(boolean modeServeur) {
        return nomMachine() + "/" + (modeServeur ? "serveur" : "caisse");
    }

    /**
     * Retient de quoi nommer un poste sans casser la signature d'un evenement : lettres, chiffres, point et tiret. Un
     * nom de machine peut porter des espaces ou des accents, qui n'ont rien a faire dans un identifiant.
     */
    static String nettoyer(String brut) {
        String propre = StringUtils.trimToEmpty(brut).replaceAll("[^A-Za-z0-9.-]", "-").replaceAll("-{2,}", "-");
        propre = StringUtils.strip(propre, "-");
        if (propre.isEmpty()) {
            return "poste-inconnu";
        }
        return StringUtils.abbreviate(propre, 60);
    }
}
