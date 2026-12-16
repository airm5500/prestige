package rest.service.impl.serveur;

import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.apache.commons.lang3.StringUtils;
import rest.service.impl.serveur.ReglagesServeur.Reglage;

/**
 * STABILITE DU SERVEUR : reglages en place et conseilles (MariaDB, Payara) de la machine et du domaine en cours, base
 * commune de l'ecran, de l'application des reglages et du releve de chaque poste (demande du 02/11).
 */
public final class CalculReglages {

    public int postes;
    public long ram;
    public ConfigPayara payara;
    public Map<String, String> variables;
    public boolean serveur, mariadbLocale;
    public List<Reglage> tous = new ArrayList<>(), payaraReglages = new ArrayList<>();
    public String xml = "";
    public ApplicationPayara.Domaine domaine;

    CalculReglages() {
    }

    /** Adresses de cette machine (toutes ses cartes reseau) ; vide si on ne sait pas les lire. */
    static List<String> adressesLocales() {
        List<String> l = new ArrayList<>();
        try {
            for (java.net.NetworkInterface i : java.util.Collections
                    .list(java.net.NetworkInterface.getNetworkInterfaces())) {
                for (java.net.InetAddress a : java.util.Collections.list(i.getInetAddresses())) {
                    String s = a.getHostAddress();
                    int z = s.indexOf('%');
                    l.add(z < 0 ? s : s.substring(0, z));
                }
            }
        } catch (java.net.SocketException | RuntimeException e) {
            return l;
        }
        return l;
    }

    /**
     * La base de ce Payara (URL de son pool, dans domain.xml) est-elle sur cette machine ? Vrai dans le doute
     * (domain.xml illisible, pool sans URL), comme dans {@link #calculer}.
     *
     * @param hote
     *            nom de cette machine
     */
    public static boolean baseLocale(String hote) {
        String racine = System.getProperty("com.sun.aas.instanceRoot");
        try {
            java.nio.file.Path domaine = racine == null ? null : Paths.get(racine, "config", "domain.xml");
            if (domaine == null || !Files.isRegularFile(domaine)) {
                return true;
            }
            return baseLocale(ConfigPayara.lire(new String(Files.readAllBytes(domaine), StandardCharsets.UTF_8)), hote,
                    adressesLocales());
        } catch (java.io.IOException | RuntimeException e) {
            return true;
        }
    }

    /**
     * Meme regle, sur un domain.xml deja lu : vrai si le pool vise cette machine (bouclage, nom ou une de ses
     * adresses), ou dans le doute (domain.xml illisible, pool sans adresse de base).
     */
    static boolean baseLocale(ConfigPayara p, String hote, java.util.Collection<String> adresses) {
        return !p.lu || p.poolHote.isEmpty() || ConfigPayara.locale(p.poolHote, hote, adresses);
    }

    /**
     * @param serveur
     *            poste declare « serveur » (application.mode), sinon caisse
     * @param hote
     *            nom de cette machine, pour savoir si la base est locale
     * @param dossierVidages
     *            dossier conseille pour les vidages memoire (barres obliques)
     * @param dossierLogs
     *            dossier des journaux (barres obliques)
     */
    public static CalculReglages calculer(int postes, Map<String, String> variables, boolean serveur, String hote,
            String dossierVidages, String dossierLogs) throws java.io.IOException {
        CalculReglages c = new CalculReglages();
        c.postes = postes;
        String racine = System.getProperty("com.sun.aas.instanceRoot");
        String xml = "";
        if (racine != null) {
            java.nio.file.Path domaine = Paths.get(racine, "config", "domain.xml");
            if (Files.isRegularFile(domaine)) {
                xml = new String(Files.readAllBytes(domaine), StandardCharsets.UTF_8);
                c.xml = xml;
            }
        }
        c.payara = ConfigPayara.lire(xml);
        if (racine != null) {
            /* etape C4 du plan des sondes (16/12) : rotation de server.log */
            java.nio.file.Path journal = Paths.get(racine, "config", "logging.properties");
            if (Files.isRegularFile(journal)) {
                c.payara.lireJournal(new String(Files.readAllBytes(journal), StandardCharsets.ISO_8859_1));
            }
        }
        c.domaine = ApplicationPayara.domaine(StringUtils.defaultString(racine, "domain1"), xml);
        c.ram = MesureServeur.ramMachine();
        c.variables = variables;
        c.serveur = serveur;
        c.mariadbLocale = baseLocale(c.payara, hote, adressesLocales());
        for (Reglage x : ReglagesServeur.comparer(c.ram, Runtime.getRuntime().availableProcessors(),
                Runtime.getRuntime().maxMemory(), c.variables, c.postes, c.payara.lu ? c.payara.poolMax : -1, c.serveur,
                c.mariadbLocale)) {
            /* la memoire du serveur Java est traitee avec les options de Payara (-Xms et -Xmx ensemble) */
            if (!(c.payara.lu && "Xmx".equals(x.cle))) {
                c.tous.add(x);
            }
        }
        if (c.payara.lu) {
            c.payaraReglages = c.payara.comparer(ManagementFactory.getRuntimeMXBean().getInputArguments(),
                    ReglagesServeur.heapConseille(c.ram), c.serveur, c.mariadbLocale, dossierVidages, dossierLogs);
        }
        c.tous.addAll(c.payaraReglages);
        return c;
    }
}
