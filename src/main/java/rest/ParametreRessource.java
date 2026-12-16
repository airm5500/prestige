package rest;

import bll.utils.TparameterManager;
import dal.TParameters;
import dal.TRole;
import dal.TUser;
import dal.dataManager;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.FormParam;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.CacheControl;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.ParametreService;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 *
 * @author koben
 */
@Path("v1/app-params")
@Produces("application/json")
@Consumes("application/json")
public class ParametreRessource {

    private static final Logger LOG = Logger.getLogger(ParametreRessource.class.getName());

    @EJB
    private ParametreService parametreService;
    @EJB
    private rest.service.LogService logService;
    @Inject
    private HttpServletRequest servletRequest;

    @GET
    @Path("key/{key}")
    public Response isEnable(@PathParam("key") String key) {
        boolean isEnable = parametreService.isEnable(key);
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(isEnable, 1)).build();
    }

    @GET
    @Path("check/{key}")
    public Response chekIsEnable(@PathParam("key") String key) {
        boolean isEnable = parametreService.chekIsEnable(key);
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(isEnable, 1)).build();
    }

    /**
     * Valeur brute d'un parametre (str_VALUE), vide si absent. Jamais celle d'un secret (faille de droits du 31/10).
     */
    @GET
    @Path("value/{key}")
    public Response value(@PathParam("key") String key) {
        if (currentUserSansSession() == null) {
            return deconnecte();
        }
        if (util.ParametresSecrets.estSecret(key)) {
            return Droits.interdit("lecture d'un paramètre secret");
        }
        String value = parametreService.getValue(key, "");
        return Response.ok().entity(ResultFactory.getSuccessResult(value, 1)).build();
    }

    /** Couleur de fond par defaut de la ligne survolee, si le parametre est vide ou invalide. */
    static final String COULEUR_SURVOL_DEFAUT = "#FFCC80";
    /** Couleur de fond par defaut de la ligne selectionnee, si le parametre est vide ou invalide. */
    static final String COULEUR_SELECTION_DEFAUT = "#CE93D8";

    /**
     * Couleurs de mise en evidence des lignes de liste, reglees par officine depuis l'ecran « Gestion des parametrages
     * » (cles COULEUR_SURVOL_LIGNE et COULEUR_SELECTION_LIGNE).
     *
     * Un seul appel au chargement de l'application plutot que deux : la page les pose ensuite en variables CSS. Une
     * valeur vide ou qui n'est pas un code hexadecimal est remplacee par la couleur d'origine — une saisie erronee ne
     * peut pas rendre les listes illisibles.
     */
    @GET
    @Path("couleurs-lignes")
    public Response couleursLignes() {
        JSONObject couleurs = new JSONObject()
                .put("survol",
                        couleurValide(parametreService.getValue("COULEUR_SURVOL_LIGNE", ""), COULEUR_SURVOL_DEFAUT))
                .put("selection", couleurValide(parametreService.getValue("COULEUR_SELECTION_LIGNE", ""),
                        COULEUR_SELECTION_DEFAUT));
        CacheControl cc = new CacheControl();
        cc.setNoCache(true);
        return Response.ok().cacheControl(cc).entity(couleurs.toString()).build();
    }

    /** Code hexadecimal #RGB ou #RRGGBB, sinon la valeur par defaut. */
    static String couleurValide(String valeur, String defaut) {
        String couleur = StringUtils.trimToEmpty(valeur);
        if (!couleur.startsWith("#")) {
            couleur = "#" + couleur;
        }
        return couleur.matches("^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$") ? couleur.toUpperCase() : defaut;
    }

    /**
     * Detail d'un parametre par cle : MEMES cles JSON que la JSP historique sm_user/parameter/ws_data.jsp (utilisee par
     * le controller LaborexWorkFlow, ex. KEY_ACTIVATE_CONTROLE_VENTE_USER).
     */
    @GET
    @Path("detail")
    public Response detail(@DefaultValue("") @QueryParam("str_KEY") String strKey) {
        if (currentUserSansSession() == null) {
            return deconnecte();
        }
        if (util.ParametresSecrets.estSecret(strKey)) {
            return Droits.interdit("lecture d'un paramètre secret");
        }
        dataManager odm = new dataManager();
        String key = strKey, value = "", description = "";
        odm.initEntityManager();
        TparameterManager manager = new TparameterManager(odm);
        try {
            TParameters parametre = manager.getParameter(strKey);
            key = parametre.getStrKEY();
            value = parametre.getStrVALUE();
            description = parametre.getStrDESCRIPTION();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "detail parametre " + strKey, e);
        } finally {
            odm.closeEntityManager();
        }
        return Response.ok().entity(new JSONObject().put("success", StringUtils.defaultString(manager.getMessage()))
                .put("str_KEY", StringUtils.defaultString(key)).put("str_VALUE", StringUtils.defaultString(value))
                .put("str_DESCRIPTION", StringUtils.defaultString(description)).toString()).build();
    }

    private TUser currentUser() {
        return (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
    }

    private TUser currentUserSansSession() {
        javax.servlet.http.HttpSession hs = servletRequest.getSession(false);
        return hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
    }

    /**
     * Regle de visibilite historique de ws_data_all.jsp : administrateur, super administrateur ou profil de type ADMIN
     * voient tous les parametres ; les autres, ceux de type CUSTOMER. Profils reconnus a leur droit P_PROFIL_* (faille
     * de droits du 31/10), plus a leur nom.
     */
    private static boolean voitTousLesParametres(dataManager odm, TUser u) {
        if (bll.userManagement.user.estAdminOuSuperAdmin(u)) {
            return true;
        }
        dal.TRoleUser lien = new bll.userManagement.user(odm).getTRoleUser(u.getLgUSERID());
        TRole role = lien == null ? null : lien.getLgROLEID();
        return role != null && commonparameter.PARAMETER_ADMIN.equalsIgnoreCase(role.getStrTYPE());
    }

    /**
     * Faille de droits du 31/10 : modifier un parametre exige le droit du menu « Gestion des parametrages » ; un
     * parametre qui n'est pas de type CUSTOMER, de le voir (voitTousLesParametres) ; l'acces de depannage, d'etre super
     * administrateur. Avant, une session suffisait, quelle que soit la cle. Refus en 403, ou null.
     */
    private Response refusModification(dataManager odm, String key, TParameters existant) {
        TUser u = currentUser();
        if (u == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        if (bll.userManagement.user.estSuperAdmin(u)) {
            return null;
        }
        Response r = Droits.refus(servletRequest, "Gestion des paramétrages", Constant.P_SM_PARAMETER_MANAGER);
        if (r != null) {
            return r;
        }
        if (ACCES_DEPANNAGE.equalsIgnoreCase(StringUtils.trim(key))) {
            return Droits.interdit("accès de dépannage (réservé au super administrateur)");
        }
        if (existant != null && !commonparameter.PARAMETER_CUSTOMER.equalsIgnoreCase(existant.getStrTYPE())
                && !voitTousLesParametres(odm, u)) {
            return Droits.interdit("paramètre réservé à l'administrateur");
        }
        return null;
    }

    /** Parametre qui ouvre le compte systeme sans mot de passe (UserServiceImpl) : chaque changement est journalise. */
    static final String ACCES_DEPANNAGE = "ACCES_DEPANNAGE_ACTIF";

    private void tracerDepannage(String key, String avant, String apres) {
        if (!ACCES_DEPANNAGE.equalsIgnoreCase(StringUtils.trim(key)) || StringUtils.equals(avant, apres)) {
            return;
        }
        TUser u = currentUser();
        String desc = "Accès de dépannage " + ("1".equals(StringUtils.trim(apres)) ? "OUVERT" : "fermé")
                + " (paramètre " + ACCES_DEPANNAGE + " : " + StringUtils.defaultString(avant) + " -> "
                + StringUtils.defaultString(apres) + ")";
        LOG.log(Level.WARNING, "{0} par {1}", new Object[] { desc, u != null ? u.getStrLOGIN() : "?" });
        try {
            logService.journaliserSansRisque(u, ACCES_DEPANNAGE, desc, dal.enumeration.TypeLog.SECURITE_DROITS,
                    "t_parameters", desc);
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "journal de l'acces de depannage", e);
        }
    }

    private Response deconnecte() {
        return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                .put("errors", Constant.DECONNECTED_MESSAGE).put("total", 0).toString()).build();
    }

    /**
     * Liste des parametres pour l'ecran Gestion des parametrages : memes cles JSON et MEMES regles de visibilite que la
     * JSP historique ws_data_all.jsp (administrateur / super administrateur / role de type ADMIN : tous les parametres
     * ; autres profils : type CUSTOMER uniquement), via la MEME methode metier bll.TparameterManager.listeParameter.
     */
    @GET
    @Path("liste")
    public Response liste(@QueryParam("search_value") String searchValue, @QueryParam("query") String query,
            @QueryParam("type_filtre") String typeFiltre, @DefaultValue("0") @QueryParam("start") int start,
            @DefaultValue("20") @QueryParam("limit") int limit, @QueryParam("rubrique") String rubrique) {
        TUser sessionUser = currentUser();
        if (sessionUser == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            String search = (searchValue != null && !searchValue.isEmpty()) ? searchValue : query;
            // Regle de visibilite historique de ws_data_all.jsp
            String type = commonparameter.PARAMETER_CUSTOMER;
            if (voitTousLesParametres(odm, sessionUser)) {
                type = "%%";
            }
            TparameterManager manager = new TparameterManager(odm, sessionUser);
            // typeFiltre est le choix de l'utilisateur dans l'ecran ; "type" reste la regle de visibilite
            // liee a son profil. Le premier restreint a l'interieur du second, il ne l'elargit jamais.
            List<TParameters> parametres = manager.listeParameter(StringUtils.defaultString(search), type,
                    StringUtils.trimToNull(typeFiltre));
            /* retours du 13/10 (point 16) : filtre par rubrique (deduite de la cle) */
            if (StringUtils.isNotBlank(rubrique)) {
                parametres = parametres.stream()
                        .filter(x -> rubrique.equals(util.RubriqueParametre.de(x.getStrKEY()).code))
                        .collect(java.util.stream.Collectors.toList());
            }
            JSONArray results = new JSONArray();
            int fin = limit > 0 ? Math.min(parametres.size(), Math.max(0, start) + limit) : parametres.size();
            // retour du 10/11 : explication depliable d'un parametre (bouton « i »), seulement pour ceux qui en ont une
            java.util.Map<String, String> explications = explications(odm);
            for (int i = Math.max(0, start); i < fin; i++) {
                TParameters p = parametres.get(i);
                // faille de droits du 31/10 : la valeur d'un secret ne sort pas, meme vers l'ecran des parametres
                String valeur = util.ParametresSecrets.estSecret(p.getStrKEY())
                        && StringUtils.isNotEmpty(p.getStrVALUE()) ? util.ParametresSecrets.MASQUE : p.getStrVALUE();
                JSONObject row = new JSONObject().put("str_KEY", p.getStrKEY()).put("str_VALUE", valeur)
                        .put("str_DESCRIPTION", p.getStrDESCRIPTION()).put("str_TYPE", p.getStrTYPE())
                        .put("str_STATUT", p.getStrSTATUT());
                util.RubriqueParametre.Rubrique r = util.RubriqueParametre.de(p.getStrKEY());
                row.put("rubrique", r.code).put("rubriqueLibelle", r.libelle).put("rubriqueCouleur", r.couleur);
                // retour du 03/12 : un nombre qui vaut 0 ou 1 n'est pas un interrupteur (saisie au crayon)
                row.put("numerique", estNumerique(p.getStrKEY()));
                String explication = explications.get(p.getStrKEY());
                if (explication != null && !util.ParametresSecrets.estSecret(p.getStrKEY())) {
                    row.put("explication", explication);
                }
                try {
                    row.put("str_SECTION_KEY", p.getStrSECTIONKEY());
                } catch (Exception ignore) {
                }
                results.put(row);
            }
            return Response.ok()
                    .entity(new JSONObject().put("total", parametres.size()).put("results", results).toString())
                    .build();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "liste parametres", e);
            return Response.ok().entity(new JSONObject().put("total", 0).put("results", new JSONArray()).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Retour du 10/11/2026 : explications des parametres (table parametre_explication : cle, JSON {regle, titre,
     * entetes, cas, rappels}). Une explication illisible ou une table absente ne fait jamais tomber la liste : le
     * parametre n'a simplement pas de bouton « i ».
     */
    private java.util.Map<String, String> explications(dataManager odm) {
        java.util.Map<String, String> res = new java.util.HashMap<>();
        try {
            List<?> lignes = odm.getEm().createNativeQuery("SELECT str_KEY, explication FROM parametre_explication")
                    .getResultList();
            for (Object l : lignes) {
                Object[] c = (Object[]) l;
                String json = c[1] == null ? null : String.valueOf(c[1]);
                if (c[0] != null && util.ExplicationParametre.estValide(json)) {
                    res.put(String.valueOf(c[0]), json);
                }
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "explications des parametres", e);
        }
        return res;
    }

    /**
     * Retours du 13/10 (point 16) : rubriques des parametres visibles par le profil, avec leur nombre (meme regle de
     * visibilite que la liste).
     */
    @GET
    @Path("rubriques")
    public Response rubriques() {
        TUser sessionUser = currentUser();
        if (sessionUser == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            String type = commonparameter.PARAMETER_CUSTOMER;
            if (voitTousLesParametres(odm, sessionUser)) {
                type = "%%";
            }
            java.util.Map<String, Integer> nombres = new java.util.HashMap<>();
            int total = 0;
            for (TParameters p : new TparameterManager(odm, sessionUser).listeParameter("", type)) {
                nombres.merge(util.RubriqueParametre.de(p.getStrKEY()).code, 1, Integer::sum);
                total++;
            }
            JSONArray results = new JSONArray().put(new JSONObject().put("code", "")
                    .put("libelle", "Toutes les rubriques").put("couleur", "#1e3a5f").put("nombre", total));
            for (util.RubriqueParametre.Rubrique r : util.RubriqueParametre.toutes()) {
                if (nombres.containsKey(r.code)) {
                    results.put(new JSONObject().put("code", r.code).put("libelle", r.libelle).put("couleur", r.couleur)
                            .put("nombre", nombres.get(r.code)));
                }
            }
            return Response.ok()
                    .entity(new JSONObject().put("total", results.length()).put("results", results).toString()).build();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "rubriques parametres", e);
            return Response.ok().entity(new JSONObject().put("total", 0).put("results", new JSONArray()).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Types de parametres proposables dans le filtre de l'ecran.
     *
     * Ils sont deduits de la MEME methode metier que la liste, et non d'une requete dediee : la regle de visibilite
     * liee au profil ne peut donc pas diverger entre les deux. Un type auquel l'utilisateur n'a pas acces n'apparait
     * jamais dans son filtre.
     */
    @GET
    @Path("types")
    public Response types() {
        TUser sessionUser = currentUser();
        if (sessionUser == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            String type = commonparameter.PARAMETER_CUSTOMER;
            if (voitTousLesParametres(odm, sessionUser)) {
                type = "%%";
            }
            TparameterManager manager = new TparameterManager(odm, sessionUser);
            java.util.Set<String> types = new java.util.TreeSet<>();
            for (TParameters p : manager.listeParameter("", type)) {
                if (StringUtils.isNotBlank(p.getStrTYPE())) {
                    types.add(p.getStrTYPE().trim());
                }
            }
            JSONArray results = new JSONArray();
            for (String t : types) {
                results.put(new JSONObject().put("str_TYPE", t));
            }
            return Response.ok().entity(new JSONObject().put("total", types.size()).put("results", results).toString())
                    .build();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "types parametres", e);
            return Response.ok().entity(new JSONObject().put("total", 0).put("results", new JSONArray()).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Mise a jour d'un parametre : MEME methode metier bll.TparameterManager.updateParameter que la JSP historique, y
     * compris la regle d'exclusivite SEMOIS_ABC / SEMOIS_PAR_PRODUIT.
     */
    @POST
    @Path("update")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response update(@FormParam("str_KEY") String key, @FormParam("str_VALUE") String value,
            @FormParam("str_DESCRIPTION") String description) {
        if (currentUser() == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TparameterManager manager = new TparameterManager(odm);
            TParameters avant = manager.getParameter(key);
            Response refus = refusModification(odm, key, avant);
            if (refus != null) {
                return refus;
            }
            /* retour du 15/12 : longueur minimale des mots de passe, entier borne (rien n'est enregistre sinon) */
            /* contre-verification de Codex : la base compare les cles sans la casse */
            if (rest.service.impl.LongueurMotDePasse.CLE.equalsIgnoreCase(StringUtils.trim(key))) {
                String refusLongueur = rest.service.impl.LongueurMotDePasse.refusParametre(value);
                if (refusLongueur != null) {
                    return Response.ok()
                            .entity(new JSONObject().put("success", false).put("errors", refusLongueur).toString())
                            .build();
                }
                value = value.trim();
            }
            /* 15/12 : duree des toasts (messages entre collegues, taches), entier de 0 a 600 secondes */
            if (rest.service.impl.messages.MessagesInternes.CLE_DUREE.equalsIgnoreCase(StringUtils.trim(key))) {
                String refusDuree = rest.service.impl.messages.MessagesInternes.refusDuree(value);
                if (refusDuree != null) {
                    return Response.ok()
                            .entity(new JSONObject().put("success", false).put("errors", refusDuree).toString())
                            .build();
                }
                value = value.trim();
            }
            String ancienneValeur = avant == null ? null : avant.getStrVALUE();
            if (util.ParametresSecrets.estSecret(key) && util.ParametresSecrets.MASQUE.equals(value)) {
                value = ancienneValeur; // valeur masquee renvoyee par l'ecran : le secret ne change pas
            }
            manager.updateParameter(key, value, description);
            tracerDepannage(key, ancienneValeur, value);
            // Exclusivite SEMOIS_ABC / SEMOIS_PAR_PRODUIT : si l'un passe a 1, l'autre est force a 0
            String v = value != null ? value.trim() : "";
            if ("SEMOIS_ABC".equals(key) && "1".equals(v)) {
                TParameters autre = manager.getParameter("SEMOIS_PAR_PRODUIT");
                if (autre != null) {
                    manager.updateParameter("SEMOIS_PAR_PRODUIT", "0", autre.getStrDESCRIPTION());
                }
            } else if ("SEMOIS_PAR_PRODUIT".equals(key) && "1".equals(v)) {
                TParameters autre = manager.getParameter("SEMOIS_ABC");
                if (autre != null) {
                    manager.updateParameter("SEMOIS_ABC", "0", autre.getStrDESCRIPTION());
                }
            }
            return Response.ok().entity(new JSONObject().put("success", manager.getMessage())
                    .put("errors", StringUtils.defaultString(manager.getDetailmessage())).toString()).build();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "update parametre", e);
            return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                    .put("errors", "Impossible de mettre à jour le paramètre").toString()).build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Retour du 03/12 : montants (plafonds du ticket monnaie) qui peuvent valoir 0 ou 1 sans etre des interrupteurs.
     */
    static boolean estNumerique(String cle) {
        return util.ParametresNumeriques.estNumerique(cle);
    }

    /**
     * Bascule d'un parametre booleen (interrupteur de l'ecran Gestion des parametrages) : ne modifie QUE str_VALUE (la
     * description existante est conservee), avec la MEME regle d'exclusivite SEMOIS_ABC / SEMOIS_PAR_PRODUIT que
     * l'endpoint update. Refuse toute valeur autre que 0 ou 1.
     */
    @POST
    @Path("toggle")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response toggle(@FormParam("str_KEY") String key, @FormParam("str_VALUE") String value) {
        if (currentUser() == null) {
            return deconnecte();
        }
        String v = value != null ? value.trim() : "";
        if (!"0".equals(v) && !"1".equals(v)) {
            return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                    .put("errors", "Valeur non booléenne").toString()).build();
        }
        if (estNumerique(key)) {
            return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                    .put("errors", "Paramètre numérique : saisir la valeur avec le crayon").toString()).build();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TparameterManager manager = new TparameterManager(odm);
            TParameters existant = manager.getParameter(key);
            Response refus = refusModification(odm, key, existant);
            if (refus != null) {
                return refus;
            }
            if (existant == null) {
                return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                        .put("errors", "Paramètre introuvable").toString()).build();
            }
            String ancienneValeur = existant.getStrVALUE();
            manager.updateParameter(key, v, existant.getStrDESCRIPTION());
            tracerDepannage(key, ancienneValeur, v);
            // Exclusivite SEMOIS_ABC / SEMOIS_PAR_PRODUIT : si l'un passe a 1, l'autre est force a 0
            if ("SEMOIS_ABC".equals(key) && "1".equals(v)) {
                TParameters autre = manager.getParameter("SEMOIS_PAR_PRODUIT");
                if (autre != null) {
                    manager.updateParameter("SEMOIS_PAR_PRODUIT", "0", autre.getStrDESCRIPTION());
                }
            } else if ("SEMOIS_PAR_PRODUIT".equals(key) && "1".equals(v)) {
                TParameters autre = manager.getParameter("SEMOIS_ABC");
                if (autre != null) {
                    manager.updateParameter("SEMOIS_ABC", "0", autre.getStrDESCRIPTION());
                }
            }
            return Response.ok().entity(new JSONObject().put("success", manager.getMessage())
                    .put("errors", StringUtils.defaultString(manager.getDetailmessage())).toString()).build();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "toggle parametre", e);
            return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                    .put("errors", "Impossible de mettre à jour le paramètre").toString()).build();
        } finally {
            odm.closeEntityManager();
        }
    }

}
