/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import java.util.logging.Level;

import com.google.common.collect.HashBiMap;
import commonTasks.dto.ManagedUserVM;
import dal.TPrivilege;
import dal.TRole;
import dal.TRoleUser;
import dal.TUser;
import filter.Privilege;
import java.util.Collection;
import java.util.HashMap;

import java.util.List;
import java.util.Map;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.*;
import javax.ws.rs.core.Response;
import org.json.JSONArray;

import org.json.JSONObject;
import rest.service.dto.ConnexionBadgeDTO;
import rest.service.UserService;
import rest.service.dto.AccountInfoDTO;
import util.CommonUtils;
import util.Constant;

/**
 * @author koben
 */
@Path("v1/user")
@Produces("application/json")
@Consumes("application/json")
public class AccountResource {

    private static final java.util.logging.Logger LOG = java.util.logging.Logger
            .getLogger(AccountResource.class.getName());

    @EJB
    private UserService userService;
    @EJB
    private rest.service.impl.ReceptionMobileService receptionMobile;
    @EJB
    private rest.service.impl.MotDePasseProvisoire motDePasseProvisoire;

    /**
     * Objet « droits » de la connexion. Demandes des applications mobiles (10) : creerInventaire ; demande 75 B :
     * voirStockTheorique et voirDejaCompte (droits du profil), cumulQuantite (parametre de l'officine).
     */
    static JSONObject droitsInventaire(List<TPrivilege> privileges, boolean cumulQuantite) {
        return new JSONObject().put("creerInventaire", CommonUtils.hasAuthorityByName(privileges, "P_CREER_INVENTAIRE"))
                .put("voirStockTheorique",
                        CommonUtils.hasAuthorityByName(privileges, ErpRessource.P_INVENTAIRE_VOIR_STOCK_THEORIQUE))
                .put("voirDejaCompte",
                        CommonUtils.hasAuthorityByName(privileges, ErpRessource.P_INVENTAIRE_VOIR_DEJA_COMPTE))
                .put("cumulQuantite", cumulQuantite);
    }

    /**
     * Demande 85 (Prestige Inventaire V3 5.3.0) : capacites.commentaireLigne = true, les lignes des routes
     * ws/inventaires/details* portent str_COMMENTAIRE. S'ajoute a l'objet « capacites » s'il existe deja (cumulServeur,
     * demande 82) sans le remplacer.
     */
    static JSONObject capaciteCommentaireLigne(JSONObject json) {
        JSONObject capacites = json.optJSONObject("capacites");
        json.put("capacites", (capacites == null ? new JSONObject() : capacites).put("commentaireLigne", true));
        return json;
    }

    @EJB
    private rest.service.impl.RhBadgeService rhBadgeService;
    @Inject
    HttpServletRequest request;

    @POST
    @Path("auth")
    public Response auth(ManagedUserVM managedUser) {
        JSONObject json = new JSONObject();

        String login = managedUser == null ? null : managedUser.getLogin();
        String ip = request.getRemoteAddr();
        rest.securite.LimiteConnexion limite = rest.securite.LimiteConnexion.instance();
        long attente = limite.attenteSecondes(login, ip);
        if (attente > 0) {
            /* audit du 12/10 (E2) : trop d'essais, le mot de passe n'est meme pas verifie */
            LOG.log(Level.WARNING, "Connexion refusee (trop d''essais) depuis {0}", ip);
            return Response.ok().entity(json.put("success", false).put("attente", attente)
                    .put("message", rest.securite.LimiteConnexion.message(attente)).toString()).build();
        }
        /*
         * audit du 12/10 (E3) : un identifiant de session connu avant la connexion n'est plus valable apres (fixation
         * de session). Change AVANT la connexion, pour que le journal des sessions note le nouvel identifiant.
         */
        if (request.getSession(false) != null) {
            request.changeSessionId();
        }
        /*
         * Demande du 10/12 (compte dici) : mot de passe provisoire, la session n'est pas ouverte tant qu'il n'est pas
         * change (la page de connexion demande le nouveau mot de passe, sans fenetre).
         */
        if (motDePasseProvisoire.aChanger(login, managedUser == null ? null : managedUser.getPassword())) {
            limite.succes(login, ip);
            return Response.ok().entity(json.put("success", false).put("changerMotDePasse", true)
                    .put("longueurMin", motDePasseProvisoire.longueurMin())
                    .put("message", "Mot de passe provisoire : choisissez votre nouveau mot de passe.").toString())
                    .build();
        }
        TUser tu = userService.connexion(managedUser, request);
        if (tu == null) {
            long bloque = limite.echec(login, ip);
            json.put("success", false);
            json.put("message", bloque > 0 ? rest.securite.LimiteConnexion.message(bloque)
                    : "Identifiant ou mot de passe incorrect.");
            if (bloque > 0) {
                json.put("attente", bloque);
                LOG.log(Level.WARNING, "Connexion bloquee {0} s apres plusieurs echecs depuis {1}",
                        new Object[] { bloque, ip });
            }
            return Response.ok().entity(json.toString()).build();
        }
        limite.succes(login, ip);
        return sessionOuverte(tu);
    }

