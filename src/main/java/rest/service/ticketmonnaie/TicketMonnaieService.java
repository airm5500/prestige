package rest.service.ticketmonnaie;

import dal.TModeReglement;
import dal.TMvtCaisse;
import dal.TReglement;
import dal.TResumeCaisse;
import dal.TTypeMvtCaisse;
import dal.TTypeReglement;
import dal.TUser;
import dal.enumeration.CategoryTransaction;
import dal.enumeration.TypeTransaction;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.TransactionService;
import util.DateConverter;

/**
 * Ticket monnaie, lot 3 : creation a la cloture d'une vente au comptant payee en especes seules (analyse du
 * 02/12/2026).
 * <p>
 * Deux temps, dans la transaction de la cloture : {@link #preparer} controle tout AVANT la moindre ecriture (refus = la
 * vente n'est pas enregistree), {@link #creer} ecrit ensuite le ticket, son mouvement CREATION et l'entree de caisse «
 * Monnaie conservee (ticket) » (mouvement 11), lue par le Z, la balance, le recapitulatif, le billetage et la gestion
 * de caisse (lot 2).
 * </p>
 * <p>
 * Accord du responsable par badge (+ code PIN) ou identifiant + code PIN (TicketMonnaieAccordService) : ni le contenu
 * du badge ni le code ne sont journalises ni conserves ; seuls le responsable et le moyen sont ecrits.
 * </p>
 */
@Stateless
public class TicketMonnaieService {

    public static final String PARAM_CREATION_ACTIF = "KEY_TICKET_MONNAIE_CREATION_ACTIF";
    public static final String PARAM_PLAFOND = "KEY_TICKET_MONNAIE_PLAFOND";
    public static final String PARAM_PLAFOND_SESSION = "KEY_TICKET_MONNAIE_PLAFOND_SESSION";
    public static final String PRIVILEGE_APPROUVER = "P_TICKET_MONNAIE_APPROUVER";
    /** Lot 4 : plafond de remboursement sans approbation ; absent ou 0 = toute somme demande un responsable. */
    public static final String PARAM_PLAFOND_REMBOURSEMENT = "KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT";
    public static final String PRIVILEGE_REMBOURSER = "P_TICKET_MONNAIE_REMBOURSER";
    public static final String PRIVILEGE_CONSULTER = "P_TICKET_MONNAIE_CONSULTER";
    /* Lot 6 : utilisation en reglement d'une vente au comptant */
    public static final String PARAM_UTILISATION_ACTIF = "KEY_TICKET_MONNAIE_UTILISATION_ACTIF";
    public static final String PRIVILEGE_UTILISER = "P_TICKET_MONNAIE_UTILISER";
    public static final String REFUS_UTILISATION_INACTIVE = "Le règlement par ticket monnaie n'est pas activé.";
    public static final String REFUS_UTILISATION_DROIT = "Droit manquant : Ticket monnaie : utiliser en règlement.";
    public static final String REFUS_UTILISATION_SANS_TICKET = "Règlement « Ticket monnaie » sans numéro de ticket :"
            + " utilisez le bouton « Utiliser » du ticket du client.";
    public static final String REFUS_UTILISATION_CLIENT = "Ticket monnaie : choisissez le client à qui le ticket"
            + " appartient.";
    public static final String REFUS_UTILISATION_TICKET = "Ticket monnaie introuvable, déjà soldé ou d'un autre client : ";
    public static final String REFUS_UTILISATION_MODE = "Ticket monnaie : seulement avec des espèces, ou seul"
            + " (ni second mode, ni différé).";
    public static final String REFUS_UTILISATION_TYPE_VENTE = "Ticket monnaie : règlement seulement sur une vente au"
            + " comptant.";
    public static final String REFUS_UTILISATION_MONTANT = "Ticket monnaie : le montant utilisé doit être positif et ne"
            + " pas dépasser le net à payer ni le solde des tickets.";
    public static final String REFUS_INTROUVABLE = "Ticket monnaie introuvable dans cette pharmacie.";
    public static final String REFUS_CAISSE_REMBOURSEMENT = "Remboursement : votre caisse doit être ouverte.";
    public static final String REFUS_APPROBATION_REMBOURSEMENT = "Remboursement au-delà du plafond : un responsable"
            + " doit approuver (badge, ou code PIN).";
    public static final String REFUS_APPROBATEUR_OPERATEUR = "Approbation refusée : le responsable ne peut pas être"
            + " la personne qui rembourse.";
    public static final String REFUS_CLE = "Remboursement : référence de la demande absente (X-Client-Ref).";
    static final String ESPECES = "1";

    public static final String REFUS_INACTIF = "La création de ticket monnaie n'est pas activée.";
    public static final String REFUS_MODE = "Ticket monnaie : seulement pour une vente payée en espèces seules.";
    public static final String REFUS_CAISSE = "Ticket monnaie : votre caisse doit être ouverte.";
    public static final String REFUS_PART_NULLE = "Ticket monnaie : la part du client est nulle, aucun ticket possible.";
    public static final String REFUS_TYPE_VENTE = "Ticket monnaie : seulement pour une vente au comptant ou assurance.";
    public static final String REFUS_PAYE = "Ticket monnaie : le montant payé doit être égal à la part du client.";
    public static final String REFUS_APPROBATION = "Ticket monnaie au-delà du plafond : un responsable doit approuver"
            + " (badge, ou code PIN).";
    public static final String REFUS_APPROBATEUR_CAISSIER = "Approbation refusée : le responsable ne peut pas être"
            + " le caissier de la vente.";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private TransactionService transactionService;
    @EJB
    private TicketMonnaieAccordService accordService;

    /** Ticket a creer, une fois tous les controles passes. */
    public static final class Creation {

        public final TicketMonnaieRegles.Calcul calcul;
        public final int recu;
        public final String resumeCaisseId;
        public final String approbateurId;
        /** retour du 03/12 : accord accepte, trace avec le ticket cree ; null sans accord */
        final TicketMonnaieAccordService.Essai accord;
        final String poste;

        Creation(TicketMonnaieRegles.Calcul calcul, int recu, String resumeCaisseId,
                TicketMonnaieAccordService.Essai accord, String poste) {
            this.calcul = calcul;
            this.recu = recu;
            this.resumeCaisseId = resumeCaisseId;
            this.accord = accord;
            this.approbateurId = accord == null ? null : accord.approbateurId;
            this.poste = poste;
        }
    }

    /** Refus : la cloture n'est pas enregistree. */
    public static final class Refus extends Exception {

        private static final long serialVersionUID = 1L;
        public final boolean approbationRequise;
        /** retour du 03/12 : badge reconnu, le responsable doit encore taper son code PIN */
        public final boolean pinRequis;
        public final transient TicketMonnaieRegles.Calcul calcul;

        Refus(String message, boolean approbationRequise, TicketMonnaieRegles.Calcul calcul) {
            this(message, approbationRequise, calcul, false);
        }

        Refus(String message, boolean approbationRequise, TicketMonnaieRegles.Calcul calcul, boolean pinRequis) {
            super(message);
            this.approbationRequise = approbationRequise;
            this.calcul = calcul;
            this.pinRequis = pinRequis;
        }
    }

