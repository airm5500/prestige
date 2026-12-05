package rest.service.mobile;

import java.time.LocalDateTime;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;

/**
 * Synchronisations des terminaux (05/12/2026) : identite de l'officine, age maximal d'une operation en file, cle deja
 * recue, et journal des envois ({@code t_synchro_terminal}). Regles dans {@link SynchroTerminalRegles}.
 * <p>
 * Migration V8.2.9 non passee (table ou parametre absents) : aucun controle, aucun journal, comportement d'origine.
 */
@Stateless
public class SynchroTerminalService {

    private static final Logger LOG = Logger.getLogger(SynchroTerminalService.class.getName());
    public static final String PARAM_IDENTIFIANT = "KEY_OFFICINE_IDENTIFIANT";
    public static final String PARAM_AGE_MAX = "KEY_SYNCHRO_AGE_MAX_HEURES";

    private static volatile boolean tablePresente;
    private static volatile long tableVerifieeA;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Un envoi depuis la file, tel que lu avant son traitement. */
    public static final class Envoi {
        public LocalDateTime recuLe;
        public long debut;
        public LocalDateTime saisieLe;
        public String appareil;
        public String poste;
        public String utilisateurId;
        public String typeOperation;
        public String route;
        public String chemin;
        public String cle;
        public String officineOrigine;
        public String officineOrigineNom;
        public boolean cleDejaConnue;
    }

