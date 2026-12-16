package rest.service.impl;

import dal.TEmplacement;
import dal.TLanguage;
import dal.TRole;
import dal.TRoleUser;
import dal.TUser;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.TypedQuery;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.UtilisateurService;
import toolkits.parameters.commonparameter;
import toolkits.security.Md5;
import util.KeyUtilGen;

/**
 * Administration des utilisateurs en REST. Reprend a l'identique les regles de visibilite de
 * bll.userManagement.user.showAllOrOneEmplacement, les memes cles JSON que ws_data.jsp et le MEME hachage de mot de
 * passe (Md5.encode) que la connexion : aucun changement de comportement, seulement un chargement plus rapide.
 */
@Stateless
public class UtilisateurServiceImpl implements UtilisateurService {

    private static final Logger LOG = Logger.getLogger(UtilisateurServiceImpl.class.getName());
    private static final String SUCCESS = commonparameter.PROCESS_SUCCESS;
    private static final String FAILED = commonparameter.PROCESS_FAILED;
    private static final String JAMAIS = "<span style='color: blue;'>Jamais</span>";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @javax.ejb.EJB
    private rest.service.LogService logService;

    /** Vrai si l'utilisateur connecte detient le privilege actif nomme (chaine role -> role_privelege). */
    private boolean hasPrivilege(TUser user, String privilegeName) {
        try {
            Object result = em.createNativeQuery("SELECT COUNT(t_privilege.str_NAME) FROM t_role_user "
                    + "INNER JOIN t_user ON t_role_user.lg_USER_ID = t_user.lg_USER_ID "
                    + "INNER JOIN t_role ON t_role.lg_ROLE_ID = t_role_user.lg_ROLE_ID "
                    + "INNER JOIN t_role_privelege ON t_role.lg_ROLE_ID = t_role_privelege.lg_ROLE_ID "
                    + "INNER JOIN t_privilege ON t_role_privelege.lg_PRIVILEGE_ID = t_privilege.lg_PRIVELEGE_ID "
                    + "WHERE t_privilege.str_NAME = ?1 AND t_user.lg_USER_ID = ?2 AND t_privilege.str_STATUT = 'enable'")
                    .setParameter(1, privilegeName).setParameter(2, user.getLgUSERID()).getSingleResult();
            return Integer.parseInt(result + "") > 0;
        } catch (Exception e) {
            LOG.log(Level.WARNING, null, e);
            return false;
        }
    }