    /**
     * Controles avant toute ecriture. Lecture stricte des parametres (seul « 1 » active ; plafond absent, invalide ou a
     * 0 : aucun ticket), especes seules, part client recalculee par le serveur (R8), plafond par ticket et cumul de la
     * session sous verrou de la caisse, approbation d'un responsable au-dela.
     *
     * @param partClient
     *            part du client calculee par le serveur a partir des lignes (prix - remise)
     */
    public Creation preparer(TUser caissier, int partClient, Integer recu, Integer montantPaye, int monnaieRemise,
            String typeRegleId, List<String> typesSecondsModes, String approbateurBadge, String approbateurPin,
            String venteId, String poste) throws Refus {
        if (!TicketMonnaieRegles.actif(parametre(PARAM_CREATION_ACTIF))) {
            throw new Refus(REFUS_INACTIF, false, null);
        }
        if (!ESPECES.equals(typeRegleId) || typesSecondsModes.stream().anyMatch(t -> !ESPECES.equals(t))) {
            throw new Refus(REFUS_MODE, false, null);
        }
        if (partClient <= 0) {
            throw new Refus(REFUS_PART_NULLE, false, null);
        }
        int especes = recu == null ? 0 : recu;
        if (montantPaye == null || montantPaye != partClient) {
            throw new Refus(REFUS_PAYE, false, null);
        }
        if (TicketMonnaieRegles.recuAberrant((long) especes - partClient)) {
            throw new Refus(TicketMonnaieRegles.REFUS_RECU_ABERRANT, false, null);
        }
        TResumeCaisse caisse = caisseOuverte(caissier);
        if (caisse == null) {
            throw new Refus(REFUS_CAISSE, false, null);
        }
        // le cumul de la session se lit sous le verrou de la caisse : deux ventes simultanees du meme caissier ne
        // peuvent pas passer chacune sous le plafond
        em.lock(caisse, LockModeType.PESSIMISTIC_WRITE);
        int cumul = cumulSession(caisse.getLdCAISSEID());
        TicketMonnaieRegles.Calcul c = TicketMonnaieRegles.calculer(partClient, especes, monnaieRemise,
                TicketMonnaieRegles.plafond(parametre(PARAM_PLAFOND)),
                TicketMonnaieRegles.plafond(parametre(PARAM_PLAFOND_SESSION)), cumul);
        if (!c.accepte()) {
            throw new Refus(c.refus, false, c);
        }
        TicketMonnaieAccordService.Essai accord = null;
        if (c.approbationRequise) {
            if (StringUtils.isAllBlank(approbateurBadge, approbateurPin)) {
                throw new Refus(REFUS_APPROBATION, true, c);
            }
            accord = accordService.verifier(approbateurBadge, approbateurPin, caissier.getLgUSERID(), poste,
                    REFUS_APPROBATEUR_CAISSIER);
            if (!accord.accepte()) {
                accordService.tracerRefus(TicketMonnaieAccordService.CREATION, null, null, venteId, c.ticket,
                        caissier.getLgUSERID(), accord, poste);
                throw new Refus(accord.message, true, c, accord.pinRequis());
            }
        }
        return new Creation(c, especes, caisse.getLdCAISSEID(), accord, poste);
    }

    /** Lot 6 : tickets a debiter pour une vente (dans l'ordre presente), sous verrou de la transaction de cloture. */
    public static final class Utilisation {

        public final List<Object[]> debits = new java.util.ArrayList<>();
        public final String resumeCaisseId;
        public final int montant;

        Utilisation(String resumeCaisseId, int montant) {
            this.resumeCaisseId = resumeCaisseId;
            this.montant = montant;
        }
    }

