package rest.service.fne;

import dal.TUser;
import java.security.GeneralSecurityException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.exception.FneExeception;
import rest.service.extranet.commun.ChiffrementExtranet;
import util.AppParameters;

/**
 * Comptes FNE Production et Test (demande du 22/12), seul point de lecture des reglages FNE. Le mode est relu en base a
 * chaque operation : la bascule vaut tout de suite pour toute l'officine, sans redemarrage. Elle est toujours manuelle
 * : aucune minuterie, aucun demarrage ni aucune deconnexion ne la change.
 */
@Stateless
public class ComptesFneService {

    private static final Logger LOG = Logger.getLogger(ComptesFneService.class.getName());

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Compte actif, complet ; exception claire s'il manque un reglage. */
    public CompteFne actif() {
        return actif(null);
    }

    /**
     * Compte actif.
     *
     * @param attendu
     *            mode affiche a l'ecran au moment du clic, ou null s'il n'est pas connu. S'il a change depuis, rien ne
     *            part : une piece ne doit jamais aller sur un autre compte que celui que l'utilisateur voit.
     */
    public CompteFne actif(ModeFne attendu) {
        ModeFne mode = mode(false);
        if (attendu != null && attendu != mode) {
            throw new FneExeception("Rien n'a été envoyé : la FNE vient de passer en mode " + mode.getLibelle()
                    + ". Vérifiez le mode affiché, puis recommencez.");
        }
        CompteFne compte = compte(mode);
        // le point de vente restait facultatif pour les reglages du fichier : seules l'adresse et la cle bloquent
        if (compte.getUrl() == null || !compte.aCle()) {
            throw new FneExeception("Rien n'a été envoyé : le compte FNE " + mode.getLibelle() + " est incomplet ("
                    + String.join(", ", compte.manquants()) + "). Complétez-le dans PARAMETRAGES > Paramètres FNE.");
        }
        if (mode == ModeFne.TEST) {
            // reglages du fichier changes depuis la bascule : le controle est refait avant chaque envoi
            try {
                exigerTestUtilisable();
            } catch (FneExeception e) {
                throw new FneExeception("Rien n'a été envoyé. " + e.getMessage());
            }
        }
        return compte;
    }

    public ModeFne mode() {
        return mode(false);
    }

    /** Compte des tickets de caisse : jamais d'exception, la vente est deja enregistree. */
    public static final class CompteTicket {
        /** null si le mode est illisible */
        public final ModeFne mode;
        /** null si rien ne peut partir ; le motif dit pourquoi */
        public final CompteFne compte;
        public final String motif;

        CompteTicket(ModeFne mode, CompteFne compte, String motif) {
            this.mode = mode;
            this.compte = compte;
            this.motif = motif;
        }
    }

    /**
     * Compte actif pour un ticket de caisse. L'exception est retenue ici : sortie de cet EJB, elle annulerait la
     * transaction qui doit noter la vente comme non certifiee.
     */
    public CompteTicket pourTicket() {
        ModeFne mode = null;
        try {
            mode = mode(false);
            return new CompteTicket(mode, actif(mode), null);
        } catch (FneExeception e) {
            return new CompteTicket(mode, null, e.getMessage());
        }
    }

    private ModeFne mode(boolean verrou) {
        List<?> l = em.createNativeQuery("SELECT mode FROM fne_mode WHERE id = 1" + (verrou ? " FOR UPDATE" : ""))
                .getResultList();
        if (l.isEmpty()) {
            return ModeFne.PRODUCTION;
        }
        ModeFne m = ModeFne.lire(String.valueOf(l.get(0)));
        if (m == null) {
            throw new FneExeception("Rien n'a été envoyé : le mode FNE enregistré est illisible.");
        }
        return m;
    }

    private CompteFne compte(ModeFne mode) {
        return CompteFne.resoudre(mode, saisi(mode), fichier());
    }

    private static CompteFne fichier() {
        AppParameters p = AppParameters.getInstance();
        return new CompteFne(ModeFne.PRODUCTION, p.fneUrl, p.fnePkey, p.fnepointOfSale);
    }