    /**
     * Demande du 10/12 (compte dici) : remplace le mot de passe provisoire puis ouvre la session avec le nouveau. Meme
     * limite d'essais que la connexion ; aucun mot de passe n'est trace.
     */
    @POST
    @Path("auth-changer-mot-de-passe")
    public Response changerMotDePasseProvisoire(rest.service.dto.ChangementMotDePasseDTO demande) {
        JSONObject json = new JSONObject();
        String login = demande == null ? null : demande.getLogin();
        String ip = request.getRemoteAddr();
        rest.securite.LimiteConnexion limite = rest.securite.LimiteConnexion.instance();
        long attente = limite.attenteSecondes(login, ip);
        if (attente > 0) {
            return Response.ok().entity(json.put("success", false).put("attente", attente)
                    .put("message", rest.securite.LimiteConnexion.message(attente)).toString()).build();
        }
        String refus = demande == null ? "Identifiant ou mot de passe incorrect."
                : motDePasseProvisoire.changer(login, demande.getPassword(), demande.getNouveau());
        if (refus != null) {
            if (!motDePasseProvisoire.aChanger(login, demande == null ? null : demande.getPassword())) {
                // identifiants faux : compte comme un echec de connexion (le refus d'un nouveau mot de passe trop
                // court n'en est pas un)
                limite.echec(login, ip);
            }
            return Response.ok()
                    .entity(json.put("success", false).put("changerMotDePasse", true).put("message", refus).toString())
                    .build();
        }
        LOG.log(Level.INFO, "Mot de passe provisoire remplace pour le compte {0}", login);
        if (request.getSession(false) != null) {
            request.changeSessionId();
        }
        commonTasks.dto.ManagedUserVM nouveau = new commonTasks.dto.ManagedUserVM();
        nouveau.setLogin(login);
        nouveau.setPassword(demande.getNouveau());
        TUser tu = userService.connexion(nouveau, request);
        if (tu == null) {
            return Response.ok().entity(
                    json.put("success", false).put("message", "Identifiant ou mot de passe incorrect.").toString())
                    .build();
        }
        limite.succes(login, ip);
        return sessionOuverte(tu);
    }