    /**
     * Lot 6 : controle d'un reglement par ticket monnaie, avant toute ecriture de la cloture. Les tickets sont lus sous
     * verrou (par identifiant croissant, R6), et doivent appartenir au client de la vente et a l'emplacement du
     * caissier (D1, D4). Le montant (ligne de reglement « Ticket monnaie ») est reparti sur les tickets dans l'ordre
     * presente.
     *
     * @param typesReglements
     *            types des lignes de reglement envoyees (vide : un seul mode)
     */
    public Utilisation preparerUtilisation(TUser caissier, String typeVenteId, String clientId, int net, int montant,
            List<String> numeros, String typeRegleId, List<String> typesReglements) throws Refus {
        if (!TicketMonnaieRegles.actif(parametre(PARAM_UTILISATION_ACTIF))) {
            throw new Refus(REFUS_UTILISATION_INACTIVE, false, null);
        }
        if (!aLeDroit(caissier.getLgUSERID(), PRIVILEGE_UTILISER)) {
            throw new Refus(REFUS_UTILISATION_DROIT, false, null);
        }
        List<String> nums = numeros == null ? java.util.Collections.emptyList()
                : numeros.stream().filter(StringUtils::isNotBlank).map(x -> x.trim().toUpperCase()).distinct()
                        .collect(java.util.stream.Collectors.toList());
        if (nums.isEmpty()) {
            throw new Refus(REFUS_UTILISATION_SANS_TICKET, false, null);
        }
        if (!util.Constant.VENTE_COMPTANT_ID.equals(typeVenteId)) {
            throw new Refus(REFUS_UTILISATION_TYPE_VENTE, false, null);
        }
        if (!ESPECES.equals(typeRegleId) || typesReglements.stream()
                .anyMatch(t -> !ESPECES.equals(t) && !TicketMonnaieRegles.MODE_REGLEMENT.equals(t))) {
            throw new Refus(REFUS_UTILISATION_MODE, false, null);
        }
        if (StringUtils.isBlank(clientId)) {
            throw new Refus(REFUS_UTILISATION_CLIENT, false, null);
        }
        if (montant <= 0 || montant > net) {
            throw new Refus(REFUS_UTILISATION_MONTANT, false, null);
        }
        TResumeCaisse caisse = caisseOuverte(caissier);
        if (caisse == null) {
            throw new Refus(REFUS_CAISSE, false, null);
        }
        StringBuilder marques = new StringBuilder();
        for (int i = 0; i < nums.size(); i++) {
            marques.append(i == 0 ? "" : ", ").append('?').append(i + 2);
        }
        javax.persistence.Query lecture = em
                .createNativeQuery("SELECT id, numero, solde, statut, client_id FROM ticket_monnaie"
                        + " WHERE emplacement_id = ?1 AND numero IN (" + marques + ") ORDER BY id FOR UPDATE")
                .setParameter(1, caissier.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        for (int i = 0; i < nums.size(); i++) {
            lecture.setParameter(i + 2, nums.get(i));
        }
        @SuppressWarnings("unchecked")
        List<Object[]> lus = lecture.getResultList();
        java.util.Map<String, Object[]> parNumero = new java.util.HashMap<>();
        lus.forEach(t -> parNumero.put(t[1].toString(), t));
        int[] soldes = new int[nums.size()];
        for (int i = 0; i < nums.size(); i++) {
            Object[] t = parNumero.get(nums.get(i));
            if (t == null || !"EN_COURS".equals(t[3]) || ((Number) t[2]).intValue() <= 0
                    || !clientId.equals(t[4] == null ? null : t[4].toString())) {
                throw new Refus(REFUS_UTILISATION_TICKET + nums.get(i) + ".", false, null);
            }
            soldes[i] = ((Number) t[2]).intValue();
        }
        int[] debits;
        try {
            debits = TicketMonnaieRegles.repartir(soldes, montant);
        } catch (IllegalArgumentException e) {
            throw new Refus(REFUS_UTILISATION_MONTANT, false, null);
        }
        Utilisation u = new Utilisation(caisse.getLdCAISSEID(), montant);
        for (int i = 0; i < nums.size(); i++) {
            if (debits[i] > 0) {
                Object[] t = parNumero.get(nums.get(i));
                u.debits.add(new Object[] { t[0].toString(), t[1].toString(), soldes[i], debits[i] });
            }
        }
        return u;
    }

    /**
     * Lot 6 : debite les tickets dans la transaction de la cloture : un mouvement UTILISATION par ticket, sans
     * mouvement de caisse (la part ticket n'entre pas en caisse) ; le ticket passe SOLDE a 0.
     *
     * @return les tickets debites (numero, montant, solde restant), pour la reponse et l'impression
     */
    public org.json.JSONArray utiliser(Utilisation u, TUser caissier, String venteId) {
        org.json.JSONArray r = new org.json.JSONArray();
        for (Object[] d : u.debits) {
            String ticketId = (String) d[0];
            int avant = (Integer) d[2], debit = (Integer) d[3];
            int apres = avant - debit;
            em.createNativeQuery("INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens,"
                    + " solde_avant, solde_apres, vente_id, cle_idempotence, user_id, resume_caisse_id)"
                    + " VALUES (?1, ?2, 'UTILISATION', ?3, -1, ?4, ?5, ?6, ?7, ?8, ?9)")
                    .setParameter(1, UUID.randomUUID().toString()).setParameter(2, ticketId).setParameter(3, debit)
                    .setParameter(4, avant).setParameter(5, apres).setParameter(6, venteId)
                    .setParameter(7, "UTILISATION-" + venteId + "-" + ticketId).setParameter(8, caissier.getLgUSERID())
                    .setParameter(9, u.resumeCaisseId).executeUpdate();
            em.createNativeQuery("UPDATE ticket_monnaie SET solde = ?2, statut = ?3, version = version + 1,"
                    + " updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?1").setParameter(1, ticketId)
                    .setParameter(2, apres).setParameter(3, apres == 0 ? "SOLDE" : "EN_COURS").executeUpdate();
            r.put(new JSONObject().put("numero", d[1]).put("montant", debit).put("soldeApres", apres));
        }
        return r;
    }

    /**
     * Lot 6 : tickets en cours du client, dans l'emplacement du caissier (plus ancien d'abord), pour le bandeau «
     * Monnaie disponible » de l'ecran de vente. Rien n'est verrouille ni ecrit.
     */
    public JSONObject disponibles(TUser user, String clientId) {
        boolean actif = TicketMonnaieRegles.actif(parametre(PARAM_UTILISATION_ACTIF));
        boolean droit = aLeDroit(user.getLgUSERID(), PRIVILEGE_UTILISER);
        org.json.JSONArray tickets = new org.json.JSONArray();
        int total = 0;
        if (StringUtils.isNotBlank(clientId)) {
            @SuppressWarnings("unchecked")
            List<Object[]> l = em
                    .createNativeQuery("SELECT numero, solde FROM ticket_monnaie WHERE client_id = ?1"
                            + " AND emplacement_id = ?2 AND statut = 'EN_COURS' AND solde > 0 ORDER BY created_at, id")
                    .setParameter(1, clientId).setParameter(2, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID())
                    .getResultList();
            for (Object[] t : l) {
                int solde = ((Number) t[1]).intValue();
                total += solde;
                tickets.put(new JSONObject().put("numero", t[0]).put("solde", solde));
            }
        }
        String motif = !actif ? REFUS_UTILISATION_INACTIVE : (!droit ? REFUS_UTILISATION_DROIT : "");
        return new JSONObject().put("success", true).put("actif", actif).put("droit", droit)
                .put("utilisable", actif && droit && total > 0).put("motif", motif).put("total", total)
                .put("tickets", tickets);
    }

    private boolean aLeDroit(String userId, String privilege) {
        Number n = (Number) em
                .createNativeQuery("SELECT COUNT(*) FROM t_role_user ru"
                        + " JOIN t_role_privelege rp ON rp.lg_ROLE_ID = ru.lg_ROLE_ID"
                        + " JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID"
                        + " WHERE ru.lg_USER_ID = ?1 AND p.str_NAME = ?2")
                .setParameter(1, userId).setParameter(2, privilege).getSingleResult();
        return n.longValue() > 0;
    }

    /**
     * Ecrit le ticket, son mouvement CREATION et l'entree de caisse « Monnaie conservee (ticket) », dans la transaction
     * de la cloture. Un seul ticket par vente (index unique sur la vente d'origine).
     *
     * @return le ticket cree, pour la reponse de la cloture et l'impression
     */
    public JSONObject creer(Creation creation, TUser caissier, String venteId, String clientId, String referenceVente) {
        TicketMonnaieRegles.Calcul c = creation.calcul;
        String emplacement = caissier.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String ticketId = UUID.randomUUID().toString();
        String numero = numero();
        em.createNativeQuery("INSERT INTO ticket_monnaie (id, numero, vente_origine_id, montant_recu, montant_du,"
                + " montant_remis, montant_initial, solde, client_id, emplacement_id, resume_caisse_id, createur_id,"
                + " approbateur_id, statut, controle_requis)"
                + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?8, ?9, ?10, ?11, ?12, 'EN_COURS', 1)")
                .setParameter(1, ticketId).setParameter(2, numero).setParameter(3, venteId)
                .setParameter(4, creation.recu).setParameter(5, c.monnaieDue).setParameter(6, c.monnaieRemise)
                .setParameter(7, c.ticket).setParameter(8, StringUtils.trimToNull(clientId))
                .setParameter(9, emplacement).setParameter(10, creation.resumeCaisseId)
                .setParameter(11, caissier.getLgUSERID()).setParameter(12, creation.approbateurId).executeUpdate();
        TMvtCaisse mvt = mouvementCaisse(caissier, TicketMonnaieRegles.TYPE_MVT_CONSERVE, c.ticket,
                "Ticket monnaie " + numero + (referenceVente == null ? "" : " - vente " + referenceVente), numero);
        em.createNativeQuery("INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant,"
                + " solde_apres, vente_id, mvt_caisse_id, cle_idempotence, user_id, resume_caisse_id, approbateur_id)"
                + " VALUES (?1, ?2, 'CREATION', ?3, 1, 0, ?3, ?4, ?5, ?6, ?7, ?8, ?9)")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, ticketId).setParameter(3, c.ticket)
                .setParameter(4, venteId).setParameter(5, mvt.getLgMVTCAISSEID()).setParameter(6, "CREATION-" + venteId)
                .setParameter(7, caissier.getLgUSERID()).setParameter(8, creation.resumeCaisseId)
                .setParameter(9, creation.approbateurId).executeUpdate();
        if (creation.accord != null) {
            accordService.tracer(TicketMonnaieAccordService.CREATION, ticketId, numero, venteId, c.ticket,
                    caissier.getLgUSERID(), creation.accord, creation.poste);
        }
        return new JSONObject().put("id", ticketId).put("numero", numero).put("montant", c.ticket)
                .put("monnaieDue", c.monnaieDue).put("monnaieRemise", c.monnaieRemise).put("recu", creation.recu)
                .put("approuve", creation.approbateurId != null);
    }

    /** Motif du refus d'annuler une vente dont le ticket monnaie a deja servi (R5) ; null si rien ne s'y oppose. */
    public String refusAnnulation(String venteId) {
        Object[] t = ticketDeLaVente(venteId);
        if (t == null || "ANNULE".equals(t[2])) {
            return null;
        }
        int solde = ((Number) t[3]).intValue(), initial = ((Number) t[4]).intValue();
        if (!"EN_COURS".equals(t[2]) || solde != initial) {
            return "Cette vente a créé le ticket monnaie " + t[1] + " déjà utilisé ou remboursé (solde " + solde
                    + " F sur " + initial + " F) : un responsable doit le régulariser avant d'annuler la vente.";
        }
        return null;
    }

