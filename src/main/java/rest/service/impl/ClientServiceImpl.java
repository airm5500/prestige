/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.AyantDroitDTO;
import commonTasks.dto.ClientDTO;
import commonTasks.dto.ClientLambdaDTO;
import commonTasks.dto.TiersPayantDTO;
import commonTasks.dto.TiersPayantParams;
import commonTasks.dto.VenteTiersPayantsDTO;
import dal.TAyantDroit;
import dal.TAyantDroit_;
import dal.TCategorieAyantdroit;
import dal.TClient;
import dal.TClient_;
import dal.TCompteClient;
import dal.TCompteClientTiersPayant;
import dal.TCompteClientTiersPayant_;
import dal.TCompteClient_;
import dal.TEmplacement_;
import dal.TGroupeTierspayant;
import dal.TGroupeTierspayant_;
import dal.TModelFacture;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClient;
import dal.TPreenregistrementCompteClientTiersPayent;
import dal.TPreenregistrementCompteClientTiersPayent_;
import dal.TPreenregistrementCompteClient_;
import dal.TPreenregistrement_;
import dal.TRemise;
import dal.TRisque;
import dal.TTiersPayant;
import dal.TTiersPayant_;
import dal.TTypeClient;
import dal.TTypeTiersPayant;
import dal.TTypeTiersPayant_;
import dal.TUser_;
import dal.TVille;
import java.io.IOException;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.ClientService;
import rest.service.ExcelGeneratorService;
import rest.service.dto.GenericExcelDTO;
import toolkits.parameters.commonparameter;
import toolkits.utils.conversion;
import util.Constant;
import util.DateConverter;
import util.FunctionUtils;

/**
 *
 * @author Kobena
 */
@Stateless
public class ClientServiceImpl implements ClientService {

    private static final Logger LOG = Logger.getLogger(ClientServiceImpl.class.getName());
    private final SimpleDateFormat dateFormat = new SimpleDateFormat("yyyy-MM-dd");
    @EJB
    private ExcelGeneratorService excelGeneratorService;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @javax.annotation.Resource
    private javax.ejb.SessionContext sessionContext;

    /** Code interne d'un nouveau client, jamais déjà porté (21/11 : l'ancien, tiré de l'heure, se répétait). */
    private String codeInterneLibre() {
        return util.CodeInterneClient.libre(code -> !em
                .createQuery("SELECT t.lgCLIENTID FROM TClient t WHERE t.strCODEINTERNE = :code", String.class)
                .setParameter("code", code).setMaxResults(1).getResultList().isEmpty());
    }

    public EntityManager getEmg() {
        return em;

    }

    @Override
    public JSONObject createClient(ClientLambdaDTO clientLambda, String venteId) throws JSONException {
        try {
            TPreenregistrement tp = getEmg().find(TPreenregistrement.class, venteId);
            TClient tc = new TClient(UUID.randomUUID().toString());
            tc.setStrADRESSE(clientLambda.getStrADRESSE());
            tc.setLgTYPECLIENTID(new TTypeClient(typeClientRapide(clientLambda.getLgTYPECLIENTID())));
            tc.setStrFIRSTNAME(clientLambda.getStrFIRSTNAME());
            tc.setStrLASTNAME(clientLambda.getStrLASTNAME());
            tc.setStrSEXE(clientLambda.getStrSEXE());
            tc.setStrSTATUT(Constant.STATUT_ENABLE);
            tc.setDtUPDATED(new Date());
            tc.setDtCREATED(tc.getDtUPDATED());
            tc.setEmail(clientLambda.getEmail());
            tc.setBoolCONSENTSMS(clientLambda.consentSmsValeur());
            tc.setStrCODEINTERNE(codeInterneLibre());
            getEmg().persist(tc);
            createCompteClient(tc);
            tp.setClient(tc);
            tp.setStrFIRSTNAMECUSTOMER(tc.getStrFIRSTNAME());
            tp.setStrLASTNAMECUSTOMER(tc.getStrLASTNAME());
            tp.setStrPHONECUSTOME(SalesServiceImpl.telephoneVente(tc));
            getEmg().merge(tp);
            return new JSONObject().put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

            return new JSONObject().put("success", false).put("msg",
                    "La mise à jour des infos du client n'a pas abouti");
        }
    }

    /**
     * Demande 62 : type du client rapide, client standard (6) quand il n'est pas donne ; sans type, la fiche etait
     * creee sans type et la recherche des clients standard ne la trouvait plus.
     */
    static String typeClientRapide(String type) {
        return type == null || type.trim().isEmpty() ? Constant.STANDART_CLIENT_ID : type.trim();
    }

    @Override
    public String controleClientRapide(ClientLambdaDTO c) {
        if (c == null) {
            return "Fiche client vide.";
        }
        if (org.apache.commons.lang3.StringUtils.isAllBlank(c.getStrFIRSTNAME(), c.getStrLASTNAME())) {
            return "Le nom ou le prénom du client est obligatoire.";
        }
        String refus = util.ControleSaisie.premier(util.ControleSaisie.longueur("Le nom", c.getStrFIRSTNAME(), 50),
                util.ControleSaisie.longueur("Le prénom", c.getStrLASTNAME(), 50),
                util.ControleSaisie.longueur("L'adresse ou le téléphone", c.getStrADRESSE(), 50),
                util.ControleSaisie.longueur("L'e-mail", c.getEmail(), 100),
                util.ControleSaisie.longueur("Le sexe", c.getStrSEXE(), 10));
        if (refus != null) {
            return refus;
        }
        String type = c.getLgTYPECLIENTID();
        if (type != null && !type.trim().isEmpty() && this.getEmg().find(TTypeClient.class, type.trim()) == null) {
            return "Type de client inconnu.";
        }
        return null;
    }