    @SuppressWarnings("unchecked")
    private CompteFne saisi(ModeFne mode) {
        List<Object[]> l = em
                .createNativeQuery("SELECT url, point_de_vente, cle_chiffree FROM fne_compte WHERE mode = ?1")
                .setParameter(1, mode.name()).getResultList();
        if (l.isEmpty()) {
            return new CompteFne(mode, null, null, null);
        }
        Object[] r = l.get(0);
        String cle = null;
        if (StringUtils.isNotEmpty((String) r[2])) {
            try {
                cle = ChiffrementExtranet.deLaBase(em).dechiffrer((String) r[2]);
            } catch (GeneralSecurityException e) {
                // ni la cle, ni le texte chiffre dans le journal ; pas de repli sur une autre cle
                LOG.log(Level.SEVERE, "Cle FNE {0} illisible", mode);
                throw new FneExeception(
                        "La clé du compte FNE " + mode.getLibelle() + " est illisible : saisissez-la de nouveau.");
            }
        }
        return new CompteFne(mode, (String) r[0], cle, (String) r[1]);
    }

    /** Mode actif, pour le bandeau des ecrans. */
    @SuppressWarnings("unchecked")
    public JSONObject etatMode() {
        List<Object[]> l = em.createNativeQuery("SELECT mode, depuis, par FROM fne_mode WHERE id = 1").getResultList();
        Object[] r = l.isEmpty() ? new Object[] { ModeFne.PRODUCTION.name(), null, null } : l.get(0);
        return new JSONObject().put("success", true).put("mode", String.valueOf(r[0]))
                .put("depuis", r[1] == null ? "" : date((Date) r[1]))
                .put("par", StringUtils.defaultString((String) r[2]));
    }

    /** Contenu de l'ecran « Paramètres FNE » : jamais la cle, seulement son etat. */
    public JSONObject lire() {
        JSONArray comptes = new JSONArray();
        for (ModeFne m : ModeFne.values()) {
            comptes.put(decrire(m));
        }
        return etatMode().put("comptes", comptes).put("historique", historique());
    }

    @SuppressWarnings("unchecked")
    private JSONObject decrire(ModeFne m) {
        Object[] r = { null, null, null };
        List<Object[]> l = em
                .createNativeQuery("SELECT url, point_de_vente, cle_chiffree FROM fne_compte WHERE mode = ?1")
                .setParameter(1, m.name()).getResultList();
        if (!l.isEmpty()) {
            r = l.get(0);
        }
        boolean cleSaisie = StringUtils.isNotEmpty((String) r[2]);
        boolean lisible = true;
        CompteFne c;
        try {
            c = compte(m);
        } catch (FneExeception e) {
            lisible = false;
            c = CompteFne.resoudre(m, new CompteFne(m, (String) r[0], null, (String) r[1]), fichier());
        }
        boolean prod = m == ModeFne.PRODUCTION;
        return new JSONObject().put("mode", m.name()).put("url", StringUtils.defaultString(c.getUrl()))
                .put("urlDuFichier", prod && r[0] == null && c.getUrl() != null)
                .put("pointDeVente", StringUtils.defaultString(c.getPointDeVente()))
                .put("pointDeVenteDuFichier", prod && r[1] == null && c.getPointDeVente() != null)
                .put("cle", !lisible ? "illisible" : c.aCle() ? "renseignée" : "absente")
                .put("cleDuFichier", prod && !cleSaisie && c.aCle())
                .put("manquants", lisible ? new JSONArray(c.manquants()) : new JSONArray().put("clé"));
    }

