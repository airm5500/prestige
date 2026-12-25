package rest.service.impl.messages;

import java.sql.Timestamp;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 15/12 : messages entre collegues (a un collegue ou a un groupe), groupes d'utilisateurs, et ce que chaque poste doit
 * signaler par un toast (messages recus, taches en attente pour qui a le droit de les traiter).
 * <p>
 * Le texte des messages n'est jamais journalise : aucune trace, aucun message d'erreur ne le contient.
 */
@Stateless
public class MessageInterneService {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private static final String NOM = "TRIM(CONCAT(IFNULL(%1$s.str_FIRST_NAME, ''), ' ', IFNULL(%1$s.str_LAST_NAME, '')))";

    private static String nom(String alias) {
        return String.format(NOM, alias);
    }

    /* ------------------------------------------------------------ parametre */

    /** Duree des toasts en secondes (KEY_NOTIFICATION_DUREE_TOAST), 45 si absente ou hors bornes. */
    public int duree() {
        List<?> r = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                .setParameter(1, MessagesInternes.CLE_DUREE).getResultList();
        return MessagesInternes.duree(r.isEmpty() || r.get(0) == null ? null : r.get(0).toString());
    }

    /* ------------------------------------------------------------ destinataires */

    /** Collegues actifs (sans soi) et groupes dont le nom contient la recherche. */
    public JSONObject destinataires(String moi, String recherche) {
        String filtre = "%" + (recherche == null ? "" : recherche.trim()) + "%";
        JSONArray data = new JSONArray();
        /* demande mobile 87 : « destinataires » = membres sans soi, le nombre que rendra envoyer */
        List<?> groupes = em
                .createNativeQuery("SELECT g.id, g.nom, COUNT(u.lg_USER_ID), COUNT(IF(u.lg_USER_ID <> ?2, 1, NULL))"
                        + " FROM t_groupe_utilisateur g LEFT JOIN t_groupe_utilisateur_membre m ON m.groupe_id = g.id"
                        + " LEFT JOIN t_user u ON u.lg_USER_ID = m.user_id AND u.str_STATUT = 'enable'"
                        + " WHERE g.nom LIKE ?1 GROUP BY g.id, g.nom ORDER BY g.nom LIMIT 50")
                .setParameter(1, filtre).setParameter(2, moi).getResultList();
        for (Object o : groupes) {
            Object[] r = (Object[]) o;
            data.put(new JSONObject().put("cle", "g:" + str(r[0])).put("nom", "Groupe " + str(r[1]))
                    .put("type", "groupe").put("membres", num(r[2])).put("destinataires", num(r[3])));
        }
        List<?> gens = em
                .createNativeQuery("SELECT u.lg_USER_ID, " + nom("u") + " AS n FROM t_user u"
                        + " WHERE u.str_STATUT = 'enable' AND u.lg_USER_ID <> ?1 AND u.lg_USER_ID <> '00'" + " AND ("
                        + nom("u") + " LIKE ?2 OR u.str_LOGIN LIKE ?2) ORDER BY n LIMIT 100")
                .setParameter(1, moi).setParameter(2, filtre).getResultList();
        for (Object o : gens) {
            Object[] r = (Object[]) o;
            data.put(new JSONObject().put("cle", "u:" + str(r[0])).put("nom", str(r[1])).put("type", "collegue"));
        }
        return ok().put("data", data).put("total", data.length());
    }

    /** Utilisateurs actifs (pour composer un groupe), sans l'utilisateur systeme. */
    public JSONObject utilisateurs(String recherche) {
        String filtre = "%" + (recherche == null ? "" : recherche.trim()) + "%";
        List<?> gens = em.createNativeQuery("SELECT u.lg_USER_ID, " + nom("u") + " AS n FROM t_user u"
                + " WHERE u.str_STATUT = 'enable' AND u.lg_USER_ID <> '00' AND (" + nom("u") + " LIKE ?1"
                + " OR u.str_LOGIN LIKE ?1) ORDER BY n LIMIT 300").setParameter(1, filtre).getResultList();
        JSONArray data = new JSONArray();
        for (Object o : gens) {
            Object[] r = (Object[]) o;
            data.put(new JSONObject().put("id", str(r[0])).put("nom", str(r[1])));
        }
        return ok().put("data", data).put("total", data.length());
    }

