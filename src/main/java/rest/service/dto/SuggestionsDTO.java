
package rest.service.dto;

import dal.TGrossiste;
import dal.TSuggestionOrder;
import org.json.JSONPropertyName;
import util.DateCommonUtils;

/**
 * @author koben
 */

public class SuggestionsDTO {
    private long montantAchat;
    private long montantVente;
    private int nbreLigne;
    private int totalQty;
    private Integer dateButoir;
    private String lgSUGGESTIONORDERID;
    private String strREF;
    private String grossisteId;
    private String strSTATUT;
    private String dtUPDATED;
    private String dtCREATED;
    private String lgGROSSISTEID;
    private String details = " ";
    private String commentaire = "";
    /** Plan d'octobre 1.3 : preuve de la commande (date, mode) et date de cloture. */
    private String dateCommande, modeCommande, dateCloture;

    public String getLgGROSSISTEID() {
        return lgGROSSISTEID;
    }

    public SuggestionsDTO setLgGROSSISTEID(String lgGROSSISTEID) {
        this.lgGROSSISTEID = lgGROSSISTEID;
        return this;
    }

    @JSONPropertyName("int_TOTAL_ACHAT")
    public long getMontantAchat() {
        return montantAchat;
    }

    public SuggestionsDTO setMontantAchat(long montantAchat) {
        this.montantAchat = montantAchat;
        return this;
    }

    @JSONPropertyName("int_TOTAL_VENTE")
    public long getMontantVente() {
        return montantVente;
    }

    @JSONPropertyName("int_DATE_BUTOIR_ARTICLE")

    public Integer getDateButoir() {
        return dateButoir;
    }

    public SuggestionsDTO setDateButoir(Integer dateButoir) {
        this.dateButoir = dateButoir;
        return this;
    }

    public SuggestionsDTO setMontantVente(long montantVente) {
        this.montantVente = montantVente;
        return this;
    }

    @JSONPropertyName("lg_SUGGESTION_ORDER_ID")
    public String getLgSUGGESTIONORDERID() {
        return lgSUGGESTIONORDERID;
    }

    public SuggestionsDTO setLgSUGGESTIONORDERID(String lgSUGGESTIONORDERID) {
        this.lgSUGGESTIONORDERID = lgSUGGESTIONORDERID;
        return this;
    }

    @JSONPropertyName("str_REF")
    public String getStrREF() {
        return strREF;
    }

    public SuggestionsDTO setStrREF(String strREF) {
        this.strREF = strREF;
        return this;
    }

    @JSONPropertyName("lg_GROSSISTE_ID")
    public String getGrossisteId() {
        return grossisteId;
    }

    public SuggestionsDTO setGrossisteId(String grossisteId) {
        this.grossisteId = grossisteId;
        return this;
    }

    @JSONPropertyName("str_STATUT")
    public String getStrSTATUT() {
        return strSTATUT;
    }

    public SuggestionsDTO setStrSTATUT(String strSTATUT) {
        this.strSTATUT = strSTATUT;
        return this;
    }

    @JSONPropertyName("dt_UPDATED")
    public String getDtUPDATED() {
        return dtUPDATED;
    }

    public SuggestionsDTO setDtUPDATED(String dtUPDATED) {
        this.dtUPDATED = dtUPDATED;
        return this;
    }

    @JSONPropertyName("dt_CREATED")
    public String getDtCREATED() {
        return dtCREATED;
    }

    public SuggestionsDTO setDtCREATED(String dtCREATED) {
        this.dtCREATED = dtCREATED;
        return this;
    }

    @JSONPropertyName("str_FAMILLE_ITEM")
    public String getDetails() {
        return details;
    }

    @JSONPropertyName("int_NOMBRE_ARTICLES")
    public int getNbreLigne() {
        return nbreLigne;
    }

    public SuggestionsDTO setNbreLigne(int nbreLigne) {
        this.nbreLigne = nbreLigne;
        return this;
    }

    @JSONPropertyName("int_NUMBER")
    public int getTotalQty() {
        return totalQty;
    }

    public SuggestionsDTO setTotalQty(int totalQty) {
        this.totalQty = totalQty;
        return this;
    }

    public SuggestionsDTO setDetails(String details) {
        this.details = details;
        return this;
    }

    public SuggestionsDTO() {
    }