    /**
     * Demande du 16/10 : connexion par le QR code du badge RH (douchette sur la page de connexion). Meme session que le
     * mot de passe ; refus sans motif (« Badge non reconnu »). Essais limites par numero de badge et par poste, comme
     * le mot de passe. Le contenu lu porte le secret du badge : il n'est jamais trace.
     */
    @POST
    @Path("auth-badge")
    public Response authBadge(ConnexionBadgeDTO lu) {
        String contenu = lu == null ? null : lu.getContenu();
        String numero = util.BadgeQr.numero(contenu);
        String cle = "badge:" + (numero == null || numero.indexOf('|') >= 0 ? "" : numero);
        String ip = request.getRemoteAddr();
        rest.securite.LimiteConnexion limite = rest.securite.LimiteConnexion.instance();
        JSONObject json = new JSONObject();
        long attente = limite.attenteSecondes(cle, ip);
        if (attente > 0) {
            LOG.log(Level.WARNING, "Connexion par badge refusee (trop d''essais) depuis {0}", ip);
            return Response.ok().entity(json.put("success", false).put("attente", attente)
                    .put("message", rest.securite.LimiteConnexion.message(attente)).toString()).build();
        }
        if (request.getSession(false) != null) {
            request.changeSessionId();
        }
        rest.service.dto.ResultatConnexionBadge r = userService.connexionParBadge(contenu,
                lu == null ? null : lu.getPin(), request);
        TUser tu = r.getUser();
        /* plan du 08/11, point 14 : badge reconnu, code PIN a taper ou a definir (pas un echec, aucune session) */
        if (tu == null
                && (r.getEtat() == util.BadgePin.Etat.PIN_REQUIS || r.getEtat() == util.BadgePin.Etat.PIN_A_DEFINIR)) {
            boolean requis = r.getEtat() == util.BadgePin.Etat.PIN_REQUIS;
            return Response.ok().entity(json.put("success", false).put(requis ? "pinRequis" : "pinADefinir", true)
                    .put("message", requis ? "Tapez votre code PIN." : MSG_PIN_A_DEFINIR).toString()).build();
        }
        if (tu == null) {
            long bloque = limite.echec(cle, ip);
            boolean pinFaux = r.getEtat() == util.BadgePin.Etat.PIN_FAUX;
            json.put("success", false).put("message", bloque > 0 ? rest.securite.LimiteConnexion.message(bloque)
                    : pinFaux ? "Code PIN incorrect." : Constant.MSG_BADGE_NON_RECONNU);
            if (pinFaux) {
                json.put("pinFaux", true);
            }
            if (bloque > 0) {
                json.put("attente", bloque);
                LOG.log(Level.WARNING, "Connexion par badge bloquee {0} s apres plusieurs echecs depuis {1}",
                        new Object[] { bloque, ip });
            }
            return Response.ok().entity(json.toString()).build();
        }
        limite.succes(cle, ip);
        return sessionOuverte(tu);
    }

    static final String MSG_PIN_A_DEFINIR = "Code PIN non défini : connectez-vous avec votre mot de passe,"
            + " puis définissez votre code dans Mon compte.";

    /**
     * Plan du 08/11, point 14 : etat du code PIN du badge de l'utilisateur connecte (Mon compte) : demande par le
     * parametre, defini (et quand), badge actif.
     */
    @GET
    @Path("badge-pin")
    public Response badgePin() {
        HttpSession hs = request.getSession(false);
        TUser tu = hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        String date = rhBadgeService.pinDate(tu.getLgUSERID());
        return Response.ok()
                .entity(new JSONObject().put("demande", rhBadgeService.pinDemande()).put("defini", date != null)
                        .put("date", date == null ? "" : date)
                        .put("badge", rhBadgeService.aUnBadgeActif(tu.getLgUSERID())).toString())
                .build();
    }

    /**
     * Plan du 08/11, point 14 : definit (ou change) le code PIN du badge de l'utilisateur connecte. Exige le mot de
     * passe actuel : une session ouverte par une photo du badge ne peut pas fixer le code. Essais limites comme la
     * connexion. Ni le mot de passe ni le code ne sont traces.
     */
    @POST
    @Path("badge-pin")
    public Response definirBadgePin(rest.service.dto.DefinitionPinDTO d) {
        HttpSession hs = request.getSession(false);
        TUser tu = hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        JSONObject json = new JSONObject().put("success", false);
        String cle = "pin-compte:" + tu.getLgUSERID(), ip = request.getRemoteAddr();
        rest.securite.LimiteConnexion limite = rest.securite.LimiteConnexion.instance();
        long attente = limite.attenteSecondes(cle, ip);
        if (attente > 0) {
            return Response.ok().entity(json.put("message", rest.securite.LimiteConnexion.message(attente)).toString())
                    .build();
        }
        if (!rhBadgeService.motDePasseJuste(tu.getLgUSERID(), d == null ? null : d.getMotDePasse())) {
            long bloque = limite.echec(cle, ip);
            return Response.ok().entity(json.put("message",
                    bloque > 0 ? rest.securite.LimiteConnexion.message(bloque) : "Mot de passe actuel incorrect.")
                    .toString()).build();
        }
        // relecture du 03/12 : essais limites par compte et par jour (refus « deja pris » et changements), sans remise
        // a
        // zero par un enregistrement reussi : on ne peut pas essayer les codes un a un pour trouver ceux des collegues
        rest.securite.LimitePinCompte parJour = rest.securite.LimitePinCompte.instance();
        String epuise = parJour.refus(tu.getLgUSERID());
        if (epuise != null) {
            return Response.ok().entity(json.put("message", epuise).toString()).build();
        }
        String pin = d.getPin() == null ? null : d.getPin().trim();
        String refus = util.BadgePin.refusFormat(pin);
        if (refus != null) {
            return Response.ok().entity(json.put("message", refus).toString()).build();
        }
        // retour du 03/12 : sans badge, le code PIN seul donne un accord ; il doit dire a qui il appartient. Un code
        // deja pris est refuse, et compte comme un essai manque (pas de recherche des codes des autres)
        if (rhBadgeService.pinPrisParAutre(tu.getLgUSERID(), pin)) {
            parJour.pris(tu.getLgUSERID());
            long bloque = limite.echec(cle, ip);
            LOG.log(Level.INFO, "Code PIN du badge refuse (deja pris) pour {0}", tu.getStrLOGIN());
            return Response.ok()
                    .entity(json
                            .put("message",
                                    bloque > 0 ? rest.securite.LimiteConnexion.message(bloque)
                                            : "Ce code PIN est déjà pris : choisissez-en un autre.")
                            .toString())
                    .build();
        }
        limite.succes(cle, ip);
        rhBadgeService.definirPin(tu.getLgUSERID(), pin);
        parJour.change(tu.getLgUSERID());
        LOG.log(Level.INFO, "Code PIN du badge defini par {0}", tu.getStrLOGIN());
        String date = rhBadgeService.pinDate(tu.getLgUSERID());
        return Response.ok().entity(json.put("success", true).put("date", date)
                .put("message", "Code PIN enregistré le " + date + ".").toString()).build();
    }