    /* ------------------------------------------------------------ envoi */

    /**
     * Envoi a un collegue (« u:id ») ou a un groupe (« g:id ») : un message, une ligne par destinataire actif (sans
     * l'expediteur). Rien n'est enregistre si le texte ou le destinataire est refuse.
     */
    public JSONObject envoyer(String moi, String cle, String brut) {
        String refus = MessagesInternes.refusTexte(brut);
        if (refus != null) {
            return echec(refus);
        }
        String[] c = MessagesInternes.clef(cle);
        if (c == null) {
            return echec("Choisissez un destinataire dans la liste.");
        }
        Set<String> actifs = new HashSet<>();
        List<String> membres = new ArrayList<>();
        String groupeId = null;
        String groupeNom = null;
        if ("g".equals(c[0])) {
            List<?> g = em.createNativeQuery("SELECT nom FROM t_groupe_utilisateur WHERE id = ?1").setParameter(1, c[1])
                    .getResultList();
            if (g.isEmpty()) {
                return echec("Ce groupe n'existe plus.");
            }
            groupeId = c[1];
            groupeNom = str(g.get(0));
            for (Object o : em
                    .createNativeQuery("SELECT m.user_id, u.str_STATUT FROM t_groupe_utilisateur_membre m"
                            + " JOIN t_user u ON u.lg_USER_ID = m.user_id WHERE m.groupe_id = ?1 ORDER BY m.user_id")
                    .setParameter(1, groupeId).getResultList()) {
                Object[] r = (Object[]) o;
                membres.add(str(r[0]));
                if ("enable".equals(str(r[1]))) {
                    actifs.add(str(r[0]));
                }
            }
        } else {
            List<?> u = em.createNativeQuery("SELECT str_STATUT FROM t_user WHERE lg_USER_ID = ?1")
                    .setParameter(1, c[1]).getResultList();
            membres.add(c[1]);
            if (!u.isEmpty() && "enable".equals(str(u.get(0))) && !"00".equals(c[1])) {
                actifs.add(c[1]);
            }
        }
        List<String> dest = MessagesInternes.destinataires(membres, moi, actifs);
        if (dest.isEmpty()) {
            return echec(groupeId != null ? "Ce groupe n'a aucun autre membre actif : rien n'est envoyé."
                    : "Ce destinataire n'est pas un collègue actif : rien n'est envoyé.");
        }
        String id = UUID.randomUUID().toString();
        Timestamp maintenant = new Timestamp(System.currentTimeMillis());
        em.createNativeQuery("INSERT INTO t_message_interne (id, expediteur_id, groupe_id, groupe_nom, texte, cree_le)"
                + " VALUES (?1, ?2, ?3, ?4, ?5, ?6)").setParameter(1, id).setParameter(2, moi).setParameter(3, groupeId)
                .setParameter(4, groupeNom).setParameter(5, MessagesInternes.texte(brut)).setParameter(6, maintenant)
                .executeUpdate();
        for (String d : dest) {
            em.createNativeQuery("INSERT INTO t_message_interne_dest (message_id, destinataire_id) VALUES (?1, ?2)")
                    .setParameter(1, id).setParameter(2, d).executeUpdate();
        }
        return ok().put("id", id).put("destinataires", dest.size()).put("groupe", groupeNom == null ? "" : groupeNom);
    }

    /* ------------------------------------------------------------ lecture */

