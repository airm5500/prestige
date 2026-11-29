package rest.service.impl;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.impl.rh.PointageBadge;

/**
 * Plan du 29/11, point 11 : pointage par badge depuis le bouton « Pointage » de la page de connexion (postes de
 * l'officine, lecteur de codes-barres branche). Memes regles que le pointage par telephone (MobileServiceImpl.pointer)
 * : doublon a moins de 2 minutes refuse, sens inverse du dernier pointage des 16 dernieres heures ; source BADGE,
 * terminal « Page de connexion ». Badge actif, non expire, d'un employe actif ; pour un QR, le secret est verifie. Le
 * contenu lu n'est jamais trace (le QR porte le secret du badge).
 */
@Stateless
public class PointageBadgeService {

    private static final Logger LOG = Logger.getLogger(PointageBadgeService.class.getName());

    /** Coupe seulement par « 0 » : le parametre absent laisse le pointage par badge permis. */
    public static final String PARAMETRE = "KEY_RH_POINTAGE_BADGE";
    public static final String SOURCE = "BADGE";
    public static final String TERMINAL = "Page de connexion";
    public static final String MSG_NON_RECONNU = "Badge non reconnu : badge désactivé, expiré, ou employé inactif.";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    public boolean actif() {
        return !"0"
                .equals(StringUtils.trim(premier("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1", PARAMETRE)));
    }

    /** Numero lu (pour limiter les essais), ou null. */
    public static String numero(String contenu) {
        PointageBadge.Lecture l = PointageBadge.lire(contenu);
        return l == null ? null : l.numero;
    }

    public JSONObject pointer(String contenu) {
        if (!actif()) {
            return refus("Le pointage par badge est désactivé par l'officine.");
        }
        PointageBadge.Lecture l = PointageBadge.lire(contenu);
        if (l == null) {
            return refus("Lecture du badge illisible : présentez de nouveau le badge.").put("illisible", true);
        }
        try {
            String[] e = employe(l);
            if (e == null) {
                LOG.info("pointage par badge refuse (badge "
                        + StringUtils.abbreviate(l.numero.replaceAll("[^A-Za-z0-9-]", "?"), 30) + ")");
                return refus(MSG_NON_RECONNU).put("nonReconnu", true);
            }
            String nom = (StringUtils.defaultString(e[2]) + " " + StringUtils.defaultString(e[1])).trim();
            LocalDateTime t = LocalDateTime.now().withNano(0);
            @SuppressWarnings("unchecked")
            List<Object[]> d = em.createNativeQuery(
                    "SELECT horodatage, sens FROM t_pointage WHERE employe_id = ?1" + " ORDER BY horodatage DESC")
                    .setParameter(1, e[0]).setMaxResults(1).getResultList();
            String sens = d.isEmpty() ? PointageBadge.decider(null, null, t)
                    : PointageBadge.decider(((Timestamp) d.get(0)[0]).toLocalDateTime(), t(d.get(0)[1]), t);
            if (sens == null) {
                return refus("Pointage déjà enregistré il y a moins de deux minutes pour " + nom + ".")
                        .put("doublon", true).put("nom", nom);
            }
            String id = UUID.randomUUID().toString();
            int n = em.createNativeQuery("INSERT IGNORE INTO t_pointage (id, employe_id, horodatage, sens, source,"
                    + " terminal, saisi_par, motif, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7, NOW())")
                    .setParameter(1, id).setParameter(2, e[0]).setParameter(3, Timestamp.valueOf(t))
                    .setParameter(4, sens).setParameter(5, SOURCE).setParameter(6, TERMINAL)
                    .setParameter(7, "Badge " + l.numero).executeUpdate();
            if (n == 0) {
                return refus("Pointage déjà enregistré à cette heure pour " + nom + ".").put("doublon", true);
            }
            String hm = String.format("%02d:%02d", t.getHour(), t.getMinute());
            return new JSONObject().put("success", true).put("id", id).put("sens", sens).put("heure", hm)
                    .put("nom", nom).put("message", PointageBadge.message(sens, hm, nom));
        } catch (RuntimeException x) {
            LOG.log(Level.SEVERE, "pointage par badge : " + x.getClass().getName());
            return refus("Pointage impossible : réessayez.");
        }
    }

    /** [id, nom, prenoms] de l'employe du badge, ou null ; code-barres : la seconde lecture possible ensuite. */
    String[] employe(PointageBadge.Lecture l) {
        String[] e = employe(l, l.numero);
        /*
         * la seconde lecture seulement si la premiere n'est le numero d'aucun badge (meme desactive) : un badge
         * desactive ne doit jamais faire pointer quelqu'un d'autre
         */
        if (e != null || l.autre == null || premier("SELECT numero FROM t_rh_badge WHERE numero = ?1", l.numero) != null
                || premier("SELECT id FROM t_employe WHERE badge = ?1", l.numero) != null) {
            return e;
        }
        return employe(l, l.autre);
    }

    @SuppressWarnings("unchecked")
    private String[] employe(PointageBadge.Lecture l, String numero) {
        List<Object[]> r = em.createNativeQuery("SELECT e.id, e.nom, e.prenoms, b.secret_hash FROM t_rh_badge b"
                + " JOIN t_employe e ON e.id = b.employe_id AND e.statut = 'ACTIF'"
                + " WHERE b.numero = ?1 AND b.statut = 'ACTIF' AND (b.dt_expiration IS NULL OR b.dt_expiration >= CURDATE())")
                .setParameter(1, numero).setMaxResults(1).getResultList();
        if (!r.isEmpty()) {
            Object[] x = r.get(0);
            if (l.qr()) {
                /* QR : le secret de ce badge-ci (un exemplaire reimprime depuis n'est plus reconnu) */
                if (x[3] == null || !MessageDigest.isEqual(x[3].toString().getBytes(StandardCharsets.US_ASCII),
                        util.BadgeQr.empreinte(l.secret).getBytes(StandardCharsets.US_ASCII))) {
                    return null;
                }
            }
            return new String[] { t(x[0]), t(x[1]), t(x[2]) };
        }
        if (l.qr()) {
            return null;
        }
        /* numero saisi dans la fiche de l'employe, sans badge emis (la pointeuse le reconnait deja) */
        List<Object[]> f = em
                .createNativeQuery("SELECT e.id, e.nom, e.prenoms FROM t_employe e WHERE e.badge = ?1"
                        + " AND e.statut = 'ACTIF' AND NOT EXISTS (SELECT 1 FROM t_rh_badge b WHERE b.numero = ?1)")
                .setParameter(1, numero).setMaxResults(2).getResultList();
        return f.size() == 1 ? new String[] { t(f.get(0)[0]), t(f.get(0)[1]), t(f.get(0)[2]) } : null;
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    private static String t(Object o) {
        return o == null ? "" : o.toString().trim();
    }

    private String premier(String sql, Object... p) {
        javax.persistence.Query q = em.createNativeQuery(sql);
        for (int i = 0; i < p.length; i++) {
            q.setParameter(i + 1, p[i]);
        }
        List<?> l = q.setMaxResults(1).getResultList();
        return l.isEmpty() || l.get(0) == null ? null : l.get(0).toString();
    }
}
