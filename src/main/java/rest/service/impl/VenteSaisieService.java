package rest.service.impl;

import java.math.BigInteger;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.ConcurrencyManagement;
import javax.ejb.ConcurrencyManagementType;
import javax.ejb.EJB;
import javax.ejb.Lock;
import javax.ejb.LockType;
import javax.ejb.Singleton;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import util.vente.ControleChaine;
import util.vente.EmpreinteJournal;
import util.vente.NettoyageJournal;
import util.vente.EtatsSaisieVente;
import util.vente.EtatsSaisieVente.Droit;
import util.vente.EtatsSaisieVente.Etat;
import util.vente.EtatsSaisieVente.Geste;

/**
 * Ventes en saisie (cahier des charges du 24/11, point 2) : état de chaque vente (en cours, en attente, interrompue,
 * abandonnée, clôturée), droits vérifiés au serveur, et journal de preuve chaîné.
 * <p>
 * Chaque geste passe par {@link EtatsSaisieVente#decider} ; l'état et la ligne du journal sont écrits dans la même
 * transaction, une seule à la fois (verrou d'écriture du singleton) : la chaîne d'empreintes ne peut pas fourcher. Un
 * refus est journalisé lui aussi (qui, quoi, quand, pourquoi) : c'est la preuve que la caissière demande quand elle
 * accuse l'application.
 * <p>
 * Une vente dont l'état n'est pas encore renseigné (créée par un autre chemin, ou avant la mise à jour) garde le
 * comportement d'avant : rien ne la bloque, rien ne la cache.
 */
@Singleton
@ConcurrencyManagement(ConcurrencyManagementType.CONTAINER)
@Lock(LockType.WRITE)
@TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
public class VenteSaisieService {

    private static final Logger LOG = Logger.getLogger(VenteSaisieService.class.getName());

    /** Une saisie sans signal de son écran depuis ce délai est interrompue. */
    public static final int SIGNAL_PERDU_SECONDES = 120;

    public static final String DEBUT_SAISIE = "DEBUT_SAISIE";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @EJB
    private HorlogeVeille horloge;

    /** Qui fait le geste. */
    public static final class Acteur {
        public final String utilisateurId;
        public final String poste;
        /**
         * Qui tient la vente : session HTTP, suivie de « # » et de l'identifiant de l'onglet quand l'écran l'envoie
         * (plan du 08/12, point 9 : deux onglets du même navigateur partagent la session HTTP).
         */
        public final String session;
        /** session HTTP seule */
        public final String sessionHttp;
        /** identifiant de l'onglet ; null pour un appel qui ne l'envoie pas (ancien écran) */
        public final String onglet;
        public final Set<Droit> droits;

        public Acteur(String utilisateurId, String poste, String session, Set<Droit> droits) {
            this(utilisateurId, poste, session, null, droits);
        }

        public Acteur(String utilisateurId, String poste, String sessionHttp, String onglet, Set<Droit> droits) {
            this.utilisateurId = utilisateurId;
            this.poste = poste;
            this.sessionHttp = sessionHttp;
            this.onglet = sessionHttp == null ? null : onglet;
            String t = sessionHttp == null ? null
                    : (this.onglet == null ? sessionHttp : sessionHttp + "#" + this.onglet);
            /* colonne saisie_session : 64 caractères ; l'onglet (16 au plus) est gardé en entier */
            this.session = t == null || t.length() <= 64 ? t : this.onglet == null ? t.substring(0, 64)
                    : sessionHttp.substring(0, 64 - this.onglet.length() - 1) + "#" + this.onglet;
            this.droits = droits == null ? EnumSet.noneOf(Droit.class) : droits;
        }

        static Acteur systeme() {
            return new Acteur(null, "SERVEUR", null, null);
        }
    }

    /** Réponse d'un geste. */
    public static final class Reponse {
        public final boolean admis;
        public final String etat;
        public final String motif;
        /** la vente n'a pas d'état (ancienne vente) : le comportement d'avant s'applique */
        public final boolean libre;

        Reponse(boolean admis, Etat etat, String motif, boolean libre) {
            this.admis = admis;
            this.etat = etat == null ? null : etat.name();
            this.motif = motif;
            this.libre = libre;
        }
    }

    /** Vente lue sous verrou. */
    private static final class Vente {
        String id, statut, auteur, poste, session, numero;
        Etat etat;
        boolean depot, memeJour;
        Integer nbLignes, montant;
    }

    private LocalDateTime maintenant() {
        try {
            return horloge.maintenantReel();
        } catch (RuntimeException e) {
            return LocalDateTime.now();
        }
    }

    /** Fin de la garde de nuit (paramètre VENTE_FIN_GARDE, relu au plus une fois par minute). */
    private java.time.LocalTime finGarde() {
        return util.vente.JourVente.fin(() -> {
            dal.TParameters p = em.find(dal.TParameters.class, util.vente.JourVente.CLE);
            return p == null ? null : p.getStrVALUE();
        });
    }

    private static Integer entier(Object o) {
        return o instanceof Number ? ((Number) o).intValue() : null;
    }