    /**
     * Annulation d'une vente qui a cree un ticket intact : le ticket est annule (mouvement ANNULATION, solde 0) et la
     * monnaie conservee est contre-passee par un mouvement 11 negatif date du jour, au nom de qui annule (D10 : le Z
     * d'origine n'est jamais reecrit). Rien si la vente n'a pas de ticket.
     */
    public void contrePasser(String venteId, TUser user) {
        Object[] t = ticketDeLaVente(venteId);
        if (t == null || "ANNULE".equals(t[2])) {
            return;
        }
        String refus = refusAnnulation(venteId);
        if (refus != null) {
            throw new IllegalStateException(refus);
        }
        String ticketId = t[0].toString(), numero = t[1].toString();
        int initial = ((Number) t[4]).intValue();
        TResumeCaisse caisse = caisseOuverte(user);
        TMvtCaisse mvt = mouvementCaisse(user, TicketMonnaieRegles.TYPE_MVT_CONSERVE, -initial,
                "Annulation du ticket monnaie " + numero, numero);
        em.createNativeQuery("INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant,"
                + " solde_apres, vente_id, mvt_caisse_id, cle_idempotence, user_id, resume_caisse_id, motif)"
                + " VALUES (?1, ?2, 'ANNULATION', ?3, -1, ?3, 0, ?4, ?5, ?6, ?7, ?8, 'Annulation de la vente')")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, ticketId).setParameter(3, initial)
                .setParameter(4, venteId).setParameter(5, mvt.getLgMVTCAISSEID())
                .setParameter(6, "ANNULATION-" + venteId).setParameter(7, user.getLgUSERID())
                .setParameter(8, caisse == null ? null : caisse.getLdCAISSEID()).executeUpdate();
        em.createNativeQuery("UPDATE ticket_monnaie SET solde = 0, statut = 'ANNULE', version = version + 1,"
                + " updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?1").setParameter(1, ticketId).executeUpdate();
    }

    /**
     * Lot 7 : annulation (ou remplacement par une modification) d'une vente reglee par ticket monnaie. Chaque
     * utilisation est rendue a son ticket par un mouvement CORRECTION au credit, rattache a la vente, sans mouvement de
     * caisse (la part ticket n'etait jamais entree en caisse). Le ticket solde redevient EN_COURS ; un ticket bloque le
     * reste. La cle « RECREDIT-<mouvement> » interdit de rendre deux fois la meme utilisation. Rien si la vente n'a pas
     * utilise de ticket.
     *
     * @return nombre de tickets recredites
     */
    public int recrediter(String venteId, TUser user) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em.createNativeQuery("SELECT m.id, m.ticket_id, m.montant FROM ticket_monnaie_mouvement m"
                + " WHERE m.vente_id = ?1 AND m.type = 'UTILISATION' AND NOT EXISTS (SELECT 1 FROM"
                + " ticket_monnaie_mouvement r WHERE r.cle_idempotence = CONCAT('RECREDIT-', m.id))"
                + " ORDER BY m.ticket_id").setParameter(1, venteId).getResultList();
        if (l.isEmpty()) {
            return 0;
        }
        TResumeCaisse caisse = caisseOuverte(user);
        for (Object[] u : l) {
            String mouvementId = u[0].toString(), ticketId = u[1].toString();
            int montant = ((Number) u[2]).intValue();
            Object[] t = (Object[]) em
                    .createNativeQuery("SELECT solde, montant_initial FROM ticket_monnaie WHERE id = ?1 FOR UPDATE")
                    .setParameter(1, ticketId).getSingleResult();
            int avant = ((Number) t[0]).intValue();
            int apres = TicketMonnaieRegles.soldeApresRecredit(avant, montant, ((Number) t[1]).intValue());
            em.createNativeQuery("INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens,"
                    + " solde_avant, solde_apres, vente_id, cle_idempotence, user_id, resume_caisse_id, motif)"
                    + " VALUES (?1, ?2, 'CORRECTION', ?3, 1, ?4, ?5, ?6, ?7, ?8, ?9,"
                    + " 'Annulation de la vente : montant rendu au ticket')")
                    .setParameter(1, UUID.randomUUID().toString()).setParameter(2, ticketId).setParameter(3, montant)
                    .setParameter(4, avant).setParameter(5, apres).setParameter(6, venteId)
                    .setParameter(7, "RECREDIT-" + mouvementId).setParameter(8, user.getLgUSERID())
                    .setParameter(9, caisse == null ? null : caisse.getLdCAISSEID()).executeUpdate();
            em.createNativeQuery("UPDATE ticket_monnaie SET solde = ?2, statut = CASE WHEN statut = 'SOLDE'"
                    + " THEN 'EN_COURS' ELSE statut END, version = version + 1, updated_at = CURRENT_TIMESTAMP(3)"
                    + " WHERE id = ?1").setParameter(1, ticketId).setParameter(2, apres).executeUpdate();
        }
        return l.size();
    }

    /** id, numero, statut, solde, initial du ticket cree par la vente, sous verrou ; null s'il n'y en a pas. */
    private Object[] ticketDeLaVente(String venteId) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em.createNativeQuery("SELECT id, numero, statut, solde, montant_initial FROM ticket_monnaie"
                + " WHERE vente_origine_id = ?1 FOR UPDATE").setParameter(1, venteId).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /**
     * Mouvement de caisse en especes, avec son reglement et sa transaction, comme createMvt.
     * <ul>
     * <li>type 11 (monnaie conservee) : transaction ENTREE ; montant positif a la creation, negatif pour une
     * contre-passation, que les lecteurs (Z, balance, recapitulatif, billetage) somment dans la meme rubrique ;</li>
     * <li>type 12 (remboursement, lot 4) : sortie, montant negatif et transaction SORTIE, comme une sortie de caisse
     * saisie par createMvt.</li>
     * </ul>
     */
    private TMvtCaisse mouvementCaisse(TUser user, String typeId, int montant, String commentaire, String numero) {
        TTypeMvtCaisse type = em.find(TTypeMvtCaisse.class, typeId);
        TModeReglement mode = em.find(TModeReglement.class, ESPECES);
        TTypeReglement typeReglement = em.find(TTypeReglement.class, ESPECES);
        Date maintenant = new Date();
        TMvtCaisse mvt = new TMvtCaisse(UUID.randomUUID().toString());
        mvt.setBoolCHECKED(Boolean.TRUE);
        mvt.setDtCREATED(maintenant);
        mvt.setDtUPDATED(maintenant);
        mvt.setDtDATEMVT(maintenant);
        mvt.setLgTYPEMVTCAISSEID(type);
        mvt.setLgMODEREGLEMENTID(mode);
        mvt.setStrNUMCOMPTE(type.getStrCODECOMPTABLE());
        mvt.setStrNUMPIECECOMPTABLE(numero);
        mvt.setIntAMOUNT((double) montant);
        mvt.setStrCOMMENTAIRE(commentaire);
        mvt.setStrSTATUT(util.Constant.STATUT_ENABLE);
        mvt.setStrCREATEDBY(user);
        mvt.setPKey(user.getLgUSERID());
        mvt.setStrREFTICKET(DateConverter.getShortId(10));
        mvt.setLgUSERID(user.getLgUSERID());
        em.persist(mvt);
        TReglement r = new TReglement();
        r.setLgREGLEMENTID(UUID.randomUUID().toString());
        r.setStrBANQUE("");
        r.setStrCOMMENTAIRE(commentaire);
        r.setStrLIEU("");
        r.setStrFIRSTLASTNAME(user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
        r.setStrREFRESSOURCE(mvt.getLgMVTCAISSEID());
        r.setIntTAUX(0);
        r.setDtCREATED(maintenant);
        r.setDtUPDATED(maintenant);
        r.setLgMODEREGLEMENTID(mode);
        r.setDtREGLEMENT(maintenant);
        r.setLgUSERID(user);
        r.setBoolCHECKED(Boolean.TRUE);
        em.persist(r);
        int encaisse = Math.max(montant, 0);
        transactionService.addTransaction(user, user, mvt.getLgMVTCAISSEID(), montant, montant, montant, 0, encaisse,
                Boolean.TRUE, montant > 0 ? CategoryTransaction.CREDIT : CategoryTransaction.DEBIT,
                TicketMonnaieRegles.TYPE_MVT_REMBOURSE.equals(typeId) ? TypeTransaction.SORTIE : TypeTransaction.ENTREE,
                typeReglement, type, 0, em, encaisse, 0, 0, mvt.getStrREFTICKET());
        return mvt;
    }

    /**
     * Lot 4 : le ticket tel que le guichet le voit avant de rembourser (meme emplacement seulement, D4), avec ses
     * mouvements. Null si le numero est inconnu dans cette pharmacie.
     */
    public JSONObject consulter(TUser user, String numero) {
        Object[] t = ticketParNumero(user, numero, false);
        if (t == null) {
            return null;
        }
        JSONObject j = ticketJson(t);
        org.json.JSONArray mvts = new org.json.JSONArray();
        @SuppressWarnings("unchecked")
        List<Object[]> l = em.createNativeQuery("SELECT m.type, m.montant, m.sens, m.solde_avant, m.solde_apres,"
                + " DATE_FORMAT(m.created_at, '%d/%m/%Y %H:%i'), CONCAT_WS(' ', u.str_FIRST_NAME, u.str_LAST_NAME), m.id,"
                + " m.motif, m.mouvement_origine_id"
                + " FROM ticket_monnaie_mouvement m LEFT JOIN t_user u ON u.lg_USER_ID = m.user_id"
                + " WHERE m.ticket_id = ?1 ORDER BY m.created_at, m.id").setParameter(1, t[0]).getResultList();
        for (Object[] m : l) {
            mvts.put(new JSONObject().put("type", m[0]).put("montant", ((Number) m[1]).intValue())
                    .put("sens", ((Number) m[2]).intValue()).put("soldeAvant", ((Number) m[3]).intValue())
                    .put("soldeApres", ((Number) m[4]).intValue()).put("le", m[5]).put("par", m[6]).put("id", m[7])
                    .put("motif", m[8] == null ? "" : m[8]).put("origine", m[9] == null ? "" : m[9]));
        }
        int plafond = TicketMonnaieRegles.plafond(parametre(PARAM_PLAFOND_REMBOURSEMENT));
        Object[] c = controle(t[0].toString(), false);
        // plan du 04/12, point 2 : seulement l'etat du code, jamais le code ni son empreinte
        boolean requis = c != null && ((Number) c[0]).intValue() == 1;
        int echecs = c == null ? 0 : ((Number) c[3]).intValue();
        return j.put("mouvements", mvts).put("plafondRemboursement", plafond).put("client", nomClient(t[9]))
                .put("anonyme", t[9] == null).put("historique", historique(t[0].toString())).put("codeRequis", requis)
                .put("codeImprime", requis && c[2] != null).put("codeEchecs", requis ? echecs : 0)
                .put("codeBloque", requis && c[2] != null && echecs >= TicketMonnaieControle.ESSAIS_MAX);
    }

    /**
     * Plan du 04/12, point 2 : controle_requis, controle_sel, controle_empreinte, controle_echecs du ticket ; null si
     * le ticket n'existe pas. Jamais renvoye tel quel a l'ecran.
     */
    private Object[] controle(String ticketId, boolean verrou) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em
                .createNativeQuery("SELECT controle_requis, controle_sel, controle_empreinte,"
                        + " controle_echecs FROM ticket_monnaie WHERE id = ?1" + (verrou ? " FOR UPDATE" : ""))
                .setParameter(1, ticketId).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /** Ticket emis depuis la mise en service du code de controle (plan du 04/12) : le DUPLICATA demande un accord. */
    public boolean codeRequis(TUser user, String numero) {
        Object[] t = ticketParNumero(user, numero, false);
        Object[] c = t == null ? null : controle(t[0].toString(), false);
        return c != null && ((Number) c[0]).intValue() == 1;
    }

    /** Plan du 04/12, point 3 : nom et prenoms du client (plus son code interne) ; vide pour un ticket anonyme. */
    private String nomClient(Object clientId) {
        if (clientId == null) {
            return "";
        }
        Object nom = TicketMonnaieLectures.une(em, TicketMonnaieLectures.NOM_CLIENT, clientId);
        return nom == null || nom.toString().trim().isEmpty() ? "?" : nom.toString().trim();
    }

    /** Lot 7 : blocages, deblocages et rattachements du ticket, du plus ancien au plus recent. */
    private org.json.JSONArray historique(String ticketId) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em.createNativeQuery("SELECT x.le, x.action, x.detail, x.motif,"
                + " CONCAT_WS(' ', u.str_FIRST_NAME, u.str_LAST_NAME), x.tri FROM ("
                + " SELECT DATE_FORMAT(b.created_at, '%d/%m/%Y %H:%i') le, IF(b.bloque = 1, 'Blocage', 'Déblocage') action,"
                + " CONCAT(b.statut_avant, ' → ', b.statut_apres) detail, b.motif, b.user_id, b.created_at tri"
                + " FROM ticket_monnaie_blocage b WHERE b.ticket_id = ?1"
                + " UNION ALL SELECT DATE_FORMAT(r.created_at, '%d/%m/%Y %H:%i'), 'Rattachement',"
                + " r.client_apres, r.motif, r.user_id, r.created_at"
                + " FROM ticket_monnaie_rattachement r WHERE r.ticket_id = ?1"
                /* retour du 03/12 : accords du responsable (acceptes et refuses) ; detail decode ci-dessous */
                + " UNION ALL SELECT DATE_FORMAT(a.created_at, '%d/%m/%Y %H:%i'), IF(a.resultat = 'ACCEPTE',"
                + " 'Accord accepté', 'Accord refusé'), CONCAT_WS('|', a.operation, a.montant, a.moyen), a.motif,"
                + " a.approbateur_id, a.created_at FROM ticket_monnaie_accord a WHERE a.ticket_id = ?1"
                /* plan du 04/12, point 2 : impressions du ticket (original, duplicata, avec ou sans nouveau code) */
                + " UNION ALL SELECT DATE_FORMAT(i.created_at, '%d/%m/%Y %H:%i'), IF(i.type = 'ORIGINAL',"
                + " 'Impression', 'Réimpression (DUPLICATA)'), CASE i.avec_code WHEN 1 THEN 'nouveau code de contrôle'"
                + " WHEN 0 THEN 'sans code' ELSE '' END, NULL, i.user_id, i.created_at"
                + " FROM ticket_monnaie_impression i WHERE i.ticket_id = ?1 AND i.mouvement_id IS NULL)"
                + " x LEFT JOIN t_user u ON u.lg_USER_ID = x.user_id ORDER BY x.tri").setParameter(1, ticketId)
                .getResultList();
        org.json.JSONArray a = new org.json.JSONArray();
        for (Object[] h : l) {
            Object detail = "Rattachement".equals(h[1]) ? nomClient(h[2]) : h[2];
            Object motif = h[3], par = h[4];
            if (String.valueOf(h[1]).startsWith("Accord")) {
                String[] d = String.valueOf(h[2]).split("[|]", -1);
                detail = TicketMonnaieAccordService.libelleOperation(d[0]) + " " + d[1] + " F, "
                        + TicketMonnaieAccordService.libelleMoyen(d.length > 2 ? d[2] : "");
                motif = TicketMonnaieAccordService.libelleMotif(h[3] == null ? null : h[3].toString());
                par = StringUtils.defaultIfBlank(h[4] == null ? null : h[4].toString(), "—");
            }
            a.put(new JSONObject().put("le", h[0]).put("action", h[1]).put("detail", detail).put("motif", motif)
                    .put("par", par));
        }
        return a;
    }

    /**
     * Lot 4 : remboursement hors vente, en especes (D3), dans une seule transaction : verrou du ticket, caisse ouverte
     * de l'operateur (la session a qui la sortie est imputee, meme si le ticket vient d'une autre caisse), mouvement
     * REMBOURSEMENT et sortie de caisse 12. Une meme cle (X-Client-Ref) rejouee rend le resultat deja enregistre, sans
     * rien refaire. Ni le badge ni le code du responsable ne sont journalises ni conserves.
     * <p>
     * Plan du 04/12, point 2 : le code de controle du ticket papier est exige (sauf ticket emis avant sa mise en
     * service), verifie avant l'accord du responsable ; un code faux compte un essai (seule ecriture d'un refus),
     * bloque a {@link TicketMonnaieControle#ESSAIS_MAX}. Le code n'est ni journalise ni renvoye.
     * </p>
     *
     * @return {success, ...} ; refus = success false, rien d'ecrit (sauf le compteur d'essais d'un code faux)
     */
    public JSONObject rembourser(TUser user, String numero, Long montant, String cle, String approbateurBadge,
            String approbateurPin, String poste, String code) {
        if (StringUtils.isBlank(cle) || cle.trim().length() > 70) {
            return refus(REFUS_CLE);
        }
        String cleMvt = "REMB-" + cle.trim();
        JSONObject deja = resultatRemboursement(cleMvt);
        if (deja != null) {
            return deja.put("rejoue", true);
        }
        TResumeCaisse caisse = caisseOuverte(user);
        if (caisse == null) {
            return refus(REFUS_CAISSE_REMBOURSEMENT);
        }
        Object[] t = ticketParNumero(user, numero, true);
        if (t == null) {
            return refus(REFUS_INTROUVABLE);
        }
        // la demande a pu passer pendant l'attente du verrou (deux clics, deux postes avec la meme cle)
        deja = resultatRemboursement(cleMvt);
        if (deja != null) {
            return deja.put("rejoue", true);
        }
        String ticketId = t[0].toString(), num = t[1].toString(), statut = t[2].toString();
        int solde = ((Number) t[3]).intValue();
        TicketMonnaieRegles.Remboursement rb = TicketMonnaieRegles.rembourser(statut, solde, montant,
                TicketMonnaieRegles.plafond(parametre(PARAM_PLAFOND_REMBOURSEMENT)));
        if (!rb.accepte()) {
            return refus(rb.refus).put("solde", solde).put("statut", statut);
        }
        Object[] ctl = controle(ticketId, false);
        int echecs = ((Number) ctl[3]).intValue();
        TicketMonnaieControle.Verdict v = TicketMonnaieControle.verifier(((Number) ctl[0]).intValue() == 1,
                (String) ctl[1], (String) ctl[2], echecs, num, code);
        if (!v.accepte) {
            if (v.compteEssai) {
                echecs++;
                em.createNativeQuery("UPDATE ticket_monnaie SET controle_echecs = controle_echecs + 1 WHERE id = ?1")
                        .setParameter(1, ticketId).executeUpdate();
            }
            return refus(TicketMonnaieControle.message(v, echecs)).put("codeRequis", true).put("codeRefus", v.name())
                    .put("codeEchecs", echecs);
        }
        String approbateur = null;
        TicketMonnaieAccordService.Essai accord = null;
        int m = montant.intValue();
        if (rb.approbationRequise) {
            if (StringUtils.isAllBlank(approbateurBadge, approbateurPin)) {
                return refus(REFUS_APPROBATION_REMBOURSEMENT).put("approbationRequise", true);
            }
            accord = accordService.verifier(approbateurBadge, approbateurPin, user.getLgUSERID(), poste,
                    REFUS_APPROBATEUR_OPERATEUR);
            if (!accord.accepte()) {
                accordService.tracerRefus(TicketMonnaieAccordService.REMBOURSEMENT, ticketId, num, null, m,
                        user.getLgUSERID(), accord, poste);
                return refus(accord.message).put("approbationRequise", true).put("pinRequis", accord.pinRequis());
            }
            approbateur = accord.approbateurId;
        }
        TMvtCaisse mvt = mouvementCaisse(user, TicketMonnaieRegles.TYPE_MVT_REMBOURSE, -m,
                "Remboursement du ticket monnaie " + num, num);
        String mouvementId = UUID.randomUUID().toString();
        em.createNativeQuery("INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant,"
                + " solde_apres, mvt_caisse_id, cle_idempotence, user_id, poste, resume_caisse_id, approbateur_id)"
                + " VALUES (?1, ?2, 'REMBOURSEMENT', ?3, -1, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)")
                .setParameter(1, mouvementId).setParameter(2, ticketId).setParameter(3, m).setParameter(4, solde)
                .setParameter(5, rb.soldeApres).setParameter(6, mvt.getLgMVTCAISSEID()).setParameter(7, cleMvt)
                .setParameter(8, user.getLgUSERID()).setParameter(9, StringUtils.left(poste, 100))
                .setParameter(10, caisse.getLdCAISSEID()).setParameter(11, approbateur).executeUpdate();
        if (accord != null) {
            accordService.tracer(TicketMonnaieAccordService.REMBOURSEMENT, ticketId, num, null, m, user.getLgUSERID(),
                    accord, poste);
        }
        em.createNativeQuery("UPDATE ticket_monnaie SET solde = ?2, statut = ?3, version = version + 1,"
                + " controle_echecs = 0, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?1").setParameter(1, ticketId)
                .setParameter(2, rb.soldeApres).setParameter(3, rb.soldeApres == 0 ? "SOLDE" : "EN_COURS")
                .executeUpdate();
        em.flush();
        return resultatRemboursement(cleMvt).put("rejoue", false);
    }

    /**
     * Lot 5 : liste du menu « Tickets monnaie » (emplacement de l'utilisateur, D4). Recherche par date de creation du
     * ticket ou par date de mouvement ; filtre sur la nature des mouvements (TicketMonnaieListe). Le client est montre
     * par son nom et ses prenoms (plan du 04/12, point 3 ; avant : son numero de fiche).
     *
     * @param du
     *            premier jour (aaaa-mm-jj)
     * @param au
     *            dernier jour inclus (aaaa-mm-jj)
     */
    public JSONObject lister(TUser user, LocalDate du, LocalDate au, boolean parMouvement, String filtre, String statut,
            String recherche, String clientId, int start, int limit) {
        TicketMonnaieListe.Filtre f = TicketMonnaieListe.Filtre.lire(filtre);
        StringBuilder condTicket = new StringBuilder(" t.emplacement_id = ?1");
        List<Object> p = new java.util.ArrayList<>();
        p.add(user.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        if (StringUtils.isNotBlank(statut) && !"TOUS".equalsIgnoreCase(statut.trim())) {
            p.add(statut.trim().toUpperCase());
            condTicket.append(" AND t.statut = ?").append(p.size());
        }
        if (StringUtils.isNotBlank(recherche)) {
            p.add(recherche.trim().toUpperCase() + "%");
            condTicket.append(" AND t.numero LIKE ?").append(p.size());
        }
        if (StringUtils.isNotBlank(clientId)) {
            p.add(clientId.trim());
            condTicket.append(" AND t.client_id = ?").append(p.size());
        }
        p.add(java.sql.Date.valueOf(du));
        int iDu = p.size();
        p.add(java.sql.Date.valueOf(au.plusDays(1)));
        int iAu = p.size();
        String periodeMvt = " m.created_at >= ?" + iDu + " AND m.created_at < ?" + iAu;
        String condTickets = condTicket
                + (parMouvement ? " AND EXISTS (SELECT 1 FROM ticket_monnaie_mouvement m WHERE m.ticket_id = t.id AND"
                        + periodeMvt + ")" : " AND t.created_at >= ?" + iDu + " AND t.created_at < ?" + iAu);
        javax.persistence.Query qt = em.createNativeQuery("SELECT t.id, t.numero,"
                + " DATE_FORMAT(t.created_at, '%d/%m/%Y %H:%i'), t.statut, t.montant_initial, t.solde, t.client_id,"
                + " t.vente_origine_id, t.client_id AS client_ref FROM ticket_monnaie t WHERE" + condTickets
                + " ORDER BY t.created_at DESC, t.numero DESC");
        javax.persistence.Query qm = em.createNativeQuery("SELECT m.ticket_id, m.type, m.montant, m.sens"
                + " FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE" + condTickets
                + (parMouvement ? " AND" + periodeMvt : ""));
        for (int i = 0; i < p.size(); i++) {
            qt.setParameter(i + 1, p.get(i));
            qm.setParameter(i + 1, p.get(i));
        }
        @SuppressWarnings("unchecked")
        List<Object[]> lt = qt.getResultList();
        @SuppressWarnings("unchecked")
        List<Object[]> lm = qm.getResultList();
        java.util.Map<String, int[]> tickets = new java.util.LinkedHashMap<>();
        java.util.Map<String, Object[]> infos = new java.util.HashMap<>();
        for (Object[] t : lt) {
            tickets.put(t[0].toString(), new int[] { ((Number) t[4]).intValue(), ((Number) t[5]).intValue() });
            infos.put(t[0].toString(), t);
        }
        List<TicketMonnaieListe.Mouvement> mvts = new java.util.ArrayList<>();
        for (Object[] m : lm) {
            mvts.add(new TicketMonnaieListe.Mouvement(m[0].toString(), m[1].toString(), ((Number) m[2]).intValue(),
                    ((Number) m[3]).intValue()));
        }
        List<TicketMonnaieListe.Ligne> lignes = TicketMonnaieListe.lignes(tickets, mvts, f, parMouvement);
        TicketMonnaieListe.Totaux tot = TicketMonnaieListe.totaux(lignes);
        org.json.JSONArray data = new org.json.JSONArray();
        int fin = limit <= 0 ? lignes.size() : Math.min(lignes.size(), Math.max(start, 0) + limit);
        List<Object> clients = new java.util.ArrayList<>(), ventes = new java.util.ArrayList<>();
        for (int i = Math.max(start, 0); i < fin; i++) {
            Object[] t = infos.get(lignes.get(i).ticketId);
            clients.add(t[6]);
            ventes.add(t[7]);
        }
        // plan du 04/12, point 3 : nom et prenoms du client (plus son code interne)
        java.util.Map<String, Object> codes = TicketMonnaieLectures.parCle(em, TicketMonnaieLectures.NOM_CLIENT,
                clients);
        java.util.Map<String, Object> refs = TicketMonnaieLectures.parCle(em, TicketMonnaieLectures.REF_VENTE, ventes);
        for (int i = Math.max(start, 0); i < fin; i++) {
            TicketMonnaieListe.Ligne l = lignes.get(i);
            Object[] t = infos.get(l.ticketId).clone();
            t[6] = t[6] == null ? null : codes.get(t[6].toString());
            t[7] = t[7] == null ? null : refs.get(t[7].toString());
            data.put(new JSONObject().put("id", l.ticketId).put("numero", t[1]).put("le", t[2]).put("statut", t[3])
                    .put("initial", l.initial).put("solde", l.solde).put("client", t[6] == null ? "" : t[6])
                    .put("vente", t[7] == null ? "" : t[7]).put("utilise", l.utilise).put("rembourse", l.rembourse)
                    .put("corrige", l.corrige).put("montantFiltre", l.montantFiltre));
        }
        return new JSONObject().put("success", true).put("data", data).put("total", lignes.size())
                .put("totaux",
                        new JSONObject().put("nombre", tot.nombre).put("initial", tot.initial).put("solde", tot.solde)
                                .put("utilise", tot.utilise).put("rembourse", tot.rembourse).put("corrige", tot.corrige)
                                .put("montantFiltre", tot.montantFiltre))
                .put("filtre", f.name());
    }

    public static final String REFUS_CLE_GESTION = "Référence de la demande absente (X-Client-Ref).";
    public static final String REFUS_ORIGINE = "Le mouvement corrigé n'appartient pas à ce ticket.";
    public static final String REFUS_RATTACHE = "Ce ticket est déjà rattaché à un client : il ne change pas de client.";
    public static final String REFUS_CLIENT = "Aucun client actif avec ce numéro de fiche (ou plusieurs).";

    /**
     * Lot 7 : correction par un responsable (droit corriger), contre-mouvement CORRECTION date d'aujourd'hui, jamais
     * retroactif, qui peut citer le mouvement corrige. Aucun mouvement de caisse. Une meme cle rejouee rend le resultat
     * deja enregistre.
     */
    public JSONObject corriger(TUser user, String numero, int sens, Long montant, String motif, String origineId,
            String cle, String poste) {
        if (StringUtils.isBlank(cle) || cle.trim().length() > 70) {
            return refus(REFUS_CLE_GESTION);
        }
        String cleMvt = "CORR-" + cle.trim();
        JSONObject deja = resultatCorrection(cleMvt);
        if (deja != null) {
            return deja.put("rejoue", true);
        }
        Object[] t = ticketParNumero(user, numero, true);
        if (t == null) {
            return refus(REFUS_INTROUVABLE);
        }
        deja = resultatCorrection(cleMvt);
        if (deja != null) {
            return deja.put("rejoue", true);
        }
        String ticketId = t[0].toString(), statut = t[2].toString();
        int solde = ((Number) t[3]).intValue(), initial = ((Number) t[4]).intValue();
        TicketMonnaieRegles.Changement c = TicketMonnaieRegles.corriger(statut, solde, initial, sens, montant, motif);
        if (!c.accepte()) {
            return refus(c.refus).put("solde", solde).put("statut", statut);
        }
        String origine = StringUtils.trimToNull(origineId);
        if (origine != null && ((Number) em
                .createNativeQuery("SELECT COUNT(*) FROM ticket_monnaie_mouvement WHERE id = ?1 AND ticket_id = ?2")
                .setParameter(1, origine).setParameter(2, ticketId).getSingleResult()).intValue() == 0) {
            return refus(REFUS_ORIGINE);
        }
        TResumeCaisse caisse = caisseOuverte(user);
        em.createNativeQuery("INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant,"
                + " solde_apres, mouvement_origine_id, cle_idempotence, user_id, poste, resume_caisse_id, motif)"
                + " VALUES (?1, ?2, 'CORRECTION', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, ticketId)
                .setParameter(3, montant.intValue()).setParameter(4, sens).setParameter(5, solde)
                .setParameter(6, c.soldeApres).setParameter(7, origine).setParameter(8, cleMvt)
                .setParameter(9, user.getLgUSERID()).setParameter(10, StringUtils.left(poste, 100))
                .setParameter(11, caisse == null ? null : caisse.getLdCAISSEID())
                .setParameter(12, StringUtils.left(motif.trim(), 255)).executeUpdate();
        em.createNativeQuery("UPDATE ticket_monnaie SET solde = ?2, statut = ?3, version = version + 1,"
                + " updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?1").setParameter(1, ticketId)
                .setParameter(2, c.soldeApres).setParameter(3, c.statutApres).executeUpdate();
        em.flush();
        return resultatCorrection(cleMvt).put("rejoue", false);
    }

    /** Resultat d'une correction deja enregistree sous cette cle ; null sinon. */
    public JSONObject resultatCorrection(String cleMvt) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em
                .createNativeQuery("SELECT m.id, t.numero, m.montant, m.sens, m.solde_avant, m.solde_apres, t.statut"
                        + " FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id"
                        + " WHERE m.cle_idempotence = ?1 AND m.type = 'CORRECTION'")
                .setParameter(1, cleMvt).getResultList();
        if (l.isEmpty()) {
            return null;
        }
        Object[] r = l.get(0);
        int sens = ((Number) r[3]).intValue(), montant = ((Number) r[2]).intValue();
        return new JSONObject().put("success", true).put("mouvementId", r[0]).put("numero", r[1])
                .put("montant", montant).put("sens", sens).put("soldeAvant", ((Number) r[4]).intValue())
                .put("soldeApres", ((Number) r[5]).intValue()).put("statut", r[6])
                .put("msg", "Correction de " + (sens > 0 ? "+" : "-") + montant + " F enregistrée. Nouveau solde : "
                        + ((Number) r[5]).intValue() + " F.");
    }

    /**
     * Lot 7, D5 : rattachement d'un ticket anonyme au client designe par son numero de fiche, par un responsable (droit
     * rattacher), motif obligatoire, historique dans ticket_monnaie_rattachement. Un ticket deja rattache ne change
     * jamais de client.
     */
    public JSONObject rattacher(TUser user, String numero, String codeClient, String motif) {
        if (StringUtils.isBlank(motif)) {
            return refus(TicketMonnaieRegles.REFUS_MOTIF);
        }
        Object[] t = ticketParNumero(user, numero, true);
        if (t == null) {
            return refus(REFUS_INTROUVABLE);
        }
        if ("ANNULE".equals(t[2])) {
            return refus(TicketMonnaieRegles.REFUS_CORRECTION_ANNULE);
        }
        if (t[9] != null) {
            return refus(REFUS_RATTACHE);
        }
        @SuppressWarnings("unchecked")
        List<Object> clients = em
                .createNativeQuery(
                        "SELECT lg_CLIENT_ID FROM t_client WHERE str_CODE_INTERNE = ?1 AND str_STATUT = 'enable'")
                .setParameter(1, StringUtils.trimToEmpty(codeClient)).setMaxResults(2).getResultList();
        if (StringUtils.isBlank(codeClient) || clients.size() != 1) {
            return refus(REFUS_CLIENT);
        }
        String clientId = clients.get(0).toString();
        em.createNativeQuery("INSERT INTO ticket_monnaie_rattachement (id, ticket_id, client_avant, client_apres,"
                + " user_id, motif) VALUES (?1, ?2, NULL, ?3, ?4, ?5)").setParameter(1, UUID.randomUUID().toString())
                .setParameter(2, t[0]).setParameter(3, clientId).setParameter(4, user.getLgUSERID())
                .setParameter(5, StringUtils.left(motif.trim(), 255)).executeUpdate();
        em.createNativeQuery("UPDATE ticket_monnaie SET client_id = ?2, version = version + 1,"
                + " updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?1 AND client_id IS NULL").setParameter(1, t[0])
                .setParameter(2, clientId).executeUpdate();
        em.flush();
        return new JSONObject().put("success", true).put("numero", t[1]).put("client", codeClient.trim()).put("msg",
                "Ticket rattaché à la fiche n° " + codeClient.trim() + ".");
    }

    /**
     * Lot 7 : blocage d'un ticket conteste et deblocage (droit corriger), motif obligatoire. Bloque, le ticket n'est ni
     * utilisable ni remboursable ; le solde ne change pas. Historique dans ticket_monnaie_blocage.
     */
    public JSONObject bloquer(TUser user, String numero, boolean bloquer, String motif) {
        Object[] t = ticketParNumero(user, numero, true);
        if (t == null) {
            return refus(REFUS_INTROUVABLE);
        }
        String statut = t[2].toString();
        int solde = ((Number) t[3]).intValue();
        TicketMonnaieRegles.Changement c = TicketMonnaieRegles.bloquer(statut, solde, bloquer, motif);
        if (!c.accepte()) {
            return refus(c.refus).put("statut", statut);
        }
        em.createNativeQuery("INSERT INTO ticket_monnaie_blocage (id, ticket_id, bloque, statut_avant, statut_apres,"
                + " user_id, motif) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)").setParameter(1, UUID.randomUUID().toString())
                .setParameter(2, t[0]).setParameter(3, bloquer ? 1 : 0).setParameter(4, statut)
                .setParameter(5, c.statutApres).setParameter(6, user.getLgUSERID())
                .setParameter(7, StringUtils.left(motif.trim(), 255)).executeUpdate();
        em.createNativeQuery("UPDATE ticket_monnaie SET statut = ?2, version = version + 1,"
                + " updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?1").setParameter(1, t[0])
                .setParameter(2, c.statutApres).executeUpdate();
        em.flush();
        return new JSONObject().put("success", true).put("numero", t[1]).put("statut", c.statutApres).put("msg",
                bloquer ? "Ticket bloqué : ni utilisable ni remboursable." : "Ticket débloqué.");
    }

    /** Resultat d'un remboursement deja enregistre sous cette cle (reponse perdue, demande rejouee) ; null sinon. */
    public JSONObject resultatRemboursement(String cleMvt) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em
                .createNativeQuery("SELECT m.id, t.numero, m.montant, m.solde_avant, m.solde_apres,"
                        + " t.statut, m.mvt_caisse_id, m.approbateur_id, t.montant_initial"
                        + " FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id"
                        + " WHERE m.cle_idempotence = ?1 AND m.type = 'REMBOURSEMENT'")
                .setParameter(1, cleMvt).getResultList();
        if (l.isEmpty()) {
            return null;
        }
        Object[] r = l.get(0);
        return new JSONObject().put("success", true).put("mouvementId", r[0]).put("numero", r[1])
                .put("montant", ((Number) r[2]).intValue()).put("soldeAvant", ((Number) r[3]).intValue())
                .put("soldeApres", ((Number) r[4]).intValue()).put("statut", r[5]).put("mvtCaisseId", r[6])
                .put("approuve", r[7] != null).put("initial", ((Number) r[8]).intValue());
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    /** id, numero, statut, solde, initial, date, vente, du, remis, client du ticket de cet emplacement ; null sinon. */
    private Object[] ticketParNumero(TUser user, String numero, boolean verrou) {
        if (StringUtils.isBlank(numero) || numero.trim().length() > 20) {
            return null;
        }
        @SuppressWarnings("unchecked")
        List<Object[]> l = em
                .createNativeQuery("SELECT t.id, t.numero, t.statut, t.solde, t.montant_initial,"
                        + " DATE_FORMAT(t.created_at, '%d/%m/%Y %H:%i'), t.vente_origine_id, t.montant_du,"
                        + " t.montant_remis, t.client_id FROM ticket_monnaie t"
                        + " WHERE t.numero = ?1 AND t.emplacement_id = ?2" + (verrou ? " FOR UPDATE" : ""))
                .setParameter(1, numero.trim().toUpperCase())
                .setParameter(2, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).getResultList();
        if (l.isEmpty()) {
            return null;
        }
        // verrou sur le ticket seul : la vente d'origine est lue a part, par sa cle, sans verrou
        Object[] t = l.get(0);
        t[6] = TicketMonnaieLectures.une(em, TicketMonnaieLectures.REF_VENTE, t[6]);
        return t;
    }

    private static JSONObject ticketJson(Object[] t) {
        return new JSONObject().put("id", t[0]).put("numero", t[1]).put("statut", t[2])
                .put("solde", ((Number) t[3]).intValue()).put("initial", ((Number) t[4]).intValue()).put("le", t[5])
                .put("vente", t[6] == null ? "" : t[6]).put("monnaieDue", ((Number) t[7]).intValue())
                .put("monnaieRemise", ((Number) t[8]).intValue());
    }

    /** Numero lisible et scannable : TM + aaMMjj + rang du jour sur 4 chiffres, attribue sous verrou. */
    private String numero() {
        String prefixe = "TM" + LocalDate.now().format(DateTimeFormatter.ofPattern("yyMMdd"));
        Object max = em.createNativeQuery("SELECT MAX(numero) FROM ticket_monnaie WHERE numero LIKE ?1 FOR UPDATE")
                .setParameter(1, prefixe + "%").getSingleResult();
        int rang = max == null ? 1 : Integer.parseInt(max.toString().substring(prefixe.length())) + 1;
        return prefixe + String.format("%04d", rang);
    }

    private int cumulSession(String resumeCaisseId) {
        Object s = em
                .createNativeQuery("SELECT COALESCE(SUM(montant_initial), 0) FROM ticket_monnaie"
                        + " WHERE resume_caisse_id = ?1 AND statut <> 'ANNULE'")
                .setParameter(1, resumeCaisseId).getSingleResult();
        return ((Number) s).intValue();
    }

    private TResumeCaisse caisseOuverte(TUser user) {
        List<TResumeCaisse> l = em
                .createQuery("SELECT t FROM TResumeCaisse t WHERE t.lgUSERID.lgUSERID = ?1 AND t.strSTATUT = ?2",
                        TResumeCaisse.class)
                .setParameter(1, user.getLgUSERID()).setParameter(2, util.Constant.STATUT_IS_USING).setMaxResults(1)
                .getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /** Plan du 04/12, point 3 : nom de l'officine, en tete des editions A4. */
    public String nomOfficine() {
        List<?> r = em.createNativeQuery("SELECT str_NOM_COMPLET FROM t_officine LIMIT 1").getResultList();
        return r.isEmpty() || r.get(0) == null ? "" : String.valueOf(r.get(0));
    }

    /** Lecture stricte : null si la cle n'existe pas. */
    String parametre(String cle) {
        List<?> l = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1").setParameter(1, cle)
                .getResultList();
        return l.isEmpty() || l.get(0) == null ? null : l.get(0).toString();
    }
}