    /** Tables de la migration V8.2.9 presentes (verifie au plus une fois par minute tant qu'elles manquent). */
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public boolean disponible() {
        if (tablePresente) {
            return true;
        }
        long now = System.currentTimeMillis();
        if (tableVerifieeA != 0 && now - tableVerifieeA < 60_000L) {
            return false;
        }
        try {
            Number n = (Number) em
                    .createNativeQuery("SELECT COUNT(*) FROM information_schema.tables "
                            + "WHERE table_schema = DATABASE() AND table_name = 't_synchro_terminal'")
                    .getSingleResult();
            tablePresente = n != null && n.intValue() > 0;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "t_synchro_terminal : verification de la table impossible", e);
            tablePresente = false;
        }
        tableVerifieeA = now;
        return tablePresente;
    }

    /** Identifiant de cette officine (KEY_OFFICINE_IDENTIFIANT) ; null si absent. */
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public String officineId() {
        return SynchroTerminalRegles.officine(parametre(PARAM_IDENTIFIANT));
    }

    /** Nom de l'officine (nom complet, sinon nom abrege) ; null si illisible. */
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public String officineNom() {
        try {
            List<?> l = em
                    .createNativeQuery("SELECT COALESCE(NULLIF(TRIM(str_NOM_COMPLET), ''), "
                            + "NULLIF(TRIM(str_NOM_ABREGE), '')) FROM t_officine ORDER BY lg_OFFICINE_ID LIMIT 1")
                    .getResultList();
            return l.isEmpty() || l.get(0) == null ? null : l.get(0).toString();
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "nom de l'officine illisible", e);
            return null;
        }
    }

    /** KEY_SYNCHRO_AGE_MAX_HEURES ; 0 (aucune limite) si absent ou invalide. */
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public int ageMaxHeures() {
        String v = parametre(PARAM_AGE_MAX);
        try {
            int n = v == null ? 0 : Integer.parseInt(v.trim());
            return Math.max(n, 0);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /**
     * La cle a deja abouti : creation gardee dans mobile_client_ref ; pour les routes qui ont leur propre cle (ticket
     * monnaie, paiement, versement d'inventaire), envoi deja recu au journal sur la meme route. Une route sans
     * anti-doublon n'est jamais dite « deja recue » : un second envoi y serait vraiment refait.
     */
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public boolean cleDejaConnue(String cle, String type, String route) {
        if (cle == null) {
            return false;
        }
        try {
            List<?> l = em.createNativeQuery("SELECT 1 FROM mobile_client_ref WHERE ref = ?1 AND entity_id IS NOT NULL")
                    .setParameter(1, cle).getResultList();
            if (!l.isEmpty()) {
                return true;
            }
        } catch (RuntimeException e) {
            LOG.log(Level.FINE, "mobile_client_ref illisible", e);
        }
        if (!SynchroTerminalRegles.clePropre(type)) {
            return false;
        }
        return !em
                .createNativeQuery("SELECT 1 FROM t_synchro_terminal WHERE client_ref = ?1 AND route = ?2"
                        + " AND resultat IN ('" + SynchroTerminalRegles.RECUE + "', '"
                        + SynchroTerminalRegles.DEJA_RECUE + "') LIMIT 1")
                .setParameter(1, cle).setParameter(2, route).getResultList().isEmpty();
    }

    /** Une ligne de journal par envoi, dans sa propre transaction (un refus n'ecrit rien d'autre). */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void journaliser(Envoi e, SynchroTerminalRegles.Resultat r, int statut) {
        long duree = Math.max(0L, (System.nanoTime() - e.debut) / 1_000_000L);
        em.createNativeQuery("INSERT INTO t_synchro_terminal (recu_le, saisie_le, appareil, poste, utilisateur_id,"
                + " type_operation, route, client_ref, officine_origine, officine_origine_nom, resultat, code, motif,"
                + " statut_http, duree_ms) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)")
                .setParameter(1, java.sql.Timestamp.valueOf(e.recuLe))
                .setParameter(2, e.saisieLe == null ? null : java.sql.Timestamp.valueOf(e.saisieLe))
                .setParameter(3, e.appareil).setParameter(4, e.poste).setParameter(5, e.utilisateurId)
                .setParameter(6, e.typeOperation).setParameter(7, e.route).setParameter(8, e.cle)
                .setParameter(9, e.officineOrigine).setParameter(10, e.officineOrigineNom).setParameter(11, r.resultat)
                .setParameter(12, r.code).setParameter(13, r.motif).setParameter(14, statut)
                .setParameter(15, (int) Math.min(duree, Integer.MAX_VALUE)).executeUpdate();
    }

    /** Annonce d'un terminal a la connexion : une ligne par terminal, remplacee a chaque annonce. */
    @TransactionAttribute(TransactionAttributeType.REQUIRED)
    public void enregistrerEtat(String terminal, String appareil, String poste, String utilisateurId, int enAttente,
            LocalDateTime plusAncienne, String parType, String officineAnnoncee) {
        em.createNativeQuery(
                "INSERT INTO t_synchro_terminal_etat (terminal, appareil, poste, utilisateur_id, en_attente,"
                        + " plus_ancienne, par_type, officine_annoncee, annonce_le) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NOW(3))"
                        + " ON DUPLICATE KEY UPDATE appareil = VALUES(appareil), poste = VALUES(poste),"
                        + " utilisateur_id = VALUES(utilisateur_id), en_attente = VALUES(en_attente),"
                        + " plus_ancienne = VALUES(plus_ancienne), par_type = VALUES(par_type),"
                        + " officine_annoncee = VALUES(officine_annoncee), annonce_le = VALUES(annonce_le)")
                .setParameter(1, terminal).setParameter(2, appareil).setParameter(3, poste)
                .setParameter(4, utilisateurId).setParameter(5, enAttente)
                .setParameter(6, plusAncienne == null ? null : java.sql.Timestamp.valueOf(plusAncienne))
                .setParameter(7, parType).setParameter(8, officineAnnoncee).executeUpdate();
    }

    /** Filtre du menu : periode (jours inclus), appareil, resultat, type. */
    public static final class Filtre {
        public java.time.LocalDate du;
        public java.time.LocalDate au;
        public String appareil;
        public String resultat;
        public String type;

        String where(List<Object> v) {
            StringBuilder w = new StringBuilder(" WHERE j.recu_le >= ?1 AND j.recu_le < ?2");
            v.add(java.sql.Timestamp.valueOf(du.atStartOfDay()));
            v.add(java.sql.Timestamp.valueOf(au.plusDays(1).atStartOfDay()));
            if (appareil != null) {
                v.add(appareil);
                w.append(" AND COALESCE(j.appareil, CONCAT('poste:', j.poste)) = ?").append(v.size());
            }
            if (resultat != null) {
                v.add(resultat);
                w.append(" AND j.resultat = ?").append(v.size());
            }
            if (type != null) {
                v.add(type);
                w.append(" AND j.type_operation = ?").append(v.size());
            }
            return w.toString();
        }
    }

    private javax.persistence.Query requete(String sql, List<Object> v) {
        javax.persistence.Query q = em.createNativeQuery(sql);
        for (int i = 0; i < v.size(); i++) {
            q.setParameter(i + 1, v.get(i));
        }
        return q;
    }

    /** Nombre d'envois par resultat sur le filtre (sans le filtre de resultat). */
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public java.util.Map<String, Long> compteurs(Filtre f) {
        Filtre g = new Filtre();
        g.du = f.du;
        g.au = f.au;
        g.appareil = f.appareil;
        g.type = f.type;
        List<Object> v = new java.util.ArrayList<>();
        java.util.Map<String, Long> m = new java.util.LinkedHashMap<>();
        m.put(SynchroTerminalRegles.RECUE, 0L);
        m.put(SynchroTerminalRegles.DEJA_RECUE, 0L);
        m.put(SynchroTerminalRegles.REFUSEE, 0L);
        @SuppressWarnings("unchecked")
        List<Object[]> l = requete(
                "SELECT j.resultat, COUNT(*) FROM t_synchro_terminal j" + g.where(v) + " GROUP BY j.resultat", v)
                        .getResultList();
        for (Object[] o : l) {
            m.put(String.valueOf(o[0]), ((Number) o[1]).longValue());
        }
        return m;
    }

    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public long total(Filtre f) {
        List<Object> v = new java.util.ArrayList<>();
        return ((Number) requete("SELECT COUNT(*) FROM t_synchro_terminal j" + f.where(v), v).getSingleResult())
                .longValue();
    }

    /**
     * Lignes du journal, les plus recentes d'abord : id, recu_le, saisie_le, appareil, poste, utilisateur (prenom nom),
     * type, route, cle, officine d'origine, nom annonce, resultat, code, motif, statut, duree.
     */
    @SuppressWarnings("unchecked")
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public List<Object[]> journal(Filtre f, int debut, int nombre) {
        List<Object> v = new java.util.ArrayList<>();
        String w = f.where(v);
        return requete("SELECT j.id, DATE_FORMAT(j.recu_le, '%d/%m/%Y %H:%i:%s'),"
                + " DATE_FORMAT(j.saisie_le, '%d/%m/%Y %H:%i:%s'), j.appareil, j.poste,"
                + " TRIM(CONCAT(COALESCE(u.str_FIRST_NAME, ''), ' ', COALESCE(u.str_LAST_NAME, ''))), j.type_operation,"
                + " j.route, j.client_ref, j.officine_origine, j.officine_origine_nom, j.resultat, j.code, j.motif,"
                + " j.statut_http, j.duree_ms, TIMESTAMPDIFF(MINUTE, j.saisie_le, j.recu_le)"
                + " FROM t_synchro_terminal j LEFT JOIN t_user u ON u.lg_USER_ID = j.utilisateur_id" + w
                + " ORDER BY j.id DESC LIMIT " + Math.max(0, debut) + ", " + Math.max(1, Math.min(nombre, 1000)), v)
                        .getResultList();
    }

    /** Appareils et types vus sur la periode (listes du menu). */
    @SuppressWarnings("unchecked")
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public List<Object[]> appareils(Filtre f) {
        List<Object> v = new java.util.ArrayList<>();
        Filtre g = new Filtre();
        g.du = f.du;
        g.au = f.au;
        return requete("SELECT COALESCE(j.appareil, CONCAT('poste:', j.poste)) k, MAX(j.poste), MAX(j.appareil)"
                + " FROM t_synchro_terminal j" + g.where(v)
                + " AND (j.appareil IS NOT NULL OR j.poste IS NOT NULL) GROUP BY k ORDER BY MAX(j.poste), k", v)
                        .getResultList();
    }

    @SuppressWarnings("unchecked")
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public List<Object> types(Filtre f) {
        List<Object> v = new java.util.ArrayList<>();
        Filtre g = new Filtre();
        g.du = f.du;
        g.au = f.au;
        return requete("SELECT DISTINCT j.type_operation FROM t_synchro_terminal j" + g.where(v)
                + " ORDER BY j.type_operation", v).getResultList();
    }

    /**
     * Etat annonce par chaque terminal, le plus recent d'abord : terminal, appareil, poste, utilisateur, en attente,
     * plus ancienne, detail par type, officine annoncee, annonce le.
     */
    @SuppressWarnings("unchecked")
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public List<Object[]> terminaux() {
        return em.createNativeQuery("SELECT e.terminal, e.appareil, e.poste,"
                + " TRIM(CONCAT(COALESCE(u.str_FIRST_NAME, ''), ' ', COALESCE(u.str_LAST_NAME, ''))), e.en_attente,"
                + " DATE_FORMAT(e.plus_ancienne, '%d/%m/%Y %H:%i'), e.par_type, e.officine_annoncee,"
                + " DATE_FORMAT(e.annonce_le, '%d/%m/%Y %H:%i:%s')"
                + " FROM t_synchro_terminal_etat e LEFT JOIN t_user u ON u.lg_USER_ID = e.utilisateur_id"
                + " ORDER BY e.en_attente > 0 DESC, e.annonce_le DESC LIMIT 500").getResultList();
    }

    private String parametre(String cle) {
        try {
            List<?> l = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                    .setParameter(1, cle).getResultList();
            return l.isEmpty() || l.get(0) == null ? null : l.get(0).toString();
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "parametre " + cle + " illisible", e);
            return null;
        }
    }
}
