/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import dal.ApplicationEvent;
import dal.SupportTicket;
import dal.TParameters;
import dal.TUser;
import java.io.File;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Asynchronous;
import javax.ejb.EJB;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.annotation.security.PermitAll;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.TypedQuery;
import org.apache.commons.lang3.StringUtils;
import rest.service.SupportEventService;
import rest.service.SupportBusinessException;
import rest.service.SupportTicketService;
import rest.service.dto.SupportEventDTO;
import util.AppParameters;
import util.Constant;
import util.DateCommonUtils;

/**
 *
 * @author koben
 */
@PermitAll
@Stateless
public class SupportEventServiceImpl implements SupportEventService {

    private static final Logger LOG = Logger.getLogger(SupportEventServiceImpl.class.getName());
    /**
     * Journaux des postes de capitale (08/12, G) : sans base, une ligne courte par endroit et par minute au lieu d'une
     * pile GRAVE a chaque essai ; les autres erreurs gardent leur pile.
     */
    private static final JournalBaseInjoignable JOURNAL_BASE = new JournalBaseInjoignable();

    private static final String KEY_SUPPORT_STORAGE_DIR = "SUPPORT_STORAGE_DIR";
    private static final String KEY_SUPPORT_EMAIL = "SUPPORT_EMAIL";
    private static final String KEY_AUTO_TICKET_ENABLED = "SUPPORT_AUTO_TICKET_ENABLED";
    private static final String KEY_AUTO_TICKET_SEUIL = "SUPPORT_AUTO_TICKET_SEUIL";
    private static final DateTimeFormatter DATE_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private SupportTicketService supportTicketService;
    @EJB
    private rest.service.SmsFournisseurService smsFournisseurService;

    @Asynchronous
    @Override
    public void record(SupportEventDTO dto, String utilisateur) {
        try {
            if (dto == null || StringUtils.isBlank(dto.getMessageCourt())) {
                return;
            }
            String signature = buildSignature(dto);
            ApplicationEvent event = findBySignature(signature);
            if (event != null) {
                event = compter(event, utilisateur);
            } else {
                event = insererOuCompter(buildEvent(dto, signature, utilisateur));
                if (event == null) {
                    return;
                }
            }
            addOccurrence(event);
            applyAutoTicket(event);
        } catch (Exception e) {
            // la capture d'un evenement ne doit jamais perturber l'application
            JOURNAL_BASE.journaliser(LOG, "record", e);
        }
    }

    @Override
    public List<ApplicationEvent> findAll(int start, int limit, String niveau) {
        return findAll(start, limit, niveau, null);
    }

    /**
     * Liste des evenements, filtree par niveau et par recherche libre.
     *
     * <p>
     * La recherche est un « contient », insensible a la casse, et porte sur les colonnes textuelles de la liste :
     * message, module, type, ecran ou URL, utilisateur. Sans elle, retrouver un bug signale par une officine imposait
     * de parcourir les pages une a une.
     */
    @Override
    public List<ApplicationEvent> findAll(int start, int limit, String niveau, String recherche) {
        return findAll(start, limit, niveau, recherche, null, null, null);
    }

    /**
     * Liste filtree comme {@link #findAll(int, int, String, String)}, plus le module et la periode (demande du 02/11).
     * La periode porte sur la derniere apparition, comme le recapitulatif de l'Historique et la purge.
     */
    @Override
    public List<ApplicationEvent> findAll(int start, int limit, String niveau, String recherche, String module,
            String du, String au) {
        StringBuilder jpql = new StringBuilder("SELECT o FROM ApplicationEvent o WHERE 1=1");
        Map<String, Object> params = criteresDeRecherche(jpql, niveau, recherche, module, du, au);
        jpql.append(" ORDER BY o.lastSeenAt DESC");
        TypedQuery<ApplicationEvent> query = em.createQuery(jpql.toString(), ApplicationEvent.class);
        params.forEach(query::setParameter);
        query.setFirstResult(start);
        // limit <= 0 : tout le resultat, pour l'export ; sinon la page demandee.
        if (limit > 0) {
            query.setMaxResults(limit);
        }
        return query.getResultList();
    }

    @Override
    public long count(String niveau) {
        return count(niveau, null);
    }

    @Override
    public long count(String niveau, String recherche) {
        return count(niveau, recherche, null, null, null);
    }

    @Override
    public long count(String niveau, String recherche, String module, String du, String au) {
        StringBuilder jpql = new StringBuilder("SELECT COUNT(o) FROM ApplicationEvent o WHERE 1=1");
        Map<String, Object> params = criteresDeRecherche(jpql, niveau, recherche, module, du, au);
        TypedQuery<Long> query = em.createQuery(jpql.toString(), Long.class);
        params.forEach(query::setParameter);
        return query.getSingleResult();
    }

    /**
     * Criteres communs a la liste, au comptage et a l'export : les trois doivent voir exactement le meme ensemble, sans
     * quoi la pagination et le total ne s'accordent plus.
     */
    private Map<String, Object> criteresDeRecherche(StringBuilder jpql, String niveau, String recherche, String module,
            String du, String au) {
        Map<String, Object> params = new java.util.HashMap<>();
        if (StringUtils.isNotBlank(niveau) && !"TOUS".equalsIgnoreCase(niveau)) {
            jpql.append(" AND o.niveau = :niveau");
            params.put("niveau", niveau);
        }
        if (StringUtils.isNotBlank(recherche)) {
            jpql.append(" AND (LOWER(o.messageCourt) LIKE :terme OR LOWER(o.module) LIKE :terme")
                    .append(" OR LOWER(o.type) LIKE :terme OR LOWER(o.urlOuEcran) LIKE :terme")
                    .append(" OR LOWER(o.utilisateur) LIKE :terme)");
            params.put("terme", "%" + recherche.trim().toLowerCase() + "%");
        }
        if (StringUtils.isNotBlank(module) && !"TOUS".equalsIgnoreCase(module)) {
            jpql.append(" AND o.module = :module");
            params.put("module", module.trim());
        }
        // dates au format yyyy-MM-dd, bornes incluses : une date invalide leve une erreur, pas une liste non filtree
        if (StringUtils.isNotBlank(du)) {
            jpql.append(" AND o.lastSeenAt >= :du");
            params.put("du", LocalDate.parse(du.trim()).atStartOfDay());
        }
        if (StringUtils.isNotBlank(au)) {
            jpql.append(" AND o.lastSeenAt < :au");
            params.put("au", LocalDate.parse(au.trim()).plusDays(1).atStartOfDay());
        }
        return params;
    }

