package rest;

import bll.configManagement.grossisteManagement;
import dal.TUser;
import dal.dataManager;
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
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.GrossisteService;
import rest.service.impl.EtatControleAchatService;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 * Gestion des grossistes en REST. La CONSULTATION passe par un service optimise (pagination SQL) ; la CREATION et la
 * MODIFICATION delegent aux MEMES methodes metier bll.grossisteManagement que la JSP historique (create / update) :
 * memes regles, memes messages. La suppression definitive est remplacee par desactiver/reactiver.
 */
@Path("v1/grossistes")
@Produces("application/json")
@Consumes("application/json")
public class GrossisteRessource {

    private static final Logger LOG = Logger.getLogger(GrossisteRessource.class.getName());

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private GrossisteService grossisteService;
    @EJB
    private EtatControleAchatService etatControleAchatService;

    private TUser currentUser() {
        return (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
    }

    private Response deconnecte() {
        return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                .put("errors", Constant.DECONNECTED_MESSAGE).put("total", 0).toString()).build();
    }

    private Response reponseTransaction(String success, String errors) {
        return Response.ok().entity(
                new JSONObject().put("success", success).put("errors", StringUtils.defaultString(errors)).toString())
                .build();
    }

    /**
     * Plan du 08/11, point 2 : etat de controle d'achat du grossiste (fiche grossiste), a la place de
     * webservices/commandemanagement/etats/ws_data.jsp. Memes parametres et meme reponse ({total, results}).
     */
    @GET
    @Path("{id}/etat-controle-achat")
    public Response etatControleAchat(@PathParam("id") String grossisteId, @QueryParam("datedebut") String debut,
            @QueryParam("datefin") String fin, @QueryParam("search_value") String recherche,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        @SuppressWarnings("unchecked")
        java.util.List<dal.TPrivilege> privileges = (java.util.List<dal.TPrivilege>) servletRequest.getSession()
                .getAttribute(Constant.USER_LIST_PRIVILEGE);
        boolean retourComplet = privileges != null
                && util.DateConverter.hasAuthorityByName(privileges, bll.common.Parameter.ACTION_RETURN_FULL_BL);
        return Response.ok().entity(etatControleAchatService
                .lister(grossisteId, debut, fin, recherche, start, limit, retourComplet).toString()).build();
    }

    @GET
    public Response list(@QueryParam("search_value") String searchValue, @QueryParam("query") String query,
            @DefaultValue("true") @QueryParam("actifs") boolean actifs,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        String search = (searchValue != null && !searchValue.isEmpty()) ? searchValue : query;
        return Response.ok().entity(grossisteService.list(user, search, actifs, start, limit).toString()).build();
    }

