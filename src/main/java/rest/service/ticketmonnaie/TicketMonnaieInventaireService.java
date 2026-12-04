package rest.service.ticketmonnaie;

import dal.TUser;
import java.sql.Timestamp;
import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Ticket monnaie, lot 5b : inventaire des tickets en cours, calcule a une date et valide par le controleur (analyse du
 * 02/12/2026, §5 bis).
 * <ul>
 * <li>calcul en direct ({@link #consulter}) : tickets de la pharmacie (D4), solde de chacun a l'arrete, encours,
 * decomposition depuis l'inventaire precedent et alertes ({@link TicketMonnaieInventaire}) ;</li>
 * <li>validation ({@link #valider}) : un seul inventaire par pharmacie et par jour, apres le dernier valide ; ecrit
 * l'inventaire et ses lignes, rien d'autre ; refuse si l'encours a change depuis l'affichage ;</li>
 * <li>un inventaire valide est fige : {@link #lire} relit les tables, sans jamais recalculer.</li>
 * </ul>
 */
@Stateless
public class TicketMonnaieInventaireService {

    public static final String PRIVILEGE_INVENTAIRE = "P_TICKET_MONNAIE_INVENTAIRE";
    public static final String REFUS_CLE = "Inventaire : référence de la demande absente (X-Client-Ref).";
    public static final String REFUS_FUTUR = "Inventaire : la date ne peut pas être dans le futur.";
    public static final String REFUS_DEJA = "Un inventaire est déjà validé pour ce jour.";
    public static final String REFUS_ANTERIEUR = "Un inventaire plus récent est déjà validé : la date doit être"
            + " postérieure au ";
    public static final String REFUS_ENCOURS_CHANGE = "L'encours a changé depuis l'affichage : recalculez avant de"
            + " valider.";
    static final String ALERTE_ECART_PRECEDENT = "ECART_PRECEDENT";
    private static final String FMT_JOUR = "dd/MM/yyyy";
    private static final String FMT_HEURE = "dd/MM/yyyy HH:mm";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Libelles des alertes, tels que l'ecran et l'impression les montrent. */
    static String libelle(String type) {
        switch (type) {
        case TicketMonnaieInventaire.ALERTE_PLAFOND:
            return "Au-dessus du plafond";
        case TicketMonnaieInventaire.ALERTE_APPROUVE:
            return "Approuvé par un responsable";
        case TicketMonnaieInventaire.ALERTE_REMBOURSE_VITE:
            return "Remboursé peu après sa création";
        case TicketMonnaieInventaire.ALERTE_VENTE_ANNULEE:
            return "Vente d'origine annulée";
        case TicketMonnaieInventaire.ALERTE_SOLDE_INCOHERENT:
            return "Solde différent des mouvements";
        case TicketMonnaieInventaire.ALERTE_CAISSIER:
            return "Caissier hors de l'ordinaire";
        case ALERTE_ECART_PRECEDENT:
            return "Écart avec l'inventaire précédent";
        default:
            return type;
        }
    }

    /**
     * L'inventaire du jour : le fige s'il est valide, sinon le calcul en direct, avec la raison qui empeche de le
     * valider (date future, inventaire plus recent deja valide).
     */
    public JSONObject consulter(TUser user, LocalDate jour) {
        String emp = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String id = inventaireDuJour(emp, jour);
        if (id != null) {
            return lire(user, id);
        }
        if (jour.isAfter(LocalDate.now())) {
            return new JSONObject().put("success", false).put("msg", REFUS_FUTUR);
        }
        Calcul c = calculer(emp, jour);
        JSONObject j = json(c);
        LocalDate dernier = dernierJour(emp);
        if (dernier != null && !dernier.isBefore(jour)) {
            j.put("validable", false).put("motif",
                    REFUS_ANTERIEUR + dernier.format(java.time.format.DateTimeFormatter.ofPattern(FMT_JOUR)) + ".");
        } else {
            j.put("validable", true);
        }
        return j;
    }

    /**
     * Validation par le controleur (droit verifie par la ressource). Une meme cle rejouee rend l'inventaire deja
     * enregistre.
     *
     * @param encoursVu
     *            encours affiche au controleur ; s'il a change, rien n'est ecrit
     */
    public JSONObject valider(TUser user, LocalDate jour, Long encoursVu, String cle) {
        if (StringUtils.isBlank(cle) || cle.trim().length() > 70) {
            return refus(REFUS_CLE);
        }
        String cleInv = "INV-" + cle.trim();
        String deja = parCle(cleInv);
        if (deja != null) {
            return lire(user, deja).put("rejoue", true);
        }
        if (jour.isAfter(LocalDate.now())) {
            return refus(REFUS_FUTUR);
        }
        String emp = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        // verrou des inventaires de la pharmacie : deux validations simultanees passent l'une apres l'autre
        em.createNativeQuery("SELECT id FROM ticket_monnaie_inventaire WHERE emplacement_id = ?1 FOR UPDATE")
                .setParameter(1, emp).getResultList();
        deja = parCle(cleInv);
        if (deja != null) {
            return lire(user, deja).put("rejoue", true);
        }
        if (inventaireDuJour(emp, jour) != null) {
            return refus(REFUS_DEJA);
        }
        LocalDate dernier = dernierJour(emp);
        if (dernier != null && !dernier.isBefore(jour)) {
            return refus(
                    REFUS_ANTERIEUR + dernier.format(java.time.format.DateTimeFormatter.ofPattern(FMT_JOUR)) + ".");
        }
        Calcul c = calculer(emp, jour);
        if (encoursVu == null || encoursVu.longValue() != c.r.encours) {
            return refus(REFUS_ENCOURS_CHANGE).put("encours", c.r.encours);
        }
        String id = UUID.randomUUID().toString();
        em.createNativeQuery("INSERT INTO ticket_monnaie_inventaire (id, emplacement_id, jour, arrete_le, precedent_id,"
                + " controleur_id, nombre, encours, encours_precedent, creations, utilisations, remboursements,"
                + " corrections, annulations, plafond, alertes, cle_idempotence)"
                + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)")
                .setParameter(1, id).setParameter(2, emp).setParameter(3, java.sql.Date.valueOf(jour))
                .setParameter(4, new Timestamp(c.arrete)).setParameter(5, c.precedentId)
                .setParameter(6, user.getLgUSERID()).setParameter(7, c.r.lignes.size()).setParameter(8, c.r.encours)
                .setParameter(9, c.r.encoursPrecedent).setParameter(10, c.r.creations)
                .setParameter(11, c.r.utilisations).setParameter(12, c.r.remboursements)
                .setParameter(13, c.r.corrections).setParameter(14, c.r.annulations).setParameter(15, c.plafond)
                .setParameter(16, alertesJson(c).toString()).setParameter(17, cleInv).executeUpdate();
        int rang = 0;
        for (TicketMonnaieInventaire.Ligne l : c.r.lignes) {
            em.createNativeQuery("INSERT INTO ticket_monnaie_inventaire_ligne (id, inventaire_id, rang, ticket_id,"
                    + " numero, montant_initial, solde, cree_le, alertes) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)")
                    .setParameter(1, UUID.randomUUID().toString()).setParameter(2, id).setParameter(3, ++rang)
                    .setParameter(4, l.ticketId).setParameter(5, l.numero).setParameter(6, l.initial)
                    .setParameter(7, l.solde).setParameter(8, new Timestamp(l.creeLe))
                    .setParameter(9, l.alertes.isEmpty() ? null : StringUtils.left(String.join(",", l.alertes), 255))
                    .executeUpdate();
        }
        em.flush();
        return lire(user, id).put("rejoue", false);
    }

    /** Historique des inventaires valides de la pharmacie, du plus recent au plus ancien. */
    public JSONObject historique(TUser user) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em
                .createNativeQuery("SELECT i.id, i.jour, i.arrete_le, i.nombre, i.encours,"
                        + " CONCAT(LEFT(u.str_FIRST_NAME, 1), '.', u.str_LAST_NAME), i.created_at"
                        + " FROM ticket_monnaie_inventaire i LEFT JOIN t_user u ON u.lg_USER_ID = i.controleur_id"
                        + " WHERE i.emplacement_id = ?1 ORDER BY i.jour DESC LIMIT 200")
                .setParameter(1, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).getResultList();
        JSONArray data = new JSONArray();
        for (Object[] r : l) {
            data.put(new JSONObject().put("id", r[0]).put("jour", r[1].toString())
                    .put("arrete", format((Date) r[2], FMT_HEURE)).put("nombre", ((Number) r[3]).intValue())
                    .put("encours", ((Number) r[4]).longValue()).put("controleur", r[5] == null ? "" : r[5])
                    .put("valideLe", format((Date) r[6], FMT_HEURE)));
        }
        return new JSONObject().put("success", true).put("data", data);
    }

    /** Inventaire valide, relu tel qu'il a ete fige ; null s'il n'est pas de la pharmacie de l'utilisateur. */
    public JSONObject lire(TUser user, String id) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em.createNativeQuery("SELECT i.id, i.jour, i.arrete_le, i.nombre, i.encours,"
                + " i.encours_precedent, i.creations, i.utilisations, i.remboursements, i.corrections, i.annulations,"
                + " i.plafond, i.alertes, CONCAT(LEFT(u.str_FIRST_NAME, 1), '.', u.str_LAST_NAME), i.created_at,"
                + " p.jour AS jour_precedent, p.encours AS encours_precedent_valide FROM ticket_monnaie_inventaire i"
                + " LEFT JOIN t_user u ON u.lg_USER_ID = i.controleur_id"
                + " LEFT JOIN ticket_monnaie_inventaire p ON p.id = i.precedent_id"
                + " WHERE i.id = ?1 AND i.emplacement_id = ?2").setParameter(1, id)
                .setParameter(2, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).getResultList();
        if (l.isEmpty()) {
            return null;
        }
        Object[] r = l.get(0);
        JSONObject j = new JSONObject().put("success", true).put("valide", true).put("validable", false).put("id", r[0])
                .put("jour", r[1].toString()).put("arrete", format((Date) r[2], FMT_HEURE))
                .put("nombre", ((Number) r[3]).intValue()).put("encours", ((Number) r[4]).longValue())
                .put("encoursPrecedent", ((Number) r[5]).longValue()).put("creations", ((Number) r[6]).longValue())
                .put("utilisations", ((Number) r[7]).longValue()).put("remboursements", ((Number) r[8]).longValue())
                .put("corrections", ((Number) r[9]).longValue()).put("annulations", ((Number) r[10]).longValue())
                .put("plafond", ((Number) r[11]).intValue())
                .put("alertes", r[12] == null ? new JSONArray() : new JSONArray(r[12].toString()))
                .put("controleur", r[13] == null ? "" : r[13]).put("valideLe", format((Date) r[14], FMT_HEURE))
                .put("precedent", r[15] == null ? JSONObject.NULL
                        : new JSONObject().put("jour", r[15].toString()).put("encours", ((Number) r[16]).longValue()));
        @SuppressWarnings("unchecked")
        List<Object[]> lignes = em
                .createNativeQuery("SELECT numero, cree_le, montant_initial, solde, alertes"
                        + " FROM ticket_monnaie_inventaire_ligne WHERE inventaire_id = ?1 ORDER BY rang")
                .setParameter(1, id).getResultList();
        JSONArray a = new JSONArray();
        for (Object[] x : lignes) {
            a.put(new JSONObject().put("numero", x[0]).put("le", format((Date) x[1], FMT_HEURE))
                    .put("initial", ((Number) x[2]).intValue()).put("solde", ((Number) x[3]).intValue())
                    .put("alertes", libelles(x[4] == null ? "" : x[4].toString())));
        }
        return j.put("lignes", a);
    }

    /** Vrai si un inventaire est valide ce jour dans la pharmacie de l'utilisateur. */
    public boolean existe(TUser user, LocalDate jour) {
        return inventaireDuJour(user.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), jour) != null;
    }

    /** Identifiant de l'inventaire enregistre sous cette cle ; null sinon. */
    public String parCle(String cleInv) {
        List<?> l = em.createNativeQuery("SELECT id FROM ticket_monnaie_inventaire WHERE cle_idempotence = ?1")
                .setParameter(1, cleInv).getResultList();
        return l.isEmpty() ? null : l.get(0).toString();
    }

    /* ------------------------------------------------------------------------------------------------------------ */

    private static final class Calcul {

        TicketMonnaieInventaire.Resultat r;
        long arrete;
        String precedentId;
        LocalDate precedentJour;
        Long precedentEncours;
        int plafond;
        LocalDate jour;
        final Map<String, String> caissiers = new HashMap<>();
    }

    private Calcul calculer(String emp, LocalDate jour) {
        Calcul c = new Calcul();
        c.jour = jour;
        long maintenant = ((Date) em.createNativeQuery("SELECT CURRENT_TIMESTAMP(3)").getSingleResult()).getTime();
        long finDuJour = Timestamp.valueOf(jour.plusDays(1).atStartOfDay()).getTime() - 1;
        c.arrete = Math.min(maintenant, finDuJour);
        @SuppressWarnings("unchecked")
        List<Object[]> p = em
                .createNativeQuery("SELECT id, jour, arrete_le, encours FROM ticket_monnaie_inventaire"
                        + " WHERE emplacement_id = ?1 AND jour < ?2 ORDER BY jour DESC LIMIT 1")
                .setParameter(1, emp).setParameter(2, java.sql.Date.valueOf(jour)).getResultList();
        long depuis = Long.MIN_VALUE;
        if (!p.isEmpty()) {
            c.precedentId = p.get(0)[0].toString();
            c.precedentJour = LocalDate.parse(p.get(0)[1].toString());
            depuis = ((Date) p.get(0)[2]).getTime();
            c.precedentEncours = ((Number) p.get(0)[3]).longValue();
        }
        c.plafond = TicketMonnaieRegles.plafond(parametre(TicketMonnaieService.PARAM_PLAFOND));
        // tickets utiles : en cours aujourd'hui, ou mouvementes depuis l'inventaire precedent (un ticket solde et
        // immobile depuis compte 0 aux deux arretes)
        String cond = " t.emplacement_id = ?1 AND t.created_at <= ?2 AND (t.solde > 0 OR t.updated_at > ?3)";
        Timestamp tArrete = new Timestamp(c.arrete);
        Timestamp tDepuis = new Timestamp(depuis == Long.MIN_VALUE ? 0 : depuis);
        @SuppressWarnings("unchecked")
        List<Object[]> lt = em.createNativeQuery("SELECT t.id, t.numero, t.montant_initial, t.solde,"
                + " t.approbateur_id, t.vente_origine_id, t.createur_id, t.created_at FROM ticket_monnaie t WHERE"
                + cond).setParameter(1, emp).setParameter(2, tArrete).setParameter(3, tDepuis).getResultList();
        // vente d'origine annulee : lue par cle (jeux de caracteres differents, voir TicketMonnaieLectures)
        List<Object> ventes = new ArrayList<>();
        for (Object[] t : lt) {
            ventes.add(t[5]);
        }
        Map<String, Object> annulees = TicketMonnaieLectures.parCle(em, TicketMonnaieLectures.VENTE_ANNULEE, ventes);
        for (Object[] t : lt) {
            t[5] = t[5] == null ? null : annulees.get(t[5].toString());
        }
        @SuppressWarnings("unchecked")
        List<Object[]> lm = em
                .createNativeQuery("SELECT m.ticket_id, m.type, m.montant, m.sens, m.created_at"
                        + " FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE" + cond)
                .setParameter(1, emp).setParameter(2, tArrete).setParameter(3, tDepuis).getResultList();
        List<TicketMonnaieInventaire.Ticket> tickets = new ArrayList<>();
        for (Object[] t : lt) {
            tickets.add(new TicketMonnaieInventaire.Ticket(t[0].toString(), t[1].toString(), ((Number) t[2]).intValue(),
                    ((Number) t[3]).intValue(), t[4] != null, vrai(t[5]), t[6].toString(), ((Date) t[7]).getTime()));
        }
        List<TicketMonnaieInventaire.Mouvement> mvts = new ArrayList<>();
        for (Object[] m : lm) {
            mvts.add(new TicketMonnaieInventaire.Mouvement(m[0].toString(), m[1].toString(), ((Number) m[2]).intValue(),
                    ((Number) m[3]).intValue(), ((Date) m[4]).getTime()));
        }
        c.r = TicketMonnaieInventaire.calculer(tickets, mvts, depuis, c.arrete, c.plafond);
        for (TicketMonnaieInventaire.Alerte a : c.r.alertes) {
            if (TicketMonnaieInventaire.ALERTE_CAISSIER.equals(a.type)) {
                c.caissiers.put(a.sujet, nomCourt(a.sujet));
            }
        }
        return c;
    }

    private JSONObject json(Calcul c) {
        JSONObject j = new JSONObject().put("success", true).put("valide", false).put("jour", c.jour.toString())
                .put("arrete", format(new Date(c.arrete), FMT_HEURE)).put("nombre", c.r.lignes.size())
                .put("encours", c.r.encours).put("encoursPrecedent", c.r.encoursPrecedent)
                .put("creations", c.r.creations).put("utilisations", c.r.utilisations)
                .put("remboursements", c.r.remboursements).put("corrections", c.r.corrections)
                .put("annulations", c.r.annulations).put("plafond", c.plafond).put("alertes", alertesJson(c))
                .put("precedent", c.precedentId == null ? JSONObject.NULL
                        : new JSONObject().put("jour", c.precedentJour.toString()).put("encours", c.precedentEncours));
        JSONArray a = new JSONArray();
        for (TicketMonnaieInventaire.Ligne l : c.r.lignes) {
            a.put(new JSONObject().put("numero", l.numero).put("le", format(new Date(l.creeLe), FMT_HEURE))
                    .put("initial", l.initial).put("solde", l.solde)
                    .put("alertes", libelles(String.join(",", l.alertes))));
        }
        return j.put("lignes", a);
    }

    /** Alertes affichees et figees : celles du calcul, plus l'ecart avec l'encours de l'inventaire precedent. */
    private JSONArray alertesJson(Calcul c) {
        JSONArray a = new JSONArray();
        if (c.precedentEncours != null && c.precedentEncours.longValue() != c.r.encoursPrecedent) {
            a.put(new JSONObject().put("type", ALERTE_ECART_PRECEDENT).put("libelle", libelle(ALERTE_ECART_PRECEDENT))
                    .put("sujet", c.precedentJour.toString())
                    .put("detail", "validé " + c.precedentEncours + " F, recalculé " + c.r.encoursPrecedent + " F"));
        }
        for (TicketMonnaieInventaire.Alerte x : c.r.alertes) {
            String sujet = TicketMonnaieInventaire.ALERTE_CAISSIER.equals(x.type)
                    ? c.caissiers.getOrDefault(x.sujet, x.sujet) : x.sujet;
            a.put(new JSONObject().put("type", x.type).put("libelle", libelle(x.type)).put("sujet", sujet).put("detail",
                    x.detail));
        }
        return a;
    }

    private static String libelles(String types) {
        if (StringUtils.isBlank(types)) {
            return "";
        }
        List<String> l = new ArrayList<>();
        for (String t : types.split(",")) {
            l.add(libelle(t));
        }
        return String.join(" ; ", l);
    }

    private String inventaireDuJour(String emp, LocalDate jour) {
        List<?> l = em
                .createNativeQuery(
                        "SELECT id FROM ticket_monnaie_inventaire WHERE emplacement_id = ?1" + " AND jour = ?2")
                .setParameter(1, emp).setParameter(2, java.sql.Date.valueOf(jour)).getResultList();
        return l.isEmpty() ? null : l.get(0).toString();
    }

    private LocalDate dernierJour(String emp) {
        Object d = em.createNativeQuery("SELECT MAX(jour) FROM ticket_monnaie_inventaire WHERE emplacement_id = ?1")
                .setParameter(1, emp).getSingleResult();
        return d == null ? null : LocalDate.parse(d.toString());
    }

    private String nomCourt(String userId) {
        List<?> l = em.createNativeQuery(
                "SELECT CONCAT(LEFT(str_FIRST_NAME, 1), '.', str_LAST_NAME) FROM t_user" + " WHERE lg_USER_ID = ?1")
                .setParameter(1, userId).getResultList();
        return l.isEmpty() || l.get(0) == null ? userId : l.get(0).toString();
    }

    private String parametre(String cle) {
        List<?> l = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1").setParameter(1, cle)
                .getResultList();
        return l.isEmpty() || l.get(0) == null ? null : l.get(0).toString();
    }

    private static boolean vrai(Object o) {
        if (o instanceof Boolean) {
            return (Boolean) o;
        }
        return o instanceof Number && ((Number) o).intValue() != 0;
    }

    private static String format(Date d, String motif) {
        return d == null ? "" : new SimpleDateFormat(motif).format(d);
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }
}
