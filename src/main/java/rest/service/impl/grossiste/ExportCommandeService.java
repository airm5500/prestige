package rest.service.impl.grossiste;

import dal.TGrossiste;
import dal.TUser;
import fileupload.ModeleExport;
import fileupload.ModelesEnregistres;
import java.io.IOException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import util.Constant;

/**
 * Configuration des fichiers grossiste (demande du 23/12), partie export : un reglage par grossiste (table
 * modele_fichier_grossiste, sens EXPORT), utilise par « Exporter CSV » de la commande. Sans reglage : export habituel.
 */
@Stateless
public class ExportCommandeService {

    private static final Logger LOG = Logger.getLogger(ExportCommandeService.class.getName());
    private static final String NOM = "Export des commandes";
    private static final int LIGNES_APERCU = 15;
    private static final String AUTRE_POSTE = "Ce réglage a changé depuis un autre poste :"
            + " choisissez de nouveau le grossiste pour le voir.";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Fichier pret a telecharger. */
    public static final class Fichier {
        private final String nom;
        private final byte[] contenu;

        Fichier(String nom, byte[] contenu) {
            this.nom = nom;
            this.contenu = contenu;
        }

        /** Nom sans l'heure ni l'extension. */
        public String getNom() {
            return nom;
        }

        public byte[] getContenu() {
            return contenu;
        }
    }

    private static final class Commande {
        private String reference;
        private LocalDate jour;
        private List<ModeleExport.Ligne> lignes = new ArrayList<>();
    }

    public JSONObject lire(String grossisteId) {
        Object[] r = reglage(grossisteId);
        JSONArray donnees = new JSONArray();
        for (ModeleExport.Donnee d : ModeleExport.Donnee.values()) {
            donnees.put(
                    new JSONObject().put("cle", d.name()).put("libelle", d.getLibelle()).put("titre", d.getTitre()));
        }
        return new JSONObject().put("success", true).put("donnees", donnees)
                .put("habituel", new JSONObject(ModeleExport.HABITUEL)).put("regle", r != null)
                .put("version", r == null ? "" : ModelesEnregistres.version(String.valueOf(r[1])))
                .put("reglage", new JSONObject(r == null ? ModeleExport.HABITUEL : String.valueOf(r[1])));
    }

    /** Debut du fichier que donnerait ce reglage, sur la derniere commande de ce grossiste ; n'ecrit rien. */
    public JSONObject apercu(String grossisteId, String reglage) throws IOException {
        ModeleExport m;
        try {
            m = ModeleExport.de(reglage);
        } catch (IllegalArgumentException e) {
            /* rendue ici : hors du service, elle arriverait enveloppee et serait prise pour une panne */
            return refus(e.getMessage());
        }
        List<?> derniere = em
                .createNativeQuery("SELECT o.lg_ORDER_ID FROM t_order o WHERE o.lg_GROSSISTE_ID = ?1 AND EXISTS"
                        + " (SELECT 1 FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID)"
                        + " ORDER BY o.dt_CREATED DESC LIMIT 1")
                .setParameter(1, StringUtils.defaultString(grossisteId)).getResultList();
        Commande c = derniere.isEmpty() ? exemple() : commande(String.valueOf(derniere.get(0)));
        List<ModeleExport.Ligne> debut = c.lignes.subList(0, Math.min(LIGNES_APERCU, c.lignes.size()));
        JSONObject o = new JSONObject().put("success", true).put("exemple", derniere.isEmpty())
                .put("commande", c.reference).put("total", c.lignes.size()).put("affichees", debut.size())
                .put("sansCode", m.sansCode(c.lignes)).put("excel", m.isExcel())
                .put("perdus", m.caracteresPerdus(m.tableau(c.reference, c.jour, c.lignes)));
        if (m.isExcel()) {
            JSONArray t = new JSONArray();
            m.tableau(c.reference, c.jour, debut).forEach(l -> t.put(new JSONArray(l)));
            return o.put("tableau", t);
        }
        return o.put("texte", new String(m.fichier(c.reference, c.jour, debut), m.getEncodage()));
    }

    /** Verrou sur le grossiste : un seul reglage actif, meme avec deux postes. */
    public JSONObject enregistrer(String grossisteId, String version, String reglage, TUser u) {
        TGrossiste g = verrouiller(grossisteId);
        if (g == null || !Constant.STATUT_ENABLE.equals(g.getStrSTATUT())) {
            return refus("Choisissez un grossiste actif.");
        }
        try {
            ModeleExport.de(reglage);
        } catch (IllegalArgumentException e) {
            return refus(e.getMessage());
        }
        Object[] r = reglage(grossisteId);
        if (!memeVersion(r, version)) {
            return refus(AUTRE_POSTE);
        }
        Date maintenant = new Date();
        if (r == null) {
            em.createNativeQuery("INSERT INTO modele_fichier_grossiste (id, lg_GROSSISTE_ID, sens, nom, reglage,"
                    + " statut, lg_USER_ID, created_at, updated_at) VALUES (?1, ?2, 'EXPORT', ?3, ?4, 'enable', ?5, ?6, ?6)")
                    .setParameter(1, UUID.randomUUID().toString()).setParameter(2, grossisteId).setParameter(3, NOM)
                    .setParameter(4, reglage).setParameter(5, u.getLgUSERID()).setParameter(6, maintenant)
                    .executeUpdate();
        } else {
            em.createNativeQuery("UPDATE modele_fichier_grossiste SET reglage = ?1, lg_USER_ID = ?2, updated_at = ?3"
                    + " WHERE id = ?4").setParameter(1, reglage).setParameter(2, u.getLgUSERID())
                    .setParameter(3, maintenant).setParameter(4, r[0]).executeUpdate();
        }
        return new JSONObject().put("success", true);
    }