    public SuggestionsDTO(TSuggestionOrder suggestionOrder, String items, int montantAchat, int montantVente,
            int nbreLigne, int totalQty) {
        TGrossiste grossiste = suggestionOrder.getLgGROSSISTEID();
        this.montantAchat = montantAchat;
        this.montantVente = montantVente;
        this.nbreLigne = nbreLigne;
        this.totalQty = totalQty;
        this.dateButoir = grossiste.getIntDATEBUTOIRARTICLE();
        this.details = items;
        this.lgSUGGESTIONORDERID = suggestionOrder.getLgSUGGESTIONORDERID();
        this.strREF = suggestionOrder.getStrREF();
        this.grossisteId = grossiste.getStrLIBELLE();
        this.lgGROSSISTEID = grossiste.getLgGROSSISTEID();
        this.strSTATUT = suggestionOrder.getStrSTATUT();
        this.dtCREATED = DateCommonUtils.formatDate(suggestionOrder.getDtCREATED());
        this.dtUPDATED = DateCommonUtils.formatToHour(suggestionOrder.getDtCREATED());

    }

    @JSONPropertyName("str_COMMENTAIRE")
    public String getCommentaire() {
        return commentaire;
    }

    public void setCommentaire(String commentaire) {
        this.commentaire = commentaire == null ? "" : commentaire;
    }

    @JSONPropertyName("dt_COMMANDEE")
    public String getDateCommande() {
        return dateCommande == null ? "" : dateCommande;
    }

    public void setDateCommande(String dateCommande) {
        this.dateCommande = dateCommande;
    }

    @JSONPropertyName("str_MODE_COMMANDE")
    public String getModeCommande() {
        return modeCommande == null ? "" : modeCommande;
    }

    public void setModeCommande(String modeCommande) {
        this.modeCommande = modeCommande;
    }

    @JSONPropertyName("dt_CLOTURE")
    public String getDateCloture() {
        return dateCloture == null ? "" : dateCloture;
    }

    public void setDateCloture(String dateCloture) {
        this.dateCloture = dateCloture;
    }

    /* Retours du 08/10 : lignes retenues par le grossiste (null tant qu'il n'a pas repondu) */
    private Integer nbreLigneLivree;

    @JSONPropertyName("int_LIGNES_LIVREES")
    public Integer getNbreLigneLivree() {
        return nbreLigneLivree;
    }

    public void setNbreLigneLivree(Integer nbreLigneLivree) {
        this.nbreLigneLivree = nbreLigneLivree;
    }

    /* commande liee (vue « reponse du grossiste ») */
    private String commandeId = "";

    @JSONPropertyName("lg_ORDER_ID")
    public String getCommandeId() {
        return commandeId;
    }

    public void setCommandeId(String commandeId) {
        this.commandeId = commandeId == null ? "" : commandeId;
    }

    /* Retours du 08/10 : statut du dernier envoi PharmaML de la commande liee */
    private String envoiPharmaMl = "", envoiPharmaMlDate = "", envoiPharmaMlDetail = "";

    @JSONPropertyName("str_ENVOI_PHARMAML")
    public String getEnvoiPharmaMl() {
        return envoiPharmaMl;
    }

    @JSONPropertyName("dt_ENVOI_PHARMAML")
    public String getEnvoiPharmaMlDate() {
        return envoiPharmaMlDate;
    }

    @JSONPropertyName("str_ENVOI_PHARMAML_DETAIL")
    public String getEnvoiPharmaMlDetail() {
        return envoiPharmaMlDetail;
    }

    public void setEnvoiPharmaMl(String code, String date, String detail) {
        this.envoiPharmaMl = code == null ? "" : code;
        this.envoiPharmaMlDate = date == null ? "" : date;
        this.envoiPharmaMlDetail = detail == null ? "" : detail;
    }

    /*
     * Plan du 20/12, point 2 : bulle (i) de provenance (cible d'une fusion, ou source « fusionnée dans R »), verrou
     * (source fusionnee : lecture seule, sans ligne), reference de la cible d'une source fusionnee, et (decision du
     * 21/12) texte du garde-fou d'une cible qui contient des lignes deja commandees (vide sinon).
     */
    private String fusionInfo = "", fusionneeDans = "", gardeFou = "";
    private boolean verrouillee;

    @JSONPropertyName("str_FUSION_INFO")
    public String getFusionInfo() {
        return fusionInfo;
    }

    public void setFusionInfo(String fusionInfo) {
        this.fusionInfo = fusionInfo == null ? "" : fusionInfo;
    }

    @JSONPropertyName("str_FUSIONNEE_DANS")
    public String getFusionneeDans() {
        return fusionneeDans;
    }

    public void setFusionneeDans(String fusionneeDans) {
        this.fusionneeDans = fusionneeDans == null ? "" : fusionneeDans;
    }

    @JSONPropertyName("str_GARDE_FOU")
    public String getGardeFou() {
        return gardeFou;
    }

    public void setGardeFou(String gardeFou) {
        this.gardeFou = gardeFou == null ? "" : gardeFou;
    }

    @JSONPropertyName("bool_VERROUILLEE")
    public boolean isVerrouillee() {
        return verrouillee;
    }

    public void setVerrouillee(boolean verrouillee) {
        this.verrouillee = verrouillee;
    }
}