    @SuppressWarnings("unchecked")
    private JSONArray historique() {
        JSONArray a = new JSONArray();
        for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT dt, auteur, action, compte, champ, ancien, "
                + "nouveau FROM fne_journal ORDER BY id DESC LIMIT 200").getResultList()) {
            a.put(new JSONObject().put("date", date((Date) r[0]))
                    .put("auteur", StringUtils.defaultString((String) r[1])).put("action", r[2])
                    .put("compte", StringUtils.defaultString((String) r[3]))
                    .put("champ", StringUtils.defaultString((String) r[4]))
                    .put("ancien", StringUtils.defaultString((String) r[5]))
                    .put("nouveau", StringUtils.defaultString((String) r[6])));
        }
        return a;
    }

    /**
     * Enregistre les reglages d'un compte. Cle vide = cle inchangee. En Production, une valeur vide ou egale a celle du
     * fichier rend la main au fichier du serveur.
     */
    public JSONObject enregistrer(ModeFne mode, String url, String pointDeVente, String cle, TUser user) {
        ModeFne actif = mode(true);
        String refus = CompteFne.refusAdresse(url);
        // l'adresse deja en service n'est pas remise en cause quand on ne change qu'un autre reglage
        @SuppressWarnings("unchecked")
        List<Object[]> l = em
                .createNativeQuery("SELECT url, point_de_vente, cle_chiffree FROM fne_compte WHERE mode = ?1")
                .setParameter(1, mode.name()).getResultList();
        Object[] ancien = l.isEmpty() ? new Object[] { null, null, null } : l.get(0);
        CompteFne fichier = fichier();
        // Production : adresse videe, ou remise a celle du fichier apres une adresse saisie
        boolean retourFichier = mode == ModeFne.PRODUCTION && fichier.getUrl() != null
                && (StringUtils.isBlank(url) || ancien[0] != null && !fichier.getUrl().equals(ancien[0])
                        && fichier.getUrl().equals(StringUtils.trimToNull(url)));
        CompteFne avant;
        try {
            avant = compte(mode);
        } catch (FneExeception e) {
            // cle illisible : en saisir une nouvelle, ou revenir aux reglages du fichier
            if (StringUtils.isBlank(cle) && !retourFichier) {
                throw e;
            }
            avant = null;
        }
        String u = StringUtils.trimToNull(url);
        String p = StringUtils.trimToNull(pointDeVente);
        String k = StringUtils.trimToNull(cle);
        if (refus != null && (avant == null || !Objects.equals(u, avant.getUrl()))) {
            throw new FneExeception(refus);
        }
        if (p != null && p.length() > 100) {
            throw new FneExeception("Point de vente trop long (100 caractères au plus).");
        }
        if (k != null && (k.length() > 500 || !k.matches("[\\x21-\\x7e]+"))) {
            throw new FneExeception("Clé refusée : elle contient un espace ou un caractère inattendu.");
        }
        if (mode == ModeFne.PRODUCTION) {
            u = Objects.equals(u, fichier.getUrl()) ? null : u;
            p = Objects.equals(p, fichier.getPointDeVente()) ? null : p;
        }
        String nouvelle = u == null && mode == ModeFne.PRODUCTION ? fichier.getUrl() : u;
        CompteFne.SortCle sort = k != null ? CompteFne.SortCle.GARDER
                : CompteFne.sortCle(avant == null || avant.aCle(), StringUtils.isNotEmpty((String) ancien[2]),
                        avant == null ? null : avant.getUrl(), nouvelle, retourFichier);
        if (sort == CompteFne.SortCle.REFUSER) {
            throw new FneExeception("L'adresse désigne un autre serveur : saisissez aussi la clé de ce compte. "
                    + "La clé actuelle n'est jamais envoyée à un autre serveur.");
        }
        if (k != null || StringUtils.isNotEmpty((String) ancien[2]) && sort != CompteFne.SortCle.RETIRER) {
            // cle enregistree : son adresse l'est aussi, elle ne suit pas un changement du fichier
            u = nouvelle;
        }
        em.createNativeQuery("INSERT INTO fne_compte (mode, url, point_de_vente) VALUES (?1, ?2, ?3) "
                + "ON DUPLICATE KEY UPDATE url = VALUES(url), point_de_vente = VALUES(point_de_vente)")
                .setParameter(1, mode.name()).setParameter(2, u).setParameter(3, p).executeUpdate();
        boolean change = false;
        if (!Objects.equals(ancien[0], u)) {
            tracer(user, "REGLAGE", mode, "Adresse", affiche((String) ancien[0], fichier.getUrl(), mode),
                    affiche(u, fichier.getUrl(), mode));
            change = true;
        }
        if (!Objects.equals(ancien[1], p)) {
            tracer(user, "REGLAGE", mode, "Point de vente",
                    affiche((String) ancien[1], fichier.getPointDeVente(), mode),
                    affiche(p, fichier.getPointDeVente(), mode));
            change = true;
        }
        if (k != null) {
            try {
                em.createNativeQuery("UPDATE fne_compte SET cle_chiffree = ?2 WHERE mode = ?1")
                        .setParameter(1, mode.name()).setParameter(2, ChiffrementExtranet.deLaBase(em).chiffrer(k))
                        .executeUpdate();
            } catch (GeneralSecurityException e) {
                LOG.log(Level.SEVERE, "Chiffrement de la cle FNE {0} impossible", mode);
                throw new FneExeception("La clé n'a pas pu être enregistrée.");
            }
            tracer(user, "REGLAGE", mode, "Clé", null, "clé remplacée");
            change = true;
        }
        if (sort == CompteFne.SortCle.RETIRER) {
            em.createNativeQuery("UPDATE fne_compte SET cle_chiffree = NULL WHERE mode = ?1")
                    .setParameter(1, mode.name()).executeUpdate();
            tracer(user, "REGLAGE", mode, "Clé", "clé saisie",
                    mode == ModeFne.PRODUCTION && fichier.aCle() ? "clé du fichier du serveur" : "clé retirée");
            change = true;
        }
        if (actif == ModeFne.TEST) {
            exigerTestUtilisable();
        }
        return lire().put("message",
                change ? "Compte " + mode.getLibelle() + " enregistré." : "Aucun changement à enregistrer.");
    }

    private static String affiche(String saisi, String fichier, ModeFne mode) {
        if (saisi != null) {
            return saisi;
        }
        return mode == ModeFne.PRODUCTION && fichier != null ? StringUtils.left(fichier, 270) + " (fichier du serveur)"
                : null;
    }

    /** Bascule manuelle ; {@code depuis} = mode que l'utilisateur voyait. */
    public JSONObject basculer(ModeFne depuis, ModeFne vers, TUser user) {
        ModeFne actuel = mode(true);
        if (actuel != depuis) {
            throw new FneExeception("Le mode a déjà été changé par un autre utilisateur : la FNE est en mode "
                    + actuel.getLibelle() + ".");
        }
        if (actuel == vers) {
            return lire().put("message", "La FNE est déjà en mode " + vers.getLibelle() + ".");
        }
        if (vers == ModeFne.TEST) {
            exigerTestUtilisable();
        }
        em.createNativeQuery("INSERT INTO fne_mode (id, mode, depuis, par) VALUES (1, ?1, ?2, ?3) "
                + "ON DUPLICATE KEY UPDATE mode = VALUES(mode), depuis = VALUES(depuis), par = VALUES(par)")
                .setParameter(1, vers.name()).setParameter(2, new Date()).setParameter(3, nom(user)).executeUpdate();
        tracer(user, "BASCULE", null, "Mode", actuel.getLibelle(), vers.getLibelle());
        return lire().put("message", "La FNE est en mode " + vers.getLibelle() + " pour toute l'officine.");
    }

    private void exigerTestUtilisable() {
        CompteFne test = compte(ModeFne.TEST);
        if (!test.manquants().isEmpty()) {
            throw new FneExeception("Le compte Test doit être complet pour le mode Test. Il manque : "
                    + String.join(", ", test.manquants()) + ".");
        }
        CompteFne production;
        try {
            production = compte(ModeFne.PRODUCTION);
        } catch (FneExeception e) {
            // sans la cle de Production, rien ne prouve que celle de Test est bien une autre cle
            throw new FneExeception(e.getMessage()
                    + " Sans elle, rien ne prouve que le compte Test n'utilise pas la clé de Production.");
        }
        if (test.memeCompte(production)) {
            throw new FneExeception("Le compte Test a la même clé que le compte Production : "
                    + "les essais partiraient en réel. Saisissez les réglages du compte de test.");
        }
    }

    private void tracer(TUser user, String action, ModeFne compte, String champ, String ancien, String nouveau) {
        em.createNativeQuery("INSERT INTO fne_journal (dt, user_id, auteur, action, compte, champ, ancien, nouveau) "
                + "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").setParameter(1, new Date())
                .setParameter(2, user.getLgUSERID()).setParameter(3, nom(user)).setParameter(4, action)
                .setParameter(5, compte == null ? null : compte.name()).setParameter(6, champ).setParameter(7, ancien)
                .setParameter(8, nouveau).executeUpdate();
    }

    private static String nom(TUser u) {
        String n = (StringUtils.defaultString(u.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(u.getStrLASTNAME())).trim();
        return StringUtils.left(n.isEmpty() ? StringUtils.defaultString(u.getStrLOGIN()) : n, 200);
    }

    private static String date(Date d) {
        return new SimpleDateFormat("dd/MM/yyyy HH:mm:ss").format(d);
    }
}