    private Vente lire(String venteId) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em
                .createNativeQuery("SELECT p.etat_saisie, p.str_STATUT, p.lg_USER_ID, p.saisie_poste,"
                        + " p.saisie_session, p.str_REF, p.lg_NATURE_VENTE_ID, p.dt_UPDATED >= ?2, p.int_PRICE,"
                        + " (SELECT COUNT(*) FROM t_preenregistrement_detail d"
                        + "   WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)"
                        + " FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = ?1 FOR UPDATE")
                /* garde de nuit (01/12) : « jour même » = jour de vente, la veille jusqu'à la fin de garde */
                .setParameter(1, venteId)
                .setParameter(2, Timestamp.valueOf(util.vente.JourVente.debut(maintenant(), finGarde())))
                .getResultList();
        if (l.isEmpty()) {
            return null;
        }
        Object[] r = l.get(0);
        Vente v = new Vente();
        v.id = venteId;
        v.etat = EtatsSaisieVente.lire(r[0] == null ? null : String.valueOf(r[0]));
        v.statut = r[1] == null ? "" : String.valueOf(r[1]);
        v.auteur = r[2] == null ? null : String.valueOf(r[2]);
        v.poste = r[3] == null ? null : String.valueOf(r[3]);
        v.session = r[4] == null ? null : String.valueOf(r[4]);
        v.numero = r[5] == null ? null : String.valueOf(r[5]);
        v.depot = "3".equals(r[6] == null ? null : String.valueOf(r[6]));
        v.memeJour = r[7] != null && ((Number) r[7]).intValue() == 1;
        v.montant = entier(r[8]);
        v.nbLignes = entier(r[9]);
        if (util.Constant.STATUT_IS_CLOSED.equals(v.statut)) {
            v.etat = Etat.CLOTUREE;
        }
        return v;
    }

    private void ecrireEtat(String venteId, Etat etat, String poste, String session, LocalDateTime signal,
            String interruption) {
        em.createNativeQuery("UPDATE t_preenregistrement SET etat_saisie = ?2, saisie_poste = ?3,"
                + " saisie_session = ?4, saisie_signal = ?5, saisie_interruption = ?6"
                + " WHERE lg_PREENREGISTREMENT_ID = ?1").setParameter(1, venteId).setParameter(2, etat.name())
                .setParameter(3, poste).setParameter(4, session)
                .setParameter(5, signal == null ? null : Timestamp.valueOf(signal)).setParameter(6, interruption)
                .executeUpdate();
    }

    /** Ajoute une ligne au journal, chaînée derrière la dernière. Appelé sous le verrou d'écriture. */
    private void journaliser(Vente v, String geste, Etat avant, Etat apres, boolean admis, String motif, String cause,
            Acteur a) {
        @SuppressWarnings("unchecked")
        List<Object> derniere = em
                .createNativeQuery("SELECT empreinte FROM vente_journal_saisie ORDER BY id DESC LIMIT 1 FOR UPDATE")
                .getResultList();
        String precedente = derniere.isEmpty() ? EmpreinteJournal.ORIGINE : String.valueOf(derniere.get(0));
        EmpreinteJournal.Ligne l = new EmpreinteJournal.Ligne(0, maintenant(), v.id, v.numero, v.depot, geste,
                avant == null ? null : avant.name(), apres == null ? null : apres.name(), admis,
                motif == null ? null : (motif.length() > 255 ? motif.substring(0, 255) : motif), cause, a.utilisateurId,
                a.poste, v.nbLignes, v.montant, null, null).scellee(precedente);
        em.createNativeQuery("INSERT INTO vente_journal_saisie (cree_le, vente_id, numero, depot, geste, etat_avant,"
                + " etat_apres, admis, motif, cause, utilisateur_id, poste, nb_lignes, montant,"
                + " empreinte_precedente, empreinte) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16)")
                .setParameter(1, Timestamp.valueOf(l.creeLe)).setParameter(2, l.venteId).setParameter(3, l.numero)
                .setParameter(4, l.depot ? 1 : 0).setParameter(5, l.geste).setParameter(6, l.etatAvant)
                .setParameter(7, l.etatApres).setParameter(8, l.admis ? 1 : 0).setParameter(9, l.motif)
                .setParameter(10, l.cause).setParameter(11, l.utilisateurId).setParameter(12, l.poste)
                .setParameter(13, l.nbLignes).setParameter(14, l.montant).setParameter(15, l.empreintePrecedente)
                .setParameter(16, l.empreinte).executeUpdate();
    }

    private Reponse appliquer(Vente v, Geste g, Acteur a, boolean tenue, String cause) {
        EtatsSaisieVente.Contexte c = new EtatsSaisieVente.Contexte(a.droits,
                a.utilisateurId != null && a.utilisateurId.equals(v.auteur), v.memeJour, tenue, g.systeme);
        EtatsSaisieVente.Decision d = EtatsSaisieVente.decider(v.etat, g, c);
        if (!d.admis) {
            journaliser(v, g.name(), v.etat, v.etat, false, d.motif, cause, a);
            return new Reponse(false, v.etat, d.motif, false);
        }
        LocalDateTime t = maintenant();
        switch (d.etat) {
        case EN_COURS:
            ecrireEtat(v.id, Etat.EN_COURS, a.poste, a.session, t, null);
            break;
        case INTERROMPUE:
            ecrireEtat(v.id, Etat.INTERROMPUE, v.poste, v.session, null, cause);
            break;
        case EN_ATTENTE:
            if (g == Geste.RETOUR_EN_ATTENTE) {
                /*
                 * retour du 01/12 : poste et session gardés, pour que le poste qui la tenait la retrouve à son retour
                 * de signal ; verrou de rappel levé, pour qu'un autre poste la rappelle tout de suite
                 */
                ecrireEtat(v.id, Etat.EN_ATTENTE, v.poste, v.session, null, cause);
                em.createNativeQuery("UPDATE t_preenregistrement SET str_RAPPEL_PAR = NULL, dt_RAPPEL_LE = NULL"
                        + " WHERE lg_PREENREGISTREMENT_ID = ?1").setParameter(1, v.id).executeUpdate();
                break;
            }
            ecrireEtat(v.id, d.etat, null, null, null, null);
            break;
        default:
            ecrireEtat(v.id, d.etat, null, null, null, null);
        }
        journaliser(v, g.name(), v.etat, d.etat, true, null, cause, a);
        return new Reponse(true, d.etat, null, false);
    }

    private static boolean tenue(Vente v, Acteur a) {
        return tenue(v.session, a);
    }

    /**
     * La vente tenue par {@code tenant} (colonne saisie_session) l'est-elle par cet acteur ? Même session et même
     * onglet. Compatibilité : un appel sans identifiant d'onglet (ancien écran) ou une vente tenue avant la mise à jour
     * (sans onglet) se comparent sur la seule session HTTP, comme avant.
     */
    public static boolean tenue(String tenant, Acteur a) {
        if (tenant == null || a == null || a.session == null) {
            return false;
        }
        if (tenant.equals(a.session)) {
            return true;
        }
        int i = tenant.indexOf('#');
        String http = i < 0 ? tenant : tenant.substring(0, i);
        // contre-verification Codex (1) : une valeur a la longueur de la colonne a pu etre tronquee ; sa session se
        // compare alors sur la partie gardee.
        boolean memeHttp = http.equals(a.sessionHttp) || (tenant.length() == 64 && a.sessionHttp != null
                && a.sessionHttp.length() > http.length() && a.sessionHttp.startsWith(http));
        return (a.onglet == null || i < 0) && memeHttp;
    }

    /** Message de l'écran qui ne tient plus la vente (plan du 08/12, point 9). */
    static String messageTenueAilleurs(String poste) {
        return "Cette vente a été reprise sur un autre poste ou un autre onglet"
                + (poste == null || poste.isEmpty() ? "" : " (" + poste + ")")
                + " : elle ne peut plus être modifiée ici.";
    }

    /**
     * Plan du 08/12, point 9 : garde des écritures d'une vente (ajout, modification, retrait de ligne, clôture). Motif
     * du refus quand la vente est en cours de saisie et tenue par un autre poste ou un autre onglet ; null sinon (vente
     * sans état, en attente, interrompue, tenue par cet écran : comportement d'avant). Lecture seule, sans verrou : la
     * garde de clôture reste la protection absolue contre la double validation.
     */
    @Lock(LockType.READ)
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public String tenueAilleurs(String venteId, Acteur a) {
        if (venteId == null || venteId.isEmpty() || a == null) {
            return null;
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> l = em
                    .createNativeQuery("SELECT etat_saisie, saisie_session, saisie_poste"
                            + " FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = ?1")
                    .setParameter(1, venteId).getResultList();
            if (l.isEmpty()) {
                return null;
            }
            Object[] r = l.get(0);
            if (!Etat.EN_COURS.name().equals(r[0]) || r[1] == null || tenue(String.valueOf(r[1]), a)) {
                return null;
            }
            return messageTenueAilleurs(r[2] == null ? null : String.valueOf(r[2]));
        } catch (RuntimeException e) {
            /* garde de confort : une lecture en échec ne bloque pas la saisie */
            LOG.log(Level.WARNING, "tenueAilleurs", e);
            return null;
        }
    }

    /** Vente d'une ligne (routes qui ne reçoivent que l'identifiant de la ligne). */
    @Lock(LockType.READ)
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public String venteDeLaLigne(String ligneId) {
        if (ligneId == null || ligneId.isEmpty()) {
            return null;
        }
        @SuppressWarnings("unchecked")
        List<Object> l = em.createNativeQuery("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement_detail"
                + " WHERE lg_PREENREGISTREMENT_DETAIL_ID = ?1").setParameter(1, ligneId).getResultList();
        return l.isEmpty() || l.get(0) == null ? null : String.valueOf(l.get(0));
    }

    /**
     * Contre-verification Codex du point 9 (3) : empreinte de la tenue (session et onglet), donnee a l'ecran a la place
     * de la session elle-meme. Une vente sans tenue a l'empreinte de la chaine vide.
     */
    public static String empreinte(String session) {
        try {
            byte[] h = java.security.MessageDigest.getInstance("SHA-256")
                    .digest((session == null ? "" : session).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < 8; i++) {
                b.append(String.format("%02x", h[i]));
            }
            return b.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Empreinte de la tenue actuelle d'une vente (refus de rappel avec « Reprendre ici »). */
    @Lock(LockType.READ)
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public String empreinteTenue(String venteId) {
        @SuppressWarnings("unchecked")
        List<Object> l = em
                .createNativeQuery(
                        "SELECT saisie_session FROM t_preenregistrement" + " WHERE lg_PREENREGISTREMENT_ID = ?1")
                .setParameter(1, venteId).getResultList();
        return empreinte(l.isEmpty() || l.get(0) == null ? null : String.valueOf(l.get(0)));
    }

    /** Contre-verification Codex du point 9 : vente d'un kit de vente (garde des routes de kit). */
    @Lock(LockType.READ)
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public String venteDuKit(String kitVenteId) {
        if (kitVenteId == null || kitVenteId.isEmpty()) {
            return null;
        }
        @SuppressWarnings("unchecked")
        List<Object> l = em.createNativeQuery("SELECT lg_PREENREGISTREMENT_ID FROM kit_vente WHERE id = ?1")
                .setParameter(1, kitVenteId).getResultList();
        return l.isEmpty() || l.get(0) == null ? null : String.valueOf(l.get(0));
    }

    /**
     * Plan du 08/12, point 9 : « Reprendre ici » une vente en cours de saisie sur un autre poste ou un autre onglet,
     * avec le droit, le jour même. La vente reste en cours, tenue désormais par cet écran ; le verrou de rappel
     * historique passe à cet utilisateur. Le geste est au journal, avec le poste qui la tenait.
     */
    public Reponse reprendreIci(String venteId, Acteur a, String tenueVue) {
        Vente v = lire(venteId);
        if (v == null) {
            return introuvable();
        }
        /*
         * Contre-verification Codex du point 9 (3) : l'ecran dit quel titulaire il a vu. Si la vente a change de mains
         * depuis (autre reprise), rien n'est fait : deux ecrans ne recoivent jamais tous deux un succes.
         */
        if (v.etat == Etat.EN_COURS && (tenueVue == null || !tenueVue.equals(empreinte(v.session)))) {
            String motif = "Cette vente a changé de poste ou d'onglet depuis l'affichage : rien n'est fait."
                    + " Rechargez la liste puis recommencez.";
            journaliser(v, Geste.REPRENDRE_ICI.name(), v.etat, v.etat, false, motif, null, a);
            return new Reponse(false, v.etat, motif, false);
        }
        String avant = v.poste == null ? null : ("AVANT " + v.poste);
        Reponse r = appliquer(v, Geste.REPRENDRE_ICI, a, tenue(v, a),
                avant == null ? null : (avant.length() > 60 ? avant.substring(0, 60) : avant));
        if (r.admis) {
            dal.TUser u = a.utilisateurId == null ? null : em.find(dal.TUser.class, a.utilisateurId);
            String nom = u == null ? null
                    : (String.valueOf(u.getStrFIRSTNAME()) + " " + String.valueOf(u.getStrLASTNAME())).trim();
            em.createNativeQuery("UPDATE t_preenregistrement SET str_RAPPEL_PAR = ?2, dt_RAPPEL_LE = ?3"
                    + " WHERE lg_PREENREGISTREMENT_ID = ?1").setParameter(1, v.id).setParameter(2, nom)
                    .setParameter(3, Timestamp.valueOf(maintenant())).executeUpdate();
        }
        return r;
    }

    private static Reponse introuvable() {
        return new Reponse(false, null, "Vente introuvable.", false);
    }

    /**
     * Signal de l'écran qui tient la vente (toutes les 30 s). Vente sans état : la saisie commence ici. Saisie
     * interrompue, même poste et même session : le signal est retrouvé.
     */
    public Reponse signal(String venteId, Acteur a) {
        Vente v = lire(venteId);
        if (v == null) {
            return introuvable();
        }
        if (v.etat == null) {
            if (!util.Constant.STATUT_IS_PROGRESS.equals(v.statut) && !util.Constant.STATUT_PENDING.equals(v.statut)) {
                return new Reponse(false, null, null, true);
            }
            ecrireEtat(v.id, Etat.EN_COURS, a.poste, a.session, maintenant(), null);
            journaliser(v, DEBUT_SAISIE, null, Etat.EN_COURS, true, null, null, a);
            return new Reponse(true, Etat.EN_COURS, null, false);
        }
        if (v.etat == Etat.EN_COURS) {
            if (!tenue(v, a)) {
                return new Reponse(false, v.etat, messageTenueAilleurs(v.poste), false);
            }
            em.createNativeQuery("UPDATE t_preenregistrement SET saisie_signal = ?2 WHERE lg_PREENREGISTREMENT_ID = ?1")
                    .setParameter(1, v.id).setParameter(2, Timestamp.valueOf(maintenant())).executeUpdate();
            return new Reponse(true, v.etat, null, false);
        }
        if ((v.etat == Etat.INTERROMPUE || v.etat == Etat.EN_ATTENTE) && tenue(v, a)) {
            /* EN_ATTENTE tenue par cette session : retournée en attente par une coupure (retour du 01/12) */
            return appliquer(v, Geste.SIGNAL_RETROUVE, a, true, null);
        }
        return new Reponse(false, v.etat,
                "Cette vente n'est plus en cours de saisie sur ce poste (" + v.etat.libelle.toLowerCase() + ").",
                false);
    }

    /** Mise en attente demandée par l'écran qui tient la vente. */
    public Reponse mettreEnAttente(String venteId, Acteur a) {
        Vente v = lire(venteId);
        if (v == null) {
            return introuvable();
        }
        if (v.etat == null && v.statut.equals(util.Constant.STATUT_IS_PROGRESS)) {
            /* l'écran n'a pas encore envoyé son premier signal : c'est lui qui tient la vente */
            v.etat = Etat.EN_COURS;
            return appliquer(v, Geste.METTRE_EN_ATTENTE, a, true, null);
        }
        Reponse r = appliquer(v, Geste.METTRE_EN_ATTENTE, a, tenue(v, a), null);
        if (r.admis) {
            em.createNativeQuery("UPDATE t_preenregistrement SET str_RAPPEL_PAR = NULL, dt_RAPPEL_LE = NULL"
                    + " WHERE lg_PREENREGISTREMENT_ID = ?1").setParameter(1, v.id).executeUpdate();
        }
        return r;
    }

    /**
     * Rappel depuis « Ventes en attente ». Une vente sans état (d'avant la mise à jour, ou d'un autre chemin) se
     * rappelle comme avant, droit vérifié. Une vente en cours de saisie ou interrompue ne se rappelle jamais d'ici.
     */
    public Reponse reprendreAttente(String venteId, Acteur a) {
        Vente v = lire(venteId);
        if (v == null) {
            return introuvable();
        }
        if (v.etat == null) {
            if (!a.droits.contains(Droit.REPRENDRE_ATTENTE)) {
                String m = "Droit manquant : " + Droit.REPRENDRE_ATTENTE.libelle + ".";
                journaliser(v, Geste.REPRENDRE_ATTENTE.name(), null, null, false, m, null, a);
                return new Reponse(false, null, m, false);
            }
            v.etat = Etat.EN_ATTENTE;
        }
        return appliquer(v, Geste.REPRENDRE_ATTENTE, a, tenue(v, a), null);
    }

    /** « Reprendre la vente interrompue » : jour même ; l'auteur, ou le droit de reprendre celle d'un autre. */
    public Reponse reprendreInterrompue(String venteId, Acteur a) {
        Vente v = lire(venteId);
        if (v == null) {
            return introuvable();
        }
        return appliquer(v, Geste.REPRENDRE_INTERROMPUE, a, tenue(v, a), null);
    }

    /**
     * Retour du 25/11 : décompte de 30 s du bandeau « Saisie interrompue » arrivé à zéro sans reprise. L'auteur seul,
     * le jour même ; la vente est abandonnée, puis retirée par le chemin habituel (lignes gardées dans « Produits
     * retirés et ventes abandonnées »). L'écran d'administration ne passe jamais par ici.
     */
    public Reponse abandonnerInterrompue(String venteId, Acteur a) {
        Vente v = lire(venteId);
        if (v == null) {
            return introuvable();
        }
        return appliquer(v, Geste.ABANDONNER_INTERROMPUE, a, tenue(v, a), "DECOMPTE");
    }

    /**
     * Retour, choix « Supprimer la vente » : la vente est abandonnée. Le service des ventes la retire ensuite par le
     * chemin habituel, qui garde ses lignes dans « Produits retirés et ventes abandonnées ».
     */
    public Reponse retourSupprimer(String venteId, Acteur a) {
        Vente v = lire(venteId);
        if (v == null) {
            return introuvable();
        }
        if (v.etat == null && util.Constant.STATUT_IS_PROGRESS.equals(v.statut)) {
            v.etat = Etat.EN_COURS;
            return appliquer(v, Geste.RETOUR_SUPPRIMER, a, true, null);
        }
        return appliquer(v, Geste.RETOUR_SUPPRIMER, a, tenue(v, a), null);
    }

    /**
     * Retour du 01/12 : écran de vente vide (produit ajouté puis supprimé) quitté par « Retour » ou par le menu : rien
     * à mettre en attente, la vente sans produit est abandonnée sans question, comme par « Abandonner » (mêmes règles,
     * geste tracé). Refusé si la vente a encore un produit en base (grille pas encore chargée, autre onglet).
     */
    public Reponse retirerVide(String venteId, Acteur a) {
        Number lignes = (Number) em
                .createNativeQuery("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = ?1")
                .setParameter(1, venteId).getSingleResult();
        if (lignes != null && lignes.longValue() > 0) {
            return new Reponse(false, null, "La vente contient des produits.", false);
        }
        return retourSupprimer(venteId, a);
    }

    /** Suppression depuis la liste « Ventes en attente » : tracée comme un abandon. */
    public Reponse supprimerAttente(String venteId, Acteur a) {
        Vente v = lire(venteId);
        if (v == null) {
            return introuvable();
        }
        if (!util.Constant.STATUT_IS_PROGRESS.equals(v.statut) && !util.Constant.STATUT_PENDING.equals(v.statut)) {
            /* devis, vente clôturée : hors du périmètre des ventes en saisie, comportement d'avant */
            return new Reponse(true, v.etat, null, true);
        }
        if (v.etat == Etat.EN_COURS || v.etat == Etat.CLOTUREE) {
            String m = v.etat == Etat.EN_COURS
                    ? "Cette vente est en cours de saisie sur un poste : elle ne peut pas être supprimée."
                    : "Cette vente est déjà clôturée.";
            journaliser(v, "SUPPRIMER_ATTENTE", v.etat, v.etat, false, m, null, a);
            return new Reponse(false, v.etat, m, false);
        }
        if (v.etat == Etat.ABANDONNEE) {
            /* abandon déjà journalisé (Retour, choix « Supprimer la vente ») : la suppression suit */
            return new Reponse(true, Etat.ABANDONNEE, null, false);
        }
        ecrireEtat(v.id, Etat.ABANDONNEE, null, null, null, null);
        journaliser(v, "SUPPRIMER_ATTENTE", v.etat, Etat.ABANDONNEE, true, null, null, a);
        return new Reponse(true, Etat.ABANDONNEE, null, false);
    }

    /**
     * Interruption signalée par l'écran lui-même (fermeture du navigateur, changement de menu, déconnexion) : seule la
     * session qui tient la vente peut la signaler.
     */
    public Reponse interrompre(String venteId, Acteur a, String cause) {
        Vente v = lire(venteId);
        if (v == null) {
            return introuvable();
        }
        if (v.etat != Etat.EN_COURS || !tenue(v, a)) {
            return new Reponse(false, v.etat, null, v.etat == null);
        }
        return couper(v, a, cause);
    }

    /**
     * Retour du 01/12 : la vente a été reprise de la file (prévente scannée, vente en attente rappelée) ; un rappel
     * admis est au journal de la vente. Lu avant chaque coupure.
     */
    private boolean repriseDeLaFile(String venteId) {
        Object n = em
                .createNativeQuery("SELECT COUNT(*) FROM vente_journal_saisie WHERE vente_id = ?1 AND admis = 1"
                        + " AND geste = ?2")
                .setParameter(1, venteId).setParameter(2, Geste.REPRENDRE_ATTENTE.name()).getSingleResult();
        return n instanceof Number && ((Number) n).longValue() > 0;
    }

    /**
     * Saisie coupée (écran quitté, poste éteint, réseau coupé) : une vente reprise de la file retourne en attente, elle
     * n'est jamais abandonnée et se rappelle par son numéro d'un autre poste ; les autres sont interrompues, comme
     * avant.
     */
    private Reponse couper(Vente v, Acteur a, String cause) {
        Geste g = repriseDeLaFile(v.id) ? Geste.RETOUR_EN_ATTENTE : Geste.INTERROMPRE;
        return appliquer(v, g, a, true, cause);
    }

    /** Ventes de la veille abandonnées par le traitement de nuit : tracées avant leur retrait. */
    public void expirer(String venteId) {
        try {
            Vente v = lire(venteId);
            if (v == null || v.etat == Etat.CLOTUREE || v.etat == Etat.ABANDONNEE) {
                return;
            }
            if (v.etat == null) {
                v.etat = Etat.EN_ATTENTE;
            }
            v.memeJour = false;
            appliquer(v, Geste.EXPIRER, Acteur.systeme(), false, "CHANGEMENT_DE_JOUR");
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "expiration de la vente " + venteId, e);
        }
    }

    /** Chaque minute : saisies sans signal depuis 2 minutes (poste éteint, réseau coupé) marquées interrompues. */
    /* battement porte par job.MinuteurVeilleVentesSaisie (09/12) : ce service garde ses transactions du conteneur */
    public void veiller() {
        try {
            LocalDateTime limite = maintenant().minusSeconds(SIGNAL_PERDU_SECONDES);
            @SuppressWarnings("unchecked")
            List<Object> ids = em
                    .createNativeQuery("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement"
                            + " WHERE etat_saisie = 'EN_COURS' AND (saisie_signal IS NULL OR saisie_signal < ?1)"
                            + " AND str_STATUT IN ('is_Process', 'pending')")
                    .setParameter(1, Timestamp.valueOf(limite)).getResultList();
            for (Object id : ids) {
                Vente v = lire(String.valueOf(id));
                if (v != null && v.etat == Etat.EN_COURS) {
                    couper(v, Acteur.systeme(), "SIGNAL_PERDU");
                }
            }
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "veille des ventes en saisie", e);
        }
    }

    /*
     * Lenteur du 29/11 : l'ouverture du journal relisait toute la chaîne (environ 200 000 lignes par an) et bloquait
     * pendant ce temps les gestes des caisses (verrou d'écriture du service). Elle ne vérifie plus que le point de
     * contrôle, les lignes écrites depuis et celles de la période affichée (util.vente.ControleChaine) ; le contrôle
     * complet relit tout, sur demande.
     */
    private static final String COLONNES_JOURNAL = "SELECT id, cree_le, vente_id, numero, depot, geste, etat_avant,"
            + " etat_apres, admis, motif, cause, utilisateur_id, poste, nb_lignes, montant, empreinte_precedente,"
            + " empreinte FROM vente_journal_saisie";

    private final Base source = new Base();

    /** Le journal en base, pour le contrôle de la chaîne et pour le nettoyage de nuit. */
    private final class Base implements NettoyageJournal.Source {
        /**
         * Lignes à retirer : pas avant cette heure (repère du dernier nettoyage), et toujours avant le jour courant.
         */
        LocalDateTime borne = LocalDateTime.of(2000, 1, 1, 0, 0);
        LocalDateTime jour = LocalDateTime.of(2000, 1, 1, 0, 0);
        final List<Long> aRetirer = new ArrayList<>();

        @Override
        public EmpreinteJournal.Ligne precedente(long id) {
            return premiere(em.createNativeQuery(COLONNES_JOURNAL + " WHERE id < ?1 ORDER BY id DESC LIMIT 1")
                    .setParameter(1, id).getResultList());
        }

        @Override
        public List<EmpreinteJournal.Ligne> suivantes(long apres, long jusqua, int max) {
            @SuppressWarnings("unchecked")
            List<Object[]> l = em
                    .createNativeQuery(COLONNES_JOURNAL + " WHERE id > ?1 AND id <= ?2 ORDER BY id LIMIT " + max)
                    .setParameter(1, apres).setParameter(2, jusqua).getResultList();
            List<EmpreinteJournal.Ligne> r = new ArrayList<>(l.size());
            for (Object[] x : l) {
                r.add(VenteSaisieService.ligne(x));
            }
            return r;
        }

        @Override
        public EmpreinteJournal.Ligne ligne(long id) {
            return premiere(
                    em.createNativeQuery(COLONNES_JOURNAL + " WHERE id = ?1").setParameter(1, id).getResultList());
        }

        @Override
        public ControleChaine.Point lirePoint() {
            @SuppressWarnings("unchecked")
            List<Object[]> l = em
                    .createNativeQuery("SELECT dernier_id, empreinte, lignes, complet_le"
                            + " FROM vente_journal_controle WHERE cle = ?1")
                    .setParameter(1, ControleChaine.CLE).getResultList();
            if (l.isEmpty()) {
                return null;
            }
            Object[] r = l.get(0);
            return new ControleChaine.Point(((Number) r[0]).longValue(), s(r[1]), ((Number) r[2]).longValue(),
                    heure(r[3]));
        }

        @Override
        public void ecrirePoint(ControleChaine.Point p, boolean remplacer) {
            Timestamp le = p.completLe == null ? null : Timestamp.valueOf(p.completLe.withNano(0));
            if (remplacer) {
                em.createNativeQuery("INSERT INTO vente_journal_controle (cle, dernier_id, empreinte, lignes,"
                        + " complet_le, maj_le) VALUES (?1, ?2, ?3, ?4, ?5, NOW()) ON DUPLICATE KEY UPDATE"
                        + " dernier_id = VALUES(dernier_id), empreinte = VALUES(empreinte), lignes = VALUES(lignes),"
                        + " complet_le = VALUES(complet_le), maj_le = NOW()").setParameter(1, ControleChaine.CLE)
                        .setParameter(2, p.dernierId).setParameter(3, p.empreinte).setParameter(4, p.lignes)
                        .setParameter(5, le).executeUpdate();
            } else {
                /* n'avance que : jamais recréé ici (un contrôle complet qui a trouvé une rupture l'a effacé) */
                em.createNativeQuery("UPDATE vente_journal_controle SET dernier_id = ?2, empreinte = ?3,"
                        + " lignes = ?4, maj_le = NOW() WHERE cle = ?1 AND dernier_id < ?2")
                        .setParameter(1, ControleChaine.CLE).setParameter(2, p.dernierId).setParameter(3, p.empreinte)
                        .setParameter(4, p.lignes).executeUpdate();
            }
        }

        @Override
        public void effacerPoint() {
            em.createNativeQuery("DELETE FROM vente_journal_controle WHERE cle = ?1")
                    .setParameter(1, ControleChaine.CLE).executeUpdate();
        }

        @Override
        public ControleChaine.Ancre ancre() {
            @SuppressWarnings("unchecked")
            List<Object[]> l = em
                    .createNativeQuery("SELECT dernier_id, empreinte FROM vente_journal_controle" + " WHERE cle = ?1")
                    .setParameter(1, CLE_ANCRE).getResultList();
            return l.isEmpty() ? null : new ControleChaine.Ancre(((Number) l.get(0)[0]).longValue(), s(l.get(0)[1]));
        }

        @Override
        public void ecrireAncre(ControleChaine.Ancre a) {
            em.createNativeQuery("INSERT INTO vente_journal_controle (cle, dernier_id, empreinte, lignes, complet_le,"
                    + " maj_le) VALUES (?1, ?2, ?3, 0, NULL, NOW()) ON DUPLICATE KEY UPDATE"
                    + " dernier_id = VALUES(dernier_id), empreinte = VALUES(empreinte), maj_le = NOW()")
                    .setParameter(1, CLE_ANCRE).setParameter(2, a.ligneId).setParameter(3, a.precedente)
                    .executeUpdate();
        }

        @Override
        public void effacerAncre() {
            em.createNativeQuery("DELETE FROM vente_journal_controle WHERE cle = ?1").setParameter(1, CLE_ANCRE)
                    .executeUpdate();
        }

        @Override
        public long premiereSupprimable(long depuis) {
            Object o = em
                    .createNativeQuery("SELECT MIN(j.id) FROM vente_journal_saisie j"
                            + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = j.vente_id"
                            + " AND p.str_STATUT = 'is_Closed'"
                            + " WHERE j.id >= ?1 AND j.cree_le >= ?2 AND j.cree_le < ?3 AND j.admis = 1 AND j.geste IN "
                            + ORDINAIRES
                            + " AND NOT EXISTS (SELECT 1 FROM vente_journal_saisie k WHERE k.vente_id = j.vente_id"
                            + " AND (k.admis = 0 OR k.geste NOT IN " + ORDINAIRES + " OR k.cree_le >= ?3))")
                    .setParameter(1, depuis).setParameter(2, Timestamp.valueOf(borne))
                    .setParameter(3, Timestamp.valueOf(jour)).getSingleResult();
            return o == null ? -1 : ((Number) o).longValue();
        }

        @Override
        public java.util.Set<Long> supprimables(List<EmpreinteJournal.Ligne> lignes) {
            java.util.Set<String> ventes = new java.util.LinkedHashSet<>();
            for (EmpreinteJournal.Ligne l : lignes) {
                if (candidate(l)) {
                    ventes.add(l.venteId);
                }
            }
            java.util.Set<String> propres = new java.util.HashSet<>();
            List<String> liste = new ArrayList<>(ventes);
            for (int i = 0; i < liste.size(); i += 500) {
                List<String> part = liste.subList(i, Math.min(liste.size(), i + 500));
                StringBuilder in = new StringBuilder();
                for (int k = 0; k < part.size(); k++) {
                    in.append(k == 0 ? "?" : ",?").append(k + 2);
                }
                javax.persistence.Query q = em.createNativeQuery("SELECT j.vente_id FROM vente_journal_saisie j"
                        + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = j.vente_id"
                        + " AND p.str_STATUT = 'is_Closed' WHERE j.vente_id IN (" + in + ") GROUP BY j.vente_id"
                        + " HAVING SUM(j.admis = 0 OR j.geste NOT IN " + ORDINAIRES + " OR j.cree_le >= ?1) = 0")
                        .setParameter(1, Timestamp.valueOf(jour));
                for (int k = 0; k < part.size(); k++) {
                    q.setParameter(k + 2, part.get(k));
                }
                for (Object v : q.getResultList()) {
                    propres.add(String.valueOf(v));
                }
            }
            java.util.Set<Long> r = new java.util.HashSet<>();
            for (EmpreinteJournal.Ligne l : lignes) {
                if (candidate(l) && propres.contains(l.venteId)) {
                    r.add(l.id);
                }
            }
            return r;
        }

        private boolean candidate(EmpreinteJournal.Ligne l) {
            return l.admis && NettoyageJournal.GESTES_ORDINAIRES.contains(l.geste) && l.creeLe != null
                    && l.creeLe.isBefore(jour) && !l.creeLe.isBefore(borne.withNano(0));
        }

        @Override
        public void supprimer(long id) {
            aRetirer.add(id);
            if (aRetirer.size() >= 500) {
                retirer();
            }
        }

        /** Retrait des lignes notées, par 500, avant toute autre écriture du paquet. */
        void retirer() {
            if (aRetirer.isEmpty()) {
                return;
            }
            StringBuilder in = new StringBuilder();
            for (Long id : aRetirer) {
                in.append(in.length() == 0 ? "" : ",").append(id.longValue());
            }
            em.createNativeQuery("DELETE FROM vente_journal_saisie WHERE id IN (" + in + ")").executeUpdate();
            aRetirer.clear();
        }

        @Override
        public void resceller(EmpreinteJournal.Ligne l) {
            retirer();
            em.createNativeQuery(
                    "UPDATE vente_journal_saisie SET empreinte_precedente = ?2, empreinte = ?3" + " WHERE id = ?1")
                    .setParameter(1, l.id).setParameter(2, l.empreintePrecedente).setParameter(3, l.empreinte)
                    .executeUpdate();
        }
    };

    private static final String CLE_ANCRE = "ANCRE";
    private static final String CLE_NETTOYAGE = "NETTOYAGE";
    private static final String ORDINAIRES = "('DEBUT_SAISIE', 'CLOTURER')";

    /**
     * Nettoyage de nuit, un paquet (demande du 29/11) : sous le verrou d'écriture du journal, comme journaliser() ; une
     * vente saisie pendant le nettoyage attend la fin du paquet, puis s'écrit à la suite de la chaîne. Le passage
     * terminé, le repère du nettoyage prend la date du jour : le passage suivant ne relit que depuis l'avant-veille.
     */
    public NettoyageJournal.Bilan nettoyerPaquet(int taille) {
        source.jour = maintenant().toLocalDate().atStartOfDay();
        @SuppressWarnings("unchecked")
        List<Object> repere = em.createNativeQuery("SELECT complet_le FROM vente_journal_controle WHERE cle = ?1")
                .setParameter(1, CLE_NETTOYAGE).getResultList();
        LocalDateTime dernier = repere.isEmpty() ? null : heure(repere.get(0));
        /* deux jours de marge : une vente commencée avant minuit et clôturée après */
        source.borne = dernier == null ? LocalDateTime.of(2000, 1, 1, 0, 0) : dernier.minusDays(2);
        source.aRetirer.clear();
        NettoyageJournal.Bilan b = NettoyageJournal.paquet(source, 0, taille);
        source.retirer();
        if (b.fini) {
            em.createNativeQuery("INSERT INTO vente_journal_controle (cle, dernier_id, empreinte, lignes, complet_le,"
                    + " maj_le) VALUES (?1, 0, ?2, 0, ?3, NOW()) ON DUPLICATE KEY UPDATE"
                    + " complet_le = VALUES(complet_le), maj_le = NOW()").setParameter(1, CLE_NETTOYAGE)
                    .setParameter(2, EmpreinteJournal.ORIGINE).setParameter(3, Timestamp.valueOf(source.jour))
                    .executeUpdate();
        }
        return b;
    }

    private static EmpreinteJournal.Ligne premiere(List<?> l) {
        return l.isEmpty() ? null : ligne((Object[]) l.get(0));
    }

    private static LocalDateTime heure(Object o) {
        return o instanceof Timestamp ? ((Timestamp) o).toLocalDateTime()
                : o instanceof LocalDateTime ? (LocalDateTime) o : null;
    }

    /**
     * Contrôle à l'ouverture du journal (et de son CSV, de son PDF) pour la période [du, au] : point de contrôle,
     * lignes écrites depuis, lignes de la période. Une rupture relance le contrôle complet.
     */
    @Lock(LockType.READ)
    public ControleChaine.Resultat verifier(java.time.LocalDate du, java.time.LocalDate au) {
        Object[] plage = (Object[]) em
                .createNativeQuery(
                        "SELECT MIN(id), MAX(id) FROM vente_journal_saisie" + " WHERE cree_le >= ?1 AND cree_le < ?2")
                .setParameter(1, java.sql.Date.valueOf(du)).setParameter(2, java.sql.Date.valueOf(au.plusDays(1)))
                .getSingleResult();
        long de = plage[0] == null ? 0 : ((Number) plage[0]).longValue();
        long a = plage[1] == null ? 0 : ((Number) plage[1]).longValue();
        return ControleChaine.ouverture(source, de, a, maintenant().withNano(0));
    }

    /** Contrôle complet de la chaîne (bouton « Contrôle complet ») : pose ou efface le point de contrôle. */
    @Lock(LockType.READ)
    public ControleChaine.Resultat verifierTout() {
        return ControleChaine.complet(source, maintenant().withNano(0));
    }

    /** Un morceau du contrôle fait avant le nettoyage (NettoyageJournal.rupture) : verrou de lecture court. */
    @Lock(LockType.READ)
    public ControleChaine.Morceau verifierMorceau(long apres, String attendue, int max) {
        return ControleChaine.morceau(source, apres, attendue, max);
    }

    static EmpreinteJournal.Ligne ligne(Object[] r) {
        LocalDateTime t = heure(r[1]);
        return new EmpreinteJournal.Ligne(((Number) r[0]).longValue(), t, s(r[2]), s(r[3]), vrai(r[4]), s(r[5]),
                s(r[6]), s(r[7]), vrai(r[8]), s(r[9]), s(r[10]), s(r[11]), s(r[12]), entier(r[13]), entier(r[14]),
                s(r[15]), s(r[16]));
    }

    private static String s(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    private static boolean vrai(Object o) {
        if (o instanceof Boolean) {
            return (Boolean) o;
        }
        return o instanceof Number && ((Number) o).intValue() != 0;
    }

    /** Nombre de lignes du journal (lecture, pour les tests de bilan). */
    @Lock(LockType.READ)
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public long taille() {
        Object o = em.createNativeQuery("SELECT COUNT(*) FROM vente_journal_saisie").getSingleResult();
        return o instanceof BigInteger ? ((BigInteger) o).longValue() : ((Number) o).longValue();
    }
}
