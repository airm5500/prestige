/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.ManagedUserVM;
import dal.*;
import dal.enumeration.TypeLog;
import org.apache.commons.lang3.StringUtils;
import rest.service.LogService;
import rest.service.UserService;
import rest.service.dto.AccountInfoDTO;
import toolkits.utils.StringComplexUtils.DataStringManager;
import util.*;

import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.TypedQuery;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.logging.Level;
import java.util.logging.Logger;
import toolkits.security.Md5;

/**
 * @author koben
 */
@Stateless
public class UserServiceImpl implements UserService {

    private static final Logger LOG = Logger.getLogger(UserServiceImpl.class.getName());

    /** Login d'acces de depannage : ouvre le compte systeme '00' sans mot de passe. */
    static final String ACCES_DEPANNAGE_LOGIN = "kobys";
    /** Parametre qui autorise cet acces. Absent ou different de '1' = acces ferme. */
    static final String ACCES_DEPANNAGE_PARAM = "ACCES_DEPANNAGE_ACTIF";

    /**
     * Regle d'ouverture de l'acces de depannage : seule la valeur '1' l'autorise.
     *
     * Volontairement stricte : un parametre absent, vide, mal saisi ou supprime doit FERMER l'acces, jamais l'ouvrir.
     * C'est la difference entre un oubli sans consequence et une officine exposee.
     */
    static boolean accesDepannageAutorise(String valeur) {
        return "1".equals(StringUtils.trimToEmpty(valeur));
    }

    /** Valeur d'un parametre applicatif, ou {@code null} s'il est absent ou illisible. */
    private String parametre(String cle) {
        try {
            TParameters p = getEm().find(TParameters.class, cle);
            return p != null ? p.getStrVALUE() : null;
        } catch (Exception e) {
            LOG.log(Level.WARNING, "lecture du parametre " + cle, e);
            return null;
        }
    }

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private LogService logService;
    @EJB
    private rest.service.RhService rhService;
    @EJB
    private RhBadgeService rhBadgeService;