    /**
     * Collegues avec qui « de » a echange : dernier message, nombre d'echanges, non lus (recus par « de »). Plan du
     * 21/12, point 6 : un collegue desactive n'est plus liste, sauf tant qu'un de ses messages reste non lu (sinon la
     * pastille des non lus ne pourrait plus etre videe). Les messages sont gardes : reactive, il revient avec eux.
     * <p>
     * Demande mobile 87 : « extrait », debut du dernier message echange. Le dernier message est celui que montre le fil
     * (date puis identifiant) ; seuls ses 81 premiers caracteres sont lus en base.
     */
    public JSONObject conversations(String de) {
        List<?> l = em.createNativeQuery("SELECT c.autre, c.nom, c.dernier, c.total, c.non_lus, LEFT(t.texte, "
                + (MessagesInternes.EXTRAIT_CONVERSATION + 1) + ") FROM (SELECT x.autre, " + nom("u") + " AS nom,"
                + " MAX(x.cree_le) AS dernier, COUNT(*) AS total, SUM(x.non_lu) AS non_lus,"
                /* date sur 20 caracteres puis identifiant : le plus grand est le dernier message */
                + " MAX(CONCAT(DATE_FORMAT(x.cree_le, '%Y%m%d%H%i%s%f'), x.id)) AS clef"
                + " FROM (SELECT d.destinataire_id AS autre, m.id, m.cree_le, 0 AS non_lu FROM t_message_interne m"
                + " JOIN t_message_interne_dest d ON d.message_id = m.id WHERE m.expediteur_id = ?1"
                + " UNION ALL SELECT m.expediteur_id, m.id, m.cree_le, d.lu_le IS NULL FROM t_message_interne m"
                + " JOIN t_message_interne_dest d ON d.message_id = m.id WHERE d.destinataire_id = ?1) x"
                + " LEFT JOIN t_user u ON u.lg_USER_ID = x.autre GROUP BY x.autre, " + nom("u") + ", u.str_STATUT"
                + " HAVING IFNULL(u.str_STATUT, 'enable') = 'enable' OR SUM(x.non_lu) > 0"
                + " ORDER BY MAX(x.cree_le) DESC LIMIT 500) c"
                + " LEFT JOIN t_message_interne t ON t.id = SUBSTRING(c.clef, 21) ORDER BY c.dernier DESC")
                .setParameter(1, de).getResultList();
        JSONArray data = new JSONArray();
        for (Object o : l) {
            Object[] r = (Object[]) o;
            data.put(new JSONObject().put("avec", str(r[0])).put("nom", str(r[1])).put("dernier", date(r[2]))
                    .put("total", num(r[3])).put("nonLus", num(r[4]))
                    .put("extrait", MessagesInternes.extraitConversation(str(r[5]))));
        }
        return ok().put("data", data).put("total", data.length());
    }

    /** Fil entre « de » et « avec », du plus ancien au plus recent (500 derniers). */
    public JSONObject fil(String de, String avec) {
        List<?> l = em.createNativeQuery("SELECT * FROM (SELECT m.id, m.expediteur_id, d.destinataire_id, " + nom("e")
                + ", " + nom("r") + ", m.groupe_nom, m.texte, m.cree_le, d.lu_le FROM t_message_interne m"
                + " JOIN t_message_interne_dest d ON d.message_id = m.id LEFT JOIN t_user e ON e.lg_USER_ID = m.expediteur_id"
                + " LEFT JOIN t_user r ON r.lg_USER_ID = d.destinataire_id"
                + " WHERE (m.expediteur_id = ?1 AND d.destinataire_id = ?2) OR (m.expediteur_id = ?2 AND d.destinataire_id = ?1)"
                + " ORDER BY m.cree_le DESC, m.id DESC LIMIT 500) x ORDER BY x.cree_le, x.id").setParameter(1, de)
                .setParameter(2, avec).getResultList();
        JSONArray data = new JSONArray();
        for (Object o : l) {
            Object[] r = (Object[]) o;
            boolean envoye = de.equals(str(r[1]));
            data.put(new JSONObject().put("id", str(r[0])).put("expediteur", str(r[1])).put("destinataire", str(r[2]))
                    .put("de", str(r[3])).put("a", str(r[4])).put("groupe", str(r[5])).put("texte", str(r[6]))
                    .put("creeLe", date(r[7])).put("luLe", date(r[8])).put("lu", r[8] != null)
                    .put("sens", envoye ? "envoye" : "recu"));
        }
        return ok().put("data", data).put("total", data.length()).put("nomAvec", nomDe(avec)).put("nomDe", nomDe(de));
    }