    /** Retour au fichier habituel ; la ligne est gardee, inactive. */
    public JSONObject retirer(String grossisteId, String version, TUser u) {
        verrouiller(grossisteId);
        Object[] r = reglage(grossisteId);
        if (r == null || !memeVersion(r, version)) {
            return refus(AUTRE_POSTE);
        }
        em.createNativeQuery("UPDATE modele_fichier_grossiste SET statut = 'delete', lg_USER_ID = ?1, updated_at = ?2"
                + " WHERE id = ?3").setParameter(1, u.getLgUSERID()).setParameter(2, new Date()).setParameter(3, r[0])
                .executeUpdate();
        return new JSONObject().put("success", true);
    }

    /** Fichier regle pour le grossiste de cette commande ; null : export habituel. */
    public Fichier fichier(String commandeId) throws IOException {
        if (StringUtils.isBlank(commandeId)) {
            return null;
        }
        List<?> l = em.createNativeQuery("SELECT m.reglage FROM t_order o JOIN modele_fichier_grossiste m"
                + " ON m.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID AND m.sens = 'EXPORT' AND m.statut = 'enable'"
                + " WHERE o.lg_ORDER_ID = ?1 LIMIT 1").setParameter(1, commandeId).getResultList();
        if (l.isEmpty()) {
            return null;
        }
        ModeleExport m;
        try {
            m = ModeleExport.de(String.valueOf(l.get(0)));
        } catch (IllegalArgumentException e) {
            LOG.log(Level.WARNING, "Reglage d''export illisible, export habituel : {0}", e.getMessage());
            return null;
        }
        Commande c = commande(commandeId);
        return new Fichier("commande_" + c.reference.replaceAll("[^A-Za-z0-9._-]", "_") + "_%s." + m.getExtension(),
                m.fichier(c.reference, c.jour, c.lignes));
    }

    private TGrossiste verrouiller(String grossisteId) {
        return StringUtils.isBlank(grossisteId) ? null
                : em.find(TGrossiste.class, grossisteId, LockModeType.PESSIMISTIC_WRITE);
    }

    /** {id, reglage} du reglage actif, ou null. */
    private Object[] reglage(String grossisteId) {
        List<?> l = em
                .createNativeQuery("SELECT id, reglage FROM modele_fichier_grossiste WHERE lg_GROSSISTE_ID = ?1"
                        + " AND sens = 'EXPORT' AND statut = 'enable' LIMIT 1")
                .setParameter(1, StringUtils.defaultString(grossisteId)).getResultList();
        return l.isEmpty() ? null : (Object[]) l.get(0);
    }

    private static boolean memeVersion(Object[] r, String version) {
        return (r == null ? "" : ModelesEnregistres.version(String.valueOf(r[1])))
                .equals(StringUtils.defaultString(version));
    }

    /** Meme choix du code grossiste et meme ordre de lignes que l'export habituel. */
    private Commande commande(String id) {
        Object[] e = (Object[]) em
                .createNativeQuery(
                        "SELECT str_REF_ORDER, dt_CREATED, lg_GROSSISTE_ID FROM t_order" + " WHERE lg_ORDER_ID = ?1")
                .setParameter(1, id).getSingleResult();
        Commande c = new Commande();
        c.reference = StringUtils.defaultString((String) e[0]);
        c.jour = e[1] == null ? null : new java.sql.Date(((Date) e[1]).getTime()).toLocalDate();
        @SuppressWarnings("unchecked")
        List<Object[]> l = em.createNativeQuery(
                "SELECT f.int_CIP, f.int_EAN13, (SELECT g.str_CODE_ARTICLE FROM t_famille_grossiste g"
                        + " WHERE g.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND g.lg_GROSSISTE_ID = ?2"
                        + " AND g.str_STATUT = 'enable' LIMIT 1), f.str_NAME, d.int_NUMBER, d.ug, d.int_PAF_DETAIL,"
                        + " d.int_PRICE_DETAIL FROM t_order_detail d JOIN t_famille f"
                        + " ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_ORDER_ID = ?1 ORDER BY d.lg_ORDERDETAIL_ID")
                .setParameter(1, id).setParameter(2, e[2]).getResultList();
        for (Object[] x : l) {
            c.lignes.add(new ModeleExport.Ligne((String) x[0], (String) x[1], (String) x[2], (String) x[3],
                    entier(x[4]), entier(x[5]), entier(x[6]), entier(x[7])));
        }
        return c;
    }

    private static int entier(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }

    /** Grossiste sans commande : deux lignes inventees, annoncees comme telles. */
    private static Commande exemple() {
        Commande c = new Commande();
        c.reference = "EXEMPLE";
        c.jour = LocalDate.now();
        c.lignes = Arrays.asList(
                new ModeleExport.Ligne("1234567", "3400912345678", "A100", "PRODUIT EXEMPLE 1", 10, 1, 1200, 1700),
                new ModeleExport.Ligne("7654321", "", "", "PRODUIT EXEMPLE 2", 3, 0, 850, 1210));
        return c;
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }
}
