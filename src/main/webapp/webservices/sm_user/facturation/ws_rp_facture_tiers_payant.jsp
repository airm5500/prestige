<%@page import="util.Constant"%>
<%@page import="dal.TModelFacture"%>
<%@page import="bll.configManagement.GroupeTierspayantController"%>
<%@page import="bll.report.JsonDataSourceApp"%>
<%@page import="org.json.JSONObject"%>
<%@page import="org.json.JSONArray"%>
<%@page import="java.io.FileOutputStream"%>
<%@page import="toolkits.filesmanagers.FilesType.PdfFiles"%>
<%@page import="java.io.OutputStream"%>
<%@page import="java.io.FileInputStream"%>
<%@page import="java.io.InputStream"%>
<%@page import="bll.facture.factureManagement"%>
<%@page import="bll.entity.EntityData"%>
<%@page import="dal.TTypeMvtCaisse"%>
<%@page import="dal.TTiersPayant"%>
<%@page import="dal.TFacture"%>
<%@page import="toolkits.utils.conversion"%>
<%@page import="bll.commandeManagement.orderManagement"%>
<%@page import="dal.TOrderDetail"%>

<%@page import="java.awt.print.PageFormat"%>
<%@page import="java.awt.print.Paper"%>
<%@page import="dal.TPreenregistrementCompteClient"%>
<%@page import="dal.TOfficine"%>
<%@page import="cust_barcode.barecodeManager"%>
<%@page import="dal.TParameters"%>
<%@page import="toolkits.utils.jdom"%>
<%@page import="dal.jconnexion"%>
<%@page import="report.reportManager"%>
<%@page import="dal.TTypeReglement"%>
<%@page import="dal.TCashTransaction"%>
<%@page import="dal.TPreenregistrement"%>
<%@page import="dal.TPreenregistrementDetail"%>
<%@page import="bll.preenregistrement.Preenregistrement"%>
<%@page import="toolkits.utils.logger"  %>
<%@page import="dal.dataManager"  %>
<%@page import="dal.TUser"  %>
<%@page import="dal.TRole"  %>
<%@page import="bll.bllBase"  %>
<%@page import="java.util.*"  %>
<%@page import="multilangue.Translate"  %>
<%@page import="toolkits.utils.date"  %>
<%@page import="bll.userManagement.privilege"  %>
<%@page import="toolkits.parameters.commonparameter"  %>

<%
    Translate OTranslate = new Translate();
    dataManager OdataManager = new dataManager();
    //List<EntityData> entityDatas = new ArrayList<EntityData>();
    TParameters OTParameters;
    bllBase ObllBase = new bllBase();
    factureManagement facManagement = null;
    TUser OTUser = null;
%>


<!-- fin logic de gestion des page -->