    @Override
    public TClient createClient(ClientLambdaDTO clientLambda) {

        try {
            TClient tc = new TClient(UUID.randomUUID().toString());
            tc.setStrADRESSE(clientLambda.getStrADRESSE());
            tc.setLgTYPECLIENTID(new TTypeClient(typeClientRapide(clientLambda.getLgTYPECLIENTID())));
            tc.setStrFIRSTNAME(clientLambda.getStrFIRSTNAME());
            tc.setStrLASTNAME(clientLambda.getStrLASTNAME());
            tc.setStrSEXE(clientLambda.getStrSEXE());
            tc.setStrSTATUT(Constant.STATUT_ENABLE);
            tc.setDtUPDATED(new Date());
            tc.setDtCREATED(tc.getDtUPDATED());
            tc.setStrCODEINTERNE(codeInterneLibre());
            tc.setEmail(clientLambda.getEmail());
            tc.setBoolCONSENTSMS(clientLambda.consentSmsValeur());
            /* Date de naissance facultative (30/09) : retenue seulement si elle est possible. */
            if (DateNaissance.valider(clientLambda.getDtNAISSANCE(), java.time.LocalDate.now()) == null) {
                java.time.LocalDate naissance = DateNaissance.lire(clientLambda.getDtNAISSANCE());
                tc.setDtNAISSANCE(naissance == null ? null : java.sql.Date.valueOf(naissance));
            }
            this.getEmg().persist(tc);
            createCompteClient(tc);
            return tc;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    private TCompteClient createCompteClient(TClient tc) {
        TCompteClient oTCompteClient = new TCompteClient();

        oTCompteClient.setLgCOMPTECLIENTID(UUID.randomUUID().toString());
        oTCompteClient.setStrCODECOMPTECLIENT("");
        // oTCompteClient.setDblQUOTACONSOMENSUELLE(dbl_QUOTA_CONSO_MENSUELLE); // a decommenter en cas de probleme.
        // 17/08/2016
        oTCompteClient.setDblQUOTACONSOMENSUELLE(0.0); // forcer l'initialisation de la consommation a 0. La
        // consommation du quota evolue au fur et a mesure de vente
        oTCompteClient.setDblPLAFOND(-1.0); // code ajouté
        oTCompteClient.setPKey("");
        oTCompteClient.setDblCAUTION(-1.0);
        oTCompteClient.setDecBalanceInDisponible(0);
        oTCompteClient.setDecbalanceDisponible(0);
        oTCompteClient.setStrTYPE("");
        oTCompteClient.setStrSTATUT(Constant.STATUT_ENABLE);
        oTCompteClient.setDtCREATED(new Date());
        oTCompteClient.setLgCLIENTID(tc);
        oTCompteClient.setDtUPDATED(new Date());
        em.persist(oTCompteClient);
        return oTCompteClient;
    }

    @Override
    public List<ClientLambdaDTO> findClientLambda(String query) {
        return findClientLambda(query, null);
    }

    /** Expression d'un numero sans separateurs (retours du 13/10, point 11). */
    private static javax.persistence.criteria.Expression<String> sansSeparateurs(CriteriaBuilder cb,
            javax.persistence.criteria.Expression<String> colonne) {
        javax.persistence.criteria.Expression<String> e = colonne;
        for (String sep : new String[] { " ", ".", "-" }) {
            e = cb.function("REPLACE", String.class, e, cb.literal(sep), cb.literal(""));
        }
        return e;
    }

    /**
     * Demande mobile 86 (mode « contient ») : chaque mot de la saisie dans l'un des champs, sans ordre ; un numero,
     * meme tape avec des espaces, est aussi compare aux numeros sans separateurs.
     */
    private static Predicate tousLesMots(CriteriaBuilder cb, String saisie,
            List<javax.persistence.criteria.Expression<String>> champs,
            List<javax.persistence.criteria.Expression<String>> numeros) {
        List<Predicate> tous = new ArrayList<>();
        for (String groupe : util.RechercheClient.groupes(saisie)) {
            List<Predicate> mots = new ArrayList<>();
            for (String mot : groupe.split(" ")) {
                List<Predicate> ou = new ArrayList<>();
                champs.forEach(c -> ou.add(cb.like(c, "%" + mot + "%")));
                ou.addAll(dansLesNumeros(cb, mot, numeros));
                mots.add(cb.or(ou.toArray(Predicate[]::new)));
            }
            List<Predicate> entier = dansLesNumeros(cb, groupe, numeros);
            entier.add(cb.and(mots.toArray(Predicate[]::new)));
            tous.add(cb.or(entier.toArray(Predicate[]::new)));
        }
        return cb.and(tous.toArray(Predicate[]::new));
    }

    private static List<Predicate> dansLesNumeros(CriteriaBuilder cb, String saisie,
            List<javax.persistence.criteria.Expression<String>> numeros) {
        List<Predicate> ou = new ArrayList<>();
        String motif = util.RechercheClient.motifChiffres(saisie, util.RechercheClient.CONTIENT);
        if (motif != null) {
            numeros.forEach(n -> ou.add(cb.like(sansSeparateurs(cb, n), motif)));
        }
        return ou;
    }

    @Override
    public List<ClientLambdaDTO> findClientLambda(String query, String mode) {
        try {
            EntityManager emg = this.getEmg();
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<ClientLambdaDTO> cq = cb.createQuery(ClientLambdaDTO.class);
            Root<TClient> root = cq.from(TClient.class);
            cq.select(cb.construct(ClientLambdaDTO.class, root.get(TClient_.lgCLIENTID),
                    root.get(TClient_.strFIRSTNAME), root.get(TClient_.strLASTNAME), root.get(TClient_.strADRESSE),
                    root.get(TClient_.lgTYPECLIENTID).get("lgTYPECLIENTID"), root.get(TClient_.strSEXE),
                    root.get(TClient_.email))).orderBy(cb.asc(root.get(TClient_.strFIRSTNAME)));
            predicates.add(cb.and(cb.equal(root.get(TClient_.strSTATUT), Constant.STATUT_ENABLE)));
            predicates.add(cb.and(
                    cb.equal(root.get(TClient_.lgTYPECLIENTID).get("lgTYPECLIENTID"), Constant.STANDART_CLIENT_ID)));

            if (StringUtils.isNotEmpty(query) && util.RechercheClient.contient(mode)) {
                predicates.add(tousLesMots(cb, query,
                        java.util.Arrays.asList(root.get(TClient_.strFIRSTNAME), root.get(TClient_.strLASTNAME),
                                root.get(TClient_.strCODEINTERNE)),
                        java.util.Arrays.asList(root.get(TClient_.strTELEPHONE), root.get(TClient_.strADRESSE))));
            } else if (query != null && !query.equals("")) {
                /* retours du 13/10 (point 11) : « commence par » (defaut) ou « contient », et par numero */
                String numero = util.RechercheClient.motifChiffres(query, mode);
                query = util.RechercheClient.motif(query, mode); // espaces parasites ignores, dans la saisie comme en
                                                                 // base
                List<Predicate> ou = new ArrayList<>(
                        java.util.Arrays.asList(cb.like(cb.trim(root.get(TClient_.strFIRSTNAME)), query),
                                cb.like(cb.trim(root.get(TClient_.strLASTNAME)), query),
                                cb.like(cb.concat(cb.concat(cb.trim(root.get(TClient_.strFIRSTNAME)), " "),
                                        cb.trim(root.get(TClient_.strLASTNAME))), query),
                                cb.like(root.get(TClient_.strCODEINTERNE), query)));
                if (numero != null) {
                    ou.add(cb.like(sansSeparateurs(cb, root.get(TClient_.strTELEPHONE)), numero));
                    /*
                     * demande 62 : le client rapide (poste, telephone, borne) range son numero dans l'adresse ; il est
                     * cherche la aussi. Les fiches ne sont pas reprises : sur la copie de travail, 168 des 196 numeros
                     * concernes sont deja ceux d'un autre client standard, et l'unicite du telephone bloquerait alors
                     * leur modification.
                     */
                    ou.add(cb.like(sansSeparateurs(cb, root.get(TClient_.strADRESSE)), numero));
                }
                predicates.add(cb.or(ou.toArray(Predicate[]::new)));
            }

            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = emg.createQuery(cq);
            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<ClientDTO> findClientAssurance(String query, String typeClientId) {
        return findClientAssurance(query, typeClientId, null);
    }

    @Override
    public List<ClientDTO> findClientAssurance(String query, String typeClientId, String mode) {
        try {
            EntityManager emg = this.getEmg();
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TClient> cq = cb.createQuery(TClient.class);
            Root<TClient> root = cq.from(TClient.class);
            // Nom PUIS prenom : le tri s'arretait au nom, si bien qu'a nom egal - et il y a
            // beaucoup d'homonymes - les prenoms sortaient dans le desordre du stockage, et il
            // fallait parcourir la liste des yeux pour retrouver la bonne personne.
            cq.select(root).orderBy(cb.asc(root.get(TClient_.strFIRSTNAME)), cb.asc(root.get(TClient_.strLASTNAME)));
            predicates.add(cb.and(cb.equal(root.get(TClient_.strSTATUT), Constant.STATUT_ENABLE)));
            if (!StringUtils.isEmpty(typeClientId)) {
                predicates.add(cb.and(cb.equal(root.get(TClient_.lgTYPECLIENTID).get("lgTYPECLIENTID"), typeClientId)));
            }
            /*
             * plan « clients assures » (02/11), etape 5 : un client assurance ou carnet n'est propose que s'il a un
             * tiers-payant actif chez un organisme actif ; les autres types ne sont pas concernes
             */
            javax.persistence.criteria.Subquery<String> lienActif = cq.subquery(String.class);
            Root<TCompteClientTiersPayant> lien = lienActif.from(TCompteClientTiersPayant.class);
            lienActif.select(lien.get("lgCOMPTECLIENTTIERSPAYANTID")).where(
                    cb.equal(lien.get("lgCOMPTECLIENTID").get("lgCLIENTID"), root),
                    cb.equal(lien.get("strSTATUT"), Constant.STATUT_ENABLE),
                    cb.equal(lien.get("lgTIERSPAYANTID").get("strSTATUT"), Constant.STATUT_ENABLE));
            predicates.add(cb.or(cb.not(root.get(TClient_.lgTYPECLIENTID).get("lgTYPECLIENTID")
                    .in(Constant.CLIENT_ASSURANCE, Constant.CLIENT_CARNET)), cb.exists(lienActif)));
            if (StringUtils.isNotEmpty(query) && util.RechercheClient.contient(mode)) {
                predicates.add(tousLesMots(cb, query,
                        java.util.Arrays.asList(root.get(TClient_.strNUMEROSECURITESOCIAL),
                                root.get(TClient_.strFIRSTNAME), root.get(TClient_.strLASTNAME),
                                root.get(TClient_.strCODEINTERNE)),
                        java.util.Arrays.asList(root.get(TClient_.strTELEPHONE))));
            } else if (!StringUtils.isEmpty(query)) {
                /*
                 * retours du 13/10 (point 11) : « commence par » (defaut) ou « contient » ; prenoms, code interne et
                 * telephone (avec ou sans separateurs) en plus du matricule et du nom
                 */
                String numero = util.RechercheClient.motifChiffres(query, mode);
                query = util.RechercheClient.motif(query, mode); // espaces parasites ignores, dans la saisie comme en
                                                                 // base
                List<Predicate> ou = new ArrayList<>(
                        java.util.Arrays
                                .asList(cb.like(root.get(TClient_.strNUMEROSECURITESOCIAL), query),
                                        cb.like(cb.trim(root
                                                .get(TClient_.strFIRSTNAME)), query),
                                        cb.like(cb.trim(root.get(TClient_.strLASTNAME)), query),
                                        cb.like(cb.concat(cb.concat(cb.trim(root.get(TClient_.strFIRSTNAME)), " "),
                                                cb.trim(root.get(TClient_.strLASTNAME))), query),
                                        cb.like(root.get(TClient_.strCODEINTERNE), query)));
                if (numero != null) {
                    ou.add(cb.like(sansSeparateurs(cb, root.get(TClient_.strTELEPHONE)), numero));
                }
                predicates.add(cb.or(ou.toArray(Predicate[]::new)));
            }
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = emg.createQuery(cq);
            q.setMaxResults(100);
            List<TClient> resultat = q.getResultList();
            /*
             * demande du 13/11 (lenteur de la recherche a la vente assurance ou carnet) : tiers-payants et ayants droit
             * lus en deux requetes pour tous les clients trouves, au lieu de deux requetes PAR client (jusqu'a 201
             * requetes pour 100 clients, a chaque recherche). Memes regles que findTiersPayantByClientId et
             * findAyantDroitByClientId : liens actifs vers un organisme actif, tries par priorite ; ayants droit
             * actifs.
             */
            List<String> ids = resultat.stream().map(TClient::getLgCLIENTID).collect(Collectors.toList());
            Map<String, List<TiersPayantParams>> tiersPayants = tiersPayantsDesClients(emg, ids);
            Map<String, List<AyantDroitDTO>> ayantsDroit = ayantsDroitDesClients(emg, ids);
            return resultat.stream()
                    .map(cl -> new ClientDTO(cl, tiersPayants.getOrDefault(cl.getLgCLIENTID(), new ArrayList<>()),
                            ayantsDroit.getOrDefault(cl.getLgCLIENTID(), new ArrayList<>())))
                    .collect(Collectors.toList());
        } catch (RuntimeException e) {
            // etape 5 : une erreur de lecture n'est plus une liste vide (« aucun client ») ; l'ecran la signale
            LOG.log(Level.SEVERE, "recherche des clients assures", e);
            throw new LectureClientsException(
                    "La recherche des clients a échoué : réessayez ; si l'erreur revient," + " signalez-la au support.",
                    e);
        }
    }

    /** Tiers-payants actifs (organisme actif) des clients, par client, tries par priorite : une seule requete. */
    private Map<String, List<TiersPayantParams>> tiersPayantsDesClients(EntityManager emg, List<String> ids) {
        Map<String, List<TiersPayantParams>> parClient = new HashMap<>();
        if (ids.isEmpty()) {
            return parClient;
        }
        TypedQuery<TCompteClientTiersPayant> query = emg.createQuery(
                "SELECT o FROM TCompteClientTiersPayant o JOIN FETCH o.lgTIERSPAYANTID t JOIN FETCH o.lgCOMPTECLIENTID c"
                        + " WHERE c.lgCLIENTID.lgCLIENTID IN :ids AND o.strSTATUT = :statut AND t.strSTATUT = :statut",
                TCompteClientTiersPayant.class);
        query.setParameter("ids", ids);
        query.setParameter("statut", Constant.STATUT_ENABLE);
        for (TCompteClientTiersPayant o : query.getResultList()) {
            parClient.computeIfAbsent(o.getLgCOMPTECLIENTID().getLgCLIENTID().getLgCLIENTID(), k -> new ArrayList<>())
                    .add(new TiersPayantParams(o));
        }
        parClient.values().forEach(l -> l.sort(comparator));
        return parClient;
    }

    /** Ayants droit actifs des clients, par client : une seule requete. */
    private Map<String, List<AyantDroitDTO>> ayantsDroitDesClients(EntityManager emg, List<String> ids) {
        Map<String, List<AyantDroitDTO>> parClient = new HashMap<>();
        if (ids.isEmpty()) {
            return parClient;
        }
        TypedQuery<TAyantDroit> query = emg.createQuery(
                "SELECT o FROM TAyantDroit o WHERE o.lgCLIENTID.lgCLIENTID IN :ids AND o.strSTATUT = :statut",
                TAyantDroit.class);
        query.setParameter("ids", ids);
        query.setParameter("statut", Constant.STATUT_ENABLE);
        for (TAyantDroit o : query.getResultList()) {
            parClient.computeIfAbsent(o.getLgCLIENTID().getLgCLIENTID(), k -> new ArrayList<>())
                    .add(new AyantDroitDTO(o));
        }
        return parClient;
    }

    /** Erreur de lecture des clients ou de leurs tiers-payants, signalee a l'ecran au lieu d'une liste vide. */
    @javax.ejb.ApplicationException(rollback = true)
    public static class LectureClientsException extends RuntimeException {

        private static final long serialVersionUID = 1L;

        public LectureClientsException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    Comparator<TiersPayantParams> comparator = Comparator.comparingInt(TiersPayantParams::getOrder);

    @Override
    public List<TiersPayantParams> findTiersPayantByClientId(String clientId) {
        try {
            TypedQuery<TCompteClientTiersPayant> query = getEmg().createQuery(
                    "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID=?1 AND o.strSTATUT=?2"
                            + " AND o.lgTIERSPAYANTID.strSTATUT=?2",
                    TCompteClientTiersPayant.class);
            query.setParameter(1, clientId);
            query.setParameter(2, Constant.STATUT_ENABLE);
            return query.getResultList().stream().map(TiersPayantParams::new).sorted(comparator)
                    .collect(Collectors.toList());
        } catch (RuntimeException e) {
            /*
             * plan « clients assures » (02/11), etape 5 : seuls les liens vers un organisme actif sont rendus, et une
             * erreur de lecture n'est plus une liste vide (le client paraissait sans tiers-payant)
             */
            LOG.log(Level.SEVERE, "tiers-payants du client", e);
            throw new LectureClientsException("Lecture des tiers-payants du client impossible.", e);
        }
    }

    @Override
    public List<TiersPayantParams> findTiersPayantByClientIdExcludeRo(String clientId) {
        try {
            TypedQuery<TCompteClientTiersPayant> query = this.getEmg().createQuery(
                    "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID=?1 AND o.intPRIORITY >1  AND o.strSTATUT=?2",
                    TCompteClientTiersPayant.class);
            query.setParameter(1, clientId);
            query.setParameter(2, Constant.STATUT_ENABLE);
            return query.getResultList().stream().map(TiersPayantParams::new).sorted(comparator)
                    .collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private List<AyantDroitDTO> findAyantDroitByClientId(String clientId) {
        try {
            TypedQuery<TAyantDroit> query = em.createQuery(
                    "SELECT o FROM TAyantDroit o WHERE o.lgCLIENTID.lgCLIENTID=?1 AND o.strSTATUT=?2",
                    TAyantDroit.class);
            query.setParameter(1, clientId);
            query.setParameter(2, Constant.STATUT_ENABLE);
            return query.getResultList().stream().map(AyantDroitDTO::new).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<TiersPayantDTO> findTiersPayants(String query, String type) {
        return findTiersPayants(query, type, null);
    }

    /**
     * @param carnetDepot
     *            vrai : seulement les carnets depot ; faux : tout SAUF les carnets depot (facturation ordinaire, retour
     *            du 08/09) ; nul : tous, comportement historique des autres appelants.
     */
    @Override
    public List<TiersPayantDTO> findTiersPayants(String query, String type, Boolean carnetDepot) {
        return findTiersPayants(query, type, carnetDepot, null);
    }

    @Override
    public List<TiersPayantDTO> findTiersPayants(String query, String type, Boolean carnetDepot, Integer groupeId) {
        try {
            EntityManager emg = this.getEmg();
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TiersPayantDTO> cq = cb.createQuery(TiersPayantDTO.class);
            Root<TTiersPayant> root = cq.from(TTiersPayant.class);
            cq.select(cb.construct(TiersPayantDTO.class, root.get(TTiersPayant_.lgTIERSPAYANTID),
                    root.get(TTiersPayant_.strNAME), root.get(TTiersPayant_.strFULLNAME),
                    root.get(TTiersPayant_.dblPLAFONDVENTE))).orderBy(cb.asc(root.get(TTiersPayant_.strNAME)));
            predicates.add(cb.and(cb.equal(root.get(TTiersPayant_.strSTATUT), Constant.STATUT_ENABLE)));
            if (type != null && !"".equals(type)) {
                predicates.add(cb.equal(
                        root.get(TTiersPayant_.lgTYPETIERSPAYANTID).get(TTypeTiersPayant_.lgTYPETIERSPAYANTID), type));
            }
            if (Boolean.TRUE.equals(carnetDepot)) {
                predicates.add(cb.isTrue(root.get(TTiersPayant_.isDepot)));
            } else if (Boolean.FALSE.equals(carnetDepot)) {
                predicates.add(
                        cb.or(cb.isNull(root.get(TTiersPayant_.isDepot)), cb.isFalse(root.get(TTiersPayant_.isDepot))));
            }
            if (groupeId != null) {
                /* retour du 22/11 : selecteur de groupe de la liste des factures */
                predicates.add(
                        cb.equal(root.get(TTiersPayant_.lgGROUPEID).get(TGroupeTierspayant_.lgGROUPEID), groupeId));
            }

            if (query != null && !query.trim().isEmpty()) {
                /*
                 * Demande du 28/10 (point 14) : recherche par « contient » (avant : « commence par »). Les noms qui
                 * commencent par la saisie restent en tete de liste.
                 */
                // « % » et « _ » saisis sont cherches tels quels (caractere d'echappement : « ! »)
                String saisie = query.trim().replace("!", "!!").replace("%", "!%").replace("_", "!_");
                String contient = "%" + saisie + "%";
                predicates.add(cb.or(cb.like(root.get(TTiersPayant_.strCODEORGANISME), contient, '!'),
                        cb.like(root.get(TTiersPayant_.strNAME), contient, '!'),
                        cb.like(root.get(TTiersPayant_.strFULLNAME), contient, '!')));
                cq.orderBy(cb.asc(cb.selectCase().when(cb.like(root.get(TTiersPayant_.strNAME), saisie + "%", '!'), 0)
                        .otherwise(1)), cb.asc(root.get(TTiersPayant_.strNAME)));
            }
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = emg.createQuery(cq);
            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private TClient findById(String id) {
        try {
            if (StringUtils.isBlank(id)) {
                return null; // find(null) marquerait la transaction pour annulation (audit N8)
            }
            return em.find(TClient.class, id);

        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Normalisation d'un nom ou d'un prenom avant enregistrement.
     *
     * Une saisie « KONAN » etait enregistree telle quelle, espace de fin compris : le controle d'unicite ne rapprochait
     * donc pas « KONAN » et « KONAN », et le doublon passait. Le trim est fait ici, cote serveur, pour valoir quel que
     * soit le client appelant.
     *
     * La mise en majuscules etait deja appliquee par createClient/updateClient ; elle est remontee ici pour que la
     * valeur enregistree et la valeur comparee soient les memes. Les espaces multiples internes et les accents sont
     * volontairement laisses intacts : ces regles restent a arbitrer fonctionnellement (point 10 des points a
     * clarifier).
     */
    private String normaliserNom(String valeur) {
        if (valeur == null) {
            return null;
        }
        // demande du 28/10 (point 20) : les espaces consecutifs internes sont maintenant reduits a un seul
        return util.NomSaisi.normaliser(valeur).toUpperCase();
    }

    /**
     * Applique la normalisation a l'identite portee par le DTO, client et ayants droit compris, avant que les methodes
     * de creation et de mise a jour ne l'exploitent. Traiter le DTO en amont evite d'avoir a retoucher chacun des
     * points d'enregistrement.
     */
    private void normaliserIdentite(ClientDTO client) {
        if (client == null) {
            return;
        }
        client.setStrLASTNAME(normaliserNom(client.getStrLASTNAME()));
        client.setStrFIRSTNAME(normaliserNom(client.getStrFIRSTNAME()));
        if (client.getAyantDroits() != null) {
            client.getAyantDroits().forEach(ayantDroit -> {
                ayantDroit.setStrLASTNAME(normaliserNom(ayantDroit.getStrLASTNAME()));
                ayantDroit.setStrFIRSTNAME(normaliserNom(ayantDroit.getStrFIRSTNAME()));
            });
        }
    }

    /**
     * Clients actifs dont le nom et les prenoms normalises sont identiques a ceux fournis. La comparaison porte sur les
     * valeurs normalisees des DEUX cotes : l'historique peut contenir des enregistrements crees avant le trim, avec un
     * espace de fin.
     */
    private List<TClient> chercherDoublons(String nom, String prenoms) {
        if (StringUtils.isEmpty(nom)) {
            return Collections.emptyList();
        }
        try {
            TypedQuery<TClient> query = em.createQuery("SELECT c FROM TClient c WHERE c.strSTATUT = ?1 "
                    + "AND UPPER(TRIM(c.strLASTNAME)) = ?2 " + "AND COALESCE(UPPER(TRIM(c.strFIRSTNAME)), '') = ?3",
                    TClient.class);
            query.setParameter(1, Constant.STATUT_ENABLE);
            query.setParameter(2, nom);
            query.setParameter(3, prenoms == null ? "" : prenoms);
            return query.getResultList();
        } catch (Exception e) {
            // Un controle anti-doublon en echec ne doit pas empecher la creation du client.
            LOG.log(Level.SEVERE, "recherche de doublons client", e);
            return Collections.emptyList();
        }
    }

    /**
     * Reponse d'avertissement quand un ou plusieurs clients portent deja cette identite. Rend {@code null} quand il n'y
     * a rien a signaler, ou quand l'utilisateur a explicitement demande la creation malgre l'avertissement
     * (forcerCreation).
     *
     * L'appelant recoit la liste des clients trouves afin de pouvoir proposer l'existant plutot que d'en creer un
     * second en silence.
     */
    private JSONObject avertissementDoublon(ClientDTO client) throws JSONException {
        if (client.isForcerCreation()) {
            return null;
        }
        List<TClient> doublons = chercherDoublons(client.getStrLASTNAME(), client.getStrFIRSTNAME());
        if (doublons.isEmpty()) {
            return null;
        }
        JSONArray existants = new JSONArray();
        doublons.forEach(existant -> {
            JSONObject item = new JSONObject();
            try {
                item.put("lgCLIENTID", existant.getLgCLIENTID());
                item.put("strCODEINTERNE", existant.getStrCODEINTERNE());
                item.put("strLASTNAME", existant.getStrLASTNAME());
                item.put("strFIRSTNAME", existant.getStrFIRSTNAME());
                item.put("strNUMEROSECURITESOCIAL", existant.getStrNUMEROSECURITESOCIAL());
                // L'assurance PRINCIPALE du client. Deux homonymes se distinguent d'abord par leur
                // organisme : sans lui, l'utilisateur voit deux lignes identiques et ne peut pas
                // choisir entre « aller chercher l'existant » et « creer quand meme ».
                item.put("assurance", assurancePrincipale(existant));
                existants.put(item);
            } catch (JSONException e) {
                LOG.log(Level.SEVERE, null, e);
            }
        });
        // NOM puis PRENOMS. Dans cette base, str_FIRST_NAME porte le NOM de famille et
        // str_LAST_NAME les prenoms -- l'inverse de ce que les noms de colonnes laissent croire.
        // Les concatener dans l'ordre des colonnes donnait « HERMANN NZI » au lieu de « NZI
        // HERMANN » : lisible, donc jamais suspecte, mais a l'envers de l'usage.
        String identite = (defautChaine(client.getStrFIRSTNAME()) + " " + defautChaine(client.getStrLASTNAME())).trim();
        return new JSONObject().put("success", false).put("doublonClient", true).put("doublons", existants).put("msg",
                doublons.size() == 1
                        ? "Un client nomme [<span style=\"color: blue; \">" + identite + "</span>] existe deja."
                        : doublons.size() + " clients nommes [<span style=\"color: blue; \">" + identite
                                + "</span>] existent deja.");
    }

    private static String defautChaine(String valeur) {
        return valeur == null ? "" : valeur;
    }

    /**
     * Le nom de l'assurance principale du client, ou une chaine vide.
     *
     * <p>
     * « Principale » se lit sur la priorite du compte tiers payant : la priorite 1 est le regime de tete. A defaut de
     * priorite exploitable, le premier compte actif rencontre fait l'affaire -- mieux vaut nommer une assurance que
     * n'en nommer aucune, l'objet etant de distinguer deux homonymes.
     * </p>
     */
    private String assurancePrincipale(TClient client) {
        try {
            if (client.getTCompteClientCollection() == null) {
                return "";
            }
            TTiersPayant meilleur = null;
            int meilleurePriorite = Integer.MAX_VALUE;
            for (TCompteClient compte : client.getTCompteClientCollection()) {
                if (compte == null || compte.getTCompteClientTiersPayantCollection() == null) {
                    continue;
                }
                for (TCompteClientTiersPayant lien : compte.getTCompteClientTiersPayantCollection()) {
                    if (lien == null || lien.getLgTIERSPAYANTID() == null
                            || !Constant.STATUT_ENABLE.equals(lien.getStrSTATUT())) {
                        continue;
                    }
                    int priorite = lien.getIntPRIORITY() == null ? Integer.MAX_VALUE - 1 : lien.getIntPRIORITY();
                    if (priorite < meilleurePriorite) {
                        meilleurePriorite = priorite;
                        meilleur = lien.getLgTIERSPAYANTID();
                    }
                }
            }
            if (meilleur == null) {
                return "";
            }
            String nom = meilleur.getStrFULLNAME();
            return nom == null || nom.trim().isEmpty() ? defautChaine(meilleur.getStrNAME()) : nom;
        } catch (Exception e) {
            // Un libelle d'assurance manquant ne doit pas empecher l'avertissement de doublon.
            LOG.log(Level.WARNING, "assurance principale du client", e);
            return "";
        }
    }

    private TClient updateClientCarnet(ClientDTO client, TClient tc, TCompteClientTiersPayant oltp) {
        try {
            tc = updateClient(client, tc);
            updateCompteClient(client, tc);
            findAndUpdate(oltp, client);
            return tc;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    private TRemise findRemiseById(String idRemise) {
        try {
            if (StringUtils.isBlank(idRemise)) {
                return null; // find(null) marquerait la transaction pour annulation (audit N8)
            }
            if (idRemise == null) {
                return null;
            }
            return getEmg().find(TRemise.class, idRemise);
        } catch (Exception e) {
            return null;
        }
    }

    private TClient createClientCarnet(ClientDTO client, TClient tc, TTiersPayant p) {

        try {
            tc = createClient(client);
            TCompteClient compteClient = createCompteClient(client, tc);
            createComptClientTierspayant(client, compteClient, p);
            return tc;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    /** Un autre client (pas celui-ci) a un compte actif chez cet organisme avec ce matricule. */
    private boolean matriculeUtiliseParUnAutreClient(String secu, TTiersPayant payant, String clientId) {
        return !getEmg().createQuery(
                "SELECT o.lgCOMPTECLIENTTIERSPAYANTID FROM TCompteClientTiersPayant o WHERE o.strNUMEROSECURITESOCIAL = ?1"
                        + " AND o.lgTIERSPAYANTID.lgTIERSPAYANTID = ?2 AND o.strSTATUT = ?3"
                        + " AND o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID <> ?4",
                String.class).setParameter(1, StringUtils.normalizeSpace(secu))
                .setParameter(2, payant.getLgTIERSPAYANTID()).setParameter(3, Constant.STATUT_ENABLE)
                .setParameter(4, clientId).setMaxResults(1).getResultList().isEmpty();
    }

    /**
     * Ayant droit principal du client : celui du client qui porte l'ancien matricule, sinon celui qui a l'identifiant
     * du client ; jamais l'ayant droit d'un autre client.
     */
    private TAyantDroit ayantDroitPrincipal(TClient tc, String ancienMatricule) {
        if (!StringUtils.isEmpty(ancienMatricule)) {
            List<TAyantDroit> l = getEmg().createQuery(
                    "SELECT a FROM TAyantDroit a WHERE a.lgCLIENTID.lgCLIENTID = ?1 AND a.strNUMEROSECURITESOCIAL = ?2",
                    TAyantDroit.class).setParameter(1, tc.getLgCLIENTID()).setParameter(2, ancienMatricule)
                    .setMaxResults(1).getResultList();
            if (!l.isEmpty()) {
                return l.get(0);
            }
        }
        return getEmg().find(TAyantDroit.class, tc.getLgCLIENTID());
    }

    private boolean doesNumeroSecuriteSocialExist(String secu, TTiersPayant payant) {
        try {
            TypedQuery<TCompteClientTiersPayant> query = this.getEmg().createQuery(
                    "SELECT o FROM TCompteClientTiersPayant o WHERE o.strNUMEROSECURITESOCIAL =?1 AND o.lgTIERSPAYANTID.lgTIERSPAYANTID=?2 ",
                    TCompteClientTiersPayant.class);
            query.setParameter(1, secu);
            query.setParameter(2, payant.getLgTIERSPAYANTID());
            return !(query.getResultList().isEmpty());
        } catch (Exception e) {
            return false;
        }
    }

    private TClient updateClient(ClientDTO clientDTO, TClient client) {

        if (client == null) {
            client = getEmg().find(TClient.class, clientDTO.getLgCLIENTID());
        }
        client.setStrSEXE(clientDTO.getStrSEXE());
        client.setStrSTATUT(Constant.STATUT_ENABLE);
        client.setStrNUMEROSECURITESOCIAL(clientDTO.getStrNUMEROSECURITESOCIAL());
        client.setStrLASTNAME(clientDTO.getStrLASTNAME().toUpperCase());
        client.setStrFIRSTNAME(clientDTO.getStrFIRSTNAME().toUpperCase());
        client.setDtUPDATED(new Date());
        client.setStrCODEPOSTAL(clientDTO.getStrCODEPOSTAL());
        client.setStrADRESSE(clientDTO.getStrADRESSE());
        /* plan du 21/11, point 7 : telephone seulement s'il fait partie de l'envoi */
        if (clientDTO.getStrTELEPHONE() != null) {
            client.setStrTELEPHONE(StringUtils.trimToNull(clientDTO.getStrTELEPHONE()));
        }
        client.setLgVILLEID(findVilleById(clientDTO.getLgVILLEID()));
        client.setRemise(findRemiseById(clientDTO.getRemiseId()));
        try {
            client.setDtNAISSANCE(dateFormat.parse(clientDTO.getDtNAISSANCE()));
        } catch (ParseException e) {
        }
        getEmg().merge(client);
        return client;
    }

    private TClient createClient(ClientDTO clientDTO) {

        TClient client = new TClient(UUID.randomUUID().toString());
        client.setDtCREATED(new Date());
        client.setStrSEXE(clientDTO.getStrSEXE());
        client.setStrSTATUT(Constant.STATUT_ENABLE);
        client.setStrNUMEROSECURITESOCIAL(clientDTO.getStrNUMEROSECURITESOCIAL());
        client.setStrLASTNAME(clientDTO.getStrLASTNAME().toUpperCase());
        client.setStrFIRSTNAME(clientDTO.getStrFIRSTNAME().toUpperCase());
        client.setDtUPDATED(new Date());
        client.setStrCODEPOSTAL(clientDTO.getStrCODEPOSTAL());
        client.setStrADRESSE(clientDTO.getStrADRESSE());
        /* plan du 21/11, point 7 */
        client.setStrTELEPHONE(StringUtils.trimToNull(clientDTO.getStrTELEPHONE()));
        client.setLgTYPECLIENTID(findTypeClientById(clientDTO.getLgTYPECLIENTID()));
        client.setLgVILLEID(findVilleById(clientDTO.getLgVILLEID()));
        client.setStrCODEINTERNE(codeInterneLibre());
        client.setRemise(findRemiseById(clientDTO.getRemiseId()));

        try {
            client.setDtNAISSANCE(dateFormat.parse(clientDTO.getDtNAISSANCE()));
        } catch (ParseException e) {
        }
        em.persist(client);
        return client;
    }

    private TVille findVilleById(String id) {
        try {
            if (StringUtils.isBlank(id)) {
                return null; // find(null) marquerait la transaction pour annulation (audit N8)
            }
            return em.find(TVille.class, id);
        } catch (Exception e) {
            return null;
        }
    }

    private TTypeClient findTypeClientById(String id) {
        try {
            if (StringUtils.isBlank(id)) {
                return null; // find(null) marquerait la transaction pour annulation (audit N8)
            }
            return em.find(TTypeClient.class, id);
        } catch (Exception e) {
            return null;
        }
    }

    private TTiersPayant findTiersPayantById(String id) {
        try {
            if (StringUtils.isBlank(id)) {
                return null; // find(null) marquerait la transaction pour annulation (audit N8)
            }
            return em.find(TTiersPayant.class, id);
        } catch (Exception e) {
            return null;
        }
    }

    private TCategorieAyantdroit findCateAyantById(String id) {
        try {
            if (StringUtils.isBlank(id)) {
                return null; // find(null) marquerait la transaction pour annulation (audit N8)
            }
            return em.find(TCategorieAyantdroit.class, id);
        } catch (Exception e) {
            return null;
        }
    }

    private TRisque findRisqueById(String id) {
        try {
            if (StringUtils.isBlank(id)) {
                return null; // find(null) marquerait la transaction pour annulation (audit N8)
            }
            return em.find(TRisque.class, id);
        } catch (Exception e) {
            return null;
        }
    }

    private TAyantDroit findAyantDroitByNum(String num) {
        try {
            return em.createNamedQuery("TAyantDroit.findByStrNUMEROSECURITESOCIAL", TAyantDroit.class).setMaxResults(1)
                    .setParameter("strNUMEROSECURITESOCIAL", num).getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    private void updateAyantDroit(ClientDTO clientDTO, TClient client, String oldNum) {
        TAyantDroit ayantDroit = findAyantDroitByNum(oldNum);
        ayantDroit.setDtUPDATED(new Date());
        ayantDroit.setStrSTATUT(Constant.STATUT_ENABLE);
        ayantDroit.setLgRISQUEID(findRisqueById(clientDTO.getLgRISQUEID()));
        ayantDroit.setLgCATEGORIEAYANTDROITID(findCateAyantById(clientDTO.getLgCATEGORIEAYANTDROITID()));
        ayantDroit.setStrSEXE(clientDTO.getStrSEXE());
        ayantDroit.setStrFIRSTNAME(clientDTO.getStrFIRSTNAME().toUpperCase());
        ayantDroit.setStrLASTNAME(clientDTO.getStrLASTNAME().toUpperCase());
        ayantDroit.setStrNUMEROSECURITESOCIAL(client.getStrNUMEROSECURITESOCIAL());
        try {
            ayantDroit.setDtNAISSANCE(dateFormat.parse(clientDTO.getDtNAISSANCE()));
        } catch (Exception e) {
        }
        em.persist(ayantDroit);
    }

    private TCompteClient createCompteClient(ClientDTO clientDTO, TClient tc) {
        TCompteClient oTCompteClient = new TCompteClient();
        oTCompteClient.setLgCOMPTECLIENTID(UUID.randomUUID().toString());
        oTCompteClient.setStrCODECOMPTECLIENT("");

        oTCompteClient.setDblQUOTACONSOMENSUELLE(clientDTO.getDblQUOTACONSOMENSUELLE().doubleValue());
        oTCompteClient.setDblPLAFOND(-1.0);
        if (clientDTO.getDbPLAFONDENCOURS() > 0) {
            oTCompteClient.setDblPLAFOND(clientDTO.getDbPLAFONDENCOURS().doubleValue());
        }
        oTCompteClient.setPKey(tc.getLgCLIENTID());
        oTCompteClient.setDblCAUTION(-1.0);
        oTCompteClient.setDecBalanceInDisponible(0);
        oTCompteClient.setDecbalanceDisponible(0);
        oTCompteClient.setDecBalance(0.0);
        oTCompteClient.setStrTYPE("CLIENT");
        oTCompteClient.setStrSTATUT(Constant.STATUT_ENABLE);
        oTCompteClient.setDtCREATED(new Date());
        oTCompteClient.setLgCLIENTID(tc);
        oTCompteClient.setDtUPDATED(new Date());
        oTCompteClient.setDtEffective(new Date());
        em.persist(oTCompteClient);
        return oTCompteClient;
    }

    private TCompteClient findByClientId(String clientId) {
        try {
            return (TCompteClient) em.createQuery("SELECT o FROM TCompteClient o WHERE o.lgCLIENTID.lgCLIENTID=?1 ")
                    .setParameter(1, clientId).setMaxResults(1).getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    private TCompteClient updateCompteClient(ClientDTO clientDTO, TClient tc) {
        TCompteClient OTCompteClient = findByClientId(tc.getLgCLIENTID());
        OTCompteClient.setStrCODECOMPTECLIENT("");
        OTCompteClient.setDblQUOTACONSOMENSUELLE(clientDTO.getDblQUOTACONSOMENSUELLE().doubleValue());
        OTCompteClient.setDblPLAFOND(-1.0);
        if (clientDTO.getDbPLAFONDENCOURS() > 0) {

            OTCompteClient.setDblPLAFOND(clientDTO.getDbPLAFONDENCOURS().doubleValue());
        }
        OTCompteClient.setPKey(tc.getLgCLIENTID());
        OTCompteClient.setDblCAUTION(-1.0);
        OTCompteClient.setDecBalanceInDisponible(0);
        OTCompteClient.setDecbalanceDisponible(0);
        OTCompteClient.setStrTYPE("");
        OTCompteClient.setStrSTATUT(Constant.STATUT_ENABLE);
        OTCompteClient.setDtUPDATED(new Date());

        em.merge(OTCompteClient);
        return OTCompteClient;
    }

    /**
     * Lien du compte vers cet organisme, actif ou retire ; null s'il n'y en a jamais eu. Un lien retire reste en base
     * et la contrainte un_compte_client_tp n'en admet qu'un par compte et organisme : le recreer faisait echouer tout
     * l'enregistrement de la fiche (« rien n'a ete enregistre »). Il est repris, avec sa consommation cumulee.
     */
    private TCompteClientTiersPayant lienExistant(TCompteClient compte, TTiersPayant organisme) {
        if (compte == null || organisme == null) {
            return null;
        }
        List<TCompteClientTiersPayant> l = getEmg().createQuery(
                "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCOMPTECLIENTID = ?1 AND o.lgTIERSPAYANTID.lgTIERSPAYANTID = ?2",
                TCompteClientTiersPayant.class).setParameter(1, compte.getLgCOMPTECLIENTID())
                .setParameter(2, organisme.getLgTIERSPAYANTID()).setMaxResults(1).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /** Lien a remplir : celui qui existe deja, sinon un nouveau, sans consommation. */
    private TCompteClientTiersPayant lienARemplir(TCompteClientTiersPayant existant) {
        if (existant != null) {
            return existant;
        }
        TCompteClientTiersPayant lien = new TCompteClientTiersPayant(UUID.randomUUID().toString());
        lien.setDtCREATED(new Date());
        lien.setDblQUOTACONSOMENSUELLE(0);
        return lien;
    }

    /**
     * Meme regle qu'apres une vente : un lien repris garde sa consommation, il reste bloque si le plafond est atteint.
     */
    private static boolean sousPlafond(TCompteClientTiersPayant lien) {
        return lien.getDbPLAFONDENCOURS() == null || lien.getDbPLAFONDENCOURS() <= 0
                || lien.getDbCONSOMMATIONMENSUELLE() == null
                || lien.getDbPLAFONDENCOURS().compareTo(lien.getDbCONSOMMATIONMENSUELLE()) > 0;
    }

    /** Identifiant perime : le lien retire designe un autre organisme que celui de la fiche. */
    private static boolean autreOrganismeRetire(TCompteClientTiersPayant lien, TiersPayantParams p) {
        return !actif(lien) && StringUtils.isNotBlank(p.getLgTIERSPAYANTID()) && lien.getLgTIERSPAYANTID() != null
                && !p.getLgTIERSPAYANTID().equals(lien.getLgTIERSPAYANTID().getLgTIERSPAYANTID());
    }

    private void enregistrerLien(TCompteClientTiersPayant lien, boolean nouveau) {
        if (nouveau) {
            getEmg().persist(lien);
        } else {
            getEmg().merge(lien);
        }
    }

    private void createComptClientTierspayant(ClientDTO cdto, TCompteClient oTCompteClient, TTiersPayant p) {
        TCompteClientTiersPayant existant = lienExistant(oTCompteClient, p);
        TCompteClientTiersPayant oTCompteClientTiersPayant = lienARemplir(existant);
        oTCompteClientTiersPayant.setStrSTATUT(Constant.STATUT_ENABLE);
        oTCompteClientTiersPayant.setStrNUMEROSECURITESOCIAL(cdto.getStrNUMEROSECURITESOCIAL());
        // audit M1 : un carnet n'est jamais le regime obligatoire du client
        oTCompteClientTiersPayant.setBISRO(!estCarnet(p));
        oTCompteClientTiersPayant.setBIsAbsolute(cdto.isbIsAbsolute());
        oTCompteClientTiersPayant.setDtUPDATED(new Date());
        oTCompteClientTiersPayant.setLgCOMPTECLIENTID(oTCompteClient);
        oTCompteClientTiersPayant.setLgTIERSPAYANTID(p);
        oTCompteClientTiersPayant.setIntPOURCENTAGE(cdto.getIntPOURCENTAGE());
        oTCompteClientTiersPayant.setIntPRIORITY(cdto.getIntPRIORITY());
        oTCompteClientTiersPayant.setDbPLAFONDENCOURS(0);
        oTCompteClientTiersPayant.setDblQUOTACONSOVENTE(0.0);
        oTCompteClientTiersPayant.setIsCapped(Boolean.FALSE);
        if (cdto.getDbPLAFONDENCOURS() > 0) {
            oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
            oTCompteClientTiersPayant.setDbPLAFONDENCOURS(cdto.getDbPLAFONDENCOURS());
        }
        // Plafond par vente : la valeur saisie sur le client prime ; a defaut, celle
        // predefinie sur la fiche de l'organisme ; sinon zero, qui veut dire aucun plafond.
        double plafondInitial = rest.service.calculation.PlafondsTiersPayant
                .plafondInitialDuLien(cdto.getDblQUOTACONSOMENSUELLE(), p.getDblPLAFONDVENTE());
        oTCompteClientTiersPayant.setDblPLAFOND(plafondInitial);
        if (plafondInitial > 0) {
            oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
        }
        oTCompteClientTiersPayant.setBCANBEUSE(sousPlafond(oTCompteClientTiersPayant));
        enregistrerLien(oTCompteClientTiersPayant, existant == null);
    }

    private void createComptClientTierspayant(List<TiersPayantParams> tiersPayants, TCompteClient oTCompteClient) {
        tiersPayants.forEach(p -> {
            TCompteClientTiersPayant oTCompteClientTiersPayant = new TCompteClientTiersPayant(
                    UUID.randomUUID().toString());
            oTCompteClientTiersPayant.setStrSTATUT(Constant.STATUT_ENABLE);
            oTCompteClientTiersPayant.setStrNUMEROSECURITESOCIAL(p.getNumSecurity());
            oTCompteClientTiersPayant.setBCANBEUSE(Boolean.TRUE);
            oTCompteClientTiersPayant.setBIsAbsolute(p.isbIsAbsolute());
            oTCompteClientTiersPayant.setDtCREATED(new Date());
            oTCompteClientTiersPayant.setDtUPDATED(oTCompteClientTiersPayant.getDtCREATED());
            TTiersPayant tiersPayant = findTiersPayantById(p.getLgTIERSPAYANTID());
            oTCompteClientTiersPayant.setLgCOMPTECLIENTID(oTCompteClient);
            oTCompteClientTiersPayant.setLgTIERSPAYANTID(tiersPayant);
            oTCompteClientTiersPayant.setIntPOURCENTAGE(p.getTaux());
            oTCompteClientTiersPayant.setIntPRIORITY(p.getOrder());
            oTCompteClientTiersPayant.setDbPLAFONDENCOURS(0);
            oTCompteClientTiersPayant.setDblQUOTACONSOVENTE(0.0);
            oTCompteClientTiersPayant.setIsCapped(Boolean.FALSE);
            oTCompteClientTiersPayant.setDblQUOTACONSOMENSUELLE(0);
            if (p.getDbPLAFONDENCOURS() > 0) {
                oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
                oTCompteClientTiersPayant.setDbPLAFONDENCOURS(p.getDbPLAFONDENCOURS());
            }
            // Plafond par vente : valeur du client, sinon celle predefinie par l'organisme.
            double plafondInitial = rest.service.calculation.PlafondsTiersPayant.plafondInitialDuLien(
                    p.getDblQUOTACONSOMENSUELLE(), tiersPayant != null ? tiersPayant.getDblPLAFONDVENTE() : null);
            oTCompteClientTiersPayant.setDblPLAFOND(plafondInitial);
            if (plafondInitial > 0) {
                oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
            }
            em.persist(oTCompteClientTiersPayant);

        });
    }

    private void findAndUpdate(TCompteClientTiersPayant oTCompteClientTiersPayant, ClientDTO cdto) {
        oTCompteClientTiersPayant.setStrSTATUT(Constant.STATUT_ENABLE);
        oTCompteClientTiersPayant.setStrNUMEROSECURITESOCIAL(cdto.getStrNUMEROSECURITESOCIAL());
        oTCompteClientTiersPayant.setBISRO(Boolean.TRUE);
        oTCompteClientTiersPayant.setBIsAbsolute(cdto.isbIsAbsolute());
        oTCompteClientTiersPayant.setDtUPDATED(new Date());
        oTCompteClientTiersPayant.setLgTIERSPAYANTID(findTiersPayantById(cdto.getLgTIERSPAYANTID()));
        oTCompteClientTiersPayant.setIntPOURCENTAGE(cdto.getIntPOURCENTAGE());
        oTCompteClientTiersPayant.setIntPRIORITY(cdto.getIntPRIORITY());
        oTCompteClientTiersPayant.setDbPLAFONDENCOURS(0);
        oTCompteClientTiersPayant.setIsCapped(Boolean.FALSE);
        oTCompteClientTiersPayant.setDblQUOTACONSOMENSUELLE(0);
        // Zone videe a l'ecran = zero enregistre : l'ancien plafond ne survit plus a sa
        // suppression pendant la modification (il restait en base et continuait de plafonner).
        oTCompteClientTiersPayant.setDblPLAFOND(0.0);
        if (cdto.getDbPLAFONDENCOURS() > 0) {
            oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
            oTCompteClientTiersPayant.setDbPLAFONDENCOURS(cdto.getDbPLAFONDENCOURS());
        }
        if (cdto.getDblQUOTACONSOMENSUELLE() > 0) {
            oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
            oTCompteClientTiersPayant.setDblPLAFOND(Double.valueOf(cdto.getDblQUOTACONSOMENSUELLE()));
        }
        em.merge(oTCompteClientTiersPayant);
    }

    private void updateComptClientTierspayant(ClientDTO cdto, TTiersPayant p) {
        TCompteClientTiersPayant oTCompteClientTiersPayant = getEmg().find(TCompteClientTiersPayant.class,
                cdto.getCompteTp());
        oTCompteClientTiersPayant.setStrSTATUT(Constant.STATUT_ENABLE);
        oTCompteClientTiersPayant.setStrNUMEROSECURITESOCIAL(cdto.getStrNUMEROSECURITESOCIAL());
        oTCompteClientTiersPayant.setBISRO(Boolean.TRUE);
        oTCompteClientTiersPayant.setBIsAbsolute(cdto.isbIsAbsolute());
        oTCompteClientTiersPayant.setDtUPDATED(new Date());
        oTCompteClientTiersPayant.setLgTIERSPAYANTID(p);
        oTCompteClientTiersPayant.setIntPOURCENTAGE(cdto.getIntPOURCENTAGE());
        oTCompteClientTiersPayant.setIntPRIORITY(cdto.getIntPRIORITY());
        oTCompteClientTiersPayant.setDbPLAFONDENCOURS(0);
        oTCompteClientTiersPayant.setIsCapped(Boolean.FALSE);
        oTCompteClientTiersPayant.setDblQUOTACONSOMENSUELLE(0);
        // Meme regle que findAndUpdate : la zone videe enregistre zero, rien ne survit.
        oTCompteClientTiersPayant.setDblPLAFOND(0.0);
        if (cdto.getDbPLAFONDENCOURS() > 0) {
            oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
            oTCompteClientTiersPayant.setDbPLAFONDENCOURS(cdto.getDbPLAFONDENCOURS());
        }
        if (cdto.getDblQUOTACONSOMENSUELLE() > 0) {
            oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
            oTCompteClientTiersPayant.setDblPLAFOND(Double.valueOf(cdto.getDblQUOTACONSOMENSUELLE()));
        }
        getEmg().merge(oTCompteClientTiersPayant);
    }

    private TCompteClientTiersPayant findTCompteClientTiersPayantById(String id) {
        try {
            if (StringUtils.isBlank(id)) {
                return null; // find(null) marquerait la transaction pour annulation (audit N8)
            }
            return em.find(TCompteClientTiersPayant.class, id);
        } catch (Exception e) {
            return null;
        }
    }

    private void updateComptClientTierspayant(List<TiersPayantParams> tiersPayants, TCompteClient oCompteClient) {
        tiersPayants.forEach(p -> {
            TCompteClientTiersPayant oTCompteClientTiersPayant = findTCompteClientTiersPayantById(p.getCompteTp());
            if (oTCompteClientTiersPayant != null
                    && !oCompteClient.equals(oTCompteClientTiersPayant.getLgCOMPTECLIENTID())) {
                return; // lien d'un autre client : jamais touche
            }
            if (oTCompteClientTiersPayant == null || autreOrganismeRetire(oTCompteClientTiersPayant, p)) {
                oTCompteClientTiersPayant = lienExistant(oCompteClient, findTiersPayantById(p.getLgTIERSPAYANTID()));
            }
            if (oTCompteClientTiersPayant == null || !actif(oTCompteClientTiersPayant)) {
                // assurance ajoutee, ou remise apres un retrait : meme lien, valeurs de la fiche
                boolean nouveau = oTCompteClientTiersPayant == null;
                TTiersPayant tiersPayant = nouveau || oTCompteClientTiersPayant.getLgTIERSPAYANTID() == null
                        ? findTiersPayantById(p.getLgTIERSPAYANTID()) : oTCompteClientTiersPayant.getLgTIERSPAYANTID();
                oTCompteClientTiersPayant = lienARemplir(oTCompteClientTiersPayant);
                oTCompteClientTiersPayant.setBISRO(Boolean.FALSE);
                oTCompteClientTiersPayant.setStrSTATUT(Constant.STATUT_ENABLE);
                oTCompteClientTiersPayant.setStrNUMEROSECURITESOCIAL(p.getNumSecurity());
                oTCompteClientTiersPayant.setBIsAbsolute(p.isbIsAbsolute());
                oTCompteClientTiersPayant.setDtUPDATED(new Date());
                oTCompteClientTiersPayant.setLgCOMPTECLIENTID(oCompteClient);
                oTCompteClientTiersPayant.setLgTIERSPAYANTID(tiersPayant);
                oTCompteClientTiersPayant.setIntPOURCENTAGE(p.getTaux());
                oTCompteClientTiersPayant.setIntPRIORITY(p.getOrder());
                oTCompteClientTiersPayant.setDbPLAFONDENCOURS(0);
                oTCompteClientTiersPayant.setIsCapped(Boolean.FALSE);
                if (p.getDbPLAFONDENCOURS() > 0) {
                    oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
                    oTCompteClientTiersPayant.setDbPLAFONDENCOURS(p.getDbPLAFONDENCOURS());
                }
                // Plafond par vente : valeur du client, sinon celle predefinie par l'organisme.
                double plafondInitial = rest.service.calculation.PlafondsTiersPayant.plafondInitialDuLien(
                        p.getDblQUOTACONSOMENSUELLE(), tiersPayant != null ? tiersPayant.getDblPLAFONDVENTE() : null);
                oTCompteClientTiersPayant.setDblPLAFOND(plafondInitial);
                if (plafondInitial > 0) {
                    oTCompteClientTiersPayant.setIsCapped(Boolean.TRUE);
                }
                oTCompteClientTiersPayant.setBCANBEUSE(sousPlafond(oTCompteClientTiersPayant));
                enregistrerLien(oTCompteClientTiersPayant, nouveau);
            } else {
                /*
                 * Retours de recette du 28/10 : taux, matricule et priorite d'une assurance complementaire deja
                 * rattachee se modifient dans la fiche (ils etaient ignores). La priorite 1 reste a la principale ; les
                 * doublons eventuels sont departages ensuite (prioritesUniques).
                 */
                if (p.getTaux() > 0 && p.getTaux() <= 100) {
                    oTCompteClientTiersPayant.setIntPOURCENTAGE(p.getTaux());
                }
                if (StringUtils.isNotBlank(p.getNumSecurity())) {
                    oTCompteClientTiersPayant.setStrNUMEROSECURITESOCIAL(p.getNumSecurity());
                }
                if (p.getOrder() >= 2 && !Boolean.TRUE.equals(oTCompteClientTiersPayant.getBISRO())) {
                    oTCompteClientTiersPayant.setIntPRIORITY(p.getOrder());
                }
                oTCompteClientTiersPayant.setDtUPDATED(new Date());
                em.merge(oTCompteClientTiersPayant);
            }

        });
    }

    private boolean compteClientTpHasSales(String id) {
        try {
            TypedQuery<TPreenregistrementCompteClientTiersPayent> tq = em.createQuery(
                    "SELECT o FROM TPreenregistrementCompteClientTiersPayent o WHERE o.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTTIERSPAYANTID=?1 AND o.strSTATUT='enable'",
                    TPreenregistrementCompteClientTiersPayent.class);
            tq.setParameter(1, id);
            return !tq.getResultList().isEmpty();
        } catch (Exception e) {
            return false;
        }
    }

    private void createAyantDroit(ClientDTO clientDTO, TClient client) {
        TAyantDroit ayantDroit = new TAyantDroit(client.getLgCLIENTID());
        ayantDroit.setDtCREATED(new Date());
        ayantDroit.setDtUPDATED(ayantDroit.getDtCREATED());
        ayantDroit.setStrSTATUT(Constant.STATUT_ENABLE);
        ayantDroit.setLgCLIENTID(client);
        ayantDroit.setLgRISQUEID(findRisqueById(clientDTO.getLgRISQUEID()));
        ayantDroit.setLgCATEGORIEAYANTDROITID(findCateAyantById(clientDTO.getLgCATEGORIEAYANTDROITID()));
        ayantDroit.setStrSEXE(clientDTO.getStrSEXE());
        ayantDroit.setStrFIRSTNAME(clientDTO.getStrFIRSTNAME());
        ayantDroit.setStrLASTNAME(clientDTO.getStrLASTNAME());
        ayantDroit.setStrCODEINTERNE(client.getStrCODEINTERNE());
        ayantDroit.setStrNUMEROSECURITESOCIAL(client.getStrNUMEROSECURITESOCIAL());
        try {
            ayantDroit.setDtNAISSANCE(dateFormat.parse(clientDTO.getDtNAISSANCE()));
        } catch (Exception e) {
        }
        em.persist(ayantDroit);
    }

    private TCompteClientTiersPayant findByClientTiersPayantId(String clientId, String tiersPayantId) {
        try {
            return em.createQuery(
                    "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID=?1 AND o.strNUMEROSECURITESOCIAL =?2 ",
                    TCompteClientTiersPayant.class).setParameter(1, clientId).setParameter(2, tiersPayantId)
                    .setMaxResults(1).getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    private TCompteClientTiersPayant findByClientTiersPayantId(String clientId, String statut, int priority) {
        try {
            return getEmg().createQuery(
                    "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID=?1 AND o.strSTATUT =?2 AND o.intPRIORITY=?3 ",
                    TCompteClientTiersPayant.class).setParameter(1, clientId).setParameter(2, statut)
                    .setParameter(3, priority).setMaxResults(1).getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    /**
     *
     * @param clientId
     * @param query
     *
     * @return
     */
    @Override
    public List<AyantDroitDTO> findAyantDroitByClientId(String clientId, String query) {
        try {
            EntityManager emg = this.getEmg();
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TAyantDroit> cq = cb.createQuery(TAyantDroit.class);
            Root<TAyantDroit> root = cq.from(TAyantDroit.class);
            cq.select(root).orderBy(cb.asc(root.get(TAyantDroit_.strFIRSTNAME)));
            predicates.add(cb.and(cb.equal(root.get(TAyantDroit_.strSTATUT), Constant.STATUT_ENABLE)));
            predicates.add(cb.and(cb.equal(root.get(TAyantDroit_.lgCLIENTID).get(TClient_.lgCLIENTID), clientId)));
            if (query != null && !query.equals("")) {
                predicates.add(cb.or(cb.like(root.get(TAyantDroit_.strFIRSTNAME), query + "%"),
                        cb.like(root.get(TAyantDroit_.strLASTNAME), query + "%"),
                        cb.like(root.get(TAyantDroit_.strNUMEROSECURITESOCIAL), query + "%")));
            }
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = emg.createQuery(cq);
            List<TAyantDroit> ayantDroits = q.getResultList();
            return ayantDroits.stream().map(AyantDroitDTO::new).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject addAyantDroitToClient(AyantDroitDTO dto) throws JSONException {
        JSONObject json = new JSONObject();

        try {
            TAyantDroit ayantDroit = new TAyantDroit(UUID.randomUUID().toString());
            ayantDroit.setDtCREATED(new Date());
            ayantDroit.setDtUPDATED(new Date());
            ayantDroit.setStrSTATUT(Constant.STATUT_ENABLE);
            ayantDroit.setLgCLIENTID(findById(dto.getLgCLIENTID()));
            ayantDroit.setLgRISQUEID(findRisqueById(dto.getLgRISQUEID()));
            ayantDroit.setLgCATEGORIEAYANTDROITID(findCateAyantById(dto.getLgCATEGORIEAYANTDROITID()));
            ayantDroit.setStrSEXE(dto.getStrSEXE());
            ayantDroit.setStrFIRSTNAME(dto.getStrFIRSTNAME());
            ayantDroit.setStrLASTNAME(dto.getStrLASTNAME());
            ayantDroit.setStrCODEINTERNE(DateConverter.getShortId(6));
            ayantDroit.setStrNUMEROSECURITESOCIAL(dto.getStrNUMEROSECURITESOCIAL());
            try {
                ayantDroit.setDtNAISSANCE(dateFormat.parse(dto.getDtNAISSANCE()));
            } catch (Exception e) {
            }
            em.persist(ayantDroit);
            AyantDroitDTO data = new AyantDroitDTO(ayantDroit);
            LOG.log(Level.INFO, "{0}", data);
            json.put("success", true).put("data", new JSONObject(data));
            return json;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false).put("msg", "L'ajout de l'ayant droit a échoué");
            return json;
        }
    }

    @Override
    public JSONObject findClientAssuranceById(String clientId, String venteId) throws JSONException {
        try {

            TClient cl = this.getEmg().find(TClient.class, clientId);
            return new JSONObject().put("success", true).put("data",
                    new JSONObject(new ClientDTO(cl, findTiersPayantByClientId(clientId),
                            ventesAssuranceByClientId(clientId, venteId), findAyantDroitByClientId(clientId))));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "-- findClientAssuranceById ---- ", e);
            return new JSONObject().put("success", false).put("msg", "Client avec cet idendifient n'existe pas ");
        }
    }

    private List<TiersPayantParams> ventesAssuranceByClientId(String clientId, String venteId) {
        try {
            TypedQuery<TPreenregistrementCompteClientTiersPayent> tq = em.createQuery(
                    "SELECT o FROM TPreenregistrementCompteClientTiersPayent o WHERE o.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID=?1 AND o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?2  ",
                    TPreenregistrementCompteClientTiersPayent.class).setParameter(1, clientId).setParameter(2, venteId);
            return tq.getResultList().stream().map(TiersPayantParams::new).collect(Collectors.toList());
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    @Override
    public List<ClientDTO> clientDifferes(String query, String empl) {
        try {
            EntityManager emg = this.getEmg();
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TClient> cq = cb.createQuery(TClient.class);
            Root<TPreenregistrementCompteClient> root = cq.from(TPreenregistrementCompteClient.class);
            cq.select(root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID).get(TCompteClient_.lgCLIENTID))
                    .distinct(true);
            predicates.add(
                    cb.and(cb.equal(root.get(TPreenregistrementCompteClient_.strSTATUT), Constant.STATUT_IS_CLOSED)));
            predicates.add(cb.and(cb.equal(root.get(TPreenregistrementCompteClient_.lgUSERID)
                    .get(TUser_.lgEMPLACEMENTID).get(TEmplacement_.lgEMPLACEMENTID), empl)));
            predicates.add(cb.and(cb.greaterThan(root.get(TPreenregistrementCompteClient_.intPRICERESTE), 0)));
            if (query != null && !query.equals("")) {
                predicates
                        .add(cb.or(
                                cb.like(root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                                        .get(TCompteClient_.lgCLIENTID).get(TClient_.strFIRSTNAME), query + "%"),
                                cb.like(root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                                        .get(TCompteClient_.lgCLIENTID).get(TClient_.strLASTNAME), query + "%"),
                                cb.like(cb.concat(
                                        cb.concat(
                                                root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                                                        .get(TCompteClient_.lgCLIENTID).get(TClient_.strFIRSTNAME),
                                                " "),
                                        root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                                                .get(TCompteClient_.lgCLIENTID).get(TClient_.strLASTNAME)),
                                        query + "%")));
            }
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TClient> q = emg.createQuery(cq);
            return q.getResultList().stream().map(ClientDTO::new).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<ClientDTO> clientDiffere(String query, String empl) {
        try {
            EntityManager emg = this.getEmg();
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TClient> cq = cb.createQuery(TClient.class);
            Root<TPreenregistrementCompteClient> root = cq.from(TPreenregistrementCompteClient.class);
            cq.select(root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID).get(TCompteClient_.lgCLIENTID))
                    .distinct(true);
            predicates.add(
                    cb.and(cb.equal(root.get(TPreenregistrementCompteClient_.strSTATUT), Constant.STATUT_IS_CLOSED)));
            predicates.add(cb.and(cb.equal(root.get(TPreenregistrementCompteClient_.lgUSERID)
                    .get(TUser_.lgEMPLACEMENTID).get(TEmplacement_.lgEMPLACEMENTID), empl)));

            if (query != null && !query.equals("")) {
                predicates
                        .add(cb.or(
                                cb.like(root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                                        .get(TCompteClient_.lgCLIENTID).get(TClient_.strFIRSTNAME), query + "%"),
                                cb.like(root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                                        .get(TCompteClient_.lgCLIENTID).get(TClient_.strLASTNAME), query + "%"),
                                cb.like(cb.concat(
                                        cb.concat(
                                                root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                                                        .get(TCompteClient_.lgCLIENTID).get(TClient_.strFIRSTNAME),
                                                " "),
                                        root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                                                .get(TCompteClient_.lgCLIENTID).get(TClient_.strLASTNAME)),
                                        query + "%")));
            }
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TClient> q = emg.createQuery(cq);
            return q.getResultList().stream().map(ClientDTO::new).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    /*
     * modification du client à la vente avec un tiers payant different
     */
    private TClient updateClientCarnet(ClientDTO client, TClient tc, TTiersPayant p, TCompteClientTiersPayant old) {
        try {
            tc = updateClient(client, tc);
            TCompteClient oTCompteClient = updateCompteClient(client, tc);
            if (estCarnet(old.getLgTIERSPAYANTID())) {
                // changement de carnet : l'ancien carnet est remplace (comportement historique)
                createComptClientTierspayant(client, oTCompteClient, p);
                desabledCompteClientTiersPayant(old);
                return tc;
            }
            /*
             * Audit M1 (reproduit le 25/10) : associer un carnet a un client ASSURE desactivait son assurance et
             * faisait du carnet son RO. L'assurance reste telle quelle ; le carnet est ajoute, non RO, en priorite
             * libre suivante (ou le lien existant vers ce carnet est reactive).
             */
            List<TCompteClientTiersPayant> liens = findTCompteClientTiersPayanCompteClient(
                    oTCompteClient.getLgCOMPTECLIENTID());
            createComptClientTierspayant(tc, oTCompteClient,
                    client.getIntPOURCENTAGE() == null ? 100 : client.getIntPOURCENTAGE(), p, false,
                    prochainePriorite(liens));
            return tc;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    /**
     * Changement du regime obligatoire depuis la fiche client (vente assurance, « Modifier infos client »).
     *
     * <p>
     * Point 21 (28/10) : l'ancien RO etait supprime (statut delete, priorite -1) et le nouveau organisme recevait un
     * second lien s'il etait deja rattache en complementaire. L'ancien RO reste actif, non RO, en priorite libre
     * suivante ; le lien existant vers le nouvel organisme (actif ou supprime) est repris et devient RO.
     * </p>
     */
    private void changerRo(ClientDTO client, TCompteClient compte, TTiersPayant p, TCompteClientTiersPayant ancienRo) {
        List<TCompteClientTiersPayant> liens = findTCompteClientTiersPayanCompteClient(compte.getLgCOMPTECLIENTID());
        java.util.Optional<TCompteClientTiersPayant> existant = liens.stream()
                .filter(l -> p.equals(l.getLgTIERSPAYANTID()))
                .sorted(Comparator.comparing((TCompteClientTiersPayant l) -> !actif(l))).findFirst();
        ancienRo.setBISRO(Boolean.FALSE);
        if (Integer.valueOf(Constant.TIERS_PAYANT_PRINCIPAL).equals(ancienRo.getIntPRIORITY())) {
            /* seul un ancien principal libere la priorite 1 ; un lien de repli (capitale, 02/12) garde la sienne */
            ancienRo.setIntPRIORITY(prochainePriorite(liens));
        }
        ancienRo.setDtUPDATED(new Date());
        getEmg().merge(ancienRo);
        if (existant.isPresent()) {
            client.setCompteTp(existant.get().getLgCOMPTECLIENTTIERSPAYANTID());
            updateComptClientTierspayant(client, p);
            existant.get().setBISRO(!estCarnet(p));
        } else {
            createComptClientTierspayant(client, compte, p);
        }
    }

    /**
     * Point 21 (28/10) : une priorite n'est portee que par un seul lien actif du compte, et jamais inferieure a 1. Le
     * RO garde la sienne, puis les liens qui existaient avant l'enregistrement, puis les plus anciens ; les autres
     * prennent la priorite libre suivante.
     */
    private void prioritesUniques(TCompteClient compte, Set<String> liensExistants) {
        List<TCompteClientTiersPayant> actifs = findTCompteClientTiersPayanCompteClient(compte.getLgCOMPTECLIENTID())
                .stream().filter(ClientServiceImpl::actif)
                .sorted(Comparator.comparing((TCompteClientTiersPayant l) -> !Boolean.TRUE.equals(l.getBISRO()))
                        .thenComparing(l -> !liensExistants.contains(l.getLgCOMPTECLIENTTIERSPAYANTID()))
                        .thenComparing(TCompteClientTiersPayant::getDtCREATED,
                                Comparator.nullsLast(Comparator.naturalOrder())))
                .collect(Collectors.toList());
        Set<Integer> prises = new java.util.HashSet<>();
        List<TCompteClientTiersPayant> aReclasser = new ArrayList<>();
        for (TCompteClientTiersPayant lien : actifs) {
            Integer priorite = lien.getIntPRIORITY();
            if (priorite == null || priorite < 1 || !prises.add(priorite)) {
                aReclasser.add(lien);
            }
        }
        int suivante = 1;
        for (TCompteClientTiersPayant lien : aReclasser) {
            while (prises.contains(suivante)) {
                suivante++;
            }
            lien.setIntPRIORITY(suivante);
            lien.setDtUPDATED(new Date());
            prises.add(suivante);
            getEmg().merge(lien);
        }
    }

    private void desabledCompteClientTiersPayant(TCompteClientTiersPayant oTCompteClientTiersPayant) {
        oTCompteClientTiersPayant.setStrSTATUT(Constant.STATUT_DELETE);
        oTCompteClientTiersPayant.setIntPRIORITY(-1);
        getEmg().merge(oTCompteClientTiersPayant);
    }

    @Override
    public JSONObject updateOrCreateClientAssurance(ClientDTO client) throws JSONException {
        JSONObject json = new JSONObject();

        try {
            String tauxInvalide = controleTauxTiersPayants(client);
            if (tauxInvalide != null) {
                return json.put("success", false).put("msg", tauxInvalide);
            }
            // plan du 21/11, point 7 : telephone controle (numero ivoirien) et normalise avant l'enregistrement
            String telephoneInvalide = controleTelephone(client);
            if (telephoneInvalide != null) {
                return json.put("success", false).put("msg", telephoneInvalide);
            }
            // Espaces de fin retires cote serveur, avant tout controle : sans cela « KONAN »
            // et « KONAN » restaient deux clients distincts pour le controle d'unicite.
            normaliserIdentite(client);
            TClient tc = findById(client.getLgCLIENTID());
            TTiersPayant p = findTiersPayantById(client.getLgTIERSPAYANTID());
            if (p == null) {
                json.put("success", false).put("msg", "Veuillez sélectionner un tiers-payant valide");
                return json;
            }
            if (tc == null && !Constant.STATUT_ENABLE.equals(p.getStrSTATUT())) {
                return json.put("success", false).put("msg", ORGANISME_INACTIF);
            }
            if (tc == null) {
                if (!StringUtils.isEmpty(client.getStrNUMEROSECURITESOCIAL())) {
                    if (doesNumeroSecuriteSocialExist(client.getStrNUMEROSECURITESOCIAL(), p)) {
                        json.put("success", false).put("msg",
                                "Le numéro de sécurité :: [<span style=\"color: blue; \"> "
                                        + client.getStrNUMEROSECURITESOCIAL()
                                        + " </span>] est déjà utilisé dans le système");
                        return json;
                    }
                }

                JSONObject doublon = avertissementDoublon(client);
                if (doublon != null) {
                    return doublon;
                }
                tc = createClient(client);
                TCompteClient compteClient = createCompteClient(client, tc);
                createAyantDroit(client, tc);
                createComptClientTierspayant(client, compteClient, p);
                createComptClientTierspayant(client.getTiersPayants(), compteClient);
                prioritesUniques(compteClient, Collections.emptySet());
            } else {
                if (!StringUtils.isEmpty(client.getStrNUMEROSECURITESOCIAL())) {
                    if (!client.getStrNUMEROSECURITESOCIAL().trim().equals(tc.getStrNUMEROSECURITESOCIAL().trim())) {
                        if (doesNumeroSecuriteSocialExist(client.getStrNUMEROSECURITESOCIAL(), p)) {
                            json.put("success", false).put("msg",
                                    "Le numéro de sécurité :: [<span style=\"color: blue; \"> "
                                            + client.getStrNUMEROSECURITESOCIAL()
                                            + " </span>] est déjà utilisé dans le système");
                            return json;
                        }
                    }
                }
                String oldNum = tc.getStrNUMEROSECURITESOCIAL();
                TCompteClientTiersPayant oltp = findByClientTiersPayantId(client.getLgCLIENTID(),
                        Constant.STATUT_ENABLE, Constant.TIERS_PAYANT_PRINCIPAL);
                if (oltp == null) {
                    /*
                     * Capitale, 02/12 : aucun lien actif en priorite 1 (ancienne principale supprimee sans reprise de
                     * sa priorite). La fiche plantait (NullPointerException). Le lien actif qui en tient lieu est
                     * repris ; l'assurance choisie dans la fenetre devient la principale, en priorite 1.
                     */
                    oltp = principalDeRepli(getClientTiersPayants(client.getLgCLIENTID()));
                    if (oltp == null) {
                        return json.put("success", false).put("msg", SANS_ASSURANCE_ACTIVE);
                    }
                    client.setIntPRIORITY(Constant.TIERS_PAYANT_PRINCIPAL);
                }
                TTiersPayant oldltp = oltp.getLgTIERSPAYANTID();
                tc = updateClient(client, tc);
                TCompteClient oTCompteClient = updateCompteClient(client, tc);
                Set<String> liensExistants = findTCompteClientTiersPayanCompteClient(
                        oTCompteClient.getLgCOMPTECLIENTID()).stream().filter(ClientServiceImpl::actif)
                                .map(TCompteClientTiersPayant::getLgCOMPTECLIENTTIERSPAYANTID)
                                .collect(Collectors.toSet());
                if (!oldltp.equals(p)) {
                    changerRo(client, oTCompteClient, p, oltp);
                } else {
                    updateComptClientTierspayant(client, p);
                }

                updateAyantDroit(client, tc, oldNum);

                updateComptClientTierspayant(client.getTiersPayants(), oTCompteClient);
                prioritesUniques(oTCompteClient, liensExistants);
            }
            ClientDTO data = new ClientDTO(findById(tc.getLgCLIENTID()), findTiersPayantByClientId(tc.getLgCLIENTID()),
                    findAyantDroitByClientId(tc.getLgCLIENTID()));
            json.put("success", true).put("data", new JSONObject(data));
            return json;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            // plan « clients assures » (02/11), etape 4 : rien n'est garde d'une creation ou modification en echec
            sessionContext.setRollbackOnly();
            json.put("success", false).put("msg", "Erreur de création du client : rien n'a été enregistré");
            return json;

        }
    }

    /**
     * Plan du 21/11, point 7 : telephone du client assure (fenetre « Modifier infos client »). Absent de l'envoi : rien
     * ne change ; vide : efface ; sinon numero ivoirien exige, enregistre au format local a dix chiffres (meme regle
     * que le client standard, util.TelephoneCi). Rend le message a afficher, ou null si tout est correct.
     */
    static String controleTelephone(ClientDTO client) {
        String saisie = client.getStrTELEPHONE();
        if (saisie == null) {
            /* champ absent de l'envoi (autres ecrans) : le telephone de la fiche n'est pas touche */
            return null;
        }
        if (saisie.trim().isEmpty()) {
            client.setStrTELEPHONE("");
            return null;
        }
        util.TelephoneCi.Resultat t = util.TelephoneCi.controler(saisie);
        if (!t.isValide()) {
            /* le numero saisi n'est ni journalise ni repris dans le message */
            return "Téléphone : numéro invalide. " + util.TelephoneCi.aide();
        }
        client.setStrTELEPHONE(t.getLocal());
        return null;
    }

    /**
     * Demande du 28/10 (point 9) : le pourcentage d'un tiers payant (principal ou complementaire) est compris entre 0
     * et 100 %. Rend le message a afficher, ou null si tout est correct. Un pourcentage absent n'est pas controle ici.
     */
    static String controleTauxTiersPayants(ClientDTO client) {
        Integer principal = client.getIntPOURCENTAGE();
        if (principal != null && (principal > 100 || principal < 0)) {
            return "Le pourcentage du tiers payant principal (" + principal + " %) ne peut pas dépasser 100 %.";
        }
        if (client.getTiersPayants() != null) {
            for (TiersPayantParams t : client.getTiersPayants()) {
                if (t != null && (t.getTaux() > 100 || t.getTaux() < 0)) {
                    return "Le pourcentage du tiers payant " + StringUtils.defaultString(t.getTpFullName()) + " ("
                            + t.getTaux() + " %) ne peut pas dépasser 100 %.";
                }
            }
        }
        return null;
    }

    @Override
    public JSONObject updateCreateClientCarnet(ClientDTO client) throws JSONException {
        JSONObject json = new JSONObject();

        TClient tc;
        try {
            normaliserIdentite(client);
            tc = findById(client.getLgCLIENTID());
            TTiersPayant p = findTiersPayantById(client.getLgTIERSPAYANTID());
            if (p == null) {
                json.put("success", false).put("msg", "Veuillez sélectionner un tiers-payant valide");
                return json;
            }
            if (tc == null && !Constant.STATUT_ENABLE.equals(p.getStrSTATUT())) {
                return json.put("success", false).put("msg", ORGANISME_INACTIF);
            }

            if (tc == null) {
                if (!StringUtils.isEmpty(client.getStrNUMEROSECURITESOCIAL())) {
                    if (doesNumeroSecuriteSocialExist(client.getStrNUMEROSECURITESOCIAL(), p)) {
                        json.put("success", false).put("msg",
                                "Le numéro de sécurité :: [<span style=\"color: blue; \"> "
                                        + client.getStrNUMEROSECURITESOCIAL()
                                        + " </span>] est déjà utilisé dans le système");
                        return json;
                    }
                }
                JSONObject doublon = avertissementDoublon(client);
                if (doublon != null) {
                    return doublon;
                }
                tc = createClientCarnet(client, tc, p);

            } else {
                if (!StringUtils.isEmpty(client.getStrNUMEROSECURITESOCIAL())) {
                    if (!client.getStrNUMEROSECURITESOCIAL().trim().equals(tc.getStrNUMEROSECURITESOCIAL().trim())) {
                        if (doesNumeroSecuriteSocialExist(client.getStrNUMEROSECURITESOCIAL(), p)) {
                            json.put("success", false).put("msg",
                                    "Le numéro de sécurité :: [<span style=\"color: blue; \"> "
                                            + client.getStrNUMEROSECURITESOCIAL()
                                            + " </span>] est déjà utilisé dans le système");
                            return json;
                        }
                    }
                }
                TCompteClientTiersPayant oldTpcm = findByClientTiersPayantId(client.getLgCLIENTID(),
                        Constant.STATUT_ENABLE, Constant.TIERS_PAYANT_PRINCIPAL);
                if (oldTpcm == null) {
                    /*
                     * Capitale, 02/12 : meme garde que pour le client assure (aucun lien actif en priorite 1) ; le
                     * carnet repris devient le principal, en priorite 1
                     */
                    oldTpcm = principalDeRepli(getClientTiersPayants(client.getLgCLIENTID()));
                    if (oldTpcm == null) {
                        return json.put("success", false).put("msg", SANS_ASSURANCE_ACTIVE);
                    }
                    client.setIntPRIORITY(Constant.TIERS_PAYANT_PRINCIPAL);
                }
                TTiersPayant oltp = oldTpcm.getLgTIERSPAYANTID();

                if (!oltp.equals(p)) {
                    updateClientCarnet(client, tc, p, oldTpcm);
                } else {
                    tc = updateClientCarnet(client, tc, oldTpcm);
                }

            }
            ClientDTO data = new ClientDTO(findById(tc.getLgCLIENTID()), findTiersPayantByClientId(tc.getLgCLIENTID()));
            json.put("success", true).put("data", new JSONObject(data));
            return json;
        } catch (Exception e) {
            // L'echec etait avale sans trace : impossible de diagnostiquer un client refuse.
            LOG.log(Level.SEVERE, "creation/modification client", e);
            // plan « clients assures » (02/11), etape 4 : rien n'est garde d'une creation ou modification en echec
            sessionContext.setRollbackOnly();
            json.put("success", false).put("msg", "Erreur de création du client : rien n'a été enregistré");
            return json;

        }
    }

    @Override
    public void updateCompteClientTiersPayantEncourAndPlafond(String venteId) {
        try {
            ventesAssuranceByVenteId(venteId).forEach(x -> {
                TCompteClientTiersPayant tc = x.getLgCOMPTECLIENTTIERSPAYANTID();
                TTiersPayant tp = tc.getLgTIERSPAYANTID();
                tc.setDbCONSOMMATIONMENSUELLE(tc.getDbCONSOMMATIONMENSUELLE() != null
                        ? tc.getDbCONSOMMATIONMENSUELLE() + x.getIntPRICE() : x.getIntPRICE());
                tp.setDbCONSOMMATIONMENSUELLE(tp.getDbCONSOMMATIONMENSUELLE() != null
                        ? tp.getDbCONSOMMATIONMENSUELLE() + x.getIntPRICE() : x.getIntPRICE());
                if (tc.getDbPLAFONDENCOURS() != null && tc.getDbPLAFONDENCOURS() > 0) {
                    tc.setBCANBEUSE(tc.getDbPLAFONDENCOURS().compareTo(tc.getDbCONSOMMATIONMENSUELLE()) > 0);
                }
                if (tp.getDblPLAFONDCREDIT() != null && tp.getDblPLAFONDCREDIT().intValue() > 0) {
                    tp.setBCANBEUSE(tp.getDblPLAFONDCREDIT().intValue() > tp.getDbCONSOMMATIONMENSUELLE());
                }
                getEmg().merge(tc);
                getEmg().merge(tp);
            });
        } catch (Exception e) {
        }
    }

    private List<TPreenregistrementCompteClientTiersPayent> ventesAssuranceByVenteId(String venteId) {
        try {
            TypedQuery<TPreenregistrementCompteClientTiersPayent> tq = this.getEmg().createQuery(
                    "SELECT o FROM TPreenregistrementCompteClientTiersPayent o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?1  ",
                    TPreenregistrementCompteClientTiersPayent.class).setParameter(1, venteId);
            return tq.getResultList();
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private List<TCompteClientTiersPayant> findTCompteClientTiersPayanCompteClient(String id) {
        try {
            TypedQuery<TCompteClientTiersPayant> tq = this.getEmg()
                    .createQuery(
                            "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCOMPTECLIENTID =?1  ",
                            TCompteClientTiersPayant.class)
                    .setParameter(1, id);
            return tq.getResultList();
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private void updateComptClientTierspayantPriority(String oTCompteClient) {
        findTCompteClientTiersPayanCompteClient(oTCompteClient).stream().filter(ClientServiceImpl::actif).forEach(c -> {
            c.setIntPRIORITY(c.getIntPRIORITY() + 1);
            c.setDtUPDATED(new Date());
            getEmg().merge(c);
        });
    }

    /**
     * Lien client / tiers payant cree (ou retrouve) par la vente et sa modification.
     *
     * <p>
     * Audits M2, M3 et N6 (M2 et M3 reproduits le 25/10) : chaque lien cree ici etait RO en priorite 1 sans que
     * l'ancien RO soit touche (client a deux RO), un carnet pouvait etre RO, un lien clone d'un lien supprime reprenait
     * sa priorite -1 (lien actif invisible des ecrans), et un meme organisme pouvait etre rattache deux fois. Regles :
     * </p>
     * <ul>
     * <li>un carnet n'est jamais RO ; un lien n'est RO que si le compte n'a pas deja un RO actif (il est sinon
     * complementaire : rien n'est desactive, le choix du RO reste a l'ecran client ou a la case « principal ») ;</li>
     * <li>jamais de priorite inferieure a 1 : la priorite libre suivante est prise ;</li>
     * <li>un seul lien par compte et organisme : un lien existant (actif ou supprime) est reutilise et reactive.</li>
     * </ul>
     */
    private TCompteClientTiersPayant createComptClientTierspayant(TClient cdto, TCompteClient oTCompteClient, int taux,
            TTiersPayant p, boolean isRO, int order) {
        List<TCompteClientTiersPayant> liens = findTCompteClientTiersPayanCompteClient(
                oTCompteClient.getLgCOMPTECLIENTID());
        boolean ro = isRO && !estCarnet(p) && !aUnRoActif(liens);
        // point 21 (28/10) : une priorite deja portee par un autre lien actif n'est pas reprise
        boolean occupee = liens.stream().anyMatch(
                l -> actif(l) && !p.equals(l.getLgTIERSPAYANTID()) && Objects.equals(l.getIntPRIORITY(), order));
        int priorite = order >= 1 && !occupee ? order : prochainePriorite(liens);
        java.util.Optional<TCompteClientTiersPayant> existant = liens.stream()
                .filter(l -> l.getLgTIERSPAYANTID() != null && l.getLgTIERSPAYANTID().equals(p))
                .sorted(Comparator.comparing((TCompteClientTiersPayant l) -> !actif(l))).findFirst();
        if (existant.isPresent()) {
            TCompteClientTiersPayant lien = existant.get();
            if (!actif(lien)) {
                lien.setStrSTATUT(Constant.STATUT_ENABLE);
                lien.setIntPRIORITY(prochainePriorite(liens));
                lien.setBISRO(ro);
            }
            lien.setIntPOURCENTAGE(taux);
            lien.setDtUPDATED(new Date());
            getEmg().merge(lien);
            return lien;
        }
        TCompteClientTiersPayant oCompteClientTiersPayant = new TCompteClientTiersPayant(UUID.randomUUID().toString());
        oCompteClientTiersPayant.setStrSTATUT(Constant.STATUT_ENABLE);
        oCompteClientTiersPayant.setStrNUMEROSECURITESOCIAL(cdto.getStrNUMEROSECURITESOCIAL());
        oCompteClientTiersPayant.setBISRO(ro);
        oCompteClientTiersPayant.setBCANBEUSE(true);
        oCompteClientTiersPayant.setBIsAbsolute(false);
        oCompteClientTiersPayant.setDtCREATED(new Date());
        oCompteClientTiersPayant.setDtUPDATED(oCompteClientTiersPayant.getDtCREATED());
        oCompteClientTiersPayant.setLgCOMPTECLIENTID(oTCompteClient);
        oCompteClientTiersPayant.setLgTIERSPAYANTID(p);
        oCompteClientTiersPayant.setIntPOURCENTAGE(taux);
        oCompteClientTiersPayant.setIntPRIORITY(priorite);
        oCompteClientTiersPayant.setDbPLAFONDENCOURS(0);
        oCompteClientTiersPayant.setDblQUOTACONSOMENSUELLE(0);
        oCompteClientTiersPayant.setDblPLAFOND(0.0);
        oCompteClientTiersPayant.setDblQUOTACONSOVENTE(0.0);
        oCompteClientTiersPayant.setIsCapped(false);
        getEmg().persist(oCompteClientTiersPayant);
        return oCompteClientTiersPayant;
    }

    @Override
    public TCompteClientTiersPayant updateOrCreateClientAssurance(TClient client, TTiersPayant p, int taux)
            throws Exception {
        TCompteClient compteClient = findByClientId(client.getLgCLIENTID());
        List<TCompteClientTiersPayant> liens = findTCompteClientTiersPayanCompteClient(
                compteClient.getLgCOMPTECLIENTID());
        boolean dejaRattache = liens.stream().anyMatch(l -> p.equals(l.getLgTIERSPAYANTID()));
        if (!dejaRattache && !estCarnet(p) && !aUnRoActif(liens)) {
            // nouveau RO en priorite 1 : seuls les liens ACTIFS sont decales (audit M4 : les supprimes l'etaient aussi)
            updateComptClientTierspayantPriority(compteClient.getLgCOMPTECLIENTID());
            return createComptClientTierspayant(client, compteClient, taux, p, true, 1);
        }
        // audits M2 et N6 : le client a deja un RO (ou c'est un carnet) : complementaire, priorite suivante
        return createComptClientTierspayant(client, compteClient, taux, p, false, 0);

    }

    @Override
    public TCompteClientTiersPayant updateOrCreateClientAssurance(TClient client, TTiersPayant p, int taux,
            TCompteClientTiersPayant old) throws Exception {
        TCompteClient compteClient = old.getLgCOMPTECLIENTID();
        // audit M3 : un lien supprime ne transmet ni son RO ni sa priorite (-1)
        boolean ancienActif = actif(old);
        return createComptClientTierspayant(client, compteClient, taux, p,
                ancienActif && Boolean.TRUE.equals(old.getBISRO()),
                ancienActif && old.getIntPRIORITY() != null ? old.getIntPRIORITY() : 0);
    }

    @Override
    public JSONObject addNewTiersPayantToClient(TiersPayantDTO tiersPayantDTO, String clientId,
            String typeTiersPayantId, int taux) throws JSONException {
        try {
            TTiersPayant payant = createTiersPayant(tiersPayantDTO, typeTiersPayantId);
            updateOrCreateClientAssurance(getEmg().find(TClient.class, clientId), payant, taux);
            TiersPayantDTO o = new TiersPayantDTO();
            o.setStrFULLNAME(payant.getStrFULLNAME());
            o.setStrNAME(payant.getStrNAME());
            o.setLgTIERSPAYANTID(payant.getLgTIERSPAYANTID());
            return new JSONObject().put("data", new JSONObject(o)).put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false).put("msg", "Error ");
        }
    }

    private TTiersPayant createTiersPayant(TiersPayantDTO tiersPayantDTO, String typeTiersPayantId) {
        try {
            TTiersPayant payant = new TTiersPayant(UUID.randomUUID().toString());
            payant.setBCANBEUSE(Boolean.TRUE);
            payant.setStrFULLNAME(tiersPayantDTO.getStrFULLNAME());
            payant.setStrNAME(tiersPayantDTO.getStrNAME());
            payant.setStrTELEPHONE(tiersPayantDTO.getStrTELEPHONE());
            payant.setStrMAIL("");
            payant.setStrADRESSE(tiersPayantDTO.getStrADRESSE());
            payant.setStrMOBILE("");
            payant.setStrCODEORGANISME(tiersPayantDTO.getStrCODEORGANISME());
            payant.setBIsAbsolute(Boolean.FALSE);
            payant.setStrCODECOMPTABLE("46700000000");
            payant.setIntMONTANTFAC(-1);
            payant.setIntNBREBONS(-1);
            payant.setStrCOMPTECONTRIBUABLE("");
            payant.setDblPLAFONDCREDIT(0.0);
            payant.setBoolIsACCOUNT(false);
            payant.setDblTAUXREMBOURSEMENT(0.0);
            payant.setStrNUMEROCAISSEOFFICIEL("");
            payant.setStrCENTREPAYEUR("");
            payant.setStrCODEREGROUPEMENT("");
            payant.setDblSEUILMINIMUM(0.0);
            payant.setBoolINTERDICTION(false);
            payant.setBoolPRENUMFACTSUBROGATOIRE(false);
            payant.setIntNUMERODECOMPTE(0);
            payant.setStrCODEPAIEMENT("");
            payant.setDblPOURCENTAGEREMISE(0.0);
            payant.setDblREMISEFORFETAIRE(0.0);
            payant.setStrCODEEDITBORDEREAU("");
            payant.setIntNBREEXEMPLAIREBORD(1);
            payant.setIntPERIODICITEEDITBORD(0);
            payant.setIntDATEDERNIEREEDITION(0);
            payant.setStrNUMEROIDFORGANISME("reterte");
            payant.setDblMONTANTFCLIENT(0.0);
            payant.setDblBASEREMISE(0.0);
            payant.setStrCODEDOCCOMPTOIRE("");
            payant.setBoolENABLED(false);
            payant.setStrPHOTO("");
            payant.setStrCODEOFFICINE("");
            payant.setStrREGISTRECOMMERCE("");
            payant.setStrSTATUT(Constant.STATUT_ENABLE);
            payant.setDtCREATED(new Date());
            payant.setDtUPDATED(new Date());
            payant.setLgMODELFACTUREID(getEmg().find(TModelFacture.class, "1"));
            payant.setLgTYPETIERSPAYANTID(getEmg().find(TTypeTiersPayant.class, typeTiersPayantId));
            payant.setLgRISQUEID(getEmg().find(TRisque.class, "55181642844215217016"));
            try {
                payant.setLgGROUPEID(
                        getEmg().find(TGroupeTierspayant.class, Integer.valueOf(tiersPayantDTO.getGroupeId())));
            } catch (Exception e) {
                LOG.log(Level.SEVERE, null, e);
            }
            getEmg().persist(payant);
            return payant;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    private TCompteClientTiersPayant findCompteClientTiersPayantByClientId(String clientId) {

        try {
            TypedQuery<TCompteClientTiersPayant> query = getEmg().createQuery(
                    "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID=?1 AND o.strSTATUT=?2",
                    TCompteClientTiersPayant.class);
            query.setParameter(1, clientId);
            query.setParameter(2, Constant.STATUT_ENABLE);
            return query.getResultList().stream().filter(e -> e.getIntPRIORITY().compareTo(1) == 0).findFirst().get();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    @Override
    public JSONObject updateClientInfos(ClientDTO client, String id) {
        JSONObject json = new JSONObject();
        try {
            client.setLgCLIENTID(id);
            TClient tc = findById(id);

            return updateInfosClient(client, tc);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return json.put("success", false).put("msg", "Erreur de modification du client");
        }

    }

    private JSONObject updateInfosClient(ClientDTO client, TClient tc) throws Exception {
        JSONObject json = new JSONObject();

        ClientDTO data;
        String oldNum = tc.getStrNUMEROSECURITESOCIAL();
        TCompteClientTiersPayant payant = findCompteClientTiersPayantByClientId(client.getLgCLIENTID());
        TTiersPayant p = payant == null ? null : payant.getLgTIERSPAYANTID();
        /*
         * Retour du 25/11 (« le matricule est deja utilise » en modifiant la fiche) : le controle comptait aussi les
         * comptes du client lui-meme (sa propre carte, ses complementaires) et les comptes desactives. Seul un autre
         * client, avec un compte actif chez le meme organisme, rend le matricule indisponible ; la casse et les espaces
         * ne comptent pas.
         */
        if (!StringUtils.isEmpty(client.getStrNUMEROSECURITESOCIAL())) {
            if (!StringUtils.equalsIgnoreCase(StringUtils.normalizeSpace(client.getStrNUMEROSECURITESOCIAL()),
                    StringUtils.normalizeSpace(tc.getStrNUMEROSECURITESOCIAL()))) {
                if (p != null && matriculeUtiliseParUnAutreClient(client.getStrNUMEROSECURITESOCIAL(), p,
                        tc.getLgCLIENTID())) {
                    json.put("success", false).put("msg", "Le numéro de sécurité :: [<span style=\"color: blue; \"> "
                            + client.getStrNUMEROSECURITESOCIAL() + " </span>] est déjà utilisé dans le système");
                    return json;
                }
            }
        }
        tc.setStrNUMEROSECURITESOCIAL(client.getStrNUMEROSECURITESOCIAL());
        tc.setStrLASTNAME(client.getStrLASTNAME().toUpperCase());
        tc.setStrFIRSTNAME(client.getStrFIRSTNAME().toUpperCase());
        tc.setDtUPDATED(new Date());
        tc.setStrADRESSE(client.getStrADRESSE());
        if (client.consentSmsValeur() != null) {
            tc.setBoolCONSENTSMS(client.consentSmsValeur());
        }
        getEmg().merge(tc);
        if (payant != null) {
            payant.setStrNUMEROSECURITESOCIAL(client.getStrNUMEROSECURITESOCIAL());
            getEmg().merge(payant);
        }

        if (tc.getLgTYPECLIENTID().getLgTYPECLIENTID().equals(Constant.CLIENT_ASSURANCE)) {
            /*
             * Retour du 25/11 : l'ayant droit principal est cherche parmi ceux du client (avant : le premier ayant
             * droit de toute la base portant l'ancien matricule, celui d'un autre client le cas echeant ; aucun ->
             * erreur apres l'enregistrement du client).
             */
            TAyantDroit ayantDroit = ayantDroitPrincipal(tc, oldNum);
            if (ayantDroit != null) {
                ayantDroit.setDtUPDATED(new Date());
                ayantDroit.setStrFIRSTNAME(client.getStrFIRSTNAME().toUpperCase());
                ayantDroit.setStrLASTNAME(client.getStrLASTNAME().toUpperCase());
                ayantDroit.setStrNUMEROSECURITESOCIAL(client.getStrNUMEROSECURITESOCIAL());
                getEmg().merge(ayantDroit);
            }
            data = new ClientDTO(findById(tc.getLgCLIENTID()), Collections.emptyList(),
                    findAyantDroitByClientId(tc.getLgCLIENTID()));
        } else {
            data = new ClientDTO(findById(tc.getLgCLIENTID()), Collections.emptyList(), Collections.emptyList());
        }

        json.put("success", true).put("data", new JSONObject(data));
        return json;

    }

    @Override
    public JSONObject updateAyantDroitInfos(AyantDroitDTO ayantDroitDTO) {
        JSONObject json = new JSONObject();
        try {
            TAyantDroit ayantDroit = getEmg().find(TAyantDroit.class, ayantDroitDTO.getLgAYANTSDROITSID());
            ayantDroit.setStrFIRSTNAME(ayantDroitDTO.getStrFIRSTNAME().toUpperCase());
            ayantDroit.setStrLASTNAME(ayantDroitDTO.getStrLASTNAME().toUpperCase());
            ayantDroit.setStrNUMEROSECURITESOCIAL(ayantDroitDTO.getStrNUMEROSECURITESOCIAL());
            getEmg().merge(ayantDroit);
            return json.put("success", true).put("data", new JSONObject(new AyantDroitDTO(ayantDroit)));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return json.put("success", false).put("msg", "Erreur de modification des infos de  l'ayant droit");
        }
    }

    @Override
    public JSONObject ventesTiersPayants(String query, String dtStart, String dtEnd, String tiersPayantId,
            String groupeId, String typeTp, int start, int limit) {
        List<VenteTiersPayantsDTO> data = ventesTiersPayants(query, dtStart, dtEnd, tiersPayantId, groupeId, typeTp,
                start, limit, true);
        JSONObject json = new JSONObject();
        int nbre = 0;
        long montant = 0;
        for (VenteTiersPayantsDTO venteTiersPayantsDTO : data) {
            nbre += venteTiersPayantsDTO.getNbreDossier();
            montant += venteTiersPayantsDTO.getMontant();
        }
        return json.put("total", data.size()).put("data", new JSONArray(data)).put("metaData",
                new JSONObject().put("nbre", nbre).put("montant", montant));

    }

    // MODIFICATION ICI POUR CONTOURNER LE BUG D'HIBERNATE
    @Override
    public List<VenteTiersPayantsDTO> ventesTiersPayants(String query, String dtStart, String dtEnd,
            String tiersPayantId, String groupeId, String typeTp, int start, int limit, boolean all) {
        List<VenteTiersPayantsDTO> data = new ArrayList<>();
        try {
            /* retour du 15/11 : une requete SQL, periode en intervalle (voir VentesTiersPayantsRequete) */
            VentesTiersPayantsRequete r = new VentesTiersPayantsRequete(query, dtStart, dtEnd, tiersPayantId, groupeId,
                    typeTp, start, limit, all);
            javax.persistence.Query q = this.getEmg().createNativeQuery(r.sql);
            for (int i = 0; i < r.parametres.size(); i++) {
                q.setParameter(i + 1, r.parametres.get(i));
            }
            @SuppressWarnings("unchecked")
            List<Object[]> results = q.getResultList();
            for (Object[] row : results) {
                VenteTiersPayantsDTO d = new VenteTiersPayantsDTO();
                d.setTiersPayantId((String) row[0]);
                d.setCodeTiersPayant((String) row[1]);
                d.setLibelleTiersPayant((String) row[2]);
                d.setGroupeId(row[3] == null ? null : ((Number) row[3]).intValue());
                d.setLibelleGroupe((String) row[4]);
                d.setGroupBy(row[4] == null ? "" : (String) row[4]);
                d.setTypeTiersPayantId((String) row[5]);
                d.setTypeTiersPayant((String) row[6]);
                d.setNbreDossier(row[7] == null ? 0 : ((Number) row[7]).intValue());
                d.setMontant(row[8] == null ? 0L : ((Number) row[8]).longValue());
                d.setMontantRemise(row[9] == null ? 0L : ((Number) row[9]).longValue());
                data.add(d);
            }
            return data;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }
        return data;
    }

    /** Periode du jour {@code debut} au jour {@code fin} inclus : [debut 0 h ; lendemain de fin 0 h[. */
    static java.util.Date[] bornesJours(String debut, String fin) {
        java.time.LocalDate d = java.time.LocalDate.parse(debut), f = java.time.LocalDate.parse(fin);
        return new java.util.Date[] { java.sql.Timestamp.valueOf(d.atStartOfDay()),
                java.sql.Timestamp.valueOf(f.plusDays(1).atStartOfDay()) };
    }

    public TCompteClientTiersPayant updateOrCreateClientCarnet(TClient client, TTiersPayant p, int taux)
            throws Exception {
        TCompteClient compteClient = findByClientId(client.getLgCLIENTID());
        updateComptClientTierspayantPriority(compteClient.getLgCOMPTECLIENTID());
        return createComptClientTierspayant(client, compteClient, taux, p, true, 1);

    }

    @Override
    public JSONObject fetchClients(String query, String typeClientId, int start, int limit) {
        var count = count(query, typeClientId);
        var data = getClients(query, typeClientId, start, limit).stream().map(ClientDTO::new)
                .collect(Collectors.toList());
        return FunctionUtils.returnData(data, count);
    }

    private List<Predicate> listPredicates(CriteriaBuilder cb, Root<TClient> root, String query, String typeClientId) {
        List<Predicate> predicates = new ArrayList<>();

        predicates.add(cb.equal(root.get(TClient_.strSTATUT), Constant.STATUT_ENABLE));
        if (StringUtils.isNotEmpty(typeClientId)) {
            predicates.add(cb.equal(root.get(TClient_.lgTYPECLIENTID).get("lgTYPECLIENTID"), typeClientId));
        }
        if (StringUtils.isNotEmpty(query)) {
            query = query.trim() + "%"; // espaces parasites ignores, dans la saisie comme en base
            predicates.add(cb.or(cb.like(cb.trim(root.get(TClient_.strFIRSTNAME)), query),
                    cb.like(cb.trim(root.get(TClient_.strLASTNAME)), query),
                    cb.like(cb.concat(cb.concat(cb.trim(root.get(TClient_.strFIRSTNAME)), " "),
                            cb.trim(root.get(TClient_.strLASTNAME))), query),
                    cb.like(root.get(TClient_.strADRESSE), query), cb.like(root.get(TClient_.strCODEINTERNE), query)));
        }
        return predicates;
    }

    private long count(String query, String typeClientId) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Long> cq = cb.createQuery(Long.class);
        Root<TClient> root = cq.from(TClient.class);
        cq.select(cb.count(root));
        List<Predicate> predicates = listPredicates(cb, root, query, typeClientId);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        TypedQuery<Long> q = em.createQuery(cq);
        return Objects.isNull(q.getSingleResult()) ? 0 : q.getSingleResult();

    }

    private List<TClient> getClients(String query, String typeClientId, int start, int limit) {

        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<TClient> cq = cb.createQuery(TClient.class);
        Root<TClient> root = cq.from(TClient.class);
        cq.select(root).orderBy(cb.asc(root.get(TClient_.strFIRSTNAME)), cb.asc(root.get(TClient_.strLASTNAME)));
        List<Predicate> predicates = listPredicates(cb, root, query, typeClientId);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        TypedQuery<TClient> q = em.createQuery(cq);

        q.setFirstResult(start);
        q.setMaxResults(limit);

        return q.getResultList();
    }

    private GenericExcelDTO buildExeclData(boolean isGroupe, String query, String dtStart, String dtEnd,
            String tiersPayantId, String groupeId, String typeTp) {
        GenericExcelDTO genericExcel = new GenericExcelDTO();
        List<VenteTiersPayantsDTO> data = this.ventesTiersPayants(query, dtStart, dtEnd, tiersPayantId, groupeId,
                typeTp, 0, 0, true);
        if (isGroupe) {

            genericExcel.addColumn("Groupe tiers-payant", "Nbre dossiers", "Montant");
            genericExcel.addWidths(16000, 6000, 8000);

            Map<String, List<VenteTiersPayantsDTO>> groupeDtata = data.stream()
                    .sorted(Comparator
                            .comparing(VenteTiersPayantsDTO::getLibelleGroupe,
                                    Comparator.nullsLast(Comparator.naturalOrder()))
                            .thenComparing(VenteTiersPayantsDTO::getLibelleTiersPayant))
                    .collect(Collectors.groupingBy(VenteTiersPayantsDTO::getGroupBy));
            groupeDtata.forEach((g, v) -> {
                int nbre = 0;
                int montant = 0;
                for (VenteTiersPayantsDTO venteTiersPayantsDTO : v) {
                    nbre += venteTiersPayantsDTO.getNbreDossier();
                    montant += venteTiersPayantsDTO.getMontant();
                }
                Object[] row = { g, nbre, montant };
                genericExcel.addRow(row);
            });
        } else {
            data.sort(Comparator.comparing(VenteTiersPayantsDTO::getTypeTiersPayant)
                    .thenComparing(VenteTiersPayantsDTO::getLibelleTiersPayant));
            genericExcel.addColumn("Tiers-payant", "Code organisme", "Nbre dossiers", "Montant");
            genericExcel.addWidths(20000, 8000, 6000, 8000);
            data.forEach(d -> {

                Object[] row = { StringUtils.isNotEmpty(d.getLibelleTiersPayant()) ? d.getLibelleTiersPayant() : "",
                        StringUtils.isNotEmpty(d.getCodeTiersPayant()) ? d.getCodeTiersPayant() : "",
                        d.getNbreDossier(), d.getMontant() };
                genericExcel.addRow(row);
            });
        }

        return genericExcel;
    }

    @Override
    public byte[] generate(boolean isGroupe, String query, String dtStart, String dtEnd, String tiersPayantId,
            String groupeId, String typeTp) throws IOException {

        return this.excelGeneratorService.generate(
                buildExeclData(isGroupe, query, dtStart, dtEnd, tiersPayantId, groupeId, typeTp), "bordereau");
    }

    @Override
    public void updateTiersPayantPriority(TClient tc, List<TiersPayantParams> tierspayants) {
        boolean hasPrincipal = tierspayants.stream().anyMatch(e -> e.isPrincipal());
        if (!hasPrincipal) {
            return;
        }
        /*
         * Audit M4 (reproduit le 25/10) : la case « principal » est pre-cochee d'apres la priorite ; un carnet arrive
         * en priorite 1 devenait RO sans action de la caissiere, les liens supprimes etaient reclasses avec les actifs,
         * et si aucun lien ne correspondait, TOUS perdaient le RO. Regles : liens actifs seulement ; aucun lien
         * designe, ou lien designe qui est un carnet : rien ne change.
         */
        List<TCompteClientTiersPayant> compteClientTiersPayants = getClientTiersPayants(tc.getLgCLIENTID()).stream()
                .filter(ClientServiceImpl::actif).collect(Collectors.toList());

        int priority = 1;
        TCompteClientTiersPayant ro = null;
        for (TCompteClientTiersPayant compteClientTiersPayant : compteClientTiersPayants) {
            String idCmp = compteClientTiersPayant.getLgCOMPTECLIENTTIERSPAYANTID();
            TTiersPayant payant = compteClientTiersPayant.getLgTIERSPAYANTID();
            String tiersPayntId = payant.getLgTIERSPAYANTID();
            for (TiersPayantParams payantParams : tierspayants) {
                if ((idCmp.equals(payantParams.getCompteTp()) || tiersPayntId.equals(payantParams.getCompteTp()))
                        && payantParams.isPrincipal()) {
                    ro = compteClientTiersPayant;
                    break;
                }
            }
            if (Objects.nonNull(ro)) {
                break;
            }
        }
        if (ro == null || estCarnet(ro.getLgTIERSPAYANTID())) {
            return;
        }
        ro.setIntPRIORITY(priority);
        ro.setBISRO(Boolean.TRUE);
        em.merge(ro);
        priority++;

        for (TCompteClientTiersPayant compteClientTiersPayant : compteClientTiersPayants) {
            if (Objects.nonNull(ro) && compteClientTiersPayant.getLgCOMPTECLIENTTIERSPAYANTID()
                    .equals(ro.getLgCOMPTECLIENTTIERSPAYANTID())) {
                continue;
            }
            compteClientTiersPayant.setBISRO(Boolean.FALSE);
            compteClientTiersPayant.setIntPRIORITY(priority);
            priority++;
            em.merge(compteClientTiersPayant);
        }
    }

    /*
     * Plan « clients assures et tiers-payants » (02/11), etape 2 : une seule regle pour retirer un tiers-payant d'un
     * client (voir RetraitTiersPayant). L'ancienne methode (tierspayantManagement.deleteComptecltTierspayant) retirait
     * le lien sans regarder s'il etait le dernier ou le principal : le client restait actif, « assure » sans assurance,
     * et la vente plantait en le choisissant (J5).
     */
    private static final String REFUS_VENTES = "Le client sélectionné a déjà effectué des transactions avec ce tiers payant."
            + "<br> Pour poursuivre vous devez annuler les ventes du client liées à cet Organisme";

    private List<TCompteClientTiersPayant> liensActifsDuCompte(TCompteClient compte) {
        return em
                .createQuery("SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID = :compte"
                        + " AND o.strSTATUT = :actif", TCompteClientTiersPayant.class)
                .setParameter("compte", compte).setParameter("actif", Constant.STATUT_ENABLE).getResultList();
    }

    /** Ventes non annulees et non reglees qui utilisent ce lien (meme regle que l'ecran historique). */
    private long ventesNonRegleesDuLien(String lienId) {
        return em.createQuery("SELECT COUNT(o) FROM TPreenregistrementCompteClientTiersPayent o"
                + " WHERE o.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTTIERSPAYANTID = :lien"
                + " AND o.lgPREENREGISTREMENTID.bISCANCEL = FALSE AND o.strSTATUTFACTURE <> :regle AND o.intPRICE > 0",
                Long.class).setParameter("lien", lienId).setParameter("regle", commonparameter.statut_paid)
                .getSingleResult();
    }

    private rest.service.impl.client.RetraitTiersPayant.Decision deciderRetrait(TCompteClientTiersPayant lien) {
        List<rest.service.impl.client.RetraitTiersPayant.Lien> actifs = liensActifsDuCompte(lien.getLgCOMPTECLIENTID())
                .stream().map(rest.service.impl.client.RetraitTiersPayant.Lien::de).collect(Collectors.toList());
        return rest.service.impl.client.RetraitTiersPayant.decider(lien.getLgCOMPTECLIENTTIERSPAYANTID(), actifs);
    }

    @Override
    public JSONObject effetRetraitTiersPayant(String lienId) {
        TCompteClientTiersPayant lien = StringUtils.isBlank(lienId) ? null
                : em.find(TCompteClientTiersPayant.class, lienId);
        if (lien == null || !actif(lien)) {
            return new JSONObject().put("success", true).put("effet", "INTROUVABLE");
        }
        rest.service.impl.client.RetraitTiersPayant.Decision d = deciderRetrait(lien);
        JSONObject json = new JSONObject().put("success", true).put("effet", d.effet.name()).put("promu",
                d.promu == null ? "" : d.promu.nom);
        if (ventesNonRegleesDuLien(lienId) > 0) {
            json.put("refus", REFUS_VENTES);
        }
        return json;
    }

    /*
     * Pas de catch : une erreur annule toute l'operation (lien, promotion, desactivation), la ressource la traduit en
     * message. L'ancien code avalait l'erreur et validait ce qui avait deja ete ecrit.
     */
    @Override
    public JSONObject retirerTiersPayant(String lienId) {
        TCompteClientTiersPayant lien = StringUtils.isBlank(lienId) ? null
                : em.find(TCompteClientTiersPayant.class, lienId);
        if (lien == null || !actif(lien)) {
            return new JSONObject().put("success", false).put("msg", "Ce tiers-payant n'est plus rattaché au client.");
        }
        if (ventesNonRegleesDuLien(lienId) > 0) {
            return new JSONObject().put("success", false).put("msg", REFUS_VENTES);
        }
        rest.service.impl.client.RetraitTiersPayant.Decision d = deciderRetrait(lien);
        Date maintenant = new Date();
        // comme l'ecran historique : les rattachements de ce lien aux ventes en attente et a leurs instantanes
        em.createQuery(
                "SELECT o FROM TPreenregistrementCompteClientTiersPayent o"
                        + " WHERE o.lgCOMPTECLIENTTIERSPAYANTID = :lien",
                TPreenregistrementCompteClientTiersPayent.class).setParameter("lien", lien).getResultList()
                .forEach(o -> o.setStrSTATUT(Constant.STATUT_DELETE));
        em.createQuery(
                "SELECT o FROM TSnapshotPreenregistrementCompteClientTiersPayent o"
                        + " WHERE o.lgCOMPTECLIENTTIERSPAYANTID = :lien",
                dal.TSnapshotPreenregistrementCompteClientTiersPayent.class).setParameter("lien", lien).getResultList()
                .forEach(o -> o.setStrSTATUT(Constant.STATUT_DELETE));
        lien.setStrSTATUT(Constant.STATUT_DELETE);
        lien.setIntPRIORITY(-1);
        lien.setDtUPDATED(maintenant);
        TCompteClient compte = lien.getLgCOMPTECLIENTID();
        String msg = "Tiers-payant retiré.";
        if (d.effet == rest.service.impl.client.RetraitTiersPayant.Effet.PROMOTION) {
            TCompteClientTiersPayant promu = em.find(TCompteClientTiersPayant.class, d.promu.id);
            promu.setIntPRIORITY(1);
            promu.setDtUPDATED(maintenant);
            msg = "Tiers-payant retiré. " + d.promu.nom + " devient le tiers-payant principal.";
        } else if (d.effet == rest.service.impl.client.RetraitTiersPayant.Effet.DESACTIVATION_CLIENT) {
            TClient client = compte.getLgCLIENTID();
            compte.setStrSTATUT(Constant.STATUT_DISABLE);
            compte.setDtUPDATED(maintenant);
            client.setStrSTATUT(Constant.STATUT_DISABLE);
            client.setDtUPDATED(maintenant);
            msg = "Tiers-payant retiré. Le client n'a plus de tiers-payant : il est désactivé"
                    + " (voir « Clients désactivés »).";
        }
        em.flush();
        return new JSONObject().put("success", true).put("effet", d.effet.name()).put("msg", msg);
    }

    /** Plan « clients assures » (02/11), etape 4 : un client ne se cree pas sur un organisme desactive. */
    static final String ORGANISME_INACTIF = "Cet organisme n'est plus actif : choisissez-en un autre."
            + " Le client n'a pas été créé.";

    static final String SANS_ASSURANCE_ACTIVE = "Ce client n'a plus aucune assurance active : rattachez-lui une"
            + " assurance depuis la fiche client avant de la modifier ici. Rien n'a été enregistré.";

    /**
     * Capitale, 02/12 : lien qui tient lieu d'assurance principale quand aucun lien actif n'est en priorite 1. Regle :
     * le lien actif en priorite 1 s'il existe ; sinon le regime obligatoire actif (hors carnet) ; sinon le lien actif
     * de plus petite priorite (priorite absente ou inferieure a 1 en dernier), puis le plus ancien, puis le plus petit
     * identifiant. Null si aucun lien n'est actif. Les liens supprimes ou desactives ne sont jamais repris. Meme regle
     * que le script outils/officine/reprendre-principal-clients-assures.sql.
     */
    public static TCompteClientTiersPayant principalDeRepli(List<TCompteClientTiersPayant> liens) {
        if (liens == null) {
            return null;
        }
        Comparator<TCompteClientTiersPayant> ordre = Comparator
                .comparing((TCompteClientTiersPayant l) -> !Integer.valueOf(Constant.TIERS_PAYANT_PRINCIPAL)
                        .equals(l.getIntPRIORITY()))
                .thenComparing(l -> !(Boolean.TRUE.equals(l.getBISRO()) && !estCarnet(l.getLgTIERSPAYANTID())))
                .thenComparing(l -> l.getIntPRIORITY() == null || l.getIntPRIORITY() < 1 ? Integer.MAX_VALUE
                        : l.getIntPRIORITY())
                .thenComparing(TCompteClientTiersPayant::getDtCREATED, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(TCompteClientTiersPayant::getLgCOMPTECLIENTTIERSPAYANTID,
                        Comparator.nullsLast(Comparator.naturalOrder()));
        return liens.stream().filter(ClientServiceImpl::actif).min(ordre).orElse(null);
    }

    /** Lien client / tiers payant actif (ni supprime ni desactive). */
    static boolean actif(TCompteClientTiersPayant lien) {
        return lien != null && Constant.STATUT_ENABLE.equals(lien.getStrSTATUT());
    }

    /** Un carnet n'est jamais le regime obligatoire du client (regle metier confirmee). */
    static boolean estCarnet(TTiersPayant payant) {
        return payant != null && payant.getLgTYPETIERSPAYANTID() != null && Constant.TYPE_TIERS_PAYANT_CARNET_ID
                .equals(payant.getLgTYPETIERSPAYANTID().getLgTYPETIERSPAYANTID());
    }

    /** Priorite libre suivante parmi les liens actifs du compte (jamais inferieure a 1). */
    private int prochainePriorite(List<TCompteClientTiersPayant> liens) {
        return liens.stream().filter(ClientServiceImpl::actif).map(TCompteClientTiersPayant::getIntPRIORITY)
                .filter(Objects::nonNull).mapToInt(Integer::intValue).max().orElse(0) + 1;
    }

    /** Le compte a-t-il deja un regime obligatoire actif (hors carnet) ? */
    private boolean aUnRoActif(List<TCompteClientTiersPayant> liens) {
        return liens.stream()
                .anyMatch(l -> actif(l) && Boolean.TRUE.equals(l.getBISRO()) && !estCarnet(l.getLgTIERSPAYANTID()));
    }

    private List<TCompteClientTiersPayant> getClientTiersPayants(String clientId) {
        try {
            TypedQuery<TCompteClientTiersPayant> tq = em.createQuery(
                    "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID=?1 ORDER BY o.intPRIORITY ASC    ",
                    TCompteClientTiersPayant.class).setParameter(1, clientId);
            return tq.getResultList();
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    // ------------------- Ecran Gestion des Clients (remplace client/ws_data.jsp) -------------------

    /** Parametres numerotes sans trou (Hibernate) : le telephone suit le type quand il est filtre. */
    private static int indiceTelephone(String typeClientId) {
        return StringUtils.isNotBlank(typeClientId) ? 4 : 3;
    }

    private String clauseListeClients(String search, String typeClientId) {
        return clauseListeClients(search, typeClientId, null);
    }

    private String clauseListeClients(String search, String typeClientId, String mode) {
        StringBuilder where = new StringBuilder(" FROM TClient t WHERE t.strSTATUT = ?2");
        if (StringUtils.isNotBlank(search)) {
            where.append(" AND (t.strFIRSTNAME LIKE ?1 OR t.strLASTNAME LIKE ?1")
                    .append(" OR CONCAT(t.strFIRSTNAME,' ',t.strLASTNAME) LIKE ?1")
                    .append(" OR CONCAT(t.strLASTNAME,' ',t.strFIRSTNAME) LIKE ?1")
                    .append(" OR t.strNUMEROSECURITESOCIAL LIKE ?1 OR t.strCODEINTERNE LIKE ?1")
                    // Le telephone est le seul identifiant d'un client standard : on doit pouvoir
                    // le retrouver par son numero, saisi avec ou sans separateurs.
                    .append(" OR t.strTELEPHONE LIKE ?1")
                    /* retours du 13/10 (point 11) : numero saisi avec ou sans separateurs */
                    .append(util.RechercheClient.chiffres(search) != null
                            ? " OR " + util.RechercheClient.sansSeparateursJpql("t.strTELEPHONE") + " LIKE ?"
                                    + indiceTelephone(typeClientId)
                            : "")
                    .append(")");
        }
        if (StringUtils.isNotBlank(typeClientId)) {
            where.append(" AND t.lgTYPECLIENTID.lgTYPECLIENTID = ?3");
        }
        return where.toString();
    }

    private void bindClauseListeClients(TypedQuery<?> query, String search, String typeClientId, String statut) {
        bindClauseListeClients(query, search, typeClientId, statut, null);
    }

    private void bindClauseListeClients(TypedQuery<?> query, String search, String typeClientId, String statut,
            String mode) {
        query.setParameter(2, statut);
        if (StringUtils.isNotBlank(search)) {
            query.setParameter(1, util.RechercheClient.motif(search, mode));
            if (util.RechercheClient.chiffres(search) != null) {
                query.setParameter(indiceTelephone(typeClientId), util.RechercheClient.motifChiffres(search, mode));
            }
        }
        if (StringUtils.isNotBlank(typeClientId)) {
            query.setParameter(3, typeClientId);
        }
    }

    /*
     * Hors transaction JTA : chaque client est cree par l'ancien gestionnaire, qui tient sa propre transaction locale
     * sur le meme pool. Dans une transaction JTA, il partageait sa connexion, la laissait en validation automatique, et
     * la validation finale echouait (« Can't call commit when autocommit=true ») : l'import ne creait rien.
     */
    @Override
    @SuppressWarnings("unchecked")
    @javax.ejb.TransactionAttribute(javax.ejb.TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject importerClients(dal.TUser operateur, String nomFichier, byte[] contenu,
            Map<String, String> champs, Boolean ecrire, boolean avecCorrespondance) {
        boolean entete = Boolean.parseBoolean(StringUtils.defaultString(champs.get("entete")));
        try {
            // Etape 1 : le fichier est lu UNE fois, garde sous un jeton, et ses colonnes sont rendues
            // telles qu'elles sont pour que l'operateur designe lui-meme celle du nom, des prenoms et
            // du telephone. Les deux etapes suivantes ne transportent plus que le jeton : le navigateur
            // vide le champ fichier apres chaque envoi, le faire rechoisir trois fois serait absurde.
            if (!avecCorrespondance) {
                util.FichierTabulaire fichier = util.FichierTabulaire.lire(nomFichier,
                        new java.io.ByteArrayInputStream(contenu));
                if (fichier.getLignes().isEmpty()) {
                    return new JSONObject().put("success", false).put("message",
                            "Le fichier ne contient aucune ligne exploitable.");
                }
                String jeton = importClientDepot.deposer(operateur.getLgUSERID(), nomFichier, fichier.getSeparateur(),
                        fichier.getLignes());
                return analyseFichier(fichier, entete).put("jeton", jeton);
            }

            ImportClientDepot.Depot depot = importClientDepot.lire(StringUtils.trimToEmpty(champs.get("jeton")),
                    operateur.getLgUSERID());
            if (depot == null) {
                return new JSONObject().put("success", false).put("expire", true).put("message",
                        "Le fichier n'est plus disponible (import trop ancien). Choisissez-le à nouveau.");
            }
            List<List<String>> lignes = depot.getLignes();

            ImportClientControle.Correspondance correspondance = new ImportClientControle.Correspondance(
                    colonne(champs.get("colonneNom")), colonne(champs.get("colonnePrenoms")),
                    colonne(champs.get("colonneTelephone")), entete);
            String invalide = correspondance.motifInvalidite();
            if (!invalide.isEmpty()) {
                return new JSONObject().put("success", false).put("message", invalide);
            }

            // Une seule requete pour tous les numeros du fichier, au lieu d'une par ligne.
            Set<String> dejaPris = numerosStandardsExistants(
                    ImportClientControle.numerosDuFichier(lignes, correspondance));
            ImportClientControle rapport = ImportClientControle.controler(lignes, correspondance, dejaPris);

            JSONObject json = new JSONObject().put("success", true).put("total", rapport.getLignes().size())
                    .put("retenues", rapport.retenues().size()).put("rejetees", rapport.rejetees().size())
                    .put("resume", rapport.resume()).put("ecrit", false);

            if (!Boolean.TRUE.equals(ecrire)) {
                return json.put("lignes", lignesJson(rapport.getLignes(), ""));
            }

            // Etape 3 : ecriture des seules lignes retenues, chacune independamment des autres.
            int crees = 0;
            JSONArray detail = new JSONArray();
            for (ImportClientControle.Ligne ligne : rapport.getLignes()) {
                if (!ligne.estRetenue()) {
                    detail.put(ligneJson(ligne, "Rejetée"));
                    continue;
                }
                String motif = creerUnClientStandard(operateur, ligne);
                if (motif.isEmpty()) {
                    crees++;
                    detail.put(ligneJson(ligne, "Créé"));
                } else {
                    detail.put(new JSONObject().put("ligne", ligne.getNumero()).put("nom", ligne.getNom())
                            .put("prenoms", ligne.getPrenoms()).put("telephone", ligne.getTelephone())
                            .put("motif", motif).put("etat", "Échec"));
                }
            }
            LOG.log(Level.INFO, "import de clients : fichier={0} lignes={1} creees={2} rejetees={3} operateur={4}",
                    new Object[] { depot.getNomFichier(), rapport.getLignes().size(), crees, rapport.rejetees().size(),
                            operateur.getLgUSERID() });
            return json.put("ecrit", true).put("crees", crees).put("lignes", detail).put("resume",
                    crees + " client(s) créé(s), " + (rapport.getLignes().size() - crees) + " non créé(s)");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "importerClients fichier=" + nomFichier, e);
            return new JSONObject().put("success", false).put("message",
                    "Lecture du fichier impossible. Formats acceptés : CSV, TXT, XLS ou XLSX.");
        }
    }

    /** Colonnes du fichier et premieres lignes, pour que l'operateur reconnaisse ce qu'il importe. */
    private JSONObject analyseFichier(util.FichierTabulaire fichier, boolean entete) {
        List<List<String>> lignes = fichier.getLignes();
        int nbColonnes = fichier.nombreColonnes();
        JSONArray colonnes = new JSONArray();
        for (int c = 0; c < nbColonnes; c++) {
            String titre = entete ? util.FichierTabulaire.cellule(lignes.get(0), c) : "";
            // Un echantillon vaut mieux qu'un titre : c'est en voyant « 0708473750 » que l'operateur
            // reconnait la colonne du telephone, meme si le fichier n'a pas d'en-tete.
            StringBuilder exemples = new StringBuilder();
            for (int l = entete ? 1 : 0; l < Math.min(lignes.size(), (entete ? 1 : 0) + 3); l++) {
                String v = util.FichierTabulaire.cellule(lignes.get(l), c);
                if (!v.isEmpty()) {
                    exemples.append(exemples.length() > 0 ? " / " : "").append(v);
                }
            }
            colonnes.put(new JSONObject().put("index", c)
                    .put("libelle", StringUtils.isNotBlank(titre) ? titre : "Colonne " + (c + 1))
                    .put("exemples", exemples.toString()));
        }
        return new JSONObject().put("success", true).put("colonnes", colonnes)
                .put("separateur", fichier.getSeparateur() == 0 ? "" : String.valueOf(fichier.getSeparateur()))
                .put("totalLignes", lignes.size()).put("entete", entete)
                .put("message", lignes.size() + " ligne(s) lue(s), " + nbColonnes + " colonne(s)");
    }

    private static int colonne(String valeur) {
        try {
            return Integer.parseInt(StringUtils.trimToEmpty(valeur));
        } catch (Exception e) {
            return -1;
        }
    }

    private static JSONArray lignesJson(List<ImportClientControle.Ligne> lignes, String etatForce) {
        JSONArray out = new JSONArray();
        for (ImportClientControle.Ligne l : lignes) {
            out.put(ligneJson(l,
                    StringUtils.isNotBlank(etatForce) ? etatForce : (l.estRetenue() ? "Retenue" : "Rejetée")));
        }
        return out;
    }

    private static JSONObject ligneJson(ImportClientControle.Ligne l, String etat) {
        return new JSONObject().put("ligne", l.getNumero()).put("nom", l.getNom()).put("prenoms", l.getPrenoms())
                .put("telephone", l.getTelephone()).put("motif", l.getMotif()).put("etat", etat);
    }

    /** Numeros, parmi ceux demandes, deja portes par un client standard. Une seule requete. */
    private Set<String> numerosStandardsExistants(Set<String> numeros) {
        Set<String> pris = new java.util.HashSet<>();
        if (numeros.isEmpty()) {
            return pris;
        }
        List<String> liste = new ArrayList<>(numeros);
        for (int debut = 0; debut < liste.size(); debut += 500) {
            List<String> lot = liste.subList(debut, Math.min(debut + 500, liste.size()));
            try {
                pris.addAll(em
                        .createQuery("SELECT t.strTELEPHONE FROM TClient t WHERE t.strTELEPHONE IN ?1"
                                + " AND t.lgTYPECLIENTID.lgTYPECLIENTID = ?2", String.class)
                        .setParameter(1, lot).setParameter(2, ClientStandardSaisie.TYPE_CLIENT_STANDARD)
                        .getResultList());
            } catch (Exception e) {
                LOG.log(Level.SEVERE, "numerosStandardsExistants", e);
            }
        }
        return pris;
    }

    /**
     * Cree un client standard a partir d'une ligne retenue. Chaque ligne est ecrite pour elle-meme : une ligne en echec
     * ne doit pas emporter les suivantes, ce qui etait tout le defaut de l'import historique.
     */
    private String creerUnClientStandard(dal.TUser operateur, ImportClientControle.Ligne ligne) {
        dal.dataManager odm = new dal.dataManager();
        odm.initEntityManager();
        try {
            dal.TUser user = odm.getEm().find(dal.TUser.class, operateur.getLgUSERID());
            bll.configManagement.clientManagement ocm = new bll.configManagement.clientManagement(odm, user);
            dal.TCompteClient compte = ocm.createClient(ligne.getNom(), ligne.getPrenoms(), "", null, "", "", "", "",
                    "", "", "", 0.0, 0.0, 0, ClientStandardSaisie.TYPE_CLIENT_STANDARD, CATEGORIE_AYANT_DROIT_IMPORT,
                    RISQUE_IMPORT, "", 0, 1, "", 0.0, "", 0, false, null);
            if (compte == null) {
                return StringUtils.defaultIfBlank(ocm.getDetailmessage(), "Création refusée par le serveur.");
            }
            /* telephone ecrit dans la transaction locale du client (l'import n'a pas de transaction JTA) */
            TClient client = odm.getEm().find(TClient.class, compte.getLgCLIENTID().getLgCLIENTID());
            if (client != null) {
                odm.BeginTransaction();
                client.setStrTELEPHONE(StringUtils.trimToNull(ligne.getTelephone()));
                odm.getEm().merge(client);
                odm.CloseTransaction();
            }
            return "";
        } catch (Exception e) {
            if (odm.getEm() != null && odm.getEm().getTransaction().isActive()) {
                odm.getEm().getTransaction().rollback();
            }
            LOG.log(Level.SEVERE, "creation du client importe ligne " + ligne.getNumero(), e);
            return "Erreur serveur : " + StringUtils.defaultString(e.getMessage());
        } finally {
            odm.closeEntityManager();
        }
    }

    private static final String CATEGORIE_AYANT_DROIT_IMPORT = "555146116095894790";

    private static final String RISQUE_IMPORT = "55181642844215217016";

    @javax.ejb.EJB
    private ImportClientDepot importClientDepot;

    @Override
    public String clientStandardPortantLeNumero(String telephoneLocal) {
        if (StringUtils.isBlank(telephoneLocal)) {
            return null;
        }
        try {
            List<TClient> trouves = em
                    .createQuery("SELECT t FROM TClient t WHERE t.strTELEPHONE = ?1"
                            + " AND t.lgTYPECLIENTID.lgTYPECLIENTID = ?2", TClient.class)
                    .setParameter(1, telephoneLocal).setParameter(2, ClientStandardSaisie.TYPE_CLIENT_STANDARD)
                    .setMaxResults(1).getResultList();
            if (trouves.isEmpty()) {
                return null;
            }
            TClient c = trouves.get(0);
            return (StringUtils.trimToEmpty(c.getStrFIRSTNAME()) + " " + StringUtils.trimToEmpty(c.getStrLASTNAME()))
                    .trim();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "clientStandardPortantLeNumero", e);
            return null;
        }
    }

    @Override
    public void enregistrerTelephone(String clientId, String telephoneLocal) {
        TClient client = em.find(TClient.class, clientId);
        if (client == null) {
            return;
        }
        client.setStrTELEPHONE(StringUtils.trimToNull(telephoneLocal));
        em.merge(client);
    }

    @Override
    public JSONObject listClients(String search, String typeClientId, boolean actifs, boolean btnDelete,
            boolean btnDesactiver, int start, int limit) {
        return listClients(search, typeClientId, actifs, btnDelete, btnDesactiver, start, limit, null);
    }

    @Override
    public JSONObject listClients(String search, String typeClientId, boolean actifs, boolean btnDelete,
            boolean btnDesactiver, int start, int limit, String mode) {
        JSONObject json = new JSONObject();
        JSONArray results = new JSONArray();
        try {
            String statut = actifs ? commonparameter.statut_enable : commonparameter.statut_disable;
            String where = clauseListeClients(search, typeClientId, mode);

            TypedQuery<Long> qc = em.createQuery("SELECT COUNT(t)" + where, Long.class);
            bindClauseListeClients(qc, search, typeClientId, statut, mode);
            long total = qc.getSingleResult();

            TypedQuery<TClient> q = em.createQuery(
                    "SELECT t" + where + " ORDER BY t.lgTYPECLIENTID.strDESCRIPTION ASC, t.strFIRSTNAME ASC",
                    TClient.class);
            bindClauseListeClients(q, search, typeClientId, statut, mode);
            if (limit > 0) {
                q.setFirstResult(Math.max(0, start)).setMaxResults(limit);
            }
            List<TClient> clients = q.getResultList();

            // ---- Chargements groupes pour la page (au lieu d'une requete par ligne) ----
            List<String> clientIds = new ArrayList<>();
            for (TClient c : clients) {
                clientIds.add(c.getLgCLIENTID());
            }
            Map<String, TCompteClient> compteParClient = new HashMap<>();
            Map<String, Long> differeParCompte = new HashMap<>();
            Map<String, Long> encoursTpParCompte = new HashMap<>();
            Map<String, TCompteClientTiersPayant> tpPrincipalParCompte = new HashMap<>();
            Map<String, Integer> nombreTpParCompte = new HashMap<>();
            Map<String, TAyantDroit> ayantDroitParClient = new HashMap<>();
            if (!clientIds.isEmpty()) {
                for (TCompteClient compte : em
                        .createQuery("SELECT o FROM TCompteClient o WHERE o.lgCLIENTID.lgCLIENTID IN ?1",
                                TCompteClient.class)
                        .setParameter(1, clientIds).getResultList()) {
                    compteParClient.putIfAbsent(compte.getLgCLIENTID().getLgCLIENTID(), compte);
                }
                List<String> compteIds = new ArrayList<>();
                for (TCompteClient compte : compteParClient.values()) {
                    compteIds.add(compte.getLgCOMPTECLIENTID());
                }
                if (!compteIds.isEmpty()) {
                    for (Object[] r : (List<Object[]>) em
                            .createQuery("SELECT o.lgCOMPTECLIENTID.lgCOMPTECLIENTID, SUM(o.intPRICERESTE)"
                                    + " FROM TPreenregistrementCompteClient o"
                                    + " WHERE o.lgCOMPTECLIENTID.lgCOMPTECLIENTID IN ?1"
                                    /* retours du 09/10 (1) : memes ventes que le releve et la liste des differes */
                                    + " AND o.strSTATUT = 'is_Closed' AND o.lgPREENREGISTREMENTID.bISCANCEL = false"
                                    + " GROUP BY o.lgCOMPTECLIENTID.lgCOMPTECLIENTID")
                            .setParameter(1, compteIds).getResultList()) {
                        differeParCompte.put(String.valueOf(r[0]), r[1] != null ? ((Number) r[1]).longValue() : 0L);
                    }
                    for (Object[] r : (List<Object[]>) em
                            .createQuery("SELECT p.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTID.lgCOMPTECLIENTID,"
                                    + " SUM(p.intPRICERESTE) FROM TPreenregistrementCompteClientTiersPayent p"
                                    + " WHERE p.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTID.lgCOMPTECLIENTID IN ?1"
                                    + " AND p.strSTATUTFACTURE <> ?2 AND p.lgPREENREGISTREMENTID.strSTATUT = ?3"
                                    + " AND p.lgPREENREGISTREMENTID.bISCANCEL = false"
                                    + " AND p.lgPREENREGISTREMENTID.intPRICE > 0"
                                    + " GROUP BY p.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTID.lgCOMPTECLIENTID")
                            .setParameter(1, compteIds).setParameter(2, commonparameter.statut_paid)
                            .setParameter(3, commonparameter.statut_is_Closed).getResultList()) {
                        encoursTpParCompte.put(String.valueOf(r[0]), r[1] != null ? ((Number) r[1]).longValue() : 0L);
                    }
                    for (TCompteClientTiersPayant tp : em.createQuery(
                            "SELECT o FROM TCompteClientTiersPayant o"
                                    + " WHERE o.lgCOMPTECLIENTID.lgCOMPTECLIENTID IN ?1 AND o.intPRIORITY = 1",
                            TCompteClientTiersPayant.class).setParameter(1, compteIds).getResultList()) {
                        tpPrincipalParCompte.putIfAbsent(tp.getLgCOMPTECLIENTID().getLgCOMPTECLIENTID(), tp);
                    }
                    // Nombre total de tiers payants par client : permet d'afficher "ORGANISME +N"
                    // quand le client a plusieurs assurances (principale + complementaires)
                    for (Object[] r : (List<Object[]>) em
                            .createQuery("SELECT o.lgCOMPTECLIENTID.lgCOMPTECLIENTID, COUNT(o)"
                                    + " FROM TCompteClientTiersPayant o"
                                    + " WHERE o.lgCOMPTECLIENTID.lgCOMPTECLIENTID IN ?1"
                                    + " GROUP BY o.lgCOMPTECLIENTID.lgCOMPTECLIENTID")
                            .setParameter(1, compteIds).getResultList()) {
                        nombreTpParCompte.put(String.valueOf(r[0]), r[1] != null ? ((Number) r[1]).intValue() : 0);
                    }
                }
                for (TAyantDroit ad : em
                        .createQuery("SELECT o FROM TAyantDroit o WHERE o.lgCLIENTID.lgCLIENTID IN ?1"
                                + " ORDER BY o.dtCREATED ASC", TAyantDroit.class)
                        .setParameter(1, clientIds).getResultList()) {
                    ayantDroitParClient.putIfAbsent(ad.getLgCLIENTID().getLgCLIENTID(), ad);
                }
            }

            // ---- Construction des lignes : memes cles que la JSP historique ----
            for (TClient c : clients) {
                JSONObject row = new JSONObject();
                row.put("BTNDELETE", btnDelete);
                row.put("P_BTN_DESACTIVER_CLIENT", btnDesactiver);

                TCompteClient compte = compteParClient.get(c.getLgCLIENTID());
                String compteId = "";
                if (compte != null) {
                    compteId = compte.getLgCOMPTECLIENTID();
                    int solde = compte.getDecBalance() != null ? compte.getDecBalance().intValue() : 0;
                    row.put("dbl_SOLDE", conversion.AmountFormat(solde, '.'));
                    row.put("dbl_SOLDE_BIS", solde);
                    row.put("dbl_CAUTION", compte.getDblCAUTION());
                    row.put("lg_COMPTE_CLIENT_ID", compteId);
                    long differe = differeParCompte.getOrDefault(compteId, 0L)
                            + encoursTpParCompte.getOrDefault(compteId, 0L);
                    row.put("dbl_total_differe", differe);
                }
                if (c.getRemise() != null) {
                    row.put("remiseId", c.getRemise().getLgREMISEID());
                }

                row.put("int_NOMBRE_TIERS_PAYANT", nombreTpParCompte.getOrDefault(compteId, 0));
                TCompteClientTiersPayant tp = tpPrincipalParCompte.get(compteId);
                if (tp != null) {
                    row.put("lg_TYPE_TIERS_PAYANT_ID",
                            tp.getLgTIERSPAYANTID().getLgTYPETIERSPAYANTID().getStrLIBELLETYPETIERSPAYANT());
                    row.put("lg_TIERS_PAYANT_ID", tp.getLgTIERSPAYANTID().getStrFULLNAME());
                    row.put("int_POURCENTAGE", tp.getIntPOURCENTAGE());
                    row.put("int_PRIORITY", tp.getIntPRIORITY());
                    row.put("dbl_QUOTA_CONSO_MENSUELLE",
                            tp.getDblQUOTACONSOMENSUELLE() != null ? tp.getDblQUOTACONSOMENSUELLE() : 0);
                    row.put("dbl_QUOTA_CONSO_VENTE",
                            tp.getDblQUOTACONSOVENTE() != null ? tp.getDblQUOTACONSOVENTE() : 0);
                    row.put("dbl_PLAFOND", tp.getDblPLAFOND() != null ? tp.getDblPLAFOND() : 0);
                    row.put("db_PLAFOND_ENCOURS", tp.getDbPLAFONDENCOURS() != null ? tp.getDbPLAFONDENCOURS() : 0);
                    row.put("b_IsAbsolute", tp.getBIsAbsolute());
                }

                String categorieAyantDroit = "", risque = "";
                if ("1".equals(c.getLgTYPECLIENTID().getLgTYPECLIENTID())) {
                    TAyantDroit ad = ayantDroitParClient.get(c.getLgCLIENTID());
                    if (ad != null) {
                        categorieAyantDroit = ad.getLgCATEGORIEAYANTDROITID() != null
                                ? ad.getLgCATEGORIEAYANTDROITID().getStrLIBELLECATEGORIEAYANTDROIT() : "";
                        risque = ad.getLgRISQUEID() != null ? ad.getLgRISQUEID().getStrLIBELLERISQUE() : "";
                    }
                }

                row.put("lg_CLIENT_ID", c.getLgCLIENTID());
                row.put("str_CODE_INTERNE", c.getStrCODEINTERNE());
                row.put("str_FIRST_NAME", c.getStrFIRSTNAME());
                row.put("lg_CATEGORY_CLIENT_ID",
                        c.getLgCATEGORYCLIENTID() != null ? c.getLgCATEGORYCLIENTID().getStrLIBELLE() : "");
                row.put("lg_COMPANY_ID", c.getLgCOMPANYID() != null ? c.getLgCOMPANYID().getStrRAISONSOCIALE() : "");
                row.put("str_LAST_NAME", c.getStrLASTNAME());
                row.put("str_FIRST_LAST_NAME", c.getStrFIRSTNAME() + " " + c.getStrLASTNAME());
                row.put("str_NUMERO_SECURITE_SOCIAL", c.getStrNUMEROSECURITESOCIAL());
                row.put("dt_NAISSANCE",
                        toolkits.utils.date.DateToString(c.getDtNAISSANCE(), toolkits.utils.date.formatterShort));
                row.put("str_SEXE", c.getStrSEXE());
                row.put("str_ADRESSE", c.getStrADRESSE());
                row.put("str_TELEPHONE", StringUtils.defaultString(c.getStrTELEPHONE()));
                row.put("str_DOMICILE", c.getStrDOMICILE());
                row.put("str_AUTRE_ADRESSE", c.getStrAUTREADRESSE());
                row.put("str_CODE_POSTAL", c.getStrCODEPOSTAL());
                row.put("str_COMMENTAIRE", c.getStrCOMMENTAIRE());
                row.put("lg_RISQUE_ID", risque);
                if (c.getLgVILLEID() != null) {
                    row.put("lg_VILLE_ID", c.getLgVILLEID().getStrName());
                }
                row.put("lg_CATEGORIE_AYANTDROIT_ID", categorieAyantDroit);
                // un client sans type de client ne doit pas faire echouer toute la liste
                if (c.getLgTYPECLIENTID() != null) {
                    row.put("lg_TYPE_CLIENT_ID", c.getLgTYPECLIENTID().getStrNAME());
                }
                row.put("str_STATUT", c.getStrSTATUT());
                if (c.getDtCREATED() != null) {
                    row.put("dt_CREATED",
                            toolkits.utils.date.DateToString(c.getDtCREATED(), toolkits.utils.date.formatterShort));
                }
                results.put(row);
            }
            return json.put("total", total).put("total_differe", 0).put("results", results);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "listClients", e);
            return json.put("total", 0).put("total_differe", 0).put("results", results);
        }
    }

    @Override
    public JSONObject lireConsentement(String clientId) {
        TClient tc = getEmg().find(TClient.class, clientId);
        if (tc == null) {
            return new JSONObject().put("success", false).put("msg", "Client introuvable");
        }
        return new JSONObject().put("success", true).put("consentSms",
                tc.getBoolCONSENTSMS() == null ? JSONObject.NULL : tc.getBoolCONSENTSMS());
    }

    @Override
    public JSONObject enregistrerConsentement(String clientId, Boolean consent) {
        try {
            TClient tc = getEmg().find(TClient.class, clientId);
            if (tc == null) {
                return new JSONObject().put("success", false).put("msg", "Client introuvable");
            }
            tc.setBoolCONSENTSMS(consent);
            tc.setDtUPDATED(new Date());
            getEmg().merge(tc);
            return new JSONObject().put("success", true).put("consentSms", consent == null ? JSONObject.NULL : consent);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "consentement client", e);
            return new JSONObject().put("success", false).put("msg", "L'enregistrement du consentement a échoué");
        }
    }

    /** Plan du 14/12, point 8 : interdiction de servir le client (t_client.bool_INTERDICTION, V8.6.4). */
    @Override
    public JSONObject lireInterdiction(String clientId) {
        try {
            java.util.List<?> r = getEmg()
                    .createNativeQuery("SELECT IFNULL(bool_INTERDICTION, 0) FROM t_client WHERE lg_CLIENT_ID = ?1")
                    .setParameter(1, clientId).getResultList();
            if (r.isEmpty()) {
                return new JSONObject().put("success", false).put("msg", "Client introuvable");
            }
            return new JSONObject().put("success", true).put("interdit", ((Number) r.get(0)).intValue() == 1);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "interdiction client", e);
            return new JSONObject().put("success", false).put("msg", "Lecture de l'interdiction impossible");
        }
    }

    @Override
    public JSONObject enregistrerInterdiction(String clientId, boolean interdit) {
        try {
            int n = getEmg()
                    .createNativeQuery("UPDATE t_client SET bool_INTERDICTION = ?1, dt_UPDATED = NOW()"
                            + " WHERE lg_CLIENT_ID = ?2")
                    .setParameter(1, interdit ? 1 : 0).setParameter(2, clientId).executeUpdate();
            if (n != 1) {
                return new JSONObject().put("success", false).put("msg", "Client introuvable");
            }
            return new JSONObject().put("success", true).put("interdit", interdit);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "interdiction client", e);
            return new JSONObject().put("success", false).put("msg", "L'enregistrement de l'interdiction a échoué");
        }
    }
}