    /**
     * Messages recus de « avec » marques lus (et signales : plus de toast pour eux). Nombre marque. Avec « ids » :
     * seuls ces messages, ceux que l'ecran affichait (un message arrive entre l'affichage et le marquage reste non lu).
     */
    public JSONObject lus(String moi, String avec, List<String> ids) {
        if (ids != null && ids.isEmpty()) {
            return ok().put("marques", 0).put("nonLus", nonLus(moi));
        }
        StringBuilder sql = new StringBuilder(
                "UPDATE t_message_interne_dest d JOIN t_message_interne m ON m.id = d.message_id"
                        + " SET d.lu_le = NOW(3), d.signale_le = IFNULL(d.signale_le, NOW(3))"
                        + " WHERE d.destinataire_id = ?1 AND m.expediteur_id = ?2 AND d.lu_le IS NULL");
        if (ids != null) {
            sql.append(" AND m.id IN (");
            for (int i = 0; i < ids.size(); i++) {
                sql.append(i == 0 ? "" : ", ").append('?').append(i + 3);
            }
            sql.append(')');
        }
        javax.persistence.Query u = em.createNativeQuery(sql.toString()).setParameter(1, moi).setParameter(2, avec);
        if (ids != null) {
            for (int i = 0; i < ids.size(); i++) {
                u.setParameter(i + 3, ids.get(i));
            }
        }
        int n = u.executeUpdate();
        return ok().put("marques", n).put("nonLus", nonLus(moi));
    }

    /** Un message recu marque lu (clic sur son toast). */
    public JSONObject lu(String moi, String messageId) {
        int n = em
                .createNativeQuery(
                        "UPDATE t_message_interne_dest SET lu_le = NOW(3), signale_le = IFNULL(signale_le, NOW(3))"
                                + " WHERE message_id = ?1 AND destinataire_id = ?2 AND lu_le IS NULL")
                .setParameter(1, messageId).setParameter(2, moi).executeUpdate();
        List<?> e = em
                .createNativeQuery("SELECT m.expediteur_id FROM t_message_interne m JOIN t_message_interne_dest d"
                        + " ON d.message_id = m.id WHERE m.id = ?1 AND d.destinataire_id = ?2")
                .setParameter(1, messageId).setParameter(2, moi).getResultList();
        if (e.isEmpty()) {
            return echec("Message introuvable.");
        }
        return ok().put("marques", n).put("avec", str(e.get(0))).put("nonLus", nonLus(moi));
    }

    public int nonLus(String moi) {
        return num(em
                .createNativeQuery(
                        "SELECT COUNT(*) FROM t_message_interne_dest WHERE destinataire_id = ?1" + " AND lu_le IS NULL")
                .setParameter(1, moi).getSingleResult());
    }

    /* ------------------------------------------------------------ toasts */

    /**
     * Messages recus pas encore signales : chacun est marque signale une seule fois (deux onglets du meme compte ne le
     * recoivent pas deux fois), puis renvoye pour son toast (extrait du texte).
     */
    public JSONArray messagesASignaler(String moi) {
        List<?> l = em
                .createNativeQuery("SELECT m.id, m.expediteur_id, " + nom("e") + ", m.groupe_nom, m.texte, m.cree_le"
                        + " FROM t_message_interne_dest d JOIN t_message_interne m ON m.id = d.message_id"
                        + " LEFT JOIN t_user e ON e.lg_USER_ID = m.expediteur_id WHERE d.destinataire_id = ?1"
                        + " AND d.signale_le IS NULL AND d.lu_le IS NULL ORDER BY m.cree_le, m.id LIMIT 20")
                .setParameter(1, moi).getResultList();
        JSONArray data = new JSONArray();
        for (Object o : l) {
            Object[] r = (Object[]) o;
            int n = em
                    .createNativeQuery("UPDATE t_message_interne_dest SET signale_le = NOW(3) WHERE message_id = ?1"
                            + " AND destinataire_id = ?2 AND signale_le IS NULL")
                    .setParameter(1, str(r[0])).setParameter(2, moi).executeUpdate();
            if (n == 1) {
                data.put(new JSONObject().put("id", str(r[0])).put("de", str(r[1])).put("deNom", str(r[2]))
                        .put("groupe", str(r[3])).put("texte", MessagesInternes.extrait(str(r[4])))
                        .put("creeLe", date(r[5])));
            }
        }
        return data;
    }