<%
    String lg_FACTURE_ID = "%%", modeId = null;

    if (request.getParameter("lg_FACTURE_ID") != null && !"".equals(request.getParameter("lg_FACTURE_ID"))) {
        lg_FACTURE_ID = request.getParameter("lg_FACTURE_ID");

    }
    if (request.getParameter("modeId") != null && !"".equals(request.getParameter("modeId"))) {
        modeId = request.getParameter("modeId");

    }
    // Impression detaillee (carnet depot) : « details=true » demande une edition portant les
    // medicaments de chaque vente. Sans ce parametre, rien ne change - le modele rattache au
    // tiers payant reste utilise, comme il l'a toujours ete.
    boolean avecDetailsArticles = "true".equalsIgnoreCase(request.getParameter("details"));
    // Chemins des morceaux a assembler. Des CHEMINS et non des flux : un flux ouvert
    // empeche d'effacer le fichier, et les morceaux s'accumulaient dans le dossier.
    List<String> inputPdfList = new ArrayList<>();
    OTUser = (TUser) session.getAttribute(Constant.AIRTIME_USER);

    jdom Ojdom = new jdom();
    Ojdom.InitRessource();
    Ojdom.LoadRessource();
    jconnexion Ojconnexion = new jconnexion();
    Ojconnexion.initConnexion();
    Ojconnexion.OpenConnexion();
    date key = new date();
    reportManager OreportManager = new reportManager();

    bllBase obllBase = new bllBase();
    obllBase.checkDatamanager();

    TOfficine oTOfficine = obllBase.getOdataManager().getEm().find(dal.TOfficine.class, "1");
    TFacture OFacture = obllBase.getOdataManager().getEm().find(TFacture.class, lg_FACTURE_ID);
    // Facture sans aucun bon : l'edition Jasper produirait un document a 0 page et une
    // erreur technique brute ("The document has no pages"). On explique la situation.
    if (OFacture != null && (OFacture.getIntNBDOSSIER() == null || OFacture.getIntNBDOSSIER() == 0)) {
        out.println("<html><head><meta charset=\"UTF-8\"><title>Impression impossible</title></head><body style=\"font-family:Arial,sans-serif;padding:30px;\">");
        out.println("<h3 style=\"color:#C00000;\">Impression impossible : cette facture ne contient aucun bon.</h3>");
        out.println("<p>La facture N&deg; " + OFacture.getStrCODEFACTURE() + " a ete creee sans dossier (montant 0), il n'y a donc rien a imprimer.</p>");
        out.println("<p>Vous pouvez la supprimer depuis la liste des factures, puis relancer la generation sur une periode contenant des bons.</p>");
        out.println("</body></html>");
        return;
    }
    TTiersPayant OTiersPayant = obllBase.getOdataManager().getEm().find(TTiersPayant.class, OFacture.getStrCUSTOMER());
    TTypeMvtCaisse OTypeMvtCaisse = obllBase.getOdataManager().getEm().find(TTypeMvtCaisse.class, OFacture.getLgTYPEFACTUREID().getLgTYPEFACTUREID());
    // Modele de facture dynamique (createur de modeles) : si le tiers payant y est rattache,
    // l'edition est prise en charge par l'API REST dediee. Les modeles Jasper historiques
    // restent inchanges pour les autres tiers payants. Le parametre modeId (choix explicite
    // d'un modele Jasper) conserve la priorite sur le modele dynamique.
    if (request.getParameter("modeId") == null && OTiersPayant.getLgMODELFACTUREID() != null
            && OTiersPayant.getLgMODELFACTUREID().isDynamique()) {
        response.sendRedirect(request.getContextPath() + "/api/v1/model-facture-dynamique/pdf/" + lg_FACTURE_ID);
        return;
    }
    /*
     * Impression detaillee : l'edition est confiee a la ressource REST dediee, qui choisit le modele
     * ACTIF de type DETAIL_ARTICLE et rend les medicaments de chaque vente. Le calcul n'est pas fait
     * ici : cette page n'est pas dans une archive CDI et ne peut pas resoudre les beans du projet.
     * C'est le meme procede que pour les modeles de facture dynamiques, quelques lignes plus haut.
     *
     * Un choix explicite de modele (modeId) reste prioritaire : il vient de l'utilisateur.
     *
     * Retour du 08/09 : cette redirection est posee AVANT la lecture du modele du tiers payant. Un
     * carnet depot n'a pas de modele de facture : lire son numero levait une NullPointerException
     * (ligne 190 du servlet compile) avant meme d'arriver ici, et l'edition avec produits etait
     * impossible.
     */
    if (avecDetailsArticles && modeId == null) {
        response.sendRedirect(request.getContextPath() + "/api/v1/facturation/facture/" + lg_FACTURE_ID
                + "/detail-articles/pdf");
        return;
    }
    // Un tiers payant sans modele de facture - c'est le cas des carnets depot - ne peut pas etre
    // edite par cette page, qui le dit au lieu de planter.
    TModelFacture modelFacture = OTiersPayant.getLgMODELFACTUREID();
    if (modelFacture == null && modeId == null) {
        out.println("<html><head><meta charset=\"UTF-8\"><title>Impression impossible</title></head><body style=\"font-family:Arial,sans-serif;padding:30px;\">");
        out.println("<h3 style=\"color:#C00000;\">Impression impossible : aucun mod&egrave;le de facture n'est rattach&eacute; au tiers payant " + OTiersPayant.getStrFULLNAME() + ".</h3>");
        out.println("<p>Rattachez un mod&egrave;le sur la fiche du tiers payant, ou, pour un carnet d&eacute;p&ocirc;t, imprimez depuis le menu du carnet d&eacute;p&ocirc;t.</p>");
        out.println("</body></html>");
        return;
    }
    String codeModelFacture = modelFacture.getLgMODELFACTUREID();
    TParameters recapParam = null;

    try {
        recapParam = obllBase.getOdataManager().getEm().find(dal.TParameters.class, "KEY_IMPRESSION_RECAP_FACTURE");
    } catch (Exception e) {
    }
    if (modeId != null) {
        codeModelFacture = modeId;
        modelFacture = obllBase.getOdataManager().getEm().find(TModelFacture.class, modeId);
    }
    facManagement = new factureManagement(OdataManager, OTUser);
    // int codeFACT = 7;
    Double montantRecap = facManagement.getAmount(OFacture.getLgFACTUREID());
    int codeFACT = Integer.parseInt(codeModelFacture);
    String scr_report_file = "rp_facturerecap";
    Map<String, Object> parameters = new HashMap();
    if (7 == codeFACT) {

        scr_report_file = "rp_facturerecapClient";

        parameters.put("P_DATEFAC", date.FULDATE.format(OFacture.getDtCREATED()));
        parameters.put("P_TOTAL_IN_LETTERS", conversion.GetNumberTowords(montantRecap).toUpperCase() + " (" + conversion.AmountFormat(montantRecap.intValue()) + " FCFA)");
    }

    //String scr_report_file = "rp_facturerecap";
    // String report_generate_file = key.GetNumberRandom();
    String report_generate_file = key.GetNumberRandom();

    new logger().OCategory.info("scr_report_file " + scr_report_file);
    report_generate_file = report_generate_file + ".pdf";
    OreportManager.setPath_report_src(Ojdom.scr_report_file + scr_report_file + ".jrxml");
    OreportManager.setPath_report_pdf(Ojdom.scr_report_pdf + "rp_facturerecap" + report_generate_file);

    String P_H_INSTITUTION = oTOfficine.getStrNOMABREGE();
    String P_INSTITUTION_ADRESSE = oTOfficine.getStrADRESSSEPOSTALE();
    String P_H_CLT_INFOS = "PERIODE DU " + date.formatterShort.format(OFacture.getDtDEBUTFACTURE()) + " AU " + date.formatterShort.format(OFacture.getDtFINFACTURE());
    // Reedition d'une facture annulee par avoir FNE : mention explicite sur l'edition, sans toucher au modele .jrxml
    if ("avoir".equals(OFacture.getStrSTATUT())) {
        P_H_CLT_INFOS += " *** FACTURE ANNULEE PAR AVOIR FNE" + (OFacture.getFneAvoirReference() != null ? " (" + OFacture.getFneAvoirReference() + ")" : "") + " ***";
    }
    // mode Test de la FNE (22/12) : piece certifiee en test, mention sur l'edition ; vide en Production
    String P_MENTION_TEST_FNE = rest.service.fne.PiecesFneTest.mention(obllBase.getOdataManager().getEm(), lg_FACTURE_ID);
    if (!P_MENTION_TEST_FNE.isEmpty()) {
        P_H_CLT_INFOS += " " + P_MENTION_TEST_FNE;
    }
    String P_H_LOGO = jdom.scr_report_file_logo;

    // Map parameters = new HashMap();
    parameters.put("P_H_LOGO", P_H_LOGO);
    parameters.put("P_H_INSTITUTION", P_H_INSTITUTION);