    @POST
    @Path("create")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response create(@FormParam("str_LIBELLE") String libelle, @FormParam("str_DESCRIPTION") String description,
            @FormParam("str_ADRESSE_RUE_1") String adresseRue1, @FormParam("str_ADRESSE_RUE_2") String adresseRue2,
            @FormParam("str_CODE_POSTAL") String codePostal,
            @FormParam("str_BUREAU_DISTRIBUTEUR") String bureauDistributeur, @FormParam("str_MOBILE") String mobile,
            @FormParam("str_TELEPHONE") String telephone,
            @DefaultValue("0") @FormParam("int_DELAI_REGLEMENT_AUTORISE") int delaiReglementAutorise,
            @FormParam("lg_TYPE_REGLEMENT_ID") String typeReglementId, @FormParam("lg_VILLE_ID") String villeId,
            @DefaultValue("0") @FormParam("dbl_CHIFFRE_DAFFAIRE") double chiffreDaffaire,
            @FormParam("str_CODE") String code,
            @DefaultValue("0") @FormParam("int_DELAI_REAPPROVISIONNEMENT") int delaiReapprovisionnement,
            @DefaultValue("0") @FormParam("int_COEF_SECURITY") int coefSecurity,
            @DefaultValue("0") @FormParam("int_DATE_BUTOIR_ARTICLE") int dateButoirArticle,
            @FormParam("groupeId") String groupeId, @FormParam("idrepartiteur") String idRepartiteur,
            @FormParam("str_URL_PHARMAML") String urlPharmaMl,
            @FormParam("str_CODE_RECEPTEUR_PHARMA") String codeRecepteurPharma,
            @FormParam("str_ID_RECEPTEUR_PHARMA") String idRecepteurPharma,
            @FormParam("str_OFFICINE_ID") String officineId) {
        TUser sessionUser = currentUser();
        if (sessionUser == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            // MEME methode metier que la JSP historique (mode=create)
            grossisteManagement ogm = new grossisteManagement(odm);
            ogm.create(libelle, description, adresseRue1, adresseRue2, codePostal, bureauDistributeur, mobile,
                    telephone, delaiReglementAutorise, StringUtils.defaultString(typeReglementId),
                    StringUtils.defaultString(villeId), chiffreDaffaire, StringUtils.defaultString(code),
                    delaiReapprovisionnement, coefSecurity, dateButoirArticle, StringUtils.trimToNull(groupeId),
                    StringUtils.trimToNull(idRepartiteur), StringUtils.defaultString(urlPharmaMl),
                    StringUtils.defaultString(codeRecepteurPharma), StringUtils.defaultString(idRecepteurPharma),
                    StringUtils.defaultString(officineId));
            return reponseTransaction(ogm.getMessage(), ogm.getDetailmessage());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "createGrossiste", e);
            return reponseTransaction(commonparameter.PROCESS_FAILED, "Impossible de créer le grossiste");
        } finally {
            odm.closeEntityManager();
        }
    }

    @POST
    @Path("update")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response update(@FormParam("lg_GROSSISTE_ID") String grossisteId, @FormParam("str_LIBELLE") String libelle,
            @FormParam("str_DESCRIPTION") String description, @FormParam("str_ADRESSE_RUE_1") String adresseRue1,
            @FormParam("str_ADRESSE_RUE_2") String adresseRue2, @FormParam("str_CODE_POSTAL") String codePostal,
            @FormParam("str_BUREAU_DISTRIBUTEUR") String bureauDistributeur, @FormParam("str_MOBILE") String mobile,
            @FormParam("str_TELEPHONE") String telephone,
            @DefaultValue("0") @FormParam("int_DELAI_REGLEMENT_AUTORISE") int delaiReglementAutorise,
            @FormParam("lg_TYPE_REGLEMENT_ID") String typeReglementId, @FormParam("lg_VILLE_ID") String villeId,
            @FormParam("str_CODE") String code,
            @DefaultValue("0") @FormParam("int_DELAI_REAPPROVISIONNEMENT") int delaiReapprovisionnement,
            @DefaultValue("0") @FormParam("int_COEF_SECURITY") int coefSecurity,
            @DefaultValue("0") @FormParam("int_DATE_BUTOIR_ARTICLE") int dateButoirArticle,
            @FormParam("groupeId") String groupeId, @FormParam("idrepartiteur") String idRepartiteur,
            @FormParam("str_URL_PHARMAML") String urlPharmaMl,
            @FormParam("str_CODE_RECEPTEUR_PHARMA") String codeRecepteurPharma,
            @FormParam("str_ID_RECEPTEUR_PHARMA") String idRecepteurPharma,
            @FormParam("str_OFFICINE_ID") String officineId) {
        TUser sessionUser = currentUser();
        if (sessionUser == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            // MEME methode metier que la JSP historique (mode=update)
            grossisteManagement ogm = new grossisteManagement(odm);
            ogm.update(grossisteId, libelle, description, adresseRue1, adresseRue2, codePostal, bureauDistributeur,
                    mobile, telephone, delaiReglementAutorise, StringUtils.defaultString(typeReglementId),
                    StringUtils.defaultString(villeId), StringUtils.defaultString(code), delaiReapprovisionnement,
                    coefSecurity, dateButoirArticle, StringUtils.trimToNull(groupeId),
                    StringUtils.trimToNull(idRepartiteur), StringUtils.defaultString(urlPharmaMl),
                    StringUtils.defaultString(codeRecepteurPharma), StringUtils.defaultString(idRecepteurPharma),
                    StringUtils.defaultString(officineId));
            return reponseTransaction(ogm.getMessage(), ogm.getDetailmessage());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "updateGrossiste", e);
            return reponseTransaction(commonparameter.PROCESS_FAILED, "Impossible de modifier le grossiste");
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Plan du 24/12, point 4 : suppression (bouton masque a l'ecran, fonction conservee), par la meme methode metier et
     * avec les memes messages que la JSP historique (mode=delete).
     */
    @POST
    @Path("delete")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response delete(@FormParam("lg_GROSSISTE_ID") String grossisteId) {
        if (currentUser() == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            grossisteManagement ogm = new grossisteManagement(odm);
            ogm.deleteGrossiste(StringUtils.defaultString(grossisteId));
            return reponseTransaction(ogm.getMessage(), ogm.getDetailmessage());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "deleteGrossiste", e);
            return reponseTransaction(commonparameter.PROCESS_FAILED, "Echec de suppression ou  grossiste inexistant");
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Plan du 24/12, point 4 : liste des grossistes en PDF, meme modele (rp_liste_grossiste) et memes parametres que la
     * JSP historique ws_generate_pdf.jsp. Le PDF est rendu directement, sans fichier laisse dans le dossier des
     * editions.
     */
    @GET
    @Path("pdf")
    @Produces({ "application/pdf", "application/json" })
    public Response pdf(@QueryParam("search_value") String searchValue) {
        TUser user = currentUser();
        if (user == null) {
            return Response
                    .ok(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                            .put("errors", Constant.DECONNECTED_MESSAGE).toString())
                    .type(MediaType.APPLICATION_JSON).build();
        }
        java.nio.file.Path fichier = null;
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            toolkits.utils.jdom ojdom = new toolkits.utils.jdom();
            ojdom.InitRessource();
            ojdom.LoadRessource();
            fichier = java.nio.file.Files.createTempFile("liste_grossiste_", ".pdf");
            rest.report.ReserveReportBuilder.buildParNom(ojdom.scr_report_file, "rp_liste_grossiste",
                    fichier.toString(), parametresListe(odm.getEm().find(dal.TOfficine.class, "1"), user, searchValue));
            return Response.ok(java.nio.file.Files.readAllBytes(fichier)).type("application/pdf")
                    .header("Content-Disposition", "inline; filename=\"liste_grossiste.pdf\"").build();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "pdf des grossistes", e);
            return Response.serverError().entity("La liste des grossistes n'a pas pu être éditée.")
                    .type("text/plain; charset=UTF-8").build();
        } finally {
            odm.closeEntityManager();
            if (fichier != null) {
                try {
                    java.nio.file.Files.deleteIfExists(fichier);
                } catch (java.io.IOException e) {
                    LOG.log(Level.FINE, "fichier temporaire", e);
                }
            }
        }
    }

    /** Parametres du modele, identiques a ceux de la JSP (en-tete de l'officine, recherche sur le debut du texte). */
    static java.util.Map<String, Object> parametresListe(dal.TOfficine o, TUser user, String recherche) {
        java.util.Map<String, Object> p = new java.util.HashMap<>();
        p.put("P_H_LOGO", toolkits.utils.jdom.scr_report_file_logo);
        p.put("P_H_INSTITUTION", o.getStrNOMABREGE());
        p.put("P_INSTITUTION_ADRESSE", o.getStrADRESSSEPOSTALE());
        p.put("P_PRINTED_BY", user.getStrFIRSTNAME() + "  " + user.getStrLASTNAME());
        p.put("P_H_CC_RC",
                mention("CC:", o.getStrCOMPTECONTRIBUABLE()) + mention(" / RC: ", o.getStrREGISTRECOMMERCE()));
        p.put("P_H_CI_RI",
                mention("CI:", o.getStrCENTREIMPOSITION()) + mention(" / RI: ", o.getStrREGISTREIMPOSITION()));
        p.put("P_AUTRE_DESC",
                (StringUtils.defaultString(o.getStrFIRSTNAME()) + " " + StringUtils.defaultString(o.getStrLASTNAME()))
                        .trim());
        StringBuilder tel = new StringBuilder(o.getStrPHONE() == null ? ""
                : "Tel: " + toolkits.utils.conversion.PhoneNumberFormat("+225", o.getStrPHONE()));
        for (String autre : StringUtils.split(StringUtils.defaultString(o.getStrAUTRESPHONES()), ';')) {
            tel.append(" / ").append(toolkits.utils.conversion.PhoneNumberFormat(autre));
        }
        p.put("P_H_PHONE", tel.toString());
        p.put("P_REFERENCE", "%%");
        p.put("P_SEARCH", StringUtils.defaultString(recherche) + "%");
        p.put("P_H_CLT_INFOS", "LISTE DES GROSSISTES");
        return p;
    }

    private static String mention(String libelle, String valeur) {
        return StringUtils.isEmpty(valeur) ? "" : libelle + valeur;
    }

    @POST
    @Path("toggle-statut")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response toggleStatut(@FormParam("lg_GROSSISTE_ID") String grossisteId, @FormParam("actif") boolean actif) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(grossisteService.toggleStatus(user, grossisteId, actif).toString()).build();
    }

    /**
     * Plan du 17/12, point 7 : frais d'expedition du grossiste (case et code de la ligne de frais du fichier de
     * facture), enregistres a part comme les versions PharmaML.
     */
    @POST
    @Path("frais-expedition")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response fraisExpedition(@FormParam("lg_GROSSISTE_ID") String grossisteId, @FormParam("actif") String actif,
            @FormParam("code") String code) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(grossisteService
                .fraisExpedition(grossisteId, "1".equals(actif) || "true".equalsIgnoreCase(actif), code).toString())
                .build();
    }

    /** Plan d'octobre 1.2 : versions PharmaML du grossiste (3.0.0.0 par defaut, 1.0.0.0 possible). */
    @POST
    @Path("pharmaml-version")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response versionsPharmaMl(@FormParam("lg_GROSSISTE_ID") String grossisteId,
            @FormParam("versionInfo") String versionInfo, @FormParam("versionCommande") String versionCommande,
            @FormParam("urlSecours") String urlSecours, @FormParam("controle") String controle,
            @FormParam("disponibilite") String disponibilite, @FormParam("cle") String cle) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok()
                .entity(grossisteService
                        .versionsPharmaMl(grossisteId, versionInfo, versionCommande, urlSecours, controle,
                                disponibilite == null || disponibilite.isEmpty() ? null
                                        : !("0".equals(disponibilite) || "false".equalsIgnoreCase(disponibilite)),
                                cle)
                        .toString())
                .build();
    }

    /**
     * Retours du 08/10 (4) : la fiche montre si la cle est enregistree (et sa longueur) et permet de verifier une cle
     * saisie. La valeur de la cle ne quitte jamais le serveur.
     */
    @POST
    @Path("pharmaml-cle")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response clePharmaMl(@FormParam("lg_GROSSISTE_ID") String grossisteId, @FormParam("cle") String cle) {
        if (currentUser() == null) {
            return deconnecte();
        }
        return Response.ok().entity(grossisteService.clePharmaMl(grossisteId, cle).toString())
                .header("Cache-Control", "no-store").build();
    }
}
