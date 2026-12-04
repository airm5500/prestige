package rest.service.ticketmonnaie;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;

import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;

import rest.service.impl.RhBadgeService;

/**
 * Retour du 03/12 : accord d'un responsable par son badge (+ code PIN selon {@code KEY_CONNEXION_BADGE_PIN}) ou par son
 * code PIN seul (unique, il dit a qui il appartient), sur le poste du caissier deja connecte. Regles dans
 * {@link TicketMonnaieAccord} ; ici, la lecture des faits, la limite d'essais (comme la connexion, mais sur ses propres
 * compteurs) et la trace.
 * <p>
 * Ni le contenu lu (il porte le secret du badge) ni le code ne sont ecrits, en base ou dans un journal.
 */
@Stateless
public class TicketMonnaieAccordService {

    public static final String CREATION = "CREATION";
    public static final String REMBOURSEMENT = "REMBOURSEMENT";
    /** Plan du 04/12, point 2 : reimpression DUPLICATA d'un ticket (nouveau code de controle). */
    public static final String DUPLICATA = "DUPLICATA";
    private static final String PREFIXE_LIMITE = "accord-tm:";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private RhBadgeService rhBadgeService;

    /** Essai d'accord : decision, responsable reconnu (meme refuse) et message pour l'ecran. */
    public static final class Essai {

        public final TicketMonnaieAccord.Decision decision;
        public final String approbateurId;
        public final String message;

        Essai(TicketMonnaieAccord.Decision decision, String approbateurId, String message) {
            this.decision = decision;
            this.approbateurId = approbateurId;
            this.message = message;
        }

        public boolean accepte() {
            return decision.accepte();
        }

        public boolean pinRequis() {
            return decision.motif == TicketMonnaieAccord.Motif.PIN_REQUIS;
        }
    }

    /**
     * Verifie l'accord. Rien n'est ecrit ici : l'appelant trace l'accord accepte dans sa transaction ({@link #tracer}),
     * un refus dans une transaction a part ({@link #tracerRefus}), pour qu'il reste meme si la demande est annulee.
     *
     * @param lu
     *            contenu du badge scanne, ou code PIN tape dans le champ du badge (le curseur y est) ; tout autre texte
     *            est un badge non reconnu (l'identifiant n'est plus accepte)
     * @param pinTape
     *            code tape dans le champ du code (chiffres, ou rangee du haut d'un clavier AZERTY)
     * @param memePersonne
     *            message si le responsable est l'operateur
     */
    public Essai verifier(String lu, String pinTape, String operateurId, String poste, String memePersonne) {
        String lecture = StringUtils.trimToEmpty(lu);
        String[] badge = util.BadgeQr.champs(lecture);
        boolean estBadge = badge != null || lecture.startsWith(util.BadgeQr.PREFIXE)
                || lecture.startsWith(util.BadgeQr.PREFIXE_QWERTY)
                || lecture.startsWith(util.BadgeQr.PREFIXE_QWERTY_MAJ);
        // sans badge : le code PIN seul, tape dans le champ du badge ou dans celui du code
        String pinLu = estBadge ? null : TicketMonnaieAccord.pin(lecture);
        boolean pinDansLecture = pinLu != null && pinLu.matches("[0-9]{4}");
        boolean parPin = !estBadge && (lecture.isEmpty() || pinDansLecture);
        String pin = pinDansLecture ? pinLu : TicketMonnaieAccord.pin(pinTape);
        String cle = PREFIXE_LIMITE + (parPin ? "pin@" + StringUtils.trimToEmpty(poste)
                : "badge:" + StringUtils.left(badge != null ? badge[1] : "", 80)),
                adresse = PREFIXE_LIMITE + StringUtils.trimToEmpty(poste);
        rest.securite.LimiteConnexion limite = rest.securite.LimiteConnexion.instance();
        boolean pinParametre = rhBadgeService.pinDemande();
        long attente = limite.attenteSecondes(cle, adresse);
        if (attente > 0) {
            return new Essai(new TicketMonnaieAccord.Decision(TicketMonnaieAccord.Motif.TROP_ESSAIS,
                    TicketMonnaieAccord.moyen(parPin, pinParametre)), null, messageAttente(attente));
        }
        String id = null;
        TicketMonnaieAccord.Decision d;
        if (parPin) {
            List<String> titulaires = pin == null ? java.util.Collections.emptyList()
                    : rhBadgeService.titulairesDuPin(pin);
            id = titulaires.size() == 1 ? titulaires.get(0) : null;
            d = TicketMonnaieAccord.deciderPin(pin, titulaires.size(), id != null && aLeDroit(id),
                    id != null && id.equals(operateurId));
        } else {
            if (badge != null) {
                id = rhBadgeService.utilisateurDuBadge(badge[0], badge[1], badge[2]);
            }
            boolean reconnu = id != null;
            boolean defini = reconnu && rhBadgeService.pinDefini(id);
            boolean juste = defini && pin != null && rhBadgeService.pinJuste(id, pin);
            d = TicketMonnaieAccord.deciderBadge(reconnu, pinParametre, defini, pin, juste, reconnu && aLeDroit(id),
                    reconnu && id.equals(operateurId));
        }
        String message = TicketMonnaieAccord.message(d, memePersonne);
        if (d.echec()) {
            long bloque = limite.echec(cle, adresse);
            if (bloque > 0) {
                message = messageAttente(bloque);
            }
        } else if (d.accepte()) {
            limite.succes(cle, adresse);
        }
        return new Essai(d, id, message);
    }