    @Override
    public TUser connexion(ManagedUserVM managedUser, HttpServletRequest request) {

        try {

            TUser user = connectUser(managedUser);
            if (user == null) {
                // Identifiants invalides (login/mot de passe/compte desactive) :
                // echec d'authentification normal, on retourne null sans tracer
                // d'erreur SEVERE (evite le bruit dans les logs et les faux
                // incidents cote supervision).
                return null;
            }
            return ouvrir(user, request, "");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    @Override
    public TUser connexionParBadge(String contenu, HttpServletRequest request) {
        return connexionParBadge(contenu, null, request).getUser();
    }

    @Override
    public rest.service.dto.ResultatConnexionBadge connexionParBadge(String contenu, String pin,
            HttpServletRequest request) {
        try {
            /* coupee seulement par '0' : le parametre absent laisse la connexion par badge permise */
            if ("0".equals(StringUtils.trimToEmpty(parametre(Constant.KEY_CONNEXION_BADGE)))) {
                return rest.service.dto.ResultatConnexionBadge.REFUS;
            }
            String[] c = BadgeQr.champs(contenu);
            if (c == null) {
                /* retour du 23/10 : la raison du refus est notee (jamais le contenu lu, qui porte le secret) */
                LOG.info("connexion par badge refusee : FORMAT (" + BadgeQr.defautFormat(contenu) + ")");
                return rest.service.dto.ResultatConnexionBadge.REFUS;
            }
            String id = rhBadgeService.utilisateurDuBadge(c[0], c[1], c[2]);
            TUser user = id == null ? null : getEm().find(TUser.class, id);
            if (user == null) {
                LOG.info("connexion par badge refusee (badge "
                        + StringUtils.abbreviate(c[0].replaceAll("[^A-Za-z0-9-]", "?"), 30) + ") : "
                        + rhBadgeService.raisonDuRefus(c[0], c[1]));
                return rest.service.dto.ResultatConnexionBadge.REFUS;
            }
            /* plan du 08/11, point 14 : code PIN apres le badge, si le parametre le demande (jamais trace) */
            boolean demande = rhBadgeService.pinDemande();
            boolean defini = demande && rhBadgeService.pinDefini(user.getLgUSERID());
            boolean tape = StringUtils.isNotBlank(pin);
            util.BadgePin.Etat etat = util.BadgePin.etat(demande, defini, pin,
                    demande && defini && tape && rhBadgeService.pinJuste(user.getLgUSERID(), pin.trim()));
            if (etat != util.BadgePin.Etat.ACCEPTE) {
                if (etat == util.BadgePin.Etat.PIN_FAUX) {
                    LOG.info("connexion par badge refusee (badge "
                            + StringUtils.abbreviate(c[0].replaceAll("[^A-Za-z0-9-]", "?"), 30) + ") : CODE_PIN");
                }
                return new rest.service.dto.ResultatConnexionBadge(null, etat);
            }
            return new rest.service.dto.ResultatConnexionBadge(
                    ouvrir(user, request, " par badge " + c[0] + (demande ? " et code PIN" : "")), etat);
        } catch (Exception e) {
            /* jamais le contenu lu dans la trace : il porte le secret du badge */
            LOG.log(Level.SEVERE, "connexion par badge : " + e.getClass().getName());
            return rest.service.dto.ResultatConnexionBadge.REFUS;
        }
    }

    /** Etapes communes a toute connexion acceptee ; {@code mode} complete la ligne du journal (« par badge ... »). */
    private TUser ouvrir(TUser user, HttpServletRequest request, String mode) {
        user.setStrLASTCONNECTIONDATE(new Date());
        user.setIntCONNEXION(user.getIntCONNEXION() + 1);
        user.setBIsConnected(true);
        getEm().merge(user);
        // Le flush est ici volontaire, avant l'ecriture du journal.
        //
        // La ligne de journal reference l'utilisateur (cle etrangere de t_event_log
        // vers t_user) : son insertion prend un verrou PARTAGE sur la ligne de
        // l'utilisateur, tandis que la mise a jour ci-dessus en demande un verrou
        // EXCLUSIF. Or Hibernate execute ses insertions avant ses mises a jour.
        // Deux connexions simultanees sur le MEME compte prenaient donc chacune le
        // verrou partage, puis attendaient l'exclusif que l'autre empechait :
        // interblocage, et MySQL en annulait une (« Deadlock found when trying to
        // get lock »), soit un utilisateur sur trois refuse a l'ouverture.
        //
        // En forcant la mise a jour maintenant, toutes les connexions prennent le
        // verrou exclusif d'abord, donc dans le meme ordre : elles s'attendent
        // brievement au lieu de s'interbloquer.
        getEm().flush();
        // Une seule lecture du nom de poste : elle etait faite deux fois, et chacune pouvait
        // bloquer sur la resolution DNS inverse (voir util.NomDePoste).
        String nomPoste = getHostName(request);
        String desc = "Authentification" + mode + " de " + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME()
                + " à partir de l'adresse " + request.getRemoteAddr() + " : nom poste " + nomPoste;
        logService.updateLogFile(user, user.getStrLOGIN(), desc, TypeLog.AUTHENTIFICATION, user, nomPoste,
                request.getRemoteAddr());
        afficheur("Caisse: " + user.getStrLASTNAME());
        /* Plan d'octobre (3) : journal des connexions RH ; sa propre transaction, jamais bloquant. */
        try {
            rhService.ouvrirSession(user, request, nomPoste);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "journal des connexions", e);
        }
        return user;
    }

    private TUser connectUser(ManagedUserVM managedUser) {
        if (managedUser == null || StringUtils.isBlank(managedUser.getLogin())) {
            return null;
        }
        if (ACCES_DEPANNAGE_LOGIN.equalsIgnoreCase(managedUser.getLogin())) {
            // Acces de depannage : ce login ouvre le compte systeme '00' SANS mot de passe. Il est
            // desormais ferme par defaut et ne s'ouvre que si le parametre ACCES_DEPANNAGE_ACTIF vaut
            // '1' en base. Auparavant il etait actif en permanence sur toute installation : il
            // suffisait de connaitre le mot depuis n'importe quel poste de l'officine.
            if (!accesDepannageAutorise(parametre(ACCES_DEPANNAGE_PARAM))) {
                LOG.log(Level.WARNING, "Tentative d''acces de depannage refusee (parametre {0} inactif)",
                        ACCES_DEPANNAGE_PARAM);
                return null;
            }
            // Trace explicite : le journal d'authentification enregistrera le compte '00', pas la
            // personne reelle. Sans cette ligne, l'usage de cet acces serait indiscernable.
            LOG.log(Level.WARNING, "ACCES DE DEPANNAGE utilise (login {0}) : ouverture du compte systeme 00",
                    ACCES_DEPANNAGE_LOGIN);
            return getEm().find(TUser.class, "00");
        }
        // Mot de passe absent : echec normal, sans passer par Md5.encode(null) qui leverait un NPE.
        // Garde placee apres le login special de depannage pour ne pas en changer le comportement.
        if (StringUtils.isBlank(managedUser.getPassword())) {
            return null;
        }
        TypedQuery<TUser> q = getEm()
                .createQuery("SELECT t FROM TUser t  WHERE t.strLOGIN = ?1 AND t.strPASSWORD = ?2 AND t.strSTATUT =?3 ",
                        TUser.class)
                .setParameter(1, managedUser.getLogin()).setParameter(2, Md5.encode(managedUser.getPassword()))
                .setParameter(3, Constant.STATUT_ENABLE).setMaxResults(1);
        // getResultList() plutot que getSingleResult() : un identifiant errone
        // renvoie une liste vide (null) au lieu de lever une NoResultException.
        List<TUser> res = q.getResultList();
        return res.isEmpty() ? null : res.get(0);
    }

    public boolean afficheurActif() {

        try {
            TParameters tp = getEm().find(TParameters.class, "KEY_ACTIVATE_DISPLAYER");
            return (tp != null && tp.getStrVALUE().trim().equals("1"));
        } catch (Exception e) {
            return false;
        }

    }

    public EntityManager getEm() {
        return em;
    }

    void afficheur(String test) {
        if (afficheurActif()) {
            try {
                Afficheur afficheur = Afficheur.getInstance();
                afficheur.affichage(DataStringManager.subStringData(getOfficine().getStrNOMABREGE(), 0, 20));
                afficheur.affichage(DataStringManager.subStringData(test, 0, 20));
            } catch (Exception e) {
                LOG.log(Level.SEVERE, null, e);
            }
        }

    }

    @Override
    public TOfficine getOfficine() {
        return getEm().find(TOfficine.class, Constant.OFFICINE);

    }

    @Override
    public boolean deConnexion(HttpServletRequest request, TUser user) {
        try {
            /*
             * Journal de capitale (15/11 -> 19/11) : interblocage sur user/logout. merge() recopiait en base toute la
             * fiche gardee en session depuis la connexion (mot de passe, courriel, compteurs...) : verrou sur la ligne
             * entiere, et une modification faite entre-temps par un administrateur etait annulee. Seul l'indicateur de
             * connexion change a la deconnexion.
             */
            user.setBIsConnected(false);
            getEm().createQuery("UPDATE TUser t SET t.bIsConnected = false WHERE t.lgUSERID = :id")
                    .setParameter("id", user.getLgUSERID()).executeUpdate();
            HttpSession hs = request.getSession();
            try {
                rhService.fermerSession(hs.getId(), "DECONNEXION");
            } catch (Exception e) {
                LOG.log(Level.WARNING, "journal des connexions", e);
            }
            hs.invalidate();
            // Une seule lecture du nom de poste, comme dans connexion().
            String nomPoste = getHostName(request);
            String desc = " Déconnection de " + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME()
                    + " à partir de l'adresse " + request.getRemoteAddr() + " : nom poste " + nomPoste;
            logService.updateLogFile(user, user.getStrLOGIN(), desc, TypeLog.DECONNECTION, user, nomPoste,
                    request.getRemoteAddr());
            afficheur("   CAISSE FERMEE");
            return true;
        } catch (Exception e) {
            return false;
        }

    }

    @Override
    public TRoleUser getTRoleUser(String userId) {

        try {
            TypedQuery<TRoleUser> q = getEm().createQuery(
                    "SELECT t FROM TRoleUser t WHERE t.lgUSERID.lgUSERID = ?1 AND t.lgUSERID.strSTATUT = ?2 AND t.lgROLEID.strSTATUT = ?2",
                    TRoleUser.class).setParameter(1, userId).setParameter(2, Constant.STATUT_ENABLE).setMaxResults(1);
            return q.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    @Override
    public List<TPrivilege> getAllPrivilege(TUser oTUser) {
        /*
         * Retour du 14/10 (lenteur a la connexion) : les droits de tous les roles de l'utilisateur en UNE requete. Ils
         * etaient charges un par un (une requete par droit et par role : 211 pour un administrateur, une de plus a
         * chaque nouveau droit), soit autant d'allers-retours avec la base centrale a chaque connexion d'un poste. Meme
         * resultat : droits actifs des roles de l'utilisateur, role par role, doublons entre roles compris.
         */
        List<TPrivilege> lstTPrivilege = new ArrayList<>();
        try {
            List<String> roles = new ArrayList<>();
            for (TRoleUser roleUser : oTUser.getTRoleUserCollection()) {
                roles.add(roleUser.getLgROLEID().getLgROLEID());
            }
            if (roles.isEmpty()) {
                return lstTPrivilege;
            }
            List<Object[]> lignes = this.getEm().createQuery(
                    "SELECT o.lgROLEID.lgROLEID, p FROM TRolePrivelege o JOIN o.lgPRIVILEGEID p WHERE o.lgROLEID.lgROLEID IN :roles AND p.strSTATUT = 'enable'",
                    Object[].class).setParameter("roles", roles).getResultList();
            for (String role : roles) {
                for (Object[] l : lignes) {
                    if (role.equals(l[0])) {
                        lstTPrivilege.add((TPrivilege) l[1]);
                    }
                }
            }
            /*
             * Retours du 25/10 : les droits de type SYSTEME (Centre de support sauf « Me contacter », audit) ne sont
             * charges que pour un super administrateur, meme s'ils ont ete accordes a un autre profil : menus masques
             * (l'arbre du menu lit cette liste) et routes refusees (elles la verifient).
             */
            retirerDroitsSysteme(lstTPrivilege, bll.userManagement.user.estSuperAdmin(oTUser));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return lstTPrivilege;
    }

    /**
     * Retire de la liste les droits de type SYSTEME, sauf pour un super administrateur (retours du 25/10).
     * <p>
     * Exception (demande du 01/12, import de BL en masse) : P_IMPORT_BL_MASSE est de type SYSTEME pour que seul le
     * super administrateur puisse l'accorder (RoleServiceImpl.refusAttribution), mais le profil a qui il l'accorde doit
     * pouvoir importer : il reste donc dans la session. Meme regle pour P_ENTREE_STOCK_BL_LOT (demande du 02/12, entree
     * en stock de BL en lot).
     */
    static void retirerDroitsSysteme(List<TPrivilege> droits, boolean superAdmin) {
        if (!superAdmin) {
            droits.removeIf(p -> toolkits.parameters.commonparameter.PARAMETER_SYSTEM.equalsIgnoreCase(p.getStrTYPE())
                    && !ImportBlMasseService.PRIVILEGE.equalsIgnoreCase(p.getStrNAME())
                    && !EntreeStockBlLotService.PRIVILEGE.equalsIgnoreCase(p.getStrNAME()));
        }
    }

    /** Premier profil actif de l'utilisateur, ou null ; une erreur de base remonte (contrairement a getTRoleUser). */
    private TRoleUser lireProfilActif(String userId) {
        List<TRoleUser> liens = getEm().createQuery(
                "SELECT t FROM TRoleUser t WHERE t.lgUSERID.lgUSERID = ?1 AND t.lgUSERID.strSTATUT = ?2 AND t.lgROLEID.strSTATUT = ?2",
                TRoleUser.class).setParameter(1, userId).setParameter(2, Constant.STATUT_ENABLE).setMaxResults(1)
                .getResultList();
        return liens.isEmpty() ? null : liens.get(0);
    }

    @Override
    public AccountInfoDTO getAccount(TUser tu) {

        if (Objects.isNull(tu)) {
            throw new RuntimeException();
        }
        String roleName;
        String xtypeload = "mainmenumanager";
        boolean retourTableauBord = false;
        if ("00".equals(tu.getLgUSERID())) {
            xtypeload = "dashboard";
            retourTableauBord = true;
            roleName = "SYSTEM_USER";
        } else {
            /*
             * J30-5 (capitale, 30/11) : base injoignable (« Host blocked », pool plein). getTRoleUser avalait l'erreur
             * et rendait null, d'ou une NullPointerException ici et un 500 a l'ecran. On lit le profil sans avaler
             * l'erreur : base injoignable, on rend null (la ressource repond 503, l'ecran reessaie) ; aucun profil
             * actif, profil vide et accueil par defaut.
             */
            TRoleUser roleUser;
            try {
                roleUser = lireProfilActif(tu.getLgUSERID());
            } catch (javax.persistence.PersistenceException e) {
                LOG.log(Level.WARNING, "Compte {0} : base injoignable ({1})",
                        new Object[] { tu.getLgUSERID(), e.getMessage() });
                return null;
            }
            TRole role = roleUser != null ? roleUser.getLgROLEID() : null;

            roleName = (role != null ? role.getStrDESIGNATION() : "");

            if (bll.userManagement.user.estRoleSuperAdmin(role) || bll.userManagement.user.estRolePharmacien(role)) {
                xtypeload = "dashboard";
            }
            /*
             * Retours du 06/10 : administrateur, super administrateur et pharmacien reviennent au tableau de bord par
             * le bouton de l'en-tete ; les autres profils gardent le Metro. L'ecran d'accueil (xtypeload) est inchange.
             */
            retourTableauBord = bll.userManagement.user.estRoleSuperAdmin(role)
                    || bll.userManagement.user.estRolePharmacien(role) || bll.userManagement.user.estRoleAdmin(role);
        }

        TLanguage tLanguage = tu.getLgLanguageID();
        return new AccountInfoDTO().setLgUSERID(tu.getLgUSERID()).setStrLOGIN(tu.getStrLOGIN())
                .setStrFIRSTNAME(tu.getStrFIRSTNAME()).setStrLASTNAME(tu.getStrLASTNAME())
                .setStrLASTCONNECTIONDATE(
                        DateUtil.convertDate(tu.getStrLASTCONNECTIONDATE(), new SimpleDateFormat("yyyy/MM/dd")))
                .setStrSTATUT(tu.getStrSTATUT())
                .setLgLanguageID(Objects.nonNull(tLanguage) ? tLanguage.getStrDescription() : "").setRole(roleName)
                .setXtypeload(xtypeload).setRetourTableauBord(retourTableauBord);

    }

    private String getHostName(HttpServletRequest request) {
        // Resolution bornee et memoisee : getRemoteHost() faisait une resolution DNS inverse
        // bloquante a chaque connexion/deconnexion (voir util.NomDePoste).
        // Demande mobile 53 : le nom de l'appareil (X-Poste) d'abord, comme le reste du journal.
        return util.ContexteRequete.poste(request);
    }

    @Override
    public TUser updateProfilUser(AccountInfoDTO accountInfo) {
        TUser usr = this.em.find(TUser.class, accountInfo.getLgUSERID());
        usr.setStrFIRSTNAME(accountInfo.getStrFIRSTNAME());
        usr.setStrLASTNAME(accountInfo.getStrLASTNAME());
        if (StringUtils.isNotEmpty(accountInfo.getStrPASSWORD())) {
            usr.setStrPASSWORD(Md5.encode(accountInfo.getStrPASSWORD()));

        }

        return this.em.merge(usr);

    }

    @Override
    public TUser findById(String id) {
        return em.find(TUser.class, id);
    }
}