//    parameters.put("P_PRINTED_BY", " LE PHARMACIEN ");
    parameters.put("P_PRINTED_BY", "  ");
    parameters.put("P_AUTRE_DESC", oTOfficine.getStrFIRSTNAME() + " " + oTOfficine.getStrLASTNAME());
    parameters.put("P_H_CLT_INFOS", P_H_CLT_INFOS);

    parameters.put("P_LG_FACTURE_ID", lg_FACTURE_ID);

    parameters.put("P_LG_TIERS_PAYANT_ID", OTiersPayant.getLgTIERSPAYANTID());
    // Tri des lignes du PDF selon la fiche du tiers payant (P_ORDER_BY ignore par les
    // modeles .jrxml qui ne declarent pas ce parametre) : alphabetique par defaut,
    // ou par date de bon si demande sur la fiche
    // Les alias sont ceux de la requete des modeles de facture (t_preenregistrement p, t_client c).
    // L'alias "preenreg" utilise ici auparavant n'existe dans AUCUN modele : des qu'un modele aurait
    // honore P_ORDER_BY, le tri par date de bon aurait produit une requete SQL invalide.
    // Le choix de la fiche voyage maintenant sous forme d'un ENTIER lie (0/1) : chaque modele
    // ecrit son propre ORDER BY avec SES alias. P_ORDER_BY reste transmis pour les modeles
    // d'officine qui ne seraient pas encore repris, mais aucun des seize livres ne l'utilise.
    parameters.put(rest.report.TriFacture.PARAMETRE,
            rest.report.TriFacture.parDateDeBon(OTiersPayant.getStrMODETRIFACTURE()));
    // Mise en page reglee sur la fiche du tiers payant. Les deux valent 0 = automatique : a 0 le modele
    // imprime exactement comme avant (la page se remplit d'elle-meme, chaque modele garde sa taille de
    // police). Un modele qui ne declare pas ces deux parametres les ignore simplement.
    rest.report.MiseEnPageFacture.appliquer(parameters, OTiersPayant.getIntNBBONSPARPAGE(),
            OTiersPayant.getIntTAILLEPOLICE());
    // Ville imprimee en pied de recapitulatif (« ABIDJAN, le 16/08/2026 »), saisie dans « Gestion des
    // parametrages ». Cette page construit sa propre liste de parametres : sans cette ligne, la ville
    // saisie ne sortait pas sur le recapitulatif imprime depuis cet ecran, alors qu'elle sortait bien
    // sur celui imprime par le service REST.
    parameters.put(rest.report.LieuEdition.PARAMETRE,
            rest.report.LieuEdition.valeur(obllBase.getOdataManager().getEm()));
    // Dans cette base, str_FIRST_NAME porte le NOM et str_LAST_NAME les PRENOMS : la fiche
    // client de l'application libelle "Nom" le champ strFIRSTNAME et "Prenom" le champ
    // strLASTNAME. Trier sur str_LAST_NAME revenait donc a trier sur le PRENOM.
    String triFacture = "c.str_FIRST_NAME ASC, c.str_LAST_NAME ASC";
    try {
        if (rest.report.TriFacture.DATE_BON.equalsIgnoreCase(OTiersPayant.getStrMODETRIFACTURE())) {
            triFacture = "p.dt_CREATED ASC, c.str_FIRST_NAME ASC, c.str_LAST_NAME ASC";
        }
    } catch (Exception e) {
    }
    parameters.put("P_ORDER_BY", triFacture);
    parameters.put("P_CODE_FACTURE", "FACTURE N\u00b0 " + OFacture.getStrCODEFACTURE() + " (" + OTiersPayant.getStrNAME() + ")");
    parameters.put("P_TIERS_PAYANT_NAME", OTiersPayant.getStrFULLNAME());
    parameters.put("P_CODE_COMPTABLE", "CODE COMPTABLE : " + OTypeMvtCaisse.getStrCODECOMPTABLE());
    String P_FOOTER_RC = "";

    if (oTOfficine.getStrREGISTRECOMMERCE() != null) {
        P_FOOTER_RC += "RC N\u00b0 " + oTOfficine.getStrREGISTRECOMMERCE();
    }

    if (oTOfficine.getStrCOMPTECONTRIBUABLE() != null) {
        P_FOOTER_RC += " - CC N\u00b0 " + oTOfficine.getStrCOMPTECONTRIBUABLE();
    }
    if (oTOfficine.getStrREGISTREIMPOSITION() != null) {
        P_FOOTER_RC += " - R\u00e9gime d'Imposition " + oTOfficine.getStrREGISTREIMPOSITION();
    }
    if (oTOfficine.getStrCENTREIMPOSITION() != null) {
        P_FOOTER_RC += " - Centre des Imp\u00f4ts: " + oTOfficine.getStrCENTREIMPOSITION();
    }

    if (oTOfficine.getStrPHONE() != null) {
        String finalphonestring = oTOfficine.getStrPHONE() != null ? "Tel: " + util.DateConverter.phoneNumberFormat("+225", oTOfficine.getStrPHONE()) : "";
        if (!"".equals(oTOfficine.getStrAUTRESPHONES())) {
            String[] phone = oTOfficine.getStrAUTRESPHONES().split(";");
            for (String va  : phone) {
                finalphonestring += " / " + util.DateConverter.phoneNumberFormat(va);
            }
        }

        P_INSTITUTION_ADRESSE += " -  " + finalphonestring;

        //  P_INSTITUTION_ADRESSE += " - Tel: " + util.DateConverter.phoneNumberFormat("+225", oTOfficine.getStrPHONE());
    }
    if (oTOfficine.getStrCOMPTEBANCAIRE() != null) {
        P_INSTITUTION_ADRESSE += " - Compte Bancaire: " + oTOfficine.getStrCOMPTEBANCAIRE();
    }
    if (oTOfficine.getStrNUMCOMPTABLE() != null) {

        P_INSTITUTION_ADRESSE += " - CPT N\u00b0: " + oTOfficine.getStrNUMCOMPTABLE();
    }
    parameters.put("P_TOTAL_IN_LETTERS", conversion.GetNumberTowords(montantRecap).toUpperCase() + " (" + conversion.AmountFormat(montantRecap.intValue()) + " FCFA)");
    parameters.put("P_INSTITUTION_ADRESSE", P_INSTITUTION_ADRESSE);
    parameters.put("P_FOOTER_RC", P_FOOTER_RC);
    parameters.put("P_CODE_POSTALE", util.StringUtils.normalizePhone(OTiersPayant.getStrADRESSE()));
    parameters.put("P_COMPTE_CONTRIBUABLE", (OTiersPayant.getStrCOMPTECONTRIBUABLE() != null && !"".equals(OTiersPayant.getStrCOMPTECONTRIBUABLE())) ? OTiersPayant.getStrCOMPTECONTRIBUABLE() : "");
    parameters.put("P_CODE_OFFICINE", (OTiersPayant.getStrCODEOFFICINE() != null && !"".equals(OTiersPayant.getStrCODEOFFICINE())) ? OTiersPayant.getStrCODEOFFICINE() : "");
    parameters.put("P_REGISTRE_COMMERCE", (OTiersPayant.getStrREGISTRECOMMERCE() != null && !"".equals(OTiersPayant.getStrREGISTRECOMMERCE())) ? OTiersPayant.getStrREGISTRECOMMERCE() : "");

    if (recapParam != null && Integer.valueOf(recapParam.getStrVALUE()) == 1) {
        OreportManager.BuildReport(parameters, Ojconnexion);
        inputPdfList.add(Ojdom.scr_report_pdf + "rp_facturerecap" + report_generate_file);
    }

    JsonDataSourceApp app = null;
    String str_file = "", outputStreamFile = "";
    OutputStream outputStream = null;
    // Nom du fichier de sortie : Facture_<NomTiersPayant>-<debut ddMMyyyy>_<fin ddMMyyyy>-<HHmmss>.pdf
    String factureFileName = "Facture_"
            + OTiersPayant.getStrNAME().replaceAll("[^A-Za-z0-9]", "")
            + "-" + new java.text.SimpleDateFormat("ddMMyyyy").format(OFacture.getDtDEBUTFACTURE())
            + "_" + new java.text.SimpleDateFormat("ddMMyyyy").format(OFacture.getDtFINFACTURE())
            + "-" + new java.text.SimpleDateFormat("HHmmss").format(new Date()) + ".pdf";
    //ajout du code de regroupement par pourcentage
    switch (codeFACT) {
        case 9:
            GroupeTierspayantController controller = new GroupeTierspayantController(OdataManager.getEmf());
            String Path = "";
            app = new JsonDataSourceApp();
            parameters.put("P_TOTAL_IN_LETTERS", conversion.GetNumberTowords(facManagement.getAmount(OFacture.getLgFACTUREID())).toUpperCase() + " (" + conversion.AmountFormat(facManagement.getAmount(OFacture.getLgFACTUREID()).intValue()) + " FCFA)");

            Path = app.fill(parameters, controller.generateInvoices(OFacture.getLgFACTUREID()), Ojdom.scr_report_file + "rp_groupbycompany.jrxml", "rp_groupbycompany_" + date.FILENAME.format(new Date()) + ".pdf");

            outputStreamFile = Ojdom.scr_report_pdf + Path;
            inputPdfList.add(outputStreamFile);
            str_file = factureFileName;
            rest.report.FusionPdf.assembler(inputPdfList, Ojdom.scr_report_pdf + str_file);
            rest.service.impl.facture.EnteteFacture.apposerSiRegle(obllBase.getOdataManager().getEm(), Ojdom.scr_report_pdf + str_file);
            ObllBase.setKey(new date());
            ObllBase.setOTranslate(OTranslate);
            ObllBase.setOTUser(OTUser);

            response.sendRedirect(request.getContextPath() + "/data/reports/pdf/" + str_file);
            return;

        case 8:
            String complementairePath = "";
            app = new JsonDataSourceApp();
            parameters.put("P_TOTAL_IN_LETTERS", conversion.GetNumberTowords(facManagement.getAmount(OFacture.getLgFACTUREID())).toUpperCase() + " (" + conversion.AmountFormat(facManagement.getAmount(OFacture.getLgFACTUREID()).intValue()) + " FCFA)");
            complementairePath = app.fill(OFacture, parameters);
            // complementairePath = app.exTopdf();

            str_file = factureFileName;
            outputStreamFile = Ojdom.scr_report_pdf + str_file;
            inputPdfList.add(complementairePath);
            rest.report.FusionPdf.assembler(inputPdfList, outputStreamFile);
            rest.service.impl.facture.EnteteFacture.apposerSiRegle(obllBase.getOdataManager().getEm(), outputStreamFile);
            ObllBase.setKey(new date());
            ObllBase.setOTranslate(OTranslate);
            ObllBase.setOTUser(OTUser);

            response.sendRedirect(request.getContextPath() + "/data/reports/pdf/" + str_file);
            return;

        case 6:
            List taux = facManagement.getFacturePercent(lg_FACTURE_ID);
            for (int i = 0; i < taux.size(); i++) {
                int tauxValue = Integer.valueOf(taux.get(i) + "");

                List<EntityData> entityDatas = facManagement.getFactureReportDataPercent(lg_FACTURE_ID, OTiersPayant.getLgTIERSPAYANTID(), tauxValue);
                long P_TOTAL_AMOUNT = 0, P_ADHER_AMOUNT = 0, P_REMISE_AMOUNT = 0, P_ATT_AMOUNT = 0, P_REMISEFORFAITAIRE = 0, P_MONTANTBRUTTP = 0;

                for (EntityData OtEntityData : entityDatas) {
                    if (!OtEntityData.getStr_value6().equals("null")) {
                        P_MONTANTBRUTTP = Double.valueOf(OtEntityData.getStr_value6()).longValue();
                    }
                    if (!OtEntityData.getStr_value5().equals("null")) {
                        P_REMISEFORFAITAIRE = Double.valueOf(OtEntityData.getStr_value5()).longValue();
                    }
                    if (!OtEntityData.getStr_value7().equals("null")) {
                        P_ATT_AMOUNT = Double.valueOf(OtEntityData.getStr_value7()).longValue();
                    }

                    if (!OtEntityData.getStr_value2().equals("null")) {
                        P_ADHER_AMOUNT += Long.valueOf(OtEntityData.getStr_value2());
                    }
                    if (!OtEntityData.getStr_value4().equals("null")) {
                        P_TOTAL_AMOUNT += Long.valueOf(OtEntityData.getStr_value4());
                    }
                    if (!OtEntityData.getStr_value1().equals("null")) {

                        P_REMISE_AMOUNT = Double.valueOf(OtEntityData.getStr_value1()).intValue();
                    }

                }

                parameters.put("P_TAUXCOUVERTURE", tauxValue + "%");

                scr_report_file = "rp_facture_percentage";
                if (OTiersPayant.getDblPOURCENTAGEREMISE() > 0) {
                    scr_report_file = "rp_facture_withremise_percentage";
                }

                report_generate_file = key.GetNumberRandom();

                report_generate_file = report_generate_file + ".pdf";
                OreportManager.setPath_report_src(Ojdom.scr_report_file + scr_report_file + ".jrxml");
                OreportManager.setPath_report_pdf(Ojdom.scr_report_pdf + "rp_facture_percentage_" + report_generate_file);

                parameters.put("P_REMISEFORFAITAIRE", conversion.AmountFormat((int) P_REMISEFORFAITAIRE, ' '));

                parameters.put("P_MONTANTBRUTTP", conversion.AmountFormat((int) P_MONTANTBRUTTP, ' '));
                parameters.put("P_TOTAL_AMOUNT", conversion.AmountFormat((int) P_TOTAL_AMOUNT, ' '));
                parameters.put("P_REMISE_AMOUNT", conversion.AmountFormat((int) P_REMISE_AMOUNT, ' '));
                parameters.put("P_ADHER_AMOUNT", conversion.AmountFormat((int) P_ADHER_AMOUNT, ' '));
                parameters.put("P_ATT_AMOUNT", conversion.AmountFormat((int) P_ATT_AMOUNT, ' '));
                parameters.put("P_TOTALNET_AMOUNT", conversion.AmountFormat((int) P_ATT_AMOUNT, ' '));
                parameters.put("P_TOTAL_GENERAL", "TOTAL GENERAL " + tauxValue + "% ( NOMBRE DE BONS=" + facManagement.getDetailsFactureCount(lg_FACTURE_ID, tauxValue) + " )");

                parameters.put("P_TOTAL_IN_LETTERS", conversion.GetNumberTowords(Double.parseDouble(P_ATT_AMOUNT + "")).toUpperCase() + " (" + conversion.AmountFormat(Integer.valueOf(P_ATT_AMOUNT + "")) + " FCFA)");
                OreportManager.BuildReport(parameters, Ojconnexion);
                inputPdfList.add(Ojdom.scr_report_pdf + "rp_facture_percentage_" + report_generate_file);

            }
            break;
        case 7:
            JSONArray clientsfacture = facManagement.getCmpt(lg_FACTURE_ID);

            String dateFact = date.FULDATE.format(OFacture.getDtCREATED());
            for (int idx = 0; idx < clientsfacture.length(); idx++) {
                JSONObject idCMP = clientsfacture.getJSONObject(idx);
                report_generate_file = key.GetNumberRandom();

                report_generate_file = report_generate_file + ".pdf";
                parameters.put("LGCMP", idCMP.get("idcmp"));
                parameters.put("DATE_MVT", idCMP.get("dateMvt"));
                parameters.put("DATEFACT", dateFact);
                parameters.put("NBONS", idCMP.get("NBONS"));
                parameters.put("P_CODE_FACTURE", "FACTURE N\u00b0 " + OFacture.getStrCODEFACTURE() + "/" + ((idx + 1) < 10 ? "0" : "") + (idx + 1) + "/" + date.getAnnee(OFacture.getDtDATEFACTURE()));
                parameters.put("P_CLIENT_NAME", idCMP.get("strFIRSTNAME"));
                parameters.put("P_NUMEROS", idCMP.get("strNUMEROSECURITESOCIAL"));
                OreportManager.setPath_report_src(Ojdom.scr_report_file + "rp_facture_Client" + ".jrxml");
                OreportManager.setPath_report_pdf(Ojdom.scr_report_pdf + "rp_facture_" + report_generate_file);
                parameters.put("P_TOTAL_IN_LETTERS", conversion.GetNumberTowords(idCMP.getDouble("Montant")).toUpperCase() + " (" + conversion.AmountFormat(Double.valueOf(idCMP.getDouble("Montant")).intValue()) + " FCFA)");
                OreportManager.BuildReport(parameters, Ojconnexion);
                inputPdfList.add(Ojdom.scr_report_pdf + "rp_facture_" + report_generate_file);

            }
            break;

        default:
            List<EntityData> entityDatas = facManagement.getFactureReportData(lg_FACTURE_ID, OTiersPayant.getLgTIERSPAYANTID());
            long P_TOTAL_AMOUNT = 0,
             P_ADHER_AMOUNT = 0,
             P_REMISE_AMOUNT = 0,
             P_ATT_AMOUNT = 0,
             P_REMISEFORFAITAIRE = 0,
             P_MONTANTBRUTTP = 0,
             P_REMISE_VENTE = 0,
             P_TVA_VENTE = 0;
            for (EntityData OtEntityData : entityDatas) {
                P_REMISE_VENTE += Double.valueOf(OtEntityData.getStr_value8()).longValue();
                P_TVA_VENTE += Double.valueOf(OtEntityData.getStr_value9()).longValue();
                if (!OtEntityData.getStr_value6().equals("null")) {
                    P_MONTANTBRUTTP = Double.valueOf(OtEntityData.getStr_value6()).longValue();
                }
                if (!OtEntityData.getStr_value5().equals("null")) {
                    P_REMISEFORFAITAIRE = Double.valueOf(OtEntityData.getStr_value5()).longValue();
                }
                if (!OtEntityData.getStr_value3().equals("null")) {
                    P_ATT_AMOUNT = Double.valueOf(OtEntityData.getStr_value3()).longValue();
                }

                if (!OtEntityData.getStr_value2().equals("null")) {
                    P_ADHER_AMOUNT += Long.valueOf(OtEntityData.getStr_value2());
                }
                if (!OtEntityData.getStr_value4().equals("null")) {
                    P_TOTAL_AMOUNT += Long.valueOf(OtEntityData.getStr_value4());
                }
                if (!OtEntityData.getStr_value1().equals("null")) {

                    P_REMISE_AMOUNT = Double.valueOf(OtEntityData.getStr_value1()).intValue();
                }

            }
            scr_report_file = "rp_facture_" + modelFacture.getStrVALUE();

            if (OTiersPayant.getDblPOURCENTAGEREMISE() > 0) {
                scr_report_file = "rp_facture_withremise_" + modelFacture.getStrVALUE();
            }

            report_generate_file = key.GetNumberRandom();
            report_generate_file = report_generate_file + ".pdf";
            OreportManager.setPath_report_src(Ojdom.scr_report_file + scr_report_file + ".jrxml");
            OreportManager.setPath_report_pdf(Ojdom.scr_report_pdf + "rp_facture_" + report_generate_file);
            parameters.put("P_REMISEFORFAITAIRE", conversion.AmountFormat((int) P_REMISEFORFAITAIRE, ' '));
            parameters.put("P_MONTANTBRUTTP", conversion.AmountFormat((int) P_MONTANTBRUTTP, ' '));
            parameters.put("P_TOTAL_AMOUNT", conversion.AmountFormat((int) P_TOTAL_AMOUNT, ' '));
            parameters.put("P_REMISE_AMOUNT", conversion.AmountFormat((int) P_REMISE_AMOUNT, ' '));
            parameters.put("P_TVA_VENTE", P_TVA_VENTE);
            parameters.put("P_REMISE_VENTE", P_REMISE_VENTE);
            parameters.put("P_ADHER_AMOUNT", conversion.AmountFormat((int) P_ADHER_AMOUNT, ' '));
            parameters.put("P_ATT_AMOUNT", conversion.AmountFormat((int) P_ATT_AMOUNT, ' '));
            parameters.put("P_TOTALNET_AMOUNT", conversion.AmountFormat((int) P_ATT_AMOUNT, ' '));
            // parameters.put("REMISE", conversion.AmountFormat((int) P_ATT_AMOUNT, ' '));
            parameters.put("P_TOTAL_GENERAL", "TOTAL GENERAL " + OTiersPayant.getStrNAME() + " ( NOMBRE DE BONS =" + OFacture.getTFactureDetailCollection().size() + " )");
            // Le montant en lettres depend du code de facture : on le fixe AVANT d'editer, et on
            // n'edite qu'une fois. Auparavant l'etat etait construit une premiere fois, puis le
            // montant en lettres etait recalcule, puis l'etat etait reconstruit dans LE MEME
            // fichier et ajoute UNE SECONDE FOIS a l'assemblage : la facture sortait donc en
            // double, alors que la fiche du tiers payant demandait un seul exemplaire.
            //
            // code 14 : facture dont des bons peuvent avoir ete regles, le montant en lettres
            // suit le restant du a la facture. Tout autre code : montant total.
            if (codeFACT == 14) {
                parameters.put("P_TOTAL_IN_LETTERS", conversion.GetNumberTowords(facManagement.getAmount(OFacture.getLgFACTUREID())).toUpperCase() + " (" + conversion.AmountFormat(facManagement.getAmount(OFacture.getLgFACTUREID()).intValue()) + " FCFA)");
            } else {
                parameters.put("P_TOTAL_IN_LETTERS", conversion.GetNumberTowords(Double.parseDouble(P_ATT_AMOUNT + "")).toUpperCase() + " (" + conversion.AmountFormat(Integer.valueOf(P_ATT_AMOUNT + "")) + " FCFA)");
            }
            OreportManager.BuildReport(parameters, Ojconnexion);
            inputPdfList.add(Ojdom.scr_report_pdf + "rp_facture_" + report_generate_file);

            break;

    }

    //String str_file = "rp_facture_" + key.GetNumberRandom() + ".pdf";
    str_file = factureFileName;
    outputStreamFile = Ojdom.scr_report_pdf + str_file;
    rest.report.FusionPdf.assembler(inputPdfList, outputStreamFile);
    // en-tete et pied de page propres a la pharmacie (plan du 14/11, point 2) : sans image, edition inchangee
    rest.service.impl.facture.EnteteFacture.apposerSiRegle(obllBase.getOdataManager().getEm(), outputStreamFile);
    ObllBase.setKey(new date());
    ObllBase.setOTranslate(OTranslate);
    ObllBase.setOTUser(OTUser);

    Ojconnexion.CloseConnexion();
    response.sendRedirect(request.getContextPath() + "/data/reports/pdf/" + str_file);


%>