    static String messageAttente(long secondes) {
        return rest.securite.LimiteConnexion.message(secondes).replace("de connexion", "d'accord");
    }

    private boolean aLeDroit(String id) {
        Number n = (Number) em
                .createNativeQuery("SELECT COUNT(*) FROM t_role_user ru"
                        + " JOIN t_role_privelege rp ON rp.lg_ROLE_ID = ru.lg_ROLE_ID"
                        + " JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID"
                        + " WHERE ru.lg_USER_ID = ?1 AND p.str_NAME = ?2")
                .setParameter(1, id).setParameter(2, TicketMonnaieService.PRIVILEGE_APPROUVER).getSingleResult();
        return n.longValue() > 0;
    }

    /** Accord accepte, dans la transaction de l'operation (il disparait avec elle si elle echoue). */
    public void tracer(String operation, String ticketId, String ticketNumero, String venteId, int montant,
            String operateurId, Essai e, String poste) {
        ecrire(operation, ticketId, ticketNumero, venteId, montant, operateurId, e, poste);
    }

    /** Refus, dans sa propre transaction : il reste meme si la demande est abandonnee. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void tracerRefus(String operation, String ticketId, String ticketNumero, String venteId, int montant,
            String operateurId, Essai e, String poste) {
        if (e.decision.aTracer()) {
            ecrire(operation, ticketId, ticketNumero, venteId, montant, operateurId, e, poste);
        }
    }

    private void ecrire(String operation, String ticketId, String ticketNumero, String venteId, int montant,
            String operateurId, Essai e, String poste) {
        em.createNativeQuery("INSERT INTO ticket_monnaie_accord (id, operation, ticket_id, ticket_numero, vente_id,"
                + " montant, operateur_id, approbateur_id, moyen, resultat, motif, poste)"
                + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, operation).setParameter(3, ticketId)
                .setParameter(4, ticketNumero).setParameter(5, venteId).setParameter(6, montant)
                .setParameter(7, operateurId).setParameter(8, e.approbateurId).setParameter(9, e.decision.moyen.name())
                .setParameter(10, e.accepte() ? "ACCEPTE" : "REFUSE")
                .setParameter(11, e.accepte() ? null : e.decision.motif.name())
                .setParameter(12, StringUtils.left(poste, 100)).executeUpdate();
    }

    /** Libelle d'un motif de refus, pour l'ecran. */
    static String libelleMotif(String motif) {
        if (motif == null) {
            return "";
        }
        switch (motif) {
        case "BADGE_INCONNU":
            return "Badge non reconnu";
        case "IDENTIFIANT_INCONNU":
            return "Identifiant inconnu";
        case "PIN_INCONNU":
            return "Code PIN inconnu";
        case "PIN_PARTAGE":
            return "Code PIN commun à plusieurs comptes";
        case "PIN_NON_DEFINI":
            return "Code PIN non défini";
        case "PIN_FAUX":
            return "Code PIN incorrect";
        case "SANS_DROIT":
            return "Sans le droit d'approuver";
        case "MEME_PERSONNE":
            return "Responsable = opérateur";
        case "TROP_ESSAIS":
            return "Trop d'essais";
        default:
            return motif;
        }
    }