    @Override
    public List<String> modules() {
        return em.createQuery("SELECT DISTINCT o.module FROM ApplicationEvent o WHERE o.module IS NOT NULL"
                + " AND o.module <> '' ORDER BY o.module", String.class).getResultList();
    }

    @Override
    public Path fichierLog(String eventId) {
        ApplicationEvent event = eventId == null ? null : em.find(ApplicationEvent.class, eventId);
        if (event == null || StringUtils.isBlank(event.getLogRef())) {
            return null;
        }
        try {
            Path base = getStorageBase().resolve("logs").toRealPath();
            Path file = Paths.get(event.getLogRef()).toRealPath();
            // Securite : le fichier doit etre SOUS le dossier logs du support (pas de lecture arbitraire).
            return file.startsWith(base) && Files.isRegularFile(file) ? file : null;
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public String readLogContent(String eventId) {
        ApplicationEvent event = em.find(ApplicationEvent.class, eventId);
        if (event == null) {
            return "Aucun fichier log associé à cet événement.";
        }
        if (StringUtils.isBlank(event.getLogRef())) {
            return StringUtils.isBlank(event.getStackExtrait()) ? "Aucun fichier log associé à cet événement."
                    : extraitConserve(event, "Aucun fichier log associé à cet événement.");
        }
        try {
            Path base = getStorageBase().resolve("logs").toRealPath();
            Path file = Paths.get(event.getLogRef()).toRealPath();
            // Securite : le fichier doit etre SOUS le dossier logs du support (pas de lecture arbitraire).
            if (!file.startsWith(base)) {
                return "Chemin de log non autorisé.";
            }
            long taille = Files.size(file);
            if (taille > 1024L * 1024L) {
                return "Fichier log trop volumineux (" + (taille / 1024)
                        + " Ko) : ouvrez-le directement sur le poste :\n" + event.getLogRef();
            }
            return new String(Files.readAllBytes(file), StandardCharsets.UTF_8);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "readLogContent " + eventId, e);
            // Le fichier a disparu (purge, ou dossier de travail change avec le compte du serveur) : on rend
            // l'extrait conserve en base, qui suffit a nommer la cause.
            // Rapport du 13/11, point 7 : detail garde en base en entier (evenement constate sur une caisse, dont le
            // fichier est sur le disque de la caisse) : rendu tel quel, identique au fichier.
            if (detailComplet(event.getStackExtrait())) {
                return event.getStackExtrait();
            }
            return extraitConserve(event,
                    "Fichier de détail introuvable sur le disque (purgé, ou écrit par une installation précédente) :\n"
                            + event.getLogRef() + "\nDossier de travail actuel : " + getStorageBase().resolve("logs"));
        }
    }

    /**
     * Contexte metier d'une erreur survenue sur la vente, deduit de l'adresse appelee : identite de la vente concernee,
     * son etat et qui la tenait.
     *
     * Sans cela, l'evenement ne dit que « violation d'integrite sur la ligne 4c8f... » : il faut alors interroger la
     * base pour savoir de quelle vente il s'agissait et dans quel etat elle etait, ce qui n'est plus possible a
     * distance. Recherche bornee : une vente, sinon une ligne de vente, et jamais d'echec propage.
     */
    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public String contexteMetier(String uri) {
        // Transaction DEDIEE : on lit la vente alors qu'une exception vient de survenir, donc alors que la
        // transaction appelante peut deja etre condamnee ; la lecture ne doit pas s'y greffer.
        try {
            if (StringUtils.isBlank(uri) || !uri.contains("/vente")) {
                return null;
            }
            for (String segment : uri.split("/")) {
                if (segment.length() < 20) {
                    continue;
                }
                Object[] vente = chercherVente(segment, false);
                if (vente == null) {
                    vente = chercherVente(segment, true);
                }
                if (vente != null) {
                    return decrireVente((String) vente[0], (String) vente[1], (java.util.Date) vente[2],
                            (java.util.Date) vente[3], (String) vente[4]);
                }
            }
            return null;
        } catch (Exception e) {
            LOG.log(Level.FINE, "contexteMetier " + uri, e);
            return null;
        }
    }

    /** Vente designee par son identifiant, ou par l'identifiant d'une de ses lignes quand {@code parLigne}. */
    private Object[] chercherVente(String identifiant, boolean parLigne) {
        try {
            String sql = "SELECT p.str_REF, p.str_STATUT, p.dt_CREATED, p.dt_UPDATED,"
                    + " CONCAT_WS(' ', u.str_FIRST_NAME, u.str_LAST_NAME) FROM t_preenregistrement p"
                    + " LEFT JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID"
                    + (parLigne
                            ? " JOIN t_preenregistrement_detail d"
                                    + " ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
                                    + " WHERE d.lg_PREENREGISTREMENT_DETAIL_ID = ?1"
                            : " WHERE p.lg_PREENREGISTREMENT_ID = ?1");
            List<Object[]> lignes = em.createNativeQuery(sql).setParameter(1, identifiant).setMaxResults(1)
                    .getResultList();
            return lignes.isEmpty() ? null : lignes.get(0);
        } catch (Exception e) {
            LOG.log(Level.FINE, "chercherVente " + identifiant, e);
            return null;
        }
    }

    /** Une ligne lisible : « Vente N° 260903_00035 (clôturée), créée le ..., dernière écriture le ..., par ... ». */
    static String decrireVente(String reference, String statut, java.util.Date creee, java.util.Date modifiee,
            String operateur) {
        StringBuilder texte = new StringBuilder("Vente concernée : N° ")
                .append(StringUtils.defaultIfBlank(reference, "(sans référence)"));
        texte.append(" (").append(libelleStatutVente(statut)).append(")");
        String creation = DateCommonUtils.formatDateHeureCreation(creee);
        if (!creation.isEmpty()) {
            texte.append(", créée le ").append(creation);
        }
        String ecriture = DateCommonUtils.formatDateHeureCreation(modifiee);
        if (!ecriture.isEmpty()) {
            texte.append(", dernière écriture le ").append(ecriture);
        }
        if (StringUtils.isNotBlank(operateur)) {
            texte.append(", par ").append(operateur.trim());
        }
        return texte.append('.').toString();
    }

    /** Statut technique de la vente traduit pour le journal. */
    private static String libelleStatutVente(String statut) {
        if (Constant.STATUT_IS_CLOSED.equals(statut)) {
            return "clôturée, donc encaissée";
        }
        if (Constant.STATUT_IS_PROGRESS.equals(statut)) {
            return "en cours";
        }
        return StringUtils.defaultIfBlank(statut, "état inconnu");
    }

    /** Extrait conserve en base, precede de la raison pour laquelle le fichier complet n'a pas pu etre lu. */
    private String extraitConserve(ApplicationEvent event, String entete) {
        if (StringUtils.isBlank(event.getStackExtrait())) {
            return entete;
        }
        return entete + "\n\n--- Détail conservé avec l'événement ---\n" + event.getStackExtrait();
    }

    @Override
    public String getParameter(String key) {
        return getParameterValue(key);
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void recordJobRun(String code) {
        try {
            String hostname = StringUtils.abbreviate(StringUtils.defaultString(System.getProperty("user.name")) + "@"
                    + StringUtils.defaultString(System.getProperty("os.name")), 255);
            em.createNativeQuery("INSERT INTO t_support_job_run (code, last_run_at, hostname) VALUES (?1, NOW(), ?2) "
                    + "ON DUPLICATE KEY UPDATE last_run_at = NOW(), hostname = ?2").setParameter(1, code)
                    .setParameter(2, hostname).executeUpdate();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "recordJobRun " + code, e);
        }
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void recordServerIncident(String code, String niveau, String message, String detail) {
        try {
            String signature = sha256Hex("SERVEUR|" + StringUtils.trimToEmpty(code));
            ApplicationEvent connu = findBySignature(signature);
            if (connu != null) {
                /*
                 * Incident deja enregistre : on ne cree pas de doublon, mais on COMPTE. L'ancienne version repartait
                 * sans rien faire, si bien qu'un incident survenu quarante fois dans la journee se lisait comme survenu
                 * une seule fois - or c'est justement le nombre, et l'heure de la derniere fois, qui disent si le
                 * probleme s'aggrave et a quel moment de la journee il frappe.
                 */
                connu = compter(connu, null);
                addOccurrence(connu);
                return;
            }
            SupportEventDTO dto = dtoServeur(code, message, detail);
            ApplicationEvent event = evenementServeur(signature, code, niveau, message, detail,
                    job.PosteLocal.nomMachine(), LocalDateTime.now());
            event.setLogRef(writeLogFile(event.getId(), dto, event.getUtilisateur()));
            event = insererOuCompter(event);
            if (event == null) {
                return;
            }
            addOccurrence(event);
            applyAutoTicket(event);
        } catch (Exception e) {
            /* retour de Codex (08/12, point 8) : un seul endroit, quel que soit le code (codes horodates) */
            JOURNAL_BASE.journaliser(LOG, "recordServerIncident", e);
        }
    }

    static SupportEventDTO dtoServeur(String code, String message, String detail) {
        SupportEventDTO dto = new SupportEventDTO();
        dto.setType("SERVEUR");
        dto.setModule("SERVEUR");
        dto.setUrlOuEcran("serveur:" + StringUtils.abbreviate(code, 240));
        dto.setMessageCourt(message);
        dto.setStack(detail);
        return dto;
    }

    /** Evenement d'un incident du serveur (sans le fichier de detail, ecrit par l'appelant). */
    static ApplicationEvent evenementServeur(String signature, String code, String niveau, String message,
            String detail, String poste, LocalDateTime date) {
        SupportEventDTO dto = dtoServeur(code, message, detail);
        ApplicationEvent event = new ApplicationEvent();
        event.setSignature(signature);
        event.setType("SERVEUR");
        event.setNiveau(normalizeNiveau(niveau));
        event.setModule("SERVEUR");
        event.setMessageCourt(StringUtils.abbreviate(StringUtils.defaultIfBlank(message, "Incident serveur"), 500));
        event.setUrlOuEcran(StringUtils.abbreviate(dto.getUrlOuEcran(), 255));
        /*
         * Journal du support de capitale, 07/12 (defaut B) : le poste qui a constate l'incident est lu dans la colonne
         * Utilisateur, comme pour les evenements des caisses ; le detail est garde en base (rapport du 13/11, point 7),
         * sinon il n'etait lisible que dans un fichier sur le disque de ce poste.
         */
        String utilisateur = StringUtils.isBlank(poste) ? "WATCHDOG" : "WATCHDOG [" + poste.trim() + "]";
        event.setUtilisateur(StringUtils.abbreviate(utilisateur, 255));
        event.setOccurrences(1);
        event.setLastSeenAt(date);
        if (StringUtils.isNotBlank(detail)) {
            event.setStackExtrait(detailEnBase(contenuDetail(dto, utilisateur, date)));
        }
        return event;
    }

    @Override
    public String createTicketFromEvent(String eventId, TUser user) {
        ApplicationEvent event = em.find(ApplicationEvent.class, eventId);
        if (event == null) {
            throw new SupportBusinessException("Événement introuvable");
        }
        if (StringUtils.isNotBlank(event.getTicketId())) {
            SupportTicket existing = em.find(SupportTicket.class, event.getTicketId());
            if (existing != null) {
                return existing.getNumero();
            }
        }
        SupportTicket ticket = supportTicketService.createTicket(user, "[Bug] " + event.getMessageCourt(),
                buildTicketDescription(event), event.getModule(), "BUG", prioriteFromNiveau(event.getNiveau()));
        ticket.setEventSignature(event.getSignature());
        ticket.setApplicationEventId(event.getId());
        event.setTicketId(ticket.getId());
        return ticket.getNumero();
    }

    @Override
    public Map<String, Object> sante() {
        Map<String, Object> sante = new LinkedHashMap<>();
        long start = System.nanoTime();
        try {
            em.createNativeQuery("SELECT 1").getSingleResult();
            sante.put("baseConnectee", true);
            sante.put("latenceBaseMs", (System.nanoTime() - start) / 1_000_000);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "sante: base", e);
            sante.put("baseConnectee", false);
            sante.put("latenceBaseMs", -1);
        }
        Runtime runtime = Runtime.getRuntime();
        sante.put("jvmMemoireUtiliseeMo", (runtime.totalMemory() - runtime.freeMemory()) / (1024 * 1024));
        sante.put("jvmMemoireMaxMo", runtime.maxMemory() / (1024 * 1024));
        sante.put("uptimeMinutes", ManagementFactory.getRuntimeMXBean().getUptime() / 60000);
        try {
            sante.put("erreurs24h", countErrorsSince(LocalDateTime.now().minusHours(24)));
            sante.put("erreurs7j", countErrorsSince(LocalDateTime.now().minusDays(7)));
            sante.put("ticketsOuverts", supportTicketService.countOpen());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "sante: compteurs", e);
        }
        AppParameters sp = AppParameters.getInstance();
        sante.put("emailSupportConfigure", StringUtils.isNotBlank(getParameterValue(KEY_SUPPORT_EMAIL)));
        sante.put("emailExpediteurConfigure", sp.expediteurConfigure());
        sante.put("smtpHost", sp.smtpHost);
        try {
            sante.put("sms", smsFournisseurService.etatConfiguration().toMap());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "sante: sms", e);
        }
        File storage = getStorageBase().toFile();
        sante.put("dossierSupport", storage.getAbsolutePath());
        sante.put("espaceDisqueLibreMo", storage.exists() ? storage.getUsableSpace() / (1024 * 1024) : -1);
        sante.put("derniersIncidents", lastIncidents());
        return sante;
    }

    @Override
    public int purgeOldEvents() {
        int purged = 0;
        Map<String, Integer> retentions = new HashMap<>();
        retentions.put(ApplicationEvent.NIVEAU_INFO, getIntParameter("SUPPORT_RETENTION_INFO", 30));
        retentions.put(ApplicationEvent.NIVEAU_WARN, getIntParameter("SUPPORT_RETENTION_WARN", 60));
        retentions.put(ApplicationEvent.NIVEAU_ERROR, getIntParameter("SUPPORT_RETENTION_ERROR", 90));
        retentions.put(ApplicationEvent.NIVEAU_FATAL, getIntParameter("SUPPORT_RETENTION_FATAL", 180));
        for (Map.Entry<String, Integer> retention : retentions.entrySet()) {
            try {
                LocalDateTime cutoff = LocalDateTime.now().minusDays(retention.getValue());
                List<ApplicationEvent> events = em.createQuery(
                        "SELECT o FROM ApplicationEvent o WHERE o.ticketId IS NULL AND o.niveau = :niveau AND o.lastSeenAt < :cutoff",
                        ApplicationEvent.class).setParameter("niveau", retention.getKey())
                        .setParameter("cutoff", cutoff).getResultList();
                for (ApplicationEvent event : events) {
                    deleteLogFile(event.getLogRef());
                    em.createNativeQuery("DELETE FROM t_application_event_occurrence WHERE event_id = ?1")
                            .setParameter(1, event.getId()).executeUpdate();
                    em.remove(event);
                    purged++;
                }
            } catch (Exception e) {
                LOG.log(Level.SEVERE, "purgeOldEvents " + retention.getKey(), e);
            }
        }
        if (purged > 0) {
            LOG.log(Level.INFO, "Purge Centre de Support : {0} événement(s) supprimé(s)", purged);
        }
        return purged;
    }

    /**
     * Enregistre la date/heure de cette occurrence (niveaux ERROR/FATAL uniquement) avec l'utilisateur + IP + poste qui
     * l'a constatee, plafonnee a 100 lignes par evenement (les plus anciennes sont supprimees). Best-effort : ne
     * perturbe jamais la capture.
     */
    private void addOccurrence(ApplicationEvent event) {
        try {
            if (event == null || !(ApplicationEvent.NIVEAU_ERROR.equals(event.getNiveau())
                    || ApplicationEvent.NIVEAU_FATAL.equals(event.getNiveau()))) {
                return;
            }
            em.createNativeQuery(
                    "INSERT INTO t_application_event_occurrence (id, event_id, seen_at, constate_par) VALUES (LEFT(UUID(), 50), ?1, NOW(), ?2)")
                    .setParameter(1, event.getId()).setParameter(2, StringUtils.abbreviate(event.getUtilisateur(), 255))
                    .executeUpdate();
            em.createNativeQuery("DELETE FROM t_application_event_occurrence WHERE event_id = ?1 AND id NOT IN ("
                    + "SELECT id FROM (SELECT id FROM t_application_event_occurrence WHERE event_id = ?1 "
                    + "ORDER BY seen_at DESC LIMIT 100) conserve)").setParameter(1, event.getId()).executeUpdate();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "addOccurrence", e);
        }
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<String> findOccurrences(String eventId) {
        List<String> dates = new ArrayList<>();
        try {
            List<Object> rows = em
                    .createNativeQuery("SELECT CONCAT(DATE_FORMAT(seen_at, '%d/%m/%Y %H:%i:%s'), "
                            + "IF(constate_par IS NULL OR constate_par = '', '', CONCAT('  —  ', constate_par))) "
                            + "FROM t_application_event_occurrence WHERE event_id = ?1 ORDER BY seen_at DESC")
                    .setParameter(1, eventId).getResultList();
            for (Object row : rows) {
                dates.add(String.valueOf(row));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "findOccurrences " + eventId, e);
        }
        return dates;
    }

    @Override
    public long countForPurge(String niveaux, String avantLe, boolean inclureTickets) {
        try {
            StringBuilder jpql = new StringBuilder("SELECT COUNT(o) FROM ApplicationEvent o WHERE 1=1");
            Map<String, Object> params = buildPurgeCriteria(jpql, niveaux, avantLe, inclureTickets);
            TypedQuery<Long> query = em.createQuery(jpql.toString(), Long.class);
            params.forEach(query::setParameter);
            return query.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "countForPurge", e);
            return 0;
        }
    }

    @Override
    public int purgeSelective(String niveaux, String avantLe, boolean inclureTickets, String utilisateur) {
        int purged = 0;
        try {
            StringBuilder jpql = new StringBuilder("SELECT o FROM ApplicationEvent o WHERE 1=1");
            Map<String, Object> params = buildPurgeCriteria(jpql, niveaux, avantLe, inclureTickets);
            TypedQuery<ApplicationEvent> query = em.createQuery(jpql.toString(), ApplicationEvent.class);
            params.forEach(query::setParameter);
            for (ApplicationEvent event : query.getResultList()) {
                deleteLogFile(event.getLogRef());
                em.createNativeQuery("DELETE FROM t_application_event_occurrence WHERE event_id = ?1")
                        .setParameter(1, event.getId()).executeUpdate();
                em.remove(event);
                purged++;
            }
            if (purged > 0) {
                recordMaintenance("PURGE_EVENEMENTS",
                        "Purge manuelle du journal : " + purged + " événement(s) supprimé(s)"
                                + (StringUtils.isNotBlank(niveaux) ? " (niveaux " + niveaux + ")" : " (tous niveaux)")
                                + (StringUtils.isNotBlank(avantLe) ? " avant le " + avantLe : "")
                                + (inclureTickets ? ", y compris les événements liés à un ticket" : ""),
                        utilisateur);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "purgeSelective", e);
        }
        return purged;
    }

    private Map<String, Object> buildPurgeCriteria(StringBuilder jpql, String niveaux, String avantLe,
            boolean inclureTickets) {
        Map<String, Object> params = new HashMap<>();
        if (StringUtils.isNotBlank(niveaux)) {
            List<String> liste = new ArrayList<>();
            for (String niveau : niveaux.split(",")) {
                String normalise = StringUtils.upperCase(StringUtils.trimToEmpty(niveau));
                if (StringUtils.isNotBlank(normalise)) {
                    liste.add(normalise);
                }
            }
            if (!liste.isEmpty()) {
                jpql.append(" AND o.niveau IN :niveaux");
                params.put("niveaux", liste);
            }
        }
        if (StringUtils.isNotBlank(avantLe)) {
            jpql.append(" AND o.lastSeenAt < :avantLe");
            params.put("avantLe", LocalDate.parse(avantLe.trim()).atStartOfDay());
        }
        if (!inclureTickets) {
            jpql.append(" AND o.ticketId IS NULL");
        }
        return params;
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> recap(String dtStart, String dtEnd) {
        List<Map<String, Object>> recap = new ArrayList<>();
        try {
            StringBuilder sql = new StringBuilder(
                    "SELECT o.module, o.type, o.niveau, COUNT(*) AS nb_anomalies, SUM(o.occurrences) AS total_occurrences, "
                            + "DATE_FORMAT(MAX(o.last_seen_at), '%d/%m/%Y %H:%i') AS derniere_apparition "
                            + "FROM t_application_event o WHERE 1=1");
            List<Object> params = new ArrayList<>();
            if (StringUtils.isNotBlank(dtStart)) {
                sql.append(" AND o.last_seen_at >= ?").append(params.size() + 1);
                params.add(dtStart.trim() + " 00:00:00");
            }
            if (StringUtils.isNotBlank(dtEnd)) {
                sql.append(" AND o.last_seen_at <= ?").append(params.size() + 1);
                params.add(dtEnd.trim() + " 23:59:59");
            }
            sql.append(" GROUP BY o.module, o.type, o.niveau ORDER BY total_occurrences DESC, nb_anomalies DESC");
            javax.persistence.Query query = em.createNativeQuery(sql.toString());
            for (int i = 0; i < params.size(); i++) {
                query.setParameter(i + 1, params.get(i));
            }
            for (Object[] row : (List<Object[]>) query.getResultList()) {
                Map<String, Object> ligne = new LinkedHashMap<>();
                ligne.put("module", row[0]);
                ligne.put("type", row[1]);
                ligne.put("niveau", row[2]);
                ligne.put("nbAnomalies", ((Number) row[3]).longValue());
                ligne.put("totalOccurrences", ((Number) row[4]).longValue());
                ligne.put("derniereApparition", row[5]);
                recap.add(ligne);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "recap", e);
        }
        return recap;
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void recordMaintenance(String action, String message, String utilisateur) {
        try {
            ApplicationEvent event = new ApplicationEvent();
            // Signature unique par execution : chaque action de maintenance reste un evenement distinct
            // (pas de deduplication), pour garder l'historique complet de qui a fait quoi et quand.
            event.setSignature(sha256Hex("MAINTENANCE|" + StringUtils.trimToEmpty(action) + "|" + event.getId()));
            event.setType("MAINTENANCE");
            event.setNiveau(ApplicationEvent.NIVEAU_INFO);
            event.setModule("SUPPORT");
            event.setMessageCourt(StringUtils.abbreviate(StringUtils.defaultIfBlank(message, action), 500));
            event.setUrlOuEcran("maintenance:" + StringUtils.abbreviate(action, 240));
            event.setUtilisateur(StringUtils.abbreviate(StringUtils.defaultIfBlank(utilisateur, "SYSTEME"), 255));
            event.setOccurrences(1);
            event.setLastSeenAt(LocalDateTime.now());
            // journal support du 26/11 (J26-3) : une maintenance porte sa version comme les autres evenements
            String version = util.VersionBuild.libelle();
            if (!version.isEmpty()) {
                event.setVersionApp(version);
            }
            em.persist(event);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "recordMaintenance " + action, e);
        }
    }

    /**
     * Retours du 10/10 (journal de l'officine : « Duplicate entry ... for key uk_application_event_signature ») : deux
     * erreurs identiques enregistrees au meme instant ne trouvaient ni l'une ni l'autre l'evenement et l'inseraient
     * toutes les deux ; la seconde echouait sur l'index unique et Hibernate l'ecrivait en ERREUR dans le journal du
     * serveur, alors qu'il ne s'agit que d'une occurrence de plus (et elle etait perdue). L'insertion se fait donc en
     * une seule instruction de la base : nouvelle signature, l'evenement est cree ; signature deja la (meme a la
     * milliseconde pres), son compteur augmente. Plus aucun message d'erreur, aucune occurrence perdue.
     *
     * @return l'evenement tel qu'il est en base (cree ou compte), ou null s'il est introuvable
     */
    private ApplicationEvent insererOuCompter(ApplicationEvent ev) {
        LocalDateTime maintenant = LocalDateTime.now();
        em.createNativeQuery(
                "INSERT INTO t_application_event (id, created_at, modified_at, status, last_seen_at, module,"
                        + " type, niveau, signature, message_court, occurrences, utilisateur, url_ou_ecran, payload_json,"
                        + " stack_extrait, log_ref, ticket_id, version_app) VALUES (?1, ?2, ?2, 'ENABLE', ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?9,"
                        + " ?10, ?11, ?12, NULL, ?13) ON DUPLICATE KEY UPDATE occurrences = occurrences + 1,"
                        + " last_seen_at = VALUES(last_seen_at), modified_at = VALUES(modified_at),"
                        + " utilisateur = IFNULL(NULLIF(VALUES(utilisateur), ''), utilisateur),"
                        + " version_app = IFNULL(NULLIF(VALUES(version_app), ''), version_app)")
                .setParameter(1, ev.getId()).setParameter(2, Timestamp.valueOf(maintenant))
                .setParameter(3, ev.getModule()).setParameter(4, ev.getType()).setParameter(5, ev.getNiveau())
                .setParameter(6, ev.getSignature()).setParameter(7, ev.getMessageCourt())
                .setParameter(8, ev.getUtilisateur()).setParameter(9, ev.getUrlOuEcran())
                .setParameter(10, ev.getPayloadJson()).setParameter(11, ev.getStackExtrait())
                .setParameter(12, ev.getLogRef()).setParameter(13, util.VersionBuild.libelle()).executeUpdate();
        ApplicationEvent enBase = findBySignature(ev.getSignature());
        if (enBase != null) {
            em.refresh(enBase);
        }
        return enBase;
    }

    /**
     * Une occurrence de plus d'un evenement connu, comptee PAR LA BASE (occurrences = occurrences + 1) : lue puis
     * reecrite par l'application, deux erreurs simultanees lisaient le meme compte et l'une des deux etait perdue.
     */
    private ApplicationEvent compter(ApplicationEvent event, String utilisateur) {
        em.createNativeQuery("UPDATE t_application_event SET occurrences = occurrences + 1, last_seen_at = ?1,"
                + " modified_at = ?1, utilisateur = IFNULL(NULLIF(?2, ''), utilisateur),"
                + " version_app = IFNULL(NULLIF(?4, ''), version_app) WHERE id = ?3")
                .setParameter(1, Timestamp.valueOf(LocalDateTime.now()))
                .setParameter(2, StringUtils.abbreviate(StringUtils.defaultString(utilisateur), 255))
                .setParameter(3, event.getId()).setParameter(4, util.VersionBuild.libelle()).executeUpdate();
        em.refresh(event);
        return event;
    }

    private ApplicationEvent findBySignature(String signature) {
        List<ApplicationEvent> events = em.createNamedQuery("ApplicationEvent.findBySignature", ApplicationEvent.class)
                .setParameter("signature", signature).setMaxResults(1).getResultList();
        return events.isEmpty() ? null : events.get(0);
    }

    private ApplicationEvent buildEvent(SupportEventDTO dto, String signature, String utilisateur) {
        ApplicationEvent event = new ApplicationEvent();
        event.setSignature(signature);
        event.setType(StringUtils.abbreviate(StringUtils.defaultIfBlank(dto.getType(), "AUTRE"), 50));
        event.setNiveau(normalizeNiveau(dto.getNiveau()));
        event.setModule(StringUtils.abbreviate(StringUtils.defaultIfBlank(dto.getModule(), "INCONNU"), 100));
        event.setMessageCourt(StringUtils.abbreviate(dto.getMessageCourt(), 500));
        event.setUrlOuEcran(StringUtils.abbreviate(dto.getUrlOuEcran(), 255));
        event.setPayloadJson(StringUtils.abbreviate(dto.getPayloadJson(), 4000));
        event.setUtilisateur(StringUtils.abbreviate(utilisateur, 255));
        event.setLastSeenAt(LocalDateTime.now());
        // Rapport du 13/11, point 7 : le detail est garde EN BASE tel qu'il est ecrit dans le fichier (64 Ko au plus),
        // pour etre lu depuis le serveur quand l'evenement a ete constate sur une caisse.
        String contenu = StringUtils.isBlank(dto.getStack()) ? null
                : contenuDetail(dto, utilisateur, LocalDateTime.now());
        event.setStackExtrait(contenu == null ? extraitStack(dto.getStack()) : detailEnBase(contenu));
        event.setLogRef(ecrireDetail(event.getId(), dto, contenu));
        return event;
    }

    /** Taille maximale du detail garde en base (caracteres). */
    static final int DETAIL_MAX = 65_536;
    static final String DETAIL_TRONQUE = "\n... (détail tronqué à 64 Ko : le fichier complet est sur le poste qui a"
            + " constaté l'événement)";

    /** Contenu du fichier de detail d'un evenement : en-tete, puis le detail technique. */
    static String contenuDetail(SupportEventDTO dto, String utilisateur, LocalDateTime date) {
        StringBuilder content = new StringBuilder();
        content.append("Date : ").append(date.format(DATE_FORMAT)).append("\n");
        content.append("Type : ").append(StringUtils.defaultString(dto.getType())).append("\n");
        content.append("Module : ").append(StringUtils.defaultString(dto.getModule())).append("\n");
        if (StringUtils.isNotBlank(utilisateur)) {
            content.append("Constaté par : ").append(utilisateur).append("\n");
        }
        content.append("Écran/URL : ").append(StringUtils.defaultString(dto.getUrlOuEcran())).append("\n");
        content.append("Message : ").append(StringUtils.defaultString(dto.getMessageCourt())).append("\n\n");
        content.append(dto.getStack());
        return content.toString();
    }

    /** Detail garde en base : le contenu du fichier, ou son debut (64 Ko) suivi de la mention de troncature. */
    static String detailEnBase(String contenu) {
        if (contenu == null || contenu.length() <= DETAIL_MAX) {
            return contenu;
        }
        int fin = DETAIL_MAX - DETAIL_TRONQUE.length();
        if (Character.isHighSurrogate(contenu.charAt(fin - 1))) {
            fin--;
        }
        return contenu.substring(0, fin) + DETAIL_TRONQUE;
    }

    /** Vrai si l'extrait en base est le detail complet (forme du 13/11) et non l'ancien extrait de 4 000 caracteres. */
    static boolean detailComplet(String extrait) {
        return extrait != null && extrait.startsWith("Date : ");
    }

    /**
     * Debut du detail technique garde EN BASE, a cote de l'evenement.
     *
     * Le fichier log complet reste ecrit sur le disque du serveur, mais il devient illisible des que le compte qui fait
     * tourner Payara change (le dossier de travail suit ce compte) ou apres une purge : le journal exporte portait
     * alors « Log introuvable » et l'analyse a distance etait impossible. Cet extrait suffit a nommer la cause : les
     * premieres lignes portent l'exception et l'endroit du code.
     */
    static String extraitStack(String stack) {
        if (StringUtils.isBlank(stack)) {
            return null;
        }
        return StringUtils.abbreviate(stack.replace("\r", "").trim(), 4000);
    }

    private void applyAutoTicket(ApplicationEvent event) {
        try {
            if (StringUtils.isNotBlank(event.getTicketId())) {
                return;
            }
            // rattache d'abord a un ticket ouvert existant pour la meme signature
            SupportTicket open = supportTicketService.findOpenBySignature(event.getSignature());
            if (open != null) {
                event.setTicketId(open.getId());
                return;
            }
            if (!"1".equals(StringUtils.trimToEmpty(getParameterValue(KEY_AUTO_TICKET_ENABLED)))) {
                return;
            }
            boolean fatal = ApplicationEvent.NIVEAU_FATAL.equals(event.getNiveau());
            boolean seuilAtteint = ApplicationEvent.NIVEAU_ERROR.equals(event.getNiveau())
                    && event.getOccurrences() >= getIntParameter(KEY_AUTO_TICKET_SEUIL, 5);
            if (fatal || seuilAtteint) {
                SupportTicket ticket = supportTicketService.createAutoTicket(
                        "[Auto] " + StringUtils.abbreviate(event.getMessageCourt(), 200), buildTicketDescription(event),
                        event.getModule(), prioriteFromNiveau(event.getNiveau()), event.getSignature(), event.getId());
                event.setTicketId(ticket.getId());
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "applyAutoTicket", e);
        }
    }

    private String buildTicketDescription(ApplicationEvent event) {
        StringBuilder sb = new StringBuilder();
        sb.append("Événement applicatif capturé automatiquement.\n");
        sb.append("Module : ").append(StringUtils.defaultString(event.getModule())).append("\n");
        sb.append("Niveau : ").append(event.getNiveau()).append("\n");
        sb.append("Constaté par : ").append(StringUtils.defaultString(event.getUtilisateur())).append("\n");
        sb.append("Écran/URL : ").append(StringUtils.defaultString(event.getUrlOuEcran())).append("\n");
        sb.append("Occurrences : ").append(event.getOccurrences()).append("\n");
        sb.append("Version : ").append(StringUtils.defaultIfBlank(event.getVersionApp(), "inconnue")).append("\n");
        sb.append("Première apparition : ")
                .append(event.getCreatedAt() != null ? event.getCreatedAt().format(DATE_FORMAT) : "").append("\n");
        sb.append("Signature : ").append(event.getSignature()).append("\n");
        if (StringUtils.isNotBlank(event.getLogRef())) {
            sb.append("Fichier log : ").append(event.getLogRef()).append("\n");
        }
        sb.append("Message : ").append(event.getMessageCourt());
        return sb.toString();
    }

    private String prioriteFromNiveau(String niveau) {
        return ApplicationEvent.NIVEAU_FATAL.equals(niveau) ? "CRITIQUE" : "HAUTE";
    }

    static String normalizeNiveau(String niveau) {
        String value = StringUtils.upperCase(StringUtils.trimToEmpty(niveau));
        switch (value) {
        case ApplicationEvent.NIVEAU_INFO:
        case ApplicationEvent.NIVEAU_WARN:
        case ApplicationEvent.NIVEAU_ERROR:
        case ApplicationEvent.NIVEAU_FATAL:
            return value;
        default:
            return ApplicationEvent.NIVEAU_ERROR;
        }
    }

    private long countErrorsSince(LocalDateTime since) {
        return em.createQuery(
                "SELECT COUNT(o) FROM ApplicationEvent o WHERE o.lastSeenAt >= :since AND o.niveau IN ('ERROR','FATAL')",
                Long.class).setParameter("since", since).getSingleResult();
    }

    private List<Map<String, Object>> lastIncidents() {
        List<Map<String, Object>> incidents = new ArrayList<>();
        try {
            List<ApplicationEvent> events = em.createQuery(
                    "SELECT o FROM ApplicationEvent o WHERE o.niveau IN ('ERROR','FATAL') ORDER BY o.lastSeenAt DESC",
                    ApplicationEvent.class).setMaxResults(5).getResultList();
            for (ApplicationEvent event : events) {
                Map<String, Object> incident = new LinkedHashMap<>();
                incident.put("date", event.getLastSeenAt() != null ? event.getLastSeenAt().format(DATE_FORMAT) : "");
                incident.put("niveau", event.getNiveau());
                incident.put("module", event.getModule());
                incident.put("message", event.getMessageCourt());
                incident.put("occurrences", event.getOccurrences());
                incident.put("utilisateur", event.getUtilisateur());
                incidents.add(incident);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "lastIncidents", e);
        }
        return incidents;
    }

    private String buildSignature(SupportEventDTO dto) {
        String normalizedMessage = StringUtils.lowerCase(StringUtils.trimToEmpty(dto.getMessageCourt()))
                .replaceAll("[0-9]+", "#");
        String firstStackLine = "";
        if (StringUtils.isNotBlank(dto.getStack())) {
            for (String line : dto.getStack().split("\n")) {
                if (StringUtils.isNotBlank(line)) {
                    firstStackLine = line.trim().replaceAll("[0-9]+", "#");
                    break;
                }
            }
        }
        String base = StringUtils.defaultString(dto.getType()) + "|" + StringUtils.defaultString(dto.getModule()) + "|"
                + normalizedMessage + "|" + firstStackLine + "|"
                + StringUtils.defaultString(dto.getUrlOuEcran()).replaceAll("[0-9]+", "#");
        return sha256Hex(base);
    }

    private String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "sha256Hex", e);
            return StringUtils.abbreviate(value.replaceAll("[^a-zA-Z0-9]", ""), 64);
        }
    }

    private String writeLogFile(String eventId, SupportEventDTO dto) {
        return writeLogFile(eventId, dto, null);
    }

    private String writeLogFile(String eventId, SupportEventDTO dto, String utilisateur) {
        if (StringUtils.isBlank(dto.getStack())) {
            return null;
        }
        return ecrireDetail(eventId, dto, contenuDetail(dto, utilisateur, LocalDateTime.now()));
    }

    /** Ecrit le fichier de detail avec le contenu donne (le meme que celui garde en base). */
    private String ecrireDetail(String eventId, SupportEventDTO dto, String contenu) {
        if (contenu == null) {
            return null;
        }
        try {
            LocalDate now = LocalDate.now();
            Path dir = getStorageBase().resolve("logs").resolve(String.valueOf(now.getYear()))
                    .resolve(String.format("%02d", now.getMonthValue()));
            Files.createDirectories(dir);
            Path file = dir.resolve("event-" + sanitizeForFileName(dto.getModule()) + "-" + eventId + ".log");
            Files.write(file, contenu.getBytes(StandardCharsets.UTF_8));
            return StringUtils.abbreviate(file.toString(), 500);
        } catch (IOException e) {
            LOG.log(Level.SEVERE, "writeLogFile", e);
            return null;
        }
    }

    private void deleteLogFile(String logRef) {
        if (StringUtils.isBlank(logRef)) {
            return;
        }
        try {
            Files.deleteIfExists(Paths.get(logRef));
        } catch (IOException e) {
            LOG.log(Level.SEVERE, "deleteLogFile", e);
        }
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void recordCoherence(String code, String libelle, String module, String requeteSql, int nbCas,
            String payloadSample, String listeComplete) {
        // Transaction DEDIEE (REQUIRES_NEW) : l'ecriture de l'evenement est isolee de la transaction du controle.
        // Le fichier log (donnees concernees) est ecrit avant tout acces base : il reste disponible meme si l'insert
        // echoue. En cas d'erreur, l'exception est propagee et traitee "best-effort" par le veilleur.
        String signature = sha256Hex("COHERENCE|" + StringUtils.trimToEmpty(code));
        ApplicationEvent event = findBySignature(signature);
        if (nbCas <= 0) {
            // Anomalie resolue : on retire l'evenement de coherence et son fichier log.
            if (event != null) {
                deleteLogFile(event.getLogRef());
                em.remove(event);
            }
            return;
        }
        boolean nouveau = event == null;
        if (nouveau) {
            event = new ApplicationEvent();
            event.setSignature(signature);
            event.setType("COHERENCE");
            event.setNiveau("WARN");
            event.setUrlOuEcran("controle:" + StringUtils.abbreviate(code, 240));
        }
        // Rafraichit systematiquement l'etat courant : nombre de cas, echantillon, log.
        event.setModule(StringUtils.abbreviate(StringUtils.defaultIfBlank(module, "COHERENCE"), 100));
        event.setMessageCourt(StringUtils.abbreviate(StringUtils.defaultIfBlank(libelle, code), 500));
        event.setOccurrences(nbCas);
        event.setLastSeenAt(LocalDateTime.now());
        event.setUtilisateur("VEILLE_COHERENCE");
        // Rapport du 26/10 (SC8) : version du build qui a fait le controle, comme pour les autres evenements
        String version = util.VersionBuild.libelle();
        if (!version.isEmpty()) {
            event.setVersionApp(version);
        }
        event.setPayloadJson(StringUtils.abbreviate(payloadSample, 4000));
        event.setLogRef(writeCoherenceLog(event.getModule(), code, requeteSql, event.getId(), event.getLogRef(),
                listeComplete));
        // Persist APRES avoir renseigne tous les champs obligatoires (evite tout insert incomplet).
        if (nouveau) {
            em.persist(event);
        }
        // Force l'ecriture dans CETTE transaction dediee : l'erreur eventuelle est ainsi confinee ici.
        em.flush();
    }

    private String writeCoherenceLog(String module, String code, String requeteSql, String eventId, String existingPath,
            String content) {
        try {
            Path file;
            if (StringUtils.isNotBlank(existingPath)) {
                // On reecrit le meme fichier pour refleter l'etat courant (pas d'orphelin).
                file = Paths.get(existingPath);
                if (file.getParent() != null) {
                    Files.createDirectories(file.getParent());
                }
            } else {
                LocalDate now = LocalDate.now();
                Path dir = getStorageBase().resolve("logs").resolve(String.valueOf(now.getYear()))
                        .resolve(String.format("%02d", now.getMonthValue()));
                Files.createDirectories(dir);
                file = dir.resolve("event-" + sanitizeForFileName(module) + "-" + eventId + ".log");
            }
            StringBuilder sb = new StringBuilder();
            sb.append("Date : ").append(LocalDateTime.now().format(DATE_FORMAT)).append("\n");
            sb.append("Controle : ").append(StringUtils.defaultString(code)).append("\n");
            sb.append("Module : ").append(StringUtils.defaultString(module)).append("\n");
            if (StringUtils.isNotBlank(requeteSql)) {
                sb.append("Requete SQL du controle :\n").append(requeteSql).append("\n");
            }
            sb.append("\n").append(StringUtils.defaultString(content));
            Files.write(file, sb.toString().getBytes(StandardCharsets.UTF_8));
            return StringUtils.abbreviate(file.toString(), 500);
        } catch (IOException e) {
            LOG.log(Level.SEVERE, "writeCoherenceLog", e);
            return existingPath;
        }
    }

    private String sanitizeForFileName(String module) {
        String cleaned = StringUtils.defaultIfBlank(module, "EVENT").replaceAll("[^A-Za-z0-9]", "");
        return StringUtils.abbreviate(StringUtils.defaultIfBlank(cleaned, "EVENT"), 40);
    }

    private Path getStorageBase() {
        String configured = getParameterValue(KEY_SUPPORT_STORAGE_DIR);
        if (StringUtils.isNotBlank(configured)) {
            return Paths.get(configured.trim());
        }
        // Disque de donnees (D: puis F: puis E:) plutot que le profil utilisateur : le compte de service
        // Windows n'a pas toujours le droit d'ecrire dans C:\Users\... (AccessDeniedException).
        return util.StockageDisque.sousDossier("support");
    }

    private int getIntParameter(String key, int defaultValue) {
        try {
            String value = getParameterValue(key);
            return StringUtils.isNotBlank(value) ? Integer.parseInt(value.trim()) : defaultValue;
        } catch (NumberFormatException e) {
            return defaultValue;
        }
    }

    private String getParameterValue(String key) {
        try {
            TParameters parameter = em.find(TParameters.class, key);
            return parameter != null ? parameter.getStrVALUE() : null;
        } catch (Exception e) {
            JOURNAL_BASE.journaliser(LOG, "getParameterValue", e);
            return null;
        }
    }
}