    /**
     * Taches en attente (vente close, non annulee) creees depuis FENETRE_TACHES_HEURES et jamais signalees a cet
     * utilisateur, hors de celles qu'il a lui-meme creees (il le sait deja) : chacune est notee une seule fois, puis
     * renvoyee pour son toast. L'appelant verifie le droit.
     */
    public JSONArray tachesASignaler(String moi) {
        List<?> l = em.createNativeQuery("SELECT t.id, t.type, t.cip, t.libelle, t.quantite, t.cree_le"
                + " FROM t_tache_interne t JOIN t_preenregistrement v ON v.lg_PREENREGISTREMENT_ID = t.vente_id"
                + " WHERE t.statut = 'EN_ATTENTE' AND v.str_STATUT = 'is_Closed' AND IFNULL(v.b_IS_CANCEL, 0) = 0"
                + " AND t.cree_le >= NOW() - INTERVAL " + MessagesInternes.FENETRE_TACHES_HEURES + " HOUR"
                + " AND t.auteur_id <> ?1"
                + " AND NOT EXISTS (SELECT 1 FROM t_tache_interne_signal s WHERE s.tache_id = t.id AND s.user_id = ?1)"
                + " ORDER BY t.cree_le, t.id LIMIT 50").setParameter(1, moi).getResultList();
        JSONArray data = new JSONArray();
        for (Object o : l) {
            Object[] r = (Object[]) o;
            int n = em
                    .createNativeQuery("INSERT IGNORE INTO t_tache_interne_signal (tache_id, user_id, signale_le)"
                            + " VALUES (?1, ?2, NOW(3))")
                    .setParameter(1, str(r[0])).setParameter(2, moi).executeUpdate();
            if (n == 1) {
                data.put(new JSONObject().put("id", str(r[0])).put("type", str(r[1])).put("cip", str(r[2]))
                        .put("libelle", str(r[3])).put("quantite", num(r[4])).put("creeLe", date(r[5])));
            }
        }
        return data;
    }

    /* ------------------------------------------------------------ groupes */

    public JSONObject groupes() {
        List<?> l = em.createNativeQuery("SELECT g.id, g.nom, g.cree_par, " + nom("c") + ", g.cree_le,"
                + " (SELECT GROUP_CONCAT(m.user_id ORDER BY m.user_id SEPARATOR ',') FROM t_groupe_utilisateur_membre m"
                + " JOIN t_user a ON a.lg_USER_ID = m.user_id AND a.str_STATUT = 'enable'"
                + " WHERE m.groupe_id = g.id), (SELECT GROUP_CONCAT(" + nom("u") + " ORDER BY " + nom("u")
                + " SEPARATOR ', ') FROM t_groupe_utilisateur_membre m JOIN t_user u ON u.lg_USER_ID = m.user_id"
                + " AND u.str_STATUT = 'enable' WHERE m.groupe_id = g.id) FROM t_groupe_utilisateur g LEFT JOIN t_user c ON c.lg_USER_ID = g.cree_par"
                + " ORDER BY g.nom").getResultList();
        JSONArray data = new JSONArray();
        for (Object o : l) {
            Object[] r = (Object[]) o;
            String ids = str(r[5]);
            data.put(new JSONObject().put("id", str(r[0])).put("nom", str(r[1])).put("creePar", str(r[2]))
                    .put("createur", str(r[3])).put("creeLe", date(r[4]))
                    .put("membres", ids.isEmpty() ? new JSONArray() : new JSONArray(ids.split(",")))
                    .put("noms", str(r[6])));
        }
        return ok().put("data", data).put("total", data.length());
    }