    /** Session d'un utilisateur dont la connexion vient d'etre acceptee (mot de passe ou badge). */
    @SuppressWarnings("unchecked")
    private Response sessionOuverte(TUser tu) {
        var dashboard = "dashboard";
        JSONObject json = new JSONObject();
        String xtypeuser = "mainmenumanager";
        HttpSession hs = request.getSession(true);
        json.put("str_LOGIN", tu.getStrLOGIN());
        json.put("str_USER_ID", tu.getLgUSERID());
        json.put("str_FIRST_NAME", tu.getStrFIRSTNAME());
        json.put("str_LAST_NAME", tu.getStrLASTNAME());
        json.put("str_PHONE", tu.getStrPHONE());
        hs.setAttribute(Constant.AIRTIME_USER, tu);

        if (tu.getLgUSERID().equals("00")) {
            xtypeuser = dashboard;
            hs.setAttribute(Constant.USER_ROLE_ID, "00");
        } else {

            Collection<TRoleUser> tRoleUserCollection = tu.getTRoleUserCollection();

            TRoleUser oTRoleUser = tRoleUserCollection.stream()
                    .filter(e -> e.getLgROLEID().getStrSTATUT().equals(Constant.STATUT_ENABLE)).findFirst()
                    .orElse(null);
            TRole role = oTRoleUser.getLgROLEID();
            hs.setAttribute(Constant.USER_ROLE_ID, role.getLgROLEID());
            // Pharmacien, administrateur et super administrateur arrivent sur le tableau de bord (profils reconnus a
            // leur droit P_PROFIL_*, plus a leur nom : faille de droits du 31/10)
            boolean goDashboard = bll.userManagement.user.estRolePharmacien(role)
                    || bll.userManagement.user.estRoleSuperAdmin(role) || bll.userManagement.user.estRoleAdmin(role);
            xtypeuser = goDashboard ? dashboard : "mainmenumanager";

        }

        json.put("xtypeuser", xtypeuser);
        hs.setAttribute("PRESTIGE_XTYPEUSER", xtypeuser);

        json.put("str_PIC", "../general/resources/images/photo_personne/" + tu.getStrPIC());
        json.put("lg_EMPLACEMENT_ID", tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        json.put("OFFICINE", tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID().equals(Constant.PROCESS_SUCCESS)
                ? userService.getOfficine().getStrNOMABREGE() : tu.getLgEMPLACEMENTID().getStrDESCRIPTION());
        List<TPrivilege> lstTPrivilege = userService.getAllPrivilege(tu);
        hs.setAttribute(Constant.USER_LIST_PRIVILEGE, lstTPrivilege);
        boolean asAuthority = CommonUtils.hasAuthorityByName(lstTPrivilege, Constant.P_BT_UPDATE_PRICE_EDIT);
        List<TPrivilege> hsAttribute = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        boolean asAuthorityVente = CommonUtils.hasAuthorityByName(hsAttribute, Constant.SHOW_VENTE);
        boolean allActivitis = CommonUtils.hasAuthorityByName(hsAttribute, Constant.P_SHOW_ALL_ACTIVITY);
        boolean afficherStockVente = CommonUtils.hasAuthorityByName(lstTPrivilege,
                Constant.P_AFFICHER_STOCK_A_LA_VENTE);
        hs.setAttribute(Constant.P_SHOW_ALL_ACTIVITY, allActivitis);
        hs.setAttribute(Constant.SHOW_VENTE, asAuthorityVente);
        hs.setAttribute(Constant.UPDATE_PRICE, asAuthority);
        /*
         * demandes des applications mobiles (10) : role explicite et droit de creer un inventaire (ajouts : xtypeuser
         * et privileges restent)
         */
        JSONObject role = roleDe(tu);
        hs.setAttribute("PRESTIGE_ROLE", role.toString());
        json.put("role", role);
        json.put("droits", droitsInventaire(lstTPrivilege, receptionMobile.cumulQuantiteInventaire()));
        /* demande 82 A : le serveur additionne lui-meme une saisie « ajouter » (ligne/quantite, mode + cle) */
        json.put("capacites", new JSONObject().put("cumulServeur", true));
        json.put("success", true);
        json.put("privileges", new JSONArray(
                List.of(new Privilege("canUpdatePrice", asAuthority), new Privilege("showStock", afficherStockVente))));

        capaciteCommentaireLigne(json);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("logout")
    public Response deconnection() {
        JSONObject json = new JSONObject();
        HttpSession hs = request.getSession(false);
        if (hs == null) {
            // deja deconnecte : rien a fermer, et surtout pas de session creee pour l'occasion (13/10)
            return Response.ok().entity(json.put("success", true).toString()).build();
        }
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        boolean invalide = userService.deConnexion(request, tu);
        json.put("success", invalide);
        return Response.ok().entity(json.toString()).build();

    }

    /**
     * Retour du 15/12 : longueur minimale des mots de passe en vigueur, pour les ecrans (Mon compte, utilisateurs) qui
     * la rappellent avant l'envoi. Le serveur la verifie de toute facon.
     */
    @GET
    @Path("mot-de-passe-regle")
    public Response regleMotDePasse() {
        HttpSession hs = request.getSession(false);
        TUser tu = hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        return Response.ok().entity(
                new JSONObject().put("success", true).put("longueurMin", motDePasseProvisoire.longueurMin()).toString())
                .build();
    }

    @GET
    @Path("account")
    public Response account() {
        HttpSession hs = request.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        JSONObject json = new JSONObject();
        rest.service.dto.AccountInfoDTO compte = this.userService.getAccount(tu);
        if (compte == null) {
            // J30-5 : base injoignable ; l'ecran reessaie au lieu d'afficher une erreur 500
            return Response.status(Response.Status.SERVICE_UNAVAILABLE).entity(json.put("success", false)
                    .put("indisponible", true).put("msg", "Base de données momentanément injoignable").toString())
                    .build();
        }
        return Response.ok().entity(json.put("accountInfo", new JSONObject(compte)).toString()).build();
    }

    @POST
    @Path("account")
    public Response updateAccount(AccountInfoDTO accountInfo) {
        HttpSession hs = request.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            throw new RuntimeException(Constant.DECONNECTED_MESSAGE);
        }

        /*
         * Plan du 15/12, point 2 : seul le compte connecte se modifie ici (l'identifiant envoye par l'ecran etait pris
         * tel quel : un compte connecte pouvait changer le mot de passe d'un autre). Le nouveau mot de passe compte au
         * moins 8 caracteres, comme a l'ecran et a la reinitialisation par un administrateur. Jamais trace.
         */
        JSONObject json = new JSONObject();
        if (accountInfo == null) {
            return Response.ok().entity(json.put("success", false).put("msg", "Demande vide.").toString()).build();
        }
        if (accountInfo.getLgUSERID() != null && !accountInfo.getLgUSERID().equals(tu.getLgUSERID())) {
            return Response.status(Response.Status.FORBIDDEN).entity(
                    json.put("success", false).put("msg", "Seul votre propre compte se modifie ici.").toString())
                    .build();
        }
        String mdp = accountInfo.getStrPASSWORD();
        /*
         * contre-verification de Codex : un mot de passe fait d'espaces serait enregistre puis toujours refuse a la
         * connexion (vide pour l'ecran de connexion)
         */
        if (mdp != null && !mdp.isEmpty() && mdp.trim().isEmpty()) {
            return Response.ok()
                    .entity(json.put("success", false).put("msg",
                            "Le mot de passe ne peut pas être fait seulement d'espaces : rien n'est enregistré.")
                            .toString())
                    .build();
        }
        /* retour du 15/12 : longueur minimale parametrable (KEY_MDP_LONGUEUR_MIN, 8 par defaut) */
        int longueur = motDePasseProvisoire.longueurMin();
        if (mdp != null && !mdp.isEmpty() && mdp.length() < longueur) {
            return Response.ok()
                    .entity(json.put("success", false).put("msg",
                            rest.service.impl.LongueurMotDePasse.message(longueur) + " : rien n'est enregistré.")
                            .toString())
                    .build();
        }
        accountInfo.setLgUSERID(tu.getLgUSERID());
        tu = this.userService.updateProfilUser(accountInfo);
        hs.setAttribute(Constant.AIRTIME_USER, tu);
        return Response.ok()
                .entity(json.put("success", true).put("motDePasseChange", mdp != null && !mdp.isEmpty()).toString())
                .build();
    }

    /** Code de role stable (SYSTEME, SUPER_ADMINISTRATEUR, ADMINISTRATEUR, PHARMACIEN, AUTRE) et libelle affichable. */
    static JSONObject roleDe(TUser tu) {
        if ("00".equals(tu.getLgUSERID())) {
            return new JSONObject().put("code", "SYSTEME").put("libelle", "Système");
        }
        TRole role = tu.getTRoleUserCollection() == null ? null : tu.getTRoleUserCollection().stream()
                .filter(e -> e.getLgROLEID() != null && Constant.STATUT_ENABLE.equals(e.getLgROLEID().getStrSTATUT()))
                .map(TRoleUser::getLgROLEID).findFirst().orElse(null);
        String nom = role == null ? null : role.getStrNAME();
        String code;
        if (nom == null) {
            code = "AUTRE";
        } else if (bll.userManagement.user.estRoleSuperAdmin(role)) {
            code = "SUPER_ADMINISTRATEUR";
        } else if (bll.userManagement.user.estRoleAdmin(role)) {
            code = "ADMINISTRATEUR";
        } else if (bll.userManagement.user.estRolePharmacien(role)) {
            code = "PHARMACIEN";
        } else if ("SYSTEM_USER".equalsIgnoreCase(nom)) {
            code = "SYSTEME";
        } else {
            code = "AUTRE";
        }
        return new JSONObject().put("code", code).put("libelle", nom == null ? "" : nom);
    }

    /**
     * Demandes des applications mobiles (9) : les droits de la session, en une fois, sous leur nom technique. Lecture
     * seule (tout est en session). Les applications masquent menus et boutons ; le serveur reste juge a chaque appel.
     */
    @GET
    @Path("droits")
    @SuppressWarnings("unchecked")
    public Response droits() {
        HttpSession hs = request.getSession(false);
        TUser tu = hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", "Veuillez vous connecter").toString())
                    .build();
        }
        List<TPrivilege> l = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        JSONArray noms = new JSONArray();
        if (l != null) {
            l.stream().map(TPrivilege::getStrNAME).filter(java.util.Objects::nonNull).distinct().sorted()
                    .forEach(noms::put);
        }
        Object role = hs.getAttribute("PRESTIGE_ROLE");
        return Response.ok()
                .entity(new JSONObject().put("success", true)
                        .put("profil", String.valueOf(hs.getAttribute("PRESTIGE_XTYPEUSER")))
                        .put("role", role == null ? roleDe(tu) : new JSONObject(role.toString())).put("droits", noms)
                        /* demande 82 C : relu a l'ouverture d'un inventaire, sans reconnexion */
                        .put("droitsInventaire", droitsInventaire(l == null ? java.util.Collections.emptyList() : l,
                                receptionMobile.cumulQuantiteInventaire()))
                        .toString())
                .build();
    }
}