    @Override
    public JSONObject listUsers(TUser connecte, String search, boolean etat, boolean actifs, int start, int limit) {
        JSONObject json = new JSONObject();
        JSONArray results = new JSONArray();
        try {
            boolean superAdmin = bll.userManagement.user.estSuperAdmin(connecte);
            boolean admin = bll.userManagement.user.estRoleAdmin(bll.userManagement.user.roleActif(connecte));
            if (!actifs && !superAdmin && !admin) {
                // La vue des utilisateurs desactives est reservee aux administrateurs
                return json.put("total", 0).put("results", results);
            }
            String like = (StringUtils.isBlank(search) ? "" : search.trim()) + "%";
            // etat=true (ou super admin) : tous les emplacements ; sinon celui de l'utilisateur connecte
            String emplacement = (superAdmin || etat) ? "%%" : connecte.getLgEMPLACEMENTID().getLgEMPLACEMENTID();

            // Le login fait partie des criteres : c'est souvent la seule chose dont on se souvienne
            // d'un compte (le nom affiche peut differer de l'identifiant de connexion).
            StringBuilder where = new StringBuilder(" FROM TRoleUser t WHERE (t.lgUSERID.strFIRSTNAME LIKE ?1"
                    + " OR t.lgUSERID.strLASTNAME LIKE ?1" + " OR t.lgUSERID.strLOGIN LIKE ?1"
                    + " OR CONCAT(t.lgUSERID.strFIRSTNAME,' ',t.lgUSERID.strLASTNAME) LIKE ?1)"
                    + " AND t.lgUSERID.lgEMPLACEMENTID.lgEMPLACEMENTID LIKE ?2 AND t.lgUSERID.strSTATUT = ?3");
            if (!superAdmin && !admin) {
                // Les autres profils ne voient ni l'administrateur ni le super administrateur
                where.append(" AND t.lgROLEID.lgROLEID NOT IN (?4)");
            } else if (!superAdmin) {
                // Retours du 25/10 : l'administrateur ne voit pas les comptes super administrateur
                where.append(" AND t.lgROLEID.lgROLEID NOT IN (?4)");
            }
            TypedQuery<Long> qc = em.createQuery("SELECT COUNT(t)" + where, Long.class);
            TypedQuery<TRoleUser> q = em.createQuery("SELECT t" + where + " ORDER BY t.lgUSERID.strFIRSTNAME ASC",
                    TRoleUser.class);
            for (Object query : new Object[] { qc, q }) {
                TypedQuery<?> tq = (TypedQuery<?>) query;
                tq.setParameter(1, like).setParameter(2, emplacement).setParameter(3,
                        actifs ? commonparameter.statut_enable : commonparameter.statut_disable);
                if (!superAdmin && !admin) {
                    tq.setParameter(4,
                            util.RolesSpeciaux.roles(util.RolesSpeciaux.P_SUPER_ADMIN, util.RolesSpeciaux.P_ADMIN));
                } else if (!superAdmin) {
                    tq.setParameter(4, util.RolesSpeciaux.roles(util.RolesSpeciaux.P_SUPER_ADMIN));
                }
            }
            long total = qc.getSingleResult();
            if (limit > 0) {
                q.setFirstResult(Math.max(0, start));
                q.setMaxResults(limit);
            }
            boolean modificationUser = hasPrivilege(connecte, bll.common.Parameter.P_BT_MODIFICATION_USER);
            SimpleDateFormat dateShort = new SimpleDateFormat("dd/MM/yyyy");
            SimpleDateFormat timeShort = new SimpleDateFormat("HH:mm:ss");
            for (TRoleUser roleUser : q.getResultList()) {
                TUser u = roleUser.getLgUSERID();
                JSONObject row = new JSONObject().put("lg_USER_ID", u.getLgUSERID()).put("str_IDS", u.getStrIDS())
                        .put("str_LOGIN", StringUtils.defaultString(u.getStrLOGIN()))
                        .put("str_FIRST_NAME", StringUtils.defaultString(u.getStrFIRSTNAME()))
                        .put("str_LAST_NAME", StringUtils.defaultString(u.getStrLASTNAME()));
                if (u.getStrLASTCONNECTIONDATE() != null) {
                    row.put("str_LAST_CONNECTION_DATE", dateShort.format(u.getStrLASTCONNECTIONDATE()));
                    row.put("str_LAST_CONNECTION_TIME", timeShort.format(u.getStrLASTCONNECTIONDATE()));
                } else {
                    row.put("str_LAST_CONNECTION_DATE", JAMAIS);
                    row.put("str_LAST_CONNECTION_TIME", JAMAIS);
                }
                row.put("str_STATUT", StringUtils.defaultString(u.getStrSTATUT()))
                        .put("str_LIEU_TRAVAIL",
                                u.getLgEMPLACEMENTID() != null
                                        ? StringUtils.defaultString(u.getLgEMPLACEMENTID().getStrDESCRIPTION()) : "")
                        .put("str_FIRST_LAST_NAME",
                                StringUtils.defaultString(u.getStrFIRSTNAME()) + " "
                                        + StringUtils.defaultString(u.getStrLASTNAME()))
                        .put("lg_Language_ID",
                                u.getLgLanguageID() != null
                                        ? StringUtils.defaultString(u.getLgLanguageID().getStrDescription()) : "")
                        .put("lg_ROLE_ID",
                                roleUser.getLgROLEID() != null
                                        ? StringUtils.defaultString(roleUser.getLgROLEID().getStrDESIGNATION()) : "")
                        .put("P_BT_MODIFICATION_USER", modificationUser);
                results.put(row);
            }
            return json.put("total", total).put("results", results);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "listUsers", e);
            return json.put("total", 0).put("results", results);
        }
    }

    @Override
    public JSONObject createUser(String login, String password, int ids, String firstName, String lastName,
            String roleId, String languageId, String emplacementId) {
        JSONObject json = new JSONObject();
        try {
            if (StringUtils.isBlank(login) || StringUtils.isBlank(password)) {
                return json.put("success", FAILED).put("errors", "Login et mot de passe sont obligatoires");
            }
            /*
             * retour du 15/12 : le serveur ne controlait aucune longueur a la creation (seul l'ecran demandait 8
             * caracteres) ; longueur minimale parametrable (KEY_MDP_LONGUEUR_MIN, 8 par defaut)
             */
            int longueur = LongueurMotDePasse.lire(em);
            if (LongueurMotDePasse.tropCourt(password, longueur)) {
                return json.put("success", FAILED).put("errors", LongueurMotDePasse.message(longueur));
            }
            List<TUser> doublons = em
                    .createQuery("SELECT t FROM TUser t WHERE t.strLOGIN = ?1 AND t.strSTATUT = ?2", TUser.class)
                    .setParameter(1, login.trim()).setParameter(2, commonparameter.statut_enable).getResultList();
            if (!doublons.isEmpty()) {
                return json.put("success", FAILED).put("errors", "Ce login est déjà utilisé par un autre utilisateur");
            }
            TLanguage language = em.find(TLanguage.class, StringUtils.defaultIfBlank(languageId, "1"));
            if (language == null) {
                return json.put("success", FAILED).put("errors", "Veuillez sélectionner une langue valide");
            }
            TEmplacement emplacement = em.find(TEmplacement.class, emplacementId);
            if (emplacement == null) {
                return json.put("success", FAILED).put("errors", "Veuillez sélectionner un lieu de travail valide");
            }
            TRole role = em.find(TRole.class, roleId);
            if (role == null) {
                return json.put("success", FAILED).put("errors", "Veuillez sélectionner un profil valide");
            }
            TUser user = new TUser();
            user.setLgUSERID(new KeyUtilGen().getComplexId());
            user.setStrLOGIN(login.trim());
            user.setStrIDS(ids);
            // MEME hachage que le flux de connexion : Md5.encode
            user.setStrPASSWORD(Md5.encode(password));
            user.setStrFIRSTNAME(StringUtils.trimToEmpty(firstName));
            user.setStrLASTNAME(StringUtils.trimToEmpty(lastName));
            user.setStrSTATUT(commonparameter.statut_enable);
            user.setStrTYPE(commonparameter.PARAMETER_CUSTOMER);
            user.setBCHANGEPASSWORD(false);
            user.setIntCONNEXION(0);
            user.setLgLanguageID(language);
            user.setLgEMPLACEMENTID(emplacement);
            user.setStrPIC("default.png");
            em.persist(user);

            TRoleUser roleUser = new TRoleUser();
            roleUser.setLgUSERROLEID(new KeyUtilGen().getComplexId());
            roleUser.setLgROLEID(role);
            roleUser.setLgUSERID(user);
            roleUser.setDtCREATED(new Date());
            em.persist(roleUser);

            return json.put("success", SUCCESS)
                    .put("errors", "Utilisateur " + user.getStrFIRSTNAME() + " créé avec succès")
                    .put("LG_USER_ID", user.getLgUSERID());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "createUser", e);
            return json.put("success", FAILED).put("errors", "Échec de création de l'utilisateur");
        }
    }

    @Override
    public JSONObject updateUser(String userId, String login, int ids, String firstName, String lastName,
            String languageId, String emplacementId, String roleId) {
        JSONObject json = new JSONObject();
        try {
            TUser user = em.find(TUser.class, userId);
            if (user == null) {
                return json.put("success", FAILED).put("errors", "Utilisateur introuvable");
            }
            if (StringUtils.isNotBlank(login) && !login.trim().equalsIgnoreCase(user.getStrLOGIN())) {
                List<TUser> doublons = em
                        .createQuery(
                                "SELECT t FROM TUser t WHERE t.strLOGIN = ?1 AND t.strSTATUT = ?2 AND t.lgUSERID <> ?3",
                                TUser.class)
                        .setParameter(1, login.trim()).setParameter(2, commonparameter.statut_enable)
                        .setParameter(3, userId).getResultList();
                if (!doublons.isEmpty()) {
                    return json.put("success", FAILED).put("errors",
                            "Ce login est déjà utilisé par un autre utilisateur");
                }
                user.setStrLOGIN(login.trim());
            }
            user.setStrIDS(ids);
            user.setStrFIRSTNAME(StringUtils.trimToEmpty(firstName));
            user.setStrLASTNAME(StringUtils.trimToEmpty(lastName));
            user.setStrSTATUT(commonparameter.statut_enable);
            TLanguage language = em.find(TLanguage.class, StringUtils.defaultIfBlank(languageId, ""));
            if (language != null) {
                user.setLgLanguageID(language);
            }
            TEmplacement emplacement = em.find(TEmplacement.class, StringUtils.defaultIfBlank(emplacementId, ""));
            if (emplacement != null) {
                user.setLgEMPLACEMENTID(emplacement);
            }
            em.merge(user);

            // Changement de profil : suppression puis recreation du lien (comme l'existant).
            // Repli par libelle/description : l'ecran historique envoie parfois la
            // designation du profil au lieu de son identifiant (edition en ligne).
            TRole role = em.find(TRole.class, StringUtils.defaultIfBlank(roleId, ""));
            if (role == null && StringUtils.isNotBlank(roleId)) {
                List<TRole> parLibelle = em.createQuery(
                        "SELECT t FROM TRole t WHERE (t.strNAME = ?1 OR t.strDESIGNATION = ?1) AND t.strSTATUT = ?2",
                        TRole.class).setParameter(1, roleId.trim()).setParameter(2, commonparameter.statut_enable)
                        .setMaxResults(1).getResultList();
                role = parLibelle.isEmpty() ? null : parLibelle.get(0);
            }
            if (role != null) {
                List<TRoleUser> liens = em
                        .createQuery("SELECT t FROM TRoleUser t WHERE t.lgUSERID.lgUSERID = ?1", TRoleUser.class)
                        .setParameter(1, userId).getResultList();
                final String roleIdEffectif = role.getLgROLEID();
                boolean dejaCeRole = liens.stream()
                        .anyMatch(l -> l.getLgROLEID() != null && roleIdEffectif.equals(l.getLgROLEID().getLgROLEID()));
                if (!dejaCeRole) {
                    for (TRoleUser lien : liens) {
                        em.remove(lien);
                    }
                    TRoleUser roleUser = new TRoleUser();
                    roleUser.setLgUSERROLEID(new KeyUtilGen().getComplexId());
                    roleUser.setLgROLEID(role);
                    roleUser.setLgUSERID(user);
                    roleUser.setDtCREATED(new Date());
                    em.persist(roleUser);
                }
            }
            return json.put("success", SUCCESS).put("errors", "Utilisateur modifié avec succès");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "updateUser", e);
            return json.put("success", FAILED).put("errors", "Impossible de modifier cet utilisateur");
        }
    }

    /** Faille de droits du 31/10 : voir bll.userManagement.user#refusGestionCompte (meme regle pour l'ancienne JSP). */
    @Override
    public String refusSuperAdmin(TUser connecte, String userId, String roleId) {
        return bll.userManagement.user.refusGestionCompte(em, connecte, userId, roleId);
    }

    @Override
    public JSONObject updatePassword(String userId, String password) {
        JSONObject json = new JSONObject();
        try {
            TUser user = em.find(TUser.class, userId);
            if (user == null) {
                return json.put("success", FAILED).put("errors", "Utilisateur introuvable");
            }
            /* retour du 15/12 : longueur minimale parametrable (KEY_MDP_LONGUEUR_MIN, 8 par defaut) */
            int longueur = LongueurMotDePasse.lire(em);
            if (StringUtils.isBlank(password) || LongueurMotDePasse.tropCourt(password, longueur)) {
                return json.put("success", FAILED).put("errors", LongueurMotDePasse.message(longueur));
            }
            // MEME hachage que le flux de connexion : Md5.encode
            user.setStrPASSWORD(Md5.encode(password));
            em.merge(user);
            return json.put("success", SUCCESS).put("errors", "Mot de passe réinitialisé avec succès");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "updatePassword", e);
            return json.put("success", FAILED).put("errors",
                    "Impossible de réinitialiser le mot de passe de l'utilisateur sélectionné");
        }
    }

    /** Tables et colonnes referencant la table donnee par cle etrangere (schema courant). */
    @SuppressWarnings("unchecked")
    private List<Object[]> referencesVers(String tableReferencee) {
        return em
                .createNativeQuery("SELECT kcu.TABLE_NAME, kcu.COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE kcu"
                        + " WHERE kcu.REFERENCED_TABLE_SCHEMA = DATABASE() AND kcu.REFERENCED_TABLE_NAME = ?1")
                .setParameter(1, tableReferencee).getResultList();
    }

    /** Libelle parlant des tables d'activite les plus courantes pour le message d'erreur. */
    private String libelleActivite(String table) {
        switch (table.toLowerCase()) {
        case "t_caisse":
            return "opérations de caisse";
        case "t_preenregistrement":
            return "ventes";
        case "t_order":
            return "commandes";
        case "t_user_phone":
            return "téléphones d'alerte";
        default:
            return "données liées : " + table;
        }
    }

    @Override
    public JSONObject toggleUserStatus(TUser connecte, String userId, boolean actif) {
        JSONObject json = new JSONObject();
        try {
            TUser user = em.find(TUser.class, userId);
            if (user == null) {
                return json.put("success", FAILED).put("errors", "Utilisateur introuvable");
            }
            if (!actif && connecte != null && connecte.getLgUSERID().equals(userId)) {
                return json.put("success", FAILED).put("errors", "Impossible de désactiver l'utilisateur connecté");
            }
            user.setStrSTATUT(actif ? commonparameter.statut_enable : commonparameter.statut_disable);
            user.setDtUPDATED(new Date());
            em.merge(user);
            // Trace dans le fichier journal : qui a active/desactive quel utilisateur
            if (connecte != null) {
                String desc = (actif ? "Activation" : "Désactivation") + " de l'utilisateur " + user.getStrFIRSTNAME()
                        + " " + user.getStrLASTNAME() + " (" + user.getStrLOGIN() + "), par "
                        + connecte.getStrFIRSTNAME() + " " + connecte.getStrLASTNAME();
                logService.updateItem(connecte, user.getLgUSERID(), desc,
                        actif ? dal.enumeration.TypeLog.ACTIVATION_UTILISATEUR
                                : dal.enumeration.TypeLog.DESACTIVATION_UTILISATEUR,
                        user);
            }
            return json.put("success", SUCCESS).put("errors", actif ? "Utilisateur réactivé avec succès"
                    : "Utilisateur désactivé avec succès : il ne peut plus se connecter");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "toggleUserStatus", e);
            return json.put("success", FAILED).put("errors", "Impossible de changer le statut de cet utilisateur");
        }
    }

    @Override
    public JSONObject deleteUser(TUser connecte, String userId) {
        JSONObject json = new JSONObject();
        try {
            TUser user = em.find(TUser.class, userId);
            if (user == null) {
                return json.put("success", FAILED).put("errors", "Utilisateur introuvable");
            }
            if (connecte != null && connecte.getLgUSERID().equals(userId)) {
                return json.put("success", FAILED).put("errors", "Impossible de supprimer un utilisateur connecté");
            }
            // Verification generique de toute l'activite liee AVANT suppression : le flux historique laissait
            // l'erreur de cle etrangere se produire (t_caisse, etc.) puis affichait un message generique.
            for (Object[] ref : referencesVers("t_user")) {
                String table = String.valueOf(ref[0]);
                String colonne = String.valueOf(ref[1]);
                if ("t_role_user".equalsIgnoreCase(table)) {
                    continue; // lien profil purge ci-dessous
                }
                long nb = ((Number) em
                        .createNativeQuery("SELECT COUNT(*) FROM " + table + " WHERE " + colonne + " = ?1")
                        .setParameter(1, userId).getSingleResult()).longValue();
                if (nb > 0) {
                    return json.put("success", FAILED).put("errors",
                            "Impossible de supprimer cet utilisateur : il a déjà une activité dans l'application (" + nb
                                    + " enregistrement(s) - " + libelleActivite(table) + ")");
                }
            }
            em.createNativeQuery("DELETE FROM t_role_user WHERE lg_USER_ID = ?1").setParameter(1, userId)
                    .executeUpdate();
            em.remove(user);
            em.flush();
            return json.put("success", SUCCESS).put("errors", "Utilisateur supprimé avec succès");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "deleteUser", e);
            return json.put("success", FAILED).put("errors", "Impossible de supprimer cet utilisateur");
        }
    }

    /**
     * Tranche [debut, fin) renvoyee par les JSP ws_data historiques pour un parametre start : page = start / taille +
     * 1, la taille de page etant ramenee au nombre de lignes quand il est plus petit (meme calcul que la JSP).
     */
    static int[] trancheJsp(int start, int taillePage, int nombre) {
        if (taillePage <= 0) {
            return new int[] { 0, 0 };
        }
        int page = Math.max(0, start) / taillePage;
        int parPage = Math.min(taillePage, nombre);
        int debut = parPage * page;
        int fin = Math.min(nombre, parPage * (page + 1));
        return debut >= fin ? new int[] { 0, 0 } : new int[] { debut, fin };
    }

    /** Profil actif comme user.getTRoleUser : utilisateur « 00 » = premier profil, sinon premier profil actif. */
    private TRole profilActif(TUser connecte) {
        TUser u = em.find(TUser.class, connecte.getLgUSERID());
        if (u == null || u.getTRoleUserCollection() == null) {
            return null;
        }
        TRoleUser lien;
        if ("00".equals(u.getLgUSERID())) {
            lien = u.getTRoleUserCollection().stream().findFirst().orElse(null);
        } else {
            lien = u.getTRoleUserCollection().stream().filter(
                    e -> e.getLgROLEID() != null && util.Constant.STATUT_ENABLE.equals(e.getLgROLEID().getStrSTATUT()))
                    .findFirst().orElse(null);
        }
        return lien != null ? lien.getLgROLEID() : null;
    }

    @Override
    public JSONObject listProfilsUtilisateur(TUser connecte, String search, int start) {
        JSONObject json = new JSONObject();
        JSONArray results = new JSONArray();
        try {
            String like = (search == null || search.isEmpty() ? "%%" : search) + "%";
            TRole role = profilActif(connecte);
            List<TRole> roles;
            if (bll.userManagement.user.estRoleSuperAdmin(role)) {
                roles = em
                        .createQuery("SELECT t FROM TRole t WHERE t.lgROLEID LIKE ?1"
                                + " AND (t.strNAME LIKE ?2 OR t.strDESIGNATION LIKE ?2) AND t.strSTATUT='enable'"
                                + " ORDER BY t.strDESIGNATION", TRole.class)
                        .setParameter(1, "%%").setParameter(2, like).getResultList();
            } else {
                java.util.Set<String> exclus = bll.userManagement.user.estRoleAdmin(role)
                        ? util.RolesSpeciaux.roles(util.RolesSpeciaux.P_SUPER_ADMIN)
                        : util.RolesSpeciaux.roles(util.RolesSpeciaux.P_SUPER_ADMIN, util.RolesSpeciaux.P_ADMIN);
                roles = em
                        .createQuery("SELECT t FROM TRole t WHERE t.lgROLEID LIKE ?1"
                                + " AND (t.strNAME LIKE ?2 OR t.strDESIGNATION LIKE ?2) AND t.lgROLEID NOT IN ?3"
                                + " AND t.strSTATUT='enable' ORDER BY t.strDESIGNATION", TRole.class)
                        .setParameter(1, "%%").setParameter(2, like).setParameter(3, exclus).getResultList();
            }
            int[] t = trancheJsp(start, toolkits.utils.jdom.int_size_pagination, roles.size());
            for (int i = t[0]; i < t[1]; i++) {
                TRole r = roles.get(i);
                results.put(new JSONObject().put("lg_ROLE_ID", r.getLgROLEID()).put("str_NAME", r.getStrNAME())
                        .put("str_DESIGNATION", r.getStrDESIGNATION()).put("str_TYPE", r.getStrTYPE()));
            }
            return json.put("total", roles.size()).put("results", results);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "listProfilsUtilisateur", e);
            return json.put("total", 0).put("results", results);
        }
    }

    @Override
    public JSONObject listLieuxTravail(String search, String typeDepotId, int start) {
        JSONObject json = new JSONObject();
        JSONArray results = new JSONArray();
        try {
            String like = (search == null || search.isEmpty() ? "%%" : search) + "%";
            String type = typeDepotId == null || typeDepotId.isEmpty() ? "%%" : typeDepotId;
            List<TEmplacement> lieux = em
                    .createQuery(
                            "SELECT t FROM TEmplacement t WHERE (t.strDESCRIPTION LIKE ?1"
                                    + " OR t.strFIRSTNAME LIKE ?1 OR t.strLOCALITE LIKE ?1 OR t.strLASTNAME LIKE ?1)"
                                    + " AND t.lgEMPLACEMENTID NOT LIKE ?2 AND t.strSTATUT LIKE ?3"
                                    + " AND t.lgTYPEDEPOTID.lgTYPEDEPOTID LIKE ?4 ORDER BY t.strNAME ASC",
                            TEmplacement.class)
                    .setParameter(1, like).setParameter(2, "1").setParameter(3, commonparameter.statut_enable)
                    .setParameter(4, type).getResultList();
            int[] t = trancheJsp(start, toolkits.utils.jdom.int_size_pagination, lieux.size());
            for (int i = t[0]; i < t[1]; i++) {
                TEmplacement e = lieux.get(i);
                results.put(new JSONObject().put("lg_EMPLACEMENT_ID", e.getLgEMPLACEMENTID())
                        .put("str_NAME", e.getStrNAME()).put("str_LOCALITE", e.getStrLOCALITE())
                        .put("str_FIRST_NAME", e.getStrFIRSTNAME()).put("str_LAST_NAME", e.getStrLASTNAME())
                        .put("bool_SAME_LOCATION", e.getBoolSAMELOCATION()).put("str_PHONE", e.getStrPHONE())
                        .put("str_DESCRIPTION", e.getStrDESCRIPTION())
                        .put("lg_TYPEDEPOT_ID",
                                e.getLgTYPEDEPOTID() != null ? e.getLgTYPEDEPOTID().getStrDESCRIPTION() : "")
                        .put("dt_CREATED",
                                e.getDtCREATED() != null ? toolkits.utils.date.DateToString(e.getDtCREATED(),
                                        toolkits.utils.date.formatterShort) : "")
                        .put("dt_UPDATED", e.getDtUPDATED() != null
                                ? toolkits.utils.date.DateToString(e.getDtUPDATED(), toolkits.utils.date.formatterShort)
                                : "")
                        .put("str_STATUT", e.getStrSTATUT()));
            }
            return json.put("total", lieux.size()).put("results", results);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "listLieuxTravail", e);
            return json.put("total", 0).put("results", results);
        }
    }
}