    /**
     * Cree (id vide) ou modifie un groupe : nom unique, membres actifs. Modifier ou supprimer : son createur, ou le
     * pharmacien, l'administrateur et le super administrateur (voitTout).
     */
    public JSONObject enregistrerGroupe(String moi, boolean voitTout, String id, String nomBrut, List<String> membres) {
        String refus = MessagesInternes.refusNomGroupe(nomBrut);
        if (refus != null) {
            return echec(refus);
        }
        String nomGroupe = MessagesInternes.nomGroupe(nomBrut);
        Set<String> actifs = new HashSet<>();
        for (Object o : em.createNativeQuery("SELECT lg_USER_ID FROM t_user WHERE str_STATUT = 'enable'")
                .getResultList()) {
            actifs.add(str(o));
        }
        List<String> retenus = MessagesInternes.destinataires(membres, null, actifs);
        if (retenus.isEmpty()) {
            return echec("Choisissez au moins un membre.");
        }
        List<?> meme = em.createNativeQuery("SELECT id FROM t_groupe_utilisateur WHERE nom = ?1 AND id <> ?2")
                .setParameter(1, nomGroupe).setParameter(2, id == null ? "" : id).getResultList();
        if (!meme.isEmpty()) {
            return echec("Un groupe porte déjà ce nom.");
        }
        if (id == null || id.trim().isEmpty()) {
            id = UUID.randomUUID().toString();
            em.createNativeQuery(
                    "INSERT INTO t_groupe_utilisateur (id, nom, cree_par, cree_le) VALUES (?1, ?2, ?3, NOW())")
                    .setParameter(1, id).setParameter(2, nomGroupe).setParameter(3, moi).executeUpdate();
        } else {
            String r = refusGroupe(moi, voitTout, id);
            if (r != null) {
                return echec(r);
            }
            em.createNativeQuery("UPDATE t_groupe_utilisateur SET nom = ?1 WHERE id = ?2").setParameter(1, nomGroupe)
                    .setParameter(2, id).executeUpdate();
            /*
             * plan du 21/12, point 6 : les membres desactives ne sont plus affiches ; ils restent dans le groupe, sinon
             * le renommer les en retirerait sans que personne le voie, et leur reactivation ne les y ramenerait pas
             */
            em.createNativeQuery("DELETE m FROM t_groupe_utilisateur_membre m JOIN t_user u ON u.lg_USER_ID = m.user_id"
                    + " WHERE m.groupe_id = ?1 AND u.str_STATUT = 'enable'").setParameter(1, id).executeUpdate();
        }
        for (String u : retenus) {
            em.createNativeQuery("INSERT INTO t_groupe_utilisateur_membre (groupe_id, user_id) VALUES (?1, ?2)")
                    .setParameter(1, id).setParameter(2, u).executeUpdate();
        }
        return ok().put("id", id).put("membres", retenus.size());
    }

    public JSONObject supprimerGroupe(String moi, boolean voitTout, String id) {
        String r = refusGroupe(moi, voitTout, id);
        if (r != null) {
            return echec(r);
        }
        em.createNativeQuery("DELETE FROM t_groupe_utilisateur_membre WHERE groupe_id = ?1").setParameter(1, id)
                .executeUpdate();
        em.createNativeQuery("DELETE FROM t_groupe_utilisateur WHERE id = ?1").setParameter(1, id).executeUpdate();
        return ok();
    }

    private String refusGroupe(String moi, boolean voitTout, String id) {
        List<?> g = em.createNativeQuery("SELECT cree_par FROM t_groupe_utilisateur WHERE id = ?1").setParameter(1, id)
                .getResultList();
        if (g.isEmpty()) {
            return "Ce groupe n'existe plus.";
        }
        if (!voitTout && !moi.equals(str(g.get(0)))) {
            return "Seuls son créateur, le pharmacien et l'administrateur peuvent modifier ce groupe.";
        }
        return null;
    }

    /* ------------------------------------------------------------ outils */

    public String nomDe(String id) {
        List<?> l = em.createNativeQuery("SELECT " + nom("u") + " FROM t_user u WHERE u.lg_USER_ID = ?1")
                .setParameter(1, id).getResultList();
        return l.isEmpty() ? "" : str(l.get(0));
    }

    private static JSONObject ok() {
        return new JSONObject().put("success", true);
    }

    public static JSONObject echec(String m) {
        return new JSONObject().put("success", false).put("message", m);
    }

    private static String str(Object o) {
        return o == null ? "" : o.toString();
    }

    private static int num(Object o) {
        if (o instanceof Boolean) {
            return ((Boolean) o) ? 1 : 0;
        }
        return o == null ? 0 : ((Number) o).intValue();
    }

    private static String date(Object o) {
        return o instanceof Date ? new SimpleDateFormat("yyyy-MM-dd HH:mm:ss").format((Date) o) : "";
    }
}