    /** Libelle d'une operation, pour l'historique du ticket et l'onglet « Accords ». */
    static String libelleOperation(String operation) {
        if (CREATION.equals(operation)) {
            return "Création";
        }
        return DUPLICATA.equals(operation) ? "Duplicata" : "Remboursement";
    }

    static String libelleMoyen(String moyen) {
        try {
            return TicketMonnaieAccord.Moyen.valueOf(moyen).libelle;
        } catch (IllegalArgumentException | NullPointerException e) {
            return StringUtils.defaultString(moyen);
        }
    }

    /**
     * Onglet « Accords » : essais de la periode (jours inclus), du plus recent au plus ancien, sur l'emplacement de
     * l'utilisateur (operateur du meme emplacement). Le client n'y figure pas.
     */
    @SuppressWarnings("unchecked")
    public JSONObject lister(String emplacementId, LocalDate du, LocalDate au) {
        List<Object[]> l = em.createNativeQuery("SELECT DATE_FORMAT(a.created_at, '%d/%m/%Y %H:%i:%s'), a.operation,"
                + " a.ticket_numero, a.vente_id, a.montant, CONCAT_WS(' ', o.str_FIRST_NAME, o.str_LAST_NAME),"
                + " CONCAT_WS(' ', r.str_FIRST_NAME, r.str_LAST_NAME), a.moyen, a.resultat, a.motif, a.poste, a.id"
                + " FROM ticket_monnaie_accord a JOIN t_user o ON o.lg_USER_ID = a.operateur_id"
                + " LEFT JOIN t_user r ON r.lg_USER_ID = a.approbateur_id"
                + " WHERE o.lg_EMPLACEMENT_ID = ?1 AND a.created_at >= ?2 AND a.created_at < ?3"
                + " ORDER BY a.created_at DESC, a.id").setParameter(1, emplacementId)
                .setParameter(2, java.sql.Date.valueOf(du)).setParameter(3, java.sql.Date.valueOf(au.plusDays(1)))
                .setMaxResults(2000).getResultList();
        JSONArray a = new JSONArray();
        int acceptes = 0;
        for (Object[] x : l) {
            boolean ok = "ACCEPTE".equals(x[8]);
            acceptes += ok ? 1 : 0;
            a.put(new JSONObject().put("le", x[0]).put("operation", libelleOperation((String) x[1]))
                    .put("ticket", StringUtils.defaultString((String) x[2]))
                    .put("vente", StringUtils.defaultString((String) x[3])).put("montant", ((Number) x[4]).intValue())
                    .put("operateur", StringUtils.defaultString((String) x[5]))
                    .put("responsable", StringUtils.defaultIfBlank((String) x[6], "—"))
                    .put("moyen", libelleMoyen((String) x[7])).put("resultat", ok ? "Accepté" : "Refusé")
                    .put("motif", libelleMotif((String) x[9])).put("poste", StringUtils.defaultString((String) x[10]))
                    .put("id", x[11]));
        }
        return new JSONObject().put("success", true).put("data", a).put("total", a.length()).put("acceptes", acceptes)
                .put("refuses", a.length() - acceptes);
    }
}
